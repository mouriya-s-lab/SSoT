### 发现列表

- **[verdict: blocker]** `主次倒置 / unexpanded monolith black-box (C4-1, VSTR-2)`
  - **位置**：`analyticsLayer`, box "Core Engine" (容器 · C++ Monolith)
  - **事实与理由**：
    - One unexpanded box holds SQL parsing, query planning, MVCC transactions, catalog, WAL recovery and local storage. This is the core of the system, and no component view is offered.
    - The rest of the diagram is given to the optional export path: a scheduler, a plugin and two stores.
    - The local persistent data behind "catalog, WAL recovery, and local storage" is not drawn as a store, while the plugin's two stores are.
    - The core should be expanded into a few coarse components, and its persistent store should be visible.
  - **归属**：`ssot-write-level` / `analyticsLayer` (and the Core Engine component level)

- **[verdict: blocker]** `元素种类与层级 (C4-1: container 须独立运行且为系统必需)`
  - **位置**：`analyticsLayer`, box "Lakehouse Sync Plugin" (容器 · Extension)
  - **事实与理由**：The box calls itself an "Optional extension", and `index` describes the platform as an "In-process analytical database with optional lakehouse export plugin". An optional extension of an in-process engine is neither independently running nor required. Drawing it as a peer container of Core Engine misstates the runtime boundary. It belongs inside the engine as a component.
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `图能独立读懂 / 箭头 (VSTR-2)`
  - **位置**：`analyticsLayer`, box "Export Scheduler"
  - **事实与理由**：The box says it "Periodically pushes plugin telemetry and refreshes remote manifests". Its only arrow is "Triggers periodic manifest refresh". No arrow or target shows where the telemetry goes, so that declared responsibility cannot be read from the diagram. Either the connection is missing or the description is wrong.
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `关系须按本层声明，严禁下层上推 (C4-3)`
  - **位置**：`index`, arrow "Runs SQL queries 下层" (Data Analyst → Analytics Platform)
  - **事实与理由**：The arrow is dashed and marked "下层", which the legend identifies as asynchronous or lower-level refined calls. In `analyticsLayer` the same relation is a solid call into Core Engine. The top-level arrow therefore appears to be lifted from the child level rather than declared at `index`.
  - **归属**：`ssot-write-level` / `index`

- **[verdict: human-decision]** `职责与箭头一致性`
  - **位置**：`index` "Analytics Platform"; `analyticsLayer` arrow "Delegates optional lakehouse queries"
  - **事实与理由**：
    - `index` and the bucket description present the plugin as export only.
    - Core Engine delegates "lakehouse queries" to it.
    - The plugin's arrows only commit metadata and write Parquet, and nothing shows it reading either store.
    - The user needs to say whether the plugin serves lakehouse queries (then the read relations are missing) or only exports (then the query arrow is wrong).
  - **归属**：`用户`, then `ssot-write-level` / `analyticsLayer`

- **[verdict: tooling-bug]** `visual occlusion (VSTR-3)`
  - **位置**：`analyticsLayer.png`, bottom-left store
  - **事实与理由**：The title is truncated to "Lakehouse Metadata Cat…", so the full name cannot be read.
  - **归属**：`用户`

- **[verdict: non-blocking]** `视图标题 (C4-4)`
  - **位置**：`index`
  - **事实与理由**：The title reads "Landscape view", which looks like a default. It does not say which diagram this is or what system it covers.
  - **归属**：`ssot-write-level` / `index`

Views reviewed: `index`, `analyticsLayer`. This was a diagram-only review; I read no design sources, requirements or diagnostics, and changed no files.