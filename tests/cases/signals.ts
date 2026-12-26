import assert from "node:assert/strict";
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { runSync } from "../../cli/src/proc";
import { withTempDir } from "../../cli/src/tempdir";
import { isolationFromEnv } from "../artideck";
import { ssotCommand } from "../cli-exec";
import { fixtureGit, scratchRoot } from "../git-scratch";
import { follow, launch, run as runCommand } from "../process";
import { onShutdown } from "../shutdown";

const BASE = join(import.meta.dirname, "..", "base");
const EXAMPLE = join(import.meta.dirname, "..", "..", "skills", "ssot", "references", "example", "design");
const VDM_HELPER = /\/ssot-vdm-\S+ .*\bserver$/;
const SIGNALS = [["SIGINT", 130], ["SIGTERM", 143]] as const;
const OWN_VDM = { SSOT_VDM_SOCKET: "", SSOT_NO_CACHE: "1" } as const;

type ProcRow = { readonly pid: number; readonly ppid: number; readonly pgid: number; readonly zombie: boolean; readonly stopped: boolean; readonly sleeping: boolean; readonly cpuSeconds: number; readonly args: string };

function readingStagesWith(marker: string): readonly string[] {
  return readdirSync("/tmp").filter(name => name.startsWith("ssot-prec-") || name.startsWith("ssot-reading-") || name.startsWith("ssot-precisification-")).map(name => join("/tmp", name)).filter(dir => {
    try {
      return readFileSync(join(dir, "design", "structure", "model.c4"), "utf8").includes(marker);
    } catch (err) {
      if (err instanceof Error && "code" in err && (err.code === "ENOENT" || err.code === "ENOTDIR")) return false;
      throw err;
    }
  });
}

function siteStagesWith(marker: string): readonly string[] {
  return readdirSync("/tmp").filter(name => name.startsWith("ssot-site-")).map(name => join("/tmp", name)).filter(dir => {
    try {
      return readFileSync(join(dir, "behavior", "flow.qnt"), "utf8").includes(marker);
    } catch (err) {
      if (err instanceof Error && "code" in err && (err.code === "ENOENT" || err.code === "ENOTDIR")) return false;
      throw err;
    }
  });
}

let procSnap: { readonly at: number; readonly rows: readonly ProcRow[] } | null = null;
let procInflight: Promise<readonly ProcRow[]> | null = null;

async function processes(fresh = false): Promise<readonly ProcRow[]> {
  if (!fresh && procSnap !== null && performance.now() - procSnap.at < 25) return procSnap.rows;
  if (!fresh && procInflight !== null) return procInflight;
  const run = (async (): Promise<readonly ProcRow[]> => {
    const { code, stdout, stderr } = await runCommand(["ps", "-xww", "-o", "pid=,ppid=,pgid=,stat=,time=,args="]);
    assert.equal(code, 0, stderr);
    const rows = Array.from(stdout.matchAll(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(\S+)[ \t]*(.*)$/gm),
      ([, pid, ppid, pgid, stat, time = "", args = ""]) => ({ pid: Number(pid), ppid: Number(ppid), pgid: Number(pgid), zombie: stat?.startsWith("Z") ?? false, stopped: stat?.startsWith("T") ?? false, sleeping: /^[SI]/.test(stat ?? ""), cpuSeconds: time.split(":").reduce((total, part) => total * 60 + Number(part), 0), args }));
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

function signalIfAlive(pid: number, signal: "SIGKILL" | "SIGSTOP"): void {
  try { process.kill(pid, signal); }
  catch (err) { if (!(err instanceof Error && "code" in err && err.code === "ESRCH")) throw err; }
}

async function holdStopped(pids: readonly number[]): Promise<readonly ProcRow[]> {
  for (const pid of pids) signalIfAlive(pid, "SIGSTOP");
  return (await processes(true)).filter(p => p.stopped && pids.includes(p.pid));
}

async function stageOfPid(pid: number, args: string): Promise<string | undefined> {
  const fromArgs = args.match(/\/tmp\/ssot-check-[A-Za-z0-9]+/)?.[0];
  if (fromArgs) return fromArgs;
  const { code, stdout } = await runCommand(["lsof", "-nP", "-a", "-d", "cwd", "-Fn", "-p", String(pid)]);
  if (code !== 0) return undefined;
  return stdout.match(/\/tmp\/ssot-check-[A-Za-z0-9]+/)?.[0];
}

async function until(ready: () => boolean | Promise<boolean>, ms: number, failure: () => string, intervalMs = 35) {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    if (await ready()) return;
    await sleep(intervalMs);
  }
  assert.fail(failure());
}

function start(command: "serve" | "check" | "gen" | "status" | "eval" | "render", design: string, extra: readonly string[] = [], env?: Readonly<Record<string, string>>) {
  const isolation = command === "serve" ? isolationFromEnv() : {};
  const proc = launch(ssotCommand([command, design, ...extra]), { detached: true, env: { ...process.env, ...env, ...isolation } });
  const chunks: string[] = [];
  const drained = Promise.all([follow(proc.stdout, chunks), follow(proc.stderr, chunks)]);
  const output = () => chunks.join("");
  const groups = new Set<number>();
  const running = proc.running;
  async function children(fresh = false) {
    assert.ok(running(), `ssot ${command} exited before readiness:\n${output()}`);
    return (await processes(fresh)).filter(p => p.ppid === proc.pid);
  }
  async function descendants() {
    assert.ok(running(), `ssot ${command} exited before readiness:\n${output()}`);
    const all = await processes(true);
    const tree = new Set([proc.pid]);
    for (let grew = true; grew;) {
      grew = false;
      for (const p of all) {
        if (!tree.has(p.pid) && tree.has(p.ppid)) {
          tree.add(p.pid);
          grew = true;
        }
      }
    }
    tree.delete(proc.pid);
    return all.filter(p => tree.has(p.pid) && !p.zombie);
  }
  function trackSiteStages(stages: Set<string>, label: string, marker: string, earlier: ReadonlySet<string>) {
    return until(async () => {
      const quint = (await children()).filter(p => p.args.includes("quint"));
      for (const child of quint) groups.add(child.pid);
      for (const stage of siteStagesWith(marker)) if (!earlier.has(stage)) stages.add(stage);
      return quint.some(p => p.cpuSeconds >= 0.5) && stages.size > 0;
    }, 180_000, () => `No quint process computing with a site stage holding ${marker} during ${label}:\n${output()}`, 45);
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
    assert.equal(proc.exitCode(), expected, `ssot ${command} ${cause}: expected exit ${expected}, got ${proc.exitCode()}\n${output()}`);
  }
  async function interrupt(signal: "SIGINT" | "SIGTERM", expected: number) {
    send(signal);
    await settle(expected, signal);
  }
  const SHUTDOWN_MS = 8_000;
  const unregister = onShutdown(async (signal) => {
    if (running()) proc.kill(signal);
    await Promise.race([proc.exited, sleep(SHUTDOWN_MS)]);
    await stop();
  });
  async function stop(stage?: string) {
    unregister();
    if (running()) {
      for (const child of await children()) groups.add(child.pgid);
      proc.kill("SIGKILL");
    }
    await proc.exited;
    for (const p of await remaining(stage)) signalIfAlive(p.pid, "SIGKILL");
    await drained;
  }
  return { children, descendants, groups, interrupt, output, running, remaining, send, settle, stop, trackSiteStages };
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

function addManyFunctions(design: string, count: number): void {
  const ledger = join(design, "contract", "checkout.ledger.vdmsl");
  const functions = Array.from({ length: count }, (_, i) => `  pad${i} : nat -> nat\n  pad${i}(n) == n + ${i};\n`).join("");
  writeFileSync(ledger, readFileSync(ledger, "utf8").replace("\nend checkout_ledger", `\nfunctions\n${functions}\nend checkout_ledger`));
}

async function allClean<T>(promises: readonly Promise<T>[]): Promise<void> {
  const settled = await Promise.allSettled(promises);
  for (const s of settled) {
    if (s.status === "rejected") throw s.reason;
  }
}

export async function verifyServeSignals(): Promise<number> {
  const runCase = (window: "initial" | "rebuild", signal: "SIGINT" | "SIGTERM"): Promise<void> => withTempDir(join(scratchRoot(), "ssot-serve-signal-"), async (root) => {
    const tag = `${window}${signal}`;
    const marker = `witnessSlow${tag}`;
    const earlier = new Set(siteStagesWith(marker));
    const init = await fixtureGit(root, ["init", "-q"]);
    assert.equal(init.code, 0, init.stderr);
    const design = join(root, "design");
    cpSync(BASE, design, { recursive: true });
    if (window === "initial") addSlowWitness(design, 80_000, tag, 5000);
    const server = start("serve", design);
    const stages = new Set<string>();
    try {
      if (window === "rebuild") {
        await until(() => {
          assert.ok(server.running(), server.output());
          return server.output().includes("redrawn:");
        }, 180_000, () => `No initial redraw:\n${server.output()}`, 10);
        addSlowWitness(design, 80_000, tag, 5000);
        appendFileSync(join(design, "behavior", "flow.qnt"), "\n// touched\n");
      }
      await server.trackSiteStages(stages, `${window} build`, marker, earlier);
      assert.deepEqual([...stages].filter(stage => !existsSync(stage)), [], `Site stage vanished before ${signal} arrived`);
      await server.interrupt(signal, 0);
      let left: Awaited<ReturnType<typeof server.remaining>> = [];
      await until(async () => {
        left = await server.remaining();
        return left.length === 0;
      }, 3_000, () => `ssot serve ${signal} during ${window} build: quint groups still live: ${JSON.stringify(left)}`);
      assert.deepEqual([...stages].filter(stage => existsSync(stage)), [], `ssot serve ${signal} during ${window} build left site stage directories`);
      if (window === "initial") assert.ok(!server.output().includes("redrawn:"), `ssot serve redrew before ${signal} arrived:\n${server.output()}`);
    } finally {
      await server.stop();
      for (const stage of stages) await rm(stage, { recursive: true, force: true });
    }
    return { kind: "discard", value: undefined };
  });
  await allClean([
    runCase("rebuild", "SIGINT"),
    runCase("rebuild", "SIGTERM"),
    runCase("initial", "SIGINT"),
    runCase("initial", "SIGTERM"),
  ]);
  return 14;
}

export async function verifyCheckInterrupt(): Promise<number> {
  await allClean(SIGNALS.map(([signal, expected]) => withTempDir(join(scratchRoot(), "ssot-interrupt-"), async (root) => {
    const design = join(root, "design");
    cpSync(BASE, design, { recursive: true });
    const check = start("check", design, ["--samples", "50000"]);
    let stage: string | undefined;
    try {
      await until(async () => {
        const quint = (await check.children()).filter(p => p.args.includes("quint")).map(p => p.pid);
        if (quint.length === 0) return false;
        for (const pid of quint) check.groups.add(pid);
        const held = await holdStopped(quint);
        for (const child of held) stage ??= await stageOfPid(child.pid, child.args);
        return held.length > 0 && stage !== undefined;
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
  await allClean((["gen", "check", "status", "eval"] as const).flatMap((command) => SIGNALS.map(([signal, expected]) => withTempDir(join(scratchRoot(), "ssot-vdm-reap-"), async (root) => {
    const design = join(root, "design");
    cpSync(EXAMPLE, design, { recursive: true });
    addManyFunctions(design, 2000);
    const run = start(command, design, command === "eval" ? ["checkout_ledger", "1"] : [], OWN_VDM);
    let helper: ProcRow | undefined;
    try {
      await until(async () => {
        helper = (await run.descendants()).find(p => VDM_HELPER.test(p.args));
        if (helper === undefined) return false;
        run.groups.add(helper.pgid);
        return (await holdStopped([helper.pid])).length > 0;
      }, 120_000, () => `No VDM helper process under ssot ${command}:\n${run.output()}`);
      assert.ok(helper);
      const { pid, pgid } = helper;
      await run.interrupt(signal, expected);
      await until(async () => !(await processes(true)).some(p => !p.zombie && p.pid === pid), 3_000,
        () => `ssot ${command} ${signal} left VDM helper ${pid} running`);
      await until(async () => !(await processes(true)).some(p => !p.zombie && p.pgid === pgid), 3_000,
        () => `ssot ${command} ${signal} left processes in VDM helper group ${pgid}`);
    } finally { await run.stop(); }
    return { kind: "discard", value: undefined };
  }))));
  await allClean(SIGNALS.map(([signal, expected]) => withTempDir(join(scratchRoot(), "ssot-render-interrupt-"), async (root) => {
    const design = join(root, "design");
    cpSync(BASE, design, { recursive: true });
    const marker = `RenderMarker${signal}${process.pid}`;
    const model = join(design, "structure", "model.c4"), base = readFileSync(model, "utf8"), out = join(root, "png");
    const earlier = new Set(readingStagesWith(marker));
    writeFileSync(join(design, "structure", "model@marked.c4"), base.replace("description '下单与记账'", `description '下单与记账 ${marker}'`));
    writeFileSync(join(design, "structure", "model@plain.c4"), base);
    mkdirSync(out);
    const fifo = runSync(["mkfifo", join(out, "deployed.png")]);
    assert.equal(fifo.code, 0, fifo.stderr.toString());
    const render = start("render", design, ["--precisification", "marked", "--out", out], { SSOT_NO_CACHE: "1" });
    const stages = new Set<string>();
    const listed = (): readonly string[] => [...render.output().matchAll(/^(.+\.png)\t\S+\t\d+$/gm)].map((m) => m[1]!);
    try {
      await until(() => {
        assert.ok(render.running(), `ssot render exited before readiness:\n${render.output()}`);
        for (const stage of readingStagesWith(marker)) if (!earlier.has(stage)) stages.add(stage);
        return stages.size > 0 && listed().length === 2;
      }, 120_000, () => `ssot render did not list two PNGs from a reading stage and stay on the third:\n${render.output()}`);
      assert.deepEqual([...stages].filter(stage => !existsSync(stage)), [], `Reading stage vanished before ${signal} arrived`);
      await render.interrupt(signal, expected);
      assert.deepEqual([...stages].filter(stage => existsSync(stage)), [], `ssot render ${signal} left reading stage directories`);
      assert.deepEqual(listed().filter(png => !existsSync(png)), [], `ssot render ${signal} removed PNGs it had listed`);
    } finally {
      await render.stop();
      for (const stage of stages) await rm(stage, { recursive: true, force: true });
    }
    return { kind: "discard", value: undefined };
  })));
  return 36;
}

export async function verifyZombieGroupInterrupt(): Promise<number> {
  return withTempDir(join(scratchRoot(), "ssot-zombie-"), async (root) => {
    const design = join(root, "design");
    cpSync(BASE, design, { recursive: true });
    addSlowWitness(design, 800, "zombie", 500);
    const check = start("check", design, ["--samples", "2", "--steps", "6"]);
    let stage: string | undefined;
    try {
      let stopped = false;
      let quint: readonly ProcRow[] = [];
      await until(async () => {
        quint = (await check.children(true)).filter(p => p.args.includes("quint") || check.groups.has(p.pgid));
        const live = quint.filter(p => !p.zombie);
        if (!stopped) {
          if (live.length === 0) return false;
          check.send("SIGSTOP");
          stopped = true;
          return false;
        }
        for (const child of live) {
          check.groups.add(child.pid);
          stage ??= await stageOfPid(child.pid, child.args);
        }
        if (stage !== undefined && quint.some(p => p.zombie)) return true;
        if (live.every(p => p.sleeping)) {
          check.send("SIGCONT");
          stopped = false;
        }
        return false;
      }, 120_000, () => `No quint group held only zombies while ssot check was stopped: ${JSON.stringify(quint)}\n${check.output()}`);
      check.send("SIGINT");
      check.send("SIGCONT");
      await check.settle(130, "SIGINT while a quint group held only zombies");
      let left: Awaited<ReturnType<typeof check.remaining>> = [];
      await until(async () => {
        left = await check.remaining(stage);
        return left.length === 0;
      }, 3_000, () => `Processes remain in quint groups ${[...check.groups]} or using ${stage}: ${JSON.stringify(left)}`);
      assert.ok(stage !== undefined && !existsSync(stage), `Check interrupted with a zombie quint group left stage directory ${stage}`);
    } finally {
      await check.stop(stage);
      if (stage) await rm(stage, { recursive: true, force: true });
    }
    return { kind: "discard", value: 3 };
  });
}
