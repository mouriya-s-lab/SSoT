import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { evaluateSSoTDesign } from "./gates/ssot-gate";
import { runWithHarness } from "./harness/adapter";
import { installShutdownHandlers } from "./harness/lifecycle";
import {
  archiveBatchResults,
  compareArchiveEntries,
  formatComparisonMarkdown,
  inferSkillVersion,
  rebuildArchiveIndex,
} from "./records/archive";
import { recordEarlyFinishCause } from "./records/early-finish";
import {
  generateBatchMarkdownReport,
  loadBatchRecords,
  saveBatchArtifact,
} from "./records/store";
import { computeArtifactScoreCard, computeCandidateSummary } from "./scoring/score";
import { prepareTargets } from "./targets/snapshot";
import type {
  ArchiveEntrySummary,
  MatrixConfig,
  SkillVersionSnapshot,
  TargetId,
  TargetsConfig,
  TargetsLockFile,
} from "./types";
import { captureSkillVersion } from "./versioning/skill-version";
import { runCrossEvaluation } from "./workflows/cross-eval";
import { recordInterruptedMainRun, resumeMainRun, runMainBenchmark } from "./workflows/main-bench";
import { runReaderBenchmark } from "./workflows/reader-bench";
import { runReviewerBenchmark } from "./workflows/reviewer-bench";

interface ParsedArgs {
  readonly command: string | null;
  readonly flags: ReadonlyMap<string, string | boolean>;
}

const BENCHMARK_ROOT = resolve(import.meta.dir, "..");
const REPO_ROOT = resolve(BENCHMARK_ROOT, "..", "..");

function parseArgv(argv: readonly string[]): ParsedArgs {
  const command = argv[0] && !argv[0].startsWith("-") ? argv[0] : null;
  const startIdx = command ? 1 : 0;
  const flags = new Map<string, string | boolean>();

  for (let i = startIdx; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token || !token.startsWith("--")) {
      continue;
    }
    const stripped = token.slice(2);
    const eqIndex = stripped.indexOf("=");
    if (eqIndex !== -1) {
      flags.set(stripped.slice(0, eqIndex), stripped.slice(eqIndex + 1));
      continue;
    }
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) {
      flags.set(stripped, next);
      i += 1;
    } else {
      flags.set(stripped, true);
    }
  }

  return { command, flags };
}

function getStringFlag(flags: ReadonlyMap<string, string | boolean>, key: string): string | undefined {
  const value = flags.get(key);
  return typeof value === "string" ? value : undefined;
}

function getBoolFlag(flags: ReadonlyMap<string, string | boolean>, key: string): boolean {
  const value = flags.get(key);
  return value === true || value === "true" || value === "1";
}

function getCsvFlag(flags: ReadonlyMap<string, string | boolean>, key: string): string[] | undefined {
  const raw = getStringFlag(flags, key);
  if (!raw) {
    return undefined;
  }
  const list = raw
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  return list.length > 0 ? list : undefined;
}

function getTargetCsvFlag(
  flags: ReadonlyMap<string, string | boolean>,
  key: string,
): TargetId[] | undefined {
  const raw = getCsvFlag(flags, key);
  if (!raw) {
    return undefined;
  }
  const valid: TargetId[] = [];
  for (const item of raw) {
    if (item !== "duckdb" && item !== "element-im") {
      throw new Error(`Unknown target '${item}'. Expected 'duckdb' or 'element-im'.`);
    }
    valid.push(item);
  }
  return valid;
}

function getIntFlag(
  flags: ReadonlyMap<string, string | boolean>,
  key: string,
  fallback: number,
): number {
  const raw = getStringFlag(flags, key);
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Flag --${key} must be a positive integer, got '${raw}'.`);
  }
  return parsed;
}

function defaultBatchId(): string {
  const now = new Date();
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `batch-${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`;
}

function readJsonFile<T>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, "utf8")) as T;
}

function loadLockFile(lockPath: string): TargetsLockFile | null {
  if (!existsSync(lockPath)) {
    return null;
  }
  return readJsonFile<TargetsLockFile>(lockPath);
}

function requireLockFile(lockPath: string): TargetsLockFile {
  const lock = loadLockFile(lockPath);
  if (!lock) {
    throw new Error(`Missing targets lock file at ${lockPath}. Run 'prepare' first.`);
  }
  return lock;
}

function printUsage(): void {
  const lines = [
    "SSoT Benchmark CLI",
    "",
    "Usage: bun src/cli.ts <command> [options]",
    "",
    "Commands:",
    "  prepare       [--refresh] [--targets duckdb,element-im]",
    "  smoke         [--candidates id1,id2]",
    "  run-main      [--batch <id>] [--candidates id1,id2] [--targets duckdb,element-im] [--concurrency N]",
    "  record-interrupted  --batch <id> --run <runId> --cause <text>",
    "  resume-main   --batch <id> --run <runId> --cause <text> [--prompt <text>]",
    "  record-cause  --batch <id> --run <runId> --cause <text>",
    "  cross-eval    --batch <id> [--judges id1,id2] [--concurrency N]",
    "  run-reviewer  [--batch <id>] [--candidates id1,id2]",
    "  run-reader    [--batch <id>] [--candidates id1,id2] [--targets duckdb,element-im]",
    "  report        --batch <id>",
    "  archive       --batch <id>",
    "  compare       --baseline <selector> --candidate <selector> [--json]",
    "  run-all       [--batch <id>] [--candidates id1,id2] [--targets duckdb,element-im] [--concurrency N] [--refresh]",
    "",
    "Compare selector formats:",
    "  <date>/<skillVersionId>/<candidateId>  or  <batchId>:<candidateId>  or  <skillVersionId>:<candidateId>",
    "",
    "Common options:",
    "  --matrix <path>          Matrix config JSON (default: config/matrix.phase1.json)",
    "  --targets-config <path>  Targets config JSON (default: config/targets.json)",
  ];
  console.log(lines.join("\n"));
}

async function runSmokeCommand(
  matrix: MatrixConfig,
  fixturesDir: string,
  candidateFilter?: readonly string[],
): Promise<void> {
  const smokeTempRoot = mkdtempSync(join(tmpdir(), "ssot-bench-smoke-"));
  let allOk = true;
  try {
    const fixtureSrc = join(fixturesDir, "r4-clean-underspecified");
    const smokeDesignDir = join(smokeTempRoot, "design");
    const smokeRenderDir = join(smokeTempRoot, "renders");
    cpSync(fixtureSrc, smokeDesignDir, { recursive: true });
    Bun.spawnSync(["git", "-C", smokeDesignDir, "init", "-q"]);
    Bun.spawnSync(["git", "-C", smokeDesignDir, "config", "user.name", "ssot-smoke"]);
    Bun.spawnSync(["git", "-C", smokeDesignDir, "config", "user.email", "smoke@local"]);
    Bun.spawnSync(["git", "-C", smokeDesignDir, "add", "-A"]);
    Bun.spawnSync(["git", "-C", smokeDesignDir, "commit", "-q", "-m", "smoke init"]);

    const gateReport = await evaluateSSoTDesign({
      designDir: smokeDesignDir,
      renderOutDir: smokeRenderDir,
      checkDeadlineSec: 60,
    });
    const gateOk = gateReport.genPassed && gateReport.checkVerdict === "PASS" && gateReport.renderExitCode === 0;
    console.log(
      `[smoke] ssot-gate: ${gateOk ? "PASS" : "FAIL"} (verdict=${gateReport.checkVerdict}, views=${gateReport.renderedViews.length}, d1=${gateReport.d1Score}/25)`,
    );
    if (!gateOk) {
      allOk = false;
    }

    const candidates = matrix.candidates.filter((c) => {
      if (!c.enabled) {
        return false;
      }
      if (candidateFilter && candidateFilter.length > 0) {
        return candidateFilter.includes(c.id);
      }
      return true;
    });

    for (const candidate of candidates) {
      const workDir = join(smokeTempRoot, `cwd-${candidate.id}`);
      const logDir = join(smokeTempRoot, `logs-${candidate.id}`);
      mkdirSync(workDir, { recursive: true });
      mkdirSync(logDir, { recursive: true });

      const res = await runWithHarness({
        runId: `smoke-${candidate.id}-${Date.now()}`,
        candidate,
        cwd: workDir,
        prompt: "Reply with ONLY the exact token SSOT_SMOKE_OK and nothing else. Do not call any tools.",
        timeoutSec: 120,
        logDir,
        readOnly: true,
      });

      const tokenMatched = res.assistantText.includes("SSOT_SMOKE_OK");
      const ok = res.status === "completed" && tokenMatched;
      if (!ok) {
        allOk = false;
      }
      console.log(
        `[smoke] ${candidate.id} (${candidate.harness.kind}): ${ok ? "PASS" : "FAIL"} ` +
          `status=${res.status} wallMs=${res.telemetry.wallMs} ` +
          `models=[${res.telemetry.observedModels.join(",")}] ` +
          `efforts=[${res.telemetry.observedEfforts.join(",")}] ` +
          `tokens=${res.telemetry.inputTokens}/${res.telemetry.outputTokens}` +
          (res.error ? ` error=${res.error}` : ""),
      );
    }
  } finally {
    rmSync(smokeTempRoot, { recursive: true, force: true });
  }

  if (!allOk) {
    process.exitCode = 1;
  }
}

function generateAndSaveReport(opts: {
  readonly batchId: string;
  readonly matrix: MatrixConfig;
  readonly lockPath: string;
  readonly resultsDir: string;
  readonly runsDir: string;
  readonly skillVersion: SkillVersionSnapshot;
}): string {
  const batchDir = join(opts.resultsDir, opts.batchId);
  const loaded = loadBatchRecords(batchDir);
  const skillVersion = inferSkillVersion(
    loaded.mainRuns,
    loaded.reviewerResults,
    loaded.readerResults,
    opts.skillVersion,
  );
  const scoreCards = loaded.mainRuns.map((run) => {
    const runJudges = loaded.judgeReports.filter((j) => j.producerRunId === run.runId);
    return computeArtifactScoreCard(run, runJudges);
  });
  const candidateSummary = computeCandidateSummary(scoreCards, loaded.mainRuns);
  saveBatchArtifact(batchDir, "scorecards.json", {
    schemaVersion: 1,
    batchId: opts.batchId,
    generatedAt: new Date().toISOString(),
    skillVersion,
    scoreCards,
    candidateSummary,
  });

  const markdown = generateBatchMarkdownReport({
    batchId: opts.batchId,
    matrixName: opts.matrix.name,
    skillVersion,
    lock: loadLockFile(opts.lockPath),
    mainRuns: loaded.mainRuns,
    judgeReports: loaded.judgeReports,
    scoreCards,
    reviewerResults: loaded.reviewerResults,
    readerResults: loaded.readerResults,
  });

  const reportPath = join(batchDir, "report.md");
  writeFileSync(reportPath, markdown, "utf8");
  archiveBatchResults({
    batchId: opts.batchId,
    resultsDir: opts.resultsDir,
    runsDir: opts.runsDir,
    fallbackSkillVersion: skillVersion,
  });
  return reportPath;
}

function resolveArchiveSelector(
  entries: readonly ArchiveEntrySummary[],
  selector: string,
): ArchiveEntrySummary {
  const exact = entries.find(
    (e) =>
      `${e.runDate}/${e.skillVersionId}/${e.candidateId}` === selector ||
      `${e.batchId}:${e.candidateId}` === selector ||
      `${e.skillVersionId}:${e.candidateId}` === selector ||
      e.archiveRelPath === selector,
  );
  if (exact) {
    return exact;
  }
  const available = entries
    .map((e) => `${e.runDate}/${e.skillVersionId}/${e.candidateId} (batch=${e.batchId})`)
    .join("\n  - ");
  throw new Error(
    `Could not resolve archive selector '${selector}'. Available entries:\n  - ${available || "(none)"}`,
  );
}

export async function main(argv: readonly string[]): Promise<void> {
  const { command, flags } = parseArgv(argv);
  if (!command || command === "help" || getBoolFlag(flags, "help")) {
    printUsage();
    return;
  }

  const matrixPath = resolve(
    BENCHMARK_ROOT,
    getStringFlag(flags, "matrix") ?? "config/matrix.phase1.json",
  );
  const targetsConfigPath = resolve(
    BENCHMARK_ROOT,
    getStringFlag(flags, "targets-config") ?? "config/targets.json",
  );
  const cacheDir = resolve(BENCHMARK_ROOT, ".cache/targets");
  const lockPath = resolve(BENCHMARK_ROOT, "config/targets.lock.json");
  const runsDir = resolve(BENCHMARK_ROOT, "runs");
  const resultsDir = resolve(BENCHMARK_ROOT, "results");
  const fixturesDir = resolve(BENCHMARK_ROOT, "fixtures/reviewer");

  const matrix = readJsonFile<MatrixConfig>(matrixPath);
  const targets = readJsonFile<TargetsConfig>(targetsConfigPath);
  const skillVersion = captureSkillVersion({ repoRoot: REPO_ROOT });

  if (command === "prepare") {
    const targetIds = getTargetCsvFlag(flags, "targets");
    const refresh = getBoolFlag(flags, "refresh");
    const lock = await prepareTargets({
      targetsConfigPath,
      cacheDir,
      lockPath,
      targetIds,
      refresh,
    });
    console.log(`Prepared targets lock at ${lockPath}`);
    for (const [tid, snap] of Object.entries(lock.snapshots)) {
      const commits = snap.repos.map((r) => `${r.name}@${r.commit.slice(0, 10)}`).join(", ");
      console.log(`  - ${tid}: ${commits}`);
    }
    return;
  }

  if (command === "smoke") {
    await runSmokeCommand(matrix, fixturesDir, getCsvFlag(flags, "candidates"));
    return;
  }

  if (command === "run-main") {
    const batchId = getStringFlag(flags, "batch") ?? defaultBatchId();
    const lock = requireLockFile(lockPath);
    const records = await runMainBenchmark({
      matrix,
      targets,
      lock,
      batchId,
      cacheDir,
      runsDir,
      resultsDir,
      skillVersion,
      candidateFilter: getCsvFlag(flags, "candidates"),
      targetFilter: getTargetCsvFlag(flags, "targets"),
      concurrency: getIntFlag(flags, "concurrency", 2),
    });
    console.log(`Completed run-main batch=${batchId}: ${records.length} run(s).`);
    return;
  }

  if (command === "record-interrupted") {
    const batchId = getStringFlag(flags, "batch");
    const runId = getStringFlag(flags, "run");
    const cause = getStringFlag(flags, "cause");
    if (!batchId || !runId || !cause) {
      throw new Error("record-interrupted requires --batch <id>, --run <runId> and --cause <text>");
    }
    const record = await recordInterruptedMainRun({
      matrix,
      targets,
      lock: requireLockFile(lockPath),
      batchId,
      runId,
      cause,
      runsDir,
      resultsDir,
      skillVersion,
    });
    console.log(`Recorded ${runId}: ${record.status}.`);
    return;
  }

  if (command === "resume-main") {
    const batchId = getStringFlag(flags, "batch");
    const runId = getStringFlag(flags, "run");
    const cause = getStringFlag(flags, "cause");
    if (!batchId || !runId || !cause) {
      throw new Error("resume-main requires --batch <id>, --run <runId> and --cause <text>");
    }
    const record = await resumeMainRun({
      matrix,
      batchId,
      runId,
      prompt: getStringFlag(flags, "prompt") ?? "继续",
      cause,
      runsDir,
      resultsDir,
      skillVersion,
    });
    console.log(`Resumed ${runId}: ${record.status}.`);
    return;
  }

  if (command === "record-cause") {
    const batchId = getStringFlag(flags, "batch");
    const runId = getStringFlag(flags, "run");
    const cause = getStringFlag(flags, "cause");
    if (!batchId || !runId || !cause) {
      throw new Error("record-cause requires --batch <id>, --run <runId> and --cause <text>");
    }
    recordEarlyFinishCause(join(resultsDir, batchId), runId, cause);
    console.log(`Recorded the cause of the early finish of ${runId}.`);
    return;
  }

  if (command === "cross-eval") {
    const batchId = getStringFlag(flags, "batch");
    if (!batchId) {
      throw new Error("cross-eval requires --batch <id>");
    }
    const batchDir = join(resultsDir, batchId);
    const { mainRuns } = loadBatchRecords(batchDir);
    if (mainRuns.length === 0) {
      throw new Error(`No main runs found under ${batchDir}`);
    }
    const reports = await runCrossEvaluation({
      matrix,
      targets,
      mainRuns,
      batchId,
      runsDir,
      resultsDir,
      skillVersion,
      judgeFilter: getCsvFlag(flags, "judges"),
      concurrency: getIntFlag(flags, "concurrency", 2),
    });
    console.log(`Completed cross-eval batch=${batchId}: ${reports.length} judge report(s).`);
    return;
  }

  if (command === "run-reviewer") {
    const batchId = getStringFlag(flags, "batch") ?? defaultBatchId();
    const results = await runReviewerBenchmark({
      matrix,
      batchId,
      fixturesDir,
      runsDir,
      resultsDir,
      skillVersion,
      candidateFilter: getCsvFlag(flags, "candidates"),
    });
    console.log(`Completed run-reviewer batch=${batchId}: ${results.length} case result(s).`);
    return;
  }

  if (command === "run-reader") {
    const batchId = getStringFlag(flags, "batch") ?? defaultBatchId();
    const lock = requireLockFile(lockPath);
    const results = await runReaderBenchmark({
      matrix,
      targets,
      lock,
      batchId,
      cacheDir,
      runsDir,
      resultsDir,
      skillVersion,
      candidateFilter: getCsvFlag(flags, "candidates"),
      targetFilter: getTargetCsvFlag(flags, "targets"),
    });
    console.log(`Completed run-reader batch=${batchId}: ${results.length} case result(s).`);
    return;
  }

  if (command === "report") {
    const batchId = getStringFlag(flags, "batch");
    if (!batchId) {
      throw new Error("report requires --batch <id>");
    }
    const reportPath = generateAndSaveReport({
      batchId,
      matrix,
      lockPath,
      resultsDir,
      runsDir,
      skillVersion,
    });
    console.log(`Generated report and updated archive: ${reportPath}`);
    return;
  }

  if (command === "archive") {
    const batchId = getStringFlag(flags, "batch");
    if (!batchId) {
      throw new Error("archive requires --batch <id>");
    }
    const archived = archiveBatchResults({
      batchId,
      resultsDir,
      runsDir,
      fallbackSkillVersion: skillVersion,
    });
    console.log(`Archived batch=${batchId} (${archived.length} candidate entries):`);
    for (const entry of archived) {
      console.log(`  - ${entry.runDate}/${entry.skillVersionId}/${entry.candidateId}`);
    }
    return;
  }

  if (command === "compare") {
    const baselineSel = getStringFlag(flags, "baseline");
    const candidateSel = getStringFlag(flags, "candidate");
    if (!baselineSel || !candidateSel) {
      throw new Error("compare requires --baseline <selector> and --candidate <selector>");
    }
    const index = rebuildArchiveIndex(resultsDir);
    const baseline = resolveArchiveSelector(index.entries, baselineSel);
    const candidate = resolveArchiveSelector(index.entries, candidateSel);
    const comparison = compareArchiveEntries(baseline, candidate);
    if (getBoolFlag(flags, "json")) {
      console.log(JSON.stringify(comparison, null, 2));
    } else {
      console.log(formatComparisonMarkdown(comparison));
    }
    return;
  }

  if (command === "run-all") {
    const batchId = getStringFlag(flags, "batch") ?? defaultBatchId();
    const candidateFilter = getCsvFlag(flags, "candidates");
    const targetFilter = getTargetCsvFlag(flags, "targets");
    const concurrency = getIntFlag(flags, "concurrency", 2);
    const refresh = getBoolFlag(flags, "refresh");

    const lock = await prepareTargets({
      targetsConfigPath,
      cacheDir,
      lockPath,
      targetIds: targetFilter,
      refresh,
    });
    const mainRuns = await runMainBenchmark({
      matrix,
      targets,
      lock,
      batchId,
      cacheDir,
      runsDir,
      resultsDir,
      skillVersion,
      candidateFilter,
      targetFilter,
      concurrency,
    });
    await runCrossEvaluation({
      matrix,
      targets,
      mainRuns,
      batchId,
      runsDir,
      resultsDir,
      skillVersion,
      judgeFilter: candidateFilter,
      concurrency,
    });
    await runReviewerBenchmark({
      matrix,
      batchId,
      fixturesDir,
      runsDir,
      resultsDir,
      skillVersion,
      candidateFilter,
    });
    await runReaderBenchmark({
      matrix,
      targets,
      lock,
      batchId,
      cacheDir,
      runsDir,
      resultsDir,
      skillVersion,
      candidateFilter,
      targetFilter,
    });
    const reportPath = generateAndSaveReport({
      batchId,
      matrix,
      lockPath,
      resultsDir,
      runsDir,
      skillVersion,
    });
    console.log(`Completed run-all batch=${batchId}. Report: ${reportPath}`);
    return;
  }

  throw new Error(`Unknown command '${command}'. Run with --help to see usage.`);
}

if (import.meta.main) {
  installShutdownHandlers();
  main(process.argv.slice(2)).catch((err) => {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`Error: ${msg}`);
    process.exit(1);
  });
}
