import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { computeArtifactScoreCard } from "../scoring/score";
import type {
  ArchiveEntrySummary,
  ArchiveIndex,
  ComparisonDeltaRow,
  EvaluationComparison,
  HarnessKind,
  JudgeReport,
  MainRunRecord,
  ReaderCaseResult,
  ReviewerCaseResult,
  SkillVersionSnapshot,
} from "../types";
import { diffSkillVersions, isoDateOf } from "../versioning/skill-version";
import { loadBatchRecords } from "./store";

export interface ArchiveBatchOptions {
  readonly batchId: string;
  readonly resultsDir: string;
  readonly runsDir: string;
  readonly fallbackSkillVersion: SkillVersionSnapshot;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

function inferHarnessFromCandidateId(candidateId: string): HarnessKind {
  if (candidateId.startsWith("agy-")) return "agy";
  if (candidateId.startsWith("claude-code-")) return "claude-code";
  if (candidateId.startsWith("omp-")) return "omp";
  if (candidateId.startsWith("autolith-")) return "autolith";
  return "dim";
}

function inferModelFromCandidateId(candidateId: string): string {
  if (
    candidateId.includes("deepseek-v4-1-flash") ||
    candidateId.includes("deepseek-v4.1-flash")
  ) {
    return "commandcode/deepseek/deepseek-v4.1-flash";
  }
  if (candidateId.includes("sonnet-5-6")) return "anthropic/claude-sonnet-5-6";
  if (candidateId.includes("opus-5-6") || candidateId.includes("opus")) {
    return "anthropic/claude-opus-5-6";
  }
  return "gemini-4-neon-high";
}

function inferEffortFromCandidateId(candidateId: string): ArchiveEntrySummary["effort"] {
  if (candidateId.endsWith("-low")) return "low";
  if (candidateId.endsWith("-medium")) return "medium";
  if (candidateId.endsWith("-xhigh")) return "xhigh";
  if (candidateId.endsWith("-max")) return "max";
  return "high";
}

function normalizeModelKey(modelId: string): string {
  const lower = modelId.trim().toLowerCase();
  const slashIdx = lower.lastIndexOf("/");
  return slashIdx >= 0 ? lower.slice(slashIdx + 1) : lower;
}

const mean = (values: readonly number[]): number | null =>
  values.length === 0 ? null : round2(values.reduce((acc, v) => acc + v, 0) / values.length);

function copyDesignTextSnapshot(srcDesignDir: string, destDesignDir: string): boolean {
  if (!existsSync(srcDesignDir)) {
    return false;
  }
  if (existsSync(destDesignDir)) {
    rmSync(destDesignDir, { recursive: true, force: true });
  }
  mkdirSync(destDesignDir, { recursive: true });
  let copied = 0;

  const walk = (src: string, dest: string): void => {
    for (const entry of readdirSync(src, { withFileTypes: true })) {
      if (entry.name === ".git" || entry.name === ".DS_Store") {
        continue;
      }
      const srcPath = join(src, entry.name);
      const destPath = join(dest, entry.name);
      if (entry.isDirectory()) {
        mkdirSync(destPath, { recursive: true });
        walk(srcPath, destPath);
      } else if (entry.isFile()) {
        cpSync(srcPath, destPath);
        copied += 1;
      }
    }
  };

  walk(srcDesignDir, destDesignDir);
  return copied > 0;
}

function archiveSessionLogs(logsDir: string, runId: string, destDir: string): void {
  if (!existsSync(logsDir)) {
    return;
  }
  const attemptPrefix = `${runId}__`;
  const names = readdirSync(logsDir).filter((n) => n === runId || n.startsWith(attemptPrefix));
  if (names.length === 0) {
    return;
  }
  rmSync(destDir, { recursive: true, force: true });
  mkdirSync(destDir, { recursive: true });
  for (const name of names) {
    const tar = Bun.spawnSync(["tar", "-cf", "-", name], {
      cwd: logsDir,
      env: { ...process.env, COPYFILE_DISABLE: "1" },
    });
    if (tar.exitCode !== 0) {
      throw new Error(`Cannot pack session logs of ${name}: ${tar.stderr.toString().trim()}`);
    }
    const label = name === runId ? "run" : name.slice(attemptPrefix.length);
    writeFileSync(
      join(destDir, `${label}.tar.zst`),
      Bun.zstdCompressSync(tar.stdout, { level: 19 }),
    );
  }
}

function writeJson(filePath: string, payload: unknown): void {
  mkdirSync(dirname(filePath), { recursive: true });
  writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

function inferRunDate(
  mainRuns: readonly MainRunRecord[],
  reviewerResults: readonly ReviewerCaseResult[],
  readerResults: readonly ReaderCaseResult[],
  batchId: string,
): string {
  const fromMain = mainRuns[0]?.runDate ?? mainRuns[0]?.startedAt;
  if (fromMain) return isoDateOf(fromMain);
  const fromRev = reviewerResults[0]?.runDate;
  if (fromRev) return isoDateOf(fromRev);
  const fromRead = readerResults[0]?.runDate;
  if (fromRead) return isoDateOf(fromRead);
  const m = /(\d{4})(\d{2})(\d{2})/.exec(batchId);
  if (m && m[1] && m[2] && m[3]) {
    return `${m[1]}-${m[2]}-${m[3]}`;
  }
  return isoDateOf();
}

export function inferSkillVersion(
  mainRuns: readonly MainRunRecord[],
  reviewerResults: readonly ReviewerCaseResult[],
  readerResults: readonly ReaderCaseResult[],
  fallback: SkillVersionSnapshot,
): SkillVersionSnapshot {
  for (const r of mainRuns) {
    if (r.skillVersion) return r.skillVersion;
  }
  for (const r of reviewerResults) {
    if (r.skillVersion) return r.skillVersion;
  }
  for (const r of readerResults) {
    if (r.skillVersion) return r.skillVersion;
  }
  return fallback;
}

function copyRawTextFiles(
  srcRawPaths: readonly string[],
  destRawDir: string,
): void {
  mkdirSync(destRawDir, { recursive: true });
  for (const src of srcRawPaths) {
    if (!existsSync(src)) continue;
    const base = src.split("/").pop();
    if (!base) continue;
    cpSync(src, join(destRawDir, base));
  }
}

export function archiveBatchResults(opts: ArchiveBatchOptions): readonly ArchiveEntrySummary[] {
  const batchDir = join(opts.resultsDir, opts.batchId);
  const loaded = loadBatchRecords(batchDir);
  const runDate = inferRunDate(
    loaded.mainRuns,
    loaded.reviewerResults,
    loaded.readerResults,
    opts.batchId,
  );
  const skillVersion = inferSkillVersion(
    loaded.mainRuns,
    loaded.reviewerResults,
    loaded.readerResults,
    opts.fallbackSkillVersion,
  );

  const skillDir = join(opts.resultsDir, "archive", runDate, skillVersion.skillVersionId);
  mkdirSync(skillDir, { recursive: true });
  writeJson(join(skillDir, "skill-manifest.json"), skillVersion);

  const candidateIds = new Set<string>();
  for (const r of loaded.mainRuns) candidateIds.add(r.candidateId);
  for (const r of loaded.reviewerResults) candidateIds.add(r.candidateId);
  for (const r of loaded.readerResults) candidateIds.add(r.candidateId);

  const summaries: ArchiveEntrySummary[] = [];

  for (const candidateId of [...candidateIds].sort()) {
    const candMain = loaded.mainRuns.filter((r) => r.candidateId === candidateId);
    const candReviewer = loaded.reviewerResults.filter((r) => r.candidateId === candidateId);
    const candReader = loaded.readerResults.filter((r) => r.candidateId === candidateId);

    const candDir = join(skillDir, candidateId);
    mkdirSync(candDir, { recursive: true });

    const firstMain = candMain[0];
    const candidateLabel = firstMain?.candidateLabel ?? candidateId;
    const harness: HarnessKind = firstMain?.harness ?? inferHarnessFromCandidateId(candidateId);
    const modelId = firstMain?.modelId ?? inferModelFromCandidateId(candidateId);
    const effort = firstMain?.effort ?? inferEffortFromCandidateId(candidateId);

    const mainTargets: ArchiveEntrySummary["mainTargets"] = {};
    const finalScores: number[] = [];
    const peerScores: number[] = [];

    for (const run of candMain) {
      const targetArchiveDir = join(candDir, "main", run.targetId);
      mkdirSync(targetArchiveDir, { recursive: true });

      const stampedRun: MainRunRecord = {
        ...run,
        runDate: run.runDate ?? runDate,
        skillVersion: run.skillVersion ?? skillVersion,
      };
      const runJudges: JudgeReport[] = loaded.judgeReports
        .filter((j) => j.producerRunId === run.runId)
        .map((j) => ({
          ...j,
          runDate: j.runDate ?? runDate,
          skillVersion: j.skillVersion ?? skillVersion,
        }));

      const card = computeArtifactScoreCard(stampedRun, runJudges);
      writeJson(join(targetArchiveDir, "record.json"), stampedRun);
      writeJson(join(targetArchiveDir, "cross-evals.json"), runJudges);

      archiveSessionLogs(
        join(opts.runsDir, opts.batchId, "logs"),
        run.runId,
        join(targetArchiveDir, "session-logs"),
      );

      const candidateDesignSources = [
        join(run.artifactDir, "design"),
        run.designDir,
        join(opts.runsDir, opts.batchId, "artifacts", run.runId, "design"),
        join(opts.runsDir, opts.batchId, "workspaces", run.runId, "design"),
      ];
      const destDesign = join(targetArchiveDir, "design");
      let designRelPath: string | null = null;
      for (const src of candidateDesignSources) {
        if (existsSync(src)) {
          if (copyDesignTextSnapshot(src, destDesign)) {
            designRelPath = relative(opts.resultsDir, destDesign).split("\\").join("/");
            break;
          }
        }
      }
      if (
        designRelPath === null &&
        existsSync(destDesign) &&
        readdirSync(destDesign).length > 0
      ) {
        designRelPath = relative(opts.resultsDir, destDesign).split("\\").join("/");
      }

      if (card.finalScore !== null) {
        finalScores.push(card.finalScore);
      }
      if (card.peerFinalScore !== null) {
        peerScores.push(card.peerFinalScore);
      }

      mainTargets[run.targetId] = {
        runId: run.runId,
        status: run.status,
        d1Score: card.d1GateScore,
        allJudgeMean: card.allJudgeMean,
        peerJudgeMean: card.peerJudgeMean,
        finalScore: card.finalScore,
        peerFinalScore: card.peerFinalScore,
        selfPreferenceDelta: card.selfPreferenceDelta,
        checkVerdict: run.gate?.checkVerdict ?? "ERROR",
        explainFresh: run.gate?.explainSummary.fresh ?? 0,
        explainMissing: run.gate?.explainSummary.missing ?? 0,
        jargonHits: run.gate?.explainSummary.jargonHits ?? 0,
        carrierCounts: run.gate?.counts ?? null,
        wallMs: run.telemetry.wallMs,
        costUsd: run.telemetry.costUsd,
        designRelPath,
      };
    }

    if (candReviewer.length > 0) {
      const revDir = join(candDir, "reviewer");
      const stampedRev = candReviewer.map((r) => ({
        ...r,
        runDate: r.runDate ?? runDate,
        skillVersion: r.skillVersion ?? skillVersion,
      }));
      writeJson(join(revDir, "results.json"), stampedRev);
      copyRawTextFiles(
        candReviewer.map((r) => r.rawOutputPath),
        join(revDir, "raw"),
      );
    }

    if (candReader.length > 0) {
      const readDir = join(candDir, "reader");
      const stampedRead = candReader.map((r) => ({
        ...r,
        runDate: r.runDate ?? runDate,
        skillVersion: r.skillVersion ?? skillVersion,
      }));
      writeJson(join(readDir, "results.json"), stampedRead);
      copyRawTextFiles(
        candReader.map((r) => r.rawOutputPath),
        join(readDir, "raw"),
      );
    }

    const summary: ArchiveEntrySummary = {
      schemaVersion: 1,
      runDate,
      batchId: opts.batchId,
      skillVersionId: skillVersion.skillVersionId,
      skillVersion,
      candidateId,
      candidateLabel,
      harness,
      modelId,
      effort,
      archiveRelPath: relative(opts.resultsDir, candDir).split("\\").join("/"),
      archivedAt: new Date().toISOString(),
      mainTargets,
      mainMeanFinalScore: mean(finalScores),
      mainMeanPeerFinalScore: mean(peerScores),
      reviewerMeanScore: mean(candReviewer.map((r) => r.score)),
      reviewerCaseCount: candReviewer.length,
      readerMeanScore: mean(candReader.map((r) => r.totalScore)),
      readerCaseCount: candReader.length,
    };

    writeJson(join(candDir, "summary.json"), summary);
    summaries.push(summary);
  }

  rebuildArchiveIndex(opts.resultsDir);
  return summaries;
}

export function rebuildArchiveIndex(resultsDir: string): ArchiveIndex {
  const archiveRoot = join(resultsDir, "archive");
  const entries: ArchiveEntrySummary[] = [];

  if (existsSync(archiveRoot)) {
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "design" || entry.name === "raw") continue;
          walk(full);
        } else if (entry.isFile() && entry.name === "summary.json") {
          try {
            const parsed = JSON.parse(readFileSync(full, "utf8")) as ArchiveEntrySummary;
            if (parsed.schemaVersion === 1 && typeof parsed.skillVersionId === "string") {
              entries.push(parsed);
            }
          } catch {
            continue;
          }
        }
      }
    };
    walk(archiveRoot);
  }

  entries.sort(
    (a, b) =>
      b.runDate.localeCompare(a.runDate) ||
      a.skillVersionId.localeCompare(b.skillVersionId) ||
      (b.mainMeanPeerFinalScore ?? -1) - (a.mainMeanPeerFinalScore ?? -1) ||
      a.candidateId.localeCompare(b.candidateId),
  );

  const index: ArchiveIndex = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    entries,
  };

  writeJson(join(resultsDir, "index.json"), index);
  writeFileSync(join(resultsDir, "HISTORY.md"), generateHistoryMarkdown(index), "utf8");
  return index;
}

function fmtOpt(val: number | null, digits = 2): string {
  return val === null ? "—" : val.toFixed(digits);
}

function fmtSignedOpt(val: number | null): string {
  if (val === null) return "—";
  return `${val > 0 ? "+" : ""}${val.toFixed(2)}`;
}

export function generateHistoryMarkdown(index: ArchiveIndex): string {
  const lines: string[] = [
    "# SSoT Benchmark Longitudinal Registry (Date × Skill Version × Model)",
    "",
    `- **Generated**: ${index.generatedAt}`,
    `- **Total Archived Evaluations**: ${index.entries.length}`,
    "",
    "## 1. All Archived Evaluations",
    "",
    "| Date | Skill Version | Skills Commit | Candidate | Harness | Main Final /100 | Main Peer /100 | DuckDB /100 | Element IM /100 | Reviewer /100 | Reader /100 | Archive |",
    "| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |",
  ];

  for (const e of index.entries) {
    const duck = e.mainTargets["duckdb"];
    const elem = e.mainTargets["element-im"];
    const shortCommit = e.skillVersion.skillsLastCommit.slice(0, 7);
    lines.push(
      `| ${e.runDate} | \`${e.skillVersionId}\` | \`${shortCommit}\` | ${e.candidateLabel} | ${e.harness} | ${fmtOpt(e.mainMeanFinalScore)} | ${fmtOpt(e.mainMeanPeerFinalScore)} | ${fmtOpt(duck?.finalScore ?? null)} | ${fmtOpt(elem?.finalScore ?? null)} | ${fmtOpt(e.reviewerMeanScore)} | ${fmtOpt(e.readerMeanScore)} | \`${e.archiveRelPath}\` |`,
    );
  }

  lines.push("");
  lines.push("## 2. Skill Evolution Tracking (Same Model Across Skill Versions)");
  lines.push("");

  const byCandidate = new Map<string, ArchiveEntrySummary[]>();
  for (const entry of index.entries) {
    const list = byCandidate.get(entry.candidateId) ?? [];
    list.push(entry);
    byCandidate.set(entry.candidateId, list);
  }

  let hasEvolutionRows = false;
  const evoRows: string[] = [
    "| Model / Candidate | Baseline (Date / Skill) | Candidate (Date / Skill) | Changed Skill Files | Main Final Δ | Main Peer Δ | Reviewer Δ | Reader Δ |",
    "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: |",
  ];

  for (const [candidateId, list] of [...byCandidate.entries()].sort()) {
    const chronological = [...list].sort(
      (a, b) =>
        a.runDate.localeCompare(b.runDate) ||
        a.archivedAt.localeCompare(b.archivedAt),
    );
    for (let i = 1; i < chronological.length; i += 1) {
      const prev = chronological[i - 1];
      const curr = chronological[i];
      if (!prev || !curr) continue;
      if (prev.skillVersionId === curr.skillVersionId) continue;
      hasEvolutionRows = true;
      const diff = diffSkillVersions(prev.skillVersion, curr.skillVersion);
      const changedCount =
        diff.addedFiles.length + diff.removedFiles.length + diff.modifiedFiles.length;
      const dFinal =
        prev.mainMeanFinalScore !== null && curr.mainMeanFinalScore !== null
          ? round2(curr.mainMeanFinalScore - prev.mainMeanFinalScore)
          : null;
      const dPeer =
        prev.mainMeanPeerFinalScore !== null && curr.mainMeanPeerFinalScore !== null
          ? round2(curr.mainMeanPeerFinalScore - prev.mainMeanPeerFinalScore)
          : null;
      const dRev =
        prev.reviewerMeanScore !== null && curr.reviewerMeanScore !== null
          ? round2(curr.reviewerMeanScore - prev.reviewerMeanScore)
          : null;
      const dRead =
        prev.readerMeanScore !== null && curr.readerMeanScore !== null
          ? round2(curr.readerMeanScore - prev.readerMeanScore)
          : null;
      evoRows.push(
        `| \`${candidateId}\` | ${prev.runDate} / \`${prev.skillVersionId}\` | ${curr.runDate} / \`${curr.skillVersionId}\` | ${changedCount} | ${fmtSignedOpt(dFinal)} | ${fmtSignedOpt(dPeer)} | ${fmtSignedOpt(dRev)} | ${fmtSignedOpt(dRead)} |`,
      );
    }
  }

  if (hasEvolutionRows) {
    lines.push(...evoRows);
  } else {
    lines.push(
      "_Baseline skill version established. After modifying `skills/ssot*`, run a new batch and `archive` to populate Skill Evolution deltas automatically._",
    );
  }

  lines.push("");
  lines.push("## 3. Harness Comparison (Same Model, Effort & Skill Version Across Harnesses)");
  lines.push("");

  const byHarnessGroup = new Map<string, ArchiveEntrySummary[]>();
  for (const entry of index.entries) {
    const groupKey = `${entry.skillVersionId}::${normalizeModelKey(entry.modelId)}::${entry.effort}`;
    const list = byHarnessGroup.get(groupKey) ?? [];
    list.push(entry);
    byHarnessGroup.set(groupKey, list);
  }

  let hasHarnessRows = false;
  const harnessRows: string[] = [
    "| Skill Version | Model | Effort | Harness | Date | Main Final /100 | Main Peer /100 | Reviewer /100 | Reader /100 | Candidate |",
    "| --- | --- | --- | --- | --- | ---: | ---: | ---: | ---: | --- |",
  ];

  for (const [, list] of [...byHarnessGroup.entries()].sort()) {
    const distinctHarnesses = new Set(list.map((e) => e.harness));
    if (distinctHarnesses.size < 2) {
      continue;
    }
    hasHarnessRows = true;
    const latestByHarness = new Map<HarnessKind, ArchiveEntrySummary>();
    for (const item of [...list].sort(
      (a, b) => a.runDate.localeCompare(b.runDate) || a.archivedAt.localeCompare(b.archivedAt),
    )) {
      latestByHarness.set(item.harness, item);
    }
    const sortedEntries = [...latestByHarness.values()].sort(
      (a, b) =>
        (b.mainMeanPeerFinalScore ?? b.mainMeanFinalScore ?? -1) -
          (a.mainMeanPeerFinalScore ?? a.mainMeanFinalScore ?? -1) ||
        a.harness.localeCompare(b.harness),
    );
    for (const e of sortedEntries) {
      harnessRows.push(
        `| \`${e.skillVersionId}\` | \`${normalizeModelKey(e.modelId)}\` | \`${e.effort}\` | \`${e.harness}\` | ${e.runDate} | ${fmtOpt(e.mainMeanFinalScore)} | ${fmtOpt(e.mainMeanPeerFinalScore)} | ${fmtOpt(e.reviewerMeanScore)} | ${fmtOpt(e.readerMeanScore)} | \`${e.candidateId}\` |`,
      );
    }
  }

  if (hasHarnessRows) {
    lines.push(...harnessRows);
  } else {
    lines.push(
      "_Archive at least two harnesses running the same model, effort, and skill version to populate Harness Comparison rows automatically._",
    );
  }

  lines.push("");
  return `${lines.join("\n").trimEnd()}\n`;
}

function deltaRow(
  label: string,
  baseline: number | null,
  candidate: number | null,
): ComparisonDeltaRow {
  const delta =
    baseline !== null && candidate !== null ? round2(candidate - baseline) : null;
  return { label, baseline, candidate, delta };
}

export function compareArchiveEntries(
  baseline: ArchiveEntrySummary,
  candidate: ArchiveEntrySummary,
): EvaluationComparison {
  const sameModelAndEffort =
    normalizeModelKey(baseline.modelId) === normalizeModelKey(candidate.modelId) &&
    baseline.effort === candidate.effort;
  const mode: EvaluationComparison["mode"] =
    baseline.candidateId === candidate.candidateId &&
    baseline.skillVersionId !== candidate.skillVersionId
      ? "skill-evolution"
      : baseline.skillVersionId === candidate.skillVersionId &&
          sameModelAndEffort &&
          baseline.harness !== candidate.harness
        ? "harness-comparison"
        : baseline.skillVersionId === candidate.skillVersionId &&
            baseline.candidateId !== candidate.candidateId
          ? "model-comparison"
          : "cross-matrix";

  const skillDiff = diffSkillVersions(baseline.skillVersion, candidate.skillVersion);
  const metrics: ComparisonDeltaRow[] = [
    deltaRow("Main Mean Final (/100)", baseline.mainMeanFinalScore, candidate.mainMeanFinalScore),
    deltaRow("Main Mean Peer (/100)", baseline.mainMeanPeerFinalScore, candidate.mainMeanPeerFinalScore),
    deltaRow("Standalone Reviewer (/100)", baseline.reviewerMeanScore, candidate.reviewerMeanScore),
    deltaRow("Standalone Reader (/100)", baseline.readerMeanScore, candidate.readerMeanScore),
  ];

  const allTargets = new Set<string>([
    ...Object.keys(baseline.mainTargets),
    ...Object.keys(candidate.mainTargets),
  ]);
  const perTargetMetrics: Record<string, readonly ComparisonDeltaRow[]> = {};
  for (const tid of [...allTargets].sort()) {
    const b = baseline.mainTargets[tid];
    const c = candidate.mainTargets[tid];
    perTargetMetrics[tid] = [
      deltaRow("Final (/100)", b?.finalScore ?? null, c?.finalScore ?? null),
      deltaRow("Peer (/100)", b?.peerFinalScore ?? null, c?.peerFinalScore ?? null),
      deltaRow("D1 Gate (/25)", b?.d1Score ?? null, c?.d1Score ?? null),
      deltaRow("All Judge (/75)", b?.allJudgeMean ?? null, c?.allJudgeMean ?? null),
      deltaRow("Explain Fresh", b?.explainFresh ?? null, c?.explainFresh ?? null),
      deltaRow("Explain Missing", b?.explainMissing ?? null, c?.explainMissing ?? null),
      deltaRow("Jargon Hits", b?.jargonHits ?? null, c?.jargonHits ?? null),
    ];
  }

  return {
    schemaVersion: 1,
    mode,
    baseline,
    candidate,
    skillDiff,
    metrics,
    perTargetMetrics,
  };
}

export function formatComparisonMarkdown(comp: EvaluationComparison): string {
  const lines: string[] = [
    `# SSoT Benchmark Comparison (${comp.mode})`,
    "",
    `- **Baseline**: ${comp.baseline.runDate} | \`${comp.baseline.skillVersionId}\` | \`${comp.baseline.candidateId}\` (batch \`${comp.baseline.batchId}\`)`,
    `- **Candidate**: ${comp.candidate.runDate} | \`${comp.candidate.skillVersionId}\` | \`${comp.candidate.candidateId}\` (batch \`${comp.candidate.batchId}\`)`,
    `- **Skill File Diff**: +${comp.skillDiff.addedFiles.length} added, -${comp.skillDiff.removedFiles.length} removed, ~${comp.skillDiff.modifiedFiles.length} modified (${comp.skillDiff.unchangedCount} unchanged)`,
    "",
    "## Summary Deltas",
    "",
    "| Metric | Baseline | Candidate | Delta |",
    "| --- | ---: | ---: | ---: |",
    ...comp.metrics.map(
      (m) => `| ${m.label} | ${fmtOpt(m.baseline)} | ${fmtOpt(m.candidate)} | ${fmtSignedOpt(m.delta)} |`,
    ),
  ];

  for (const [tid, rows] of Object.entries(comp.perTargetMetrics)) {
    lines.push("");
    lines.push(`## Target: \`${tid}\``);
    lines.push("");
    lines.push("| Metric | Baseline | Candidate | Delta |");
    lines.push("| --- | ---: | ---: | ---: |");
    for (const r of rows) {
      lines.push(
        `| ${r.label} | ${fmtOpt(r.baseline)} | ${fmtOpt(r.candidate)} | ${fmtSignedOpt(r.delta)} |`,
      );
    }
  }

  if (
    comp.skillDiff.addedFiles.length > 0 ||
    comp.skillDiff.removedFiles.length > 0 ||
    comp.skillDiff.modifiedFiles.length > 0
  ) {
    lines.push("");
    lines.push("## Changed SSoT Skill Files");
    lines.push("");
    for (const f of comp.skillDiff.addedFiles) lines.push(`- [added] \`${f}\``);
    for (const f of comp.skillDiff.modifiedFiles) lines.push(`- [modified] \`${f}\``);
    for (const f of comp.skillDiff.removedFiles) lines.push(`- [removed] \`${f}\``);
  }

  lines.push("");
  return `${lines.join("\n").trimEnd()}\n`;
}
