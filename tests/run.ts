#!/usr/bin/env bun
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { GENERATED, currentAssets } from "../cli/embed/assets";
import { type CacheGate, type ProfileStat, type SlowEvent, startCacheGate } from "../cli/src/cache";
import { rustEvaluatorExe } from "../cli/src/compile/quint";
import { type VdmBroker, startVdmBroker } from "../cli/src/compile/vdm-host";
import { type ArtideckLedger, artideckIsolation, closeArtideckLedger, openArtideckLedger } from "./artideck";
import { launchBrowserServer } from "./browser";
import { exitStatus, runNow } from "./process";
import { type Outcome, buildTasks } from "./registry";

if (readFileSync(join(GENERATED, "assets.json"), "utf8") !== currentAssets()) {
  console.error("cli/generated is out of sync with source: run 'bun cli/embed/make.ts' first");
  process.exit(2);
}

const HERE = import.meta.dirname;
const WORKER = join(HERE, "worker.ts");
const RESULTS = mkdtempSync("/tmp/ssot-fixtures-");
const CACHE_DIR = process.env.SSOT_NO_CACHE === "1" ? null : mkdtempSync("/tmp/ssot-cache-");
const RUNTIME_DIR = mkdtempSync("/tmp/ssot-runtime-");
const ARTIDECK = await artideckIsolation(join(RUNTIME_DIR, "adeck"));

export type { Baseline, FixtureMutation } from "./registry";

interface ActiveWorker {
  readonly child: ChildProcess;
  readonly exited: Promise<number>;
}

const activeWorkers = new Set<ActiveWorker>();
const workerGroups = new Set<number>();
let vdmBroker: VdmBroker | null = null;
let cacheGate: CacheGate | null = null;
let browserServer: { readonly close: () => Promise<void> } | null = null;
let artideck: ArtideckLedger | null = null;

async function releaseArtideck(): Promise<readonly string[]> {
  if (artideck === null) return [];
  const ledger = artideck;
  artideck = null;
  return closeArtideckLedger(ledger);
}

function cleanupAll(): void {
  for (const group of workerGroups) {
    try {
      process.kill(-group, "SIGKILL");
    } catch {
    }
  }
  workerGroups.clear();
  activeWorkers.clear();
  if (vdmBroker !== null) {
    vdmBroker.close();
    vdmBroker = null;
  }
  if (cacheGate !== null) {
    cacheGate.close();
    cacheGate = null;
  }
  if (browserServer !== null) {
    const srv = browserServer;
    browserServer = null;
    void srv.close();
  }
  if (CACHE_DIR !== null) rmSync(CACHE_DIR, { recursive: true, force: true });
  rmSync(RUNTIME_DIR, { recursive: true, force: true });
  if (existsSync(RESULTS) && readdirSync(RESULTS).length === 0) rmSync(RESULTS, { recursive: true, force: true });
}

const WORKER_STOP_MS = 25_000;
let interrupted: Promise<never> | null = null;

function interrupt(signal: "SIGINT" | "SIGTERM", code: 130 | 143): void {
  if (interrupted !== null) return;
  for (const w of activeWorkers) {
    try {
      w.child.kill(signal);
    } catch {
    }
  }
  const stopped = Promise.all([...activeWorkers].map((w) => w.exited));
  interrupted = Promise.race([stopped, sleep(WORKER_STOP_MS)])
    .then(() => releaseArtideck())
    .then((problems) => {
      for (const p of problems) console.error(`artideck teardown: ${p}`);
      process.exit(code);
    });
}

process.on("exit", cleanupAll);
process.on("SIGINT", () => interrupt("SIGINT", 130));
process.on("SIGTERM", () => interrupt("SIGTERM", 143));

const argv = process.argv.slice(2);
const jobsAt = argv.indexOf("--jobs");
const defaultJobs = Math.min(4, Math.max(2, Math.floor(availableParallelism() / 3)));
const jobs = jobsAt >= 0 ? Math.max(1, Number(argv[jobsAt + 1])) : defaultJobs;
const only = new Set(argv.filter((a, i) => a !== "--jobs" && !(jobsAt >= 0 && i === jobsAt + 1)));

const tasks = buildTasks(RESULTS);
const selected = tasks.filter((t) => only.size === 0 || only.has(t.id));
const dup = selected.map((t) => t.id).filter((id, i, a) => a.indexOf(id) !== i);
if (dup.length > 0) {
  console.log(`duplicate fixture id(s): ${[...new Set(dup)].join(", ")}`);
  process.exit(2);
}

const PRIORITY: readonly string[] = [
  "req-render-refs",
  "serve-viewer",
  "thex-board",
  "changes-law-timeout",
  "reading-serve",
  "implicit-init-views",
  "serve-signals",
  "baseline",
  "req-unanswered",
  "purefn-differential",
  "purefn-forms",
  "changes-classify",
  "render-projections",
  "theory-render",
  "reading-commands",
  "reading-equals",
  "design-links",
  "structure-links",
  "stage-cleanup",
  "hotspots-analysis",
  "check-interrupt",
  "interrupt-zombie-group",
  "changes-readings",
  "changes-boundary-samples",
  "changes-unified-rule",
  "gherkin",
  "explain",
  "thex-errored",
  "thex-case-labels",
  "thex-no-functions",
  "thex-incomplete",
  "thex-invariants",
  "render-layers",
  "loose-pairing",
  "purefn-quint-names",
  "model-quint-names",
  "purefn-fallback",
  "theory-runtime",
  "theory-explain",
  "reading-check",
  "reading-paths",
  "reading-status",
  "reading-merge",
  "reading-durations",
  "reading-deadline",
  "reading-requirements",
  "changes-invariant-premises",
  "changes-unsampled",
  "changes-token-expansion",
  "changes-state-init-call",
  "changes-sampling-marker",
  "changes-state-invariant",
];
const IO_TASKS: ReadonlySet<string> = new Set([
  "serve-viewer",
  "req-render-refs",
  "serve-signals",
  "thex-board",
  "reading-serve",
  "implicit-init-views",
  "changes-law-timeout",
  "struct-view-size-serve",
]);
const BROWSER_TASKS: ReadonlySet<string> = new Set([
  "serve-viewer",
  "views-several",
  "req-render-refs",
  "thex-board",
  "gherkin",
  "figures-label-drawn-size",
  "figures-wiring-arrow",
  "thex-errored",
  "thex-case-labels",
  "thex-no-functions",
  "thex-incomplete",
  "thex-invariants",
  "thex-wording",
]);
const isC4Task = (id: string): boolean =>
  id.startsWith("struct-") || id.startsWith("deploy-") || id.startsWith("base-") || id === "reading-check" || id === "reading-merge" || id === "reading-paths" || id === "stage-cleanup";
const priorityRank = new Map(PRIORITY.map((id, i) => [id, i]));
const queue = [...selected].sort((a, b) => {
  const ra = priorityRank.get(a.id) ?? PRIORITY.length;
  const rb = priorityRank.get(b.id) ?? PRIORITY.length;
  return ra - rb;
});
const ioQueue = queue.filter((t) => IO_TASKS.has(t.id));
const cpuQueue = queue.filter((t) => !IO_TASKS.has(t.id));

type ParentMessage =
  | { readonly kind: "run"; readonly id: string }
  | { readonly kind: "shutdown" };

type WorkerMessage =
  | { readonly kind: "ready" }
  | { readonly kind: "done"; readonly outcome: Outcome; readonly ms: number }
  | { readonly kind: "stats"; readonly stats: Readonly<Record<string, ProfileStat>>; readonly slow: readonly SlowEvent[]; readonly cpuMs: { readonly user: number; readonly system: number } };

const results: Outcome[] = [];
const timings: { readonly id: string; readonly ms: number }[] = [];
const subsystemStats = new Map<string, ProfileStat>();
const slowEvents: SlowEvent[] = [];
const workerCpu: { readonly user: number; readonly system: number }[] = [];
const workerCount = Math.min(jobs, Math.max(1, queue.length));
const envSlots = Number(process.env.SSOT_SLOTS);
const slotsPerWorker = Number.isFinite(envSlots) && envSlots >= 1 ? Math.floor(envSlots) : 3;
const useAffinity = workerCount >= 3;
const ioBuckets: (typeof ioQueue)[] = Array.from({ length: workerCount }, () => []);
if (useAffinity) {
  let nonBrowserIo = 1;
  for (const t of ioQueue) {
    if (BROWSER_TASKS.has(t.id)) ioBuckets[0]!.push(t);
    else {
      ioBuckets[nonBrowserIo]!.push(t);
      nonBrowserIo = nonBrowserIo + 1 < workerCount ? nonBrowserIo + 1 : 1;
    }
  }
} else {
  for (let i = 0; i < ioQueue.length; i++) ioBuckets[i % workerCount]!.push(ioQueue[i]!);
}
const browserCpuQueue = useAffinity ? cpuQueue.filter((t) => BROWSER_TASKS.has(t.id)) : [];
const c4CpuQueue = useAffinity ? cpuQueue.filter((t) => !BROWSER_TASKS.has(t.id) && isC4Task(t.id)) : [];
const generalCpuQueue = useAffinity ? cpuQueue.filter((t) => !BROWSER_TASKS.has(t.id) && !isC4Task(t.id)) : cpuQueue;
let browserNext = 0;
let c4Next = 0;
let generalNext = 0;

function hasPendingCpu(): boolean {
  return browserNext < browserCpuQueue.length || c4Next < c4CpuQueue.length || generalNext < generalCpuQueue.length;
}

function nextCpuFor(workerIdx: number): (typeof cpuQueue)[number] | null {
  if (!useAffinity) return generalNext < generalCpuQueue.length ? generalCpuQueue[generalNext++]! : null;
  if (workerIdx === 0) {
    if (browserNext < browserCpuQueue.length) return browserCpuQueue[browserNext++]!;
    if (generalNext < generalCpuQueue.length) return generalCpuQueue[generalNext++]!;
    if (c4Next < c4CpuQueue.length) return c4CpuQueue[c4Next++]!;
    return null;
  }
  if (workerIdx === 1) {
    if (c4Next < c4CpuQueue.length) return c4CpuQueue[c4Next++]!;
    if (generalNext < generalCpuQueue.length) return generalCpuQueue[generalNext++]!;
    if (browserNext < browserCpuQueue.length) return browserCpuQueue[browserNext++]!;
    return null;
  }
  if (generalNext < generalCpuQueue.length) return generalCpuQueue[generalNext++]!;
  if (c4Next < c4CpuQueue.length) return c4CpuQueue[c4Next++]!;
  if (browserNext < browserCpuQueue.length) return browserCpuQueue[browserNext++]!;
  return null;
}

if (selected.length > 0) {
  const vdmSocket = join(RUNTIME_DIR, "vdm.sock");
  const cacheSocket = join(RUNTIME_DIR, "cache.sock");
  if (CACHE_DIR !== null) cacheGate = await startCacheGate(cacheSocket);
  const envPrograms = Number(process.env.SSOT_VDM_COUNT);
  const vdmCount = Number.isFinite(envPrograms) && envPrograms >= 1
    ? Math.floor(envPrograms)
    : Math.min(4, Math.max(3, Math.floor(availableParallelism() / 2)));
  const [broker, launchedBrowser, rustExe, ledger] = await Promise.all([
    startVdmBroker(vdmSocket, vdmCount, CACHE_DIR),
    selected.some((t) => BROWSER_TASKS.has(t.id)) ? launchBrowserServer() : Promise.resolve(null),
    rustEvaluatorExe().catch(() => null),
    openArtideckLedger(ARTIDECK, join(RUNTIME_DIR, "adeck-anchor")),
  ]);
  vdmBroker = broker;
  browserServer = launchedBrowser;
  artideck = ledger;

  const AGENT_SESSION_ENV: ReadonlySet<string> = new Set(["PI_SESSION_ID", "PI_SESSION_FILE", "OMP_BASH_SESSION", "OMPCODE"]);
  const workerEnv: Record<string, string | undefined> = {
    ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !AGENT_SESSION_ENV.has(key))),
    ...ARTIDECK,
    SSOT_IN_PROCESS: "1",
    SSOT_RUNTIME_DIR: RUNTIME_DIR,
    SSOT_VDM_SOCKET: vdmSocket,
    SSOT_QUINT_SLOTS: process.env.SSOT_QUINT_SLOTS ?? "3",
    SSOT_GH_DISABLED: "1",
    ...(rustExe !== null ? { SSOT_RUST_EVALUATOR: rustExe } : {}),
    ...(launchedBrowser !== null ? { SSOT_BROWSER_WS: launchedBrowser.wsEndpoint() } : {}),
    ...(CACHE_DIR !== null ? { SSOT_CACHE_DIR: CACHE_DIR, SSOT_CACHE_SOCKET: cacheSocket } : {}),
  };

  const spawnWorker = (workerIdx: number): Promise<void> =>
    new Promise((resolve, reject) => {
      const myIo = ioBuckets[workerIdx]!;
      const ioInFlight = new Set<string>();
      const cpuInFlight = new Set<string>();
      let ioStarted = false;
      let shuttingDown = false;
      const child = spawn(process.execPath, [WORKER, RESULTS], {
        env: workerEnv,
        detached: true,
        stdio: ["ignore", "inherit", "inherit", "ipc"],
      });
      child.on("error", reject);
      if (child.pid === undefined) return;
      const send = (msg: ParentMessage): void => {
        child.send(msg, () => undefined);
      };
      child.on("message", (raw: unknown) => {
        const msg = raw as WorkerMessage;
        if (msg.kind === "stats") {
          workerCpu.push(msg.cpuMs);
          slowEvents.push(...msg.slow);
          for (const [k, v] of Object.entries(msg.stats)) {
            const cur = subsystemStats.get(k) ?? { hits: 0, misses: 0, hitMs: 0, missMs: 0 };
            cur.hits += v.hits;
            cur.misses += v.misses;
            cur.hitMs += v.hitMs;
            cur.missMs += v.missMs;
            subsystemStats.set(k, cur);
          }
          return;
        }
        if (msg.kind === "done") {
          ioInFlight.delete(msg.outcome.id);
          cpuInFlight.delete(msg.outcome.id);
          results.push(msg.outcome);
          timings.push({ id: msg.outcome.id, ms: msg.ms });
        }
        if (interrupted !== null) return;
        if (msg.kind === "ready" || msg.kind === "done") {
          if (!ioStarted) {
            ioStarted = true;
            for (const task of myIo) {
              ioInFlight.add(task.id);
              send({ kind: "run", id: task.id });
            }
          }
          while (cpuInFlight.size < slotsPerWorker) {
            const task = nextCpuFor(workerIdx);
            if (task === null) break;
            cpuInFlight.add(task.id);
            send({ kind: "run", id: task.id });
          }
          if (ioInFlight.size === 0 && cpuInFlight.size === 0 && !hasPendingCpu() && !shuttingDown) {
            shuttingDown = true;
            send({ kind: "shutdown" });
          }
        }
      });
      const worker: ActiveWorker = {
        child,
        exited: new Promise((done) => {
          child.once("close", (code, signal) => done(exitStatus(code, signal)));
        }),
      };
      activeWorkers.add(worker);
      workerGroups.add(child.pid);
      void worker.exited.then((code) => {
        activeWorkers.delete(worker);
        for (const id of [...ioInFlight, ...cpuInFlight]) {
          results.push({ id, expect: "-", ok: false, line: `test worker exited unexpectedly (${code})` });
        }
        ioInFlight.clear();
        cpuInFlight.clear();
        if (code !== 0 && !shuttingDown && interrupted === null) {
          reject(new Error(`test worker exited unexpectedly (${code})`));
          return;
        }
        resolve();
      });
    });

  const workerRuns: Promise<void>[] = [];
  for (let i = 0; i < workerCount; i++) workerRuns.push(spawnWorker(i));
  try {
    await Promise.all(workerRuns);
  } catch (error) {
    for (const problem of await releaseArtideck()) console.error(`artideck teardown: ${problem}`);
    throw error;
  }
}
if (interrupted !== null) await interrupted;
for (const problem of await releaseArtideck()) {
  results.push({ id: "artideck-teardown", expect: "no lingering registrations", ok: false, line: problem });
}

const order = new Map(selected.map((t, i) => [t.id, i]));
results.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
let failed = 0;
for (const r of results) {
  if (!r.ok) failed++;
  console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id.padEnd(32)} ${r.expect.padEnd(28)} ${r.line.trim()}`);
}
if (process.env.SSOT_PROFILE === "1") {
  const totalWorkerMs = timings.reduce((s, t) => s + t.ms, 0);
  const buckets = new Map<string, { count: number; ms: number }>();
  const bucketOf = (id: string): string => {
    if (id.startsWith("req-")) return "req-*";
    if (id.startsWith("reading-")) return "reading-*";
    if (id.startsWith("changes-")) return "changes-*";
    if (id.startsWith("purefn-")) return "purefn-*";
    if (id.startsWith("serve-") || id === "implicit-init-views" || id === "thex-board") return "serve/board";
    if (id.startsWith("render-") || id.endsWith("-links") || id === "theory-render") return "render";
    if (id.startsWith("theory-") || id.startsWith("thex-")) return "theory-*";
    if (id.startsWith("loose-")) return "loose-*";
    if (id.startsWith("struct-") || id.startsWith("deploy-")) return "struct/deploy";
    if (id.startsWith("contract-") || id.startsWith("po-") || id.startsWith("model-")) return "contract/po/model";
    if (id.startsWith("behavior-") || id.startsWith("replay-") || id.startsWith("gen-")) return "behavior/replay/gen";
    if (id.startsWith("eval-")) return "eval-*";
    if (id.startsWith("explain") || id.startsWith("status-") || id.startsWith("stage-") || id.includes("interrupt")) return "misc-cli";
    return "other";
  };
  for (const t of timings) {
    const b = bucketOf(t.id);
    const cur = buckets.get(b) ?? { count: 0, ms: 0 };
    cur.count++;
    cur.ms += t.ms;
    buckets.set(b, cur);
  }
  console.log(`\n--- profile summary (worker sum: ${totalWorkerMs}ms across ${workerCount} workers x ${slotsPerWorker} slots) ---`);
  for (const [b, v] of [...buckets.entries()].sort((a, c) => c[1].ms - a[1].ms)) {
    console.log(`${String(v.ms).padStart(7)}ms (${String(v.count).padStart(3)} tasks, avg ${String(Math.round(v.ms / v.count)).padStart(4)}ms)  ${b}`);
  }
  console.log("\n--- subsystem profile ---");
  for (const [k, v] of [...subsystemStats.entries()].sort((a, c) => (c[1].hitMs + c[1].missMs) - (a[1].hitMs + a[1].missMs))) {
    console.log(
      `${String(Math.round(v.missMs)).padStart(7)}ms miss (${String(v.misses).padStart(4)})  ${String(Math.round(v.hitMs)).padStart(6)}ms hit (${String(v.hits).padStart(4)})  ${k}`,
    );
  }
  console.log("\n--- slowest 35 tasks ---");
  for (const t of [...timings].sort((a, b) => b.ms - a.ms).slice(0, 35)) {
    console.log(`${String(t.ms).padStart(6)}ms  ${t.id}`);
  }
  if (slowEvents.length > 0) {
    for (const kind of ["quint:rust-proc", "quint:compile"] as const) {
      const items = slowEvents.filter((e) => e.kind === kind).sort((a, b) => b.ms - a.ms);
      if (items.length > 0) {
        const sum = items.reduce((s, e) => s + e.ms, 0);
        console.log(`\n--- slowest ${kind} (total >=50ms: ${sum}ms across ${items.length} calls) ---`);
        for (const e of items.slice(0, 20)) console.log(`${String(e.ms).padStart(6)}ms  ${e.label}`);
      }
    }
  }
  if (workerCpu.length > 0) {
    const uSum = workerCpu.reduce((s, c) => s + c.user, 0);
    const sSum = workerCpu.reduce((s, c) => s + c.system, 0);
    console.log(`\n--- bun workers CPU: user=${(uSum / 1000).toFixed(2)}s sys=${(sSum / 1000).toFixed(2)}s (${workerCpu.map((c) => `${(c.user / 1000).toFixed(1)}s`).join(", ")}) ---`);
  }
  const ownCpu = process.cpuUsage();
  console.log(`--- coordinator CPU: user=${(ownCpu.user / 1000000).toFixed(2)}s sys=${(ownCpu.system / 1000000).toFixed(2)}s ---`);
  if (vdmBroker !== null) {
    const bp = vdmBroker.profile();
    console.log("\n--- vdm broker actual work ---");
    for (const [cmd, s] of Object.entries(bp.commands).sort((a, b) => b[1].ms - a[1].ms)) {
      console.log(`${String(s.ms).padStart(7)}ms (${String(s.count).padStart(4)} calls, ${String(s.dedupHits).padStart(4)} broker dedup hits)  ${cmd}`);
    }
    if (bp.slowest.length > 0) {
      console.log("--- vdm broker slowest 20 calls ---");
      for (const c of bp.slowest) console.log(`${String(c.ms).padStart(6)}ms  ${c.cmd.padEnd(12)} ${c.label}`);
    }
    const pids = vdmBroker.pids();
    if (pids.length > 0) {
      const ps = runNow(["ps", "-o", "pid=,time=,rss=,comm=", "-p", pids.join(",")]);
      console.log("\n--- vdm broker processes ---\n" + ps.stdout.trim());
    }
  }
  const chromePs = runNow(["ps", "-Aww", "-o", "pid=,ppid=,time=,comm="]).stdout.split("\n").filter((l) => l.includes("chrome-headless-shell"));
  if (chromePs.length > 0) console.log("\n--- chromium procs ---\n" + chromePs.join("\n"));
}
const written = readdirSync(RESULTS).length > 0;
cleanupAll();
console.log(`\n${selected.length - failed}/${selected.length} fixtures passed${written ? `; full output at ${RESULTS}` : ""}`);
process.exit(failed === 0 ? 0 : 1);
