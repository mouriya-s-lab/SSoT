import assert from "node:assert/strict";
import { appendFileSync, cpSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { withTempDir } from "../../scripts/src/tempdir";
import { onShutdown } from "../shutdown";

const BASE = join(import.meta.dir, "..", "base");
const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

type ProcRow = { readonly pid: number; readonly ppid: number; readonly pgid: number; readonly zombie: boolean; readonly args: string };
let procSnap: { readonly at: number; readonly rows: readonly ProcRow[] } | null = null;
let procInflight: Promise<readonly ProcRow[]> | null = null;

async function processes(fresh = false): Promise<readonly ProcRow[]> {
  if (!fresh && procSnap !== null && performance.now() - procSnap.at < 25) return procSnap.rows;
  if (!fresh && procInflight !== null) return procInflight;
  const run = (async (): Promise<readonly ProcRow[]> => {
    const proc = Bun.spawn(["ps", "-xww", "-o", "pid=,ppid=,pgid=,stat=,args="], { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
    const [stdout, stderr, exitCode] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
    assert.equal(exitCode, 0, stderr);
    const rows = Array.from(stdout.matchAll(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)[ \t]*(.*)$/gm),
      ([, pid, ppid, pgid, stat, args = ""]) => ({ pid: Number(pid), ppid: Number(ppid), pgid: Number(pgid), zombie: stat?.startsWith("Z") ?? false, args }));
    procSnap = { at: performance.now(), rows };
    return rows;
  })();
  if (!fresh) procInflight = run;
  try {
    return await run;
  } finally {
    if (procInflight === run) procInflight = null;
  }
}

async function stageOfPid(pid: number, args: string): Promise<string | undefined> {
  const fromArgs = args.match(/\/tmp\/ssot-check-[A-Za-z0-9]+/)?.[0];
  if (fromArgs) return fromArgs;
  const proc = Bun.spawn(["lsof", "-nP", "-a", "-d", "cwd", "-Fn", "-p", String(pid)], { stdout: "pipe", stderr: "ignore", stdin: "ignore" });
  const [stdout, exitCode] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
  if (exitCode !== 0) return undefined;
  return stdout.match(/\/tmp\/ssot-check-[A-Za-z0-9]+/)?.[0];
}

async function until(ready: () => boolean | Promise<boolean>, ms: number, failure: () => string, intervalMs = 35) {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    if (await ready()) return;
    await Bun.sleep(intervalMs);
  }
  assert.fail(failure());
}

function start(command: "serve" | "check", design: string, extra: readonly string[] = []) {
  const proc = Bun.spawn(["bun", SSOT, command, design, ...extra], { detached: true, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  const chunks: string[] = [];
  async function collect(stream: ReadableStream<Uint8Array>) {
    const decoder = new TextDecoder();
    for await (const chunk of stream) chunks.push(decoder.decode(chunk, { stream: true }));
    chunks.push(decoder.decode());
  }
  const drained = Promise.all([collect(proc.stdout), collect(proc.stderr)]);
  const output = () => chunks.join("");
  const groups = new Set<number>();
  const running = () => proc.exitCode === null && proc.signalCode === null;
  async function children(fresh = false) {
    assert.ok(running(), `ssot ${command} exited before readiness:\n${output()}`);
    return (await processes(fresh)).filter(p => p.ppid === proc.pid);
  }
  async function remaining(stage?: string) {
    return (await processes(true)).filter(p => !p.zombie && (groups.has(p.pgid) || (stage !== undefined && p.args.includes(stage))));
  }
  function send(signal: "SIGINT" | "SIGTERM" | "SIGSTOP" | "SIGCONT") {
    proc.kill(signal);
  }
  async function settle(expected: number, cause: string) {
    await until(() => !running(), 10_000, () => `ssot ${command} did not exit after ${cause}:\n${output()}`, 10);
    await proc.exited;
    assert.equal(proc.exitCode, expected, `ssot ${command} ${cause}: expected exit ${expected}, got ${proc.exitCode}\n${output()}`);
  }
  async function interrupt(signal: "SIGINT" | "SIGTERM", expected: number) {
    send(signal);
    await settle(expected, signal);
  }
  const SHUTDOWN_MS = 8_000;
  const unregister = onShutdown(async (signal) => {
    if (running()) proc.kill(signal);
    await Promise.race([proc.exited, Bun.sleep(SHUTDOWN_MS)]);
    await stop();
  });
  async function stop(stage?: string) {
    unregister();
    if (running()) {
      for (const child of await children()) groups.add(child.pgid);
      proc.kill("SIGKILL");
    }
    await proc.exited;
    for (const p of await remaining(stage)) {
      try { process.kill(p.pid, "SIGKILL"); }
      catch (err) { if (!(err instanceof Error && "code" in err && err.code === "ESRCH")) throw err; }
    }
    await drained;
  }
  return { children, groups, interrupt, output, running, remaining, send, settle, stop };
}

function addSlowWitness(design: string, work: number, tag: string, inner = 0): void {
  const flow = join(design, "behavior", "flow.qnt");
  const text = readFileSync(flow, "utf8");
  const idx = text.lastIndexOf("}");
  assert.ok(idx >= 0, "flow.qnt missing closing brace");
  const expr = inner > 0
    ? `range(0, ${work}).foldl(0, (a, x) => range(0, ${inner}).foldl(a, (b, y) => b + x + y))`
    : `range(0, ${work}).foldl(0, (a, x) => a + x)`;
  writeFileSync(flow, `${text.slice(0, idx)}\n  val witnessSlow${tag} = ${expr} < placed.size() - 1000000\n}\n`);
}

async function allClean<T>(promises: readonly Promise<T>[]): Promise<void> {
  const settled = await Promise.allSettled(promises);
  for (const s of settled) {
    if (s.status === "rejected") throw s.reason;
  }
}

export async function verifyServeSignals(): Promise<number> {
  const runCase = (window: "initial" | "rebuild", signal: "SIGINT" | "SIGTERM"): Promise<void> => withTempDir("/tmp/ssot-serve-signal-", async (root) => {
    const tag = "Signal";
    const gitProc = Bun.spawn(["git", "init", "-q", root], { env: GIT_ENV, stdout: "pipe", stderr: "pipe", stdin: "ignore" });
    const [gitErr, gitCode] = await Promise.all([new Response(gitProc.stderr).text(), gitProc.exited]);
    assert.equal(gitCode, 0, gitErr);
    const design = join(root, "design");
    cpSync(BASE, design, { recursive: true });
    if (window === "initial") addSlowWitness(design, 800, tag, 500);
    const server = start("serve", design);
    try {
      if (window === "rebuild") {
        await until(() => {
          assert.ok(server.running(), server.output());
          return server.output().includes("已重画：");
        }, 180_000, () => `No initial redraw:\n${server.output()}`, 10);
        addSlowWitness(design, 800, tag, 500);
        appendFileSync(join(design, "behavior", "flow.qnt"), "\n// touched\n");
      }
      await until(async () => {
        const quint = (await server.children()).filter(p => p.args.includes("quint"));
        for (const child of quint) server.groups.add(child.pgid);
        return quint.length > 0;
      }, 180_000, () => `No quint process during ${window} build:\n${server.output()}`, 45);
      await server.interrupt(signal, 0);
      assert.deepEqual(await server.remaining(), [], `ssot serve ${signal} during ${window} build: quint groups still live`);
      if (window === "initial") assert.ok(!server.output().includes("已重画："), `ssot serve redrew before ${signal} arrived:\n${server.output()}`);
    } finally { await server.stop(); }
    return { kind: "discard", value: undefined };
  });
  await allClean([
    runCase("rebuild", "SIGINT"),
    runCase("rebuild", "SIGTERM"),
    runCase("initial", "SIGINT"),
    runCase("initial", "SIGTERM"),
  ]);
  return 10;
}

export async function verifyCheckInterrupt(): Promise<number> {
  await allClean(([["SIGINT", 130], ["SIGTERM", 143]] as const).map(([signal, expected]) => withTempDir("/tmp/ssot-interrupt-", async (root) => {
    const design = join(root, "design");
    cpSync(BASE, design, { recursive: true });
    const check = start("check", design, ["--samples", "50000"]);
    let stage: string | undefined;
    try {
      await until(async () => {
        const quint = (await check.children()).filter(p => p.args.includes("quint"));
        if (quint.length === 0) return false;
        for (const child of quint) {
          check.groups.add(child.pgid);
          stage ??= await stageOfPid(child.pid, child.args);
        }
        return stage !== undefined;
      }, 120_000, () => `No running simulation:\n${check.output()}`, 35);
      assert.ok(stage && existsSync(stage), `Missing simulation stage: ${stage}`);
      await check.interrupt(signal, expected);
      let left: Awaited<ReturnType<typeof check.remaining>> = [];
      await until(async () => {
        left = await check.remaining(stage);
        return left.length === 0;
      }, 3_000, () => `Processes remain in quint groups ${[...check.groups]} or using ${stage}: ${JSON.stringify(left)}`);
      assert.ok(!existsSync(stage), `Check interrupted by ${signal} left stage directory ${stage}`);
    } finally {
      await check.stop(stage);
      if (stage) await rm(stage, { recursive: true, force: true });
    }
    return { kind: "discard", value: undefined };
  })));
  return 6;
}

export async function verifyZombieGroupInterrupt(): Promise<number> {
  return withTempDir("/tmp/ssot-zombie-", async (root) => {
    const design = join(root, "design");
    cpSync(BASE, design, { recursive: true });
    addSlowWitness(design, 300, "zombie", 200);
    const check = start("check", design, ["--samples", "2", "--steps", "6"]);
    let stage: string | undefined;
    try {
      await until(async () => {
        const quint = (await check.children()).filter(p => p.args.includes("quint"));
        for (const child of quint) {
          check.groups.add(child.pgid);
          stage ??= await stageOfPid(child.pid, child.args);
        }
        return quint.length > 0;
      }, 120_000, () => `No quint process:\n${check.output()}`);
      check.send("SIGSTOP");
      for (const child of await check.children(true)) {
        if (child.args.includes("quint") || child.zombie) check.groups.add(child.pgid);
      }
      let lastMembers: Awaited<ReturnType<typeof processes>> = [];
      await until(async () => {
        const members = (await processes()).filter(p => check.groups.has(p.pgid));
        lastMembers = members;
        return [...check.groups].some(group => {
          const own = members.filter(p => p.pgid === group);
          return own.length > 0 && own.every(p => p.zombie);
        });
      }, 120_000, () => `No quint group held only zombies while ssot check was stopped: ${JSON.stringify(lastMembers)}`);
      check.send("SIGINT");
      check.send("SIGCONT");
      await check.settle(130, "SIGINT while a quint group held only zombies");
      let left: Awaited<ReturnType<typeof check.remaining>> = [];
      await until(async () => {
        left = await check.remaining(stage);
        return left.length === 0;
      }, 3_000, () => `Processes remain in quint groups ${[...check.groups]} or using ${stage}: ${JSON.stringify(left)}`);
      assert.ok(stage === undefined || !existsSync(stage), `Check interrupted with a zombie quint group left stage directory ${stage}`);
    } finally {
      await check.stop(stage);
      if (stage) await rm(stage, { recursive: true, force: true });
    }
    return { kind: "discard", value: 3 };
  });
}
