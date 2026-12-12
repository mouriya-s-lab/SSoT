// 生成阶段：VDM 投影 → .gen/contract.qnt。
// 输出文本、逐行来源（Quint 编译诊断据此映射回 VDM 定义）以及本阶段的诊断。
import { type Diagnostic, type Position, type Subject, assertNever, diag, global } from "../diag";
import { type VdmDefinition, type VdmField, type VdmModule, type VdmParam, type VdmProject, type VdmType, type VdmValue, vdmPosition } from "../compile/vdm";
import { opaqueEncoding } from "../opaque";
import { fieldNameProblem, moduleNameProblem, typeNameProblem } from "./quint-names";
import { planPureFunctions } from "./purefn";

export interface Origin {
  readonly module: string;
  readonly at: Position;
}

export interface ContractGen {
  readonly text: string;
  /** 1 起算的行号 → 生成这一行的 VDM 定义。 */
  readonly origins: ReadonlyMap<number, Origin>;
  /** 生成了 Call 的模块（有导出操作）。 */
  readonly callModules: readonly string[];
  /** 生成到 contract.qnt 里的全部模块（契约盒子 + 按需可达的非空理论模块）。 */
  readonly generatedModules: readonly string[];
  readonly pureLines: ReadonlyMap<number, string>;
  readonly variants: ReadonlyMap<string, string>;
  readonly diagnostics: readonly Diagnostic[];
}

type Op = Extract<VdmDefinition, { category: "operation" }>;
type TypeDef = Extract<VdmDefinition, { category: "type" }>;
export type VdmFunction = Extract<VdmDefinition, { category: "function" }>;

export const MODEL_PREFIX = "Model_";
export const modelTypeName = (fn: string): string => `${MODEL_PREFIX}${fn}`;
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

  const typeDef = (module: string, name: string): TypeDef | undefined =>
    byName.get(module)?.definitions.find((d): d is TypeDef => d.category === "type" && d.name === name);

  const claim = (g: ModuleGen, name: string, owner: string, at: Position): boolean => {
    const previous = g.owners.get(name);
    if (previous === undefined) {
      g.owners.set(name, owner);
      return true;
    }
    if (previous !== owner) report(g.module.name, at, "gen.names", `生成的 Quint 类型名 ${name} 冲突：${previous} 与 ${owner}`);
    return false;
  };

  const fieldName = (name: string): string => {
    const problem = fieldNameProblem(name);
    if (problem !== null) throw new Unmappable(problem);
    return name;
  };

  // 发出命名类型（及其可达的命名类型）；映射不了时抛 Unmappable，由调用处报诊断。
  const visiting = new Set<string>();
  const emitType = (module: string, name: string): void => {
    const g = ensureGen(module);
    const key = `${module}\`${name}`;
    if (!g) throw new Unmappable((theoryModules.has(module) ? moduleNameProblem(module) : null) ?? `类型 ${key} 所在的模块不是承载契约的元素的模块或理论模块`);
    if (visiting.has(key)) throw new Unmappable(`类型 ${key} 是递归类型，Quint 不能表示`);
    if (g.owners.get(name) === key) return;
    const def = typeDef(module, name);
    if (!def) throw new Unmappable(`找不到类型定义 ${key}`);
    const nameProblem = typeNameProblem(name);
    if (nameProblem !== null) throw new Unmappable(nameProblem);
    const origin = { module, at: vdmPosition(def.location) };
    if (!claim(g, name, key, origin.at)) return;
    visiting.add(key);
    const caller = currentOrigin;
    currentOrigin = origin;
    try {
      const enc = opaqueEncoding(project, module, name);
      const payload = optionalPayload(def.type);
      if (enc?.kind === "constructor") {
        // (i) 不透明类型：Quint 存公开构造入口的入参。
        g.lines.push({ text: `  type ${name} = { ${enc.params.map((p) => `${fieldName(p.name!)}: ${translate(module, p.type, fieldHint(name, p.name!), `${name}.${p.name}`)}`).join(", ")} }`, origin });
      } else if (def.type.kind === "union" || def.type.kind === "quote") {
        const members = def.type.kind === "union" ? def.type.types : [def.type];
        g.lines.push({ text: `  type ${name} = ${sum(module, unionTypeName(name, "definition"), members)}`, origin });
      } else if (payload !== null) {
        const union = fieldHint(name, "Some");
        if (!claim(g, union, `匿名并类型 ${module}\`${name}`, origin.at)) throw new Unmappable(`类型 ${name} 的可选并类型载荷名 ${union} 已被占用`);
        g.imports.add("Vdm");
        synth.push({ module, name: union, tags: name, types: payload.members, origin });
        g.lines.push({ text: `  type ${name} = ${"Vdm::Opt[".repeat(payload.depth)}${union}${"]".repeat(payload.depth)}`, origin });
      } else {
        g.lines.push({ text: `  type ${name} = ${translate(module, def.type, name)}`, origin });
      }
    } catch (error) {
      g.owners.delete(name);
      throw error;
    } finally {
      currentOrigin = caller;
      visiting.delete(key);
    }
  };

  // 匿名并类型：在所在模块合成一个命名和类型。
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
            throw new Unmappable(`并类型 ${typeName} 的成员只能是引号、命名类型或基本类型，遇到 ${t.kind}`);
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
        if (claim(ensureGen(module)!, name, `匿名并类型 ${module}\`${source}`, currentOrigin.at))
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
        throw new Unmappable(`${t.kind} 不能映射到 Quint`);
      default:
        return assertNever(t);
    }
  };

  const hasValueKind = <K extends VdmValue["kind"]>(v: VdmValue, kind: K): v is VdmValue & { readonly kind: K } => v.kind === kind;
  const expectValue = <K extends VdmValue["kind"]>(v: VdmValue, kind: K): VdmValue & { readonly kind: K } => {
    if (!hasValueKind(v, kind)) throw new Unmappable(`初态期望 ${kind} 值，实际 ${v.kind}`);
    return v;
  };
  const stringLiteral = (v: VdmValue): string => {
    const text = expectValue(v, "seq").items.map((x) => expectValue(x, "char").v).join("");
    const bad = [...text].filter((c) => c === '"' || c === "\\" || c === "\n" || c === "\r");
    if (bad.length > 0) throw new Unmappable(`初态字符串含 Quint 字符串字面量无法表示的字符：${bad.map((c) => c === '"' ? "双引号" : c === "\\" ? "反斜杠" : c === "\n" ? "换行" : "回车").join("、")}`);
    return `"${text}"`;
  };

  const renderFields = (module: string, fields: readonly VdmField[], value: VdmValue, hint: string, owner = module): string => {
    const record = expectValue(value, "record");
    return `{ ${fields.map((f) => {
      const field = record.fields.find((x) => x.name === f.name);
      if (!field) throw new Unmappable(`初态记录 ${record.name} 缺少字段 ${f.name}`);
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
          throw new Unmappable(`初态整数 ${value} 不属于 ${t.kind}`);
        return value;
      }
      case "token":
        return stringLiteral(expectValue(v, "token").v);
      case "ref": {
        const def = typeDef(t.module, t.name);
        if (!def) throw new Unmappable(`找不到类型定义 ${t.module}\`${t.name}`);
        const encoding = opaqueEncoding(project, t.module, t.name);
        if (encoding?.kind === "constructor")
          throw new Unmappable("初态含经构造入口编码的不透明值，无法反推入参");
        return renderValue(module, def.type, v, t.name, t.module, "definition");
      }
      case "record": {
        const value = expectValue(v, "record");
        if (value.module !== t.module || value.name !== t.name)
          throw new Unmappable(`初态记录 ${value.module}\`${value.name} 不属于 ${t.module}\`${t.name}`);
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
        if (items.length !== t.types.length) throw new Unmappable("初态积类型的分量数不匹配");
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
        throw new Unmappable(`初态值 ${v.kind} 不对应并类型 ${hint} 的可映射成员`);
      }
      case "char":
      case "rat":
      case "real":
      case "function":
      case "operation":
      case "parameter":
      case "void":
      case "unknown":
        throw new Unmappable(`${t.kind} 的初态不能映射到 Quint`);
      default:
        return assertNever(t);
    }
  };

  const report = (module: string, at: Position | null, rule: "gen.unmappable" | "gen.names", msg: string): void => {
    diagnostics.push(diag(rule, subjectOf(module), at, msg));
  };

  // 合成的匿名并类型（可能再合成新的，循环到不再增长）。
  const drainSynth = (): void => {
    while (synth.length > 0) {
      const s = synth.shift()!;
      const sg = ensureGen(s.module)!;
      try {
        currentOrigin = s.origin;
        sg.lines.push({ text: `  type ${s.name} = ${sum(s.module, s.tags, s.types)}`, origin: s.origin });
      } catch (e) {
        if (!(e instanceof Unmappable)) throw e;
        report(s.module, s.origin.at, "gen.unmappable", `匿名并类型 ${s.name}：${e.message}`);
      }
    }
  };

  const callModules: string[] = [];
  // 只对契约盒子主动生成导出类型、状态与 Call；理论模块只在被契约盒子传递引用时按需创建 ModuleGen。
  for (const g of [...gens.values()]) {
    const m = g.module;
    const exportAll = m.exports.some((e) => e.kind === "all");
    const exportedTypes = m.definitions.filter(
      (d): d is TypeDef => d.category === "type" && (exportAll || m.exports.some((e) => e.kind === "type" && e.name === d.name)),
    );
    for (const t of exportedTypes) {
      currentOrigin = { module: m.name, at: vdmPosition(t.location) };
      if (t.name === "Call") {
        report(m.name, currentOrigin.at, "gen.names", "导出类型不能叫 Call（生成的调用类型名）");
        continue;
      }
      try {
        emitType(m.name, t.name);
      } catch (e) {
        if (!(e instanceof Unmappable)) throw e;
        report(m.name, currentOrigin.at, "gen.unmappable", `类型 ${t.name}：${e.message}`);
      }
    }
    // VDM 状态也生成为 Quint 类型，Quint 状态直接用它。
    const state = m.definitions.find((d): d is Extract<VdmDefinition, { category: "state" }> => d.category === "state");
    if (state) {
      const key = `${m.name}\`${state.name}`;
      const at = vdmPosition(state.location);
      if (g.owners.get(state.name) === key) {
        report(m.name, at, "gen.names", `生成的 Quint 类型名 ${state.name} 冲突：类型 ${key} 与 状态 ${key}`);
      } else if (claim(g, state.name, key, at)) {
        currentOrigin = { module: m.name, at };
        visiting.add(key);
        try {
          const fields = state.fields.map((f) => `${f.name}: ${translate(m.name, f.type, fieldHint(state.name, f.name), `${state.name}.${f.name}`)}`);
          g.lines.push({ text: `  type ${state.name} = { ${fields.join(", ")} }`, origin: currentOrigin });
        } catch (e) {
          if (!(e instanceof Unmappable)) throw e;
          g.owners.delete(state.name);
          report(m.name, currentOrigin.at, "gen.unmappable", `状态 ${state.name}：${e.message}`);
        } finally {
          visiting.delete(key);
        }
        if (g.owners.get(state.name) === key) {
          try {
            if (state.initial === null) throw new Unmappable("VDMJ 未能求出 initial");
            g.lines.push({
              text: `  pure val initial: ${state.name} = ${renderFields(m.name, state.fields, state.initial, state.name)}`,
              origin: currentOrigin,
            });
          } catch (e) {
            if (!(e instanceof Unmappable)) throw e;
            report(m.name, currentOrigin.at, "gen.unmappable", `状态 ${state.name}：${e.message}`);
          }
        }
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
        report(m.name, currentOrigin.at, "gen.names", `导出操作 ${op.name} 的形参必须是标识符：${bad.map((p) => p.pattern).join(", ")}`);
        continue;
      }
      if (op.params.some((p) => p.name === "result")) {
        report(m.name, currentOrigin.at, "gen.names", `导出操作 ${op.name} 的形参不能叫 result（载荷保留字段）`);
        continue;
      }
      try {
        const fields = op.params.map((p) => `${p.name}: ${translate(m.name, p.type, fieldHint(op.name, p.name!), `${op.name}.${p.name}`)}`);
        if (op.result.type.kind !== "void") fields.push(`result: ${translate(m.name, op.result.type, resultHint(op.name), `${op.name}.result`)}`);
        variants.push({ text: fields.length === 0 ? `    | ${op.name}` : `    | ${op.name}({ ${fields.join(", ")} })`, origin: currentOrigin });
      } catch (e) {
        if (!(e instanceof Unmappable)) throw e;
        report(m.name, currentOrigin.at, "gen.unmappable", `操作 ${op.name} 的签名：${e.message}`);
      }
    }
    drainSynth();
    if (variants.length > 0 && claim(g, "Call", `${m.name} 的调用类型`, vdmPosition(m.location))) {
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
        if (g === undefined || nameProblem !== null || g.owners.has(name)) throw new Unmappable(`函数 ${fn.name} 不能生成模型表类型 ${name}`);
        currentOrigin = origin;
        const keys = fn.params.map((p, i) => translate(m.name, p.type, functionParamHint(fn.name, p, i), `${fn.name}.${p.name ?? i + 1}`));
        const result = translate(m.name, fn.result.type, resultHint(fn.name), `${fn.name}.result`);
        const key = keys.length === 1 ? arrowOperand(fn.params[0]!.type, keys[0]!) : `(${keys.join(", ")})`;
        claim(g, name, `${m.name}\`${fn.name} 的模型表类型`, origin.at);
        g.lines.push({ text: `  type ${name} = ${key} -> ${result}`, origin });
      });
    }
  }

  const pure = planPureFunctions(project, (module) => contractModules.has(module) || theoryModules.has(module));
  const unemitted = new Map<string, string>();
  const reportFunction = (f: { readonly module: string; readonly at: Position; readonly name: string; readonly what: "function" | "value" }, reason: string): void => {
    diagnostics.push(diag("gen.function", subjectOf(f.module), f.at, `${f.what === "function" ? "显式函数" : "值"} ${f.name} 没有生成 Quint 定义：${reason}`, "info"));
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
      unemitted.set(f.key, `依赖的 ${blocked} 无法生成：${unemitted.get(blocked)}`);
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

  // 剪掉按需创建但未生成任何行的空理论模块（例如被引用的类型全部映射失败时）。
  for (const [name, g] of [...gens]) {
    if (!contractModules.has(name) && g.lines.length === 0) gens.delete(name);
  }

  // 模块按 import 依赖排序；VDM import 环由 contract.imports 拒绝，投影另外检查生成类型引用是否成环。
  const order: string[] = [];
  const seen = new Set<string>();
  const visit = (n: string, path: Set<string>): void => {
    if (seen.has(n)) return;
    if (path.has(n)) {
      diagnostics.push(diag("gen.unmappable", subjectOf(n), null, `生成的 Quint 模块之间出现循环引用（经 ${[...path].join(" → ")}）`));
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
    { text: "// 由 ssot gen 从 contract/*.vdmsl 生成；只读，不要手改。", origin: null },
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
  if (gens.size === 0) diagnostics.push(diag("gen.unmappable", global, null, "没有任何承载契约的 VDM 模块", "warning"));
  return { text: `${out.map((l) => l.text).join("\n")}\n`, origins, callModules: callModules.toSorted(), generatedModules: order, pureLines, variants, diagnostics };
}
