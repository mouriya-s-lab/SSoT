### 发现列表

- **[verdict: blocker]** `主次倒置 / unexpanded monolith black-box (C4-1, C4-7)`
  - **位置**：`analyticsLayer` / box "Core Engine" (`analyticsLayer.png`)
  - **事实与理由**：One box holds SQL parsing, query planning, MVCC transactions, catalog, WAL recovery and local storage, labelled "C++ Monolith", and shows no child view. The rest of the diagram details the optional lakehouse path: a plugin, a scheduler and two remote stores. The system's core transaction and recovery loci cannot be told apart, while the optional periphery dominates the picture. The core container needs a component view that separates these core responsibilities, with non-risk periphery kept coarse.
  - **归属**：Owner: `ssot-write-level` / `analyticsLayer` (including the Core Engine component view)

- **[verdict: blocker]** `source-of-truth store 缺失 / 边界判定 (C4-1)`
  - **位置**：`analyticsLayer` / box "Core Engine", text "WAL recovery, and local storage"
  - **事实与理由**：The platform's own persistent data (local storage and WAL) appears only as words inside the container. No `store` box or arrow represents it. The only stores drawn, "Lakehouse Metadata Catalog" and "Remote Object Bucket", belong to the optional plugin, so a reader sees the optional remote data as the system's only sources of truth.
  - **归属**：Owner: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `层级判定：container 与 component (C4-1)`
  - **位置**：`analyticsLayer` / box "Lakehouse Sync Plugin" ("容器 · Extension")
  - **事实与理由**：The box describes itself as an "Optional extension", and the `index` view calls the platform an "In-process analytical database". A container must run independently and be required for the system to work. An optional in-process extension meets neither condition, but it is drawn as a peer runtime unit of Core Engine. This hides that it sits inside the engine's process.
  - **归属**：Owner: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `图能独立读懂 / 职责与箭头 (VSTR-2)`
  - **位置**：`analyticsLayer` / box "Export Scheduler"
  - **事实与理由**：The box says it "pushes plugin telemetry", but no arrow or receiver shows where the telemetry goes. Its only arrow is "Triggers periodic manifest refresh". The name "Export Scheduler" also matches neither stated duty clearly, since no export is triggered on the diagram. A reader cannot tell what the unit is for or whether a dependency is missing.
  - **归属**：Owner: `ssot-write-level` / `analyticsLayer`

- **[verdict: tooling-bug]** `visual occlusion（标签截断）`
  - **位置**：`analyticsLayer.png`, bottom-left store; the title renders as "Lakehouse Metadata Cat..."
  - **事实与理由**：The element name is cut off with an ellipsis, so its full name cannot be read from the diagram.
  - **归属**：`用户`

- **[verdict: non-blocking]** `图能独立读懂 (C4-2)`
  - **位置**：`index` and `analyticsLayer` / box "Data Analyst"
  - **事实与理由**：The actor box has no responsibility sentence. Its role can still be inferred from its name and the arrow "Runs SQL queries".
  - **归属**：Owner: `ssot-write-level` / `index`

- **[verdict: non-blocking]** `视图标题 (C4-4)`
  - **位置**：`index` / title "Landscape view"
  - **事实与理由**：The title is generic and names neither the diagram type nor the system it describes.
  - **归属**：Owner: `ssot-write-level` / `index`

The `index` arrow "Runs SQL queries" is carried by Core Engine in `analyticsLayer`, in the same direction. This was a read-only review of the two PNGs, and no files were changed.