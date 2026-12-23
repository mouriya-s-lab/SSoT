import type { Structure } from "./compile/likec4";
import { vdmPosition } from "./compile/vdm";
import type { ObligationError, POStatus, ProofObligation } from "./explore/vdm";
import { type Diagnostic, type Subject, assertNever, diag, element, global } from "./diag";
import { elementOfModule } from "./model";

function errorText(error: ObligationError, expression: string): string {
  const place = error.place;
  switch (place.kind) {
    case "expression":
      return `PO expression line ${place.line} col ${place.col}: ${error.message} (line: ${(expression.split("\n")[place.line - 1] ?? "").trimEnd()})`;
    case "source":
      return `${place.location.file}:${place.location.line}:${place.location.col}: ${error.message}`;
    case "none":
      return error.message;
    default:
      return assertNever(place);
  }
}

export function obligationRules(
  structure: Structure,
  obligations: readonly ProofObligation[],
  subjectOf?: (module: string) => Subject,
): { readonly diagnostics: Diagnostic[]; readonly summary: string } {
  const owner = elementOfModule(structure);
  const resolveSubject = subjectOf ?? ((m: string) => (owner.has(m) ? element(owner.get(m)!) : global));
  const diagnostics: Diagnostic[] = [];
  const counts = new Map<POStatus, number>();
  for (const po of obligations) {
    counts.set(po.status, (counts.get(po.status) ?? 0) + 1);
    const subject = resolveSubject(po.module);
    const details = [`PO #${po.number} ${po.module}\`${po.name} (${po.kind}): ${po.status}`, po.checkable ? null : "not checkable", po.qualifier, po.message].filter((x) => x !== null).join("; ");
    switch (po.status) {
      case "PROVABLE":
        break;
      case "FAILED": {
        const bindings = Object.entries(po.counterexample).map(([name, value]) => `${name} = ${value}`).join(", ");
        diagnostics.push(diag("po.failed", subject, vdmPosition(po.location), `${details}; counterexample: ${bindings || "(no bindings)"}`));
        break;
      }
      case "EXPLODED":
        diagnostics.push(diag("po.space-exceeded", subject, vdmPosition(po.location), `${details}; QuickCheck binding space exceeded; group related parameters into a record type or decompose the specification`));
        break;
      case "UNPROVED":
      case "MAYBE":
      case "TIMEOUT":
        diagnostics.push(diag("po.inconclusive", subject, vdmPosition(po.location), `${details} (inconclusive; neither proved nor refuted)`, "info"));
        break;
      case "UNCHECKED": {
        const errors = po.errors.map((e) => `error ${e.number}: ${errorText(e, po.expression)}`);
        diagnostics.push(diag("po.inconclusive", subject, vdmPosition(po.location), [`${details} (inconclusive; QuickCheck could not evaluate this PO)`, ...errors].join("; "), "info"));
        break;
      }
      default:
        return assertNever(po);
    }
  }
  return { diagnostics, summary: `QuickCheck: ${obligations.length} POs; ${[...counts].sort(([a], [b]) => a.localeCompare(b)).map(([status, count]) => `${status}=${count}`).join(", ") || "(none)"}` };
}
