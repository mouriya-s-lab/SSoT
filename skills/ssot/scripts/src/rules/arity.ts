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
          `${m.name}\`${d.name} 平铺声明了 ${count} 个参数（上限 ${MAX_VDM_PARAMS} 个）：请将相关参数收拢为结构化 record 类型，避免规格难以审阅与证明义务组合爆炸`,
        ));
      }
    }
  }
  return out;
}
