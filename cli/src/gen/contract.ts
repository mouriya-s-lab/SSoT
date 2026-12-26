import { type Diagnostic, type Position, type Subject, assertNever, diag, global } from "../diag";
import { type VdmDefinition, type VdmField, type VdmModule, type VdmParam, type VdmProject, type VdmType, type VdmValue, vdmPosition } from "../compile/vdm";
import type { InitialStates } from "../evaluate";
import { opaqueEncoding } from "../opaque";
import { bindType, stateTypeClash } from "./binding";
import { fieldNameProblem, moduleNameProblem, typeNameProblem } from "./quint-names";
import { planPureFunctions } from "./purefn";

export interface Origin {
  readonly module: string;
  readonly at: Position;
}

export interface ContractGen {
  readonly text: string;
  readonly origins: ReadonlyMap<number, Origin>;
  readonly callModules: readonly string[];
  readonly generatedModules: readonly string[];
  readonly pureLines: ReadonlyMap<number, string>;
  readonly variants: ReadonlyMap<string, string>;
  readonly diagnostics: readonly Diagnostic[];
}

type Op = Extract<VdmDefinition, { category: "operation" }>;
type TypeDef = Extract<VdmDefinition, { category: "type" }>;
export type VdmFunction = Extract<VdmDefinition, { category: "function" }>;

export const FN_GRAPH_PREFIX = "FnGraph_";
export const modelTypeName = (fn: string): string => `${FN_GRAPH_PREFIX}${fn}`;
export const functionParamHint = (fn: string, p: VdmParam, index: number): string => fieldHint(fn, p.name ?? String(index + 1));

export function modelCandidates(m: VdmModule): readonly VdmFunction[] {
  const exportAll = m.exports.some((e) => e.kind === "all");
  return m.definitions.filter(
    (d): d is VdmFunction =>
      d.category === "function" &&
      (exportAll || m.exports.some((e) => e.kind === "function" && e.name === d.name)) &&
      (d.typeParams ?? []).length === 0 &&
      (d.paramGroups ?? []).length <= 1 &&
      !d.name.startsWith("law_") &&
      d.params.length > 0,
  );
}

interface Line {
  readonly text: string;
  readonly origin: Origin | null;
  readonly pure?: string;
}

class Unmappable extends Error {}

export type UnionPosition = "anonymous" | "definition";
export const unionTypeName = (hint: string, position: UnionPosition = "anonymous"): string =>
  position === "definition" ? hint : hint.charAt(0).toUpperCase() + hint.slice(1);
export const variantMember = (member: VdmType): string =>
  member.kind === "quote" ? member.value : member.kind === "ref" ? member.name : member.kind;
export const variantTag = (typeName: string, member: VdmType): string => `${typeName}_${variantMember(member)}`;
export const fieldHint = (hint: string, field: string): string => `${hint}_${field}`;
export const elementHint = (hint: string): string => fieldHint(hint, "Elem");
export const keyHint = (hint: string): string => fieldHint(hint, "Key");
export const valHint = (hint: string): string => fieldHint(hint, "Val");
export const productHint = (hint: string, index: number): string => fieldHint(hint, String(index + 1));
export const resultHint = (op: string): string => fieldHint(op, "Result");

interface ModuleSnapshot {
  readonly lines: number;
  readonly imports: readonly string[];
  readonly owners: readonly (readonly [string, string])[];
}

class ModuleGen {
  readonly lines: Line[] = [];
  readonly imports = new Set<string>();
  readonly owners = new Map<string, string>();
  constructor(readonly module: VdmModule) {}

  snapshot(): ModuleSnapshot {
    return { lines: this.lines.length, imports: [...this.imports], owners: [...this.owners] };
  }

  restore(s: ModuleSnapshot): void {
    this.lines.length = s.lines;
    this.imports.clear();
    for (const i of s.imports) this.imports.add(i);
    this.owners.clear();
    for (const [name, owner] of s.owners) this.owners.set(name, owner);
  }
}

interface Checkpoint {
  readonly modules: ReadonlyMap<string, ModuleSnapshot>;
  readonly synth: number;
  readonly variants: readonly (readonly [string, string])[];
  readonly diagnostics: number;
  readonly origin: Origin;
}

const arrowOperand = (t: VdmType, text: string): string => (t.kind === "map" || t.kind === "inmap" ? `(${text})` : text);
const aliasBody = (module: string, t: VdmType, text: string): string => (t.kind === "ref" && t.module !== module ? `(${text})` : text);

const optionalPayload = (t: VdmType): { readonly depth: number; readonly members: readonly VdmType[] } | null => {
  let depth = 0;
  let inner = t;
  while (inner.kind === "optional") {
    depth++;
    inner = inner.type;
  }
  if (depth === 0) return null;
  if (inner.kind === "union") return { depth, members: inner.types };
  if (inner.kind === "quote") return { depth, members: [inner] };
  return null;
};

const definedNames = (m: VdmModule): ReadonlySet<string> =>
  new Set(m.definitions.flatMap((d) => (d.category === "value" ? [...d.names, ...(d.name === null ? [] : [d.name])] : [d.name])));

export function generateContract(
  project: VdmProject,
  contractModules: ReadonlySet<string>,
  subjectOf: (module: string) => Subject,
  initials: InitialStates,
  theoryModules: ReadonlySet<string> = new Set(),
  dropped: ReadonlyMap<string, string> = new Map(),
): ContractGen {
  const diagnostics: Diagnostic[] = [];
  const byName = new Map(project.modules.map((m) => [m.name, m]));
  const gens = new Map<string, ModuleGen>();
  for (const m of project.modules) if (contractModules.has(m.name)) gens.set(m.name, new ModuleGen(m));

  const ensureGen = (module: string): ModuleGen | undefined => {
    const existing = gens.get(module);
    if (existing) return existing;
    if (!theoryModules.has(module)) return undefined;
    const m = byName.get(module);
    if (!m || moduleNameProblem(module) !== null) return undefined;
    const created = new ModuleGen(m);
    gens.set(module, created);
    return created;
  };

  const claim = (g: ModuleGen, name: string, owner: string, at: Position): boolean => {
    const previous = g.owners.get(name);
    if (previous === undefined) {
      g.owners.set(name, owner);
      return true;
    }
    if (previous !== owner) report(g.module.name, at, "gen.names", `generated Quint type name collision on '${name}': ${previous} vs ${owner}`);
    return false;
  };

  const fieldName = (name: string): string => {
    const problem = fieldNameProblem(name);
    if (problem !== null) throw new Unmappable(problem);
    return name;
  };

  const visiting = new Set<string>();
  const emitType = (module: string, name: string): void => {
    const g = ensureGen(module);
    const key = `${module}\`${name}`;
    if (!g) throw new Unmappable((theoryModules.has(module) ? moduleNameProblem(module) : null) ?? `type ${key} is not in a contract module or theory module`);
    if (visiting.has(key)) throw new Unmappable(`recursive type ${key} cannot be lowered to Quint`);
    if (g.owners.get(name) === key) return;
    const bound = bindType(byName.get(module), name);
    if (!bound) throw new Unmappable(`type definition ${key} not found`);
    const nameProblem = typeNameProblem(name);
    if (nameProblem !== null) throw new Unmappable(nameProblem);
    const type = bound.type;
    const origin = { module, at: vdmPosition(bound.def.location) };
    if (!claim(g, name, key, origin.at)) return;
    visiting.add(key);
    const caller = currentOrigin;
    currentOrigin = origin;
    try {
      const enc = opaqueEncoding(project, module, name);
      const payload = optionalPayload(type);
      if (enc?.kind === "constructor") {
        g.lines.push({ text: `  type ${name} = { ${enc.params.map((p) => `${fieldName(p.name!)}: ${translate(module, p.type, fieldHint(name, p.name!), `${name}.${p.name}`)}`).join(", ")} }`, origin });
      } else if (type.kind === "union" || type.kind === "quote") {
        const members = type.kind === "union" ? type.types : [type];
        g.lines.push({ text: `  type ${name} = ${sum(module, unionTypeName(name, "definition"), members)}`, origin });
      } else if (payload !== null) {
        const union = fieldHint(name, "Some");
        if (!claim(g, union, `anonymous union ${module}\`${name}`, origin.at)) throw new Unmappable(`optional union payload name '${union}' for type ${name} is already taken`);
        g.imports.add("Vdm");
        synth.push({ module, name: union, tags: name, types: payload.members, origin });
        g.lines.push({ text: `  type ${name} = ${"Vdm::Opt[".repeat(payload.depth)}${union}${"]".repeat(payload.depth)}`, origin });
      } else {
        g.lines.push({ text: `  type ${name} = ${aliasBody(module, type, translate(module, type, name))}`, origin });
      }
      if (bound.kind === "state") {
        try {
          const initial = initials.get(module);
          if (initial === undefined) throw new Unmappable("VDMJ could not evaluate initial");
          g.lines.push({ text: `  pure val initial: ${name} = ${renderValue(module, { kind: "ref", module, name }, initial, name)}`, origin });
        } catch (e) {
          if (!(e instanceof Unmappable)) throw e;
          report(module, origin.at, "gen.unmappable", `state ${name}: ${e.message}`);
        }
      }
    } catch (error) {
      g.owners.delete(name);
      throw error;
    } finally {
      currentOrigin = caller;
      visiting.delete(key);
    }
  };

  const synth: { module: string; name: string; tags: string; types: readonly VdmType[]; origin: Origin }[] = [];
  let currentOrigin: Origin = { module: "", at: { file: "", line: 1, col: 1 } };

  const variants = new Map<string, string>();
  const variant = (typeName: string, member: VdmType): string => {
    const tag = variantTag(typeName, member);
    const display = variantMember(member);
    const previous = variants.get(tag);
    variants.set(tag, previous === undefined || previous === display ? display : tag);
    return tag;
  };

  const sum = (module: string, typeName: string, members: readonly VdmType[]): string =>
    members
      .map((t) => {
        switch (t.kind) {
          case "quote":
            return `| ${variant(typeName, t)}`;
          case "ref":
          case "nat":
          case "nat1":
          case "int":
          case "bool":
          case "token":
            return `| ${variant(typeName, t)}(${translate(module, t, typeName)})`;
          case "rat":
          case "real":
          case "char":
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
          case "union":
          case "function":
          case "operation":
            throw new Unmappable(`union type ${typeName} members must be quote literal, named type, or primitive; got ${t.kind}`);
          default:
            return assertNever(t);
        }
      })
      .join(" ");

  const translate = (module: string, t: VdmType, hint: string, source = hint): string => {
    const child = (type: VdmType, childHint: string, part: string): string => translate(module, type, childHint, `${source}.${part}`);
    switch (t.kind) {
      case "bool":
        return "bool";
      case "nat":
      case "nat1":
      case "int":
        return "int";
      case "token":
        return "str";
      case "quote":
        return translate(module, { kind: "union", types: [t] }, hint, source);
      case "ref": {
        emitType(t.module, t.name);
        if (t.module === module) return t.name;
        ensureGen(module)!.imports.add(t.module);
        return `${t.module}::${t.name}`;
      }
      case "record":
        return `{ ${t.fields.map((f) => `${fieldName(f.name)}: ${child(f.type, fieldHint(hint, f.name), f.name)}`).join(", ")} }`;
      case "seq":
      case "seq1":
        return t.element.kind === "char" ? "str" : `List[${child(t.element, elementHint(hint), "Elem")}]`;
      case "set":
      case "set1":
        return `Set[${child(t.element, elementHint(hint), "Elem")}]`;
      case "map":
      case "inmap":
        return `${arrowOperand(t.from, child(t.from, keyHint(hint), "Key"))} -> ${child(t.to, valHint(hint), "Val")}`;
      case "optional":
        ensureGen(module)!.imports.add("Vdm");
        return `Vdm::Opt[${translate(module, t.type, hint, source)}]`;
      case "product":
        return `(${t.types.map((x, i) => child(x, productHint(hint, i), String(i + 1))).join(", ")})`;
      case "union": {
        const name = unionTypeName(hint);
        const nameProblem = typeNameProblem(name);
        if (nameProblem !== null) throw new Unmappable(nameProblem);
        if (claim(ensureGen(module)!, name, `anonymous union ${module}\`${source}`, currentOrigin.at))
          synth.push({ module, name, tags: name, types: t.types, origin: currentOrigin });
        return name;
      }
      case "char":
      case "rat":
      case "real":
      case "function":
      case "operation":
      case "parameter":
      case "void":
      case "unknown":
        throw new Unmappable(`type ${t.kind} cannot be lowered to Quint`);
      default:
        return assertNever(t);
    }
  };

  const hasValueKind = <K extends VdmValue["kind"]>(v: VdmValue, kind: K): v is VdmValue & { readonly kind: K } => v.kind === kind;
  const expectValue = <K extends VdmValue["kind"]>(v: VdmValue, kind: K): VdmValue & { readonly kind: K } => {
    if (!hasValueKind(v, kind)) throw new Unmappable(`initial value expected ${kind}, got ${v.kind}`);
    return v;
  };
  const stringLiteral = (v: VdmValue): string => {
    const text = expectValue(v, "seq").items.map((x) => expectValue(x, "char").v).join("");
    const bad = [...text].filter((c) => c === '"' || c === "\\" || c === "\n" || c === "\r");
    if (bad.length > 0) throw new Unmappable(`initial string contains characters unrepresentable in Quint string literal: ${bad.map((c) => (c === '"' ? "double-quote" : c === "\\" ? "backslash" : c === "\n" ? "newline" : "carriage-return")).join(", ")}`);
    return `"${text}"`;
  };

  const renderFields = (module: string, fields: readonly VdmField[], value: VdmValue, hint: string, owner = module): string => {
    const record = expectValue(value, "record");
    return `{ ${fields.map((f) => {
      const field = record.fields.find((x) => x.name === f.name);
      if (!field) throw new Unmappable(`initial record ${record.name} missing field ${f.name}`);
      return `${f.name}: ${renderValue(module, f.type, field.value, fieldHint(hint, f.name), owner)}`;
    }).join(", ")} }`;
  };

  const renderValue = (module: string, t: VdmType, v: VdmValue, hint: string, owner = module, position: UnionPosition = "anonymous"): string => {
    const render = (type: VdmType, value: VdmValue, name = hint): string => renderValue(module, type, value, name, owner);
    switch (t.kind) {
      case "bool":
        return String(expectValue(v, "bool").v);
      case "nat":
      case "nat1":
      case "int": {
        const value = expectValue(v, "int").v;
        if ((t.kind === "nat" && BigInt(value) < 0n) || (t.kind === "nat1" && BigInt(value) < 1n))
          throw new Unmappable(`initial integer ${value} is out of range for ${t.kind}`);
        return value;
      }
      case "token":
        return stringLiteral(expectValue(v, "token").v);
      case "ref": {
        const bound = bindType(byName.get(t.module), t.name);
        if (!bound) throw new Unmappable(`type definition ${t.module}\`${t.name} not found`);
        const encoding = opaqueEncoding(project, t.module, t.name);
        if (encoding?.kind === "constructor")
          throw new Unmappable("initial value contains constructor-lowered opaque value whose constructor arguments cannot be recovered");
        return renderValue(module, bound.type, v, t.name, t.module, "definition");
      }
      case "record": {
        const value = expectValue(v, "record");
        if (value.module !== t.module || value.name !== t.name)
          throw new Unmappable(`initial record ${value.module}\`${value.name} does not match ${t.module}\`${t.name}`);
        return renderFields(module, t.fields, v, hint, owner);
      }
      case "seq":
      case "seq1":
        return t.element.kind === "char"
          ? stringLiteral(v)
          : `List(${expectValue(v, "seq").items.map((x) => render(t.element, x, elementHint(hint))).join(", ")})`;
      case "set":
      case "set1":
        return `Set(${expectValue(v, "set").items.map((x) => render(t.element, x, elementHint(hint))).join(", ")})`;
      case "map":
      case "inmap":
        return `Map(${expectValue(v, "map").entries.map(([k, x]) => `${render(t.from, k, keyHint(hint))} -> ${render(t.to, x, valHint(hint))}`).join(", ")})`;
      case "optional":
        return v.kind === "nil" ? "Vdm::Nil" : `Vdm::Some(${render(t.type, v)})`;
      case "product": {
        const items = expectValue(v, "tuple").items;
        if (items.length !== t.types.length) throw new Unmappable("initial product tuple arity mismatch");
        return `(${t.types.map((type, i) => render(type, items[i]!, productHint(hint, i))).join(", ")})`;
      }
      case "quote":
      case "union": {
        const members = t.kind === "quote" ? [t] : t.types;
        const typeName = unionTypeName(hint, position);
        for (const member of members) {
          const name = variantTag(typeName, member);
          const variant = owner === module ? name : `${owner}::${name}`;
          if (member.kind === "quote") {
            if (v.kind === "quote" && v.v === member.value) return variant;
            continue;
          }
          try {
            return `${variant}(${render(member, v, typeName)})`;
          } catch (error) {
            if (!(error instanceof Unmappable)) throw error;
          }
        }
        throw new Unmappable(`initial value ${v.kind} does not match any lowerable member of union type ${hint}`);
      }
      case "char":
      case "rat":
      case "real":
      case "function":
      case "operation":
      case "parameter":
      case "void":
      case "unknown":
        throw new Unmappable(`initial value of type ${t.kind} cannot be lowered to Quint`);
      default:
        return assertNever(t);
    }
  };

  const report = (module: string, at: Position | null, rule: "gen.unmappable" | "gen.names", msg: string): void => {
    diagnostics.push(diag(rule, subjectOf(module), at, msg));
  };

  const drainSynth = (): void => {
    while (synth.length > 0) {
      const s = synth.shift()!;
      const sg = ensureGen(s.module)!;
      try {
        currentOrigin = s.origin;
        sg.lines.push({ text: `  type ${s.name} = ${sum(s.module, s.tags, s.types)}`, origin: s.origin });
      } catch (e) {
        if (!(e instanceof Unmappable)) throw e;
        report(s.module, s.origin.at, "gen.unmappable", `anonymous union ${s.name}: ${e.message}`);
      }
    }
  };

  const callModules: string[] = [];
  for (const g of [...gens.values()]) {
    const m = g.module;
    const exportAll = m.exports.some((e) => e.kind === "all");
    const exportedTypes = m.definitions.filter(
      (d): d is TypeDef => d.category === "type" && (exportAll || m.exports.some((e) => e.kind === "type" && e.name === d.name)),
    );
    for (const t of exportedTypes) {
      currentOrigin = { module: m.name, at: vdmPosition(t.location) };
      if (t.name === "Call") {
        report(m.name, currentOrigin.at, "gen.names", "exported type cannot be named 'Call' (reserved generated Call type)");
        continue;
      }
      try {
        emitType(m.name, t.name);
      } catch (e) {
        if (!(e instanceof Unmappable)) throw e;
        report(m.name, currentOrigin.at, "gen.unmappable", `type ${t.name}: ${e.message}`);
      }
    }
    const clash = stateTypeClash(m);
    if (clash) {
      const key = `${m.name}\`${clash.name}`;
      report(m.name, vdmPosition(clash.location), "gen.names", `generated Quint type name collision on '${clash.name}': type ${key} vs state ${key}`);
    }
    const state = m.definitions.find((d): d is Extract<VdmDefinition, { category: "state" }> => d.category === "state");
    if (state) {
      currentOrigin = { module: m.name, at: vdmPosition(state.location) };
      try {
        emitType(m.name, state.name);
      } catch (e) {
        if (!(e instanceof Unmappable)) throw e;
        report(m.name, currentOrigin.at, "gen.unmappable", `state ${state.name}: ${e.message}`);
      }
    }
    const ops = m.definitions.filter(
      (d): d is Op => d.category === "operation" && (exportAll || m.exports.some((e) => e.kind === "operation" && e.name === d.name)),
    );
    const variants: Line[] = [];
    for (const op of ops) {
      currentOrigin = { module: m.name, at: vdmPosition(op.location) };
      const bad = op.params.filter((p) => p.name === null);
      if (bad.length > 0) {
        report(m.name, currentOrigin.at, "gen.names", `exported operation ${op.name} parameters must be identifiers: ${bad.map((p) => p.pattern).join(", ")}`);
        continue;
      }
      if (op.params.some((p) => p.name === "result")) {
        report(m.name, currentOrigin.at, "gen.names", `exported operation ${op.name} parameter cannot be named 'result' (reserved return-value field in Call record)`);
        continue;
      }
      try {
        const fields = op.params.map((p) => `${p.name}: ${translate(m.name, p.type, fieldHint(op.name, p.name!), `${op.name}.${p.name}`)}`);
        if (op.result.type.kind !== "void") fields.push(`result: ${translate(m.name, op.result.type, resultHint(op.name), `${op.name}.result`)}`);
        variants.push({ text: fields.length === 0 ? `    | ${op.name}` : `    | ${op.name}({ ${fields.join(", ")} })`, origin: currentOrigin });
      } catch (e) {
        if (!(e instanceof Unmappable)) throw e;
        report(m.name, currentOrigin.at, "gen.unmappable", `operation ${op.name} signature: ${e.message}`);
      }
    }
    drainSynth();
    if (variants.length > 0 && claim(g, "Call", `generated Call type of ${m.name}`, vdmPosition(m.location))) {
      g.lines.push({ text: "  type Call =", origin: null }, ...variants);
      callModules.push(m.name);
    }
  }

  const checkpoint = (): Checkpoint => ({
    modules: new Map([...gens].map(([name, g]) => [name, g.snapshot()])),
    synth: synth.length,
    variants: [...variants],
    diagnostics: diagnostics.length,
    origin: currentOrigin,
  });

  const rollback = (c: Checkpoint): void => {
    for (const name of [...gens.keys()]) if (!c.modules.has(name)) gens.delete(name);
    for (const [name, snapshot] of c.modules) gens.get(name)!.restore(snapshot);
    synth.length = c.synth;
    variants.clear();
    for (const [tag, display] of c.variants) variants.set(tag, display);
    diagnostics.length = c.diagnostics;
    currentOrigin = c.origin;
  };

  const attempt = (body: () => void): void => {
    const before = checkpoint();
    try {
      body();
      drainSynth();
      if (diagnostics.length === before.diagnostics) return;
    } catch (e) {
      if (!(e instanceof Unmappable)) throw e;
    }
    rollback(before);
  };

  for (const m of project.modules) {
    const taken = definedNames(m);
    for (const fn of modelCandidates(m)) {
      const name = modelTypeName(fn.name);
      if (taken.has(name)) continue;
      const origin = { module: m.name, at: vdmPosition(fn.location) };
      attempt(() => {
        const g = ensureGen(m.name);
        const nameProblem = typeNameProblem(name);
        if (g === undefined || nameProblem !== null || g.owners.has(name)) throw new Unmappable(`cannot generate function graph type ${name} for function ${fn.name}`);
        currentOrigin = origin;
        const keys = fn.params.map((p, i) => translate(m.name, p.type, functionParamHint(fn.name, p, i), `${fn.name}.${p.name ?? i + 1}`));
        const result = translate(m.name, fn.result.type, resultHint(fn.name), `${fn.name}.result`);
        const key = keys.length === 1 ? arrowOperand(fn.params[0]!.type, keys[0]!) : `(${keys.join(", ")})`;
        claim(g, name, `function graph type of ${m.name}\`${fn.name}`, origin.at);
        g.lines.push({ text: `  type ${name} = ${key} -> ${result}`, origin });
      });
    }
  }

  const pure = planPureFunctions(project, (module) => contractModules.has(module) || theoryModules.has(module));
  const unemitted = new Map<string, string>();
  const reportFunction = (f: { readonly module: string; readonly at: Position; readonly name: string; readonly what: "function" | "value" }, reason: string): void => {
    diagnostics.push(diag("gen.function", subjectOf(f.module), f.at, `explicit ${f.what} ${f.module}\`${f.name} not lowered to Quint: ${reason}`, "info"));
  };
  for (const f of pure.failures) reportFunction(f, f.reason);
  const emitted = pure.definitions.filter((f) => {
    const rejected = dropped.get(f.key);
    if (rejected !== undefined) {
      unemitted.set(f.key, rejected);
      reportFunction(f, rejected);
      return false;
    }
    const blocked = f.calls.find((c) => unemitted.has(c));
    if (blocked !== undefined) {
      unemitted.set(f.key, `dependency ${blocked} could not be lowered: ${unemitted.get(blocked)}`);
      reportFunction(f, unemitted.get(f.key)!);
      return false;
    }
    currentOrigin = { module: f.module, at: f.at };
    try {
      for (const r of f.typeRefs) translate(f.module, { kind: "ref", module: r.module, name: r.name }, r.name);
    } catch (e) {
      if (!(e instanceof Unmappable)) throw e;
      unemitted.set(f.key, e.message);
      reportFunction(f, e.message);
      return false;
    }
    return true;
  });
  drainSynth();
  for (const f of emitted) {
    const g = ensureGen(f.module)!;
    for (const i of f.modules) g.imports.add(i);
    g.lines.push({ text: `  ${f.text}`, origin: { module: f.module, at: f.at }, pure: f.key });
  }

  for (const [name, g] of [...gens]) {
    if (!contractModules.has(name) && g.lines.length === 0) gens.delete(name);
  }

  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (n: string, path: Set<string>): void => {
    if (seen.has(n)) return;
    if (path.has(n)) {
      diagnostics.push(diag("gen.unmappable", subjectOf(n), null, `generated Quint module import cycle via ${[...path].join(" -> ")}`));
      return;
    }
    path.add(n);
    for (const d of [...(gens.get(n)?.imports ?? [])].sort()) if (d !== "Vdm") visit(d, path);
    path.delete(n);
    seen.add(n);
    order.push(n);
  };
  for (const n of [...gens.keys()].sort()) visit(n, new Set());

  const out: Line[] = [
    { text: "// Generated by ssot gen from theory/*.vdmsl and contract/*.vdmsl. Read-only; do not edit.", origin: null },
    { text: "module Vdm {", origin: null },
    { text: "  type Opt[a] = | Nil | Some(a)", origin: null },
    { text: "}", origin: null },
  ];
  for (const n of order) {
    const g = gens.get(n)!;
    out.push({ text: `module ${n} {`, origin: null });
    for (const i of [...g.imports].sort()) out.push({ text: `  import ${i} as ${i}`, origin: null });
    out.push(...g.lines, { text: "}", origin: null });
  }
  out.push({ text: "module contract {", origin: null });
  for (const n of callModules.toSorted()) out.push({ text: `  import ${n} as ${n}`, origin: null });
  out.push({ text: "  type Call =", origin: null }, { text: "    | NoCall", origin: null });
  for (const n of callModules.toSorted()) out.push({ text: `    | ${n}(${n}::Call)`, origin: null });
  out.push({ text: "}", origin: null });

  const origins = new Map<number, Origin>();
  const pureLines = new Map<number, string>();
  let line = 1;
  for (const entry of out) {
    const count = entry.text.split("\n").length;
    if (entry.origin)
      for (let offset = 0; offset < count; offset++) origins.set(line + offset, entry.origin);
    if (entry.pure !== undefined)
      for (let offset = 0; offset < count; offset++) pureLines.set(line + offset, entry.pure);
    line += count;
  }
  if (gens.size === 0) diagnostics.push(diag("gen.unmappable", global, null, "no contract VDM modules to lower", "warning"));
  return { text: `${out.map((l) => l.text).join("\n")}\n`, origins, callModules: callModules.toSorted(), generatedModules: order, pureLines, variants, diagnostics };
}
