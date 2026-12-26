import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import type { LikeC4 } from "likec4";
import { executable, which } from "./proc";

export function homeDir(): string {
  return process.env.HOME || homedir();
}

export function dataDir(): string {
  return join(process.env.XDG_DATA_HOME || join(homeDir(), ".local", "share"), "ssot");
}

export function binDir(): string {
  return join(homeDir(), ".local", "bin");
}

export const DATA = dataDir();
export const BIN = binDir();
export const SETUP_GUIDE = "https://github.com/mouriya-s-lab/SSoT/blob/main/skills/ssot/references/setup.md";
export const ARTIDECK_GUIDE = "ssot serve relies on Artideck for the interactive visual workbench; ssot does not install Artideck — install it from https://artideck.dev so that 'adeck' is on PATH";

export class NotInstalled extends Error {}

export function adeckCommand(): string {
  const found = which("adeck");
  if (found === null) throw new NotInstalled(`adeck (Artideck) not found on PATH. ${ARTIDECK_GUIDE}`);
  return found;
}

function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

const HOOK_HOME = join(homedir(), ".artideck", "hook");

export function adeckHook(): string | null {
  const versions = existsSync(HOOK_HOME) ? readdirSync(HOOK_HOME).filter((v) => /^\d+\.\d+\.\d+$/.test(v)) : [];
  const newest = versions.map((v) => ({ v, bin: join(HOOK_HOME, v, "adeck-hook") })).filter((h) => executable(h.bin)).sort((x, y) => compareVersions(y.v, x.v))[0];
  return newest?.bin ?? null;
}

export interface QuintRuntime {
  readonly load: (args: Record<string, unknown>) => Promise<{ readonly isRight: () => boolean; readonly isLeft: () => boolean; readonly value: unknown }>;
  readonly parse: (loaded: unknown) => Promise<{ readonly isRight: () => boolean; readonly isLeft: () => boolean; readonly value: unknown }>;
  readonly typecheck: (parsed: unknown) => Promise<{ readonly isRight: () => boolean; readonly isLeft: () => boolean; readonly value: unknown }>;
  readonly toExpr: (prev: unknown, text: string, opts?: Record<string, unknown>) => { readonly isRight: () => boolean; readonly isLeft: () => boolean; readonly value: unknown };
  readonly mkErrorMessage: (sourceMap: unknown) => (err: unknown) => { readonly explanation: string; readonly locs: readonly { readonly source: string; readonly start: { readonly line: number; readonly col: number }; readonly end?: { readonly line: number; readonly col: number } }[] };
  readonly outputJson: (stage: unknown) => string;
  readonly compactSourceMap: (sourceMap: unknown) => unknown;
  readonly getRustEvaluatorPath: () => Promise<string>;
  readonly rustEvaluatorReplacer: (key: string, value: unknown) => unknown;
  readonly parseJsonBig: (text: string) => unknown;
  readonly reviveQuintError: (err: unknown) => unknown;
  readonly stringifyBig: (value: unknown, replacer?: (key: string, val: unknown) => unknown) => string;
  readonly quintRepl: (
    input: Readable,
    output: Writable,
    options?: {
      readonly preloadFilename?: string;
      readonly importModule?: string;
      readonly replInput?: string[];
      readonly verbosity: number;
      readonly seed?: bigint;
      readonly backend?: "typescript" | "rust";
    },
    exit?: () => void,
  ) => { readonly close: () => void };
}

let quintRuntimePromise: Promise<QuintRuntime> | null = null;

export function loadQuintRuntime(): Promise<QuintRuntime> {
  quintRuntimePromise ??= import("../generated/quint.mjs").then((m) => m.quintRuntime);
  return quintRuntimePromise;
}

export function loadLikeC4(): Promise<{ readonly LikeC4: typeof LikeC4 }> {
  return import("../generated/likec4.mjs");
}
