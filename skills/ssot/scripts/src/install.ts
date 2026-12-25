import { accessSync, constants, existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join } from "node:path";
import type { Readable, Writable } from "node:stream";
import type { LikeC4 } from "likec4";

export const DATA = join(process.env.XDG_DATA_HOME || join(homedir(), ".local", "share"), "ssot");
export const BIN = join(homedir(), ".local", "bin");
export const JARS = ["vdmj", "quickcheck"] as const;
export const SETUP_GUIDE = join(import.meta.dir, "..", "..", "references", "setup.md");
export const ARTIDECK_GUIDE = "ssot serve 的可视化体验目前依赖 Artideck；ssot 不负责安装 Artideck，请到 Artideck 官网 https://artideck.dev 按说明安装，让 adeck 命令出现在 PATH 上";

export class NotInstalled extends Error {}
export function jdkTool(name: "java" | "javac"): string {
  const found = Bun.which(name);
  if (found === null) throw new NotInstalled(`PATH 上没有 ${name}：VDM 辅助进程需要 JDK，先按 ${SETUP_GUIDE} 安装`);
  return found;
}

const missing = (what: string): NotInstalled => new NotInstalled(`${what} 尚未安装到 ${DATA}：先运行 ssot setup，见 ${SETUP_GUIDE}`);

export function adeckCommand(): string {
  const found = Bun.which("adeck");
  if (found === null) throw new NotInstalled(`PATH 上没有 adeck（Artideck）。${ARTIDECK_GUIDE}`);
  return found;
}

export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

const HOOK_HOME = join(homedir(), ".artideck", "hook");

function executable(file: string): boolean {
  try {
    accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export function adeckHook(): string | null {
  const versions = existsSync(HOOK_HOME) ? readdirSync(HOOK_HOME).filter((v) => /^\d+\.\d+\.\d+$/.test(v)) : [];
  const newest = versions.map((v) => ({ v, bin: join(HOOK_HOME, v, "adeck-hook") })).filter((h) => executable(h.bin)).sort((x, y) => compareVersions(y.v, x.v))[0];
  return newest?.bin ?? null;
}

export function vdmClasspath(): string {
  const jars = JARS.map((a) => join(DATA, `${a}.jar`));
  if (!jars.every((j) => existsSync(j))) throw missing("VDMJ 与 QuickCheck");
  return jars.join(delimiter);
}

export function quintCommand(): readonly string[] {
  const bin = join(DATA, "node_modules", ".bin", "quint");
  if (!existsSync(bin)) throw missing("Quint");
  return [process.execPath, bin];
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
  if (quintRuntimePromise !== null) return quintRuntimePromise;
  const root = join(DATA, "node_modules", "@informalsystems", "quint", "dist", "src");
  if (!existsSync(join(root, "cliCommands.js"))) throw missing("Quint");
  const jsonBigPath = Bun.resolveSync("json-bigint", join(DATA, "node_modules", "@informalsystems", "quint"));
  quintRuntimePromise = (async () => {
    const [cliCommands, cliHelpers, cliReporting, parserFrontend, binaryManager, rustHelpers, jsonHelper, jsonBigMod, replMod] = await Promise.all([
      import(join(root, "cliCommands.js")),
      import(join(root, "cliHelpers.js")),
      import(join(root, "cliReporting.js")),
      import(join(root, "parsing", "quintParserFrontend.js")),
      import(join(root, "rust", "binaryManager.js")),
      import(join(root, "rust", "helpers.js")),
      import(join(root, "jsonHelper.js")),
      import(jsonBigPath),
      import(join(root, "repl.js")),
    ]);
    const jsonBig = jsonBigMod.default ?? jsonBigMod;
    return {
      load: cliCommands.load,
      parse: cliCommands.parse,
      typecheck: cliCommands.typecheck,
      toExpr: cliHelpers.toExpr,
      mkErrorMessage: cliHelpers.mkErrorMessage,
      outputJson: cliReporting.outputJson,
      compactSourceMap: parserFrontend.compactSourceMap,
      getRustEvaluatorPath: binaryManager.getRustEvaluatorPath,
      rustEvaluatorReplacer: rustHelpers.rustEvaluatorReplacer,
      parseJsonBig: jsonHelper.parseJsonBig,
      reviveQuintError: jsonHelper.reviveQuintError,
      stringifyBig: (value, replacer) => jsonBig.stringify(value, replacer),
      quintRepl: replMod.quintRepl,
    };
  })();
  return quintRuntimePromise;
}

export async function loadLikeC4(): Promise<{ readonly LikeC4: typeof LikeC4 }> {
  let path: string;
  try {
    path = Bun.resolveSync("likec4", DATA);
  } catch {
    throw missing("LikeC4");
  }
  return (await import(path)) as { readonly LikeC4: typeof LikeC4 };
}
