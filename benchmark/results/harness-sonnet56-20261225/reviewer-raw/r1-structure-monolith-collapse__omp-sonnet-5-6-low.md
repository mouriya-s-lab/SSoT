### 发现列表

- **[verdict: blocker]** `主次倒置 / unexpanded monolith black-box（C4-1、VSTR-2）`
  - **位置**：`analyticsLayer` 视图的 `Core Engine` 框
  - **事实与理由**：`Core Engine` 一个框里塞了 SQL 解析、查询规划、MVCC 事务、目录、WAL 恢复和本地存储，且没有子视图入口。图上的细分和箭头大多落在可选的 lakehouse 插件、调度器及其两个存储上。读者看不出事务、恢复、目录这些主体职责如何划分，也看不出它们怎样交接。应展开主体引擎的组件层，把非关键外围合并为粗粒度的框。
  - **归属**：`ssot-write-level` / `analyticsLayer`（展开后新增 `Core Engine` 的组件视图）

- **[verdict: blocker]** `缺主体 source-of-truth store / scope inversion（C4-1、VSTR-2）`
  - **位置**：`analyticsLayer` 视图的 `Core Engine` 框与系统边界内的数据存储
  - **事实与理由**：`Core Engine` 写明负责“WAL recovery, and local storage”，图上却没有本地数据库文件或 WAL 对应的数据存储。画出的两个存储 `Lakehouse Metadata Catalog` 和 `Remote Object Bucket` 都只服务可选插件。从图上看，可选扩展才拥有持久事实，主体数据库的权威数据源不存在。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `框的种类与层级不符（C4-1 container 边界判定）`
  - **位置**：`index` 的 `Analytics Platform`；`analyticsLayer` 的 `Lakehouse Sync Plugin`（`容器 · Extension`）
  - **事实与理由**：系统被描述为“In-process analytical database with optional lakehouse export plugin”，插件又标为 `Extension`。进程内扩展不能独立运行，系统缺了这个可选件也能工作，不符合 `container` 的定义。它应与引擎内部划分一起画在主体进程容器的组件层。图上没有任何信息表明它是独立进程。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `图能独立读懂：职责没有对应箭头`
  - **位置**：`analyticsLayer` 的 `Export Scheduler`
  - **事实与理由**：描述称它“pushes plugin telemetry”，但图上没有任何接收方或对应箭头，唯一的箭头是“Triggers periodic manifest refresh”。读者无法知道遥测推到哪里。应删去该句；如果确有已声明的接收方，则画出它。另外，它在进程内数据库里是否能作为独立运行单元，图上看不出来，改结构时应一并核对。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `视图标题与描述（C4-4）`
  - **位置**：`index`、`analyticsLayer` 的标题栏
  - **事实与理由**：`index` 标题是泛称“Landscape view”，没有说明图种和对象。两张图都看不到说明“本图回答什么问题”的一句描述。
  - **归属**：`ssot-write-level` / `index`、`analyticsLayer`

- **[verdict: non-blocking]** `命名可读性`
  - **位置**：`analyticsLayer` 的 `Lakehouse Metadata Catalog`
  - **事实与理由**：该存储画在本系统边界内，描述却以“External table snapshot metadata”开头。读者可能分不清“External”指外部表，还是指这个存储属于外部系统。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: tooling-bug]** `visual occlusion（VSTR-3）`
  - **位置**：`analyticsLayer.png` 左下角的数据存储框
  - **事实与理由**：标题被截断为“Lakehouse Metadata Cat...”，图上读不到完整名称。
  - **归属**：`用户`

本次只看了 `index.png` 和 `analyticsLayer.png`，没有读设计源文件或诊断，也没有改任何文件。