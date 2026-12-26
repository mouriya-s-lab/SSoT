import { type VdmProject, vdmPosition } from "../compile/vdm";
import { type Diagnostic, type Subject, diag } from "../diag";

export const MAX_VDM_PARAMS = 4;

export function arityRules(project: VdmProject, subjectOf: (module: string) => Subject): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const m of project.modules) {
    const subject = subjectOf(m.name);
    for (const d of m.definitions) {
      if (d.category !== "function" && d.category !== "operation") continue;
      const count = d.category === "function" && d.paramGroups
        ? d.paramGroups.reduce((sum, group) => sum + group.length, 0)
        : d.params.length;
      if (count > MAX_VDM_PARAMS) {
        out.push(diag(
          "spec.arity",
          subject,
          vdmPosition(d.location),
          `${m.name}\`${d.name} declares ${count} flat parameters (max ${MAX_VDM_PARAMS}); group related parameters into a record type`,
        ));
      }
    }
  }
  return out;
}
