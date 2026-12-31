# Live Preview, Comment Loop, and Human Presentation Manual

This manual defines the main session's exclusive persistent `ssot serve` lifecycle, the Artideck comment workflow, the clean two-layer boundary between formal sources and `explain/`, outbound conceptual translation with `explain.jargon`, the 11 interactive page types, and the `ssot diff` visual review workflow.

## SERVE-1 Main-Session Exclusive Live Preview and Lifecycle

### SERVE-1.1 Persistent Main-Session Lifecycle

1. **Start and reuse**: Throughout any SSoT task, the main session keeps `ssot serve <design>` running in a background terminal; reuse an existing terminal if already running. When `@<precisification>` files exist, run one `ssot serve <design> --prec <name>` per branch to inspect. Default `--lang` auto-detects from system locale (`zh*` -> `zh`, otherwise `en`); pass `--lang en` or `--lang zh` explicitly to override or inspect the other locale (combinable with `--prec`).
2. **Missing dependency**: IF the tool reports `adeck` is missing from `PATH`, THEN inform the user to install it from `https://artideck.dev`; do not block pure verification tasks.
3. **Include URL in every reply**: Include the preview URL in every reply to the user; when referencing a specific diagram, include both its route (e.g., `#/checkoutView`) and its human title from the diagram index.
4. **Stop preview**: Once the task ends and the user no longer needs the page, stop the background preview terminal (see `ssot serve --help` for shutdown and cleanup behavior).

### SERVE-1.2 Page Output Location and Partial Failure Degradation

- **Location and idempotence**: The project root is the git repository root containing `<design>` (non-git directories are refused per `SSOT-0`). Pages render under `<repo>/.artideck/html/ssot-<slug>` (appending `--<prec>` for branches and `--en` for English); concurrent `ssot serve` instances for the same design target the same directory.
- **Startup output**: On startup, prints the page URL, project directory, comment-delivery status line, and diagram index table (navigation section, diagram ID, route, and title).
- **Partial compilation failure**: When a downstream layer fails to compile, only that layer and its dependents are skipped (`theory`/`contract` failure skips `Business rules` and `Collaboration flows`; `.gen/contract.qnt` failure skips `Collaboration flows`; a single `behavior` module failure skips only that module's pages) with reasons printed; structure compilation failure retains the last valid render.

## SERVE-2 Artideck Comment Hooks and Resolution Loop

### SERVE-2.1 Comment Delivery and Wake-Up

- Before printing the URL, `ssot serve` registers comment delivery for the main session via `~/.artideck/hook/` and prints the comment-delivery status line.
- When the Artideck agent integration is installed (`SETUP-1`), submitted user comments wake the main session directly; otherwise, pull comments after the user mentions them.

### SERVE-2.2 Standard Comment-Handling Procedure

> [!CAUTION]
> Run `adeck comment resolve` ONLY after the user explicitly confirms a comment is resolved; otherwise leave it open for the user to mark in the UI.

1. **Fetch full comments**: From the project directory printed by `ssot serve`, run:
   ```bash
   adeck comment list --artifact <page> --sections all --detail --json
   ```
2. **Locate target element**:
   - Match `anchor.route` against the diagram index to identify the page (e.g., `#/contract:Shop_Ledger`).
   - Use `anchor.selector` to pinpoint the element: node `#node-<id>`, SVG edge `#edge-<src>--<dst>[--n]`, or the card selector on HTML pages.
   - For canvas or marquee comments, combine `anchor.kind` with the attached screenshot to confirm intent.
3. **Route and execute**: Dispatch the appropriate skill or `ssot:presenter` per `ORCH-1`.
4. **Reply with disposition**: Once handled, run:
   ```bash
   adeck comment reply --artifact <page> --thread <id> --text <summary of changes or why unchanged>
   ```

## SERVE-3 Clean Two-Layer Boundary Between Formal Sources and `explain/`

Formal sources and human presentation are strictly separated along the outbound isolation boundary; never embed narrative conceptual translations inside formal files:

| Layer | Location and writer | Content and override rules |
|---|---|---|
| **1. Formal source layer** | `structure/*.c4`, `theory/*.vdmsl`, `contract/*.vdmsl`, `behavior/*.qnt` (`ssot-write-*`) | Holds only `REQ-<n>` anchors, type concept relations (`VDM-3`), one-line `.c4` role descriptions (for `diagram-only review`), header directives (`@title`/`@hazard`/`@contracts`), and brief English `test oracle` notes on `explicit function`s (`VDM-6`); no narrative translations |
| **2. Human presentation overlay** | `<design>/explain/<theory\|contract\|behavior>/<M>.json` (English in `explain/en/`) and `<design>/diff/` (100% `ssot:presenter`) | Site build overrides all human-visible titles (including `participant:<id>` swimlane names and `value:<name>` constant labels), summaries, business names for enums/fields, authored Gherkin, and cross-revision `visual semantic diff` |

- **Read boundary**: `ssot check`, `ssot status`, and `ssot render` never read or write `<design>/explain/`; never deliver or screenshot lower-layer workbench pages before syncing overlays.
- **Locale isolation**: Chinese pages (`--lang zh`) overlay `explain/<layer>/` only; English pages (`--lang en`) overlay `explain/en/<layer>/` only. Freshness and orphans are tracked independently per locale with no cross-locale fallback.
- **Requirement links and hash stability**: Interactive `reqIds` scan overlay descriptions—preserve `REQ-<n>` in `explain/` text to keep links intact. `ssot explain` strips all comments when computing AST/IR hashes, so editing comments never triggers `stale`.

## SERVE-4 Outbound Presentation Sync

See `ORCH-4` for when to dispatch `ssot:presenter`, and `ssot-present` for authoring steps and the `explain.jargon` banned-term table.

- **Check status**: The main session may run read-only `ssot explain check <design> --json` (fast compile, no simulation or QuickCheck) at any time to inspect `summary.{fresh, stale, missing, orphaned, optionalMissing, jargon, naming}`, `items[]`, `jargonViolations[]`, and `nameConflicts[]`.
- **Write input shape**: `ssot explain write` accepts a bare item map `{ "<key>": { "title", "summary"?, "description"?, "concern"?, "section"?, "quotes"?, "gherkin"? } }`—never wrap it in the on-disk `{ schema, carrier, module, items }` envelope and omit `version` fields (`ssot explain write` stamps hashes automatically).
- **Output paths**: `explain/<theory|contract|behavior>/<M>.json` for Chinese and `explain/en/<theory|contract|behavior>/<M>.json` for English; see `READ-3.1` for `@R.json` rules under `--prec R`.

## SERVE-5 Interactive Page Sections and 11 Page Types

### SERVE-5.1 Four Navigation Sections and Page Titles

`ssot serve` creates a navigation section only when matching pages exist (at most the 4 below). Titles match the 11-type bridge table in `GLOS-2` 100%, with zoom-in, breadcrumbs, sidebar tree, pan/zoom, and hot reload:

| Navigation Section (EN / ZH) | Pages (Route ID and Human UI Title) | Presentation details |
|---|---|---|
| **Architecture** (`系统架构`) | `<view.id>` (`<View title>` / `<视图标题>`) | Notation, shapes, colors, and legend follow element kind; icons match recognized `technology` first |
| **Deployment** (`部署拓扑`) | `<deploymentView.id>` (`<Deployment title>` / `<部署视图标题>`) | Dashed node boxes display title, node kind, tags, and description; instances follow kind with inferred edges |
| **Business rules** (`业务规则`) | `layers` (`Rule dependency map`), `contract:<M>` (`Business rules · <Title>`), `examples:<M>` (`Operation examples · <Title>`), `theory:<M>` (`Shared rules · <Title>`), `examples:<M>` (`Calculation examples · <Title>`) | `layers` stacks `business -> architecture -> store -> theory` top-down (omitting empty tiers); rule pages show automated check status, consistency rules, and operations, with formal source collapsed at the bottom |
| **Collaboration flows** (`协作流程`) | `wirings` (`Collaboration flows`), `wiring:<M>` (`Collaboration flow · <Title>`), `trace:<M>:violation` (`Red-line violation replay · <Title>`), `trace:<M>:<target>` (`Scenario replay · <Target>`) | Overview lists flows and red-line status; detail view lays out participant lanes and fault bands, with red-line rules and scenario pills below |

### SERVE-5.2 Example Pages and Flow Replay Pages

- **Contract `examples:<M>`** (`Operation examples`): Enumerates exported implicit operations and `state inv` on minimal states (2 IDs per type, at most 2 set/map entries, a 3rd fresh ID for calls, at most 2 field changes per result; explicit operations and internal contract functions have no examples), grouped by result shape alongside minimal `pre`/`post`/`inv` counterexamples.
- **Theory `examples:<M>`** (`Calculation examples`): Evaluates exported non-`law_*` functions on minimal valid inputs (naturals 0..2, 2 IDs per type, at most 2 set/map entries satisfying type/record/field `inv`), showing computed or all allowed results plus minimal `pre`/`post` counterexamples.
- **Flow replay pages (`trace:<M>:violation` and `trace:<M>:<target>`)**:
  - **Shortest causal slice**: Each `reachability witness` takes the shortest directed-simulation trace reaching it; focus starts from the final call and mutated entities, expanding backward along shared entities while collapsing unrelated steps into one labeled line.
  - **Swimlanes, crash bands, and stale messages**: Renders active participants in declaration order with called business modules on the right; `epoch_<id>` increments render cross-lane crash-restart bands; in-flight messages from exited epochs highlight red with generation labels; remaining single-recipient in-flight messages draw dashed lines; the right panel highlights variables tied to the violated property or reached target.

### SERVE-5.3 Routes and Anchors

- **Routes and element anchors**: Routes use `#/<route-id>` (e.g., `#/index`, `#/theory:Money`, `#/wiring:checkout_retry`); node anchors use `#node-<id>` and SVG edge anchors use `#edge-<src>--<dst>[--n]`.

## SERVE-6 `visual semantic diff` (`ssot diff`) Review

`ssot diff` generates unit-level visual comparisons for committed edits at `<design>/diff/[en/]diff[@<prec>].json`: the top-right toggle switches `Before / Compare / After`, highlighting before-units in magenta, after-units in cyan, and unchanged units normally.

1. **Commit first**: Ensure all formal and `explain/` changes are committed via `git commit`, record the pre-change baseline `<rev>`, and dispatch `ssot:presenter` with `--base <rev>` (`PRES-4`).
2. **Submit for review**: Reply to the user with the `ssot serve` URL and affected routes; pages open directly in compare mode.
3. **Refresh or clear**: Further edits mark the diff stale and show only the current design; redispatch with the same `<rev>` to continue comparing, or instruct `ssot:presenter` to clear it once review finishes.

- **Layout and deleted diagrams**: C4, deployment, and `layers` views lay out before and after units jointly; a deleted diagram remains visible showing only its before-state.
- **Locale and branches**: `--lang en` affects English pages (`diff/en/`) only, and `--lang zh` affects Chinese pages (`diff/`) only; `--prec R` affects branch `R` (`diff@R.json`) only.
