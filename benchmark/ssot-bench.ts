import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { accessSync, constants, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { availableParallelism, cpus, loadavg, tmpdir, totalmem } from "node:os";
import { basename, delimiter, join, resolve } from "node:path";
import { parseArgs } from "node:util";

const SSOT = "https://github.com/mouriya-s-lab/SSoT.git";
const DESIGN = "https://github.com/oh-my-omp/omp-config.git";
const TIME = "/usr/bin/time";
const OUTPUT_LIMIT = 2 ** 30;
const HELP = `ssot-bench：测量 ssot render 冷渲染一套设计的用时

用法：ssot-bench [选项]

  --version <名称=提交[:次数]>  要测的 SSoT 版本，可写多次；提交可以是分支、标签或哈希（缺省 current=main）
  --rounds <次数>               每个版本计入结果的次数（缺省 20）；不单独写次数的版本先热身 1 次
  --design <目录>               要画的设计目录，须在 git 仓库里（缺省取 omp-config 仓库的 design/）
  --design-ref <提交>           缺省设计取自 omp-config 的哪个提交（缺省 main）
  --work <目录>                 存放源码、安装与图片的目录（缺省新建临时目录，结束后删除）
  --json                        只输出 JSON，不输出表格
  --help                        显示本说明

设了环境变量 SSOT_PROGRAM 时，只测它指的那个可执行文件：不取 SSoT 源码，结果以文件名命名，
不能再写 --version。

各版本按真实的 ssot setup 分别装进独立的 HOME，关闭缓存，交替运行。
进度写到标准错误，结果写到标准输出。任何一个版本没有画完全部图时以 1 退出。
处理器时间与内存由 /usr/bin/time 测得。

Docker：
  docker build -t ssot-bench benchmark
  docker run --rm ssot-bench --version before=854e1a1:1 --version current=main`;

type Source = { readonly kind: "commit"; readonly ref: string } | { readonly kind: "program"; readonly path: string };
interface Version { readonly name: string; readonly source: Source; readonly rounds: number; readonly warm: number }
interface Finished { readonly code: number | null; readonly stdout: string; readonly stderr: string }
interface Run { readonly wall: number; readonly cpu: number; readonly memory: number }
interface Picture { readonly name: string; readonly width: number; readonly height: number; readonly bytes: number; readonly sha256: string }
interface Spread { readonly best: number; readonly median: number; readonly p90: number }
type Measured =
  | { readonly kind: "measured"; readonly commit: string; readonly rounds: number; readonly wallMs: Spread; readonly cpuMs: number; readonly memoryMB: number; readonly pictures: readonly Picture[] }
  | { readonly kind: "failed"; readonly commit: string; readonly reason: string };
type Attempt = { readonly kind: "ran"; readonly run: Run } | { readonly kind: "failed"; readonly reason: string };

class Usage extends Error {}

const say = (line: string): void => console.error(line);

function count(text: string, option: string): number {
  if (!/^[1-9]\d*$/.test(text)) throw new Usage(`${option} 要写正整数，收到 ${text}`);
  return Number(text);
}

function version(text: string, rounds: number): Version {
  const found = /^([A-Za-z0-9._-]+)=([^:]+)(?::(.+))?$/.exec(text);
  if (found === null) throw new Usage(`--version 要写成 名称=提交[:次数]，收到 ${text}`);
  const [, name = "", ref = "", own] = found;
  const source: Source = { kind: "commit", ref };
  return own === undefined ? { name, source, rounds, warm: 1 } : { name, source, rounds: count(own, "--version 的次数"), warm: 0 };
}

function executable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

function chosen(written: readonly string[] | undefined, rounds: number): readonly Version[] {
  const program = process.env.SSOT_PROGRAM ?? "";
  if (program === "") return (written ?? ["current=main"]).map((text) => version(text, rounds));
  if (written !== undefined) throw new Usage("SSOT_PROGRAM 已指定要测的程序，不能再写 --version");
  const path = resolve(program);
  if (!executable(path)) throw new Usage(`SSOT_PROGRAM 指的不是可执行文件：${path}`);
  return [{ name: basename(path), source: { kind: "program", path }, rounds, warm: 1 }];
}

function ran(command: readonly string[], env: Readonly<Record<string, string | undefined>> = process.env): Finished {
  const run = spawnSync(command[0]!, command.slice(1), { env: { ...env }, encoding: "utf8", maxBuffer: OUTPUT_LIMIT, stdio: ["ignore", "pipe", "pipe"] });
  if (run.error !== undefined) throw run.error;
  return { code: run.status, stdout: run.stdout, stderr: run.stderr };
}

function usage(report: string): Omit<Run, "wall"> {
  const found = process.platform === "darwin"
    ? /([\d.,]+) user\s+([\d.,]+) sys[\s\S]*?(\d+)\s+maximum resident set size/.exec(report)
    : /^([\d.,]+) ([\d.,]+) (\d+)$/m.exec(report);
  if (found === null) throw new Error(`看不懂 ${TIME} 的输出：${report.trim()}`);
  const seconds = (text: string): number => Number(text.replace(",", "."));
  const [, user = "", system = "", resident = ""] = found;
  return { cpu: (seconds(user) + seconds(system)) * 1000, memory: Number(resident) * (process.platform === "darwin" ? 1 : 1024) };
}

function git(...args: string[]): string {
  const run = ran(["git", ...args]);
  if (run.code !== 0) throw new Error(`git ${args.join(" ")} 失败：${run.stderr.trim()}`);
  return run.stdout.trim();
}

function fetched(url: string, ref: string, to: string): string {
  if (!existsSync(to)) git("clone", "--quiet", url, to);
  const known = ran(["git", "-C", to, "rev-parse", "--verify", "--quiet", `origin/${ref}^{commit}`]);
  git("-C", to, "checkout", "--quiet", "--detach", known.code === 0 ? `origin/${ref}` : ref);
  return git("-C", to, "rev-parse", "HEAD");
}

function processor(): string {
  const named = cpus()[0]?.model;
  if (named !== undefined && named !== "unknown") return named;
  const lscpu = (process.env.PATH ?? "").split(delimiter).map((dir) => join(dir, "lscpu")).find(executable);
  const listed = lscpu === undefined ? "" : ran([lscpu], { ...process.env, LC_ALL: "C" }).stdout;
  return /^\s*Model name:\s*(.+)$/m.exec(listed)?.[1] ?? "未知";
}

function translated(): boolean {
  if (process.platform !== "darwin") return false;
  return ran(["sysctl", "-in", "sysctl.proc_translated"]).stdout.trim() === "1";
}

const load = (): readonly number[] => loadavg().map((value) => Number(value.toFixed(2)));

function spread(values: readonly number[]): Spread {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (share: number): number => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))]!);
  return { best: at(0), median: at(0.5), p90: at(0.9) };
}

async function pictures(dir: string): Promise<readonly Picture[]> {
  return Promise.all(readdirSync(dir).filter((name) => name.endsWith(".png")).sort().map(async (name) => {
    const bytes = await readFile(join(dir, name));
    return { name, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
  }));
}

class Bench {
  readonly commits = new Map<string, string>();
  private readonly launchers = new Map<string, readonly string[]>();
  constructor(private readonly work: string, private readonly design: string) {}

  private command(name: string, ...args: string[]): string[] {
    return [...this.launchers.get(name)!, ...args];
  }

  private env(name: string): Record<string, string | undefined> {
    const { BUN_OPTIONS: _options, XDG_DATA_HOME: _data, ...env } = process.env, home = join(this.work, "home", name);
    return { ...env, HOME: home, SSOT_NO_CACHE: "1", PATH: `${join(home, ".local", "bin")}:${env.PATH ?? ""}` };
  }

  out(name: string): string { return join(this.work, "out", name); }

  private obtain(name: string, source: Source): string {
    switch (source.kind) {
      case "commit": {
        const checkout = join(this.work, "src", name), commit = fetched(SSOT, source.ref, checkout);
        this.commits.set(name, commit);
        this.launchers.set(name, [process.execPath, join(checkout, "skills", "ssot", "scripts", "ssot.ts")]);
        return commit.slice(0, 7);
      }
      case "program":
        this.launchers.set(name, [source.path]);
        return source.path;
    }
  }

  install({ name, source }: Version): string | null {
    const label = this.obtain(name, source);
    mkdirSync(join(this.work, "home", name), { recursive: true });
    const run = ran(this.command(name, "setup"), this.env(name));
    if (run.code !== 0) return `setup 以 ${run.code} 退出：${`${run.stdout}${run.stderr}`.trim().slice(-600)}`;
    say(`${name}：${label} 已安装`);
    return null;
  }

  render(name: string): Attempt {
    const out = this.out(name), report = join(this.work, "time.txt");
    rmSync(out, { recursive: true, force: true });
    const timed = [TIME, ...(process.platform === "darwin" ? ["-l"] : ["-f", "%U %S %M"]), "-o", report];
    const began = performance.now();
    const run = ran([...timed, ...this.command(name, "render", this.design, "--out", out)], this.env(name));
    const wall = performance.now() - began;
    if (run.code !== 0) {
      const own = run.stderr.replace(/^time: .*\n?/gm, ""), ended = own === run.stderr ? `以 ${run.code} 退出` : "被信号终止";
      return { kind: "failed", reason: `render ${ended}：${own.trim().slice(-600)}` };
    }
    return { kind: "ran", run: { wall, ...usage(readFileSync(report, "utf8")) } };
  }
}

async function measure(bench: Bench, versions: readonly Version[]): Promise<Record<string, Measured>> {
  const runs = new Map<string, Run[]>(versions.map(({ name }) => [name, []])), failed = new Map<string, string>();
  for (const one of versions) {
    const reason = bench.install(one);
    if (reason !== null) failed.set(one.name, reason);
  }
  const most = Math.max(...versions.map(({ rounds, warm }) => rounds + warm));
  for (let n = 0; n < most; n++) for (const { name, rounds, warm } of versions) {
    if (n >= rounds + warm || failed.has(name)) continue;
    const attempt = bench.render(name);
    if (attempt.kind === "failed") { failed.set(name, attempt.reason); continue; }
    say(`${name}：第 ${n + 1}/${rounds + warm} 次${n < warm ? "（热身）" : ""} ${attempt.run.wall.toFixed(0)} ms`);
    if (n >= warm) runs.get(name)!.push(attempt.run);
  }
  return Object.fromEntries(await Promise.all(versions.map(async ({ name }): Promise<[string, Measured]> => {
    const commit = bench.commits.get(name) ?? "", reason = failed.get(name), own = runs.get(name)!;
    if (reason !== undefined) return [name, { kind: "failed", commit, reason }];
    return [name, {
      kind: "measured", commit, rounds: own.length, wallMs: spread(own.map((run) => run.wall)), cpuMs: spread(own.map((run) => run.cpu)).median,
      memoryMB: Math.round(spread(own.map((run) => run.memory)).median / 2 ** 20), pictures: await pictures(bench.out(name)),
    }];
  })));
}

async function main(argv: readonly string[]): Promise<number> {
  const { values } = parseArgs({
    args: [...argv], strict: true,
    options: {
      version: { type: "string", multiple: true }, rounds: { type: "string" }, design: { type: "string" }, "design-ref": { type: "string" },
      work: { type: "string" }, json: { type: "boolean" }, help: { type: "boolean" },
    },
  });
  if (values.help === true) { console.log(HELP); return 0; }
  const rounds = count(values.rounds ?? "20", "--rounds"), versions = chosen(values.version, rounds);
  if (new Set(versions.map(({ name }) => name)).size !== versions.length) throw new Usage("--version 的名称不能重复");
  if (values.design !== undefined && !existsSync(values.design)) throw new Usage(`--design 指的目录不存在：${values.design}`);
  if (!executable(TIME)) throw new Error(`找不到 ${TIME}，无法测量处理器时间与内存；请先安装 time`);

  const own = values.work === undefined, work = own ? mkdtempSync(join(tmpdir(), "ssot-bench-")) : resolve(values.work!);
  try {
    const checkout = join(work, "design");
    const designCommit = values.design === undefined ? fetched(DESIGN, values["design-ref"] ?? "main", checkout) : null;
    const before = load(), results = await measure(new Bench(work, values.design === undefined ? join(checkout, "design") : resolve(values.design)), versions);
    const machine = { platform: process.platform, arch: process.arch, translated: translated(), processor: processor(), threads: availableParallelism(), memoryGB: Math.round(totalmem() / 2 ** 30), bun: process.versions.bun, loadBefore: before, loadAfter: load() };
    if (values.json === true) {
      console.log(JSON.stringify({ machine, design: designCommit ?? resolve(values.design!), results }, null, 2));
    } else {
      console.log(`${machine.platform} ${machine.arch}${machine.translated ? "（转译）" : ""}，${machine.processor}，${machine.threads} 线程，测前负载 ${before[0]}\n`);
      console.log("| 版本 | 提交 | 次数 | 最快 | 中位 | 90% 以内 | 处理器时间 | 内存 | 图 |\n|---|---|---|---|---|---|---|---|---|");
      for (const [name, one] of Object.entries(results)) {
        console.log(one.kind === "failed" ? `| ${name} | ${one.commit.slice(0, 7)} | 失败 | | | | | | |`
          : `| ${name} | ${one.commit.slice(0, 7)} | ${one.rounds} | ${one.wallMs.best} ms | ${one.wallMs.median} ms | ${one.wallMs.p90} ms | ${one.cpuMs} ms | ${one.memoryMB} MB | ${one.pictures.length} |`);
      }
    }
    for (const [name, one] of Object.entries(results)) if (one.kind === "failed") say(`${name} 失败：${one.reason}`);
    return Object.values(results).some((one) => one.kind === "failed") ? 1 : 0;
  } finally {
    if (own) rmSync(work, { recursive: true, force: true });
  }
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  const misused = error instanceof Usage || (error instanceof TypeError && "code" in error && String(error.code).startsWith("ERR_PARSE_ARGS"));
  say(misused ? `${error.message}\n\n${HELP}` : `测量中断：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = misused ? 2 : 1;
}
