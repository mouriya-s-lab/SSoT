import { type QuintModule, compiledIrOf } from "../compile/quint";
import { type VdmDefinition, type VdmModule, type VdmProject, vdmPosition } from "../compile/vdm";
import { type Concepts, conceptsOf, typeKey } from "../concepts";
import { type Diagnostic, type Subject, assertNever, diag } from "../diag";
import { type Json, type JsonObject, array, id, object } from "../quint-ir";

export interface ConceptInput {
  readonly project: VdmProject;
  readonly behavior: readonly QuintModule[];
  readonly subjectOf: (module: string) => Subject;
  readonly behaviorSubjectOf: (q: QuintModule) => Subject;
}

interface Declared {
  readonly module: VdmModule;
  readonly definition: Extract<VdmDefinition, { category: "type" }>;
}

function usesType(consumer: VdmModule, owner: VdmModule, name: string): boolean {
  return consumer.references.includes(typeKey(owner.name, name)) ||
    consumer.imports.some((i) => i.module === owner.name && i.items.some((item) => item.kind === "type" && item.name === name));
}

function homonymRules(i: ConceptInput, concepts: Concepts): Diagnostic[] {
  const byName = new Map<string, Declared[]>();
  for (const module of i.project.modules)
    for (const definition of module.definitions) {
      if (definition.category !== "type") continue;
      const group = byName.get(definition.name);
      if (group === undefined) byName.set(definition.name, [{ module, definition }]);
      else group.push({ module, definition });
    }
  const out: Diagnostic[] = [];
  for (const [name, group] of byName) {
    const keys = group.map((d) => typeKey(d.module.name, name));
    const settled = (a: string, b: string): boolean =>
      concepts.passing(a, b) !== "unstated" || keys.some((owner) => concepts.definedFrom(a, owner) && concepts.definedFrom(b, owner));
    const open = group.filter((a, i) => group.some((b, j) => i !== j && !usesType(a.module, b.module, name) && !usesType(b.module, a.module, name) && !settled(keys[i]!, keys[j]!)));
    const first = open[0];
    if (first === undefined) continue;
    out.push(diag("hint.concept-homonym", i.subjectOf(first.module.name), vdmPosition(first.definition.location),
      `type name ${name} is declared independently in ${open.map((d) => d.module.name).join(", ")}; if it is one concept, import it from its owner or write '-- @same-as: <module>\`${name}' (or '@subset-of') above one declaration; if not, rename it or write '-- @distinct-from: <module>\`${name}'`, "info"));
  }
  return out;
}

function relationRules(i: ConceptInput, concepts: Concepts): Diagnostic[] {
  return concepts.annotated.flatMap(({ module, definition, notes }) => {
    const subject = i.subjectOf(module.name), at = vdmPosition(definition.location);
    const reject = (message: string): Diagnostic => diag("spec.concept-relation", subject, at, message);
    if (definition.category !== "type") return [reject(`a concept relation is written above the ${definition.category} definition here, but it only applies to a type definition`)];
    const key = typeKey(module.name, definition.name);
    return [
      ...notes.malformed.map((text) => reject(`${key}: cannot read '${text}'; write '-- @same-as: <module>\`<Type>', '@subset-of' or '@distinct-from', separating several targets with commas`)),
      ...notes.claims.flatMap((claim) => {
        if (claim.target === key) return [reject(`${key}: @${claim.relation} names the type itself`)];
        if (!concepts.types.has(claim.target)) return [reject(`${key}: @${claim.relation} names ${claim.target}, but no module declares that type`)];
        switch (claim.relation) {
          case "same-as":
            return [];
          case "subset-of":
            return concepts.mutualSubset(key, claim.target)
              ? [diag("hint.concept-relation", subject, at, `${key} and ${claim.target} are each a subset of the other, so they are treated as the same concept; if that is intended, write '-- @same-as: ${claim.target}' instead`, "info")]
              : [];
          case "distinct-from": {
            const conflict = concepts.conflict(key, claim.target);
            if (conflict === null) return [];
            switch (conflict.kind) {
              case "related":
                return [reject(`${key}: @distinct-from ${claim.target} contradicts another annotation or type alias that relates the two`)];
              case "shared-subset":
                return [reject(`${key}: @distinct-from ${claim.target} says the two share no value, but ${conflict.type} is a subset of both`)];
              default:
                return assertNever(conflict);
            }
          }
          default:
            return assertNever(claim.relation);
        }
      }),
    ];
  });
}

interface Typedef {
  readonly key: string | null;
  readonly type: JsonObject;
}

type Mixing = "distinct" | "merged" | "narrows" | "unstated";
type Meet = "pass" | "compare";

interface Meeting {
  readonly left: string;
  readonly right: string;
  readonly mixing: Mixing;
  readonly sites: Map<string, Set<string>>;
}

const FIRST_ARGUMENT: ReadonlySet<string> = new Set(["filter", "put", "set", "setBy", "with", "tail", "append", "slice", "replaceAt", "select", "exclude"]);
const MERGED: ReadonlySet<string> = new Set(["Set", "List", "Map", "union", "concat", "ite", "matchVariant"]);
const COMPARED: ReadonlySet<string> = new Set(["eq", "neq", "subseteq", "intersect", "exclude"]);
const ELEMENT: ReadonlySet<string> = new Set(["oneOf", "chooseSome", "getOnlyElement", "flatten", "nth", "head"]);
const OVER_ELEMENTS: ReadonlySet<string> = new Set(["map", "filter", "exists", "forall", "mapBy", "select"]);

const row = (fields: readonly { readonly fieldName: string; readonly fieldType: Json }[]): JsonObject => ({ kind: "row", fields, other: { kind: "empty" } });
const text = (x: Json | undefined): string | null => {
  const value = object(x)?.value;
  return typeof value === "string" ? value : null;
};

const namesType = (x: Json | undefined): boolean => {
  const n = object(x);
  return n !== null ? n.kind === "const" || Object.values(n).some(namesType) : (array(x) ?? []).some(namesType);
};

class Meetings {
  readonly found = new Map<string, Meeting>();
  private readonly table: JsonObject;
  private readonly typedefs = new Map<number, Typedef>();
  private readonly definitions = new Map<number, JsonObject>();
  private readonly bound = new Map<number, JsonObject | null>();
  private readonly inferred = new Map<number, JsonObject | null>();
  private readonly declarations: readonly Json[];
  private site = "";

  constructor(q: QuintModule, generated: ReadonlySet<string>, private readonly concepts: Concepts) {
    const root = object(compiledIrOf<Json>(q));
    this.table = object(root?.table) ?? {};
    let own: readonly Json[] = [];
    for (const entry of array(root?.modules) ?? []) {
      const m = object(entry);
      if (typeof m?.name !== "string") continue;
      const declarations = array(m.declarations) ?? [];
      if (m.name === q.name) own = declarations;
      for (const declaration of declarations) {
        const d = object(declaration), type = object(d?.type);
        if (d?.kind === "def" && typeof d.id === "number") this.definitions.set(d.id, d);
        if (d?.kind !== "typedef" || typeof d.id !== "number" || typeof d.name !== "string" || type === null) continue;
        this.typedefs.set(d.id, { key: generated.has(m.name) ? typeKey(m.name, d.name) : null, type });
      }
    }
    this.declarations = own;
  }

  collect(): readonly Meeting[] {
    for (const declaration of this.declarations) {
      const name = object(declaration)?.name;
      this.site = typeof name === "string" ? name : "";
      this.visit(declaration);
    }
    return [...this.found.values()];
  }

  private declarationOf(node: JsonObject): JsonObject | null {
    const entry = object(this.table[String(id(node))]);
    return this.definitions.get(id(entry ?? undefined) ?? -1) ?? entry;
  }

  private enter(node: JsonObject): void {
    const d = object(node.opdef), at = id(node.opdef);
    if (d !== null && at !== null) this.definitions.set(at, d);
  }

  private unfold(type: JsonObject | null): { readonly concepts: readonly string[]; readonly type: JsonObject } | null {
    let concept: string | null = null;
    let at = type;
    while (at?.kind === "const") {
      const target = id(this.table[String(id(at))]);
      const def = target === null ? undefined : this.typedefs.get(target);
      if (def === undefined) return null;
      concept ??= def.key;
      at = def.type;
    }
    if (at === null) return null;
    const joined = at.kind === "joined" ? object(at.type) : null;
    return joined === null
      ? { concepts: concept === null ? [] : [concept], type: at }
      : { concepts: (array(at.concepts) ?? []).filter((c) => typeof c === "string"), type: joined };
  }

  private outermost(concepts: readonly string[], within: (a: string, b: string) => boolean): readonly string[] {
    return [...new Set(concepts)].filter((c, _, all) => !all.some((d) => d !== c && within(c, d) && (!within(d, c) || d < c))).sort();
  }

  private join(a: JsonObject | null, b: JsonObject | null, within: (a: string, b: string) => boolean): JsonObject | null {
    if (a === null || a === b) return b;
    if (b === null) return a;
    const x = this.unfold(a), y = this.unfold(b);
    if (x === null || y === null || x.type.kind !== y.type.kind) return null;
    const inner = (name: "elem" | "arg" | "res"): JsonObject | null => this.join(object(x.type[name]), object(y.type[name]), within);
    switch (x.type.kind) {
      case "str":
      case "int":
        return { kind: "joined", concepts: this.outermost([...x.concepts, ...y.concepts], within), type: x.type };
      case "set":
      case "list":
        return { kind: x.type.kind, elem: inner("elem") };
      case "fun":
        return { kind: "fun", arg: inner("arg"), res: inner("res") };
      case "rec":
      case "tup":
      case "sum": {
        const left = this.fields(x.type), right = this.fields(y.type);
        return {
          kind: x.type.kind,
          fields: row([...new Set([...left.keys(), ...right.keys()])].map((name) => ({ fieldName: name, fieldType: this.join(left.get(name) ?? null, right.get(name) ?? null, within) }))),
        };
      }
      default:
        return a;
    }
  }

  private widest(nodes: readonly Json[]): JsonObject | null {
    return nodes.reduce<JsonObject | null>((type, node) => this.join(type, this.infer(node), this.concepts.within), null);
  }

  private part(type: JsonObject | null, name: "elem" | "arg" | "res"): JsonObject | null {
    return object(this.unfold(type)?.type[name]);
  }

  private fields(type: JsonObject | null): ReadonlyMap<string, JsonObject | null> {
    const fields = array(object(this.unfold(type)?.type.fields)?.fields) ?? [];
    return new Map(fields.flatMap((entry) => {
      const f = object(entry);
      return typeof f?.fieldName === "string" ? [[f.fieldName, object(f.fieldType)] as const] : [];
    }));
  }

  private apply(node: Json | undefined, args: readonly (JsonObject | null)[]): JsonObject | null {
    const lambda = object(node);
    if (lambda?.kind !== "lambda") return null;
    (array(lambda.params) ?? []).forEach((param, n) => {
      const at = id(param);
      if (at !== null) this.bound.set(at, args[n] ?? null);
    });
    return this.infer(lambda.expr);
  }

  private infer(node: Json | undefined): JsonObject | null {
    const n = object(node), at = id(n ?? undefined);
    if (n === null || at === null) return null;
    const known = this.inferred.get(at);
    if (known !== undefined) return known;
    const type = this.inferNew(n);
    this.inferred.set(at, type);
    return type;
  }

  private inferNew(n: JsonObject): JsonObject | null {
    if (n.kind === "let") {
      this.enter(n);
      return this.infer(n.expr);
    }
    if (n.kind !== "name" && n.kind !== "app") return null;
    const d = this.declarationOf(n);
    if (d !== null) {
      const annotation = object(d.typeAnnotation);
      if (n.kind === "app") {
        const result = annotation?.kind === "oper" ? object(annotation.res) : null;
        return namesType(result ?? undefined) ? result : this.infer(object(d.expr)?.expr) ?? result;
      }
      if (annotation?.kind === "oper") return null;
      return namesType(annotation ?? undefined) ? annotation : this.bound.get(id(d) ?? -1) ?? this.infer(d.expr) ?? annotation;
    }
    return n.kind === "app" && typeof n.opcode === "string" ? this.inferBuiltin(n.opcode, array(n.args) ?? []) : null;
  }

  private inferBuiltin(op: string, args: readonly Json[]): JsonObject | null {
    const first = this.infer(args[0]);
    if (ELEMENT.has(op)) return this.part(first, "elem");
    if (OVER_ELEMENTS.has(op)) {
      const elem = this.part(first, "elem");
      const result = this.apply(args[1], [elem]);
      if (op === "map") return result === null ? null : { kind: "set", elem: result };
      if (op === "mapBy") return { kind: "fun", arg: elem, res: result };
    }
    if (FIRST_ARGUMENT.has(op)) return first;
    switch (op) {
      case "Set":
      case "List": {
        const elem = this.widest(args);
        return elem === null ? null : { kind: op === "Set" ? "set" : "list", elem };
      }
      case "union":
      case "concat":
        return this.widest(args);
      case "intersect":
        return this.join(first, this.infer(args[1]), (a, b) => this.concepts.within(b, a));
      case "ite":
        return this.widest(args.slice(1));
      case "powerset":
        return first === null ? null : { kind: "set", elem: first };
      case "keys":
        return { kind: "set", elem: this.part(first, "arg") };
      case "get":
        return this.part(first, "res");
      case "setOfMaps":
        return { kind: "set", elem: { kind: "fun", arg: this.part(first, "elem"), res: this.part(this.infer(args[1]), "elem") } };
      case "Map":
      case "setToMap": {
        const pair = this.fields(op === "Map" ? this.widest(args) : this.part(first, "elem"));
        return { kind: "fun", arg: pair.get("0") ?? null, res: pair.get("1") ?? null };
      }
      case "fold":
      case "foldl": {
        const init = this.infer(args[1]);
        this.apply(args[2], [init, this.part(first, "elem")]);
        return init;
      }
      case "Tup":
        return { kind: "tup", fields: row(args.map((a, n) => ({ fieldName: String(n), fieldType: this.infer(a) }))) };
      case "item": {
        const n = object(args[1])?.value;
        return this.fields(first).get(String(Number(n) - 1)) ?? null;
      }
      case "Rec":
        return { kind: "rec", fields: row(args.flatMap((a, n) => (n % 2 === 0 ? [{ fieldName: text(a) ?? "", fieldType: this.infer(args[n + 1]) }] : []))) };
      case "field":
        return this.fields(first).get(text(args[1]) ?? "") ?? null;
      case "matchVariant": {
        const variants = this.fields(first);
        let result: JsonObject | null = null;
        for (let n = 1; n + 1 < args.length; n += 2) {
          const branch = this.apply(args[n + 1], [variants.get(text(args[n]) ?? "") ?? null]);
          result = this.join(result, branch, this.concepts.within);
        }
        return result;
      }
      default:
        return null;
    }
  }

  private visit(node: Json | undefined, merging = false): void {
    const list = array(node);
    if (list !== null) return list.forEach((x) => this.visit(x, merging));
    const n = object(node);
    if (n === null) return;
    if (n.kind === "def") {
      const annotation = object(n.typeAnnotation), expr = object(n.expr);
      if (annotation?.kind === "oper") this.meet(this.infer(expr?.expr), object(annotation.res), String(n.name), "pass");
      else if (annotation !== null) this.meet(this.infer(expr ?? undefined), annotation, String(n.name), "pass");
      return this.visit(n.expr);
    }
    if (n.kind === "lambda") return this.visit(n.expr);
    if (n.kind === "let") {
      this.enter(n);
      this.visit(n.opdef);
      return this.visit(n.expr);
    }
    if (n.kind !== "app" || typeof n.opcode !== "string") return;
    const args = array(n.args) ?? [];
    const type = this.infer(n);
    const d = this.declarationOf(n);
    const merges = d === null && MERGED.has(n.opcode);
    if (merges && !merging) this.mixed(type, n.opcode);
    if (d !== null) {
      const annotation = object(d.typeAnnotation), params = array(object(d.expr)?.params) ?? [];
      const expected = annotation?.kind === "oper" ? array(annotation.args) ?? [] : params.map((p) => object(p)?.typeAnnotation ?? null);
      args.forEach((a, i) => this.meet(this.infer(a), object(expected[i]), String(n.opcode), "pass"));
    } else this.meetBuiltin(n.opcode, args);
    this.visit(args, merges && n.opcode !== "matchVariant");
  }

  private meetBuiltin(op: string, args: readonly Json[]): void {
    const [first = null, second = null, third = null] = args.slice(0, 3).map((a) => this.infer(a));
    if (COMPARED.has(op)) return this.meet(first, second, op, "compare");
    switch (op) {
      case "assign":
        return this.meet(second, first, op, "pass");
      case "in":
        return this.meet(first, this.part(second, "elem"), op, "compare");
      case "contains":
        return this.meet(second, this.part(first, "elem"), op, "compare");
      case "append":
        return this.meet(second, this.part(first, "elem"), op, "pass");
      case "get":
      case "setBy":
        return this.meet(second, this.part(first, "arg"), op, "compare");
      case "set":
        this.meet(second, this.part(first, "arg"), op, "compare");
        return this.meet(third, this.part(first, "res"), op, "pass");
      case "put":
        this.meet(second, this.part(first, "arg"), op, "pass");
        return this.meet(third, this.part(first, "res"), op, "pass");
      case "with":
        return this.meet(third, this.fields(first).get(text(args[1]) ?? "") ?? null, op, "pass");
    }
  }

  private mixed(type: JsonObject | null, through: string): void {
    if (type === null || type.kind === "const") return;
    if (type.kind === "joined") {
      const { concepts } = this.unfold(type)!;
      concepts.forEach((a, n) => concepts.slice(n + 1).forEach((b) => this.record(a, b, this.concepts.passing(a, b) === "distinct" ? "merged" : "unstated", through)));
      return;
    }
    for (const name of ["elem", "arg", "res"] as const) this.mixed(object(type[name]), through);
    for (const field of this.fields(type).values()) this.mixed(field, through);
  }

  private meet(a: JsonObject | null, b: JsonObject | null, through: string, how: Meet): void {
    if (a === b) return;
    const x = this.unfold(a), y = this.unfold(b);
    if (x === null || y === null || x.type.kind !== y.type.kind) return;
    switch (x.type.kind) {
      case "str":
      case "int":
        return this.judge(x.concepts, y.concepts, through, how);
      case "set":
      case "list":
        return this.meet(object(x.type.elem), object(y.type.elem), through, how);
      case "fun":
        this.meet(object(x.type.arg), object(y.type.arg), through, how);
        return this.meet(object(x.type.res), object(y.type.res), through, how);
      case "rec":
      case "tup":
      case "sum": {
        const other = this.fields(y.type);
        for (const [name, type] of this.fields(x.type)) this.meet(type, other.get(name) ?? null, through, how);
      }
    }
  }

  private judge(from: readonly string[], to: readonly string[], through: string, how: Meet): void {
    if (from.length === 0 || to.length === 0) return;
    switch (how) {
      case "pass":
        for (const source of from) {
          const found = to.map((t) => this.concepts.passing(source, t));
          if (found.includes("fits")) continue;
          const mixing = found.includes("narrows") ? "narrows" : found.includes("unstated") ? "unstated" : "distinct";
          this.record(source, to[found.indexOf(mixing)]!, mixing, through);
        }
        return;
      case "compare": {
        const pairs = from.flatMap((a) => to.map((b) => ({ a, b, found: this.concepts.passing(a, b) })));
        if (pairs.some((p) => p.found === "fits" || p.found === "narrows")) return;
        const pair = pairs.find((p) => p.found === "unstated") ?? pairs[0]!;
        return this.record(pair.a, pair.b, pair.found === "distinct" ? "distinct" : "unstated", through);
      }
      default:
        return assertNever(how);
    }
  }

  private record(left: string, right: string, mixing: Mixing, through: string): void {
    const [leftModule, leftName] = left.split("`"), [rightModule, rightName] = right.split("`");
    if (mixing === "unstated" && (leftModule === rightModule || leftName === rightName)) return;
    const pair = mixing === "narrows" ? [left, right] : [left, right].sort();
    const key = `${mixing} ${pair.join(" ")}`;
    const meeting = this.found.get(key) ?? { left, right, mixing, sites: new Map<string, Set<string>>() };
    const operators = meeting.sites.get(this.site) ?? new Set<string>();
    operators.add(through);
    meeting.sites.set(this.site, operators);
    this.found.set(key, meeting);
  }
}

function flowRules(i: ConceptInput, concepts: Concepts): Diagnostic[] {
  const generated = new Set(i.project.modules.map((m) => m.name));
  return i.behavior.flatMap((q) => new Meetings(q, generated, concepts).collect().map((m) => {
    const site = m.sites.keys().next().value;
    const at = q.decls.find((d) => d.name === site)?.at ?? q.at;
    const subject = i.behaviorSubjectOf(q);
    const where = [...m.sites].map(([name, operators]) => `${name} (through ${[...operators].join(", ")})`).join(", ");
    const hint = (message: string): Diagnostic => diag("hint.concept-flow", subject, at, message, "info");
    switch (m.mixing) {
      case "distinct":
        return diag("behavior.concept-mix", subject, at, `${q.name} uses ${m.left} and ${m.right} as the same value in ${where}, but they are annotated as distinct concepts, directly or through a superset; pass the value the contract asks for, or correct the annotation`);
      case "merged":
        return hint(`${q.name} merges ${m.left} and ${m.right} in ${where}, but they are annotated as distinct concepts; confirm that the merged collection is meant to hold both`);
      case "narrows":
        return hint(`${q.name} passes ${m.left} where its subset ${m.right} is expected in ${where}; confirm that a guard or filter has already restricted the value to ${m.right}`);
      case "unstated":
        return hint(`${q.name} uses ${m.left} and ${m.right} as the same value in ${where}, but no relation between the two is stated; if they are one concept, write '-- @same-as: ${m.right}' (or '@subset-of') above ${m.left}, otherwise pass the value the contract asks for`);
      default:
        return assertNever(m.mixing);
    }
  }));
}

export function conceptRules(i: ConceptInput): Diagnostic[] {
  const concepts = conceptsOf(i.project);
  return [...homonymRules(i, concepts), ...relationRules(i, concepts), ...flowRules(i, concepts)];
}
