### 发现列表

- **[verdict: blocker]** `主次倒置 / unexpanded monolith black-box（VSTR-2、C4-1、C4-7）`
  - **位置**：`analyticsLayer`，框 `Core Engine`
  - **事实与理由**：
    - `Core Engine` 标为 `C++ Monolith`。一个框里塞了 SQL parsing、query planning、MVCC transactions、catalog、WAL recovery 和 local storage，且没有子视图入口。
    - 图上其余四个框（`Export Scheduler`、`Lakehouse Sync Plugin`、两个 store）都服务于可选的导出插件。
    - 主体核心被压成一个黑盒，外挂及其存储反而占据了画面。
    - 本地持久数据（local storage、WAL）是主体的 `source-of-truth store`，图上没有画成 `store`。图上仅有的两个 `store` 都属于可选插件。
    - 「业务规则」标记也只出现在插件侧的框上。
  - **归属**：`ssot-write-level` / `analyticsLayer`（含 `Core Engine` 的下一层视图）

- **[verdict: blocker]** `框的种类与层级相符（C4-1 的 container 与 component 判定）`
  - **位置**：`analyticsLayer`，框 `Lakehouse Sync Plugin`（`容器 · Extension`）
  - **事实与理由**：
    - 系统描述为 `In-process analytical database`，该框描述为 `Optional extension`。
    - 按图上文字，它是载入引擎进程内的扩展，不能单独运行，系统缺它也能工作。这不满足 `container` 的定义。
    - 它与 `Core Engine` 画成并列的独立运行单元，读者会误以为二者是两个进程。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: blocker]** `关系须在本层声明，不靠下层上推（C4-3）`
  - **位置**：`index`，箭头 `Runs SQL queries`（`Data Analyst` → `Analytics Platform`）
  - **事实与理由**：这条箭头是虚线，并带「下层」字样。图例把它解释为「异步或下层细化调用」。分析师运行 SQL 在本层看不出是异步调用，所以图上表现的是顶层关系由容器层关系上推而来，顶层没有用本层措辞声明。
  - **归属**：`ssot-write-level` / `index`

- **[verdict: blocker]** `图能独立读懂：职责与箭头对得上`
  - **位置**：`analyticsLayer`，框 `Export Scheduler`
  - **事实与理由**：
    - 描述称它 `pushes plugin telemetry`，但图上没有任何接收 telemetry 的框，也没有对应箭头。它唯一的出边是 `Triggers periodic manifest refresh`。
    - 读者无法知道 telemetry 推给谁、是否跨出系统边界。
    - 它是否为独立运行单元也存疑：它标为 `Background Worker`，却只服务于进程内的可选插件。
  - **归属**：`ssot-write-level` / `analyticsLayer`

- **[verdict: tooling-bug]** `visual occlusion：框标题被截断`
  - **位置**：`analyticsLayer`，左下 `store` 框（图片 `renders-only/analyticsLayer.png`）
  - **事实与理由**：标题显示为 `Lakehouse Metadata Cat…`，全名在图上读不出。本次未运行任何命令，依据仅为渲染图。
  - **归属**：`用户`

本次只依据 `index.png` 与 `analyticsLayer.png` 两张渲染图判断。除手册和这两张图外，没有读取设计源文件、需求或诊断，也没有改动任何文件。