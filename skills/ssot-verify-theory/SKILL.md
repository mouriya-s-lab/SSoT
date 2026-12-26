---
name: ssot-verify-theory
description: "SSoT theory module context-isolated review card: check admission and anti-overmodeling, audit source/diagnostics, test counterexamples via ssot eval, and report verdicts. Read ssot and ssot-vdm first."
hide: true
---

# ssot-verify-theory: Context-Isolated Review of a Theory Module

`target` is `theory module` `T`; review `theory/<T>.vdmsl` and its `@<precisification>` files.

| Field | Value |
|---|---|
| Input | `T`; design directory path; `ssot check` diagnostics |
| Read | `T` and variants; imported theories' exported signatures; call sites in contracts directly importing `T` (do not review them); attached verbatim `REQ-*` and `traceability allocation`; diagnostics |
| Write | none |
| Run | `ssot eval <design> <T> '<expr>'`; `ssot check` if diagnostics omitted |
| Output | `ssot:reviewer` delivery template; on zero findings, list predicates, `law_*`, and explicit functions tested via `ssot eval` |
| Escalate | Module unneeded: `ssot-judge` or `ssot-write-theory` (`deletion path`); definition belongs in contract or importer keeps `fudge factor`: that contract's `ssot-write-contract` (or `ssot-judge` if no `#contract`) |

## VTHY-1 Theory Review Checklist

Read source per `VDM-0`..`VDM-5`, then audit against this table:

| Check Item | Criteria |
|---|---|
| Theory admission | Cross-module stateless `value algebra` or nontrivial falsifiable `law_*`; routine sorting, traversal, or utilities → `blocker`; move `single-owner` IDs, status enums, and single-domain definitions to contracts (check `hint.single-business`) |
| Constraint separation | Universal guarantees and business-specific conditions are separated |
| Consumers | Every expanded distinction and export has a real consumer (other modules, behavior, external caller, or active `law_*`/constructor); check `hint.export`, `hint.struct-unread` |
| Constraint effectiveness | No vacuous clauses or over-tight guards blocking valid inputs (check `hint.sampled`); `law_*` tests meaningful algebraic relations with balanced guards |
| Counterexamples & boundaries | Test every `inv`, `pre`, implicit `post`, `law_*`, and explicit function via `ssot eval` per `VDM-6`; confirm `law_*` evaluates `true` on legal boundaries |
| Variants | Each `@<precisification>` file is complete and differs only at the vague point; partial-promise `law_*` appear only in matching variants |
