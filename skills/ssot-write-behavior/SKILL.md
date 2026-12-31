---
name: ssot-write-behavior
description: "Author or delete design/behavior/<Q>.qnt and @<precisification> for one falsifiable hazard (orthogonal state decomposition, participant, epoch_<id>, safety, reachability witness), handle replay diagnostics, and deliver. Read ssot, ssot-quint, and ssot-vdm first."
hide: true
---

# ssot-write-behavior: Author a `behavior module` for One `falsifiable hazard`

> [!WARNING]
> Connected contracts `M` and transitively imported `theory module`s MUST have zero `error`s under `ssot check --view`; fix upstream first. Never delete `val witness*` to clear diagnostics.

`target` is Quint module `Q`; scope is `behavior/<Q>.qnt` and all `@<precisification>.qnt` variants. `M` is the set of contracts referenced by `Q` (or listed in `reason` if `Q` is new).

| Field | Value |
|---|---|
| Input | `Q`; `reason` (`falsifiable hazard`, contracts, `REQ-*` & precision, hotspot-confirmed fault env, or review findings) |
| Read | This module, variants, imported non-generated behavior modules; `.gen/contract*.qnt`; `M` & imported theory exports, `pre`/`post`, explicit bodies; `M` in `structure/*.c4`; `requirements.md`; `check` output |
| Write | `behavior/<Q>.qnt` & all `@<precisification>.qnt`; this slice's `allocation target` `behavior` in `requirements.md` |
| Run | `ssot gen`; `ssot check --view <view>` for every view in `V` |
| Output | `SSOT-4` template; also list retained `behavior.nonlocal-read` & `replay.outcome` |
| Escalate | See `WBEH-3` |

## WBEH-1 Authoring Procedure

1. Confirm the `falsifiable hazard` requires cross-module interleaving or crash convergence unblocked by one contract; else run `deletion path` (`SSOT-4`).
2. Write directives, imports, and state split (`QNT-1`, `QNT-2`), function encodings (`QNT-3`), and actions, `participant_<id>`, `epoch_<id>`, and peripheral env (`QNT-4`).
   - Several `participant`s may name one element. IF the actions span elements, THEN name their nearest common ancestor, or split the `participant` when none exists.
   - IF unsure, THEN write no anchor and leave `hint.participant-anchor` to review.
3. Write `safety` (`QNT-5`) and one `val witness*` per key interleaving in every safety property.
4. IF `reason` includes `vague` candidates, author `@<precisification>` variants (`READ-2`).

## WBEH-2 Diagnostic Handling

`compile.quint`, `behavior.*`, and `replay.*` belong here. Beyond diagnostic text and `QNT-6`:

- `replay.fn-graph`: Fix candidate `FnGraph_<fn>` so entries exist only where `pre` holds and satisfy `post`/explicit value; call generated `pure def` directly when present.
- Unreached `behavior.witness`: Tune `sampling-weight throttling` or `maxSteps_<w>`.
- `behavior.nonlocal-read`: Retain if architecture permits direct reads and cite the structural link in delivery; never add dummy contract calls or merge `participant`s to clear it.

## WBEH-3 `Escalation` Stop Conditions

- **Missing/faulty contract**: Unexported op/type/function/`result variant`, or replay proves `post` contradicts the hazard: element's `ssot-write-contract`.
- **Defective function**: Shared algebra/decision function wrong, unexported, unlowerable, or `pre`/`post` rejects valid implementations: owning write skill.
- **Missing `FnGraph_<fn>`**: Owning write skill to adjust signature/name per `VDM-4.2`.
- **Structure mismatch**: Missing call relation or misplaced responsibility: `ssot-write-level` with parent view ID.
- **Forced direct internal read**: Missing `exported operation` returning that value: `ssot-write-contract`.
