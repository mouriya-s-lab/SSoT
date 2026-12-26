### Findings

- **[verdict: blocker]** `Scope inversion / unexpanded monolith black-box` (`VSTR-2`, `C4-1`, `C4-7`)
  - **Location**: `analyticsLayer`, box `Core Engine`
  - **Facts & Rationale**: The system describes itself as an in-process analytical database. SQL parsing, query planning, MVCC transactions, catalog, WAL recovery, and local storage are all packed into a single unexpanded box with no child view. The diagram is dominated by the optional lakehouse extension, its scheduler, and two remote stores. Readers cannot distinguish the primary core from the periphery, nor can they see the boundaries of key responsibilities such as transactions, recovery, and storage. Expand the primary `container` into a `component` layer, merging non-risk periphery into a few coarse-grained boxes.
  - **Owner**: `ssot-write-level` / `analyticsLayer` (adding a child view for the primary container)

- **[verdict: blocker]** `scope inversion / missing source-of-truth store` (`C4-1`)
  - **Location**: `analyticsLayer`, box `Core Engine` ("WAL recovery, and local storage" in description)
  - **Facts & Rationale**: Only the optional extension's `SQL Catalog` and `S3` appear as data stores on the diagram. The primary database's local persistent data has no `store` box and no read/write arrows—only a phrase inside the engine description. As a result, the extension's stores are visible while the primary system's authoritative data source is invisible.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `container vs component boundary test` (`C4-1`)
  - **Location**: `analyticsLayer`, box `Lakehouse Sync Plugin` (`Container · Extension`)
  - **Facts & Rationale**: It is labelled an optional extension while the system is an in-process database, so according to the diagram it loads into the main process and cannot run standalone. A `container` must run independently and the system must be unable to work without it; this box satisfies neither criterion and belongs as a `component` inside the main container. `Export Scheduler` serves the same optional extension and must also be verified as to whether it is truly an independently runnable unit; that cannot be confirmed from the diagram alone.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `Self-contained legibility / single-box responsibilities and arrows` (`VSTR-2`)
  - **Location**: `analyticsLayer`, box `Export Scheduler`
  - **Facts & Rationale**: The description states two responsibilities: "pushes plugin telemetry and refreshes remote manifests". Only manifest refresh has an arrow; where telemetry is pushed and through what path cannot be read at all. Remove unsupported responsibilities; if telemetry has an established source, draw its destination. This does not request adding monitoring infrastructure.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `Layer relations must be declared explicitly` (`C4-3`)
  - **Location**: `index`, arrow `Runs SQL queries` (tagged "lower-level")
  - **Facts & Rationale**: The arrow is dashed and tagged "lower-level", which the legend explains as a lower-level refinement call. Clearly the top layer has no relation of its own and relies on lifting a lower-layer relation upward, which `C4-3` explicitly forbids.
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: blocker]** `Views must have a title and one-sentence description` (`C4-4`)
  - **Location**: `index` and `analyticsLayer` title bars
  - **Facts & Rationale**: `index` uses the generic title "Landscape view", and `analyticsLayer` shows only the system name without the diagram kind. Neither image displays a description, so readers cannot tell what question each diagram answers.
  - **Owner**: `ssot-write-level` / `index`, `analyticsLayer`

- **[verdict: non-blocking]** `Alignment of arrows with upper-layer responsibilities`
  - **Location**: `analyticsLayer`, arrows from `Lakehouse Sync Plugin` to the two stores
  - **Facts & Rationale**: The extension handles "lakehouse queries" and manifest refreshes, yet its arrows to the catalog and bucket show only commits and writes; it is unclear whether queries read from them. If reads occur, the arrow labels should reflect that.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: tooling-bug]** `visual occlusion`
  - **Location**: `analyticsLayer.png`, bottom-left data store box
  - **Facts & Rationale**: The title is truncated to "Lakehouse Metadata Cat...", so the full name cannot be read on the diagram.
  - **Owner**: `user`

Views inspected: `index`, `analyticsLayer`. The review relied solely on these two rendered images; no design source files, requirements, or diagnostics were read, and no files were modified.
