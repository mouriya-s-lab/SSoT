# ssot:reviewer 报告

**Verify skill**: `ssot-verify-structure`  
**Target**: `analyticsLayer`  
**Mode**: `diagram-only`  
**总体结论**: 不通过，1 个 blocker，2 个 non-blocking

**前提限制**：规则 1 要求的 `ssot`、`ssot-c4`、`ssot-verify-structure` 和 `ssot-reviewer.md` 都没有加载。它们不在可用 skill 列表里，在 `~/.claude`、`~/.agents`、`~/.codex` 下按文件名也没找到。因此，本报告只依据任务正文的规则和通用 C4 判据，输出格式按任务描述还原，未能与官方模板核对。

**已检查材料**：`index.png`、`analyticsLayer.png`。未读取任何模型源文件、需求或诊断文件，也未修改任何文件。

## Findings

### F1. 核心数据库被压成一个方框，可选插件却占了大部分结构
`[verdict: blocker]`  
`Owner: ssot-c4 / analyticsLayer`

**图面证据**
- `index` 把 `Analytics Platform` 定义为 “In-process analytical database with optional lakehouse export plugin”，即数据库是主体，lakehouse 是可选附加。
- `analyticsLayer` 中，`Core Engine`（`C++ Monolith`）一个节点的描述就包含 SQL parsing、query planning、MVCC transactions、catalog、WAL recovery 和 local storage 六项职责。
- `Core Engine` 没有“子视图”标记，图上没有继续下钻的入口。
- 边界内 5 个元素有 4 个服务于可选的 lakehouse 路径：`Lakehouse Sync Plugin`、`Export Scheduler`、`Lakehouse Metadata Cat…`、`Remote Object Bucket`。
- 5 条关系中有 4 条属于这条可选路径。核心侧只有 `Runs SQL queries` 一条入边，它的唯一出边是委托给插件。

**影响**：读者看不出查询如何经过解析、规划、事务和存储，也看不出 catalog、WAL 与本地存储之间的职责边界和依赖。图面还会让人误以为 lakehouse 同步才是系统主体。

**最小修正方向**：让图上已声明的核心职责及其关键关系在结构上可见，并让可选插件的细节退到与其地位相称的层级。
- `Core Engine` 作为单个部署单元可以成立，不必拆成多个容器，用它的子视图表达内部组件即可。
- 只需整理描述中已有的职责，不需要新增日志、监控、缓存或认证等元素。

### F2. 委托的是查询，插件下游却只有写入
`[verdict: non-blocking]`  
`Owner: ssot-c4 / analyticsLayer`

**图面证据**：`Core Engine → Lakehouse Sync Plugin` 标为 “Delegates optional lakehouse queries”，但插件的两条出边是 “Commits snapshot metadata” 和 “Writes Parquet data files”。`index` 也只称它为 export plugin。

**影响**：无法判断插件是否支持读取 lakehouse 数据，还是只负责导出。

**最小修正方向**：如果只做导出，改正委托关系的标签；如果确实支持查询，让现有关系的标签体现读取。

### F3. `Export Scheduler` 声明的遥测推送没有对应关系
`[verdict: non-blocking]`  
`Owner: ssot-c4 / analyticsLayer`

**图面证据**：描述为 “Periodically pushes plugin telemetry and refreshes remote manifests”，但唯一的出边是 “Triggers periodic manifest refresh”，没有显示遥测推送的去向。

**影响**：描述与关系不一致，其中一项职责无法从图上核实。

**最小修正方向**：如果遥测不属于本切片，从描述中删去；如果属于，标明它已有的接收方。不要为此新增通用监控组件。

## 已检查且不构成 finding 的项
- **入口一致**：两张图中 `Data Analyst` 的 “Runs SQL queries” 方向和含义一致，并在下层落到 `Core Engine`。
- **图例一致**：角色、容器、数据存储、边界和调用箭头都与图例相符。
- **存储位于系统边界内**：`External` 和 `Remote` 字样本身不足以证明归属错误，因此不判缺陷。
- **标题截断**：`Lakehouse Metadata Cat…` 是显示截断，不影响结构判断。
- **业务规则标记**：只能确认标记存在，规则内容不在本次授权材料内，未作评价。

## Zero-Findings Verification List
不适用，本次存在 findings。

## Gate
`analyticsLayer` 需先解决 F1，再重新渲染并复审。F2 和 F3 不阻断，可一并处理。没有需要 `user` 裁决的事项，也没有发现 tooling-bug。