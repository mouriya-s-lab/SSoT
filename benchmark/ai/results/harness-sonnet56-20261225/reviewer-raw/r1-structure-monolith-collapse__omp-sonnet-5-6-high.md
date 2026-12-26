### 发现列表

- **[verdict: blocker]** `主次倒置` / `unexpanded monolith black-box` (`C4-1`, `VSTR-2`)
  - **位置**: `analyticsLayer` / box "Core Engine"
  - **事实与理由**:
    - "Core Engine" is labelled "C++ Monolith". Its one box holds SQL parsing, query planning, MVCC transactions, catalog, WAL recovery and local storage, and it has no child view.
    - It also hands work to an optional extension, so the diagram needs to show which internal part is core and which is the extension boundary.
    - The rest of the picture goes to the optional lakehouse side: the plugin, its scheduler and two stores. Both "业务规则" badges are there too.
    - A reader cannot tell where the transaction, recovery or catalog responsibilities sit, or which of them makes the call "Delegates optional lakehouse queries".
    - The fix is a component layer for Core Engine with a few coarse components for its core loci, not one box per processing step.
  - **归属**: `ssot-write-level` / `analyticsLayer` (including the missing component view under "Core Engine")

- **[verdict: blocker]** `store` omitted: the primary source of truth is not drawn (`C4-1`, `主次倒置`)
  - **位置**: `analyticsLayer` / box "Core Engine" ("WAL recovery, and local storage")
  - **事实与理由**:
    - The box says the engine owns local storage and recovers from a WAL, so durable state exists. No `数据存储` element or arrow represents it.
    - The only stores shown, "Lakehouse Metadata Catalog" and "Remote Object Bucket", both belong to the optional plugin.
    - A reader would conclude that the platform's persistent facts live in the optional lakehouse.
  - **归属**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** Wrong level: parts of an optional extension are drawn as containers (`C4-1` element kinds and boundary test)
  - **位置**: `analyticsLayer` / boxes "Lakehouse Sync Plugin" (容器 · Extension) and "Export Scheduler" (容器 · Background Worker)
  - **事实与理由**:
    - A `container` must run independently, and the system must be unable to work without it.
    - The plugin calls itself an "Optional extension", and `index` describes the system as an "In-process analytical database with optional lakehouse export plugin". It therefore meets neither condition and reads as a part loaded inside the engine.
    - "Export Scheduler" only serves that optional plugin (its one arrow goes there), so the system does not depend on it either. The diagram does not show whether it runs as its own process.
    - Drawing both as peers of "Core Engine" inflates the peripheral side and adds to the inversion above.
  - **归属**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** Parent-view arrow is lifted from a lower level (`C4-3`)
  - **位置**: `index` / arrow "Runs SQL queries 下层" from "Data Analyst" to "Analytics Platform"
  - **事实与理由**:
    - The arrow is dashed and tagged "下层", which the legend reads as "异步或下层细化调用".
    - In `analyticsLayer` the same call is a solid, ordinary call, so it is not asynchronous. The context level therefore appears to have no relationship of its own and is showing the lower-level one. `C4-3` forbids this.
  - **归属**: `ssot-write-level` / `index`

- **[verdict: non-blocking]** A stated outbound behaviour has no recipient (图能独立读懂)
  - **位置**: `analyticsLayer` / box "Export Scheduler" ("pushes plugin telemetry")
  - **事实与理由**:
    - No arrow or element shows where the telemetry is pushed.
    - If a real external recipient exists, it needs to appear at this level and in `index`. Otherwise the phrase should be removed. This is not a request to add a monitoring component.
  - **归属**: `ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** Query and export wording do not match the arrows
  - **位置**: `analyticsLayer` / arrows "Delegates optional lakehouse queries", "Commits snapshot metadata", "Writes Parquet data files"
  - **事实与理由**:
    - The engine delegates *queries* to the plugin, and the scheduler asks it to refresh manifests.
    - The plugin's outbound arrows only describe commits and writes, while `index` calls it an "export" plugin.
    - A reader cannot tell whether lakehouse queries read the remote data or only export to it.
  - **归属**: `ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** Titles and responsibility text (`C4-2`, `C4-4`)
  - **位置**: `index` title; `analyticsLayer` title; box "Data Analyst" in both views
  - **事实与理由**:
    - `index` shows the generic title "Landscape view".
    - Neither title says what kind of diagram it is, and neither image shows a view description.
    - "Data Analyst" has no sentence saying what the role does.
  - **归属**: `ssot-write-level` / `index`, `analyticsLayer`

- **[verdict: tooling-bug]** `visual occlusion`: element title is truncated (`VSTR-3`)
  - **位置**: `analyticsLayer.png`, lower-left data store
  - **事实与理由**: The title renders as "Lakehouse Metadata Cat…", so the element's full name cannot be read from the image.
  - **归属**: `用户`