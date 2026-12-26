import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { readFile } from "node:fs/promises";
import { availableParallelism, cpus, homedir, loadavg, tmpdir, totalmem } from "node:os";
import { basename, join, resolve } from "node:path";
import {
  assertNever,
  buildCpuPerf,
  compareConsistency,
  computeMedianNullable,
  computeMedianNumber,
  computeMemoryStats,
  computeSpread,
  findExecutableOnPath,
  isExecutableFile,
  loadDatasetManifest,
  normalizeOutput,
  parseMacSampleHotspots,
  parsePsTable,
  parseTimeReport,
  selectProcessTree,
  summarizeTreeSnapshot,
} from "./parse";
import type {
  ArtifactSummary,
  BenchCommand,
  BenchmarkReport,
  CliConfig,
  CommandGroupReport,
  CommandMeasurement,
  CpuHotspot,
  CpuPerf,
  FileDigest,
  MachineInfo,
  MemoryPoint,
  MemoryStats,
  PeakProcessEntry,
  Picture,
  RunSample,
  TargetSource,
  TargetSpec,
  TimeUsage,
} from "./types";

const SSOT_REPO_URL = "https://github.com/mouriya-s-lab/SSoT.git";
const OMP_CONFIG_URL = "https://github.com/oh-my-omp/omp-config.git";
const TIME_BIN = "/usr/bin/time";
const MAC_SAMPLE_BIN = "/usr/bin/sample";
const OUTPUT_LIMIT = 2 ** 30;

interface MaterializedDataset {
  readonly id: string;
  readonly source: string;
  readonly templateDir: string;
  readonly precisifications: readonly string[];
}

interface PreparedTarget {
  readonly spec: TargetSpec;
  readonly resolved: string;
  readonly launcher: readonly string[];
  readonly homeDir: string;
  readonly buildMs?: number;
  readonly binaryMB?: number;
  readonly setupError: string | null;
}

interface ExecResult {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly sample: RunSample;
}

const say = (line: string): void => {
  console.error(line);
};

function runSync(
  command: readonly string[],
  env: Readonly<Record<string, string | undefined>> = process.env,
  cwd?: string,
): { readonly code: number | null; readonly stdout: string; readonly stderr: string } {
  const res = spawnSync(command[0]!, command.slice(1), {
    cwd,
    env: { ...env },
    encoding: "utf8",
    maxBuffer: OUTPUT_LIMIT,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (res.error !== undefined) throw res.error;
  return { code: res.status, stdout: res.stdout, stderr: res.stderr };
}

function gitRun(args: readonly string[]): string {
  const res = runSync(["git", ...args]);
  if (res.code !== 0) throw new Error(`git ${args.join(" ")} 失败：${res.stderr.trim()}`);
  return res.stdout.trim();
}

function checkoutRepo(urlOrLocal: string, ref: string, dest: string): string {
  if (!existsSync(dest)) gitRun(["clone", "--quiet", urlOrLocal, dest]);
  const originRef = runSync(["git", "-C", dest, "rev-parse", "--verify", "--quiet", `origin/${ref}^{commit}`]);
  gitRun(["-C", dest, "checkout", "--quiet", "--detach", originRef.code === 0 ? `origin/${ref}` : ref]);
  return gitRun(["-C", dest, "rev-parse", "HEAD"]);
}

function platformAssetSuffix(): string {
  if (process.platform === "darwin" && process.arch === "arm64") return "darwin-arm64";
  if (process.platform === "linux" && process.arch === "x64") return "linux-x64";
  if (process.platform === "linux" && process.arch === "arm64") return "linux-arm64";
  throw new Error(`当前平台没有预编译 tsn 发布包：${process.platform}-${process.arch}`);
}

function downloadReleaseBinary(tag: string, dest: string): string {
  const suffix = platformAssetSuffix();
  const url =
    tag === "latest"
      ? `https://github.com/mouriya-s-lab/SSoT/releases/latest/download/ssot-${suffix}`
      : `https://github.com/mouriya-s-lab/SSoT/releases/download/${tag}/ssot-${suffix}`;
  const curl = findExecutableOnPath("curl");
  if (!curl) throw new Error("下载预编译 tsn 发布包需要 curl");
  mkdirSync(resolve(dest, ".."), { recursive: true });
  const res = runSync([curl, "-fsSL", "--retry", "3", "-o", dest, url]);
  if (res.code !== 0) {
    throw new Error(`下载 ${url} 失败：${res.stderr.trim()}`);
  }
  chmodSync(dest, 0o755);
  return `${tag} (${suffix})`;
}

export function detectPrecisifications(designDir: string): readonly string[] {
  const found = new Set<string>();
  for (const sub of ["structure", "theory", "contract", "behavior"]) {
    const dir = join(designDir, sub);
    if (!existsSync(dir)) continue;
    for (const entry of readdirSync(dir)) {
      const match = /@([A-Za-z0-9_-]+)\.(?:c4|vdmsl|qnt)$/.exec(entry);
      if (match?.[1]) found.add(match[1]);
    }
  }
  return [...found].sort();
}

function initGitDesignCopy(srcDir: string, destDir: string): void {
  rmSync(destDir, { recursive: true, force: true });
  mkdirSync(destDir, { recursive: true });
  cpSync(srcDir, destDir, {
    recursive: true,
    filter: (sourcePath) => basename(sourcePath) !== ".git",
  });
  gitRun(["-C", destDir, "init", "-q"]);
  gitRun(["-C", destDir, "add", "-A"]);
  gitRun(["-C", destDir, "-c", "user.name=ssot-bench", "-c", "user.email=bench@ssot.local", "commit", "-qm", "dataset"]);
}

function materializeDatasets(
  config: CliConfig,
  programRoot: string,
  workDir: string,
): readonly MaterializedDataset[] {
  const manifest = loadDatasetManifest(programRoot);
  const sel = config.datasetSelection;
  switch (sel.kind) {
    case "builtin": {
      const byId = new Map(manifest.datasets.map((d) => [d.id, d]));
      return sel.ids.map((id) => {
        const entry = byId.get(id)!;
        const absSource = resolve(programRoot, entry.path);
        if (!existsSync(absSource)) {
          throw new Error(`内置数据集目录不存在：${absSource}`);
        }
        const templateDir = join(workDir, "datasets", id);
        initGitDesignCopy(absSource, templateDir);
        return {
          id,
          source: absSource,
          templateDir,
          precisifications: detectPrecisifications(templateDir),
        };
      });
    }
    case "dir": {
      const id = basename(sel.path) || "custom";
      const templateDir = join(workDir, "datasets", id);
      initGitDesignCopy(sel.path, templateDir);
      return [
        {
          id,
          source: sel.path,
          templateDir,
          precisifications: detectPrecisifications(templateDir),
        },
      ];
    }
    case "omp-config": {
      const cloneDir = join(workDir, "external", "omp-config");
      const sha = checkoutRepo(OMP_CONFIG_URL, sel.ref, cloneDir);
      const designPath = join(cloneDir, "design");
      return [
        {
          id: `omp-config@${sha.slice(0, 7)}`,
          source: `${OMP_CONFIG_URL}@${sha}`,
          templateDir: designPath,
          precisifications: detectPrecisifications(designPath),
        },
      ];
    }
    default:
      return assertNever(sel);
  }
}

function buildTargetEnv(
  homeDir: string,
  config: CliConfig,
): Record<string, string | undefined> {
  const { BUN_OPTIONS: _b, XDG_DATA_HOME: hostDataHome, ...rest } = process.env;
  const xdgDataHome = config.useLocalTools
    ? (hostDataHome || join(homedir(), ".local", "share"))
    : join(homeDir, ".local", "share");
  return {
    ...rest,
    HOME: homeDir,
    XDG_DATA_HOME: xdgDataHome,
    ...(config.keepCache ? {} : { SSOT_NO_CACHE: "1" }),
    PATH: `${join(homeDir, ".local", "bin")}:${rest.PATH ?? ""}`,
  };
}

function ensureCliPrepared(bunBin: string, cliDir: string, label: string): void {
  if (existsSync(join(cliDir, "package.json")) && !existsSync(join(cliDir, "node_modules"))) {
    const installRes = runSync([bunBin, "install", "--no-save"], process.env, cliDir);
    if (installRes.code !== 0) {
      throw new Error(`为 ${label} 安装依赖失败：${installRes.stderr.trim().slice(-400)}`);
    }
  }
  const embedMake = join(cliDir, "embed", "make.ts");
  const requiredGenerated = ["assets.json", "icons.json", "likec4.mjs", "quint.mjs"];
  const generatedReady = requiredGenerated.every((file) => existsSync(join(cliDir, "generated", file)));
  if (existsSync(embedMake) && !generatedReady) {
    const embedRes = runSync([bunBin, "embed/make.ts"], process.env, cliDir);
    if (embedRes.code !== 0) {
      throw new Error(`为 ${label} 生成内嵌资产失败：${embedRes.stderr.trim().slice(-400)}`);
    }
  }
}

function resolveLauncher(
  name: string,
  source: TargetSource,
  workDir: string,
  repoRoot: string,
): {
  readonly resolved: string;
  readonly launcher: readonly string[];
  readonly buildMs?: number;
  readonly binaryMB?: number;
} {
  const bunBin = findExecutableOnPath("bun") ?? process.execPath;
  switch (source.kind) {
    case "bun-local": {
      const sha = runSync(["git", "-C", repoRoot, "rev-parse", "--short", "HEAD"]);
      const tag = sha.code === 0 ? sha.stdout.trim() : "local";
      ensureCliPrepared(bunBin, resolve(source.entry, ".."), `bun:${tag}`);
      return {
        resolved: `bun:${tag} (${source.entry})`,
        launcher: [bunBin, source.entry],
      };
    }
    case "bun-aot": {
      const sha = runSync(["git", "-C", repoRoot, "rev-parse", "--short", "HEAD"]);
      const tag = sha.code === 0 ? sha.stdout.trim() : "local";
      const cliDir = resolve(source.entry, "..");
      const modeLabel = source.trim ? "bun-aot-trim" : "bun-aot";
      ensureCliPrepared(bunBin, cliDir, `${modeLabel}:${tag}`);
      const outBin = join(workDir, "bin", name);
      mkdirSync(resolve(outBin, ".."), { recursive: true });
      const compileArgs = [
        bunBin,
        "build",
        "--compile",
        "--aot",
        ...(source.trim ? ["--trim"] : []),
        `--outfile=${outBin}`,
        source.entry,
      ];
      const began = performance.now();
      const buildRes = runSync(compileArgs, process.env, cliDir);
      const buildMs = Math.round(performance.now() - began);
      if (buildRes.code !== 0) {
        throw new Error(
          `${modeLabel} 编译失败（exit ${buildRes.code}）：${`${buildRes.stdout}\n${buildRes.stderr}`.trim().slice(-600)}`,
        );
      }
      const binaryMB = Number((statSync(outBin).size / 2 ** 20).toFixed(1));
      return {
        resolved: `${modeLabel}:${tag} (build ${(buildMs / 1000).toFixed(2)}s, ${binaryMB} MB)`,
        launcher: [outBin],
        buildMs,
        binaryMB,
      };
    }
    case "program": {
      const binaryMB = Number((statSync(source.path).size / 2 ** 20).toFixed(1));
      return {
        resolved: `program:${source.path} (${binaryMB} MB)`,
        launcher: [source.path],
        binaryMB,
      };
    }
    case "commit": {
      const dest = join(workDir, "src", name);
      const localHasRef =
        existsSync(join(repoRoot, ".git")) &&
        runSync(["git", "-C", repoRoot, "rev-parse", "--verify", "--quiet", `${source.ref}^{commit}`]).code === 0;
      const sha = checkoutRepo(localHasRef ? repoRoot : SSOT_REPO_URL, source.ref, dest);
      const cliDir = existsSync(join(dest, "cli", "ssot.ts"))
        ? join(dest, "cli")
        : join(dest, "skills", "ssot", "scripts");
      ensureCliPrepared(bunBin, cliDir, sha.slice(0, 7));
      return {
        resolved: `commit:${sha.slice(0, 7)}`,
        launcher: [bunBin, join(cliDir, "ssot.ts")],
      };
    }
    case "release": {
      const binPath = join(workDir, "bin", name);
      const label = downloadReleaseBinary(source.tag, binPath);
      const binaryMB = Number((statSync(binPath).size / 2 ** 20).toFixed(1));
      return {
        resolved: `release:${label} (${binaryMB} MB)`,
        launcher: [binPath],
        binaryMB,
      };
    }
    default:
      return assertNever(source);
  }
}

function prepareTargets(
  config: CliConfig,
  workDir: string,
  repoRoot: string,
): readonly PreparedTarget[] {
  return config.targets.map((spec) => {
    const homeDir = join(workDir, "home", spec.name);
    mkdirSync(homeDir, { recursive: true });
    let resolved = "";
    let launcher: readonly string[] = [];
    let buildMs: number | undefined;
    let binaryMB: number | undefined;
    try {
      const res = resolveLauncher(spec.name, spec.source, workDir, repoRoot);
      resolved = res.resolved;
      launcher = res.launcher;
      buildMs = res.buildMs;
      binaryMB = res.binaryMB;
    } catch (error) {
      return {
        spec,
        resolved: spec.name,
        launcher: [],
        homeDir,
        setupError: error instanceof Error ? error.message : String(error),
      };
    }

    const env = buildTargetEnv(homeDir, config);
    const ssotDataDir = join(env.XDG_DATA_HOME!, "ssot");
    if (config.useLocalTools && existsSync(ssotDataDir)) {
      say(`${spec.name}：${resolved}（复用本机配套工具 ${ssotDataDir}）`);
      return { spec, resolved, launcher, homeDir, buildMs, binaryMB, setupError: null };
    }

    const setupRes = runSync([...launcher, "setup"], env);
    if (setupRes.code !== 0) {
      return {
        spec,
        resolved,
        launcher,
        homeDir,
        buildMs,
        binaryMB,
        setupError: `setup 以 ${setupRes.code} 退出：${`${setupRes.stdout}${setupRes.stderr}`.trim().slice(-600)}`,
      };
    }
    say(`${spec.name}：${resolved} 已就绪`);
    return { spec, resolved, launcher, homeDir, buildMs, binaryMB, setupError: null };
  });
}

async function pollPsOnce(): Promise<string> {
  return new Promise((resolvePromise) => {
    const proc = spawn("ps", ["-axo", "pid=,ppid=,pgid=,rss=,comm="], {
      stdio: ["ignore", "pipe", "ignore"],
    });
    const chunks: Buffer[] = [];
    proc.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    proc.on("error", () => resolvePromise(""));
    proc.on("close", () => resolvePromise(Buffer.concat(chunks).toString("utf8")));
  });
}

function emptyTimeUsage(): TimeUsage {
  return {
    userMs: 0,
    sysMs: 0,
    cpuMs: 0,
    mainPeakBytes: 0,
    peakFootprintBytes: null,
    pageReclaims: null,
    pageFaults: null,
    voluntaryCtxSwitches: null,
    involuntaryCtxSwitches: null,
    instructionsRetired: null,
    cyclesElapsed: null,
  };
}

function addNullable(a: number | null, b: number | null): number | null {
  if (a === null && b === null) return null;
  return (a ?? 0) + (b ?? 0);
}

function maxNullable(a: number | null, b: number | null): number | null {
  if (a === null) return b;
  if (b === null) return a;
  return Math.max(a, b);
}

function combineCpuPerf(list: readonly CpuPerf[], totalWallMs: number): CpuPerf {
  const userMs = list.reduce((s, c) => s + c.userMs, 0);
  const sysMs = list.reduce((s, c) => s + c.sysMs, 0);
  const totalMs = userMs + sysMs;
  const instructionsRetired = list.reduce<number | null>((acc, c) => addNullable(acc, c.instructionsRetired), null);
  const cyclesElapsed = list.reduce<number | null>((acc, c) => addNullable(acc, c.cyclesElapsed), null);
  return {
    userMs,
    sysMs,
    totalMs,
    cpuUtilPct: totalWallMs > 0 ? Number(((totalMs / totalWallMs) * 100).toFixed(1)) : 0,
    sysPct: totalMs > 0 ? Number(((sysMs / totalMs) * 100).toFixed(1)) : 0,
    instructionsRetired,
    cyclesElapsed,
    ipc:
      instructionsRetired !== null && cyclesElapsed !== null && cyclesElapsed > 0
        ? Number((instructionsRetired / cyclesElapsed).toFixed(2))
        : null,
    pageReclaims: list.reduce<number | null>((acc, c) => addNullable(acc, c.pageReclaims), null),
    pageFaults: list.reduce<number | null>((acc, c) => addNullable(acc, c.pageFaults), null),
    voluntaryCtxSwitches: list.reduce<number | null>((acc, c) => addNullable(acc, c.voluntaryCtxSwitches), null),
    involuntaryCtxSwitches: list.reduce<number | null>((acc, c) => addNullable(acc, c.involuntaryCtxSwitches), null),
  };
}

function aggregateMemoryStats(list: readonly MemoryStats[]): MemoryStats {
  return {
    avgMB: Number(computeMedianNumber(list.map((m) => m.avgMB)).toFixed(1)),
    peakMB: Number(computeMedianNumber(list.map((m) => m.peakMB)).toFixed(1)),
    endMB: Number(computeMedianNumber(list.map((m) => m.endMB)).toFixed(1)),
    releasedMB: Number(computeMedianNumber(list.map((m) => m.releasedMB)).toFixed(1)),
    releaseRatioPct: Number(computeMedianNumber(list.map((m) => m.releaseRatioPct)).toFixed(1)),
    releaseDurationMs: Math.round(computeMedianNumber(list.map((m) => m.releaseDurationMs))),
    releaseRateMBs: computeMedianNullable(list.map((m) => m.releaseRateMBs)),
    maxDropRateMBs: computeMedianNullable(list.map((m) => m.maxDropRateMBs)),
    sampleCount: Math.round(computeMedianNumber(list.map((m) => m.sampleCount))),
  };
}

function aggregateCpuPerf(list: readonly CpuPerf[]): CpuPerf {
  return {
    userMs: Math.round(computeMedianNumber(list.map((c) => c.userMs))),
    sysMs: Math.round(computeMedianNumber(list.map((c) => c.sysMs))),
    totalMs: Math.round(computeMedianNumber(list.map((c) => c.totalMs))),
    cpuUtilPct: Number(computeMedianNumber(list.map((c) => c.cpuUtilPct)).toFixed(1)),
    sysPct: Number(computeMedianNumber(list.map((c) => c.sysPct)).toFixed(1)),
    instructionsRetired: computeMedianNullable(list.map((c) => c.instructionsRetired)),
    cyclesElapsed: computeMedianNullable(list.map((c) => c.cyclesElapsed)),
    ipc: computeMedianNullable(list.map((c) => c.ipc)),
    pageReclaims: computeMedianNullable(list.map((c) => c.pageReclaims)),
    pageFaults: computeMedianNullable(list.map((c) => c.pageFaults)),
    voluntaryCtxSwitches: computeMedianNullable(list.map((c) => c.voluntaryCtxSwitches)),
    involuntaryCtxSwitches: computeMedianNullable(list.map((c) => c.involuntaryCtxSwitches)),
  };
}

async function runTimedCommand(
  command: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  timeReportPath: string,
  sampleIntervalMs: number,
  profileFilePath: string | null,
): Promise<ExecResult> {
  const timeArgs =
    process.platform === "darwin"
      ? ["-l", "-o", timeReportPath]
      : ["-f", "%U %S %M %F %R %w %c", "-o", timeReportPath];
  const began = performance.now();

  const child = spawn(TIME_BIN, [...timeArgs, ...command], {
    env: { ...env },
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });

  const rootPid = child.pid ?? 0;
  const stdoutChunks: Buffer[] = [];
  const stderrChunks: Buffer[] = [];
  child.stdout.on("data", (c: Buffer) => stdoutChunks.push(c));
  child.stderr.on("data", (c: Buffer) => stderrChunks.push(c));

  let running = true;
  let treePeakBytes = 0;
  let peakProcesses: readonly PeakProcessEntry[] = [];
  const mainPoints: MemoryPoint[] = [];
  const treePoints: MemoryPoint[] = [];

  let profilerDone: Promise<void> | null = null;
  const canMacSample =
    profileFilePath !== null && process.platform === "darwin" && isExecutableFile(MAC_SAMPLE_BIN);

  const sampler = (async () => {
    while (running && rootPid > 0) {
      const tMs = performance.now() - began;
      const table = await pollPsOnce();
      if (table) {
        const parsed = parsePsTable(table);
        const tree = selectProcessTree(parsed, rootPid, rootPid, rootPid);
        if (tree.length > 0) {
          const snap = summarizeTreeSnapshot(tree);
          const treeKB = Math.round(snap.totalBytes / 1024);
          if (treeKB > 0) {
            treePoints.push({ tMs, rssKB: treeKB });
          }
          if (snap.totalBytes > treePeakBytes) {
            treePeakBytes = snap.totalBytes;
            peakProcesses = snap.topProcesses;
          }

          const directChildren = tree.filter((p) => p.ppid === rootPid);
          if (directChildren.length > 0) {
            const mainKB = directChildren.reduce((sum, p) => sum + p.rssKB, 0);
            if (mainKB > 0) {
              mainPoints.push({ tMs, rssKB: mainKB });
            }
            if (canMacSample && profilerDone === null) {
              const mainPid = directChildren[0]!.pid;
              profilerDone = new Promise<void>((resolveProf) => {
                const prof = spawn(MAC_SAMPLE_BIN, [String(mainPid), "60", "1", "-mayDie", "-file", profileFilePath!], {
                  stdio: "ignore",
                });
                prof.on("error", () => resolveProf());
                prof.on("close", () => resolveProf());
              });
            }
          }
        }
      }
      if (!running) break;
      await new Promise((r) => setTimeout(r, sampleIntervalMs));
    }
  })();

  const exitCode = await new Promise<number | null>((resolvePromise, rejectPromise) => {
    child.on("error", rejectPromise);
    child.on("close", (code) => {
      running = false;
      resolvePromise(code);
    });
  });

  const wallMs = performance.now() - began;
  await sampler;
  if (profilerDone !== null) await profilerDone;

  let leakedProcesses = 0;
  if (rootPid > 0) {
    await new Promise((r) => setTimeout(r, 50));
    const afterTable = await pollPsOnce();
    if (afterTable) {
      const afterTree = selectProcessTree(parsePsTable(afterTable), rootPid, rootPid, rootPid);
      leakedProcesses = afterTree.length;
      if (leakedProcesses > 0) {
        try {
          process.kill(-rootPid, "SIGKILL");
        } catch {
          for (const proc of afterTree) {
            try {
              process.kill(proc.pid, "SIGKILL");
            } catch {
              continue;
            }
          }
        }
      }
    }
  }

  let timeUsage = emptyTimeUsage();
  if (existsSync(timeReportPath)) {
    try {
      timeUsage = parseTimeReport(readFileSync(timeReportPath, "utf8"), process.platform);
    } catch {
      timeUsage = emptyTimeUsage();
    }
  }

  if (treePeakBytes < timeUsage.mainPeakBytes) {
    treePeakBytes = timeUsage.mainPeakBytes;
  }

  const mainMemory = computeMemoryStats(mainPoints, timeUsage.mainPeakBytes);
  const treeMemory = computeMemoryStats(treePoints, treePeakBytes);
  const cpuPerf = buildCpuPerf(timeUsage, wallMs);
  const cpuHotspots =
    profileFilePath !== null && existsSync(profileFilePath)
      ? parseMacSampleHotspots(readFileSync(profileFilePath, "utf8"))
      : [];

  return {
    code: exitCode,
    stdout: Buffer.concat(stdoutChunks).toString("utf8"),
    stderr: Buffer.concat(stderrChunks).toString("utf8"),
    sample: {
      wallMs,
      cpuMs: timeUsage.cpuMs,
      mainPeakBytes: timeUsage.mainPeakBytes,
      treePeakBytes,
      peakFootprintBytes: timeUsage.peakFootprintBytes,
      mainMemory,
      treeMemory,
      cpuPerf,
      cpuHotspots,
      peakProcesses,
      leakedProcesses,
    },
  };
}

async function collectPictures(rootDir: string, prefix: string): Promise<readonly Picture[]> {
  if (!existsSync(rootDir)) return [];
  const entries = readdirSync(rootDir).filter((name) => name.endsWith(".png")).sort();
  return Promise.all(
    entries.map(async (name) => {
      const bytes = await readFile(join(rootDir, name));
      return {
        name: prefix ? `${prefix}/${name}` : name,
        width: bytes.readUInt32BE(16),
        height: bytes.readUInt32BE(20),
        bytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      };
    }),
  );
}

async function collectGenFiles(designDir: string): Promise<readonly FileDigest[]> {
  const genDir = join(designDir, ".gen");
  if (!existsSync(genDir)) return [];
  const entries = readdirSync(genDir).sort();
  return Promise.all(
    entries.map(async (name) => {
      const bytes = await readFile(join(genDir, name));
      return {
        name,
        bytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      };
    }),
  );
}

async function executeOneCommand(
  target: PreparedTarget,
  dataset: MaterializedDataset,
  command: BenchCommand,
  config: CliConfig,
  workDir: string,
  roundIndex: number,
  captureProfile: boolean,
): Promise<
  | { readonly kind: "ok"; readonly sample: RunSample; readonly artifact: ArtifactSummary }
  | { readonly kind: "failed"; readonly reason: string }
> {
  const env = buildTargetEnv(target.homeDir, config);
  const runDir = join(workDir, "run", dataset.id, command, target.spec.name);
  const designWorkDir = join(runDir, "design");
  const timePath = join(runDir, `time-${roundIndex}.txt`);
  const profilePath = captureProfile ? join(runDir, `profile-${roundIndex}.txt`) : null;
  mkdirSync(runDir, { recursive: true });

  if (command === "gen" || !existsSync(designWorkDir)) {
    initGitDesignCopy(dataset.templateDir, designWorkDir);
  }

  const formatFailure = (res: ExecResult, label: string): string => {
    const cleanErr = res.stderr.replace(/^time: .*\n?/gm, "");
    const statusText = cleanErr === res.stderr ? `以 ${res.code} 退出` : "被信号终止";
    const snippet = `${res.stdout}\n${cleanErr}`.trim().slice(-600);
    return `${label} ${statusText}：${snippet}`;
  };

  switch (command) {
    case "help": {
      const res = await runTimedCommand([...target.launcher, "--help"], env, timePath, config.sampleIntervalMs, profilePath);
      if (res.code !== 0) return { kind: "failed", reason: formatFailure(res, "--help") };
      const normalized = normalizeOutput(res.stdout, designWorkDir);
      return {
        kind: "ok",
        sample: res.sample,
        artifact: {
          kind: "text",
          exitCode: res.code,
          normalizedSha256: createHash("sha256").update(normalized).digest("hex"),
          bytes: Buffer.byteLength(normalized, "utf8"),
        },
      };
    }
    case "gen": {
      const res = await runTimedCommand([...target.launcher, "gen", designWorkDir], env, timePath, config.sampleIntervalMs, profilePath);
      if (res.code !== 0) return { kind: "failed", reason: formatFailure(res, "gen") };
      const files = await collectGenFiles(designWorkDir);
      return { kind: "ok", sample: res.sample, artifact: { kind: "gen", files } };
    }
    case "check": {
      const res = await runTimedCommand([...target.launcher, "check", designWorkDir], env, timePath, config.sampleIntervalMs, profilePath);
      if (res.code !== 0) return { kind: "failed", reason: formatFailure(res, "check") };
      const normalized = normalizeOutput(res.stdout, designWorkDir);
      return {
        kind: "ok",
        sample: res.sample,
        artifact: {
          kind: "text",
          exitCode: res.code,
          normalizedSha256: createHash("sha256").update(normalized).digest("hex"),
          bytes: Buffer.byteLength(normalized, "utf8"),
        },
      };
    }
    case "status": {
      const res = await runTimedCommand([...target.launcher, "status", designWorkDir], env, timePath, config.sampleIntervalMs, profilePath);
      if (res.code !== 0) return { kind: "failed", reason: formatFailure(res, "status") };
      const normalized = normalizeOutput(res.stdout, designWorkDir);
      return {
        kind: "ok",
        sample: res.sample,
        artifact: {
          kind: "text",
          exitCode: res.code,
          normalizedSha256: createHash("sha256").update(normalized).digest("hex"),
          bytes: Buffer.byteLength(normalized, "utf8"),
        },
      };
    }
    case "render": {
      const outRoot = join(runDir, "out");
      rmSync(outRoot, { recursive: true, force: true });
      const precs = dataset.precisifications.length > 1 ? dataset.precisifications : [null];
      let wallMs = 0;
      let cpuMs = 0;
      let mainPeakBytes = 0;
      let treePeakBytes = 0;
      let peakFootprintBytes: number | null = null;
      let peakProcesses: readonly PeakProcessEntry[] = [];
      let leakedProcesses = 0;
      let cpuHotspots: readonly CpuHotspot[] = [];
      const mainMems: MemoryStats[] = [];
      const treeMems: MemoryStats[] = [];
      const cpuPerfs: CpuPerf[] = [];
      const pictures: Picture[] = [];

      for (let i = 0; i < precs.length; i++) {
        const prec = precs[i]!;
        const outDir = prec === null ? outRoot : join(outRoot, prec);
        const args =
          prec === null
            ? [...target.launcher, "render", designWorkDir, "--out", outDir]
            : [...target.launcher, "render", designWorkDir, "--prec", prec, "--out", outDir];
        const res = await runTimedCommand(args, env, timePath, config.sampleIntervalMs, i === 0 ? profilePath : null);
        if (res.code !== 0) {
          return { kind: "failed", reason: formatFailure(res, prec ? `render(${prec})` : "render") };
        }
        wallMs += res.sample.wallMs;
        cpuMs += res.sample.cpuMs;
        mainPeakBytes = Math.max(mainPeakBytes, res.sample.mainPeakBytes);
        peakFootprintBytes = maxNullable(peakFootprintBytes, res.sample.peakFootprintBytes);
        if (res.sample.treePeakBytes >= treePeakBytes) {
          treePeakBytes = res.sample.treePeakBytes;
          peakProcesses = res.sample.peakProcesses;
        }
        leakedProcesses += res.sample.leakedProcesses;
        mainMems.push(res.sample.mainMemory);
        treeMems.push(res.sample.treeMemory);
        cpuPerfs.push(res.sample.cpuPerf);
        if (res.sample.cpuHotspots.length > 0) cpuHotspots = res.sample.cpuHotspots;
        pictures.push(...(await collectPictures(outDir, prec ?? "")));
      }

      return {
        kind: "ok",
        sample: {
          wallMs,
          cpuMs,
          mainPeakBytes,
          treePeakBytes,
          peakFootprintBytes,
          mainMemory: aggregateMemoryStats(mainMems),
          treeMemory: aggregateMemoryStats(treeMems),
          cpuPerf: combineCpuPerf(cpuPerfs, wallMs),
          cpuHotspots,
          peakProcesses,
          leakedProcesses,
        },
        artifact: { kind: "render", pictures },
      };
    }
    case "gherkin": {
      const precs = dataset.precisifications.length > 1 ? dataset.precisifications : [null];
      let wallMs = 0;
      let cpuMs = 0;
      let mainPeakBytes = 0;
      let treePeakBytes = 0;
      let peakFootprintBytes: number | null = null;
      let peakProcesses: readonly PeakProcessEntry[] = [];
      let leakedProcesses = 0;
      let cpuHotspots: readonly CpuHotspot[] = [];
      const mainMems: MemoryStats[] = [];
      const treeMems: MemoryStats[] = [];
      const cpuPerfs: CpuPerf[] = [];
      const outputs: string[] = [];

      for (let i = 0; i < precs.length; i++) {
        const prec = precs[i]!;
        const args =
          prec === null
            ? [...target.launcher, "gherkin", designWorkDir, "--json"]
            : [...target.launcher, "gherkin", designWorkDir, "--prec", prec, "--json"];
        const res = await runTimedCommand(args, env, timePath, config.sampleIntervalMs, i === 0 ? profilePath : null);
        if (res.code !== 0) {
          return { kind: "failed", reason: formatFailure(res, prec ? `gherkin(${prec})` : "gherkin") };
        }
        wallMs += res.sample.wallMs;
        cpuMs += res.sample.cpuMs;
        mainPeakBytes = Math.max(mainPeakBytes, res.sample.mainPeakBytes);
        peakFootprintBytes = maxNullable(peakFootprintBytes, res.sample.peakFootprintBytes);
        if (res.sample.treePeakBytes >= treePeakBytes) {
          treePeakBytes = res.sample.treePeakBytes;
          peakProcesses = res.sample.peakProcesses;
        }
        leakedProcesses += res.sample.leakedProcesses;
        mainMems.push(res.sample.mainMemory);
        treeMems.push(res.sample.treeMemory);
        cpuPerfs.push(res.sample.cpuPerf);
        if (res.sample.cpuHotspots.length > 0) cpuHotspots = res.sample.cpuHotspots;
        outputs.push(normalizeOutput(res.stdout, designWorkDir));
      }

      const combined = outputs.join("\n---\n");
      return {
        kind: "ok",
        sample: {
          wallMs,
          cpuMs,
          mainPeakBytes,
          treePeakBytes,
          peakFootprintBytes,
          mainMemory: aggregateMemoryStats(mainMems),
          treeMemory: aggregateMemoryStats(treeMems),
          cpuPerf: combineCpuPerf(cpuPerfs, wallMs),
          cpuHotspots,
          peakProcesses,
          leakedProcesses,
        },
        artifact: {
          kind: "text",
          exitCode: 0,
          normalizedSha256: createHash("sha256").update(combined).digest("hex"),
          bytes: Buffer.byteLength(combined, "utf8"),
        },
      };
    }
    default:
      return assertNever(command);
  }
}

async function measureGroup(
  targets: readonly PreparedTarget[],
  dataset: MaterializedDataset,
  command: BenchCommand,
  config: CliConfig,
  workDir: string,
): Promise<CommandGroupReport> {
  const samples = new Map<string, RunSample[]>(targets.map((t) => [t.spec.name, []]));
  const artifacts = new Map<string, ArtifactSummary>();
  const failures = new Map<string, string>();
  for (const t of targets) {
    if (t.setupError !== null) failures.set(t.spec.name, t.setupError);
  }

  const maxTotal = Math.max(...targets.map((t) => t.spec.rounds + t.spec.warmup));
  for (let round = 0; round < maxTotal; round++) {
    const order = round % 2 === 0 ? targets : [...targets].reverse();
    for (const target of order) {
      const { name, rounds, warmup } = target.spec;
      if (round >= rounds + warmup || failures.has(name)) continue;
      const isLastMeasuredRound = round === rounds + warmup - 1;
      const attempt = await executeOneCommand(
        target,
        dataset,
        command,
        config,
        workDir,
        round,
        config.profile && isLastMeasuredRound,
      );
      if (attempt.kind === "failed") {
        failures.set(name, attempt.reason);
        say(`[${dataset.id}] ${command} / ${name}：失败`);
        continue;
      }
      const tag = round < warmup ? "（热身）" : "";
      const treeAvg = attempt.sample.treeMemory.avgMB.toFixed(0);
      const treePeak = (attempt.sample.treePeakBytes / 2 ** 20).toFixed(0);
      const ipcStr = attempt.sample.cpuPerf.ipc !== null ? `，IPC ${attempt.sample.cpuPerf.ipc}` : "";
      say(
        `[${dataset.id}] ${command} / ${name}：第 ${round + 1}/${rounds + warmup} 次${tag} ${attempt.sample.wallMs.toFixed(0)} ms，整树平均 ${treeAvg} MB / 峰值 ${treePeak} MB${ipcStr}`,
      );
      artifacts.set(name, attempt.artifact);
      if (round >= warmup) {
        samples.get(name)!.push(attempt.sample);
      }
    }
  }

  const results: CommandMeasurement[] = targets.map((target) => {
    const name = target.spec.name;
    const reason = failures.get(name);
    if (reason !== undefined) {
      return { kind: "failed", target: name, resolved: target.resolved, reason };
    }
    const list = samples.get(name)!;
    const peakSample = list.reduce((best, cur) => (cur.treePeakBytes > best.treePeakBytes ? cur : best), list[0]!);
    const mainMemory = aggregateMemoryStats(list.map((s) => s.mainMemory));
    const treeMemory = aggregateMemoryStats(list.map((s) => s.treeMemory));
    const cpuPerf = aggregateCpuPerf(list.map((s) => s.cpuPerf));
    const medianFootprintBytes = computeMedianNullable(list.map((s) => s.peakFootprintBytes));
    const hotspots = list.find((s) => s.cpuHotspots.length > 0)?.cpuHotspots ?? [];
    return {
      kind: "measured",
      target: name,
      resolved: target.resolved,
      rounds: list.length,
      wallMs: computeSpread(list.map((s) => s.wallMs)),
      cpuMs: computeSpread(list.map((s) => s.cpuMs)).median,
      mainAvgMB: Number(mainMemory.avgMB.toFixed(1)),
      mainPeakMB: Math.round(computeSpread(list.map((s) => s.mainPeakBytes)).median / 2 ** 20),
      treeAvgMB: Number(treeMemory.avgMB.toFixed(1)),
      treePeakMB: Math.round(computeSpread(list.map((s) => s.treePeakBytes)).median / 2 ** 20),
      peakFootprintMB: medianFootprintBytes !== null ? Math.round(medianFootprintBytes / 2 ** 20) : null,
      mainMemory,
      treeMemory,
      cpuPerf,
      cpuHotspots: hotspots,
      peakProcesses: peakSample.peakProcesses,
      maxLeakedProcesses: Math.max(...list.map((s) => s.leakedProcesses)),
      artifact: artifacts.get(name)!,
    };
  });

  return {
    dataset: dataset.id,
    command,
    consistency: compareConsistency(results),
    results,
  };
}

function detectProcessor(): string {
  const model = cpus()[0]?.model;
  if (model !== undefined && model !== "unknown") return model;
  const lscpu = findExecutableOnPath("lscpu");
  if (!lscpu) return "未知";
  const out = runSync([lscpu], { ...process.env, LC_ALL: "C" }).stdout;
  return /^\s*Model name:\s*(.+)$/m.exec(out)?.[1] ?? "未知";
}

function isRosetta(): boolean {
  if (process.platform !== "darwin") return false;
  return runSync(["sysctl", "-in", "sysctl.proc_translated"]).stdout.trim() === "1";
}

const currentLoad = (): readonly number[] => loadavg().map((v) => Number(v.toFixed(2)));

function formatRelease(mem: MemoryStats): string {
  if (mem.releasedMB <= 0) {
    return mem.maxDropRateMBs !== null ? `0 MB（过程瞬时 ${mem.maxDropRateMBs} MB/s）` : "0 MB";
  }
  const sustained = mem.releaseRateMBs !== null ? `${mem.releaseRateMBs} MB/s` : "—";
  const burst = mem.maxDropRateMBs !== null ? ` / 瞬时 ${mem.maxDropRateMBs} MB/s` : "";
  return `${mem.releasedMB} MB (${mem.releaseRatioPct}%, ${sustained}${burst})`;
}

function formatBillions(value: number | null): string {
  if (value === null) return "—";
  if (value >= 1e9) return `${(value / 1e9).toFixed(2)}B`;
  if (value >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  return String(value);
}

export function renderMarkdownReport(report: BenchmarkReport): string {
  const m = report.machine;
  const lines: string[] = [
    `${m.platform} ${m.arch}${m.translated ? "（转译）" : ""}，${m.processor}，${m.threads} 线程，${m.memoryGB} GB 内存，测前负载 ${m.loadBefore[0]}，测后负载 ${m.loadAfter[0]}`,
    `缓存：${report.cacheEnabled ? "开启" : "关闭（SSOT_NO_CACHE=1）"}`,
    `目标：${report.targets.map((t) => `${t.name}=${t.resolved}`).join(" | ")}`,
    "",
    "### 耗时与内存（平均 / 峰值 / 释放速度）",
    "",
    "| 数据集 | 命令 | 目标 | 次数 | 墙钟中位 | 主进程平均/峰值 | 整树平均/峰值 | 主进程释放（量/比例/速率） | 整树释放（量/比例/速率） | 残留 | 一致性 |",
    "|---|---|---|---:|---:|---:|---:|---|---|---:|---|",
  ];

  for (const group of report.groups) {
    const consLabel =
      group.consistency.kind === "consistent"
        ? "一致"
        : group.consistency.kind === "single-target"
          ? "单目标"
          : `不一致（${group.consistency.diffs.join("；")}）`;
    for (const row of group.results) {
      if (row.kind === "failed") {
        lines.push(`| ${group.dataset} | \`${group.command}\` | ${row.target} | 失败 | | | | | | | ${consLabel} |`);
      } else {
        lines.push(
          `| ${group.dataset} | \`${group.command}\` | ${row.target} | ${row.rounds} | ${row.wallMs.median} ms | ${row.mainAvgMB} / ${row.mainPeakMB} MB | ${row.treeAvgMB} / ${row.treePeakMB} MB | ${formatRelease(row.mainMemory)} | ${formatRelease(row.treeMemory)} | ${row.maxLeakedProcesses} | ${consLabel} |`,
        );
      }
    }
  }

  lines.push("");
  lines.push("### CPU Perf 指标");
  lines.push("");
  lines.push(
    "| 数据集 | 命令 | 目标 | User / Sys | CPU 利用率 | Sys 占比 | IPC | Instructions / Cycles | 页回收 | 上下文切换 (自愿/非自愿) | Footprint |",
  );
  lines.push("|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|");

  for (const group of report.groups) {
    for (const row of group.results) {
      if (row.kind === "failed") continue;
      const cp = row.cpuPerf;
      const ipcText = cp.ipc !== null ? cp.ipc.toFixed(2) : "—";
      const icText =
        cp.instructionsRetired !== null || cp.cyclesElapsed !== null
          ? `${formatBillions(cp.instructionsRetired)} / ${formatBillions(cp.cyclesElapsed)}`
          : "—";
      const reclaims = cp.pageReclaims !== null ? String(cp.pageReclaims) : "—";
      const ctx =
        cp.voluntaryCtxSwitches !== null || cp.involuntaryCtxSwitches !== null
          ? `${cp.voluntaryCtxSwitches ?? "—"} / ${cp.involuntaryCtxSwitches ?? "—"}`
          : "—";
      const footprint = row.peakFootprintMB !== null ? `${row.peakFootprintMB} MB` : "—";
      lines.push(
        `| ${group.dataset} | \`${group.command}\` | ${row.target} | ${cp.userMs} / ${cp.sysMs} ms | ${cp.cpuUtilPct}% | ${cp.sysPct}% | ${ipcText} | ${icText} | ${reclaims} | ${ctx} | ${footprint} |`,
      );
    }
  }

  if (report.targets.length >= 2) {
    const baselineName = report.targets[0]!.name;
    const challengers = report.targets.slice(1).map((t) => t.name);
    lines.push("");
    lines.push(`### 比值对比（各目标相对基线 \`${baselineName}\`，耗时与内存小于 1 更优，IPC 大于 1 更高）`);
    lines.push("");
    lines.push("| 数据集 | 命令 | 对比 | 墙钟中位比 | CPU 中位比 | 主进程平均内存比 | 整树平均内存比 | 整树峰值内存比 | IPC 比 | 一致性 |");
    lines.push("|---|---|---|---:|---:|---:|---:|---:|---:|---|");
    for (const group of report.groups) {
      const base = group.results.find((r) => r.target === baselineName);
      if (base?.kind !== "measured") continue;
      const ratio = (x: number | null, y: number | null): string =>
        x !== null && y !== null && y > 0 ? `${(x / y).toFixed(2)}x` : "—";
      const cons = group.consistency.kind === "consistent" ? "一致" : "不一致";
      for (const otherName of challengers) {
        const other = group.results.find((r) => r.target === otherName);
        if (other?.kind !== "measured") continue;
        lines.push(
          `| ${group.dataset} | \`${group.command}\` | \`${otherName}\` / \`${baselineName}\` | ${ratio(other.wallMs.median, base.wallMs.median)} | ${ratio(other.cpuMs, base.cpuMs)} | ${ratio(other.mainAvgMB, base.mainAvgMB)} | ${ratio(other.treeAvgMB, base.treeAvgMB)} | ${ratio(other.treePeakMB, base.treePeakMB)} | ${ratio(other.cpuPerf.ipc, base.cpuPerf.ipc)} | ${cons} |`,
        );
      }
    }
  }

  const hotspotSections: string[] = [];
  for (const group of report.groups) {
    for (const row of group.results) {
      if (row.kind !== "measured" || row.cpuHotspots.length === 0) continue;
      hotspotSections.push(`#### \`${group.dataset}\` / \`${group.command}\` / \`${row.target}\``);
      hotspotSections.push("| 符号 | 模块 | 样本数 | 占比 |");
      hotspotSections.push("|---|---|---:|---:|");
      for (const h of row.cpuHotspots) {
        hotspotSections.push(`| \`${h.symbol}\` | \`${h.library}\` | ${h.samples} | ${h.pct}% |`);
      }
      hotspotSections.push("");
    }
  }
  if (hotspotSections.length > 0) {
    lines.push("");
    lines.push("### 主进程 CPU 热点（`--profile`）");
    lines.push("");
    lines.push(...hotspotSections);
  }

  return lines.join("\n");
}

export async function runBenchmark(
  config: CliConfig,
  opts: { readonly programRoot: string; readonly repoRoot: string },
): Promise<{ readonly report: BenchmarkReport; readonly exitCode: number }> {
  if (!isExecutableFile(TIME_BIN)) {
    throw new Error(`找不到 ${TIME_BIN}，无法测量处理器时间与内存`);
  }

  const ownedWork = config.workDir === null;
  const workDir = ownedWork ? mkdtempSync(join(tmpdir(), "ssot-prog-bench-")) : config.workDir!;
  mkdirSync(workDir, { recursive: true });

  try {
    const loadBefore = currentLoad();
    const datasets = materializeDatasets(config, opts.programRoot, workDir);
    const targets = prepareTargets(config, workDir, opts.repoRoot);
    const groups: CommandGroupReport[] = [];

    for (const dataset of datasets) {
      for (const command of config.commands) {
        groups.push(await measureGroup(targets, dataset, command, config, workDir));
      }
    }

    const machine: MachineInfo = {
      platform: process.platform,
      arch: process.arch,
      translated: isRosetta(),
      processor: detectProcessor(),
      threads: availableParallelism(),
      memoryGB: Math.round(totalmem() / 2 ** 30),
      bun: process.versions.bun,
      loadBefore,
      loadAfter: currentLoad(),
    };

    const report: BenchmarkReport = {
      schemaVersion: 1,
      recordedAt: new Date().toISOString(),
      machine,
      cacheEnabled: config.keepCache,
      datasets: datasets.map((d) => ({
        id: d.id,
        source: d.source,
        precisifications: d.precisifications,
      })),
      targets: targets.map((t) => ({
        name: t.spec.name,
        resolved: t.resolved,
        ...(t.buildMs !== undefined ? { buildMs: t.buildMs } : {}),
        ...(t.binaryMB !== undefined ? { binaryMB: t.binaryMB } : {}),
      })),
      groups,
    };

    const hasFailure = groups.some((g) =>
      g.results.some((r) => r.kind === "failed" || r.maxLeakedProcesses > 0),
    );
    const hasMismatch = groups.some((g) => g.consistency.kind === "mismatch");
    return { report, exitCode: hasFailure || hasMismatch ? 1 : 0 };
  } finally {
    if (ownedWork) rmSync(workDir, { recursive: true, force: true });
  }
}
