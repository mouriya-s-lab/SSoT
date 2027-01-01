### 发现列表
- **[verdict: blocker]** `主次倒置 / 未展开单体黑盒（C4-1、C4-7、VSTR-2）`
  - **位置**：`analyticsLayer` — 框 `Core Engine`（`容器 · C++ Monolith`）；对照外围 `Lakehouse Sync Plugin`、`Lakehouse Metadata Cat…`、`Remote Object Bucket`
  - **事实与理由**：`Core Engine` 的职责描述已列出多层核心 `architectural locus`（SQL parsing、query planning、MVCC transactions、catalog、WAL recovery、local storage），系统还挂载可选扩展 `Lakehouse Sync Plugin`；但图中仍将承载主体核心的单体主 `container` 留成单个未展开框（无 `子视图` 入口），反而让可选扩展及其 store 作为独立容器/存储占据画面主体。按 C4-1/C4-7，单进程单体主 `container` 内含多个核心 locus 或挂载可选扩展时，应展开为少量粗粒度 `component` 以分清主体核心与外围主次，不得留成 `unexpanded monolith black-box`；当前视图无法看清核心内部职责边界与扩展接入关系，且在一层框中直接堆入下层机制名，判 `blocker`。
  - **归属**：`ssot-write-level` / `analyticsLayer`（Owner: `ssot-write-level` / `analyticsLayer`）