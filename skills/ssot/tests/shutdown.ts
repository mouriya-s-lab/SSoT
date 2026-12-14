export type StopSignal = "SIGINT" | "SIGTERM";

type Stopper = (signal: StopSignal) => Promise<void>;

const stoppers = new Set<Stopper>();

export function onShutdown(stop: Stopper): () => void {
  stoppers.add(stop);
  return () => {
    stoppers.delete(stop);
  };
}

export async function shutdownChildren(signal: StopSignal): Promise<void> {
  await Promise.allSettled([...stoppers].map((stop) => stop(signal)));
}
