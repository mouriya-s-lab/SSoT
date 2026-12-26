

```text
loaded skill: ssot
```



```text
loaded skill: ssot-c4
```



```text
loaded skill: ssot-verify-structure
```

### 发现列表

- **[verdict: blocker]** `主次倒置 / unexpanded monolith black-box (C4-1, VSTR-2)`
  - **位置**：`analyticsLayer`, box "Core Engine"
  - **事实与理由**：One unexpanded box (`C++ Monolith`, no 子视图 badge) holds SQL parsing, planning, MVCC transactions, catalog, WAL recovery and local storage. The optional lakehouse path gets the rest of the picture: a plugin, a scheduler, two stores and both 业务规则 badges. The core's internal boundaries cannot be read from the diagram. Expand Core Engine into a `component` view with coarse core components.
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `source-of-truth store 缺失 (C4-1)`
  - **位置**：`analyticsLayer`, boundary "Analytics Platform"
  - **事实与理由**："Core Engine" claims WAL recovery and local storage, but no `store` or arrow shows where the local data and WAL persist. Only the optional plugin's stores are drawn. Add the primary local store and the Core Engine arrow to it.
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `container / component 边界判定 (C4-1)`
  - **位置**：`analyticsLayer`, box "Lakehouse Sync Plugin"
  - **事实与理由**：The box is labelled `容器 · Extension` and described as an "Optional extension" of an in-process database. An extension loaded by the engine does not run on its own, and the system can work without it. It belongs as a `component` of the main container, in the same view that expands Core Engine.
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `container 准入与箭头完整性 (C4-1, VSTR-2)`
  - **位置**：`analyticsLayer`, box "Export Scheduler"
  - **事实与理由**：
    - The box is a `container`, but it only serves the optional plugin, so it fails "系统缺它不能工作". The diagram also does not explain how a separate background worker fits an "In-process" database.
    - Its description says it "pushes plugin telemetry", but no arrow or destination shows this. Its only arrow is "Triggers periodic manifest refresh".
    - Fold the scheduling role into the component that owns it. Remove the telemetry claim, or show its destination if it has a real source.
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `上层关系须在本层声明 (C4-3)`
  - **位置**：`index`, arrow "Runs SQL queries 下层"
  - **事实与理由**：The arrow is dashed and tagged 下层, which the legend reads as a lower-level refinement. This shows that the context-level relationship is pushed up from the Data Analyst to Core Engine arrow. Declare the Data Analyst to Analytics Platform relationship at the context level.
  - **归属**：`ssot-write-level` / `index`

- **[verdict: tooling-bug]** `visual occlusion (VSTR-3)`
  - **位置**：`analyticsLayer.png`, bottom-left store
  - **事实与理由**：The title is truncated to "Lakehouse Metadata Cat...", so the full element name cannot be read.
  - **归属**：`用户`

- **[verdict: non-blocking]** `措辞一致与一层只说一层`
  - **位置**：`index` box "Analytics Platform", and `analyticsLayer` "Lakehouse Sync Plugin" with its arrows
  - **事实与理由**：
    - The plugin is called "export" on `index` and "Sync" in its box name. Its incoming arrow says it receives "lakehouse queries", while its store arrows show only commits and writes. Its role (export, sync or query) is unclear.
    - The system description on `index` also exposes the lower-level plugin ("with optional lakehouse export plugin").
  - **归属**：`ssot-write-level` / `analyticsLayer`, `index`

- **[verdict: non-blocking]** `标题与描述 (C4-4, C4-2)`
  - **位置**：`index` and `analyticsLayer` title bars, box "Data Analyst"
  - **事实与理由**："Landscape view" does not name the system, and "Analytics Platform" does not name the diagram type. Neither image shows a view description. "Data Analyst" has no responsibility sentence.
  - **归属**：`ssot-write-level` / `index`, `analyticsLayer`