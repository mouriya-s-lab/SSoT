import { existsSync, readFileSync } from "node:fs";
import type { QuintModule } from "../compile/quint";
import type { VdmModule } from "../compile/vdm";
import type { Locale } from "../locale";
import { REQ_LIST_SOURCE, REQ_TOKEN, precedingComments, stripReqPrefix } from "../reqrefs";

export interface LabelInfo {
  readonly title: string;
  readonly description: string;
}

export interface VdmGlossary {
  readonly moduleTitle: string;
  readonly moduleSummary: string;
  readonly types: ReadonlyMap<string, LabelInfo>;
  readonly quotes: ReadonlyMap<string, string>;
  readonly values: ReadonlyMap<string, LabelInfo>;
  readonly stateTitle: string | null;
  readonly stateDescription: string;
  readonly stateInv?: LabelInfo | null;
  readonly fields: ReadonlyMap<string, LabelInfo>;
  readonly callables: ReadonlyMap<string, LabelInfo>;
}

export type VdmLabels = VdmGlossary;

export interface QuoteScope {
  readonly modules: ReadonlyMap<string, ReadonlyMap<string, string>>;
  readonly shared: ReadonlyMap<string, string>;
}

interface ImportedTable<V> {
  readonly table: ReadonlyMap<string, V>;
  readonly ambiguous: ReadonlySet<string>;
}

function mergeImports<V>(
  own: ReadonlyMap<string, V>,
  imports: readonly ImportedTable<V>[],
  same: (a: V, b: V) => boolean,
): { table: Map<string, V>; ambiguous: Set<string> } {
  const table = new Map(own);
  const ambiguous = new Set<string>();
  const block = (name: string): void => {
    table.delete(name);
    ambiguous.add(name);
  };
  for (const imported of imports) {
    for (const name of imported.ambiguous) if (!own.has(name)) block(name);
    for (const [name, value] of imported.table) {
      if (own.has(name) || ambiguous.has(name)) continue;
      const prior = table.get(name);
      if (prior === undefined) table.set(name, value);
      else if (!same(prior, value)) block(name);
    }
  }
  return { table, ambiguous };
}

interface ResolvedGlossary {
  readonly glossary: VdmGlossary;
  readonly types: ImportedTable<LabelInfo>;
  readonly quotes: ImportedTable<string>;
}

export function resolveVdmGlossaries(
  modules: readonly VdmModule[],
  raw: ReadonlyMap<string, VdmGlossary>,
): ReadonlyMap<string, VdmGlossary> {
  const byName = new Map(modules.map((m) => [m.name, m]));
  const resolved = new Map<string, ResolvedGlossary>();
  function resolve(m: VdmModule): ResolvedGlossary {
    const cached = resolved.get(m.name);
    if (cached) return cached;
    const own = raw.get(m.name)!;
    const dependencies = m.imports.flatMap((imp) => {
      const dependency = byName.get(imp.module);
      return dependency ? [resolve(dependency)] : [];
    });
    const types = mergeImports(own.types, dependencies.map((d) => d.types), (a, b) => a.title === b.title && a.description === b.description);
    const quotes = mergeImports(own.quotes, dependencies.map((d) => d.quotes), (a, b) => a === b);
    const result = { glossary: { ...own, types: types.table, quotes: quotes.table }, types, quotes };
    resolved.set(m.name, result);
    return result;
  }
  return new Map(modules.map((m) => [m.name, resolve(m).glossary]));
}

export const resolveVdmLabels = resolveVdmGlossaries;

export function traceQuoteScope(glossaries: ReadonlyMap<string, VdmGlossary>): QuoteScope {
  const modules = new Map<string, ReadonlyMap<string, string>>();
  const shared = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const [module, { quotes }] of glossaries) {
    modules.set(module, quotes);
    for (const [name, label] of quotes) {
      if (ambiguous.has(name)) continue;
      const prior = shared.get(name);
      if (prior === undefined) shared.set(name, label);
      else if (prior !== label) {
        shared.delete(name);
        ambiguous.add(name);
      }
    }
  }
  return { modules, shared };
}

export function stateQuotes(module: QuintModule, scope: QuoteScope): ReadonlyMap<string, ReadonlyMap<string, string>> {
  return new Map(
    module.decls.flatMap((decl) => {
      const quotes = decl.kind === "var" && decl.varType !== null ? scope.modules.get(decl.varType.module) : undefined;
      return quotes === undefined ? [] : [[decl.name, quotes] as const];
    }),
  );
}

export interface QuintActionMeta {
  readonly title: string;
  readonly description: string;
  readonly section: string | null;
}

export interface QuintGlossary {
  readonly title: string;
  readonly concern: readonly string[];
  readonly participants: ReadonlyMap<string, LabelInfo>;
  readonly vars: ReadonlyMap<string, LabelInfo>;
  readonly actions: ReadonlyMap<string, QuintActionMeta>;
  readonly properties: ReadonlyMap<string, LabelInfo>;
}

export type QuintLabels = QuintGlossary;

function readLines(file: string): readonly string[] {
  if (!file || !existsSync(file)) return [];
  try {
    return readFileSync(file, "utf8").split(/\r?\n/);
  } catch {
    return [];
  }
}

function parseInlineComment(line: string, prefix: "--" | "//"): string | null {
  const index = line.indexOf(prefix);
  if (index < 0) return null;
  const before = line.slice(0, index).trim();
  if (before === "") return null;
  const text = line.slice(index + prefix.length).trim();
  return text === "" ? null : text;
}

const REQ_ONLY = new RegExp(`^${REQ_LIST_SOURCE}$`, "i");
const REQ_LEADING = new RegExp(`^${REQ_TOKEN}`, "i");

function splitLabel(comments: readonly string[], inline: string | null, fallback: string, locale: Locale = "zh"): LabelInfo {
  const raw = inline !== null ? [inline, ...comments] : [...comments];
  if (raw.length === 0) return { title: fallback, description: "" };
  const reqJoin = locale === "en" ? ", " : "、";
  const reqSep = locale === "en" ? ": " : "：";
  const reqLines: string[] = [];
  let start = 0;
  while (start < raw.length && REQ_ONLY.test(raw[start]!)) {
    reqLines.push(raw[start]!);
    start++;
  }
  const source = raw.slice(start);
  const reqTag = reqLines.length > 0 ? `${reqLines.join(reqJoin)}${reqSep}` : "";
  if (source.length === 0) return { title: fallback, description: reqLines.join(reqJoin) };
  const first = source[0]!;
  const rest = source.slice(1).join(" ").trim();
  const directiveTitle = /^@title[：:]\s*(.+)$/i.exec(first);
  if (directiveTitle) {
    return { title: directiveTitle[1]!.trim() || fallback, description: rest ? `${reqTag}${rest}` : reqLines.join(reqJoin) };
  }
  const unprefixed = stripReqPrefix(first);
  if (unprefixed !== first && unprefixed !== "") {
    const body = unprefixed.trim();
    const parts = splitShortTitle(body);
    if (parts !== null) return { title: parts.title, description: `${reqTag}${[first, rest].filter(Boolean).join(" ")}` };
    return { title: fallback, description: `${reqTag}${[first, rest].filter(Boolean).join(" ")}` };
  }
  const parts = splitShortTitle(first);
  if (parts !== null) return { title: parts.title, description: `${reqTag}${[parts.rest, rest].filter(Boolean).join(" ")}` };
  if (first.length <= 18 && !/[。；;]/.test(first) && !REQ_ONLY.test(first)) return { title: first, description: `${reqTag}${rest}` };
  return { title: fallback, description: `${reqTag}${[first, rest].filter(Boolean).join(" ")}` };
}

function splitShortTitle(line: string): { readonly title: string; readonly rest: string } | null {
  const match = /^([^：:。；;]{1,22})[：:]\s*(.*)$/.exec(line);
  if (!match) return null;
  const candidate = match[1]!.trim();
  if (candidate === "" || REQ_LEADING.test(candidate) || candidate.startsWith("@")) return null;
  return { title: candidate, rest: match[2]!.trim() };
}

function extractQuoteMappings(comments: readonly string[], into: Map<string, string>): void {
  const joined = comments.join(" ");
  const pattern = /<?([A-Z][A-Za-z0-9_]*)>?\s*=\s*([^，,；;。)\s]+)/g;
  for (const match of joined.matchAll(pattern)) {
    const key = match[1]!;
    const val = match[2]!.trim();
    if (val !== "" && !into.has(key)) into.set(key, val);
  }
}

function hasCjk(text: string): boolean {
  return /[\u3400-\u9fff]/.test(text);
}

const VDM_MODULE_SUFFIX_RE = /(?:业务规则模块|契约模块|理论模块|契约边界|边界|(?:边界)?这个盒子)$/;

export function extractVdmGlossary(module: VdmModule, elementTitle: string | null, locale: Locale = "zh"): VdmGlossary {
  const lines = readLines(module.file);
  const headerLines: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === "") {
      if (headerLines.length > 0) break;
      continue;
    }
    if (!trimmed.startsWith("--")) break;
    const text = trimmed.slice(2).trim();
    if (text !== "" && !/^-{3,}/.test(text)) headerLines.push(text);
  }
  const explicitTitleLine = headerLines.find((line) => /^@title[：:]/i.test(line));
  const nonTitleHeader = headerLines.filter((line) => !/^@title[：:]/i.test(line));
  const headerInfo = splitLabel(nonTitleHeader, null, module.name, locale);
  const rawHeaderTitle = explicitTitleLine ? explicitTitleLine.replace(/^@title[：:]\s*/i, "").trim() : headerInfo.title;
  const cleanedHeaderTitle = rawHeaderTitle.replace(VDM_MODULE_SUFFIX_RE, "").trim() || rawHeaderTitle;
  const moduleTitle =
    explicitTitleLine && cleanedHeaderTitle !== ""
      ? cleanedHeaderTitle
      : locale === "en"
        ? elementTitle ?? (cleanedHeaderTitle !== module.name ? cleanedHeaderTitle : module.name)
        : elementTitle && hasCjk(elementTitle)
          ? elementTitle
          : cleanedHeaderTitle !== module.name && hasCjk(rawHeaderTitle)
            ? cleanedHeaderTitle
            : elementTitle ?? module.name;
  const moduleSummary = explicitTitleLine ? nonTitleHeader.join(" ") : headerInfo.description || nonTitleHeader.join(" ");

  const types = new Map<string, LabelInfo>();
  const quotes = new Map<string, string>();
  const values = new Map<string, LabelInfo>();
  const fields = new Map<string, LabelInfo>();
  const callables = new Map<string, LabelInfo>();
  let stateTitle: string | null = null;
  let stateDescription = "";

  for (const def of module.definitions) {
    const lineIndex = def.location.line - 1;
    const lineText = lines[lineIndex] ?? "";
    const comments = lineIndex >= 0 && lineIndex < lines.length ? precedingComments(lines, lineIndex, "--") : [];
    const inline = parseInlineComment(lineText, "--");

    if (def.category === "type") {
      extractQuoteMappings(inline ? [inline, ...comments] : comments, quotes);
      types.set(def.name, splitLabel(comments, inline, def.name, locale));
    } else if (def.category === "value") {
      for (const vName of def.names) {
        values.set(vName, splitLabel(comments, inline, vName, locale));
      }
    } else if (def.category === "state") {
      const info = splitLabel(comments, inline, def.name, locale);
      stateTitle = info.title;
      stateDescription = info.description;
      const fieldNames = new Set(def.fields.map((f) => f.name));
      for (let i = Math.max(0, lineIndex + 1); i < lines.length; i++) {
        const raw = lines[i]!;
        const trimmed = raw.trim();
        if (/^(inv|init|end)\b/.test(trimmed)) break;
        const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*:/.exec(trimmed);
        if (!match) continue;
        const fieldName = match[1]!;
        if (!fieldNames.has(fieldName)) continue;
        const fieldComments = precedingComments(lines, i, "--");
        const fieldInline = parseInlineComment(raw, "--");
        fields.set(fieldName, splitLabel(fieldComments, fieldInline, fieldName, locale));
      }
    } else if (def.category === "operation" || def.category === "function") {
      callables.set(def.name, splitLabel(comments, inline, def.name, locale));
    }
  }

  return { moduleTitle, moduleSummary, types, quotes, values, stateTitle, stateDescription, fields, callables };
}

export const extractVdmLabels = extractVdmGlossary;

function cleanSectionTitle(raw: string): string {
  const stripped = raw.replace(/^[-=\s]+/, "").replace(/[-=\s]+$/, "").trim();
  const colon = /^([^：:]{1,28})[：:]/.exec(stripped);
  return colon ? colon[1]!.trim() : stripped;
}

const QUINT_TITLE_RE = /^(?:@title|标题)[：:]\s*/i;
const QUINT_CONTRACTS_RE = /^(?:@contracts|参与方|参与者|涉及组件|盒子)[：:]/i;
const QUINT_HAZARD_RE = /^(?:@hazard|关注风险|验证风险|风险场景|担心)[：:]\s*/i;

export function extractQuintGlossary(module: QuintModule, locale: Locale = "zh"): QuintGlossary {
  const lines = readLines(module.file);
  const titleLine = module.header.find((line) => QUINT_TITLE_RE.test(line));
  const title = titleLine ? titleLine.replace(QUINT_TITLE_RE, "").trim() : module.name;
  const headerWithoutTitle = module.header.filter((line) => !QUINT_TITLE_RE.test(line));
  const contractsAt = headerWithoutTitle.findIndex((line) => QUINT_CONTRACTS_RE.test(line));
  const rawConcern = contractsAt < 0 ? headerWithoutTitle : headerWithoutTitle.slice(0, contractsAt);
  const concern = rawConcern.map((line, i) =>
    QUINT_HAZARD_RE.test(line) ? line.replace(QUINT_HAZARD_RE, "") : i === 0 ? line.replace(QUINT_HAZARD_RE, "") : line,
  );

  const sections: { readonly line: number; readonly title: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i]!.trim();
    if (!trimmed.startsWith("//")) continue;
    const body = trimmed.slice(2).trim();
    if (/^-{3,}/.test(body)) {
      const cleaned = cleanSectionTitle(body);
      if (cleaned !== "") sections.push({ line: i + 1, title: cleaned });
    }
  }
  const sectionBefore = (line: number | undefined): string | null => {
    if (line === undefined) return null;
    let found: string | null = null;
    for (const s of sections) {
      if (s.line <= line) found = s.title;
      else break;
    }
    return found;
  };

  const participants = new Map<string, LabelInfo>();
  const vars = new Map<string, LabelInfo>();
  const actions = new Map<string, QuintActionMeta>();
  const properties = new Map<string, LabelInfo>();

  for (const d of module.decls) {
    const lineIndex = d.at !== null ? d.at.line - 1 : -1;
    const lineText = lineIndex >= 0 && lineIndex < lines.length ? lines[lineIndex]! : "";
    const inline = parseInlineComment(lineText, "//");
    const comments =
      d.source !== null
        ? d.source.comment
        : lineIndex >= 0 && lineIndex < lines.length
          ? precedingComments(lines, lineIndex, "//")
          : [];

    if (d.kind === "var") {
      vars.set(d.name, splitLabel(comments, inline, d.name, locale));
    } else if (d.kind === "action") {
      const info = splitLabel(comments, inline, d.name, locale);
      actions.set(d.name, { ...info, section: sectionBefore(d.at?.line) });
    } else if (d.kind === "val") {
      properties.set(d.name, splitLabel(comments, inline, d.name, locale));
    }
  }

  return { title, concern, participants, vars, actions, properties };
}

export const extractQuintLabels = extractQuintGlossary;
