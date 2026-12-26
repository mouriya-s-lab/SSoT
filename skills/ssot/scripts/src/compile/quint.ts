import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { cacheCopyOut, cacheEnabled, cacheGet, cachePut, cachePutFile, recordProfile, recordSlow, singleFlight } from "../cache";
import { type Diagnostic, type Position, type Subject, assertNever, diag, global } from "../diag";
import { type Origin } from "../gen/contract";
import { replaceFile } from "../files";
import { loadQuintRuntime } from "../install";
import { type RawTrace, type SpooledTrace, type StoredTrace, actionOf } from "../itf";
import { runGroup } from "../proc";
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
    const hasher = createHash("sha256");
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
    const hasher = createHash("sha256");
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
      cacheKey = `qtc-${createHash("sha256").update(`qtc-v1\0${bundleDigest}`).digest("hex")}`;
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
    const hasher = createHash("sha256");
    hasher.update(`\0${source}\0`);
    bundleDigest = hasher.digest("hex");
    cacheKey = `qtc-${createHash("sha256").update(`qtc-v1\0${bundleDigest}`).digest("hex")}`;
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
      replaceFile(file, source);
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
  replaceFile(file, source);
  try {
    return await typecheckFile(file, dirname(file), "probe");
  } catch (err) {
    return [{ explanation: err instanceof Error ? err.message : String(err), locs: [] }];
  }
}

export interface TraceSpool {
  readonly path: () => string;
  readonly runs: Map<string, Promise<SimRun<SpooledTrace>>>;
}

export function withTraceSpool<T>(body: (spool: TraceSpool) => Promise<T>): Promise<T> {
  return withTempDir("/tmp/ssot-traces-", async (dir) => {
    let next = 0;
    return { kind: "discard", value: await body({ path: () => join(dir, `${next++}.json`), runs: new Map() }) };
  });
}

export interface RustSimOptions {
  readonly spool: TraceSpool;
  readonly file: string;
  readonly stage?: unknown;
  readonly virtual?: VirtualStage;
  readonly main: string;
  readonly init?: string;
  readonly step?: string;
  readonly invariant: string | null;
  readonly stopWhen?: { readonly observation: string; readonly traces: number };
  readonly maxSamples: number;
  readonly maxSteps: number;
  readonly seed: string;
  readonly mbt: boolean;
  readonly outItfDir: string;
  readonly workDir: string;
  readonly deadlineMs: number;
}

type SimStop =
  | { readonly kind: "timeout"; readonly ms: number }
  | { readonly kind: "failed"; readonly status: string; readonly errors: readonly QuintError[]; readonly ms: number };

type SimRun<T> = SimStop | { readonly kind: "ok" | "violation" | "observed"; readonly traces: readonly T[]; readonly ms: number };

export type RustSimResult = SimRun<StoredTrace>;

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

interface Batch {
  readonly seed: string;
  readonly samples: number;
  readonly keep: number;
  readonly deadlineMs: number;
}

interface SampledTrace {
  readonly seed: string;
  readonly result: boolean;
  readonly states: RawTrace;
}

type Evaluated = SimStop | { readonly kind: "ok" | "violation" | "observed"; readonly traces: readonly SampledTrace[]; readonly bytes: number; readonly ms: number };

interface SimOutput {
  readonly status: string;
  readonly errors?: readonly unknown[];
  readonly bestTraces?: readonly Omit<SampledTrace, "seed">[];
}

export const SIMULATION_SHARDS = 4;
const FIRST_BATCH = 2;
const BATCH_BYTES = 2 ** 22;

function shardSeed(seed: string, shard: number): string {
  const digest = createHash("sha256").update(`${seed}/${shard}`).digest("hex");
  return BigInt(`0x${digest.slice(0, 16)}`).toString();
}

function store(spool: TraceSpool, { result, states }: SampledTrace): SpooledTrace {
  const status = result ? "ok" : "violation";
  const stored = spool.path();
  writeFileSync(stored, JSON.stringify({ ...states, "#meta": { ...states["#meta"], status } }));
  return { stored, status, actions: states.states.map(actionOf) };
}

function compareQuality(a: SpooledTrace, b: SpooledTrace): number {
  if (a.status !== b.status) return a.status === "violation" ? -1 : 1;
  return a.status === "violation" ? a.actions.length - b.actions.length : b.actions.length - a.actions.length;
}

function insertByQuality(traces: SpooledTrace[], trace: SpooledTrace): void {
  let base = 0;
  for (let size = traces.length; size > 1; ) {
    const half = size >> 1;
    if (compareQuality(traces[base + half]!, trace) <= 0) base += half;
    size -= half;
  }
  const at = traces.length > 0 && compareQuality(traces[base]!, trace) < 0 ? base + 1 : base;
  traces.splice(at, 0, trace);
}

async function sampleShard(evaluate: (batch: Batch) => Promise<Evaluated>, opts: RustSimOptions, seed: string, samples: number): Promise<SimRun<SpooledTrace>> {
  const traces: SpooledTrace[] = [];
  let from = seed;
  let left = samples;
  let size = FIRST_BATCH;
  let ms = 0;
  let violated = false;
  while (true) {
    const asked = Math.min(left, size + 1);
    const batch = await evaluate({ seed: from, samples: asked, keep: asked, deadlineMs: opts.deadlineMs - ms });
    ms += batch.ms;
    if (batch.kind === "timeout" || batch.kind === "failed") return { ...batch, ms };
    const sampled = batch.traces.toSorted((a, b) => (BigInt(a.seed) < BigInt(b.seed) ? -1 : BigInt(a.seed) > BigInt(b.seed) ? 1 : 0));
    const next = asked < left && sampled.length === asked ? sampled.pop()! : null;
    violated ||= sampled.some((t) => !t.result) || (next === null && batch.kind === "violation");
    for (const t of sampled) insertByQuality(traces, store(opts.spool, t));
    if (next === null) return { kind: violated ? "violation" : "ok", traces, ms };
    from = next.seed;
    left -= sampled.length;
    size = Math.max(1, Math.floor((BATCH_BYTES * asked) / batch.bytes));
  }
}

function mergeShards(shards: readonly SimRun<SpooledTrace>[]): SimRun<SpooledTrace> {
  const ms = Math.max(...shards.map((shard) => shard.ms));
  const traces: SpooledTrace[] = [];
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
  const violations = traces.filter((t) => t.status === "violation").sort((a, b) => a.actions.length - b.actions.length);
  return { kind: violated ? "violation" : "ok", traces: [...violations, ...traces.filter((t) => t.status !== "violation")], ms };
}

export async function runRustSimulation(opts: RustSimOptions): Promise<RustSimResult> {
  const { runs } = opts.spool;
  const digest = quintSimDigest(opts.file, true, undefined, opts.virtual)?.digest ?? null;
  const key = JSON.stringify([digest, opts.main, opts.init, opts.step, opts.invariant, opts.stopWhen, opts.maxSamples, opts.maxSteps, opts.seed, opts.mbt, opts.deadlineMs]);
  const shared = digest === null ? undefined : runs.get(key);
  if (shared !== undefined) {
    const run = await shared;
    if (run.kind !== "failed") return named(run, opts.outItfDir);
  }
  const own = simulate(opts, digest);
  if (shared === undefined && digest !== null) runs.set(key, own);
  return named(await own, opts.outItfDir);
}

function named(run: SimRun<SpooledTrace>, outItfDir: string): RustSimResult {
  if (run.kind === "timeout" || run.kind === "failed") return run;
  return { ...run, traces: run.traces.map((t, i) => ({ ...t, file: join(outItfDir, `t_${i}.itf.json`) })) };
}

async function simulate(opts: RustSimOptions, digest: string | null): Promise<SimRun<SpooledTrace>> {
  const evaluate = await evaluatorFor(opts, digest);
  if (opts.stopWhen !== undefined) {
    const out = await evaluate({ seed: opts.seed, samples: opts.maxSamples, keep: opts.stopWhen.traces, deadlineMs: opts.deadlineMs });
    if (out.kind === "timeout" || out.kind === "failed") return out;
    return { kind: out.kind, traces: out.traces.map((t) => store(opts.spool, t)), ms: out.ms };
  }
  const count = Math.min(SIMULATION_SHARDS, opts.maxSamples);
  if (count === 1) return sampleShard(evaluate, opts, opts.seed, 1);
  const shards = await Promise.all(Array.from({ length: count }, (_, shard) =>
    sampleShard(evaluate, opts, shardSeed(opts.seed, shard), Math.floor(opts.maxSamples / count) + (shard < opts.maxSamples % count ? 1 : 0))));
  return mergeShards(shards);
}

type Payload =
  | { readonly kind: "failed"; readonly errors: readonly QuintError[] }
  | { readonly kind: "ready"; readonly parsed: string; readonly source: string; readonly errorOf: (raw: unknown) => QuintError };

async function payloadOf(opts: RustSimOptions): Promise<Payload> {
  opts.virtual?.materialize();
  const rt = await loadQuintRuntime();
  let stage: InProcessStage;
  if (opts.stage !== undefined) {
    stage = opts.stage as InProcessStage;
  } else {
    const analyzed = await analyzeInProcess(opts.file);
    if (!analyzed.ok) return { kind: "failed", errors: analyzed.stage.errors ?? [] };
    stage = analyzed.stage;
  }
  const initRes = rt.toExpr(stage, opts.init ?? "init", { kind: "action", flag: "init" });
  const stepRes = rt.toExpr(stage, opts.step ?? "step", { kind: "action", flag: "step" });
  const invRes = rt.toExpr(stage, opts.invariant ?? "true");
  const stopRes = opts.stopWhen === undefined ? [] : [rt.toExpr(stage, opts.stopWhen.observation)];
  const errors = [initRes, stepRes, invRes, ...stopRes].flatMap((r) => {
    if (!r.isLeft()) return [];
    const found: readonly unknown[] = Array.isArray(r.value) ? r.value : [r.value];
    return found.map((e) => rt.mkErrorMessage(stage.sourceMap)(e));
  });
  if (errors.length > 0) return { kind: "failed", errors };
  return {
    kind: "ready",
    parsed: stringifyRustPayload(rt, {
      modules: [],
      table: stage.resolver!.table,
      main: opts.main,
      init: initRes.value,
      step: stepRes.value,
      invariants: [invRes.value],
      observations: stopRes.map((r) => r.value),
    }),
    source: JSON.stringify(stage.path ?? opts.file),
    errorOf: (raw) => rt.mkErrorMessage(stage.sourceMap)(rt.reviveQuintError(raw)),
  };
}

function decodeTraces(jsonLine: string, traces: SimOutput["bestTraces"] = []): SampledTrace[] {
  const seeds = [...jsonLine.matchAll(/"seed":(\d+)/g)];
  if (seeds.length !== traces.length) throw new Error(`Rust evaluator returned ${traces.length} trace(s) with ${seeds.length} seed(s)`);
  return traces.map((t, i) => ({ seed: seeds[i]![1]!, result: t.result, states: t.states }));
}

async function evaluatorFor(opts: RustSimOptions, digest: string | null): Promise<(batch: Batch) => Promise<Evaluated>> {
  const exe = await rustEvaluatorExe();
  const st = cacheEnabled() && opts.deadlineMs >= 600_000 && digest !== null ? statSync(exe, { throwIfNoEntry: false }) : undefined;
  const cacheBase = st === undefined ? null
    : `qsimb-v1\0${exe}\0${st.size}\0${st.mtimeMs}\0${digest}\0${opts.main}\0${opts.init ?? "init"}\0${opts.step ?? "step"}\0${opts.invariant ?? "true"}\0${opts.stopWhen?.observation ?? ""}\0${opts.maxSteps}\0${opts.mbt}`;
  let payload: Promise<Payload> | null = null;

  const compute = async (batch: Batch, key: string | null): Promise<Evaluated> => {
    payload ??= payloadOf(opts);
    const ready = await payload;
    if (ready.kind === "failed") return { kind: "failed", status: "error", errors: ready.errors, ms: 0 };
    const input = `{"parsed":${ready.parsed},"source":${ready.source},"nruns":${batch.samples},"nsteps":${opts.maxSteps},"ntraces":${batch.keep},"nthreads":1,"stopping_observations":${opts.stopWhen === undefined ? "[]" : "[0]"},"seed":${BigInt(batch.seed)},"mbt":${opts.mbt},"verbosity":0}`;
    await acquire();
    try {
      const started = performance.now();
      const { code, stdout, stderr, timedOut } = await runGroup({ command: [exe, "simulate-from-stdin"], cwd: opts.workDir, input, deadlineMs: batch.deadlineMs });
      const elapsed = performance.now() - started;
      recordProfile("quint:rust-proc", false, elapsed);
      recordSlow("quint:rust-proc", elapsed, `${opts.main}:${opts.invariant ?? "none"} (${batch.samples}x${opts.maxSteps},n=${batch.keep})`);
      const ms = Math.round(elapsed);
      if (timedOut || elapsed > batch.deadlineMs) return { kind: "timeout", ms };
      if (code !== 0) {
        return { kind: "failed", status: "error", errors: [{ explanation: `[QNT516] Rust evaluator exited with code ${code}${stderr.trim() ? `\n${stderr.trim()}` : ""}`, locs: [] }], ms };
      }
      const jsonLine = stdout.split("\n").find((l) => l.trimStart().startsWith("{"));
      if (jsonLine === undefined) {
        return { kind: "failed", status: "error", errors: [{ explanation: `[QNT516] Rust evaluator produced no JSON output`, locs: [] }], ms };
      }
      const out = JSON.parse(jsonLine) as SimOutput;
      if (out.status !== "ok" && out.status !== "violation" && out.status !== "observed") {
        return { kind: "failed", status: out.status ?? "missing-status", errors: (out.errors ?? []).map(ready.errorOf), ms };
      }
      if (key !== null) {
        const copy = opts.spool.path();
        writeFileSync(copy, `${ms}\n${jsonLine}`);
        cachePutFile(key, "json", copy);
        rmSync(copy);
      }
      return { kind: out.status, traces: decodeTraces(jsonLine, out.bestTraces), bytes: jsonLine.length, ms };
    } finally {
      release();
    }
  };

  const cached = (key: string): Evaluated | null => {
    const started = performance.now();
    const copy = opts.spool.path();
    if (!cacheCopyOut(key, "json", copy)) return null;
    const text = readFileSync(copy, "utf8");
    rmSync(copy);
    const split = text.indexOf("\n");
    const jsonLine = text.slice(split + 1);
    const out = JSON.parse(jsonLine) as SimOutput & { readonly status: "ok" | "violation" | "observed" };
    recordProfile("quint:sim", true, performance.now() - started);
    return { kind: out.status, traces: decodeTraces(jsonLine, out.bestTraces), bytes: jsonLine.length, ms: Number(text.slice(0, split)) };
  };

  return (batch) => {
    if (cacheBase === null) return compute(batch, null);
    const key = `qsimb-${createHash("sha256").update(`${cacheBase}\0${batch.samples}\0${batch.keep}\0${batch.seed}`).digest("hex")}`;
    return singleFlight(key, () => cached(key), () => compute(batch, key));
  };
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
      const hasher = createHash("sha256");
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
        replaceFile(out, irRaw);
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
  if (writeIrFile) replaceFile(out, outJson);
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
  const sourceText = mainSourceText ?? readFileSync(file, "utf8"), sourceLines = mainNorm?.sourceLines ?? sourceText.split("\n");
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
