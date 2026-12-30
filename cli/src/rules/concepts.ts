import { type QuintModule, compiledIrOf } from "../compile/quint";
import { type VdmDefinition, type VdmModule, type VdmProject, vdmPosition } from "../compile/vdm";
import { type Concepts, conceptsOf, typeKey } from "../concepts";
import { type Diagnostic, type Subject, diag } from "../diag";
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
    const open = group.filter((a) => group.some((b) => a !== b && !usesType(a.module, b.module, name) && !usesType(b.module, a.module, name) &&
      concepts.relate(typeKey(a.module.name, name), typeKey(b.module.name, name)) === "unstated"));
    const first = open[0];
    if (first === undefined) continue;
    out.push(diag("hint.concept-homonym", i.subjectOf(first.module.name), vdmPosition(first.definition.location),
      `type name ${name} is declared independently in ${open.map((d) => d.module.name).join(", ")}; if it is one concept, import it from its owner or write '-- @same-as: <module>\`${name}' (or '@subset-of') above one declaration; if not, rename it or write '-- @distinct-from: <module>\`${name}'`, "info"));
  }
  return out;
}

function relationRules(i: ConceptInput, concepts: Concepts): Diagnostic[] {
  return concepts.annotated.flatMap(({ module, definition, notes }) => {
    const report = (message: string): Diagnostic => diag("hint.concept-relation", i.subjectOf(module.name), vdmPosition(definition.location), message, "info");
    if (definition.category !== "type") return [report(`a concept relation is written above the ${definition.category} definition here, but it only applies to a type definition`)];
    const key = typeKey(module.name, definition.name);
    return [
      ...notes.malformed.map((text) => report(`${key}: cannot read '${text}'; write '-- @same-as: <module>\`<Type>', '@subset-of' or '@distinct-from', separating several targets with commas`)),
      ...notes.claims.flatMap((claim) =>
        claim.target === key
          ? [report(`${key}: @${claim.relation} names the type itself`)]
          : !concepts.types.has(claim.target)
            ? [report(`${key}: @${claim.relation} names ${claim.target}, but no module declares that type`)]
            : concepts.contradicts(key, claim)
              ? [report(`${key}: @distinct-from ${claim.target} contradicts another annotation or type alias that relates the two`)]
              : []),
    ];
  });
}

interface Typedef {
  readonly key: string | null;
  readonly type: JsonObject;
}

interface Meeting {
  readonly left: string;
  readonly right: string;
  readonly stated: boolean;
  readonly sites: Map<string, Set<string>>;
}

const FIRST_ARGUMENT: ReadonlySet<string> = new Set(["filter", "put", "set", "setBy", "with", "tail", "append", "slice", "replaceAt", "select"]);
const JOINED: ReadonlySet<string> = new Set(["Set", "List", "union", "intersect", "exclude", "concat"]);
const MATCHED: ReadonlySet<string> = new Set([...JOINED, "assign", "eq", "neq", "subseteq"]);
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

  private unfold(type: JsonObject | null): { readonly keys: readonly string[]; readonly type: JsonObject } | null {
    const keys: string[] = [];
    let at = type;
    while (at?.kind === "const") {
      const target = id(this.table[String(id(at))]);
      const def = target === null ? undefined : this.typedefs.get(target);
      if (def === undefined) return null;
      if (def.key !== null) keys.push(def.key);
      at = def.type;
    }
    return at === null ? null : { keys, type: at };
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

  private firstKnown(nodes: readonly Json[]): JsonObject | null {
    for (const node of nodes) {
      const type = this.infer(node);
      if (type !== null) return type;
    }
    return null;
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
        const elem = this.firstKnown(args);
        return elem === null ? null : { kind: op === "Set" ? "set" : "list", elem };
      }
      case "union":
      case "intersect":
      case "exclude":
      case "concat":
        return this.firstKnown(args);
      case "ite":
        return this.firstKnown(args.slice(1));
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
        const pair = this.fields(op === "Map" ? first : this.part(first, "elem"));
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
          result ??= branch;
        }
        return result;
      }
      default:
        return null;
    }
  }

  private visit(node: Json | undefined): void {
    const list = array(node);
    if (list !== null) return list.forEach((x) => this.visit(x));
    const n = object(node);
    if (n === null) return;
    if (n.kind === "def") {
      const annotation = object(n.typeAnnotation), expr = object(n.expr);
      if (annotation?.kind === "oper") this.meet(this.infer(expr?.expr), object(annotation.res), String(n.name));
      else if (annotation !== null) this.meet(this.infer(expr ?? undefined), annotation, String(n.name));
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
    this.infer(n);
    const d = this.declarationOf(n);
    if (d !== null) {
      const annotation = object(d.typeAnnotation), params = array(object(d.expr)?.params) ?? [];
      const expected = annotation?.kind === "oper" ? array(annotation.args) ?? [] : params.map((p) => object(p)?.typeAnnotation ?? null);
      args.forEach((a, i) => this.meet(this.infer(a), object(expected[i]), String(n.opcode)));
    } else this.meetBuiltin(n.opcode, args);
    this.visit(args);
  }

  private meetBuiltin(op: string, args: readonly Json[]): void {
    const [first, second, third] = args.slice(0, 3).map((a) => this.infer(a));
    if (MATCHED.has(op)) {
      const known = this.firstKnown(args);
      for (const a of args) this.meet(this.infer(a), known, op);
      return;
    }
    switch (op) {
      case "ite":
        return this.meet(second ?? null, third ?? null, op);
      case "in":
        return this.meet(first ?? null, this.part(second ?? null, "elem"), op);
      case "contains":
      case "append":
        return this.meet(second ?? null, this.part(first ?? null, "elem"), op);
      case "get":
      case "setBy":
        return this.meet(second ?? null, this.part(first ?? null, "arg"), op);
      case "put":
      case "set":
        this.meet(second ?? null, this.part(first ?? null, "arg"), op);
        return this.meet(third ?? null, this.part(first ?? null, "res"), op);
      case "with":
        return this.meet(third ?? null, this.fields(first ?? null).get(text(args[1]) ?? "") ?? null, op);
    }
  }

  private meet(a: JsonObject | null, b: JsonObject | null, through: string): void {
    if (a === b) return;
    const x = this.unfold(a), y = this.unfold(b);
    if (x === null || y === null || x.type.kind !== y.type.kind) return;
    switch (x.type.kind) {
      case "str":
      case "int":
        return this.judge(x.keys, y.keys, through);
      case "set":
      case "list":
        return this.meet(object(x.type.elem), object(y.type.elem), through);
      case "fun":
        this.meet(object(x.type.arg), object(y.type.arg), through);
        return this.meet(object(x.type.res), object(y.type.res), through);
      case "rec":
      case "tup":
      case "sum": {
        const other = this.fields(y.type);
        for (const [name, type] of this.fields(x.type)) this.meet(type, other.get(name) ?? null, through);
      }
    }
  }

  private judge(xs: readonly string[], ys: readonly string[], through: string): void {
    const left = xs[0], right = ys[0];
    if (left === undefined || right === undefined) return;
    const [leftModule, leftName] = left.split("`"), [rightModule, rightName] = right.split("`");
    if (leftModule === rightModule) return;
    const related = xs.flatMap((x) => ys.map((y) => this.concepts.relate(x, y)));
    if (related.some((r) => r === "same" || r === "subset")) return;
    const stated = related.includes("distinct");
    if (!stated && leftName === rightName) return;
    const key = [left, right].sort().join(" ");
    const meeting = this.found.get(key) ?? { left, right, stated, sites: new Map<string, Set<string>>() };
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
    const where = [...m.sites].map(([name, operators]) => `${name} (through ${[...operators].join(", ")})`).join(", ");
    const why = m.stated
      ? "which are annotated as distinct concepts"
      : `but no relation between the two is stated; if they are one concept, write '-- @same-as: ${m.right}' (or '@subset-of') above ${m.left}, otherwise pass the value the contract asks for`;
    return diag("hint.concept-flow", i.behaviorSubjectOf(q), at, `${q.name} uses ${m.left} and ${m.right} as the same value in ${where}, ${why}`, "info");
  }));
}

export function conceptRules(i: ConceptInput): Diagnostic[] {
  const concepts = conceptsOf(i.project);
  return [...homonymRules(i, concepts), ...relationRules(i, concepts), ...flowRules(i, concepts)];
}
