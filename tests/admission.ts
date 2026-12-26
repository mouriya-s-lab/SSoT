import { compileVdm } from "../cli/src/compile/vdm";
import { format, global } from "../cli/src/diag";
import { type Admission, admit } from "../cli/src/explore/gate";
import type { Explored } from "../cli/src/explore/vdm";

export async function admitted(files: readonly string[]): Promise<Admission> {
  const compiled = await compileVdm(files, () => global);
  if (compiled.kind !== "ok") throw new Error(compiled.diagnostics.map(format).join("\n"));
  const admission = await admit(files, compiled.project, [], () => global);
  if (admission.blocked.length > 0) throw new Error(admission.diagnostics.map(format).join("\n"));
  return admission;
}

export const NOT_EXPLORED: Explored = { obligations: [], samples: new Map(), initials: new Map() };
