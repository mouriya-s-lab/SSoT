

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

- **[verdict: blocker]** `主次倒置 / unexpanded monolith black-box (C4-1, C4-7)`
  - **位置**：`analyticsLayer`, box "Core Engine" (容器 · C++ Monolith)
  - **事实与理由**：SQL parsing, planning, MVCC, catalog, WAL recovery and local storage are all in one box with no child view. It also hosts the optional extension. The view shows more structure for the optional lakehouse path (plugin, scheduler, two stores) than for the core. Expand the core into a few coarse components and show where the extension attaches.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `source-of-truth store (C4-1)`
  - **位置**：`analyticsLayer`, box "Core Engine"
  - **事实与理由**：The description claims "catalog, WAL recovery, and local storage", but the view has no `store` for the locally persisted data. The only stores drawn belong to the optional lakehouse feature, so the system's primary persistent data is invisible.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `框种类与层级 (C4-1)`
  - **位置**：`analyticsLayer`, box "Lakehouse Sync Plugin" (容器 · Extension)
  - **事实与理由**：A `container` must run on its own and be required for the system to work. This box is an "Optional extension", and `index` calls the platform an "In-process analytical database". It reads as a component loaded into the engine process, not as a peer of "Core Engine".
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `图能独立读懂 / 划分`
  - **位置**：`analyticsLayer`, box "Export Scheduler"
  - **事实与理由**："Periodically pushes plugin telemetry" has no receiver and no arrow. The only outgoing arrow is "Triggers periodic manifest refresh", so a reader cannot tell what is pushed or where. Remove the telemetry claim from the description, or show its receiver if it is a real, sourced responsibility.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `关系须在本层声明 (C4-3)`
  - **位置**：`index`, arrow "Runs SQL queries"
  - **事实与理由**：The arrow is dashed and tagged "下层", which the legend gives as "异步或下层细化调用". The same arrow in `analyticsLayer` is solid and ends at "Core Engine". From the render, the `index` arrow appears to be lifted from the lower-level relation, with no `Data Analyst → Analytics Platform` relation declared at this level.
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: non-blocking]** `箭头与职责一致`
  - **位置**：`analyticsLayer`, arrow "Delegates optional lakehouse queries"
  - **事实与理由**：The plugin's outgoing arrows only write Parquet files and commit metadata, and `index` calls it an "export plugin". No arrow shows how a "lakehouse query" reads remote data. Rename the delegation to export, or show the read if queries are intended.
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: tooling-bug]** `visual occlusion (VSTR-3)`
  - **位置**：`analyticsLayer.png`, bottom-left store
  - **事实与理由**：The title is truncated to "Lakehouse Metadata Cat...", next to the "业务规则" badge.
  - **归属**：`用户`

Views reviewed: `index`, `analyticsLayer`. This was a diagram-only review and no files were changed.