# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

1. **Software architects and developers (primary):** Review and evolve SSoT specifications written by themselves or AI agents inside Artideck—drilling from C4 topology down into VDM-SL contracts and Quint concurrency traces to verify boundaries, catch modeling flaws, and drop element-anchored comments that drive agent fixes.
2. **Product and engineering teammates (co-primary):** Read shared system designs through Artideck without knowing VDM-SL or Quint syntax—understanding system boundaries, business invariants, concrete input/output examples, and failure/recovery scenarios in plain Chinese, and leaving feedback when a rule disagrees with domain intent.

## Product Purpose

SSoT (Single Source of Truth) is a three-layer progressive formal design and verification toolchain that solves the split between unverifiable prose design docs and premature upfront formal modeling. Its visual surface (`ssot serve` in Artideck for full interactive exploration and `ssot render` PNG exports strictly for C4 architectural views) turns machine-verified structure (LikeC4), contract boxes (VDM-SL), and cross-boundary dynamic wirings (Quint) into a navigable, human-readable design workspace where every architectural layer can be inspected, drilled into, and discussed directly on the artifact.

Underneath every layer, SSoT helps people settle which state each question asked of the design is in: **determined** (one reading, one allowed answer), **undetermined** (one reading that leaves a set of answers to the implementer's freedom or the environment's freedom), or **vague** (several candidate readings the designer has not yet chosen between). Each state has its own notation and its own split of work between the checker, the reviewer, and the human; vague points are written as named reading variants rather than being collapsed into an opaque placeholder or guessed.

Success means:
- A reader starts at macro C4 topology and clicks directly into child views, contract rules, concrete examples, and concurrency storyboards without losing orientation.
- Architects complete tight review-and-comment loops with AI agents anchored to exact diagrams and nodes.
- Teammates verify business boundaries and failure scenarios in plain Chinese while engineers can still expand raw formal expressions and identifiers on demand.
- Where the designer has not yet chosen, each candidate reading can be viewed on its own, and the scenarios that tell the readings apart are shown to the person who decides.

## Positioning

Unlike prose wikis or standalone diagramming tools, every diagram, rule, concrete example, and swimlane storyboard rendered by SSoT is deterministically projected from compiled, cross-checked formal carriers (LikeC4 → VDM-SL → Quint replay) where areas without proven concerns stay intentionally invisible. Unlike theorem-prover UIs built only for formal-methods specialists, SSoT presents natural Chinese business language first and folds formal notation underneath—making verified architecture readable to the whole team while keeping it directly tied to machine-checked truth.

## Operating Context

- **Live review in Artideck:** `ssot serve <design>` publishes a self-contained Artideck `html` artifact (`html/ssot-<design>`) viewed inside Artideck's web host (which supplies the outer header bar, sharing/cloud sync, and bottom floating comment bar). Design edits trigger automatic rebuilds and live reloads while preserving the active diagram route. A design with reading variants (files named `<file>@<reading>.<ext>`) is served one reading at a time with `ssot serve <design> --reading <reading>`, published as `html/ssot-<design>--<reading>`.
- **Agent-in-the-loop feedback:** Readers switch Artideck into element-pick comment mode to drop anchored comments on spatial canvas cards, edge label pills, or HTML rule/step cards; agents read and reply via `adeck comment`.
- **C4 architectural blind review:** `ssot render <design>` compiles only LikeC4 and exports C4 logical and deployment view PNGs for isolated architectural visual review (`ssot-verify-structure` via `ssot:reviewer`); theory, contract, and behavior slices are reviewed directly against formal source, scoped diagnostics, and `ssot eval` without screenshots. A design with reading variants is rendered per reading with `--reading <reading>`.
- **Per-reading checking and change classification:** `ssot check` and `ssot status` run every reading and mark each diagnostic as holding in all readings or only in some; `ssot changes <design> --base <rev>` classifies each design change (refine, resolve, relax, redraw, equivalent, add, delete) and lists the modules and wirings affected by relaxations, redraws, and deletions.
- **Typical designs:** Range from compact examples (`checkout`, 16 reader diagrams) to complex production designs (`omomp/omp-dispatch`, 15+ node component diagrams, multiple contracts, and multi-track wirings).

## Capabilities and Constraints

- **UI scope:** Everything rendered by SSoT outside Artideck's own host chrome is in scope—the interactive Artideck viewer shell (navigation tree, breadcrumbs, history, spatial canvas, zoom/fit controls), all reader-facing Chinese HTML sheets (theory algebra, contract rules, concrete examples for theory and contract modules, wiring index, flows & invariants, denoised swimlane trace storyboards), and all spatial architecture diagrams (C4 logical views, deployment views, and contract dependency layers). Artideck's own host chrome is external and untouchable.
- **Information posture:** Natural Chinese business descriptions lead by default; raw VDM-SL / Quint formulas and formal symbols stay folded on demand, while code/model identifiers remain visible for source lookup and comment anchoring.
- **Hard platform constraints:**
  - Must run as self-contained output inside Artideck's sandboxed `html` iframe (no `localStorage`/`sessionStorage`/`cookies`, no external build step required at serve time).
  - Must preserve hash routing (`#/<diagramId>`) for Artideck's per-route comment scoping, deterministic `#node-*` / `#edge-*` anchor selectors for element-level comments, and control-based state restoration across Artideck live reloads.
  - Must avoid overlapping Artideck's floating bottom-center comment bar on both spatial canvases and scrollable HTML sheets.
  - Must keep C4 logical and deployment spatial views cleanly renderable to static PNGs via `ssot render` and exportable as vector SVGs from `ssot serve`, and keep all 11 reader-facing views/sheets free of nested iframes inside Artideck.
- **Language:** Chinese-first UI copy and business translations for default reader surfaces, with optional English overlay support via `ssot serve --lang en`.

## Evidence on Hand

- Reference example design: `skills/ssot/references/example/design` (`checkout` — 3 C4 levels, deployment, 2 VDM contracts with examples, 1 Quint wiring with 5 witness trace storyboards).
- Live production test design: `/Users/mouriya/Ext/code/omomp/omp-dispatch/design` (3 C4 levels including a 15-node component view, multi-boundary deployment, 2 VDM contracts, 2 Quint wirings).
- Existing viewer and renderers: `skills/ssot/scripts/src/viewer.ts`, `skills/ssot/scripts/src/render/scene.ts`, `skills/ssot/scripts/src/render/workbench-model.ts`, `skills/ssot/scripts/src/viewer/static-scene.ts`.
- Automated verification suite: `skills/ssot/tests/run.ts` (`serve-viewer`, `render-projections`, `serve-signals`, `cli-usage`).
- Absent (do not fabricate): External marketing claims, customer logos, user testimonials, pricing, or third-party benchmarks.

## Product Principles

1. **Direct drill-down over flat indirection:** Moving from macro topology to sub-views, contracts, concrete examples, and traces happens by clicking the element itself—never by forcing readers to chase artificial arrows across side-by-side boards.
2. **Business meaning first, formal proof one click away:** Default views speak clear Chinese domain language so teammates can verify intent immediately, while preserving exact identifiers and expandable VDM/Quint formulas for engineers.
3. **Receding chrome, legible artifacts:** Navigation, breadcrumbs, and canvas controls stay quiet and compact so dense C4 diagrams, contract tables, and swimlane traces command the viewport.
4. **Coexist seamlessly with Artideck:** Treat Artideck's header and floating comment bar as permanent neighbors—never duplicate their chrome, occlude comment anchors, or break comment picking and live-reload route continuity.
5. **One source of truth across live workspace and C4 static export:** Reader-facing diagrams and sheets in `ssot serve` and static C4 architecture PNGs exported by `ssot render` remain truthful projections of the compiled model.
