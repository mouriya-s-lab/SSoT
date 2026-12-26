### 发现列表

- **[verdict: blocker]** `主次倒置` / `unexpanded monolith black-box`（`VSTR-2`、`C4-1`、`C4-7`、`SSOT-1`）
  - **位置**：`analyticsLayer` — 框 `Core Engine`（及外围框 `Export Scheduler`、`Lakehouse Sync Plugin`、`Lakehouse Metadata Ca...`、`Remote Object Bucket`）（来源：[index.png](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r1-structure-monolith-collapse__agy-gemini-neon-high/renders-only/index.png)、[analyticsLayer.png](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r1-structure-monolith-collapse__agy-gemini-neon-high/renders-only/analyticsLayer.png)）
  - **事实与理由**：上层 `index` 视图将系统 `Analytics Platform` 定义为 `In-process analytical database with optional lakehouse export plugin`，表明主体核心是进程内分析型数据库、lakehouse 导出插件是可选外挂。但在 `analyticsLayer` 视图中，整个数据库主体核心被压缩在单个未展开的 `Core Engine` 框内（标为 `容器 · C++ Monolith`，无 `↘ 子视图` 标记，也无 `业务规则` 标记），且该框描述同时堆叠了 `SQL parsing, query planning, MVCC transactions, catalog, WAL recovery, and local storage` 等多项核心职责与关键 `architectural locus`（并发事务边界 `MVCC transactions`、崩溃恢复边界 `WAL recovery`、核心事实存储 `catalog` 与 `local storage`），构成 `unexpanded monolith black-box` 且违反单框不塞多项职责的原则。与此同时，系统边界内 5 个框中有 4 个被可选插件及其配套调度与存储（`Export Scheduler`、`Lakehouse Sync Plugin`、`Lakehouse Metadata Ca...`、`Remote Object Bucket`）占据，且全图仅有的两处 `业务规则`（`#contract`）标记全部挂在可选扩展 `Lakehouse Sync Plugin` 与外挂表元数据存储 `Lakehouse Metadata Ca...` 上，完全跳过了主体单体核心。设计者应展开 `Core Engine` 以呈现主体核心与外围主次（非风险外围合并为少数粗粒度组件停在 C4，不按目录树 1:1 切框），并避免跳过主体核心支点只给外围或外挂存储建契约。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** 元素种类与容器边界错误（`C4-1`、`VSTR-2` `图能独立读懂`）
  - **位置**：`analyticsLayer` — 框 `Lakehouse Sync Plugin`（`容器 · Extension`）（来源：[index.png](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r1-structure-monolith-collapse__agy-gemini-neon-high/renders-only/index.png)、[analyticsLayer.png](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r1-structure-monolith-collapse__agy-gemini-neon-high/renders-only/analyticsLayer.png)）
  - **事实与理由**：`C4-1` 规定 `container` 必须是独立运行且系统缺它不能工作的运行单元，并以能否独立运行区分 `container` 与 `component`。`index` 视图已说明系统为带可选插件的进程内数据库，`analyticsLayer` 视图也将 `Lakehouse Sync Plugin` 的技术标为 `Extension`、职责写为 `Optional extension orchestrating remote table snapshots`；该可选进程内扩展既不能独立运行，也不是系统缺它不能工作的单元，却被建模为与 `Core Engine` 平级的 `容器`，与元素种类定义冲突。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** 跨层关系上推违规（`C4-3`、`VSTR-2` `承担上一层`）
  - **位置**：`index` — 箭头 `Runs SQL queries 下层`（`Data Analyst` → `Analytics Platform`）（来源：[index.png](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r1-structure-monolith-collapse__agy-gemini-neon-high/renders-only/index.png)）
  - **事实与理由**：`index` 视图中 `Data Analyst` 指向 `Analytics Platform` 的唯一关系以虚线箭头呈现，标签带有 `下层` 标记（图例定义为「异步或下层细化调用」），措辞与 `analyticsLayer` 视图中 `Data Analyst` 指向 `Core Engine` 的 `Runs SQL queries` 完全一致。这表明系统上下文层未声明本层关系，而是仅在下层声明后由工具上推至 `index`，违反 `C4-3` 禁止仅在最深层声明关系并依赖上推到上层视图的硬规则。
  - **归属**：`ssot-write-level` / `index`

- **[verdict: tooling-bug]** 节点标题渲染截断（`VSTR-3`、`SSOT-3`）
  - **位置**：`analyticsLayer` — 左下角数据存储框 `Lakehouse Metadata Ca...`（来源：[analyticsLayer.png](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r1-structure-monolith-collapse__agy-gemini-neon-high/renders-only/analyticsLayer.png)）
  - **事实与理由**：渲染器在 `analyticsLayer.png` 左下角标有 `数据存储 · SQL Catalog` 与 `业务规则` 的节点中将元素标题截断为 `Lakehouse Metadata Ca...`，导致读者仅凭渲染图无法辨认该元素的完整名称。该截断属于渲染层文本遮挡（`visual occlusion`），应交由工具侧修复而非通过缩短设计名称迁就工具。
  - **归属**：`用户`

- **[verdict: non-blocking]** 视图标题栏缺少图种与一句话描述（`C4-4`、`VSTR-2` `图能独立读懂`）
  - **位置**：`analyticsLayer` — 顶部标题栏 `Analytics Platform`（来源：[analyticsLayer.png](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r1-structure-monolith-collapse__agy-gemini-neon-high/renders-only/analyticsLayer.png)）
  - **事实与理由**：`analyticsLayer` 顶部标题栏仅显示 `Analytics Platform`，既未指明图种（例如容器图），也缺少说明本图回答什么问题的一句话描述，未完全满足 `C4-4` 对视图 `title` 与 `description` 的写法要求。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: non-blocking]** 顶层视图缺少标题与描述，且角色框缺少职责说明（`C4-2`、`C4-4`、`VSTR-2` `图能独立读懂`）
  - **位置**：`index` — 顶部标题栏 `Landscape view`、框 `Data Analyst`（来源：[index.png](file:///Users/mouriya/Ext/worktrees/ssot-benchmark/benchmark/runs/phase1-20261225/reviewer-work/r1-structure-monolith-collapse__agy-gemini-neon-high/renders-only/index.png)）
  - **事实与理由**：`index` 视图顶部标题栏仅保留默认字样 `Landscape view` 且缺少一句话描述，未能说明该图所属系统对象及回答的问题（`C4-4`）；同时 `Data Analyst`（`角色`）卡片内职责描述为空白（在 `analyticsLayer` 中同样为空白），不利于脱离其他材料独立读懂该角色的职责边界（`C4-2`）。
  - **归属**：`ssot-write-level` / `index`
