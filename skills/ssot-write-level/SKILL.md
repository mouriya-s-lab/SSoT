---
name: ssot-write-level
description: "Author one LikeC4 structure level (direct children, level relations, view), run gen/check/render self-checks, and deliver diagrams for diagram-only review; target is view ID, index, or element FQN. Read ssot and ssot-c4 first."
hide: true
---

# ssot-write-level: Author One Structure Level

`target` sets element `E` and level view `V`:

- `id` of `view <id> of E`: author `E`'s level (`V = target`). IF `E` has multiple views, edit only children/relations shown in `V`.
- `index`: top level; no `E`, children are top-level elements, `V = index`.
- FQN of `E`: `E` has no children or view yet; name `V` per `C4-4`.

| Field | Value |
|---|---|
| Input | `target`; `reason` (make element a `#contract` leaf, or review findings) |
| Read | `structure/*.c4`; `requirements.md`; `ssot check`/`render` output. **Never read** `theory/`, `contract/`, `behavior/`, `.gen/contract*.qnt` |
| Write | Direct children of `E`, level relations, view `V`, required `specification` kinds/tags in `structure/*.c4` & `@<precisification>.c4`; mandatory `include`/`exclude` updates in other views of `E` from child add/remove/rename (exclude off-theme new children); remove `#contract` when expanding `E` |
| Run | `ssot gen`; `ssot check --view <V>`; `ssot render <design>` |
| Output | `SSOT-4` template; state reason & handoff if removing `#contract` or not expanding |
| Escalate | See `WLVL-4`; hand off to `E`'s parent view (`index` if top-level) |

Outside `READ-6` split candidates, never alter other attributes of `E`, upper relations, grandchildren, out-of-scope views, or deployment (`ssot-write-deploy` owns all deployment nodes, instances, and views).

## WLVL-1 Check Upper-Level Boundary

Run `ssot render <design>` first and inspect `E`'s role and external arrows on the parent diagram (skip for `target = index`), then verify:

1. Every upper-level relation of `E` maps to a visible child in one of `E`'s views.
2. No child connects to an external element unlinked to `E` above. Exception: IF `E` or an ancestor links to an external host/part, children may link any part of that host (symmetric when `E` is that host/`container` and peer is a design element).
3. IF `E` has no external relations, partition freely by responsibility.

Decide whether to expand `E` per `C4-1` default depth. IF not, write no children/view, state why, and deliver.

## WLVL-2 Author the Level

1. **Children**: Author per `C4-1`, `C4-2`. Distinct sibling responsibilities—never slice by step, role, or file; no empty children, unused relations, or placeholder tags.
2. **Relations**: Author per `C4-3`. Declare incoming relations from external `X` to children here without editing `X`.
3. **View `V`**: Author per `C4-4`.
4. **`#contract`**: Add only when `reason` requests a `contract module`; remove when `ssot-judge` drops it.
5. **Expanding `#contract` `E`**: Strip `#contract` from `E`, assume no inheriting child, and hand off to `ssot-judge` to re-evaluate the `falsifiable hazard` on the new children.

## WLVL-3 Diagnostic Ownership

- **Halt**: On `struct.view-size`, return to main session for `READ-6` (never split solo); under `READ-6.1`, revise candidates until clean.
- **Fix here**: Level-caused `compile.c4` and other `struct.*`; `contract.module` from `#contract` on non-leaf; `gen.stale` on `.gen/structure*.json`.
- **Hand off untouched**:

| Diagnostic | Hand off to |
|---|---|
| New `#contract` child lacks module (`contract.module`) | Element's `ssot-write-contract` |
| Stripped `#contract` leaves orphan `contract/<fqn>.vdmsl` (`contract.module`) | `ssot-judge`, then `ssot-write-contract` `deletion path` |
| New cross-host relation triggers peer `struct.views` | Peer view's `ssot-write-level` to add this part to `include` |
| Lower-level, contract, or behavior diagnostics from delete/rename/retag | Owning write skills |

`--guard-base` reports edits to other views of `E` under those view names; retain edits authorized by `Write`.

## WLVL-4 `Escalation` Stop Conditions

- Child needs a link to an external element unlinked to `E` above (outside `WLVL-1` exception).
- An upper-level arrow on `E` fits no child.
- Part of `E`'s responsibility belongs to a sibling or parent.
- Child needs a kind violating C4 hierarchy (e.g., standalone runtime unit inside `container`).

For `target = index`, there is no upper level; fix directly here.
