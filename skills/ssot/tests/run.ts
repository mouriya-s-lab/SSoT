#!/usr/bin/env bun
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { type CacheGate, type ProfileStat, type SlowEvent, startCacheGate } from "../scripts/src/cache";
import { rustEvaluatorExe } from "../scripts/src/compile/quint";
import { type VdmBroker, startVdmBroker } from "../scripts/src/compile/vdm-host";
import { RASTER_ARGS, loadPlaywright } from "../scripts/src/install";
import { type ArtideckLedger, artideckIsolation, closeArtideckLedger, openArtideckLedger } from "./artideck";
import { type Outcome, buildTasks } from "./registry";

const HERE = import.meta.dir;
const WORKER = join(HERE, "worker.ts");
const RESULTS = mkdtempSync("/tmp/ssot-fixtures-");
const CACHE_DIR = process.env.SSOT_NO_CACHE === "1" ? null : mkdtempSync("/tmp/ssot-cache-");
const RUNTIME_DIR = mkdtempSync("/tmp/ssot-runtime-");
const ARTIDECK = artideckIsolation(join(RUNTIME_DIR, "adeck"));

export type { Baseline, FixtureMutation } from "./registry";

const activeWorkers = new Set<ReturnType<typeof Bun.spawn>>();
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
      w.kill(signal);
    } catch {
    }
  }
  const stopped = Promise.all([...activeWorkers].map((w) => w.exited));
  interrupted = Promise.race([stopped, Bun.sleep(WORKER_STOP_MS)])
    .then(() => releaseArtideck())
    .then((problems) => {
      for (const p of problems) console.error(`artideck teardown: ${p}`);
      process.exit(code);
    });
}

process.on("exit", cleanupAll);
process.on("SIGINT", () => interrupt("SIGINT", 130));
process.on("SIGTERM", () => interrupt("SIGTERM", 143));

const argv = Bun.argv.slice(2);
const jobsAt = argv.indexOf("--jobs");
const defaultJobs = Math.min(4, Math.max(2, Math.floor(availableParallelism() / 3)));
const jobs = jobsAt >= 0 ? Math.max(1, Number(argv[jobsAt + 1])) : defaultJobs;
const only = new Set(argv.filter((a, i) => a !== "--jobs" && !(jobsAt >= 0 && i === jobsAt + 1)));

const tasks = buildTasks(RESULTS);
const selected = tasks.filter((t) => only.size === 0 || only.has(t.id));
const dup = selected.map((t) => t.id).filter((id, i, a) => a.indexOf(id) !== i);
if (dup.length > 0) {
  console.log(`夹具 id 重复：${[...new Set(dup)].join(", ")}`);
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
  "vdmj-api",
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
]);
const BROWSER_TASKS: ReadonlySet<string> = new Set([
  "serve-viewer",
  "req-render-refs",
  "thex-board",
  "reading-serve",
  "implicit-init-views",
  "render-projections",
  "theory-render",
  "reading-commands",
  "reading-equals",
  "design-links",
  "structure-links",
  "render-layers",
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
const renderCpuQueue = useAffinity ? cpuQueue.filter((t) => BROWSER_TASKS.has(t.id)) : [];
const c4CpuQueue = useAffinity ? cpuQueue.filter((t) => !BROWSER_TASKS.has(t.id) && isC4Task(t.id)) : [];
const generalCpuQueue = useAffinity ? cpuQueue.filter((t) => !BROWSER_TASKS.has(t.id) && !isC4Task(t.id)) : cpuQueue;
let renderNext = 0;
let c4Next = 0;
let generalNext = 0;

function hasPendingCpu(): boolean {
  return renderNext < renderCpuQueue.length || c4Next < c4CpuQueue.length || generalNext < generalCpuQueue.length;
}

function nextCpuFor(workerIdx: number): (typeof cpuQueue)[number] | null {
  if (!useAffinity) return generalNext < generalCpuQueue.length ? generalCpuQueue[generalNext++]! : null;
  if (workerIdx === 0) {
    if (renderNext < renderCpuQueue.length) return renderCpuQueue[renderNext++]!;
    if (generalNext < generalCpuQueue.length) return generalCpuQueue[generalNext++]!;
    if (c4Next < c4CpuQueue.length) return c4CpuQueue[c4Next++]!;
    return null;
  }
  if (workerIdx === 1) {
    if (c4Next < c4CpuQueue.length) return c4CpuQueue[c4Next++]!;
    if (generalNext < generalCpuQueue.length) return generalCpuQueue[generalNext++]!;
    if (renderNext < renderCpuQueue.length) return renderCpuQueue[renderNext++]!;
    return null;
  }
  if (generalNext < generalCpuQueue.length) return generalCpuQueue[generalNext++]!;
  if (c4Next < c4CpuQueue.length) return c4CpuQueue[c4Next++]!;
  if (renderNext < renderCpuQueue.length) return renderCpuQueue[renderNext++]!;
  return null;
}

if (selected.length > 0) {
  const vdmSocket = join(RUNTIME_DIR, "vdm.sock");
  const cacheSocket = join(RUNTIME_DIR, "cache.sock");
  if (CACHE_DIR !== null) cacheGate = startCacheGate(cacheSocket);
  const envJvms = Number(process.env.SSOT_JVM_COUNT);
  const jvmCount = Number.isFinite(envJvms) && envJvms >= 1
    ? Math.floor(envJvms)
    : Math.min(4, Math.max(3, Math.floor(availableParallelism() / 2)));
  const needsBrowser = selected.some((t) =>
    ["serve-viewer", "req-render-refs", "thex-board", "thex-errored", "thex-case-labels", "thex-no-functions", "thex-incomplete", "thex-invariants", "theory-render", "design-links", "structure-links", "reading-equals", "reading-commands", "render-layers", "implicit-init-views", "gherkin"].includes(t.id),
  );
  const [broker, launchedBrowser, rustExe, ledger] = await Promise.all([
    startVdmBroker(vdmSocket, jvmCount, CACHE_DIR),
    needsBrowser ? loadPlaywright().then((chromium) => chromium.launchServer({ args: RASTER_ARGS, handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false })) : Promise.resolve(null),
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
    SSOT_QUINT_THREADS: "1",
    SSOT_QUINT_SLOTS: process.env.SSOT_QUINT_SLOTS ?? "3",
    SSOT_SHARE_BROWSER: "1",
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
      const proc = Bun.spawn([process.execPath, WORKER, RESULTS], {
        env: workerEnv,
        detached: true,
        stdout: "inherit",
        stderr: "inherit",
        ipc(raw: unknown) {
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
                proc.send({ kind: "run", id: task.id });
              }
            }
            while (cpuInFlight.size < slotsPerWorker) {
              const task = nextCpuFor(workerIdx);
              if (task === null) break;
              cpuInFlight.add(task.id);
              proc.send({ kind: "run", id: task.id });
            }
            if (ioInFlight.size === 0 && cpuInFlight.size === 0 && !hasPendingCpu() && !shuttingDown) {
              shuttingDown = true;
              proc.send({ kind: "shutdown" });
            }
          }
        },
      });
      activeWorkers.add(proc);
      workerGroups.add(proc.pid);
      void proc.exited.then((code) => {
        activeWorkers.delete(proc);
        for (const id of [...ioInFlight, ...cpuInFlight]) {
          results.push({ id, expect: "-", ok: false, line: `测试 worker 异常退出（${code}）` });
        }
        ioInFlight.clear();
        cpuInFlight.clear();
        if (code !== 0 && !shuttingDown && interrupted === null) {
          reject(new Error(`测试 worker 异常退出（${code}）`));
          return;
        }
        resolve();
      });
    });

  const workerRuns: Promise<void>[] = [];
  for (let i = 0; i < workerCount; i++) workerRuns.push(spawnWorker(i));
  await Promise.all(workerRuns);
}
if (interrupted !== null) await interrupted;
for (const problem of await releaseArtideck()) {
  results.push({ id: "artideck-teardown", expect: "无残留登记", ok: false, line: problem });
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
    console.log("\n--- vdm broker actual JVM work ---");
    for (const [cmd, s] of Object.entries(bp.commands).sort((a, b) => b[1].ms - a[1].ms)) {
      console.log(`${String(s.ms).padStart(7)}ms (${String(s.count).padStart(4)} jvm calls, ${String(s.dedupHits).padStart(4)} broker dedup hits)  ${cmd}`);
    }
    if (bp.slowest.length > 0) {
      console.log("--- vdm broker slowest 20 calls ---");
      for (const c of bp.slowest) console.log(`${String(c.ms).padStart(6)}ms  ${c.cmd.padEnd(12)} ${c.label}`);
    }
    const pids = vdmBroker.pids();
    if (pids.length > 0) {
      const ps = Bun.spawnSync(["ps", "-o", "pid=,time=,rss=,comm=", "-p", pids.join(",")], { stdout: "pipe" });
      console.log("\n--- vdm broker JVMs ---\n" + ps.stdout.toString().trim());
    }
  }
  const chromePs = Bun.spawnSync(["ps", "-Aww", "-o", "pid=,ppid=,time=,comm="], { stdout: "pipe" }).stdout.toString().split("\n").filter((l) => l.includes("chrome-headless-shell"));
  if (chromePs.length > 0) console.log("\n--- chromium procs ---\n" + chromePs.join("\n"));
}
const written = readdirSync(RESULTS).length > 0;
cleanupAll();
console.log(`\n${selected.length - failed}/${selected.length} 个夹具符合期望${written ? `；完整输出在 ${RESULTS}` : ""}`);
process.exit(failed === 0 ? 0 : 1);
