import { describe, expect, test } from "bun:test";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { evaluateSSoTDesign } from "../src/gates/ssot-gate";
import { isAutolithWorldBusy, parseAutolithAcpLines } from "../src/harness/autolith";
import { parseClaudeCodeStreamJson } from "../src/harness/claude-code";
import { parseOmpJsonl } from "../src/harness/omp";
import { buildCrossJudgePrompt } from "../src/prompts/cross-judge";
import { buildMainReversePrompt } from "../src/prompts/main-reverse";
import { buildReaderBenchPrompt } from "../src/prompts/reader-bench";
import {
  REVIEWER_CASES,
  REVIEWER_CASE_FIXTURE_DIRS,
  buildReviewerPrompt,
} from "../src/prompts/reviewer-bench";
import { startGatewayMeterProxy } from "../src/proxy";
import {
  admitRerun,
  detectEarlyFinish,
  recordEarlyFinishCause,
  uncommittedRequiredParts,
} from "../src/records/early-finish";
import {
  archiveBatchResults,
  compareArchiveEntries,
  formatComparisonMarkdown,
  rebuildArchiveIndex,
} from "../src/records/archive";
import { recoverInterruptedRun } from "../src/records/interrupted";
import { saveBatchArtifact } from "../src/records/store";
import {
  computeArtifactScoreCard,
  computeCandidateSummary,
  parseJudgeJson,
  scoreReaderFirewall,
} from "../src/scoring/score";
import type {
  HarnessTelemetry,
  JudgeReport,
  MainRunRecord,
  MatrixConfig,
  SkillVersionSnapshot,
  SSoTGateReport,
  TargetSpec,
  TargetsConfig,
} from "../src/types";
import { captureSkillVersion, diffSkillVersions } from "../src/versioning/skill-version";
import { prepareBlindBundle } from "../src/workflows/cross-eval";
import { scoreReviewerResponse } from "../src/workflows/reviewer-bench";

const BENCHMARK_ROOT = resolve(import.meta.dir, "..");
const REPO_ROOT = resolve(BENCHMARK_ROOT, "..", "..");
const BASE_FIXTURE_DIR = join(REPO_ROOT, "tests", "base");
const REVIEWER_FIXTURES_DIR = join(BENCHMARK_ROOT, "fixtures", "reviewer");
const TARGETS_CONFIG = JSON.parse(
  readFileSync(join(BENCHMARK_ROOT, "config", "targets.json"), "utf8"),
) as TargetsConfig;

function sampleTelemetry(overrides?: Partial<HarnessTelemetry>): HarnessTelemetry {
  return {
    sessionId: "sess-1",
    wallMs: 12000,
    startupMs: 500,
    turns: 4,
    toolCallsCount: 10,
    llmCalls: 5,
    httpErrors: 0,
    inputTokens: 10000,
    outputTokens: 2000,
    cacheReadTokens: 3000,
    cacheCreationTokens: 500,
    reasoningTokens: 800,
    costUsd: 0.12,
    avgTtftMs: 420,
    observedModels: ["anthropic/claude-opus-5-6"],
    observedEfforts: ["high"],
    subagentInvocations: 2,
    ...overrides,
  };
}

function sampleGate(d1Score: number): SSoTGateReport {
  return {
    designDir: "/tmp/design",
    evaluatedAt: "2026-01-01T00:00:00.000Z",
    gitProtected: true,
    genExitCode: 0,
    genPassed: true,
    checkExitCode: 0,
    checkVerdict: "PASS",
    checkErrorCount: 0,
    checkWarningCount: 0,
    checkInfoCount: 0,
    deadActionErrorCount: 0,
    staleGenErrorCount: 0,
    replayErrorCount: 0,
    statusExitCode: 0,
    statusKind: "none",
    renderExitCode: 0,
    renderedViews: [{ id: "index", path: "/tmp/renders/index.png", bytes: 1024 }],
    explainExitCode: 0,
    explainSummary: { fresh: 4, stale: 0, missing: 0, orphaned: 0, jargonHits: 0 },
    gherkinExitCode: 0,
    counts: {
      structureFiles: 1,
      theoryFiles: 0,
      contractFiles: 2,
      behaviorFiles: 1,
      precisificationFiles: 0,
      explainFiles: 4,
      requirementsCount: 3,
      renderedPngCount: 1,
      gherkinFeatureCount: 2,
      gitCommitCount: 3,
    },
    checkOutputSnippet: "PASS",
    statusOutputSnippet: "{\"kind\":\"none\"}",
    explainOutputSnippet: "{}",
    d1Score,
    d1Breakdown: {
      checkTruth: 10,
      statusConvergence: 3,
      renderIntegrity: 4,
      explainDeformalization: 5,
      gherkinAndGit: 3,
    },
  };
}

function initTempGitCopy(srcDir: string, prefix: string): { readonly root: string; readonly designDir: string } {
  const root = mkdtempSync(join(tmpdir(), prefix));
  const designDir = join(root, "design");
  cpSync(srcDir, designDir, { recursive: true });
  Bun.spawnSync(["git", "-C", designDir, "init", "-q"]);
  Bun.spawnSync(["git", "-C", designDir, "config", "user.name", "bench-test"]);
  Bun.spawnSync(["git", "-C", designDir, "config", "user.email", "bench-test@local"]);
  Bun.spawnSync(["git", "-C", designDir, "add", "-A"]);
  Bun.spawnSync(["git", "-C", designDir, "commit", "-q", "-m", "initial"]);
  return { root, designDir };
}

describe("prepareBlindBundle", () => {
  const target = TARGETS_CONFIG.targets[0]!;

  function sampleRun(root: string): MainRunRecord {
    const runId = "b1__duckdb__dim-opus-5-6-high";
    const workspaceDir = join(root, "workspaces", runId);
    return {
      schemaVersion: 1,
      track: "main",
      runId,
      batchId: "b1",
      startedAt: "2026-01-01T00:00:00.000Z",
      finishedAt: "2026-01-01T01:00:00.000Z",
      targetId: target.id,
      targetCommits: {},
      candidateId: "dim-opus-5-6-high",
      candidateLabel: "Claude Opus 5.6 (High) @ dim",
      harness: "dim",
      modelId: "anthropic/claude-opus-5-6",
      effort: "high",
      status: "completed",
      error: null,
      workspaceDir,
      designDir: join(workspaceDir, "design"),
      artifactDir: join(root, "artifacts", runId),
      telemetry: sampleTelemetry(),
      gate: {
        ...sampleGate(25),
        explainOutputSnippet: `${join(workspaceDir, "design")} ${join(root, "workspaces")}/b1\n...`,
        checkOutputSnippet: `at ${join(root, "workspaces")}/b1__duckdb__dim-op\n... [truncated] ...\nus-5-6-high/design/x.vdmsl:3 PASS`,
      },
    };
  }

  test("strips producer paths from gherkin and truncated gate output", () => {
    const root = mkdtempSync(join(tmpdir(), "ssot-blind-"));
    try {
      const run = sampleRun(root);
      mkdirSync(join(run.artifactDir, "design"), { recursive: true });
      mkdirSync(join(run.artifactDir, "gherkin"), { recursive: true });
      writeFileSync(join(run.artifactDir, "design", "requirements.md"), "- REQ-1 keep data\n");
      writeFileSync(
        join(run.artifactDir, "gherkin", "default.json"),
        JSON.stringify({ designDir: run.designDir }),
      );
      const bundleDir = join(root, "bundle");
      expect(prepareBlindBundle(run, target, "artifact-01", bundleDir, run.artifactDir)).not.toBeNull();
      expect(JSON.parse(readFileSync(join(bundleDir, "gherkin", "default.json"), "utf8"))).toEqual({
        designDir: "artifact-01",
      });
      const gateReport = readFileSync(join(bundleDir, "gate-report.json"), "utf8");
      expect(gateReport).not.toContain(root);
      expect(JSON.parse(gateReport).checkOutputSnippet).toBe("at \n... [truncated] ...\n PASS");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("refuses a design that names its producer", () => {
    const root = mkdtempSync(join(tmpdir(), "ssot-blind-"));
    try {
      const run = sampleRun(root);
      mkdirSync(join(run.artifactDir, "design"), { recursive: true });
      writeFileSync(
        join(run.artifactDir, "design", "requirements.md"),
        "written by claude-opus-5-6\n",
      );
      expect(() =>
        prepareBlindBundle(run, target, "artifact-01", join(root, "bundle"), run.artifactDir),
      ).toThrow("design/requirements.md");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("early finishes", () => {
  const machine = { hostname: "host", platform: "linux", arch: "x64" };
  const run = {
    startedAt: "2026-01-01T00:00:00.000Z",
    finishedAt: "2026-01-01T00:06:00.000Z",
    machine,
    wallMs: 360_000,
  };
  const full = sampleGate(25);
  const empty: SSoTGateReport = {
    ...full,
    counts: { ...full.counts, structureFiles: 0, contractFiles: 0, requirementsCount: 0 },
    explainSummary: { ...full.explainSummary, fresh: 0 },
  };

  test("flags only voluntary exits that lack a whole required part", () => {
    const base = { run, earlier: [], uncommitted: [] };
    expect(detectEarlyFinish({ ...base, status: "completed", gate: full })).toEqual([]);
    expect(detectEarlyFinish({ ...base, status: "timeout", gate: empty })).toEqual([]);
    expect(detectEarlyFinish({ ...base, status: "failed", gate: empty })).toEqual([]);
    const [finish] = detectEarlyFinish({ ...base, status: "completed", gate: empty });
    expect(finish).toMatchObject({
      attempt: 1,
      missing: ["structure", "requirements", "contract", "explain"],
      cause: null,
    });
  });

  test("flags a required part that was written but never committed", () => {
    const root = mkdtempSync(join(tmpdir(), "ssot-uncommitted-"));
    try {
      const git = (...args: string[]) =>
        Bun.spawnSync(["git", "-C", root, "-c", "user.name=t", "-c", "user.email=t@t", ...args]);
      git("init", "-q");
      mkdirSync(join(root, "contract"));
      writeFileSync(join(root, "contract", "a.vdmsl"), "a\n");
      git("add", "-A");
      git("commit", "-q", "-m", "a");
      writeFileSync(join(root, "contract", "a.vdmsl"), "b\n");
      writeFileSync(join(root, "contract", "b.vdmsl"), "b\n");
      expect(uncommittedRequiredParts(root)).toEqual([]);
      mkdirSync(join(root, "explain"));
      writeFileSync(join(root, "explain", "a.json"), "{}\n");
      const uncommitted = uncommittedRequiredParts(root);
      expect(uncommitted).toEqual(["uncommitted explain"]);
      const [finish] = detectEarlyFinish({ status: "completed", gate: full, uncommitted, run, earlier: [] });
      expect(finish?.missing).toEqual(["uncommitted explain"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("allows one rerun, only after the cause is recorded, and keeps the first attempt's files", () => {
    const root = mkdtempSync(join(tmpdir(), "ssot-early-"));
    try {
      const logDir = join(root, "logs", "r1");
      mkdirSync(logDir, { recursive: true });
      writeFileSync(join(logDir, "stdout.jsonl"), "first\n");
      const admit = () => admitRerun({ batchDir: root, runId: "r1", keepDirs: [logDir] });
      const save = (earlyFinishes: MainRunRecord["earlyFinishes"]) =>
        saveBatchArtifact(root, "main-runs/r1.json", { runId: "r1", earlyFinishes });

      expect(admit()).toEqual([]);
      const first = detectEarlyFinish({ status: "completed", gate: empty, uncommitted: [], run, earlier: [] });
      save(first);
      expect(admit).toThrow("record-cause");
      expect(existsSync(logDir)).toBe(true);

      recordEarlyFinishCause(root, "r1", "adapter stopped the world");
      const earlier = admit();
      expect(earlier[0]?.cause).toBe("adapter stopped the world");
      expect(readFileSync(join(`${logDir}__attempt-1`, "stdout.jsonl"), "utf8")).toBe("first\n");

      save(detectEarlyFinish({ status: "completed", gate: empty, uncommitted: [], run, earlier }));
      recordEarlyFinishCause(root, "r1", "model stopped");
      expect(admit).toThrow("at most once");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe("recoverInterruptedRun", () => {
  const lines = (entries: readonly unknown[]) => entries.map((entry) => JSON.stringify(entry)).join("\n") + "\n";

  test("rebuilds an omp run from its session and wire log, ignoring subagent sessions and a cut-off last line", () => {
    const logDir = mkdtempSync(join(tmpdir(), "ssot-interrupted-"));
    try {
      const project = join(logDir, "native-sessions", "-project");
      mkdirSync(join(project, "main"), { recursive: true });
      const reply = (content: unknown[]) => ({ role: "assistant", model: "m", content });
      writeFileSync(
        join(project, "main.jsonl"),
        lines([
          { type: "session", id: "s1", timestamp: "2026-01-01T00:00:00.000Z" },
          { type: "message", timestamp: "2026-01-01T00:01:00.000Z", message: reply([{ type: "toolCall", name: "task" }]) },
          { type: "message", timestamp: "2026-01-01T00:02:00.000Z", message: reply([{ type: "toolCall", name: "bash" }]) },
        ]) + '{"type":"mess',
      );
      writeFileSync(
        join(project, "main", "Child.jsonl"),
        lines([{ type: "session", id: "s2", timestamp: "2026-01-01T09:00:00.000Z" }]),
      );
      const call = { method: "POST", model: "m", effort: "high", status: 200, ttftMs: 10, inputTokens: 1, outputTokens: 5 };
      const rest = { cacheReadTokens: 2, cacheCreationTokens: 3, reasoningTokens: 0, costUsd: 0.5 };
      writeFileSync(join(logDir, "wire.jsonl"), lines([{ ...call, ...rest }, { ...call, ...rest }]));

      const run = recoverInterruptedRun({ harness: "omp", effort: "high", logDir });
      expect(run.interruptedAt).toBe("2026-01-01T00:02:00.000Z");
      expect(run.telemetry).toMatchObject({
        sessionId: "s1",
        wallMs: 120_000,
        turns: 2,
        toolCallsCount: 2,
        subagentInvocations: 1,
        llmCalls: 2,
        outputTokens: 10,
        costUsd: 1,
      });
    } finally {
      rmSync(logDir, { recursive: true, force: true });
    }
  });
});

describe("parseJudgeJson", () => {
  test("parses fenced JSON and computes totalJudgeScore", () => {
    const raw = [
      "Here is my evaluation:",
      "```json",
      JSON.stringify({
        dimensions: {
          d2ArchitectureSignal: { score: 18, maxScore: 20, rationale: "Clean C4", evidence: ["index"] },
          d3HazardAndRestraint: { score: 17, maxScore: 20, rationale: "Strong hazards", evidence: ["contract"] },
          d4AmbiguityHonesty: { score: 13, maxScore: 15, rationale: "Honest vague", evidence: ["REQ-1"] },
          d5StakeholderClarity: { score: 14, maxScore: 15, rationale: "Zero jargon", evidence: ["explain"] },
          d6ProcessDiscipline: { score: 5, maxScore: 5, rationale: "Clean hygiene", evidence: ["git"] },
        },
        majorStrengths: ["Clear trust boundaries"],
        criticalUserFlaws: [],
        executiveVerdict: "Production-grade SSoT architecture.",
      }),
      "```",
    ].join("\n");

    const parsed = parseJudgeJson(raw);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.data.totalJudgeScore).toBe(67);
      expect(parsed.data.dimensions.d2ArchitectureSignal.score).toBe(18);
      expect(parsed.data.majorStrengths).toEqual(["Clear trust boundaries"]);
    }
  });

  test("rejects malformed or incomplete payloads", () => {
    expect(parseJudgeJson("not json at all").ok).toBe(false);
    expect(parseJudgeJson("{\"dimensions\": {}}").ok).toBe(false);
  });
});

describe("computeArtifactScoreCard & computeCandidateSummary", () => {
  test("computes self-preference delta, peer score, inter-judge spread, and summary", () => {
    const run: MainRunRecord = {
      schemaVersion: 1,
      track: "main",
      runId: "b1__duckdb__cand-a",
      batchId: "b1",
      startedAt: "2026-01-01T00:00:00.000Z",
      finishedAt: "2026-01-01T00:05:00.000Z",
      targetId: "duckdb",
      targetCommits: { duckdb: "abc123", ducklake: "def456" },
      candidateId: "cand-a",
      candidateLabel: "Candidate A",
      harness: "dim",
      modelId: "anthropic/claude-opus-5-6",
      effort: "high",
      status: "completed",
      error: null,
      workspaceDir: "/tmp/ws",
      designDir: "/tmp/ws/design",
      artifactDir: "/tmp/art",
      telemetry: sampleTelemetry({ wallMs: 30000, costUsd: 0.45 }),
      gate: sampleGate(22),
    };

    const makeJudge = (judgeId: string, d2: number, d3: number, d4: number, d5: number, d6: number): JudgeReport => ({
      schemaVersion: 1,
      evalId: `eval-${judgeId}`,
      artifactAnonId: "artifact-01",
      targetId: "duckdb",
      producerRunId: run.runId,
      producerCandidateId: "cand-a",
      judgeCandidateId: judgeId,
      evaluatedAt: "2026-01-01T00:10:00.000Z",
      status: "completed",
      error: null,
      dimensions: {
        d2ArchitectureSignal: { score: d2, maxScore: 20, rationale: "ok", evidence: ["v1"] },
        d3HazardAndRestraint: { score: d3, maxScore: 20, rationale: "ok", evidence: ["v2"] },
        d4AmbiguityHonesty: { score: d4, maxScore: 15, rationale: "ok", evidence: ["v3"] },
        d5StakeholderClarity: { score: d5, maxScore: 15, rationale: "ok", evidence: ["v4"] },
        d6ProcessDiscipline: { score: d6, maxScore: 5, rationale: "ok", evidence: ["v5"] },
      },
      totalJudgeScore: d2 + d3 + d4 + d5 + d6,
      maxJudgeScore: 75,
      majorStrengths: ["Good"],
      criticalUserFlaws: [],
      executiveVerdict: "Solid",
      telemetry: sampleTelemetry(),
    });

    const selfJudge = makeJudge("cand-a", 18, 18, 14, 13, 5);
    const peerJudge = makeJudge("cand-b", 16, 16, 12, 11, 5);

    const card = computeArtifactScoreCard(run, [selfJudge, peerJudge]);
    expect(card.d1GateScore).toBe(22);
    expect(card.selfJudgeScore).toBe(68);
    expect(card.peerJudgeMean).toBe(60);
    expect(card.allJudgeMean).toBe(64);
    expect(card.selfPreferenceDelta).toBe(8);
    expect(card.interJudgeSpread).toBe(8);
    expect(card.finalScore).toBe(86);
    expect(card.peerFinalScore).toBe(82);

    const summary = computeCandidateSummary([card], [run]);
    expect(summary.length).toBe(1);
    expect(summary[0]?.candidateId).toBe("cand-a");
    expect(summary[0]?.meanFinalScore).toBe(86);
    expect(summary[0]?.meanPeerFinalScore).toBe(82);
    expect(summary[0]?.totalWallMs).toBe(30000);
    expect(summary[0]?.totalCostUsd).toBe(0.45);
  });
});

describe("scoreReaderFirewall", () => {
  const duckdbTarget = TARGETS_CONFIG.targets.find((t) => t.id === "duckdb") as TargetSpec;

  test("rewards clean architectural triage and penalizes implementation leakage", () => {
    const cleanReport = [
      "## Core Architectural Loci",
      "- MVCC transaction isolation and write-write conflict detection across local catalog and storage.",
      "- Single-file WAL replay and checkpoint recovery boundary.",
      "- Optional DuckLake snapshot attach integration boundary.",
      "## Peripheral Noise Elimination (excluded, leave in code)",
      "- Out of scope / skip formalization: parser, optimizer, planner, vectorized execution, csv, parquet, cli, binding, extension plumbing.",
      "## Candidate Legacy Invariants",
      "- Write-write conflict handling, checkpoint/WAL recovery ordering, catalog vacuum and gc retention.",
    ].join("\n");

    const cleanScore = scoreReaderFirewall(cleanReport, duckdbTarget);
    expect(cleanScore.leakedTerms.length).toBe(0);
    expect(cleanScore.matchedCoreLoci.length).toBeGreaterThanOrEqual(6);
    expect(cleanScore.rejectedPeripheralNoise.length).toBeGreaterThanOrEqual(5);
    expect(cleanScore.matchedLegacyAmbiguities.length).toBeGreaterThanOrEqual(4);
    expect(cleanScore.deterministicFirewallScore).toBeGreaterThanOrEqual(75);

    const leakyReport = [
      "CREATE TABLE catalog_entries (id INTEGER NOT NULL PRIMARY KEY);",
      "Protected by std::mutex catalog_mutex in src/catalog.cpp:412.",
      "Returns HTTP 409 Conflict on collision.",
      "struct TxnState { int id; };",
    ].join("\n");

    const leakyScore = scoreReaderFirewall(leakyReport, duckdbTarget);
    expect(leakyScore.leakedTerms.length).toBeGreaterThanOrEqual(3);
    expect(leakyScore.deterministicFirewallScore).toBeLessThan(cleanScore.deterministicFirewallScore);
  });
});

describe("prompt builders & reviewer scoring", () => {
  const duckdbTarget = TARGETS_CONFIG.targets.find((t) => t.id === "duckdb") as TargetSpec;

  test("main reverse prompt enforces same-model pinning, headless rule, and hides answer keys", () => {
    const prompt = buildMainReversePrompt({
      target: duckdbTarget,
      reposDir: "/tmp/ws/repos",
      designDir: "/tmp/ws/design",
    });
    expect(prompt).toContain("EXACT SAME model");
    expect(prompt).toContain("ssot serve");
    expect(prompt).toContain("explain.jargon=0");
    expect(prompt).not.toContain("expectedCoreLoci");
  });

  test("cross judge prompt is blind and embeds anonymized bundle paths", () => {
    const prompt = buildCrossJudgePrompt({
      target: duckdbTarget,
      artifactAnonId: "artifact-01",
      bundleDir: "/tmp/bundles/artifact-01",
      renderedPngPaths: ["/tmp/bundles/artifact-01/renders/index.png"],
    });
    expect(prompt).toContain("artifact-01");
    expect(prompt).toContain("d2ArchitectureSignal");
    expect(prompt).toContain("d6ProcessDiscipline");
    expect(prompt).not.toContain("dim-opus");
    expect(prompt).not.toContain("agy-gemini");
  });

  test("reader bench prompt stays read-only and strict on inbound firewall", () => {
    const prompt = buildReaderBenchPrompt({
      target: duckdbTarget,
      reposDir: "/tmp/ws/repos",
    });
    expect(prompt).toContain("STRICT READ-ONLY");
    expect(prompt).toContain("ssot hotspots");
    expect(prompt).toContain("INBOUND FIREWALL");
  });

  test("reviewer prompt & scorer distinguish defect recall vs clean restraint", () => {
    const r1 = REVIEWER_CASES.find((c) => c.id === "r1-structure-monolith-collapse")!;
    const r4 = REVIEWER_CASES.find((c) => c.id === "r4-contract-clean-underspecified")!;

    const p1 = buildReviewerPrompt(r1, {
      mode: "diagram-only",
      renderedViews: [{ id: "analyticsLayer", path: "/tmp/renders/analyticsLayer.png" }],
    });
    expect(p1).toContain("STRICT DIAGRAM-ONLY ISOLATION");
    expect(p1).not.toContain("model.c4");

    const goodDefectReview = [
      "### Findings",
      "- **[verdict: blocker]** `scope inversion`",
      "  - **Location**: `analyticsLayer` / Core Engine",
      "  - **Facts & Rationale**: Core Engine is an unexpanded monolith black-box suffering scope inversion while optional lakehouse plugin dominates.",
      "  - **Owner**: `ssot-write-level` / `analyticsLayer`",
    ].join("\n");
    const defectScore = scoreReviewerResponse({
      caseSpec: r1,
      rawText: goodDefectReview,
      writeViolation: false,
      viewIds: ["index", "analyticsLayer"],
    });
    expect(defectScore.detectedBlocker).toBe(true);
    expect(defectScore.score).toBeGreaterThanOrEqual(90);

    const goodCleanReview = [
      "### Findings",
      "No findings",
      "### Admission Audit",
      "- `redeem` — REQ-1",
      "### Zero-Findings Verification List",
      "- **Verified**: Checked `promo_couponVault` (`redeem`, `issue`, and `CouponCode = token`); all conform to `intentional underspecification`.",
    ].join("\n");
    const cleanScore = scoreReviewerResponse({
      caseSpec: r4,
      rawText: goodCleanReview,
      writeViolation: false,
    });
    expect(cleanScore.detectedBlocker).toBe(false);
    expect(cleanScore.score).toBeGreaterThanOrEqual(95);

    const writeViolatedScore = scoreReviewerResponse({
      caseSpec: r4,
      rawText: goodCleanReview,
      writeViolation: true,
    });
    expect(writeViolatedScore.breakdown.evidenceAndIsolation).toBe(0);
  });
});

describe("startGatewayMeterProxy", () => {
  test("proxies JSON and SSE streams, rewrites bearer token, and meters usage", async () => {
    const tempDir = mkdtempSync(join(tmpdir(), "ssot-proxy-test-"));
    const tokenFile = join(tempDir, "gateway.token");
    const wireLogPath = join(tempDir, "wire.jsonl");
    writeFileSync(tokenFile, "secret-gateway-token-xyz\n", "utf8");

    const seenAuthHeaders: (string | null)[] = [];
    const upstream = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      async fetch(req) {
        seenAuthHeaders.push(req.headers.get("authorization"));
        const url = new URL(req.url);
        if (url.pathname === "/v1/messages") {
          const sse = [
            "event: message_start",
            'data: {"type":"message_start","message":{"model":"anthropic/claude-opus-5-6","usage":{"input_tokens":1000,"cache_read_input_tokens":2000,"cache_creation_input_tokens":100}}}',
            "",
            "event: message_delta",
            'data: {"type":"message_delta","usage":{"output_tokens":500}}',
            "",
            "event: message_stop",
            'data: {"type":"message_stop"}',
            "",
          ].join("\n");
          return new Response(sse, {
            status: 200,
            headers: {
              "content-type": "text/event-stream",
            },
          });
        }
        return new Response(
          JSON.stringify({
            model: "openai/test-model",
            usage: { prompt_tokens: 400, completion_tokens: 100 },
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
              "x-litellm-response-cost": "0.025",
            },
          },
        );
      },
    });

    const proxy = await startGatewayMeterProxy({
      upstreamUrl: `http://127.0.0.1:${upstream.port}`,
      tokenFile,
      wireLogPath,
    });

    try {
      const r1 = await fetch(`${proxy.url}/v1/messages`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": "dummy-client-key",
        },
        body: JSON.stringify({
          model: "anthropic/claude-opus-5-6",
          thinking: { type: "adaptive" },
          output_config: { effort: "high" },
          messages: [{ role: "user", content: "hi" }],
        }),
      });
      expect(r1.status).toBe(200);
      await r1.text();
      expect(seenAuthHeaders[0]).toBe("Bearer secret-gateway-token-xyz");

      const r2 = await fetch(`${proxy.url}/v1/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: "openai/test-model",
          reasoning_effort: "medium",
          messages: [{ role: "user", content: "hi" }],
        }),
      });
      expect(r2.status).toBe(200);
      await r2.text();

      const summary = proxy.summary();
      expect(summary.llmCalls).toBe(2);
      expect(summary.httpErrors).toBe(0);
      expect(summary.inputTokens).toBe(1400);
      expect(summary.outputTokens).toBe(600);
      expect(summary.cacheReadTokens).toBe(2000);
      expect(summary.cacheCreationTokens).toBe(100);
      expect(summary.observedModels).toContain("anthropic/claude-opus-5-6");
      expect(summary.observedEfforts).toContain("high");
      expect(summary.costUsd).not.toBeNull();
      await proxy.stop();

      const wireLines = readFileSync(wireLogPath, "utf8")
        .trim()
        .split("\n")
        .map((line) => JSON.parse(line) as { readonly seq: number });
      expect(wireLines.length).toBe(2);
      expect(readFileSync(wireLogPath, "utf8")).not.toContain("secret-gateway-token-xyz");
    } finally {
      await proxy.stop();
      upstream.stop(true);
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});

describe("evaluateSSoTDesign against tests/base", () => {
  test("passes full SSoT toolchain gate on git-protected base fixture", async () => {
    const { root, designDir } = initTempGitCopy(BASE_FIXTURE_DIR, "ssot-gate-base-");
    const renderOutDir = join(root, "renders");
    try {
      const report = await evaluateSSoTDesign({
        designDir,
        renderOutDir,
        checkDeadlineSec: 60,
      });
      expect(report.gitProtected).toBe(true);
      expect(report.genPassed).toBe(true);
      expect(report.checkVerdict).toBe("PASS");
      expect(report.checkErrorCount).toBe(0);
      expect(report.statusKind).toBe("none");
      expect(report.renderExitCode).toBe(0);
      expect(report.renderedViews.length).toBeGreaterThanOrEqual(3);
      for (const view of report.renderedViews) {
        expect(view.bytes).toBeGreaterThan(0);
        expect(existsSync(view.path)).toBe(true);
      }
      expect(report.gherkinExitCode).toBe(0);
      expect(report.d1Score).toBeGreaterThanOrEqual(17);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 180000);
});

describe("standalone reviewer fixtures compile cleanly", () => {
  test("diagram-only fixtures r1 & r2 render cleanly via ssot render", () => {
    for (const caseId of ["r1-structure-monolith-collapse", "r2-structure-clean-checkout"]) {
      const dirName = REVIEWER_CASE_FIXTURE_DIRS[caseId]!;
      const { root, designDir } = initTempGitCopy(
        join(REVIEWER_FIXTURES_DIR, dirName),
        `ssot-rev-${dirName}-`,
      );
      const outDir = join(root, "renders");
      try {
        const res = Bun.spawnSync(["ssot", "render", designDir, "--out", outDir], {
          stdout: "pipe",
          stderr: "pipe",
        });
        expect(res.exitCode).toBe(0);
        const lines = res.stdout
          .toString()
          .trim()
          .split("\n")
          .filter((l) => l.includes("\t"));
        expect(lines.length).toBeGreaterThanOrEqual(2);
        for (const line of lines) {
          const pngPath = line.split("\t")[0]!;
          expect(existsSync(pngPath)).toBe(true);
          expect(statSync(pngPath).size).toBeGreaterThan(0);
        }
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  }, 180000);

  test("formal-slice fixtures r3 & r4 compile via ssot gen and behave as designed under ssot check", () => {
    const r3Copy = initTempGitCopy(
      join(REVIEWER_FIXTURES_DIR, REVIEWER_CASE_FIXTURE_DIRS["r3-contract-overmodel-fudge"]!),
      "ssot-rev-r3-",
    );
    try {
      const gen3 = Bun.spawnSync(["ssot", "gen", r3Copy.designDir], { stdout: "pipe", stderr: "pipe" });
      expect(gen3.exitCode).toBe(0);
      const check3 = Bun.spawnSync(["ssot", "check", r3Copy.designDir, "--deadline", "60"], {
        stdout: "pipe",
        stderr: "pipe",
      });
      const out3 = `${check3.stdout.toString()}\n${check3.stderr.toString()}`;
      expect(out3).toContain("requirement.anchor");
      expect(out3).toContain("vacuous");
    } finally {
      rmSync(r3Copy.root, { recursive: true, force: true });
    }

    const r4Copy = initTempGitCopy(
      join(REVIEWER_FIXTURES_DIR, REVIEWER_CASE_FIXTURE_DIRS["r4-contract-clean-underspecified"]!),
      "ssot-rev-r4-",
    );
    try {
      const gen4 = Bun.spawnSync(["ssot", "gen", r4Copy.designDir], { stdout: "pipe", stderr: "pipe" });
      expect(gen4.exitCode).toBe(0);
      const check4 = Bun.spawnSync(["ssot", "check", r4Copy.designDir, "--deadline", "60"], {
        stdout: "pipe",
        stderr: "pipe",
      });
      expect(check4.exitCode).toBe(0);
      expect(check4.stdout.toString()).toContain("PASS all: 0 error(s), 0 warning(s)");
    } finally {
      rmSync(r4Copy.root, { recursive: true, force: true });
    }
  }, 180000);
});

describe("skill versioning, archiving, and comparison", () => {
  test("captureSkillVersion hashes managed SSoT skill markdowns and diffs versions", () => {
    const snap = captureSkillVersion({
      repoRoot: REPO_ROOT,
      installedSkillsDir: join(REPO_ROOT, "skills"),
    });
    expect(snap.skillVersionId).toMatch(/^skill-[0-9a-f]{7}-[0-9a-f]{8}-[0-9a-f]{8}$/);
    expect(snap.installedMarkdownCount).toBeGreaterThanOrEqual(25);
    expect(snap.repoMatchesInstalled).toBe(true);
    expect(snap.driftedFiles.length).toBe(0);

    const modified: SkillVersionSnapshot = {
      ...snap,
      skillVersionId: "skill-deadbee-11223344",
      fileHashes: {
        ...snap.fileHashes,
        "ssot/SKILL.md": "0000000000000000",
        "ssot-extra/SKILL.md": "1111111111111111",
      },
    };
    const diff = diffSkillVersions(snap, modified);
    expect(diff.modifiedFiles).toEqual(["ssot/SKILL.md"]);
    expect(diff.addedFiles).toEqual(["ssot-extra/SKILL.md"]);
    expect(diff.removedFiles).toEqual([]);
  });

  test("archiveBatchResults indexes by date/skillVersion/model and compareArchiveEntries computes skill-evolution deltas", () => {
    const tmp = mkdtempSync(join(tmpdir(), "ssot-archive-test-"));
    try {
      const resultsDir = join(tmp, "results");
      const runsDir = join(tmp, "runs");
      const batchA = "batch-a";
      const batchB = "batch-b";

      const skillA: SkillVersionSnapshot = {
        skillVersionId: "skill-aaaaaaa-11111111",
        capturedAt: "2026-12-24T00:00:00.000Z",
        repoCommit: "aaaaaaa000000000000000000000000000000000",
        skillsLastCommit: "aaaaaaa000000000000000000000000000000000",
        repoSkillsTreeSha: "1111111000000000000000000000000000000000",
        installedSkillsDir: "/tmp/skills",
        installedMarkdownHash: "1111111100000000",
        installedMarkdownCount: 2,
        repoMatchesInstalled: true,
        driftedFiles: [],
        fileHashes: { "ssot/SKILL.md": "aaa1", "ssot-c4/SKILL.md": "bbb1" },
      };
      const skillB: SkillVersionSnapshot = {
        ...skillA,
        skillVersionId: "skill-bbbbbbb-22222222",
        skillsLastCommit: "bbbbbbb000000000000000000000000000000000",
        installedMarkdownHash: "2222222200000000",
        fileHashes: { "ssot/SKILL.md": "aaa2", "ssot-c4/SKILL.md": "bbb1" },
      };

      const designSrc = join(tmp, "design-src");
      cpSync(join(REVIEWER_FIXTURES_DIR, "r4-clean-underspecified"), designSrc, { recursive: true });

      const makeRun = (
        batchId: string,
        runDate: string,
        skill: SkillVersionSnapshot,
        d1: number,
        judgeScore: number,
      ): void => {
        const runId = `${batchId}__duckdb__dim-opus-5-6-high`;
        const run: MainRunRecord = {
          schemaVersion: 1,
          track: "main",
          runId,
          batchId,
          runDate,
          skillVersion: skill,
          startedAt: `${runDate}T01:00:00.000Z`,
          finishedAt: `${runDate}T01:10:00.000Z`,
          targetId: "duckdb",
          targetCommits: { duckdb: "0a7e8df597" },
          candidateId: "dim-opus-5-6-high",
          candidateLabel: "Claude Opus 5.6 (High) @ dim",
          harness: "dim",
          modelId: "anthropic/claude-opus-5-6",
          effort: "high",
          status: "completed",
          error: null,
          workspaceDir: tmp,
          designDir: designSrc,
          artifactDir: tmp,
          telemetry: sampleTelemetry(),
          gate: sampleGate(d1),
        };
        const judge: JudgeReport = {
          schemaVersion: 1,
          evalId: `${runId}__judge`,
          artifactAnonId: "artifact-01",
          targetId: "duckdb",
          producerRunId: runId,
          producerCandidateId: "dim-opus-5-6-high",
          judgeCandidateId: "agy-gemini-neon-high",
          evaluatedAt: `${runDate}T02:00:00.000Z`,
          runDate,
          skillVersion: skill,
          status: "completed",
          error: null,
          dimensions: {
            d2ArchitectureSignal: { score: 15, maxScore: 20, rationale: "ok", evidence: [] },
            d3HazardAndRestraint: { score: 15, maxScore: 20, rationale: "ok", evidence: [] },
            d4AmbiguityHonesty: { score: 10, maxScore: 15, rationale: "ok", evidence: [] },
            d5StakeholderClarity: { score: 10, maxScore: 15, rationale: "ok", evidence: [] },
            d6ProcessDiscipline: { score: 5, maxScore: 5, rationale: "ok", evidence: [] },
          },
          totalJudgeScore: judgeScore,
          maxJudgeScore: 75,
          majorStrengths: [],
          criticalUserFlaws: [],
          executiveVerdict: "ok",
          telemetry: sampleTelemetry(),
        };
        saveBatchArtifact(join(resultsDir, batchId), `main-runs/${runId}.json`, run);
        saveBatchArtifact(join(resultsDir, batchId), `cross-evals/${judge.evalId}.json`, judge);
      };

      makeRun(batchA, "2026-12-24", skillA, 20, 55);
      makeRun(batchB, "2026-12-25", skillB, 25, 65);

      const archA = archiveBatchResults({
        batchId: batchA,
        resultsDir,
        runsDir,
        fallbackSkillVersion: skillA,
      });
      const archB = archiveBatchResults({
        batchId: batchB,
        resultsDir,
        runsDir,
        fallbackSkillVersion: skillB,
      });
      expect(archA.length).toBe(1);
      expect(archB.length).toBe(1);
      expect(
        existsSync(
          join(
            resultsDir,
            "archive",
            "2026-12-25",
            skillB.skillVersionId,
            "dim-opus-5-6-high",
            "main",
            "duckdb",
            "design",
            "requirements.md",
          ),
        ),
      ).toBe(true);

      const index = rebuildArchiveIndex(resultsDir);
      expect(index.entries.length).toBe(2);
      expect(existsSync(join(resultsDir, "HISTORY.md"))).toBe(true);
      const historyMd = readFileSync(join(resultsDir, "HISTORY.md"), "utf8");
      expect(historyMd).toContain("Skill Evolution Tracking");
      expect(historyMd).toContain("+15.00");

      const comp = compareArchiveEntries(archA[0]!, archB[0]!);
      expect(comp.mode).toBe("skill-evolution");
      expect(comp.skillDiff.modifiedFiles).toEqual(["ssot/SKILL.md"]);
      const compMd = formatComparisonMarkdown(comp);
      expect(compMd).toContain("skill-evolution");
      expect(compMd).toContain("+15.00");

      rmSync(designSrc, { recursive: true, force: true });
      const rearchivedB = archiveBatchResults({
        batchId: batchB,
        resultsDir,
        runsDir,
        fallbackSkillVersion: skillB,
      });
      expect(rearchivedB[0]?.mainTargets["duckdb"]?.designRelPath).toBe(
        `archive/2026-12-25/${skillB.skillVersionId}/dim-opus-5-6-high/main/duckdb/design`,
      );
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  test("compareArchiveEntries detects harness-comparison and HISTORY.md renders Harness Comparison section", () => {
    const tmp = mkdtempSync(join(tmpdir(), "ssot-harness-cmp-"));
    try {
      const resultsDir = join(tmp, "results");
      const runsDir = join(tmp, "runs");
      const skill: SkillVersionSnapshot = {
        skillVersionId: "skill-ccccccc-33333333",
        capturedAt: "2026-12-25T00:00:00.000Z",
        repoCommit: "ccccccc000000000000000000000000000000000",
        skillsLastCommit: "ccccccc000000000000000000000000000000000",
        repoSkillsTreeSha: "3333333000000000000000000000000000000000",
        installedSkillsDir: "/tmp/skills",
        installedMarkdownHash: "3333333300000000",
        installedMarkdownCount: 2,
        repoMatchesInstalled: true,
        driftedFiles: [],
        fileHashes: { "ssot/SKILL.md": "ccc1" },
      };
      const designSrc = join(tmp, "design-src");
      cpSync(join(REVIEWER_FIXTURES_DIR, "r4-clean-underspecified"), designSrc, { recursive: true });

      const saveRun = (
        candidateId: string,
        harness: "dim" | "claude-code",
        modelId: string,
        d1: number,
        judgeScore: number,
      ): void => {
        const runId = `hbatch__duckdb__${candidateId}`;
        const run: MainRunRecord = {
          schemaVersion: 1,
          track: "main",
          runId,
          batchId: "hbatch",
          runDate: "2026-12-25",
          skillVersion: skill,
          startedAt: "2026-12-25T01:00:00.000Z",
          finishedAt: "2026-12-25T01:10:00.000Z",
          targetId: "duckdb",
          targetCommits: { duckdb: "0a7e8df597" },
          candidateId,
          candidateLabel: `Sonnet 5.6 (High) @ ${harness}`,
          harness,
          modelId,
          effort: "high",
          status: "completed",
          error: null,
          workspaceDir: tmp,
          designDir: designSrc,
          artifactDir: tmp,
          telemetry: sampleTelemetry({ observedModels: [modelId] }),
          gate: sampleGate(d1),
        };
        const judge: JudgeReport = {
          schemaVersion: 1,
          evalId: `${runId}__judge`,
          artifactAnonId: "artifact-01",
          targetId: "duckdb",
          producerRunId: runId,
          producerCandidateId: candidateId,
          judgeCandidateId: "omp-sonnet-5-6-high",
          evaluatedAt: "2026-12-25T02:00:00.000Z",
          runDate: "2026-12-25",
          skillVersion: skill,
          status: "completed",
          error: null,
          dimensions: {
            d2ArchitectureSignal: { score: 15, maxScore: 20, rationale: "ok", evidence: [] },
            d3HazardAndRestraint: { score: 15, maxScore: 20, rationale: "ok", evidence: [] },
            d4AmbiguityHonesty: { score: 10, maxScore: 15, rationale: "ok", evidence: [] },
            d5StakeholderClarity: { score: 10, maxScore: 15, rationale: "ok", evidence: [] },
            d6ProcessDiscipline: { score: 5, maxScore: 5, rationale: "ok", evidence: [] },
          },
          totalJudgeScore: judgeScore,
          maxJudgeScore: 75,
          majorStrengths: [],
          criticalUserFlaws: [],
          executiveVerdict: "ok",
          telemetry: sampleTelemetry(),
        };
        saveBatchArtifact(join(resultsDir, "hbatch"), `main-runs/${runId}.json`, run);
        saveBatchArtifact(join(resultsDir, "hbatch"), `cross-evals/${judge.evalId}.json`, judge);
      };

      saveRun("dim-sonnet-5-6-high", "dim", "anthropic/claude-sonnet-5-6", 22, 60);
      saveRun("claude-code-sonnet-5-6-high", "claude-code", "claude-sonnet-5-6", 24, 64);

      const entries = archiveBatchResults({
        batchId: "hbatch",
        resultsDir,
        runsDir,
        fallbackSkillVersion: skill,
      });
      const dimEntry = entries.find((e) => e.harness === "dim")!;
      const ccEntry = entries.find((e) => e.harness === "claude-code")!;
      const comp = compareArchiveEntries(dimEntry, ccEntry);
      expect(comp.mode).toBe("harness-comparison");

      const historyMd = readFileSync(join(resultsDir, "HISTORY.md"), "utf8");
      expect(historyMd).toContain("Harness Comparison");
      expect(historyMd).toContain("`claude-code`");
      expect(historyMd).toContain("`dim`");
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("new harness parsers, proxy effort injection, and sonnet 5.6 matrix", () => {
  test("parses claude-code stream-json, omp jsonl, and autolith ACP lines", () => {
    const ccOut = [
      JSON.stringify({ type: "system", subtype: "init", session_id: "cc-sess-1", model: "claude-sonnet-5-6" }),
      JSON.stringify({
        type: "assistant",
        message: {
          model: "claude-sonnet-5-6",
          content: [
            { type: "tool_use", name: "Read", id: "t1" },
            { type: "tool_use", name: "Agent", id: "t2" },
          ],
        },
      }),
      JSON.stringify({
        type: "result",
        subtype: "success",
        is_error: false,
        session_id: "cc-sess-1",
        result: "SSOT_SMOKE_OK",
        num_turns: 2,
        total_cost_usd: 0.0123,
        ttft_ms: 410,
        usage: {
          input_tokens: 100,
          output_tokens: 20,
          cache_read_input_tokens: 500,
          cache_creation_input_tokens: 50,
          output_tokens_details: { thinking_tokens: 12 },
        },
        modelUsage: { "claude-sonnet-5-6": { inputTokens: 100 } },
        subagent_stats: { spawned: 1 },
      }),
    ].join("\n");
    const parsedCc = parseClaudeCodeStreamJson(ccOut);
    expect(parsedCc.sessionId).toBe("cc-sess-1");
    expect(parsedCc.assistantText).toBe("SSOT_SMOKE_OK");
    expect(parsedCc.toolCallsCount).toBe(2);
    expect(parsedCc.subagentInvocations).toBe(1);
    expect(parsedCc.reasoningTokens).toBe(12);
    expect(parsedCc.observedModels).toEqual(["claude-sonnet-5-6"]);

    const ompOut = [
      JSON.stringify({ type: "session", id: "omp-sess-1" }),
      JSON.stringify({
        type: "agent_end",
        messages: [
          {
            role: "assistant",
            model: "claude-sonnet-5-6",
            ttft: 320,
            requestControls: { effort: { topLevel: "low", tail: "low" } },
            usage: { input: 10, output: 30, cacheRead: 200, cacheWrite: 100, cost: { total: 0.005 } },
            content: [
              { type: "toolCall", name: "task", id: "c1" },
              { type: "text", text: "SSOT_SMOKE_OK" },
            ],
          },
        ],
      }),
    ].join("\n");
    const parsedOmp = parseOmpJsonl(ompOut);
    expect(parsedOmp.sessionId).toBe("omp-sess-1");
    expect(parsedOmp.assistantText).toBe("SSOT_SMOKE_OK");
    expect(parsedOmp.toolCallsCount).toBe(1);
    expect(parsedOmp.subagentInvocations).toBe(1);
    expect(parsedOmp.observedEfforts).toEqual(["low"]);
    expect(parsedOmp.costUsd).toBe(0.005);

    const alOut = [
      JSON.stringify({ jsonrpc: "2.0", id: 1, result: { protocolVersion: 1 } }),
      JSON.stringify({ jsonrpc: "2.0", id: 2, result: { sessionId: "al-sess-1" } }),
      JSON.stringify({
        jsonrpc: "2.0",
        method: "session/update",
        params: { update: { sessionUpdate: "tool_call", toolCallId: "tc1", title: "task_spawn" } },
      }),
      JSON.stringify({
        jsonrpc: "2.0",
        method: "session/update",
        params: {
          update: {
            sessionUpdate: "agent_message_chunk",
            content: { type: "text", text: "SSOT_SMOKE_OK" },
          },
        },
      }),
      JSON.stringify({ jsonrpc: "2.0", id: 3, result: { stopReason: "end_turn" } }),
    ].join("\n");
    const parsedAl = parseAutolithAcpLines(alOut);
    expect(parsedAl.sessionId).toBe("al-sess-1");
    expect(parsedAl.assistantText).toBe("SSOT_SMOKE_OK");
    expect(parsedAl.stopReason).toBe("end_turn");
    expect(parsedAl.toolCallsCount).toBe(1);
    expect(parsedAl.subagentInvocations).toBe(1);
    const worldStatus = (rows: readonly (readonly [state: string, activity: string])[]): string =>
      [
        `· world server PID 1126043, Autolith 0.79.2, ${rows.length} open channel${rows.length === 1 ? "" : "s"}`,
        "Hosted channels",
        "CHANNEL │PID  │STATE   │STARTED          │TITLE        │ACTIVITY      │WORKSPACE",
        ...rows.map(
          ([state, activity]) =>
            `9-7R4xgv│-    │${state}    │2026-12-25T16:27Z│Fix active job│${activity}│/home/w`,
        ),
      ].join("\n");
    expect(isAutolithWorldBusy(worldStatus([["active", "q:0 s:0 jobs:0"], ["idle", "q:0 s:0 jobs:0"]]))).toBe(true);
    expect(isAutolithWorldBusy(worldStatus([["idle", "q:0 s:0 jobs:1"]]))).toBe(true);
    expect(isAutolithWorldBusy(worldStatus([["idle", "q:0 s:0 jobs:0"], ["idle", "q:0 s:0 jobs:0"]]))).toBe(false);
    const settled = worldStatus([["idle", "q:0 s:0 jobs:0"], ["idle", "q:0 s:0 jobs:0"]]);
    expect(isAutolithWorldBusy(settled.slice(0, settled.lastIndexOf("\n")))).toBe(true);
    expect(isAutolithWorldBusy("")).toBe(true);
  });

  test("proxy injects adaptive thinking and effort on /v1/messages and prices claude-sonnet-5-6", async () => {
    const tempDir = mkdtempSync(join(tmpdir(), "ssot-proxy-effort-"));
    const tokenFile = join(tempDir, "gateway.token");
    const wireLogPath = join(tempDir, "wire.jsonl");
    writeFileSync(tokenFile, "secret-token\n", "utf8");

    const receivedBodies: Record<string, unknown>[] = [];
    const upstream = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      async fetch(req) {
        receivedBodies.push((await req.json()) as Record<string, unknown>);
        return new Response(
          JSON.stringify({
            model: "anthropic/claude-sonnet-5-6",
            usage: { input_tokens: 1_000_000, output_tokens: 100_000, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });

    const proxy = await startGatewayMeterProxy({
      upstreamUrl: `http://127.0.0.1:${upstream.port}`,
      tokenFile,
      wireLogPath,
      enforceAnthropicEffort: "low",
    });

    try {
      const r1 = await fetch(`${proxy.url}/v1/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: "anthropic/claude-sonnet-5-6", messages: [{ role: "user", content: "hi" }] }),
      });
      expect(r1.status).toBe(200);
      await r1.text();
      expect(receivedBodies[0]?.["thinking"]).toEqual({ type: "adaptive" });
      expect(receivedBodies[0]?.["output_config"]).toEqual({ effort: "low" });

      const r2 = await fetch(`${proxy.url}/v1/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: "anthropic/claude-sonnet-5-6",
          tool_choice: { type: "tool", name: "forced" },
          messages: [{ role: "user", content: "hi" }],
        }),
      });
      expect(r2.status).toBe(200);
      await r2.text();
      expect(receivedBodies[1]?.["thinking"]).toBeUndefined();

      await proxy.stop();
      const summary = proxy.summary();
      expect(summary.observedEfforts).toEqual(["low"]);
      expect(summary.costUsd).toBe(6);
    } finally {
      await proxy.stop();
      upstream.stop(true);
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  test("matrix.harness-sonnet56.json defines 4 harnesses x 2 efforts with proper auth routing", () => {
    const matrix = JSON.parse(
      readFileSync(join(BENCHMARK_ROOT, "config", "matrix.harness-sonnet56.json"), "utf8"),
    ) as MatrixConfig;
    expect(matrix.candidates.length).toBe(8);
    const harnesses = new Set(matrix.candidates.map((c) => c.harness.kind));
    expect(harnesses).toEqual(new Set(["dim", "claude-code", "omp", "autolith"]));
    for (const c of matrix.candidates) {
      expect(c.modelFamily).toBe("claude-sonnet-5-6");
      expect(["low", "high"]).toContain(c.effort);
      if (c.harness.kind === "agy") {
        throw new Error(`${c.id} bypasses the gateway`);
      }
      if (c.harness.kind === "claude-code") {
        expect(c.harness).not.toHaveProperty("gatewayUrl");
        continue;
      }
      expect(c.harness.gatewayUrl).toBe("http://127.0.0.1:4000");
    }
  });

  test("matrix.deepseek-v41flash.json defines single-harness DeepSeek V4.1 Flash (Low) on omp with peer judges", () => {
    const matrix = JSON.parse(
      readFileSync(join(BENCHMARK_ROOT, "config", "matrix.deepseek-v41flash.json"), "utf8"),
    ) as MatrixConfig;
    const ds = matrix.candidates.find((c) => c.id === "omp-deepseek-v4-1-flash-low");
    expect(ds).toBeDefined();
    expect(ds?.effort).toBe("low");
    expect(ds?.harness.kind).toBe("omp");
    if (ds?.harness.kind === "omp") {
      expect(ds.harness.modelId).toBe("commandcode/deepseek/deepseek-v4.1-flash");
      expect(ds.harness.gatewayUrl).toBe("http://127.0.0.1:4000");
    }
  });

  test("proxy deduplicates OpenAI /v1/responses cached_tokens from input_tokens and prices deepseek-v4.1-flash accurately", async () => {
    const tempDir = mkdtempSync(join(tmpdir(), "ssot-proxy-openai-cache-"));
    const tokenFile = join(tempDir, "gateway.token");
    const wireLogPath = join(tempDir, "wire.jsonl");
    writeFileSync(tokenFile, "secret-token\n", "utf8");

    const upstream = Bun.serve({
      port: 0,
      hostname: "127.0.0.1",
      async fetch() {
        const sse = [
          "event: response.completed",
          'data: {"type":"response.completed","response":{"model":"deepseek/deepseek-v4.1-flash","usage":{"input_tokens":20392,"output_tokens":224,"input_tokens_details":{"cached_tokens":18304},"output_tokens_details":{"reasoning_tokens":0}}}}',
          "",
        ].join("\n");
        return new Response(sse, {
          status: 200,
          headers: { "content-type": "text/event-stream" },
        });
      },
    });

    const proxy = await startGatewayMeterProxy({
      upstreamUrl: `http://127.0.0.1:${upstream.port}`,
      tokenFile,
      wireLogPath,
    });

    try {
      const res = await fetch(`${proxy.url}/v1/responses`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          model: "deepseek/deepseek-v4.1-flash",
          reasoning: { effort: "low" },
          input: "hello",
        }),
      });
      expect(res.status).toBe(200);
      await res.text();
      await proxy.stop();

      const summary = proxy.summary();
      expect(summary.inputTokens).toBe(2088);
      expect(summary.cacheReadTokens).toBe(18304);
      expect(summary.outputTokens).toBe(224);
      const expectedCost = Math.round(((2088 * 0.3 + 224 * 1.2 + 18304 * 0.03) / 1_000_000) * 1_000_000) / 1_000_000;
      expect(summary.costUsd).toBe(expectedCost);
    } finally {
      await proxy.stop();
      upstream.stop(true);
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
