import type { VdmBind, VdmDefinition, VdmExpr, VdmField, VdmModule, VdmPattern, VdmProject, VdmType } from "./compile/vdm";
import { assertNever } from "./diag";

type Truth = boolean | null;

const both = (a: Truth, b: Truth): Truth => (a === false || b === false ? false : a === true && b === true ? true : null);
const negate = (a: Truth): Truth => (a === null ? null : !a);
const either = (a: Truth, b: Truth): Truth => negate(both(negate(a), negate(b)));
const implies = (a: Truth, b: Truth): Truth => either(negate(a), b);
const same = (a: Truth, b: Truth): Truth => (a === null || b === null ? null : a === b);
const someKey = (a: Truth): Truth => (a === false ? false : null);

type Cell =
  | { readonly kind: "absent" }
  | { readonly kind: "literal"; readonly text: string }
  | { readonly kind: "other" };

type Row = ReadonlyMap<string, Cell>;

type FieldRole =
  | { readonly kind: "keyed"; readonly key: string; readonly nominal: boolean; readonly value: VdmType | null }
  | { readonly kind: "unit"; readonly value: VdmType };

type Binding =
  | { readonly kind: "key" }
  | { readonly kind: "self" }
  | { readonly kind: "opaque" }
  | { readonly kind: "field"; readonly name: string }
  | { readonly kind: "expr"; readonly expr: VdmExpr; readonly env: Env };

type Env = ReadonlyMap<string, Binding>;

type Term = Exclude<Binding, { kind: "self" }>;

interface Clause {
  readonly expr: VdmExpr;
  readonly env: Env;
  readonly depth: number;
}

type StateOwner = Extract<VdmDefinition, { category: "type" | "state" }>;

export type ObjectKey =
  | { readonly kind: "owner" }
  | { readonly kind: "entry"; readonly name: string | null };

export type SpaceFinding =
  | { readonly kind: "illegal"; readonly key: ObjectKey; readonly fields: readonly string[]; readonly legal: number; readonly illegal: number; readonly examples: readonly string[]; readonly partition: boolean }
  | { readonly kind: "entangled"; readonly fields: readonly string[]; readonly combinations: number }
  | { readonly kind: "copresent"; readonly key: string | null; readonly fields: readonly string[] }
  | { readonly kind: "unrelated"; readonly key: string; readonly groups: readonly (readonly string[])[] }
  | { readonly kind: "unjudged"; readonly fields: readonly string[] };

export interface OwnerSpace {
  readonly owner: StateOwner;
  readonly findings: readonly SpaceFinding[];
}

const TABLE_LIMIT = 65_536;
const INLINE_DEPTH = 4;
const EXAMPLES = 2;
const EMPTY = "{}";

class Reader {
  readonly literals = new Map<string, Set<string>>();

  constructor(private readonly project: VdmProject, private readonly roles: ReadonlyMap<string, FieldRole>) {}

  resolve(type: VdmType): VdmType {
    let at = type;
    for (const seen = new Set<string>(); at.kind === "ref";) {
      const { module, name } = at;
      const key = `${module}\`${name}`;
      const found = this.project.modules.find((m) => m.name === module)?.definitions.find((d) => d.category === "type" && d.name === name);
      if (seen.has(key) || found?.category !== "type") return at;
      seen.add(key);
      at = found.type;
    }
    return at;
  }

  alias(type: Extract<VdmType, { kind: "ref" }>): VdmType | null {
    const found = this.project.modules.find((m) => m.name === type.module)?.definitions.find((d) => d.category === "type" && d.name === type.name);
    return found?.category === "type" && found.type.kind === "ref" ? found.type : null;
  }

  keyed(e: VdmExpr, env: Env): string | null {
    const term = this.term(e, env);
    if (term.kind === "field") return this.roles.get(term.name)?.kind === "keyed" ? term.name : null;
    return term.kind === "expr" && term.expr.kind === "unary" && term.expr.operator === "MapDomain" ? this.keyed(term.expr.operand, term.env) : null;
  }

  sharedKeys({ expr, env }: Clause): (readonly [string, string])[] {
    if (expr.kind !== "binary") return [];
    const sides = [expr.left, expr.right];
    const names = sides.map((e) => this.keyed(e, env));
    const here = names[0] != null && names[1] != null ? [[names[0], names[1]] as const] : [];
    return [...here, ...sides.flatMap((side) => this.sharedKeys({ expr: side, env, depth: 0 }))];
  }

  term(e: VdmExpr, env: Env): Term {
    if (e.kind === "variable") {
      const bound = env.get(e.name);
      if (bound === undefined || bound.kind === "self") return { kind: "opaque" };
      return bound.kind === "expr" ? this.term(bound.expr, bound.env) : bound;
    }
    if (e.kind === "field" && e.object.kind === "variable" && env.get(e.object.name)?.kind === "self") return { kind: "field", name: e.field };
    return { kind: "expr", expr: e, env };
  }

  inlined(e: VdmExpr, env: Env, depth: number): Clause | null {
    if (e.kind !== "apply" || depth >= INLINE_DEPTH) return null;
    const root = e.root.kind === "instantiation" ? e.root.function : e.root;
    if (root.kind !== "variable" || root.target.kind !== "function") return null;
    const { module, name } = root.target;
    const fn = this.project.modules.find((m) => m.name === module)?.definitions.find((d) => d.category === "function" && d.name === name);
    if (fn?.category !== "function" || fn.kind !== "explicit" || !fn.source?.body || fn.source.curried || fn.params.length !== e.args.length) return null;
    const params = fn.params.map((p, i): readonly [string, Binding] | null => (p.name === null ? null : [p.name, { kind: "expr", expr: e.args[i]!, env }]));
    return params.includes(null) ? null : { expr: fn.source.body, env: new Map(params.flatMap((p) => (p === null ? [] : [p]))), depth: depth + 1 };
  }

  private literal(e: VdmExpr): string | null {
    switch (e.kind) {
      case "quote": return `<${e.value}>`;
      case "nil": return "nil";
      case "bool": return String(e.value);
      case "int": return e.value;
      case "setEnum":
      case "seqEnum": return e.members.length === 0 ? EMPTY : null;
      case "mapEnum": return e.members.length === 0 ? EMPTY : null;
      default: return null;
    }
  }

  private valueField(term: Term): string | null {
    if (term.kind === "field") return this.roles.get(term.name)?.kind === "unit" ? term.name : null;
    if (term.kind !== "expr" || term.expr.kind !== "apply" || term.expr.args.length !== 1) return null;
    const root = this.term(term.expr.root, term.env);
    if (root.kind !== "field" || this.term(term.expr.args[0]!, term.env).kind !== "key") return null;
    return this.roles.get(root.name)?.kind === "keyed" ? root.name : null;
  }

  private is(field: string, text: string, row: Row): Truth {
    const known = this.literals.get(field) ?? new Set();
    known.add(text);
    this.literals.set(field, known);
    const cell = row.get(field);
    if (cell === undefined || cell.kind === "absent") return null;
    return cell.kind === "literal" && cell.text === text;
  }

  private equal(left: VdmExpr, right: VdmExpr, env: Env, row: Row, depth: number): Truth {
    const a = this.term(left, env), b = this.term(right, env);
    if (a.kind === "key" && b.kind === "key") return true;
    const fieldA = this.valueField(a), fieldB = this.valueField(b);
    const textA = a.kind === "expr" ? this.literal(a.expr) : null, textB = b.kind === "expr" ? this.literal(b.expr) : null;
    if (fieldA !== null && textB !== null) return this.is(fieldA, textB, row);
    if (fieldB !== null && textA !== null) return this.is(fieldB, textA, row);
    if (fieldA !== null && fieldB !== null) {
      const x = row.get(fieldA), y = row.get(fieldB);
      return x?.kind === "literal" && y?.kind === "literal" ? x.text === y.text : null;
    }
    if (textA !== null && textB !== null) return textA === textB;
    return someKey(same(this.domain(left, env, row, depth), this.domain(right, env, row, depth)));
  }

  private present(field: string, row: Row): Truth {
    const cell = row.get(field);
    return cell === undefined ? null : cell.kind !== "absent";
  }

  private domain(e: VdmExpr, env: Env, row: Row, depth: number): Truth {
    const term = this.term(e, env);
    if (term.kind === "field" && this.roles.get(term.name)?.kind === "keyed") return this.present(term.name, row);
    if (term.kind === "expr" && term.expr.kind === "mapEnum" && term.expr.members.length === 0) return false;
    return this.member(e, env, row, depth);
  }

  member(e: VdmExpr, env: Env, row: Row, depth: number): Truth {
    const term = this.term(e, env);
    if (term.kind === "field") {
      const role = this.roles.get(term.name);
      return role?.kind === "keyed" && role.value === null ? this.present(term.name, row) : null;
    }
    if (term.kind !== "expr") return null;
    const { expr: x, env: at } = term;
    switch (x.kind) {
      case "unary": {
        if (x.operator !== "MapDomain") return null;
        const map = this.term(x.operand, at);
        return map.kind === "field" && this.roles.get(map.name)?.kind === "keyed" ? this.present(map.name, row) : null;
      }
      case "binary":
        switch (x.operator) {
          case "SetUnion": return either(this.member(x.left, at, row, depth), this.member(x.right, at, row, depth));
          case "SetIntersect": return both(this.member(x.left, at, row, depth), this.member(x.right, at, row, depth));
          case "SetDifference": return both(this.member(x.left, at, row, depth), negate(this.member(x.right, at, row, depth)));
          default: return null;
        }
      case "setEnum":
        return x.members.length === 0 ? false : x.members.some((m) => this.term(m, at).kind === "key") ? true : null;
      case "setComp": {
        const [bind] = x.binds;
        const pattern = bind?.kind === "set" && x.binds.length === 1 && bind.patterns.length === 1 ? bind.patterns[0]! : null;
        if (bind?.kind !== "set" || pattern?.kind !== "identifier" || x.element.kind !== "variable" || x.element.name !== pattern.name) return null;
        const inner = new Map(at).set(pattern.name, { kind: "key" });
        return both(this.member(bind.set, at, row, depth), x.predicate === null ? true : this.truth(x.predicate, inner, row, depth));
      }
      case "if": return this.choose(x, at, row, depth, (e2, env2) => this.member(e2, env2, row, depth));
      case "let": return this.member(x.body, this.letEnv(x, at), row, depth);
      case "apply": {
        const body = this.inlined(x, at, depth);
        return body === null ? null : this.member(body.expr, body.env, row, body.depth);
      }
      default: return null;
    }
  }

  letEnv(x: Extract<VdmExpr, { kind: "let" }>, env: Env): Env {
    const out = new Map(env);
    for (const d of x.definitions) {
      if (d.kind === "value" && d.pattern.kind === "identifier") out.set(d.pattern.name, { kind: "expr", expr: d.value, env: new Map(out) });
      else if (d.kind === "value") for (const name of patternNames(d.pattern)) out.set(name, { kind: "opaque" });
    }
    return out;
  }

  private choose(x: Extract<VdmExpr, { kind: "if" }>, env: Env, row: Row, depth: number, read: (e: VdmExpr, env: Env) => Truth): Truth {
    return [{ condition: x.condition, then: x.then }, ...x.elseIfs].reduceRight<Truth>((rest, branch) => {
      const taken = this.truth(branch.condition, env, row, depth), then = read(branch.then, env);
      return taken === null ? (then === rest ? then : null) : taken ? then : rest;
    }, read(x.else, env));
  }

  private matches(subject: VdmExpr, pattern: VdmPattern, env: Env, row: Row): Truth {
    const field = this.valueField(this.term(subject, env));
    switch (pattern.kind) {
      case "ignore":
      case "identifier": return true;
      case "quote": return field === null ? null : this.is(field, `<${pattern.value}>`, row);
      case "int": return field === null ? null : this.is(field, pattern.value, row);
      case "bool": return field === null ? null : this.is(field, String(pattern.value), row);
      default: return null;
    }
  }

  truth(e: VdmExpr, env: Env, row: Row, depth: number): Truth {
    const term = this.term(e, env);
    if (term.kind === "field") return this.roles.get(term.name)?.kind === "unit" ? this.is(term.name, "true", row) : null;
    if (term.kind !== "expr") return null;
    const { expr: x, env: at } = term;
    switch (x.kind) {
      case "bool": return x.value;
      case "unary": return x.operator === "Not" ? negate(this.truth(x.operand, at, row, depth)) : null;
      case "binary":
        switch (x.operator) {
          case "And": return both(this.truth(x.left, at, row, depth), this.truth(x.right, at, row, depth));
          case "Or": return either(this.truth(x.left, at, row, depth), this.truth(x.right, at, row, depth));
          case "Implies": return implies(this.truth(x.left, at, row, depth), this.truth(x.right, at, row, depth));
          case "Equivalent": return same(this.truth(x.left, at, row, depth), this.truth(x.right, at, row, depth));
          case "Subset":
          case "ProperSubset": return someKey(implies(this.member(x.left, at, row, depth), this.member(x.right, at, row, depth)));
          case "Equals": return this.equal(x.left, x.right, at, row, depth);
          case "NotEqual": return negate(this.equal(x.left, x.right, at, row, depth));
          case "InSet": return this.within(x.left, x.right, at, row, depth);
          case "NotInSet": return negate(this.within(x.left, x.right, at, row, depth));
          default: return null;
        }
      case "forall":
      case "exists": {
        const guard = this.guard(x.binds, at, row, depth);
        if (guard === null) return null;
        const body = this.truth(x.predicate, guard.env, row, depth);
        return x.kind === "forall" ? someKey(implies(guard.holds, body)) : both(guard.holds, body) === true ? true : null;
      }
      case "if": return this.choose(x, at, row, depth, (e2, env2) => this.truth(e2, env2, row, depth));
      case "cases":
        return x.alternatives.reduceRight<Truth>((rest, a) => {
          const hit = this.matches(x.subject, a.pattern, at, row);
          const inner = new Map(at);
          for (const name of patternNames(a.pattern)) inner.set(name, a.pattern.kind === "identifier" ? { kind: "expr", expr: x.subject, env: at } : { kind: "opaque" });
          const result = this.truth(a.result, inner, row, depth);
          return hit === null ? (result === rest ? result : null) : hit ? result : rest;
        }, x.others === null ? null : this.truth(x.others, at, row, depth));
      case "let": return this.truth(x.body, this.letEnv(x, at), row, depth);
      case "apply": {
        const field = this.valueField(term);
        if (field !== null) return this.is(field, "true", row);
        const body = this.inlined(x, at, depth);
        return body === null ? null : this.truth(body.expr, body.env, row, body.depth);
      }
      default: return null;
    }
  }

  private within(item: VdmExpr, set: VdmExpr, env: Env, row: Row, depth: number): Truth {
    const left = this.term(item, env);
    if (left.kind === "key") return this.member(set, env, row, depth);
    const field = this.valueField(left), right = this.term(set, env);
    if (field === null || right.kind !== "expr" || right.expr.kind !== "setEnum") return null;
    return right.expr.members.reduce<Truth>((found, m) => {
      const member = this.term(m, right.env);
      const text = member.kind === "expr" ? this.literal(member.expr) : null;
      return either(found, text === null ? null : this.is(field, text, row));
    }, false);
  }

  private guard(binds: readonly VdmBind[], env: Env, row: Row, depth: number): { readonly holds: Truth; readonly env: Env } | null {
    let holds: Truth = true;
    const inner = new Map(env);
    for (const bind of binds) {
      if (bind.kind !== "set") return null;
      holds = both(holds, this.member(bind.set, env, row, depth));
      for (const pattern of bind.patterns) {
        if (pattern.kind === "identifier") inner.set(pattern.name, { kind: "key" });
        else for (const name of patternNames(pattern)) inner.set(name, { kind: "opaque" });
      }
    }
    return { holds, env: inner };
  }

  clauses(clause: Clause): Clause[] {
    const { expr: e, env, depth } = clause;
    const into = (parts: readonly VdmExpr[]): Clause[] => parts.flatMap((expr) => this.clauses({ expr, env, depth }));
    if (e.kind === "variable") {
      const term = this.term(e, env);
      return term.kind === "expr" ? this.clauses({ expr: term.expr, env: term.env, depth }) : [clause];
    }
    if (e.kind === "binary" && e.operator === "And") return into([e.left, e.right]);
    if (e.kind === "binary" && e.operator === "Implies" && e.right.kind === "binary" && e.right.operator === "And") return into([{ ...e, right: e.right.left }, { ...e, right: e.right.right }]);
    if (e.kind === "forall" && e.predicate.kind === "binary" && e.predicate.operator === "And") return into([{ ...e, predicate: e.predicate.left }, { ...e, predicate: e.predicate.right }]);
    if (e.kind === "let") return this.clauses({ expr: e.body, env: this.letEnv(e, env), depth });
    const body = this.inlined(e, env, depth);
    return body === null ? [clause] : this.clauses(body);
  }

  mentions({ expr, env }: Clause): Set<string> {
    const out = new Set<string>();
    const visit = (node: unknown, at: Env): void => {
      if (Array.isArray(node)) {
        for (const item of node) visit(item, at);
        return;
      }
      if (node === null || typeof node !== "object") return;
      const e = node as VdmExpr;
      if (e.kind === "variable" || e.kind === "field") {
        const bound = e.kind === "variable" ? at.get(e.name) : undefined;
        if (bound?.kind === "expr") visit(bound.expr, bound.env);
        const term = this.term(e, at);
        if (term.kind === "field") out.add(term.name);
        if (e.kind === "field") visit(e.object, at);
        return;
      }
      for (const [name, value] of Object.entries(node)) if (name !== "type") visit(value, at);
    };
    visit(expr, env);
    return out;
  }

  crossesKeys(clause: Clause): boolean {
    const visit = (node: unknown): boolean => {
      if (Array.isArray(node)) return node.some(visit);
      if (node === null || typeof node !== "object") return false;
      const e = node as VdmExpr;
      if (e.kind === "apply" && e.rootKind === "function") return true;
      if (e.kind === "binary" && (e.operator === "InSet" || e.operator === "NotInSet") && e.left.kind !== "variable") return true;
      return Object.entries(node).some(([name, value]) => name !== "type" && visit(value));
    };
    return clause.depth > 0 || visit(clause.expr);
  }

  cells(field: string): readonly Cell[] {
    const role = this.roles.get(field)!;
    const literals = [...this.literals.get(field) ?? []].sort();
    const named = literals.map((text): Cell => ({ kind: "literal", text }));
    const open = role.value === null || !this.covered(role.value, new Set(literals));
    return [...(role.kind === "keyed" ? [{ kind: "absent" } as const] : []), ...named, ...(open ? [{ kind: "other" } as const] : [])];
  }

  private covered(type: VdmType, literals: ReadonlySet<string>): boolean {
    const t = this.resolve(type);
    switch (t.kind) {
      case "quote": return literals.has(`<${t.value}>`);
      case "bool": return literals.has("true") && literals.has("false");
      case "optional": return literals.has("nil") && this.covered(t.type, literals);
      case "union": return t.types.every((x) => this.covered(x, literals));
      default: return false;
    }
  }
}

function patternNames(p: VdmPattern): string[] {
  switch (p.kind) {
    case "identifier": return [p.name];
    case "record": return p.fields.flatMap(patternNames);
    case "tuple": return p.items.flatMap(patternNames);
    case "ignore":
    case "quote":
    case "int":
    case "bool":
    case "unsupported": return [];
    default: return assertNever(p);
  }
}

function fieldsOf(d: StateOwner): readonly VdmField[] {
  return d.category === "state" ? d.fields : d.type.kind === "record" ? d.type.fields : [];
}

function isUnit(reader: Reader, type: VdmType): boolean {
  const t = reader.resolve(type);
  return t.kind === "optional" || t.kind === "bool" || t.kind === "quote" || (t.kind === "union" && t.types.every((x) => isUnit(reader, x)));
}

function keyOf(reader: Reader, type: VdmType): { readonly key: string; readonly nominal: boolean } {
  let at = type;
  for (;;) {
    if (at.kind !== "ref") return { key: JSON.stringify(at), nominal: false };
    const next = reader.alias(at);
    if (next === null) return { key: `${at.module}\`${at.name}`, nominal: true };
    at = next;
  }
}

class Groups {
  private readonly parent = new Map<string, string>();

  constructor(names: Iterable<string>) {
    for (const n of names) this.parent.set(n, n);
  }

  find(n: string): string {
    const up = this.parent.get(n)!;
    return up === n ? n : this.find(up);
  }

  join(names: Iterable<string>): void {
    const [first, ...rest] = names;
    if (first !== undefined) for (const n of rest) this.parent.set(this.find(n), this.find(first));
  }

  list(): string[][] {
    return [...Map.groupBy(this.parent.keys(), (n) => this.find(n)).values()];
  }
}

interface Table {
  readonly fields: readonly string[];
  readonly illegal: readonly Row[];
}

type Domains = ReadonlyMap<string, readonly Cell[]>;

const sizeOf = (fields: readonly string[], domains: Domains): number => fields.reduce((n, f) => n * domains.get(f)!.length, 1);

function* rows(fields: readonly string[], domains: Domains): Generator<Row> {
  const [field, ...rest] = fields;
  if (field === undefined) {
    yield new Map();
    return;
  }
  for (const cell of domains.get(field)!) for (const tail of rows(rest, domains)) yield new Map([[field, cell], ...tail]);
}

const sameCell = (a: Cell | undefined, b: Cell): boolean =>
  a !== undefined && a.kind === b.kind && (a.kind !== "literal" || b.kind !== "literal" || a.text === b.text);

const hits = (table: Table, row: Row): boolean => table.illegal.some((bad) => [...bad].every(([field, cell]) => sameCell(row.get(field), cell)));

const isPresent = (cell: Cell): boolean => cell.kind !== "absent";

const admits = (domains: Domains, row: Row): boolean => [...row].every(([field, cell]) => domains.get(field)!.some((c) => sameCell(c, cell)));

function rootsOf(fields: readonly string[], tables: readonly Table[], domains: Domains): string[] {
  const reach = new Map(fields.map((f) => [f, new Set([f])]));
  for (const table of tables) {
    for (const from of table.fields) for (const to of table.fields) {
      if (from === to) continue;
      const others = table.fields.filter((f) => f !== from && f !== to);
      const required = sizeOf(others, domains) * domains.get(from)!.filter(isPresent).length;
      const excluded = table.illegal.filter((row) => isPresent(row.get(from)!) && !isPresent(row.get(to)!)).length;
      if (required > 0 && excluded === required) reach.get(from)!.add(to);
    }
  }
  for (const via of fields) for (const from of fields) if (reach.get(from)!.has(via)) for (const to of reach.get(via)!) reach.get(from)!.add(to);
  return fields.filter((f) => fields.every((g) => reach.get(g)!.has(f)));
}

function describe(row: Row, domains: Domains): string {
  const shown = (field: string, cell: Cell): string => {
    if (cell.kind === "literal") return `${field} = ${cell.text}`;
    return domains.get(field)!.some((c) => c.kind === "literal") ? `${field} = another value` : field;
  };
  const present = [...row].flatMap(([field, cell]) => (cell.kind === "absent" ? [] : [shown(field, cell)]));
  const missing = [...row].flatMap(([field, cell]) => (cell.kind === "absent" ? [field] : []));
  return present.length === 0 ? `none of ${missing.join(", ")}` : `${present.join(" and ")}${missing.length === 0 ? "" : ` without ${missing.join(", ")}`}`;
}

type Count =
  | { readonly kind: "counted"; readonly total: number; readonly legal: number; readonly examples: readonly string[]; readonly fields: readonly string[] }
  | { readonly kind: "entangled"; readonly combinations: number; readonly fields: readonly string[] };

function count(fields: readonly string[], tables: readonly Table[], domains: Domains, keyed: boolean, rooted: boolean): Count {
  const live = tables.map((t) => ({ ...t, illegal: t.illegal.filter((row) => admits(domains, row)) })).filter((t) => t.illegal.length > 0);
  const open = fields.filter((f) => domains.get(f)!.length > 1);
  const groups = new Groups(open);
  for (const t of live) groups.join(t.fields.filter((f) => open.includes(f)));
  let total = 1, legal = 1;
  const examples: string[] = [];
  const involved: string[] = [];
  const fixed = new Map(fields.filter((f) => !open.includes(f)).map((f) => [f, domains.get(f)![0]!] as const));
  for (const group of groups.list()) {
    const mine = live.filter((t) => t.fields.some((f) => group.includes(f)));
    const size = sizeOf(group, domains);
    if (mine.length === 0) continue;
    if (size > TABLE_LIMIT) return { kind: "entangled", combinations: size, fields: group };
    total *= size;
    involved.push(...group);
    const bad = [...rows(group, domains)].filter((row) => mine.some((t) => hits(t, new Map([...fixed, ...row]))));
    legal *= size - bad.length;
    const weight = (row: Row): number => [...row.values()].filter(isPresent).length;
    examples.push(...bad.filter((row) => weight(row) > 0).sort((a, b) => weight(a) - weight(b)).slice(0, EXAMPLES).map((row) => describe(row, domains)));
  }
  const empty = keyed && !rooted ? 1 : 0;
  return { kind: "counted", total: total - empty, legal: legal - empty, examples: examples.slice(0, EXAMPLES), fields: fields.filter((f) => involved.includes(f)) };
}

function envOf(d: StateOwner, fields: readonly VdmField[]): Env | null {
  const pattern = d.invSource?.pattern;
  if (pattern === undefined) return new Map();
  if (pattern.kind === "identifier") return new Map([[pattern.name, { kind: "self" }]]);
  if (pattern.kind !== "record") return null;
  return new Map(pattern.fields.flatMap((p, i) => (p.kind === "identifier" ? [[p.name, { kind: "field", name: fields[i]!.name }] as const] : [])));
}

function ownerFindings(project: VdmProject, d: StateOwner): SpaceFinding[] {
  const fields = fieldsOf(d);
  const env = envOf(d, fields);
  if (fields.length < 2 || env === null) return [];
  const roles = new Map<string, FieldRole>();
  const reader = new Reader(project, roles);
  for (const f of fields) {
    const t = reader.resolve(f.type);
    if (t.kind === "map" || t.kind === "inmap") roles.set(f.name, { kind: "keyed", ...keyOf(reader, t.from), value: t.to });
    else if (t.kind === "set" || t.kind === "set1") roles.set(f.name, { kind: "keyed", ...keyOf(reader, t.element), value: null });
    else if (isUnit(reader, f.type)) roles.set(f.name, { kind: "unit", value: f.type });
  }
  const clauses = d.invSource === null ? [] : reader.clauses({ expr: d.invSource.expression, env, depth: 0 }).map((clause) => ({ clause, mentions: reader.mentions(clause) }));
  for (const { clause } of clauses) {
    reader.truth(clause.expr, clause.env, new Map(), clause.depth);
    for (const [a, b] of reader.sharedKeys(clause)) {
      const from = roles.get(a), to = roles.get(b);
      if (from?.kind !== "keyed" || to?.kind !== "keyed" || from.key === to.key) continue;
      const [keep, drop] = from.nominal ? [from, to] : [to, from];
      for (const [name, role] of roles) if (role.kind === "keyed" && role.key === drop.key) roles.set(name, { ...role, key: keep.key, nominal: keep.nominal });
    }
  }
  return [...Map.groupBy(roles, ([, role]) => (role.kind === "unit" ? null : role.key))].flatMap(([key, entries]) =>
    clusterFindings(d, key, entries, reader, clauses.map((c) => ({ clause: c.clause, fields: entries.map(([name]) => name).filter((name) => c.mentions.has(name)) }))));
}

function clusterFindings(d: StateOwner, key: string | null, entries: readonly (readonly [string, FieldRole])[], reader: Reader, clauses: readonly { readonly clause: Clause; readonly fields: readonly string[] }[]): SpaceFinding[] {
  const names = entries.map(([name]) => name);
  if (names.length < 2) return [];
  const domains = new Map(names.map((name) => [name, reader.cells(name)] as const));
  const tabulate = (c: (typeof clauses)[number]): Table =>
    ({ fields: c.fields, illegal: sizeOf(c.fields, domains) > TABLE_LIMIT ? [] : [...rows(c.fields, domains)].filter((row) => reader.truth(c.clause.expr, c.clause.env, row, c.clause.depth) === false) });
  for (const c of clauses) {
    const [field] = c.fields;
    if (c.fields.length !== 1 || field === undefined) continue;
    const banned = tabulate(c).illegal.map((row) => row.get(field)!);
    domains.set(field, domains.get(field)!.filter((cell) => !banned.some((b) => sameCell(b, cell))));
  }
  const relating = clauses.filter((c) => c.fields.length > 1);
  const tables = relating.map(tabulate);
  const judged = tables.filter((t) => t.illegal.length > 0);
  const nominal = entries[0]![1].kind === "keyed" && entries[0]![1].nominal;
  const shown = nominal ? key!.slice(key!.indexOf("`") + 1) : null;
  const linked = new Groups(names);
  for (const t of judged) linked.join(t.fields);
  const partition = d.category === "type" && entries.every(([, role]) => role.kind === "keyed" && role.value === null);
  const findings: SpaceFinding[] = [];
  const measure = (fieldsHere: readonly string[], limits: Domains, rooted: boolean): void => {
    const counted = count(fieldsHere, judged.filter((t) => t.fields.every((f) => fieldsHere.includes(f))), limits, key !== null, rooted);
    if (counted.kind === "entangled") findings.push({ kind: "entangled", fields: counted.fields, combinations: counted.combinations });
    else if (counted.legal < counted.total) findings.push({ kind: "illegal", key: key === null ? { kind: "owner" } : { kind: "entry", name: shown }, fields: counted.fields, legal: counted.legal, illegal: counted.total - counted.legal, examples: counted.examples, partition });
  };
  if (key === null) measure(names, domains, true);
  else {
    for (const group of linked.list().filter((g) => g.length > 1)) {
      const here = names.filter((n) => group.includes(n));
      const roots = rootsOf(here, judged.filter((t) => t.fields.every((f) => here.includes(f))), domains);
      const limits = new Map([...domains].map(([name, cells]) => [name, roots.includes(name) ? cells.filter(isPresent) : cells] as const));
      measure(here, limits, roots.length > 0);
      if (roots.length > 1) findings.push({ kind: "copresent", key: shown, fields: roots });
    }
    if (d.category === "state" && nominal) {
      const mentioned = new Groups(names);
      for (const c of relating) mentioned.join(c.fields);
      const groups = mentioned.list();
      if (groups.length > 1) findings.push({ kind: "unrelated", key: shown!, groups });
    }
  }
  if (!findings.some((f) => f.kind === "illegal" || f.kind === "entangled")) {
    const unjudged = relating.filter((c, i) => tables[i]!.illegal.length === 0 && reader.crossesKeys(c.clause));
    const involved = names.filter((n) => unjudged.some((c) => c.fields.includes(n)));
    if (involved.length > 0) findings.push({ kind: "unjudged", fields: involved });
  }
  return findings;
}

export function stateSpaces(project: VdmProject, module: VdmModule): OwnerSpace[] {
  return module.definitions.flatMap((d) => {
    if (d.category !== "type" && d.category !== "state") return [];
    const findings = ownerFindings(project, d);
    return findings.length === 0 ? [] : [{ owner: d, findings }];
  });
}
