### Findings

I reviewed `index`, then `analyticsLayer`, from the rendered images only, and changed no files. There are 4 blockers, 3 non-blocking items and 1 tooling bug.

- **[verdict: blocker]** `Scope inversion / unexpanded monolith black-box (VSTR-2, C4-1, C4-7)`
  - **Location**: `analyticsLayer`, box "Core Engine" (`Container · C++ Monolith`)
  - **Facts & Rationale**:
    - One box holds SQL parsing, query planning, MVCC transactions, catalog, WAL recovery, and local storage. It also has an optional extension attached, and it has no child view.
    - The rest of the diagram is the scheduler, the plugin, and the plugin's two stores, so the optional export path takes up most of the picture while the system's core stays opaque.
    - Expand Core Engine into a component view that separates the core responsibility areas, keeping non-risk periphery coarse-grained.
  - **Owner**: `ssot-write-level` / `analyticsLayer` (plus a component view for Core Engine)

- **[verdict: blocker]** `Element kinds and hierarchy (C4-1: container vs component)`
  - **Location**: `analyticsLayer`, boxes "Lakehouse Sync Plugin" (`Container · Extension`) and "Export Scheduler" (`Container · Background Worker`)
  - **Facts & Rationale**:
    - A container must run independently, and the system must be unable to work without it.
    - The plugin is labelled an optional extension of an in-process database, so it meets neither condition as drawn.
    - The scheduler only serves that optional plugin, so the system can work without it. The diagram also does not show that it is a separate process.
    - Both belong inside the main container as components, unless there is a real independent runtime that the diagram fails to show.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `source-of-truth store must be drawn as store (C4-1 boundary test)`
  - **Location**: `analyticsLayer`, box "Core Engine" ("...WAL recovery, and local storage")
  - **Facts & Rationale**:
    - WAL recovery and local storage show that the system keeps its own durable data, but there is no store box or arrow for it.
    - The only stores shown belong to the optional plugin, so a reader could take the remote catalog and bucket to be the system's main sources of truth.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `Relations must be declared at this layer, never lifted from lower layers (C4-3)`
  - **Location**: `index`, arrow "Runs SQL queries" from Data Analyst to Analytics Platform
  - **Facts & Rationale**: The arrow is dashed and tagged "lower-level", which the legend includes under "asynchronous or lower-level refinement call". The top view is therefore showing a lower-level relation lifted upward, not one declared in top-level wording.
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: non-blocking]** `Self-contained legibility; no unrelated responsibilities in one box`
  - **Location**: `analyticsLayer`, box "Export Scheduler"
  - **Facts & Rationale**:
    - The description combines "pushes plugin telemetry" with "refreshes remote manifests".
    - Only the manifest refresh has an arrow. Nothing shows where telemetry goes.
    - Either remove the telemetry wording or, if it is a real duty of this system, show its receiver.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `Arrows read along their direction and match responsibilities`
  - **Location**: `analyticsLayer`, arrow "Delegates optional lakehouse queries"
  - **Facts & Rationale**:
    - The arrow says the plugin handles queries.
    - The plugin is described in terms of sync, snapshots, and export, and its only store arrows are writes and commits.
    - A reader cannot tell whether lakehouse data is ever queried or only exported. The wording should match the real responsibility.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `View title / description (C4-4, C4-2)`
  - **Location**: `index` and `analyticsLayer` title bars; `index` box "Data Analyst"
  - **Facts & Rationale**:
    - `index` is titled "Landscape view", and `analyticsLayer` only "Analytics Platform", so neither title names both the diagram type and its subject.
    - Neither view shows a description of the question it answers.
    - "Data Analyst" has no description.
  - **Owner**: `ssot-write-level` / `index`, `analyticsLayer`

- **[verdict: tooling-bug]** `visual occlusion (VSTR-3)`
  - **Location**: [analyticsLayer.png](analyticsLayer.png), bottom-left store box
  - **Facts & Rationale**: The title is cut off as "Lakehouse Metadata Cat...", so the full name cannot be read from the diagram. This comes from the rendered image; I ran no render command.
  - **Owner**: `user`
