---
name: ssot-write-contract
description: "Author or delete design/contract/<fqn>.vdmsl and @<precisification> for a #contract leaf (exported operations, module state, pre/post/inv, frame conditions), sync .gen/contract*.qnt, and deliver. Read ssot and ssot-vdm first."
hide: true
---

# ssot-write-contract: Author a `contract module`

`target` is `#contract` leaf `E`'s FQN, or untagged `E` for `deletion path`; use `global` to sync `.gen/contract*.qnt`. Scope is `contract/<fqn>.vdmsl` (module `M` replaces `.` with `_`) and all `@<precisification>.vdmsl` variants.

| Field | Value |
|---|---|
| Input | `target`; `reason` (`falsifiable hazard`, `REQ-*` & precision, candidate `precisification`, review findings, or `gen.stale`) |
| Read | `E`'s title/description/tags/relations in `structure/*.c4`; `requirements.md`; other VDM exports; behavior refs to `M`; this module & variants; `check`/`eval` output |
| Write | `contract/<fqn>.vdmsl` & all `@<precisification>.vdmsl`; this slice's `allocation target` `contract` in `requirements.md` |
| Run | `ssot gen`; `ssot check --view <V>`; `ssot eval <design> <M> '<expr>'` |
| Output | `SSOT-4` template |
| Escalate | See `WCTR-3` |

## WCTR-1 Authoring Procedure

IF `target = global`, run `ssot gen <design>` only, re-check, and deliver without editing sources. Otherwise:

1. Read `E`'s description, relations, and `reason` to set operation guarantees; omit entity progress and cross-module ordering. IF `E` lost `#contract`, run `deletion path` (`SSOT-4`).
2. Classify `specification determinacy` per item and write ops, `module state`, `pre`/`post`/`inv`, and functions per `VDM-5`; follow `VDM-4` for Quint exports.
3. Test every `pre`/`post`/`inv` and explicit function live per `VDM-6`; fix issues immediately.

## WCTR-2 Diagnostic Ownership

- **Fix here**: This module's `compile.vdm`, `contract.*`, `vdm.import-cycle`, `po.failed`, `spec.*` errors, `requirement.anchor`, `precisification.name`, `gen.*`, and `requirement.allocation` mismatches for this module's anchors/`contract` targets.
- **Hand off**: Downstream behavior compile/replay errors from signature, type, or `module state` edits go to `ssot-write-behavior`. Route `replay.*` there first; edit here only after it escalates a faulty `post` or signature.

## WCTR-3 `Escalation` Stop Conditions

- **Responsibility/structure mismatch**: Another element owns a definition, two roles mix here, or a foundation/store module needs a `#business`-only item: `ssot-write-level` with `E`'s parent view ID.
- **Missing peer contract item**: Owning element's `ssot-write-contract`.
- **Missing theory abstraction**: Missing shared type, pure function, or `value algebra`: `ssot-write-theory` (if exists) or `ssot-judge`.
- **Unpromisable requirement**: `E`'s ops cannot uphold `reason`: `ssot-judge` to re-place.
- **Coupled cross-module `vagueness`**: Peer modules must share a `precisification`: hand off facts & name to each owning write skill.
