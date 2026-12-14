import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const inflight = new Map<string, Promise<void>>();
const memCache = new Map<string, string>();
const createdDirs = new Set<string>();
const MEM_CACHE_LIMIT = 4096;

function memPut(key: string, value: string): void {
  if (memCache.size >= MEM_CACHE_LIMIT) memCache.clear();
  memCache.set(key, value);
}

function ensureDir(dir: string): void {
  if (createdDirs.has(dir)) return;
  mkdirSync(dir, { recursive: true });
  createdDirs.add(dir);
}

function cacheDir(): string | null {
  if (process.env.SSOT_NO_CACHE === "1") return null;
  const dir = process.env.SSOT_CACHE_DIR?.trim();
  return dir && dir.length > 0 ? dir : null;
}

export function cacheEnabled(): boolean {
  return cacheDir() !== null;
}

export function cacheMemPut(key: string, value: string): void {
  const dir = cacheDir();
  if (dir === null) return;
  memPut(`${dir}\0${key}`, value);
}

const INLINE_LIMIT = 65536;

export function cacheGet(key: string): string | null {
  const dir = cacheDir();
  if (dir === null) return null;
  const memKey = `${dir}\0${key}`;
  const inMem = memCache.get(memKey);
  if (inMem !== undefined) return inMem;
  const path = join(dir, `${key}.json`);
  try {
    const val = readFileSync(path, "utf8");
    memPut(memKey, val);
    return val;
  } catch {
    return null;
  }
}

export function cachePut(key: string, value: string, _exclusive = false): void {
  const dir = cacheDir();
  if (dir === null) return;
  memPut(`${dir}\0${key}`, value);
  const sockPath = process.env.SSOT_CACHE_SOCKET?.trim();
  if (sockPath && sockPath.length > 0 && value.length <= INLINE_LIMIT) {
    if (gateClientActive !== null) {
      gateClientActive.put(key, value);
    } else {
      void getGateClient(sockPath).then((c) => c.put(key, value)).catch(() => {});
    }
    return;
  }
  try {
    ensureDir(dir);
    const target = join(dir, `${key}.json`);
    const tmp = join(dir, `.${key}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`);
    writeFileSync(tmp, value, "utf8");
    try {
      renameSync(tmp, target);
    } catch {
      rmSync(tmp, { force: true });
    }
  } catch {
  }
}

export async function cacheGetAsync(key: string): Promise<string | null> {
  const local = cacheGet(key);
  if (local !== null) return local;
  const dir = cacheDir();
  if (dir === null) return null;
  const sockPath = process.env.SSOT_CACHE_SOCKET?.trim();
  if (sockPath && sockPath.length > 0) {
    try {
      const client = await getGateClient(sockPath);
      const val = await client.get(key);
      if (val !== null) memPut(`${dir}\0${key}`, val);
      return val;
    } catch {
      return null;
    }
  }
  return null;
}

export function cacheCopyOut(key: string, ext: string, dest: string): boolean {
  const dir = cacheDir();
  if (dir === null) return false;
  try {
    copyFileSync(join(dir, `${key}.${ext}`), dest);
    return true;
  } catch {
    return false;
  }
}

export function cachePutFile(key: string, ext: string, src: string, _exclusive = false): void {
  const dir = cacheDir();
  if (dir === null) return;
  try {
    ensureDir(dir);
    const target = join(dir, `${key}.${ext}`);
    const tmp = join(dir, `.${key}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`);
    copyFileSync(src, tmp);
    try {
      renameSync(tmp, target);
    } catch {
      rmSync(tmp, { force: true });
    }
  } catch {
  }
}

export async function waitInflight(key: string): Promise<void> {
  const pending = inflight.get(key);
  if (pending !== undefined) await pending;
}

export async function runInflight<T>(key: string, body: () => Promise<T>): Promise<T> {
  const { promise, resolve } = Promise.withResolvers<void>();
  inflight.set(key, promise);
  try {
    return await body();
  } finally {
    if (inflight.get(key) === promise) inflight.delete(key);
    resolve();
  }
}

export interface CacheGate {
  readonly close: () => void;
}

interface QueuedWriter {
  readonly write: (text: string) => void;
  readonly onDrain: () => void;
}

function makeQueuedWriter(socket: { write(data: Uint8Array): number }): QueuedWriter {
  const queue: Uint8Array[] = [];
  let offset = 0;
  const flush = (): void => {
    while (queue.length > 0) {
      const head = queue[0]!;
      const slice = offset === 0 ? head : head.subarray(offset);
      const written = socket.write(slice);
      if (written < slice.length) {
        offset += written;
        return;
      }
      queue.shift();
      offset = 0;
    }
  };
  return {
    write(text: string) {
      const bytes = new TextEncoder().encode(text);
      queue.push(bytes);
      if (queue.length === 1) flush();
    },
    onDrain: flush,
  };
}

export function startCacheGate(socketPath: string): CacheGate {
  interface GateSockData {
    chunks: string[];
    decoder: TextDecoder;
    owned: Set<string>;
    writer: QueuedWriter;
  }
  type GateSock = { data: GateSockData };
  const owners = new Map<string, { readonly owner: GateSock; readonly waiters: { readonly socket: GateSock; readonly id: number }[] }>();
  const store = new Map<string, string>();
  const STORE_LIMIT = 8192;

  const releaseKey = (key: string, sock?: GateSock): void => {
    const entry = owners.get(key);
    if (entry === undefined) return;
    if (sock !== undefined && entry.owner !== sock) return;
    owners.delete(key);
    entry.owner.data.owned.delete(key);
    const cached = store.get(key);
    for (const w of entry.waiters) {
      try {
        const msg = cached !== undefined
          ? JSON.stringify({ id: w.id, role: "hit", value: cached })
          : JSON.stringify({ id: w.id, role: "waited" });
        w.socket.data.writer.write(`${msg}\n`);
      } catch {
      }
    }
  };

  const server = Bun.listen<GateSockData>({
    unix: socketPath,
    socket: {
      open(socket) {
        socket.data = { chunks: [], decoder: new TextDecoder(), owned: new Set(), writer: makeQueuedWriter(socket) };
      },
      drain(socket) {
        socket.data.writer.onDrain();
      },
      data(socket, chunk) {
        const text = typeof chunk === "string" ? chunk : socket.data.decoder.decode(chunk, { stream: true });
        if (text.indexOf("\n") < 0) {
          socket.data.chunks.push(text);
          return;
        }
        const combined = socket.data.chunks.length === 0 ? text : `${socket.data.chunks.join("")}${text}`;
        socket.data.chunks.length = 0;
        let start = 0;
        for (;;) {
          const nl = combined.indexOf("\n", start);
          if (nl < 0) {
            if (start < combined.length) socket.data.chunks.push(combined.slice(start));
            break;
          }
          const line = combined.slice(start, nl);
          start = nl + 1;
          if (line.length === 0) continue;
          const msg = JSON.parse(line) as
            | { readonly op: "claim"; readonly id: number; readonly key: string }
            | { readonly op: "release"; readonly key: string }
            | { readonly op: "put"; readonly key: string; readonly value: string }
            | { readonly op: "get"; readonly id: number; readonly key: string };
          if (msg.op === "put") {
            if (store.size >= STORE_LIMIT) store.clear();
            store.set(msg.key, msg.value);
          } else if (msg.op === "get") {
            const val = store.get(msg.key) ?? null;
            try {
              socket.data.writer.write(`${JSON.stringify({ id: msg.id, value: val })}\n`);
            } catch {
            }
          } else if (msg.op === "claim") {
            const cached = store.get(msg.key);
            if (cached !== undefined) {
              try {
                socket.data.writer.write(`${JSON.stringify({ id: msg.id, role: "hit", value: cached })}\n`);
              } catch {
              }
              continue;
            }
            const existing = owners.get(msg.key);
            if (existing === undefined) {
              owners.set(msg.key, { owner: socket as unknown as GateSock, waiters: [] });
              socket.data.owned.add(msg.key);
              try {
                socket.data.writer.write(`${JSON.stringify({ id: msg.id, role: "owner" })}\n`);
              } catch {
                releaseKey(msg.key, socket as unknown as GateSock);
              }
            } else {
              existing.waiters.push({ socket: socket as unknown as GateSock, id: msg.id });
            }
          } else if (msg.op === "release") {
            releaseKey(msg.key, socket as unknown as GateSock);
          }
        }
      },
      close(socket) {
        for (const key of [...socket.data.owned]) releaseKey(key, socket as unknown as GateSock);
      },
      error(socket) {
        for (const key of [...socket.data.owned]) releaseKey(key, socket as unknown as GateSock);
      },
    },
  });

  return {
    close() {
      try {
        server.stop(true);
      } catch {
      }
      rmSync(socketPath, { force: true });
    },
  };
}

type ClaimReply =
  | { readonly role: "owner" }
  | { readonly role: "waited" }
  | { readonly role: "hit"; readonly value: string };

interface CacheGateClient {
  readonly claim: (key: string) => Promise<ClaimReply>;
  readonly release: (key: string) => void;
  readonly put: (key: string, value: string) => void;
  readonly get: (key: string) => Promise<string | null>;
  readonly close: () => void;
}

let gateClientPromise: Promise<CacheGateClient> | null = null;
let gateClientActive: CacheGateClient | null = null;

export function closeCacheClient(): void {
  if (gateClientActive !== null) {
    gateClientActive.close();
    gateClientActive = null;
  }
  gateClientPromise = null;
}

async function getGateClient(socketPath: string): Promise<CacheGateClient> {
  if (gateClientPromise !== null) return gateClientPromise;
  gateClientPromise = (async () => {
    let nextId = 1;
    const chunks: string[] = [];
    const decoder = new TextDecoder();
    const pendingClaims = new Map<number, (reply: ClaimReply) => void>();
    const pendingGets = new Map<number, (value: string | null) => void>();
    const failAll = (): void => {
      for (const resolve of pendingClaims.values()) resolve({ role: "owner" });
      pendingClaims.clear();
      for (const resolve of pendingGets.values()) resolve(null);
      pendingGets.clear();
      gateClientPromise = null;
      gateClientActive = null;
    };
    let writer!: QueuedWriter;
    const sock = await Bun.connect({
      unix: socketPath,
      socket: {
        data(_s, chunk) {
          const text = typeof chunk === "string" ? chunk : decoder.decode(chunk, { stream: true });
          if (text.indexOf("\n") < 0) {
            chunks.push(text);
            return;
          }
          const combined = chunks.length === 0 ? text : `${chunks.join("")}${text}`;
          chunks.length = 0;
          let start = 0;
          for (;;) {
            const nl = combined.indexOf("\n", start);
            if (nl < 0) {
              if (start < combined.length) chunks.push(combined.slice(start));
              break;
            }
            const line = combined.slice(start, nl);
            start = nl + 1;
            if (line.length === 0) continue;
            const msg = JSON.parse(line) as
              | { readonly id: number; readonly role: "owner" | "waited" }
              | { readonly id: number; readonly role: "hit"; readonly value: string }
              | { readonly id: number; readonly value: string | null };
            if ("role" in msg) {
              const resolve = pendingClaims.get(msg.id);
              if (resolve !== undefined) {
                pendingClaims.delete(msg.id);
                resolve(msg.role === "hit" ? { role: "hit", value: msg.value } : { role: msg.role });
              }
            } else {
              const resolve = pendingGets.get(msg.id);
              if (resolve !== undefined) {
                pendingGets.delete(msg.id);
                resolve(msg.value);
              }
            }
          }
        },
        drain() {
          writer.onDrain();
        },
        close: failAll,
        error: failAll,
      },
    });
    writer = makeQueuedWriter(sock);
    sock.unref();
    const client: CacheGateClient = {
      claim(key) {
        return new Promise((resolve) => {
          const id = nextId++;
          pendingClaims.set(id, resolve);
          try {
            writer.write(`${JSON.stringify({ op: "claim", id, key })}\n`);
          } catch {
            pendingClaims.delete(id);
            resolve({ role: "owner" });
          }
        });
      },
      release(key) {
        try {
          writer.write(`${JSON.stringify({ op: "release", key })}\n`);
        } catch {
        }
      },
      put(key, value) {
        try {
          writer.write(`${JSON.stringify({ op: "put", key, value })}\n`);
        } catch {
        }
      },
      get(key) {
        return new Promise((resolve) => {
          const id = nextId++;
          pendingGets.set(id, resolve);
          try {
            writer.write(`${JSON.stringify({ op: "get", id, key })}\n`);
          } catch {
            pendingGets.delete(id);
            resolve(null);
          }
        });
      },
      close() {
        try {
          sock.end();
        } catch {
        }
      },
    };
    gateClientActive = client;
    return client;
  })();
  try {
    return await gateClientPromise;
  } catch {
    gateClientPromise = null;
    throw new Error("cache gate unavailable");
  }
}

export async function singleFlight<T>(key: string, tryRead: () => T | null, compute: () => Promise<T>): Promise<T> {
  const fast = tryRead();
  if (fast !== null) return fast;
  await waitInflight(key);
  const afterLocal = tryRead();
  if (afterLocal !== null) return afterLocal;
  return runInflight(key, async () => {
    const again = tryRead();
    if (again !== null) return again;
    const sockPath = process.env.SSOT_CACHE_SOCKET?.trim();
    if (sockPath && sockPath.length > 0) {
      let client: CacheGateClient | null = null;
      try {
        client = await getGateClient(sockPath);
      } catch {
        client = null;
      }
      if (client !== null) {
        for (let attempt = 0; attempt < 2; attempt++) {
          const reply = await client.claim(key);
          if (reply.role === "hit") {
            cacheMemPut(key, reply.value);
            const hit = tryRead();
            if (hit !== null) return hit;
            return compute();
          }
          if (reply.role === "waited") {
            const hit = tryRead();
            if (hit !== null) return hit;
            continue;
          }
          try {
            const hit = tryRead();
            if (hit !== null) return hit;
            return await compute();
          } finally {
            client.release(key);
          }
        }
      }
    }
    return compute();
  });
}

export interface ProfileStat {
  hits: number;
  misses: number;
  hitMs: number;
  missMs: number;
}

const profileStats = new Map<string, ProfileStat>();

export function recordProfile(name: string, hit: boolean, ms: number): void {
  if (process.env.SSOT_PROFILE !== "1") return;
  let stat = profileStats.get(name);
  if (stat === undefined) {
    stat = { hits: 0, misses: 0, hitMs: 0, missMs: 0 };
    profileStats.set(name, stat);
  }
  if (hit) {
    stat.hits++;
    stat.hitMs += ms;
  } else {
    stat.misses++;
    stat.missMs += ms;
  }
}

export interface SlowEvent {
  readonly kind: string;
  readonly ms: number;
  readonly label: string;
}

const slowEvents: SlowEvent[] = [];

export function recordSlow(kind: string, ms: number, label: string): void {
  if (process.env.SSOT_PROFILE !== "1" || ms < 50) return;
  slowEvents.push({ kind, ms: Math.round(ms), label });
}

export function snapshotSlow(): readonly SlowEvent[] {
  return slowEvents;
}

export function snapshotProfile(): Readonly<Record<string, ProfileStat>> {
  return Object.fromEntries(profileStats);
}
