import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runWithHarness } from "../harness/adapter";
import { buildReaderBenchPrompt } from "../prompts/reader-bench";
import { appendLedger, saveBatchArtifact } from "../records/store";
import { scoreReaderFirewall } from "../scoring/score";
import { materializeWorkspace } from "../targets/snapshot";
import type {
  MatrixConfig,
  ReaderCaseResult,
  TargetId,
  TargetSpec,
  TargetsConfig,
  TargetsLockFile,
} from "../types";

export interface ReaderBenchmarkOptions {
  readonly matrix: MatrixConfig;
  readonly targets: TargetsConfig;
  readonly lock: TargetsLockFile;
  readonly batchId: string;
  readonly cacheDir: string;
  readonly runsDir: string;
  readonly resultsDir: string;
  readonly candidateFilter?: readonly string[];
  readonly targetFilter?: readonly TargetId[];
}

function hasGitChanges(dir: string): boolean {
  if (!existsSync(dir)) {
    return false;
  }
  const proc = Bun.spawnSync(["git", "-C", dir, "status", "--porcelain"], {
    stdout: "pipe",
    stderr: "pipe",
  });
  return proc.stdout.toString().trim().length > 0;
}

function detectWorkspaceWriteViolation(
  reposDir: string,
  designDir: string,
  target: TargetSpec,
): boolean {
  if (hasGitChanges(designDir)) {
    return true;
  }
  for (const repo of target.repos) {
    const repoDir = join(reposDir, repo.name);
    if (hasGitChanges(repoDir)) {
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
      const workspaceBase = join(opts.runsDir, opts.batchId, "reader-workspaces", runId);
      const logDir = join(opts.runsDir, opts.batchId, "logs", runId);
      mkdirSync(logDir, { recursive: true });

      const { workspaceDir, reposDir, designDir } = await materializeWorkspace({
        target,
        lock: locked,
        cacheDir: opts.cacheDir,
        destDir: workspaceBase,
      });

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

      const writeViolation = detectWorkspaceWriteViolation(reposDir, designDir, target);
      const rawOutputPath = join(rawDir, `${target.id}__${candidate.id}.md`);
      writeFileSync(rawOutputPath, harnessRes.assistantText, "utf8");

      const firewall = scoreReaderFirewall(harnessRes.assistantText, target);
      const penalizedScore = writeViolation
        ? Math.max(0, Math.round((firewall.deterministicFirewallScore - 25) * 100) / 100)
        : firewall.deterministicFirewallScore;

      const result: ReaderCaseResult = {
        targetId: target.id,
        candidateId: candidate.id,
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
