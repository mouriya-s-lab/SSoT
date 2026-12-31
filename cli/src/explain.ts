import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { replaceFile } from "./files";
import { basename, join, relative, resolve } from "node:path";
import { readStdinText } from "./io";
import { compileLikeC4 } from "./compile/likec4";
import { type QuintDecl, type QuintModule, type VirtualStage, compileBehavior, compiledIrOf } from "./compile/quint";
import {
  type VdmClause,
  type VdmDefinition,
  type VdmExport,
  type VdmImportItem,
  type VdmModule,
  compileVdm,
} from "./compile/vdm";
import { conceptsOf, typeKey } from "./concepts";
import { type Diagnostic, assertNever, global } from "./diag";
import { type KnownName, type NameConflict, type NameOf, knownNames, nameConflicts } from "./explain-names";
import { generateSettled } from "./gen/settle";
import { type JargonViolation, scanExplainJargon } from "./jargon-firewall";
import { type JsonLike, sha256Version } from "./json";
import { elementOfModule, subjectOfModule, theoryImporters } from "./model";
import { type Participant, projectParticipants } from "./participants";
import { filesIn } from "./readings";
import { type CompositionDiagram, projectComposition } from "./render/composition";
import {
  type LabelInfo,
  type QuintActionMeta,
  type QuintGlossary,
  type VdmGlossary,
  resolveVdmGlossaries,
} from "./render/labels";
import { type PropertiesDiagram, projectProperties } from "./render/wiring";
import { importCycleRules, isRunnable, moduleSubject } from "./rules/cross";
import type { InitialStates } from "./evaluate";
import { admit } from "./explore/gate";
import { implicitRules } from "./rules/implicit";
import { type Locale, defaultLocale, localeUsage, parseLocale } from "./locale";
import { withLazyTempDir } from "./tempdir";

export type ExplainStatus = "fresh" | "stale" | "missing" | "orphaned";
export type ExplainCarrier = "vdm" | "quint";
export type ExplainLayer = "theory" | "contract" | "behavior";
export type GherkinStepKeyword = "Given" | "When" | "Then" | "And" | "But";
export type GherkinScenarioKind = "behavior" | "refusal" | "forbidden" | "invariant" | "law" | "witness" | "violation";

export interface GherkinStep {
  readonly keyword: GherkinStepKeyword;
  readonly text: string;
}

export interface AuthoredGherkinScenario {
  readonly id?: string;
  readonly title: string;
  readonly kind: GherkinScenarioKind;
  readonly tags?: readonly string[];
  readonly steps: readonly GherkinStep[];
  readonly sourceKeys?: readonly string[];
  readonly traceTarget?: string;
}

export interface AuthoredGherkinRule {
  readonly id?: string;
  readonly title: string;
  readonly description?: string;
  readonly sourceKeys?: readonly string[];
  readonly scenarios: readonly AuthoredGherkinScenario[];
}

export interface AuthoredGherkinFeature {
  readonly feature: string;
  readonly narrative?: string;
  readonly background?: readonly GherkinStep[];
  readonly rules: readonly AuthoredGherkinRule[];
}

export interface ExplainSidecarItem {
  readonly version: string;
  readonly title?: string;
  readonly summary?: string;
  readonly description?: string;
  readonly concern?: readonly string[];
  readonly section?: string;
  readonly quotes?: Readonly<Record<string, string>>;
  readonly gherkin?: AuthoredGherkinFeature;
}

export interface ExplainSidecarFile {
  readonly schema: 1;
  readonly carrier: ExplainCarrier;
  readonly module: string;
  readonly items: Readonly<Record<string, ExplainSidecarItem>>;
}

export interface ExplainItemCheck {
  readonly carrier: ExplainCarrier;
  readonly layer: ExplainLayer;
  readonly module: string;
  readonly key: string;
  readonly status: ExplainStatus;
  readonly required: boolean;
  readonly currentVersion: string | null;
  readonly storedVersion: string | null;
  readonly location: string | null;
  readonly formalSnippet: string | null;
  readonly diagramId: string | null;
}

export interface ExplainItemReport extends ExplainItemCheck {
  readonly knownNames: readonly KnownName[];
}

export interface ExplainReport {
  readonly designDir: string;
  readonly ok: boolean;
  readonly error: string | null;
  readonly diagnostics: readonly Diagnostic[];
  readonly summary: {
    readonly fresh: number;
    readonly stale: number;
    readonly missing: number;
    readonly orphaned: number;
    readonly optionalMissing: number;
    readonly jargon: number;
    readonly naming: number;
  };
  readonly items: readonly ExplainItemReport[];
  readonly jargonViolations: readonly JargonViolation[];
  readonly nameConflicts: readonly NameConflict[];
}

export interface ExplainCoverageSummary {
  readonly fresh: number;
  readonly stale: number;
  readonly missing: number;
  readonly orphaned: number;
  readonly items: readonly {
    readonly carrier: ExplainCarrier;
    readonly module: string;
    readonly key: string;
    readonly status: ExplainStatus;
    readonly location: string | null;
    readonly diagramId: string | null;
  }[];
}

export interface ExplainQuintInput {
  readonly module: QuintModule;
  readonly ir: unknown;
  readonly composition: CompositionDiagram;
  readonly properties: PropertiesDiagram;
  readonly participants: readonly Participant[];
}

export class ExplainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExplainError";
  }
}

export class ExplainJargonError extends ExplainError {
  readonly violations: readonly JargonViolation[];

  constructor(violations: readonly JargonViolation[]) {
    super(`detected ${violations.length} formal jargon or banned-term violation(s); write refused`);
    this.name = "ExplainJargonError";
    this.violations = violations;
  }
}

interface FormalItem {
  readonly carrier: ExplainCarrier;
  readonly layer: ExplainLayer;
  readonly module: string;
  readonly key: string;
  readonly version: string;
  readonly required: boolean;
  readonly location: string | null;
  readonly formalSnippet: string | null;
  readonly diagramId: string | null;
}

interface VdmToken {
  readonly text: string;
  readonly line: number;
  readonly col: number;
  readonly isIdent: boolean;
}

interface RawIrRecord {
  readonly [key: string]: unknown;
}

interface RawIrDecl {
  readonly id: number;
  readonly kind: string;
  readonly name?: string;
  readonly qualifier?: string;
  readonly expr?: unknown;
  readonly type?: unknown;
  readonly typeAnnotation?: unknown;
  readonly importedFrom?: { readonly protoName?: string };
}

interface RawIrModule {
  readonly name: string;
  readonly declarations: readonly RawIrDecl[];
}

interface ParsedIr {
  readonly modules: readonly RawIrModule[];
  readonly table: ReadonlyMap<number, RawIrDecl>;
  readonly ownerOf: ReadonlyMap<number, string>;
  readonly nameOf: ReadonlyMap<number, string>;
}

interface CompiledDesign {
  readonly root: string;
  readonly failed: boolean;
  readonly vdmModules: readonly VdmModule[];
  readonly initials: InitialStates;
  readonly theoryModules: ReadonlySet<string>;
  readonly quintModules: readonly ExplainQuintInput[];
  readonly diagnostics: readonly Diagnostic[];
}

export function explainItemStatusKey(carrier: ExplainCarrier, module: string, key: string): string {
  return `${carrier}:${module}:${key}`;
}

export function formatExplainSummaryLine(summary: {
  readonly fresh: number;
  readonly stale: number;
  readonly missing: number;
  readonly orphaned: number;
  readonly jargon?: number;
  readonly naming?: number;
}): string {
  const parts = [
    `${summary.fresh} fresh`,
    `${summary.stale} stale`,
    `${summary.missing} missing`,
  ];
  if (summary.orphaned > 0) parts.push(`${summary.orphaned} orphaned`);
  if ((summary.jargon ?? 0) > 0) parts.push(`${summary.jargon} jargon`);
  if ((summary.naming ?? 0) > 0) parts.push(`${summary.naming} naming`);
  return `explain check: ${parts.join(" · ")}`;
}

function isIdentStart(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95;
}

function isIdentPart(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return isIdentStart(ch) || (code >= 48 && code <= 57) || code === 39;
}

function isDigit(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return code >= 48 && code <= 57;
}

const VDM_MULTI_OPS = [
  "<=>",
  "==>",
  "|->",
  "<-:",
  ":->",
  "->",
  "+>",
  "==",
  ":=",
  "<>",
  "<=",
  ">=",
  "=>",
  "++",
  "<:",
  ":>",
  "**",
] as const;

function tokenizeVdm(source: string): VdmToken[] {
  const tokens: VdmToken[] = [];
  let i = 0;
  let line = 1;
  let col = 1;
  const len = source.length;
  const advance = (count: number): void => {
    for (let k = 0; k < count; k++) {
      if (source[i] === "\n") {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
    }
  };
  while (i < len) {
    const ch = source[i]!;
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      advance(1);
      continue;
    }
    if (ch === "-" && source[i + 1] === "-") {
      while (i < len && source[i] !== "\n") advance(1);
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      advance(2);
      while (i < len && !(source[i] === "*" && source[i + 1] === "/")) advance(1);
      if (i < len) advance(2);
      continue;
    }
    const startLine = line;
    const startCol = col;
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let text = ch;
      advance(1);
      while (i < len) {
        const cur = source[i]!;
        text += cur;
        advance(1);
        if (cur === "\\" && i < len) {
          text += source[i]!;
          advance(1);
          continue;
        }
        if (cur === quote) break;
      }
      tokens.push({ text, line: startLine, col: startCol, isIdent: false });
      continue;
    }
    if (ch === "<" && i + 1 < len && isIdentStart(source[i + 1]!)) {
      let j = i + 2;
      while (j < len && isIdentPart(source[j]!)) j++;
      if (source[j] === ">") {
        const text = source.slice(i, j + 1);
        advance(text.length);
        tokens.push({ text, line: startLine, col: startCol, isIdent: false });
        continue;
      }
    }
    if (isIdentStart(ch)) {
      let j = i + 1;
      while (j < len && isIdentPart(source[j]!)) j++;
      const text = source.slice(i, j);
      advance(text.length);
      tokens.push({ text, line: startLine, col: startCol, isIdent: true });
      continue;
    }
    if (isDigit(ch)) {
      let j = i + 1;
      while (j < len && (isDigit(source[j]!) || source[j] === ".")) j++;
      const text = source.slice(i, j);
      advance(text.length);
      tokens.push({ text, line: startLine, col: startCol, isIdent: false });
      continue;
    }
    let matchedOp: string | null = null;
    for (const op of VDM_MULTI_OPS) {
      if (source.startsWith(op, i)) {
        matchedOp = op;
        break;
      }
    }
    if (matchedOp !== null) {
      advance(matchedOp.length);
      tokens.push({ text: matchedOp, line: startLine, col: startCol, isIdent: false });
      continue;
    }
    advance(1);
    tokens.push({ text: ch, line: startLine, col: startCol, isIdent: false });
  }
  return tokens;
}

const VDM_SECTION_KEYWORDS = new Set(["types", "state", "values", "functions", "operations"]);

function sliceVdmDefinitionTokens(
  allTokens: readonly VdmToken[],
  sortedDefs: readonly VdmDefinition[],
  index: number,
): readonly VdmToken[] {
  const def = sortedDefs[index]!;
  const nextDef = sortedDefs[index + 1] ?? null;
  const startIdx = allTokens.findIndex(
    (t) => t.line > def.location.line || (t.line === def.location.line && t.col >= def.location.col),
  );
  if (startIdx < 0) return [];
  const nextIdx = nextDef === null
    ? allTokens.length
    : allTokens.findIndex(
        (t, idx) =>
          idx > startIdx &&
          (t.line > nextDef.location.line || (t.line === nextDef.location.line && t.col >= nextDef.location.col)),
      );
  const limit = nextIdx < 0 ? allTokens.length : nextIdx;
  const out: VdmToken[] = [];
  let depth = 0;
  for (let k = startIdx; k < limit; k++) {
    const tok = allTokens[k]!;
    if (depth === 0 && k > startIdx) {
      if (VDM_SECTION_KEYWORDS.has(tok.text)) break;
      if (tok.text === "end") {
        if (def.category === "state") {
          out.push(tok);
          break;
        }
        break;
      }
    }
    if (tok.text === "(" || tok.text === "[" || tok.text === "{") depth++;
    else if ((tok.text === ")" || tok.text === "]" || tok.text === "}") && depth > 0) depth--;
    out.push(tok);
  }
  while (out.length > 0 && out[out.length - 1]!.text === ";") out.pop();
  return out;
}

function normalizeVdmClause(clause: VdmClause): JsonLike {
  return {
    pattern: tokenizeVdm(clause.pattern).map((t) => t.text),
    expression: tokenizeVdm(clause.expression).map((t) => t.text),
  };
}

function compareImportItem(a: VdmImportItem, b: VdmImportItem): number {
  return a.kind.localeCompare(b.kind)
    || (a.name ?? "").localeCompare(b.name ?? "")
    || (a.renamed ?? "").localeCompare(b.renamed ?? "");
}

function compareExport(a: VdmExport, b: VdmExport): number {
  const aName = a.kind === "all" ? "" : a.name;
  const bName = b.kind === "all" ? "" : b.name;
  const aStruct = a.kind === "type" ? (a.struct ? 1 : 0) : 0;
  const bStruct = b.kind === "type" ? (b.struct ? 1 : 0) : 0;
  return a.kind.localeCompare(b.kind) || aName.localeCompare(bName) || aStruct - bStruct;
}

function extractReferencedIdents(tokens: readonly VdmToken[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i]!;
    if (!tok.isIdent) continue;
    const prev = i > 0 ? tokens[i - 1]!.text : null;
    if (prev === "`" || prev === ".") continue;
    out.add(tok.text);
  }
  return out;
}

function readSourceText(file: string): string {
  if (!file || !existsSync(file)) return "";
  try {
    return readFileSync(file, "utf8");
  } catch {
    return "";
  }
}

function findStateLine(lines: readonly string[], stateLine: number, pattern: RegExp): number {
  for (let i = Math.max(0, stateLine); i < lines.length; i++) {
    const trimmed = (lines[i] ?? "").trim();
    if (pattern.test(trimmed)) return i + 1;
    if (/^end\b/.test(trimmed)) break;
  }
  return stateLine;
}

function compactSnippet(tokens: readonly VdmToken[], maxLen = 240): string {
  const joined = tokens.map((t) => t.text).join(" ");
  return joined.length <= maxLen ? joined : `${joined.slice(0, maxLen - 1)}…`;
}

function enumerateVdmItems(module: VdmModule, isTheory: boolean, initials: InitialStates): readonly FormalItem[] {
  const sourceText = readSourceText(module.file);
  const sourceLines = sourceText ? sourceText.split(/\r?\n/) : [];
  const allTokens = tokenizeVdm(sourceText);
  const sortedDefs = [...module.definitions].sort(
    (a, b) => a.location.line - b.location.line || a.location.col - b.location.col,
  );
  const defTokens = new Map<VdmDefinition, readonly VdmToken[]>();
  for (let i = 0; i < sortedDefs.length; i++) {
    defTokens.set(sortedDefs[i]!, sliceVdmDefinitionTokens(allTokens, sortedDefs, i));
  }

  const exportsAll = module.exports.some((e) => e.kind === "all");
  const exportedTypes = new Map<string, boolean>();
  const exportedOps = new Set<string>();
  const exportedFns = new Set<string>();
  for (const e of module.exports) {
    switch (e.kind) {
      case "all":
        break;
      case "type":
        exportedTypes.set(e.name, e.struct);
        break;
      case "operation":
        exportedOps.add(e.name);
        break;
      case "function":
        exportedFns.add(e.name);
        break;
      case "value":
        break;
      default:
        assertNever(e);
    }
  }

  const localHelpers = new Map<string, { readonly baseHash: string; readonly directDeps: ReadonlySet<string> }>();
  const callablePreTokens = new Map<VdmDefinition, readonly VdmToken[] | null>();
  const callablePostTokens = new Map<VdmDefinition, readonly VdmToken[] | null>();
  const callableBodyTokens = new Map<VdmDefinition, readonly VdmToken[] | null>();

  for (const def of module.definitions) {
    if (def.category === "operation" || def.category === "function") {
      const pre = def.pre !== null ? tokenizeVdm(def.pre) : null;
      const post = def.post !== null ? tokenizeVdm(def.post) : null;
      const body = def.kind === "explicit" && def.body === "specified" ? (defTokens.get(def) ?? []) : null;
      callablePreTokens.set(def, pre);
      callablePostTokens.set(def, post);
      callableBodyTokens.set(def, body);
    }
  }

  const localHelperNames = new Set<string>();
  for (const def of module.definitions) {
    if (def.category === "function") localHelperNames.add(def.name);
    else if (def.category === "value") {
      for (const name of def.names) localHelperNames.add(name);
    }
  }

  for (const def of module.definitions) {
    if (def.category === "function") {
      const pre = callablePreTokens.get(def) ?? null;
      const post = callablePostTokens.get(def) ?? null;
      const body = callableBodyTokens.get(def) ?? null;
      const shadowed = new Set<string>([def.name]);
      for (const p of def.params) if (p.name !== null) shadowed.add(p.name);
      if (def.result.name !== null) shadowed.add(def.result.name);
      const refs = new Set<string>();
      for (const list of [pre, post, body]) {
        if (!list) continue;
        for (const id of extractReferencedIdents(list)) {
          if (!shadowed.has(id) && localHelperNames.has(id)) refs.add(id);
        }
      }
      const baseHash = sha256Version({
        kind: "vdm.fn.base",
        callableKind: def.kind,
        bodyKind: def.kind === "explicit" ? def.body : null,
        name: def.name,
        ...(def.typeParams && def.typeParams.length > 0 ? { typeParams: [...def.typeParams] } : {}),
        params: def.params.map((p) => ({ name: p.name, pattern: tokenizeVdm(p.pattern).map((t) => t.text), type: p.type as unknown as JsonLike })),
        result: def.result as unknown as JsonLike,
        pre: pre ? pre.map((t) => t.text) : null,
        post: post ? post.map((t) => t.text) : null,
        explicitBody: body ? body.map((t) => t.text) : null,
      });
      localHelpers.set(def.name, { baseHash, directDeps: refs });
    } else if (def.category === "value") {
      const toks = defTokens.get(def) ?? [];
      for (const name of def.names) {
        const refs = new Set<string>();
        for (const id of extractReferencedIdents(toks)) {
          if (id !== name && localHelperNames.has(id)) refs.add(id);
        }
        const baseHash = sha256Version({
          kind: "vdm.val.base",
          name,
          names: [...def.names].sort(),
          type: def.type as unknown as JsonLike,
          tokens: toks.map((t) => t.text),
        });
        localHelpers.set(name, { baseHash, directDeps: refs });
      }
    }
  }

  const transitiveHelperHashes = (roots: ReadonlySet<string>, selfName: string): readonly (readonly [string, string])[] => {
    const visited = new Set<string>([selfName]);
    const queue = [...roots];
    const found: string[] = [];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      const helper = localHelpers.get(cur);
      if (!helper) continue;
      found.push(cur);
      for (const dep of helper.directDeps) {
        if (!visited.has(dep)) queue.push(dep);
      }
    }
    found.sort();
    return found.map((name) => [name, localHelpers.get(name)!.baseHash] as const);
  };

  const items: FormalItem[] = [];
  const layer: ExplainLayer = isTheory ? "theory" : "contract";
  const diagramId = isTheory ? `theory:${module.name}` : `contract:${module.name}`;
  const memberInventory: string[] = [];

  for (const def of module.definitions) {
    switch (def.category) {
      case "type": {
        const key = `type:${def.name}`;
        memberInventory.push(key);
        const exportKind = exportsAll
          ? "all"
          : exportedTypes.has(def.name)
            ? exportedTypes.get(def.name)
              ? "struct"
              : "opaque"
            : "internal";
        const required = exportsAll || exportedTypes.has(def.name);
        const version = sha256Version({
          kind: "vdm.type",
          name: def.name,
          type: def.type as unknown as JsonLike,
          inv: def.inv ? normalizeVdmClause(def.inv) : null,
          opaqueEncoding: exportKind,
        });
        const toks = defTokens.get(def) ?? [];
        items.push({
          carrier: "vdm",
          layer,
          module: module.name,
          key,
          version,
          required,
          location: `${def.location.file}:${def.location.line}`,
          formalSnippet: toks.length > 0 ? compactSnippet(toks) : def.name,
          diagramId,
        });
        break;
      }
      case "state": {
        const stateKey = `state:${def.name}`;
        memberInventory.push(stateKey);
        const stateVersion = sha256Version({
          kind: "vdm.state",
          name: def.name,
          fields: def.fields.map((f) => ({ name: f.name, type: f.type as unknown as JsonLike })),
          init: def.init ? normalizeVdmClause(def.init) : null,
          initial: (initials.get(module.name) ?? null) as unknown as JsonLike,
        });
        const stateToks = defTokens.get(def) ?? [];
        items.push({
          carrier: "vdm",
          layer,
          module: module.name,
          key: stateKey,
          version: stateVersion,
          required: true,
          location: `${def.location.file}:${def.location.line}`,
          formalSnippet: stateToks.length > 0 ? compactSnippet(stateToks) : `state ${def.name}`,
          diagramId,
        });
        for (const field of def.fields) {
          const fieldKey = `field:${field.name}`;
          memberInventory.push(fieldKey);
          const fieldLine = findStateLine(sourceLines, def.location.line, new RegExp(`^${field.name}\\s*:`));
          const rawLine = (sourceLines[fieldLine - 1] ?? "").trim();
          const fieldSnippet = compactSnippet(tokenizeVdm(rawLine));
          items.push({
            carrier: "vdm",
            layer,
            module: module.name,
            key: fieldKey,
            version: sha256Version({
              kind: "vdm.field",
              state: def.name,
              name: field.name,
              type: field.type as unknown as JsonLike,
            }),
            required: true,
            location: `${def.location.file}:${fieldLine}`,
            formalSnippet: fieldSnippet || `${field.name} : ${field.type.kind}`,
            diagramId,
          });
        }
        if (def.inv !== null) {
          const invKey = "inv:state";
          memberInventory.push(invKey);
          const invLine = findStateLine(sourceLines, def.location.line, /^inv\b/);
          items.push({
            carrier: "vdm",
            layer,
            module: module.name,
            key: invKey,
            version: sha256Version({
              kind: "vdm.state.inv",
              state: def.name,
              inv: normalizeVdmClause(def.inv),
              invReads: [...def.invReads].sort(),
            }),
            required: true,
            location: `${def.location.file}:${invLine}`,
            formalSnippet: `inv ${def.inv.pattern} == ${def.inv.expression}`,
            diagramId,
          });
        }
        break;
      }
      case "operation":
      case "function": {
        const prefix = def.category === "operation" ? "op" : "fn";
        const key = `${prefix}:${def.name}`;
        memberInventory.push(key);
        const required = exportsAll || (def.category === "operation" ? exportedOps.has(def.name) : exportedFns.has(def.name));
        const pre = callablePreTokens.get(def) ?? null;
        const post = callablePostTokens.get(def) ?? null;
        const body = callableBodyTokens.get(def) ?? null;
        const shadowed = new Set<string>([def.name]);
        for (const p of def.params) if (p.name !== null) shadowed.add(p.name);
        if (def.result.name !== null) shadowed.add(def.result.name);
        const directRefs = new Set<string>();
        for (const list of [pre, post, body]) {
          if (!list) continue;
          for (const id of extractReferencedIdents(list)) {
            if (!shadowed.has(id) && localHelperNames.has(id)) directRefs.add(id);
          }
        }
        const deps = transitiveHelperHashes(directRefs, def.name);
        const version = sha256Version({
          kind: def.category === "operation" ? "vdm.op" : "vdm.fn",
          category: def.category,
          callableKind: def.kind,
          bodyKind: def.kind === "explicit" ? def.body : null,
          name: def.name,
          ...(def.category === "function" && def.typeParams && def.typeParams.length > 0 ? { typeParams: [...def.typeParams] } : {}),
          params: def.params.map((p) => ({ name: p.name, pattern: tokenizeVdm(p.pattern).map((t) => t.text), type: p.type as unknown as JsonLike })),
          result: def.result as unknown as JsonLike,
          ext: def.ext ? { rd: [...def.ext.rd].sort(), wr: [...def.ext.wr].sort() } : null,
          pre: pre ? pre.map((t) => t.text) : null,
          post: post ? post.map((t) => t.text) : null,
          reads: [...def.reads].sort(),
          writes: [...def.writes].sort(),
          explicitBody: body ? body.map((t) => t.text) : null,
          transitiveLocalFnDeps: deps,
        });
        const toks = defTokens.get(def) ?? [];
        items.push({
          carrier: "vdm",
          layer,
          module: module.name,
          key,
          version,
          required,
          location: `${def.location.file}:${def.location.line}`,
          formalSnippet: toks.length > 0 ? compactSnippet(toks) : def.name,
          diagramId,
        });
        break;
      }
      case "value": {
        const toks = defTokens.get(def) ?? [];
        for (const name of def.names) {
          const key = `value:${name}`;
          memberInventory.push(key);
          items.push({
            carrier: "vdm",
            layer,
            module: module.name,
            key,
            version: sha256Version({
              kind: "vdm.value",
              name,
              names: [...def.names].sort(),
              type: def.type as unknown as JsonLike,
              tokens: toks.map((t) => t.text),
            }),
            required: false,
            location: `${def.location.file}:${def.location.line}`,
            formalSnippet: toks.length > 0 ? compactSnippet(toks) : name,
            diagramId,
          });
        }
        break;
      }
      default:
        assertNever(def);
    }
  }

  memberInventory.sort();
  const moduleVersion = sha256Version({
    kind: "vdm.module",
    name: module.name,
    imports: [...module.imports]
      .map((imp) => ({
        module: imp.module,
        items: [...imp.items].sort(compareImportItem) as unknown as JsonLike,
      }))
      .sort((a, b) => a.module.localeCompare(b.module)),
    exports: [...module.exports].sort(compareExport) as unknown as JsonLike,
    members: memberInventory,
  });

  const moduleItem: FormalItem = {
    carrier: "vdm",
    layer,
    module: module.name,
    key: "module",
    version: moduleVersion,
    required: true,
    location: `${module.file}:${module.location.line}`,
    formalSnippet: `module ${module.name} (${memberInventory.join(", ")})`,
    diagramId,
  };

  const baseItems = [moduleItem, ...items];
  const gherkinVersion = sha256Version({
    kind: "vdm.gherkin",
    module: module.name,
    isTheory,
    items: baseItems.map((it) => [it.key, it.version] as const).sort((a, b) => a[0].localeCompare(b[0])),
  });
  const gherkinItem: FormalItem = {
    carrier: "vdm",
    layer,
    module: module.name,
    key: "gherkin",
    version: gherkinVersion,
    required: false,
    location: `${module.file}:${module.location.line}`,
    formalSnippet: `gherkin ${module.name} (${baseItems.map((it) => it.key).join(", ")})`,
    diagramId,
  };

  return [...baseItems, gherkinItem];
}

function asRecord(value: unknown): RawIrRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as RawIrRecord)
    : null;
}

function parseRawDecl(value: unknown): RawIrDecl | null {
  const rec = asRecord(value);
  if (!rec || typeof rec.id !== "number" || typeof rec.kind !== "string") return null;
  const importedFromRec = asRecord(rec.importedFrom);
  return {
    id: rec.id,
    kind: rec.kind,
    name: typeof rec.name === "string" ? rec.name : undefined,
    qualifier: typeof rec.qualifier === "string" ? rec.qualifier : undefined,
    expr: rec.expr,
    type: rec.type,
    typeAnnotation: rec.typeAnnotation,
    importedFrom: importedFromRec && typeof importedFromRec.protoName === "string"
      ? { protoName: importedFromRec.protoName }
      : undefined,
  };
}

function parseQuintIr(ir: unknown): ParsedIr {
  const root = asRecord(ir);
  if (!root || !Array.isArray(root.modules)) {
    throw new ExplainError("Quint IR is missing modules");
  }
  const modules: RawIrModule[] = [];
  const ownerOf = new Map<number, string>();
  const nameOf = new Map<number, string>();
  for (const modVal of root.modules) {
    const modRec = asRecord(modVal);
    if (!modRec || typeof modRec.name !== "string" || !Array.isArray(modRec.declarations)) continue;
    const declarations: RawIrDecl[] = [];
    for (const declVal of modRec.declarations) {
      const decl = parseRawDecl(declVal);
      if (!decl) continue;
      declarations.push(decl);
      ownerOf.set(decl.id, modRec.name);
      if (decl.name !== undefined) nameOf.set(decl.id, decl.name);
    }
    modules.push({ name: modRec.name, declarations });
  }
  const table = new Map<number, RawIrDecl>();
  const rawTable = asRecord(root.table);
  if (rawTable) {
    for (const [key, val] of Object.entries(rawTable)) {
      const id = Number(key);
      if (!Number.isSafeInteger(id)) continue;
      const decl = parseRawDecl(val);
      if (decl) table.set(id, decl);
    }
  }
  return { modules, table, ownerOf, nameOf };
}

function stripQuintComments(source: string): string {
  const out: string[] = [];
  let i = 0;
  const len = source.length;
  while (i < len) {
    const ch = source[i]!;
    if (ch === "/" && source[i + 1] === "/") {
      while (i < len && source[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      i += 2;
      while (i < len && !(source[i] === "*" && source[i + 1] === "/")) i++;
      if (i < len) i += 2;
      continue;
    }
    if (ch === '"') {
      out.push(ch);
      i++;
      while (i < len) {
        const cur = source[i]!;
        out.push(cur);
        i++;
        if (cur === "\\" && i < len) {
          out.push(source[i]!);
          i++;
          continue;
        }
        if (cur === '"') break;
      }
      continue;
    }
    out.push(ch);
    i++;
  }
  return out.join("").replace(/\s+/g, " ").trim();
}

function resolveIrReference(
  parsed: ParsedIr,
  nodeId: number | null,
  localScope: ReadonlyMap<number, string>,
  moduleName: string,
  localDeps: Set<string> | null,
  typeRefs: Set<string> | null,
): JsonLike | null {
  if (nodeId === null) return null;
  const ref = parsed.table.get(nodeId);
  if (!ref) return null;
  const local = localScope.get(ref.id);
  if (local !== undefined) return { refKind: "local", target: local };
  const owner = parsed.ownerOf.get(ref.id) ?? ref.importedFrom?.protoName ?? null;
  const refName = ref.name ?? parsed.nameOf.get(ref.id) ?? null;
  if (owner !== null && refName !== null) {
    if (owner === moduleName) {
      if (localDeps && ref.kind === "def") localDeps.add(refName);
      if (typeRefs && ref.kind === "typedef") typeRefs.add(refName);
    }
    return { refKind: "decl", module: owner, name: refName };
  }
  if (refName !== null) return { refKind: "builtin", name: refName };
  return null;
}

function canonicalizeQuintRow(
  value: unknown,
  parsed: ParsedIr,
  moduleName: string,
  ordered: boolean,
  typeRefs: Set<string> | null,
): JsonLike {
  const row = asRecord(value);
  if (!row || typeof row.kind !== "string") return null;
  switch (row.kind) {
    case "empty":
      return { kind: "empty" };
    case "var":
      return { kind: "var", name: typeof row.name === "string" ? row.name : "" };
    case "row": {
      const rawFields = Array.isArray(row.fields) ? row.fields : [];
      const fields = rawFields.map((entry) => {
        const f = asRecord(entry);
        const fieldName = f && typeof f.fieldName === "string" ? f.fieldName : "";
        const fieldType = canonicalizeQuintType(f?.fieldType, parsed, moduleName, typeRefs);
        return { fieldName, fieldType };
      });
      if (!ordered) fields.sort((a, b) => a.fieldName.localeCompare(b.fieldName));
      return {
        kind: "row",
        fields,
        other: canonicalizeQuintRow(row.other, parsed, moduleName, ordered, typeRefs),
      };
    }
    default:
      return { kind: row.kind };
  }
}

function canonicalizeQuintType(
  value: unknown,
  parsed: ParsedIr,
  moduleName: string,
  typeRefs: Set<string> | null,
): JsonLike {
  const type = asRecord(value);
  if (!type || typeof type.kind !== "string") return null;
  const nodeId = typeof type.id === "number" ? type.id : null;
  switch (type.kind) {
    case "bool":
    case "int":
    case "str":
      return { kind: type.kind };
    case "var":
      return { kind: "var", name: typeof type.name === "string" ? type.name : "" };
    case "const": {
      const resolved = resolveIrReference(parsed, nodeId, new Map(), moduleName, null, typeRefs);
      return resolved !== null
        ? { kind: "const", resolved }
        : { kind: "const", name: typeof type.name === "string" ? type.name : "" };
    }
    case "set":
    case "list":
      return { kind: type.kind, elem: canonicalizeQuintType(type.elem, parsed, moduleName, typeRefs) };
    case "fun":
      return {
        kind: "fun",
        arg: canonicalizeQuintType(type.arg, parsed, moduleName, typeRefs),
        res: canonicalizeQuintType(type.res, parsed, moduleName, typeRefs),
      };
    case "oper":
      return {
        kind: "oper",
        args: (Array.isArray(type.args) ? type.args : []).map((a) => canonicalizeQuintType(a, parsed, moduleName, typeRefs)),
        res: canonicalizeQuintType(type.res, parsed, moduleName, typeRefs),
      };
    case "rec":
    case "sum":
      return { kind: type.kind, fields: canonicalizeQuintRow(type.fields, parsed, moduleName, false, typeRefs) };
    case "tup":
      return { kind: "tup", fields: canonicalizeQuintRow(type.fields, parsed, moduleName, true, typeRefs) };
    case "app":
      return {
        kind: "app",
        ctor: canonicalizeQuintType(type.ctor, parsed, moduleName, typeRefs),
        args: (Array.isArray(type.args) ? type.args : []).map((a) => canonicalizeQuintType(a, parsed, moduleName, typeRefs)),
      };
    default:
      return { kind: type.kind };
  }
}

function canonicalizeQuintExpr(
  value: unknown,
  parsed: ParsedIr,
  moduleName: string,
  localScope: ReadonlyMap<number, string>,
  depth: number,
  localDeps: Set<string>,
): JsonLike {
  const expr = asRecord(value);
  if (!expr || typeof expr.kind !== "string") return null;
  const nodeId = typeof expr.id === "number" ? expr.id : null;
  switch (expr.kind) {
    case "name": {
      const resolved = resolveIrReference(parsed, nodeId, localScope, moduleName, localDeps, null);
      return resolved !== null
        ? { kind: "name", resolved }
        : { kind: "name", name: typeof expr.name === "string" ? expr.name : "" };
    }
    case "app": {
      const resolved = resolveIrReference(parsed, nodeId, localScope, moduleName, localDeps, null);
      const opcode = typeof expr.opcode === "string" ? expr.opcode : "";
      const args = (Array.isArray(expr.args) ? expr.args : []).map((arg) =>
        canonicalizeQuintExpr(arg, parsed, moduleName, localScope, depth, localDeps),
      );
      return resolved !== null
        ? { kind: "app", resolved, args }
        : { kind: "app", opcode, args };
    }
    case "lambda": {
      const nextScope = new Map(localScope);
      const rawParams = Array.isArray(expr.params) ? expr.params : [];
      const params = rawParams.map((pVal, idx) => {
        const p = asRecord(pVal);
        const name = p && typeof p.name === "string" ? p.name : "";
        if (p && typeof p.id === "number") nextScope.set(p.id, `param:${depth}:${idx}`);
        const type = p?.typeAnnotation !== undefined
          ? canonicalizeQuintType(p.typeAnnotation, parsed, moduleName, null)
          : null;
        return { name, type };
      });
      return {
        kind: "lambda",
        qualifier: typeof expr.qualifier === "string" ? expr.qualifier : "",
        params,
        expr: canonicalizeQuintExpr(expr.expr, parsed, moduleName, nextScope, depth + 1, localDeps),
      };
    }
    case "let": {
      const opdef = parseRawDecl(expr.opdef);
      const nextScope = new Map(localScope);
      if (opdef) nextScope.set(opdef.id, `let:${depth}:${opdef.name ?? ""}`);
      return {
        kind: "let",
        opdef: opdef
          ? {
              name: opdef.name ?? "",
              qualifier: opdef.qualifier ?? "",
              type: opdef.typeAnnotation !== undefined
                ? canonicalizeQuintType(opdef.typeAnnotation, parsed, moduleName, null)
                : null,
              expr: canonicalizeQuintExpr(opdef.expr, parsed, moduleName, localScope, depth + 1, localDeps),
            }
          : null,
        expr: canonicalizeQuintExpr(expr.expr, parsed, moduleName, nextScope, depth + 1, localDeps),
      };
    }
    case "int":
      return { kind: "int", value: String(expr.value ?? "") };
    case "bool":
      return { kind: "bool", value: Boolean(expr.value) };
    case "str":
      return { kind: "str", value: typeof expr.value === "string" ? expr.value : "" };
    default:
      return { kind: expr.kind };
  }
}

function enumerateQuintItems(input: ExplainQuintInput): readonly FormalItem[] {
  const { module, ir, composition, properties, participants } = input;
  const parsed = parseQuintIr(ir);
  const self = parsed.modules.find((m) => m.name === module.name);
  if (!self) throw new ExplainError(`Quint IR is missing module ${module.name}`);

  const declByName = new Map<string, QuintDecl>(module.decls.map((d) => [d.name, d]));
  const rawDeclByName = new Map<string, RawIrDecl>();
  for (const d of self.declarations) {
    if (d.name !== undefined) rawDeclByName.set(d.name, d);
  }

  const defBase = new Map<string, { readonly baseHash: string; readonly directDeps: ReadonlySet<string> }>();
  for (const raw of self.declarations) {
    if (raw.kind !== "def" || raw.name === undefined) continue;
    const deps = new Set<string>();
    const expr = canonicalizeQuintExpr(raw.expr, parsed, module.name, new Map(), 0, deps);
    deps.delete(raw.name);
    const typeAnnotation = raw.typeAnnotation !== undefined
      ? canonicalizeQuintType(raw.typeAnnotation, parsed, module.name, null)
      : null;
    const baseHash = sha256Version({
      kind: "quint.def.base",
      name: raw.name,
      qualifier: raw.qualifier ?? "",
      typeAnnotation,
      expr,
    });
    defBase.set(raw.name, { baseHash, directDeps: deps });
  }

  const transitiveDefHashes = (rootName: string): readonly (readonly [string, string])[] => {
    const entry = defBase.get(rootName);
    if (!entry) return [];
    const visited = new Set<string>([rootName]);
    const queue = [...entry.directDeps];
    const found: string[] = [];
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (visited.has(cur)) continue;
      visited.add(cur);
      const depEntry = defBase.get(cur);
      if (!depEntry) continue;
      found.push(cur);
      for (const next of depEntry.directDeps) {
        if (!visited.has(next)) queue.push(next);
      }
    }
    found.sort();
    return found.map((name) => [name, defBase.get(name)!.baseHash] as const);
  };

  const formatLoc = (decl: QuintDecl | undefined): string | null =>
    decl?.at ? `${decl.at.file}:${decl.at.line}` : null;

  const snippetOf = (decl: QuintDecl | undefined, fallback: string): string => {
    if (!decl?.source?.text) return fallback;
    const cleaned = stripQuintComments(decl.source.text);
    return cleaned.length <= 240 ? cleaned : `${cleaned.slice(0, 239)}…`;
  };

  const diagramId = `wiring:${module.name}`;
  const items: FormalItem[] = [];

  const visibleWireNames = new Set(
    composition.nodes.filter((n) => n.kind === "wire").map((n) => n.id),
  );
  const stepNames = composition.nodes
    .filter((n) => n.kind === "step")
    .map((n) => n.id)
    .sort();
  const wireTypeRefs = new Set<string>();

  for (const p of [...participants].sort((a, b) => a.id.localeCompare(b.id))) {
    const decl = declByName.get(`participant_${p.id}`);
    const actions = [...p.actions].sort();
    items.push({
      carrier: "quint",
      layer: "behavior",
      module: module.name,
      key: `participant:${p.id}`,
      version: sha256Version({
        kind: "quint.participant",
        id: p.id,
        actions,
        run: p.run,
      }),
      required: true,
      location: formatLoc(decl),
      formalSnippet: `pure val participant_${p.id} = Set(${actions.map((a) => JSON.stringify(a)).join(", ")})${p.run ? `; val epoch_${p.id} = ${p.run}` : ""}`,
      diagramId,
    });
  }

  for (const d of module.decls) {
    if (d.kind !== "var" || d.isCallVar) continue;
    const raw = rawDeclByName.get(d.name);
    const isWire = visibleWireNames.has(d.name);
    const typeIr = canonicalizeQuintType(raw?.typeAnnotation, parsed, module.name, isWire ? wireTypeRefs : null);
    const wireNode = composition.nodes.find((n) => n.kind === "wire" && n.id === d.name);
    items.push({
      carrier: "quint",
      layer: "behavior",
      module: module.name,
      key: `var:${d.name}`,
      version: sha256Version({
        kind: "quint.var",
        name: d.name,
        typeAnnotation: typeIr,
      }),
      required: isWire,
      location: formatLoc(d),
      formalSnippet: wireNode && wireNode.kind === "wire" ? `var ${d.name}: ${wireNode.type}` : `var ${d.name}`,
      diagramId,
    });
  }

  for (const d of module.decls) {
    if (d.kind !== "typedef") continue;
    const raw = rawDeclByName.get(d.name);
    const typeIr = canonicalizeQuintType(raw?.type, parsed, module.name, null);
    items.push({
      carrier: "quint",
      layer: "behavior",
      module: module.name,
      key: `type:${d.name}`,
      version: sha256Version({
        kind: "quint.type",
        name: d.name,
        type: typeIr,
      }),
      required: wireTypeRefs.has(d.name),
      location: formatLoc(d),
      formalSnippet: `type ${d.name}`,
      diagramId,
    });
  }

  for (const stepName of stepNames) {
    const decl = declByName.get(stepName);
    const raw = rawDeclByName.get(stepName);
    const directDeps = new Set<string>();
    const exprIr = canonicalizeQuintExpr(raw?.expr, parsed, module.name, new Map(), 0, directDeps);
    const typeIr = raw?.typeAnnotation !== undefined
      ? canonicalizeQuintType(raw.typeAnnotation, parsed, module.name, null)
      : null;
    items.push({
      carrier: "quint",
      layer: "behavior",
      module: module.name,
      key: `action:${stepName}`,
      version: sha256Version({
        kind: "quint.action",
        name: stepName,
        typeAnnotation: typeIr,
        expr: exprIr,
        transitiveLocalDefDeps: transitiveDefHashes(stepName),
      }),
      required: true,
      location: formatLoc(decl),
      formalSnippet: snippetOf(decl, `action ${stepName}`),
      diagramId,
    });
  }

  const propNames: string[] = [];
  if (properties.safety !== null) propNames.push("safety");
  for (const c of properties.conjuncts) {
    if (!propNames.includes(c.name)) propNames.push(c.name);
  }
  for (const propName of propNames) {
    const decl = declByName.get(propName);
    const raw = rawDeclByName.get(propName);
    const exprIr = canonicalizeQuintExpr(raw?.expr, parsed, module.name, new Map(), 0, new Set());
    items.push({
      carrier: "quint",
      layer: "behavior",
      module: module.name,
      key: `property:${propName}`,
      version: sha256Version({
        kind: "quint.property",
        name: propName,
        expr: exprIr,
        transitiveLocalDefDeps: transitiveDefHashes(propName),
      }),
      required: true,
      location: formatLoc(decl),
      formalSnippet: snippetOf(decl, `val ${propName}`),
      diagramId,
    });
  }

  for (const target of properties.targets) {
    const decl = declByName.get(target.name);
    const raw = rawDeclByName.get(target.name);
    const exprIr = canonicalizeQuintExpr(raw?.expr, parsed, module.name, new Map(), 0, new Set());
    const snippet = snippetOf(decl, `val ${target.name}`);
    items.push({
      carrier: "quint",
      layer: "behavior",
      module: module.name,
      key: `target:${target.name}`,
      version: sha256Version({
        kind: "quint.target",
        name: target.name,
        expr: exprIr,
        maxSteps: target.maxSteps,
        transitiveLocalDefDeps: transitiveDefHashes(target.name),
      }),
      required: true,
      location: formatLoc(decl),
      formalSnippet: target.maxSteps !== null ? `${snippet} (maxSteps=${target.maxSteps})` : snippet,
      diagramId,
    });
  }

  const moduleVersion = sha256Version({
    kind: "quint.module",
    name: module.name,
    contracts: [...module.contracts].sort(),
    participants: [...participants]
      .map((p) => ({ id: p.id, actions: [...p.actions].sort(), run: p.run }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    wires: [...visibleWireNames].sort(),
    steps: stepNames,
    properties: [...propNames].sort(),
    targets: properties.targets.map((t) => t.name).sort(),
  });

  const moduleItem: FormalItem = {
    carrier: "quint",
    layer: "behavior",
    module: module.name,
    key: "module",
    version: moduleVersion,
    required: true,
    location: `${module.file}:1`,
    formalSnippet: `module ${module.name} (contracts: ${module.contracts.join(", ") || "-"}; steps: ${stepNames.join(", ") || "-"})`,
    diagramId,
  };

  const baseItems = [moduleItem, ...items];
  const gherkinVersion = sha256Version({
    kind: "quint.gherkin",
    module: module.name,
    items: baseItems.map((it) => [it.key, it.version] as const).sort((a, b) => a[0].localeCompare(b[0])),
  });
  const gherkinItem: FormalItem = {
    carrier: "quint",
    layer: "behavior",
    module: module.name,
    key: "gherkin",
    version: gherkinVersion,
    required: false,
    location: `${module.file}:1`,
    formalSnippet: `gherkin ${module.name} (${baseItems.map((it) => it.key).join(", ")})`,
    diagramId,
  };

  return [...baseItems, gherkinItem];
}

type SidecarSubdir = "contract" | "theory" | "behavior";

interface SidecarEntry {
  readonly module: string;
  readonly subdir: SidecarSubdir;
  readonly path: string;
}

function sidecarSubdirFor(carrier: ExplainCarrier, isTheory = false): SidecarSubdir {
  return carrier === "quint" ? "behavior" : isTheory ? "theory" : "contract";
}

export function explainDir(designDir: string, locale: Locale): string {
  switch (locale) {
    case "zh":
      return join(resolve(designDir), "explain");
    case "en":
      return join(resolve(designDir), "explain", "en");
    default:
      return assertNever(locale);
  }
}

function sidecarPathInSubdir(designDir: string, locale: Locale, subdir: SidecarSubdir, moduleName: string): string {
  return join(explainDir(designDir, locale), subdir, `${moduleName}.json`);
}

export function sidecarFilePath(
  designDir: string,
  locale: Locale,
  carrier: ExplainCarrier,
  moduleName: string,
  isTheory?: boolean,
): string {
  if (carrier === "quint") return sidecarPathInSubdir(designDir, locale, "behavior", moduleName);
  if (isTheory !== undefined) return sidecarPathInSubdir(designDir, locale, isTheory ? "theory" : "contract", moduleName);
  const contractPath = sidecarPathInSubdir(designDir, locale, "contract", moduleName);
  if (existsSync(contractPath)) return contractPath;
  const theoryPath = sidecarPathInSubdir(designDir, locale, "theory", moduleName);
  if (existsSync(theoryPath)) return theoryPath;
  return contractPath;
}

const GHERKIN_KEYWORDS = new Set<GherkinStepKeyword>(["Given", "When", "Then", "And", "But"]);
const GHERKIN_SCENARIO_KINDS = new Set<GherkinScenarioKind>([
  "behavior",
  "refusal",
  "forbidden",
  "invariant",
  "law",
  "witness",
  "violation",
]);

function parseGherkinStep(raw: unknown, ctx: string): GherkinStep {
  const rec = asRecord(raw);
  if (!rec) throw new ExplainError(`${ctx} must be an object`);
  if (typeof rec.keyword !== "string" || !GHERKIN_KEYWORDS.has(rec.keyword as GherkinStepKeyword)) {
    throw new ExplainError(`${ctx}.keyword must be Given | When | Then | And | But`);
  }
  if (typeof rec.text !== "string" || rec.text.trim() === "") {
    throw new ExplainError(`${ctx}.text must be a non-empty string`);
  }
  return { keyword: rec.keyword as GherkinStepKeyword, text: rec.text.trim() };
}

function parseOptionalStringList(raw: unknown, ctx: string): readonly string[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || !raw.every((x): x is string => typeof x === "string" && x.trim() !== "")) {
    throw new ExplainError(`${ctx} must be an array of non-empty strings`);
  }
  return raw.map((x) => x.trim());
}

function parseGherkinScenario(raw: unknown, ctx: string): AuthoredGherkinScenario {
  const rec = asRecord(raw);
  if (!rec) throw new ExplainError(`${ctx} must be an object`);
  if (typeof rec.title !== "string" || rec.title.trim() === "") {
    throw new ExplainError(`${ctx}.title must be a non-empty string`);
  }
  if (typeof rec.kind !== "string" || !GHERKIN_SCENARIO_KINDS.has(rec.kind as GherkinScenarioKind)) {
    throw new ExplainError(`${ctx}.kind must be behavior | refusal | forbidden | invariant | law | witness | violation`);
  }
  if (!Array.isArray(rec.steps) || rec.steps.length === 0) {
    throw new ExplainError(`${ctx}.steps must be a non-empty array`);
  }
  const steps = rec.steps.map((s, idx) => parseGherkinStep(s, `${ctx}.steps[${idx}]`));
  const id = rec.id !== undefined ? (typeof rec.id === "string" && rec.id.trim() !== "" ? rec.id.trim() : (() => { throw new ExplainError(`${ctx}.id must be a non-empty string`); })()) : undefined;
  const tags = parseOptionalStringList(rec.tags, `${ctx}.tags`);
  const sourceKeys = parseOptionalStringList(rec.sourceKeys, `${ctx}.sourceKeys`);
  const traceTarget = rec.traceTarget !== undefined
    ? (typeof rec.traceTarget === "string" && rec.traceTarget.trim() !== "" ? rec.traceTarget.trim() : (() => { throw new ExplainError(`${ctx}.traceTarget must be a non-empty string`); })())
    : undefined;
  return {
    ...(id !== undefined ? { id } : {}),
    title: rec.title.trim(),
    kind: rec.kind as GherkinScenarioKind,
    ...(tags !== undefined ? { tags } : {}),
    steps,
    ...(sourceKeys !== undefined ? { sourceKeys } : {}),
    ...(traceTarget !== undefined ? { traceTarget } : {}),
  };
}

function parseGherkinRule(raw: unknown, ctx: string): AuthoredGherkinRule {
  const rec = asRecord(raw);
  if (!rec) throw new ExplainError(`${ctx} must be an object`);
  if (typeof rec.title !== "string" || rec.title.trim() === "") {
    throw new ExplainError(`${ctx}.title must be a non-empty string`);
  }
  if (rec.description !== undefined && typeof rec.description !== "string") {
    throw new ExplainError(`${ctx}.description must be a string`);
  }
  if (!Array.isArray(rec.scenarios) || rec.scenarios.length === 0) {
    throw new ExplainError(`${ctx}.scenarios must be a non-empty array`);
  }
  const id = rec.id !== undefined ? (typeof rec.id === "string" && rec.id.trim() !== "" ? rec.id.trim() : (() => { throw new ExplainError(`${ctx}.id must be a non-empty string`); })()) : undefined;
  const sourceKeys = parseOptionalStringList(rec.sourceKeys, `${ctx}.sourceKeys`);
  const scenarios = rec.scenarios.map((s, idx) => parseGherkinScenario(s, `${ctx}.scenarios[${idx}]`));
  return {
    ...(id !== undefined ? { id } : {}),
    title: rec.title.trim(),
    ...(typeof rec.description === "string" && rec.description.trim() !== "" ? { description: rec.description.trim() } : {}),
    ...(sourceKeys !== undefined ? { sourceKeys } : {}),
    scenarios,
  };
}

function parseGherkinFeature(raw: unknown, ctx: string): AuthoredGherkinFeature {
  const rec = asRecord(raw);
  if (!rec) throw new ExplainError(`${ctx} must be an object`);
  if (typeof rec.feature !== "string" || rec.feature.trim() === "") {
    throw new ExplainError(`${ctx}.feature must be a non-empty string`);
  }
  if (rec.narrative !== undefined && typeof rec.narrative !== "string") {
    throw new ExplainError(`${ctx}.narrative must be a string`);
  }
  let background: readonly GherkinStep[] | undefined;
  if (rec.background !== undefined) {
    if (!Array.isArray(rec.background)) throw new ExplainError(`${ctx}.background must be an array`);
    background = rec.background.map((s, idx) => parseGherkinStep(s, `${ctx}.background[${idx}]`));
  }
  if (!Array.isArray(rec.rules) || rec.rules.length === 0) {
    throw new ExplainError(`${ctx}.rules must be a non-empty array`);
  }
  const rules = rec.rules.map((r, idx) => parseGherkinRule(r, `${ctx}.rules[${idx}]`));
  return {
    feature: rec.feature.trim(),
    ...(typeof rec.narrative === "string" && rec.narrative.trim() !== "" ? { narrative: rec.narrative.trim() } : {}),
    ...(background !== undefined && background.length > 0 ? { background } : {}),
    rules,
  };
}

function parseSidecarItem(value: unknown): ExplainSidecarItem | null {
  const rec = asRecord(value);
  if (!rec || typeof rec.version !== "string") return null;
  let concern: readonly string[] | undefined;
  if (Array.isArray(rec.concern) && rec.concern.every((x): x is string => typeof x === "string")) {
    concern = rec.concern;
  }
  let quotes: Readonly<Record<string, string>> | undefined;
  const rawQuotes = asRecord(rec.quotes);
  if (rawQuotes) {
    const parsedQuotes: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawQuotes)) {
      if (typeof v === "string") parsedQuotes[k] = v;
    }
    quotes = parsedQuotes;
  }
  let gherkin: AuthoredGherkinFeature | undefined;
  if (rec.gherkin !== undefined) {
    gherkin = parseGherkinFeature(rec.gherkin, "gherkin");
  }
  return {
    version: rec.version,
    ...(typeof rec.title === "string" ? { title: rec.title } : {}),
    ...(typeof rec.summary === "string" ? { summary: rec.summary } : {}),
    ...(typeof rec.description === "string" ? { description: rec.description } : {}),
    ...(concern !== undefined ? { concern } : {}),
    ...(typeof rec.section === "string" ? { section: rec.section } : {}),
    ...(quotes !== undefined ? { quotes } : {}),
    ...(gherkin !== undefined ? { gherkin } : {}),
  };
}

function parseSidecarFile(rawText: string, expectedCarrier: ExplainCarrier, expectedModule: string): ExplainSidecarFile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (e) {
    throw new ExplainError(`overlay file is not valid JSON (${expectedCarrier}/${expectedModule}): ${e instanceof Error ? e.message : String(e)}`);
  }
  const rec = asRecord(parsed);
  if (!rec || rec.schema !== 1 || rec.carrier !== expectedCarrier || typeof rec.module !== "string" || !asRecord(rec.items)) {
    throw new ExplainError(`overlay file does not match schema 1 (${expectedCarrier}/${expectedModule})`);
  }
  const rawItems = asRecord(rec.items)!;
  const items: Record<string, ExplainSidecarItem> = {};
  for (const [key, val] of Object.entries(rawItems)) {
    const item = parseSidecarItem(val);
    if (item === null) {
      throw new ExplainError(`overlay item ${expectedCarrier}/${expectedModule}#${key} is missing a valid version`);
    }
    items[key] = item;
  }
  return {
    schema: 1,
    carrier: expectedCarrier,
    module: rec.module,
    items,
  };
}

export function readExplainSidecar(
  designDir: string,
  locale: Locale,
  carrier: ExplainCarrier,
  moduleName: string,
  isTheory?: boolean,
): ExplainSidecarFile | null {
  const path = sidecarFilePath(designDir, locale, carrier, moduleName, isTheory);
  if (!existsSync(path)) return null;
  return parseSidecarFile(readFileSync(path, "utf8"), carrier, moduleName);
}

function listSidecarEntries(designDir: string, locale: Locale, carrier: ExplainCarrier): readonly SidecarEntry[] {
  const subdirs: readonly SidecarSubdir[] = carrier === "vdm" ? ["contract", "theory"] : ["behavior"];
  const out: SidecarEntry[] = [];
  for (const subdir of subdirs) {
    for (const path of filesIn(join(explainDir(designDir, locale), subdir), ".json")) {
      out.push({ module: basename(path, ".json"), subdir, path });
    }
  }
  return out.sort((a, b) => a.module.localeCompare(b.module) || a.subdir.localeCompare(b.subdir));
}

export function listSidecarModules(designDir: string, locale: Locale, carrier: ExplainCarrier): readonly string[] {
  return [...new Set(listSidecarEntries(designDir, locale, carrier).map((e) => e.module))].sort();
}

function relativeLocation(designDir: string, loc: string | null): string | null {
  if (loc === null) return null;
  const root = resolve(designDir);
  const match = /^(.*):(\d+)$/.exec(loc);
  const filePart = match ? match[1]! : loc;
  const linePart = match ? `:${match[2]!}` : "";
  const rel = relative(root, resolve(filePart)).replaceAll("\\", "/");
  const shown = rel && !rel.startsWith("..") ? rel : filePart;
  return `${shown}${linePart}`;
}

function evaluateFormalAgainstSidecars(
  designDir: string,
  locale: Locale,
  formalItems: readonly FormalItem[],
  formalModuleSet: ReadonlyMap<ExplainCarrier, ReadonlySet<string>>,
  moduleFilter: string | null,
  theoryModules: ReadonlySet<string> = new Set(),
): {
  readonly checks: readonly ExplainItemCheck[];
  readonly itemStatus: Map<string, ExplainStatus>;
  readonly sidecars: Map<string, ExplainSidecarFile>;
  readonly jargonViolations: readonly JargonViolation[];
  readonly error: string | null;
} {
  const sidecars = new Map<string, ExplainSidecarFile>();
  const sidecarCache = new Map<string, ExplainSidecarFile | null>();
  const checks: ExplainItemCheck[] = [];
  const itemStatus = new Map<string, ExplainStatus>();
  const jargonViolations: JargonViolation[] = [];

  const loadSidecarFromSubdir = (
    carrier: ExplainCarrier,
    subdir: SidecarSubdir,
    moduleName: string,
  ): ExplainSidecarFile | null => {
    const cacheKey = `${carrier}:${subdir}:${moduleName}`;
    if (sidecarCache.has(cacheKey)) return sidecarCache.get(cacheKey)!;
    const path = sidecarPathInSubdir(designDir, locale, subdir, moduleName);
    const loaded = existsSync(path) ? parseSidecarFile(readFileSync(path, "utf8"), carrier, moduleName) : null;
    sidecarCache.set(cacheKey, loaded);
    return loaded;
  };

  const formalKeysByMod = new Map<string, Set<string>>();
  for (const item of formalItems) {
    const modKey = `${item.carrier}:${item.module}`;
    let set = formalKeysByMod.get(modKey);
    if (!set) {
      set = new Set<string>();
      formalKeysByMod.set(modKey, set);
    }
    set.add(item.key);
  }

  try {
    for (const item of formalItems) {
      if (moduleFilter !== null && item.module !== moduleFilter) continue;
      const isTheory = item.carrier === "vdm" && theoryModules.has(item.module);
      const subdir = sidecarSubdirFor(item.carrier, isTheory);
      const sidecar = loadSidecarFromSubdir(item.carrier, subdir, item.module);
      if (sidecar !== null) sidecars.set(`${item.carrier}:${item.module}`, sidecar);
      const entry = sidecar?.items[item.key];
      const status: ExplainStatus = entry === undefined
        ? "missing"
        : entry.version === item.version
          ? "fresh"
          : "stale";
      itemStatus.set(explainItemStatusKey(item.carrier, item.module, item.key), status);
      checks.push({
        carrier: item.carrier,
        layer: item.layer,
        module: item.module,
        key: item.key,
        status,
        required: item.required,
        currentVersion: item.version,
        storedVersion: entry?.version ?? null,
        location: relativeLocation(designDir, item.location),
        formalSnippet: item.formalSnippet,
        diagramId: item.diagramId,
      });
    }

    for (const carrier of ["vdm", "quint"] as const) {
      const knownModules = formalModuleSet.get(carrier) ?? new Set<string>();
      for (const entry of listSidecarEntries(designDir, locale, carrier)) {
        const { module: modName, subdir, path } = entry;
        if (moduleFilter !== null && modName !== moduleFilter) continue;
        const sidecar = loadSidecarFromSubdir(carrier, subdir, modName);
        if (!sidecar) continue;
        const expectedSubdir = sidecarSubdirFor(carrier, carrier === "vdm" && theoryModules.has(modName));
        if (!knownModules.has(modName) || subdir !== expectedSubdir) {
          const keys = Object.keys(sidecar.items).sort();
          const orphanKeys = keys.length > 0 ? keys : ["module"];
          for (const key of orphanKeys) {
            itemStatus.set(explainItemStatusKey(carrier, modName, key), "orphaned");
            checks.push({
              carrier,
              layer: subdir,
              module: modName,
              key,
              status: "orphaned",
              required: false,
              currentVersion: null,
              storedVersion: sidecar.items[key]?.version ?? null,
              location: relativeLocation(designDir, path),
              formalSnippet: null,
              diagramId: null,
            });
          }
          continue;
        }
        const formalKeys = formalKeysByMod.get(`${carrier}:${modName}`) ?? new Set<string>();
        const diagramId = carrier === "vdm"
          ? (subdir === "theory" ? `theory:${modName}` : `contract:${modName}`)
          : `wiring:${modName}`;
        for (const key of Object.keys(sidecar.items).sort()) {
          if (formalKeys.has(key)) continue;
          itemStatus.set(explainItemStatusKey(carrier, modName, key), "orphaned");
          checks.push({
            carrier,
            layer: subdir,
            module: modName,
            key,
            status: "orphaned",
            required: false,
            currentVersion: null,
            storedVersion: sidecar.items[key]!.version,
            location: relativeLocation(designDir, path),
            formalSnippet: null,
            diagramId,
          });
        }
      }
    }

    for (const key of [...sidecars.keys()].sort()) {
      const sidecar = sidecars.get(key)!;
      jargonViolations.push(...scanExplainJargon(sidecar.module, sidecar.items));
    }
  } catch (e) {
    if (e instanceof ExplainError) {
      return { checks: [], itemStatus, sidecars, jargonViolations: [], error: e.message };
    }
    throw e;
  }

  return { checks, itemStatus, sidecars, jargonViolations, error: null };
}

function summarizeChecks(checks: readonly ExplainItemCheck[]): Omit<ExplainReport["summary"], "jargon" | "naming"> {
  let fresh = 0;
  let stale = 0;
  let missing = 0;
  let orphaned = 0;
  let optionalMissing = 0;
  for (const item of checks) {
    switch (item.status) {
      case "fresh":
        fresh++;
        break;
      case "stale":
        stale++;
        break;
      case "missing":
        if (item.required) missing++;
        else optionalMissing++;
        break;
      case "orphaned":
        orphaned++;
        break;
      default:
        assertNever(item.status);
    }
  }
  return { fresh, stale, missing, orphaned, optionalMissing };
}

async function compileDesignForExplain(designDir: string): Promise<CompiledDesign> {
  const root = resolve(designDir);
  const structureDir = join(root, "structure");
  const theoryDir = join(root, "theory");
  const contractDir = join(root, "contract");
  const behaviorDir = join(root, "behavior");
  const diagnostics: Diagnostic[] = [];

  const theoryFiles = filesIn(theoryDir, ".vdmsl");
  const contractFiles = filesIn(contractDir, ".vdmsl");
  const vdmFiles = [...theoryFiles, ...contractFiles];
  const [c4, vdm] = await Promise.all([
    compileLikeC4(structureDir),
    compileVdm(vdmFiles, () => global),
  ]);
  diagnostics.push(...c4.diagnostics);
  if (c4.kind === "failed") {
    return { root, failed: true, vdmModules: [], initials: new Map(), theoryModules: new Set(), quintModules: [], diagnostics };
  }

  const structure = c4.structure;
  const owner = elementOfModule(structure);
  const theoryFileSet = new Set(theoryFiles);
  diagnostics.push(...vdm.diagnostics);
  if (vdm.kind === "failed") {
    return { root, failed: true, vdmModules: [], initials: new Map(), theoryModules: new Set(), quintModules: [], diagnostics };
  }

  const theoryModules = new Set<string>(
    theoryFiles.map((f) => basename(f, ".vdmsl")).filter((m) => !owner.has(m)),
  );
  for (const m of vdm.project.modules) {
    if (theoryFileSet.has(m.file) && !owner.has(m.name)) theoryModules.add(m.name);
  }
  const byName = new Map(vdm.project.modules.map((m) => [m.name, m]));
  const importers = theoryImporters(structure, theoryModules, (m) => byName.get(m)?.imports.map((i) => i.module) ?? []);
  const subjectOf = subjectOfModule(structure, theoryModules, importers);

  const modelErrors = [...implicitRules(vdm.project, subjectOf), ...importCycleRules(vdm.project, subjectOf)];
  const admission = await admit(vdmFiles, vdm.project, modelErrors, subjectOf);
  diagnostics.push(...modelErrors, ...admission.diagnostics);
  const { initials } = admission;
  if (admission.blocked.length > 0) {
    return { root, failed: true, vdmModules: [], initials, theoryModules, quintModules: [], diagnostics };
  }

  const { contract, errors: contractErrors } = await generateSettled(vdm.project, new Set(owner.keys()), subjectOf, initials, theoryModules);
  diagnostics.push(...contract.diagnostics);
  if (contract.diagnostics.some((d) => d.severity === "error")) {
    return { root, failed: true, vdmModules: [], initials, theoryModules, quintModules: [], diagnostics };
  }

  const vdmModules = (owner.size > 0 || theoryModules.size > 0
    ? vdm.project.modules.filter((m) => owner.has(m.name) || theoryModules.has(m.name))
    : vdm.project.modules
  ).slice().sort((a, b) => a.name.localeCompare(b.name));

  const behaviorFiles = filesIn(behaviorDir, ".qnt");
  if (behaviorFiles.length === 0) {
    return { root, failed: false, vdmModules, initials, theoryModules, quintModules: [], diagnostics };
  }

  let quintCompileFailed = false;
  const quintResult = await withLazyTempDir<readonly ExplainQuintInput[]>("/tmp/ssot-explain-", async (lazy) => {
    const stage = lazy.path;
    const stagedBehavior = join(stage, "behavior");
    const stagedGen = join(stage, ".gen");
    const work = join(stage, "work");
    const stagedContract = join(stagedGen, "contract.qnt");
    const virtualFiles = new Map<string, string>();
    virtualFiles.set(resolve(stagedContract), contract.text);
    const stagedBehaviors: { readonly dst: string; readonly content: string }[] = [];
    for (const file of behaviorFiles) {
      const dst = join(stagedBehavior, basename(file));
      const content = readFileSync(file, "utf8");
      virtualFiles.set(resolve(dst), content);
      stagedBehaviors.push({ dst, content });
    }
    let materialized = false;
    const materialize = (): void => {
      if (materialized) return;
      materialized = true;
      lazy.ensure();
      mkdirSync(stagedBehavior, { recursive: true });
      mkdirSync(stagedGen, { recursive: true });
      mkdirSync(work, { recursive: true });
      replaceFile(stagedContract, contract.text);
      for (const item of stagedBehaviors) replaceFile(item.dst, item.content);
    };
    const virtual: VirtualStage = { files: virtualFiles, materialize };
    const mapFile = (p: string): string => {
      const normalized = p.startsWith("/private/tmp/") ? p.slice("/private".length) : p;
      if (normalized.startsWith(stagedBehavior)) return join(behaviorDir, normalized.slice(stagedBehavior.length + 1));
      if (normalized.startsWith(stagedGen)) return join(root, ".gen", normalized.slice(stagedGen.length + 1));
      return normalized;
    };
    const generated = new Set(["contract", ...contract.generatedModules, ...owner.keys(), ...contract.callModules]);
    const compiled = await Promise.all(
      behaviorFiles.map((file) =>
        compileBehavior(join(stagedBehavior, basename(file)), basename(file, ".qnt"), generated, work, mapFile, {
          origins: contract.origins,
          subjectOf,
        }, contractErrors.length === 0, false, virtual),
      ),
    );
    const out: ExplainQuintInput[] = [];
    for (const res of compiled) {
      diagnostics.push(...res.diagnostics);
      if (res.kind === "failed") {
        quintCompileFailed = true;
        continue;
      }
      if (!isRunnable(res.module)) continue;
      const ir: unknown = compiledIrOf(res.module);
      const composition = projectComposition(ir, res.module, vdm.project);
      const properties = projectProperties(res.module);
      const participantsProj = projectParticipants(res.module, composition, moduleSubject(structure, res.module));
      if (participantsProj.kind === "invalid") {
        diagnostics.push(...participantsProj.diagnostics);
        out.push({
          module: res.module,
          ir,
          composition,
          properties,
          participants: [],
        });
        continue;
      }
      out.push({
        module: res.module,
        ir,
        composition,
        properties,
        participants: participantsProj.participants,
      });
    }
    out.sort((a, b) => a.module.name.localeCompare(b.module.name));
    return { kind: "discard", value: out };
  });

  return { root, failed: quintCompileFailed, vdmModules, initials, theoryModules, quintModules: quintResult, diagnostics };
}

function collectAllFormalItems(
  vdmModules: readonly VdmModule[],
  initials: InitialStates,
  quintModules: readonly ExplainQuintInput[],
  theoryModules: ReadonlySet<string>,
): {
  readonly items: readonly FormalItem[];
  readonly moduleSet: ReadonlyMap<ExplainCarrier, ReadonlySet<string>>;
} {
  const items: FormalItem[] = [];
  for (const m of vdmModules) items.push(...enumerateVdmItems(m, theoryModules.has(m.name), initials));
  for (const q of quintModules) items.push(...enumerateQuintItems(q));
  const moduleSet = new Map<ExplainCarrier, ReadonlySet<string>>([
    ["vdm", new Set(vdmModules.map((m) => m.name))],
    ["quint", new Set(quintModules.map((q) => q.module.name))],
  ]);
  return { items, moduleSet };
}

function failedReport(designDir: string, error: string, diagnostics: readonly Diagnostic[]): ExplainReport {
  return {
    designDir,
    ok: false,
    error,
    diagnostics,
    summary: { fresh: 0, stale: 0, missing: 0, orphaned: 0, optionalMissing: 0, jargon: 0, naming: 0 },
    items: [],
    jargonViolations: [],
    nameConflicts: [],
  };
}

function typeNames(
  designDir: string,
  locale: Locale,
  formalItems: readonly FormalItem[],
  theoryModules: ReadonlySet<string>,
  loaded: ReadonlyMap<string, ExplainSidecarFile>,
): NameOf {
  const locations = new Map(formalItems.flatMap((item) =>
    item.key.startsWith("type:") ? [[typeKey(item.module, item.key.slice("type:".length)), relativeLocation(designDir, item.location)] as const] : [],
  ));
  const sidecars = new Map<string, ExplainSidecarFile | null>();
  const sidecarOf = (module: string): ExplainSidecarFile | null => {
    const known = loaded.get(`vdm:${module}`) ?? sidecars.get(module);
    if (known !== undefined) return known;
    const read = readExplainSidecar(designDir, locale, "vdm", module, theoryModules.has(module));
    sidecars.set(module, read);
    return read;
  };
  return (module, type) => {
    const entry = sidecarOf(module)?.items[`type:${type}`];
    if (entry === undefined) return null;
    const title = entry.title?.trim() || null;
    const quotes = Object.fromEntries(
      Object.entries(entry.quotes ?? {}).flatMap(([quote, label]) => (label.trim() === "" ? [] : [[quote, label.trim()] as const])),
    );
    if (title === null && Object.keys(quotes).length === 0) return null;
    return { module, type, title, quotes, location: locations.get(typeKey(module, type)) ?? null };
  };
}

export async function checkExplain(
  designDir: string,
  locale: Locale,
  options?: { readonly module?: string; readonly pending?: boolean },
): Promise<ExplainReport> {
  const root = resolve(designDir);
  const compiled = await compileDesignForExplain(root);
  if (compiled.failed) return failedReport(root, "design compilation failed; cannot run explain check", compiled.diagnostics);

  const { items: formalItems, moduleSet } = collectAllFormalItems(compiled.vdmModules, compiled.initials, compiled.quintModules, compiled.theoryModules);
  const moduleFilter = options?.module ?? null;
  const evaluated = evaluateFormalAgainstSidecars(root, locale, formalItems, moduleSet, moduleFilter, compiled.theoryModules);
  if (evaluated.error !== null) return failedReport(root, evaluated.error, compiled.diagnostics);
  if (moduleFilter !== null && evaluated.checks.length === 0) {
    return failedReport(root, `no theory, contract, or behavior module named ${moduleFilter}`, compiled.diagnostics);
  }

  try {
    const concepts = conceptsOf({ modules: compiled.vdmModules });
    const nameOf = typeNames(root, locale, formalItems, compiled.theoryModules, evaluated.sidecars);
    const conflicts = nameConflicts(concepts, nameOf, moduleFilter);
    const summary = { ...summarizeChecks(evaluated.checks), jargon: evaluated.jargonViolations.length, naming: conflicts.length };
    const ok = summary.stale === 0 && summary.missing === 0 && summary.orphaned === 0 && summary.jargon === 0 && summary.naming === 0;
    const report = (items: readonly ExplainItemReport[]): ExplainReport => ({
      designDir: root,
      ok,
      error: null,
      diagnostics: compiled.diagnostics,
      summary,
      items,
      jargonViolations: evaluated.jargonViolations,
      nameConflicts: conflicts,
    });
    if (!options?.pending) return report(evaluated.checks.map((item) => ({ ...item, knownNames: [] })));

    const flagged = new Set([
      ...evaluated.jargonViolations.map((v) => `${v.module}\0${v.key}`),
      ...conflicts.flatMap((c) => c.names.map((n) => `${n.module}\0type:${n.type}`)),
    ]);
    const modules = new Map(compiled.vdmModules.map((m) => [m.name, m]));
    return report(evaluated.checks.flatMap((item) => {
      const pending = item.status === "stale" || item.status === "orphaned" || (item.status === "missing" && item.required);
      if (!pending && !flagged.has(`${item.module}\0${item.key}`)) return [];
      const module = item.carrier === "vdm" && item.status !== "orphaned" && item.key.startsWith("type:") ? modules.get(item.module) : undefined;
      return [{ ...item, knownNames: module === undefined ? [] : knownNames(concepts, modules, module, item.key.slice("type:".length), nameOf) }];
    }));
  } catch (e) {
    if (e instanceof ExplainError) return failedReport(root, e.message, compiled.diagnostics);
    throw e;
  }
}

function validateGherkinReferences(
  carrier: ExplainCarrier,
  moduleName: string,
  feature: AuthoredGherkinFeature,
  validKeys: ReadonlySet<string>,
): void {
  const checkKeys = (keys: readonly string[] | undefined, ctx: string): void => {
    if (!keys) return;
    for (const k of keys) {
      if (k === "gherkin" || !validKeys.has(k)) {
        throw new ExplainError(`${carrier}/${moduleName} ${ctx} references unknown formal item ${k}`);
      }
    }
  };
  for (let ri = 0; ri < feature.rules.length; ri++) {
    const rule = feature.rules[ri]!;
    checkKeys(rule.sourceKeys, `gherkin.rules[${ri}].sourceKeys`);
    for (let si = 0; si < rule.scenarios.length; si++) {
      const sc = rule.scenarios[si]!;
      checkKeys(sc.sourceKeys, `gherkin.rules[${ri}].scenarios[${si}].sourceKeys`);
      if (sc.traceTarget !== undefined) {
        if (carrier !== "quint") {
          throw new ExplainError(`${carrier}/${moduleName} gherkin.rules[${ri}].scenarios[${si}].traceTarget is only valid for quint modules`);
        }
        if (sc.traceTarget !== "violation" && !validKeys.has(`target:${sc.traceTarget}`)) {
          throw new ExplainError(`${carrier}/${moduleName} gherkin.rules[${ri}].scenarios[${si}].traceTarget references unknown target ${sc.traceTarget}`);
        }
      }
    }
  }
}

function sanitizePatchItem(
  key: string,
  raw: Omit<ExplainSidecarItem, "version">,
  version: string,
  carrier: ExplainCarrier,
  moduleName: string,
  validKeys: ReadonlySet<string>,
): ExplainSidecarItem {
  const rec = raw as Readonly<Record<string, unknown>>;
  if (key === "gherkin") {
    const payload = rec.gherkin !== undefined ? rec.gherkin : rec;
    const gherkin = parseGherkinFeature(payload, `${carrier}/${moduleName}#gherkin`);
    validateGherkinReferences(carrier, moduleName, gherkin, validKeys);
    return {
      version,
      ...(typeof rec.title === "string" ? { title: rec.title } : {}),
      ...(typeof rec.summary === "string" ? { summary: rec.summary } : {}),
      ...(typeof rec.description === "string" ? { description: rec.description } : {}),
      gherkin,
    };
  }
  if (rec.gherkin !== undefined) {
    throw new ExplainError(`gherkin may only be written under item "gherkin", not under ${key}`);
  }
  let concern: readonly string[] | undefined;
  if (rec.concern !== undefined) {
    if (!Array.isArray(rec.concern) || !rec.concern.every((x): x is string => typeof x === "string")) {
      throw new ExplainError("concern must be an array of strings");
    }
    concern = rec.concern;
  }
  let quotes: Readonly<Record<string, string>> | undefined;
  if (rec.quotes !== undefined) {
    const qRec = asRecord(rec.quotes);
    if (!qRec) throw new ExplainError("quotes must be a key-value object");
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(qRec)) {
      if (typeof v !== "string") throw new ExplainError(`quotes.${k} must be a string`);
      out[k] = v;
    }
    quotes = out;
  }
  if (rec.title !== undefined && typeof rec.title !== "string") throw new ExplainError("title must be a string");
  if (rec.summary !== undefined && typeof rec.summary !== "string") throw new ExplainError("summary must be a string");
  if (rec.description !== undefined && typeof rec.description !== "string") throw new ExplainError("description must be a string");
  if (rec.section !== undefined && typeof rec.section !== "string") throw new ExplainError("section must be a string");
  return {
    version,
    ...(typeof rec.title === "string" ? { title: rec.title } : {}),
    ...(typeof rec.summary === "string" ? { summary: rec.summary } : {}),
    ...(typeof rec.description === "string" ? { description: rec.description } : {}),
    ...(concern !== undefined ? { concern } : {}),
    ...(typeof rec.section === "string" ? { section: rec.section } : {}),
    ...(quotes !== undefined ? { quotes } : {}),
  };
}

function serializeSidecar(sidecar: ExplainSidecarFile): string {
  const sortedItems: Record<string, ExplainSidecarItem> = {};
  for (const key of Object.keys(sidecar.items).sort()) {
    sortedItems[key] = sidecar.items[key]!;
  }
  const normalized: ExplainSidecarFile = {
    schema: 1,
    carrier: sidecar.carrier,
    module: sidecar.module,
    items: sortedItems,
  };
  return `${JSON.stringify(normalized, null, 2)}\n`;
}

function carrierOfLayer(layer: ExplainLayer): ExplainCarrier {
  switch (layer) {
    case "theory":
    case "contract":
      return "vdm";
    case "behavior":
      return "quint";
    default:
      return assertNever(layer);
  }
}

export async function writeExplain(
  designDir: string,
  locale: Locale,
  layer: ExplainLayer,
  moduleName: string,
  patch: Readonly<Record<string, Omit<ExplainSidecarItem, "version">>>,
): Promise<{ readonly written: number; readonly file: string }> {
  const root = resolve(designDir);
  const compiled = await compileDesignForExplain(root);
  if (compiled.failed) {
    throw new ExplainError("design compilation failed; cannot write explain overlay");
  }
  const { items: formalItems, moduleSet } = collectAllFormalItems(compiled.vdmModules, compiled.initials, compiled.quintModules, compiled.theoryModules);
  const carrier = carrierOfLayer(layer);
  if (!moduleSet.get(carrier)?.has(moduleName)) {
    const actualLayer: ExplainLayer | null = moduleSet.get("quint")?.has(moduleName)
      ? "behavior"
      : moduleSet.get("vdm")?.has(moduleName)
        ? compiled.theoryModules.has(moduleName)
          ? "theory"
          : "contract"
        : null;
    if (actualLayer !== null) {
      throw new ExplainError(`module ${moduleName} belongs to layer ${actualLayer}, not ${layer}`);
    }
    throw new ExplainError(`${layer} module ${moduleName} does not exist in design`);
  }
  const isTheory = carrier === "vdm" && compiled.theoryModules.has(moduleName);
  const actualLayer: ExplainLayer = carrier === "quint" ? "behavior" : isTheory ? "theory" : "contract";
  if (actualLayer !== layer) {
    throw new ExplainError(`module ${moduleName} belongs to layer ${actualLayer}, not ${layer}`);
  }
  const versions = new Map<string, string>(
    formalItems
      .filter((item) => item.carrier === carrier && item.module === moduleName)
      .map((item) => [item.key, item.version] as const),
  );
  const patchKeys = Object.keys(patch).sort();
  for (const key of patchKeys) {
    if (!versions.has(key)) {
      throw new ExplainError(`${layer} module ${moduleName} has no formal item ${key}`);
    }
  }
  const existing = readExplainSidecar(root, locale, carrier, moduleName, isTheory);
  const merged: Record<string, ExplainSidecarItem> = existing ? { ...existing.items } : {};
  const validKeys = new Set(versions.keys());
  for (const key of patchKeys) {
    merged[key] = sanitizePatchItem(key, patch[key]!, versions.get(key)!, carrier, moduleName, validKeys);
  }
  const violations = scanExplainJargon(moduleName, merged);
  if (violations.length > 0) {
    throw new ExplainJargonError(violations);
  }
  const file = sidecarPathInSubdir(root, locale, layer, moduleName);
  mkdirSync(join(explainDir(root, locale), layer), { recursive: true });
  replaceFile(file, serializeSidecar({ schema: 1, carrier, module: moduleName, items: merged }));
  return { written: patchKeys.length, file };
}

export async function pruneExplain(
  designDir: string,
  locale: Locale,
): Promise<{ readonly prunedItems: number; readonly removedFiles: number }> {
  const root = resolve(designDir);
  const compiled = await compileDesignForExplain(root);
  if (compiled.failed) {
    throw new ExplainError("design compilation failed; cannot prune orphaned overlays");
  }
  const { items: formalItems, moduleSet } = collectAllFormalItems(compiled.vdmModules, compiled.initials, compiled.quintModules, compiled.theoryModules);
  const formalKeysByMod = new Map<string, Set<string>>();
  for (const item of formalItems) {
    const modKey = `${item.carrier}:${item.module}`;
    let set = formalKeysByMod.get(modKey);
    if (!set) {
      set = new Set<string>();
      formalKeysByMod.set(modKey, set);
    }
    set.add(item.key);
  }

  let prunedItems = 0;
  let removedFiles = 0;
  for (const carrier of ["vdm", "quint"] as const) {
    const knownModules = moduleSet.get(carrier) ?? new Set<string>();
    for (const entry of listSidecarEntries(root, locale, carrier)) {
      const { module: modName, subdir, path } = entry;
      if (!existsSync(path)) continue;
      const sidecar = parseSidecarFile(readFileSync(path, "utf8"), carrier, modName);
      const expectedSubdir = sidecarSubdirFor(carrier, carrier === "vdm" && compiled.theoryModules.has(modName));
      if (!knownModules.has(modName) || subdir !== expectedSubdir) {
        prunedItems += Object.keys(sidecar.items).length;
        rmSync(path, { force: true });
        removedFiles++;
        continue;
      }
      const formalKeys = formalKeysByMod.get(`${carrier}:${modName}`) ?? new Set<string>();
      const kept: Record<string, ExplainSidecarItem> = {};
      let removedHere = 0;
      for (const [key, item] of Object.entries(sidecar.items)) {
        if (formalKeys.has(key)) kept[key] = item;
        else removedHere++;
      }
      if (removedHere === 0) continue;
      prunedItems += removedHere;
      if (Object.keys(kept).length === 0) {
        rmSync(path, { force: true });
        removedFiles++;
      } else {
        replaceFile(path, serializeSidecar({ schema: 1, carrier, module: modName, items: kept }));
      }
    }
  }
  return { prunedItems, removedFiles };
}

function overlayLabel(entry: ExplainSidecarItem | undefined, fallback: LabelInfo | undefined, rawName: string): LabelInfo {
  if (!entry) return fallback ?? { title: rawName, description: "" };
  const title = entry.title?.trim() || fallback?.title || rawName;
  const description = entry.description !== undefined
    ? entry.description.trim()
    : entry.title !== undefined
      ? ""
      : (fallback?.description ?? "");
  return { title, description };
}

const STATE_INV_TITLE: { readonly [L in Locale]: string } = { zh: "数据一致性规则", en: "Data consistency rules" };

function overlayVdmGlossary(
  locale: Locale,
  module: VdmModule,
  raw: VdmGlossary,
  sidecar: ExplainSidecarFile | undefined,
): VdmGlossary {
  if (!sidecar) return raw;
  const moduleEntry = sidecar.items.module;
  const moduleTitle = moduleEntry?.title?.trim() || raw.moduleTitle;
  const moduleSummary = moduleEntry
    ? (moduleEntry.summary?.trim() ?? moduleEntry.description?.trim() ?? "")
    : raw.moduleSummary;

  const types = new Map<string, LabelInfo>(raw.types);
  const quotes = new Map<string, string>(raw.quotes);
  const values = new Map<string, LabelInfo>(raw.values);
  const fields = new Map<string, LabelInfo>(raw.fields);
  const callables = new Map<string, LabelInfo>(raw.callables);
  let stateTitle = raw.stateTitle;
  let stateDescription = raw.stateDescription;
  let stateInv = raw.stateInv ?? null;

  for (const def of module.definitions) {
    switch (def.category) {
      case "type": {
        const entry = sidecar.items[`type:${def.name}`];
        if (entry) {
          types.set(def.name, overlayLabel(entry, raw.types.get(def.name), def.name));
          if (entry.quotes) {
            for (const [qName, qLabel] of Object.entries(entry.quotes)) {
              const trimmed = qLabel.trim();
              if (trimmed !== "") quotes.set(qName, trimmed);
            }
          }
        }
        break;
      }
      case "state": {
        const stateEntry = sidecar.items[`state:${def.name}`];
        if (stateEntry) {
          const info = overlayLabel(stateEntry, stateTitle !== null ? { title: stateTitle, description: stateDescription } : undefined, def.name);
          stateTitle = info.title;
          stateDescription = info.description;
        }
        const invEntry = sidecar.items["inv:state"];
        if (invEntry) {
          const invTitle = invEntry.title?.trim() || stateInv?.title || STATE_INV_TITLE[locale];
          const invDescription = invEntry.description?.trim() || invEntry.summary?.trim() || stateInv?.description || "";
          stateInv = { title: invTitle, description: invDescription };
        }
        for (const f of def.fields) {
          const fieldEntry = sidecar.items[`field:${f.name}`];
          if (fieldEntry) {
            fields.set(f.name, overlayLabel(fieldEntry, raw.fields.get(f.name), f.name));
          }
        }
        break;
      }
      case "operation":
      case "function": {
        const prefix = def.category === "operation" ? "op" : "fn";
        const entry = sidecar.items[`${prefix}:${def.name}`];
        if (entry) {
          callables.set(def.name, overlayLabel(entry, raw.callables.get(def.name), def.name));
        }
        break;
      }
      case "value": {
        for (const name of def.names) {
          const entry = sidecar.items[`value:${name}`];
          if (entry) {
            values.set(name, overlayLabel(entry, raw.values.get(name), name));
          }
        }
        break;
      }
      default:
        assertNever(def);
    }
  }

  return {
    moduleTitle,
    moduleSummary,
    types,
    quotes,
    values,
    stateTitle,
    stateDescription,
    stateInv,
    fields,
    callables,
  };
}

function overlayQuintGlossary(
  input: ExplainQuintInput,
  raw: QuintGlossary,
  sidecar: ExplainSidecarFile | undefined,
): QuintGlossary {
  if (!sidecar) return raw;
  const moduleEntry = sidecar.items.module;
  const title = moduleEntry?.title?.trim() || raw.title;
  const concern = moduleEntry
    ? moduleEntry.concern && moduleEntry.concern.length > 0
      ? moduleEntry.concern
      : moduleEntry.summary?.trim()
        ? [moduleEntry.summary.trim()]
        : moduleEntry.description?.trim()
          ? [moduleEntry.description.trim()]
          : raw.concern
    : raw.concern;

  const participants = new Map<string, LabelInfo>(raw.participants);
  const vars = new Map<string, LabelInfo>(raw.vars);
  const actions = new Map<string, QuintActionMeta>(raw.actions);
  const properties = new Map<string, LabelInfo>(raw.properties);

  for (const p of input.participants) {
    const entry = sidecar.items[`participant:${p.id}`];
    if (entry) {
      participants.set(p.id, overlayLabel(entry, raw.participants.get(p.id) ?? { title: p.name, description: "" }, p.name));
    }
  }

  for (const d of input.module.decls) {
    if (d.kind === "var" && !d.isCallVar) {
      const entry = sidecar.items[`var:${d.name}`];
      if (entry) vars.set(d.name, overlayLabel(entry, raw.vars.get(d.name), d.name));
    }
  }

  for (const node of input.composition.nodes) {
    if (node.kind !== "step") continue;
    const entry = sidecar.items[`action:${node.id}`];
    if (!entry) continue;
    const prev = raw.actions.get(node.id);
    const label = overlayLabel(entry, prev, node.id);
    const section = entry.section !== undefined ? (entry.section.trim() || null) : (prev?.section ?? null);
    actions.set(node.id, { ...label, section });
  }

  if (input.properties.safety !== null) {
    const entry = sidecar.items["property:safety"];
    if (entry) properties.set("safety", overlayLabel(entry, raw.properties.get("safety"), "safety"));
  }
  for (const c of input.properties.conjuncts) {
    const entry = sidecar.items[`property:${c.name}`];
    if (entry) properties.set(c.name, overlayLabel(entry, raw.properties.get(c.name), c.name));
  }
  for (const t of input.properties.targets) {
    const entry = sidecar.items[`target:${t.name}`];
    if (entry) properties.set(t.name, overlayLabel(entry, raw.properties.get(t.name), t.name));
  }

  return { title, concern, participants, vars, actions, properties };
}

export function resolveExplainedGlossaries(
  designDir: string,
  locale: Locale,
  vdmModules: readonly VdmModule[],
  rawVdmGlossaries: ReadonlyMap<string, VdmGlossary>,
  quintModules: readonly ExplainQuintInput[],
  rawQuintGlossaries: ReadonlyMap<string, QuintGlossary>,
  initials: InitialStates,
  theoryModules: ReadonlySet<string> = new Set(),
): {
  readonly vdmGlossaries: Map<string, VdmGlossary>;
  readonly quintGlossaries: Map<string, QuintGlossary>;
  readonly authoredGherkin: ReadonlyMap<string, AuthoredGherkinFeature>;
  readonly itemStatus: ReadonlyMap<string, ExplainStatus>;
  readonly coverage: ExplainCoverageSummary;
} {
  const { items: formalItems, moduleSet } = collectAllFormalItems(vdmModules, initials, quintModules, theoryModules);
  const evaluated = evaluateFormalAgainstSidecars(designDir, locale, formalItems, moduleSet, null, theoryModules);
  const summary = summarizeChecks(evaluated.checks);

  const authoredGherkin = new Map<string, AuthoredGherkinFeature>();
  for (const [modKey, sidecar] of evaluated.sidecars) {
    const g = sidecar.items.gherkin?.gherkin;
    if (g !== undefined) authoredGherkin.set(modKey, g);
  }

  const overlaidOwnVdm = new Map<string, VdmGlossary>();
  for (const m of vdmModules) {
    const raw = rawVdmGlossaries.get(m.name) ?? {
      moduleTitle: m.name,
      moduleSummary: "",
      types: new Map<string, LabelInfo>(),
      quotes: new Map<string, string>(),
      values: new Map<string, LabelInfo>(),
      stateTitle: null,
      stateDescription: "",
      fields: new Map<string, LabelInfo>(),
      callables: new Map<string, LabelInfo>(),
    };
    overlaidOwnVdm.set(m.name, overlayVdmGlossary(locale, m, raw, evaluated.sidecars.get(`vdm:${m.name}`)));
  }
  const vdmGlossaries = new Map(resolveVdmGlossaries(vdmModules, overlaidOwnVdm));

  const quintGlossaries = new Map<string, QuintGlossary>();
  for (const q of quintModules) {
    const raw = rawQuintGlossaries.get(q.module.name) ?? {
      title: q.module.name,
      concern: [],
      participants: new Map<string, LabelInfo>(),
      vars: new Map<string, LabelInfo>(),
      actions: new Map<string, QuintActionMeta>(),
      properties: new Map<string, LabelInfo>(),
    };
    quintGlossaries.set(q.module.name, overlayQuintGlossary(q, raw, evaluated.sidecars.get(`quint:${q.module.name}`)));
  }

  const coverageItems = evaluated.checks
    .filter((item) => item.required || item.status !== "missing")
    .map((item) => ({
      carrier: item.carrier,
      module: item.module,
      key: item.key,
      status: item.status,
      location: item.location,
      diagramId: item.diagramId,
    }));

  return {
    vdmGlossaries,
    quintGlossaries,
    authoredGherkin,
    itemStatus: evaluated.itemStatus,
    coverage: {
      fresh: summary.fresh,
      stale: summary.stale,
      missing: summary.missing,
      orphaned: summary.orphaned,
      items: coverageItems,
    },
  };
}

export type ExplainCliCommand =
  | { readonly kind: "check"; readonly design: string; readonly locale: Locale; readonly json: boolean; readonly module: string | null; readonly pending: boolean }
  | {
      readonly kind: "write";
      readonly design: string;
      readonly locale: Locale;
      readonly layer: ExplainLayer;
      readonly module: string;
      readonly source: { readonly kind: "stdin" } | { readonly kind: "file"; readonly path: string };
      readonly json: boolean;
    }
  | { readonly kind: "prune"; readonly design: string; readonly locale: Locale; readonly json: boolean };

export type ExplainCliParse =
  | { readonly kind: "command"; readonly command: ExplainCliCommand }
  | { readonly kind: "usage"; readonly message: string };

type LangFlag =
  | { readonly kind: "ok"; readonly locale: Locale; readonly args: readonly string[] }
  | { readonly kind: "usage"; readonly message: string };

function takeLang(args: readonly string[]): LangFlag {
  const at = args.indexOf("--lang");
  if (at < 0) return { kind: "ok", locale: defaultLocale(), args };
  const value = args[at + 1];
  if (value === undefined || value.startsWith("--")) return { kind: "usage", message: "--lang requires a locale (zh or en)" };
  const locale = parseLocale(value);
  if (locale === null) return { kind: "usage", message: localeUsage(value) };
  const remaining = [...args.slice(0, at), ...args.slice(at + 2)];
  if (remaining.includes("--lang")) return { kind: "usage", message: "--lang may only be specified once" };
  return { kind: "ok", locale, args: remaining };
}

function parseExplainLayer(raw: string | undefined): ExplainLayer | null {
  switch (raw) {
    case "theory":
    case "contract":
    case "behavior":
      return raw;
    default:
      return null;
  }
}

export function parseExplainArgs(input: readonly string[]): ExplainCliParse {
  const lang = takeLang(input);
  if (lang.kind === "usage") return lang;
  const { locale, args } = lang;
  const [sub, design, ...rest] = args;
  if (sub !== "check" && sub !== "write" && sub !== "prune") {
    return { kind: "usage", message: "explain requires subcommand check | write | prune" };
  }
  if (!design || design.startsWith("--")) {
    return { kind: "usage", message: `explain ${sub} requires <design>` };
  }
  switch (sub) {
    case "check": {
      let json = false;
      let pending = false;
      let module: string | null = null;
      for (let i = 0; i < rest.length; i++) {
        const flag = rest[i]!;
        if (flag === "--json") {
          json = true;
        } else if (flag === "--pending") {
          pending = true;
        } else if (flag === "--module") {
          const val = rest[++i];
          if (val === undefined || val.startsWith("--")) return { kind: "usage", message: "--module requires a module name" };
          module = val;
        } else {
          return { kind: "usage", message: `explain check does not accept option ${flag}` };
        }
      }
      return { kind: "command", command: { kind: "check", design: resolve(design), locale, json, module, pending } };
    }
    case "prune": {
      let json = false;
      for (const flag of rest) {
        if (flag === "--json") json = true;
        else return { kind: "usage", message: `explain prune does not accept option ${flag}` };
      }
      return { kind: "command", command: { kind: "prune", design: resolve(design), locale, json } };
    }
    case "write": {
      const [rawLayer, moduleName, ...flags] = rest;
      const layer = parseExplainLayer(rawLayer);
      if (layer === null) {
        return { kind: "usage", message: "explain write requires layer theory | contract | behavior" };
      }
      if (!moduleName || moduleName.startsWith("--")) {
        return { kind: "usage", message: "explain write requires <module>" };
      }
      let source: { readonly kind: "stdin" } | { readonly kind: "file"; readonly path: string } | null = null;
      let json = false;
      for (let i = 0; i < flags.length; i++) {
        const flag = flags[i]!;
        if (flag === "--stdin") {
          if (source !== null) return { kind: "usage", message: "--stdin and --file are mutually exclusive" };
          source = { kind: "stdin" };
        } else if (flag === "--file") {
          if (source !== null) return { kind: "usage", message: "--stdin and --file are mutually exclusive" };
          const path = flags[++i];
          if (path === undefined || path.startsWith("--")) return { kind: "usage", message: "--file requires a path" };
          source = { kind: "file", path: resolve(path) };
        } else if (flag === "--json") {
          json = true;
        } else {
          return { kind: "usage", message: `explain write does not accept option ${flag}` };
        }
      }
      if (source === null) {
        return { kind: "usage", message: "explain write requires --stdin or --file <json>" };
      }
      return {
        kind: "command",
        command: { kind: "write", design: resolve(design), locale, layer, module: moduleName, source, json },
      };
    }
    default:
      return assertNever(sub);
  }
}

function formatCheckHuman(report: ExplainReport): string {
  const lines: string[] = [];
  if (report.error !== null) {
    lines.push(`error: ${report.error}`);
    for (const d of report.diagnostics) lines.push(`- ${d.rule}: ${d.message}`);
    return lines.join("\n");
  }
  const actionable = report.items.filter(
    (item) =>
      item.status === "stale" ||
      item.status === "orphaned" ||
      (item.status === "missing" && item.required) ||
      item.knownNames.length > 0,
  );
  for (const item of actionable) {
    const loc = item.location ? ` @ ${item.location}` : "";
    const ver = item.status === "stale"
      ? ` (${item.storedVersion} -> ${item.currentVersion})`
      : item.status === "missing"
        ? ` (${item.currentVersion})`
        : item.storedVersion
          ? ` (${item.storedVersion})`
          : "";
    lines.push(`[${item.status}] ${item.layer}/${item.module} ${item.key}${ver}${loc}`);
    if (item.formalSnippet) lines.push(`    ${item.formalSnippet}`);
    for (const n of item.knownNames) {
      const quotes = Object.entries(n.quotes).map(([quote, label]) => ` <${quote}>=${JSON.stringify(label)}`).join("");
      lines.push(`    ${n.relation} ${typeKey(n.module, n.type)}: ${JSON.stringify(n.title)}${quotes}`);
    }
  }
  for (const v of report.jargonViolations) {
    lines.push(`[jargon:${v.category}] ${v.module} ${v.key}.${v.field}: matched ${JSON.stringify(v.match)} (${v.hint})`);
  }
  for (const c of report.nameConflicts) {
    const names = c.names.map((n) => `${typeKey(n.module, n.type)} ${JSON.stringify(n.name)}${n.location === null ? "" : ` @ ${n.location}`}`);
    lines.push(`[naming] @same-as types use different ${c.quote === null ? "titles" : `labels for <${c.quote}>`}: ${names.join("; ")}; write the same one in every module`);
  }
  lines.push(formatExplainSummaryLine(report.summary));
  return lines.join("\n");
}

function looksLikeSidecarWrapper(rec: Readonly<Record<string, unknown>>): boolean {
  return asRecord(rec.items) !== null ||
    typeof rec.schema === "number" ||
    typeof rec.carrier === "string" ||
    typeof rec.module === "string";
}

function parsePatchJson(rawText: string): Readonly<Record<string, Omit<ExplainSidecarItem, "version">>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (e) {
    throw new ExplainError(`invalid overlay JSON: ${e instanceof Error ? e.message : String(e)}`);
  }
  const rec = asRecord(parsed);
  if (!rec) throw new ExplainError("overlay JSON top level must be a JSON object");
  if (looksLikeSidecarWrapper(rec)) {
    throw new ExplainError(
      'explain write expects a bare item map { "<key>": { "title": "...", ... } }, not the outer sidecar wrapper { schema, carrier, module, items }; pass only the inner items object without version fields',
    );
  }
  const out: Record<string, Omit<ExplainSidecarItem, "version">> = {};
  for (const [key, val] of Object.entries(rec)) {
    const itemRec = asRecord(val);
    if (!itemRec) {
      throw new ExplainError(
        `overlay item "${key}" must be a JSON object; explain write expects a bare { "<key>": { "title": "...", ... } } map`,
      );
    }
    out[key] = itemRec as Omit<ExplainSidecarItem, "version">;
  }
  return out;
}

export async function runExplainCommand(command: ExplainCliCommand): Promise<number> {
  switch (command.kind) {
    case "check": {
      const report = await checkExplain(command.design, command.locale, {
        ...(command.module !== null ? { module: command.module } : {}),
        ...(command.pending ? { pending: true } : {}),
      });
      if (command.json) console.log(JSON.stringify(report, null, 2));
      else console.log(formatCheckHuman(report));
      if (report.error !== null) return 2;
      return report.ok ? 0 : 1;
    }
    case "write": {
      try {
        const rawText = command.source.kind === "file"
          ? readFileSync(command.source.path, "utf8")
          : await readStdinText();
        const patch = parsePatchJson(rawText);
        const result = await writeExplain(command.design, command.locale, command.layer, command.module, patch);
        if (command.json) console.log(JSON.stringify(result, null, 2));
        else console.log(`wrote ${result.written} overlay item(s) -> ${result.file}`);
        return 0;
      } catch (e) {
        if (e instanceof ExplainJargonError) {
          if (command.json) {
            console.log(JSON.stringify({ ok: false, kind: "jargon-violation", violations: e.violations }, null, 2));
          } else {
            console.log(`error: ${e.message}`);
            for (const v of e.violations) {
              console.log(`- [${v.category}] ${v.module} ${v.key}.${v.field}: matched ${JSON.stringify(v.match)} (${v.hint})`);
            }
          }
          return 2;
        }
        const message = e instanceof Error ? e.message : String(e);
        if (command.json) console.log(JSON.stringify({ ok: false, error: message }, null, 2));
        else console.log(`error: ${message}`);
        return 2;
      }
    }
    case "prune": {
      try {
        const result = await pruneExplain(command.design, command.locale);
        if (command.json) console.log(JSON.stringify(result, null, 2));
        else console.log(`pruned ${result.prunedItems} orphaned item(s), removed ${result.removedFiles} empty/orphaned file(s)`);
        return 0;
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (command.json) console.log(JSON.stringify({ ok: false, error: message }, null, 2));
        else console.log(`error: ${message}`);
        return 2;
      }
    }
    default:
      return assertNever(command);
  }
}
