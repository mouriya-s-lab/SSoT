import { type VdmImplicitCall, type VdmModule, type VdmProject, vdmPosition } from "../compile/vdm";
import { type Diagnostic, type Subject, diag } from "../diag";

function rewriteHint(caller: VdmModule, call: VdmImplicitCall): string {
  const rewrite = `rewrite using post_${call.name}(args, result)`;
  return call.module === caller.name
    ? rewrite
    : `${rewrite}; export post_${call.name} from ${call.module} (exports functions post_${call.name}) and import it in ${caller.name} (from ${call.module} functions post_${call.name})`;
}

export function implicitRules(project: VdmProject, subjectOf: (module: string) => Subject): Diagnostic[] {
  return project.modules.flatMap((m) =>
    (m.implicitCalls ?? []).map((c) =>
      diag(
        "spec.implicit",
        subjectOf(m.name),
        vdmPosition(c.location),
        `${m.name} directly applies implicit function ${c.module}\`${c.name} (VDMJ 4051: no executable body); ${rewriteHint(m, c)}`,
      ),
    ),
  );
}
