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
  type DatasetEntry,
  type DatasetManifest,
  type DatasetSelection,
  type PeakProcessEntry,
  type ProcessSample,
  type Spread,
  type TargetSource,
  type TargetSpec,
  type TimeUsage,
} from "./types";

export class UsageError extends Error {}

export const HELP_TEXT = `ssot-bench：SSoT 程序基准（对比 tsn 原生二进制、Bun 运行源码与历史提交的耗时、整树内存与一致性）

用法：bun benchmark/program/ssot-bench.ts [选项]

  --target <名称=规格[:次数]>   待测目标，可重复指定（缺省对比本地 bun 与 PATH 上的 tsn）
                                规格支持：
                                  bun:<仓库目录或ssot.ts>   使用 Bun 运行指定源码
                                  program:<可执行路径>      直接运行原生二进制（别名 tsn:<路径>）
                                  release:<标签|latest>     从 GitHub Releases 下载预编译 tsn 二进制
                                  commit:<git引用>          检出指定提交并用 Bun 运行
  --version <名称=提交[:次数]>  等价于 --target <名称>=commit:<提交>[:次数]（兼容旧参数）
  --dataset <名称列表|all>      内置基准数据集，逗号分隔（缺省 duckdb-10g-trace；可用 --list-datasets 查看）
  --design <目录>               使用指定本地设计目录替代内置数据集
  --design-ref <提交>           拉取 omp-config 指定提交的 design/ 作为基准设计
  --commands <命令列表|all>     要测量的子命令，逗号分隔（缺省 help,gen,check,render；可选 status,gherkin）
  --rounds <次数>               每个目标计入统计的轮次（缺省 5）
  --warmup <次数>               每个目标的热身轮次（缺省：rounds > 1 时为 1，否则 0）
  --cache                       启用 SSoT 缓存（缺省设 SSOT_NO_CACHE=1 关闭缓存）
  --use-local-tools             复用本机 ~/.local/share/ssot 里的配套程序（VDM/渲染器/Quint），跳过重复下载
  --work <目录>                 工作目录（缺省自动创建临时目录并在结束时清理）
  --sample-ms <毫秒>            进程树内存采样间隔（缺省 25）
  --list-datasets               列出全部内置基准数据集并退出
  --json                        输出完整 JSON 报告
  --help                        显示本说明

环境变量 SSOT_PROGRAM：
  设置后仅测该可执行文件（不能同时传 --target / --version），结果以文件名命名。

示例：
  bun benchmark/program/ssot-bench.ts --dataset duckdb-10g-trace --commands check --rounds 3 --use-local-tools
  bun benchmark/program/ssot-bench.ts --target bun=bun:. --target tsn=program:~/.local/bin/ssot --dataset duckdb-10g-trace
  bun benchmark/program/ssot-bench.ts --target old=release:ssot-6f98cb4f4a78 --target new=release:ssot-8a681aa47c59 --commands check --rounds 2`;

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
  if (before === "bun" || before === "program" || before === "tsn" || before === "commit" || before === "release") {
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
    const nested = join(expanded, "skills", "ssot", "scripts", "ssot.ts");
    if (existsSync(nested)) return nested;
    throw new UsageError(`在目录中找不到 skills/ssot/scripts/ssot.ts：${expanded}`);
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
    const localEntry = join(opts.repoRoot, "skills", "ssot", "scripts", "ssot.ts");
    const bunSource: TargetSource = existsSync(localEntry)
      ? { kind: "bun-local", entry: localEntry }
      : { kind: "commit", ref: "main" };
    const pathSsot = findExecutableOnPath("ssot", opts.env.PATH);
    const tsnSource: TargetSource =
      pathSsot !== null && isNativeBinary(pathSsot)
        ? { kind: "program", path: pathSsot }
        : { kind: "release", tag: "latest" };
    targets = [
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
      json: values.json === true,
      sampleIntervalMs,
    },
  };
}

export function parseTimeReport(report: string, platform: NodeJS.Platform): TimeUsage {
  const found =
    platform === "darwin"
      ? /([\d.,]+) user\s+([\d.,]+) sys[\s\S]*?(\d+)\s+maximum resident set size/.exec(report)
      : /^([\d.,]+) ([\d.,]+) (\d+)$/m.exec(report);
  if (found === null) {
    throw new Error(`无法解析 /usr/bin/time 输出：${report.trim()}`);
  }
  const toSeconds = (text: string): number => Number(text.replace(",", "."));
  const [, user = "0", sys = "0", resident = "0"] = found;
  return {
    cpuMs: (toSeconds(user) + toSeconds(sys)) * 1000,
    mainPeakBytes: Number(resident) * (platform === "darwin" ? 1 : 1024),
  };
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
