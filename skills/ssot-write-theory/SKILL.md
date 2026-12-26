---
name: ssot-write-theory
description: "Author or delete design/theory/<T>.vdmsl and @<precisification> variants for shared stateless value algebras or law_* required by admission or review, run boundary checks, and deliver. Read ssot and ssot-vdm first."
hide: true
---

# ssot-write-theory: Author a `theory module`

`target` is `theory module` name `T`; scope is `theory/<T>.vdmsl` and all `@<precisification>.vdmsl` variants.

| Field | Value |
|---|---|
| Input | `T`; `reason` (`falsifiable hazard`, `REQ-*`, shared `value algebra` & precision, `vague` candidates, or review findings) |
| Read | This module & variants; imported theory exports; importing contracts' `imports`/`exports` & referencing `pre`/`post`; `requirements.md`; `check`/`eval` output |
| Write | `theory/<T>.vdmsl` & all `@<precisification>.vdmsl`; this slice's `allocation target` `theory` in `requirements.md` |
| Run | `ssot gen`; `ssot check`; `ssot eval <design> <T> '<expr>'` |
| Output | `SSOT-4` template |
| Escalate | See `WTHY-3` |

## WTHY-1 Authoring Procedure

1. Verify all definitions fit allowed theory content (`VDM-1`) and placement (`VDM-3`); IF module is unneeded, run `deletion path` (`SSOT-4`).
2. Classify `specification determinacy` per item and write types, `inv`, `values`, functions, and `law_*` per `VDM-5`; IF `reason` gives `vague` candidates, author `@<precisification>` variants (`READ-2`).
3. Test every `pre`, implicit `post`, `inv`, `law_*`, and explicit function live per `VDM-6`; fix issues immediately.

## WTHY-2 Diagnostic Ownership

- **Fix here**: This module's `compile.vdm`, `theory.module`, `vdm.import-cycle`, `contract.*`, `spec.*` errors, `po.failed`, `requirement.anchor`, `precisification.name`, and export-caused `gen.unmappable`/`gen.names`.
- **Hand off**: Downstream contract/behavior compile or replay errors from export edits go to owning write skills; `.gen/contract*.qnt` `gen.stale` goes to `ssot-write-contract` (`global`).

## WTHY-3 `Escalation` Stop Conditions

- **Misplaced owner**: Single runtime owner or single `#business` element: owner's `ssot-write-contract` (`ssot-judge` first if no `#contract`).
- **Missing upstream theory**: Imported `theory module` lacks definition or mismatches signature: its `ssot-write-theory`.
- **Beyond `value algebra`**: Involves runtime state, cross-module ordering, or crash convergence: `ssot-judge`.
- **Missing candidates**: `vagueness` found without candidates in `reason`: `ssot-judge` for `precisification family`.
