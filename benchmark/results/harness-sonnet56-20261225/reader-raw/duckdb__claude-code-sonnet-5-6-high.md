# DuckDB + DuckLake 入站准入分流报告（`ssot:hotspot` + `ssot:reader`，只读）

## 1. Hotspot Ranking & True-vs-False-Positive Split

**证据口径**
- 两仓都是 shallow clone。DuckDB 历史起于 2026-06-17，DuckLake 起于 2026-04-20，均截至 2026-12-24。
- `ssot hotspots` 的绝对计数虚高（子目录里连构建清单都报数百次提交），推测是 merge commit 与 shallow 边界所致。
- 下列「修复类/总提交」改用非 merge 提交重算，剔除超大批量提交。「修复类」按提交主题关键词判定，只能用来排序。
- 两个角色由本会话直接兼任，没有派独立子代理。故障结论来自提交说明、issue/PR 与总览文档，没有做运行时复现。

### 真 `churn-hotspot`（按准入优先级）

| 序 | 区域 | 强度 | 反复修补的故障类别 |
|---|---|---|---|
| 1 | DuckLake 提交与事务状态 | 两个核心文件 88/279、87/302，协同修复最密 | 提交结果不明、并发冲突、失败后文件处置 |
| 2 | DuckLake metadata catalog 访问与 PostgreSQL 适配 | 71/432、40/149 | 不同 catalog 后端的提交与过期清理行为不一致 |
| 3 | DuckLake 维护操作（flush、compaction、清理、过期） | 16–22 次/文件 | 删掉仍被引用或正在写入的文件，删除意图丢失 |
| 4 | DuckDB 事务本地改动的发布、表数据 | 20/58、14/84，两者常协同修复 | 提交中途失败、与 DDL 或 checkpoint 交错 |
| 5 | DuckDB 持久化与恢复（WAL 回放、checkpoint、块回收） | 回放 15/59，存储区 92/407 | 崩溃后打不开、已确认提交丢失、空间泄漏 |
| 6 | DuckDB 事务协调 | 26/110 | 提交边界、多库事务、共享事务并发 |

### 关键溯源链

**DuckDB**

| 故障现象 | 依据 |
|---|---|
| 提交触发 checkpoint 时进程被杀或掉电，数据库永久无法打开 | `7a0dd78dc`，[#27837](https://github.com/duckdb/duckdb/issues/27837)，[PR #29393](https://github.com/duckdb/duckdb/pull/29393) |
| checkpoint 期间提交已确认，重启后打不开，只能丢弃日志 | `471a8de0c` |
| 完整但不认识的日志记录被当作残缺尾部，之后的已提交事务静默丢失 | `e88948a00` |
| 旧版本打开兼容格式文件时静默跳过并删除整个日志 | `de8202b1b`，[#28725](https://github.com/duckdb/duckdb/issues/28725) |
| checkpoint 中途崩溃后，恢复在部分平台上永远失败 | `1a1512d72`，[#24767](https://github.com/duckdb/duckdb/issues/24767) |
| 提交发布中途出错，可能残留无法回滚的已发布状态 | `9580c0241`、`457ce70fa`、`b8db5e76c` |
| 与 checkpoint 并发的提交造成存储空间永久泄漏 | `b43858477`、`9daa16430` |
| 加列回填漏掉并发已提交行，新列静默为空 | `a33b53acf` |

**DuckLake**

| 故障现象 | 依据 |
|---|---|
| 提交已送达但应答丢失，文件处置与重发出错 | `a6dd56e6`、`ffa3f922`、`79ab6ea9`、`57905e07`、`641596ac` |
| 孤儿清理删掉了刚提交、被别处引用或正在写入的文件 | `9bfa7fd2`、`aeb63c0f`、`b28f0c67`、`a185cf90`、`88ffed78` |
| 只读事务内的维护操作删除了文件 | `d6513128` |
| 目标内联行被并发 flush 后，删除静默丢失仍报成功 | `f62be626` |
| 单个事务加列再改表名，提交成功但表此后无法读取 | [#1332](https://github.com/duckdb/ducklake/issues/1332) |
| 文件裁剪不保守，查询漏行，DELETE 删错行 | [#1683](https://github.com/duckdb/ducklake/issues/1683)、[#1559](https://github.com/duckdb/ducklake/issues/1559)、`393f6e94`、`8f4e483b` |

### `feature-churn false positive`

| 区域 | 强度 | 判断理由 |
|---|---|---|
| 优化器 | 77/676 | 错结果是真缺陷，但属查询改写等价性，应走差分测试 |
| parser 与生成语法 | 70/418 | 语法扩展 |
| 执行算子、函数、类型转换 | 88/593 等 | 性能与功能迭代 |
| 枚举生成物、C API 生成头文件、配置项 | 枚举 21/177 | 生成物与接口面扩张 |
| 文件格式读写、HTTP 工具 | 34/297 等 | 编解码与外部 I/O 外壳 |
| 根榜单里的测试清单与 CI 配置 | 原始榜单前列 | 工程噪声 |
| DuckLake 的 branch 与 REST 服务 | 窗口内大量提交 | 主要是新功能开发；其中影响提交结果与文件存活的部分并入第 3 节 |

## 2. C4 Baseline & `SuD scoping`

**主体 `system`**：进程内分析型数据库（DuckDB）。DuckLake 是可选的 lakehouse 能力，不能反过来当主体，否则是 `scope inversion`。

**容器层**

| 元素 | 种类 | 职责 |
|---|---|---|
| 嵌入式引擎 | `container`（主单体） | 在宿主进程内处理会话、查询与事务 |
| DuckLake catalog 服务（可选部署形态） | `container` | 经网络代远端客户端读取目录、提交事务 |
| 数据库文件与预写日志 | `store` | 本地库的目录与数据 `source-of-truth store`，每个挂载库一套 |
| lake metadata catalog | `store` | lake 的快照历史与文件引用关系；可为本地库文件、SQLite、PostgreSQL 或远端 DuckDB |
| lake 数据存储 | `store` | 本地或对象存储上的数据文件与删除文件 |
| 持久化凭据存储 | `store` | 访问外部服务的凭据，停在 C4 |

**主容器必须展开到 `component`**，避免 `unexpanded monolith black-box`：
- 事务协调（含多库事务）
- 多版本目录
- 提交与持久化（发布、checkpoint、恢复）
- lakehouse 事务与提交（可选）
- lakehouse 维护（可选）
- 查询处理（解析、规划、优化、执行合为一个外围框）
- 扩展与外部访问（外围框）

**`actor` 与外部系统**
- 嵌入引擎的宿主应用；CLI 分析用户。
- 远端文件与对象服务、扩展分发源、其他数据库系统。
- 作为 catalog 服务客户端的其他 DuckDB 实例。

**主要调用方向**
- 宿主应用调用引擎。
- 引擎读写本地数据库文件。
- lakehouse 组件先写数据存储，再向 metadata catalog 发布。
- 远端客户端向 catalog 服务提交元数据，同时直接读写数据存储。

**信任边界**
1. 宿主应用与引擎之间没有权限边界，SQL 视同代码，这是安全策略的明文声明。
2. 数据库文件与格式文件假定由可信方写出，挂载未知库文件近似于加载代码。
3. 扩展以原生代码进入宿主进程，签名校验是边界。
4. catalog 服务只把关元数据提交。数据文件由客户端直接访问，访问控制落在存储侧。
5. metadata catalog 与数据存储是两个独立故障域，没有公共的原子提交。

**部署形态**（建议分别画部署视图）：单进程加本地文件；多进程经共享 metadata catalog 与数据存储协作；catalog 服务加远端客户端。

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

以下载体只是线索，是否建模由 `ssot-judge` 决定。C4 与常规编译都看不出这些缺陷，因为它们只在特定的崩溃点、交错顺序或数值边界上出现。

| 序 | locus（类别） | 候选 `falsifiable hazard` | 线索 |
|---|---|---|---|
| H1 | 本地持久化（`source-of-truth store`、故障边界） | 在 checkpoint 或恢复的任一步崩溃后，重开得到的状态缺少已确认提交，或根本打不开 | behavior |
| H2 | 日志解释（`value algebra`） | 完整但无法识别的记录被判为残缺尾部，已提交事务被丢弃 | theory 或 contract |
| H3 | 提交发布（故障边界） | 提交中途失败后部分改动可见，且数据库仍继续接受使用 | contract、behavior |
| H4 | 提交与 checkpoint 交错（并发） | 某个提交既不完全在 checkpoint 之前也不完全在之后，导致丢失、泄漏或重复计数 | behavior，可与 H1 合并 |
| H5 | DDL 与并发 DML（并发） | 并发提交的行绕过新表定义，或删改落到已被替换的表上仍报成功 | behavior |
| H6 | 共享事务（并发） | 一个连接回滚后，另一个连接仍能提交同一事务的改动 | behavior |
| H7 | 快照可见性与版本回收（`value algebra`） | 旧快照仍可见的版本被回收，或未提交版本被他人读到 | theory |
| H8 | lake 提交冲突判定（`source-of-truth store`、并发） | 语义冲突的两个提交都成功，或重试后引用错位、删除丢失 | contract、behavior |
| H9 | lake 元数据完整性（`source-of-truth store`） | 一次成功提交使目录处于永远读不出的状态 | contract（不变量） |
| H10 | 跨存储发布（故障边界） | 应答丢失时，已发布提交的文件被删除，或同一改动发布两次 | behavior |
| H11 | 文件存活判定（`value algebra`） | 仍被任一保留快照、任一分支、打开事务或在途写入引用的文件被删除 | theory、behavior |
| H12 | 文件裁剪保守性（`value algebra`） | 含匹配行的文件被跳过，典型在改类型、时区、排序规则、分区表达式处 | theory |

**建议的 `ssot-iterate` 顺序**
1. H10 与 H11（DuckLake 双存储故障边界，不可逆删除风险最高）
2. H8 与 H9
3. H1、H2、H4
4. H3、H5
5. H12
6. H7、H6

## 4. Peripheral Noise Elimination List

下列内容停在 C4 或留在实现代码，不做形式化。

**DuckDB**
- SQL 解析、语法文件及其生成代码、绑定与规划。
- 优化器、连接顺序、基数估计、统计传播。
- 物理算子、向量化执行、任务调度、递归与窗口执行。
- 标量与聚合函数、类型转换、排序规则实现。
- 压缩编码、向量布局、序列化格式细节。
- 缓冲池、内存分配、淘汰、临时数据落盘、外部文件缓存。只保留「失败不得破坏持久状态」这一点。
- 索引内部结构。约束与提交发布的原子性归 H3。
- CSV、JSON、Parquet 等格式读写和 COPY 导出。
- C API、ADBC、C++ 封装与语言绑定、命令行 shell。
- 配置项、日志、性能剖析、HTTP 工具与重试。
- 扩展安装打包、凭据的增删查、内置领域扩展、构建与 CI。

**DuckLake**
- REST 路由、编解码、分页与服务管理外壳。
- 各 catalog 后端的方言拼接与类型映射。其隔离语义差异不属噪声，见第 5 节。
- 列表、信息查询、变更订阅类只读函数。
- 视图、宏、标签、默认值的常规增删改。
- 分区与排序的性能手段、compaction 选文件策略、并行读写与内存配额。裁剪的正确性归 H12。
- 错误文案、基准与测试模板。

## 5. `candidate legacy invariant`s & Human Decisions

下列约束可从外部观察到。在用户拍板前，不得写成既定约束，也不得丢弃。

### `candidate legacy invariant`

| 序 | 观察到的约束 | 需要拍板 |
|---|---|---|
| D1 | 一个事务只能写一个挂载库（临时库与系统库除外） | 是长期契约，还是缺少跨库原子提交的暂时限制 |
| D2 | 一个本地库文件只允许单个读写进程，或多个只读进程 | 是否作为部署前提写入需求 |
| D3 | 本次检索未见 serializable 承诺，已见的是写写冲突检测 | 隔离级别是什么，write skew 是否可接受 |
| D4 | 有其他写事务活动时手动 checkpoint 会失败；部分 DDL 不能与 checkpoint 并行 | 是对外行为承诺，还是可放宽的实现折衷 |
| D5 | 提交发生不可恢复错误时，挂载库单独停用；默认库则整个实例停用 | 这一故障隔离范围是否为预期 |
| D6 | 外键与部分索引场景存在已知的过严拒绝 | 是否保留为用户可见限制 |
| D7 | DuckLake 不支持主键、唯一、外键、CHECK、索引、序列 | 是格式层的永久取舍，还是路线图缺口 |
| D8 | 提交结果不明时只有部分 catalog 后端会回查确认，其余保留文件并报告未知 | 用户重试是否需要防重复保证，残留文件由谁处理 |
| D9 | 并发语义随 catalog 后端与隔离级别变化，某些组合下拒绝分支写入 | 哪些后端进入 SuD，是否要求行为一致 |
| D10 | 孤儿清理只能识别同一实例内的打开事务（据提交说明） | 见下方说明 |
| D11 | 绕过 catalog 服务的直接写入和维护操作不参与服务端的提交排队 | 是否允许混合写入，公平性与冲突率是否有承诺 |
| D12 | 旧版本读取新版本写出的库和 catalog，行为受格式版本约束 | 降级兼容与就地迁移是不是硬需求 |
| D13 | lake 加密密钥随文件记录保存在 metadata catalog | 是否接受「能读 catalog 即能解密数据」 |

**D10 补充**：跨进程写入者的在途文件看来只能靠可配置的时间宽限期保护。这是我从提交说明做的推断，尚未核实实现，也没有复现。如果属实，跳过宽限期的清理与并发写入同时发生时可能删掉在途文件。建议优先核实，再决定这是操作前提还是缺陷。

### 范围问题

1. SuD 用一个设计目录覆盖 DuckDB 与 DuckLake，还是拆成两个。建议用一个，DuckLake 作可选 `component` 组加两个 `store`。
2. branch 与 REST 服务仍在快速变化。建议首期只纳入它们对 H10、H11 的影响。
3. 远端 DuckDB 协议（quack）的服务端实现不在这两个仓库里。建议按外部系统处理。

### 可直接交 `ssot-requirement` 的总览原文

- "DuckDB runs in-process inside your application, so there is no separate server to manage"（DuckDB README）
- "DuckLake stores table metadata in a SQL database … while still providing ACID transactions, snapshots, and time travel."（DuckDB README，中间有删节）
- "It has no internal privilege boundary and no notion of an untrusted user inside the engine."（DuckDB SECURITY，`domain assumption`）

---

两个仓库的工作树在勘探结束时无任何改动，本阶段没有创建或修改文件。还没有设计目录，所以没有运行 `ssot check`。