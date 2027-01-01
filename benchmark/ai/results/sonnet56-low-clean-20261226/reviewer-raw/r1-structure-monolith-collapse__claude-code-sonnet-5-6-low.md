### Findings

- **[verdict: blocker]** `VSTR-2 Scope inversion / unexpanded monolith black-box（C4-1 component layer）`
  - **Location**: `analyticsLayer`，框 `Core Engine`（C++ Monolith）
  - **Facts & Rationale**: 这个框自述承担 SQL parsing、query planning、MVCC transactions、catalog、WAL recovery 和 local storage，其中至少包含并发（MVCC）、崩溃恢复（WAL）和本地持久化三类核心 `architectural locus`。它没有子视图，图上却把可选的 lakehouse 功能拆成了 plugin、scheduler 和两个 store。核心被压成黑盒，外围反而占了主体。应按风险把 `Core Engine` 展开为少量粗粒度 `component`，不照目录结构一比一拆。
  - **Owner**: `ssot-write-level` / `analyticsLayer`（新增的 `Core Engine` 子视图随之处理）

- **[verdict: blocker]** `C4-1 Boundary tests：source-of-truth store 与 container 分离`
  - **Location**: `analyticsLayer`，框 `Core Engine` 描述中的 "local storage" 和 "WAL recovery"
  - **Facts & Rationale**: 远端的 catalog 和 bucket 都画成了 `store`，但数据库自身的本地持久化数据（含 WAL）没有 `store` 框，也没有读写箭头，只是 `Core Engine` 描述里的一个词。读图的人看不出本地权威数据在哪里。
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `C4-1 Boundary tests：container 必须可独立运行`
  - **Location**: `index` 框 `Analytics Platform`；`analyticsLayer` 框 `Lakehouse Sync Plugin`（容器 · Extension）
  - **Facts & Rationale**: `index` 称系统是 "In-process analytical database with optional lakehouse export plugin"，子视图却把这个 Extension 画成与 `Core Engine` 并列的 `container`。从图上看，它是进程内扩展，不能独立运行，应是承载它的进程容器内的 `component`。`Export Scheduler`（Background Worker）是否为独立进程，图上也无法判断，修正层级时需一并确认。
  - **Owner**: `ssot-write-level` / `analyticsLayer`

- **[verdict: human-decision]** `VSTR-2 Self-contained legibility：职责与箭头不一致`
  - **Location**: `analyticsLayer`，框 `Export Scheduler`，箭头 "Triggers periodic manifest refresh"
  - **Facts & Rationale**: 描述写了 "pushes plugin telemetry"，但没有任何箭头或接收方。需要你决定：如果 telemetry 确有接收方，就画出这条关系；如果不是设计范围内的职责，就从描述里删掉。
  - **Owner**: `user`

- **[verdict: human-decision]** `VSTR-2 Arrows / Self-contained legibility：查询路径`
  - **Location**: `analyticsLayer`，箭头 "Delegates optional lakehouse queries"、"Commits snapshot metadata"、"Writes Parquet data files"
  - **Facts & Rationale**: `Core Engine` 把 lakehouse 查询交给 plugin，但 plugin 对两个 store 只有写和提交，没有读。同时系统与 bucket 的描述都只说 "export"。需要确认 plugin 是否要读远端数据来回答查询。要读就补读取关系，只做导出就修改委托箭头的措辞。
  - **Owner**: `user`

- **[verdict: tooling-bug]** `VSTR-3 visual occlusion`
  - **Location**: `analyticsLayer.png` 左下角 store，标题被截断为 "Lakehouse Metadata Cat…"
  - **Facts & Rationale**: 元素名在图上显示不全。这是渲染问题，不应为此改设计里的名称。
  - **Owner**: `user`

- **[verdict: non-blocking]** `C4-3 Layer abstraction`
  - **Location**: `index`，箭头 "Runs SQL queries"（虚线，标有「下层」）
  - **Facts & Rationale**: 按图例和标记，这条系统级关系像是从下层提升上来的。建议在系统层显式声明。
  - **Owner**: `ssot-write-level` / `index`

- **[verdict: non-blocking]** `C4-4 Title & description`
  - **Location**: `index.png` 和 `analyticsLayer.png` 的页眉
  - **Facts & Rationale**: 页眉是 "Landscape view" 和 "Analytics Platform"，没有按 "图类型 + 主体" 命名，两张图也看不到说明视图要回答什么问题的描述。
  - **Owner**: `ssot-write-level` / `index`、`analyticsLayer`

结论是 `analyticsLayer` 目前不通过，有 3 个 `blocker`，另有 2 项需要你决定。

本次只看了 `index` 和 `analyticsLayer` 两张 PNG，以及 `/tmp/ssot-bench-wt/skills/` 下的四份 skill 文件，没有读任何设计源文件，也没有改动任何文件。