export type BenchCommand = "help" | "gen" | "check" | "render" | "status" | "gherkin";

export const ALL_COMMANDS: readonly BenchCommand[] = ["help", "gen", "check", "render", "status", "gherkin"];
export const DEFAULT_COMMANDS: readonly BenchCommand[] = ["help", "gen", "check", "render"];

export type TargetSource =
  | { readonly kind: "bun-local"; readonly entry: string }
  | { readonly kind: "bun-aot"; readonly entry: string; readonly trim: boolean }
  | { readonly kind: "program"; readonly path: string }
  | { readonly kind: "commit"; readonly ref: string }
  | { readonly kind: "release"; readonly tag: string };

export interface TargetSpec {
  readonly name: string;
  readonly source: TargetSource;
  readonly rounds: number;
  readonly warmup: number;
}

export interface DatasetOrigin {
  readonly issue?: string;
  readonly session?: string;
  readonly authorCandidate?: string;
  readonly designCommit?: string;
  readonly note?: string;
}

export interface DatasetEntry {
  readonly id: string;
  readonly description: string;
  readonly path: string;
  readonly origin?: DatasetOrigin;
}

export interface DatasetManifest {
  readonly schemaVersion: 1;
  readonly defaultDataset: string;
  readonly datasets: readonly DatasetEntry[];
}

export type DatasetSelection =
  | { readonly kind: "builtin"; readonly ids: readonly string[] }
  | { readonly kind: "dir"; readonly path: string }
  | { readonly kind: "omp-config"; readonly ref: string };

export interface CliConfig {
  readonly targets: readonly TargetSpec[];
  readonly commands: readonly BenchCommand[];
  readonly datasetSelection: DatasetSelection;
  readonly workDir: string | null;
  readonly keepCache: boolean;
  readonly useLocalTools: boolean;
  readonly profile: boolean;
  readonly json: boolean;
  readonly sampleIntervalMs: number;
}

export type CliAction =
  | { readonly kind: "help" }
  | { readonly kind: "list-datasets" }
  | { readonly kind: "run"; readonly config: CliConfig };

export interface ProcessSample {
  readonly pid: number;
  readonly ppid: number;
  readonly pgid: number;
  readonly rssKB: number;
  readonly comm: string;
}

export interface PeakProcessEntry {
  readonly pid: number;
  readonly comm: string;
  readonly rssMB: number;
}

export interface MemoryPoint {
  readonly tMs: number;
  readonly rssKB: number;
}

export interface MemoryStats {
  readonly avgMB: number;
  readonly peakMB: number;
  readonly endMB: number;
  readonly releasedMB: number;
  readonly releaseRatioPct: number;
  readonly releaseDurationMs: number;
  readonly releaseRateMBs: number | null;
  readonly maxDropRateMBs: number | null;
  readonly sampleCount: number;
}

export interface TimeUsage {
  readonly userMs: number;
  readonly sysMs: number;
  readonly cpuMs: number;
  readonly mainPeakBytes: number;
  readonly peakFootprintBytes: number | null;
  readonly pageReclaims: number | null;
  readonly pageFaults: number | null;
  readonly voluntaryCtxSwitches: number | null;
  readonly involuntaryCtxSwitches: number | null;
  readonly instructionsRetired: number | null;
  readonly cyclesElapsed: number | null;
}

export interface CpuPerf {
  readonly userMs: number;
  readonly sysMs: number;
  readonly totalMs: number;
  readonly cpuUtilPct: number;
  readonly sysPct: number;
  readonly instructionsRetired: number | null;
  readonly cyclesElapsed: number | null;
  readonly ipc: number | null;
  readonly pageReclaims: number | null;
  readonly pageFaults: number | null;
  readonly voluntaryCtxSwitches: number | null;
  readonly involuntaryCtxSwitches: number | null;
}

export interface CpuHotspot {
  readonly symbol: string;
  readonly library: string;
  readonly samples: number;
  readonly pct: number;
}

export interface RunSample {
  readonly wallMs: number;
  readonly cpuMs: number;
  readonly mainPeakBytes: number;
  readonly treePeakBytes: number;
  readonly peakFootprintBytes: number | null;
  readonly mainMemory: MemoryStats;
  readonly treeMemory: MemoryStats;
  readonly cpuPerf: CpuPerf;
  readonly cpuHotspots: readonly CpuHotspot[];
  readonly peakProcesses: readonly PeakProcessEntry[];
  readonly leakedProcesses: number;
}

export interface Spread {
  readonly best: number;
  readonly median: number;
  readonly p90: number;
}

export interface Picture {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly bytes: number;
  readonly sha256: string;
}

export interface FileDigest {
  readonly name: string;
  readonly bytes: number;
  readonly sha256: string;
}

export type ArtifactSummary =
  | { readonly kind: "render"; readonly pictures: readonly Picture[] }
  | { readonly kind: "gen"; readonly files: readonly FileDigest[] }
  | { readonly kind: "text"; readonly exitCode: number; readonly normalizedSha256: string; readonly bytes: number };

export type CommandMeasurement =
  | {
      readonly kind: "measured";
      readonly target: string;
      readonly resolved: string;
      readonly rounds: number;
      readonly wallMs: Spread;
      readonly cpuMs: number;
      readonly mainAvgMB: number;
      readonly mainPeakMB: number;
      readonly treeAvgMB: number;
      readonly treePeakMB: number;
      readonly peakFootprintMB: number | null;
      readonly mainMemory: MemoryStats;
      readonly treeMemory: MemoryStats;
      readonly cpuPerf: CpuPerf;
      readonly cpuHotspots: readonly CpuHotspot[];
      readonly peakProcesses: readonly PeakProcessEntry[];
      readonly maxLeakedProcesses: number;
      readonly artifact: ArtifactSummary;
    }
  | {
      readonly kind: "failed";
      readonly target: string;
      readonly resolved: string;
      readonly reason: string;
    };

export type ConsistencyVerdict =
  | { readonly kind: "consistent" }
  | { readonly kind: "single-target" }
  | { readonly kind: "mismatch"; readonly diffs: readonly string[] };

export interface CommandGroupReport {
  readonly dataset: string;
  readonly command: BenchCommand;
  readonly consistency: ConsistencyVerdict;
  readonly results: readonly CommandMeasurement[];
}

export interface MachineInfo {
  readonly platform: NodeJS.Platform;
  readonly arch: string;
  readonly translated: boolean;
  readonly processor: string;
  readonly threads: number;
  readonly memoryGB: number;
  readonly bun: string | undefined;
  readonly loadBefore: readonly number[];
  readonly loadAfter: readonly number[];
}

export interface BenchmarkReport {
  readonly schemaVersion: 1;
  readonly recordedAt: string;
  readonly machine: MachineInfo;
  readonly cacheEnabled: boolean;
  readonly datasets: readonly { readonly id: string; readonly source: string; readonly precisifications: readonly string[] }[];
  readonly targets: readonly {
    readonly name: string;
    readonly resolved: string;
    readonly buildMs?: number;
    readonly binaryMB?: number;
  }[];
  readonly groups: readonly CommandGroupReport[];
}
