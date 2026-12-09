import assert from "node:assert/strict";
import { appendFileSync, cpSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";

const BASE = join(import.meta.dir, "..", "base");
const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");

function processes() {
  const ps = Bun.spawnSync(["ps", "-Aww", "-o", "pid=,ppid=,pgid=,stat=,args="]);
  assert.equal(ps.exitCode, 0, ps.stderr.toString());
  return Array.from(ps.stdout.toString().matchAll(/^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)[ \t]*(.*)$/gm),
    ([, pid, ppid, pgid, stat, args = ""]) => ({ pid: Number(pid), ppid: Number(ppid), pgid: Number(pgid), zombie: stat?.startsWith("Z"), args }));
}

async function until(ready: () => boolean, ms: number, failure: () => string) {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    if (ready()) return;
    await Bun.sleep(100);
  }
  assert.fail(failure());
}

function start(command: "serve" | "check", design: string) {
  const proc = Bun.spawn(["bun", SSOT, command, design], { detached: true, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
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
  function children() {
    assert.ok(running(), `ssot ${command} exited before readiness:\n${output()}`);
    return processes().filter(p => p.ppid === proc.pid);
  }
  function remaining(stage?: string) {
    return processes().filter(p => !p.zombie && (groups.has(p.pgid) || (stage !== undefined && p.args.includes(stage))));
  }
  function send(signal: "SIGINT" | "SIGTERM" | "SIGSTOP" | "SIGCONT") {
    proc.kill(signal);
  }
  async function settle(expected: number, cause: string) {
    await until(() => !running(), 10_000, () => `ssot ${command} did not exit after ${cause}:\n${output()}`);
    await proc.exited;
    assert.equal(proc.exitCode, expected, `ssot ${command} ${cause}: expected exit ${expected}, got ${proc.exitCode}\n${output()}`);
  }
  async function interrupt(signal: "SIGINT" | "SIGTERM", expected: number) {
    send(signal);
    await settle(expected, signal);
  }
  async function stop(stage?: string) {
    if (running()) {
      for (const child of children()) groups.add(child.pgid);
      proc.kill("SIGKILL");
    }
    await proc.exited;
    for (const p of remaining(stage)) {
      try { process.kill(p.pid, "SIGKILL"); }
      catch (err) { if (!(err instanceof Error && "code" in err && err.code === "ESRCH")) throw err; }
    }
    await drained;
  }
  return { children, groups, interrupt, output, running, remaining, send, settle, stop };
}

export async function verifyServeSignals(): Promise<number> {
  for (const window of ["initial", "rebuild"] as const) {
    for (const signal of ["SIGINT", "SIGTERM"] as const) {
      const root = mkdtempSync("/tmp/ssot-serve-signal-");
      try {
        const git = Bun.spawnSync(["git", "init", "-q", root]);
        assert.equal(git.exitCode, 0, git.stderr.toString());
        const design = join(root, "design");
        cpSync(BASE, design, { recursive: true });
        const server = start("serve", design);
        try {
          if (window === "rebuild") {
            await until(() => {
              assert.ok(server.running(), server.output());
              return server.output().includes("已重画：");
            }, 180_000, () => `No initial redraw:\n${server.output()}`);
            appendFileSync(join(design, "behavior", "flow.qnt"), "\n// touched\n");
          }
          await until(() => {
            const quint = server.children().filter(p => p.args.includes("quint"));
            for (const child of quint) server.groups.add(child.pgid);
            return quint.length > 0;
          }, 180_000, () => `No quint process during ${window} build:\n${server.output()}`);
          await server.interrupt(signal, 0);
          assert.deepEqual(server.remaining(), [], `ssot serve ${signal} during ${window} build: quint groups still live`);
          if (window === "initial") assert.ok(!server.output().includes("已重画："), `ssot serve redrew before ${signal} arrived:\n${server.output()}`);
        } finally { await server.stop(); }
      } finally { rmSync(root, { recursive: true, force: true }); }
    }
  }
  return 10;
}

export async function verifyCheckInterrupt(): Promise<number> {
  for (const [signal, expected] of [["SIGINT", 130], ["SIGTERM", 143]] as const) {
    const root = mkdtempSync("/tmp/ssot-interrupt-");
    try {
      const design = join(root, "design");
      cpSync(BASE, design, { recursive: true });
      const check = start("check", design);
      let stage: string | undefined;
      try {
        await until(() => {
          const quint = check.children().filter(p => p.args.includes("quint"));
          const simulation = quint.find(p => p.args.includes(" run ") && p.args.includes("/tmp/ssot-check-"));
          if (!simulation) return false;
          stage = simulation.args.match(/\/tmp\/ssot-check-[A-Za-z0-9]+/)?.[0];
          assert.ok(stage, simulation.args);
          for (const child of quint) check.groups.add(child.pgid);
          return true;
        }, 120_000, () => `No running simulation:\n${check.output()}`);
        assert.ok(stage && existsSync(stage), `Missing simulation stage: ${stage}`);
        await check.interrupt(signal, expected);
        await until(() => check.remaining(stage).length === 0, 3_000,
          () => `Processes remain in quint groups ${[...check.groups]} or using ${stage}: ${JSON.stringify(check.remaining(stage))}`);
        assert.ok(!existsSync(stage), `Check interrupted by ${signal} left stage directory ${stage}`);
      } finally {
        await check.stop(stage);
        if (stage) rmSync(stage, { recursive: true, force: true });
      }
    } finally { rmSync(root, { recursive: true, force: true }); }
  }
  return 6;
}

export async function verifyZombieGroupInterrupt(): Promise<number> {
  const root = mkdtempSync("/tmp/ssot-zombie-");
  try {
    const design = join(root, "design");
    cpSync(BASE, design, { recursive: true });
    const check = start("check", design);
    let stage: string | undefined;
    try {
      await until(() => {
        const quint = check.children().filter(p => p.args.includes("quint"));
        for (const child of quint) {
          check.groups.add(child.pgid);
          stage ??= child.args.match(/\/tmp\/ssot-check-[A-Za-z0-9]+/)?.[0];
        }
        return quint.length > 0;
      }, 120_000, () => `No quint process:\n${check.output()}`);
      check.send("SIGSTOP");
      await until(() => {
        const members = processes().filter(p => check.groups.has(p.pgid));
        return [...check.groups].some(group => {
          const own = members.filter(p => p.pgid === group);
          return own.length > 0 && own.every(p => p.zombie);
        });
      }, 120_000, () => `No quint group held only zombies while ssot check was stopped: ${JSON.stringify(processes().filter(p => check.groups.has(p.pgid)))}`);
      check.send("SIGINT");
      check.send("SIGCONT");
      await check.settle(130, "SIGINT while a quint group held only zombies");
      await until(() => check.remaining(stage).length === 0, 3_000,
        () => `Processes remain in quint groups ${[...check.groups]} or using ${stage}: ${JSON.stringify(check.remaining(stage))}`);
      assert.ok(stage === undefined || !existsSync(stage), `Check interrupted with a zombie quint group left stage directory ${stage}`);
    } finally {
      await check.stop(stage);
      if (stage) rmSync(stage, { recursive: true, force: true });
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
  return 3;
}
