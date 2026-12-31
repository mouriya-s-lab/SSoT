import { AsyncLocalStorage } from "node:async_hooks";
import { readSync } from "node:fs";
import { format } from "node:util";

interface IoStore {
  readonly out: string[] | null;
  readonly err: string[] | null;
  readonly onChunk: ((text: string) => void) | null;
  readonly restore: ((text: string) => string) | null;
  readonly stdin: string | null;
}

const storage = new AsyncLocalStorage<IoStore>();
const rawLog = console.log.bind(console);
const rawError = console.error.bind(console);

function applyRestore(restore: ((text: string) => string) | null, args: readonly unknown[]): unknown[] {
  if (restore === null) return [...args];
  return args.map((arg) => (typeof arg === "string" ? restore(arg) : arg));
}

console.log = (...args: unknown[]): void => {
  const store = storage.getStore();
  if (store === undefined) {
    rawLog(...args);
    return;
  }
  const mapped = applyRestore(store.restore, args);
  const line = `${format(...mapped)}\n`;
  if (store.out !== null) store.out.push(line);
  if (store.onChunk !== null) store.onChunk(line);
  if (store.out === null && store.onChunk === null) rawLog(...mapped);
};

console.error = (...args: unknown[]): void => {
  const store = storage.getStore();
  if (store === undefined) {
    rawError(...args);
    return;
  }
  const mapped = applyRestore(store.restore, args);
  const line = `${format(...mapped)}\n`;
  if (store.err !== null) store.err.push(line);
  if (store.onChunk !== null) store.onChunk(line);
  if (store.err === null && store.onChunk === null) rawError(...mapped);
};

export interface CapturedIo<T> {
  readonly value: T;
  readonly stdout: string;
  readonly stderr: string;
}

export async function captureIo<T>(
  body: () => Promise<T>,
  options?: { readonly stdin?: string; readonly onChunk?: (text: string) => void },
): Promise<CapturedIo<T>> {
  const out: string[] = [];
  const err: string[] = [];
  const value = await storage.run(
    { out, err, onChunk: options?.onChunk ?? null, restore: null, stdin: options?.stdin ?? null },
    body,
  );
  return { value, stdout: out.join(""), stderr: err.join("") };
}

export function withRestoredIo<T>(restore: (text: string) => string, body: () => Promise<T>): Promise<T> {
  const prev = storage.getStore();
  const prevRestore = prev?.restore ?? null;
  const combined = prevRestore === null ? restore : (text: string) => prevRestore(restore(text));
  return storage.run(
    {
      out: prev?.out ?? null,
      err: prev?.err ?? null,
      onChunk: prev?.onChunk ?? null,
      restore: combined,
      stdin: prev?.stdin ?? null,
    },
    body,
  );
}

export function bindCurrentIo<A extends readonly unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const store = storage.getStore();
  if (store === undefined) return fn;
  return (...args: A): R => storage.run(store, () => fn(...args));
}

const STDIN_CHUNK = 65536;

function isRetryableReadError(error: unknown): boolean {
  if (!(error instanceof Error && "code" in error)) return false;
  return error.code === "EAGAIN" || error.code === "EWOULDBLOCK" || error.code === "EINTR";
}

export async function readStdinText(): Promise<string> {
  const store = storage.getStore();
  if (store !== undefined && store.stdin !== null) return store.stdin;
  const chunks: Buffer[] = [];
  const buf = Buffer.allocUnsafe(STDIN_CHUNK);
  for (;;) {
    try {
      const n = readSync(0, buf, 0, buf.length, null);
      if (n === 0) break;
      chunks.push(Buffer.from(buf.subarray(0, n)));
    } catch (error) {
      if (isRetryableReadError(error)) {
        await new Promise((resolve) => setTimeout(resolve, 5));
        continue;
      }
      throw error;
    }
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}
