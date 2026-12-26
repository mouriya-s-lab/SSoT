### 发现列表

- **[verdict: blocker]** `主次倒置`（`unexpanded monolith black-box`，`C4-1` / `VSTR-2`）
  - **位置**：视图 `analyticsLayer`，框 “Core Engine”（容器 · C++ Monolith），对照 “Lakehouse Sync Plugin”“Export Scheduler”“Lakehouse Metadata Ca…”“Remote Object Bucket”
  - **事实与理由**：
    - `index` 把主体定义为 “In-process analytical database with **optional** lakehouse export plugin”，即数据库是核心，lakehouse 是可选外围。
    - 本层把 SQL 解析、查询规划、MVCC 事务、catalog、WAL 恢复和本地存储全部塞进 “Core Engine” 一个框。其中事务并发、崩溃恢复和本地持久化都是核心 `architectural locus`。该框没有“子视图”标记，交付的图中也没有它的下钻图，读者看不出这些职责如何划分和连接。
    - 其余 4 个框全部服务于可选的 lakehouse 功能，5 条箭头中有 4 条通向或发自插件。“业务规则”标记也只出现在插件和它的元数据存储上，“Core Engine” 没有。画面主体因此变成了外挂。
    - 这不是要求继续拆分职责清晰的容器：该框自己的描述已列出多项不同的核心职责，符合 `C4-1` 中单体主 `container` 必须展开的条件。
  - **修改方向**：为 “Core Engine” 补一层 `component` 视图，只用少数粗粒度组件分清上述已声明的核心职责，并标明可选插件从哪里接入。不按目录树切框，不补画日志、监控、缓存、鉴权等未声明设施。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `图能独立读懂`（职责与箭头不一致）
  - **位置**：视图 `analyticsLayer`，框 “Export Scheduler” 与箭头 “Triggers periodic manifest refresh”
  - **事实与理由**：描述称它 “pushes plugin telemetry and refreshes remote manifests”，但唯一的箭头只表示触发插件刷新 manifest。图上看不出 telemetry 推给谁，也容易误以为调度器自己执行刷新。建议让描述与已画出的触发职责一致；不要求为 telemetry 增加接收方或监控设施。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** `本层抽象与承担父层`（`C4-3`）
  - **位置**：视图 `index`，箭头 “Runs SQL queries *下层*”
  - **事实与理由**：箭头是虚线并带“下层”标记，图例为“异步或下层细化调用”，表明它由下层关系上推而来，没有在顶层单独声明。`C4-3` 要求每层各自声明关系。当前措辞没有泄露下层细节，方向也与 `analyticsLayer` 一致，不影响理解，故不阻塞。
  - **归属**：`ssot-write-level` / `index`

- **[verdict: non-blocking]** `图能独立读懂`（视图标题与描述，`C4-4`）
  - **位置**：视图 `index` 的标题栏 “Landscape view”；视图 `analyticsLayer` 的标题栏 “Analytics Platform”
  - **事实与理由**：两图标题栏都没有一句话描述。“Landscape view” 没有说明对象，“Analytics Platform” 没有说明图种。读者仍能从框和边界推断内容，属于可读性改进。
  - **归属**：`ssot-write-level` / `index`；`ssot-write-level` / `analyticsLayer`

- **[verdict: tooling-bug]** `图能独立读懂`（标题截断）
  - **位置**：视图 `analyticsLayer`，图片 `analyticsLayer.png` 左下角圆柱，标题显示为 “Lakehouse Metadata Ca…”
  - **事实与理由**：渲染时标题被省略号截断，无法从图上读到完整元素名。框内仍有纵向空间，标题却没有换行。不应为迁就渲染器而修改设计。
  - **归属**：`用户`