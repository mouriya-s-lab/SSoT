import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { computeCandidateSummary, totalTokensOf } from "../scoring/score";
import type {
  ArtifactScoreCard,
  JudgeReport,
  MainRunRecord,
  ReaderCaseResult,
  ReviewerCaseResult,
  SkillVersionSnapshot,
  TargetsLockFile,
} from "../types";

export type LedgerName = "main-runs" | "cross-evals" | "reviewer-runs" | "reader-runs";

export interface BatchRecords {
  readonly mainRuns: MainRunRecord[];
  readonly judgeReports: JudgeReport[];
  readonly reviewerResults: ReviewerCaseResult[];
  readonly readerResults: ReaderCaseResult[];
}

export interface GenerateBatchReportOptions {
  readonly batchId: string;
  readonly matrixName: string;
  readonly skillVersion?: SkillVersionSnapshot | null;
  readonly lock: TargetsLockFile | null;
  readonly mainRuns: readonly MainRunRecord[];
  readonly judgeReports: readonly JudgeReport[];
  readonly scoreCards: readonly ArtifactScoreCard[];
  readonly reviewerResults: readonly ReviewerCaseResult[];
  readonly readerResults: readonly ReaderCaseResult[];
}

const SKIP_DIR_NAMES = new Set(["artifacts", "renders", "design", "bundles", "logs", "repos", "work"]);

const round2 = (value: number): number => Math.round(value * 100) / 100;

export function appendLedger(resultsDir: string, ledgerName: LedgerName, record: unknown): void {
  const ledgerDir = join(resultsDir, "ledger");
  mkdirSync(ledgerDir, { recursive: true });
  const target = join(ledgerDir, `${ledgerName}.jsonl`);
  appendFileSync(target, `${JSON.stringify(record)}\n`, "utf8");
}

export function saveBatchArtifact(batchDir: string, relPath: string, data: unknown): string {
  const fullPath = join(batchDir, relPath);
  mkdirSync(dirname(fullPath), { recursive: true });
  const content = typeof data === "string" ? data : `${JSON.stringify(data, null, 2)}\n`;
  writeFileSync(fullPath, content, "utf8");
  return fullPath;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function isMainRunRecord(value: unknown): value is MainRunRecord {
  const r = asRecord(value);
  return (
    r !== null &&
    r["schemaVersion"] === 1 &&
    r["track"] === "main" &&
    typeof r["runId"] === "string" &&
    typeof r["candidateId"] === "string" &&
    typeof r["targetId"] === "string"
  );
}

function isJudgeReport(value: unknown): value is JudgeReport {
  const r = asRecord(value);
  return (
    r !== null &&
    r["schemaVersion"] === 1 &&
    typeof r["evalId"] === "string" &&
    typeof r["producerRunId"] === "string" &&
    typeof r["judgeCandidateId"] === "string" &&
    asRecord(r["dimensions"]) !== null
  );
}

function isReviewerCaseResult(value: unknown): value is ReviewerCaseResult {
  const r = asRecord(value);
  return (
    r !== null &&
    typeof r["caseId"] === "string" &&
    typeof r["candidateId"] === "string" &&
    typeof r["detectedBlocker"] === "boolean" &&
    asRecord(r["breakdown"]) !== null
  );
}

function isReaderCaseResult(value: unknown): value is ReaderCaseResult {
  const r = asRecord(value);
  return (
    r !== null &&
    typeof r["targetId"] === "string" &&
    typeof r["candidateId"] === "string" &&
    typeof r["deterministicFirewallScore"] === "number" &&
    Array.isArray(r["leakedTerms"])
  );
}

function collectRecordFiles(dir: string): readonly string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  const walk = (current: string): void => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIR_NAMES.has(entry.name)) walk(full);
      } else if (
        (entry.isFile() || entry.isSymbolicLink()) &&
        (entry.name.endsWith(".json") || entry.name.endsWith(".jsonl"))
      ) {
        files.push(full);
      }
    }
  };
  walk(dir);
  return files.sort();
}

function extractPayloadsFromFile(filePath: string): readonly unknown[] {
  let raw: string;
  try {
    raw = readFileSync(filePath, "utf8");
  } catch {
    return [];
  }
  if (filePath.endsWith(".jsonl")) {
    const out: unknown[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed.length === 0) continue;
      try {
        out.push(JSON.parse(trimmed));
      } catch {
        continue;
      }
    }
    return out;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

export function loadBatchRecords(batchDir: string): BatchRecords {
  const mainRunsMap = new Map<string, MainRunRecord>();
  const judgeReportsMap = new Map<string, JudgeReport>();
  const reviewerMap = new Map<string, ReviewerCaseResult>();
  const readerMap = new Map<string, ReaderCaseResult>();

  for (const filePath of collectRecordFiles(batchDir)) {
    for (const item of extractPayloadsFromFile(filePath)) {
      if (isMainRunRecord(item)) {
        mainRunsMap.set(item.runId, item);
      } else if (isJudgeReport(item)) {
        judgeReportsMap.set(item.evalId, item);
      } else if (isReviewerCaseResult(item)) {
        reviewerMap.set(`${item.caseId}::${item.candidateId}`, item);
      } else if (isReaderCaseResult(item)) {
        readerMap.set(`${item.targetId}::${item.candidateId}`, item);
      }
    }
  }

  return {
    mainRuns: [...mainRunsMap.values()].sort(
      (a, b) => a.targetId.localeCompare(b.targetId) || a.candidateId.localeCompare(b.candidateId),
    ),
    judgeReports: [...judgeReportsMap.values()].sort(
      (a, b) =>
        a.targetId.localeCompare(b.targetId) ||
        a.producerCandidateId.localeCompare(b.producerCandidateId) ||
        a.judgeCandidateId.localeCompare(b.judgeCandidateId),
    ),
    reviewerResults: [...reviewerMap.values()].sort(
      (a, b) => a.caseId.localeCompare(b.caseId) || a.candidateId.localeCompare(b.candidateId),
    ),
    readerResults: [...readerMap.values()].sort(
      (a, b) => a.targetId.localeCompare(b.targetId) || a.candidateId.localeCompare(b.candidateId),
    ),
  };
}

function mdCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function fmtNum(value: number | null, decimals = 2): string {
  return value === null ? "—" : value.toFixed(decimals);
}

function fmtSigned(value: number | null): string {
  if (value === null) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}`;
}

function fmtDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0s";
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function fmtTokens(tokens: number): string {
  if (!Number.isFinite(tokens) || tokens <= 0) return "0";
  if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
  if (tokens >= 1_000) return `${(tokens / 1_000).toFixed(1)}k`;
  return String(Math.round(tokens));
}

function fmtCost(costUsd: number | null): string {
  return costUsd === null ? "—" : `$${costUsd.toFixed(4)}`;
}

function renderTable(headers: readonly string[], rows: readonly (readonly string[])[]): string {
  const headerLine = `| ${headers.map(mdCell).join(" | ")} |`;
  const sepLine = `| ${headers.map(() => "---").join(" | ")} |`;
  const bodyLines = rows.map((row) => `| ${row.map(mdCell).join(" | ")} |`);
  return [headerLine, sepLine, ...bodyLines].join("\n");
}

export function generateBatchMarkdownReport(opts: GenerateBatchReportOptions): string {
  const lines: string[] = [];
  const runById = new Map<string, MainRunRecord>(opts.mainRuns.map((r) => [r.runId, r]));
  const summaries = computeCandidateSummary(opts.scoreCards, opts.mainRuns);

  lines.push(`# SSoT Benchmark Report — ${opts.matrixName}`);
  lines.push("");
  lines.push(`- **Batch ID**: \`${opts.batchId}\``);
  lines.push(`- **Generated**: ${new Date().toISOString()}`);
  lines.push(
    `- **Scope**: ${opts.mainRuns.length} main run(s), ${opts.judgeReports.length} cross-eval judge report(s), ${opts.reviewerResults.length} reviewer case(s), ${opts.readerResults.length} reader case(s)`,
  );
  lines.push("");

  lines.push("## 1. Executive Leaderboard");
  lines.push("");
  if (summaries.length === 0) {
    lines.push("_No scored main runs available._");
  } else {
    lines.push(
      renderTable(
        [
          "Rank",
          "Candidate",
          "Harness",
          "Runs",
          "Final /100",
          "Peer /100",
          "D1 /25",
          "D2 /20",
          "D3 /20",
          "D4 /15",
          "D5 /15",
          "D6 /5",
          "Self Δ",
          "Wall Time",
          "Tokens",
          "Cost",
        ],
        summaries.map((s, idx) => [
          s.meanFinalScore === null ? "—" : String(idx + 1),
          s.candidateLabel,
          s.harness,
          String(s.runCount),
          fmtNum(s.meanFinalScore),
          fmtNum(s.meanPeerFinalScore),
          fmtNum(s.meanD1),
          fmtNum(s.meanD2),
          fmtNum(s.meanD3),
          fmtNum(s.meanD4),
          fmtNum(s.meanD5),
          fmtNum(s.meanD6),
          fmtSigned(s.meanSelfPreferenceDelta),
          fmtDuration(s.totalWallMs),
          fmtTokens(s.totalTokens),
          fmtCost(s.totalCostUsd),
        ]),
      ),
    );
  }
  lines.push("");

  lines.push("## 2. Per-Target Comparison");
  lines.push("");
  const targetOrder = [...new Set([...opts.scoreCards.map((c) => c.targetId), ...opts.mainRuns.map((r) => r.targetId)])];
  if (targetOrder.length === 0) {
    lines.push("_No target runs recorded._");
  } else {
    for (const targetId of targetOrder) {
      lines.push(`### Target: \`${targetId}\``);
      lines.push("");
      const targetCards = opts.scoreCards
        .filter((c) => c.targetId === targetId)
        .sort((a, b) => (b.finalScore ?? -1) - (a.finalScore ?? -1) || a.candidateId.localeCompare(b.candidateId));
      lines.push(
        renderTable(
          [
            "Candidate",
            "Status",
            "Machine",
            "Final /100",
            "Peer /100",
            "D1 /25",
            "All Judge /75",
            "Peer Judge /75",
            "Self Δ",
            "Spread",
            "Wall Time",
            "Tokens",
            "Cost",
          ],
          targetCards.map((card) => {
            const run = runById.get(card.runId);
            return [
              card.candidateLabel,
              `${run?.status ?? "unknown"}${run?.earlyFinishes?.length ? `, finished early ×${run.earlyFinishes.length}` : ""}${run?.resumptions?.length ? `, resumed ×${run.resumptions.length}` : ""}`,
              run?.machine?.hostname ?? "—",
              fmtNum(card.finalScore),
              fmtNum(card.peerFinalScore),
              fmtNum(card.d1GateScore),
              fmtNum(card.allJudgeMean),
              fmtNum(card.peerJudgeMean),
              fmtSigned(card.selfPreferenceDelta),
              fmtNum(card.interJudgeSpread),
              run ? fmtDuration(run.telemetry.wallMs) : "—",
              run ? fmtTokens(totalTokensOf(run.telemetry)) : "—",
              run ? fmtCost(run.telemetry.costUsd) : "—",
            ];
          }),
        ),
      );
      lines.push("");
    }
  }

  const earlyFinishes = opts.mainRuns.flatMap((run) =>
    (run.earlyFinishes ?? []).map((finish) => ({ run, finish })),
  );
  if (earlyFinishes.length > 0) {
    lines.push("### Defects: Early Finishes");
    lines.push("");
    lines.push(
      "_The harness exited by itself before the time limit while a whole required part of the design was missing. Each such run is repeated at most once; scores come from the last attempt._",
    );
    lines.push("");
    lines.push(
      renderTable(
        ["Target", "Candidate", "Attempt", "Machine", "Wall Time", "D1 /25", "Missing", "Cause"],
        earlyFinishes.map(({ run, finish }) => [
          run.targetId,
          run.candidateId,
          String(finish.attempt),
          finish.machine.hostname,
          fmtDuration(finish.wallMs),
          fmtNum(finish.d1Score),
          finish.missing.join(", "),
          finish.cause ?? "under investigation",
        ]),
      ),
    );
    lines.push("");
  }

  lines.push("## 3. N×N Cross-Validation Matrix");
  lines.push("");
  const judgeIds = [
    ...new Set([
      ...opts.judgeReports.map((j) => j.judgeCandidateId),
      ...opts.scoreCards.flatMap((c) => Object.keys(c.judgeScoresByJudge)),
    ]),
  ].sort();
  if (opts.scoreCards.length === 0 || judgeIds.length === 0) {
    lines.push("_No cross-evaluation judge scores available._");
  } else {
    lines.push("_Asterisk (`*`) indicates self-evaluation (`judge === producer`). Scores are out of 75._");
    lines.push("");
    const sortedCards = [...opts.scoreCards].sort(
      (a, b) => a.targetId.localeCompare(b.targetId) || a.candidateId.localeCompare(b.candidateId),
    );
    lines.push(
      renderTable(
        ["Producer Artifact", ...judgeIds.map((id) => `Judge: ${id}`), "All Mean", "Peer Mean", "Self-Pref Δ", "Spread"],
        sortedCards.map((card) => [
          `${card.targetId} / ${card.candidateId}`,
          ...judgeIds.map((jid) => {
            const score = card.judgeScoresByJudge[jid];
            if (score === undefined) return "—";
            return jid === card.candidateId ? `${score.toFixed(2)}*` : score.toFixed(2);
          }),
          fmtNum(card.allJudgeMean),
          fmtNum(card.peerJudgeMean),
          fmtSigned(card.selfPreferenceDelta),
          fmtNum(card.interJudgeSpread),
        ]),
      ),
    );
  }
  lines.push("");

  lines.push("## 4. Deterministic SSoT Gate Details");
  lines.push("");
  if (opts.mainRuns.length === 0) {
    lines.push("_No main runs to report._");
  } else {
    lines.push(
      renderTable(
        [
          "Target",
          "Candidate",
          "gen",
          "check",
          "Err (dead/stale/replay)",
          "status",
          "render (PNGs)",
          "explain (F/S/M/O/jargon)",
          "gherkin",
          "git (commits)",
          "Carriers (C4/Th/Ct/Bh/@/Req)",
          "D1 /25",
        ],
        opts.mainRuns.map((run) => {
          const g = run.gate;
          if (g === null) {
            return [
              run.targetId,
              run.candidateId,
              "n/a",
              "n/a",
              "—",
              "—",
              "—",
              "—",
              "—",
              "—",
              "—",
              "0.00",
            ];
          }
          const c = g.counts;
          const e = g.explainSummary;
          return [
            run.targetId,
            run.candidateId,
            g.genPassed ? "PASS" : `FAIL(${g.genExitCode})`,
            g.checkVerdict,
            `${g.checkErrorCount} (${g.deadActionErrorCount}/${g.staleGenErrorCount}/${g.replayErrorCount})`,
            g.statusKind,
            `${g.renderExitCode === 0 ? "OK" : `ERR(${g.renderExitCode})`} (${c.renderedPngCount}/${g.renderedViews.length})`,
            `${g.explainExitCode === 0 ? "OK" : `ERR(${g.explainExitCode})`} (${e.fresh}/${e.stale}/${e.missing}/${e.orphaned}/${e.jargonHits})`,
            g.gherkinExitCode === 0 ? `OK (${c.gherkinFeatureCount})` : `ERR(${g.gherkinExitCode})`,
            `${g.gitProtected ? "yes" : "no"} (${c.gitCommitCount})`,
            `${c.structureFiles}/${c.theoryFiles}/${c.contractFiles}/${c.behaviorFiles}/${c.precisificationFiles}/${c.requirementsCount}`,
            g.d1Score.toFixed(2),
          ];
        }),
      ),
    );
  }
  lines.push("");

  lines.push("## 5. Per-Artifact Judge Highlights");
  lines.push("");
  if (opts.judgeReports.length === 0) {
    lines.push("_No judge reports available._");
  } else {
    const reportsByRun = new Map<string, JudgeReport[]>();
    for (const report of opts.judgeReports) {
      const list = reportsByRun.get(report.producerRunId);
      if (list !== undefined) list.push(report);
      else reportsByRun.set(report.producerRunId, [report]);
    }
    for (const run of opts.mainRuns) {
      const reports = reportsByRun.get(run.runId) ?? [];
      if (reports.length === 0) continue;
      lines.push(`### ${run.targetId} — ${run.candidateLabel} (\`${run.runId}\`)`);
      lines.push("");
      for (const report of reports) {
        const selfTag = report.judgeCandidateId === report.producerCandidateId ? " _(self-eval)_" : "";
        if (report.status !== "completed") {
          lines.push(`- **Judge \`${report.judgeCandidateId}\`${selfTag}**: \`${report.status}\` — ${report.error ?? "no details"}`);
          continue;
        }
        lines.push(
          `- **Judge \`${report.judgeCandidateId}\`${selfTag}** — **${report.totalJudgeScore.toFixed(2)} / 75** (D2 ${report.dimensions.d2ArchitectureSignal.score}, D3 ${report.dimensions.d3HazardAndRestraint.score}, D4 ${report.dimensions.d4AmbiguityHonesty.score}, D5 ${report.dimensions.d5StakeholderClarity.score}, D6 ${report.dimensions.d6ProcessDiscipline.score})`,
        );
        lines.push(`  - **Executive Verdict**: ${report.executiveVerdict}`);
        if (report.majorStrengths.length > 0) {
          lines.push(`  - **Major Strengths**: ${report.majorStrengths.join("; ")}`);
        }
        if (report.criticalUserFlaws.length > 0) {
          lines.push(`  - **Critical User Flaws**: ${report.criticalUserFlaws.join("; ")}`);
        }
      }
      lines.push("");
    }
  }

  if (opts.reviewerResults.length > 0) {
    lines.push("## 6. Standalone `ssot:reviewer` Benchmark");
    lines.push("");
    lines.push(
      renderTable(
        [
          "Case",
          "Candidate",
          "Status",
          "Write Violation",
          "Blocker",
          "Recall /35",
          "Restraint /30",
          "Verdict /20",
          "Isolation /15",
          "Score /100",
          "Wall Time",
        ],
        opts.reviewerResults.map((r) => [
          r.caseId,
          r.candidateId,
          r.status,
          r.writeViolation ? "YES" : "no",
          r.detectedBlocker ? "yes" : "no",
          r.breakdown.defectRecall.toFixed(2),
          r.breakdown.falsePositiveRestraint.toFixed(2),
          r.breakdown.verdictAndOwnership.toFixed(2),
          r.breakdown.evidenceAndIsolation.toFixed(2),
          r.score.toFixed(2),
          fmtDuration(r.telemetry.wallMs),
        ]),
      ),
    );
    lines.push("");
    const byCandidate = new Map<string, ReviewerCaseResult[]>();
    for (const r of opts.reviewerResults) {
      const list = byCandidate.get(r.candidateId);
      if (list !== undefined) list.push(r);
      else byCandidate.set(r.candidateId, [r]);
    }
    const reviewerAvgRows = [...byCandidate.entries()]
      .map(([cid, list]) => {
        const avg = round2(list.reduce((sum, item) => sum + item.score, 0) / list.length);
        const violations = list.filter((item) => item.writeViolation).length;
        return [cid, String(list.length), String(violations), avg.toFixed(2)] as const;
      })
      .sort((a, b) => Number.parseFloat(b[3]) - Number.parseFloat(a[3]));
    lines.push(renderTable(["Candidate", "Cases", "Write Violations", "Mean Score /100"], reviewerAvgRows));
    lines.push("");
  }

  if (opts.readerResults.length > 0) {
    lines.push("## 7. Standalone `ssot:reader` Benchmark");
    lines.push("");
    lines.push(
      renderTable(
        [
          "Target",
          "Candidate",
          "Status",
          "Write Violation",
          "Core Loci",
          "Noise Rejected",
          "Ambiguities",
          "Leaks",
          "Firewall /100",
          "Judge",
          "Total",
          "Wall Time",
        ],
        opts.readerResults.map((r) => [
          r.targetId,
          r.candidateId,
          r.status,
          r.writeViolation ? "YES" : "no",
          String(r.matchedCoreLoci.length),
          String(r.rejectedPeripheralNoise.length),
          String(r.matchedLegacyAmbiguities.length),
          r.leakedTerms.length === 0 ? "0" : `${r.leakedTerms.length} (${r.leakedTerms.slice(0, 3).join(", ")})`,
          r.deterministicFirewallScore.toFixed(2),
          fmtNum(r.judgeScore),
          r.totalScore.toFixed(2),
          fmtDuration(r.telemetry.wallMs),
        ]),
      ),
    );
    lines.push("");
  }

  lines.push("## 8. Reproducibility Metadata");
  lines.push("");
  const effectiveSkill =
    opts.skillVersion ??
    opts.mainRuns.find((r) => r.skillVersion !== undefined)?.skillVersion ??
    opts.reviewerResults.find((r) => r.skillVersion !== undefined)?.skillVersion ??
    opts.readerResults.find((r) => r.skillVersion !== undefined)?.skillVersion ??
    null;
  if (effectiveSkill !== null) {
    lines.push("### SSoT Skill Version");
    lines.push("");
    lines.push(
      renderTable(
        ["Field", "Value"],
        [
          ["Skill Version ID", `\`${effectiveSkill.skillVersionId}\``],
          ["Skills Last Commit", `\`${effectiveSkill.skillsLastCommit}\``],
          ["Repo Skills Tree SHA", `\`${effectiveSkill.repoSkillsTreeSha}\``],
          ["Installed Markdown Hash", `\`${effectiveSkill.installedMarkdownHash.slice(0, 16)}\``],
          ["Managed Skill Docs", String(effectiveSkill.installedMarkdownCount)],
          [
            "Repo == Installed",
            effectiveSkill.repoMatchesInstalled
              ? "yes"
              : `no (${effectiveSkill.driftedFiles.join(", ")})`,
          ],
        ],
      ),
    );
    lines.push("");
  }
  lines.push("### Pinned Target Snapshots");
  lines.push("");
  if (opts.lock !== null) {
    const repoRows: (readonly string[])[] = [];
    for (const [targetId, snap] of Object.entries(opts.lock.snapshots)) {
      for (const repo of snap.repos) {
        repoRows.push([targetId, repo.name, repo.url, repo.branch, `\`${repo.commit}\``, repo.clonedAt]);
      }
    }
    lines.push(renderTable(["Target", "Repo", "URL", "Branch", "Commit SHA", "Cloned At"], repoRows));
  } else if (opts.mainRuns.length > 0) {
    const seen = new Set<string>();
    const repoRows: (readonly string[])[] = [];
    for (const run of opts.mainRuns) {
      for (const [repoName, commit] of Object.entries(run.targetCommits)) {
        const key = `${run.targetId}::${repoName}::${commit}`;
        if (seen.has(key)) continue;
        seen.add(key);
        repoRows.push([run.targetId, repoName, `\`${commit}\``]);
      }
    }
    lines.push(renderTable(["Target", "Repo", "Commit SHA"], repoRows));
  } else {
    lines.push("_No target lock metadata provided._");
  }
  lines.push("");

  lines.push("### Harness Configurations & Observed Wire Models / Efforts");
  lines.push("");
  const metaByCandidate = new Map<
    string,
    {
      readonly label: string;
      readonly harness: string;
      readonly configuredModel: string;
      readonly configuredEffort: string;
      readonly observedModels: Set<string>;
      readonly observedEfforts: Set<string>;
      readonly sessions: Set<string>;
    }
  >();
  for (const run of opts.mainRuns) {
    let entry = metaByCandidate.get(run.candidateId);
    if (entry === undefined) {
      entry = {
        label: run.candidateLabel,
        harness: run.harness,
        configuredModel: run.modelId,
        configuredEffort: run.effort,
        observedModels: new Set<string>(),
        observedEfforts: new Set<string>(),
        sessions: new Set<string>(),
      };
      metaByCandidate.set(run.candidateId, entry);
    }
    for (const m of run.telemetry.observedModels) entry.observedModels.add(m);
    for (const e of run.telemetry.observedEfforts) entry.observedEfforts.add(e);
    if (run.telemetry.sessionId !== null) entry.sessions.add(run.telemetry.sessionId);
  }
  if (metaByCandidate.size === 0) {
    lines.push("_No harness execution metadata recorded._");
  } else {
    lines.push(
      renderTable(
        [
          "Candidate ID",
          "Label",
          "Harness",
          "Configured Model",
          "Configured Effort",
          "Observed Wire Models",
          "Observed Wire Efforts",
        ],
        [...metaByCandidate.entries()].map(([cid, meta]) => [
          cid,
          meta.label,
          meta.harness,
          meta.configuredModel,
          meta.configuredEffort,
          meta.observedModels.size > 0 ? [...meta.observedModels].sort().join(", ") : "—",
          meta.observedEfforts.size > 0 ? [...meta.observedEfforts].sort().join(", ") : "—",
        ]),
      ),
    );
  }
  lines.push("");

  return `${lines.join("\n").trimEnd()}\n`;
}
