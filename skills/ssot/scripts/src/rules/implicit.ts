import { type VdmImplicitCall, type VdmInitFailure, type VdmModule, type VdmProject, type VdmResult, vdmPosition } from "../compile/vdm";
import { type Diagnostic, type Subject, diag } from "../diag";

const IMPLICIT_APPLICATION_ERROR = 4051;

function initFailureExplained(project: VdmProject, failure: VdmInitFailure): boolean {
  return (
    failure.cause === IMPLICIT_APPLICATION_ERROR &&
    project.modules.some((m) =>
      (m.implicitCalls ?? []).some((c) => c.location.file === failure.location.file && c.location.line === failure.location.line && c.location.col === failure.location.col),
    )
  );
}

export interface InitSettlement {
  readonly diagnostics: readonly Diagnostic[];
  readonly explained: boolean;
}

export function settleInit(vdm: VdmResult): InitSettlement {
  if (vdm.kind === "ok" && vdm.initFailure !== null && initFailureExplained(vdm.project, vdm.initFailure)) {
    const failure = vdm.initFailure.diagnostic;
    return { diagnostics: vdm.diagnostics.filter((d) => d !== failure), explained: true };
  }
  return { diagnostics: vdm.diagnostics, explained: false };
}

function rewriteHint(caller: VdmModule, call: VdmImplicitCall): string {
  const rewrite = `rewrite using post_${call.name}(args, result)`;
  return call.module === caller.name
    ? rewrite
    : `${rewrite}; export post_${call.name} from ${call.module} (exports functions post_${call.name}) and import it in ${caller.name} (from ${call.module} functions post_${call.name})`;
}

export function explainedInitRules(init: InitSettlement, project: VdmProject, subjectOf: (module: string) => Subject): Diagnostic[] {
  return init.explained ? implicitRules(project, subjectOf) : [];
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
