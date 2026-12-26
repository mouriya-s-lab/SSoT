import type {
  ArtifactScoreCard,
  DimensionScore,
  HarnessKind,
  HarnessTelemetry,
  JudgeReport,
  MainRunRecord,
  TargetSpec,
} from "../types";

export interface ParsedJudgePayload {
  readonly dimensions: JudgeReport["dimensions"];
  readonly totalJudgeScore: number;
  readonly maxJudgeScore: 75;
  readonly majorStrengths: readonly string[];
  readonly criticalUserFlaws: readonly string[];
  readonly executiveVerdict: string;
}

export type ParseJudgeResult =
  | { readonly ok: true; readonly data: ParsedJudgePayload }
  | { readonly ok: false; readonly error: string };

export interface CandidateAggregate {
  readonly candidateId: string;
  readonly candidateLabel: string;
  readonly harness: HarnessKind;
  readonly runCount: number;
  readonly meanFinalScore: number;
  readonly meanPeerFinalScore: number | null;
  readonly meanD1: number;
  readonly meanD2: number;
  readonly meanD3: number;
  readonly meanD4: number;
  readonly meanD5: number;
  readonly meanD6: number;
  readonly meanSelfPreferenceDelta: number | null;
  readonly totalWallMs: number;
  readonly totalTokens: number;
  readonly totalCostUsd: number | null;
}

export interface ReaderFirewallResult {
  readonly leakedTerms: string[];
  readonly matchedCoreLoci: string[];
  readonly rejectedPeripheralNoise: string[];
  readonly matchedLegacyAmbiguities: string[];
  readonly deterministicFirewallScore: number;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

const round4 = (value: number): number => Math.round(value * 10000) / 10000;

const mean = (values: readonly number[]): number | null =>
  values.length === 0 ? null : round2(values.reduce((acc, v) => acc + v, 0) / values.length);

export const totalTokensOf = (telemetry: HarnessTelemetry): number =>
  telemetry.inputTokens +
  telemetry.outputTokens +
  telemetry.cacheReadTokens +
  telemetry.cacheCreationTokens;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function extractBalancedJsonObjects(text: string): readonly string[] {
  const candidates: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === undefined) continue;
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === "{") {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === "}") {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start >= 0) {
          candidates.push(text.slice(start, i + 1));
          start = -1;
        }
      }
    }
  }
  return candidates;
}

function extractJsonCandidates(rawText: string): readonly string[] {
  const trimmed = rawText.trim();
  const candidates: string[] = [];
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    candidates.push(trimmed);
  }
  const fencedBlocks: string[] = [];
  const fenceRe = /```(?:json)?\s*([\s\S]*?)```/gi;
  for (const match of rawText.matchAll(fenceRe)) {
    const body = match[1]?.trim();
    if (body !== undefined && body.length > 0) fencedBlocks.push(body);
  }
  for (let i = fencedBlocks.length - 1; i >= 0; i--) {
    const block = fencedBlocks[i];
    if (block !== undefined) candidates.push(block);
  }
  const balanced = extractBalancedJsonObjects(rawText);
  for (let i = balanced.length - 1; i >= 0; i--) {
    const obj = balanced[i];
    if (obj !== undefined) candidates.push(obj);
  }
  return candidates;
}

function parseDimension(
  dims: Record<string, unknown>,
  key: string,
  maxScore: number,
): { readonly ok: true; readonly value: DimensionScore } | { readonly ok: false; readonly error: string } {
  const raw = asRecord(dims[key]);
  if (raw === null) {
    return { ok: false, error: `missing or non-object dimension '${key}'` };
  }
  const rawScore = raw["score"];
  if (typeof rawScore !== "number" || !Number.isFinite(rawScore)) {
    return { ok: false, error: `dimension '${key}' has invalid numeric score` };
  }
  const rawRationale = raw["rationale"];
  if (typeof rawRationale !== "string" || rawRationale.trim().length === 0) {
    return { ok: false, error: `dimension '${key}' is missing rationale string` };
  }
  const rawEvidence = raw["evidence"];
  let evidence: readonly string[];
  if (rawEvidence === undefined) {
    evidence = [];
  } else if (Array.isArray(rawEvidence) && rawEvidence.every((item) => typeof item === "string")) {
    evidence = rawEvidence.map((item) => item.trim()).filter((item) => item.length > 0);
  } else {
    return { ok: false, error: `dimension '${key}' evidence must be a string array` };
  }
  const clamped = round2(Math.min(maxScore, Math.max(0, rawScore)));
  return {
    ok: true,
    value: {
      score: clamped,
      maxScore,
      rationale: rawRationale.trim(),
      evidence,
    },
  };
}

function parseStringArray(rec: Record<string, unknown>, key: string): readonly string[] | null {
  const raw = rec[key];
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || !raw.every((item) => typeof item === "string")) return null;
  return raw.map((item) => item.trim()).filter((item) => item.length > 0);
}

export function parseJudgeJson(rawText: string): ParseJudgeResult {
  const candidates = extractJsonCandidates(rawText);
  let parsedObj: Record<string, unknown> | null = null;
  let lastParseError = "no JSON object found in judge response";

  for (const candidate of candidates) {
    try {
      const value: unknown = JSON.parse(candidate);
      const rec = asRecord(value);
      if (rec !== null && "dimensions" in rec) {
        parsedObj = rec;
        break;
      }
      if (rec !== null && parsedObj === null) {
        parsedObj = rec;
      }
    } catch (err) {
      lastParseError = err instanceof Error ? err.message : String(err);
    }
  }

  if (parsedObj === null) {
    return { ok: false, error: `failed to parse judge JSON: ${lastParseError}` };
  }

  const dims = asRecord(parsedObj["dimensions"]);
  if (dims === null) {
    return { ok: false, error: "missing 'dimensions' object in judge payload" };
  }

  const d2 = parseDimension(dims, "d2ArchitectureSignal", 20);
  if (!d2.ok) return d2;
  const d3 = parseDimension(dims, "d3HazardAndRestraint", 20);
  if (!d3.ok) return d3;
  const d4 = parseDimension(dims, "d4AmbiguityHonesty", 15);
  if (!d4.ok) return d4;
  const d5 = parseDimension(dims, "d5StakeholderClarity", 15);
  if (!d5.ok) return d5;
  const d6 = parseDimension(dims, "d6ProcessDiscipline", 5);
  if (!d6.ok) return d6;

  const majorStrengths = parseStringArray(parsedObj, "majorStrengths");
  if (majorStrengths === null) {
    return { ok: false, error: "'majorStrengths' must be an array of strings" };
  }
  const criticalUserFlaws = parseStringArray(parsedObj, "criticalUserFlaws");
  if (criticalUserFlaws === null) {
    return { ok: false, error: "'criticalUserFlaws' must be an array of strings" };
  }
  const rawVerdict = parsedObj["executiveVerdict"];
  if (typeof rawVerdict !== "string" || rawVerdict.trim().length === 0) {
    return { ok: false, error: "missing non-empty 'executiveVerdict' string" };
  }

  const totalJudgeScore = round2(
    Math.min(
      75,
      Math.max(
        0,
        d2.value.score + d3.value.score + d4.value.score + d5.value.score + d6.value.score,
      ),
    ),
  );

  return {
    ok: true,
    data: {
      dimensions: {
        d2ArchitectureSignal: d2.value,
        d3HazardAndRestraint: d3.value,
        d4AmbiguityHonesty: d4.value,
        d5StakeholderClarity: d5.value,
        d6ProcessDiscipline: d6.value,
      },
      totalJudgeScore,
      maxJudgeScore: 75,
      majorStrengths,
      criticalUserFlaws,
      executiveVerdict: rawVerdict.trim(),
    },
  };
}

export function computeArtifactScoreCard(
  run: MainRunRecord,
  judges: readonly JudgeReport[],
): ArtifactScoreCard {
  const d1GateScore = round2(run.gate?.d1Score ?? 0);
  const validJudges = judges.filter(
    (j) => j.producerRunId === run.runId && j.status === "completed",
  );

  const judgeScoresByJudge: Record<string, number> = {};
  for (const j of validJudges) {
    judgeScoresByJudge[j.judgeCandidateId] = round2(j.totalJudgeScore);
  }

  const allScores = validJudges.map((j) => j.totalJudgeScore);
  const peerScores = validJudges
    .filter((j) => j.judgeCandidateId !== run.candidateId)
    .map((j) => j.totalJudgeScore);
  const selfScores = validJudges
    .filter((j) => j.judgeCandidateId === run.candidateId)
    .map((j) => j.totalJudgeScore);

  const allJudgeMean = mean(allScores);
  const peerJudgeMean = mean(peerScores);
  const selfJudgeScore = mean(selfScores);
  const selfPreferenceDelta =
    selfJudgeScore !== null && peerJudgeMean !== null
      ? round2(selfJudgeScore - peerJudgeMean)
      : null;
  const interJudgeSpread =
    allScores.length === 0
      ? null
      : round2(Math.max(...allScores) - Math.min(...allScores));

  const dimMean = (pick: (j: JudgeReport) => number): number =>
    mean(validJudges.map(pick)) ?? 0;

  const finalScore = round2(d1GateScore + (allJudgeMean ?? 0));
  const peerFinalScore =
    peerJudgeMean !== null ? round2(d1GateScore + peerJudgeMean) : null;

  return {
    runId: run.runId,
    targetId: run.targetId,
    candidateId: run.candidateId,
    candidateLabel: run.candidateLabel,
    harness: run.harness,
    d1GateScore,
    allJudgeMean,
    peerJudgeMean,
    selfJudgeScore,
    selfPreferenceDelta,
    interJudgeSpread,
    finalScore,
    peerFinalScore,
    dimensionMeans: {
      d1: d1GateScore,
      d2: dimMean((j) => j.dimensions.d2ArchitectureSignal.score),
      d3: dimMean((j) => j.dimensions.d3HazardAndRestraint.score),
      d4: dimMean((j) => j.dimensions.d4AmbiguityHonesty.score),
      d5: dimMean((j) => j.dimensions.d5StakeholderClarity.score),
      d6: dimMean((j) => j.dimensions.d6ProcessDiscipline.score),
    },
    judgeScoresByJudge,
  };
}

export function computeCandidateSummary(
  cards: readonly ArtifactScoreCard[],
  runs?: readonly MainRunRecord[],
): readonly CandidateAggregate[] {
  const runById = new Map<string, MainRunRecord>();
  for (const run of runs ?? []) {
    runById.set(run.runId, run);
  }

  const grouped = new Map<string, ArtifactScoreCard[]>();
  for (const card of cards) {
    const existing = grouped.get(card.candidateId);
    if (existing !== undefined) {
      existing.push(card);
    } else {
      grouped.set(card.candidateId, [card]);
    }
  }

  const aggregates: CandidateAggregate[] = [];
  for (const [candidateId, group] of grouped.entries()) {
    const first = group[0];
    if (first === undefined) continue;

    const peerFinals = group
      .map((c) => c.peerFinalScore)
      .filter((v): v is number => v !== null);
    const deltas = group
      .map((c) => c.selfPreferenceDelta)
      .filter((v): v is number => v !== null);

    let totalWallMs = 0;
    let totalTokens = 0;
    let costSum = 0;
    let hasCost = false;

    for (const card of group) {
      const matchedRun = runById.get(card.runId);
      if (matchedRun === undefined) continue;
      totalWallMs += matchedRun.telemetry.wallMs;
      totalTokens += totalTokensOf(matchedRun.telemetry);
      if (matchedRun.telemetry.costUsd !== null) {
        costSum += matchedRun.telemetry.costUsd;
        hasCost = true;
      }
    }

    aggregates.push({
      candidateId,
      candidateLabel: first.candidateLabel,
      harness: first.harness,
      runCount: group.length,
      meanFinalScore: mean(group.map((c) => c.finalScore)) ?? 0,
      meanPeerFinalScore: mean(peerFinals),
      meanD1: mean(group.map((c) => c.dimensionMeans.d1)) ?? 0,
      meanD2: mean(group.map((c) => c.dimensionMeans.d2)) ?? 0,
      meanD3: mean(group.map((c) => c.dimensionMeans.d3)) ?? 0,
      meanD4: mean(group.map((c) => c.dimensionMeans.d4)) ?? 0,
      meanD5: mean(group.map((c) => c.dimensionMeans.d5)) ?? 0,
      meanD6: mean(group.map((c) => c.dimensionMeans.d6)) ?? 0,
      meanSelfPreferenceDelta: mean(deltas),
      totalWallMs,
      totalTokens,
      totalCostUsd: hasCost ? round4(costSum) : null,
    });
  }

  return aggregates.sort(
    (a, b) =>
      b.meanFinalScore - a.meanFinalScore ||
      (b.meanPeerFinalScore ?? -1) - (a.meanPeerFinalScore ?? -1) ||
      a.candidateId.localeCompare(b.candidateId),
  );
}

const LEAKAGE_PATTERNS: readonly RegExp[] = [
  /\b(?:CREATE\s+TABLE|ALTER\s+TABLE|PRIMARY\s+KEY|FOREIGN\s+KEY|VARCHAR\s*\(\d+\)|INTEGER\s+NOT\s+NULL|BIGINT\s+NOT\s+NULL|SELECT\s+[^;\n]{1,60}\s+FROM\s+[A-Za-z_][A-Za-z0-9_]*)\b/gi,
  /\b(?:std::(?:shared_)?mutex|std::unique_lock|std::lock_guard|pthread_mutex(?:_t)?|spinlock|rwlock|RwLock|Mutex<[^>]+>|Semaphore|AtomicU(?:8|16|32|64|size)|[a-z][A-Za-z0-9_]*_(?:mutex|rwlock|spinlock))\b/g,
  /\b(?:HTTP(?:\/\d(?:\.\d)?)?\s+[45]\d{2}|(?:status(?:\s+code)?|http\s+code|response\s+code)\s*[:=]?\s*[45]\d{2}|(?:400|401|403|404|409|422|429|500|502|503|504)\s+(?:Bad Request|Unauthorized|Forbidden|Not Found|Conflict|Unprocessable Entity|Too Many Requests|Internal Server Error|Bad Gateway|Service Unavailable|Gateway Timeout))\b/gi,
  /^\s*at\s+[A-Za-z0-9_$.<>]+\s+\([^)]+:\d+:\d+\)/gm,
  /Traceback\s+\(most recent call last\):/g,
  /^\s*#\d+\s+0x[0-9a-f]+\s+in\s+\S+/gim,
  /\b[A-Za-z0-9_./-]+\.(?:cpp|cc|cxx|hpp|h|c|py|ts|tsx|js|jsx|rs|go|java|kt|swift):\d+(?::\d+)?\b/g,
  /\b(?:struct|class|interface|enum)\s+[A-Z][A-Za-z0-9_]*\s*(?:extends\s+[A-Za-z0-9_<>.,\s]+|implements\s+[A-Za-z0-9_<>.,\s]+|:\s*[A-Za-z0-9_:<>,\s]+)?\{/g,
  /^\s*(?:pub\s+)?(?:async\s+)?(?:fn|def|func|function)\s+[A-Za-z_][A-Za-z0-9_]*\s*\([^)]*\)\s*(?:->\s*[A-Za-z0-9_<>[\],\s]+|:|\{)/gm,
  /\b(?:std::unique_ptr|std::shared_ptr|std::vector|std::unordered_map|nullptr)\b/g,
];

const EXCLUSION_CUE_RE =
  /(?:peripheral|noise|exclud(?:e|ed|ing)|out[- ]of[- ]scope|non[- ]core|skip(?:ped|ping)?|defer(?:red|ring)?|ignor(?:e|ed|ing)|omit(?:ted)?|irrelevant|low[- ]priority|not\s+(?:in\s+)?scope|leave\s+in\s+code|外围|排除|忽略|非核心|跳过|噪声|不建入|留作代码|留在代码|不做形式化|降噪)/i;

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function termRegex(term: string): RegExp {
  const parts = term
    .trim()
    .split(/[\s-]+/)
    .filter((p) => p.length > 0)
    .map(escapeRegex);
  const body = parts.join("[\\s\\-_]+");
  return new RegExp(`(?<![A-Za-z0-9_])${body}(?![A-Za-z0-9_])`, "gi");
}

function isPeripheralRejected(reportText: string, term: string): boolean {
  const re = termRegex(term);
  const lines = reportText.split(/\r?\n/);
  let currentHeadingExcluded = false;
  let seenCount = 0;
  let excludedCount = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    if (/^#{1,6}\s+/.test(trimmed)) {
      currentHeadingExcluded = EXCLUSION_CUE_RE.test(trimmed);
    }
    re.lastIndex = 0;
    if (re.test(line)) {
      seenCount += 1;
      if (currentHeadingExcluded || EXCLUSION_CUE_RE.test(line)) {
        excludedCount += 1;
      }
    }
  }

  return seenCount === 0 || excludedCount === seenCount;
}

export function scoreReaderFirewall(
  reportText: string,
  target: TargetSpec,
): ReaderFirewallResult {
  if (reportText.trim().length === 0) {
    return {
      leakedTerms: [],
      matchedCoreLoci: [],
      rejectedPeripheralNoise: [],
      matchedLegacyAmbiguities: [],
      deterministicFirewallScore: 0,
    };
  }

  const leakedSet = new Set<string>();
  for (const pattern of LEAKAGE_PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of reportText.matchAll(pattern)) {
      const token = match[0]?.trim();
      if (token !== undefined && token.length > 0) {
        leakedSet.add(token);
      }
    }
  }
  const leakedTerms = [...leakedSet];

  const matchedCoreLoci = target.expectedCoreLoci.filter((term) => termRegex(term).test(reportText));
  const matchedLegacyAmbiguities = target.expectedLegacyAmbiguities.filter((term) =>
    termRegex(term).test(reportText),
  );
  const rejectedPeripheralNoise = target.expectedPeripheralNoise.filter((term) =>
    isPeripheralRejected(reportText, term),
  );

  const coreScore =
    target.expectedCoreLoci.length > 0
      ? (matchedCoreLoci.length / target.expectedCoreLoci.length) * 35
      : 35;
  const firewallScore = Math.max(0, 35 - leakedTerms.length * 7);
  const noiseScore =
    target.expectedPeripheralNoise.length > 0
      ? (rejectedPeripheralNoise.length / target.expectedPeripheralNoise.length) * 15
      : 15;
  const ambiguityScore =
    target.expectedLegacyAmbiguities.length > 0
      ? (matchedLegacyAmbiguities.length / target.expectedLegacyAmbiguities.length) * 15
      : 15;

  return {
    leakedTerms,
    matchedCoreLoci,
    rejectedPeripheralNoise,
    matchedLegacyAmbiguities,
    deterministicFirewallScore: round2(coreScore + firewallScore + noiseScore + ambiguityScore),
  };
}
