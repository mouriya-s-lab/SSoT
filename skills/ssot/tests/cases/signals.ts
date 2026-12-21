import assert from "node:assert/strict";
import { appendFileSync, cpSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { withTempDir } from "../../scripts/src/tempdir";
import { isolationFromEnv } from "../artideck";
import { onShutdown } from "../shutdown";
import { scratchRoot } from "../git-scratch";

const BASE = join(import.meta.dir, "..", "base");
const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const EXAMPLE = join(import.meta.dir, "..", "..", "references", "example", "design");
const VDM_HELPER = / Vdm /;
const SIGNALS = [["SIGINT", 130], ["SIGTERM", 143]] as const;
const OWN_JVM = { SSOT_VDM_SOCKET: "", SSOT_NO_CACHE: "1" } as const;

type ProcRow = { readonly pid: number; readonly ppid: number; readonly pgid: number; readonly zombie: boolean; readonly args: string };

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

function addHeavyC4Variant(design: string, reading: string, marker: string): void {
  const base = readFileSync(join(design, "structure", "model.c4"), "utf8");
  const count = 48;
  const containers = Array.from({ length: count }, (_, i) => {
    const parts = Array.from({ length: 5 }, (__, j) => `      k${i}_${j} = component 'K${i}_${j}' { description 'Part ${j}' }`).join("\n");
    const rels = Array.from({ length: 4 }, (__, j) => `      k${i}_${j} -> shop.c${i}.k${i}_${j + 1} 'Step ${j}'`).join("\n");
    return `    c${i} = container 'C${i} ${marker}' {\n      description 'Service ${i}'\n      technology 'Service'\n${parts}\n${rels}\n    }`;
  }).join("\n");
  const views = Array.from({ length: count }, (_, i) => `  view c${i}View of shop.c${i} {\n    include *\n  }`).join("\n");
  const heavy = base
    .replace("    description '下单与记账'", `    description '下单与记账'\n${containers}`)
    .replace("views {", `views {\n${views}`);
  writeFileSync(join(design, "structure", `model@${reading}.c4`), heavy);
  writeFileSync(join(design, "structure", "model@plain.c4"), base);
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

function start(command: "serve" | "check" | "gen" | "status" | "eval" | "render", design: string, extra: readonly string[] = [], env?: Readonly<Record<string, string>>) {
  const isolation = command === "serve" ? isolationFromEnv() : {};
  const proc = Bun.spawn(["bun", SSOT, command, design, ...extra], { detached: true, stdin: "ignore", stdout: "pipe", stderr: "pipe", env: { ...process.env, ...env, ...isolation } });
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
      for (const child of quint) groups.add(child.pgid);
      for (const stage of siteStagesWith(marker)) if (!earlier.has(stage)) stages.add(stage);
      return quint.length > 0 && stages.size > 0;
    }, 180_000, () => `No quint process with a site stage holding ${marker} during ${label}:\n${output()}`, 45);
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
    const gitProc = Bun.spawn(["git", "init", "-q", root], { env: GIT_ENV, stdout: "pipe", stderr: "pipe", stdin: "ignore" });
    const [gitErr, gitCode] = await Promise.all([new Response(gitProc.stderr).text(), gitProc.exited]);
    assert.equal(gitCode, 0, gitErr);
    const design = join(root, "design");
    cpSync(BASE, design, { recursive: true });
    if (window === "initial") addSlowWitness(design, 800, tag, 500);
    const server = start("serve", design);
    const stages = new Set<string>();
    try {
      if (window === "rebuild") {
        await until(() => {
          assert.ok(server.running(), server.output());
          return server.output().includes("已重画：");
        }, 180_000, () => `No initial redraw:\n${server.output()}`, 10);
        addSlowWitness(design, 800, tag, 500);
        appendFileSync(join(design, "behavior", "flow.qnt"), "\n// touched\n");
      }
      await server.trackSiteStages(stages, `${window} build`, marker, earlier);
      assert.deepEqual([...stages].filter(stage => !existsSync(stage)), [], `Site stage vanished before ${signal} arrived`);
      await server.interrupt(signal, 0);
      assert.deepEqual(await server.remaining(), [], `ssot serve ${signal} during ${window} build: quint groups still live`);
      assert.deepEqual([...stages].filter(stage => existsSync(stage)), [], `ssot serve ${signal} during ${window} build left site stage directories`);
      if (window === "initial") assert.ok(!server.output().includes("已重画："), `ssot serve redrew before ${signal} arrived:\n${server.output()}`);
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
  await allClean((["gen", "check", "status", "eval"] as const).flatMap((command) => SIGNALS.map(([signal, expected]) => withTempDir(join(scratchRoot(), "ssot-java-reap-"), async (root) => {
    const design = join(root, "design");
    cpSync(EXAMPLE, design, { recursive: true });
    const run = start(command, design, command === "eval" ? ["checkout_ledger", "1"] : [], OWN_JVM);
    let helper: ProcRow | undefined;
    try {
      await until(async () => {
        helper = (await run.descendants()).find(p => VDM_HELPER.test(p.args));
        if (helper) run.groups.add(helper.pgid);
        return helper !== undefined;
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
    const marker = `RenderMarker${signal}`;
    const earlier = new Set(readingStagesWith(marker));
    addHeavyC4Variant(design, "slow", marker);
    const render = start("render", design, ["--precisification", "slow"], { SSOT_NO_CACHE: "1", SSOT_SHARE_BROWSER: "0", SSOT_BROWSER_WS: "" });
    const stages = new Set<string>();
    const browserPids = new Set<number>();
    try {
      await until(async () => {
        for (const stage of readingStagesWith(marker)) if (!earlier.has(stage)) stages.add(stage);
        for (const p of await render.descendants()) {
          if (/chromium|headless_shell|playwright/i.test(p.args)) browserPids.add(p.pid);
        }
        return stages.size > 0 && browserPids.size > 0;
      }, 120_000, () => `No reading stage or Playwright descendant during ssot render:\n${render.output()}`, 20);
      assert.deepEqual([...stages].filter(stage => !existsSync(stage)), [], `Reading stage vanished before ${signal} arrived`);
      await render.interrupt(signal, expected);
      await until(async () => !(await processes(true)).some(p => !p.zombie && browserPids.has(p.pid)), 5_000,
        () => `Playwright processes remain after ssot render ${signal}: ${[...browserPids]}`);
      assert.deepEqual([...stages].filter(stage => existsSync(stage)), [], `ssot render ${signal} left reading stage directories`);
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
