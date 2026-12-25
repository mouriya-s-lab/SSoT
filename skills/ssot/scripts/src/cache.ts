import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { assertNever } from "./diag";
import { type LineSocket, connectLines, serveLines } from "./lines";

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

type GateRequest =
  | { readonly op: "claim"; readonly id: number; readonly key: string }
  | { readonly op: "release"; readonly key: string }
  | { readonly op: "put"; readonly key: string; readonly value: string }
  | { readonly op: "get"; readonly id: number; readonly key: string };

interface GatePeer {
  readonly owned: Set<string>;
}

const STORE_LIMIT = 8192;

export async function startCacheGate(socketPath: string): Promise<CacheGate> {
  const owners = new Map<string, { readonly owner: GatePeer; readonly waiters: { readonly socket: LineSocket; readonly id: number }[] }>();
  const store = new Map<string, string>();

  const releaseKey = (key: string, peer: GatePeer): void => {
    const entry = owners.get(key);
    if (entry === undefined || entry.owner !== peer) return;
    owners.delete(key);
    peer.owned.delete(key);
    const cached = store.get(key);
    const reply = cached === undefined ? { role: "waited" } : { role: "hit", value: cached };
    for (const w of entry.waiters) w.socket.send(JSON.stringify({ id: w.id, ...reply }));
  };

  const claim = (key: string, id: number, peer: GatePeer, socket: LineSocket): void => {
    const cached = store.get(key);
    if (cached !== undefined) {
      socket.send(JSON.stringify({ id, role: "hit", value: cached }));
      return;
    }
    const existing = owners.get(key);
    if (existing !== undefined) {
      existing.waiters.push({ socket, id });
      return;
    }
    owners.set(key, { owner: peer, waiters: [] });
    peer.owned.add(key);
    socket.send(JSON.stringify({ id, role: "owner" }));
  };

  return serveLines(socketPath, (socket) => {
    const peer: GatePeer = { owned: new Set() };
    return {
      line(text) {
        const msg = JSON.parse(text) as GateRequest;
        switch (msg.op) {
          case "put":
            if (store.size >= STORE_LIMIT) store.clear();
            store.set(msg.key, msg.value);
            break;
          case "get":
            socket.send(JSON.stringify({ id: msg.id, value: store.get(msg.key) ?? null }));
            break;
          case "claim":
            claim(msg.key, msg.id, peer, socket);
            break;
          case "release":
            releaseKey(msg.key, peer);
            break;
          default: assertNever(msg);
        }
      },
      closed() {
        for (const key of [...peer.owned]) releaseKey(key, peer);
      },
    };
  });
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

async function openGateClient(socketPath: string): Promise<CacheGateClient> {
  let nextId = 1;
  const pendingClaims = new Map<number, (reply: ClaimReply) => void>();
  const pendingGets = new Map<number, (value: string | null) => void>();
  const socket = await connectLines(socketPath, {
    waiting: () => pendingClaims.size > 0 || pendingGets.size > 0,
    line(text) {
      const msg = JSON.parse(text) as
        | { readonly id: number; readonly role: "owner" | "waited" }
        | { readonly id: number; readonly role: "hit"; readonly value: string }
        | { readonly id: number; readonly value: string | null };
      if ("role" in msg) {
        const resolve = pendingClaims.get(msg.id);
        pendingClaims.delete(msg.id);
        resolve?.(msg.role === "hit" ? { role: "hit", value: msg.value } : { role: msg.role });
      } else {
        const resolve = pendingGets.get(msg.id);
        pendingGets.delete(msg.id);
        resolve?.(msg.value);
      }
    },
    closed() {
      gateClientPromise = null;
      gateClientActive = null;
      for (const resolve of pendingClaims.values()) resolve({ role: "owner" });
      pendingClaims.clear();
      for (const resolve of pendingGets.values()) resolve(null);
      pendingGets.clear();
    },
  });
  return {
    claim(key) {
      return new Promise((resolve) => {
        const id = nextId++;
        pendingClaims.set(id, resolve);
        socket.send(JSON.stringify({ op: "claim", id, key }));
      });
    },
    release: (key) => socket.send(JSON.stringify({ op: "release", key })),
    put: (key, value) => socket.send(JSON.stringify({ op: "put", key, value })),
    get(key) {
      return new Promise((resolve) => {
        const id = nextId++;
        pendingGets.set(id, resolve);
        socket.send(JSON.stringify({ op: "get", id, key }));
      });
    },
    close: socket.end,
  };
}

async function getGateClient(socketPath: string): Promise<CacheGateClient> {
  gateClientPromise ??= openGateClient(socketPath);
  try {
    gateClientActive = await gateClientPromise;
    return gateClientActive;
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
