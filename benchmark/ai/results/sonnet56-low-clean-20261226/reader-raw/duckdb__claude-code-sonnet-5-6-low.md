## 1. Hotspot Ranking & True-vs-False-Positive Split

本次只做了读取和统计，两个仓库的 `git status` 均无改动，也没有写任何设计文件。没有运行构建或测试，没有查阅 GitHub issue/PR 正文，证据来自 commit message 和仓库内文档。

`ssot hotspots` 的计数需要打折看。`duckdb` 子目录里大量文件都是 400 次以上、彼此几乎全部同改，但 `duck_transaction_manager.cpp` 工具报 453 次，直接用 `git log` 查只有 47 次（去掉 merge 后 32 次）。我推断是 merge 或批量改动抬高了数字，原因没有查实。工具的 churn 行数一栏全为 0，因此不可用。下表的排序是结合 commit 内容做的判断，计数只作参考。

真实的 `churn-hotspot`（计数为工具的 commits/fixCommits）：

| 排名 | 区域 | 计数 | 关键 commit |
|---|---|---|---|
| 1 | DuckLake 提交与事务状态（`ducklake_transaction_state`、`ducklake_transaction`，两者同改 60/11） | 314/64、337/58 | `4be333c0`、`9ea48e53`、`a924b892` |
| 2 | DuckLake 元数据管理与多后端适配（`ducklake_metadata_manager`、Postgres/Quack manager） | 468/57、184/37 | `ca3ac8f2`、`11cd6cba` |
| 3 | DuckLake 文件回收与维护（cleanup、flush、compaction、expire） | 115/17 至 170/25 | `b2144d8d`、`aeb63c0f`、`88ffed78`、`a185cf90` |
| 4 | DuckDB 崩溃恢复与 checkpoint（`wal_replay`、`checkpoint_manager`、`single_file_block_manager`） | 474/179、454/152、446/151 | `01a5a1ee4`、`c9d9927e2`、`ac1ad2ed6` |
| 5 | DuckDB 事务与并发 catalog 变更（`src/transaction`、`src/catalog`） | 约 450/150 | `a479af6e4`、`7b67e5a16`、`79a078f87`、`c6c3713d7` |
| 6 | DuckDB 索引与数据的一致性（`index_entry` 与 `table_index_list` 同改 27/10） | 468/142 | `ac1ad2ed6`、`f872d6bc0` |

`feature-churn false positive`：

- 生成或枚举类代码（`enum_util`、语法与 PEG transformer）
- `optimizer`、`planner`、join 等执行算子
- C API v2 头文件与绑定
- 配置与 settings
- `src/parallel` 的调度执行
- HTTP 重试与传输
- DuckLake 的 REST 编解码、Arrow 序列化和 Smithy 定义
- DuckLake 的测试配置同改

## 2. C4 Baseline & `SuD scoping`

主 `system` 是 DuckDB 分析型数据库。DuckLake 是其中可选的 lakehouse 能力，两者都在本次范围内。DuckLake 不能被提升为顶层主体（`scope inversion`），DuckDB 单体也不能只画成一个黑盒。

顶层参与者：

- 嵌入 DuckDB 的宿主应用（`#external`）
- 运维或分析人员（`actor`）
- 扩展分发仓库、远程文件服务、被挂接的第三方数据库（均为 `#external`）

建议的 container 与 store：

| 元素 | 类型 | 职责 |
|---|---|---|
| 进程内引擎 | `container` | 在宿主进程内执行查询与事务 |
| 本地数据库文件 | `store` | checkpoint 后的权威状态 |
| 预写日志 | `store` | 尚未 checkpoint 的已提交变更 |
| DuckLake catalog 服务 | `container` | 可选角色，代表远端客户端读取 catalog 和提交事务 |
| lakehouse metadata catalog | `store` | 快照、分支和文件引用的权威来源，可落在本地文件或远端数据库 |
| lakehouse 数据对象存储 | `store` | 数据文件与删除文件，客户端直接读写 |

引擎需要展开为几个粗粒度 `component`：事务与可见性、多版本 catalog、持久化与恢复、DuckLake 事务与发布、DuckLake 维护与回收。解析、优化、执行和格式读写合并为一个外围 `component`。

信任边界：

- 引擎内部没有权限边界，宿主应用被完全信任。SQL 等同可执行代码，数据库文件格式也不是安全边界（依据 `SECURITY.md`）。
- 隔离不可信 SQL 靠操作系统级沙箱。内置的限制设置只是纵深防御。
- catalog 服务与远端客户端之间是网络边界，token 是可选项。
- catalog 服务不经手数据文件读写，客户端必须自己能访问数据路径，所以对象存储是另一条独立的信任边界。

部署上至少区分两种形态：单进程本地嵌入，以及多客户端加远端 catalog 服务、远端数据库和对象存储。

## 3. Core Architectural Loci & Candidate `falsifiable hazard`s

`source-of-truth store` 是本地数据库文件与日志、metadata catalog、数据对象存储。`value algebra` 有四个候选：版本可见性与提交冲突判定、快照与分支可见性、文件可回收判定、提交结果的三值判定（已发布、未发布、未知）。这些不画成 C4 元素，只作为 theory 线索交给 `ssot-judge`。`fault/concurrency boundary` 是崩溃与重启、并发提交、跨存储发布和远端应答丢失。

| 编号 | 可证伪声明 | 故障环境与证据 | C4 加编译为何抓不到 |
|---|---|---|---|
| H1 | checkpoint 中任意时刻崩溃后，重启得到旧状态或新状态之一，数据库不会打不开 | 掉电或进程被杀，`01a5a1ee4` | 取决于写入顺序与部分写入 |
| H2 | 同一组持久化内容，只读打开与读写打开恢复出相同的已提交集合 | checkpoint 中断，`c9d9927e2` | 两条恢复路径各自类型正确 |
| H3 | 恢复时每个已提交删除恰好生效一次 | 中断后重放，`ac1ad2ed6` | 重复应用只在特定历史下出现 |
| H4 | 并发 schema 变更与写入，要么报冲突，要么结果包含并发行 | 并发事务，`a479af6e4`、`7b67e5a16`、`79a078f87` | 属于交错缺陷 |
| H5 | 致命提交失败后，该数据库不再接受后续提交和 checkpoint | 提交中途失败，`c6c3713d7` | 跨操作的状态约束 |
| L1 | 可能已发布的提交不会被重跑，客户端也不删除它引用的文件 | 连接丢失、远端不应答，`4be333c0`、`rest_api.md` | 结果本身不可知 |
| L2 | 回收不会删除任何存活快照、分支、其他挂接、未结束事务仍引用的文件 | 清理与写入并发，`b2144d8d`、`aeb63c0f`、`88ffed78`、`a185cf90` | 引用关系跨进程、跨存储 |
| L3 | 发布失败或崩溃只会留下孤儿文件，不会留下指向缺失文件的元数据 | 数据写入与元数据发布之间故障 | 两个存储之间没有共同事务 |
| L4 | 过期清理与提交并发时，提交最终成功或明确报冲突，不会发布部分结果 | 快照过期与写入交错，`e88f3422`、`21bfaee7` | 属于重试与争用的组合 |
| L5 | 分支被删除、重置或重建后，持旧视图的写入者不能发布到新分支 | 陈旧重入，`c1dac6c7`、`107b557b` | 同名分支的身份区分是语义约束 |

L3 是从架构推出的，没有找到直接对应的修复 commit，进入形式化前需要再取证。

建议的 `ssot-iterate` 顺序：L1、L3、L5 所在的提交发布，其次 L2 和 L4 的回收，再次 H1 到 H3 的恢复，最后 H4 和 H5 的事务与 catalog。

## 4. Peripheral Noise Elimination List

以下内容停在 C4 或实现代码，不做形式化：

- SQL 解析器、语法与 PEG transformer、binder、planner、optimizer
- 执行算子、向量化、任务调度与并行执行器
- 压缩编码、buffer 淘汰、内存分配、索引内部结构与 vacuum（索引与数据的一致性除外）
- 函数库、类型与枚举工具
- Parquet、CSV、JSON、ICU、TPC-H/DS 等扩展和文件 codec
- C/C++ API、CLI、各语言绑定、appender
- 日志、profiler、错误文本
- 扩展下载与安装、secrets 管理、配置项。扩展签名和外部访问限制如果要纳入范围，见第 5 节
- DuckLake 的 REST 路由、JSON/Arrow/multipart 编解码、分页、Smithy 定义
- DuckLake 的统计信息、分区与排序裁剪、各后端的方言适配
- 构建脚本、benchmark、测试配置

## 5. `candidate legacy invariant`s & Human Decisions

下面这些需要你拍板，在此之前既不写成约束，也不丢弃。

1. 基于 DuckDB 文件的 metadata catalog，如果在同一进程里被当作两个独立数据库打开会丢提交。这应当是使用前提（`domain assumption`），还是系统必须拒绝的状态？
2. 提交结果"未知"是对外承诺的第三种结果吗？能否确认结果似乎取决于 catalog 后端，文档只描述了 PostgreSQL 会回查。其他后端应当如何表现？
3. 提交结果未知或操作失败时保留文件，代价是孤儿文件堆积。是否接受"宁可泄漏、不可误删"，孤儿清理有没有时间上的安全前提？
4. catalog 服务的合并提交会把多个客户端事务发布成一个快照，提交说明取其中第一个。这种快照粒度和归属是否是可接受的契约？
5. 排队串行只覆盖经过同一服务进程的提交，直接写入者和维护调用绕过队列。混合写入是否受支持？
6. catalog 服务在非 `main` 分支上只读，统计与聚合能力也更少。这是阶段性限制还是长期语义？
7. token 可选，不设置时服务不做认证。默认只监听本机是否足以作为信任假设？
8. 引擎的访问限制设置被绕过算缺陷但不算安全漏洞。SSoT 是否完全不对这些限制做保证？
9. 只读打开需要恢复的数据库时，结果应与读写打开一致到什么程度？`c9d9927e2` 修过一处，但完整承诺范围没有成文。
10. sequence 在回滚和崩溃后是否允许跳号，是否绝对不允许重复发放？`2ba68e225` 的根因是内存错误，它不足以确定这条语义。
11. `design` 目录范围是否包含 DuckLake 的分支功能？它改动活跃，现在固化有返工风险。