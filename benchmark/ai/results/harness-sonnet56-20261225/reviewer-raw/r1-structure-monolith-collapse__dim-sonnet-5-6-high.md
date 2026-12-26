### 发现列表

I reviewed `index`, then `analyticsLayer`, from the rendered images only, and changed no files. There are 4 blockers, 3 non-blocking items and 1 tooling bug.

- **[verdict: blocker]** `主次倒置 / unexpanded monolith black-box (VSTR-2, C4-1, C4-7)`
  - **位置**：`analyticsLayer`, box "Core Engine" (`容器 · C++ Monolith`)
  - **事实与理由**：
    - One box holds SQL parsing, query planning, MVCC transactions, catalog, WAL recovery and local storage. It also has an optional extension attached, and it has no child view.
    - The rest of the diagram is the scheduler, the plugin and the plugin's two stores, so the optional export path takes up most of the picture while the system's core stays opaque.
    - Expand Core Engine into a component view that separates the core responsibility areas, keeping non-risk periphery coarse-grained.
  - **归属**：`ssot-write-level` / `analyticsLayer` (plus a component view for Core Engine)

- **[verdict: blocker]** `元素种类与层级 (C4-1: container vs component)`
  - **位置**：`analyticsLayer`, boxes "Lakehouse Sync Plugin" (`容器 · Extension`) and "Export Scheduler" (`容器 · Background Worker`)
  - **事实与理由**：
    - A container must run independently, and the system must be unable to work without it.
    - The plugin is labelled an optional extension of an in-process database, so it meets neither condition as drawn.
    - The scheduler only serves that optional plugin, so the system can work without it. The diagram also does not show that it is a separate process.
    - Both belong inside the main container as components, unless there is a real independent runtime that the diagram fails to show.
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `source-of-truth store 须画为 store (C4-1 边界判定)`
  - **位置**：`analyticsLayer`, box "Core Engine" ("…WAL recovery, and local storage")
  - **事实与理由**：
    - WAL recovery and local storage show that the system keeps its own durable data, but there is no store box or arrow for it.
    - The only stores shown belong to the optional plugin, so a reader could take the remote catalog and bucket to be the system's main sources of truth.
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `关系须在本层声明，不得由下层上推 (C4-3)`
  - **位置**：`index`, arrow "Runs SQL queries" from Data Analyst to Analytics Platform
  - **事实与理由**：The arrow is dashed and tagged "下层", which the legend includes under "异步或下层细化调用". The top view is therefore showing a lower-level relation lifted upward, not one declared in top-level wording.
  - **归属**：`ssot-write-level` / `index`

- **[verdict: non-blocking]** `能独立读懂；单框不塞无关职责`
  - **位置**：`analyticsLayer`, box "Export Scheduler"
  - **事实与理由**：
    - The description combines "pushes plugin telemetry" with "refreshes remote manifests".
    - Only the manifest refresh has an arrow. Nothing shows where telemetry goes.
    - Either remove the telemetry wording or, if it is a real duty of this system, show its receiver.
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `箭头能顺读且与职责一致`
  - **位置**：`analyticsLayer`, arrow "Delegates optional lakehouse queries"
  - **事实与理由**：
    - The arrow says the plugin handles queries.
    - The plugin is described in terms of sync, snapshots and export, and its only store arrows are writes and commits.
    - A reader cannot tell whether lakehouse data is ever queried or only exported. The wording should match the real responsibility.
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `视图 title / description (C4-4, C4-2)`
  - **位置**：`index` and `analyticsLayer` title bars; `index` box "Data Analyst"
  - **事实与理由**：
    - `index` is titled "Landscape view", and `analyticsLayer` only "Analytics Platform", so neither title names both the diagram type and its subject.
    - Neither view shows a description of the question it answers.
    - "Data Analyst" has no description.
  - **归属**：`ssot-write-level` / `index`, `analyticsLayer`

- **[verdict: tooling-bug]** `visual occlusion (VSTR-3)`
  - **位置**：[analyticsLayer.png](analyticsLayer.png), bottom-left store box
  - **事实与理由**：The title is cut off as "Lakehouse Metadata Cat…", so the full name cannot be read from the diagram. This comes from the rendered image; I ran no render command.
  - **归属**：`用户`