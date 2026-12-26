import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runWithHarness } from "../harness/adapter";
import { buildReaderBenchPrompt } from "../prompts/reader-bench";
import { appendLedger, saveBatchArtifact } from "../records/store";
import { scoreReaderFirewall } from "../scoring/score";
import { agentDir } from "../targets/agent-dir";
import { materializeWorkspace } from "../targets/snapshot";
import type {
  MatrixConfig,
  ReaderCaseResult,
  SkillVersionSnapshot,
  TargetId,
  TargetSpec,
  TargetsConfig,
  TargetsLockFile,
} from "../types";
import { isoDateOf } from "../versioning/skill-version";

export interface ReaderBenchmarkOptions {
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
}

function gitStatusSnapshot(dir: string): string {
  if (!existsSync(dir)) {
    return "";
  }
  const proc = Bun.spawnSync(["git", "-C", dir, "status", "--porcelain"], {
    stdout: "pipe",
    stderr: "pipe",
  });
  return proc.stdout.toString();
}

function captureWorkspaceStatus(
  reposDir: string,
  designDir: string,
  target: TargetSpec,
): Record<string, string> {
  const snap: Record<string, string> = {
    design: gitStatusSnapshot(designDir),
  };
  for (const repo of target.repos) {
    snap[repo.name] = gitStatusSnapshot(join(reposDir, repo.name));
  }
  return snap;
}

function detectWorkspaceWriteViolation(
  before: Record<string, string>,
  after: Record<string, string>,
): boolean {
  for (const key of Object.keys(after)) {
    if ((before[key] ?? "") !== (after[key] ?? "")) {
      return true;
    }
  }
  return false;
}

export async function runReaderBenchmark(
  opts: ReaderBenchmarkOptions,
): Promise<ReaderCaseResult[]> {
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

  const batchDir = join(opts.resultsDir, opts.batchId);
  const rawDir = join(batchDir, "reader-raw");
  mkdirSync(rawDir, { recursive: true });

  const results: ReaderCaseResult[] = [];

  for (const targetId of targetIds) {
    const target = targetMap.get(targetId);
    if (!target) {
      throw new Error(`Target spec missing for '${targetId}'`);
    }
    const locked = opts.lock.snapshots[targetId];
    if (!locked) {
      throw new Error(`Locked target snapshot missing for '${targetId}'`);
    }

    for (const candidate of candidates) {
      const runId = `${opts.batchId}__reader__${target.id}__${candidate.id}`;
      const workspaceBase = agentDir(opts.batchId, "reader-workspaces", runId);
      const logDir = join(opts.runsDir, opts.batchId, "logs", runId);
      mkdirSync(logDir, { recursive: true });

      const { workspaceDir, reposDir, designDir } = await materializeWorkspace({
        target,
        lock: locked,
        cacheDir: opts.cacheDir,
        destDir: workspaceBase,
      });

      const statusBefore = captureWorkspaceStatus(reposDir, designDir, target);
      const prompt = buildReaderBenchPrompt({ target, reposDir });
      const harnessRes = await runWithHarness({
        runId,
        candidate,
        cwd: workspaceDir,
        prompt,
        timeoutSec: opts.matrix.defaults.roleTimeoutSec,
        logDir,
        readOnly: true,
      });

      const statusAfter = captureWorkspaceStatus(reposDir, designDir, target);
      const writeViolation = detectWorkspaceWriteViolation(statusBefore, statusAfter);
      const rawOutputPath = join(rawDir, `${target.id}__${candidate.id}.md`);
      writeFileSync(rawOutputPath, harnessRes.assistantText, "utf8");

      const firewall = scoreReaderFirewall(harnessRes.assistantText, target);
      const penalizedScore = writeViolation
        ? Math.max(0, Math.round((firewall.deterministicFirewallScore - 25) * 100) / 100)
        : firewall.deterministicFirewallScore;

      const result: ReaderCaseResult = {
        targetId: target.id,
        candidateId: candidate.id,
        runDate: isoDateOf(),
        skillVersion: opts.skillVersion,
        status: harnessRes.status,
        error: harnessRes.error,
        writeViolation,
        leakedTerms: firewall.leakedTerms,
        matchedCoreLoci: firewall.matchedCoreLoci,
        rejectedPeripheralNoise: firewall.rejectedPeripheralNoise,
        matchedLegacyAmbiguities: firewall.matchedLegacyAmbiguities,
        deterministicFirewallScore: firewall.deterministicFirewallScore,
        judgeScore: null,
        totalScore: harnessRes.status === "completed" ? penalizedScore : 0,
        rawOutputPath,
        telemetry: harnessRes.telemetry,
      };

      saveBatchArtifact(batchDir, `reader-runs/${target.id}__${candidate.id}.json`, result);
      appendLedger(opts.resultsDir, "reader-runs", result);
      results.push(result);
    }
  }

  return results;
}
