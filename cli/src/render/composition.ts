import type { QuintModule } from "../compile/quint";
import type { VdmProject } from "../compile/vdm";
import { assertNever } from "../diag";

export type CompositionNode =
  | { readonly kind: "step"; readonly id: string }
  | { readonly kind: "wire"; readonly id: string; readonly type: string }
  | { readonly kind: "contract"; readonly id: string };
export type CompositionEdge =
  | { readonly kind: "put"; readonly step: string; readonly wire: string }
  | { readonly kind: "take"; readonly wire: string; readonly step: string }
  | { readonly kind: "update"; readonly wire: string; readonly step: string }
  | { readonly kind: "call"; readonly step: string; readonly contract: string; readonly operations: readonly string[] }
  | { readonly kind: "read"; readonly contract: string; readonly step: string };
export type UnsupportedStep =
  | { readonly kind: "shape" }
  | { readonly kind: "branch"; readonly index: number }
  | { readonly kind: "nested"; readonly action: string };
export type StepDispatch =
  | { readonly kind: "dispatch" }
  | { readonly kind: "unsupported"; readonly reason: UnsupportedStep };
export interface CompositionDiagram {
  readonly module: string;
  readonly dispatch: StepDispatch;
  readonly contractTypedVars: readonly string[];
  readonly nodes: readonly CompositionNode[];
  readonly edges: readonly CompositionEdge[];
}

type Expr =
  | { readonly kind: "name"; readonly id: number }
  | { readonly kind: "app"; readonly id: number; readonly opcode: string; readonly args: readonly Expr[] }
  | { readonly kind: "lambda"; readonly id: number; readonly params: readonly number[]; readonly expr: Expr }
  | { readonly kind: "let"; readonly id: number; readonly definition: Definition; readonly expr: Expr }
  | { readonly kind: "str"; readonly id: number; readonly value: string }
  | { readonly kind: "int" | "bool"; readonly id: number };
type Definition =
  | { readonly kind: "def"; readonly id: number; readonly name: string; readonly qualifier: string; readonly expr: Expr }
  | { readonly kind: "var"; readonly id: number; readonly name: string; readonly type: string; readonly refs: readonly number[] }
  | { readonly kind: "typedef"; readonly id: number; readonly name: string; readonly refs: readonly number[] }
  | { readonly kind: "param" | "const"; readonly id: number; readonly name: string };
interface IrModule { readonly name: string; readonly declarations: readonly Definition[] }
interface Ir { readonly modules: readonly IrModule[]; readonly table: ReadonlyMap<number, Definition> }
interface Bound { readonly expr: Expr; readonly bindings: Bindings }
type Bindings = ReadonlyMap<number, Bound>;

function record(value: unknown): Readonly<Record<string, unknown>> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) throw new Error("Quint composition projection requires an IR object");
  return value as Readonly<Record<string, unknown>>;
}
function array(value: unknown): readonly unknown[] {
  if (!Array.isArray(value)) throw new Error("Quint composition projection requires an IR array");
  return value;
}
function text(value: unknown): string {
  if (typeof value !== "string") throw new Error("Quint composition projection requires an IR string");
  return value;
}
function number(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value)) throw new Error("Quint composition projection requires an IR integer id");
  return value;
}
function rowName(value: unknown, positional = false): string {
  const row = record(value);
  switch (row.kind) {
    case "empty": return "";
    case "var": return `...${text(row.name)}`;
    case "row": return [...array(row.fields).map((value) => { const field = record(value); return positional ? typeName(field.fieldType) : `${text(field.fieldName)}: ${typeName(field.fieldType)}`; }), rowName(row.other, positional)].filter(Boolean).join(", ");
    default: throw new Error(`unsupported Quint row: ${String(row.kind)}`);
  }
}
function typeName(value: unknown): string {
  const type = record(value);
  switch (type.kind) {
    case "bool": case "int": case "str": return type.kind;
    case "const": case "var": return text(type.name);
    case "set": return `Set[${typeName(type.elem)}]`;
    case "list": return `List[${typeName(type.elem)}]`;
    case "fun": return `(${typeName(type.arg)} -> ${typeName(type.res)})`;
    case "oper": return `(${array(type.args).map(typeName).join(", ")}) => ${typeName(type.res)}`;
    case "rec": return `{ ${rowName(type.fields)} }`;
    case "tup": return `(${rowName(type.fields, true)})`;
    case "sum": return rowName(type.fields);
    case "app": return `${typeName(type.ctor)}[${array(type.args).map(typeName).join(", ")}]`;
    default: throw new Error(`unsupported Quint type: ${String(type.kind)}`);
  }
}
function typeRefs(value: unknown, out: number[] = []): number[] {
  if (Array.isArray(value)) value.forEach((item) => typeRefs(item, out));
  else if (value !== null && typeof value === "object") {
    const node = record(value);
    if (node.kind === "const" && typeof node.id === "number") out.push(node.id);
    Object.values(node).forEach((item) => typeRefs(item, out));
  }
  return out;
}
function expression(value: unknown): Expr {
  const expr = record(value), id = number(expr.id);
  switch (expr.kind) {
    case "name": return { kind: "name", id };
    case "app": return { kind: "app", id, opcode: text(expr.opcode), args: array(expr.args).map(expression) };
    case "lambda": return { kind: "lambda", id, params: array(expr.params).map((param) => number(record(param).id)), expr: expression(expr.expr) };
    case "let": {
      const def = definition(expr.opdef);
      if (!def || def.kind !== "def") throw new Error("Quint let is missing a definition");
      return { kind: "let", id, definition: def, expr: expression(expr.expr) };
    }
    case "str": return { kind: "str", id, value: text(expr.value) };
    case "int": case "bool": return { kind: expr.kind, id };
    default: throw new Error(`unsupported Quint expression: ${String(expr.kind)}`);
  }
}
function definition(value: unknown): Definition | null {
  const def = record(value);
  switch (def.kind) {
    case "def": return { kind: "def", id: number(def.id), name: text(def.name), qualifier: text(def.qualifier), expr: expression(def.expr) };
    case "var": return { kind: "var", id: number(def.id), name: text(def.name), type: typeName(def.typeAnnotation), refs: typeRefs(def.typeAnnotation) };
    case "typedef": return { kind: "typedef", id: number(def.id), name: text(def.name), refs: typeRefs(def.type) };
    case "param": case "const": return { kind: def.kind, id: number(def.id), name: text(def.name) };
    case "import": case "export": case "instance": case "assume": return null;
    default: throw new Error(`unsupported Quint declaration: ${String(def.kind)}`);
  }
}
const parsedIrCache = new WeakMap<object, Ir>();
const compositionCache = new WeakMap<object, Map<string, CompositionDiagram>>();

function parseIr(value: unknown): Ir {
  if (value !== null && typeof value === "object") {
    const hit = parsedIrCache.get(value);
    if (hit !== undefined) return hit;
  }
  const ir = record(value);
  const parsed: Ir = {
    modules: array(ir.modules).map((value) => {
      const module = record(value);
      return { name: text(module.name), declarations: array(module.declarations).flatMap((value) => { const def = definition(value); return def ? [def] : []; }) };
    }),
    table: new Map(Object.entries(record(ir.table)).flatMap(([key, value]) => { const def = definition(value); return def ? [[Number(key), def] as const] : []; })),
  };
  if (value !== null && typeof value === "object") parsedIrCache.set(value, parsed);
  return parsed;
}

export function propertyColumns(input: unknown, module: string, names: readonly string[]): string[] {
  const ir = parseIr(input);
  const self = ir.modules.find((entry) => entry.name === module);
  if (!self) throw new Error(`Quint composition projection is missing module ${module}`);
  const own = new Set(self.declarations.map((def) => def.id));
  const columns: string[] = [];
  const entered = new Set<number>();
  const enter = (def: Definition | undefined): void => {
    if (def?.kind !== "def" || !own.has(def.id) || entered.has(def.id)) return;
    entered.add(def.id);
    visit(def.expr);
  };
  const add = (column: string): void => {
    if (!columns.includes(column)) columns.push(column);
  };
  const visit = (expr: Expr): void => {
    switch (expr.kind) {
      case "app": {
        const [target, field] = expr.args;
        const owner = expr.opcode === "field" && target?.kind === "name" ? ir.table.get(target.id) : undefined;
        if (owner?.kind === "var" && field?.kind === "str") {
          add(`${owner.name}.${field.value}`);
          return;
        }
        enter(ir.table.get(expr.id));
        expr.args.forEach(visit);
        return;
      }
      case "name": {
        const def = ir.table.get(expr.id);
        if (def?.kind === "var") add(def.name);
        else enter(def);
        return;
      }
      case "lambda": visit(expr.expr); return;
      case "let":
        if (expr.definition.kind === "def") visit(expr.definition.expr);
        visit(expr.expr);
        return;
      case "str": case "int": case "bool": return;
      default: return assertNever(expr);
    }
  };
  for (const name of names) {
    const def = self.declarations.find((entry) => entry.kind === "def" && entry.name === name);
    if (!def) throw new Error(`${module} does not declare ${name}`);
    enter(def);
  }
  return columns;
}

export function projectComposition(input: unknown, module: QuintModule, project: VdmProject): CompositionDiagram {
  const states = new Map(project.modules.flatMap((entry) => entry.definitions.flatMap((def) => def.category === "state" ? [[entry.name, def.name] as const] : [])));
  const stateModules = new Map(module.decls.flatMap((decl) => decl.kind === "var" && decl.varType !== null && states.get(decl.varType.module) === decl.varType.name ? [[decl.name, decl.varType.module] as const] : []));
  const callVarNames = new Set(module.decls.filter((decl) => decl.kind === "var" && decl.isCallVar).map((decl) => decl.name));
  const contractNames = new Set(project.modules.map((entry) => entry.name));
  let compKey: string | null = null;
  let byKey: Map<string, CompositionDiagram> | undefined;
  if (input !== null && typeof input === "object") {
    compKey = `${module.name}\0${[...states].sort().map(([m, s]) => `${m}:${s}`).join(",")}\0${[...contractNames].sort().join(",")}\0${[...stateModules].sort().map(([v, m]) => `${v}=${m}`).join(",")}\0${[...callVarNames].sort().join(",")}`;
    byKey = compositionCache.get(input);
    const cached = byKey?.get(compKey);
    if (cached !== undefined) return cached;
  }
  const ir = parseIr(input);
  const self = ir.modules.find((entry) => entry.name === module.name);
  if (!self) throw new Error(`Quint composition projection is missing module ${module.name}`);
  const contractVars = new Map(self.declarations.flatMap((def) => def.kind === "var" && stateModules.has(def.name) ? [[def.id, stateModules.get(def.name)!] as const] : []));
  const callVars = new Map(self.declarations.flatMap((def) => def.kind === "var" && callVarNames.has(def.name) ? [[def.id, def] as const] : []));
  const vars = new Map(self.declarations.flatMap((def) => def.kind === "var" && !stateModules.has(def.name) && !callVarNames.has(def.name) ? [[def.id, def] as const] : []));
  const trackableVars = new Map([...vars, ...callVars]);
  const declaredIn = new Map(ir.modules.flatMap((entry) => entry.declarations.map((def) => [def.id, entry.name] as const)));
  const locateNested = (expr: Expr, owner: string): void => {
    switch (expr.kind) {
      case "let":
        declaredIn.set(expr.definition.id, owner);
        if (expr.definition.kind === "def") locateNested(expr.definition.expr, owner);
        locateNested(expr.expr, owner);
        return;
      case "lambda": locateNested(expr.expr, owner); return;
      case "app": expr.args.forEach((arg) => locateNested(arg, owner)); return;
      case "name": case "str": case "int": case "bool": return;
      default: return assertNever(expr);
    }
  };
  for (const entry of ir.modules) for (const def of entry.declarations) if (def.kind === "def") locateNested(def.expr, entry.name);
  const generatedType = (def: Definition): boolean => {
    const owner = declaredIn.get(def.id);
    return owner === "contract" || (owner !== undefined && contractNames.has(owner));
  };
  const mentionsContractType = (refs: readonly number[]): boolean => refs.some((id) => {
    const def = ir.table.get(id);
    return def?.kind === "typedef" && (generatedType(def) || mentionsContractType(def.refs));
  });
  const contractTypedVars = self.declarations.flatMap((def) => def.kind === "var" && mentionsContractType(def.refs) ? [def.name] : []);
  const constructors = new Map(ir.modules.filter((entry) => entry.name === "contract").flatMap((entry) => entry.declarations.flatMap((def) => def.kind === "def" && contractNames.has(def.name) ? [[def.id, def.name] as const] : [])));
  const step = self.declarations.find((def) => def.kind === "def" && def.name === "step");
  if (!step || step.kind !== "def") throw new Error(`Quint composition projection is missing ${module.name}.step`);
  const resolve = (expr: Expr): Definition | undefined => ir.table.get(expr.id);
  const dereference = (bound: Bound, active = new Set<number>()): Bound => {
    if (bound.expr.kind !== "name") return bound;
    const def = resolve(bound.expr);
    if (!def || active.has(def.id)) return bound;
    const next = bound.bindings.get(def.id);
    if (!next) return bound;
    active.add(def.id);
    return dereference(next, active);
  };
  const instantiate = (expr: Expr, args: readonly Expr[], bindings: Bindings): Bound => {
    if (expr.kind !== "lambda") return { expr, bindings };
    const nested = new Map(bindings);
    expr.params.forEach((id, index) => { const arg = args[index]; if (arg) nested.set(id, { expr: arg, bindings }); });
    return { expr: expr.expr, bindings: nested };
  };
  type Visit = (expr: Expr, bindings: Bindings, active: Set<number>) => "descend" | "stop";
  const walk = (bound: Bound, active: Set<number>, visit: Visit, memoOf?: () => Set<number>): void => {
    const { expr, bindings } = dereference(bound);
    if (visit(expr, bindings, active) === "stop") return;
    const expand = (args: readonly Expr[]): void => {
      const def = resolve(expr);
      if (def?.kind !== "def" || active.has(def.id) || declaredIn.get(def.id) !== module.name) return;
      const next = instantiate(def.expr, args, bindings);
      if (memoOf !== undefined && next.bindings.size === 0) {
        const memo = memoOf();
        if (memo.has(def.id)) return;
        memo.add(def.id);
      }
      active.add(def.id);
      walk(next, active, visit, memoOf);
      active.delete(def.id);
    };
    switch (expr.kind) {
      case "name": expand([]); return;
      case "app": expand(expr.args); expr.args.forEach((arg) => walk({ expr: arg, bindings }, active, visit, memoOf)); return;
      case "lambda": walk({ expr: expr.expr, bindings }, active, visit, memoOf); return;
      case "let": walk({ expr: expr.expr, bindings }, active, visit, memoOf); return;
      case "str": case "int": case "bool": return;
      default: return assertNever(expr);
    }
  };
  type ActionDef = Extract<Definition, { kind: "def" }>;
  const callee = (expr: Expr): ActionDef | null => {
    const def = resolve(expr);
    return (expr.kind === "name" || expr.kind === "app") && def?.kind === "def" && def.qualifier === "action" && declaredIn.get(def.id) === module.name && def.id !== step.id ? def : null;
  };
  const reaches = (expr: Expr, owner: number, acts: (expr: Expr) => boolean): boolean => {
    let found = false;
    const memo = new Set<number>();
    walk({ expr, bindings: new Map() }, new Set([step.id, owner]), (inner) => {
      if (!acts(inner)) return "descend";
      found = true;
      return "stop";
    }, () => memo);
    return found;
  };
  const isAny = (expr: Expr): boolean => expr.kind === "app" && expr.opcode === "actionAny";
  const acting = (expr: Expr): boolean => {
    const def = resolve(expr);
    return isAny(expr) || (expr.kind === "app" && expr.opcode === "assign") || (def?.kind === "def" && def.qualifier === "action");
  };
  const branchAction = (expr: Expr): ActionDef | null => {
    const direct = callee(expr);
    if (direct !== null || expr.kind !== "app" || expr.opcode !== "actionAll") return direct;
    const called = expr.args.flatMap((arg) => { const def = callee(arg); return def === null ? [] : [def]; });
    return called.length === 1 && expr.args.every((arg) => callee(arg) !== null || !reaches(arg, step.id, acting)) ? called[0]! : null;
  };
  const unwrap = (expr: Expr): Expr => expr.kind === "let" ? unwrap(expr.expr) : expr;
  type Classified =
    | { readonly kind: "dispatch"; readonly actions: readonly ActionDef[] }
    | { readonly kind: "unsupported"; readonly reason: UnsupportedStep };
  const classify = (): Classified => {
    const body = unwrap(step.expr);
    const single = callee(body);
    const dispatched: ActionDef[] = [];
    if (single !== null) dispatched.push(single);
    else if (body.kind === "app" && isAny(body)) {
      for (const [index, arg] of body.args.entries()) {
        const action = branchAction(arg);
        if (action === null) return { kind: "unsupported", reason: { kind: "branch", index: index + 1 } };
        dispatched.push(action);
      }
    } else return { kind: "unsupported", reason: { kind: "shape" } };
    const nested = dispatched.find((action) => reaches(action.expr, action.id, isAny));
    return nested === undefined ? { kind: "dispatch", actions: dispatched } : { kind: "unsupported", reason: { kind: "nested", action: nested.name } };
  };
  const classified = classify();
  const dispatch: StepDispatch = classified.kind === "dispatch" ? { kind: "dispatch" } : classified;
  const actions = new Map<number, ActionDef>((classified.kind === "dispatch" ? classified.actions : [step]).map((def) => [def.id, def] as const));
  const edges: CompositionEdge[] = [];
  const contracts = new Set<string>();
  const scanContracts = (expr: Expr): void => {
    switch (expr.kind) {
      case "app": {
        const resolved = ir.table.get(expr.id);
        const contract = resolved ? constructors.get(resolved.id) : undefined;
        if (contract) contracts.add(contract);
        for (const arg of expr.args) scanContracts(arg);
        return;
      }
      case "lambda": scanContracts(expr.expr); return;
      case "let":
        if (expr.definition.kind === "def") scanContracts(expr.definition.expr);
        scanContracts(expr.expr);
        return;
      case "name": case "str": case "int": case "bool": return;
      default: return assertNever(expr);
    }
  };
  for (const def of self.declarations) if (def.kind === "def") scanContracts(def.expr);
  const stepEffects: {
    readonly step: string;
    readonly changed: ReadonlySet<string>;
    readonly reads: ReadonlySet<string>;
    readonly contractReads: ReadonlySet<string>;
    readonly calls: ReadonlyMap<string, ReadonlySet<string>>;
  }[] = [];
  for (const action of [...actions.values()].sort((a, b) => a.name.localeCompare(b.name))) {
    const changed = new Set<string>(), reads = new Set<string>(), contractReads = new Set<string>();
    const calls = new Map<string, Set<string>>();
    let carried: number | null = null;
    const seenByCarried = new Map<number | null, Set<number>>();
    const memoOf = (): Set<number> => {
      let s = seenByCarried.get(carried);
      if (s === undefined) {
        s = new Set<number>();
        seenByCarried.set(carried, s);
      }
      return s;
    };
    const visit: Visit = (expr, bindings, active) => {
      if (expr.kind === "app" && expr.opcode === "assign") {
        const [lhs, rhs] = expr.args;
        if (!lhs || !rhs) throw new Error("Quint assign is missing operands");
        const target = resolve(dereference({ expr: lhs, bindings }).expr);
        const value = dereference({ expr: rhs, bindings });
        if (target?.kind === "var" && value.expr.kind === "name" && resolve(value.expr)?.id === target.id) return "stop";
        if (target?.kind === "var" && trackableVars.has(target.id)) changed.add(target.name);
        const previous = carried;
        carried = target?.kind === "var" ? target.id : null;
        walk(value, active, visit, memoOf);
        carried = previous;
        return "stop";
      }
      const def = resolve(expr);
      if (expr.kind === "name" && def?.kind === "var" && def.id !== carried) {
        if (trackableVars.has(def.id)) reads.add(def.name);
        const owner = contractVars.get(def.id);
        if (owner !== undefined) contractReads.add(owner);
      }
      const contract = def ? constructors.get(def.id) : undefined;
      if (contract && expr.kind === "app") {
        const arg = expr.args[0];
        if (!arg) throw new Error(`Quint Call ${contract} is missing operation argument`);
        const operation = dereference({ expr: arg, bindings }).expr;
        const operationDef = resolve(operation);
        if (!operationDef || declaredIn.get(operationDef.id) !== contract) throw new Error(`Quint Call ${contract} cannot resolve operation identity`);
        contracts.add(contract);
        const names = calls.get(contract) ?? new Set<string>();
        names.add(operationDef.name);
        calls.set(contract, names);
      }
      return "descend";
    };
    walk({ expr: action.expr, bindings: new Map() }, new Set([action.id]), visit, memoOf);
    stepEffects.push({ step: action.name, changed, reads, contractReads, calls });
  }
  const visibleWires = new Map([
    ...vars.values(),
    ...[...callVars.values()].filter((def) => stepEffects.some((effect) => effect.reads.has(def.name))),
  ].map((def) => [def.name, def] as const));
  for (const effect of stepEffects) {
    for (const wire of [...new Set([...effect.reads, ...effect.changed])].filter((name) => visibleWires.has(name)).sort()) {
      if (!effect.changed.has(wire)) edges.push({ kind: "take", wire, step: effect.step });
      else if (!effect.reads.has(wire)) edges.push({ kind: "put", step: effect.step, wire });
      else edges.push({ kind: "update", wire, step: effect.step });
    }
    for (const [contract, operations] of [...effect.calls].sort(([a], [b]) => a.localeCompare(b))) {
      edges.push({ kind: "call", step: effect.step, contract, operations: [...operations].sort() });
    }
    for (const contract of [...effect.contractReads].filter((name) => !effect.calls.has(name)).sort()) {
      contracts.add(contract);
      edges.push({ kind: "read", contract, step: effect.step });
    }
  }
  const result: CompositionDiagram = {
    module: module.name,
    dispatch,
    contractTypedVars,
    nodes: [
      ...[...actions.values()].map((def) => def.name).sort().map((id): CompositionNode => ({ kind: "step", id })),
      ...[...visibleWires.values()].sort((a, b) => a.name.localeCompare(b.name)).map((def): CompositionNode => ({ kind: "wire", id: def.name, type: def.type })),
      ...[...contracts].sort().map((id): CompositionNode => ({ kind: "contract", id })),
    ],
    edges,
  };
  if (input !== null && typeof input === "object" && compKey !== null) {
    if (byKey === undefined) {
      byKey = new Map();
      compositionCache.set(input, byKey);
    }
    byKey.set(compKey, result);
  }
  return result;
}
