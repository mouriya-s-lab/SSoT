### Findings

- **[verdict: blocker]** `Scope inversion / unexpanded monolith black-box (C4-1, VSTR-2)`
  - **Location**: `analyticsLayer` view, box `Core Engine`
  - **Facts & Rationale**: `Core Engine` packs SQL parsing, query planning, MVCC transactions, catalog, WAL recovery, and local storage into one box with no child-view entry. Most of the diagram's decomposition and arrows fall on the optional lakehouse plugin, scheduler, and its two stores. Readers cannot tell how primary responsibilities such as transactions, recovery, and catalog are partitioned or how they hand off to one another. Expand the primary engine's component layer and merge non-critical periphery into coarse-grained boxes.
  - **Owner**: `ssot-write-level` / `analyticsLayer` (adding a component view for `Core Engine` once expanded)

- **[verdict: blocker]** `Missing primary source-of-truth store / scope inversion (C4-1, VSTR-2)`
  - **Location**: `analyticsLayer` view, box `Core Engine` and data stores inside the system boundary
  - **Facts & Rationale**: `Core Engine` explicitly states responsibility for "WAL recovery, and local storage", yet the diagram has no data store for local database files or the WAL. The two stores drawn—`Lakehouse Metadata Catalog` and `Remote Object Bucket`—both serve only the optional plugin. On the diagram, only the optional extension owns persistent facts, and the primary database's authoritative data source does not exist.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `Element kind does not match hierarchy level (C4-1 container boundary test)`
  - **Location**: `index` box `Analytics Platform`; `analyticsLayer` box `Lakehouse Sync Plugin` (`Container · Extension`)
  - **Facts & Rationale**: The system is described as an "In-process analytical database with optional lakehouse export plugin", and the plugin is labelled `Extension`. An in-process extension cannot run independently, and the system can function without this optional part, failing the definition of a `container`. It should be drawn in the component layer of the primary process container alongside the engine's internal decomposition. Nothing on the diagram indicates that it is a standalone process.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `Self-contained legibility: stated responsibility has no corresponding arrow`
  - **Location**: `analyticsLayer`, box `Export Scheduler`
  - **Facts & Rationale**: The description claims it "pushes plugin telemetry", yet the diagram has no recipient or corresponding arrow; its only arrow is "Triggers periodic manifest refresh". Readers cannot tell where telemetry is pushed. Remove that phrase, or draw its declared recipient if one exists. In addition, the diagram does not make clear whether it can serve as an independently runnable unit inside an in-process database; verify this when revising the structure.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `View titles and descriptions (C4-4)`
  - **Location**: `index` and `analyticsLayer` title bars
  - **Facts & Rationale**: `index` uses the generic title "Landscape view", which does not state the diagram kind or subject. Neither image shows a one-sentence description stating what question the diagram answers.
  - **Owner**: `ssot-write-level` / `index`, `analyticsLayer`

- **[verdict: non-blocking]** `Naming legibility`
  - **Location**: `analyticsLayer`, box `Lakehouse Metadata Catalog`
  - **Facts & Rationale**: This store is drawn inside the system boundary, yet its description starts with "External table snapshot metadata". Readers may be unsure whether "External" refers to external tables or implies that the store belongs to an external system.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: tooling-bug]** `visual occlusion (VSTR-3)`
  - **Location**: `analyticsLayer.png`, bottom-left data store box
  - **Facts & Rationale**: The title is truncated to "Lakehouse Metadata Cat...", so the full name cannot be read on the diagram.
  - **Owner**: `user`

This review inspected only `index.png` and `analyticsLayer.png`; no design source files or diagnostics were read, and no files were modified.
