---
name: ssot-verify-structure
description: "SSoT C4 diagram-only review card: inspect ssot render PNGs top-down from index for legibility, layering, boundaries, SuD scoping, deployment, and over-drilling. Read ssot and ssot-c4 first."
hide: true
---

# ssot-verify-structure: Diagram-Only Review of a Structure Level

`target` is a logical view ID (one level of element `E`, `index` at top) or a deployment view ID.

| Field | Value |
|---|---|
| Input | `target`; C4 PNG paths and order from `ssot render` (grouped and labeled by name for multiple `precisification`s) |
| Read | assigned C4 PNGs and skill tree only; **never** read design directory, requirements, diagnostics, or source files |
| Write | none |
| Run | none |
| Output | `ssot:reviewer` delivery template; see `VSTR-3` |
| Escalate | Parent view misdraws `E` or its arrows, or `component` sub-view should not exist: `ssot-write-level` with parent or current view ID |

## VSTR-1 Diagram Inspection Order

- **Diagrams only**: Anything unreadable on-diagram does not exist; flag anything needing source, requirements, or prose.
- **Top-down**: Inspect `index` → drill-downs → deployment. Check parent view first for expanded box role/arrows, then child views; read all views of an element before judging. On `component` views, verify independent responsibility boundary first; else flag over-drilling.
- **Multiple `precisification`s**: Audit each variant set independently, then compare deltas; never conflate sets.

## VSTR-2 Structure Review Checklist

Criteria in `C4-1`..`C4-7`; apply while inspecting diagrams:

| Check Item | Criteria |
|---|---|
| Over-drilling | Sub-view lacks independent boundary, or splits CRUD, pass-throughs, or steps → `blocker` (merge/delete); never demand splitting clear `container`s or adding undeclared infra (logging, monitoring, cache, auth) |
| Scope inversion | `scope inversion`, or core collapsed into `unexpanded monolith black-box` while plugins/stores dominate → `blocker`; plugin SuD with `#external` host is valid |
| Self-contained legibility | Title/legend present; every box role and arrow readable standalone; kinds match legend and layer |
| Single-layer abstraction | One-sentence role only; no child names, ops, fields, values, sequence order, source paths, `REQ-*`, or rationale |
| External boundaries | Call-only external = one box; external host shows only owned + attached host parts, arrows landing on parts, not top box |
| Object uniqueness | Cross-check views: same entity named twice or under two `system`s → `blocker`; same name/owner across views = reference |
| Parent arrow conservation | Every external arrow on expanded parent maps to a child in >= 1 child view with matching direction; no extra unattributed arrows |
| Arrows | Short verb phrases along arrow direction; no reply arrows; no collapsed `[...]` arrows |
| Partitioning & grouping | No overlapping siblings or mixed roles; group frames enclose same-parent siblings, state basis, match members across views, never nest |
| Deployment | Node runtime locations legible, instances visible, trust boundaries between distinct actors via legend-listed node tags |
| Across `precisification`s | Sets differ in few boxes/arrows/groups; each visual delta clearly expresses the distinction |

## VSTR-3 Verdict and Ownership Supplements

- `visual occlusion` of nodes, edges, frames, or labels, or rendering contradicting subtitle/legend → `tooling-bug` with PNG filename and location.
- Route logical views to `ssot-write-level`, deployment views to `ssot-write-deploy`.
- Cite `<view-id>` plus visible box name or arrow label. On zero findings, list all inspected view IDs.
