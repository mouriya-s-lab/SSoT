import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { cacheEnabled, cacheGet, cachePut } from "../cache";

const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

let revision: string | null = null;
const solverRevision = (): string => {
  if (revision === null) {
    const hasher = new Bun.CryptoHasher("sha256");
    for (const file of ["route.ts", "layout.ts"]) hasher.update(readFileSync(join(import.meta.dir, file)));
    revision = hasher.digest("hex");
  }
  return revision;
};

const homeDir = (): string => {
  const base = process.env.XDG_CACHE_HOME?.trim();
  return join(base ? base : join(homedir(), ".cache"), "ssot", "layout");
};

function touch(path: string): void {
  const now = new Date();
  try {
    utimesSync(path, now, now);
  } catch {
  }
}

function read(path: string): string | null {
  try {
    const text = readFileSync(path, "utf8");
    touch(path);
    return text;
  } catch {
    return null;
  }
}

let swept = false;
function sweep(dir: string): void {
  if (swept) return;
  swept = true;
  const oldest = Date.now() - KEEP_MS;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if ((statSync(path, { throwIfNoEntry: false })?.mtimeMs ?? Infinity) < oldest) rmSync(path, { force: true });
  }
}

function write(dir: string, key: string, text: string): void {
  try {
    mkdirSync(dir, { recursive: true });
    const draft = join(dir, `.${key}.${process.pid}.tmp`);
    writeFileSync(draft, text, "utf8");
    renameSync(draft, join(dir, `${key}.json`));
    sweep(dir);
  } catch {
  }
}

export function remembered<T>(kind: "route" | "labels", input: unknown, solve: () => T): T {
  if (process.env.SSOT_NO_CACHE === "1") return solve();
  const key = `${kind}-${new Bun.CryptoHasher("sha256").update(`${solverRevision()}\0${JSON.stringify(input)}`).digest("hex")}`;
  const shared = cacheEnabled(), dir = homeDir();
  const hit = shared ? cacheGet(key) : read(join(dir, `${key}.json`));
  if (hit !== null) {
    try {
      return JSON.parse(hit) as T;
    } catch {
    }
  }
  const result = solve(), text = JSON.stringify(result);
  if (shared) cachePut(key, text, true);
  else write(dir, key, text);
  return result;
}
