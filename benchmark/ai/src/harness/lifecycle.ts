interface TrackedChild {
  readonly exited: Promise<number>;
  kill(signal: NodeJS.Signals): void;
}

const KILL_GRACE_MS = 5_000;
const CLEANUP_DEADLINE_MS = 60_000;
const EXIT_CODES = { SIGINT: 130, SIGTERM: 143, SIGHUP: 129 } as const;

const children = new Set<TrackedChild>();
const runs = new Set<Promise<unknown>>();
let stopping = false;

export function isShuttingDown(): boolean {
  return stopping;
}

function terminate(child: TrackedChild): void {
  child.kill("SIGTERM");
  const killTimer = setTimeout(() => child.kill("SIGKILL"), KILL_GRACE_MS);
  void child.exited.finally(() => clearTimeout(killTimer));
}

export function trackChild(child: TrackedChild): void {
  children.add(child);
  void child.exited.finally(() => children.delete(child));
  if (stopping) {
    terminate(child);
  }
}

export async function trackRun<T>(run: Promise<T>): Promise<T> {
  runs.add(run);
  try {
    return await run;
  } finally {
    runs.delete(run);
    if (stopping) {
      await Promise.withResolvers<never>().promise;
    }
  }
}

export function installShutdownHandlers(): void {
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => {
      if (stopping) {
        return;
      }
      stopping = true;
      for (const child of children) {
        terminate(child);
      }
      void Promise.race([Promise.allSettled([...runs]), Bun.sleep(CLEANUP_DEADLINE_MS)]).then(() =>
        process.exit(EXIT_CODES[signal]),
      );
    });
  }
}
