import type { VdmDefinition, VdmModule, VdmType } from "../compile/vdm";

export type TypeDefinition = Extract<VdmDefinition, { category: "type" }>;
export type StateDefinition = Extract<VdmDefinition, { category: "state" }>;

export type BoundType =
  | { readonly kind: "type"; readonly def: TypeDefinition; readonly type: VdmType }
  | { readonly kind: "state"; readonly def: StateDefinition; readonly type: Extract<VdmType, { kind: "record" }> };

export function bindType(m: VdmModule | undefined, name: string): BoundType | undefined {
  if (m === undefined) return undefined;
  const state = m.definitions.find((d): d is StateDefinition => d.category === "state" && d.name === name);
  if (state !== undefined) return { kind: "state", def: state, type: { kind: "record", module: m.name, name, fields: state.fields } };
  const def = m.definitions.find((d): d is TypeDefinition => d.category === "type" && d.name === name);
  return def === undefined ? undefined : { kind: "type", def, type: def.type };
}

export function stateTypeClash(m: VdmModule): StateDefinition | undefined {
  const state = m.definitions.find((d): d is StateDefinition => d.category === "state");
  return state !== undefined && m.definitions.some((d) => d.category === "type" && d.name === state.name) ? state : undefined;
}
