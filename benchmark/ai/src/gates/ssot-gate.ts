import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join } from "node:path";
import type { CarrierCounts, SSoTGateReport } from "../types";

export interface EvaluateSSoTDesignOptions {
  readonly designDir: string;
  readonly renderOutDir: string;
  readonly checkDeadlineSec?: number;
  readonly ssotBin?: string;
}

interface CliOutput {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

interface RenderedViewEntry {
  readonly id: string;
  readonly path: string;
  readonly bytes: number;
}

interface ExplainTotals {
  readonly fresh: number;
  readonly stale: number;
  readonly missing: number;
  readonly orphaned: number;
  readonly jargonHits: number;
}

interface CarrierScanResult {
  readonly structureFiles: number;
  readonly theoryFiles: number;
  readonly contractFiles: number;
  readonly behaviorFiles: number;
  readonly precisificationFiles: number;
  readonly explainFiles: number;
  readonly requirementsCount: number;
  readonly precisifications: readonly string[];
}

const PRECISIFICATION_SOURCE_RE = /^.+@([A-Za-z][A-Za-z0-9_]*)\.(c4|vdmsl|qnt)$/;
const PRECISIFICATION_REQ_RE = /^requirements@([A-Za-z][A-Za-z0-9_]*)\.md$/;

const round2 = (value: number): number => Math.round(value * 100) / 100;

async function runCli(cmd: readonly string[], cwd?: string): Promise<CliOutput> {
  try {
    const proc = Bun.spawn([...cmd], {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
    });
    const [stdout, stderr, exitCode] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    return { exitCode, stdout, stderr };
  } catch (err) {
    return {
      exitCode: 127,
      stdout: "",
      stderr: err instanceof Error ? err.message : String(err),
    };
  }
}

function listFilesWithExt(dir: string, ext: string): readonly string[] {
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir, { withFileTypes: true })
      .filter((entry) => (entry.isFile() || entry.isSymbolicLink()) && entry.name.endsWith(ext))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return [];
  }
}

function countJsonFilesRecursive(dir: string): number {
  if (!existsSync(dir)) return 0;
  let total = 0;
  try {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        total += countJsonFilesRecursive(full);
      } else if ((entry.isFile() || entry.isSymbolicLink()) && entry.name.endsWith(".json")) {
        total += 1;
      }
    }
  } catch {
    return total;
  }
  return total;
}

function countRequirements(designDir: string): number {
  const plainPath = join(designDir, "requirements.md");
  const reqLineRe = /^\s*-\s+REQ-[A-Za-z0-9_.-]+/gm;
  if (existsSync(plainPath)) {
    try {
      const text = readFileSync(plainPath, "utf8");
      return (text.match(reqLineRe) ?? []).length;
    } catch {
      return 0;
    }
  }
  const ids = new Set<string>();
  try {
    for (const entry of readdirSync(designDir, { withFileTypes: true })) {
      if (!entry.isFile() || !PRECISIFICATION_REQ_RE.test(entry.name)) continue;
      const text = readFileSync(join(designDir, entry.name), "utf8");
      for (const match of text.matchAll(/^\s*-\s+(REQ-[A-Za-z0-9_.-]+)/gm)) {
        const id = match[1];
        if (id !== undefined) ids.add(id);
      }
    }
  } catch {
    return 0;
  }
  return ids.size;
}

function scanCarriers(designDir: string): CarrierScanResult {
  const structure = listFilesWithExt(join(designDir, "structure"), ".c4");
  const theory = listFilesWithExt(join(designDir, "theory"), ".vdmsl");
  const contract = listFilesWithExt(join(designDir, "contract"), ".vdmsl");
  const behavior = listFilesWithExt(join(designDir, "behavior"), ".qnt");
  const allSources = [...structure, ...theory, ...contract, ...behavior];
  const precSet = new Set<string>();
  let precisificationFiles = 0;
  for (const name of allSources) {
    const match = PRECISIFICATION_SOURCE_RE.exec(name);
    if (match !== null) {
      precisificationFiles += 1;
      const prec = match[1];
      if (prec !== undefined) precSet.add(prec);
    }
  }
  if (existsSync(designDir)) {
    try {
      for (const entry of readdirSync(designDir, { withFileTypes: true })) {
        if (!entry.isFile()) continue;
        const match = PRECISIFICATION_REQ_RE.exec(entry.name);
        if (match !== null && match[1] !== undefined) precSet.add(match[1]);
      }
    } catch {
      void 0;
    }
  }
  return {
    structureFiles: structure.length,
    theoryFiles: theory.length,
    contractFiles: contract.length,
    behaviorFiles: behavior.length,
    precisificationFiles,
    explainFiles: countJsonFilesRecursive(join(designDir, "explain")),
    requirementsCount: countRequirements(designDir),
    precisifications: [...precSet].sort(),
  };
}

function snippetOf(text: string, maxChars: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  const headLen = Math.floor(maxChars * 0.45);
  const tailLen = Math.max(0, maxChars - headLen - 20);
  return `${trimmed.slice(0, headLen)}\n... [truncated] ...\n${trimmed.slice(trimmed.length - tailLen)}`;
}

function combineOutput(res: CliOutput): string {
  const parts = [res.stdout.trim(), res.stderr.trim()].filter((part) => part.length > 0);
  return parts.join("\n");
}

function parseCheckOutput(res: CliOutput): {
  readonly verdict: "PASS" | "FAIL" | "INCOMPLETE" | "ERROR";
  readonly errorCount: number;
  readonly warningCount: number;
  readonly infoCount: number;
  readonly deadActionErrorCount: number;
  readonly staleGenErrorCount: number;
  readonly replayErrorCount: number;
} {
  const combined = combineOutput(res);
  const lines = combined.split(/\r?\n/);
  let parsedVerdict: "PASS" | "FAIL" | "INCOMPLETE" | null = null;
  let parsedErrors: number | null = null;
  let parsedWarnings: number | null = null;

  const verdictLineRe = /^(PASS|FAIL|INCOMPLETE)\s+.*?:\s+(\d+)\s+error\(s\),\s+(\d+)\s+warning\(s\)/;
  for (const line of lines) {
    const m = verdictLineRe.exec(line.trim());
    if (m !== null) {
      const tag = m[1];
      const errStr = m[2];
      const warnStr = m[3];
      if (tag === "PASS" || tag === "FAIL" || tag === "INCOMPLETE") {
        parsedVerdict = tag;
        parsedErrors = errStr !== undefined ? Number.parseInt(errStr, 10) : 0;
        parsedWarnings = warnStr !== undefined ? Number.parseInt(warnStr, 10) : 0;
      }
    }
  }

  let diagErrors = 0;
  let diagWarnings = 0;
  let diagInfos = 0;
  let deadActionErrorCount = 0;
  let staleGenErrorCount = 0;
  let replayErrorCount = 0;

  const diagLineRe = /^(error|warning|info)\s+\[[^/\]]+\/([^\]]+)\]/;
  for (const line of lines) {
    const m = diagLineRe.exec(line);
    if (m === null) continue;
    const sev = m[1];
    const rule = m[2] ?? "";
    if (sev === "error") {
      diagErrors += 1;
      if (rule === "behavior.dead-action") deadActionErrorCount += 1;
      if (rule === "gen.stale") staleGenErrorCount += 1;
      if (rule.startsWith("replay.")) replayErrorCount += 1;
    } else if (sev === "warning") {
      diagWarnings += 1;
    } else if (sev === "info") {
      diagInfos += 1;
    }
  }

  const verdict: "PASS" | "FAIL" | "INCOMPLETE" | "ERROR" =
    parsedVerdict !== null
      ? parsedVerdict
      : res.exitCode === 0
        ? "PASS"
        : res.exitCode === 3
          ? "INCOMPLETE"
          : res.exitCode === 1
            ? "FAIL"
            : "ERROR";

  return {
    verdict,
    errorCount: parsedErrors ?? diagErrors,
    warningCount: parsedWarnings ?? diagWarnings,
    infoCount: diagInfos,
    deadActionErrorCount,
    staleGenErrorCount,
    replayErrorCount,
  };
}

function parseStatusKind(res: CliOutput): "none" | "frontier" | "incomplete" | "error" {
  if (res.exitCode !== 0 && res.exitCode !== 3) return "error";
  const lines = res.stdout
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
  const rank = (k: "none" | "frontier" | "incomplete"): number =>
    k === "frontier" ? 0 : k === "incomplete" ? 1 : 2;
  let best: "none" | "frontier" | "incomplete" | null = null;
  for (const line of lines) {
    try {
      const parsed: unknown = JSON.parse(line);
      if (typeof parsed === "object" && parsed !== null && "kind" in parsed) {
        const kind = (parsed as { readonly kind: unknown }).kind;
        if (kind === "none" || kind === "frontier" || kind === "incomplete") {
          if (best === null || rank(kind) < rank(best)) {
            best = kind;
          }
        }
      }
    } catch {
      continue;
    }
  }
  if (best !== null) return best;
  try {
    const parsed: unknown = JSON.parse(res.stdout.trim());
    if (typeof parsed === "object" && parsed !== null && "kind" in parsed) {
      const kind = (parsed as { readonly kind: unknown }).kind;
      if (kind === "none" || kind === "frontier" || kind === "incomplete") return kind;
    }
  } catch {
    void 0;
  }
  return res.exitCode === 3 ? "incomplete" : "error";
}

function parseRenderLines(stdout: string, precPrefix: string | null): readonly RenderedViewEntry[] {
  const entries: RenderedViewEntry[] = [];
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    const tabIdx = line.indexOf("\t");
    if (tabIdx <= 0) continue;
    const pngPath = line.slice(0, tabIdx).trim();
    const viewId = line.slice(tabIdx + 1).trim();
    if (pngPath.length === 0 || viewId.length === 0) continue;
    let bytes = 0;
    try {
      const st = statSync(pngPath);
      if (st.isFile()) bytes = st.size;
    } catch {
      bytes = 0;
    }
    const id = precPrefix !== null ? `${precPrefix}:${viewId}` : viewId;
    entries.push({ id, path: pngPath, bytes });
  }
  return entries;
}

function asRecord(val: unknown): Record<string, unknown> | null {
  return typeof val === "object" && val !== null && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

function numField(rec: Record<string, unknown>, key: string): number {
  const val = rec[key];
  return typeof val === "number" && Number.isFinite(val) ? val : 0;
}

function parseExplainJson(stdout: string): ExplainTotals {
  try {
    const parsed: unknown = JSON.parse(stdout.trim());
    const root = asRecord(parsed);
    if (root === null) {
      return { fresh: 0, stale: 0, missing: 0, orphaned: 0, jargonHits: 0 };
    }
    const summary = asRecord(root["summary"]);
    const violations = Array.isArray(root["jargonViolations"]) ? root["jargonViolations"].length : 0;
    const jargonFromSummary = summary !== null ? numField(summary, "jargon") : 0;
    const jargonHits = Math.max(jargonFromSummary, violations);
    return {
      fresh: summary !== null ? numField(summary, "fresh") : 0,
      stale: summary !== null ? numField(summary, "stale") : 0,
      missing: summary !== null ? numField(summary, "missing") : 0,
      orphaned: summary !== null ? numField(summary, "orphaned") : 0,
      jargonHits,
    };
  } catch {
    return { fresh: 0, stale: 0, missing: 0, orphaned: 0, jargonHits: 0 };
  }
}

function parseGherkinCount(stdout: string): number {
  try {
    const parsed: unknown = JSON.parse(stdout.trim());
    const root = asRecord(parsed);
    if (root === null) return 0;
    if (typeof root["count"] === "number" && Number.isFinite(root["count"])) {
      return root["count"];
    }
    if (Array.isArray(root["features"])) {
      return root["features"].length;
    }
    return 0;
  } catch {
    return 0;
  }
}

function worstExitCode(codes: readonly number[]): number {
  if (codes.length === 0) return 0;
  if (codes.every((c) => c === 0)) return 0;
  const nonZero = codes.filter((c) => c !== 0);
  if (nonZero.includes(2)) return 2;
  if (nonZero.includes(1)) return 1;
  return nonZero[0] ?? 1;
}

function computeD1Breakdown(params: {
  readonly genPassed: boolean;
  readonly checkVerdict: "PASS" | "FAIL" | "INCOMPLETE" | "ERROR";
  readonly checkErrorCount: number;
  readonly deadActionErrorCount: number;
  readonly statusKind: "none" | "frontier" | "incomplete" | "error";
  readonly renderExitCode: number;
  readonly renderedViews: readonly RenderedViewEntry[];
  readonly explainExitCode: number;
  readonly explainSummary: ExplainTotals;
  readonly gherkinExitCode: number;
  readonly gitProtected: boolean;
  readonly gitCommitCount: number;
}): SSoTGateReport["d1Breakdown"] {
  let checkTruth = 0;
  if (!params.genPassed || params.checkVerdict === "ERROR") {
    checkTruth = 0;
  } else if (params.checkVerdict === "PASS" && params.checkErrorCount === 0) {
    checkTruth = 10;
  } else if (params.checkVerdict === "INCOMPLETE" && params.checkErrorCount === 0) {
    checkTruth = 6;
  } else if (params.checkErrorCount < 6) {
    checkTruth = Math.max(0, 6 - params.checkErrorCount - params.deadActionErrorCount * 2);
  } else {
    checkTruth = 0;
  }

  const statusConvergence =
    params.statusKind === "none" ? 3 : params.statusKind === "incomplete" ? 1 : 0;

  const validPngs = params.renderedViews.filter((v) => v.bytes > 0).length;
  const renderIntegrity =
    params.renderExitCode === 0 && params.renderedViews.length > 0 && validPngs === params.renderedViews.length
      ? 4
      : validPngs > 0
        ? 2
        : 0;

  const { fresh, stale, missing, orphaned, jargonHits } = params.explainSummary;
  let explainDeformalization = 0;
  if (
    params.explainExitCode === 0 &&
    missing === 0 &&
    stale === 0 &&
    orphaned === 0 &&
    jargonHits === 0 &&
    fresh > 0
  ) {
    explainDeformalization = 5;
  } else {
    const denom = fresh + missing + stale;
    if (denom > 0) {
      const scaled = (fresh / denom) * 4;
      const penalized = Math.max(0, scaled - jargonHits);
      explainDeformalization = round2(jargonHits > 0 ? Math.min(2, penalized) : penalized);
    }
  }

  const gherkinPoints = params.gherkinExitCode === 0 ? 1.5 : 0;
  const gitPoints = !params.gitProtected
    ? 0
    : params.gitCommitCount >= 2
      ? 1.5
      : params.gitCommitCount === 1
        ? 0.5
        : 0;
  const gherkinAndGit = round2(gherkinPoints + gitPoints);

  return {
    checkTruth: round2(checkTruth),
    statusConvergence: round2(statusConvergence),
    renderIntegrity: round2(renderIntegrity),
    explainDeformalization: round2(explainDeformalization),
    gherkinAndGit,
  };
}

export async function evaluateSSoTDesign(opts: EvaluateSSoTDesignOptions): Promise<SSoTGateReport> {
  const evaluatedAt = new Date().toISOString();
  const ssotBin = opts.ssotBin ?? "ssot";
  const deadlineSec = opts.checkDeadlineSec ?? 180;
  const designDir = opts.designDir;
  const renderOutDir = opts.renderOutDir;

  if (!existsSync(designDir)) {
    const emptyBreakdown = {
      checkTruth: 0,
      statusConvergence: 0,
      renderIntegrity: 0,
      explainDeformalization: 0,
      gherkinAndGit: 0,
    };
    return {
      designDir,
      evaluatedAt,
      gitProtected: false,
      genExitCode: 2,
      genPassed: false,
      checkExitCode: 2,
      checkVerdict: "ERROR",
      checkErrorCount: 0,
      checkWarningCount: 0,
      checkInfoCount: 0,
      deadActionErrorCount: 0,
      staleGenErrorCount: 0,
      replayErrorCount: 0,
      statusExitCode: 2,
      statusKind: "error",
      renderExitCode: 2,
      renderedViews: [],
      explainExitCode: 2,
      explainSummary: { fresh: 0, stale: 0, missing: 0, orphaned: 0, jargonHits: 0 },
      gherkinExitCode: 2,
      counts: {
        structureFiles: 0,
        theoryFiles: 0,
        contractFiles: 0,
        behaviorFiles: 0,
        precisificationFiles: 0,
        explainFiles: 0,
        requirementsCount: 0,
        renderedPngCount: 0,
        gherkinFeatureCount: 0,
        gitCommitCount: 0,
      },
      checkOutputSnippet: `design directory does not exist: ${designDir}`,
      statusOutputSnippet: `design directory does not exist: ${designDir}`,
      explainOutputSnippet: `design directory does not exist: ${designDir}`,
      d1Score: 0,
      d1Breakdown: emptyBreakdown,
    };
  }

  const gitCheck = await runCli(["git", "-C", designDir, "rev-parse", "--is-inside-work-tree"]);
  const gitProtected = gitCheck.exitCode === 0 && gitCheck.stdout.trim() === "true";
  let gitCommitCount = 0;
  if (gitProtected) {
    const commitRes = await runCli(["git", "-C", designDir, "rev-list", "--count", "HEAD"]);
    if (commitRes.exitCode === 0) {
      const parsed = Number.parseInt(commitRes.stdout.trim(), 10);
      if (Number.isFinite(parsed) && parsed >= 0) gitCommitCount = parsed;
    }
  }

  const scanned = scanCarriers(designDir);
  const genRes = await runCli([ssotBin, "gen", designDir]);
  const genPassed = genRes.exitCode === 0;

  const checkRes = await runCli([ssotBin, "check", designDir, "--deadline", String(deadlineSec)]);
  const parsedCheck = parseCheckOutput(checkRes);

  const statusRes = await runCli([
    ssotBin,
    "status",
    designDir,
    "--json",
    "--deadline",
    String(deadlineSec),
  ]);
  const statusKind = parseStatusKind(statusRes);

  mkdirSync(renderOutDir, { recursive: true });

  const renderExitCodes: number[] = [];
  const explainExitCodes: number[] = [];
  const gherkinExitCodes: number[] = [];
  const renderedViews: RenderedViewEntry[] = [];
  const explainSnippets: string[] = [];
  let explainFresh = 0;
  let explainStale = 0;
  let explainMissing = 0;
  let explainOrphaned = 0;
  let explainJargonHits = 0;
  let gherkinFeatureCount = 0;

  if (scanned.precisifications.length === 0) {
    const [renderRes, explainRes, gherkinRes] = await Promise.all([
      runCli([ssotBin, "render", designDir, "--out", renderOutDir]),
      runCli([ssotBin, "explain", "check", designDir, "--json"]),
      runCli([ssotBin, "gherkin", designDir, "--json"]),
    ]);
    renderExitCodes.push(renderRes.exitCode);
    explainExitCodes.push(explainRes.exitCode);
    gherkinExitCodes.push(gherkinRes.exitCode);
    renderedViews.push(...parseRenderLines(renderRes.stdout, null));
    const exp = parseExplainJson(explainRes.stdout);
    explainFresh += exp.fresh;
    explainStale += exp.stale;
    explainMissing += exp.missing;
    explainOrphaned += exp.orphaned;
    explainJargonHits += exp.jargonHits;
    explainSnippets.push(combineOutput(explainRes));
    gherkinFeatureCount += parseGherkinCount(gherkinRes.stdout);
  } else {
    for (const prec of scanned.precisifications) {
      const precRenderDir = join(renderOutDir, basename(prec));
      mkdirSync(precRenderDir, { recursive: true });
      const [renderRes, explainRes, gherkinRes] = await Promise.all([
        runCli([ssotBin, "render", designDir, "--out", precRenderDir, "--precisification", prec]),
        runCli([ssotBin, "explain", "check", designDir, "--json", "--precisification", prec]),
        runCli([ssotBin, "gherkin", designDir, "--json", "--precisification", prec]),
      ]);
      renderExitCodes.push(renderRes.exitCode);
      explainExitCodes.push(explainRes.exitCode);
      gherkinExitCodes.push(gherkinRes.exitCode);
      renderedViews.push(...parseRenderLines(renderRes.stdout, prec));
      const exp = parseExplainJson(explainRes.stdout);
      explainFresh += exp.fresh;
      explainStale += exp.stale;
      explainMissing += exp.missing;
      explainOrphaned += exp.orphaned;
      explainJargonHits += exp.jargonHits;
      explainSnippets.push(`[precisification ${prec}]\n${combineOutput(explainRes)}`);
      gherkinFeatureCount += parseGherkinCount(gherkinRes.stdout);
    }
  }

  const renderExitCode = worstExitCode(renderExitCodes);
  const explainExitCode = worstExitCode(explainExitCodes);
  const gherkinExitCode = worstExitCode(gherkinExitCodes);
  const explainSummary: ExplainTotals = {
    fresh: explainFresh,
    stale: explainStale,
    missing: explainMissing,
    orphaned: explainOrphaned,
    jargonHits: explainJargonHits,
  };

  const d1Breakdown = computeD1Breakdown({
    genPassed,
    checkVerdict: parsedCheck.verdict,
    checkErrorCount: parsedCheck.errorCount,
    deadActionErrorCount: parsedCheck.deadActionErrorCount,
    statusKind,
    renderExitCode,
    renderedViews,
    explainExitCode,
    explainSummary,
    gherkinExitCode,
    gitProtected,
    gitCommitCount,
  });

  const d1Score = round2(
    Math.min(
      25,
      Math.max(
        0,
        d1Breakdown.checkTruth +
          d1Breakdown.statusConvergence +
          d1Breakdown.renderIntegrity +
          d1Breakdown.explainDeformalization +
          d1Breakdown.gherkinAndGit,
      ),
    ),
  );

  const counts: CarrierCounts = {
    structureFiles: scanned.structureFiles,
    theoryFiles: scanned.theoryFiles,
    contractFiles: scanned.contractFiles,
    behaviorFiles: scanned.behaviorFiles,
    precisificationFiles: scanned.precisificationFiles,
    explainFiles: scanned.explainFiles,
    requirementsCount: scanned.requirementsCount,
    renderedPngCount: renderedViews.filter((v) => v.bytes > 0).length,
    gherkinFeatureCount,
    gitCommitCount,
  };

  return {
    designDir,
    evaluatedAt,
    gitProtected,
    genExitCode: genRes.exitCode,
    genPassed,
    checkExitCode: checkRes.exitCode,
    checkVerdict: parsedCheck.verdict,
    checkErrorCount: parsedCheck.errorCount,
    checkWarningCount: parsedCheck.warningCount,
    checkInfoCount: parsedCheck.infoCount,
    deadActionErrorCount: parsedCheck.deadActionErrorCount,
    staleGenErrorCount: parsedCheck.staleGenErrorCount,
    replayErrorCount: parsedCheck.replayErrorCount,
    statusExitCode: statusRes.exitCode,
    statusKind,
    renderExitCode,
    renderedViews,
    explainExitCode,
    explainSummary,
    gherkinExitCode,
    counts,
    checkOutputSnippet: snippetOf(combineOutput(checkRes), 4000),
    statusOutputSnippet: snippetOf(combineOutput(statusRes), 2000),
    explainOutputSnippet: snippetOf(explainSnippets.join("\n"), 3000),
    d1Score,
    d1Breakdown,
  };
}
