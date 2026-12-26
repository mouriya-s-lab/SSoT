结论：本切片**不能放行**。有 4 条 `blocker`、1 条 `non-blocking`、1 条 `tooling-bug`，最主要的问题是 `Core Engine` 没有展开，可选插件反而占了画面主体。

### 发现列表

- **[verdict: blocker]** `主次倒置 / unexpanded monolith black-box`（`VSTR-2`、`C4-1`）
  - **位置**：`analyticsLayer`，框 `Core Engine` 与整个 `Analytics Platform` 边界
  - **事实与理由**：
    - `Core Engine` 是单个 `C++ Monolith` 框，塞进了 SQL parsing、query planning、MVCC transactions、catalog、WAL recovery 和 local storage，且没有子视图。
    - 边界内其余 4 个框都服务于可选的 lakehouse 插件。
    - 插件侧的两个存储画成了 `store`，而主体数据库的本地持久数据（主体的 `source-of-truth store`）没有任何框。
    - “业务规则”标记只出现在 `Lakehouse Sync Plugin` 和 `Lakehouse Metadata Catalog` 上，核心一侧没有。
    - 读者看不出事务、恢复和持久化这些核心支点的边界。
  - **修改方向**：
    - 为 `Core Engine` 建 `component` 层，分清核心支点与外围；外围合并为少数粗粒度框，不按目录或函数步骤切分。
    - 把本地持久数据画成 `store`。
  - **归属**：`ssot-write-level` / `analyticsLayer`（及 `Core Engine` 的下层视图）

- **[verdict: blocker]** `层级与元素种类`（`C4-1`）
  - **位置**：`analyticsLayer`，框 `Lakehouse Sync Plugin`（`容器 · Extension`）
  - **事实与理由**：系统描述为 `In-process analytical database`，该框又是 `Optional extension`。进程内扩展不能独立运行，系统缺了它也能工作，两项都不符合 `container` 的定义。画成与 `Core Engine` 平级的容器，会让人误以为它是独立运行单元。它应作为宿主容器内的外围 `component`。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `箭头与外部边界`
  - **位置**：`analyticsLayer`，框 `Export Scheduler`
  - **事实与理由**：框内写着 `Periodically pushes plugin telemetry`，但它唯一的出箭头是 `Triggers periodic manifest refresh`。`index` 和本层都看不出 telemetry 推给谁。
  - **修改方向**：如果接收方是外部系统，在 `index` 和本层补上该外部系统与箭头；如果没有这个行为，从描述中删掉。这条只针对图上已经声明的行为，不是要求新增监控设施。
  - **归属**：`ssot-write-level` / `analyticsLayer`（有外部接收方时连同 `index`）

- **[verdict: blocker]** `本层关系须在本层声明`（`C4-3`）
  - **位置**：`index`，箭头 `Runs SQL queries`
  - **事实与理由**：该箭头是虚线并带“下层”标记，按图例属于“异步或下层细化调用”。`analyticsLayer` 中的同名箭头是实线。据此判断，系统层没有声明自己的关系，只是由下层上推得到；读者还可能把它误读为异步调用。
  - **归属**：`ssot-write-level` / `index`

- **[verdict: non-blocking]** `图能独立读懂`
  - **位置**：`index`，标题栏与框 `Data Analyst`
  - **事实与理由**：标题是泛化的 `Landscape view`，没有说明图种和对象。`Data Analyst` 框缺一句职责描述，目前只能靠箭头理解。
  - **归属**：`ssot-write-level` / `index`

- **[verdict: tooling-bug]** `visual occlusion`（`VSTR-3`）
  - **位置**：`analyticsLayer.png` 左下角圆柱框的标题
  - **事实与理由**：标题被截断成 `Lakehouse Metadata Cat…`，图上读不到完整名称。本次按只读要求没有运行任何渲染命令。
  - **归属**：`用户`

已看视图：`index`、`analyticsLayer`。材料中没有部署视图，因此部署项未评。本次只依据这两张渲染图和 skill 手册评审，没有读取设计源文件、需求或诊断，也没有改动任何文件。