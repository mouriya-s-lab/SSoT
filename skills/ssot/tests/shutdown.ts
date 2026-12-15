export type StopSignal = "SIGINT" | "SIGTERM";

type Stopper = (signal: StopSignal) => Promise<void>;

const stoppers = new Set<Stopper>();
const stopping = new Set<Promise<void>>();
let stopSignal: StopSignal | null = null;

function launch(stop: Stopper, signal: StopSignal): void {
  const done: Promise<void> = stop(signal).then(
    () => {
      stopping.delete(done);
    },
    () => {
      stopping.delete(done);
    },
  );
  stopping.add(done);
}

export function onShutdown(stop: Stopper): () => void {
  if (stopSignal !== null) {
    launch(stop, stopSignal);
    return () => {};
  }
  stoppers.add(stop);
  return () => {
    stoppers.delete(stop);
  };
}

export async function shutdownChildren(signal: StopSignal): Promise<void> {
  stopSignal ??= signal;
  for (const stop of stoppers) launch(stop, stopSignal);
  stoppers.clear();
  while (stopping.size > 0) await Promise.allSettled([...stopping]);
}
