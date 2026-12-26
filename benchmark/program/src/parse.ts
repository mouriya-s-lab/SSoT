import { accessSync, constants, existsSync, readFileSync, statSync } from "node:fs";
import { basename, delimiter, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import {
  ALL_COMMANDS,
  DEFAULT_COMMANDS,
  type ArtifactSummary,
  type BenchCommand,
  type CliAction,
  type CommandMeasurement,
  type ConsistencyVerdict,
  type CpuHotspot,
  type CpuPerf,
  type DatasetEntry,
  type DatasetManifest,
  type DatasetSelection,
  type MemoryPoint,
  type MemoryStats,
  type PeakProcessEntry,
  type ProcessSample,
  type Spread,
  type TargetSource,
  type TargetSpec,
  type TimeUsage,
} from "./types";

export class UsageError extends Error {}

export const HELP_TEXT = `ssot-bench：SSoT 程序基准（对比 Bun 源码、Bun 1.5 AOT、tsn 原生二进制与历史提交的耗时、内存曲线、CPU perf 与一致性）

用法：bun benchmark/program/ssot-bench.ts [选项]

  --target <名称=规格[:次数]>   待测目标，可重复指定（缺省对比本地 bun、bun-aot 与 PATH/Release 的 tsn）
                                规格支持：
                                  bun:<仓库目录或ssot.ts>          使用 Bun 运行指定源码
                                  bun-aot:<仓库目录或ssot.ts>      使用 Bun 1.5 AOT（bun build --compile --aot）编译后运行
                                  bun-aot-trim:<仓库目录或ssot.ts> 同上并附加 --trim 裁剪未调用 API
                                  program:<可执行路径>             直接运行原生二进制（别名 tsn:<路径>）
                                  release:<标签|latest>            从 GitHub Releases 下载预编译 tsn 二进制
                                  commit:<git引用>                 检出指定提交并用 Bun 运行
  --version <名称=提交[:次数]>  等价于 --target <名称>=commit:<提交>[:次数]（兼容旧参数）
  --dataset <名称列表|all>      内置基准数据集，逗号分隔（缺省 duckdb-10g-trace；可用 --list-datasets 查看）
  --design <目录>               使用指定本地设计目录替代内置数据集
  --design-ref <提交>           拉取 omp-config 指定提交的 design/ 作为基准设计
  --commands <命令列表|all>     要测量的子命令，逗号分隔（缺省 help,gen,check,render；可选 status,gherkin）
  --rounds <次数>               每个目标计入统计的轮次（缺省 5）
  --warmup <次数>               每个目标的热身轮次（缺省：rounds > 1 时为 1，否则 0）
  --cache                       启用 SSoT 缓存（缺省设 SSOT_NO_CACHE=1 关闭缓存）
  --use-local-tools             复用本机 ~/.local/share/ssot 里的配套程序（VDM/渲染器/Quint），跳过重复下载
  --profile                     附加 CPU 热点采样（macOS 使用 /usr/bin/sample，在每组末轮挂载主进程）
  --work <目录>                 工作目录（缺省自动创建临时目录并在结束时清理）
  --sample-ms <毫秒>            进程树内存采样间隔（缺省 25）
  --list-datasets               列出全部内置基准数据集并退出
  --json                        输出完整 JSON 报告
  --help                        显示本说明

环境变量 SSOT_PROGRAM：
  设置后仅测该可执行文件（不能同时传 --target / --version），结果以文件名命名。

示例：
  bun benchmark/program/ssot-bench.ts --dataset duckdb-10g-trace --commands check --rounds 3 --use-local-tools
  bun benchmark/program/ssot-bench.ts --target bun=bun:. --target bun-aot=bun-aot:. --target tsn=release:latest --dataset duckdb-10g-trace --use-local-tools`;

export function assertNever(value: never): never {
  throw new Error(`Unexpected variant: ${String(value)}`);
}

export function isExecutableFile(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

export function isNativeBinary(file: string): boolean {
  if (!isExecutableFile(file)) return false;
  try {
    const header = readFileSync(file).subarray(0, 2);
    return !(header[0] === 0x23 && header[1] === 0x21);
  } catch {
    return false;
  }
}

export function findExecutableOnPath(name: string, pathEnv: string = process.env.PATH ?? ""): string | null {
  for (const dir of pathEnv.split(delimiter)) {
    if (!dir) continue;
    const candidate = join(dir, name);
    if (isExecutableFile(candidate)) return candidate;
  }
  return null;
}

export function parsePositiveInt(text: string, option: string): number {
  if (!/^[1-9]\d*$/.test(text)) throw new UsageError(`${option} 需要正整数，收到：${text}`);
  return Number(text);
}

export function parseNonNegativeInt(text: string, option: string): number {
  if (!/^\d+$/.test(text)) throw new UsageError(`${option} 需要非负整数，收到：${text}`);
  return Number(text);
}

function splitTrailingRounds(rawSpec: string): { readonly spec: string; readonly rounds: number | null } {
  const idx = rawSpec.lastIndexOf(":");
  if (idx <= 0) return { spec: rawSpec, rounds: null };
  const suffix = rawSpec.slice(idx + 1);
  if (!/^[1-9]\d*$/.test(suffix)) return { spec: rawSpec, rounds: null };
  const before = rawSpec.slice(0, idx);
  if (
    before === "bun" ||
    before === "bun-aot" ||
    before === "bun-aot-trim" ||
    before === "program" ||
    before === "tsn" ||
    before === "commit" ||
    before === "release"
  ) {
    return { spec: rawSpec, rounds: null };
  }
  return { spec: before, rounds: Number(suffix) };
}

function expandHome(input: string): string {
  if (input === "~") return process.env.HOME ?? input;
  if (input.startsWith("~/")) return join(process.env.HOME ?? "", input.slice(2));
  return input;
}

export function resolveBunEntry(rawPath: string, baseDir: string): string {
  const expanded = resolve(baseDir, expandHome(rawPath));
  if (existsSync(expanded) && statSync(expanded).isDirectory()) {
    const topLevel = join(expanded, "cli", "ssot.ts");
    if (existsSync(topLevel)) return topLevel;
    const nested = join(expanded, "skills", "ssot", "scripts", "ssot.ts");
    if (existsSync(nested)) return nested;
    throw new UsageError(`在目录中找不到 cli/ssot.ts：${expanded}`);
  }
  if (!existsSync(expanded)) throw new UsageError(`找不到 Bun 入口文件：${expanded}`);
  return expanded;
}

export function parseTargetSpec(
  raw: string,
  defaultRounds: number,
  defaultWarmup: number,
  baseDir: string,
  forceCommit: boolean,
): TargetSpec {
  const eq = raw.indexOf("=");
  if (eq <= 0) throw new UsageError(`目标参数需写成 名称=规格[:次数]，收到：${raw}`);
  const name = raw.slice(0, eq);
  if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new UsageError(`目标名称不合法：${name}`);
  const rest = raw.slice(eq + 1);
  if (!rest) throw new UsageError(`目标规格不能为空：${raw}`);

  const { spec, rounds: explicitRounds } = splitTrailingRounds(rest);
  const rounds = explicitRounds ?? defaultRounds;
  const warmup = explicitRounds !== null ? 0 : defaultWarmup;

  let source: TargetSource;
  if (forceCommit) {
    source = { kind: "commit", ref: spec };
  } else if (spec.startsWith("bun-aot-trim:")) {
    source = { kind: "bun-aot", entry: resolveBunEntry(spec.slice(13), baseDir), trim: true };
  } else if (spec.startsWith("bun-aot:")) {
    source = { kind: "bun-aot", entry: resolveBunEntry(spec.slice(8), baseDir), trim: false };
  } else if (spec.startsWith("bun:")) {
    source = { kind: "bun-local", entry: resolveBunEntry(spec.slice(4), baseDir) };
  } else if (spec.startsWith("program:") || spec.startsWith("tsn:")) {
    const rawTarget = spec.startsWith("program:") ? spec.slice(8) : spec.slice(4);
    const resolvedPath =
      rawTarget === "PATH"
        ? (findExecutableOnPath("ssot") ?? "")
        : resolve(baseDir, expandHome(rawTarget));
    if (!resolvedPath || !isExecutableFile(resolvedPath)) {
      throw new UsageError(`目标不是可执行文件：${rawTarget}`);
    }
    source = { kind: "program", path: resolvedPath };
  } else if (spec.startsWith("release:")) {
    const tag = spec.slice(8).trim();
    if (!tag) throw new UsageError(`release 规格缺少标签名：${raw}`);
    source = { kind: "release", tag };
  } else if (spec.startsWith("commit:")) {
    const ref = spec.slice(7).trim();
    if (!ref) throw new UsageError(`commit 规格缺少提交引用：${raw}`);
    source = { kind: "commit", ref };
  } else {
    source = { kind: "commit", ref: spec };
  }

  return { name, source, rounds, warmup };
}

export function parseCommands(raw: string | undefined): readonly BenchCommand[] {
  if (raw === undefined || raw.trim() === "") return DEFAULT_COMMANDS;
  if (raw.trim() === "all") return ALL_COMMANDS;
  const items = raw
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (items.length === 0) throw new UsageError("--commands 不能为空");
  const valid = new Set<string>(ALL_COMMANDS);
  const result: BenchCommand[] = [];
  for (const item of items) {
    if (!valid.has(item)) {
      throw new UsageError(`不支持的命令 ${item}；可选：${ALL_COMMANDS.join(", ")}, all`);
    }
    const typed = item as BenchCommand;
    if (!result.includes(typed)) result.push(typed);
  }
  return result;
}

export function loadDatasetManifest(programRoot: string): DatasetManifest {
  const manifestPath = join(programRoot, "datasets", "manifest.json");
  const raw = JSON.parse(readFileSync(manifestPath, "utf8")) as DatasetManifest;
  if (raw.schemaVersion !== 1 || !Array.isArray(raw.datasets) || raw.datasets.length === 0) {
    throw new Error(`数据集清单格式无效：${manifestPath}`);
  }
  return raw;
}

export function resolveDatasetSelection(
  values: { readonly dataset?: string; readonly design?: string; readonly "design-ref"?: string },
  manifest: DatasetManifest,
  cwd: string,
): DatasetSelection {
  const count =
    (values.dataset !== undefined ? 1 : 0) +
    (values.design !== undefined ? 1 : 0) +
    (values["design-ref"] !== undefined ? 1 : 0);
  if (count > 1) {
    throw new UsageError("--dataset、--design、--design-ref 三者只能选一个");
  }
  if (values.design !== undefined) {
    const dir = resolve(cwd, expandHome(values.design));
    if (!existsSync(dir)) throw new UsageError(`--design 指定的目录不存在：${dir}`);
    return { kind: "dir", path: dir };
  }
  if (values["design-ref"] !== undefined) {
    return { kind: "omp-config", ref: values["design-ref"] };
  }
  const raw = values.dataset?.trim() || manifest.defaultDataset;
  if (raw === "all") {
    return { kind: "builtin", ids: manifest.datasets.map((d) => d.id) };
  }
  const known = new Map<string, DatasetEntry>(manifest.datasets.map((d) => [d.id, d]));
  const ids = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  if (ids.length === 0) throw new UsageError("--dataset 不能为空");
  for (const id of ids) {
    if (!known.has(id)) {
      throw new UsageError(`未知数据集 ${id}；可用数据集：${manifest.datasets.map((d) => d.id).join(", ")}`);
    }
  }
  return { kind: "builtin", ids };
}

export function parseCli(
  argv: readonly string[],
  opts: {
    readonly programRoot: string;
    readonly repoRoot: string;
    readonly cwd: string;
    readonly env: Readonly<Record<string, string | undefined>>;
  },
): CliAction {
  const { values } = parseArgs({
    args: [...argv],
    strict: true,
    options: {
      target: { type: "string", multiple: true },
      version: { type: "string", multiple: true },
      dataset: { type: "string" },
      design: { type: "string" },
      "design-ref": { type: "string" },
      commands: { type: "string" },
      rounds: { type: "string" },
      warmup: { type: "string" },
      cache: { type: "boolean" },
      "use-local-tools": { type: "boolean" },
      profile: { type: "boolean" },
      work: { type: "string" },
      "sample-ms": { type: "string" },
      "list-datasets": { type: "boolean" },
      json: { type: "boolean" },
      help: { type: "boolean" },
    },
  });

  if (values.help === true) return { kind: "help" };
  if (values["list-datasets"] === true) return { kind: "list-datasets" };

  const rounds = parsePositiveInt(values.rounds ?? "5", "--rounds");
  const warmup =
    values.warmup !== undefined
      ? parseNonNegativeInt(values.warmup, "--warmup")
      : rounds > 1
        ? 1
        : 0;
  const sampleIntervalMs = parsePositiveInt(values["sample-ms"] ?? "25", "--sample-ms");
  const commands = parseCommands(values.commands);
  const manifest = loadDatasetManifest(opts.programRoot);
  const datasetSelection = resolveDatasetSelection(values, manifest, opts.cwd);

  const envProgram = opts.env.SSOT_PROGRAM?.trim() ?? "";
  let targets: TargetSpec[];

  if (envProgram !== "") {
    if (values.target !== undefined || values.version !== undefined) {
      throw new UsageError("设置了 SSOT_PROGRAM 时不能再传 --target 或 --version");
    }
    const programPath = resolve(opts.cwd, expandHome(envProgram));
    if (!isExecutableFile(programPath)) {
      throw new UsageError(`SSOT_PROGRAM 指的不是可执行文件：${programPath}`);
    }
    targets = [{ name: basename(programPath), source: { kind: "program", path: programPath }, rounds, warmup }];
  } else if (values.target !== undefined || values.version !== undefined) {
    targets = [
      ...(values.target ?? []).map((raw) => parseTargetSpec(raw, rounds, warmup, opts.cwd, false)),
      ...(values.version ?? []).map((raw) => parseTargetSpec(raw, rounds, warmup, opts.cwd, true)),
    ];
  } else {
    const localEntry = join(opts.repoRoot, "cli", "ssot.ts");
    const hasLocalEntry = existsSync(localEntry);
    const bunSource: TargetSource = hasLocalEntry
      ? { kind: "bun-local", entry: localEntry }
      : { kind: "commit", ref: "main" };
    const pathSsot = findExecutableOnPath("ssot", opts.env.PATH);
    const tsnSource: TargetSource =
      pathSsot !== null && isNativeBinary(pathSsot)
        ? { kind: "program", path: pathSsot }
        : { kind: "release", tag: "latest" };
    targets = hasLocalEntry
      ? [
          { name: "bun", source: bunSource, rounds, warmup },
          { name: "bun-aot", source: { kind: "bun-aot", entry: localEntry, trim: false }, rounds, warmup },
          { name: "tsn", source: tsnSource, rounds, warmup },
        ]
      : [
          { name: "bun", source: bunSource, rounds, warmup },
          { name: "tsn", source: tsnSource, rounds, warmup },
        ];
  }

  if (new Set(targets.map((t) => t.name)).size !== targets.length) {
    throw new UsageError("目标名称不能重复");
  }

  return {
    kind: "run",
    config: {
      targets,
      commands,
      datasetSelection,
      workDir: values.work !== undefined ? resolve(opts.cwd, expandHome(values.work)) : null,
      keepCache: values.cache === true,
      useLocalTools: values["use-local-tools"] === true,
      profile: values.profile === true,
      json: values.json === true,
      sampleIntervalMs,
    },
  };
}

function matchOptionalCounter(report: string, pattern: RegExp): number | null {
  const m = pattern.exec(report);
  return m?.[1] !== undefined ? Number(m[1]) : null;
}

export function parseTimeReport(report: string, platform: NodeJS.Platform): TimeUsage {
  const toSeconds = (text: string): number => Number(text.replace(",", "."));
  if (platform === "darwin") {
    const found = /([\d.,]+) user\s+([\d.,]+) sys[\s\S]*?(\d+)\s+maximum resident set size/.exec(report);
    if (found === null) {
      throw new Error(`无法解析 /usr/bin/time 输出：${report.trim()}`);
    }
    const userMs = toSeconds(found[1]!) * 1000;
    const sysMs = toSeconds(found[2]!) * 1000;
    return {
      userMs,
      sysMs,
      cpuMs: userMs + sysMs,
      mainPeakBytes: Number(found[3]!),
      peakFootprintBytes: matchOptionalCounter(report, /(\d+)\s+peak memory footprint/),
      pageReclaims: matchOptionalCounter(report, /(\d+)\s+page reclaims/),
      pageFaults: matchOptionalCounter(report, /(\d+)\s+page faults/),
      voluntaryCtxSwitches: matchOptionalCounter(report, /(\d+)\s+voluntary context switches/),
      involuntaryCtxSwitches: matchOptionalCounter(report, /(\d+)\s+involuntary context switches/),
      instructionsRetired: matchOptionalCounter(report, /(\d+)\s+instructions retired/),
      cyclesElapsed: matchOptionalCounter(report, /(\d+)\s+cycles elapsed/),
    };
  }

  const extended = /^([\d.,]+) ([\d.,]+) (\d+) (\d+) (\d+) (\d+) (\d+)$/m.exec(report);
  if (extended !== null) {
    const userMs = toSeconds(extended[1]!) * 1000;
    const sysMs = toSeconds(extended[2]!) * 1000;
    return {
      userMs,
      sysMs,
      cpuMs: userMs + sysMs,
      mainPeakBytes: Number(extended[3]!) * 1024,
      peakFootprintBytes: null,
      pageFaults: Number(extended[4]!),
      pageReclaims: Number(extended[5]!),
      voluntaryCtxSwitches: Number(extended[6]!),
      involuntaryCtxSwitches: Number(extended[7]!),
      instructionsRetired: null,
      cyclesElapsed: null,
    };
  }

  const basic = /^([\d.,]+) ([\d.,]+) (\d+)$/m.exec(report);
  if (basic === null) {
    throw new Error(`无法解析 /usr/bin/time 输出：${report.trim()}`);
  }
  const userMs = toSeconds(basic[1]!) * 1000;
  const sysMs = toSeconds(basic[2]!) * 1000;
  return {
    userMs,
    sysMs,
    cpuMs: userMs + sysMs,
    mainPeakBytes: Number(basic[3]!) * 1024,
    peakFootprintBytes: null,
    pageReclaims: null,
    pageFaults: null,
    voluntaryCtxSwitches: null,
    involuntaryCtxSwitches: null,
    instructionsRetired: null,
    cyclesElapsed: null,
  };
}

export function buildCpuPerf(usage: TimeUsage, wallMs: number): CpuPerf {
  const totalMs = usage.userMs + usage.sysMs;
  const cpuUtilPct = wallMs > 0 ? Number(((totalMs / wallMs) * 100).toFixed(1)) : 0;
  const sysPct = totalMs > 0 ? Number(((usage.sysMs / totalMs) * 100).toFixed(1)) : 0;
  const ipc =
    usage.instructionsRetired !== null && usage.cyclesElapsed !== null && usage.cyclesElapsed > 0
      ? Number((usage.instructionsRetired / usage.cyclesElapsed).toFixed(2))
      : null;
  return {
    userMs: Math.round(usage.userMs),
    sysMs: Math.round(usage.sysMs),
    totalMs: Math.round(totalMs),
    cpuUtilPct,
    sysPct,
    instructionsRetired: usage.instructionsRetired,
    cyclesElapsed: usage.cyclesElapsed,
    ipc,
    pageReclaims: usage.pageReclaims,
    pageFaults: usage.pageFaults,
    voluntaryCtxSwitches: usage.voluntaryCtxSwitches,
    involuntaryCtxSwitches: usage.involuntaryCtxSwitches,
  };
}

export function computeMemoryStats(
  points: readonly MemoryPoint[],
  fallbackPeakBytes: number,
): MemoryStats {
  const fallbackMB = Number((fallbackPeakBytes / 2 ** 20).toFixed(1));
  if (points.length <= 1) {
    return {
      avgMB: fallbackMB,
      peakMB: points.length === 1 ? Math.max(Number((points[0]!.rssKB / 1024).toFixed(1)), fallbackMB) : fallbackMB,
      endMB: points.length === 1 ? Number((points[0]!.rssKB / 1024).toFixed(1)) : fallbackMB,
      releasedMB: 0,
      releaseRatioPct: 0,
      releaseDurationMs: 0,
      releaseRateMBs: null,
      maxDropRateMBs: null,
      sampleCount: points.length,
    };
  }

  const first = points[0]!;
  const last = points[points.length - 1]!;
  const totalSpan = last.tMs - first.tMs;
  let avgKB = 0;
  if (totalSpan > 0) {
    let area = 0;
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i]!;
      const b = points[i + 1]!;
      area += ((a.rssKB + b.rssKB) / 2) * (b.tMs - a.tMs);
    }
    avgKB = area / totalSpan;
  } else {
    let sum = 0;
    for (const p of points) sum += p.rssKB;
    avgKB = sum / points.length;
  }

  let peakIdx = 0;
  for (let i = 1; i < points.length; i++) {
    if (points[i]!.rssKB > points[peakIdx]!.rssKB) peakIdx = i;
  }
  const peakPoint = points[peakIdx]!;

  let minAfterIdx = peakIdx;
  for (let i = peakIdx + 1; i < points.length; i++) {
    if (points[i]!.rssKB < points[minAfterIdx]!.rssKB) minAfterIdx = i;
  }
  const minAfterPoint = points[minAfterIdx]!;

  const releasedMB = Number(((peakPoint.rssKB - minAfterPoint.rssKB) / 1024).toFixed(1));
  const sampledPeakMB = Number((peakPoint.rssKB / 1024).toFixed(1));
  const peakMB = Math.max(sampledPeakMB, fallbackMB);
  const releaseRatioPct =
    peakPoint.rssKB > 0 ? Number((((peakPoint.rssKB - minAfterPoint.rssKB) / peakPoint.rssKB) * 100).toFixed(1)) : 0;
  const releaseDurationMs = Math.round(minAfterPoint.tMs - peakPoint.tMs);
  const releaseRateMBs =
    releasedMB > 0 && releaseDurationMs > 0
      ? Number((releasedMB / (releaseDurationMs / 1000)).toFixed(1))
      : null;

  let maxDropRate: number | null = null;
  let dropStartIdx: number | null = null;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const cur = points[i]!;
    if (cur.rssKB < prev.rssKB) {
      if (dropStartIdx === null) dropStartIdx = i - 1;
    } else if (dropStartIdx !== null) {
      const startPt = points[dropStartIdx]!;
      const endPt = prev;
      const dropMB = (startPt.rssKB - endPt.rssKB) / 1024;
      const dtMs = endPt.tMs - startPt.tMs;
      if (dropMB >= 1 && dtMs >= 10) {
        const rate = dropMB / (dtMs / 1000);
        if (maxDropRate === null || rate > maxDropRate) maxDropRate = rate;
      }
      dropStartIdx = null;
    }
  }
  if (dropStartIdx !== null) {
    const startPt = points[dropStartIdx]!;
    const dropMB = (startPt.rssKB - last.rssKB) / 1024;
    const dtMs = last.tMs - startPt.tMs;
    if (dropMB >= 1 && dtMs >= 10) {
      const rate = dropMB / (dtMs / 1000);
      if (maxDropRate === null || rate > maxDropRate) maxDropRate = rate;
    }
  }

  return {
    avgMB: Number((avgKB / 1024).toFixed(1)),
    peakMB,
    endMB: Number((last.rssKB / 1024).toFixed(1)),
    releasedMB,
    releaseRatioPct,
    releaseDurationMs,
    releaseRateMBs,
    maxDropRateMBs: maxDropRate !== null ? Number(maxDropRate.toFixed(1)) : null,
    sampleCount: points.length,
  };
}

const IDLE_WAIT_SYMBOLS = new Set([
  "__psynch_cvwait",
  "__ulock_wait",
  "__ulock_wait2",
  "kevent",
  "kevent64",
  "mach_msg2_trap",
  "mach_msg_trap",
  "semaphore_wait_trap",
  "__workq_kernreturn",
  "__select",
  "poll",
  "__semwait_signal",
  "swtch_pri",
]);

export function parseMacSampleHotspots(report: string, limit: number = 10): readonly CpuHotspot[] {
  const marker = "Sort by top of stack, same collapsed";
  const idx = report.indexOf(marker);
  if (idx === -1) return [];
  const after = report.slice(idx);
  const lines = after.split(/\r?\n/).slice(1);
  const entries: { readonly symbol: string; readonly library: string; readonly samples: number }[] = [];
  for (const rawLine of lines) {
    if (rawLine.trim() === "" || rawLine.startsWith("Binary Images:")) break;
    const match = /^\s+(.+?)\s+\(in ([^)]+)\)\s+(\d+)\s*$/.exec(rawLine);
    if (!match) continue;
    const symbol = match[1]!.trim();
    if (IDLE_WAIT_SYMBOLS.has(symbol)) continue;
    entries.push({
      symbol,
      library: match[2]!.trim(),
      samples: Number(match[3]!),
    });
  }
  const total = entries.reduce((sum, e) => sum + e.samples, 0);
  if (total <= 0) return [];
  return entries.slice(0, limit).map((e) => ({
    ...e,
    pct: Number(((e.samples / total) * 100).toFixed(1)),
  }));
}

export function parsePsTable(output: string): readonly ProcessSample[] {
  const rows: ProcessSample[] = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = /^(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/.exec(line);
    if (!match) continue;
    rows.push({
      pid: Number(match[1]),
      ppid: Number(match[2]),
      pgid: Number(match[3]),
      rssKB: Number(match[4]),
      comm: basename(match[5]!.trim()),
    });
  }
  return rows;
}

export function selectProcessTree(
  samples: readonly ProcessSample[],
  rootPid: number,
  rootPgid: number,
  excludeWrapperPid: number | null,
): readonly ProcessSample[] {
  const childrenByParent = new Map<number, number[]>();
  const byPid = new Map<number, ProcessSample>();
  for (const sample of samples) {
    byPid.set(sample.pid, sample);
    const list = childrenByParent.get(sample.ppid);
    if (list) list.push(sample.pid);
    else childrenByParent.set(sample.ppid, [sample.pid]);
  }

  const visited = new Set<number>();
  const queue: number[] = [];
  if (byPid.has(rootPid)) {
    visited.add(rootPid);
    queue.push(rootPid);
  }
  for (const sample of samples) {
    if (sample.pgid === rootPgid && !visited.has(sample.pid)) {
      visited.add(sample.pid);
      queue.push(sample.pid);
    }
  }
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const child of childrenByParent.get(current) ?? []) {
      if (!visited.has(child)) {
        visited.add(child);
        queue.push(child);
      }
    }
  }

  const selected: ProcessSample[] = [];
  for (const pid of visited) {
    if (excludeWrapperPid !== null && pid === excludeWrapperPid) continue;
    const sample = byPid.get(pid);
    if (sample) selected.push(sample);
  }
  return selected;
}

export function summarizeTreeSnapshot(selected: readonly ProcessSample[]): {
  readonly totalBytes: number;
  readonly topProcesses: readonly PeakProcessEntry[];
} {
  let totalKB = 0;
  for (const p of selected) totalKB += p.rssKB;
  const topProcesses = [...selected]
    .sort((a, b) => b.rssKB - a.rssKB)
    .slice(0, 12)
    .map((p) => ({
      pid: p.pid,
      comm: p.comm,
      rssMB: Number((p.rssKB / 1024).toFixed(1)),
    }));
  return { totalBytes: totalKB * 1024, topProcesses };
}

export function computeSpread(values: readonly number[]): Spread {
  const sorted = [...values].sort((a, b) => a - b);
  const pick = (fraction: number): number => {
    const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * fraction));
    return Math.round(sorted[idx] ?? 0);
  };
  return { best: pick(0), median: pick(0.5), p90: pick(0.9) };
}

export function computeMedianNumber(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)]!;
}

export function computeMedianNullable(values: readonly (number | null)[]): number | null {
  const present = values.filter((v): v is number => v !== null);
  if (present.length === 0) return null;
  return computeMedianNumber(present);
}

export function normalizeOutput(text: string, designDir: string): string {
  const variants = new Set<string>([designDir]);
  if (designDir.startsWith("/var/") || designDir.startsWith("/tmp/")) {
    variants.add(`/private${designDir}`);
  } else if (designDir.startsWith("/private/")) {
    variants.add(designDir.slice("/private".length));
  }
  let normalized = text;
  for (const pathVariant of [...variants].sort((a, b) => b.length - a.length)) {
    normalized = normalized.split(pathVariant).join("<DESIGN>");
  }
  normalized = normalized
    .replace(/(?:\/private)?\/(?:tmp|var\/folders\/[^\s]+)\/ssot-[A-Za-z0-9._-]+/g, "<TMP>")
    .replace(/\b\d+(?:\.\d+)?\s*ms\b/g, "<MS>")
    .replace(/\b\d+(?:\.\d+)?s\b/g, "<SEC>");
  return normalized
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
}

function describeArtifact(artifact: ArtifactSummary): string {
  switch (artifact.kind) {
    case "render":
      return artifact.pictures.map((p) => `${p.name}:${p.width}x${p.height}:${p.sha256}`).join("|");
    case "gen":
      return artifact.files.map((f) => `${f.name}:${f.sha256}`).join("|");
    case "text":
      return `exit=${artifact.exitCode}:${artifact.normalizedSha256}`;
    default:
      return assertNever(artifact);
  }
}

export function compareConsistency(results: readonly CommandMeasurement[]): ConsistencyVerdict {
  const measured = results.filter(
    (r): r is Extract<CommandMeasurement, { readonly kind: "measured" }> => r.kind === "measured",
  );
  if (measured.length <= 1) return { kind: "single-target" };
  const baseline = measured[0]!;
  const baseSig = describeArtifact(baseline.artifact);
  const diffs: string[] = [];
  for (const other of measured.slice(1)) {
    const otherSig = describeArtifact(other.artifact);
    if (otherSig !== baseSig) {
      diffs.push(`${other.target} 与 ${baseline.target} 的产出不一致`);
    }
  }
  return diffs.length === 0 ? { kind: "consistent" } : { kind: "mismatch", diffs };
}
