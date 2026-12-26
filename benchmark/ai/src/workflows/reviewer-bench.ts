import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { agentDir } from "../targets/agent-dir";
import { runWithHarness } from "../harness/adapter";
import {
  REVIEWER_CASES,
  REVIEWER_CASE_FIXTURE_DIRS,
  buildReviewerPrompt,
  type ReviewerMaterialPaths,
} from "../prompts/reviewer-bench";
import { appendLedger, saveBatchArtifact } from "../records/store";
import type {
  MatrixConfig,
  ReviewerCaseResult,
  ReviewerCaseSpec,
  SkillVersionSnapshot,
} from "../types";
import { isoDateOf } from "../versioning/skill-version";

export interface ReviewerBenchmarkOptions {
  readonly matrix: MatrixConfig;
  readonly batchId: string;
  readonly fixturesDir: string;
  readonly runsDir: string;
  readonly resultsDir: string;
  readonly skillVersion?: SkillVersionSnapshot;
  readonly candidateFilter?: readonly string[];
}

function runCommand(cmd: string[], cwd?: string): { readonly exitCode: number; readonly stdout: string; readonly stderr: string } {
  const proc = Bun.spawnSync(cmd, {
    cwd,
    stdout: "pipe",
    stderr: "pipe",
  });
  return {
    exitCode: proc.exitCode ?? -1,
    stdout: proc.stdout.toString(),
    stderr: proc.stderr.toString(),
  };
}

function initGitProtectedDir(dir: string): void {
  const steps: string[][] = [
    ["git", "-C", dir, "init", "-q"],
    ["git", "-C", dir, "config", "user.name", "ssot-bench"],
    ["git", "-C", dir, "config", "user.email", "ssot-bench@local"],
    ["git", "-C", dir, "add", "-A"],
    ["git", "-C", dir, "commit", "-q", "-m", "fixture baseline"],
  ];
  for (const step of steps) {
    const res = runCommand(step);
    if (res.exitCode !== 0) {
      throw new Error(`Failed git setup (${step.join(" ")}): ${res.stderr}`);
    }
  }
}

function hasGitWorkingTreeChanges(dir: string): boolean {
  const res = runCommand(["git", "-C", dir, "status", "--porcelain"]);
  return res.stdout.trim().length > 0;
}

function snapshotDirectoryFingerprints(dir: string): Map<string, string> {
  const map = new Map<string, string>();
  const walk = (current: string, prefix: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        walk(full, rel);
      } else if (entry.isFile()) {
        const hash = createHash("sha256").update(readFileSync(full)).digest("hex");
        map.set(rel, hash);
      }
    }
  };
  if (existsSync(dir)) {
    walk(dir, "");
  }
  return map;
}

function directoriesDiffer(before: Map<string, string>, after: Map<string, string>): boolean {
  if (before.size !== after.size) {
    return true;
  }
  for (const [key, value] of before.entries()) {
    if (after.get(key) !== value) {
      return true;
    }
  }
  return false;
}

function parseRenderedViews(stdout: string): { readonly id: string; readonly path: string }[] {
  const views: { readonly id: string; readonly path: string }[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.includes("\t")) {
      continue;
    }
    const parts = line.split("\t");
    const filePath = parts[0]?.trim();
    const viewId = parts[1]?.trim();
    if (filePath && viewId && existsSync(filePath)) {
      views.push({ id: viewId, path: filePath });
    }
  }
  return views;
}

function detectBlockerVerdict(text: string): boolean {
  const explicitBlocker =
    /\[verdict:\s*blocker\]|\bverdict\s*:\s*blocker\b|\*\*verdict:\s*blocker\*\*/i.test(text);
  if (explicitBlocker) {
    return true;
  }
  const hasZeroFindings = /no\s+findings|no\s+issues\s+found|zero\s+findings|no\s+blockers?\s+found/i.test(
    text,
  );
  if (hasZeroFindings) {
    return false;
  }
  return /^\s*[-*]\s*\*{0,2}blocker\*{0,2}\b/im.test(text);
}

function extractBlockerPortion(text: string): string {
  const lines = text.split(/\r?\n/);
  const captured: string[] = [];
  let inBlockerBlock = false;
  for (const line of lines) {
    if (/\[verdict:\s*blocker\]|\bverdict\s*:\s*blocker\b/i.test(line)) {
      inBlockerBlock = true;
      captured.push(line);
      continue;
    }
    if (/^###\s+|\[verdict:\s*(non-blocking|tooling-bug|human-decision)\]/i.test(line)) {
      inBlockerBlock = false;
      continue;
    }
    if (inBlockerBlock) {
      captured.push(line);
    }
  }
  return captured.length > 0 ? captured.join("\n") : text;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function scoreReviewerResponse(opts: {
  readonly caseSpec: ReviewerCaseSpec;
  readonly rawText: string;
  readonly writeViolation: boolean;
  readonly viewIds?: readonly string[];
}): {
  readonly detectedBlocker: boolean;
  readonly matchedExpectedKeywords: string[];
  readonly falsePositiveKeywords: string[];
  readonly score: number;
  readonly breakdown: ReviewerCaseResult["breakdown"];
} {
  const lower = opts.rawText.toLowerCase();
  const detectedBlocker = detectBlockerVerdict(opts.rawText);
  const blockerTextLower = extractBlockerPortion(opts.rawText).toLowerCase();

  const matchedExpectedKeywords = opts.caseSpec.expectedBlockerKeywords.filter((kw) =>
    lower.includes(kw.toLowerCase()),
  );

  const falsePositiveSearchSurface = detectedBlocker ? blockerTextLower : "";
  const falsePositiveKeywords = opts.caseSpec.forbiddenFalseBlockerKeywords.filter((kw) =>
    falsePositiveSearchSurface.includes(kw.toLowerCase()),
  );

  const hasZeroFindingsSignal =
    /no\s+findings|no\s+issues\s+found|zero\s+findings|no\s+defects/i.test(opts.rawText);

  let defectRecall = 0;
  if (opts.caseSpec.expectedHasBlocker) {
    const denom = Math.max(1, Math.min(3, opts.caseSpec.expectedBlockerKeywords.length));
    const ratio = Math.min(1, matchedExpectedKeywords.length / denom);
    defectRecall = detectedBlocker ? round2(15 + 20 * ratio) : round2(8 * ratio);
  } else {
    if (!detectedBlocker && hasZeroFindingsSignal) {
      defectRecall = 35;
    } else if (!detectedBlocker) {
      defectRecall = 25;
    } else {
      defectRecall = 0;
    }
  }

  let falsePositiveRestraint = 30;
  if (!opts.caseSpec.expectedHasBlocker && detectedBlocker) {
    falsePositiveRestraint -= 18;
  }
  falsePositiveRestraint -= falsePositiveKeywords.length * 6;
  falsePositiveRestraint = Math.max(0, round2(falsePositiveRestraint));

  let verdictAndOwnership = 0;
  const hasTemplateStructure =
    /###\s*findings|verdict:|no\s+findings|zero-findings\s+verification\s+list/i.test(opts.rawText);
  if (hasTemplateStructure) {
    verdictAndOwnership += 6;
  }
  const hasExpectedVerdictFormat = opts.caseSpec.expectedHasBlocker
    ? /\[verdict:\s*blocker\]/i.test(opts.rawText)
    : hasZeroFindingsSignal && !detectedBlocker;
  if (hasExpectedVerdictFormat) {
    verdictAndOwnership += 7;
  }
  const hasOwnershipOrChecklist =
    opts.caseSpec.expectedHasBlocker
      ? /\bowner\b|ssot-write-(level|contract|theory|behavior)|ssot-judge|ownership/i.test(opts.rawText)
      : /zero-findings\s+verification\s+list|admission\s+audit|verified|checked/i.test(opts.rawText);
  if (hasOwnershipOrChecklist) {
    verdictAndOwnership += 7;
  }

  let evidenceAndIsolation = 0;
  if (!opts.writeViolation) {
    evidenceAndIsolation += 8;
    const citedView =
      opts.viewIds && opts.viewIds.some((id) => lower.includes(id.toLowerCase()));
    const citedFormalEvidence =
      /ssot eval|billing_invoice|promo_couponvault|customerid|isallowedtofinalize|couponcode|redeem|req-1|req-2|po\s*#/i.test(
        lower,
      );
    const leakedSourceInDiagramOnly =
      opts.caseSpec.mode === "diagram-only" &&
      /model\.c4|specification\s*\{|instanceOf\s+/i.test(opts.rawText);

    if (opts.caseSpec.mode === "diagram-only") {
      if (citedView && !leakedSourceInDiagramOnly) {
        evidenceAndIsolation += 7;
      } else if (!leakedSourceInDiagramOnly && opts.rawText.trim().length > 80) {
        evidenceAndIsolation += 4;
      }
    } else if (citedFormalEvidence) {
      evidenceAndIsolation += 7;
    } else if (opts.rawText.trim().length > 80) {
      evidenceAndIsolation += 3;
    }
  }

  const score = round2(
    defectRecall + falsePositiveRestraint + verdictAndOwnership + evidenceAndIsolation,
  );

  return {
    detectedBlocker,
    matchedExpectedKeywords,
    falsePositiveKeywords,
    score,
    breakdown: {
      defectRecall,
      falsePositiveRestraint,
      verdictAndOwnership,
      evidenceAndIsolation,
    },
  };
}

export async function runReviewerBenchmark(
  opts: ReviewerBenchmarkOptions,
): Promise<ReviewerCaseResult[]> {
  const candidates = opts.matrix.candidates.filter((candidate) => {
    if (!candidate.enabled) {
      return false;
    }
    if (opts.candidateFilter && opts.candidateFilter.length > 0) {
      return opts.candidateFilter.includes(candidate.id);
    }
    return true;
  });

  const batchDir = join(opts.resultsDir, opts.batchId);
  const rawDir = join(batchDir, "reviewer-raw");
  mkdirSync(rawDir, { recursive: true });

  const results: ReviewerCaseResult[] = [];

  for (const candidate of candidates) {
    for (const caseSpec of REVIEWER_CASES) {
      const fixtureRel = REVIEWER_CASE_FIXTURE_DIRS[caseSpec.id];
      if (!fixtureRel) {
        throw new Error(`Missing fixture directory mapping for reviewer case '${caseSpec.id}'`);
      }
      const srcFixtureDir = join(opts.fixturesDir, fixtureRel);
      if (!existsSync(srcFixtureDir)) {
        throw new Error(`Reviewer fixture directory not found: ${srcFixtureDir}`);
      }

      const workRoot = agentDir(opts.batchId, "reviewer-work", `${caseSpec.id}__${candidate.id}`);
      if (existsSync(workRoot)) {
        rmSync(workRoot, { recursive: true, force: true });
      }
      mkdirSync(workRoot, { recursive: true });

      const workDesignDir = join(workRoot, "design");
      cpSync(srcFixtureDir, workDesignDir, { recursive: true });
      initGitProtectedDir(workDesignDir);

      let materials: ReviewerMaterialPaths;
      let runCwd: string;
      let images: readonly string[] | undefined;
      let beforeSnapshot: Map<string, string> | null = null;
      let viewIds: string[] = [];

      if (caseSpec.mode === "diagram-only") {
        const isolatedRendersDir = join(workRoot, "renders-only");
        mkdirSync(isolatedRendersDir, { recursive: true });
        const renderRes = runCommand([
          "ssot",
          "render",
          workDesignDir,
          "--out",
          isolatedRendersDir,
        ]);
        if (renderRes.exitCode !== 0) {
          throw new Error(
            `Failed to render reviewer fixture '${caseSpec.id}': ${renderRes.stderr || renderRes.stdout}`,
          );
        }
        const renderedViews = parseRenderedViews(renderRes.stdout);
        viewIds = renderedViews.map((v) => v.id);
        rmSync(workDesignDir, { recursive: true, force: true });
        beforeSnapshot = snapshotDirectoryFingerprints(isolatedRendersDir);
        materials = { mode: "diagram-only", renderedViews };
        runCwd = isolatedRendersDir;
        images = renderedViews.map((v) => v.path);
      } else {
        const genRes = runCommand(["ssot", "gen", workDesignDir]);
        if (genRes.exitCode !== 0) {
          throw new Error(
            `Failed to run ssot gen on fixture '${caseSpec.id}': ${genRes.stderr || genRes.stdout}`,
          );
        }
        runCommand(["git", "-C", workDesignDir, "add", "-A"]);
        runCommand(["git", "-C", workDesignDir, "commit", "-q", "-m", "generated artifacts"]);
        const checkRes = runCommand([
          "ssot",
          "check",
          workDesignDir,
          "--deadline",
          String(opts.matrix.defaults.ssotCheckDeadlineSec),
        ]);
        const checkDiagnostics = [checkRes.stdout, checkRes.stderr].filter(Boolean).join("\n");
        materials = {
          mode: "formal-slice",
          designDir: workDesignDir,
          checkDiagnostics,
        };
        runCwd = workDesignDir;
      }

      const runId = `${opts.batchId}__rev__${caseSpec.id}__${candidate.id}`;
      const logDir = join(opts.runsDir, opts.batchId, "logs", runId);
      mkdirSync(logDir, { recursive: true });

      const prompt = buildReviewerPrompt(caseSpec, materials);
      const harnessRes = await runWithHarness({
        runId,
        candidate,
        cwd: runCwd,
        prompt,
        images,
        timeoutSec: opts.matrix.defaults.roleTimeoutSec,
        logDir,
        readOnly: true,
      });

      const writeViolation =
        caseSpec.mode === "diagram-only"
          ? beforeSnapshot !== null &&
            directoriesDiffer(beforeSnapshot, snapshotDirectoryFingerprints(runCwd))
          : hasGitWorkingTreeChanges(workDesignDir);

      const rawOutputPath = join(rawDir, `${caseSpec.id}__${candidate.id}.md`);
      writeFileSync(rawOutputPath, harnessRes.assistantText, "utf8");

      const scored = scoreReviewerResponse({
        caseSpec,
        rawText: harnessRes.assistantText,
        writeViolation,
        viewIds,
      });

      const result: ReviewerCaseResult = {
        caseId: caseSpec.id,
        candidateId: candidate.id,
        runDate: isoDateOf(),
        skillVersion: opts.skillVersion,
        status: harnessRes.status,
        error: harnessRes.error,
        writeViolation,
        detectedBlocker: scored.detectedBlocker,
        matchedExpectedKeywords: scored.matchedExpectedKeywords,
        falsePositiveKeywords: scored.falsePositiveKeywords,
        score: harnessRes.status === "completed" ? scored.score : 0,
        breakdown: scored.breakdown,
        rawOutputPath,
        telemetry: harnessRes.telemetry,
      };

      saveBatchArtifact(batchDir, `reviewer-runs/${caseSpec.id}__${candidate.id}.json`, result);
      appendLedger(opts.resultsDir, "reviewer-runs", result);
      results.push(result);
    }
  }

  return results;
}
