import type { Structure } from "./compile/likec4";
import { type ObligationError, type POStatus, type ProofObligation, vdmPosition } from "./compile/vdm";
import { type Diagnostic, type Subject, assertNever, diag, element, global } from "./diag";
import { elementOfModule } from "./model";

function errorText(error: ObligationError, expression: string): string {
  const place = error.place;
  switch (place.kind) {
    case "expression":
      return `证明义务表达式第 ${place.line} 行第 ${place.col} 列：${error.message}（该行：${(expression.split("\n")[place.line - 1] ?? "").trimEnd()}）`;
    case "source":
      return `${place.location.file}:${place.location.line}:${place.location.col}：${error.message}`;
    case "none":
      return error.message;
    default:
      return assertNever(place);
  }
}

/** QuickCheck owns the outcome; unresolved obligations are information, never refutations. */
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
        diagnostics.push(diag("contract.po", subject, vdmPosition(po.location), `${details}; counterexample: ${bindings || "(no bindings)"}`));
        break;
      }
      case "EXPLODED":
        diagnostics.push(diag("spec.po-space", subject, vdmPosition(po.location), `${details}；证明义务绑定组合空间超过上限，禁止继续平铺独立自由参数，请将相关参数收拢为结构化 record 类型或拆分规约`));
        break;
      case "UNPROVED":
      case "MAYBE":
      case "TIMEOUT":
        diagnostics.push(diag("po.unknown", subject, vdmPosition(po.location), `未知：工具既没有证明，也没有找到反例；${details}`, "info"));
        break;
      case "UNCHECKED": {
        const errors = po.errors.map((e) => `错误 ${e.number}，${errorText(e, po.expression)}`);
        diagnostics.push(diag("po.unknown", subject, vdmPosition(po.location), [`未检查：QuickCheck 没有检查这条证明义务，结论未知；${details}`, ...errors].join("；"), "info"));
        break;
      }
      default:
        return assertNever(po);
    }
  }
  return { diagnostics, summary: `QuickCheck: ${obligations.length} POs; ${[...counts].sort(([a], [b]) => a.localeCompare(b)).map(([status, count]) => `${status}=${count}`).join(", ") || "(none)"}` };
}
