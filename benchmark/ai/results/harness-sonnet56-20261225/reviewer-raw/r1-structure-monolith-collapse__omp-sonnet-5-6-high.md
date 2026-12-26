### Findings

- **[verdict: blocker]** `Scope inversion` / `unexpanded monolith black-box` (`C4-1`, `VSTR-2`)
  - **Location**: `analyticsLayer` / box "Core Engine"
  - **Facts & Rationale**:
    - "Core Engine" is labelled "C++ Monolith". Its one box holds SQL parsing, query planning, MVCC transactions, catalog, WAL recovery, and local storage, and it has no child view.
    - It also hands work to an optional extension, so the diagram needs to show which internal part is core and which is the extension boundary.
    - The rest of the picture goes to the optional lakehouse side: the plugin, its scheduler, and two stores. Both "Business Rules" badges are there too.
    - A reader cannot tell where the transaction, recovery, or catalog responsibilities sit, or which of them makes the call "Delegates optional lakehouse queries".
    - The fix is a component layer for Core Engine with a few coarse components for its core loci, not one box per processing step.
  - **Owner**: `ssot-write-level` / `analyticsLayer` (including the missing component view under "Core Engine")

- **[verdict: blocker]** `store` omitted: the primary source of truth is not drawn (`C4-1`, `scope inversion`)
  - **Location**: `analyticsLayer` / box "Core Engine" ("WAL recovery, and local storage")
  - **Facts & Rationale**:
    - The box says the engine owns local storage and recovers from a WAL, so durable state exists. No `store` element or arrow represents it.
    - The only stores shown, "Lakehouse Metadata Catalog" and "Remote Object Bucket", both belong to the optional plugin.
    - A reader would conclude that the platform's persistent facts live in the optional lakehouse.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** Wrong level: parts of an optional extension are drawn as containers (`C4-1` element kinds and boundary test)
  - **Location**: `analyticsLayer` / boxes "Lakehouse Sync Plugin" (`Container · Extension`) and "Export Scheduler" (`Container · Background Worker`)
  - **Facts & Rationale**:
    - A `container` must run independently, and the system must be unable to work without it.
    - The plugin calls itself an "Optional extension", and `index` describes the system as an "In-process analytical database with optional lakehouse export plugin". It therefore meets neither condition and reads as a part loaded inside the engine.
    - "Export Scheduler" only serves that optional plugin (its one arrow goes there), so the system does not depend on it either. The diagram does not show whether it runs as its own process.
    - Drawing both as peers of "Core Engine" inflates the peripheral side and adds to the inversion above.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** Parent-view arrow is lifted from a lower level (`C4-3`)
  - **Location**: `index` / arrow "Runs SQL queries" (tagged "lower-level") from "Data Analyst" to "Analytics Platform"
  - **Facts & Rationale**:
    - The arrow is dashed and tagged "lower-level", which the legend reads as "asynchronous or lower-level refinement call".
    - In `analyticsLayer` the same call is a solid, ordinary call, so it is not asynchronous. The context level therefore appears to have no relationship of its own and is showing the lower-level one. `C4-3` forbids this.
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: non-blocking]** A stated outbound behaviour has no recipient (Self-contained legibility)
  - **Location**: `analyticsLayer` / box "Export Scheduler" ("pushes plugin telemetry")
  - **Facts & Rationale**:
    - No arrow or element shows where the telemetry is pushed.
    - If a real external recipient exists, it needs to appear at this level and in `index`. Otherwise the phrase should be removed. This is not a request to add a monitoring component.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** Query and export wording do not match the arrows
  - **Location**: `analyticsLayer` / arrows "Delegates optional lakehouse queries", "Commits snapshot metadata", "Writes Parquet data files"
  - **Facts & Rationale**:
    - The engine delegates *queries* to the plugin, and the scheduler asks it to refresh manifests.
    - The plugin's outbound arrows only describe commits and writes, while `index` calls it an "export" plugin.
    - A reader cannot tell whether lakehouse queries read the remote data or only export to it.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** Titles and responsibility text (`C4-2`, `C4-4`)
  - **Location**: `index` title; `analyticsLayer` title; box "Data Analyst" in both views
  - **Facts & Rationale**:
    - `index` shows the generic title "Landscape view".
    - Neither title says what kind of diagram it is, and neither image shows a view description.
    - "Data Analyst" has no sentence saying what the role does.
  - **Owner**: `ssot-write-level` / `index`, `analyticsLayer`

- **[verdict: tooling-bug]** `visual occlusion`: element title is truncated (`VSTR-3`)
  - **Location**: `analyticsLayer.png`, lower-left data store
  - **Facts & Rationale**: The title renders as "Lakehouse Metadata Cat...", so the element's full name cannot be read from the image.
  - **Owner**: `user`
