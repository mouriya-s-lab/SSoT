import type { VdmDefinition, VdmModule, VdmParam, VdmProject, VdmType } from "./compile/vdm";
import { assertNever } from "./diag";
import { bindType } from "./gen/binding";

type Fn = Extract<VdmDefinition, { category: "function" }>;

export type OpaqueEncoding =
  | { readonly kind: "constructor"; readonly module: string; readonly type: string; readonly fn: string; readonly params: readonly VdmParam[] }
  | { readonly kind: "structure"; readonly module: string; readonly type: string; readonly underlying: VdmType };

export function isOpaque(m: VdmModule, name: string): boolean {
  return !m.exports.some((e) => e.kind === "all") && m.exports.some((e) => e.kind === "type" && e.name === name && !e.struct);
}

function exportsFunction(m: VdmModule, name: string): boolean {
  return m.exports.some((e) => e.kind === "all" || (e.kind === "function" && e.name === name));
}

function reaches(project: VdmProject, t: VdmType, target: string, seen: Set<string>): boolean {
  switch (t.kind) {
    case "ref": {
      const key = `${t.module}\`${t.name}`;
      if (key === target) return true;
      if (seen.has(key)) return false;
      seen.add(key);
      const bound = bindType(project.modules.find((m) => m.name === t.module), t.name);
      return bound ? reaches(project, bound.type, target, seen) : false;
    }
    case "record":
      return t.fields.some((f) => reaches(project, f.type, target, seen));
    case "seq":
    case "seq1":
    case "set":
    case "set1":
      return reaches(project, t.element, target, seen);
    case "map":
    case "inmap":
      return reaches(project, t.from, target, seen) || reaches(project, t.to, target, seen);
    case "optional":
      return reaches(project, t.type, target, seen);
    case "product":
    case "union":
      return t.types.some((x) => reaches(project, x, target, seen));
    case "function":
    case "operation":
      return [...t.params, t.result].some((x) => reaches(project, x, target, seen));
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
      return false;
    default:
      return assertNever(t);
  }
}

export function opaqueEncoding(project: VdmProject, module: string, type: string): OpaqueEncoding | null {
  const m = project.modules.find((x) => x.name === module);
  if (!m || !isOpaque(m, type)) return null;
  const target = `${module}\`${type}`;
  const ctor = m.definitions.find(
    (d): d is Fn =>
      d.category === "function" &&
      d.kind === "explicit" &&
      d.body === "specified" &&
      exportsFunction(m, d.name) &&
      d.result.type.kind === "ref" &&
      d.result.type.module === module &&
      d.result.type.name === type &&
      d.params.every((p) => p.name !== null && !reaches(project, p.type, target, new Set())),
  );
  if (ctor) return { kind: "constructor", module, type, fn: ctor.name, params: ctor.params };
  const bound = bindType(m, type);
  if (!bound) throw new Error(`type definition not found: ${target}`);
  return { kind: "structure", module, type, underlying: bound.type };
}
