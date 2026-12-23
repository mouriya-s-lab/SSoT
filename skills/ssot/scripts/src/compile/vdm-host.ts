import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync } from "node:fs";
import { basename, delimiter, dirname, join } from "node:path";
import { cacheEnabled, cacheGet, cacheMemPut, cachePut, recordProfile, runInflight, waitInflight } from "../cache";
import { assertNever } from "../diag";
import { DATA, jdkTool, vdmClasspath } from "../install";
import { stripVdmComments } from "../vdm-lex";

const HELPERS = ["Vdm.java", "Explore.java", "Candidates.java"].map((name) => join(import.meta.dir, "..", "..", "java", name));

export const DEADLINE_MS = 300_000;

let classes: Promise<string> | null = null;

async function compileHelper(): Promise<string> {
  const classpath = vdmClasspath();
  const hasher = new Bun.CryptoHasher("sha256");
  for (const file of [...HELPERS, ...classpath.split(delimiter)]) hasher.update(await Bun.file(file).arrayBuffer());
  const root = join(DATA, "vdm-classes");
  const dir = join(root, hasher.digest("hex"));
  if (existsSync(dir)) return dir;
  const javac = jdkTool("javac");
  mkdirSync(root, { recursive: true });
  const build = mkdtempSync(join(root, ".build-"));
  try {
    const built = Bun.spawnSync([javac, "-cp", classpath, "-d", build, ...HELPERS], { stdout: "pipe", stderr: "pipe" });
    if (built.exitCode !== 0) throw new Error(`javac failed to compile the VDM helper (exit ${built.exitCode}): ${built.stderr.toString().trim()}`);
    try {
      renameSync(build, dir);
    } catch (e) {
      if (!existsSync(dir)) throw e;
    }
    return dir;
  } finally {
    rmSync(build, { recursive: true, force: true });
  }
}

const HELPER_HEAP = "-Xmx2g";

export async function vdmClassesDir(): Promise<string> {
  classes ??= compileHelper();
  return classes;
}

const liveVdmPids = new Set<number>();

function killVdmGroup(pid: number): void {
  try {
    process.kill(-pid, "SIGKILL");
  } catch (e) {
    if (!(e instanceof Error && "code" in e && (e.code === "ESRCH" || e.code === "EPERM"))) throw e;
  }
}

process.on("exit", () => {
  for (const pid of liveVdmPids) killVdmGroup(pid);
});

class VdmWorker {
  readonly proc: ReturnType<typeof Bun.spawn<"pipe", "pipe", "ignore">>;
  readonly pid: number;
  readonly c2: boolean;
  alive = true;
  private chunks: string[] = [];
  private pending: { readonly resolve: (line: string) => void; readonly reject: (err: Error) => void } | null = null;

  constructor(cp: string, processorCount?: number, extraEnv?: Record<string, string>, c2 = true) {
    this.c2 = c2;
    const procs = processorCount ?? (process.env.SSOT_VDM_LOW_THREADS === "1" ? 2 : null);
    const tierArgs = c2 ? [] : ["-XX:TieredStopAtLevel=1"];
    const jvmArgs = procs !== null
      ? [HELPER_HEAP, "-Xms256m", "-XX:+UseSerialGC", ...tierArgs, `-XX:ActiveProcessorCount=${procs}`]
      : [HELPER_HEAP, "-XX:+UseSerialGC", ...tierArgs];
    this.proc = Bun.spawn([jdkTool("java"), ...jvmArgs, "-cp", cp, "Vdm", "server"], {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "ignore",
      detached: true,
      env: extraEnv ? { ...process.env, ...extraEnv } : undefined,
    });
    this.pid = this.proc.pid;
    liveVdmPids.add(this.pid);
    this.proc.unref();
    void this.pump();
  }

  private async pump(): Promise<void> {
    const reader = this.proc.stdout.getReader();
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const text = decoder.decode(value, { stream: true });
        if (text.indexOf("\n") < 0) {
          this.chunks.push(text);
          continue;
        }
        const combined = this.chunks.length === 0 ? text : `${this.chunks.join("")}${text}`;
        this.chunks.length = 0;
        let start = 0;
        for (;;) {
          const nl = combined.indexOf("\n", start);
          if (nl < 0) {
            if (start < combined.length) this.chunks.push(combined.slice(start));
            break;
          }
          const line = combined.slice(start, nl).replace(/\r$/, "");
          start = nl + 1;
          const p = this.pending;
          this.pending = null;
          if (p !== null) p.resolve(line);
        }
      }
    } catch {
    } finally {
      this.alive = false;
      liveVdmPids.delete(this.pid);
      const code = await this.proc.exited.catch(() => -1);
      const p = this.pending;
      this.pending = null;
      if (p !== null) p.reject(new Error(`Vdm.java exited with code ${code}`));
    }
  }

  kill(): void {
    this.alive = false;
    liveVdmPids.delete(this.pid);
    killVdmGroup(this.pid);
    const p = this.pending;
    this.pending = null;
    if (p !== null) p.reject(new Error("Vdm.java terminated"));
  }

  request(args: readonly string[], stdin: string | undefined, deadlineMs: number): Promise<HelperRun<string>> {
    if (!this.alive) return Promise.reject(new Error("Vdm.java worker unavailable"));
    const started = performance.now();
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.pending = null;
        this.kill();
        resolve({ kind: "deadline" });
      }, deadlineMs);
      this.pending = {
        resolve: (line) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (performance.now() - started > deadlineMs) resolve({ kind: "deadline" });
          else resolve({ kind: "done", value: line });
        },
        reject: (err) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          reject(err);
        },
      };
      try {
        const payload = `${JSON.stringify([stdin ?? "", ...args])}\n`;
        this.proc.stdin.write(payload);
        this.proc.stdin.flush();
      } catch (err) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.pending = null;
          this.kill();
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      }
    });
  }
}

const idleWorkers: VdmWorker[] = [];
const allWorkers = new Set<VdmWorker>();
const workerWaiters: (() => void)[] = [];
let creatingWorkers = 0;

function maxVdmWorkers(): number {
  const env = Number(process.env.SSOT_VDM_WORKERS);
  return Number.isFinite(env) && env >= 1 ? Math.floor(env) : 2;
}

async function acquireWorker(): Promise<VdmWorker> {
  for (;;) {
    while (idleWorkers.length > 0) {
      const w = idleWorkers.pop()!;
      if (w.alive) return w;
      allWorkers.delete(w);
    }
    if (allWorkers.size + creatingWorkers < maxVdmWorkers()) {
      creatingWorkers++;
      try {
        const cp = `${await vdmClassesDir()}${delimiter}${vdmClasspath()}`;
        const w = new VdmWorker(cp);
        allWorkers.add(w);
        return w;
      } finally {
        creatingWorkers--;
      }
    }
    const { promise, resolve } = Promise.withResolvers<void>();
    workerWaiters.push(resolve);
    await promise;
  }
}

function releaseWorker(w: VdmWorker): void {
  if (w.alive) idleWorkers.push(w);
  else allWorkers.delete(w);
  const next = workerWaiters.shift();
  if (next !== undefined) next();
}

export function shutdownVdmPool(): void {
  for (const w of allWorkers) w.kill();
  allWorkers.clear();
  idleWorkers.length = 0;
  closeBrokerClient();
}

type BrokerRun =
  | { readonly kind: "done"; readonly value: string; readonly cached?: boolean }
  | { readonly kind: "encoded"; readonly value: string; readonly fresh?: boolean }
  | { readonly kind: "deadline" };

interface BrokerClient {
  readonly send: (args: readonly string[], stdin: string | undefined, deadlineMs: number, cacheKey?: string) => Promise<BrokerRun>;
  readonly close: () => void;
}

let brokerClientPromise: Promise<BrokerClient> | null = null;
let brokerClientActive: BrokerClient | null = null;

function closeBrokerClient(): void {
  if (brokerClientActive !== null) {
    brokerClientActive.close();
    brokerClientActive = null;
  }
  brokerClientPromise = null;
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

async function getBrokerClient(socketPath: string): Promise<BrokerClient> {
  if (brokerClientPromise !== null) return brokerClientPromise;
  brokerClientPromise = (async () => {
    let nextId = 1;
    const chunks: string[] = [];
    const decoder = new TextDecoder();
    const pending = new Map<number, { readonly resolve: (run: BrokerRun) => void; readonly reject: (err: Error) => void }>();
    const failAll = (err: Error): void => {
      for (const p of pending.values()) p.reject(err);
      pending.clear();
      brokerClientPromise = null;
      brokerClientActive = null;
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
              | { readonly id: number; readonly kind: "done"; readonly value: string; readonly cached?: boolean }
              | { readonly id: number; readonly kind: "encoded"; readonly value: string; readonly fresh?: boolean }
              | { readonly id: number; readonly kind: "deadline" }
              | { readonly id: number; readonly kind: "error"; readonly message: string };
            const waiter = pending.get(msg.id);
            if (waiter === undefined) continue;
            pending.delete(msg.id);
            if (msg.kind === "done") waiter.resolve({ kind: "done", value: msg.value, cached: msg.cached });
            else if (msg.kind === "encoded") waiter.resolve({ kind: "encoded", value: msg.value, fresh: msg.fresh });
            else if (msg.kind === "deadline") waiter.resolve({ kind: "deadline" });
            else waiter.reject(new Error(msg.message));
          }
        },
        drain() {
          writer.onDrain();
        },
        close() {
          failAll(new Error("VDM broker connection closed"));
        },
        error(_s, err) {
          failAll(err instanceof Error ? err : new Error(String(err)));
        },
      },
    });
    writer = makeQueuedWriter(sock);
    sock.unref();
    const client: BrokerClient = {
      send(args, stdin, deadlineMs, cacheKey) {
        return new Promise((resolve, reject) => {
          const id = nextId++;
          pending.set(id, { resolve, reject });
          const payload = `${JSON.stringify(cacheKey === undefined ? { id, args, stdin, deadlineMs } : { id, args, stdin, deadlineMs, cacheKey })}\n`;
          try {
            writer.write(payload);
          } catch (err) {
            pending.delete(id);
            reject(err instanceof Error ? err : new Error(String(err)));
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
    brokerClientActive = client;
    return client;
  })();
  try {
    return await brokerClientPromise;
  } catch (err) {
    brokerClientPromise = null;
    throw err;
  }
}

async function requestVdm(args: readonly string[], stdin: string | undefined, deadlineMs: number, cacheKey?: string): Promise<BrokerRun> {
  const sock = process.env.SSOT_VDM_SOCKET?.trim();
  if (sock && sock.length > 0) {
    const client = await getBrokerClient(sock);
    return client.send(args, stdin, deadlineMs, cacheKey);
  }
  const worker = await acquireWorker();
  try {
    return await worker.request(args, stdin, deadlineMs);
  } finally {
    releaseWorker(worker);
  }
}

export interface BrokerProfile {
  readonly commands: Readonly<Record<string, { readonly count: number; readonly ms: number; readonly dedupHits: number }>>;
  readonly slowest: readonly { readonly cmd: string; readonly ms: number; readonly label: string }[];
}

export interface VdmBroker {
  readonly pids: () => readonly number[];
  readonly profile: () => BrokerProfile;
  readonly close: () => void;
}

function encodeBrokerResult(raw: string, args: readonly string[]): string | null {
  const cmd = args[0];
  if (cmd === undefined || !CACHEABLE_VDM_COMMANDS.has(cmd)) return null;
  const files = args.slice(1).filter((a) => !a.startsWith("--"));
  if (files.length === 0) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed === "object" && parsed !== null && "kind" in parsed && (parsed as { kind?: unknown }).kind === "error") {
      return null;
    }
    const commentInvariant = COMMENT_INVARIANT_COMMANDS.has(cmd);
    const normalized = commentInvariant ? files.map((f) => normalizeVdmLineComments(readFileSync(f, "utf8"))) : null;
    return encodeVdmCache(raw, parsed, { key: "", files, normalized });
  } catch {
    return null;
  }
}

export async function startVdmBroker(socketPath: string, workerCount: number, cacheDir?: string | null): Promise<VdmBroker> {
  const cp = `${await vdmClassesDir()}${delimiter}${vdmClasspath()}`;
  const extraEnv = cacheDir ? { SSOT_CACHE_DIR: cacheDir } : undefined;
  const idle: VdmWorker[] = [];
  const all = new Set<VdmWorker>();
  const fastWaiters: (() => void)[] = [];
  const slowWaiters: (() => void)[] = [];
  const brokerEncoded = new Map<string, string>();
  const brokerInflight = new Map<string, Promise<BrokerRun>>();
  const cmdStats = new Map<string, { count: number; ms: number; dedupHits: number }>();
  const slowCalls: { readonly cmd: string; readonly ms: number; readonly label: string }[] = [];
  const profileOn = process.env.SSOT_PROFILE === "1";
  let creating = 0;
  let closed = false;

  const statOf = (cmd: string) => {
    let s = cmdStats.get(cmd);
    if (s === undefined) {
      s = { count: 0, ms: 0, dedupHits: 0 };
      cmdStats.set(cmd, s);
    }
    return s;
  };

  const spawnOne = (c2: boolean): VdmWorker => {
    const w = new VdmWorker(cp, c2 ? 2 : 1, extraEnv, c2);
    all.add(w);
    return w;
  };

  const eagerCount = Math.min(3, workerCount);
  for (let i = 0; i < eagerCount; i++) idle.push(spawnOne(false));
  const maxSlow = Math.max(1, workerCount - 1);
  let slowActive = 0;
  const workerAffinity = new Map<VdmWorker, string>();

  const acquire = async (fast: boolean, affinity: string): Promise<VdmWorker> => {
    for (;;) {
      if (closed) throw new Error("VDM broker closed");
      if (fast || slowActive < maxSlow) {
        for (let i = idle.length - 1; i >= 0; i--) {
          if (!idle[i]!.alive) {
            const dead = idle.splice(i, 1)[0]!;
            all.delete(dead);
            workerAffinity.delete(dead);
          }
        }
        const pickIndex = (): number => {
          if (idle.length === 0) return -1;
          for (let i = idle.length - 1; i >= 0; i--) if (affinity.length > 0 && workerAffinity.get(idle[i]!) === affinity) return i;
          return idle.length - 1;
        };
        const idx = pickIndex();
        if (idx >= 0) {
          const w = idle.splice(idx, 1)[0]!;
          if (!fast) slowActive++;
          return w;
        }
        if (all.size + creating < workerCount) {
          creating++;
          try {
            const w = spawnOne(false);
            if (!fast) slowActive++;
            return w;
          } finally {
            creating--;
          }
        }
      }
      const { promise, resolve } = Promise.withResolvers<void>();
      if (fast) fastWaiters.push(resolve);
      else slowWaiters.push(resolve);
      await promise;
    }
  };

  const release = (w: VdmWorker, fast: boolean, affinity: string): void => {
    if (!fast) slowActive--;
    if (w.alive && !closed) {
      if (affinity.length > 0) workerAffinity.set(w, affinity);
      idle.push(w);
    } else {
      all.delete(w);
      workerAffinity.delete(w);
      if (w.alive) w.kill();
    }
    const next = fastWaiters.shift() ?? (slowActive < maxSlow ? slowWaiters.shift() : undefined);
    if (next !== undefined) next();
  };

  const server = Bun.listen<{ chunks: string[]; decoder: TextDecoder; writer: QueuedWriter }>({
    unix: socketPath,
    socket: {
      open(socket) {
        socket.data = { chunks: [], decoder: new TextDecoder(), writer: makeQueuedWriter(socket) };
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
          const req = JSON.parse(line) as { readonly id: number; readonly args: readonly string[]; readonly stdin?: string; readonly deadlineMs: number; readonly cacheKey?: string };
          const cmd = req.args[0] ?? "?";
          const fast = cmd !== "obligations";
          const affinity = req.args.slice(1).filter((a) => !a.startsWith("--")).join("\0");
          void (async () => {
            let reply: string;
            try {
              const ck = req.cacheKey;
              if (ck !== undefined) {
                const mem = brokerEncoded.get(ck);
                if (mem !== undefined) {
                  if (profileOn) statOf(cmd).dedupHits++;
                  reply = JSON.stringify({ id: req.id, kind: "encoded", value: mem });
                  try { socket.data.writer.write(`${reply}\n`); } catch {}
                  return;
                }
                const pending = brokerInflight.get(ck);
                if (pending !== undefined) {
                  const shared = await pending;
                  if (shared.kind === "encoded") {
                    if (profileOn) statOf(cmd).dedupHits++;
                    reply = JSON.stringify({ id: req.id, kind: "encoded", value: shared.value });
                    try { socket.data.writer.write(`${reply}\n`); } catch {}
                    return;
                  }
                }
              }
              const runOnJvm = async (): Promise<{ readonly raw: HelperRun<string>; readonly encoded: string | null }> => {
                const worker = await acquire(fast, affinity);
                try {
                  const t0 = performance.now();
                  const run = await worker.request(req.args, req.stdin, req.deadlineMs);
                  const ms = performance.now() - t0;
                  if (profileOn) {
                    const st = statOf(cmd);
                    st.count++;
                    st.ms += ms;
                    if (ms >= 80) {
                      const flags = req.args.slice(1).filter((a) => a.startsWith("--")).join(" ");
                      const fnames = req.args.slice(1).filter((a) => !a.startsWith("--")).map((f) => basename(f)).join(",");
                      slowCalls.push({ cmd, ms: Math.round(ms), label: `${flags ? `${flags} ` : ""}${fnames}` });
                    }
                  }
                  const encoded = run.kind === "done" && ck !== undefined ? encodeBrokerResult(run.value, req.args) : null;
                  if (encoded !== null && ck !== undefined) {
                    if (brokerEncoded.size >= 4096) brokerEncoded.clear();
                    brokerEncoded.set(ck, encoded);
                  }
                  return { raw: run, encoded };
                } finally {
                  release(worker, fast, affinity);
                }
              };
              let res: { readonly raw: HelperRun<string>; readonly encoded: string | null };
              if (ck !== undefined) {
                const slot = Promise.withResolvers<BrokerRun>();
                brokerInflight.set(ck, slot.promise);
                try {
                  res = await runOnJvm();
                  if (res.encoded !== null) slot.resolve({ kind: "encoded", value: res.encoded });
                  else if (res.raw.kind === "deadline") slot.resolve({ kind: "deadline" });
                  else slot.resolve({ kind: "done", value: res.raw.value });
                } catch (err) {
                  slot.resolve({ kind: "deadline" });
                  throw err;
                } finally {
                  if (brokerInflight.get(ck) === slot.promise) brokerInflight.delete(ck);
                }
              } else {
                res = await runOnJvm();
              }
              reply = res.encoded !== null
                ? JSON.stringify({ id: req.id, kind: "encoded", value: res.encoded, fresh: true })
                : res.raw.kind === "done"
                  ? JSON.stringify({ id: req.id, kind: "done", value: res.raw.value })
                  : JSON.stringify({ id: req.id, kind: "deadline" });
            } catch (err) {
              reply = JSON.stringify({ id: req.id, kind: "error", message: err instanceof Error ? err.message : String(err) });
            }
            try {
              socket.data.writer.write(`${reply}\n`);
            } catch {
            }
          })();
        }
      },
      close() {},
      error() {},
    },
  });

  return {
    pids() {
      return [...all].map((w) => w.pid);
    },
    profile() {
      return {
        commands: Object.fromEntries([...cmdStats.entries()].map(([k, v]) => [k, { count: v.count, ms: Math.round(v.ms), dedupHits: v.dedupHits }])),
        slowest: [...slowCalls].sort((a, b) => b.ms - a.ms).slice(0, 20),
      };
    },
    close() {
      closed = true;
      try {
        server.stop(true);
      } catch {
      }
      for (const w of all) w.kill();
      all.clear();
      idle.length = 0;
      rmSync(socketPath, { force: true });
    },
  };
}

export type HelperRun<T> = { readonly kind: "done"; readonly value: T } | { readonly kind: "deadline" };

const CACHEABLE_VDM_COMMANDS: ReadonlySet<string> = new Set(["project", "init", "questions", "obligations", "samples", "loose", "examples", "eval"]);
const COMMENT_INVARIANT_COMMANDS: ReadonlySet<string> = new Set(["project", "init", "questions", "obligations", "samples", "loose", "eval"]);

interface NormalizedVdmFile {
  readonly canonical: string;
  readonly origLines: readonly number[];
  readonly origToCode: ReadonlyMap<number, number>;
}

export function normalizeVdmLineComments(text: string): NormalizedVdmFile {
  const lines = text.split("\n");
  const codeLines: string[] = [];
  const origLines: number[] = [];
  const origToCode = new Map<number, number>();
  let inBlock = false;
  for (let idx = 0; idx < lines.length; idx++) {
    const raw = lines[idx]!;
    let inString = false;
    let inChar = false;
    let cut = raw.length;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i]!;
      const next = raw[i + 1];
      if (inBlock) {
        if (ch === "*" && next === "/") {
          inBlock = false;
          i++;
        }
        continue;
      }
      if (inString) {
        if (ch === "\\") { i++; continue; }
        if (ch === '"') inString = false;
        continue;
      }
      if (inChar) {
        if (ch === "\\") { i++; continue; }
        if (ch === "'") inChar = false;
        continue;
      }
      if (ch === '"') { inString = true; continue; }
      if (ch === "'") { inChar = true; continue; }
      if (ch === "/" && next === "*") { inBlock = true; i++; continue; }
      if (ch === "-" && next === "-") { cut = i; break; }
    }
    const stripped = raw.slice(0, cut).trimEnd();
    if (stripped.trim().length > 0) {
      const codeIdx = origLines.length;
      origLines.push(idx + 1);
      origToCode.set(idx + 1, codeIdx);
      codeLines.push(stripped);
    }
  }
  return { canonical: codeLines.join("\n"), origLines, origToCode };
}

interface VdmCacheSpec {
  readonly key: string;
  readonly files: readonly string[];
  readonly normalized: readonly NormalizedVdmFile[] | null;
}

async function vdmCacheSpec(args: readonly string[], deadlineMs: number, stdin: string | undefined): Promise<VdmCacheSpec | null> {
  if (!cacheEnabled() || deadlineMs < DEADLINE_MS) return null;
  const cmd = args[0];
  if (cmd === undefined || !CACHEABLE_VDM_COMMANDS.has(cmd)) return null;
  if (cmd !== "eval" && stdin !== undefined) return null;
  const flags: string[] = [];
  const files: string[] = [];
  for (const arg of args.slice(1)) {
    if (arg.startsWith("--")) flags.push(arg);
    else files.push(arg);
  }
  if (files.length === 0) return null;
  const commentInvariant = COMMENT_INVARIANT_COMMANDS.has(cmd);
  try {
    const hasher = new Bun.CryptoHasher("sha256");
    hasher.update(commentInvariant ? "vdm-ci-v1\0" : "vdm-v1\0");
    hasher.update(basename(await vdmClassesDir()));
    hasher.update("\0");
    hasher.update(cmd);
    hasher.update("\0");
    for (const flag of [...flags].sort()) {
      if (flag.startsWith("--samples=")) {
        hasher.update("--samples=\0");
        hasher.update(readFileSync(flag.slice("--samples=".length)));
        hasher.update("\0");
      } else {
        hasher.update(flag);
        hasher.update("\0");
      }
    }
    const normalized: NormalizedVdmFile[] = [];
    for (const file of files) {
      hasher.update(`${basename(dirname(file))}/${basename(file)}\0`);
      if (commentInvariant) {
        const norm = normalizeVdmLineComments(readFileSync(file, "utf8"));
        normalized.push(norm);
        hasher.update(norm.canonical);
      } else {
        hasher.update(readFileSync(file));
      }
      hasher.update("\0");
    }
    if (stdin !== undefined) {
      hasher.update("stdin\0");
      hasher.update(stdin);
      hasher.update("\0");
    }
    return { key: `vdm-${hasher.digest("hex")}`, files, normalized: commentInvariant ? normalized : null };
  } catch {
    return null;
  }
}

function fileIndexMap(files: readonly string[]): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i < files.length; i++) {
    const file = files[i]!;
    map.set(file, i);
    try {
      const real = realpathSync(file);
      if (real !== file) map.set(real, i);
    } catch {
    }
  }
  return map;
}

function mapLocations(node: unknown, transform: (loc: Record<string, unknown>) => boolean): boolean {
  if (Array.isArray(node)) {
    for (const item of node) if (!mapLocations(item, transform)) return false;
    return true;
  }
  if (node === null || typeof node !== "object") return true;
  const rec = node as Record<string, unknown>;
  if (typeof rec.file === "string" && typeof rec.line === "number" && typeof rec.col === "number") {
    if (!transform(rec)) return false;
  }
  for (const val of Object.values(rec)) {
    if (!mapLocations(val, transform)) return false;
  }
  return true;
}

function encodeVdmCache(raw: string, value: unknown, spec: VdmCacheSpec): string | null {
  if (spec.normalized !== null) {
    const clone = JSON.parse(raw) as unknown;
    const byPath = fileIndexMap(spec.files);
    const ok = mapLocations(clone, (loc) => {
      const idx = byPath.get(loc.file as string);
      if (idx === undefined) return true;
      const codeIdx = spec.normalized![idx]!.origToCode.get(loc.line as number);
      if (codeIdx === undefined) return false;
      if (typeof loc.endLine === "number") {
        const endCodeIdx = spec.normalized![idx]!.origToCode.get(loc.endLine);
        if (endCodeIdx === undefined) return false;
        loc.endLine = endCodeIdx;
      }
      loc.file = `__SSOT_VDM_FILE_${idx}__`;
      loc.line = codeIdx;
      return true;
    });
    if (!ok) return null;
    raw = JSON.stringify(clone);
  }
  const replacements: { readonly literal: string; readonly token: string }[] = [];
  for (let i = 0; i < spec.files.length; i++) {
    const file = spec.files[i]!;
    const token = `__SSOT_VDM_FILE_${i}__`;
    const lit = JSON.stringify(file).slice(1, -1);
    replacements.push({ literal: lit, token });
    try {
      const real = realpathSync(file);
      if (real !== file) replacements.push({ literal: JSON.stringify(real).slice(1, -1), token });
    } catch {
    }
  }
  replacements.sort((a, b) => b.literal.length - a.literal.length);
  let out = raw;
  for (const { literal, token } of replacements) out = out.replaceAll(literal, token);
  void value;
  return out;
}

function decodeVdmCache<T>(raw: string, spec: VdmCacheSpec): T | null {
  if (spec.normalized !== null) {
    const parsed = JSON.parse(raw) as unknown;
    const files = spec.files;
    const normalized = spec.normalized;
    const tokenRe = /^__SSOT_VDM_FILE_(\d+)__$/;
    const hasToken = raw.includes("__SSOT_VDM_FILE_");
    const restoreStr = (value: string): string => {
      if (!hasToken || !value.includes("__SSOT_VDM_FILE_")) return value;
      const exact = tokenRe.exec(value);
      if (exact !== null) return files[Number(exact[1])] ?? value;
      let out = value;
      for (let i = 0; i < files.length; i++) out = out.replaceAll(`__SSOT_VDM_FILE_${i}__`, files[i]!);
      return out;
    };
    const walk = (node: unknown): boolean => {
      if (Array.isArray(node)) {
        for (let i = 0; i < node.length; i++) {
          const item = node[i];
          if (typeof item === "string") node[i] = restoreStr(item);
          else if (!walk(item)) return false;
        }
        return true;
      }
      if (node === null || typeof node !== "object") return true;
      const rec = node as Record<string, unknown>;
      if (typeof rec.file === "string" && typeof rec.line === "number" && typeof rec.col === "number") {
        const m = tokenRe.exec(rec.file);
        if (m !== null) {
          const idx = Number(m[1]);
          const line = normalized[idx]?.origLines[rec.line];
          if (line === undefined) return false;
          if (typeof rec.endLine === "number") {
            const endLine = normalized[idx]?.origLines[rec.endLine];
            if (endLine === undefined) return false;
            rec.endLine = endLine;
          }
          rec.file = files[idx]!;
          rec.line = line;
        }
      }
      for (const key of Object.keys(rec)) {
        const val = rec[key];
        if (typeof val === "string") rec[key] = restoreStr(val);
        else if (!walk(val)) return false;
      }
      return true;
    };
    return walk(parsed) ? (parsed as T) : null;
  }
  let out = raw;
  for (let i = 0; i < spec.files.length; i++) {
    out = out.replaceAll(`__SSOT_VDM_FILE_${i}__`, JSON.stringify(spec.files[i]!).slice(1, -1));
  }
  return JSON.parse(out) as T;
}

export async function runHelper<T>(args: readonly string[], deadlineMs: number, stdin?: string): Promise<HelperRun<T>> {
  const t0 = performance.now();
  const cmdName = `vdm:${args[0] ?? "?"}`;
  const spec = await vdmCacheSpec(args, deadlineMs, stdin);
  if (spec !== null) {
    const tryHit = (): HelperRun<T> | null => {
      const hit = cacheGet(spec.key);
      if (hit === null) return null;
      try {
        const decoded = decodeVdmCache<T>(hit, spec);
        return decoded !== null ? { kind: "done", value: decoded } : null;
      } catch {
        return null;
      }
    };
    const immediate = tryHit();
    if (immediate !== null) {
      recordProfile(cmdName, true, performance.now() - t0);
      return immediate;
    }
    await waitInflight(spec.key);
    const afterWait = tryHit();
    if (afterWait !== null) {
      recordProfile(cmdName, true, performance.now() - t0);
      return afterWait;
    }
    return runInflight(spec.key, async () => {
      const again = tryHit();
      if (again !== null) {
        recordProfile(cmdName, true, performance.now() - t0);
        return again;
      }
      const run = await requestVdm(args, stdin, deadlineMs, spec.key);
      if (run.kind === "encoded") {
        const decoded = decodeVdmCache<T>(run.value, spec);
        if (decoded !== null) {
          cacheMemPut(spec.key, run.value);
          recordProfile(cmdName, run.fresh !== true, performance.now() - t0);
          return { kind: "done", value: decoded };
        }
        const retry = await requestVdm(args, stdin, deadlineMs);
        recordProfile(cmdName, false, performance.now() - t0);
        if (retry.kind === "deadline") return retry;
        const val = JSON.parse(retry.value) as T;
        return { kind: "done", value: val };
      }
      recordProfile(cmdName, false, performance.now() - t0);
      if (run.kind === "deadline") return run;
      const value = JSON.parse(run.value) as T;
      if (run.cached !== true && !(typeof value === "object" && value !== null && "kind" in value && (value as { kind?: unknown }).kind === "error")) {
        const encoded = encodeVdmCache(run.value, value, spec);
        if (encoded !== null) cachePut(spec.key, encoded);
      }
      return { kind: "done", value };
    });
  }
  const run = await requestVdm(args, stdin, deadlineMs);
  recordProfile(cmdName, false, performance.now() - t0);
  if (run.kind === "deadline") return run;
  const value = JSON.parse(run.value) as T;
  return { kind: "done", value };
}

export async function helper<T>(args: readonly string[], stdin?: string): Promise<T> {
  const run = await runHelper<T>(args, DEADLINE_MS, stdin);
  switch (run.kind) {
    case "done":
      return run.value;
    case "deadline":
      throw new Error(`Vdm.java exceeded deadline ${DEADLINE_MS / 1000}s and was terminated`);
    default:
      return assertNever(run);
  }
}

export const healthyFileSets = new Set<string>();

export function fileSetDigest(files: readonly string[]): string | null {
  try {
    const hasher = new Bun.CryptoHasher("sha256");
    for (const file of files) {
      hasher.update(`${basename(dirname(file))}/${basename(file)}\0`);
      hasher.update(readFileSync(file));
      hasher.update("\0");
    }
    return hasher.digest("hex");
  } catch {
    return null;
  }
}

export interface ModuleClosure {
  readonly module: string;
  readonly files: readonly string[];
}

export function moduleClosures(files: readonly string[]): readonly ModuleClosure[] | null {
  if (files.length <= 1) return null;
  const modToFile = new Map<string, string>();
  const modImports = new Map<string, readonly string[]>();
  const order: string[] = [];
  for (const file of files) {
    let text: string;
    try {
      text = stripVdmComments(readFileSync(file, "utf8"));
    } catch {
      return null;
    }
    const modMatches = [...text.matchAll(/\bmodule\s+([A-Za-z][A-Za-z0-9_]*)\b/g)];
    if (modMatches.length !== 1) return null;
    const mod = modMatches[0]![1]!;
    if (modToFile.has(mod)) return null;
    modToFile.set(mod, file);
    order.push(mod);
    const header = text.match(/\bimports\b([\s\S]*?)\b(?:exports|definitions)\b/);
    const imps = header ? [...header[1]!.matchAll(/\bfrom\s+([A-Za-z][A-Za-z0-9_]*)\b/g)].map((m) => m[1]!) : [];
    modImports.set(mod, imps);
  }
  const closures: ModuleClosure[] = [];
  for (const mod of order) {
    const visited = new Set<string>();
    const stack = [mod];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      if (visited.has(cur)) continue;
      if (!modToFile.has(cur)) return null;
      visited.add(cur);
      for (const dep of modImports.get(cur) ?? []) {
        if (!modToFile.has(dep)) return null;
        if (!visited.has(dep)) stack.push(dep);
      }
    }
    const subset = files.filter((f) => {
      for (const m of visited) if (modToFile.get(m) === f) return true;
      return false;
    });
    closures.push({ module: mod, files: subset });
  }
  return closures;
}

export async function runBatchedClosures<T extends { readonly ok?: boolean; readonly kind?: "error" }>(
  cmd: "obligations" | "samples" | "examples" | "loose",
  closures: readonly ModuleClosure[],
  deadlineMs: number,
): Promise<readonly T[] | null> {
  const order = closures.map((_, i) => i).sort((a, b) => closures[b]!.files.length - closures[a]!.files.length);
  const parts = new Array<HelperRun<T>>(closures.length);
  await Promise.all(
    order.map(async (idx) => {
      const c = closures[idx]!;
      parts[idx] = await runHelper<T>([cmd, `--check=${c.module}`, ...c.files], deadlineMs);
    }),
  );
  if (parts.every((p) => p.kind === "done" && p.value.kind !== "error" && p.value.ok)) {
    return parts.map((p) => (p as { readonly kind: "done"; readonly value: T }).value);
  }
  return null;
}
