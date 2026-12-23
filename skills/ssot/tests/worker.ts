import { type ProfileStat, type SlowEvent, closeCacheClient, snapshotProfile, snapshotSlow } from "../scripts/src/cache";
import { disposeLikeC4 } from "../scripts/src/compile/likec4";
import { shutdownVdmPool } from "../scripts/src/compile/vdm-host";
import { closeSharedBrowser } from "../scripts/src/install";
import { type Outcome, buildTasks } from "./registry";
import { type StopSignal, shutdownChildren } from "./shutdown";

type ParentMessage =
  | { readonly kind: "run"; readonly id: string }
  | { readonly kind: "shutdown" };

type WorkerMessage =
  | { readonly kind: "ready" }
  | { readonly kind: "done"; readonly outcome: Outcome; readonly ms: number }
  | { readonly kind: "stats"; readonly stats: Readonly<Record<string, ProfileStat>>; readonly slow: readonly SlowEvent[]; readonly cpuMs: { readonly user: number; readonly system: number } };

const resultsDir = Bun.argv[2];
if (!resultsDir) {
  console.error("worker requires resultsDir");
  process.exit(2);
}

const byId = new Map(buildTasks(resultsDir).map((task) => [task.id, task]));
const send = (msg: WorkerMessage): void => {
  process.send?.(msg);
};

async function shutdown(): Promise<void> {
  if (process.env.SSOT_PROFILE === "1") {
    const cpu = process.cpuUsage();
    send({
      kind: "stats",
      stats: snapshotProfile(),
      slow: snapshotSlow(),
      cpuMs: { user: Math.round(cpu.user / 1000), system: Math.round(cpu.system / 1000) },
    });
  }
  await closeSharedBrowser();
  await disposeLikeC4();
  shutdownVdmPool();
  closeCacheClient();
  process.exit(0);
}

process.on("disconnect", () => {
  void shutdown();
});

const CHILD_STOP_MS = 20_000;
const GROUP_POLL_MS = 20;
const GROUP_SETTLE_MS = 3_000;
let interrupted = false;

function groupMembers(): readonly number[] {
  const ps = Bun.spawnSync(["ps", "-A", "-o", "pid=,pgid=,stat="], { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  if (ps.exitCode !== 0) throw new Error(`ps：${ps.stderr.toString()}`);
  return ps.stdout.toString().split("\n").flatMap((line) => {
    const [pid, pgid, stat] = line.trim().split(/\s+/);
    return Number(pgid) === process.pid && Number(pid) !== process.pid && Number(pid) !== ps.pid && stat !== undefined && !stat.startsWith("Z") ? [Number(pid)] : [];
  });
}

async function membersAfter(ms: number): Promise<readonly number[]> {
  const deadline = Date.now() + ms;
  for (let members = groupMembers(); ; members = groupMembers()) {
    if (members.length === 0 || Date.now() >= deadline) return members;
    await Bun.sleep(GROUP_POLL_MS);
  }
}

async function stopGroupMembers(): Promise<void> {
  let members = await membersAfter(GROUP_SETTLE_MS);
  for (const signal of ["SIGTERM", "SIGKILL"] as const) {
    if (members.length === 0) return;
    for (const pid of members) {
      try {
        process.kill(pid, signal);
      } catch (err) {
        if (!(err instanceof Error && "code" in err && err.code === "ESRCH")) throw err;
      }
    }
    members = await membersAfter(GROUP_SETTLE_MS);
  }
}

function interrupt(signal: StopSignal, code: 130 | 143): void {
  if (interrupted) return;
  interrupted = true;
  const stopAll = async (): Promise<void> => {
    await shutdownChildren(signal);
    await stopGroupMembers();
    await shutdownChildren(signal);
  };
  const exit = (): never => process.exit(code);
  void Promise.race([stopAll(), Bun.sleep(CHILD_STOP_MS)]).then(exit, exit);
}

process.on("SIGINT", () => interrupt("SIGINT", 130));
process.on("SIGTERM", () => interrupt("SIGTERM", 143));

process.on("message", (raw: unknown) => {
  const msg = raw as ParentMessage;
  if (msg.kind === "shutdown") {
    void shutdown();
    return;
  }
  if (msg.kind === "run") {
    if (interrupted) return;
    const task = byId.get(msg.id);
    if (task === undefined) {
      send({ kind: "done", outcome: { id: msg.id, expect: "-", ok: false, line: `未知夹具 ${msg.id}` }, ms: 0 });
      return;
    }
    const started = performance.now();
    void task.run().then(
      (outcome) => send({ kind: "done", outcome, ms: Math.round(performance.now() - started) }),
      (error) => {
        const detail = error instanceof Error ? (error.stack ?? error.message).split("\n")[0]! : String(error);
        send({ kind: "done", outcome: { id: msg.id, expect: "-", ok: false, line: detail }, ms: Math.round(performance.now() - started) });
      },
    );
  }
});

send({ kind: "ready" });
