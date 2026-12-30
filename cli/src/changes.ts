import { mkdirSync, readFileSync } from "node:fs";
import { replaceFile } from "./files";
import { basename, dirname, join, relative, resolve } from "node:path";
import { type VdmDefinition, type VdmModule, type VdmParam, type VdmProject, type VdmType, compileVdm } from "./compile/vdm";
import type { InitialStates } from "./evaluate";
import { admit } from "./explore/gate";
import { type ObligationAnswer, type ProofObligation, checkObligations } from "./explore/vdm";
import { type BehaviorUse, behaviorUses } from "./changes-behavior";
import { Sampler } from "./changes-samples";
import { type Diagnostic, assertNever, format, global } from "./diag";
import { type Repository, extractRevision, extractWorktree, locateDesign, resolveCommit } from "./git";
import { type DesignFiles, type ReadingView, filesIn, materialize, scanDesign } from "./readings";
import { withTempDir } from "./tempdir";
import { conceptNotes, sourceLines } from "./concepts";
import { exportAllVdm, renameVdmModules, stripVdmComments } from "./vdm-lex";

export type ChangeKind =
  | "refinement"
  | "weakening"
  | "equivalent"
  | "sampled-equivalent"
  | "incomparable"
  | "breaking"
  | "inconclusive"
  | "precisification-resolved"
  | "precisification-added"
  | "added"
  | "removed";

type Category = VdmDefinition["category"];

export type ChangeSubject =
  | { readonly kind: "precisification"; readonly precisification: string }
  | { readonly kind: "module"; readonly module: string }
  | { readonly kind: "definition"; readonly module: string; readonly name: string; readonly category: Category };

export type LawOutcome =
  | { readonly kind: "held"; readonly proved: boolean }
  | { readonly kind: "refuted"; readonly bindings: Readonly<Record<string, string>> }
  | { readonly kind: "unchecked"; readonly reason: string }
  | { readonly kind: "timedOut"; readonly seconds: number };

export interface LawResult {
  readonly claim: string;
  readonly outcome: LawOutcome;
}

export interface Affected {
  readonly vdm: readonly string[];
  readonly behavior: readonly string[];
}

export interface ChangeEntry {
  readonly kind: ChangeKind;
  readonly subject: ChangeSubject;
  readonly reason: string;
  readonly laws: readonly LawResult[];
  readonly affected: Affected | null;
  readonly precisification?: string;
}

export interface DesignSide {
  readonly root: string;
  readonly label: (file: string) => string;
}

export type ChangesResult =
  | { readonly kind: "ok"; readonly entries: readonly ChangeEntry[] }
  | { readonly kind: "compile-error"; readonly diagnostics: readonly Diagnostic[] }
  | { readonly kind: "synthesis-error"; readonly diagnostics: readonly Diagnostic[] };

type Side = "old" | "new";

const other = (s: Side): Side => (s === "old" ? "new" : "old");

type Index = ReadonlyMap<string, VdmModule>;

type Named = Extract<VdmDefinition, { readonly category: "type" | "state" }>;
type Callable = Extract<VdmDefinition, { readonly category: "function" | "operation" }>;

interface LawParam {
  readonly name: string;
  readonly label: string;
  readonly type: VdmType;
  readonly side: Side;
}

interface LawSpec {
  readonly id: string;
  readonly claim: string;
  readonly params: readonly LawParam[];
  readonly literals: readonly bigint[];
  readonly body: string;
}

type Plan =
  | { readonly kind: "decided"; readonly change: ChangeKind; readonly reason: string }
  | { readonly kind: "both"; readonly transition: string; readonly refine: readonly LawSpec[]; readonly widen: readonly LawSpec[] }
  | { readonly kind: "one"; readonly transition: string; readonly laws: readonly LawSpec[] };

interface Pending {
  readonly subject: Extract<ChangeSubject, { readonly kind: "definition" }>;
  readonly plan: Plan;
  readonly relations: string | null;
}

function relationTexts(lines: readonly string[], d: VdmDefinition): readonly string[] {
  return d.category === "type" ? [...new Set(conceptNotes(lines, d.location.line).claims.map((c) => `@${c.relation} ${c.target}`))].sort() : [];
}

function relationChange(before: readonly string[], after: readonly string[]): string | null {
  const added = after.filter((r) => !before.includes(r)), removed = before.filter((r) => !after.includes(r));
  if (added.length === 0 && removed.length === 0) return null;
  return `concept relations changed: ${[...added.map((r) => `added ${r}`), ...removed.map((r) => `removed ${r}`)].join(", ")}`;
}

const vdmFiles = (root: string): string[] => ["theory", "contract"].flatMap((d) => filesIn(join(root, d), ".vdmsl"));

const relabel = (side: DesignSide, ds: readonly Diagnostic[]): Diagnostic[] =>
  ds.map((d) => (d.at === null ? d : { ...d, at: { ...d.at, file: side.label(d.at.file) } }));

function named(index: Index, module: string, name: string): Named | undefined {
  for (const d of index.get(module)?.definitions ?? []) if ((d.category === "type" || d.category === "state") && d.name === name) return d;
  return undefined;
}

function stateOf(m: VdmModule): Extract<VdmDefinition, { readonly category: "state" }> | undefined {
  for (const d of m.definitions) if (d.category === "state") return d;
  return undefined;
}

function shape(t: VdmType): string {
  switch (t.kind) {
    case "nat":
    case "nat1":
    case "int":
    case "rat":
    case "real":
    case "bool":
    case "char":
    case "token":
    case "void":
    case "unknown":
      return t.kind;
    case "parameter":
      return `@${t.name}`;
    case "quote":
      return `<${t.value}>`;
    case "ref":
    case "record":
      return `${t.module}\`${t.name}`;
    case "seq":
    case "seq1":
    case "set":
    case "set1":
      return `${t.kind}(${shape(t.element)})`;
    case "map":
    case "inmap":
      return `${t.kind}(${shape(t.from)},${shape(t.to)})`;
    case "optional":
      return `[${shape(t.type)}]`;
    case "product":
      return `(${t.types.map(shape).join("*")})`;
    case "union":
      return `(${t.types.map(shape).join("|")})`;
    case "function":
      return `fn(${t.params.map(shape).join(",")}->${shape(t.result)})`;
    case "operation":
      return `op(${t.params.map(shape).join(",")}->${shape(t.result)})`;
    default:
      return assertNever(t);
  }
}

function definitionShape(t: VdmType, module: string, name: string): string {
  return t.kind === "record" && t.module === module && t.name === name ? `${module}\`${name}{${t.fields.map((f) => `${f.name}:${shape(f.type)}`).join(",")}}` : shape(t);
}

function samplable(t: VdmType, index: Index, seen: ReadonlySet<string> = new Set()): boolean {
  switch (t.kind) {
    case "nat":
    case "nat1":
    case "int":
    case "rat":
    case "real":
    case "bool":
    case "char":
    case "token":
    case "quote":
      return true;
    case "void":
    case "unknown":
    case "parameter":
    case "function":
    case "operation":
      return false;
    case "ref": {
      const key = `${t.module}\`${t.name}`;
      if (seen.has(key)) return true;
      const d = named(index, t.module, t.name);
      if (d === undefined) return false;
      const next = new Set(seen).add(key);
      return d.category === "type" ? samplable(d.type, index, next) : d.fields.every((f) => samplable(f.type, index, next));
    }
    case "record":
      return t.fields.every((f) => samplable(f.type, index, seen));
    case "seq":
    case "seq1":
    case "set":
    case "set1":
      return samplable(t.element, index, seen);
    case "map":
    case "inmap":
      return samplable(t.from, index, seen) && samplable(t.to, index, seen);
    case "optional":
      return samplable(t.type, index, seen);
    case "product":
    case "union":
      return t.types.every((x) => samplable(x, index, seen));
    default:
      return assertNever(t);
  }
}

function structVisible(m: VdmModule, name: string): boolean {
  return m.exports.some((e) => e.kind === "all" || (e.kind === "type" && e.name === name && e.struct));
}

const paramShapes = (ps: readonly VdmParam[]): string[] => ps.map((p) => shape(p.type));

function stateShape(m: VdmModule): string {
  const s = stateOf(m);
  return s === undefined ? "none" : `${s.name}{${s.fields.map((f) => `${f.name}:${shape(f.type)}`).join(",")}}`;
}

function canonical(d: VdmDefinition, m: VdmModule, initials: InitialStates): string {
  switch (d.category) {
    case "type":
      return JSON.stringify(["type", definitionShape(d.type, m.name, d.name), d.inv, structVisible(m, d.name)]);
    case "state":
      return JSON.stringify(["state", d.fields.map((f) => [f.name, shape(f.type)]), d.inv, d.init, initials.get(m.name) ?? null]);
    case "value":
      return JSON.stringify(["value", shape(d.type), d.expression]);
    case "function":
      return JSON.stringify([
        "function",
        d.kind,
        d.kind === "explicit" ? [d.body, d.bodyText] : null,
        d.params.map((p) => [p.pattern, shape(p.type)]),
        [d.result.name, shape(d.result.type)],
        d.pre,
        d.post,
        d.typeParams ?? [],
        (d.paramGroups ?? []).length,
      ]);
    case "operation":
      return JSON.stringify([
        "operation",
        d.kind,
        d.kind === "explicit" ? [d.body, d.bodyText] : null,
        d.params.map((p) => [p.pattern, shape(p.type)]),
        [d.result.name, shape(d.result.type)],
        d.pre,
        d.post,
        d.ext,
        stateShape(m),
      ]);
    default:
      return assertNever(d);
  }
}

function keyed(m: VdmModule): Map<string, VdmDefinition> {
  const out = new Map<string, VdmDefinition>();
  for (const d of m.definitions) {
    if (d.category === "value") for (const n of d.names) out.set(n, d);
    else out.set(d.name, d);
  }
  return out;
}

type CallKind = "explicit" | "implicit";

const callKind = (d: Callable): CallKind => (d.kind === "explicit" && d.body === "specified" ? "explicit" : "implicit");

const allOf = (parts: readonly string[]): string => parts.map((c) => `(${c})`).join(" and ");

const conj = (parts: readonly string[]): string => {
  const kept = parts.filter((c) => c !== "true" && c.length > 0);
  return kept.length === 0 ? "true" : allOf(kept);
};

const SAMPLE_TOTAL = 16384;
const SAMPLE_MIN = 4;

class Synth {
  private readonly helpers = new Map<string, string>();
  private readonly helperOrder: string[] = [];
  private readonly sampler: Sampler;
  private fresh = 0;
  private laws = 0;

  constructor(
    private readonly index: Readonly<Record<Side, Index>>,
    private readonly oldName: (m: string) => string,
  ) {
    this.sampler = new Sampler({ lookup: (side, module, name) => named(this.index[side], module, name), module: (side, module) => this.mod(side, module) });
  }

  moduleValues(side: Side, module: string): string[] {
    return (this.index[side].get(module)?.definitions ?? []).flatMap((d) => (d.category === "value" ? [d.expression] : []));
  }

  texts(t: VdmType, side: Side, seen: Set<string> = new Set()): string[] {
    switch (t.kind) {
      case "ref": {
        const key = `${t.module}\`${t.name}`;
        if (seen.has(key)) return [];
        seen.add(key);
        const d = named(this.index[side], t.module, t.name);
        if (d === undefined) return this.moduleValues(side, t.module);
        const own = [...(d.inv === null ? [] : [d.inv.expression]), ...(d.category === "state" && d.init !== null ? [d.init.expression] : [])];
        const inner = d.category === "state" ? d.fields.flatMap((f) => this.texts(f.type, side, seen)) : this.texts(d.type, side, seen);
        return [...this.moduleValues(side, t.module), ...own, ...inner];
      }
      case "record": {
        const key = `${t.module}\`${t.name}`;
        if (seen.has(key)) return [];
        seen.add(key);
        return [...this.moduleValues(side, t.module), ...t.fields.flatMap((f) => this.texts(f.type, side, seen))];
      }
      case "seq":
      case "seq1":
      case "set":
      case "set1":
        return this.texts(t.element, side, seen);
      case "map":
      case "inmap":
        return [...this.texts(t.from, side, seen), ...this.texts(t.to, side, seen)];
      case "optional":
        return this.texts(t.type, side, seen);
      case "product":
      case "union":
        return t.types.flatMap((x) => this.texts(x, side, seen));
      case "nat":
      case "nat1":
      case "int":
      case "rat":
      case "real":
      case "bool":
      case "char":
      case "token":
      case "quote":
      case "void":
      case "unknown":
      case "parameter":
      case "function":
      case "operation":
        return [];
      default:
        return assertNever(t);
    }
  }

  literals(oldTexts: readonly string[], newTexts: readonly string[]): bigint[] {
    const numerals = (texts: readonly string[]): Set<bigint> => {
      const found = new Set<bigint>();
      for (const text of texts) for (const m of text.matchAll(/(?<![A-Za-z0-9_'.])\d+(?![A-Za-z0-9_.])/g)) found.add(BigInt(m[0]));
      return found;
    };
    const before = numerals(oldTexts), after = numerals(newTexts);
    const ascending = (xs: Iterable<bigint>): bigint[] => [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return [...ascending([...before].filter((x) => !after.has(x))), ...ascending([...after].filter((x) => !before.has(x))), ...ascending([...before].filter((x) => after.has(x)))];
  }

  samples(laws: readonly LawSpec[]): string {
    const lines = laws.flatMap((l) => {
      const budget = Math.max(SAMPLE_MIN, Math.floor(SAMPLE_TOTAL ** (1 / Math.max(1, l.params.length))));
      return l.params.flatMap((p) => {
        const set = this.sampler.set(p.type, p.side, l.literals, budget);
        return set === null ? [] : [`${l.id}\t${p.name}\t${set}`];
      });
    });
    return lines.map((l) => `${l}\n`).join("");
  }

  mod(side: Side, module: string): string {
    return side === "old" ? this.oldName(module) : module;
  }

  typeText(t: VdmType, side: Side): string {
    switch (t.kind) {
      case "nat":
      case "nat1":
      case "int":
      case "rat":
      case "real":
      case "bool":
      case "char":
      case "token":
        return t.kind;
      case "quote":
        return `<${t.value}>`;
      case "ref":
      case "record":
        return `${this.mod(side, t.module)}\`${t.name}`;
      case "seq":
      case "seq1":
      case "set":
      case "set1":
        return `${t.kind} of (${this.typeText(t.element, side)})`;
      case "map":
      case "inmap":
        return `${t.kind} (${this.typeText(t.from, side)}) to (${this.typeText(t.to, side)})`;
      case "optional":
        return `[${this.typeText(t.type, side)}]`;
      case "product":
        return `(${t.types.map((x) => this.typeText(x, side)).join(" * ")})`;
      case "union":
        return `(${t.types.map((x) => this.typeText(x, side)).join(" | ")})`;
      case "void":
      case "unknown":
      case "parameter":
      case "function":
      case "operation":
        throw new Error(`unsamplable type '${t.kind}' entered comparison`);
      default:
        return assertNever(t);
    }
  }

  private needsConv(t: VdmType, side: Side, seen: ReadonlySet<string> = new Set()): boolean {
    switch (t.kind) {
      case "record":
        return true;
      case "ref": {
        const key = `${t.module}\`${t.name}`;
        if (seen.has(key)) return false;
        const d = named(this.index[side], t.module, t.name);
        if (d === undefined) return false;
        return d.category === "state" || this.needsConv(d.type, side, new Set(seen).add(key));
      }
      case "seq":
      case "seq1":
      case "set":
      case "set1":
        return this.needsConv(t.element, side, seen);
      case "map":
      case "inmap":
        return this.needsConv(t.from, side, seen) || this.needsConv(t.to, side, seen);
      case "optional":
        return this.needsConv(t.type, side, seen);
      case "product":
      case "union":
        return t.types.some((x) => this.needsConv(x, side, seen));
      case "nat":
      case "nat1":
      case "int":
      case "rat":
      case "real":
      case "bool":
      case "char":
      case "token":
      case "quote":
      case "void":
      case "unknown":
      case "parameter":
      case "function":
      case "operation":
        return false;
      default:
        return assertNever(t);
    }
  }

  private var(): string {
    this.fresh += 1;
    return `w${this.fresh}`;
  }

  private record(module: string, name: string, fields: readonly { readonly name: string; readonly type: VdmType }[], from: Side, e: string): string {
    return `mk_${this.mod(other(from), module)}\`${name}(${fields.map((f) => this.conv(f.type, from, `${e}.${f.name}`)).join(", ")})`;
  }

  conv(t: VdmType, from: Side, e: string): string {
    if (!this.needsConv(t, from)) return e;
    switch (t.kind) {
      case "record":
        return this.record(t.module, t.name, t.fields, from, e);
      case "ref":
        return `${this.helper(t, from)}(${e})`;
      case "seq":
      case "seq1": {
        const i = this.var();
        return `[${this.conv(t.element, from, `${e}(${i})`)} | ${i} in set inds ${e}]`;
      }
      case "set":
      case "set1": {
        const v = this.var();
        return `{${this.conv(t.element, from, v)} | ${v} in set ${e}}`;
      }
      case "map":
      case "inmap": {
        const k = this.var();
        return `{${this.conv(t.from, from, k)} |-> ${this.conv(t.to, from, `${e}(${k})`)} | ${k} in set dom ${e}}`;
      }
      case "optional":
        return `(if ${e} = nil then nil else ${this.conv(t.type, from, e)})`;
      case "product":
        return `mk_(${t.types.map((x, i) => this.conv(x, from, `${e}.#${i + 1}`)).join(", ")})`;
      case "union": {
        const arms = t.types.filter((x) => this.needsConv(x, from)).map((x) => `(is_(${e}, ${this.typeText(x, from)})) -> ${this.conv(x, from, e)}`);
        return `(cases true: ${arms.join(", ")}, others -> ${e} end)`;
      }
      case "nat":
      case "nat1":
      case "int":
      case "rat":
      case "real":
      case "bool":
      case "char":
      case "token":
      case "quote":
      case "void":
      case "unknown":
      case "parameter":
      case "function":
      case "operation":
        return e;
      default:
        return assertNever(t);
    }
  }

  private invariantOf(side: Side, module: string, name: string, e: string): string[] {
    const d = named(this.index[side], module, name);
    return d !== undefined && d.inv !== null ? [`${this.mod(side, module)}\`inv_${name}(${e})`] : [];
  }

  private fieldValidity(fields: readonly { readonly name: string; readonly type: VdmType }[], side: Side, e: string, seen: ReadonlySet<string>): string[] {
    return fields.flatMap((f) => this.validity(f.type, side, `${e}.${f.name}`, true, seen));
  }

  validity(t: VdmType, side: Side, e: string, includeOwn: boolean, seen: ReadonlySet<string> = new Set()): string[] {
    switch (t.kind) {
      case "ref": {
        const key = `${t.module}\`${t.name}`;
        const d = seen.has(key) ? undefined : named(this.index[side], t.module, t.name);
        if (d === undefined) return [];
        const next = new Set(seen).add(key);
        const inner =
          d.category === "state"
            ? this.fieldValidity(d.fields, side, e, next)
            : d.type.kind === "record" && d.type.module === t.module && d.type.name === t.name
              ? this.fieldValidity(d.type.fields, side, e, next)
              : this.validity(d.type, side, e, true, next);
        return [...inner, ...(includeOwn ? this.invariantOf(side, t.module, t.name, e) : [])];
      }
      case "record": {
        const key = `${t.module}\`${t.name}`;
        if (seen.has(key)) return [];
        const inner = this.fieldValidity(t.fields, side, e, new Set(seen).add(key));
        return [...inner, ...(includeOwn ? this.invariantOf(side, t.module, t.name, e) : [])];
      }
      case "seq":
      case "seq1": {
        const i = this.var();
        const inner = this.validity(t.element, side, `${e}(${i})`, true, seen);
        return inner.length === 0 ? [] : [`(forall ${i} in set inds ${e} & ${allOf(inner)})`];
      }
      case "set":
      case "set1": {
        const v = this.var();
        const inner = this.validity(t.element, side, v, true, seen);
        return inner.length === 0 ? [] : [`(forall ${v} in set ${e} & ${allOf(inner)})`];
      }
      case "map":
      case "inmap": {
        const k = this.var();
        const inner = [...this.validity(t.from, side, k, true, seen), ...this.validity(t.to, side, `${e}(${k})`, true, seen)];
        return inner.length === 0 ? [] : [`(forall ${k} in set dom ${e} & ${allOf(inner)})`];
      }
      case "optional": {
        const inner = this.validity(t.type, side, e, true, seen);
        return inner.length === 0 ? [] : [`(${e} = nil or ${allOf(inner)})`];
      }
      case "product":
        return t.types.flatMap((x, i) => this.validity(x, side, `${e}.#${i + 1}`, true, seen));
      case "union": {
        const arms = t.types.map((x) => ({ x, inner: this.validity(x, side, e, true, seen) })).filter((a) => a.inner.length > 0);
        return arms.length === 0 ? [] : [`(cases true: ${arms.map((a) => `(is_(${e}, ${this.typeText(a.x, side)})) -> ${allOf(a.inner)}`).join(", ")}, others -> true end)`];
      }
      case "nat":
      case "nat1":
      case "int":
      case "rat":
      case "real":
      case "bool":
      case "char":
      case "token":
      case "quote":
      case "void":
      case "unknown":
      case "parameter":
      case "function":
      case "operation":
        return [];
      default:
        return assertNever(t);
    }
  }

  private helper(t: Extract<VdmType, { readonly kind: "ref" }>, from: Side): string {
    const name = `cv_${from === "old" ? "o" : "n"}_${t.module}_${t.name}`;
    if (this.helpers.has(name)) return name;
    this.helpers.set(name, "");
    const d = named(this.index[from], t.module, t.name);
    if (d === undefined) throw new Error(`unknown type ${t.module}\`${t.name}`);
    const body =
      d.category === "state"
        ? this.record(t.module, t.name, d.fields, from, "x")
        : d.type.kind === "record"
          ? this.record(d.type.module, d.type.name, d.type.fields, from, "x")
          : this.conv(d.type, from, "x");
    this.helpers.set(name, `  ${name} : ${this.typeText(t, from)} -> ${this.typeText(t, other(from))}\n  ${name}(x) == ${body}`);
    this.helperOrder.push(name);
    return name;
  }

  law(claim: string, params: readonly LawParam[], literals: readonly bigint[], body: (at: (p: LawParam, side: Side) => string) => string): LawSpec {
    this.laws += 1;
    const at = (p: LawParam, side: Side): string => (p.side === side ? p.name : this.conv(p.type, p.side, p.name));
    return { id: `law_c${this.laws}`, claim, params, literals, body: body(at) };
  }

  text(module: string, imports: readonly string[], laws: readonly LawSpec[]): string {
    const defs = [
      ...this.helperOrder.map((n) => this.helpers.get(n)!),
      ...laws.map((l) =>
        l.params.length === 0
          ? `  ${l.id} : bool -> bool\n  ${l.id}(unused) == ${l.body}\n  post RESULT`
          : `  ${l.id} : ${l.params.map((p) => this.typeText(p.type, p.side)).join(" * ")} -> bool\n  ${l.id}(${l.params.map((p) => p.name).join(", ")}) == ${l.body}\n  post RESULT`,
      ),
    ];
    return `module ${module}\nimports\n${imports.map((m) => `  from ${m} all`).join(",\n")}\nexports all\ndefinitions\nfunctions\n${defs.join(";\n")};\nend ${module}\n`;
  }
}

function stateRef(m: VdmModule): VdmType | null {
  const s = stateOf(m);
  return s === undefined ? null : { kind: "ref", module: m.name, name: s.name };
}

const hasResult = (d: Callable): boolean => d.result.type.kind !== "void";

function callablePlan(synth: Synth, module: string, o: Callable, n: Callable, om: VdmModule, nm: VdmModule, index: Readonly<Record<Side, Index>>): Plan {
  const transition = `${callKind(o)} ${o.category} -> ${callKind(n)} ${n.category}`;
  const os = paramShapes(o.params), ns = paramShapes(n.params);
  if (os.join("\n") !== ns.join("\n") || shape(o.result.type) !== shape(n.result.type))
    return { kind: "decided", change: "breaking", reason: `${transition}: signature (parameter or result types) changed` };
  if (o.category === "operation" && stateShape(om) !== stateShape(nm))
    return { kind: "decided", change: "breaking", reason: `${transition}: module state shape changed` };
  const blocked = [o, n].flatMap((d) => [
    ...(d.category === "function" && (d.typeParams ?? []).length > 0 ? ["polymorphic function"] : []),
    ...(d.category === "function" && (d.paramGroups ?? []).length > 1 ? ["curried function"] : []),
    ...(d.category === "operation" && d.kind === "explicit" && d.body === "specified" ? ["explicit operation body"] : []),
  ]);
  const types = [...n.params.map((p) => p.type), ...(hasResult(n) ? [n.result.type] : []), ...(n.category === "operation" && stateRef(nm) ? [stateRef(nm)!] : [])];
  if (blocked.length > 0 || !types.every((t) => samplable(t, index.new) && samplable(t, index.old)))
    return { kind: "decided", change: "inconclusive", reason: `${transition}: cannot sample (${blocked.length > 0 ? [...new Set(blocked)].join(", ") : "unsamplable parameter, result, or state type"})` };
  const isOp = o.category === "operation";
  const state = isOp ? stateRef(nm) : null;
  const input = (side: Side): LawParam[] => [
    ...n.params.map((p, i) => ({ name: `p${i + 1}`, label: p.name ?? p.pattern, type: p.type, side })),
    ...(state === null ? [] : [{ name: "s0", label: "state_before", type: state, side }]),
  ];
  const outputs = (side: Side): LawParam[] => [
    ...(hasResult(n) ? [{ name: "r", label: "result", type: n.result.type, side }] : []),
    ...(state === null ? [] : [{ name: "s1", label: "state_after", type: state, side }]),
  ];
  const def = (side: Side): Callable => (side === "old" ? o : n);
  const args = (ps: readonly LawParam[], side: Side, at: (p: LawParam, s: Side) => string): string[] => ps.filter((p) => p.name.startsWith("p")).map((p) => at(p, side));
  const s0 = (ps: readonly LawParam[], side: Side, at: (p: LawParam, s: Side) => string): string[] => ps.filter((p) => p.name === "s0").map((p) => at(p, side));
  const pre = (side: Side, a: readonly string[], st: readonly string[]): string => (def(side).pre === null ? "true" : `${synth.mod(side, module)}\`pre_${n.name}(${[...a, ...st].join(", ")})`);
  const post = (side: Side, a: readonly string[], r: readonly string[], st: readonly string[]): string => {
    const d = def(side);
    if (callKind(d) === "explicit") return `(${r.join("")} = ${apply(side, a)})`;
    return d.post === null ? "true" : `${synth.mod(side, module)}\`post_${n.name}(${[...a, ...r, ...st].join(", ")})`;
  };
  const apply = (side: Side, a: readonly string[]): string => `${synth.mod(side, module)}\`${n.name}(${a.join(", ")})`;
  const callTexts = (d: Callable): string[] => [d.pre, d.post, d.kind === "explicit" ? d.bodyText : null].flatMap((t) => (t === null ? [] : [t]));
  const literals = synth.literals(
    [...callTexts(o), ...synth.moduleValues("old", module), ...types.flatMap((t) => synth.texts(t, "old"))],
    [...callTexts(n), ...synth.moduleValues("new", module), ...types.flatMap((t) => synth.texts(t, "new"))],
  );
  const valid = (ps: readonly LawParam[], at: (p: LawParam, s: Side) => string): string[] =>
    ps.flatMap((p) => [...synth.validity(p.type, "old", at(p, "old"), true), ...synth.validity(p.type, "new", at(p, "new"), true)]);
  const preImplies = (from: Side): LawSpec => {
    const ps = input(from);
    return synth.law(`pre_${from} => pre_${other(from)}`, ps, literals, (at) =>
      `(${conj([...valid(ps, at), pre(from, args(ps, from, at), s0(ps, from, at))])}) => (${pre(other(from), args(ps, other(from), at), s0(ps, other(from), at))})`);
  };
  const postImplies = (from: Side): LawSpec => {
    const to = other(from);
    const toExplicit = callKind(def(to)) === "explicit";
    const ps = [...input(from), ...(toExplicit ? [] : outputs(to))];
    const outs = (side: Side, at: (p: LawParam, s: Side) => string): { r: string[]; st: string[] } => ({
      r: ps.filter((p) => p.name === "r").map((p) => at(p, side)),
      st: [...s0(ps, side, at), ...ps.filter((p) => p.name === "s1").map((p) => at(p, side))],
    });
    return synth.law(`pre_${from} /\\ post_${to} => post_${from}`, ps, literals, (at) => {
      const af = args(ps, from, at), at2 = args(ps, to, at);
      if (toExplicit) {
        const resultType = def(to).result.type;
        const converted = synth.conv(resultType, to, "rv");
        const resultValid = [...synth.validity(resultType, to, "rv", true), ...synth.validity(resultType, from, converted, true)];
        return `(${conj([...valid(ps, at), pre(from, af, s0(ps, from, at)), pre(to, at2, s0(ps, to, at))])}) => (let rv = ${apply(to, at2)} in (${conj(resultValid)}) => (${post(from, af, [converted], [])}))`;
      }
      const ot = outs(to, at), of = outs(from, at);
      return `(${conj([...valid(ps, at), pre(from, af, s0(ps, from, at)), post(to, at2, ot.r, ot.st)])}) => (${post(from, af, of.r, of.st)})`;
    });
  };
  return { kind: "both", transition, refine: [preImplies("old"), postImplies("old")], widen: [preImplies("new"), postImplies("new")] };
}

function invPlan(synth: Synth, module: string, name: string, o: Named, n: Named, transition: string): Plan {
  const t: VdmType = { kind: "ref", module, name };
  const inv = (side: Side, e: string): string => ((side === "old" ? o : n).inv === null ? "true" : `${synth.mod(side, module)}\`inv_${name}(${e})`);
  const clauses = (d: Named): string[] => [d.inv?.expression ?? null, d.category === "state" ? (d.init?.expression ?? null) : null].flatMap((x) => (x === null ? [] : [x]));
  const literals = synth.literals(
    [...clauses(o), ...synth.moduleValues("old", module), ...synth.texts(t, "old")],
    [...clauses(n), ...synth.moduleValues("new", module), ...synth.texts(t, "new")],
  );
  const implies = (from: Side): LawSpec => {
    const p: LawParam = { name: "v", label: "value", type: t, side: from };
    return synth.law(`inv_${from} => inv_${other(from)}`, [p], literals, (at) => {
      const components = [...synth.validity(t, "old", at(p, "old"), false), ...synth.validity(t, "new", at(p, "new"), false)];
      return `(${conj([...components, inv(from, at(p, from))])}) => (${inv(other(from), at(p, other(from)))})`;
    });
  };
  return { kind: "both", transition, refine: [implies("new")], widen: [implies("old")] };
}

function definitionPlan(synth: Synth, module: string, key: string, o: VdmDefinition, n: VdmDefinition, om: VdmModule, nm: VdmModule, index: Readonly<Record<Side, Index>>, initials: Readonly<Record<Side, InitialStates>>): Plan {
  if (o.category !== n.category) return { kind: "decided", change: "breaking", reason: `definition category changed from ${o.category} to ${n.category}` };
  switch (n.category) {
    case "type": {
      if (o.category !== "type") throw new Error("unreachable");
      if (o.type.kind === "token" && n.type.kind !== "token") return { kind: "decided", change: "refinement", reason: "token concretized to structured type" };
      const ov = structVisible(om, key), nv = structVisible(nm, key);
      if (!ov && nv) return { kind: "decided", change: "refinement", reason: "added struct export for type" };
      if (definitionShape(o.type, module, key) !== definitionShape(n.type, module, key)) return { kind: "decided", change: "breaking", reason: "type representation changed" };
      if (ov && !nv) return { kind: "decided", change: "breaking", reason: "removed struct export for type" };
      if (!samplable({ kind: "ref", module, name: key }, index.new)) return { kind: "decided", change: "inconclusive", reason: "type invariant changed, but type is not samplable" };
      return invPlan(synth, module, key, o, n, "type invariant");
    }
    case "state": {
      if (o.category !== "state") throw new Error("unreachable");
      if (stateShape(om) !== stateShape(nm)) return { kind: "decided", change: "breaking", reason: "state fields or types changed" };
      const before = initials.old.get(module), after = initials.new.get(module);
      const initChanged = before !== undefined && after !== undefined ? JSON.stringify(before) !== JSON.stringify(after) : JSON.stringify(o.init) !== JSON.stringify(n.init);
      if (initChanged) return { kind: "decided", change: "breaking", reason: "state initial value changed" };
      if (!samplable({ kind: "ref", module, name: key }, index.new)) return { kind: "decided", change: "inconclusive", reason: "state invariant changed, but state is not samplable" };
      return invPlan(synth, module, key, o, n, "state invariant");
    }
    case "value": {
      if (o.category !== "value") throw new Error("unreachable");
      if (shape(o.type) !== shape(n.type)) return { kind: "decided", change: "breaking", reason: "value type changed" };
      if (!samplable(n.type, index.new)) return { kind: "decided", change: "inconclusive", reason: "value changed, but type is not samplable" };
      return {
        kind: "one",
        transition: "value",
        laws: [synth.law("value_new = value_old", [], [], () => `${synth.conv(n.type, "new", `${module}\`${key}`)} = ${synth.mod("old", module)}\`${key}`)],
      };
    }
    case "function":
    case "operation":
      if (o.category !== "function" && o.category !== "operation") throw new Error("unreachable");
      return callablePlan(synth, module, o, n, om, nm, index);
    default:
      return assertNever(n);
  }
}

const LAW_TIMEOUT_MS = 5_000;

function lawOutcome(answer: ObligationAnswer, spec: LawSpec | undefined): LawOutcome {
  const timedOut: LawOutcome = { kind: "timedOut", seconds: LAW_TIMEOUT_MS / 1000 };
  const held: LawOutcome = { kind: "held", proved: (spec?.params.length ?? 1) === 0 };
  switch (answer.kind) {
    case "refuted":
      return { kind: "refuted", bindings: answer.counterexample };
    case "proved":
      return { kind: "held", proved: true };
    case "exhausted":
      return held;
    case "partial":
      switch (answer.cause.kind) {
        case "budget":
          return held;
        case "time":
          return timedOut;
        case "unevaluable":
          return { kind: "unchecked", reason: answer.cause.message };
        default:
          return assertNever(answer.cause);
      }
    case "notRun":
      switch (answer.reason.kind) {
        case "time":
          return timedOut;
        case "noCandidates": {
          const labels = new Map((spec?.params ?? []).map((p) => [p.name, p.label]));
          return { kind: "unchecked", reason: `QuickCheck generated no bindings for parameter(s) ${answer.reason.names.map((n) => `'${labels.get(n) ?? n}'`).join(", ")}` };
        }
        case "unevaluable":
          return { kind: "unchecked", reason: answer.reason.message };
        case "unsupported":
          return { kind: "unchecked", reason: answer.reason.message ?? "QuickCheck generated no bindings" };
        case "malformed":
          return { kind: "unchecked", reason: answer.reason.errors.map((e) => e.message).join("; ") };
        case "blocked":
          return { kind: "unchecked", reason: `blocked by a model error in ${answer.reason.root}` };
        default:
          return assertNever(answer.reason);
      }
    default:
      return assertNever(answer);
  }
}

function lawOutcomes(obligations: readonly ProofObligation[], laws: readonly LawSpec[]): Map<string, LawOutcome> {
  const out = new Map<string, LawOutcome>();
  const specs = new Map(laws.map((l) => [l.id, l]));
  for (const po of obligations) {
    if (po.kind !== "FUNC_POST_CONDITION") continue;
    const id = po.name.split(";")[0]!.trim();
    out.set(id, lawOutcome(po.answer, specs.get(id)));
  }
  for (const l of laws) if (!out.has(l.id)) out.set(l.id, { kind: "unchecked", reason: "no proof obligation generated" });
  return out;
}

function labelled(l: LawSpec, outcome: LawOutcome): LawOutcome {
  if (outcome.kind !== "refuted") return outcome;
  const labels = new Map(l.params.map((p) => [p.name, p.label]));
  return { kind: "refuted", bindings: Object.fromEntries(Object.entries(outcome.bindings).flatMap(([k, v]) => (labels.has(k) ? [[labels.get(k)!, v]] : []))) };
}

function lawText(r: LawResult): string {
  switch (r.outcome.kind) {
    case "held":
      return r.outcome.proved ? `${r.claim}: proved` : `${r.claim}: no counterexample (sampled)`;
    case "refuted": {
      const bindings = Object.entries(r.outcome.bindings).map(([k, v]) => `${k} = ${v}`).join(", ");
      return `${r.claim}: ${bindings.length > 0 ? `counterexample ${bindings}` : "refuted"}`;
    }
    case "unchecked":
      return `${r.claim}: unsampled (${r.outcome.reason})`;
    case "timedOut":
      return `${r.claim}: timed out after ${r.outcome.seconds}s (inconclusive)`;
    default:
      return assertNever(r.outcome);
  }
}

function decide(plan: Exclude<Plan, { readonly kind: "decided" }>, outcomes: ReadonlyMap<string, LawOutcome>): { readonly change: ChangeKind; readonly reason: string; readonly laws: LawResult[] } {
  const allHeld = (ls: readonly LawSpec[]): boolean => ls.every((l) => outcomes.get(l.id)?.kind === "held");
  const allProved = (ls: readonly LawSpec[]): boolean => ls.every((l) => {
    const o = outcomes.get(l.id);
    return o?.kind === "held" && o.proved;
  });
  const anyRefuted = (ls: readonly LawSpec[]): boolean => ls.some((l) => outcomes.get(l.id)?.kind === "refuted");
  const all = plan.kind === "both" ? [...plan.refine, ...plan.widen] : plan.laws;
  const laws = all.map((l) => ({ claim: l.claim, outcome: labelled(l, outcomes.get(l.id)!) }));
  const details = laws.map(lawText).join("; ");
  const unsampled = laws.some((l) => l.outcome.kind === "unchecked" || l.outcome.kind === "timedOut");
  switch (plan.kind) {
    case "both": {
      const r = allHeld(plan.refine), w = allHeld(plan.widen);
      const rRefuted = anyRefuted(plan.refine), wRefuted = anyRefuted(plan.widen);
      const change: ChangeKind =
        rRefuted && wRefuted
          ? "incomparable"
          : unsampled
            ? "inconclusive"
            : r && w
              ? allProved(plan.refine) && allProved(plan.widen)
                ? "equivalent"
                : "sampled-equivalent"
              : r
                ? "refinement"
                : w
                  ? "weakening"
                  : "incomparable";
      return { change, reason: `${plan.transition}: ${details}`, laws };
    }
    case "one": {
      const change: ChangeKind =
        anyRefuted(plan.laws)
          ? "incomparable"
          : unsampled
            ? "inconclusive"
            : allProved(plan.laws)
              ? "equivalent"
              : "sampled-equivalent";
      return { change, reason: `${plan.transition}: ${details}`, laws };
    }
    default:
      return assertNever(plan);
  }
}

function importerGraph(projects: readonly VdmProject[]): Map<string, Set<string>> {
  const g = new Map<string, Set<string>>();
  for (const p of projects)
    for (const m of p.modules)
      for (const i of m.imports) {
        const s = g.get(i.module) ?? new Set<string>();
        s.add(m.name);
        g.set(i.module, s);
      }
  return g;
}

function affected(module: string, graph: ReadonlyMap<string, ReadonlySet<string>>, uses: readonly BehaviorUse[]): Affected {
  const seen = new Set<string>();
  const queue = [module];
  while (queue.length > 0) {
    for (const m of graph.get(queue.shift()!) ?? []) {
      if (m === module || seen.has(m)) continue;
      seen.add(m);
      queue.push(m);
    }
  }
  const touched = [module, ...seen];
  const mentions = (text: string): boolean => touched.some((m) => new RegExp(`(?<![A-Za-z0-9_])${m}(?![A-Za-z0-9_])`).test(text));
  const references = (u: BehaviorUse): boolean => {
    switch (u.kind) {
      case "resolved":
        return touched.some((m) => u.modules.has(m));
      case "text":
        return mentions(u.text);
      default:
        return assertNever(u);
    }
  };
  return { vdm: [...seen].sort(), behavior: uses.filter(references).map((u) => u.name) };
}

const WITH_AFFECTED: Readonly<Record<ChangeKind, boolean>> = {
  refinement: false,
  weakening: true,
  equivalent: false,
  "sampled-equivalent": false,
  incomparable: true,
  breaking: true,
  inconclusive: true,
  "precisification-resolved": false,
  "precisification-added": false,
  added: false,
  removed: true,
};

export async function classifyChanges(before: DesignSide, after: DesignSide): Promise<ChangesResult> {
  const oldFiles = vdmFiles(before.root), newFiles = vdmFiles(after.root);
  const [oc, nc] = await Promise.all([compileVdm(oldFiles, () => global), compileVdm(newFiles, () => global)]);
  if (oc.kind === "failed" || nc.kind === "failed")
    return { kind: "compile-error", diagnostics: [...(oc.kind === "failed" ? relabel(before, oc.diagnostics) : []), ...(nc.kind === "failed" ? relabel(after, nc.diagnostics) : [])] };
  const oldProject = oc.project, newProject = nc.project;
  const [oldAdmission, newAdmission] = await Promise.all([admit(oldFiles, oldProject, [], () => global), admit(newFiles, newProject, [], () => global)]);
  const initials: Readonly<Record<Side, InitialStates>> = { old: oldAdmission.initials, new: newAdmission.initials };
  const index: Readonly<Record<Side, Index>> = {
    old: new Map(oldProject.modules.map((m) => [m.name, m])),
    new: new Map(newProject.modules.map((m) => [m.name, m])),
  };
  const taken = new Set([...index.old.keys(), ...index.new.keys()]);
  let suffix = "__old";
  while ([...index.old.keys()].some((m) => taken.has(`${m}${suffix}`))) suffix += "_";
  let lawModule = "ssot_changes";
  while (taken.has(lawModule) || [...index.old.keys()].some((m) => `${m}${suffix}` === lawModule)) lawModule += "_";
  const oldName = (m: string): string => `${m}${suffix}`;
  const synth = new Synth(index, oldName);
  const graph = importerGraph([oldProject, newProject]);

  const entries: (ChangeEntry | Pending)[] = [];
  for (const module of [...new Set([...index.old.keys(), ...index.new.keys()])].sort()) {
    const om = index.old.get(module), nm = index.new.get(module);
    if (om === undefined) {
      entries.push({ kind: "added", subject: { kind: "module", module }, reason: "added module", laws: [], affected: null });
      continue;
    }
    if (nm === undefined) {
      entries.push({ kind: "removed", subject: { kind: "module", module }, reason: "removed module", laws: [], affected: null });
      continue;
    }
    const od = keyed(om), nd = keyed(nm);
    const oldLines = sourceLines(om.file), newLines = sourceLines(nm.file);
    for (const [key, n] of nd) {
      const subject = { kind: "definition", module, name: key, category: n.category } as const;
      const o = od.get(key);
      if (o === undefined) {
        entries.push({ kind: "added", subject, reason: `added ${n.category}`, laws: [], affected: null });
        continue;
      }
      const relations = relationChange(relationTexts(oldLines, o), relationTexts(newLines, n));
      if (canonical(o, om, initials.old) === canonical(n, nm, initials.new)) {
        if (relations !== null) entries.push({ kind: "equivalent", subject, reason: relations, laws: [], affected: null });
        continue;
      }
      entries.push({ subject, plan: definitionPlan(synth, module, key, o, n, om, nm, index, initials), relations });
    }
    for (const [key, o] of od) {
      if (nd.has(key)) continue;
      entries.push({ kind: "removed", subject: { kind: "definition", module, name: key, category: o.category }, reason: `removed ${o.category}`, laws: [], affected: null });
    }
  }

  const laws = entries.flatMap((e) => ("plan" in e ? (e.plan.kind === "both" ? [...e.plan.refine, ...e.plan.widen] : e.plan.kind === "one" ? e.plan.laws : []) : []));
  let outcomes = new Map<string, LawOutcome>();
  if (laws.length > 0) {
    const synthesized = await withTempDir<{ readonly kind: "ok"; readonly obligations: readonly ProofObligation[] } | { readonly kind: "failed"; readonly diagnostics: readonly Diagnostic[] }>("/tmp/ssot-changes-laws-", async (dir) => {
      const rename = new Map([...index.old.keys()].map((m) => [m, oldName(m)]));
      const shown = new Map<string, string>();
      const write = (sub: string, file: string, label: string, text: string): string => {
        const path = join(dir, sub, basename(file));
        mkdirSync(dirname(path), { recursive: true });
        replaceFile(path, text);
        shown.set(path, label);
        return path;
      };
      const files = [
        ...oldFiles.map((f) => write("old", f, before.label(f), renameVdmModules(exportAllVdm(stripVdmComments(readFileSync(f, "utf8"))), rename))),
        ...newFiles.map((f) => write("new", f, after.label(f), exportAllVdm(stripVdmComments(readFileSync(f, "utf8"))))),
        write("laws", `${lawModule}.vdmsl`, "synthesized comparison module", synth.text(lawModule, [...index.new.keys(), ...[...index.old.keys()].map(oldName)], laws)),
      ];
      const compiled = await compileVdm(files, () => global);
      if (compiled.kind === "failed") return { kind: "discard", value: { kind: "failed", diagnostics: relabel({ root: dir, label: (p) => shown.get(p) ?? p }, compiled.diagnostics) } };
      const { ready } = await admit(files, compiled.project, [], () => global);
      const samples = join(dir, "samples.tsv");
      replaceFile(samples, synth.samples(laws));
      if (laws.length >= 2) {
        const batchA: string[] = [];
        const batchB: string[] = [];
        for (const e of entries) {
          if (!("plan" in e)) continue;
          if (e.plan.kind === "both") {
            batchA.push(...e.plan.refine.map((l) => l.id));
            batchB.push(...e.plan.widen.map((l) => l.id));
          } else if (e.plan.kind === "one") {
            for (const l of e.plan.laws) (batchA.length <= batchB.length ? batchA : batchB).push(l.id);
          }
        }
        const [a, b] = await Promise.all([
          batchA.length > 0 ? checkObligations(ready, new Set([lawModule]), { invariants: "assumed", samples, timeoutMs: LAW_TIMEOUT_MS, laws: batchA }) : Promise.resolve({ kind: "ok" as const, obligations: [] as readonly ProofObligation[] }),
          batchB.length > 0 ? checkObligations(ready, new Set([lawModule]), { invariants: "assumed", samples, timeoutMs: LAW_TIMEOUT_MS, laws: batchB }) : Promise.resolve({ kind: "ok" as const, obligations: [] as readonly ProofObligation[] }),
        ]);
        if (a.kind === "failed") return { kind: "discard", value: { kind: "failed", diagnostics: [a.diagnostic] } };
        if (b.kind === "failed") return { kind: "discard", value: { kind: "failed", diagnostics: [b.diagnostic] } };
        return { kind: "discard", value: { kind: "ok", obligations: [...a.obligations, ...b.obligations] } };
      }
      const po = await checkObligations(ready, new Set([lawModule]), { invariants: "assumed", samples, timeoutMs: LAW_TIMEOUT_MS });
      return { kind: "discard", value: po.kind === "ok" ? { kind: "ok", obligations: po.obligations } : { kind: "failed", diagnostics: [po.diagnostic] } };
    });
    if (synthesized.kind === "failed") return { kind: "synthesis-error", diagnostics: synthesized.diagnostics };
    outcomes = lawOutcomes(synthesized.obligations, laws);
  }

  const decided = entries.map((e): ChangeEntry => {
    if (!("plan" in e)) return e;
    const withRelations = (reason: string): string => (e.relations === null ? reason : `${reason}; ${e.relations}`);
    if (e.plan.kind === "decided") return { kind: e.plan.change, subject: e.subject, reason: withRelations(e.plan.reason), laws: [], affected: null };
    const d = decide(e.plan, outcomes);
    return { kind: d.change, subject: e.subject, reason: withRelations(d.reason), laws: d.laws, affected: null };
  });
  const uses = decided.some((e) => WITH_AFFECTED[e.kind]) ? await behaviorUses(after.root, newProject, initials.new) : [];
  return {
    kind: "ok",
    entries: decided.map((e): ChangeEntry => (WITH_AFFECTED[e.kind] && e.subject.kind !== "precisification" ? { ...e, affected: affected(e.subject.module, graph, uses) } : e)),
  };
}

function subjectText(s: ChangeSubject): string {
  switch (s.kind) {
    case "precisification":
      return `precisification ${s.precisification}`;
    case "module":
      return `module ${s.module}`;
    case "definition":
      return `${s.category} ${s.module}\`${s.name}`;
    default:
      return assertNever(s);
  }
}

export function formatChange(e: ChangeEntry): string {
  const a = e.affected === null
    ? ""
    : `; affected: ${e.affected.vdm.length === 0 && e.affected.behavior.length === 0 ? "none" : [
        ...(e.affected.vdm.length > 0 ? [`VDM ${e.affected.vdm.join(", ")}`] : []),
        ...(e.affected.behavior.length > 0 ? [`behavior ${e.affected.behavior.join(", ")}`] : []),
      ].join("; ")}`;
  return `${e.precisification === undefined ? "" : `precisification ${e.precisification}: `}${e.kind} ${subjectText(e.subject)}: ${e.reason}${a}`;
}

export interface ChangesOptions {
  readonly design: string;
  readonly base: string;
  readonly json: boolean;
  readonly precisification: string | null;
}

export type ChangesParse = { readonly kind: "ok"; readonly options: ChangesOptions } | { readonly kind: "usage"; readonly message: string | null };

export function parseChangesArgs(args: readonly string[], precisification: string | null): ChangesParse {
  const [design, ...rest] = args;
  if (design === undefined || design.startsWith("--")) return { kind: "usage", message: null };
  let base: string | null = null, json = false;
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i]!;
    switch (flag) {
      case "--json":
        json = true;
        break;
      case "--base": {
        const value = rest[++i];
        if (value === undefined || value.startsWith("--")) return { kind: "usage", message: `${flag} requires a value` };
        base = value;
        break;
      }
      default:
        return { kind: "usage", message: `changes does not recognize option ${flag}` };
    }
  }
  if (base === null) return { kind: "usage", message: "changes requires --base <rev>" };
  return { kind: "ok", options: { design: resolve(design), base, json, precisification } };
}

type Located =
  | { readonly kind: "ok"; readonly repository: Repository }
  | { readonly kind: "refused"; readonly message: string }
  | { readonly kind: "usage"; readonly message: string };

function locate(design: string, rev: string): Located {
  const located = locateDesign(design);
  if (located.kind === "refused") return { kind: "refused", message: located.message };
  if (resolveCommit(located.repository, rev) === null) return { kind: "usage", message: `commit not found: ${rev}` };
  return { kind: "ok", repository: located.repository };
}

function restoreFrom(roots: readonly string[], design: string): (file: string) => string {
  return (file) => {
    for (const root of roots) if (file === root || file.startsWith(`${root}/`)) return join(design, relative(root, file));
    return file;
  };
}

type PrecisificationPlan =
  | { readonly kind: "plain" }
  | { readonly kind: "precisifications"; readonly precisifications: readonly string[]; readonly level: readonly ChangeEntry[] }
  | { readonly kind: "usage"; readonly message: string };

function precisificationLevel(precisification: string, before: DesignFiles, after: DesignFiles): ChangeEntry[] {
  const was = before.readings.includes(precisification), is = after.readings.includes(precisification);
  if (was && !is) return [{ kind: "precisification-resolved", subject: { kind: "precisification", precisification }, reason: `removed precisification ${precisification}`, laws: [], affected: null }];
  if (!was && is) return [{ kind: "precisification-added", subject: { kind: "precisification", precisification }, reason: `added precisification ${precisification}`, laws: [], affected: null }];
  return [];
}

function precisificationPlan(before: DesignFiles, after: DesignFiles, requested: string | null): PrecisificationPlan {
  const all = [...new Set([...before.readings, ...after.readings])].sort();
  if (all.length === 0)
    return requested === null ? { kind: "plain" } : { kind: "usage", message: `--precisification ${requested}: neither side has any precisifications (no <base>@<precisification><ext> files)` };
  if (requested !== null && !all.includes(requested)) return { kind: "usage", message: `--precisification ${requested}: unknown precisification; available: ${all.join(", ")}` };
  const precisifications = requested === null ? all : [requested];
  return { kind: "precisifications", precisifications, level: precisifications.flatMap((p) => precisificationLevel(p, before, after)) };
}

interface Comparison {
  readonly precisification: string | null;
  readonly before: DesignSide;
  readonly after: DesignSide;
}

function viewSide(view: ReadingView, label: (source: string) => string): DesignSide {
  return { root: view.root, label: (f) => label(view.restoreText(f)) };
}

interface Failure {
  readonly kind: "compile-error" | "synthesis-error";
  readonly precisification: string | null;
  readonly message: string;
  readonly diagnostics: readonly Diagnostic[];
}

type Compared = { readonly kind: "ok"; readonly entries: readonly ChangeEntry[] } | { readonly kind: "failed"; readonly failure: Failure };

function failureMessage(o: ChangesOptions, kind: Failure["kind"], precisification: string | null): string {
  const where = precisification === null ? "" : ` under precisification ${precisification}`;
  switch (kind) {
    case "compile-error":
      return `cannot compare${where}: VDM compilation failed for ${o.base} or working tree`;
    case "synthesis-error":
      return `cannot compare${where}: synthesized comparison module failed VDMJ compilation`;
    default:
      return assertNever(kind);
  }
}

async function compareAll(o: ChangesOptions, comparisons: readonly Comparison[]): Promise<Compared> {
  const entries: ChangeEntry[] = [];
  for (const c of comparisons) {
    const r = await classifyChanges(c.before, c.after);
    switch (r.kind) {
      case "compile-error":
      case "synthesis-error":
        return { kind: "failed", failure: { kind: r.kind, precisification: c.precisification, message: failureMessage(o, r.kind, c.precisification), diagnostics: r.diagnostics } };
      case "ok":
        entries.push(...(c.precisification === null ? r.entries : r.entries.map((e) => ({ ...e, precisification: c.precisification! }))));
        break;
      default:
        return assertNever(r);
    }
  }
  return { kind: "ok", entries };
}

function printFailure(o: ChangesOptions, f: Failure): void {
  if (o.json) {
    console.log(JSON.stringify(f, null, 2));
    return;
  }
  for (const d of f.diagnostics) console.log(format(d));
  console.log(`\n${f.message}`);
}

type CommandErrorKind = "usage-error" | "refused" | "runtime-error";

function printError(o: ChangesOptions, kind: CommandErrorKind, message: string): void {
  if (o.json) {
    console.log(JSON.stringify({ kind, message }, null, 2));
    return;
  }
  const prefix: Readonly<Record<CommandErrorKind, string>> = {
    "usage-error": "usage error",
    refused: "refused",
    "runtime-error": "runtime error",
  };
  console.log(`${prefix[kind]}: ${message}`);
}

export async function runChangesCommand(o: ChangesOptions): Promise<number> {
  try {
    return await withTempDir("/tmp/ssot-changes-", async (dir) => {
      const base = join(dir, "base"), work = join(dir, "work");
      const located = locate(o.design, o.base);
      if (located.kind === "refused") {
        printError(o, "refused", located.message);
        return { kind: "discard", value: 2 };
      }
      if (located.kind === "usage") {
        printError(o, "usage-error", located.message);
        return { kind: "discard", value: 2 };
      }
      const extracted = extractRevision(located.repository, o.base, base) ?? extractWorktree(located.repository, work);
      if (extracted !== null) {
        printError(o, "usage-error", extracted);
        return { kind: "discard", value: 2 };
      }
      mkdirSync(work, { recursive: true });
      const before = scanDesign(base), after = scanDesign(work);
      const newLabel = restoreFrom([work, after.root], o.design);
      const plan = precisificationPlan(before, after, o.precisification);
      const oldLabel = (f: string): string => `${o.base}:${relative(before.root, f)}`;
      let level: readonly ChangeEntry[] = [];
      let comparisons: Comparison[];
      switch (plan.kind) {
        case "usage":
          printError(o, "usage-error", plan.message);
          return { kind: "discard", value: 2 };
        case "plain":
          comparisons = [{ precisification: null, before: { root: base, label: (f) => `${o.base}:${relative(base, f)}` }, after: { root: work, label: newLabel } }];
          break;
        case "precisifications":
          level = plan.level;
          comparisons = plan.precisifications.map((precisification) => ({
            precisification,
            before: viewSide(materialize(before, precisification, join(dir, "old", precisification)), oldLabel),
            after: viewSide(materialize(after, precisification, join(dir, "new", precisification)), newLabel),
          }));
          break;
        default:
          return assertNever(plan);
      }
      const compared = await compareAll(o, comparisons);
      if (compared.kind === "failed") {
        printFailure(o, compared.failure);
        return { kind: "discard", value: 1 };
      }
      const entries = [...level, ...compared.entries];
      if (o.json) console.log(JSON.stringify(entries, null, 2));
      else if (entries.length === 0) console.log(`no VDM definition changes since ${o.base}`);
      else for (const e of entries) console.log(formatChange(e));
      return { kind: "discard", value: 0 };
    });
  } catch (error: unknown) {
    printError(o, "runtime-error", error instanceof Error ? error.message : String(error));
    return 1;
  }
}
