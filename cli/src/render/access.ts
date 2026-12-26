import type { VdmModule } from "../compile/vdm";

export type Access = "rd" | "wr" | "none";

export type AccessSource = "ext" | "body";

export interface AccessRow {
  readonly operation: string;
  readonly source: AccessSource;
  readonly exported: boolean;
  readonly cells: readonly Access[];
}

export interface AccessTable {
  readonly module: string;
  readonly element: string;
  readonly state: string;
  readonly fields: readonly string[];
  readonly rows: readonly AccessRow[];
}

export function projectAccess(module: VdmModule): AccessTable | null {
  const state = module.definitions.find((d) => d.category === "state");
  if (state?.category !== "state") return null;
  const fields = state.fields.map((f) => f.name);
  const all = module.exports.some((e) => e.kind === "all");
  const exported = new Set(module.exports.flatMap((e) => e.kind === "operation" ? [e.name] : []));
  const rows: AccessRow[] = [];
  for (const d of module.definitions) {
    if (d.category !== "operation") continue;
    const [rd, wr, source]: readonly [readonly string[], readonly string[], AccessSource] = d.ext !== null ? [d.ext.rd, d.ext.wr, "ext"] : [d.reads, d.writes, "body"];
    rows.push({
      operation: d.name, source, exported: all || exported.has(d.name),
      cells: fields.map((f): Access => wr.includes(f) ? "wr" : rd.includes(f) ? "rd" : "none"),
    });
  }
  return { module: module.name, element: module.name.replaceAll("_", "."), state: state.name, fields, rows };
}
