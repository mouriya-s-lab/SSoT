import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
import { evaluateSSoTDesign } from "../gates/ssot-gate";
import { runWithHarness } from "../harness/adapter";
import { buildMainReversePrompt } from "../prompts/main-reverse";
import { admitRerun, detectEarlyFinish, uncommittedRequiredParts } from "../records/early-finish";
import { recoverInterruptedRun } from "../records/interrupted";
import { appendLedger, loadBatchRecords, saveBatchArtifact } from "../records/store";
import { agentDir } from "../targets/agent-dir";
import { materializeWorkspace } from "../targets/snapshot";
import type {
  CandidateSpec,
  EarlyFinish,
  HarnessRunResult,
  HarnessTelemetry,
  LockedTargetSnapshot,
  MainRunRecord,
  MatrixConfig,
  SkillVersionSnapshot,
  SSoTGateReport,
  TargetId,
  TargetSpec,
  TargetsConfig,
  TargetsLockFile,
} from "../types";
import { isoDateOf } from "../versioning/skill-version";

export interface MainBenchmarkOptions {
  readonly matrix: MatrixConfig;
  readonly targets: TargetsConfig;
  readonly lock: TargetsLockFile;
  readonly batchId: string;
  readonly cacheDir: string;
  readonly runsDir: string;
  readonly resultsDir: string;
  readonly skillVersion?: SkillVersionSnapshot;
  readonly candidateFilter?: readonly string[];
  readonly targetFilter?: readonly TargetId[];
  readonly concurrency?: number;
}

interface MainJob {
  readonly candidate: CandidateSpec;
  readonly target: TargetSpec;
}

function assertNeverHarness(value: never): never {
  throw new Error(`Unsupported harness config: ${String(value)}`);
}

function getCandidateModelId(candidate: CandidateSpec): string {
  switch (candidate.harness.kind) {
    case "dim":
    case "autolith":
      return candidate.harness.gatewayModelId;
    case "agy":
    case "claude-code":
    case "omp":
      return candidate.harness.modelId;
    default:
      return assertNeverHarness(candidate.harness);
  }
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

function detectPrecisifications(designDir: string): string[] {
  const found = new Set<string>();
  const subdirs = ["structure", "theory", "contract", "behavior"];
  for (const sub of subdirs) {
    const dirPath = join(designDir, sub);
    if (!existsSync(dirPath)) {
      continue;
    }
    for (const entry of readdirSync(dirPath)) {
      const match = /@([A-Za-z0-9_-]+)\.(c4|vdmsl|qnt)$/.exec(entry);
      const name = match?.[1];
      if (name) {
        found.add(name);
      }
    }
  }
  return [...found].sort();
}

function captureGherkinArtifacts(designDir: string, gherkinOutDir: string): void {
  if (!existsSync(designDir)) {
    return;
  }
  mkdirSync(gherkinOutDir, { recursive: true });
  const precs = detectPrecisifications(designDir);
  if (precs.length === 0) {
    const proc = Bun.spawnSync(["ssot", "gherkin", designDir, "--json"], {
      stdout: "pipe",
      stderr: "pipe",
    });
    const stdout = proc.stdout.toString();
    if (stdout.trim().length > 0) {
      writeFileSync(join(gherkinOutDir, "default.json"), stdout, "utf8");
    }
    return;
  }
  for (const prec of precs) {
    const proc = Bun.spawnSync(
      ["ssot", "gherkin", designDir, "--precisification", prec, "--json"],
      {
        stdout: "pipe",
        stderr: "pipe",
      },
    );
    const stdout = proc.stdout.toString();
    if (stdout.trim().length > 0) {
      writeFileSync(join(gherkinOutDir, `${prec}.json`), stdout, "utf8");
    }
  }
}

function archiveDesignArtifacts(
  designDir: string,
  artifactDir: string,
  gate: SSoTGateReport | null,
): void {
  const destDesignDir = join(artifactDir, "design");
  if (existsSync(destDesignDir)) {
    rmSync(destDesignDir, { recursive: true, force: true });
  }
  if (existsSync(designDir)) {
    cpSync(designDir, destDesignDir, { recursive: true });
  }
  if (gate !== null) {
    writeFileSync(
      join(artifactDir, "gate-report.json"),
      JSON.stringify(gate, null, 2) + "\n",
      "utf8",
    );
  }
  captureGherkinArtifacts(designDir, join(artifactDir, "gherkin"));
}

async function evaluateAndArchive(opts: {
  readonly designDir: string;
  readonly artifactDir: string;
  readonly checkDeadlineSec: number;
}): Promise<{ readonly gate: SSoTGateReport | null; readonly gateError: string | null }> {
  let gate: SSoTGateReport | null = null;
  let gateError: string | null = null;
  try {
    gate = await evaluateSSoTDesign({
      designDir: opts.designDir,
      renderOutDir: join(opts.artifactDir, "renders"),
      checkDeadlineSec: opts.checkDeadlineSec,
    });
  } catch (err) {
    gateError = err instanceof Error ? err.message : String(err);
  }
  archiveDesignArtifacts(opts.designDir, opts.artifactDir, gate);
  return { gate, gateError };
}

function combineErrors(harnessError: string | null, gateError: string | null): string | null {
  return harnessError && gateError ? `${harnessError}; gate error: ${gateError}` : harnessError ?? gateError;
}

export function addTelemetry(first: HarnessTelemetry, second: HarnessTelemetry): HarnessTelemetry {
  const calls = first.llmCalls + second.llmCalls;
  return {
    sessionId: second.sessionId,
    wallMs: first.wallMs + second.wallMs,
    startupMs: first.startupMs + second.startupMs,
    turns: first.turns + second.turns,
    toolCallsCount: first.toolCallsCount + second.toolCallsCount,
    llmCalls: calls,
    httpErrors: first.httpErrors + second.httpErrors,
    inputTokens: first.inputTokens + second.inputTokens,
    outputTokens: first.outputTokens + second.outputTokens,
    cacheReadTokens: first.cacheReadTokens + second.cacheReadTokens,
    cacheCreationTokens: first.cacheCreationTokens + second.cacheCreationTokens,
    reasoningTokens: first.reasoningTokens + second.reasoningTokens,
    costUsd:
      first.costUsd === null && second.costUsd === null ? null : (first.costUsd ?? 0) + (second.costUsd ?? 0),
    avgTtftMs:
      first.avgTtftMs === null || second.avgTtftMs === null
        ? first.avgTtftMs ?? second.avgTtftMs
        : Math.round((first.avgTtftMs * first.llmCalls + second.avgTtftMs * second.llmCalls) / Math.max(1, calls)),
    observedModels: [...new Set([...first.observedModels, ...second.observedModels])],
    observedEfforts: [...new Set([...first.observedEfforts, ...second.observedEfforts])],
    subagentInvocations: first.subagentInvocations + second.subagentInvocations,
  };
}

async function scoreAndSaveMainRun(opts: {
  readonly matrix: MatrixConfig;
  readonly batchId: string;
  readonly runId: string;
  readonly candidate: CandidateSpec;
  readonly locked: LockedTargetSnapshot;
  readonly workspaceDir: string;
  readonly designDir: string;
  readonly artifactDir: string;
  readonly resultsDir: string;
  readonly skillVersion: SkillVersionSnapshot | undefined;
  readonly startedAt: string;
  readonly endedAt?: string;
  readonly result: Pick<HarnessRunResult, "status" | "error" | "telemetry">;
  readonly earlier: readonly EarlyFinish[];
}): Promise<MainRunRecord> {
  const { candidate, locked, result, startedAt } = opts;
  const uncommitted = uncommittedRequiredParts(opts.designDir);
  const { gate, gateError } = await evaluateAndArchive({
    designDir: opts.designDir,
    artifactDir: opts.artifactDir,
    checkDeadlineSec: opts.matrix.defaults.ssotCheckDeadlineSec,
  });
  const finishedAt = opts.endedAt ?? new Date().toISOString();
  const machine = { hostname: hostname(), platform: process.platform, arch: process.arch };
  const record: MainRunRecord = {
    schemaVersion: 1,
    track: "main",
    runId: opts.runId,
    batchId: opts.batchId,
    runDate: isoDateOf(startedAt),
    skillVersion: opts.skillVersion,
    startedAt,
    finishedAt,
    machine,
    targetId: locked.targetId,
    targetCommits: Object.fromEntries(locked.repos.map((repo) => [repo.name, repo.commit])),
    candidateId: candidate.id,
    candidateLabel: candidate.label,
    harness: candidate.harness.kind,
    modelId: getCandidateModelId(candidate),
    effort: candidate.effort,
    status: result.status,
    error: combineErrors(result.error, gateError),
    workspaceDir: opts.workspaceDir,
    designDir: opts.designDir,
    artifactDir: opts.artifactDir,
    telemetry: result.telemetry,
    gate,
    earlyFinishes: detectEarlyFinish({
      status: result.status,
      gate,
      uncommitted,
      run: { startedAt, finishedAt, machine, wallMs: result.telemetry.wallMs },
      earlier: opts.earlier,
    }),
  };
  saveBatchArtifact(join(opts.resultsDir, opts.batchId), `main-runs/${opts.runId}.json`, record);
  appendLedger(opts.resultsDir, "main-runs", record);
  return record;
}

export async function recordInterruptedMainRun(opts: {
  readonly matrix: MatrixConfig;
  readonly targets: TargetsConfig;
  readonly lock: TargetsLockFile;
  readonly batchId: string;
  readonly runId: string;
  readonly cause: string;
  readonly runsDir: string;
  readonly resultsDir: string;
  readonly skillVersion: SkillVersionSnapshot;
}): Promise<MainRunRecord> {
  const { batchId, runId } = opts;
  const batchDir = join(opts.resultsDir, batchId);
  if (loadBatchRecords(batchDir).mainRuns.some((run) => run.runId === runId)) {
    throw new Error(`${runId} already has a record.`);
  }
  const target = opts.targets.targets.find((spec) => runId.startsWith(`${batchId}__${spec.id}__`));
  const candidate = opts.matrix.candidates.find((spec) => target && runId === `${batchId}__${target.id}__${spec.id}`);
  const locked = target && opts.lock.snapshots[target.id];
  if (!candidate || !locked) {
    throw new Error(`${runId} names no target and candidate of this matrix.`);
  }
  const workspaceDir = agentDir(batchId, "workspaces", runId);
  const recovered = recoverInterruptedRun({
    harness: candidate.harness.kind,
    effort: candidate.effort,
    logDir: join(opts.runsDir, batchId, "logs", runId),
  });
  return scoreAndSaveMainRun({
    ...opts,
    candidate,
    locked,
    workspaceDir,
    designDir: join(workspaceDir, "design"),
    artifactDir: join(opts.runsDir, batchId, "artifacts", runId),
    startedAt: recovered.startedAt,
    endedAt: recovered.interruptedAt,
    result: { status: "failed", error: opts.cause, telemetry: recovered.telemetry },
    earlier: [],
  });
}

export async function resumeMainRun(opts: {
  readonly matrix: MatrixConfig;
  readonly batchId: string;
  readonly runId: string;
  readonly prompt: string;
  readonly cause: string;
  readonly runsDir: string;
  readonly resultsDir: string;
  readonly skillVersion: SkillVersionSnapshot;
}): Promise<MainRunRecord> {
  const batchDir = join(opts.resultsDir, opts.batchId);
  const prior = loadBatchRecords(batchDir).mainRuns.find((run) => run.runId === opts.runId);
  if (!prior) {
    throw new Error(`No main run '${opts.runId}' in batch '${opts.batchId}'.`);
  }
  if (prior.status !== "failed") {
    throw new Error(`${opts.runId} is '${prior.status}'; only an interrupted (failed) run can be resumed.`);
  }
  if (prior.harness !== "autolith" && prior.harness !== "omp") {
    throw new Error(`Resuming a ${prior.harness} session is not supported.`);
  }
  const sessionId = prior.telemetry.sessionId;
  const candidate = opts.matrix.candidates.find((spec) => spec.id === prior.candidateId);
  if (!sessionId || !candidate) {
    throw new Error(`${opts.runId} has no session id, or the matrix lacks '${prior.candidateId}'.`);
  }
  if (prior.skillVersion?.skillVersionId !== opts.skillVersion.skillVersionId) {
    throw new Error(
      `${opts.runId} ran on ${prior.skillVersion?.skillVersionId}, but ${opts.skillVersion.skillVersionId} is installed.`,
    );
  }
  const timeoutSec = Math.floor(opts.matrix.defaults.mainTimeoutSec - prior.telemetry.wallMs / 1000);
  if (timeoutSec <= 0) {
    throw new Error(`${opts.runId} has already used its whole time limit.`);
  }

  const resumptions = prior.resumptions ?? [];
  const logBase = join(opts.runsDir, opts.batchId, "logs", opts.runId);
  const priorLogDir = resumptions.length === 0 ? logBase : `${logBase}__resume-${resumptions.length}`;
  const resumedAt = new Date().toISOString();
  const result = await runWithHarness({
    runId: opts.runId,
    candidate,
    cwd: prior.workspaceDir,
    prompt: opts.prompt,
    timeoutSec,
    logDir: `${logBase}__resume-${resumptions.length + 1}`,
    readOnly: false,
    resume: { sessionId, logDir: priorLogDir },
  });

  const uncommitted = uncommittedRequiredParts(prior.designDir);
  const { gate, gateError } = await evaluateAndArchive({
    designDir: prior.designDir,
    artifactDir: prior.artifactDir,
    checkDeadlineSec: opts.matrix.defaults.ssotCheckDeadlineSec,
  });
  const finishedAt = new Date().toISOString();
  const machine = { hostname: hostname(), platform: process.platform, arch: process.arch };
  const telemetry = addTelemetry(prior.telemetry, result.telemetry);
  const record: MainRunRecord = {
    ...prior,
    finishedAt,
    status: result.status,
    error: combineErrors(result.error, gateError),
    telemetry,
    gate,
    earlyFinishes: detectEarlyFinish({
      status: result.status,
      gate,
      uncommitted,
      run: { startedAt: prior.startedAt, finishedAt, machine, wallMs: telemetry.wallMs },
      earlier: prior.earlyFinishes ?? [],
    }),
    resumptions: [
      ...resumptions,
      {
        sessionId,
        prompt: opts.prompt,
        interruptedAt: prior.finishedAt,
        interruptedWallMs: prior.telemetry.wallMs,
        interruptedCostUsd: prior.telemetry.costUsd,
        cause: opts.cause,
        resumedAt,
      },
    ],
  };
  saveBatchArtifact(batchDir, `main-runs/${opts.runId}.json`, record);
  appendLedger(opts.resultsDir, "main-runs", record);
  return record;
}

export async function runMainBenchmark(opts: MainBenchmarkOptions): Promise<MainRunRecord[]> {
  const candidates = opts.matrix.candidates.filter((candidate) => {
    if (!candidate.enabled) {
      return false;
    }
    if (opts.candidateFilter && opts.candidateFilter.length > 0) {
      return opts.candidateFilter.includes(candidate.id);
    }
    return true;
  });

  const targetIds = opts.matrix.targets.filter((targetId) => {
    if (opts.targetFilter && opts.targetFilter.length > 0) {
      return opts.targetFilter.includes(targetId);
    }
    return true;
  });

  const targetMap = new Map<TargetId, TargetSpec>(
    opts.targets.targets.map((target) => [target.id, target]),
  );

  const jobs: MainJob[] = [];
  for (const targetId of targetIds) {
    const target = targetMap.get(targetId);
    if (!target) {
      throw new Error(`Target spec missing for '${targetId}'`);
    }
    for (const candidate of candidates) {
      jobs.push({ candidate, target });
    }
  }

  const batchDir = join(opts.resultsDir, opts.batchId);
  mkdirSync(batchDir, { recursive: true });

  const concurrency = Math.max(1, opts.concurrency ?? 2);

  return runWithConcurrency(jobs, concurrency, async ({ candidate, target }) => {
    const runId = `${opts.batchId}__${target.id}__${candidate.id}`;
    const startedAt = new Date().toISOString();
    const locked = opts.lock.snapshots[target.id];
    if (!locked) {
      throw new Error(`Locked target snapshot missing for '${target.id}'`);
    }

    const workspaceBase = agentDir(opts.batchId, "workspaces", runId);
    const logDir = join(opts.runsDir, opts.batchId, "logs", runId);
    const artifactDir = join(opts.runsDir, opts.batchId, "artifacts", runId);
    const renderOutDir = join(artifactDir, "renders");
    const earlier = admitRerun({ batchDir, runId, keepDirs: [logDir, artifactDir] });

    mkdirSync(logDir, { recursive: true });
    mkdirSync(artifactDir, { recursive: true });
    mkdirSync(renderOutDir, { recursive: true });

    const { workspaceDir, reposDir, designDir } = await materializeWorkspace({
      target,
      lock: locked,
      cacheDir: opts.cacheDir,
      destDir: workspaceBase,
    });

    const prompt = buildMainReversePrompt({ target, reposDir, designDir });

    const harnessResult = await runWithHarness({
      runId,
      candidate,
      cwd: workspaceDir,
      prompt,
      timeoutSec: opts.matrix.defaults.mainTimeoutSec,
      logDir,
      readOnly: false,
    });

    return scoreAndSaveMainRun({
      ...opts,
      runId,
      candidate,
      locked,
      workspaceDir,
      designDir,
      artifactDir,
      skillVersion: opts.skillVersion,
      startedAt,
      result: harnessResult,
      earlier,
    });
  });
}
