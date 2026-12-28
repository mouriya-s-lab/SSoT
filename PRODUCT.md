# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

1. **Software architects and developers (primary):** Review and evolve SSoT specifications written by themselves or AI agents inside Artideck—drilling from C4 topology down into module/shared business rules and cross-component collaboration replays to verify boundaries, catch modeling flaws, and drop element-anchored comments that drive agent fixes.
2. **Product and engineering teammates (co-primary):** Read shared system designs through Artideck without knowing any formal-methods syntax—understanding system boundaries, business rules, concrete operation and calculation examples, and red-line violation / scenario replays in plain business language, and leaving feedback when a rule disagrees with domain intent.

## Product Purpose

SSoT (Single Source of Truth) is a three-layer progressive formal design and verification toolchain that solves the split between unverifiable prose design docs and premature upfront formal modeling. SSoT enforces a strict two-layer audience boundary:

- **Formal inner core (for AI agents and formal verification toolchains):** `skills/**`, CLI diagnostics, and the compiled carriers—structure (LikeC4), theory and contract modules (VDM-SL), and behavior modules (Quint)—speak exact formal-methods terminology (`precisification`, `underspecification`, `proof obligation`, `frame condition`, `safety invariant`, `reachability witness`).
- **Conceptually translated outer layer (for human readers via `ssot:presenter` and `ssot serve`):** Rather than dumbing down domain expertise, the outbound isolated presenter (`ssot:presenter`) performs one-way conceptual translation—translating high-dimensional abstract mathematical notation into the audience's native domain language (`explain/**`) and visual diffs (`diff/**`) to reduce cognitive load—and `ssot serve` projects the compiled model into a navigable, zero-jargon human design workspace—**Architecture**, **Deployment**, **Business rules** (`Rule dependency map`, `Module business rules`, `Shared business rules`, `Operation examples`, `Calculation examples`), and **Collaboration flows** (`Collaboration flows`, `Collaboration flow`, `Violation replay`, `Scenario replay`)—where every layer can be inspected, drilled into, and discussed directly on the artifact. `ssot render` exports static PNGs strictly for C4 architecture and deployment views.

Underneath every layer, SSoT helps teams settle the determinacy of each design question: **determined** (one precisification, one allowed outcome), **underspecified** (one precisification leaving a bounded set of outcomes to the implementer or environment), or **vague** (multiple candidate precisifications the designer has not yet chosen between). Vague points are preserved as named candidate design options rather than collapsed into an opaque placeholder or guessed.

Success means:
- A reader starts at macro C4 topology and clicks directly into child views, module/shared business rules, concrete operation and calculation examples, and collaboration flow replays without losing orientation.
- Architects complete tight review-and-comment loops with AI agents anchored to exact diagrams and nodes.
- Teammates verify business boundaries and failure scenarios in plain Chinese or English with zero formal jargon on default surfaces, while engineers can still expand raw formal source and check details on demand inside the folded details drawer.
- Where the designer has not yet chosen, each candidate design option (`precisification`) can be viewed on its own, and the distinguishing scenarios are shown to the decision maker.

## Positioning

Unlike prose wikis or standalone diagramming tools, every diagram, business rule sheet, concrete example, and flow replay rendered by SSoT is deterministically projected from compiled, cross-checked formal carriers (LikeC4 → VDM-SL → Quint replay) where areas without proven concerns stay intentionally invisible. Unlike theorem-prover UIs built only for formal-methods specialists, SSoT performs strict outbound conceptual translation through `ssot:presenter` and `ssot serve`—translating high-dimensional mathematical predicates into the audience's native domain language for cognitive load reduction while keeping raw formal notation and verification check IDs folded one click underneath—making verified architecture legible to the whole team without sacrificing machine-checked truth.

## Operating Context

- **Live review in Artideck:** `ssot serve <design>` publishes a self-contained Artideck `html` artifact (`html/ssot-<design>`) viewed inside Artideck's web host (which supplies the outer header bar, sharing/cloud sync, and bottom floating comment bar). Design edits trigger automatic rebuilds and live reloads while preserving the active diagram route. A design with multiple candidate options (`<file>@<precisification>.<ext>`) is served one precisification at a time with `ssot serve <design> --precisification <name>`, published as `html/ssot-<design>--<name>`.
- **Agent-in-the-loop feedback:** Readers switch Artideck into element-pick comment mode to drop anchored comments on spatial canvas cards, edge label pills, or HTML rule/step cards; agents read and reply via `adeck comment`.
- **C4 architectural blind review:** `ssot render <design>` compiles only LikeC4 and exports C4 logical and deployment view PNGs for isolated architectural visual review (`ssot-verify-structure` via `ssot:reviewer`); theory, contract, and behavior slices are reviewed directly against formal source, scoped diagnostics, and `ssot eval` without screenshots.
- **Per-precisification checking and change classification:** `ssot check` and `ssot status` evaluate every precisification and report whether each diagnostic holds across all or only specific precisifications; `ssot changes <design> --base <rev>` classifies each formal change (`refinement`, `weakening`, `equivalent`, `sampled-equivalent`, `incomparable`, `breaking`, `inconclusive`, `precisification-resolved`, `precisification-added`, `added`, `removed`) and lists downstream affected modules; `ssot diff` / `explain/` overlays power the human-facing Before / Comparing / After view.
- **Typical designs:** Range from compact examples (`checkout`, 16 reader diagrams) to complex production designs (`omomp/omp-dispatch`, 15+ node component diagrams, multiple rule modules, and multi-track collaboration flows).

## Capabilities and Constraints

- **UI scope:** Everything rendered by SSoT outside Artideck's own host chrome is in scope—the interactive Artideck viewer shell (navigation tree across 4 sections: Architecture, Deployment, Business rules, Collaboration flows; breadcrumbs, history, spatial canvas, zoom/fit controls), all reader-facing HTML sheets (shared business rules, module business rules, operation and calculation examples, collaboration flows overview, collaboration flow details, violation and scenario replays), and all spatial architecture diagrams (C4 logical views, deployment views, and rule dependency map). Artideck's own host chrome is external and untouchable.
- **Information posture:** Plain business language leads by default with zero formal jargon exposed on default surfaces; raw VDM-SL / Quint formulas and raw proof-obligation IDs stay folded inside the bottom `View formal source and check details` (`查看形式源码与核验明细`) drawer, while stable route IDs and `#node-*`/`#edge-*` anchors remain preserved for lookup and comment anchoring.
- **Hard platform constraints:**
  - Must run as self-contained output inside Artideck's sandboxed `html` iframe (no `localStorage`/`sessionStorage`/`cookies`, no external build step required at serve time).
  - Must preserve hash routing (`#/<diagramId>`) for Artideck's per-route comment scoping, deterministic `#node-*` / `#edge-*` anchor selectors for element-level comments, and control-based state restoration across Artideck live reloads.
  - Must avoid overlapping Artideck's floating bottom-center comment bar on both spatial canvases and scrollable HTML sheets.
  - Must keep C4 logical and deployment spatial views cleanly renderable to static PNGs via `ssot render` and exportable as vector SVGs from `ssot serve`, and keep all 11 reader-facing views/sheets free of nested iframes inside Artideck.
- **Language:** Bilingual UI copy and business translations (`en` and `zh`), auto-detected from the system locale and overridable with `ssot serve --lang en|zh`.

## Evidence on Hand

- Reference example design: `skills/ssot/references/example/design` (`checkout` — 3 C4 levels, deployment, 2 module business rules with operation examples, 1 collaboration flow with 5 scenario replays).
- Live production test design: `/Users/mouriya/Ext/code/omomp/omp-dispatch/design` (3 C4 levels including a 15-node component view, multi-boundary deployment, 2 module business rules, 2 collaboration flows).
- Existing viewer and renderers: `cli/src/viewer.ts`, `cli/src/viewer/ui-terms.ts`, `cli/src/render/scene.ts`, `cli/src/render/workbench-model.ts`, `cli/src/viewer/static-scene.ts`.
- Automated verification suite: `tests/run.ts` (`serve-viewer`, `render-projections`, `serve-signals`, `cli-usage`).
- Absent (do not fabricate): External marketing claims, customer logos, user testimonials, pricing, or third-party benchmarks.

## Product Principles

1. **Direct drill-down over flat indirection:** Moving from macro topology to sub-views, module/shared business rules, concrete examples, and flow replays happens by clicking the element itself—never by forcing readers to chase artificial arrows across side-by-side boards.
2. **Strict inner/outer terminology isolation:** Formal-methods precision lives in the agent-facing inner core; the human-facing workbench (`ssot:presenter` + `ssot serve`) exposes zero raw formal jargon by default while keeping formal source and check details one click away in a folded drawer.
3. **Truthful four-level check posture:** Never misreport verification states—only proven or passed checks are green, concrete counterexamples or red-line conflicts are red, exceeded search ranges (`EXPLODED`) are amber warnings, and modules with zero proof obligations and no passed simulation stay neutral gray.
4. **Receding chrome, legible artifacts:** Navigation, breadcrumbs, and canvas controls stay quiet and compact so dense C4 diagrams, rule sheets, and flow replays command the viewport.
5. **Coexist seamlessly with Artideck:** Treat Artideck's header and floating comment bar as permanent neighbors—never duplicate their chrome, occlude comment anchors, or break comment picking and live-reload route continuity.
6. **One source of truth across live workspace and C4 static export:** Reader-facing diagrams and sheets in `ssot serve` and static C4 architecture PNGs exported by `ssot render` remain truthful projections of the compiled model.
