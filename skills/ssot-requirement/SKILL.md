---
name: ssot-requirement
description: "Record verbatim requirements in requirements.md, write WRSPM arguments and domain assumptions, evaluate excerpts via admission criteria, and write traceability allocation; carriers untouched. Read ssot and ssot-judge first."
hide: true
---

# ssot-requirement: Requirement Intake, Judgment & `traceability allocation`

> [!WARNING]
> Record the requirement, judge admission, and write `traceability allocation` in **one invocation**. Never split; unallocated requirements are silently lost across sessions.

| Field | Value |
|---|---|
| Input | One verbatim requirement, or excerpt + `domain assumption` from `ssot-iterate`/`ssot-migrate` (one per run); or `ssot status` requirement diagnostics |
| Read | `requirements.md`; `ssot-judge` `Read` scope; requirement diagnostics |
| Write | `requirements.md` only; delete invalid `requirements@<precisification>.md` |
| Run | `ssot render <design>`; `ssot check <design>` |
| Output | See `REQM-5` |
| Escalate | Same as `ssot-judge`; carrier-side diagnostic fixes go to owning write skill |

## REQM-1 Record Verbatim Text

- Copy user or source text verbatim; number only—never rewrite, split, merge, pad, or invent requirements.
- Append as max existing ID + 1; create `requirements.md` if missing. Keep existing IDs fixed except duplicates (`REQM-4`).
- Append scouted excerpts verbatim without restoring `...` elisions; keep `domain assumption`s out of the list (argument only).

## REQM-2 WRSPM Argument

Requirement $R$ states an observable domain effect; spec $S$ constrains the system across external `domain assumption`s $W$. State "$S + W \to R$" (do not persist) and verify:

1. $R$ states an observable outcome; IF phrased as a feature list, ask who observes what.
2. Each `domain assumption` cites a source and never masquerades as a module `inv`.
3. Software assumptions are element-defined or external dependencies; omit non-software premises (e.g., server power).
4. Each `participant` step uses only prior knowledge or previous call returns.

## REQM-3 Judge Excerpts & Allocate

Judge each excerpt via `JUDGE-2`..`JUDGE-4`. Excerpts of one requirement may differ:

| Outcome | `allocation target` | Handoff |
|---|---|---|
| Visible on C4 (e.g., "data enters/exits via X" as an arrow) | `structure` | None; IF missing on diagram, hand off to `ssot-write-level` with level view ID |
| Theory, contract, or behavior | Write `unformalized` now; write slice replaces it when landing `REQ-*` definition | Owning write skill (`reason`: ID, outcome, precision; theory: shared `value algebra` boundary; behavior: connected modules) |
| `vague` | `unformalized` | IF candidates exist, target write skill (`reason`: ID, ambiguity, candidates); else user |
| Do not formalize | `code` | None; retain requirement in list |
| System cannot guarantee | Omit | State reason; escalate to user |

Hand off to `ssot-write-level` only for genuinely missing system elements/calls; never inflate structure to host a requirement.

## REQM-4 Requirement Diagnostics

- `precisification.name` (`requirements@*`): Delete file.
- `requirement.format`: Re-extract mismatched excerpts verbatim; renumber duplicate IDs (later → max + 1) and hand off old-ID definitions to owning write skills.
- `requirement.allocation`: Add missing allocation for anchored IDs per `REQM-3`; fix bad excerpt splits; hand off wrong anchors, missing IDs, or missed write-slice updates to owning write skill (`reason`: ID & definition).
- `requirement.anchor`: Hand off to owning write skill to remove anchor or add required constraint.
- `hint.requirement-unallocated`: Neither allocation nor anchor exists; allocate per `REQM-3` (backfill legacy lists item by item).
- `hint.requirement-unformalized`: Not an error to clear—report to review & user; re-judge excerpts cleared after module deletion per `REQM-3`.

## REQM-5 Delivery Template

```markdown
- Requirement: `REQ-<n>`; Argument: <1-sentence S + W -> R>
- Excerpts: <excerpt>: <outcome> | Admission: <...> | Placement/precision: <...> | Vague candidates: <...>
- Written to `requirements.md`: <verbatim allocation lines>
- Handoff: <none / {skill, target, reason}>
```
