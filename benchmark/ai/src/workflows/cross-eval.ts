import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { agentDir } from "../targets/agent-dir";
import { runWithHarness } from "../harness/adapter";
import { buildCrossJudgePrompt } from "../prompts/cross-judge";
import { appendLedger, saveBatchArtifact } from "../records/store";
import { parseJudgeJson } from "../scoring/score";
import type {
  CandidateSpec,
  HarnessTelemetry,
  JudgeReport,
  MainRunRecord,
  MatrixConfig,
  SkillVersionSnapshot,
  SSoTGateReport,
  TargetId,
  TargetSpec,
  TargetsConfig,
} from "../types";
import { isoDateOf } from "../versioning/skill-version";

export interface CrossEvalOptions {
  readonly matrix: MatrixConfig;
  readonly targets: TargetsConfig;
  readonly mainRuns: readonly MainRunRecord[];
  readonly batchId: string;
  readonly runsDir: string;
  readonly resultsDir: string;
  readonly skillVersion?: SkillVersionSnapshot;
  readonly judgeFilter?: readonly string[];
  readonly concurrency?: number;
}

interface AnonymizedBundle {
  readonly artifactAnonId: string;
  readonly run: MainRunRecord;
  readonly target: TargetSpec;
  readonly bundleDir: string;
  readonly renderedPngPaths: readonly string[];
}

interface JudgeJob {
  readonly bundle: AnonymizedBundle;
  readonly judge: CandidateSpec;
}

async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const capped = Math.max(1, Math.min(limit, items.length || 1));
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function next(): Promise<void> {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      const item = items[idx];
      if (item !== undefined) {
        results[idx] = await worker(item);
      }
    }
  }

  await Promise.all(Array.from({ length: capped }, () => next()));
  return results;
}

function deterministicBlindOrderKey(run: MainRunRecord, batchId: string): string {
  const digest = createHash("sha256")
    .update(`${batchId}:${run.targetId}:${run.runId}`)
    .digest("hex");
  return `${run.targetId}:${digest}`;
}

function producerTokens(run: MainRunRecord): readonly string[] {
  return [
    run.designDir,
    run.workspaceDir,
    run.artifactDir,
    dirname(run.workspaceDir),
    dirname(run.artifactDir),
    run.runId,
    run.candidateId,
    run.candidateLabel,
    run.modelId,
    basename(run.modelId),
  ];
}

function redactProducer(text: string, run: MainRunRecord, artifactAnonId: string): string {
  let cleaned = text;
  for (const token of producerTokens(run)) {
    cleaned = cleaned.split(token).join(artifactAnonId);
  }
  return cleaned;
}

function assertBundleIsBlind(bundleDir: string, run: MainRunRecord): void {
  const tokens = producerTokens(run);
  const leaks: string[] = [];
  for (const entry of readdirSync(bundleDir, { recursive: true, withFileTypes: true })) {
    const fullPath = join(entry.parentPath, entry.name);
    const relPath = relative(bundleDir, fullPath);
    const content = entry.isFile() ? readFileSync(fullPath, "latin1") : "";
    if (tokens.some((token) => relPath.includes(token) || content.includes(token))) {
      leaks.push(relPath);
    }
  }
  if (leaks.length > 0) {
    throw new Error(`Blind bundle for ${run.runId} reveals its producer in: ${leaks.join(", ")}`);
  }
}

function sanitizeGateReport(
  gate: SSoTGateReport | null,
  artifactAnonId: string,
  run: MainRunRecord,
): Record<string, unknown> {
  if (!gate) {
    return {
      artifactAnonId,
      available: false,
      note: "SSoT gate report unavailable for this artifact.",
    };
  }
  const redact = (text: string): string =>
    redactProducer(text, run, artifactAnonId).replace(
      /\S*(\n\.\.\. \[truncated\] \.\.\.\n)\S*/g,
      "$1",
    );

  return {
    artifactAnonId,
    evaluatedAt: gate.evaluatedAt,
    gitProtected: gate.gitProtected,
    genExitCode: gate.genExitCode,
    genPassed: gate.genPassed,
    checkExitCode: gate.checkExitCode,
    checkVerdict: gate.checkVerdict,
    checkErrorCount: gate.checkErrorCount,
    checkWarningCount: gate.checkWarningCount,
    checkInfoCount: gate.checkInfoCount,
    deadActionErrorCount: gate.deadActionErrorCount,
    staleGenErrorCount: gate.staleGenErrorCount,
    replayErrorCount: gate.replayErrorCount,
    statusExitCode: gate.statusExitCode,
    statusKind: gate.statusKind,
    renderExitCode: gate.renderExitCode,
    renderedViews: gate.renderedViews.map((view) => ({
      id: view.id,
      path: `renders/${basename(view.path)}`,
      bytes: view.bytes,
    })),
    explainExitCode: gate.explainExitCode,
    explainSummary: gate.explainSummary,
    gherkinExitCode: gate.gherkinExitCode,
    counts: gate.counts,
    checkOutputSnippet: redact(gate.checkOutputSnippet),
    statusOutputSnippet: redact(gate.statusOutputSnippet),
    explainOutputSnippet: redact(gate.explainOutputSnippet),
    d1Score: gate.d1Score,
    d1Breakdown: gate.d1Breakdown,
  };
}

function copyDesignWithoutGit(srcDesignDir: string, destDesignDir: string): void {
  mkdirSync(destDesignDir, { recursive: true });
  for (const entry of readdirSync(srcDesignDir)) {
    if (entry === ".git") {
      continue;
    }
    cpSync(join(srcDesignDir, entry), join(destDesignDir, entry), { recursive: true });
  }
}

function collectPngFiles(rendersDir: string): string[] {
  if (!existsSync(rendersDir)) {
    return [];
  }
  const pngs: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".png")) {
        pngs.push(fullPath);
      }
    }
  };
  walk(rendersDir);
  return pngs.sort();
}

export function prepareBlindBundle(
  run: MainRunRecord,
  target: TargetSpec,
  artifactAnonId: string,
  bundleDir: string,
  artifactDir: string,
): AnonymizedBundle | null {
  const archivedDesign = join(artifactDir, "design");
  const sourceDesign = existsSync(archivedDesign) ? archivedDesign : run.designDir;
  if (!existsSync(sourceDesign)) {
    return null;
  }

  if (existsSync(bundleDir)) {
    rmSync(bundleDir, { recursive: true, force: true });
  }
  mkdirSync(bundleDir, { recursive: true });

  copyDesignWithoutGit(sourceDesign, join(bundleDir, "design"));

  const srcRenders = join(artifactDir, "renders");
  const destRenders = join(bundleDir, "renders");
  mkdirSync(destRenders, { recursive: true });
  if (existsSync(srcRenders)) {
    cpSync(srcRenders, destRenders, { recursive: true });
  }

  const srcGherkin = join(artifactDir, "gherkin");
  const destGherkin = join(bundleDir, "gherkin");
  mkdirSync(destGherkin, { recursive: true });
  if (existsSync(srcGherkin)) {
    for (const entry of readdirSync(srcGherkin)) {
      writeFileSync(
        join(destGherkin, entry),
        redactProducer(readFileSync(join(srcGherkin, entry), "utf8"), run, artifactAnonId),
        "utf8",
      );
    }
  }

  const sanitizedGate = sanitizeGateReport(run.gate, artifactAnonId, run);
  writeFileSync(
    join(bundleDir, "gate-report.json"),
    JSON.stringify(sanitizedGate, null, 2) + "\n",
    "utf8",
  );

  assertBundleIsBlind(bundleDir, run);

  const renderedPngPaths = collectPngFiles(destRenders);

  return {
    artifactAnonId,
    run,
    target,
    bundleDir,
    renderedPngPaths,
  };
}

function mergeTelemetry(first: HarnessTelemetry, second: HarnessTelemetry): HarnessTelemetry {
  const models = Array.from(new Set([...first.observedModels, ...second.observedModels]));
  const efforts = Array.from(new Set([...first.observedEfforts, ...second.observedEfforts]));
  const costUsd =
    first.costUsd !== null || second.costUsd !== null
      ? (first.costUsd ?? 0) + (second.costUsd ?? 0)
      : null;
  const avgTtftMs =
    first.avgTtftMs !== null && second.avgTtftMs !== null
      ? Math.round((first.avgTtftMs + second.avgTtftMs) / 2)
      : first.avgTtftMs ?? second.avgTtftMs;

  return {
    sessionId: second.sessionId ?? first.sessionId,
    wallMs: first.wallMs + second.wallMs,
    startupMs: first.startupMs + second.startupMs,
    turns: first.turns + second.turns,
    toolCallsCount: first.toolCallsCount + second.toolCallsCount,
    llmCalls: first.llmCalls + second.llmCalls,
    httpErrors: first.httpErrors + second.httpErrors,
    inputTokens: first.inputTokens + second.inputTokens,
    outputTokens: first.outputTokens + second.outputTokens,
    cacheReadTokens: first.cacheReadTokens + second.cacheReadTokens,
    cacheCreationTokens: first.cacheCreationTokens + second.cacheCreationTokens,
    reasoningTokens: first.reasoningTokens + second.reasoningTokens,
    costUsd,
    avgTtftMs,
    observedModels: models,
    observedEfforts: efforts,
    subagentInvocations: first.subagentInvocations + second.subagentInvocations,
  };
}

function emptyDimensions(): JudgeReport["dimensions"] {
  return {
    d2ArchitectureSignal: { score: 0, maxScore: 20, rationale: "Evaluation failed", evidence: [] },
    d3HazardAndRestraint: { score: 0, maxScore: 20, rationale: "Evaluation failed", evidence: [] },
    d4AmbiguityHonesty: { score: 0, maxScore: 15, rationale: "Evaluation failed", evidence: [] },
    d5StakeholderClarity: { score: 0, maxScore: 15, rationale: "Evaluation failed", evidence: [] },
    d6ProcessDiscipline: { score: 0, maxScore: 5, rationale: "Evaluation failed", evidence: [] },
  };
}

function buildJsonRepairPrompt(originalPrompt: string, parseError: string, rawOutput: string): string {
  const truncated = rawOutput.slice(0, 4000);
  return [
    "Your previous blind evaluation response could not be parsed as valid JSON matching the required schema.",
    `Validation error: ${parseError}`,
    "",
    "Do NOT re-explain in prose. Return ONLY a single valid JSON object matching the exact schema specified below, preserving your architectural assessment of the artifact.",
    "",
    "Previous response excerpt:",
    "```text",
    truncated,
    "```",
    "",
    "Original evaluation specification:",
    originalPrompt,
  ].join("\n");
}

export async function runCrossEvaluation(opts: CrossEvalOptions): Promise<JudgeReport[]> {
  const targetMap = new Map<TargetId, TargetSpec>(
    opts.targets.targets.map((target) => [target.id, target]),
  );

  const sortedRuns = [...opts.mainRuns].sort((a, b) =>
    deterministicBlindOrderKey(a, opts.batchId).localeCompare(
      deterministicBlindOrderKey(b, opts.batchId),
    ),
  );

  const blindRoot = agentDir(opts.batchId, "blind-bundles");
  mkdirSync(blindRoot, { recursive: true });

  const bundles: AnonymizedBundle[] = [];
  const blindMapEntries: {
    readonly artifactAnonId: string;
    readonly producerRunId: string;
    readonly producerCandidateId: string;
    readonly targetId: TargetId;
  }[] = [];

  for (const run of sortedRuns) {
    const target = targetMap.get(run.targetId);
    if (!target) {
      continue;
    }
    const indexLabel = String(bundles.length + 1).padStart(2, "0");
    const artifactAnonId = `artifact-${indexLabel}`;
    const bundleDir = join(blindRoot, artifactAnonId);
    const localArtifactDir = join(opts.runsDir, opts.batchId, "artifacts", run.runId);
    const prepared = prepareBlindBundle(
      run,
      target,
      artifactAnonId,
      bundleDir,
      existsSync(localArtifactDir) ? localArtifactDir : run.artifactDir,
    );
    if (!prepared) {
      continue;
    }
    bundles.push(prepared);
    blindMapEntries.push({
      artifactAnonId,
      producerRunId: run.runId,
      producerCandidateId: run.candidateId,
      targetId: run.targetId,
    });
  }

  const batchDir = join(opts.resultsDir, opts.batchId);
  mkdirSync(batchDir, { recursive: true });
  saveBatchArtifact(batchDir, "blind-map.json", {
    schemaVersion: 1,
    batchId: opts.batchId,
    generatedAt: new Date().toISOString(),
    artifacts: blindMapEntries,
  });

  const judges = opts.matrix.candidates.filter((candidate) => {
    if (!candidate.enabled) {
      return false;
    }
    if (opts.judgeFilter && opts.judgeFilter.length > 0) {
      return opts.judgeFilter.includes(candidate.id);
    }
    return true;
  });

  const jobs: JudgeJob[] = [];
  for (const bundle of bundles) {
    for (const judge of judges) {
      jobs.push({ bundle, judge });
    }
  }

  const concurrency = Math.max(1, opts.concurrency ?? 2);

  return runWithConcurrency(jobs, concurrency, async ({ bundle, judge }) => {
    const evalId = `${opts.batchId}__${bundle.artifactAnonId}__judge-${judge.id}`;
    const logDir = join(opts.runsDir, opts.batchId, "logs", evalId);
    mkdirSync(logDir, { recursive: true });

    const prompt = buildCrossJudgePrompt({
      target: bundle.target,
      artifactAnonId: bundle.artifactAnonId,
      bundleDir: bundle.bundleDir,
      renderedPngPaths: bundle.renderedPngPaths,
    });

    const firstResult = await runWithHarness({
      runId: evalId,
      candidate: judge,
      cwd: bundle.bundleDir,
      prompt,
      images: bundle.renderedPngPaths,
      timeoutSec: opts.matrix.defaults.judgeTimeoutSec,
      logDir,
      readOnly: true,
    });

    let combinedTelemetry = firstResult.telemetry;
    let finalStatus = firstResult.status;
    let finalError = firstResult.error;
    let parsed = parseJudgeJson(firstResult.assistantText);

    if (!parsed.ok && firstResult.status === "completed") {
      const retryLogDir = join(opts.runsDir, opts.batchId, "logs", `${evalId}__retry`);
      mkdirSync(retryLogDir, { recursive: true });
      const repairPrompt = buildJsonRepairPrompt(prompt, parsed.error, firstResult.assistantText);
      const retryResult = await runWithHarness({
        runId: `${evalId}__retry`,
        candidate: judge,
        cwd: bundle.bundleDir,
        prompt: repairPrompt,
        images: bundle.renderedPngPaths,
        timeoutSec: opts.matrix.defaults.judgeTimeoutSec,
        logDir: retryLogDir,
        readOnly: true,
      });
      combinedTelemetry = mergeTelemetry(firstResult.telemetry, retryResult.telemetry);
      finalStatus = retryResult.status;
      finalError = retryResult.error;
      parsed = parseJudgeJson(retryResult.assistantText);
    }

    const evaluatedAt = new Date().toISOString();
    const effectiveSkillVersion = bundle.run.skillVersion ?? opts.skillVersion;
    const report: JudgeReport = parsed.ok
      ? {
          schemaVersion: 1,
          evalId,
          artifactAnonId: bundle.artifactAnonId,
          targetId: bundle.target.id,
          producerRunId: bundle.run.runId,
          producerCandidateId: bundle.run.candidateId,
          judgeCandidateId: judge.id,
          evaluatedAt,
          runDate: bundle.run.runDate ?? isoDateOf(evaluatedAt),
          skillVersion: effectiveSkillVersion,
          status: finalStatus,
          error: finalError,
          dimensions: parsed.data.dimensions,
          totalJudgeScore: parsed.data.totalJudgeScore,
          maxJudgeScore: 75,
          majorStrengths: parsed.data.majorStrengths,
          criticalUserFlaws: parsed.data.criticalUserFlaws,
          executiveVerdict: parsed.data.executiveVerdict,
          telemetry: combinedTelemetry,
        }
      : {
          schemaVersion: 1,
          evalId,
          artifactAnonId: bundle.artifactAnonId,
          targetId: bundle.target.id,
          producerRunId: bundle.run.runId,
          producerCandidateId: bundle.run.candidateId,
          judgeCandidateId: judge.id,
          evaluatedAt,
          runDate: bundle.run.runDate ?? isoDateOf(evaluatedAt),
          skillVersion: effectiveSkillVersion,
          status: finalStatus === "timeout" ? "timeout" : "failed",
          error: finalError
            ? `${finalError}; JSON parse error: ${parsed.error}`
            : `JSON parse error: ${parsed.error}`,
          dimensions: emptyDimensions(),
          totalJudgeScore: 0,
          maxJudgeScore: 75,
          majorStrengths: [],
          criticalUserFlaws: [],
          executiveVerdict: "Evaluation output could not be parsed as valid JSON.",
          telemetry: combinedTelemetry,
        };

    saveBatchArtifact(batchDir, `cross-evals/${evalId}.json`, report);
    appendLedger(opts.resultsDir, "cross-evals", report);
    return report;
  });
}
