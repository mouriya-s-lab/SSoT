import { type VdmBind, type VdmDefinition, type VdmExpr, type VdmModule, type VdmPattern, type VdmProject, type VdmSingleBind, type VdmType, vdmPosition } from "../compile/vdm";
import { type Position, assertNever } from "../diag";
import { opaqueEncoding } from "../opaque";
import { variantTag } from "./contract";
import { isQuintValueNameTaken } from "./quint-names";

type Fn = Extract<VdmDefinition, { category: "function" }>;
type Value = Extract<VdmDefinition, { category: "value" }>;
type TypeDef = Extract<VdmDefinition, { category: "type" }>;

export interface TypeRef {
  readonly module: string;
  readonly name: string;
}

export interface PureDefinition {
  readonly key: string;
  readonly what: "function" | "value";
  readonly module: string;
  readonly name: string;
  readonly at: Position;
  readonly text: string;
  readonly typeRefs: readonly TypeRef[];
  readonly modules: readonly string[];
  readonly calls: readonly string[];
}

export interface PureFailure {
  readonly module: string;
  readonly name: string;
  readonly at: Position;
  readonly what: "function" | "value";
  readonly reason: string;
}

export interface PurePlan {
  readonly definitions: readonly PureDefinition[];
  readonly failures: readonly PureFailure[];
}

type Entry =
  | { readonly kind: "translated"; readonly definition: PureDefinition }
  | { readonly kind: "failed"; readonly what: "function" | "value"; readonly module: string; readonly name: string; readonly at: Position; readonly reason: string }
  | { readonly kind: "unspecified" }
  | { readonly kind: "implicit" }
  | { readonly kind: "absent"; readonly reason: string };

interface NamedUnion {
  readonly module: string;
  readonly name: string;
  readonly members: readonly VdmType[];
}

interface Tabulation {
  readonly table: string;
  readonly measureIndex: number;
  readonly params: readonly string[];
  readonly names: readonly string[];
}

type Lift = (text: string) => string;

class Unsupported extends Error {}
class SelfCall extends Error {}

const IDENT = /^[A-Za-z][A-Za-z0-9_]*$/;
const SIMPLE = /^(?:[A-Za-z_][A-Za-z0-9_]*(?:::[A-Za-z_][A-Za-z0-9_]*)?|\d+)$/;

const keyOf = (module: string, name: string): string => `${module}\`${name}`;
const atom = (text: string): string => (SIMPLE.test(text) ? text : `(${text})`);
const bare = (text: string): string => {
  if (!text.startsWith("(") || !text.endsWith(")")) return text;
  let depth = 0;
  for (let i = 0; i < text.length - 1; i++) {
    const c = text[i];
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    else if (c === "," && depth === 1) return text;
    if (depth === 0) return text;
  }
  return text.slice(1, -1);
};
const valBlock = (bindings: readonly (readonly [string, string])[], body: string): string =>
  bindings.length === 0 ? body : `{ ${[...bindings.map(([name, value]) => `val ${name} = ${bare(value)}`), body].join("; ")} }`;
type Shape = "set" | "map" | "seq";

function shapeOf(t: VdmType): Shape | null {
  switch (t.kind) {
    case "set":
    case "set1":
      return "set";
    case "map":
    case "inmap":
      return "map";
    case "seq":
    case "seq1":
      return "seq";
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
    case "parameter":
    case "quote":
    case "ref":
    case "record":
    case "optional":
    case "product":
    case "union":
    case "function":
    case "operation":
      return null;
    default:
      return assertNever(t);
  }
}

const numeric = (t: VdmType | null): boolean => t !== null && (t.kind === "nat" || t.kind === "nat1" || t.kind === "int");

function isExported(m: VdmModule, kind: "function" | "value", name: string): boolean {
  return m.exports.some((e) => e.kind === "all" || (e.kind === kind && e.name === name));
}

function patternText(p: VdmPattern): string {
  switch (p.kind) {
    case "identifier":
      return p.name;
    case "ignore":
      return "-";
    case "record":
      return `mk_${p.type?.kind === "ref" ? p.type.name : "?"}(${p.fields.map(patternText).join(", ")})`;
    case "tuple":
      return `mk_(${p.items.map(patternText).join(", ")})`;
    case "quote":
      return `<${p.value}>`;
    case "int":
      return p.value;
    case "bool":
      return String(p.value);
    case "unsupported":
      return p.text;
    default:
      return assertNever(p);
  }
}

class Env {
  private readonly byName: ReadonlyMap<string, VdmModule>;
  private readonly checked = new Map<string, string | null>();
  private readonly taken = new Map<string, ReadonlySet<string>>();
  constructor(readonly project: VdmProject, readonly generatable: (module: string) => boolean) {
    this.byName = new Map(project.modules.map((m) => [m.name, m]));
  }

  module(name: string): VdmModule | undefined {
    return this.byName.get(name);
  }

  typeDef(module: string, name: string): TypeDef | undefined {
    return this.byName.get(module)?.definitions.find((d): d is TypeDef => d.category === "type" && d.name === name);
  }

  fn(module: string, name: string): Fn | undefined {
    return this.byName.get(module)?.definitions.find((d): d is Fn => d.category === "function" && d.name === name);
  }

  value(module: string, name: string): Value | undefined {
    return this.byName.get(module)?.definitions.find((d): d is Value => d.category === "value" && d.names.includes(name));
  }

  namesOf(module: string): ReadonlySet<string> {
    const cached = this.taken.get(module);
    if (cached) return cached;
    const names = new Set<string>();
    for (const d of this.byName.get(module)?.definitions ?? []) {
      if (d.category === "function" && d.name) names.add(d.name);
      if (d.category === "value") for (const n of d.names) names.add(n);
    }
    this.taken.set(module, names);
    return names;
  }

  checkNamed(module: string, name: string, visiting: Set<string> = new Set()): void {
    const key = keyOf(module, name);
    const cached = this.checked.get(key);
    if (cached === null) return;
    if (cached !== undefined) throw new Unsupported(cached);
    try {
      if (!this.generatable(module)) throw new Unsupported(`类型 ${key} 所在的模块不生成到 Quint`);
      if (!/^[A-Z]/.test(name)) throw new Unsupported(`类型名 ${key} 不以大写字母开头，Quint 不接受`);
      if (visiting.has(key)) throw new Unsupported(`类型 ${key} 是递归类型`);
      const def = this.typeDef(module, name);
      if (!def) throw new Unsupported(`找不到类型 ${key}`);
      if (opaqueEncoding(this.project, module, name)?.kind === "constructor")
        throw new Unsupported(`不透明类型 ${key} 在 Quint 里按构造入口的入参编码，与 VDM 里的结构不同`);
      visiting.add(key);
      try {
        this.checkShape(def.type, visiting, true);
      } finally {
        visiting.delete(key);
      }
      this.checked.set(key, null);
    } catch (e) {
      if (e instanceof Unsupported && visiting.size === 0) this.checked.set(key, e.message);
      throw e;
    }
  }

  checkShape(t: VdmType, visiting: Set<string>, top: boolean): void {
    switch (t.kind) {
      case "bool":
      case "nat":
      case "nat1":
      case "int":
      case "token":
        return;
      case "ref":
        return this.checkNamed(t.module, t.name, visiting);
      case "record":
        for (const f of t.fields) this.checkShape(f.type, visiting, false);
        return;
      case "seq":
      case "seq1":
        if (t.element.kind !== "char") this.checkShape(t.element, visiting, false);
        return;
      case "set":
      case "set1":
        return this.checkShape(t.element, visiting, false);
      case "map":
      case "inmap":
        this.checkShape(t.from, visiting, false);
        return this.checkShape(t.to, visiting, false);
      case "product":
        for (const x of t.types) this.checkShape(x, visiting, false);
        return;
      case "quote":
        if (!top) throw new Unsupported("匿名引号类型");
        return;
      case "union":
        if (!top) throw new Unsupported("匿名并类型");
        for (const m of t.types) {
          switch (m.kind) {
            case "quote":
            case "nat":
            case "nat1":
            case "int":
            case "bool":
            case "token":
              break;
            case "ref":
              this.checkNamed(m.module, m.name, visiting);
              break;
            default:
              throw new Unsupported(`并类型的成员 ${m.kind}`);
          }
        }
        return;
      case "optional":
        return this.checkShape(t.type, visiting, false);
      case "rat":
      case "real":
      case "char":
      case "function":
      case "operation":
      case "parameter":
      case "void":
      case "unknown":
        throw new Unsupported(`类型 ${t.kind}`);
      default:
        return assertNever(t);
    }
  }
}

class Translator {
  readonly typeRefs = new Map<string, TypeRef>();
  readonly modules = new Set<string>();
  readonly calls = new Set<string>();
  private readonly used = new Set<string>();
  private counter = 0;
  private tabulation: Tabulation | null = null;
  private demanding = false;

  constructor(private readonly env: Env, readonly module: string, private readonly selfKey: string) {}

  tabulate(t: Tabulation): void {
    this.tabulation = t;
  }

  bind(name: string): string {
    if (!IDENT.test(name)) throw new Unsupported(`标识符 ${name} 不能作为 Quint 名字`);
    const taken = this.env.namesOf(this.module);
    let q = name;
    for (let i = 1; isQuintValueNameTaken(q) || this.used.has(q) || taken.has(q); i++) q = `${name}_${i}`;
    this.used.add(q);
    return q;
  }

  fresh(base: string): string {
    let q = `${base}${++this.counter}`;
    while (this.used.has(q) || this.env.namesOf(this.module).has(q)) q = `${base}${++this.counter}`;
    this.used.add(q);
    return q;
  }

  qualify(module: string, name: string): string {
    if (module === this.module) return name;
    this.modules.add(module);
    return `${module}::${name}`;
  }

  typeRef(module: string, name: string): string {
    this.env.checkNamed(module, name);
    this.typeRefs.set(keyOf(module, name), { module, name });
    return module === this.module ? name : `${module}::${name}`;
  }

  validate(t: VdmType | null): void {
    if (t === null) return;
    switch (t.kind) {
      case "ref":
        return this.env.checkNamed(t.module, t.name);
      case "record":
        return this.env.checkNamed(t.module, t.name);
      case "seq":
      case "seq1":
      case "set":
      case "set1":
        return this.validate(t.element);
      case "map":
      case "inmap":
        this.validate(t.from);
        return this.validate(t.to);
      case "product":
      case "union":
        for (const x of t.types) this.validate(x);
        return;
      case "optional":
        return this.validate(t.type);
      case "rat":
      case "real":
        throw new Unsupported(`类型 ${t.kind}`);
      case "bool":
      case "nat":
      case "nat1":
      case "int":
      case "token":
      case "quote":
      case "char":
      case "function":
      case "operation":
      case "parameter":
      case "void":
      case "unknown":
        return;
      default:
        return assertNever(t);
    }
  }

  typeText(t: VdmType | null): string {
    if (t === null) throw new Unsupported("类型未知");
    switch (t.kind) {
      case "bool":
        return "bool";
      case "nat":
      case "nat1":
      case "int":
        return "int";
      case "token":
        return "str";
      case "ref":
      case "record":
        return this.typeRef(t.module, t.name);
      case "seq":
      case "seq1":
        return t.element.kind === "char" ? "str" : `List[${this.typeText(t.element)}]`;
      case "set":
      case "set1":
        return `Set[${this.typeText(t.element)}]`;
      case "map":
      case "inmap":
        return `${this.typeText(t.from)} -> ${this.typeText(t.to)}`;
      case "product":
        return `(${t.types.map((x) => this.typeText(x)).join(", ")})`;
      case "quote":
      case "union":
        throw new Unsupported("匿名并类型或引号类型（没有命名的并类型）");
      case "optional":
        return `${this.qualify("Vdm", "Opt")}[${this.typeText(t.type)}]`;
      case "rat":
      case "real":
      case "char":
      case "function":
      case "operation":
      case "parameter":
      case "void":
      case "unknown":
        throw new Unsupported(`类型 ${t.kind}`);
      default:
        return assertNever(t);
    }
  }

  deref(t: VdmType | null): VdmType | null {
    let cur = t;
    const seen = new Set<string>();
    while (cur !== null && cur.kind === "ref") {
      const key = keyOf(cur.module, cur.name);
      if (seen.has(key)) return null;
      seen.add(key);
      const def = this.env.typeDef(cur.module, cur.name);
      if (!def) return null;
      cur = def.type;
    }
    return cur;
  }

  peerType(expected: VdmType | null, peer: VdmType | null, shape: Shape): VdmType | null {
    const want = this.stripOpt(expected);
    const d = this.deref(want);
    return d !== null && shapeOf(d) === shape ? want : this.stripOpt(peer) ?? want;
  }

  stripOpt(t: VdmType | null): VdmType | null {
    const d = this.deref(t);
    return d !== null && d.kind === "optional" ? d.type : t;
  }

  operand(x: VdmExpr, locals: ReadonlyMap<string, string>, expected: VdmType | null = null): string {
    const d = this.deref(x.type);
    return this.expr(x, expected ?? (d !== null && d.kind === "optional" ? d.type : null), locals, true);
  }

  isString(t: VdmType | null): boolean {
    const d = this.deref(t);
    return d !== null && (d.kind === "seq" || d.kind === "seq1") && d.element.kind === "char";
  }

  isSequence(t: VdmType | null): boolean {
    const d = this.deref(this.stripOpt(t));
    return d !== null && (d.kind === "seq" || d.kind === "seq1");
  }

  element(t: VdmType | null): VdmType | null {
    const d = this.deref(t);
    return d !== null && (d.kind === "set" || d.kind === "set1" || d.kind === "seq" || d.kind === "seq1") ? d.element : null;
  }

  mapTypes(t: VdmType | null): { readonly from: VdmType; readonly to: VdmType } | null {
    const d = this.deref(t);
    return d !== null && (d.kind === "map" || d.kind === "inmap") ? { from: d.from, to: d.to } : null;
  }

  record(t: VdmType | null): Extract<VdmType, { kind: "record" }> | null {
    const d = this.deref(t);
    return d !== null && d.kind === "record" ? d : null;
  }

  namedUnion(t: VdmType | null): NamedUnion | null {
    let cur = t;
    const seen = new Set<string>();
    while (cur !== null && cur.kind === "ref") {
      const key = keyOf(cur.module, cur.name);
      if (seen.has(key)) return null;
      seen.add(key);
      const def = this.env.typeDef(cur.module, cur.name);
      if (!def) return null;
      if (def.type.kind === "union") return { module: cur.module, name: cur.name, members: def.type.types };
      if (def.type.kind === "quote") return { module: cur.module, name: cur.name, members: [def.type] };
      cur = def.type;
    }
    return null;
  }

  tag(u: NamedUnion, member: VdmType): string {
    this.typeRef(u.module, u.name);
    return this.qualify(u.module, variantTag(u.name, member));
  }

  quoteLeaves(t: VdmType, path: ReadonlySet<string>): readonly string[] {
    switch (t.kind) {
      case "quote":
        return [t.value];
      case "ref": {
        const key = keyOf(t.module, t.name);
        const def = path.has(key) ? undefined : this.env.typeDef(t.module, t.name);
        return def === undefined ? [] : this.quoteLeaves(def.type, new Set([...path, key]));
      }
      case "union":
        return t.types.flatMap((m) => this.quoteLeaves(m, path));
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
      case "parameter":
      case "record":
      case "seq":
      case "seq1":
      case "set":
      case "set1":
      case "map":
      case "inmap":
      case "optional":
      case "product":
      case "function":
      case "operation":
        return [];
      default:
        return assertNever(t);
    }
  }

  requireSingleEncoding(u: NamedUnion): void {
    const leaves = this.quoteLeaves({ kind: "ref", module: u.module, name: u.name }, new Set());
    const overlapping = [...new Set(leaves.filter((q, i) => leaves.indexOf(q) !== i))];
    if (overlapping.length > 0) throw new Unsupported(`并类型 ${keyOf(u.module, u.name)} 展开后引号 ${overlapping.map((q) => `<${q}>`).join("、")} 出现在多个成员里，同一个值有两种编码`);
  }

  injectQuote(value: string, u: NamedUnion, seen: Set<string>): string {
    this.requireSingleEncoding(u);
    for (const m of u.members) if (m.kind === "quote" && m.value === value) return this.tag(u, m);
    seen.add(keyOf(u.module, u.name));
    for (const m of u.members) {
      if (m.kind !== "ref") continue;
      const inner = this.namedUnion(m);
      if (!inner || seen.has(keyOf(inner.module, inner.name))) continue;
      try {
        return `${this.tag(u, m)}(${this.injectQuote(value, inner, seen)})`;
      } catch (e) {
        if (!(e instanceof Unsupported)) throw e;
      }
    }
    throw new Unsupported(`引号值 <${value}> 不是并类型 ${keyOf(u.module, u.name)} 的成员`);
  }

  memberFor(u: NamedUnion, actual: VdmType): VdmType | null {
    switch (actual.kind) {
      case "ref":
        return u.members.find((m) => m.kind === "ref" && m.module === actual.module && m.name === actual.name) ?? null;
      case "bool":
      case "token":
        return u.members.find((m) => m.kind === actual.kind) ?? null;
      case "nat":
      case "nat1":
      case "int":
        return u.members.find((m) => m.kind === actual.kind) ?? u.members.find((m) => numeric(m)) ?? null;
      default:
        return null;
    }
  }

  lifter(actual: VdmType | null, expected: VdmType | null): Lift | null {
    if (expected === null || actual === null || JSON.stringify(actual) === JSON.stringify(expected)) return null;
    const want = this.deref(expected);
    const have = this.deref(actual);
    if (want?.kind === "optional") {
      if (have?.kind === "optional") {
        const inner = this.lifter(have.type, want.type);
        if (inner === null) return null;
        return (text) => {
          const v = this.fresh("o");
          return `(match ${text} { | Some(${v}) => ${this.qualify("Vdm", "Some")}(${inner(v)}) | Nil => ${this.qualify("Vdm", "Nil")} })`;
        };
      }
      const inner = this.lifter(actual, want.type);
      return (text) => `${this.qualify("Vdm", "Some")}(${inner === null ? text : inner(text)})`;
    }
    if (have?.kind === "optional" && this.demanding) {
      const inner = this.lifter(have.type, expected);
      return (text) => {
        const v = this.fresh("o");
        this.modules.add("Vdm");
        return `(match ${text} { | Some(${v}) => ${inner === null ? v : inner(v)} | Nil => List()[0] })`;
      };
    }
    const u = this.namedUnion(expected);
    if (u !== null) {
      const own = this.namedUnion(actual);
      if (own !== null && own.module === u.module && own.name === u.name) return null;
      this.requireSingleEncoding(u);
      const member = this.memberFor(u, actual);
      if (member === null) throw new Unsupported(`无法把类型为 ${actual.kind === "ref" ? keyOf(actual.module, actual.name) : actual.kind} 的值放进并类型 ${keyOf(u.module, u.name)}`);
      const tag = this.tag(u, member);
      return (text) => `${tag}(${text})`;
    }
    if (want === null || have === null) return null;
    switch (want.kind) {
      case "set":
      case "set1": {
        if (have.kind !== "set" && have.kind !== "set1") return null;
        const element = this.lifter(have.element, want.element);
        if (element === null) return null;
        return (text) => {
          const v = this.fresh("e");
          return `${atom(text)}.map(${v} => ${element(v)})`;
        };
      }
      case "seq":
      case "seq1": {
        if ((have.kind !== "seq" && have.kind !== "seq1") || this.isString(want) || this.isString(have)) return null;
        const element = this.lifter(have.element, want.element);
        if (element === null) return null;
        return (text) => {
          const acc = this.fresh("acc");
          const v = this.fresh("e");
          return `${atom(text)}.foldl(List(), (${acc}, ${v}) => ${acc}.append(${element(v)}))`;
        };
      }
      case "map":
      case "inmap": {
        if (have.kind !== "map" && have.kind !== "inmap") return null;
        const from = this.lifter(have.from, want.from);
        const to = this.lifter(have.to, want.to);
        if (from === null && to === null) return null;
        return (text) => {
          const m = this.fresh("m");
          const k = this.fresh("k");
          const value = to === null ? `${m}.get(${k})` : to(`${m}.get(${k})`);
          const body = from === null ? `${m}.keys().mapBy(${k} => ${value})` : `${m}.keys().map(${k} => (${from(k)}, ${value})).setToMap()`;
          return valBlock([[m, text]], body);
        };
      }
      case "product": {
        if (have.kind !== "product" || have.types.length !== want.types.length) return null;
        const parts = want.types.map((t, i) => this.lifter(have.types[i]!, t));
        if (parts.every((x) => x === null)) return null;
        return (text) => {
          const t = this.fresh("t");
          return valBlock([[t, text]], `(${parts.map((lift, i) => (lift === null ? `${t}._${i + 1}` : lift(`${t}._${i + 1}`))).join(", ")})`);
        };
      }
      case "bool":
      case "nat":
      case "nat1":
      case "int":
      case "rat":
      case "real":
      case "char":
      case "token":
      case "quote":
      case "ref":
      case "record":
      case "union":
      case "function":
      case "operation":
      case "parameter":
      case "void":
      case "unknown":
        return null;
      default:
        return assertNever(want);
    }
  }

  coerce(text: string, actual: VdmType | null, expected: VdmType | null): string {
    const lift = this.lifter(actual, expected);
    return lift === null ? text : lift(text);
  }

  expr(e: VdmExpr, expected: VdmType | null, locals: ReadonlyMap<string, string>, demand = false): string {
    const outer = this.demanding;
    this.demanding = demand;
    try {
      return this.node(e, expected, locals);
    } finally {
      this.demanding = outer;
    }
  }

  node(e: VdmExpr, expected: VdmType | null, locals: ReadonlyMap<string, string>): string {
    const sub = (x: VdmExpr, exp: VdmType | null = null): string => this.expr(x, exp, locals);
    const demand = (x: VdmExpr, exp: VdmType | null): string => this.expr(x, exp, locals, true);
    const branch = (x: VdmExpr, exp: VdmType | null): string => this.expr(x, exp, locals, this.demanding);
    switch (e.kind) {
      case "int":
        return this.coerce(e.value, e.type, expected);
      case "bool":
        return this.coerce(String(e.value), e.type, expected);
      case "quote": {
        const u = this.namedUnion(expected);
        if (u === null) throw new Unsupported(`无法确定引号值 <${e.value}> 属于哪个命名的并类型`);
        return this.injectQuote(e.value, u, new Set());
      }
      case "nil":
        if (this.deref(expected)?.kind !== "optional") throw new Unsupported("无法确定 nil 所属的可选类型");
        return this.qualify("Vdm", "Nil");
      case "variable": {
        const local = locals.get(e.name);
        if (local !== undefined) return this.coerce(local, e.type, expected);
        if (this.env.value(e.module, e.name)) {
          this.calls.add(keyOf(e.module, e.name));
          return this.coerce(this.qualify(e.module, e.name), e.type, expected);
        }
        if (e.target.kind === "function") throw new Unsupported(`把函数 ${keyOf(e.target.module, e.target.name)} 当作值使用`);
        throw new Unsupported(`引用 ${keyOf(e.module, e.name)}`);
      }
      case "apply":
        switch (e.rootKind) {
          case "map": {
            if (e.args.length !== 1) throw new Unsupported("映射应用的实参个数不是 1");
            const types = this.mapTypes(this.stripOpt(e.root.type));
            return this.coerce(`${atom(this.operand(e.root, locals))}.get(${sub(e.args[0]!, types?.from ?? null)})`, e.type, expected);
          }
          case "seq": {
            if (this.isString(this.stripOpt(e.root.type))) throw new Unsupported("字符串下标");
            if (e.args.length !== 1) throw new Unsupported("序列应用的实参个数不是 1");
            return this.coerce(`${atom(this.operand(e.root, locals))}[${atom(sub(e.args[0]!))} - 1]`, e.type, expected);
          }
          case "function":
            return this.coerce(this.call(e.root, e.args, locals), e.type, expected);
          case "other":
            throw new Unsupported(`应用 ${e.root.kind === "variable" ? e.root.name : "表达式"}`);
          default:
            return assertNever(e.rootKind);
        }
      case "field": {
        if (this.record(this.stripOpt(e.object.type)) === null) throw new Unsupported(`读取非记录值的字段 ${e.field}`);
        return this.coerce(`${atom(this.operand(e.object, locals))}.${e.field}`, e.type, expected);
      }
      case "tupleField":
        return this.coerce(`${atom(this.operand(e.tuple, locals))}._${e.index}`, e.type, expected);
      case "record": {
        const def = this.env.typeDef(e.module, e.name);
        if (!def || def.type.kind !== "record") throw new Unsupported(`mk_${e.name} 不是记录类型`);
        this.env.checkNamed(e.module, e.name);
        const fields = def.type.fields;
        if (fields.length !== e.args.length) throw new Unsupported(`mk_${e.name} 的实参个数与字段不符`);
        const text = `{ ${fields.map((f, i) => `${f.name}: ${demand(e.args[i]!, f.type)}`).join(", ")} }`;
        return this.coerce(text, { kind: "ref", module: e.module, name: e.name }, expected);
      }
      case "tuple": {
        const d = this.deref(expected) ?? this.deref(e.type);
        const parts = d?.kind === "product" ? d.types : [];
        return `(${e.args.map((a, i) => sub(a, parts[i] ?? null)).join(", ")})`;
      }
      case "if": {
        const want = expected ?? e.type;
        let acc = branch(e.else, want);
        for (const b of [{ condition: e.condition, then: e.then }, ...e.elseIfs].reverse()) acc = `if (${bare(sub(b.condition))}) ${branch(b.then, want)} else ${acc}`;
        return `(${acc})`;
      }
      case "cases":
        return this.cases(e, expected ?? e.type, locals);
      case "let": {
        const scope = new Map(locals);
        const parts: (readonly [string, string])[] = [];
        for (const d of e.definitions) {
          switch (d.kind) {
            case "unsupported":
              throw new Unsupported(`let 里的局部定义 ${d.text}`);
            case "value":
              this.validate(d.type);
              switch (d.pattern.kind) {
                case "identifier": {
                  const value = this.expr(d.value, d.type, scope, true);
                  const q = this.bind(d.pattern.name);
                  scope.set(d.pattern.name, q);
                  parts.push([q, value]);
                  break;
                }
                case "ignore":
                  break;
                case "record":
                case "tuple":
                case "quote":
                case "int":
                case "bool":
                case "unsupported":
                  throw new Unsupported(`let 的模式 ${patternText(d.pattern)}`);
                default:
                  return assertNever(d.pattern);
              }
              break;
            default:
              return assertNever(d);
          }
        }
        const body = this.expr(e.body, expected, scope, this.demanding);
        return valBlock(parts, body);
      }
      case "mu": {
        const r = this.record(e.record.type);
        if (r === null) throw new Unsupported("mu 的对象不是记录");
        this.env.checkNamed(r.module, r.name);
        const mods = e.modifiers.map((m) => {
          const f = r.fields.find((x) => x.name === m.field);
          if (!f) throw new Unsupported(`mu 修改了不存在的字段 ${m.field}`);
          return `${m.field}: ${demand(m.value, f.type)}`;
        });
        return this.coerce(`{ ...${atom(sub(e.record))}, ${mods.join(", ")} }`, e.type, expected);
      }
      case "setEnum": {
        const el = this.element(expected) ?? this.element(e.type);
        return `Set(${e.members.map((m) => sub(m, el)).join(", ")})`;
      }
      case "seqEnum": {
        if (this.isString(e.type) || this.isString(expected)) {
          if (e.members.length === 0) return '""';
          throw new Unsupported("字符串字面量");
        }
        const el = this.element(expected) ?? this.element(e.type);
        return `List(${e.members.map((m) => sub(m, el)).join(", ")})`;
      }
      case "mapEnum": {
        const types = this.mapTypes(expected) ?? this.mapTypes(e.type);
        return `Map(${e.members.map((m) => `${sub(m.key, types?.from ?? null)} -> ${sub(m.value, types?.to ?? null)}`).join(", ")})`;
      }
      case "setRange":
        return `${atom(sub(e.first))}.to(${sub(e.last)})`;
      case "setComp": {
        const { names, scope } = this.binds(e.binds, locals);
        const el = this.element(expected) ?? this.element(e.type);
        const element = this.expr(e.element, el, scope);
        const predicate = e.predicate ? this.expr(e.predicate, null, scope) : null;
        return this.comprehension(names, predicate, element, "Set()", (acc, item) => `${acc}.union(Set(${item}))`, (one) => (element === one.name ? one.filter : `${one.filter}.map(${one.name} => ${element})`));
      }
      case "mapComp": {
        const { names, scope } = this.binds(e.binds, locals);
        const types = this.mapTypes(expected) ?? this.mapTypes(e.type);
        const pair = `(${this.expr(e.key, types?.from ?? null, scope)}, ${this.expr(e.value, types?.to ?? null, scope)})`;
        const predicate = e.predicate ? this.expr(e.predicate, null, scope) : null;
        const set = this.comprehension(names, predicate, pair, "Set()", (acc, item) => `${acc}.union(Set(${item}))`, (one) => `${one.filter}.map(${one.name} => ${pair})`);
        return `${atom(set)}.setToMap()`;
      }
      case "seqComp": {
        if (this.isString(e.type) || this.isString(expected)) throw new Unsupported("字符串的序列推导");
        const b = this.singleBind(e.bind, locals);
        const element = this.expr(e.element, this.element(expected) ?? this.element(e.type), b.scope);
        const predicate = e.predicate ? this.expr(e.predicate, null, b.scope) : null;
        const acc = this.fresh("acc");
        const step = predicate === null ? `${acc}.append(${element})` : `if (${bare(predicate)}) ${acc}.append(${element}) else ${acc}`;
        return `${atom(b.ordered)}.foldl(List(), (${acc}, ${b.name}) => ${step})`;
      }
      case "forall":
      case "exists": {
        const { names, scope } = this.binds(e.binds, locals);
        let acc = this.expr(e.predicate, null, scope);
        for (const n of [...names].reverse()) acc = `${atom(n.set)}.${e.kind}(${n.name} => ${acc})`;
        return acc;
      }
      case "exists1": {
        const b = this.singleBind(e.bind, locals);
        if (b.kind !== "set") throw new Unsupported("exists1 只支持 in set 绑定");
        return `(${atom(b.source)}.filter(${b.name} => ${bare(this.expr(e.predicate, null, b.scope))}).size() == 1)`;
      }
      case "binary":
        return this.binary(e, expected, locals);
      case "unary":
        return this.unary(e, expected, locals);
      case "unsupported":
        throw new Unsupported(`${e.construct}（${e.text}）`);
      default:
        return assertNever(e);
    }
  }

  binder(p: VdmPattern, scope: Map<string, string>): string {
    switch (p.kind) {
      case "identifier": {
        const q = this.bind(p.name);
        scope.set(p.name, q);
        return q;
      }
      case "ignore":
        return this.fresh("x");
      case "record":
      case "tuple":
      case "quote":
      case "int":
      case "bool":
      case "unsupported":
        throw new Unsupported(`绑定模式 ${patternText(p)}`);
      default:
        return assertNever(p);
    }
  }

  binds(bs: readonly VdmBind[], locals: ReadonlyMap<string, string>): { readonly names: readonly { readonly name: string; readonly set: string }[]; readonly scope: Map<string, string> } {
    const scope = new Map(locals);
    const names: { name: string; set: string }[] = [];
    for (const b of bs) {
      switch (b.kind) {
        case "unsupported":
          throw new Unsupported(`绑定 ${b.text}（只支持 in set）`);
        case "set": {
          const set = this.expr(b.set, null, locals);
          for (const p of b.patterns) names.push({ name: this.binder(p, scope), set });
          break;
        }
        default:
          return assertNever(b);
      }
    }
    return { names, scope };
  }

  singleBind(
    b: VdmSingleBind,
    locals: ReadonlyMap<string, string>,
  ): { readonly kind: "set" | "seq"; readonly name: string; readonly source: string; readonly ordered: string; readonly scope: Map<string, string> } {
    const scope = new Map(locals);
    switch (b.kind) {
      case "unsupported":
        throw new Unsupported(`绑定 ${b.text}（只支持 in set 与 in seq）`);
      case "set": {
        const source = this.expr(b.set, null, locals);
        const name = this.binder(b.pattern, scope);
        if (!numeric(this.deref(this.element(this.stripOpt(b.set.type))))) throw new Unsupported("序列推导里 in set 绑定的集合元素不是整数，没有升序");
        const acc = this.fresh("acc");
        const x = this.fresh("x");
        const lower = this.fresh("y");
        const upper = this.fresh("y");
        const ordered = `${atom(source)}.fold(List(), (${acc}, ${x}) => ${acc}.select(${lower} => ${lower} < ${x}).append(${x}).concat(${acc}.select(${upper} => ${upper} > ${x})))`;
        return { kind: "set", name, source, ordered, scope };
      }
      case "seq": {
        if (this.isString(this.stripOpt(b.sequence.type))) throw new Unsupported("字符串上的 in seq 绑定");
        const source = this.expr(b.sequence, null, locals);
        const name = this.binder(b.pattern, scope);
        return { kind: "seq", name, source, ordered: source, scope };
      }
      default:
        return assertNever(b);
    }
  }

  comprehension(
    names: readonly { readonly name: string; readonly set: string }[],
    predicate: string | null,
    item: string,
    empty: string,
    add: (acc: string, item: string) => string,
    single: (one: { readonly name: string; readonly filter: string }) => string,
  ): string {
    if (names.length === 1) {
      const n = names[0]!;
      return single({ name: n.name, filter: predicate === null ? atom(n.set) : `${atom(n.set)}.filter(${n.name} => ${bare(predicate)})` });
    }
    const accs = names.map(() => this.fresh("acc"));
    const last = accs[accs.length - 1]!;
    let body = predicate === null ? add(last, item) : `if (${bare(predicate)}) ${add(last, item)} else ${last}`;
    for (let i = names.length - 1; i >= 0; i--) body = `${atom(names[i]!.set)}.fold(${i === 0 ? empty : accs[i - 1]}, (${accs[i]}, ${names[i]!.name}) => ${body})`;
    return body;
  }

  call(root: VdmExpr, args: readonly VdmExpr[], locals: ReadonlyMap<string, string>): string {
    if (root.kind !== "variable" || root.target.kind !== "function") throw new Unsupported("应用的不是有名字的函数");
    const { module, name } = root.target;
    const key = keyOf(module, name);
    if (key === this.selfKey) {
      const tab = this.tabulation;
      if (tab === null) throw new SelfCall();
      args.forEach((a, i) => {
        if (i === tab.measureIndex) return;
        if (!(a.kind === "variable" && a.name === tab.names[i] && locals.get(a.name) === tab.params[i]))
          throw new Unsupported(`递归调用 ${name} 的第 ${i + 1} 个实参不是同名形参`);
      });
      return `${tab.table}.get(${this.expr(args[tab.measureIndex]!, null, locals)})`;
    }
    this.calls.add(key);
    const callee = this.env.fn(module, name);
    const params = callee?.params.map((p) => p.type) ?? [];
    const target = this.qualify(module, name);
    return args.length === 0 ? target : `${target}(${args.map((a, i) => this.expr(a, params[i] ?? null, locals, true)).join(", ")})`;
  }

  binary(e: Extract<VdmExpr, { kind: "binary" }>, expected: VdmType | null, locals: ReadonlyMap<string, string>): string {
    const sub = (x: VdmExpr, exp: VdmType | null = null): string => this.expr(x, exp, locals);
    const operand = (x: VdmExpr): string => this.operand(x, locals);
    const side = (x: VdmExpr, other: VdmExpr, shape: Shape): string => this.expr(x, this.peerType(expected, other.type, shape), locals, true);
    const arith = (op: string): string => {
      if (!numeric(this.deref(this.stripOpt(e.left.type))) || !numeric(this.deref(this.stripOpt(e.right.type)))) throw new Unsupported(`非整数的 ${op} 运算`);
      return this.coerce(`(${operand(e.left)} ${op} ${operand(e.right)})`, e.type, expected);
    };
    const compare = (op: string): string => `(${operand(e.left)} ${op} ${operand(e.right)})`;
    const maps = (): { readonly l: string; readonly r: string } => ({ l: this.fresh("m"), r: this.fresh("m") });
    const requireMaps = (...xs: VdmExpr[]): void => {
      for (const x of xs) if (this.mapTypes(x.type) === null) throw new Unsupported(`${e.operator} 的操作数不是映射`);
    };
    switch (e.operator) {
      case "Plus":
        return arith("+");
      case "Subtract":
        return arith("-");
      case "Times":
        return arith("*");
      case "Div":
        return arith("/");
      case "Rem":
        return arith("%");
      case "StarStar":
        return arith("^");
      case "Mod": {
        if (!numeric(this.deref(this.stripOpt(e.left.type))) || !numeric(this.deref(this.stripOpt(e.right.type)))) throw new Unsupported("非整数的 mod 运算");
        const d = this.fresh("d");
        const r = this.fresh("r");
        const body = `if (${r} != 0 and (${r} < 0) != (${d} < 0)) ${r} + ${d} else ${r}`;
        return this.coerce(valBlock([[d, operand(e.right)], [r, `${atom(operand(e.left))} % ${d}`]], body), e.type, expected);
      }
      case "Less":
        return compare("<");
      case "LessEqual":
        return compare("<=");
      case "Greater":
        return compare(">");
      case "GreaterEqual":
        return compare(">=");
      case "Equals":
      case "NotEqual":
        return `(${sub(e.left, e.right.type)} ${e.operator === "Equals" ? "==" : "!="} ${sub(e.right, e.left.type)})`;
      case "And":
        return `(${operand(e.left)} and ${operand(e.right)})`;
      case "Or":
        return `(${operand(e.left)} or ${operand(e.right)})`;
      case "Implies":
        return `(${operand(e.left)} implies ${operand(e.right)})`;
      case "Equivalent":
        return `(${operand(e.left)} iff ${operand(e.right)})`;
      case "InSet":
      case "NotInSet": {
        const test = `${atom(this.expr(e.right, e.left.type === null ? null : { kind: "set", element: e.left.type }, locals, true))}.contains(${sub(e.left, this.element(this.stripOpt(e.right.type)))})`;
        return e.operator === "InSet" ? test : `not(${test})`;
      }
      case "SetUnion":
        return `${atom(side(e.left, e.right, "set"))}.union(${side(e.right, e.left, "set")})`;
      case "SetIntersect":
        return `${atom(side(e.left, e.right, "set"))}.intersect(${side(e.right, e.left, "set")})`;
      case "SetDifference":
        return `${atom(side(e.left, e.right, "set"))}.exclude(${side(e.right, e.left, "set")})`;
      case "Subset":
        return `${atom(sub(e.left, e.right.type))}.subseteq(${sub(e.right, e.left.type)})`;
      case "ProperSubset": {
        const a = this.fresh("s");
        const b = this.fresh("s");
        return valBlock([[a, sub(e.left, e.right.type)], [b, sub(e.right, e.left.type)]], `${a}.subseteq(${b}) and ${a} != ${b}`);
      }
      case "MapUnion":
      case "PlusPlus": {
        if (e.operator === "PlusPlus" && this.isSequence(e.left.type)) {
          requireMaps(e.right);
          if (this.isString(e.left.type)) throw new Unsupported("字符串的 ++");
          const s = this.fresh("s");
          const m = this.fresh("m");
          const acc = this.fresh("acc");
          const k = this.fresh("k");
          const element = this.element(this.stripOpt(e.left.type));
          const left = this.expr(e.left, this.peerType(expected, e.left.type, "seq"), locals, true);
          const right = this.expr(e.right, element === null ? e.right.type : { kind: "map", from: { kind: "nat1" }, to: element }, locals, true);
          return this.coerce(valBlock([[s, left], [m, right]], `${m}.keys().fold(${s}, (${acc}, ${k}) => ${acc}.replaceAt(${k} - 1, ${m}.get(${k})))`), e.type, expected);
        }
        requireMaps(e.left, e.right);
        const { l, r } = maps();
        const k = this.fresh("k");
        const [first, second] = e.operator === "MapUnion" ? [l, r] : [r, l];
        return valBlock(
          [[l, side(e.left, e.right, "map")], [r, side(e.right, e.left, "map")]],
          `${l}.keys().union(${r}.keys()).mapBy(${k} => if (${first}.keys().contains(${k})) ${first}.get(${k}) else ${second}.get(${k}))`,
        );
      }
      case "DomainResTo":
      case "DomainResBy": {
        requireMaps(e.right);
        const s = this.fresh("s");
        const m = this.fresh("m");
        const k = this.fresh("k");
        return valBlock(
          [[s, sub(e.left, this.mapTypes(e.right.type) ? { kind: "set", element: this.mapTypes(e.right.type)!.from } : null)], [m, sub(e.right, expected)]],
          `${m}.keys().${e.operator === "DomainResTo" ? "intersect" : "exclude"}(${s}).mapBy(${k} => ${m}.get(${k}))`,
        );
      }
      case "RangeResTo":
      case "RangeResBy": {
        requireMaps(e.left);
        const s = this.fresh("s");
        const m = this.fresh("m");
        const k = this.fresh("k");
        const test = `${s}.contains(${m}.get(${k}))`;
        return valBlock(
          [[m, sub(e.left, expected)], [s, sub(e.right, this.mapTypes(e.left.type) ? { kind: "set", element: this.mapTypes(e.left.type)!.to } : null)]],
          `${m}.keys().filter(${k} => ${e.operator === "RangeResTo" ? test : `not(${test})`}).mapBy(${k} => ${m}.get(${k}))`,
        );
      }
      case "SeqConcat":
        if (this.isString(e.left.type) || this.isString(e.right.type)) throw new Unsupported("字符串拼接");
        return `${atom(side(e.left, e.right, "seq"))}.concat(${side(e.right, e.left, "seq")})`;
      default:
        return assertNever(e.operator);
    }
  }

  unary(e: Extract<VdmExpr, { kind: "unary" }>, expected: VdmType | null, locals: ReadonlyMap<string, string>): string {
    const x = (exp: VdmType | null = null): string => this.operand(e.operand, locals, exp);
    const noString = (what: string): void => {
      if (this.isString(e.operand.type)) throw new Unsupported(`字符串的 ${what}`);
    };
    const requireNumeric = (): void => {
      if (!numeric(this.deref(this.stripOpt(e.operand.type)))) throw new Unsupported(`非整数的 ${e.operator}`);
    };
    switch (e.operator) {
      case "Not":
        return `not(${x()})`;
      case "UnaryMinus":
        requireNumeric();
        return this.coerce(`(-${atom(x())})`, e.type, expected);
      case "UnaryPlus":
        requireNumeric();
        return this.coerce(x(), e.type, expected);
      case "Floor":
        requireNumeric();
        return this.coerce(x(), e.type, expected);
      case "Absolute": {
        requireNumeric();
        const a = this.fresh("a");
        return this.coerce(valBlock([[a, x()]], `if (${a} < 0) -${a} else ${a}`), e.type, expected);
      }
      case "Cardinality":
        return this.coerce(`${atom(x())}.size()`, e.type, expected);
      case "Len":
        noString("len");
        return this.coerce(`${atom(x())}.length()`, e.type, expected);
      case "MapDomain":
        return `${atom(x())}.keys()`;
      case "MapRange": {
        const m = this.fresh("m");
        const k = this.fresh("k");
        return valBlock([[m, x()]], `${m}.keys().map(${k} => ${m}.get(${k}))`);
      }
      case "Indices": {
        noString("inds");
        const s = this.fresh("s");
        return valBlock([[s, x()]], `1.to(${s}.length())`);
      }
      case "Elements": {
        noString("elems");
        const s = this.fresh("s");
        const i = this.fresh("i");
        return valBlock([[s, x()]], `${s}.indices().map(${i} => ${s}[${i}])`);
      }
      case "Head":
        noString("hd");
        return this.coerce(`${atom(x())}.head()`, e.type, expected);
      case "Tail":
        noString("tl");
        return `${atom(x())}.tail()`;
      case "DistUnion":
        return `${atom(x())}.flatten()`;
      case "DistIntersect": {
        const ss = this.fresh("ss");
        const s = this.fresh("s");
        const v = this.fresh("x");
        return valBlock([[ss, x()]], `if (${ss}.size() == 0) List()[0] else ${ss}.flatten().filter(${v} => ${ss}.forall(${s} => ${s}.contains(${v})))`);
      }
      case "DistMerge": {
        const acc = this.fresh("acc");
        const m = this.fresh("m");
        const k = this.fresh("k");
        return `${atom(x())}.fold(Map(), (${acc}, ${m}) => ${acc}.keys().union(${m}.keys()).mapBy(${k} => if (${acc}.keys().contains(${k})) ${acc}.get(${k}) else ${m}.get(${k})))`;
      }
      case "DistConcat": {
        if (this.isString(this.element(e.operand.type))) throw new Unsupported("字符串的 conc");
        const a = this.fresh("acc");
        const s = this.fresh("s");
        return `${atom(x())}.foldl(List(), (${a}, ${s}) => ${a}.concat(${s}))`;
      }
      case "Reverse": {
        noString("reverse");
        const a = this.fresh("acc");
        const v = this.fresh("v");
        return `${atom(x(expected))}.foldl(List(), (${a}, ${v}) => List(${v}).concat(${a}))`;
      }
      case "PowerSet":
        return `${atom(x())}.powerset()`;
      default:
        return assertNever(e.operator);
    }
  }

  cases(e: Extract<VdmExpr, { kind: "cases" }>, want: VdmType | null, locals: ReadonlyMap<string, string>): string {
    const subject = this.expr(e.subject, null, locals);
    const simple = SIMPLE.test(subject);
    const v = simple ? subject : this.fresh("c");
    const wrap = (body: string): string => (simple ? body : valBlock([[v, subject]], body));
    const u = this.namedUnion(e.subject.type);
    if (u !== null && u.members.some((m) => m.kind !== "quote")) return wrap(this.matchCases(e, u, v, want, locals));
    type Arm = { readonly conditions: readonly string[]; readonly bindings: readonly (readonly [string, string])[]; readonly result: VdmExpr };
    const arms: Arm[] = e.alternatives.map((a) => {
      const conditions: string[] = [];
      const bindings: [string, string][] = [];
      this.matchPattern(a.pattern, v, e.subject.type, conditions, bindings);
      return { conditions, bindings, result: a.result };
    });
    const armText = (arm: Arm): string => {
      const scope = new Map(locals);
      const vals = arm.bindings.map(([name, value]): readonly [string, string] => {
        const q = this.bind(name);
        scope.set(name, q);
        return [q, value];
      });
      return valBlock(vals, this.expr(arm.result, want, scope, this.demanding));
    };
    if (arms.length === 0) throw new Unsupported("cases 没有分支");
    let acc: string;
    let rest: Arm[];
    if (e.others !== null) {
      acc = this.expr(e.others, want, locals, this.demanding);
      rest = arms;
    } else {
      acc = armText(arms[arms.length - 1]!);
      rest = arms.slice(0, -1);
    }
    for (const arm of [...rest].reverse()) acc = `if (${arm.conditions.length === 0 ? "true" : arm.conditions.join(" and ")}) ${armText(arm)} else ${acc}`;
    return wrap(`(${acc})`);
  }

  matchPattern(p: VdmPattern, value: string, type: VdmType | null, conditions: string[], bindings: [string, string][]): void {
    switch (p.kind) {
      case "identifier":
        bindings.push([p.name, value]);
        return;
      case "ignore":
        return;
      case "int":
        conditions.push(`${value} == ${p.value}`);
        return;
      case "bool":
        conditions.push(`${value} == ${p.value}`);
        return;
      case "quote": {
        const u = this.namedUnion(type);
        if (u === null) throw new Unsupported(`无法确定引号模式 <${p.value}> 属于哪个命名的并类型`);
        conditions.push(`${value} == ${this.injectQuote(p.value, u, new Set())}`);
        return;
      }
      case "record": {
        const r = this.record(type);
        if (r === null || p.type?.kind !== "ref" || r.module !== p.type.module || r.name !== p.type.name) throw new Unsupported(`记录模式 ${patternText(p)} 不匹配被分支的类型`);
        this.env.checkNamed(r.module, r.name);
        p.fields.forEach((f, i) => this.matchPattern(f, `${value}.${r.fields[i]!.name}`, r.fields[i]!.type, conditions, bindings));
        return;
      }
      case "tuple": {
        const d = this.deref(type);
        if (d === null || d.kind !== "product") throw new Unsupported(`元组模式 ${patternText(p)} 不匹配被分支的类型`);
        p.items.forEach((item, i) => this.matchPattern(item, `${value}._${i + 1}`, d.types[i] ?? null, conditions, bindings));
        return;
      }
      case "unsupported":
        throw new Unsupported(`模式 ${p.text}`);
      default:
        return assertNever(p);
    }
  }

  matchCases(e: Extract<VdmExpr, { kind: "cases" }>, u: NamedUnion, v: string, want: VdmType | null, locals: ReadonlyMap<string, string>): string {
    const arms: string[] = [];
    const covered = new Set<string>();
    let catchAll = false;
    const variantKey = (m: VdmType): string => variantTag(u.name, m);
    for (const a of e.alternatives) {
      if (catchAll) break;
      const p = a.pattern;
      switch (p.kind) {
        case "record": {
          if (p.type?.kind !== "ref") throw new Unsupported(`记录模式 ${patternText(p)}`);
          const ref = p.type;
          const member = u.members.find((m) => m.kind === "ref" && m.module === ref.module && m.name === ref.name);
          const r = this.record(ref);
          if (!member || r === null) throw new Unsupported(`记录模式 ${patternText(p)} 不是并类型 ${keyOf(u.module, u.name)} 的成员`);
          if (covered.has(variantKey(member))) throw new Unsupported(`cases 对并类型成员 ${ref.name} 有多个分支`);
          covered.add(variantKey(member));
          const x = this.fresh("x");
          const scope = new Map(locals);
          const vals: (readonly [string, string])[] = [];
          p.fields.forEach((f, i) => {
            switch (f.kind) {
              case "identifier": {
                const q = this.bind(f.name);
                scope.set(f.name, q);
                vals.push([q, `${x}.${r.fields[i]!.name}`]);
                break;
              }
              case "ignore":
                break;
              case "record":
              case "tuple":
              case "quote":
              case "int":
              case "bool":
              case "unsupported":
                throw new Unsupported(`并类型分支里的嵌套模式 ${patternText(f)}`);
              default:
                return assertNever(f);
            }
          });
          const result = this.expr(a.result, want, scope, this.demanding);
          arms.push(`| ${this.tag(u, member)}(${x}) => ${valBlock(vals, result)}`);
          break;
        }
        case "quote": {
          const member = u.members.find((m) => m.kind === "quote" && m.value === p.value);
          if (!member) throw new Unsupported(`引号模式 <${p.value}> 不是并类型 ${keyOf(u.module, u.name)} 的成员`);
          if (covered.has(variantKey(member))) continue;
          covered.add(variantKey(member));
          arms.push(`| ${this.tag(u, member)} => ${this.expr(a.result, want, locals, this.demanding)}`);
          break;
        }
        case "identifier": {
          const scope = new Map(locals);
          const q = this.bind(p.name);
          scope.set(p.name, q);
          arms.push(`| _ => ${valBlock([[q, v]], this.expr(a.result, want, scope, this.demanding))}`);
          catchAll = true;
          break;
        }
        case "ignore":
          arms.push(`| _ => ${this.expr(a.result, want, locals, this.demanding)}`);
          catchAll = true;
          break;
        case "int":
        case "bool":
        case "tuple":
        case "unsupported":
          throw new Unsupported(`并类型上的模式 ${patternText(p)}`);
        default:
          return assertNever(p);
      }
    }
    if (!catchAll && e.others !== null) {
      arms.push(`| _ => ${this.expr(e.others, want, locals, this.demanding)}`);
      catchAll = true;
    }
    if (!catchAll && covered.size < u.members.length) throw new Unsupported(`cases 没有覆盖并类型 ${keyOf(u.module, u.name)} 的全部成员，也没有 others`);
    return `(match ${v} { ${arms.join(" ")} })`;
  }
}

function translateFunction(env: Env, module: VdmModule, fn: Fn): Entry {
  const key = keyOf(module.name, fn.name);
  const at = vdmPosition(fn.location);
  const attempt = (recursive: boolean): PureDefinition => {
    const source = fn.source;
    if (!source || source.body === null) throw new Unsupported("没有函数体");
    if ((fn.typeParams ?? []).length > 0) throw new Unsupported("多态函数");
    if (source.curried) throw new Unsupported("柯里化函数（多组形参）");
    if (!IDENT.test(fn.name) || isQuintValueNameTaken(fn.name)) throw new Unsupported(`函数名 ${fn.name} 是 Quint 的保留字或内建名`);
    const t = new Translator(env, module.name, key);
    const locals = new Map<string, string>();
    const params: string[] = [];
    const quintParams: string[] = [];
    for (const p of fn.params) {
      if (p.name === null) throw new Unsupported(`形参 ${p.pattern} 不是标识符`);
      const q = t.bind(p.name);
      locals.set(p.name, q);
      quintParams.push(q);
      params.push(`${q}: ${t.typeText(p.type)}`);
    }
    const result = t.typeText(fn.result.type);
    let body: string;
    if (!recursive) {
      body = t.expr(source.body, fn.result.type, locals, true);
    } else {
      const measure = source.measure;
      if (measure === null) throw new Unsupported("递归函数没有 measure");
      if (measure.kind === "other") throw new Unsupported(`measure ${measure.text} 不是单个形参`);
      const index = fn.params.findIndex((p) => p.name === measure.name);
      if (index < 0) throw new Unsupported(`measure ${measure.name} 不是形参`);
      if (t.deref(fn.params[index]!.type)?.kind !== "nat") throw new Unsupported(`measure 形参 ${measure.name} 的类型不是 nat`);
      const table = t.fresh("tbl");
      const j = t.fresh("j");
      const inner = new Map(locals);
      inner.set(measure.name, j);
      t.tabulate({ table, measureIndex: index, params: quintParams, names: fn.params.map((p) => p.name!) });
      const cell = t.expr(source.body, fn.result.type, inner, true);
      const pre = source.pre === null ? null : t.expr(source.pre, null, inner);
      const step = pre === null ? `${table}.put(${j}, ${bare(cell)})` : `if (${bare(pre)}) ${table}.put(${j}, ${bare(cell)}) else ${table}`;
      const p = quintParams[index]!;
      body = `range(0, ${p} + 1).foldl(Map(), (${table}, ${j}) => ${step}).get(${p})`;
    }
    const text = params.length === 0 ? `pure val ${fn.name}: ${result} = ${bare(body)}` : `pure def ${fn.name}(${params.join(", ")}): ${result} = ${bare(body)}`;
    return { key, what: "function", module: module.name, name: fn.name, at, text, typeRefs: [...t.typeRefs.values()], modules: [...t.modules].sort(), calls: [...t.calls].sort() };
  };
  try {
    try {
      return { kind: "translated", definition: attempt(false) };
    } catch (e) {
      if (!(e instanceof SelfCall)) throw e;
      return { kind: "translated", definition: attempt(true) };
    }
  } catch (e) {
    if (!(e instanceof Unsupported)) throw e;
    return { kind: "failed", what: "function", module: module.name, name: fn.name, at, reason: e.message };
  }
}

function translateValue(env: Env, module: VdmModule, value: Value, name: string): Entry {
  const key = keyOf(module.name, name);
  const at = vdmPosition(value.location);
  try {
    if (value.names.length !== 1 || value.pattern !== name || !value.source) throw new Unsupported("值的模式不是单个标识符");
    if (!IDENT.test(name) || isQuintValueNameTaken(name)) throw new Unsupported(`值名 ${name} 是 Quint 的保留字或内建名`);
    const t = new Translator(env, module.name, key);
    const type = t.typeText(value.type);
    const body = t.expr(value.source, value.type, new Map(), true);
    return {
      kind: "translated",
      definition: { key, what: "value", module: module.name, name, at, text: `pure val ${name}: ${type} = ${bare(body)}`, typeRefs: [...t.typeRefs.values()], modules: [...t.modules].sort(), calls: [...t.calls].sort() },
    };
  } catch (e) {
    if (!(e instanceof Unsupported)) throw e;
    return { kind: "failed", what: "value", module: module.name, name, at, reason: e.message };
  }
}

function classify(env: Env, key: string): Entry {
  const at = key.indexOf("`");
  const moduleName = key.slice(0, at);
  const name = key.slice(at + 1);
  const module = env.module(moduleName);
  if (!module) return { kind: "absent", reason: `找不到模块 ${moduleName}` };
  const fn = env.fn(moduleName, name);
  const value = fn ? undefined : env.value(moduleName, name);
  if (!fn && !value) return { kind: "absent", reason: `${key} 不是有体的显式函数或值（例如 pre_/post_/inv_ 条件函数）` };
  if (!env.generatable(moduleName)) return { kind: "absent", reason: `${key} 所在的模块不生成到 Quint` };
  if (name.startsWith("law_")) return { kind: "absent", reason: `${key} 是 law_ 规律函数，不翻译到 Quint` };
  if (fn) {
    if (fn.kind === "implicit") return { kind: "implicit" };
    if (fn.body === "notYetSpecified") return { kind: "unspecified" };
    return translateFunction(env, module, fn);
  }
  return translateValue(env, module, value!, name);
}

function dependencyReason(key: string, entry: Entry, reasons: ReadonlyMap<string, string>): string {
  switch (entry.kind) {
    case "unspecified":
      return `依赖未指定的函数 ${key}（is not yet specified）`;
    case "implicit":
      return `依赖隐式函数 ${key}（只有 post，没有可求值的体）`;
    case "absent":
      return `依赖 ${entry.reason}`;
    case "failed":
      return `依赖的 ${key} 无法生成：${entry.reason}`;
    case "translated":
      return `依赖的 ${key} 无法生成：${reasons.get(key) ?? "未知原因"}`;
    default:
      return assertNever(entry);
  }
}

export function planPureFunctions(project: VdmProject, generatable: (module: string) => boolean): PurePlan {
  const env = new Env(project, generatable);
  const entries = new Map<string, Entry>();
  const queue: string[] = [];
  for (const m of [...project.modules].sort((a, b) => a.name.localeCompare(b.name))) {
    if (!generatable(m.name)) continue;
    for (const d of m.definitions)
      if (d.category === "function" && d.kind === "explicit" && d.body === "specified" && !d.name.startsWith("law_") && isExported(m, "function", d.name)) queue.push(keyOf(m.name, d.name));
  }
  while (queue.length > 0) {
    const key = queue.shift()!;
    if (entries.has(key)) continue;
    const entry = classify(env, key);
    entries.set(key, entry);
    if (entry.kind === "translated") for (const c of entry.definition.calls) if (!entries.has(c)) queue.push(c);
  }

  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const onStack = new Set<string>();
  const components: string[][] = [];
  let counter = 0;
  const strong = (v: string): void => {
    index.set(v, counter);
    low.set(v, counter);
    counter++;
    stack.push(v);
    onStack.add(v);
    const entry = entries.get(v)!;
    for (const w of entry.kind === "translated" ? entry.definition.calls : []) {
      if (!index.has(w)) {
        strong(w);
        low.set(v, Math.min(low.get(v)!, low.get(w)!));
      } else if (onStack.has(w)) low.set(v, Math.min(low.get(v)!, index.get(w)!));
    }
    if (low.get(v) === index.get(v)) {
      const component: string[] = [];
      let w: string;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        component.push(w);
      } while (w !== v);
      components.push(component);
    }
  };
  for (const key of entries.keys()) if (!index.has(key)) strong(key);

  const ok = new Set<string>();
  const reasons = new Map<string, string>();
  const definitions: PureDefinition[] = [];
  const failures: PureFailure[] = [];
  for (const component of components) {
    if (component.length > 1) {
      const names = [...component].sort();
      for (const key of names) {
        const entry = entries.get(key)!;
        if (entry.kind !== "translated") continue;
        const reason = `互递归：${names.join("、")}`;
        reasons.set(key, reason);
        failures.push({ module: entry.definition.module, name: entry.definition.name, at: entry.definition.at, what: entry.definition.what, reason });
      }
      continue;
    }
    const key = component[0]!;
    const entry = entries.get(key)!;
    switch (entry.kind) {
      case "translated": {
        const bad = entry.definition.calls.find((c) => !ok.has(c));
        if (bad === undefined) {
          ok.add(key);
          definitions.push(entry.definition);
        } else {
          const reason = dependencyReason(bad, entries.get(bad)!, reasons);
          reasons.set(key, reason);
          failures.push({ module: entry.definition.module, name: entry.definition.name, at: entry.definition.at, what: entry.definition.what, reason });
        }
        break;
      }
      case "failed":
        failures.push({ module: entry.module, name: entry.name, at: entry.at, what: entry.what, reason: entry.reason });
        break;
      case "unspecified":
      case "implicit":
      case "absent":
        break;
      default:
        assertNever(entry);
    }
  }
  return { definitions, failures };
}
