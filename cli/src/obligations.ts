import { vdmPosition } from "./compile/vdm";
import { type Diagnostic, type Subject, assertNever, finding } from "./diag";
import { type Coverage, type NotRunReason, type ObligationAnswer, type ObligationError, type PartialCause, type ProofObligation, obligationStatus } from "./explore/vdm";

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

const coverageText = (c: Coverage): string => `${c.tried} of ${c.total} candidate inputs tried, ${c.effective} satisfied the premises`;

function causeText(cause: PartialCause): string {
  switch (cause.kind) {
    case "budget":
      return "the candidate space exceeds the search budget";
    case "time":
      return "the time limit was reached";
    case "unevaluable":
      return `evaluation stopped: ${cause.message}`;
    default:
      return assertNever(cause);
  }
}

function reasonText(reason: NotRunReason, expression: string): string {
  switch (reason.kind) {
    case "blocked":
      return `blocked by a model error in ${reason.root}: ${reason.rule}`;
    case "malformed":
      return ["VDMJ cannot typecheck the obligation it generated, which is a tool limitation and not a design error", ...reason.errors.map((e) => `error ${e.number}: ${errorText(e, expression)}`)].join("; ");
    case "unsupported":
      return `VDMJ cannot evaluate it${reason.message === null ? "" : `: ${reason.message}`}`;
    case "noCandidates":
      return `no candidate value could be generated for ${reason.names.join(", ")}`;
    case "unevaluable":
      return `evaluation stopped before the first input finished: ${reason.message}`;
    case "time":
      return "the time limit was reached before the first input finished";
    default:
      return assertNever(reason);
  }
}

export function answerText(answer: ObligationAnswer, expression: string): string {
  switch (answer.kind) {
    case "proved":
      return `proved ${answer.by === "types" ? "by the declared types" : answer.qualifier ?? "by search"}`;
    case "refuted": {
      const bindings = Object.entries(answer.counterexample).map(([name, value]) => `${name} = ${value}`).join(", ");
      return `refuted${answer.message === null ? "" : `; ${answer.message}`}; counterexample: ${bindings || "(no bindings)"}`;
    }
    case "exhausted":
      return answer.coverage.effective === 0
        ? `exhausted but vacuous: ${coverageText(answer.coverage)}, so nothing was checked`
        : `exhausted: ${coverageText(answer.coverage)}, no counterexample; the candidates are a finite selection, so this is not a proof`;
    case "partial":
      return `partial: ${coverageText(answer.coverage)}, no counterexample; ${causeText(answer.cause)}`;
    case "notRun":
      return `not run: ${reasonText(answer.reason, expression)}`;
    default:
      return assertNever(answer);
  }
}

function judged(po: ProofObligation, subject: Subject): Diagnostic[] {
  const missing = po.uncovered.length === 0 ? "" : `; the patterns do not cover ${po.uncovered.join(", ")}`;
  const text = `PO #${po.number} ${po.module}\`${po.name} (${po.kind}): ${answerText(po.answer, po.expression)}${missing}`;
  switch (po.answer.kind) {
    case "proved":
      return [];
    case "refuted":
      return [finding("po.failed", subject, vdmPosition(po.location), text, "error")];
    case "exhausted":
      return [finding("po.inconclusive", subject, vdmPosition(po.location), text, "info")];
    case "partial":
    case "notRun":
      return [finding("po.inconclusive", subject, vdmPosition(po.location), text, po.uncovered.length === 0 ? "info" : "warning")];
    default:
      return assertNever(po.answer);
  }
}

export function obligationRules(obligations: readonly ProofObligation[], subjectOf: (module: string) => Subject): { readonly diagnostics: Diagnostic[]; readonly summary: string } {
  const counts = new Map<string, number>();
  for (const po of obligations) counts.set(obligationStatus(po.answer), (counts.get(obligationStatus(po.answer)) ?? 0) + 1);
  const tally = [...counts].sort(([a], [b]) => a.localeCompare(b)).map(([kind, count]) => `${kind}=${count}`).join(", ");
  return { diagnostics: obligations.flatMap((po) => judged(po, subjectOf(po.module))), summary: `QuickCheck: ${obligations.length} POs; ${tally || "(none)"}` };
}
