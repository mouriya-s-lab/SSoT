import { createHash } from "node:crypto";
import type { Structure } from "./compile/likec4";
import type { QuintModule } from "./compile/quint";
import { type VdmDefinition, type VdmLocation, type VdmProject, type VdmType, type VdmValue, vdmPosition } from "./compile/vdm";
import { type EvalBind, type EvalResult, type InitialStates, evaluate } from "./evaluate";
import { type Diagnostic, type StaticRuleId, type Subject, assertNever, diag, element, global } from "./diag";
import { bindType } from "./gen/binding";
import { FN_GRAPH_PREFIX, type UnionPosition, type VdmFunction, elementHint, fieldHint, functionParamHint, keyHint, modelCandidates, productHint, resultHint, unionTypeName, valHint, variantTag } from "./gen/contract";
import { type ItfTrace, type ItfValue, type StoredTrace, loadTraces, materializeTrace } from "./itf";
import { elementOfModule } from "./model";
import { opaqueEncoding } from "./opaque";

export interface ReplayInput {
  readonly structure: Structure;
  readonly project: VdmProject;
  readonly initials: InitialStates;
  readonly vdmFiles: readonly string[];
  readonly module: QuintModule;
  readonly callVar: string | null;
  readonly traces: readonly StoredTrace[];
  readonly callModules: ReadonlySet<string> | null;
}

type Op = Extract<VdmDefinition, { category: "operation" }>;
type State = Extract<VdmDefinition, { category: "state" }>;

class Unrenderable extends Error {}

const vdmString = (s: string): string => `"${s.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
const vdmChar = (c: string): string => `'${c.replaceAll("\\", "\\\\").replaceAll("'", "\\'")}'`;

interface Rendered {
  readonly expr: string;
  readonly binds: readonly EvalBind[];
}

function renderer(project: VdmProject) {
  const mod = new Map(project.modules.map((m) => [m.name, m]));
  const namedType = (module: string, name: string) => bindType(mod.get(module), name);
  const opaqueBind = (module: string, typeModule: string, typeName: string, inner: string, binds: EvalBind[]): string => {
    if (typeModule === module) return inner;
    const name = `ssot_${createHash("sha256").update(`${typeModule}\u0000${inner}`).digest("hex").slice(0, 16)}`;
    if (!binds.some((b) => b.name === name)) binds.push({ name, module: typeModule, expr: inner, typeModule, typeName });
    return name;
  };

  const hasTag = <K extends ItfValue["t"]>(v: ItfValue, t: K): v is Extract<ItfValue, { t: K }> => v.t === t;
  const expect = <K extends ItfValue["t"]>(v: ItfValue, t: K, what: string): Extract<ItfValue, { t: K }> => {
    if (!hasTag(v, t)) throw new Unrenderable(`${what}: expected Quint ${t}, got ${v.t}`);
    return v;
  };
  const field = (v: ItfValue, f: string, what: string): ItfValue => {
    const r = expect(v, "rec", what);
    if (!r.fields.has(f)) throw new Unrenderable(`${what}: missing field ${f}`);
    return r.fields.get(f)!;
  };

  const render = (module: string, t: VdmType, v: ItfValue, hint: string, what: string, binds: EvalBind[], position: UnionPosition = "anonymous"): string => {
    const r = (tt: VdmType, vv: ItfValue, w: string, childHint = hint): string => render(module, tt, vv, childHint, w, binds);
    switch (t.kind) {
      case "bool":
        return String(expect(v, "bool", what).v);
      case "nat":
      case "nat1":
      case "int":
        return String(expect(v, "int", what).v);
      case "token":
        return `mk_token(${vdmString(expect(v, "str", what).v)})`;
      case "quote":
      case "union": {
        const x = expect(v, "variant", what);
        const members = t.kind === "union" ? t.types : [t];
        const typeName = unionTypeName(hint, position);
        const m = members.find((y) => variantTag(typeName, y) === x.tag);
        if (!m) throw new Unrenderable(`${what}: variant '${x.tag}' does not match any union member`);
        return m.kind === "quote" ? `<${m.value}>` : r(m, x.value, what, typeName);
      }
      case "seq":
      case "seq1":
        if (t.element.kind === "char") return vdmString(expect(v, "str", what).v);
        return `[${expect(v, "list", what).items.map((x) => r(t.element, x, what, elementHint(hint))).join(", ")}]`;
      case "set":
      case "set1":
        return `{${expect(v, "set", what).items.map((x) => r(t.element, x, what, elementHint(hint))).join(", ")}}`;
      case "map":
      case "inmap": {
        const es = expect(v, "map", what).entries;
        return es.length === 0 ? "{|->}" : `{${es.map(([k, x]) => `${r(t.from, k, what, keyHint(hint))} |-> ${r(t.to, x, what, valHint(hint))}`).join(", ")}}`;
      }
      case "optional": {
        const x = expect(v, "variant", what);
        return x.tag === "Nil" ? "nil" : r(t.type, x.value, what);
      }
      case "product":
        return `mk_(${expect(v, "tup", what).items.map((x, i) => r(t.types[i]!, x, what, productHint(hint, i))).join(", ")})`;
      case "record":
        return `mk_${t.module}\`${t.name}(${t.fields.map((f) => r(f.type, field(v, f.name, what), `${what}.${f.name}`, fieldHint(hint, f.name))).join(", ")})`;
      case "ref": {
        const d = namedType(t.module, t.name);
        if (!d) throw new Unrenderable(`type ${t.module}\`${t.name} not found`);
        const enc = opaqueEncoding(project, t.module, t.name);
        if (enc === null) return render(module, d.type, v, t.name, what, binds, "definition");
        const inner =
          enc.kind === "constructor"
            ? `${enc.fn}(${enc.params.map((p) => render(t.module, p.type, field(v, p.name!, what), fieldHint(t.name, p.name!), `${what}.${p.name}`, binds)).join(", ")})`
            : render(t.module, enc.underlying, v, t.name, what, binds, "definition");
        return opaqueBind(module, t.module, t.name, inner, binds);
      }
      case "char":
      case "rat":
      case "real":
      case "function":
      case "operation":
      case "parameter":
      case "void":
      case "unknown":
        throw new Unrenderable(`type ${t.kind} has no Quint representation`);
      default:
        return assertNever(t);
    }
  };

  const expectValue = <K extends VdmValue["kind"]>(v: VdmValue, kind: K, what: string): VdmValue & { readonly kind: K } => {
    const hit = (x: VdmValue): x is VdmValue & { readonly kind: K } => x.kind === kind;
    if (!hit(v)) throw new Unrenderable(`${what}: expected VDM ${kind}, got ${v.kind}`);
    return v;
  };
  const untyped = (v: VdmValue): string => {
    switch (v.kind) {
      case "bool":
        return String(v.v);
      case "int":
        return v.v;
      case "char":
        return vdmChar(v.v);
      case "quote":
        return `<${v.v}>`;
      case "nil":
        return "nil";
      case "token":
        return `mk_token(${untyped(v.v)})`;
      case "seq":
        return v.items.length > 0 && v.items.every((x) => x.kind === "char")
          ? vdmString(v.items.map((x) => (x.kind === "char" ? x.v : "")).join(""))
          : `[${v.items.map(untyped).join(", ")}]`;
      case "set":
        return `{${v.items.map(untyped).join(", ")}}`;
      case "tuple":
        return `mk_(${v.items.map(untyped).join(", ")})`;
      case "map":
        return v.entries.length === 0 ? "{|->}" : `{${v.entries.map(([k, x]) => `${untyped(k)} |-> ${untyped(x)}`).join(", ")}}`;
      case "record":
        return `mk_${v.module}\`${v.name}(${v.fields.map((f) => untyped(f.value)).join(", ")})`;
      default:
        return assertNever(v);
    }
  };
  const accepts = (t: VdmType, v: VdmValue, seen: ReadonlySet<string> = new Set()): boolean => {
    switch (t.kind) {
      case "quote":
        return v.kind === "quote" && v.v === t.value;
      case "bool":
      case "char":
      case "token":
        return v.kind === t.kind;
      case "nat":
      case "nat1":
      case "int":
        return v.kind === "int";
      case "seq":
      case "seq1":
        return v.kind === "seq";
      case "set":
      case "set1":
        return v.kind === "set";
      case "map":
      case "inmap":
        return v.kind === "map";
      case "product":
        return v.kind === "tuple";
      case "optional":
        return v.kind === "nil" || accepts(t.type, v, seen);
      case "record":
        return v.kind === "record" && v.module === t.module && v.name === t.name;
      case "union":
        return t.types.some((x) => accepts(x, v, seen));
      case "ref": {
        const key = `${t.module}\`${t.name}`;
        if (seen.has(key)) return false;
        const d = namedType(t.module, t.name);
        if (d === undefined) return false;
        const next = new Set(seen);
        next.add(key);
        return accepts(d.type, v, next);
      }
      case "rat":
      case "real":
      case "function":
      case "operation":
      case "parameter":
      case "void":
      case "unknown":
        return false;
      default:
        return assertNever(t);
    }
  };
  const renderValue = (module: string, t: VdmType, v: VdmValue, what: string, binds: EvalBind[]): string => {
    const r = (tt: VdmType, vv: VdmValue, w: string): string => renderValue(module, tt, vv, w, binds);
    const recordOf = (rm: string, rn: string, fields: readonly { readonly name: string; readonly type: VdmType }[]): string => {
      const x = expectValue(v, "record", what);
      const parts = fields.map((f) => {
        const fv = x.fields.find((y) => y.name === f.name);
        if (!fv) throw new Unrenderable(`${what}: missing field ${f.name}`);
        return r(f.type, fv.value, `${what}.${f.name}`);
      });
      return `mk_${rm}\`${rn}(${parts.join(", ")})`;
    };
    switch (t.kind) {
      case "bool":
        return String(expectValue(v, "bool", what).v);
      case "nat":
      case "nat1":
      case "int":
        return expectValue(v, "int", what).v;
      case "char":
        return vdmChar(expectValue(v, "char", what).v);
      case "token":
        return untyped(expectValue(v, "token", what));
      case "quote":
        return `<${expectValue(v, "quote", what).v}>`;
      case "union": {
        const m = t.types.find((x) => accepts(x, v));
        if (!m) throw new Unrenderable(`${what}: value ${untyped(v)} does not match any union member`);
        return r(m, v, what);
      }
      case "seq":
      case "seq1":
        return `[${expectValue(v, "seq", what).items.map((x) => r(t.element, x, what)).join(", ")}]`;
      case "set":
      case "set1":
        return `{${expectValue(v, "set", what).items.map((x) => r(t.element, x, what)).join(", ")}}`;
      case "map":
      case "inmap": {
        const es = expectValue(v, "map", what).entries;
        return es.length === 0 ? "{|->}" : `{${es.map(([k, x]) => `${r(t.from, k, what)} |-> ${r(t.to, x, what)}`).join(", ")}}`;
      }
      case "optional":
        return v.kind === "nil" ? "nil" : r(t.type, v, what);
      case "product": {
        const items = expectValue(v, "tuple", what).items;
        if (items.length !== t.types.length) throw new Unrenderable(`${what}: tuple length ${items.length} does not match product type`);
        return `mk_(${items.map((x, i) => r(t.types[i]!, x, what)).join(", ")})`;
      }
      case "record":
        return recordOf(t.module, t.name, t.fields);
      case "ref": {
        const d = namedType(t.module, t.name);
        if (!d) throw new Unrenderable(`type ${t.module}\`${t.name} not found`);
        if (opaqueEncoding(project, t.module, t.name) === null) return r(d.type, v, what);
        return opaqueBind(module, t.module, t.name, renderValue(t.module, d.type, v, what, binds), binds);
      }
      case "rat":
      case "real":
      case "function":
      case "operation":
      case "parameter":
      case "void":
      case "unknown":
        throw new Unrenderable(`value of type ${t.kind} cannot be rendered to VDM expression`);
      default:
        return assertNever(t);
    }
  };

  const unionVariants = (op: Op): readonly string[] | null => {
    const named = (module: string, name: string, seen: ReadonlySet<string> = new Set()): readonly string[] | null => {
      const key = `${module}\`${name}`;
      if (seen.has(key)) return null;
      const d = namedType(module, name);
      if (d === undefined || opaqueEncoding(project, module, name)?.kind === "constructor") return null;
      if (d.type.kind === "union") return d.type.types.map((m) => variantTag(name, m));
      if (d.type.kind !== "ref") return null;
      const next = new Set(seen);
      next.add(key);
      return named(d.type.module, d.type.name, next);
    };
    const t = op.result.type;
    if (t.kind === "union") {
      const typeName = unionTypeName(resultHint(op.name));
      return t.types.map((m) => variantTag(typeName, m));
    }
    return t.kind === "ref" ? named(t.module, t.name) : null;
  };

  return { itf: render, value: renderValue, unionVariants };
}

function canon(v: ItfValue): string {
  switch (v.t) {
    case "int":
      return `i${v.v}`;
    case "str":
      return `s${JSON.stringify(v.v)}`;
    case "bool":
      return `b${v.v}`;
    case "tup":
      return `t(${v.items.map(canon).join(",")})`;
    case "list":
      return `l[${v.items.map(canon).join(",")}]`;
    case "set":
      return `S{${v.items.map(canon).sort().join(",")}}`;
    case "map":
      return `M{${v.entries.map(([k, x]) => `${canon(k)}:${canon(x)}`).sort().join(",")}}`;
    case "rec":
      return `r{${[...v.fields].map(([k, x]) => `${JSON.stringify(k)}=${canon(x)}`).sort().join(",")}}`;
    case "variant":
      return `v${JSON.stringify(v.tag)}(${canon(v.value)})`;
    default:
      return assertNever(v);
  }
}

const sameValue = (a: ItfValue, b: ItfValue): boolean => a === b || canon(a) === canon(b);

function expectMap(v: ItfValue, what: string): readonly (readonly [ItfValue, ItfValue])[] {
  if (v.t !== "map") throw new Unrenderable(`${what}: expected Quint map, got ${v.t}`);
  return v.entries;
}

function expectTuple(v: ItfValue, n: number, what: string): readonly ItfValue[] {
  if (v.t !== "tup" || v.items.length !== n) throw new Unrenderable(`${what}: key expected ${n}-tuple, got ${v.t}`);
  return v.items;
}

function boolItems(value: unknown): readonly boolean[] | null {
  if (typeof value !== "object" || value === null || !("kind" in value) || value.kind !== "seq" || !("items" in value) || !Array.isArray(value.items)) return null;
  const out: boolean[] = [];
  for (const x of value.items as readonly unknown[]) {
    if (typeof x !== "object" || x === null || !("value" in x) || typeof x.value !== "boolean") return null;
    out.push(x.value);
  }
  return out;
}

function errorRule(e: EvalResult): StaticRuleId {
  return e.number === 4055 ? "replay.pre" : e.number === 4060 || e.number === 4079 ? "replay.inv" : "replay.eval";
}

interface Step {
  readonly module: string;
  readonly op: Op;
  readonly pre: Rendered | null;
  readonly post: Rendered | null;
  readonly frame: { readonly fields: readonly string[]; readonly r: Rendered } | null;
  readonly outcome: string | null;
  readonly where: string;
}

interface FnGraphVar {
  readonly name: string;
  readonly module: string;
  readonly fn: VdmFunction;
}

interface FnGraphEntry {
  readonly graph: FnGraphVar;
  readonly args: string;
  readonly result: string;
  readonly pre: Rendered | null;
  readonly check: Rendered | null;
  readonly where: string;
}

interface Initial {
  readonly module: string;
  readonly state: State;
  readonly r: Rendered;
  readonly where: string;
}

export interface ReplayOutcome {
  readonly diagnostics: readonly Diagnostic[];
  readonly replayed: ReadonlyMap<string, number>;
  readonly outcomes: ReadonlyMap<string, ReadonlyMap<string, number>>;
}

const keyOf = (module: string, r: Rendered): string => JSON.stringify([module, r.expr, r.binds]);

const withoutValues = (message: string): string => message.replace(/"[^"]*"/g, '"#"').replace(/(?<![\w.])-?\d+(?:\.\d+)?(?![\w.])/g, "#");

export async function replay(input: ReplayInput): Promise<ReplayOutcome> {
  const callVar = input.callVar;
  const { project } = input;
  const render = renderer(project);
  const owner = elementOfModule(input.structure);
  const subjectOf = (m: string): Subject => (owner.has(m) ? element(owner.get(m)!) : global);
  const mods = new Map(project.modules.map((m) => [m.name, m]));
  const inScope = (m: string): boolean => input.callModules === null || input.callModules.has(m);
  const out: Diagnostic[] = [];
  const tracesByFile = new Map(input.traces.map((t) => [t.file, t]));
  const materializeCited = (msg: string): void => {
    for (const [file, trace] of tracesByFile) {
      if (msg.includes(file)) materializeTrace(trace);
    }
  };
  const fail = (rule: StaticRuleId, m: string, at: VdmLocation | null, msg: string, sink = out): void => {
    materializeCited(msg);
    sink.push(diag(rule, subjectOf(m), vdmPosition(at ?? mods.get(m)!.location), `behavior ${input.module.name}: ${msg}`));
  };

  const stateVar = new Map<string, string>();
  const stateOf = new Map<string, State>();
  for (const m of project.modules) {
    const state = m.definitions.find((d): d is State => d.category === "state");
    if (!state) continue;
    stateOf.set(m.name, state);
    const vars = input.module.decls.filter((d) => d.varType?.module === m.name && d.varType.name === state.name);
    if (vars.length === 1) stateVar.set(m.name, vars[0]!.name);
  }

  const outcomes = new Map<string, Map<string, number>>();
  const outcomeOps = new Map<string, readonly [string, Op]>();
  for (const m of project.modules) {
    if (callVar === null || !inScope(m.name)) continue;
    const exportAll = m.exports.some((e) => e.kind === "all");
    for (const d of m.definitions) {
      if (d.category !== "operation" || !(exportAll || m.exports.some((e) => e.kind === "operation" && e.name === d.name))) continue;
      const variants = render.unionVariants(d);
      if (variants === null) continue;
      outcomes.set(`${m.name}\`${d.name}`, new Map(variants.map((v) => [v, 0])));
      outcomeOps.set(`${m.name}\`${d.name}`, [m.name, d]);
    }
  }

  const reported = new Set<string>();
  const incomplete = (sink: Diagnostic[], m: string, at: VdmLocation, key: string, msg: string): void => {
    if (reported.has(key)) return;
    reported.add(key);
    fail("replay.incomplete", m, at, msg, sink);
  };
  const rendered = new Map<string, Rendered>();
  const share = (module: string, r: Rendered): Rendered => {
    const key = keyOf(module, r);
    const known = rendered.get(key);
    if (known === undefined) rendered.set(key, r);
    return known ?? r;
  };

  const initials: Initial[] = [];
  const initialIssues: Diagnostic[] = [];
  const renderInitials = (trace: ItfTrace): void => {
    const s0 = trace.states[0];
    if (callVar === null || s0 === undefined) return;
    for (const [m, sv] of stateVar) {
      const state = stateOf.get(m)!;
      const start = input.initials.get(m);
      if (!inScope(m) || start === undefined) continue;
      const stateRef: VdmType = { kind: "ref", module: m, name: state.name };
      try {
        const binds: EvalBind[] = [];
        const actual = render.itf(m, stateRef, s0.vars.get(sv)!, state.name, `${m} initial state`, binds);
        const expected = render.value(m, stateRef, start, `${m} initial`, binds);
        initials.push({ module: m, state, r: share(m, { expr: `${actual} = ${expected}`, binds }), where: `${trace.file}#0` });
      } catch (e) {
        if (!(e instanceof Unrenderable)) throw e;
        incomplete(initialIssues, m, state.location, `initial:${m}:${e.message}`, `replay inconclusive for ${m}.${state.name}: cannot render initial state to VDM (${e.message}) at ${trace.file}#0`);
      }
    }
  };

  const bypass = new Map<string, { module: string; sv: string; call: string; where: string; count: number }>();
  const steps: Step[] = [];
  const stepIssues: Diagnostic[] = [];
  const renderSteps = (trace: ItfTrace): void => {
    trace.states.forEach((st, i) => {
      if (i === 0 || callVar === null) return;
      const prev = trace.states[i - 1]!;
      const call = st.vars.get(callVar);
      const callTag = call?.t === "variant" ? call.tag : "?";
      const where = `${trace.file}#${i} (${st.action ?? "?"})`;
      for (const [m, sv] of stateVar) {
        if (!inScope(m) || callTag === m || sameValue(prev.vars.get(sv)!, st.vars.get(sv)!)) continue;
        const key = JSON.stringify([m, st.action, callTag]);
        const b = bypass.get(key);
        if (b) b.count++;
        else bypass.set(key, { module: m, sv, call: callTag, where, count: 1 });
      }

      if (!call || call.t !== "variant" || call.tag === "NoCall" || call.value.t !== "variant") return;
      const m = call.tag;
      if (!inScope(m)) return;
      const opv = call.value;
      const op = mods.get(m)?.definitions.find((d): d is Op => d.category === "operation" && d.name === opv.tag);
      if (!op) return;
      const state = stateOf.get(m);
      const sv = stateVar.get(m);
      if (state && !sv) {
        incomplete(stepIssues, m, state.location, `nostate:${m}`, `replay inconclusive for ${m}.${state.name}: requires exactly 1 Quint var of type ${m}::${state.name}`);
        return;
      }
      try {
        const binds: EvalBind[] = [];
        const payload = opv.value;
        const arg = (n: string): ItfValue => {
          if (payload.t !== "rec" || !payload.fields.has(n)) throw new Unrenderable(`payload missing field ${n}`);
          return payload.fields.get(n)!;
        };
        const args = op.params.map((p) => render.itf(m, p.type, arg(p.name!), fieldHint(op.name, p.name!), `${m}.${op.name}.${p.name}`, binds));
        const res = op.result.type.kind === "void" ? [] : [render.itf(m, op.result.type, arg("result"), resultHint(op.name), `${m}.${op.name}.result`, binds)];
        const stateRef: VdmType | null = state ? { kind: "ref", module: m, name: state.name } : null;
        const before = stateRef ? [render.itf(m, stateRef, prev.vars.get(sv!)!, stateRef.name, `${m} state before call`, binds)] : [];
        const after = stateRef ? [render.itf(m, stateRef, st.vars.get(sv!)!, stateRef.name, `${m} state after call`, binds)] : [];
        const frameFields = (state?.fields ?? [])
          .map((f) => f.name)
          .filter((f) => op.ext?.rd.includes(f) || !(op.ext?.wr.includes(f) || op.writes.includes(f)));
        const result = op.result.type.kind === "void" ? null : arg("result");
        steps.push({
          module: m,
          op,
          pre: op.pre !== null ? share(m, { expr: `pre_${op.name}(${[...args, ...before].join(", ")})`, binds }) : null,
          post: op.post !== null ? share(m, { expr: `post_${op.name}(${[...args, ...res, ...before, ...after].join(", ")})`, binds }) : null,
          frame:
            frameFields.length === 0
              ? null
              : {
                  fields: frameFields,
                  r: share(m, { expr: `let ssot_before = ${before[0]}, ssot_after = ${after[0]} in [${frameFields.map((f) => `ssot_before.${f} = ssot_after.${f}`).join(", ")}]`, binds }),
                },
          outcome: outcomes.has(`${m}\`${op.name}`) && result?.t === "variant" ? result.tag : null,
          where,
        });
      } catch (e) {
        if (!(e instanceof Unrenderable)) throw e;
        incomplete(stepIssues, m, op.location, `render:${m}.${op.name}:${e.message}`, `replay inconclusive for ${m}.${op.name}: cannot render Quint value to VDM (${e.message}) at ${where}`);
      }
    });
  };
  const fnGraphVars: readonly FnGraphVar[] = input.module.decls.flatMap((d): FnGraphVar[] => {
    const t = d.varType;
    if (d.kind !== "var" || t === null || !t.name.startsWith(FN_GRAPH_PREFIX)) return [];
    const m = mods.get(t.module);
    if (m === undefined || bindType(m, t.name) !== undefined) return [];
    const fn = modelCandidates(m).find((x) => x.name === t.name.slice(FN_GRAPH_PREFIX.length));
    return fn === undefined ? [] : [{ name: d.name, module: m.name, fn }];
  });
  const drift = new Map<string, { graph: FnGraphVar; where: string; count: number }>();
  const tables = new Set<string>();
  const entries: FnGraphEntry[] = [];
  const graphIssues: Diagnostic[] = [];
  const checkGraphs = (trace: ItfTrace): void => {
    const s0 = trace.states[0];
    if (s0 === undefined) return;
    for (const mv of fnGraphVars) {
      const v0 = s0.vars.get(mv.name);
      if (v0 === undefined) continue;
      const changedAt = trace.states.findIndex((st) => !sameValue(st.vars.get(mv.name) ?? v0, v0));
      if (changedAt > 0) {
        const d = drift.get(mv.name);
        if (d) d.count++;
        else drift.set(mv.name, { graph: mv, where: `${trace.file}#${changedAt} (${trace.states[changedAt]!.action ?? "?"})`, count: 1 });
      }
      const tableKey = JSON.stringify([mv.module, mv.fn.name, canon(v0)]);
      if (tables.has(tableKey)) continue;
      tables.add(tableKey);
      const fn = mv.fn;
      const what = `function graph ${mv.name} (${mv.module}::${FN_GRAPH_PREFIX}${fn.name})`;
      try {
        for (const [k, r] of expectMap(v0, what)) {
          const binds: EvalBind[] = [];
          const keys = fn.params.length === 1 ? [k] : expectTuple(k, fn.params.length, what);
          const args = fn.params.map((p, i) => render.itf(mv.module, p.type, keys[i]!, functionParamHint(fn.name, p, i), `${what} arg`, binds));
          const result = render.itf(mv.module, fn.result.type, r, resultHint(fn.name), `${what} result`, binds);
          const check =
            fn.kind === "implicit"
              ? fn.post === null ? null : `post_${fn.name}(${[...args, result].join(", ")})`
              : fn.body === "specified" ? `${fn.name}(${args.join(", ")}) = ${result}` : null;
          entries.push({
            graph: mv,
            args: args.join(", "),
            result,
            pre: fn.pre === null ? null : { expr: `pre_${fn.name}(${args.join(", ")})`, binds },
            check: check === null ? null : { expr: check, binds },
            where: trace.file,
          });
        }
      } catch (e) {
        if (!(e instanceof Unrenderable)) throw e;
        incomplete(graphIssues, mv.module, fn.location, `fn-graph:${mv.module}.${fn.name}:${e.message}`, `replay inconclusive for ${mv.module}.${fn.name}: cannot render ${what} to VDM (${e.message}) at ${trace.file}#0`);
      }
    }
  };
  for (const trace of loadTraces(input.traces)) {
    renderInitials(trace);
    renderSteps(trace);
    checkGraphs(trace);
  }
  out.push(...initialIssues, ...stepIssues, ...graphIssues);
  for (const d of drift.values())
    fail(
      "replay.fn-graph",
      d.graph.module,
      d.graph.fn.location,
      `function graph var ${d.graph.name} (${d.graph.module}::${FN_GRAPH_PREFIX}${d.graph.fn.name}) mutated mid-trace; function graphs must stay constant after init (${d.count} traces); first at ${d.where}`,
    );

  for (const b of bypass.values()) {
    const state = stateOf.get(b.module)!;
    fail(
      "behavior.call",
      b.module,
      state.location,
      `state var ${b.sv} (${b.module}::${state.name}) mutated when ${callVar} is ${b.call} (${b.count} steps); first at ${b.where}; contract state may only change via ${b.module} Call`,
    );
  }

  const items = new Map<string, readonly [string, Rendered]>();
  for (const s of steps) for (const r of [s.pre, s.post, s.frame?.r ?? null]) if (r !== null) items.set(keyOf(s.module, r), [s.module, r]);
  for (const c of initials) items.set(keyOf(c.module, c.r), [c.module, c.r]);
  for (const e of entries) for (const r of [e.pre, e.check]) if (r !== null) items.set(keyOf(e.graph.module, r), [e.graph.module, r]);
  const list = [...items.values()];
  const results = await evaluate(input.vdmFiles, list.map(([m, r]) => ({ module: m, expr: r.expr, binds: r.binds })));
  const byKey = new Map<string, EvalResult>(list.map(([m, r], i) => [keyOf(m, r), results[i]!]));

  const vdmjError = (e: EvalResult): string => (e.number !== undefined && e.number !== 0 ? `VDMJ ${e.number}: ${e.message}` : `VDMJ: ${e.message}`);
  type Verdict = { readonly rule: StaticRuleId; readonly why: string; readonly error: boolean } | "holds";
  const boolVerdict = (e: EvalResult, label: string, falseRule: StaticRuleId, falseWhy: string): Verdict => {
    if (e.kind === "error" || e.kind === "invalidExpression") {
      const rule = errorRule(e);
      const why = rule === "replay.inv" ? `violated VDM type/state invariant (${vdmjError(e)})` : `VDMJ evaluation error in ${label}: ${vdmjError(e)}`;
      return { rule, why, error: true };
    }
    if (e.value?.kind === "bool" && typeof e.value.value === "boolean") return e.value.value ? "holds" : { rule: falseRule, why: falseWhy, error: false };
    return { rule: "replay.eval", why: `${label} did not evaluate to bool: ${e.text}`, error: true };
  };
  const frameVerdict = (s: Step, f: NonNullable<Step["frame"]>): Verdict => {
    const e = byKey.get(keyOf(s.module, f.r))!;
    if (e.kind === "error" || e.kind === "invalidExpression") {
      const rule = errorRule(e);
      const why = rule === "replay.inv" ? `violated VDM type/state invariant during frame condition check (${vdmjError(e)})` : `VDMJ evaluation error in frame condition check for ${s.op.name}: ${vdmjError(e)}`;
      return { rule, why, error: true };
    }
    const eq = boolItems(e.value);
    if (eq === null || eq.length !== f.fields.length) return { rule: "replay.eval", why: `frame condition check for ${s.op.name} did not return ${f.fields.length} booleans: ${e.text}`, error: true };
    const changed = f.fields.filter((_, i) => !eq[i]);
    if (changed.length === 0) return "holds";
    const ext = s.op.ext === null ? "no ext clause" : `ext rd: ${s.op.ext.rd.join(", ") || "none"}; ext wr: ${s.op.ext.wr.join(", ") || "none"}`;
    return { rule: "replay.frame", why: `frame condition violated: unmodified/read-only state field(s) ${changed.join(", ")} changed (${ext}; writes: ${s.op.writes.join(", ") || "none"})`, error: false };
  };

  const failures = new Map<string, { rule: StaticRuleId; module: string; at: VdmLocation; label: string; unit: string; where: string; r: Rendered; why: string; count: number }>();
  const record = (v: Exclude<Verdict, "holds">, module: string, at: VdmLocation, label: string, unit: string, where: string, r: Rendered): void => {
    const fk = JSON.stringify([v.rule, module, label, v.why]);
    const f = failures.get(fk);
    if (f) f.count++;
    else failures.set(fk, { rule: v.rule, module, at, label, unit, where, r, why: v.why, count: 1 });
  };

  for (const c of initials) {
    const sv = stateVar.get(c.module)!;
    const v = boolVerdict(byKey.get(keyOf(c.module, c.r))!, `${c.module} initial state`, "replay.initial", `initial value of ${sv} does not match VDM init`);
    if (v !== "holds") record(v, c.module, c.state.location, `${c.module}\`${c.state.name}`, "traces", c.where, c.r);
  }

  const replayed = new Map<string, number>();
  for (const s of steps) {
    const key = `${s.module}\`${s.op.name}`;
    replayed.set(key, (replayed.get(key) ?? 0) + 1);
    if (s.outcome !== null) {
      const counts = outcomes.get(key)!;
      counts.set(s.outcome, (counts.get(s.outcome) ?? 0) + 1);
    }
    const pre = s.pre === null ? "holds" : boolVerdict(byKey.get(keyOf(s.module, s.pre))!, `pre_${s.op.name}`, "replay.pre", `precondition pre_${s.op.name} violated`);
    const post = pre !== "holds" || s.post === null ? "holds" : boolVerdict(byKey.get(keyOf(s.module, s.post))!, `post_${s.op.name}`, "replay.post", `postcondition post_${s.op.name} violated`);
    if (pre !== "holds") record(pre, s.module, s.op.location, key, "steps", s.where, s.pre!);
    if (post !== "holds") record(post, s.module, s.op.location, key, "steps", s.where, s.post!);
    const frame = s.frame === null ? "holds" : frameVerdict(s, s.frame);
    const sameError = frame !== "holds" && frame.error && ((pre !== "holds" && pre.error) || (post !== "holds" && post.error));
    if (frame !== "holds" && !sameError) record(frame, s.module, s.op.location, key, "steps", s.where, s.frame!.r);
  }
  const fnGraphFailures = new Map<string, { rule: StaticRuleId; entry: FnGraphEntry; why: string; count: number }>();
  const fnGraphVerdict = (e: FnGraphEntry, r: Rendered, label: string, falseWhy: string): boolean => {
    const v = byKey.get(keyOf(e.graph.module, r))!;
    const failure: { readonly rule: StaticRuleId; readonly why: string; readonly cause: string } | null =
      v.kind === "error" || v.kind === "invalidExpression"
        ? { rule: "replay.eval", why: `VDMJ evaluation error in ${label}: ${vdmjError(v)}`, cause: `VDMJ evaluation error in ${label}: ${v.number ?? "?"}: ${withoutValues(v.message ?? "")}` }
        : v.value?.kind === "bool" && typeof v.value.value === "boolean"
          ? v.value.value ? null : { rule: "replay.fn-graph", why: falseWhy, cause: falseWhy }
          : { rule: "replay.eval", why: `${label} did not evaluate to bool: ${v.text}`, cause: `${label} did not evaluate to bool` };
    if (failure === null) return true;
    const key = JSON.stringify([failure.rule, e.graph.name, failure.cause]);
    const f = fnGraphFailures.get(key);
    if (f) f.count++;
    else fnGraphFailures.set(key, { rule: failure.rule, entry: e, why: failure.why, count: 1 });
    return false;
  };
  for (const e of entries) {
    const fn = e.graph.fn;
    const preHolds = e.pre === null || fnGraphVerdict(e, e.pre, `pre_${fn.name}`, `violated pre_${fn.name} (entry defined outside precondition)`);
    if (preHolds && e.check !== null)
      fnGraphVerdict(
        e,
        e.check,
        fn.kind === "implicit" ? `post_${fn.name}` : fn.name,
        fn.kind === "implicit" ? `violated post_${fn.name} (mapped result not permitted by postcondition)` : `violated ${fn.name}(args) = result`,
      );
  }
  for (const f of fnGraphFailures.values()) {
    const m = f.entry.graph;
    fail(f.rule, m.module, m.fn.location, `function graph ${m.name} (${m.module}::${FN_GRAPH_PREFIX}${m.fn.name}) ${f.why} (${f.count} entries); first: (${f.entry.args}) |-> ${f.entry.result}; trace: ${f.entry.where}`);
  }

  for (const f of failures.values()) {
    const binds = f.r.binds.map((b) => `${b.name} = ${b.module}: ${b.expr}`).join("; ");
    const text = `${f.r.expr}${binds ? ` where ${binds}` : ""}`;
    fail(f.rule, f.module, f.at, `${f.label} ${f.why} (${f.count} ${f.unit}); first at ${f.where}; expr: ${text.length > 500 ? `${text.slice(0, 500)}...` : text}`);
  }

  for (const [key, counts] of outcomes) {
    const [m, op] = outcomeOps.get(key)!;
    const unseen = [...counts].filter(([, n]) => n === 0).map(([v]) => v);
    out.push(
      diag(
        "replay.outcome",
        subjectOf(m),
        vdmPosition(op.location),
        `${key} result union variants: ${[...counts].map(([v, n]) => `${v}x${n}`).join(", ")}${unseen.length > 0 ? `; uncovered: ${unseen.join(", ")}` : ""}`,
        "info",
      ),
    );
  }
  return { diagnostics: out, replayed, outcomes };
}
