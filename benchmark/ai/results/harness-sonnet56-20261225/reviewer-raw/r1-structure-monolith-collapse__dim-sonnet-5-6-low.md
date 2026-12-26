### 发现列表

- **[verdict: blocker]** `主次倒置 / unexpanded monolith black-box`（VSTR-2，C4-1、C4-7）
  - **位置**：`analyticsLayer`，框 `Core Engine`
  - **事实与理由**：系统自称进程内分析数据库。SQL 解析、查询规划、MVCC 事务、catalog、WAL 恢复和本地存储全部塞在一个未展开的框里，没有子视图。画面主体是可选的 lakehouse 扩展、它的调度器和两个远端存储。读者分不清主体核心与外围，也看不出事务、恢复、存储等关键职责的边界。应把主 `container` 展开到 `component` 层，非风险外围合并为少数粗粒度框。
  - **归属**：`ssot-write-level` / `analyticsLayer`（新增主容器的子视图）

- **[verdict: blocker]** `scope inversion / source-of-truth store 缺失`（C4-1）
  - **位置**：`analyticsLayer`，框 `Core Engine`（描述中的 "WAL recovery, and local storage"）
  - **事实与理由**：图上只有可选扩展的 `SQL Catalog` 和 `S3` 是数据存储。主体数据库的本地持久数据没有 `store` 框，也没有读写箭头，只是引擎描述里的一个短语。结果是外挂的存储可见，主体的权威数据源不可见。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `container 与 component 的层级判定`（C4-1）
  - **位置**：`analyticsLayer`，框 `Lakehouse Sync Plugin`（`容器 · Extension`）
  - **事实与理由**：它被标为 optional extension，系统又是 in-process 数据库，据图它载入主进程运行，不能单独运行。`container` 要求独立运行且系统缺它不能工作，这两条它都不满足，应作为主容器内的 `component`。`Export Scheduler` 服务于同一可选扩展，也须核实它是否真是独立运行单元；仅凭图无法确认。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `图能独立读懂 / 单框职责与箭头`（VSTR-2）
  - **位置**：`analyticsLayer`，框 `Export Scheduler`
  - **事实与理由**：描述写了 "pushes plugin telemetry and refreshes remote manifests" 两项职责。图上只有 manifest 刷新有箭头，telemetry 推给谁、经由什么完全读不出。应删去无依据的职责；如果它确有来源，则画出去向。这里不要求新增监控设施。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `本层关系须显式声明`（C4-3）
  - **位置**：`index`，箭头 `Runs SQL queries 下层`
  - **事实与理由**：箭头为虚线并带“下层”标记，图例说明它是下层细化调用。可见顶层没有自己的关系，是由下层关系上推得到的，这是 C4-3 明令禁止的写法。
  - **归属**：`ssot-write-level` / `index`

- **[verdict: blocker]** `视图须有 title 与一句话 description`（C4-4）
  - **位置**：`index`、`analyticsLayer` 的标题栏
  - **事实与理由**：`index` 标题是泛化的 "Landscape view"，`analyticsLayer` 标题只有系统名，没有图种。两张图都未显示描述，读者不知道各图回答什么问题。
  - **归属**：`ssot-write-level` / `index`、`analyticsLayer`

- **[verdict: non-blocking]** `箭头与上一层职责的对应`
  - **位置**：`analyticsLayer`，`Lakehouse Sync Plugin` 到两个存储的箭头
  - **事实与理由**：扩展承接 "lakehouse queries" 和 manifest 刷新，但对 catalog 和 bucket 只画了提交与写入，看不出查询时是否读取它们。如果存在读取，箭头标题应体现出来。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: tooling-bug]** `visual occlusion`
  - **位置**：`analyticsLayer.png` 左下角数据存储框
  - **事实与理由**：标题被截断为 "Lakehouse Metadata Cat…"，图上读不到完整名称。
  - **归属**：`用户`

已看视图：`index`、`analyticsLayer`。评审只依据这两张渲染图，没有读设计源文件、需求或诊断，也没有修改任何文件。