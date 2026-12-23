import { type VdmProject, vdmPosition } from "../compile/vdm";
import { type Diagnostic, type Subject, diag } from "../diag";

export function bodyRules(project: VdmProject, subjectOf: (module: string) => Subject): Diagnostic[] {
  return project.modules.flatMap((m) => m.definitions.flatMap((d) =>
    (d.category === "operation" || d.category === "function") && d.imperative.length > 0
      ? [diag("contract.body", subjectOf(m.name), vdmPosition(d.imperative[0]!), `${m.name}\`${d.name}: explicit body contains imperative construct (local mutable variable, assignment, or loop); use declarative expressions or pre/post`)]
      : []));
}
