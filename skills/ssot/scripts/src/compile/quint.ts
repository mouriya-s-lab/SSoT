import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { cacheEnabled, cacheGet, cachePut, recordProfile, recordSlow, singleFlight } from "../cache";
import { type Diagnostic, type Position, type Subject, assertNever, diag, global } from "../diag";
import { type Origin } from "../gen/contract";
import { loadQuintRuntime, quintCommand } from "../install";
import { type ItfTrace, traceFromRaw } from "../itf";
import { withTempDir } from "../tempdir";

export interface QuintLoc {
  readonly source: string;
  readonly start: { readonly line: number; readonly col: number };
  readonly end?: { readonly line: number; readonly col: number };
}

export interface QuintError {
  readonly explanation: string;
  readonly locs: readonly QuintLoc[];
}

type JsonValue = null | boolean | number | string | JsonValue[] | JsonObject;
type JsonObject = { readonly [key: string]: JsonValue };

interface Declaration {
  readonly id: number;
  readonly kind: string;
  readonly name?: string;
  readonly qualifier?: string;
  readonly typeAnnotation?: JsonObject & {
    readonly id?: number;
    readonly kind?: string;
    readonly res?: { readonly kind: string; readonly name?: string };
  };
  readonly type?: JsonValue;
  readonly expr?: JsonValue;
}

interface CompileOutput {
  readonly stage: string;
  readonly errors: readonly QuintError[];
  readonly modules?: readonly { readonly id: number; readonly name: string; readonly declarations: readonly Declaration[] }[];
  readonly table?: Readonly<Record<string, { readonly id: number; readonly name?: string }>>;
}

type MapPoint = QuintLoc["start"] & { readonly index: number };
interface SourceMap {
  readonly sourceIndex: Readonly<Record<string, string>>;
  readonly map: Readonly<Record<string, readonly [string | number, MapPoint, MapPoint]>>;
}

export interface QuintAttribution {
  readonly origins: ReadonlyMap<number, Origin>;
  readonly subjectOf: (module: string) => Subject;
}

export type DeclKind = "var" | "const" | "typedef" | "action" | "def" | "val" | "puredef" | "pureval" | "run" | "temporal" | "nondet" | "assume";

export interface QuintDecl {
  readonly name: string;
  readonly kind: DeclKind;
  readonly at: Position | null;
  readonly modules: readonly string[];
  readonly references: readonly string[];
  readonly intLiteral: number | null;
  readonly strings: readonly string[] | null;
  readonly alias: string | null;
  readonly varKind: string | null;
  readonly varType: { readonly module: string; readonly name: string } | null;
  readonly isCallVar: boolean;
  readonly source: DeclSource | null;
}

export interface DeclSource {
  readonly text: string;
  readonly comment: readonly string[];
}

export interface QuintModule {
  readonly file: string;
  readonly name: string;
  readonly at: Position | null;
  readonly decls: readonly QuintDecl[];
  readonly contracts: readonly string[];
  readonly header: readonly string[];
  readonly typecheckOut: string;
  readonly compiledIr?: unknown;
  readonly stage?: unknown;
}

export type QuintCompile =
  | { readonly kind: "ok"; readonly module: QuintModule; readonly diagnostics: readonly Diagnostic[] }
  | { readonly kind: "failed"; readonly diagnostics: readonly Diagnostic[] };

const live = new Set<number>();

function killGroup(pid: number): void {
  try {
    process.kill(-pid, "SIGKILL");
  } catch (e) {
    if (!(e instanceof Error && "code" in e && (e.code === "ESRCH" || e.code === "EPERM"))) throw e;
  }
}

process.on("exit", () => {
  for (const pid of live) killGroup(pid);
});

function slotLimit(): number {
  const env = Number(process.env.SSOT_QUINT_SLOTS);
  return Number.isFinite(env) && env >= 1 ? Math.floor(env) : Math.max(1, availableParallelism() - 1);
}
let running = 0;
const waiting: (() => void)[] = [];

async function acquire(): Promise<void> {
  if (running < slotLimit()) {
    running++;
    return;
  }
  const { promise, resolve } = Promise.withResolvers<void>();
  waiting.push(resolve);
  await promise;
}

function release(): void {
  const next = waiting.shift();
  if (next) next();
  else running--;
}

export interface QuintExit {
  readonly kind: "exited" | "timeout";
  readonly ms: number;
}

export async function quint(args: readonly string[], deadlineMs = 300_000): Promise<QuintExit> {
  await acquire();
  try {
    const proc = Bun.spawn([...quintCommand(), ...args], { stdout: "pipe", stderr: "pipe", detached: true });
    const started = performance.now();
    live.add(proc.pid);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      killGroup(proc.pid);
    }, deadlineMs);
    try {
      await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
      await proc.exited;
      return { kind: timedOut ? "timeout" : "exited", ms: Math.round(performance.now() - started) };
    } finally {
      clearTimeout(timer);
      killGroup(proc.pid);
      live.delete(proc.pid);
    }
  } finally {
    release();
  }
}

export function quintPosition(l: QuintLoc, mapFile: (f: string) => string): Position {
  return { file: mapFile(l.source), line: l.start.line + 1, col: l.start.col + 1 };
}

export function errorDiagnostics(
  errors: readonly QuintError[],
  mapFile: (f: string) => string,
  rule: "compile.quint" = "compile.quint",
  subjectOf: (error: QuintError) => Subject = () => global,
): Diagnostic[] {
  const seen = new Set<string>();
  const out: Diagnostic[] = [];
  for (const e of errors) {
    const at = e.locs[0] ? quintPosition(e.locs[0], mapFile) : null;
    const key = `${e.explanation}@${at?.file}:${at?.line}:${at?.col}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(diag(rule, subjectOf(e), at, e.explanation.trim()));
  }
  return out;
}

export async function readJson<T>(path: string): Promise<T> {
  return JSON.parse(await Bun.file(path).text()) as T;
}

const irMemCache = new Map<string, unknown>();

export function compiledIrOf<T = unknown>(module: QuintModule): T {
  if (module.compiledIr !== undefined) return module.compiledIr as T;
  return JSON.parse(readFileSync(module.typecheckOut, "utf8")) as T;
}

interface InProcessStage {
  readonly stage: string;
  readonly path?: string;
  readonly errors?: readonly QuintError[];
  readonly modules?: readonly { readonly id: number; readonly name: string; readonly declarations: readonly Declaration[] }[];
  readonly table?: unknown;
  readonly sourceMap?: unknown;
  readonly resolver?: { readonly table: unknown };
}

const analyzedStageCache = new Map<string, { readonly ok: boolean; readonly stage: InProcessStage }>();
const analyzedStageInflight = new Map<string, Promise<{ readonly ok: boolean; readonly stage: InProcessStage }>>();

async function analyzeInProcess(file: string, knownDigest?: string | null): Promise<{ readonly ok: boolean; readonly stage: InProcessStage }> {
  const rawDigest = knownDigest !== undefined ? knownDigest : cacheEnabled() ? quintBundleDigest(file) : null;
  const digest = rawDigest !== null ? `${resolve(file)}\0${rawDigest}` : null;
  if (digest !== null) {
    const cached = analyzedStageCache.get(digest);
    if (cached !== undefined) return cached;
    const inflight = analyzedStageInflight.get(digest);
    if (inflight !== undefined) return inflight;
  }
  const run = (async (): Promise<{ readonly ok: boolean; readonly stage: InProcessStage }> => {
    const rt = await loadQuintRuntime();
    const loaded = await rt.load({ input: file });
    if (loaded.isLeft()) return { ok: false, stage: (loaded.value as { readonly stage: InProcessStage }).stage };
    const parsed = await rt.parse(loaded.value);
    if (parsed.isLeft()) return { ok: false, stage: (parsed.value as { readonly stage: InProcessStage }).stage };
    const typed = await rt.typecheck(parsed.value);
    if (typed.isLeft()) return { ok: false, stage: (typed.value as { readonly stage: InProcessStage }).stage };
    const res = { ok: true, stage: typed.value as InProcessStage };
    if (digest !== null) {
      if (analyzedStageCache.size >= 64) analyzedStageCache.clear();
      analyzedStageCache.set(digest, res);
    }
    return res;
  })();
  if (digest !== null) {
    analyzedStageInflight.set(digest, run);
    try {
      return await run;
    } finally {
      if (analyzedStageInflight.get(digest) === run) analyzedStageInflight.delete(digest);
    }
  }
  return run;
}

export interface VirtualStage {
  readonly files: ReadonlyMap<string, string>;
  readonly materialize: () => void;
}

function quintBundleDigest(file: string, virtual?: VirtualStage): string | null {
  try {
    const main = resolve(file);
    const rootDir = dirname(main);
    const seen = new Set<string>();
    const hasher = new Bun.CryptoHasher("sha256");
    const visit = (current: string): boolean => {
      const abs = resolve(current);
      if (seen.has(abs)) return true;
      const vtext = virtual?.files.get(abs);
      if (vtext === undefined && !existsSync(abs)) return false;
      seen.add(abs);
      const text = vtext ?? readFileSync(abs, "utf8");
      hasher.update(`${relative(rootDir, abs)}\0${text}\0`);
      for (const m of text.matchAll(/\bfrom\s+"(\.[^"]+)"/g)) {
        const raw = m[1]!;
        const target = resolve(dirname(abs), raw.endsWith(".qnt") ? raw : `${raw}.qnt`);
        if (!visit(target)) return false;
      }
      return true;
    };
    return visit(main) ? hasher.digest("hex") : null;
  } catch {
    return null;
  }
}

function extractQuintModules(text: string): ReadonlyMap<string, string> | null {
  const modules = new Map<string, string>();
  const len = text.length;
  let i = 0;
  const skipWsAndComments = (): void => {
    while (i < len) {
      const c = text[i]!;
      if (c === " " || c === "\t" || c === "\n" || c === "\r") { i++; continue; }
      if (c === "/" && text[i + 1] === "/") {
        i += 2;
        while (i < len && text[i] !== "\n") i++;
        continue;
      }
      if (c === "/" && text[i + 1] === "*") {
        i += 2;
        while (i + 1 < len && !(text[i] === "*" && text[i + 1] === "/")) i++;
        i += 2;
        continue;
      }
      break;
    }
  };
  while (i < len) {
    skipWsAndComments();
    if (i >= len) break;
    if (!text.startsWith("module", i) || !/\s/.test(text[i + 6] ?? "")) return null;
    const start = i;
    i += 6;
    skipWsAndComments();
    const nameMatch = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(i));
    if (nameMatch === null) return null;
    const name = nameMatch[0]!;
    i += name.length;
    skipWsAndComments();
    if (text[i] !== "{") return null;
    let depth = 0;
    while (i < len) {
      const c = text[i]!;
      if (c === '"') {
        i++;
        while (i < len && text[i] !== '"') {
          if (text[i] === "\\") i++;
          i++;
        }
        i++;
        continue;
      }
      if (c === "/" && text[i + 1] === "/") {
        i += 2;
        while (i < len && text[i] !== "\n") i++;
        continue;
      }
      if (c === "/" && text[i + 1] === "*") {
        i += 2;
        while (i + 1 < len && !(text[i] === "*" && text[i + 1] === "/")) i++;
        i += 2;
        continue;
      }
      if (c === "{") depth++;
      else if (c === "}") {
        depth--;
        if (depth === 0) {
          i++;
          break;
        }
      }
      i++;
    }
    if (depth !== 0) return null;
    modules.set(name, text.slice(start, i));
  }
  return modules;
}

function stripQuintComments(text: string): string {
  const len = text.length;
  let out = "";
  let i = 0;
  while (i < len) {
    const c = text[i]!;
    if (c === '"') {
      const start = i++;
      while (i < len && text[i] !== '"') {
        if (text[i] === "\\") i++;
        i++;
      }
      if (i < len) i++;
      out += text.slice(start, i);
      continue;
    }
    if (c === "/" && text[i + 1] === "/") {
      i += 2;
      while (i < len && text[i] !== "\n") i++;
      continue;
    }
    if (c === "/" && text[i + 1] === "*") {
      i += 2;
      while (i + 1 < len && !(text[i] === "*" && text[i + 1] === "/")) i++;
      i += 2;
      out += " ";
      continue;
    }
    out += c;
    i++;
  }
  return out.replace(/[ \t]+\n/g, "\n").replace(/\n{2,}/g, "\n").trim();
}

interface NormalizedQuintFile {
  readonly canonical: string;
  readonly origLines: readonly number[];
  readonly origToCode: ReadonlyMap<number, number>;
  readonly sourceLines: readonly string[];
  readonly lineStarts: readonly number[];
}

function normalizeQuintLineComments(source: string): NormalizedQuintFile | null {
  if (source.includes("/*")) return null;
  const sourceLines = source.split("\n");
  const lineStarts: number[] = new Array(sourceLines.length);
  let pos = 0;
  for (let i = 0; i < sourceLines.length; i++) {
    lineStarts[i] = pos;
    pos += sourceLines[i]!.length + 1;
  }
  const codeLines: string[] = [];
  const origLines: number[] = [];
  const origToCode = new Map<number, number>();
  for (let i = 0; i < sourceLines.length; i++) {
    const line = sourceLines[i]!;
    let inStr = false;
    let esc = false;
    let cut = line.length;
    for (let j = 0; j < line.length; j++) {
      const ch = line[j]!;
      if (inStr) {
        if (esc) { esc = false; continue; }
        if (ch === "\\") { esc = true; continue; }
        if (ch === '"') inStr = false;
      } else {
        if (ch === '"') inStr = true;
        else if (ch === "/" && line[j + 1] === "/") { cut = j; break; }
      }
    }
    const code = line.slice(0, cut).trimEnd();
    if (code.trim().length > 0) {
      const idx = codeLines.length;
      codeLines.push(code);
      origLines.push(i + 1);
      origToCode.set(i + 1, idx);
    }
  }
  return { canonical: codeLines.join("\n"), origLines, origToCode, sourceLines, lineStarts };
}

function quintCommentText(line: string): string | null {
  const t = line.trim();
  return t.startsWith("//") ? t.slice(2).trim() : null;
}

function quintHeaderFromLines(sourceLines: readonly string[]): string[] {
  const header: string[] = [];
  for (const line of sourceLines) {
    const c = quintCommentText(line);
    if (c === null) break;
    header.push(c);
  }
  return header;
}

interface DeclSpanCode {
  readonly nameCodeLine: number;
  readonly bodyEndCodeLine: number;
  readonly bodyEndCol: number;
}

function rebuildDeclSource(sourceText: string, norm: NormalizedQuintFile, span: DeclSpanCode): DeclSource | null {
  const nameLine1 = norm.origLines[span.nameCodeLine];
  const endLine1 = norm.origLines[span.bodyEndCodeLine];
  if (nameLine1 === undefined || endLine1 === undefined) return null;
  const nameLine0 = nameLine1 - 1;
  const endLine0 = endLine1 - 1;
  const lineStart = norm.lineStarts[nameLine0]!;
  const endIdx = norm.lineStarts[endLine0]! + span.bodyEndCol;
  const indent = norm.sourceLines[nameLine0]!.match(/^[ \t]*/)![0];
  const text = sourceText
    .slice(lineStart + indent.length, endIdx + 1)
    .split("\n")
    .map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l.trimStart()))
    .join("\n");
  const comment: string[] = [];
  for (let i = nameLine0 - 1; i >= 0; i--) {
    const c = quintCommentText(norm.sourceLines[i]!);
    if (c === null || c.startsWith("---")) break;
    comment.unshift(c);
  }
  return { text, comment };
}

function quintSimDigest(file: string, stripComments = true, mainOverride?: string, virtual?: VirtualStage): { readonly digest: string; readonly text: string } | null {
  try {
    const main = resolve(file);
    const rootDir = dirname(main);
    const fileCache = new Map<string, { readonly text: string; readonly modules: ReadonlyMap<string, string> | null }>();
    const loadFile = (abs: string) => {
      let entry = fileCache.get(abs);
      if (entry === undefined) {
        const vtext = virtual?.files.get(abs);
        if (vtext === undefined && !existsSync(abs)) return null;
        const text = vtext ?? readFileSync(abs, "utf8");
        entry = { text, modules: extractQuintModules(text) };
        fileCache.set(abs, entry);
      }
      return entry;
    };
    const seenWhole = new Set<string>();
    const seenMods = new Set<string>();
    const hasher = new Bun.CryptoHasher("sha256");
    const chunks: string[] = [];
    const norm = (s: string): string => (stripComments ? stripQuintComments(s) : s);
    const visitImports = (abs: string, body: string): boolean => {
      for (const m of body.matchAll(/\bimport\s+([A-Za-z_][A-Za-z0-9_]*)(?:\.\*|\s+as\s+[A-Za-z_][A-Za-z0-9_]*)?\s+from\s+"(\.[^"]+)"/g)) {
        const modName = m[1]!;
        const raw = m[2]!;
        const target = resolve(dirname(abs), raw.endsWith(".qnt") ? raw : `${raw}.qnt`);
        if (!visitModule(target, modName)) return false;
      }
      for (const m of body.matchAll(/\bimport\s+([A-Za-z_][A-Za-z0-9_]*)(?:\.\*|\s+as\s+[A-Za-z_][A-Za-z0-9_]*)?(?!\s+from\b)/g)) {
        const modName = m[1]!;
        const after = body.slice((m.index ?? 0) + m[0]!.length, (m.index ?? 0) + m[0]!.length + 32);
        if (/^\s+from\b/.test(after)) continue;
        if (!visitModule(abs, modName)) return false;
      }
      for (const m of body.matchAll(/\bfrom\s+"(\.[^"]+)"/g)) {
        const raw = m[1]!;
        const before = body.slice(Math.max(0, (m.index ?? 0) - 80), m.index ?? 0);
        if (/\bimport\s+[A-Za-z_][A-Za-z0-9_]*(?:\.\*|\s+as\s+[A-Za-z_][A-Za-z0-9_]*)?\s+$/.test(before)) continue;
        const target = resolve(dirname(abs), raw.endsWith(".qnt") ? raw : `${raw}.qnt`);
        if (!visitWhole(target)) return false;
      }
      return true;
    };
    const visitWhole = (current: string, overrideBody?: string): boolean => {
      const abs = resolve(current);
      if (seenWhole.has(abs)) return true;
      const loaded = loadFile(abs);
      if (loaded === null) return false;
      seenWhole.add(abs);
      const body = overrideBody !== undefined ? overrideBody : norm(loaded.text);
      chunks.push(body);
      hasher.update(`whole\0${relative(rootDir, abs)}\0${body}\0`);
      return visitImports(abs, loaded.text);
    };
    const visitModule = (current: string, modName: string): boolean => {
      const abs = resolve(current);
      if (seenWhole.has(abs)) return true;
      const key = `${abs}\0${modName}`;
      if (seenMods.has(key)) return true;
      const loaded = loadFile(abs);
      if (loaded === null) return false;
      const block = loaded.modules?.get(modName);
      if (block === undefined) return visitWhole(abs);
      seenMods.add(key);
      const body = norm(block);
      chunks.push(body);
      hasher.update(`mod\0${relative(rootDir, abs)}\0${modName}\0${body}\0`);
      return visitImports(abs, block);
    };
    return visitWhole(main, mainOverride) ? { digest: hasher.digest("hex"), text: chunks.join("\n") } : null;
  } catch {
    return null;
  }
}

export async function typecheckFile(file: string, _outDir: string, _tag: string): Promise<readonly QuintError[]> {
  const t0 = performance.now();
  let cacheKey: string | null = null;
  let bundleDigest: string | null = null;
  if (cacheEnabled()) {
    bundleDigest = quintBundleDigest(file);
    if (bundleDigest !== null) {
      cacheKey = `qtc-${new Bun.CryptoHasher("sha256").update(`qtc-v1\0${bundleDigest}`).digest("hex")}`;
    }
  }
  const tryRead = (): readonly QuintError[] | null => {
    if (cacheKey === null) return null;
    const hit = cacheGet(cacheKey);
    if (hit === null) return null;
    try {
      const lit = JSON.stringify(resolve(file)).slice(1, -1);
      const parsed = JSON.parse(hit.replaceAll("__SSOT_QTC_FILE__", lit)) as readonly QuintError[];
      recordProfile("quint:typecheck", true, performance.now() - t0);
      return parsed;
    } catch {
      return null;
    }
  };
  const compute = async (): Promise<readonly QuintError[]> => {
    const res = await analyzeInProcess(file, bundleDigest);
    recordProfile("quint:typecheck", false, performance.now() - t0);
    const errors = res.ok ? [] : (res.stage.errors ?? []);
    if (cacheKey !== null) {
      let encoded = JSON.stringify(errors);
      const abs = resolve(file);
      encoded = encoded.replaceAll(JSON.stringify(abs).slice(1, -1), "__SSOT_QTC_FILE__");
      try {
        const real = realpathSync(abs);
        if (real !== abs) encoded = encoded.replaceAll(JSON.stringify(real).slice(1, -1), "__SSOT_QTC_FILE__");
      } catch {
      }
      cachePut(cacheKey, encoded);
    }
    return errors;
  };
  return cacheKey !== null ? singleFlight(cacheKey, tryRead, compute) : compute();
}

async function analyzeSourceInProcess(source: string, path: string, knownDigest: string | null): Promise<{ readonly ok: boolean; readonly stage: InProcessStage }> {
  if (knownDigest !== null) {
    const cached = analyzedStageCache.get(knownDigest);
    if (cached !== undefined) return cached;
    const inflight = analyzedStageInflight.get(knownDigest);
    if (inflight !== undefined) return inflight;
  }
  const run = (async (): Promise<{ readonly ok: boolean; readonly stage: InProcessStage }> => {
    const rt = await loadQuintRuntime();
    const loaded = {
      stage: "loading",
      args: { input: path },
      path,
      sourceCode: new Map([[path, source]]),
      warnings: [],
    };
    const parsed = await rt.parse(loaded);
    if (parsed.isLeft()) return { ok: false, stage: (parsed.value as { readonly stage: InProcessStage }).stage };
    const typed = await rt.typecheck(parsed.value);
    if (typed.isLeft()) return { ok: false, stage: (typed.value as { readonly stage: InProcessStage }).stage };
    const res = { ok: true, stage: typed.value as InProcessStage };
    if (knownDigest !== null) {
      if (analyzedStageCache.size >= 64) analyzedStageCache.clear();
      analyzedStageCache.set(knownDigest, res);
    }
    return res;
  })();
  if (knownDigest !== null) {
    analyzedStageInflight.set(knownDigest, run);
    try {
      return await run;
    } finally {
      if (analyzedStageInflight.get(knownDigest) === run) analyzedStageInflight.delete(knownDigest);
    }
  }
  return run;
}

export async function typecheckSource(source: string, filename: string): Promise<readonly QuintError[]> {
  const t0 = performance.now();
  const hasRelativeImport = /\bfrom\s+"\.[^"]+"/.test(source);
  let cacheKey: string | null = null;
  let bundleDigest: string | null = null;
  if (cacheEnabled() && !hasRelativeImport) {
    const hasher = new Bun.CryptoHasher("sha256");
    hasher.update(`\0${source}\0`);
    bundleDigest = hasher.digest("hex");
    cacheKey = `qtc-${new Bun.CryptoHasher("sha256").update(`qtc-v1\0${bundleDigest}`).digest("hex")}`;
  }
  const tryRead = (): readonly QuintError[] | null => {
    if (cacheKey === null) return null;
    const hit = cacheGet(cacheKey);
    if (hit === null) return null;
    try {
      const lit = JSON.stringify(filename).slice(1, -1);
      const parsed = JSON.parse(hit.replaceAll("__SSOT_QTC_FILE__", lit)) as readonly QuintError[];
      recordProfile("quint:typecheck", true, performance.now() - t0);
      return parsed;
    } catch {
      return null;
    }
  };
  const compute = async (): Promise<readonly QuintError[]> => {
    if (!hasRelativeImport) {
      const virtualPath = resolve(filename);
      const res = await analyzeSourceInProcess(source, virtualPath, bundleDigest);
      recordProfile("quint:typecheck", false, performance.now() - t0);
      const errors = res.ok ? [] : (res.stage.errors ?? []);
      if (cacheKey !== null) {
        const encoded = JSON.stringify(errors).replaceAll(JSON.stringify(virtualPath).slice(1, -1), "__SSOT_QTC_FILE__");
        cachePut(cacheKey, encoded);
      }
      return errors;
    }
    return withTempDir("/tmp/ssot-gen-", async (dir) => {
      const file = join(dir, filename);
      writeFileSync(file, source);
      const res = await analyzeInProcess(file, bundleDigest);
      recordProfile("quint:typecheck", false, performance.now() - t0);
      const errors = res.ok ? [] : (res.stage.errors ?? []);
      if (cacheKey !== null) {
        let encoded = JSON.stringify(errors);
        const abs = resolve(file);
        encoded = encoded.replaceAll(JSON.stringify(abs).slice(1, -1), "__SSOT_QTC_FILE__");
        try {
          const real = realpathSync(abs);
          if (real !== abs) encoded = encoded.replaceAll(JSON.stringify(real).slice(1, -1), "__SSOT_QTC_FILE__");
        } catch {
        }
        cachePut(cacheKey, encoded);
      }
      return { kind: "discard", value: errors } as const;
    });
  };
  return cacheKey !== null ? singleFlight(cacheKey, tryRead, compute) : compute();
}

export async function quintTypecheckText(file: string, source: string): Promise<readonly QuintError[]> {
  if (!/\bfrom\s+"\.[^"]+"/.test(source)) {
    try {
      return await typecheckSource(source, file);
    } catch (err) {
      return [{ explanation: err instanceof Error ? err.message : String(err), locs: [] }];
    }
  }
  writeFileSync(file, source);
  try {
    return await typecheckFile(file, dirname(file), "probe");
  } catch (err) {
    return [{ explanation: err instanceof Error ? err.message : String(err), locs: [] }];
  }
}

export interface RustSimOptions {
  readonly file: string;
  readonly stage?: unknown;
  readonly virtual?: VirtualStage;
  readonly main: string;
  readonly init?: string;
  readonly step?: string;
  readonly invariant: string | null;
  readonly stopWhen?: string;
  readonly maxSamples: number;
  readonly nTraces: number;
  readonly maxSteps: number;
  readonly seed: string;
  readonly mbt: boolean;
  readonly outItfDir: string;
  readonly workDir: string;
  readonly deadlineMs: number;
}

export type RustSimResult =
  | { readonly kind: "timeout"; readonly ms: number }
  | { readonly kind: "ok" | "violation" | "observed"; readonly traces: readonly ItfTrace[]; readonly ms: number }
  | { readonly kind: "failed"; readonly status: string; readonly errors: readonly QuintError[]; readonly ms: number };

let cachedRustExe: Promise<string> | null = null;

export async function rustEvaluatorExe(): Promise<string> {
  const envExe = process.env.SSOT_RUST_EVALUATOR?.trim();
  if (envExe && envExe.length > 0) return envExe;
  if (cachedRustExe === null) {
    cachedRustExe = loadQuintRuntime().then((rt) => rt.getRustEvaluatorPath());
  }
  return cachedRustExe;
}

const I64_MIN = -(1n << 63n);
const I64_MAX = (1n << 63n) - 1n;
const rawJsonFn = (JSON as unknown as { rawJSON?: (s: string) => unknown }).rawJSON;

function fastRustReplacer(_key: string, value: unknown): unknown {
  if (typeof value === "bigint") return rawJsonFn!(value.toString());
  if (value !== null && typeof value === "object") {
    const v = (value as { value?: unknown }).value;
    if (typeof v === "bigint" && (v < I64_MIN || v > I64_MAX)) {
      return { ...(value as Record<string, unknown>), value: v.toString() };
    }
    if (value instanceof Map) return Object.fromEntries(value);
    if (value instanceof Set) return Array.from(value);
  }
  return value;
}

function stringifyRustPayload(
  rt: Awaited<ReturnType<typeof loadQuintRuntime>>,
  payload: unknown,
): string {
  if (typeof rawJsonFn !== "function") {
    return rt.stringifyBig(payload, rt.rustEvaluatorReplacer);
  }
  return JSON.stringify(payload, fastRustReplacer);
}

interface CachedSimParsed {
  readonly status: "ok" | "violation" | "observed";
  readonly ms: number;
  readonly traces: readonly ItfTrace[];
}

const simMemCache = new Map<string, CachedSimParsed>();

function decodeFastTraces(entry: CachedSimParsed, outItfDir: string): RustSimResult {
  const traces = new Array<ItfTrace>(entry.traces.length);
  for (let i = 0; i < entry.traces.length; i++) {
    const t = entry.traces[i]!;
    traces[i] = { ...t, file: join(outItfDir, `t_${i}.itf.json`) };
  }
  return { kind: entry.status, traces, ms: entry.ms };
}

export const SIMULATION_SHARDS = 4;

function shardSeed(seed: string, shard: number): string {
  const digest = new Bun.CryptoHasher("sha256").update(`${seed}/${shard}`).digest("hex");
  return BigInt(`0x${digest.slice(0, 16)}`).toString();
}

function mergeShards(shards: readonly RustSimResult[], opts: RustSimOptions): RustSimResult {
  const ms = Math.max(...shards.map((shard) => shard.ms));
  const traces: ItfTrace[] = [];
  let timedOut = false;
  for (const shard of shards) {
    switch (shard.kind) {
      case "failed": return { ...shard, ms };
      case "timeout":
        timedOut = true;
        break;
      case "ok":
      case "observed":
      case "violation":
        traces.push(...shard.traces);
        break;
      default: assertNever(shard);
    }
  }
  const violated = shards.some((shard) => shard.kind === "violation");
  if (timedOut && !violated) return { kind: "timeout", ms };
  const violations = traces.filter((t) => t.status === "violation").sort((a, b) => a.states.length - b.states.length);
  const ordered = [...violations, ...traces.filter((t) => t.status !== "violation")].slice(0, opts.nTraces);
  return {
    kind: violated ? "violation" : "ok",
    traces: ordered.map((t, i) => ({ ...t, file: join(opts.outItfDir, `t_${i}.itf.json`) })),
    ms,
  };
}

export async function runRustSimulation(opts: RustSimOptions): Promise<RustSimResult> {
  const count = opts.stopWhen === undefined ? Math.min(SIMULATION_SHARDS, opts.maxSamples) : 1;
  if (count <= 1) return simulateOnce(opts);
  const share = (total: number, shard: number): number => Math.floor(total / count) + (shard < total % count ? 1 : 0);
  const shards = await Promise.all(Array.from({ length: count }, (_, shard) => simulateOnce({
    ...opts,
    seed: shardSeed(opts.seed, shard),
    maxSamples: share(opts.maxSamples, shard),
    nTraces: Math.max(1, share(opts.nTraces, shard)),
  })));
  return mergeShards(shards, opts);
}

async function simulateOnce(opts: RustSimOptions): Promise<RustSimResult> {
  const t0 = performance.now();
  const exe = await rustEvaluatorExe();
  let fastKey: string | null = null;
  const tryFastHit = (): RustSimResult | null => {
    if (fastKey === null) return null;
    const inMem = simMemCache.get(fastKey);
    if (inMem !== undefined) return decodeFastTraces(inMem, opts.outItfDir);
    const hit = cacheGet(fastKey);
    if (hit === null) return null;
    try {
      const stored = JSON.parse(hit) as { readonly jsonLine: string; readonly ms: number; readonly hasErrors: boolean };
      if (stored.hasErrors) return null;
      const parsed = JSON.parse(stored.jsonLine) as {
        readonly status: string;
        readonly bestTraces: readonly { readonly result: boolean; readonly states: { "#meta"?: Record<string, unknown>; states: Record<string, unknown>[] } }[];
      };
      if (parsed.status === "ok" || parsed.status === "violation" || parsed.status === "observed") {
        const traces = (parsed.bestTraces ?? []).map((t, index) =>
          traceFromRaw(join(opts.outItfDir, `t_${index}.itf.json`), t.states, t.result ? "ok" : "violation"),
        );
        const entry: CachedSimParsed = { status: parsed.status, ms: stored.ms, traces };
        if (simMemCache.size >= 512) simMemCache.clear();
        simMemCache.set(fastKey, entry);
        return { kind: entry.status, traces, ms: entry.ms };
      }
    } catch {
    }
    return null;
  };
  if (cacheEnabled() && opts.deadlineMs >= 600_000) {
    const bundle = quintSimDigest(opts.file, true, undefined, opts.virtual);
    if (bundle !== null) {
      try {
        const st = statSync(exe);
        const hasher = new Bun.CryptoHasher("sha256");
        hasher.update(
          `qsimf-v4\0${exe}\0${st.size}\0${st.mtimeMs}\0${bundle.digest}\0${opts.main}\0${opts.init ?? "init"}\0${opts.step ?? "step"}\0${opts.invariant ?? "true"}\0${opts.stopWhen ?? ""}\0${opts.maxSamples}\0${opts.nTraces}\0${opts.maxSteps}\0${opts.seed}\0${opts.mbt}`,
        );
        fastKey = `qsimf-${hasher.digest("hex")}`;
      } catch {
        fastKey = null;
      }
    }
  }
  const tryReadSim = (): RustSimResult | null => {
    const hit = tryFastHit();
    if (hit !== null) recordProfile("quint:sim", true, performance.now() - t0);
    return hit;
  };
  const runBody = async (): Promise<RustSimResult> => {
    opts.virtual?.materialize();
    const rt = await loadQuintRuntime();
    let stage: InProcessStage;
    if (opts.stage !== undefined) {
      stage = opts.stage as InProcessStage;
    } else {
      const analyzed = await analyzeInProcess(opts.file);
      if (!analyzed.ok) {
        return { kind: "failed", status: "error", errors: analyzed.stage.errors ?? [], ms: 0 };
      }
      stage = analyzed.stage;
    }
    const initRes = rt.toExpr(stage, opts.init ?? "init", { kind: "action", flag: "init" });
    const stepRes = rt.toExpr(stage, opts.step ?? "step", { kind: "action", flag: "step" });
    const invRes = rt.toExpr(stage, opts.invariant ?? "true");
    const stopRes = opts.stopWhen === undefined ? [] : [rt.toExpr(stage, opts.stopWhen)];
    const argErrs: QuintError[] = [];
    for (const r of [initRes, stepRes, invRes, ...stopRes]) {
      if (r.isLeft()) {
        const errs = Array.isArray(r.value) ? r.value : [r.value];
        for (const e of errs) argErrs.push(rt.mkErrorMessage(stage.sourceMap)(e));
      }
    }
    if (argErrs.length > 0) return { kind: "failed", status: "error", errors: argErrs, ms: 0 };

    let seed: bigint;
    try {
      seed = BigInt(opts.seed);
    } catch {
      return { kind: "failed", status: "error", errors: [{ explanation: `Invalid seed: ${opts.seed}`, locs: [] }], ms: 0 };
    }
    if (seed < 0n) {
      return { kind: "failed", status: "error", errors: [{ explanation: `Negative seed: ${opts.seed}`, locs: [] }], ms: 0 };
    }

    const payloadBase = {
      parsed: {
        modules: [],
        table: stage.resolver!.table,
        main: opts.main,
        init: initRes.value,
        step: stepRes.value,
        invariants: [invRes.value],
        observations: stopRes.map((r) => r.value),
      },
      source: "",
      nruns: opts.maxSamples,
      nsteps: opts.maxSteps,
      ntraces: opts.nTraces,
      nthreads: 1,
      stopping_observations: stopRes.map((_, i) => i),
      seed,
      mbt: opts.mbt,
      verbosity: 0,
    };
    let cacheKey: string | null = null;
    let cachedPayloadBase: string | null = null;
    const decodeJsonLine = (jsonLine: string, ms: number): RustSimResult => {
      const parsed = JSON.parse(jsonLine) as {
        readonly status: string;
        readonly errors: readonly unknown[];
        readonly bestTraces: readonly { readonly result: boolean; readonly states: { "#meta"?: Record<string, unknown>; states: Record<string, unknown>[] } }[];
      };
      const errors: QuintError[] = (parsed.errors ?? []).map((e) => rt.mkErrorMessage(stage.sourceMap)(rt.reviveQuintError(e)));
      if (parsed.status === "ok" || parsed.status === "violation" || parsed.status === "observed") {
        const traces = (parsed.bestTraces ?? []).map((t, index) =>
          traceFromRaw(join(opts.outItfDir, `t_${index}.itf.json`), t.states, t.result ? "ok" : "violation"),
        );
        const entry: CachedSimParsed = { status: parsed.status, ms, traces };
        if (fastKey !== null) {
          if (simMemCache.size >= 512) simMemCache.clear();
          simMemCache.set(fastKey, entry);
        }
        return { kind: entry.status, traces, ms: entry.ms };
      }
      return { kind: "failed", status: parsed.status ?? "missing-status", errors, ms };
    };
    if (fastKey === null && cacheEnabled() && opts.deadlineMs >= 600_000) {
      cachedPayloadBase = stringifyRustPayload(rt, payloadBase);
      try {
        const st = statSync(exe);
        const hasher = new Bun.CryptoHasher("sha256");
        hasher.update(`quint-sim-v1\0${exe}\0${st.size}\0${st.mtimeMs}\0`);
        hasher.update(cachedPayloadBase);
        cacheKey = `qsim-${hasher.digest("hex")}`;
        const hit = cacheGet(cacheKey);
        if (hit !== null) {
          const stored = JSON.parse(hit) as { readonly jsonLine: string; readonly ms: number };
          const result = decodeJsonLine(stored.jsonLine, stored.ms);
          if (fastKey !== null) cachePut(fastKey, JSON.stringify({ jsonLine: stored.jsonLine, ms: stored.ms, hasErrors: result.kind === "failed" }));
          recordProfile("quint:sim", true, performance.now() - t0);
          return result;
        }
      } catch {
        cacheKey = null;
      }
    }
    const payload = cachedPayloadBase !== null
      ? cachedPayloadBase.replace('"source":""', `"source":${JSON.stringify(stage.path ?? opts.file)}`)
      : stringifyRustPayload(rt, { ...payloadBase, source: stage.path ?? opts.file });

    await acquire();
    let payloadFile: string | null = null;
    try {
      let stdinInput: ReturnType<typeof Bun.file> | Uint8Array;
      if (payload.length > 32768) {
        mkdirSync(opts.workDir, { recursive: true });
        payloadFile = join(opts.workDir, `.qsim-${process.pid}-${Math.random().toString(36).slice(2)}.json`);
        writeFileSync(payloadFile, payload);
        stdinInput = Bun.file(payloadFile);
      } else {
        stdinInput = new TextEncoder().encode(payload);
      }
      const proc = Bun.spawn([exe, "simulate-from-stdin"], {
        stdin: stdinInput,
        stdout: "pipe",
        stderr: "pipe",
        detached: true,
        cwd: opts.workDir,
      });
      const started = performance.now();
      live.add(proc.pid);
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        killGroup(proc.pid);
      }, opts.deadlineMs);
      let stdout = "";
      let stderr = "";
      let exitCode = 0;
      try {
        [stdout, stderr, exitCode] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
      } finally {
        clearTimeout(timer);
        killGroup(proc.pid);
        live.delete(proc.pid);
        if (payloadFile !== null) rmSync(payloadFile, { force: true });
      }
      const elapsed = performance.now() - started;
      recordProfile("quint:rust-proc", false, elapsed);
      recordSlow("quint:rust-proc", elapsed, `${opts.main}:${opts.invariant ?? "none"} (${opts.maxSamples}x${opts.maxSteps},n=${opts.nTraces})`);
      const ms = Math.round(elapsed);
      if (timedOut || elapsed > opts.deadlineMs) return { kind: "timeout", ms };
      if (exitCode !== 0) {
        return { kind: "failed", status: "error", errors: [{ explanation: `[QNT516] Rust evaluator exited with code ${exitCode}${stderr.trim() ? `\n${stderr.trim()}` : ""}`, locs: [] }], ms };
      }
      const jsonLine = stdout.split("\n").find((l) => l.trimStart().startsWith("{"));
      if (jsonLine === undefined) {
        return { kind: "failed", status: "error", errors: [{ explanation: `[QNT516] Rust evaluator produced no JSON output`, locs: [] }], ms };
      }
      const result = decodeJsonLine(jsonLine, ms);
      recordProfile("quint:sim", false, performance.now() - t0);
      if (cacheKey !== null) cachePut(cacheKey, JSON.stringify({ jsonLine, ms }), true);
      if (fastKey !== null) cachePut(fastKey, JSON.stringify({ jsonLine, ms, hasErrors: result.kind === "failed" }), true);
      return result;
    } finally {
      release();
    }
  };
  return fastKey !== null ? singleFlight(fastKey, tryReadSim, runBody) : runBody();
}

function declKind(d: Declaration): DeclKind | null {
  switch (d.kind) {
    case "var":
    case "const":
    case "typedef":
    case "assume":
      return d.kind;
    case "def":
      switch (d.qualifier) {
        case "action":
        case "def":
        case "val":
        case "puredef":
        case "pureval":
        case "run":
        case "temporal":
        case "nondet":
          return d.qualifier;
        default:
          throw new Error(`Quint returned unknown definition qualifier ${d.qualifier}`);
      }
    default:
      return null;
  }
}

function callErrorSubjects(
  c: CompileOutput,
  map: SourceMap,
  file: string,
  generated: ReadonlySet<string>,
  mapFile: (f: string) => string,
  attribution: QuintAttribution,
): (error: QuintError) => Subject {
  const locationOf = (id: number): QuintLoc | null => {
    const entry = map.map[String(id)];
    const source = entry ? map.sourceIndex[String(entry[0])] : undefined;
    return entry && source ? { source: mapFile(source), start: entry[1], end: entry[2] } : null;
  };
  const generatedFile = mapFile(resolve(dirname(file), "..", ".gen", "contract.qnt"));
  const constructors = new Map<number, { readonly module: string; readonly loc: QuintLoc }>();
  for (const m of c.modules ?? []) {
    if (m.name === "contract" || !generated.has(m.name)) continue;
    for (const d of m.declarations) {
      if (d.kind !== "def" || d.typeAnnotation?.res?.kind !== "const" || d.typeAnnotation.res.name !== "Call") continue;
      const loc = locationOf(d.id);
      if (!loc || loc.source !== generatedFile) continue;
      const origin = attribution.origins.get(loc.start.line + 1);
      if (origin?.module === m.name) constructors.set(d.id, { module: origin.module, loc });
    }
  }
  const calls: { readonly module: string; readonly loc: QuintLoc }[] = [];
  const visit = (node: JsonValue | undefined): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (node === null || typeof node !== "object") return;
    if (node.kind === "app" && typeof node.id === "number") {
      const def = c.table?.[String(node.id)];
      const constructor = def ? constructors.get(def.id) : undefined;
      const loc = constructor ? locationOf(node.id) : null;
      if (constructor && loc && loc.source === mapFile(file)) calls.push({ module: constructor.module, loc });
    }
    for (const value of Object.values(node)) visit(value);
  };
  for (const m of c.modules ?? []) for (const d of m.declarations) visit(d.expr);
  const beforeOrEqual = (a: QuintLoc["start"], b: QuintLoc["start"]): boolean =>
    a.line < b.line || (a.line === b.line && a.col <= b.col);
  const samePoint = (a: QuintLoc["start"], b: QuintLoc["start"]): boolean => a.line === b.line && a.col === b.col;
  return (error) => {
    const owners = new Set<string>();
    for (const loc of error.locs) {
      const source = mapFile(loc.source);
      for (const constructor of constructors.values()) {
        const span = constructor.loc;
        if (source === span.source && span.end && beforeOrEqual(span.start, loc.start) && beforeOrEqual(loc.end ?? loc.start, span.end)) owners.add(constructor.module);
      }
      for (const call of calls) {
        if (source === call.loc.source && samePoint(loc.start, call.loc.start) && (!loc.end || (call.loc.end && samePoint(loc.end, call.loc.end)))) owners.add(call.module);
      }
    }
    const owner = owners.size === 1 ? owners.values().next().value : undefined;
    return owner ? attribution.subjectOf(owner) : global;
  };
}

export async function compileBehavior(
  file: string,
  moduleName: string,
  generated: ReadonlySet<string>,
  outDir: string,
  mapFile: (f: string) => string,
  attribution: QuintAttribution,
  contractValid = false,
  writeIrFile = true,
  virtual?: VirtualStage,
): Promise<QuintCompile> {
  const t0 = performance.now();
  const out = join(outDir, `${moduleName}.compile.json`);
  const mappedFile = mapFile(file);
  const stageDir = dirname(dirname(file));
  const absFile = resolve(file);
  const mainSourceText = virtual?.files.get(absFile) ?? (existsSync(file) ? readFileSync(file, "utf8") : null);
  const mainNorm = mainSourceText !== null && contractValid ? normalizeQuintLineComments(mainSourceText) : null;
  let cacheKey: string | null = null;
  let ciMode = false;
  if (cacheEnabled()) {
    const scoped = contractValid
      ? quintSimDigest(file, false, mainNorm !== null ? mainNorm.canonical : undefined, virtual)
      : null;
    const digest = scoped !== null ? scoped.digest : quintBundleDigest(file, virtual);
    if (digest !== null) {
      ciMode = scoped !== null && mainNorm !== null;
      const relevantGen = scoped !== null
        ? [...generated].filter((g) => scoped.text.includes(g)).sort().join(",")
        : [...generated].sort().join(",");
      const hasher = new Bun.CryptoHasher("sha256");
      hasher.update(`${ciMode ? "qcb-ci-v2" : scoped !== null ? "qcb-s3" : "qcb-v3"}\0${moduleName}\0${relevantGen}\0${digest}`);
      cacheKey = `qcb-${hasher.digest("hex")}`;
    }
  }
  const cacheFailedCompile = (diagnostics: readonly Diagnostic[]): void => {
    if (cacheKey === null || !contractValid || diagnostics.some((d) => d.subject.kind !== "global")) return;
    let payload = JSON.stringify({ failed: true, diagnostics });
    const mappedLit = JSON.stringify(mappedFile).slice(1, -1);
    const stageLit = JSON.stringify(stageDir).slice(1, -1);
    payload = payload.replaceAll(mappedLit, "__SSOT_Q_MAPPED_FILE__").replaceAll(stageLit, "__SSOT_Q_STAGE_DIR__");
    try {
      const realStage = realpathSync(stageDir);
      if (realStage !== stageDir) payload = payload.replaceAll(JSON.stringify(realStage).slice(1, -1), "__SSOT_Q_STAGE_DIR__");
    } catch {
    }
    cachePut(cacheKey, payload, true);
  };
  const tryReadCompile = (): QuintCompile | null => {
    if (cacheKey === null) return null;
    const hit = cacheGet(cacheKey);
    if (hit === null) return null;
    if (hit.startsWith('{"failed":true,')) {
      try {
        const mappedLit = JSON.stringify(mappedFile).slice(1, -1);
        const stageLit = JSON.stringify(stageDir).slice(1, -1);
        const restored = JSON.parse(
          hit.replaceAll("__SSOT_Q_MAPPED_FILE__", mappedLit).replaceAll("__SSOT_Q_STAGE_DIR__", stageLit),
        ) as { readonly failed: true; readonly diagnostics: readonly Diagnostic[] };
        recordProfile("quint:compile", true, performance.now() - t0);
        return { kind: "failed", diagnostics: restored.diagnostics };
      } catch {
        return null;
      }
    }
    const irKey = `${cacheKey}-ir`;
    let compiledIr = irMemCache.get(irKey);
    let irRaw: string | null = null;
    if (compiledIr === undefined || writeIrFile) {
      irRaw = cacheGet(irKey);
      if (irRaw === null) return null;
    }
    try {
      const lit = JSON.stringify(mappedFile).slice(1, -1);
      let restored: QuintModule;
      if (ciMode && mainNorm !== null && mainSourceText !== null) {
        const stored = JSON.parse(hit.replaceAll("__SSOT_Q_MAPPED_FILE__", lit)) as {
          readonly file: string;
          readonly name: string;
          readonly at: Position | null;
          readonly atCodeLine: number | null;
          readonly decls: readonly (Omit<QuintDecl, "source"> & { readonly atCodeLine: number | null; readonly span: DeclSpanCode | null })[];
          readonly contracts: readonly string[];
        };
        const remapAt = (at: Position | null, codeLine: number | null): Position | null => {
          if (at === null) return null;
          if (codeLine === null) return at;
          const line = mainNorm.origLines[codeLine];
          if (line === undefined) return null;
          return { ...at, line };
        };
        const modAt = stored.at === null ? null : remapAt(stored.at, stored.atCodeLine);
        if (stored.at !== null && modAt === null) return null;
        const decls: QuintDecl[] = [];
        for (const d of stored.decls) {
          const dAt = d.at === null ? null : remapAt(d.at, d.atCodeLine);
          if (d.at !== null && dAt === null) return null;
          const src = d.span === null ? null : rebuildDeclSource(mainSourceText, mainNorm, d.span);
          if (d.span !== null && src === null) return null;
          const { atCodeLine: _ac, span: _sp, ...base } = d;
          decls.push({ ...base, at: dAt, source: src });
        }
        restored = {
          file: stored.file,
          name: stored.name,
          at: modAt,
          decls,
          contracts: stored.contracts,
          header: quintHeaderFromLines(mainNorm.sourceLines),
          typecheckOut: out,
        };
      } else {
        restored = JSON.parse(hit.replaceAll("__SSOT_Q_MAPPED_FILE__", lit)) as QuintModule;
      }
      if (writeIrFile && irRaw !== null) {
        virtual?.materialize();
        writeFileSync(out, irRaw);
      }
      if (compiledIr === undefined && irRaw !== null) {
        compiledIr = JSON.parse(irRaw) as unknown;
        if (irMemCache.size >= 512) irMemCache.clear();
        irMemCache.set(irKey, compiledIr);
      }
      recordProfile("quint:compile", true, performance.now() - t0);
      return { kind: "ok", module: { ...restored, typecheckOut: out, compiledIr }, diagnostics: [] };
    } catch {
      return null;
    }
  };
  const computeCompile = async (): Promise<QuintCompile> => {
  virtual?.materialize();
  const rt = await loadQuintRuntime();
  const analyzed = await analyzeInProcess(file);
  const compileElapsed = performance.now() - t0;
  recordProfile("quint:compile", false, compileElapsed);
  recordSlow("quint:compile", compileElapsed, `${moduleName} (${mappedFile.split("/").slice(-3).join("/")})`);
  const outJson = rt.outputJson(analyzed.stage);
  const c = JSON.parse(outJson) as CompileOutput;
  const errors = c.errors ?? [];
  if ((errors.length > 0 && c.stage !== "typechecking") || !c.modules || !c.table) {
    const diagnostics = errorDiagnostics(errors, mapFile);
    cacheFailedCompile(diagnostics);
    return { kind: "failed", diagnostics };
  }
  const map = rt.compactSourceMap(analyzed.stage.sourceMap) as SourceMap;
  if (errors.length > 0) {
    const diagnostics = errorDiagnostics(errors, mapFile, "compile.quint", callErrorSubjects(c, map, file, generated, mapFile, attribution));
    cacheFailedCompile(diagnostics);
    return { kind: "failed", diagnostics };
  }
  if (writeIrFile) writeFileSync(out, outJson);
  const at = (id: number): Position | null => {
    const e = map.map[String(id)];
    return e ? quintPosition({ source: map.sourceIndex[e[0]]!, start: e[1] }, mapFile) : null;
  };

  const ownerOf = new Map<number, string>();
  for (const m of c.modules) for (const d of m.declarations) ownerOf.set(d.id, m.name);
  const table = c.table;
  const self = c.modules.find((m) => m.name === moduleName);
  if (!self) {
    const diagnostics = [diag("compile.quint", global, { file: mapFile(file), line: 1, col: 1 }, `behavior file missing module '${moduleName}' matching filename`)];
    cacheFailedCompile(diagnostics);
    return { kind: "failed", diagnostics };
  }

  const referencesOf = (node: JsonValue | undefined, types: "expressions" | "with-types"): { modules: string[]; references: string[] } => {
    const modules = new Set<string>();
    const references = new Set<string>();
    const walk = (x: JsonValue | undefined): void => {
      if (Array.isArray(x)) return x.forEach(walk);
      if (x === null || typeof x !== "object") return;
      if ((x.kind === "app" || x.kind === "name" || (types === "with-types" && x.kind === "const")) && typeof x.id === "number") {
        const def = table[String(x.id)];
        const owner = def ? ownerOf.get(def.id) : undefined;
        if (x.kind !== "const" && owner === moduleName && def?.name) references.add(def.name);
        if (owner === "contract" && def?.name && generated.has(def.name)) modules.add(def.name);
        else if (owner && owner !== "contract" && owner !== "Vdm" && generated.has(owner)) modules.add(owner);
      }
      if (x.kind === "app" && x.opcode === "matchVariant" && Array.isArray(x.args)) {
        for (const a of x.args) {
          if (a !== null && typeof a === "object" && !Array.isArray(a) && a.kind === "str" && typeof a.value === "string" && a.value !== "contract" && generated.has(a.value)) modules.add(a.value);
        }
      }
      for (const v of Object.values(x)) walk(v);
    };
    walk(node);
    return { modules: [...modules].sort(), references: [...references].sort() };
  };
  const sourceText = mainSourceText ?? await Bun.file(file).text(), sourceLines = mainNorm?.sourceLines ?? sourceText.split("\n");
  const declSpans: (DeclSpanCode | null)[] = [];
  const sourceOf = (d: Declaration): DeclSource | null => {
    const expr = d.expr;
    if (expr === null || expr === undefined || typeof expr !== "object" || Array.isArray(expr) || typeof expr.id !== "number") {
      declSpans.push(null);
      return null;
    }
    const name = map.map[String(d.id)], body = map.map[String(expr.id)];
    if (!name || !body) throw new Error(`Quint source map missing declaration ${d.name ?? d.id} in ${moduleName}`);
    if (mainNorm !== null) {
      const nc = mainNorm.origToCode.get(name[1].line + 1);
      const ec = mainNorm.origToCode.get(body[2].line + 1);
      const endLineStart = mainNorm.lineStarts[body[2].line];
      declSpans.push(nc !== undefined && ec !== undefined && endLineStart !== undefined ? { nameCodeLine: nc, bodyEndCodeLine: ec, bodyEndCol: body[2].index - endLineStart } : null);
    } else {
      declSpans.push(null);
    }
    const lineStart = sourceText.lastIndexOf("\n", name[1].index) + 1;
    const indent = sourceText.slice(lineStart).match(/^[ \t]*/)![0];
    const text = sourceText.slice(lineStart + indent.length, body[2].index + 1).split("\n").map((l) => l.startsWith(indent) ? l.slice(indent.length) : l.trimStart()).join("\n");
    const comment: string[] = [];
    for (let i = name[1].line - 1; i >= 0; i--) {
      const c = quintCommentText(sourceLines[i]!);
      if (c === null || c.startsWith("---")) break;
      comment.unshift(c);
    }
    return { text, comment };
  };
  const header = quintHeaderFromLines(sourceLines);
  const decls: QuintDecl[] = [];
  for (const d of self.declarations) {
    const kind = declKind(d);
    if (kind === null || d.name === undefined) continue;
    const ann = kind === "var" && d.typeAnnotation ? table[String(d.typeAnnotation.id)] : undefined;
    const owner = ann ? ownerOf.get(ann.id) : undefined;
    const varType = ann?.name && owner && generated.has(owner) ? { module: owner, name: ann.name } : null;
    const refs = referencesOf(d.expr, "expressions");
    const expr = d.expr;
    const node = expr !== null && typeof expr === "object" && !Array.isArray(expr) ? expr : null;
    const intLiteral = node !== null && node.kind === "int" && typeof node.value === "number" ? node.value : null;
    const args = node !== null && node.kind === "app" && node.opcode === "Set" && Array.isArray(node.args) ? node.args : null;
    const values = args === null ? null : args.map((a) => a !== null && typeof a === "object" && !Array.isArray(a) && a.kind === "str" && typeof a.value === "string" ? a.value : null);
    const strings = values !== null && values.every((v): v is string => v !== null) ? values : null;
    const target = node !== null && node.kind === "name" && typeof node.id === "number" ? table[String(node.id)] : undefined;
    const alias = target?.name !== undefined && ownerOf.get(target.id) === moduleName ? target.name : null;
    decls.push({
      name: d.name,
      kind,
      at: at(d.id),
      modules: refs.modules,
      references: refs.references,
      intLiteral,
      strings,
      alias,
      varKind: kind === "var" ? d.typeAnnotation?.kind ?? null : null,
      varType,
      isCallVar: varType?.module === "contract" && varType.name === "Call",
      source: sourceOf(d),
    });
  }
  const contracts = [...new Set(self.declarations.flatMap((d) => referencesOf([d.expr ?? null, d.typeAnnotation ?? null, d.type ?? null], "with-types").modules))].sort();
  const built: QuintModule = { file: mappedFile, name: moduleName, at: at(self.id), decls, contracts, header, typecheckOut: out, compiledIr: c, stage: analyzed.stage };
  if (cacheKey !== null) {
    const irKey = `${cacheKey}-ir`;
    if (irMemCache.size >= 512) irMemCache.clear();
    irMemCache.set(irKey, c);
    cachePut(irKey, outJson, true);
    const stripPriv = (p: string): string => (p.startsWith("/private/tmp/") ? p.slice("/private".length) : p);
    const normMapped = stripPriv(mappedFile);
    const replaceMapped = (text: string): string => {
      let res = text;
      const priv = normMapped.startsWith("/tmp/") ? `/private${normMapped}` : null;
      if (priv !== null) res = res.replaceAll(JSON.stringify(priv).slice(1, -1), "__SSOT_Q_MAPPED_FILE__");
      res = res.replaceAll(JSON.stringify(normMapped).slice(1, -1), "__SSOT_Q_MAPPED_FILE__");
      if (mappedFile !== normMapped && mappedFile !== priv) {
        res = res.replaceAll(JSON.stringify(mappedFile).slice(1, -1), "__SSOT_Q_MAPPED_FILE__");
      }
      return res;
    };
    if (ciMode && mainNorm !== null) {
      let ok = true;
      const codeLineOf = (pos: Position | null): number | null => {
        if (pos === null) return null;
        if (stripPriv(pos.file) !== normMapped) { ok = false; return null; }
        const idx = mainNorm.origToCode.get(pos.line);
        if (idx === undefined) { ok = false; return null; }
        return idx;
      };
      const modAtCode = codeLineOf(built.at);
      const encodedDecls = built.decls.map((d, i) => {
        const span = declSpans[i] ?? null;
        if (d.source !== null && span === null) ok = false;
        const { source: _src, ...rest } = d;
        return { ...rest, atCodeLine: codeLineOf(d.at), span };
      });
      if (ok) {
        const payload = replaceMapped(JSON.stringify({
          file: built.file,
          name: built.name,
          at: built.at,
          atCodeLine: modAtCode,
          decls: encodedDecls,
          contracts: built.contracts,
        }));
        cachePut(cacheKey, payload, true);
      }
    } else {
      const moduleJson = replaceMapped(JSON.stringify({ ...built, stage: undefined, compiledIr: undefined, typecheckOut: "" }));
      cachePut(cacheKey, moduleJson, true);
    }
  }
  return { kind: "ok", module: built, diagnostics: [] };
  };
  return cacheKey !== null ? singleFlight(cacheKey, tryReadCompile, computeCompile) : computeCompile();
}
