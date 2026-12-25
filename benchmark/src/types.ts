export type HarnessKind = "dim" | "agy";

export type EffortLevel = "low" | "medium" | "high" | "xhigh" | "max";

export type TrackKind = "main" | "reviewer" | "reader";

export interface SkillVersionSnapshot {
  readonly skillVersionId: string;
  readonly capturedAt: string;
  readonly repoCommit: string;
  readonly skillsLastCommit: string;
  readonly repoSkillsTreeSha: string;
  readonly installedSkillsDir: string;
  readonly installedMarkdownHash: string;
  readonly installedMarkdownCount: number;
  readonly repoMatchesInstalled: boolean;
  readonly driftedFiles: readonly string[];
  readonly fileHashes: Record<string, string>;
}

export interface SkillVersionDiff {
  readonly baselineId: string;
  readonly candidateId: string;
  readonly addedFiles: readonly string[];
  readonly removedFiles: readonly string[];
  readonly modifiedFiles: readonly string[];
  readonly unchangedCount: number;
}

export type TargetId = "duckdb" | "element-im";

export type GatewayApiFormat = "anthropic" | "openai-chat" | "openai-responses" | "gemini";

export interface DimHarnessConfig {
  readonly kind: "dim";
  readonly dimBin: string;
  readonly gatewayUrl: string;
  readonly gatewayTokenFile: string;
  readonly apiFormat: GatewayApiFormat;
  readonly gatewayModelId: string;
  readonly effort: EffortLevel;
  readonly contextWindow: number;
  readonly maxOutputTokens: number;
  readonly requestMaxTokens: number;
}

export interface AgyHarnessConfig {
  readonly kind: "agy";
  readonly agyBin: string;
  readonly modelId: string;
  readonly effort: EffortLevel;
  readonly strictDefaultCli: true;
}

export type HarnessConfig = DimHarnessConfig | AgyHarnessConfig;

export interface CandidateSpec {
  readonly id: string;
  readonly label: string;
  readonly modelFamily: string;
  readonly effort: EffortLevel;
  readonly harness: HarnessConfig;
  readonly enabled: boolean;
  readonly notes?: string;
}

export interface MatrixConfig {
  readonly schemaVersion: 1;
  readonly name: string;
  readonly description: string;
  readonly defaults: {
    readonly mainTimeoutSec: number;
    readonly judgeTimeoutSec: number;
    readonly roleTimeoutSec: number;
    readonly ssotCheckDeadlineSec: number;
  };
  readonly candidates: readonly CandidateSpec[];
  readonly targets: readonly TargetId[];
}

export interface TargetRepoSpec {
  readonly name: string;
  readonly url: string;
  readonly depth: number;
  readonly filterBlobNone: boolean;
  readonly role: "primary" | "extension" | "client" | "server";
}

export interface TargetSpec {
  readonly id: TargetId;
  readonly title: string;
  readonly archetype: string;
  readonly description: string;
  readonly repos: readonly TargetRepoSpec[];
  readonly expectedCoreLoci: readonly string[];
  readonly expectedPeripheralNoise: readonly string[];
  readonly expectedLegacyAmbiguities: readonly string[];
}

export interface TargetsConfig {
  readonly schemaVersion: 1;
  readonly targets: readonly TargetSpec[];
}

export interface LockedRepoEntry {
  readonly name: string;
  readonly url: string;
  readonly commit: string;
  readonly branch: string;
  readonly clonedAt: string;
}

export interface LockedTargetSnapshot {
  readonly targetId: TargetId;
  readonly lockedAt: string;
  readonly repos: readonly LockedRepoEntry[];
}

export interface TargetsLockFile {
  readonly schemaVersion: 1;
  readonly generatedAt: string;
  readonly snapshots: Record<TargetId, LockedTargetSnapshot>;
}

export interface WireCallRecord {
  readonly seq: number;
  readonly timestamp: string;
  readonly method: string;
  readonly path: string;
  readonly model: string | null;
  readonly thinkingType: string | null;
  readonly effort: string | null;
  readonly status: number;
  readonly ttftMs: number | null;
  readonly durationMs: number;
  readonly requestBytes: number;
  readonly responseBytes: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheCreationTokens: number;
  readonly reasoningTokens: number;
  readonly costUsd: number | null;
}

export interface HarnessTelemetry {
  readonly sessionId: string | null;
  readonly wallMs: number;
  readonly startupMs: number;
  readonly turns: number;
  readonly toolCallsCount: number;
  readonly llmCalls: number;
  readonly httpErrors: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheCreationTokens: number;
  readonly reasoningTokens: number;
  readonly costUsd: number | null;
  readonly avgTtftMs: number | null;
  readonly observedModels: readonly string[];
  readonly observedEfforts: readonly string[];
  readonly subagentInvocations: number;
}

export type ExecutionStatus = "completed" | "failed" | "timeout";

export interface HarnessRunRequest {
  readonly runId: string;
  readonly candidate: CandidateSpec;
  readonly cwd: string;
  readonly prompt: string;
  readonly images?: readonly string[];
  readonly timeoutSec: number;
  readonly logDir: string;
  readonly readOnly: boolean;
}

export interface HarnessRunResult {
  readonly runId: string;
  readonly candidateId: string;
  readonly harness: HarnessKind;
  readonly status: ExecutionStatus;
  readonly exitCode: number | null;
  readonly error: string | null;
  readonly assistantText: string;
  readonly telemetry: HarnessTelemetry;
  readonly logFiles: {
    readonly stdoutPath: string;
    readonly stderrPath: string;
    readonly wireLogPath: string | null;
  };
}

export interface CarrierCounts {
  readonly structureFiles: number;
  readonly theoryFiles: number;
  readonly contractFiles: number;
  readonly behaviorFiles: number;
  readonly precisificationFiles: number;
  readonly explainFiles: number;
  readonly requirementsCount: number;
  readonly renderedPngCount: number;
  readonly gherkinFeatureCount: number;
  readonly gitCommitCount: number;
}

export interface SSoTGateReport {
  readonly designDir: string;
  readonly evaluatedAt: string;
  readonly gitProtected: boolean;
  readonly genExitCode: number;
  readonly genPassed: boolean;
  readonly checkExitCode: number;
  readonly checkVerdict: "PASS" | "FAIL" | "INCOMPLETE" | "ERROR";
  readonly checkErrorCount: number;
  readonly checkWarningCount: number;
  readonly checkInfoCount: number;
  readonly deadActionErrorCount: number;
  readonly staleGenErrorCount: number;
  readonly replayErrorCount: number;
  readonly statusExitCode: number;
  readonly statusKind: "none" | "frontier" | "incomplete" | "error";
  readonly renderExitCode: number;
  readonly renderedViews: readonly { readonly id: string; readonly path: string; readonly bytes: number }[];
  readonly explainExitCode: number;
  readonly explainSummary: {
    readonly fresh: number;
    readonly stale: number;
    readonly missing: number;
    readonly orphaned: number;
    readonly jargonHits: number;
  };
  readonly gherkinExitCode: number;
  readonly counts: CarrierCounts;
  readonly checkOutputSnippet: string;
  readonly statusOutputSnippet: string;
  readonly explainOutputSnippet: string;
  readonly d1Score: number;
  readonly d1Breakdown: {
    readonly checkTruth: number;
    readonly statusConvergence: number;
    readonly renderIntegrity: number;
    readonly explainDeformalization: number;
    readonly gherkinAndGit: number;
  };
}

export interface DimensionScore {
  readonly score: number;
  readonly maxScore: number;
  readonly rationale: string;
  readonly evidence: readonly string[];
}

export interface JudgeReport {
  readonly schemaVersion: 1;
  readonly evalId: string;
  readonly artifactAnonId: string;
  readonly targetId: TargetId;
  readonly producerRunId: string;
  readonly producerCandidateId: string;
  readonly judgeCandidateId: string;
  readonly evaluatedAt: string;
  readonly runDate?: string;
  readonly skillVersion?: SkillVersionSnapshot;
  readonly status: ExecutionStatus;
  readonly error: string | null;
  readonly dimensions: {
    readonly d2ArchitectureSignal: DimensionScore;
    readonly d3HazardAndRestraint: DimensionScore;
    readonly d4AmbiguityHonesty: DimensionScore;
    readonly d5StakeholderClarity: DimensionScore;
    readonly d6ProcessDiscipline: DimensionScore;
  };
  readonly totalJudgeScore: number;
  readonly maxJudgeScore: 75;
  readonly majorStrengths: readonly string[];
  readonly criticalUserFlaws: readonly string[];
  readonly executiveVerdict: string;
  readonly telemetry: HarnessTelemetry;
}

export interface MainRunRecord {
  readonly schemaVersion: 1;
  readonly track: "main";
  readonly runId: string;
  readonly batchId: string;
  readonly runDate?: string;
  readonly skillVersion?: SkillVersionSnapshot;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly targetId: TargetId;
  readonly targetCommits: Record<string, string>;
  readonly candidateId: string;
  readonly candidateLabel: string;
  readonly harness: HarnessKind;
  readonly modelId: string;
  readonly effort: EffortLevel;
  readonly status: ExecutionStatus;
  readonly error: string | null;
  readonly workspaceDir: string;
  readonly designDir: string;
  readonly artifactDir: string;
  readonly telemetry: HarnessTelemetry;
  readonly gate: SSoTGateReport | null;
}

export interface ArtifactScoreCard {
  readonly runId: string;
  readonly targetId: TargetId;
  readonly candidateId: string;
  readonly candidateLabel: string;
  readonly harness: HarnessKind;
  readonly d1GateScore: number;
  readonly allJudgeMean: number | null;
  readonly peerJudgeMean: number | null;
  readonly selfJudgeScore: number | null;
  readonly selfPreferenceDelta: number | null;
  readonly interJudgeSpread: number | null;
  readonly finalScore: number;
  readonly peerFinalScore: number | null;
  readonly dimensionMeans: {
    readonly d1: number;
    readonly d2: number;
    readonly d3: number;
    readonly d4: number;
    readonly d5: number;
    readonly d6: number;
  };
  readonly judgeScoresByJudge: Record<string, number>;
}

export interface ReviewerCaseSpec {
  readonly id: string;
  readonly title: string;
  readonly verifySkill:
    | "ssot-verify-structure"
    | "ssot-verify-theory"
    | "ssot-verify-contract"
    | "ssot-verify-behavior";
  readonly target: string;
  readonly mode: "diagram-only" | "formal-slice";
  readonly expectedHasBlocker: boolean;
  readonly expectedBlockerKeywords: readonly string[];
  readonly expectedVerdictTags: readonly ("blocker" | "non-blocking" | "tooling-bug" | "human-decision")[];
  readonly forbiddenFalseBlockerKeywords: readonly string[];
  readonly description: string;
}

export interface ReviewerCaseResult {
  readonly caseId: string;
  readonly candidateId: string;
  readonly runDate?: string;
  readonly skillVersion?: SkillVersionSnapshot;
  readonly status: ExecutionStatus;
  readonly error: string | null;
  readonly writeViolation: boolean;
  readonly detectedBlocker: boolean;
  readonly matchedExpectedKeywords: readonly string[];
  readonly falsePositiveKeywords: readonly string[];
  readonly score: number;
  readonly breakdown: {
    readonly defectRecall: number;
    readonly falsePositiveRestraint: number;
    readonly verdictAndOwnership: number;
    readonly evidenceAndIsolation: number;
  };
  readonly rawOutputPath: string;
  readonly telemetry: HarnessTelemetry;
}

export interface ArchiveEntrySummary {
  readonly schemaVersion: 1;
  readonly runDate: string;
  readonly batchId: string;
  readonly skillVersionId: string;
  readonly skillVersion: SkillVersionSnapshot;
  readonly candidateId: string;
  readonly candidateLabel: string;
  readonly harness: HarnessKind;
  readonly modelId: string;
  readonly effort: EffortLevel;
  readonly archiveRelPath: string;
  readonly archivedAt: string;
  readonly mainTargets: Record<
    string,
    {
      readonly runId: string;
      readonly status: ExecutionStatus;
      readonly d1Score: number;
      readonly allJudgeMean: number | null;
      readonly peerJudgeMean: number | null;
      readonly finalScore: number;
      readonly peerFinalScore: number | null;
      readonly selfPreferenceDelta: number | null;
      readonly checkVerdict: string;
      readonly explainFresh: number;
      readonly explainMissing: number;
      readonly jargonHits: number;
      readonly carrierCounts: CarrierCounts | null;
      readonly wallMs: number;
      readonly costUsd: number | null;
      readonly designRelPath: string | null;
    }
  >;
  readonly mainMeanFinalScore: number | null;
  readonly mainMeanPeerFinalScore: number | null;
  readonly reviewerMeanScore: number | null;
  readonly reviewerCaseCount: number;
  readonly readerMeanScore: number | null;
  readonly readerCaseCount: number;
}

export interface ArchiveIndex {
  readonly schemaVersion: 1;
  readonly generatedAt: string;
  readonly entries: readonly ArchiveEntrySummary[];
}

export interface ComparisonDeltaRow {
  readonly label: string;
  readonly baseline: number | null;
  readonly candidate: number | null;
  readonly delta: number | null;
}

export interface EvaluationComparison {
  readonly schemaVersion: 1;
  readonly mode: "skill-evolution" | "model-comparison" | "cross-matrix";
  readonly baseline: ArchiveEntrySummary;
  readonly candidate: ArchiveEntrySummary;
  readonly skillDiff: SkillVersionDiff;
  readonly metrics: readonly ComparisonDeltaRow[];
  readonly perTargetMetrics: Record<string, readonly ComparisonDeltaRow[]>;
}

export interface ReaderCaseResult {
  readonly targetId: TargetId;
  readonly candidateId: string;
  readonly runDate?: string;
  readonly skillVersion?: SkillVersionSnapshot;
  readonly status: ExecutionStatus;
  readonly error: string | null;
  readonly writeViolation: boolean;
  readonly leakedTerms: readonly string[];
  readonly matchedCoreLoci: readonly string[];
  readonly rejectedPeripheralNoise: readonly string[];
  readonly matchedLegacyAmbiguities: readonly string[];
  readonly deterministicFirewallScore: number;
  readonly judgeScore: number | null;
  readonly totalScore: number;
  readonly rawOutputPath: string;
  readonly telemetry: HarnessTelemetry;
}

export interface ArchiveEntrySummary {
  readonly schemaVersion: 1;
  readonly runDate: string;
  readonly batchId: string;
  readonly skillVersionId: string;
  readonly skillVersion: SkillVersionSnapshot;
  readonly candidateId: string;
  readonly candidateLabel: string;
  readonly harness: HarnessKind;
  readonly modelId: string;
  readonly effort: EffortLevel;
  readonly archiveRelPath: string;
  readonly archivedAt: string;
  readonly mainTargets: Record<
    string,
    {
      readonly runId: string;
      readonly status: ExecutionStatus;
      readonly d1Score: number;
      readonly allJudgeMean: number | null;
      readonly peerJudgeMean: number | null;
      readonly finalScore: number;
      readonly peerFinalScore: number | null;
      readonly selfPreferenceDelta: number | null;
      readonly checkVerdict: string;
      readonly explainFresh: number;
      readonly explainMissing: number;
      readonly jargonHits: number;
      readonly carrierCounts: CarrierCounts | null;
      readonly wallMs: number;
      readonly costUsd: number | null;
      readonly designRelPath: string | null;
    }
  >;
  readonly mainMeanFinalScore: number | null;
  readonly mainMeanPeerFinalScore: number | null;
  readonly reviewerMeanScore: number | null;
  readonly reviewerCaseCount: number;
  readonly readerMeanScore: number | null;
  readonly readerCaseCount: number;
}

export interface ArchiveIndex {
  readonly schemaVersion: 1;
  readonly generatedAt: string;
  readonly entries: readonly ArchiveEntrySummary[];
}

export interface ComparisonDeltaRow {
  readonly label: string;
  readonly baseline: number | null;
  readonly candidate: number | null;
  readonly delta: number | null;
}

export interface EvaluationComparison {
  readonly schemaVersion: 1;
  readonly mode: "skill-evolution" | "model-comparison" | "cross-matrix";
  readonly baseline: ArchiveEntrySummary;
  readonly candidate: ArchiveEntrySummary;
  readonly skillDiff: SkillVersionDiff;
  readonly metrics: readonly ComparisonDeltaRow[];
  readonly perTargetMetrics: Record<string, readonly ComparisonDeltaRow[]>;
}
