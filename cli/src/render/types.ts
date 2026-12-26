import type { VdmDefinition, VdmProject, VdmType } from "../compile/vdm";
import type { Explored } from "../explore/vdm";
import { assertNever } from "../diag";
import { type BoxObligation, type BoxPredicate, clauseText, obligationsOf, sampleOf, vdmTypeName } from "./box";

export type TypeShape =
  | { readonly kind: "record"; readonly fields: readonly { readonly name: string; readonly type: string }[] }
  | { readonly kind: "union"; readonly alternatives: readonly string[] }
  | { readonly kind: "quote"; readonly value: string }
  | { readonly kind: "alias"; readonly type: string };

export interface TypeNode {
  readonly id: string;
  readonly module: string;
  readonly name: string;
  readonly category: "type" | "state";
  readonly shape: TypeShape;
  readonly inv: BoxPredicate | null;
  readonly obligations: readonly BoxObligation[];
}

export interface TypeEdge {
  readonly source: string;
  readonly target: string;
  readonly fields: readonly string[];
}

export interface TypesDiagram {
  readonly module: string;
  readonly element: string;
  readonly nodes: readonly TypeNode[];
  readonly edges: readonly TypeEdge[];
}

const typeId = (module: string, name: string): string => `${module}\`${name}`;

function shapeOf(type: VdmType): TypeShape {
  switch (type.kind) {
    case "record": return { kind: "record", fields: type.fields.map((f) => ({ name: f.name, type: vdmTypeName(f.type) })) };
    case "union": return { kind: "union", alternatives: type.types.map(vdmTypeName) };
    case "quote": return { kind: "quote", value: vdmTypeName(type) };
    case "nat": case "nat1": case "int": case "rat": case "real": case "bool": case "char": case "token": case "void": case "unknown":
    case "parameter": case "ref": case "seq": case "seq1": case "set": case "set1": case "map": case "inmap": case "optional": case "product":
    case "function": case "operation":
      return { kind: "alias", type: vdmTypeName(type) };
    default: return assertNever(type);
  }
}

function referencesOf(type: VdmType, out: Map<string, { readonly module: string; readonly name: string }>): void {
  switch (type.kind) {
    case "nat": case "nat1": case "int": case "rat": case "real": case "bool": case "char": case "token": case "void": case "unknown":
    case "parameter": case "quote":
      return;
    case "ref": out.set(typeId(type.module, type.name), { module: type.module, name: type.name }); return;
    case "record": out.set(typeId(type.module, type.name), { module: type.module, name: type.name }); return;
    case "seq": case "seq1": case "set": case "set1": referencesOf(type.element, out); return;
    case "map": case "inmap": referencesOf(type.from, out); referencesOf(type.to, out); return;
    case "optional": referencesOf(type.type, out); return;
    case "product": case "union": for (const t of type.types) referencesOf(t, out); return;
    case "function": case "operation": for (const t of type.params) referencesOf(t, out); referencesOf(type.result, out); return;
    default: assertNever(type);
  }
}

type Named = Extract<VdmDefinition, { readonly category: "type" | "state" }>;

function partsOf(d: Named): { readonly label: string | null; readonly type: VdmType }[] {
  switch (d.category) {
    case "type": return d.type.kind === "record" ? d.type.fields.map((f) => ({ label: f.name, type: f.type })) : [{ label: null, type: d.type }];
    case "state": return d.fields.map((f) => ({ label: f.name, type: f.type }));
    default: return assertNever(d);
  }
}

function edgesOf(source: string, d: Named): TypeEdge[] {
  const fields = new Map<string, string[]>();
  for (const part of partsOf(d)) {
    const refs = new Map<string, { readonly module: string; readonly name: string }>();
    referencesOf(part.type, refs);
    for (const target of refs.keys()) {
      if (target === source) continue;
      const via = fields.get(target) ?? [];
      if (part.label !== null) via.push(part.label);
      fields.set(target, via);
    }
  }
  return [...fields].map(([target, via]) => ({ source, target, fields: via }));
}

function node(module: string, d: Named, { obligations, samples }: Explored): TypeNode {
  const inv = d.inv === null ? null : { text: clauseText(d.inv), sample: sampleOf(samples, module, `inv_${d.name}`) };
  switch (d.category) {
    case "type":
      return { id: typeId(module, d.name), module, name: d.name, category: "type", shape: shapeOf(d.type), inv, obligations: obligationsOf(obligations, module, d.name) };
    case "state":
      return { id: typeId(module, d.name), module, name: d.name, category: "state", shape: { kind: "record", fields: d.fields.map((f) => ({ name: f.name, type: vdmTypeName(f.type) })) }, inv, obligations: obligationsOf(obligations, module, d.name) };
    default: return assertNever(d);
  }
}

export function projectTypes(
  project: VdmProject,
  moduleName: string,
  explored: Explored,
  element: string = moduleName.replaceAll("_", "."),
): TypesDiagram {
  const named = new Map<string, { readonly module: string; readonly definition: Named }>();
  for (const m of project.modules) for (const d of m.definitions) if (d.category === "type" || d.category === "state") named.set(typeId(m.name, d.name), { module: m.name, definition: d });
  const module = project.modules.find((m) => m.name === moduleName);
  if (!module) throw new Error(`contract module ${moduleName} not found`);
  const own = module.definitions.filter((d): d is Named => d.category === "type" || d.category === "state");
  const nodes = own.map((d) => node(module.name, d, explored));
  const edges = own.flatMap((d) => edgesOf(typeId(module.name, d.name), d));
  const foreign = new Set<string>([
    ...edges.map((e) => e.target).filter((id) => !id.startsWith(`${module.name}\``)),
    ...module.imports.flatMap((i) => i.items.flatMap((item) => item.kind === "type" ? [typeId(i.module, item.name)] : [])),
  ]);
  for (const id of foreign) {
    const found = named.get(id);
    if (!found) throw new Error(`type ${id} referenced by ${module.name} is not defined in contracts`);
    nodes.push(node(found.module, found.definition, explored));
  }
  return { module: module.name, element, nodes, edges };
}
