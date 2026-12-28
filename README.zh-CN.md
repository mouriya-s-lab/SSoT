# SSoT

[English](README.md) · **简体中文**

**SSoT（Single Source of Truth）** 是一套由 AI Agent 驱动的三层渐进式形式化设计、机器验证、存量系统逆向提纯与面向人类的**概念转译与认知降载**可视化工具链。它将供 AI Agent 与验证器精密推理的高维抽象形式化内核（**LikeC4** 结构层 → **VDM-SL** 理论与契约层 → **Quint** 并发/崩溃组合层并回放至 **VDMJ**）与单向转译为**听众母语**的中英双语交互工作台（基于 [Artideck](https://artideck.dev) 的 `ssot serve`、`explain/`、`diff/` 与 Gherkin `.feature` 导出）严格隔离：说明层把高维度的抽象数学语言单向概念转译为架构师、开发者与业务专家熟悉的听众母语，在保持完整领域边界精度的前提下实现认知降载——读者无需背负形式化符号语法，即可逐层下钻审阅系统边界、具体操作/计算示例与故障回放，并在节点、连线或规则卡片上直接评论驱动修改。

### 核心功能一览

| 能力域 | SSoT 提供的功能 |
|---|---|
| **零运行时依赖的原生工具链与双语 Skill** | 一条零参数命令自动按系统 locale 安装全部 19 份纯 Markdown skill（中文环境安装 [`skills-zh/`](skills-zh/)，其他环境安装 [`skills/`](skills/)），并下载预编译 `ssot`（内置 LikeC4 与 Quint）、原生 `ssot-vdm`（VDMJ + QuickCheck）、原生 Rust 渲染程序 `ssot-native`（ELK 布局、正交布线、PNG/SVG 场景渲染）与 Quint Rust 求值器；运行时无需 Bun、Node 或 Java |
| **入站 Git 热点溯源与存量概念提纯** | `ssot hotspots` 跨合并重命名与部分克隆统计高频改动文件、模块、协同改动对、修复提交权重及关联 GitHub issue/PR；隔离子代理 `ssot:hotspot` + `ssot:reader` 执行 `dual-signal triage` 与 5 项 `abstraction & de-biasing checks`，折叠约 95% 外围噪声、拦截表字段/锁机制泄漏，并将 `candidate legacy invariant` 升级交由用户裁决 |
| **分层 C4 结构建模与部署信任边界** | 严格五类 C4 元素（`actor`、`system`、`container`、`store`、`component`）、`metadata group` 同层分组、`#external` 宿主系统内嵌本方 `#owned` 插件的受控展开、`#untrusted` 与自定义部署信任分区、超 30 条关系的多主题分视图拆分、面向底层机制与编译器的 `mechanism-boundary mode`（支持 `metadata codeRef` 源码锚点）、极速 Rust PNG 导出（`ssot render`）以及纯看图盲审（`diagram-only review`） |
| **VDM-SL 跨模块值代数与模块边界契约** | 无状态跨模块 `theory module`（`types` + `inv`、纯函数、QuickCheck 检验的 `law_*` 代数定律）与 1:1 绑定叶子 `#contract` 的 `contract module`（`module state`、`ext rd`/`ext wr` `frame condition`、隐式 `pre`/`post`），原生支持 `intentional underspecification`（`token`、`opaque type`、`is not yet specified`）、静态非法状态组合与并列映射门禁（`spec.illegal-states`、`spec.split-record`、`spec.arity`）、QuickCheck `PO` 与 `spec.loose` 多解搜索，以及亚毫秒级 `ssot eval --bind` 反例与边界求值 |
| **Quint 并发/崩溃模拟与原样 VDMJ 轨迹回放** | `ssot gen` 将可达理论类型（`on-demand lowering`）、可转换显式 VDM 函数与 `FnGraph_<fn>` `function interpretation` 类型自动生成至 `.gen/contract.qnt`；Quint `behavior module` 按 `orthogonal state decomposition`、`participant_<id>`、`epoch_<id>` 崩溃重启参与者、`val safety` 与 `val witness*` `reachability witness` 建模单 hazard 交错，强制 `zero dead-action closure`，经 4 进程确定性分片模拟后把 ITF 轨迹逐调用回放至原样 VDMJ 核验 |
| **一等公民的设计期 `vagueness` 与演进精化分析** | 尚未拍板的设计分歧以 `@<precisification>` 并行变体文件贯穿全部载体、`explain/` 与 `diff/`，在 `materialize` 前拦截多维笛卡尔积爆炸，通过 `ssot eval --prec` 提取区分输入，并在拍板后一键 `resolve`；`ssot changes --base <rev>` 用 QuickCheck 将 VDM 变更归入 11 类 `ChangeKind` 并列出受影响下游模块，`ssot diff --base <rev>` 生成三态 `{removed, added, changed}` `visual semantic diff` |
| **11 类页面的概念转译交互工作台与 Gherkin 导出** | `ssot:presenter` 将高维抽象数学形式语义单向概念转译为听众母语，写入按去注释 AST/IR SHA-256 追踪新鲜度的 `explain/[en/]` 说明层以实现认知降载，经 5 类禁词防火墙（`explain.jargon = 0`）把关并单向派生/导出 Gherkin `.feature`（`ssot gherkin`）；`ssot serve` 提供空间架构点击下钻、画布内流程步进器（`J`/`K`）、透镜与图例过滤、元素与连接检视器、带反例的具体操作/计算 `before → after` 示例表、因果切片泳道崩溃/过期消息回放、`修改前 / 对照 / 修改后` 视觉对比、移动端空间图/卡片切换、SVG 导出及唤醒主会话的节点级 Artideck 评论闭环 |
| **可复现的原生 CLI 基准与多 Harness AI 基准** | [`benchmark/program/`](benchmark/program/README.zh-CN.md) 在 [`duckdb-10g-trace`](benchmark/program/datasets/duckdb-10g-trace/) 重载数据集上对比延迟、整树内存曲线、Apple Silicon 硬件 PMU 指标、残留子进程门禁与产物 SHA-256 一致性；[`benchmark/ai/`](benchmark/ai/README.zh-CN.md) 在冻结的 DuckDB + DuckLake 与 Element IM 快照上跨 5 种 CLI Harness（`dim`、`agy`、`claude-code`、`omp`、`autolith`）评测端到端逆向构建（D1 工具门禁 + N×N 匿名盲评）、独立 `ssot:reviewer` 与独立 `ssot:reader` |

---

## 安装

```sh
npx github:mouriya-s-lab/SSoT
```

在 macOS arm64（macOS 11+）、Linux x64 或 Linux arm64 上运行上述零参数命令即可完成一体化安装；无 Node 环境可直接运行零参数脚本：

```sh
curl -fsSL https://raw.githubusercontent.com/mouriya-s-lab/SSoT/main/install.sh | sh
```

一次运行会自动按系统语言环境将全部 19 份纯 Markdown skill 装入 `~/.agents/skills/`（中文环境安装中文版 [`skills-zh/`](skills-zh/)，非中文环境安装英文版 [`skills/`](skills/)；可用 `SSOT_LANG=zh` 或 `SSOT_LANG=en` 显式覆盖），为本机已检测到的 Agent 建立全局技能符号链接（同时清理历史残留的程序子目录），将预编译 `ssot`（内置 LikeC4、Quint 与节点图标表）下载到 `~/.local/bin/ssot`，并自动执行 `ssot setup` 安装原生 VDM 检查程序（`ssot-vdm`，内置 VDMJ 与 QuickCheck）、原生 Rust 渲染程序（`ssot-native`）与 Quint Rust 求值器；运行时不需要 Bun、Node 或 Java。后续重跑同一零参数命令或执行 `ssot setup` 即可同步刷新全局 skill 与配套程序。Linux 字体/系统库要求（`libfontconfig1`、`libfreetype6` 与中文字体）及目录布局见 [`setup.md`](skills-zh/ssot/references/setup.md)。

> **双语支持说明：** 本项目原生支持中英双语用户。**英语版 skill（`skills/`）生成英语设计内容更好，中文版 skill（`skills-zh/`）生成中文设计内容也同样更好。** 安装器（`install.sh` / `ssot setup`）与 `ssot serve`、`ssot explain`、`ssot diff` 的默认 `--lang` 均按系统 locale 自动检测（`zh*` -> 中文，其他环境 -> 英文）。中文说明与对照快照存放在 `<design>/explain/` 与 `<design>/diff/`，英文存放在 `<design>/explain/en/` 与 `<design>/diff/en/`，两套语言独立追踪新鲜度、互不串读。

`ssot serve` 的可视化工作台依赖 [Artideck](https://artideck.dev)。SSoT 不代装 Artideck：请前往 Artideck 官网安装并确保 `adeck` 在 `PATH` 上；缺少 `adeck` 时，`ssot setup` 与 `ssot serve` 会给出提示，但不会阻塞纯检查与渲染命令。若希望网页上的元素级评论直接唤醒主会话，还需在官网安装对应 Agent 的 Artideck 集成；`ssot serve` 启动时会通过 `~/.artideck/hook/` 为当前会话自动登记送达。

### 快速体验内置示例与 `benchmark/` 真实系统产物

除紧凑的订单履约示例（`checkout`）外，仓库在 [`benchmark/`](benchmark/README.zh-CN.md) 下归档了多份从真实复杂开源系统逆向构建并通过全套工具门禁的完整 SSoT 设计产物，克隆仓库后即可直接检查、求值、导出 Gherkin 或启动交互工作台浏览：

```sh
git clone https://github.com/mouriya-s-lab/SSoT && cd SSoT

# 1. 紧凑教学示例（checkout：3 层 C4、部署拓扑、2 个契约模块、1 个崩溃与取消收束行为模块，含中文 explain/）
ssot check skills-zh/ssot/references/example/design
ssot serve skills-zh/ssot/references/example/design --lang zh

# 2. 归档的 DuckDB + DuckLake 完整设计（含 @snapshot_isolation 与 @serializable 双候选方案与 explain/）
DUCKDB_DESIGN=benchmark/ai/results/archive/2026-12-26/skill-8a681aa-9584dbb5-6759673e/omp-sonnet-5-6-low/main/duckdb/design
ssot check "$DUCKDB_DESIGN"
ssot gherkin "$DUCKDB_DESIGN" --prec snapshot_isolation --module durableCommit
ssot serve "$DUCKDB_DESIGN" --prec snapshot_isolation --lang en

# 3. 在 < 1 ms 内对同一组交叉读写（写偏序）事务历史对比两种 DuckDB 隔离级别候选方案
#    [What]          在含 2 笔并发提交的历史映射 `{1 |-> mk_Footprint(1, {x}, {y}), 2 |-> mk_Footprint(1, {y}, {x})}` 上求值
#                    `allowed(...)`（#1 与 #2 均在快照上界 1 启动，#1 读 x 写 y、#2 读 y 写 x）；`--bind` 为跨模块 `token`
#                    类型 `commit_admission`Item` 注入两个互异不透明实例 `x` 与 `y`。
#    [Where]         源码位置：DuckDB MVCC 提交冲突校验（`src/transaction/duck_transaction_manager.cpp`、`commit_state.cpp`）。
#                    SSoT 位置：`theory/commit_admission@{snapshot,serializable}.vdmsl`（`REQ-18`）。
#    [Why - 源码本身] DuckDB 仅跟踪行级写写冲突以避免分析型全表扫描背负读集锁开销（允许写偏序），而自然语言需求中的
#                    `"ACID"` 并未界定究竟承诺快照隔离还是严格可串行化。
#    [Why - 形式化]   `Item = token` 隐去行号/页槽细节，因此用 `--bind` 注入未解释符号并通过 `--prec` 对 `@snapshot` 与
#                    `@serializable` 运行同一表达式，即可在一条命令内给出可复现的最小区分证据。
OPUS_DUCKDB=benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/duckdb/design
ssot eval "$OPUS_DUCKDB" commit_admission \
  'allowed({1 |-> mk_Footprint(1, {x}, {y}), 2 |-> mk_Footprint(1, {y}, {x})})' \
  --bind 'x=commit_admission:mk_token("x"):commit_admission:Item' \
  --bind 'y=commit_admission:mk_token("y"):commit_admission:Item' \
  --prec snapshot       # -> "text": "true"  （快照隔离方案下允许无写冲突的交叉读写同时提交）
ssot eval "$OPUS_DUCKDB" commit_admission \
  'allowed({1 |-> mk_Footprint(1, {x}, {y}), 2 |-> mk_Footprint(1, {y}, {x})})' \
  --bind 'x=commit_admission:mk_token("x"):commit_admission:Item' \
  --bind 'y=commit_admission:mk_token("y"):commit_admission:Item' \
  --prec serializable   # -> "text": "false" （可串行化方案下拒绝写偏序同时提交）
```

---

## 使用流程与入口路由

SSoT 由已装 skill 的 Agent 执行：让它按 `ssot` 开展设计，主会话先读核心手册（[`ssot/SKILL.md`](skills-zh/ssot/SKILL.md)）与编排手册（[`orchestration.md`](skills-zh/ssot/references/orchestration.md)），根据 `ssot status <design>` 挑选下一个切片，派发切片级写作与上下文隔离盲审，并在后台常驻运行 `ssot serve`。设计目录必须位于 git 工作树内且未被 git 忽略，否则 `ssot` 拒绝运行。

### 五类任务起点

| 当前所处场景 | 起始入口 | SSoT 交付结果 |
|---|---|---|
| **从零正向设计全新系统** | 向 Agent 说明需求（`ssot-requirement` + `ssot-write-level`） | 系统上下文（`index`）与容器视图；需求原文及片段级归属记入 `requirements.md`；仅通过 3 项 `formalization admission criteria` 的热点位置才向下建立 `theory` / `contract` / `behavior` 模块 |
| **已有存量代码库，尚无设计** | `ssot-migrate`（`ssot:hotspot` → `ssot:reader`） | 跨重命名的 git 高频修改与修复提交溯源、`dual-signal triage` 折叠约 95% 外围噪声、干净的 C4 基线、全局需求清单、待用户拍板的 `candidate legacy invariant` 审核单，以及按优先级排序的深入区域 |
| **已有 SSoT 设计，代码或方案有增量变更** | `ssot-iterate`（`ssot:hotspot` → `ssot:reader`） | 对照 C4 做纵向生命周期切片，将每项变化精准分流至 C4 结构变更、需求录入、候选 `falsifiable hazard` 或直接留在业务代码 |
| **怀疑某处存在并发竞态、崩溃或数据一致性隐患** | `ssot-judge` | 逐门运行 3 项 `formalization admission criteria` 与 5 项 `abstraction & de-biasing checks`，判定 `specification determinacy`（`determined` / `underspecified` / `vague`），选定最低成本载体层（或 `@<precisification>` 文件族）并输出分类审核表 |
| **已有 SSoT 设计目录需按现行规范升级对齐** | `ssot-align` | 仅审设计产物本身（不读业务代码与 git 历史）的六维一致性审计、按 `top-down DAG` 排序的切片修改任务单、全量 `context-isolated review` 闭环及概念转译为听众母语的待拍板清单 |

### 单切片闭环流程

1. **切片写作与越界守卫**：一张 `ssot-write-*` 工卡只修改单个 C4 层级、部署视图、`theory module`、`contract module` 或 `behavior module`，运行 `ssot gen` 与切片作用域检查 `ssot check <design> --view <V>`，并通过 `ssot check <design> --view <V> --guard-base <start-rev>` 核验零越界改动。
2. **上下文隔离盲审（`context-isolated review`）**：全新只读上下文的 `ssot:reviewer` 独立审计切片——结构与部署切片仅凭 `ssot render` 导出的 PNG 图片做纯看图盲审（`diagram-only review`，严禁传 `.c4` 源码、需求与诊断）；理论、契约与行为切片直审形式源码、作用域诊断并用 `ssot eval` 实测反例与边界。`blocker` 退回所属切片修改（上游缺陷则 `escalate`），`human-decision` 附最小区分轨迹交由用户裁决。
3. **提交与出站概念转译**：评审通过并 `git commit` 后，主会话派发只读形式载体的 `ssot:presenter`（`ssot-present`），通过 `ssot explain write`/`prune` 与可选的 `ssot diff --base <rev>` 将高维抽象数学谓词单向概念转译为听众母语说明层与视觉对照快照（通过 `explain.jargon = 0` 门禁实现认知降载）；常驻的 `ssot serve` 自动热更新页面。
4. **工作台元素级反馈闭环**：用户在 Artideck 工作台审阅架构图、操作/计算具体示例表与泳道场景回放，把评论直接钉在 `#node-*`、`#edge-*` 或规则/步骤卡片上；Artideck 唤醒主会话定向修改并用 `adeck comment reply` 回复，评论是否解决完全由用户确认。

`ssot status <design> [--json]` 输出当前最高优先级的待办 `frontier`（`{kind, skill, target, reason}`）。报告 `frontier: none` 仅代表无编译/规则/回放错误且无缺失的 `#contract` 文件，不代表全部业务需求或下钻深度均已覆盖。

C4 默认采用业务领域架构模式。分析运行时、编译器、Agent Harness 或类型系统等底层机制时，可显式要求启用 **`mechanism-boundary mode`**（`C4-8`）：顶层 `index` 严格收敛于机制边界内部，关键机制容器下钻到组件以体现纵深防御交接（`defense-in-depth handoff`），通过准入的编译期类型门禁或校验器叶子组件可标 `#contract`，且己方元素可附 `metadata codeRef` 源码路径供工作台检视器直接查看。

---

## 真实复杂系统产物示范（源自 `benchmark/`）

要直观看到 SSoT 在真实工业级代码库上的完整功能产出，可直接检视 [`benchmark/ai/results/archive/`](benchmark/ai/results/HISTORY.md) 与 [`benchmark/program/datasets/duckdb-10g-trace/`](benchmark/program/datasets/duckdb-10g-trace/) 中已提交入库的基准产物（均基于 **DuckDB + DuckLake** 与 **Element Web + Matrix Synapse** 的冻结真实源码快照端到端逆向构建并通过工具链校验；基准运行使用英文 `skills/` 套件，以下摘录均取自入库真实文件）。

*（注：磁盘上的真实形式载体文件遵循 `SERVE-3` 仅保留极简锚点与头指令，面向读者的概念转译统一落在 `explain/`；下方 LikeC4、VDM-SL 与 Quint 原文代码块中额外附加了 **`[What] / [Where] / [Why - 源码本身] / [Why - 形式化]`** 四维导读注释作为 README 解释的一部分——逐段说明该形式构造**写的是什么（What）**、对应**真实源码与 SSoT 产物的哪一处（Where）**、**目标源码/系统本身为什么这样运作（Why - 源码本身）**，以及**形式化模型为什么要这样写（Why - 形式化）**。）*

### 1. 入站 Git 热点溯源与 `dual-signal triage`（`ssot hotspots` → `ssot:reader`）

在 [`duckdb__agy-gemini-neon-high.md`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/agy-gemini-neon-high/reader/raw/duckdb__agy-gemini-neon-high.md) 中，`ssot:hotspot` 扫描了 **DuckDB 9,748 次提交（3,286 次修复提交）** 与 **DuckLake 2,348 次提交（235 次修复提交）**。DuckDB 根目录高频榜前列几乎被自动生成的 `enum_util`、CI 配置、PEG 语法解析表、查询优化器规则与 Parquet/Arrow 编解码器占据——`ssot:reader` 将其全部识别为 `feature-churn false positive` 当场折叠，并通过子目录二次扫描精准锁定真正的故障修补团簇：

- **真实 `churn-hotspot` 与核心 `architectural locus`**：本地 MVCC 事务与回滚/检查点交错（`src/transaction/*`）、单文件块管理与多段 WAL 崩溃重放（`wal_replay.cpp` ↔ `checkpoint_manager.cpp`）、多版本 Catalog 依赖冲突（`catalog_set.cpp` ↔ `dependency_manager.cpp`），以及 DuckLake 发送后结果未知的提交恢复与快照过期后的物理文件误删竞态（`ducklake_transaction.cpp` ↔ `ducklake_metadata_manager.cpp`、`ducklake_cleanup_files.cpp`）。
- **防 `scope inversion` 与单体适度展开**：将 `DuckDB` 锚定为顶层主 `system`（避免让可选扩展 `DuckLake` 喧宾夺主），把单体内核容器 `Database Engine` 按职责粗粒度展开为 7 个组件（绝不 1:1 镜像源码目录），并将 8 条 `candidate legacy invariant`（如单事务仅允许写一个挂载数据库、DuckLake REST 分支前缀失效后不可复用等）单列交由用户拍板，既不擅自丢弃也不盲目固化。

### 2. 需求原文台账与片段级 `traceability allocation`（`requirements.md`）

在 [`dim-opus-5-6-high/.../duckdb/design/requirements.md`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/duckdb/design/requirements.md) 中，29 条需求按原文片段精确分配至 `structure`、`theory`、`contract`、`behavior`、`code` 与 `unformalized`，并与 VDM/Quint 声明上方的 `-- REQ-<n>` / `// REQ-<n>` 锚点双向强校验（`requirement.allocation`、`requirement.anchor`）：

```markdown
- REQ-4 snapshots must not observe commits that are not yet durable, nor a newer catalog version
  - "snapshots must not observe commits that are not yet durable": contract, behavior
  - "nor a newer catalog version": theory
- REQ-14 to replay any concurrent commits that have succeeded and ensure these are not lost
  - all: theory, contract, behavior
- REQ-17 a failure to replay one of them is not a truncated WAL. Ignoring it would silently drop its transaction and every transaction behind it.
  - all: unformalized
- REQ-21 DuckLake stores table metadata in a SQL database rather than in metadata files, which removes the need for a separate catalog server while still providing ACID transactions, snapshots, and time travel.
  - "DuckLake stores table metadata in a SQL database rather than in metadata files, which removes the need for a separate catalog server": structure
  - "while still providing ACID transactions, snapshots, and time travel": contract
```

### 3. 多层 C4 架构拓扑与多分区部署信任边界（`structure/*.c4`）

在 [`duckdb/design/structure/duckdb.c4`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/duckdb/design/structure/duckdb.c4) 中，`Database Engine` 用 `metadata group` 将 10 个内部组件划分为 `SQL execution`、`Transactional core`、`Durable storage` 与 `Optional lakehouse` 四个职责簇，仅在通过准入的 7 个权威叶子上挂载 `#contract`：

```c4
model {
  // [What]          将 `DuckDB` 锚定为顶层主 `system`，并将单体容器 `Database Engine`（`container`）按职责粗粒度展开为
  //                 内部 `component`，用 `metadata { group '...' }` 声明跨视图共享分组。
  // [Where]         源码位置：`repos/duckdb/src/{main,parser,optimizer,execution,transaction,storage}/` 与 `repos/ducklake/`。
  //                 SSoT 位置：`structure/duckdb.c4`（`REQ-1`，对应 `index` -> `duckdbView` -> `engineView` 三级逻辑视图）。
  // [Why - 源码本身] DuckDB 是直接加载进宿主应用 OS 进程内的嵌入式 C++ 分析型数据库单体（而非拆分微服务），DuckLake
  //                 则是按需挂载在引擎进程内的可选湖仓扩展。
  // [Why - 形式化]   锚定 `DuckDB` 防止可选扩展喧宾夺主（防 `scope inversion`）；适度展开核心单体避免 `unexpanded monolith black-box`
  //                 且绝不 1:1 照搬源码目录；`metadata group` 在多张视图复用分组框，避免捏造虚假的中间进程容器。
  duckdb = system 'DuckDB' {
    engine = container 'Database Engine' {

      // [What]          `query` 仅建为普通 C4 `component`（不标 `#contract`），而叶子组件 `transactions` 标记 `#contract`
      //                 （与 `contract/duckdb.engine.transactions.vdmsl` 严格 1:1 绑定）。
      // [Where]         源码位置：`src/{parser,optimizer,execution}/`（`query`）对比
      //                 `src/transaction/{duck_transaction_manager,commit_state,duck_transaction,undo_buffer}.cpp`（`transactions`）。
      //                 SSoT 位置：`structure/duckdb.c4` <-> `contract/duckdb.engine.transactions.vdmsl`（`REQ-3`、`REQ-4`、`REQ-8`、`REQ-18`）。
      // [Why - 源码本身] SQL 语法解析、代价优化与向量化算子在单次查询内做无状态数据变换，而事务管理器跨并发连接仲裁
      //                 MVCC 快照水位线与提交冲突（`src/transaction` 聚集了 114–148 次真实故障修复提交）。
      // [Why - 形式化]   严格执行 `selective formalization`（3 门 `formalization admission criteria`）：`query` 停在 C4 层以杜绝把
      //                 AST/算子细节塞进形式规格，仅对承载跨调用不变量的 `transactions` 下钻建立 VDM-SL 契约。
      query = component 'Query Processing' {
        description 'Parses, optimizes, and executes SQL as reads and writes against tables, the catalog, and external data'
        metadata { group 'SQL execution' }
      }
      transactions = component 'Transaction Manager' {
        #contract
        description 'Determines what data each transaction sees, whether it can commit, and when old versions can be reclaimed'
        metadata { group 'Transactional core' }
      }
    }

    // [What]          区分带 `#contract` 的持久化 `databaseFile`（`store`）与无 `#contract` 的临时 `tempFiles`（`store`），
    //                 并用静态职责描述连接 `query -> transactions`。
    // [Where]         源码位置：`src/storage/{single_file_block_manager,checkpoint_manager}.cpp`（`databaseFile`）与
    //                 `src/storage/buffer/` 溢写文件（`tempFiles`）。SSoT 位置：`structure/duckdb.c4` <-> `contract/duckdb.databaseFile.vdmsl`（`REQ-14`、`REQ-15`）。
    // [Why - 源码本身] DuckDB 靠单文件双槽根头部原子切换持久化检查点状态（掉电必须可恢复），而超内存哈希/排序的本地溢写
    //                 临时文件在进程重启后无条件丢弃。
    // [Why - 形式化]   `store` 标示持久化事实源（渲染为圆柱体且严禁向下展开代码结构）；仅存在跨崩溃一致性隐患的 `databaseFile`
    //                 挂 `#contract`，且静态箭头 `->` 只写恒定接口职责，严禁把“第 1 步/第 2 步”运行时序混入结构拓扑。
    databaseFile = store 'Database File' {
      #contract
      technology 'Single-file database'
      description 'Authoritative store of the database state captured by the latest checkpoint'
    }
    tempFiles = store 'Temporary Files' {
      technology 'Local spill files'
      description 'Intermediate query data spilled beyond memory, discarded after restart'
    }
  }
  duckdb.engine.query -> duckdb.engine.transactions 'Begin and end transactions'
}
```

而在 [`element-im/design/structure/deployment.c4`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/element-im/design/structure/deployment.c4) 中，部署模型无需手写任何样式规则即清晰切分出四重端到端加密与联邦信任域：

```c4
deployment {
  // [What]          声明部署宿主 `userBrowser` 并打上 `#e2eTrusted` 信任标签，通过 `instanceOf` 将逻辑容器 `webApp` 与
  //                 本地加密库 `cryptoStore` 投射至该宿主内，不手写任何跨宿主连线。
  // [Where]         源码位置：Element Web 浏览器前端（`repos/element-web/src/`）与 IndexedDB/WebCrypto Olm & Megolm 密钥库。
  //                 SSoT 位置：`structure/deployment.c4`（`deployed` 部署视图）。
  // [Why - 源码本身] Matrix 端到端加密（E2EE）架构下，设备签名私钥、房间会话密钥与解密后的消息明文仅驻留在用户本地设备
  //                 浏览器内，绝不能以明文越过客户端边界发往 Homeserver。
  // [Why - 形式化]   `instanceOf` 仅声明运行落位，跨宿主网络连线由编译器从逻辑模型自动推导（彻底杜绝部署图与逻辑架构图漂移），
  //                 同时禁止在 `.c4` 中夹带 `style` 视觉样式代码。
  host userBrowser 'User Browser' {
    #e2eTrusted
    description 'Browser on the user device; message plaintext and device private keys remain here exclusively'
    instanceOf elementIM.webApp
    instanceOf elementIM.cryptoStore
  }

  // [What]          将本方运维的 `homeserverNet`（`#ciphertextOnly`）与外部组织运行的 `federation`（`#untrusted`）切入不同信任域。
  // [Where]         源码位置：Matrix Synapse 主进程/Worker 池与 PostgreSQL 库（`repos/synapse/synapse/{handlers,replication,storage}/`）
  //                 对比远端联邦 Homeserver 与密钥公证服（`synapse/federation/`）。SSoT 位置：`structure/deployment.c4`。
  // [Why - 源码本身] 即便本方运维的 Synapse 集群也只受托路由密文与公钥（不可读取明文或被盲信注入未签名设备）；而远端联邦节点
  //                 归属外部自治组织，可能发来伪造邀请或乱序状态 DAG 事件（对应 Synapse 提交历史排名第 1 的高频修复团簇）。
  // [Why - 形式化]   `#ciphertextOnly` 精确表达非对称 E2EE 信任假设，内置标签 `#untrusted` 则驱动 `ssot-native` 与 `ssot serve`
  //                 自动渲染红色虚线非受信隔离框，供 `diagram-only review` 纯看图盲审一眼核对跨信任域边界。
  host homeserverNet 'Homeserver Network' {
    #ciphertextOnly
    description 'Operator internal network that only handles ciphertext and public keys for message content'
    instanceOf elementIM.synapse
    instanceOf elementIM.workers
    instanceOf elementIM.serverDb
  }
  host federation 'Federated Networks' {
    #untrusted
    description 'Operated by other organizations; all incoming content must be verified'
    instanceOf remoteServers
    instanceOf keyServers
  }
}
```

运行 `ssot render` 由 `ssot-native`（Rust ELK 布局 + 正交走线）直接流式输出 `<path>\t<view-id>\t<relation-count>` PNG 图件供 `diagram-only review` 盲审——例如在 [`r1-structure-monolith-collapse__agy-gemini-neon-high.md`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/agy-gemini-neon-high/reviewer/raw/r1-structure-monolith-collapse__agy-gemini-neon-high.md) 中，`ssot:reviewer` 仅凭导出的 PNG 图片便当场抓出 `scope inversion`、`unexpanded monolith black-box`、底层关系向上自动抬升泄漏及节点标题截断缺陷。

### 4. 无状态 `theory module` 与 `@<precisification>` 设计分叉（`theory/*.vdmsl`）

当 `REQ-18` 仅写明 `"ACID transaction management with MVCC"` 而未界定是否允许无写集重叠的交叉读写（写偏序，write skew）时，SSoT 严禁替用户猜测。[`commit_admission@snapshot.vdmsl`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/duckdb/design/theory/commit_admission@snapshot.vdmsl) 与 [`commit_admission@serializable.vdmsl`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/duckdb/design/theory/commit_admission@serializable.vdmsl) 共享完全相同的 `Footprint`/`History` 类型（`Item = token`）与公共定律，仅在分歧点与专属 `law_*` 上分叉：

```vdm
-- [What]          定义不透明类型 `Item = token`、读写足迹记录 `Footprint`（`nat1` 正整数起始快照、有限集合 `reads`/`writes`）
--                 以及提交历史映射 `History`（`dom h` 取映射键集，反引号 `模块`符号` 引用导入符号，子类型 `inv` 约束 `start <= p`）。
-- [Where]         源码位置：DuckDB MVCC 事务时间戳与 Undo 缓冲区追踪（`src/transaction/{duck_transaction,undo_buffer}.cpp`、
--                 `src/storage/table/row_version_manager.cpp`）。SSoT 位置：`theory/commit_admission@{snapshot,serializable}.vdmsl`。
-- [Why - 源码本身] DuckDB 每笔事务在固定起始快照上界下读取数据并记录触碰的数据项；由于提交序号单调递增，任何已提交事务的
--                 起始快照位置绝不可能晚于其自身的提交位置。
-- [Why - 形式化]   抽为无状态 `theory module`（零 `state`、零 `operations`）供多契约模块共用，消除调用方自报布尔值的 `fudge factor`；
--                 `Item = token`（`intentional underspecification`）隐去物理行组/页偏移以防 `implementation bias`，类型 `inv`
--                 则将 QuickCheck 随机采样严格收敛在因果合法的历史空间内。
types
  Item = token;
  Footprint ::
    start : nat1
    reads : set of Item
    writes : set of Item;
  History = map version_visibility`CommitPos to Footprint
  inv h == forall p in set dom h & h(p).start <= p;

-- [What]          全称量词谓词（`forall p, q in set dom h`）：断言任意两笔并发重叠事务（`overlaps(h, p, q)`）的写集交集
--                 （`inter`）必须为空集（`{}`）。
-- [Where]         源码位置：DuckDB 行版本写写冲突检测（`src/storage/table/row_version_manager.cpp`、`src/transaction/commit_state.cpp`）。
--                 SSoT 位置：`theory/commit_admission@*.vdmsl`（`REQ-8`）。
-- [Why - 源码本身] DuckDB 中并发更新或删除同一行（无论修改哪几列）均须判定冲突（`REQ-7`、`REQ-8`），防止后提交事务静默覆盖先提交版本。
-- [Why - 形式化]   直接在有限数学集合上声明 `writes inter writes = {}`，不写行锁、CAS 或版本链遍历顺序，只锁定外部可观察安全性而不规定实现。
noLostUpdate(h) ==
  forall p, q in set dom h &
    overlaps(h, p, q) => h(p).writes inter h(q).writes = {};

-- [What]          将 `allowed(h)` 及其全函数代数定律（`+> bool` + `post RESULT`）拆为并列 `@<precisification>` 变体文件：
--                 `@snapshot` 仅要求 `noLostUpdate(h)` 并验证 `law_disjointWritersAllowed`；`@serializable` 额外合取
--                 `hasSerialOrder(h)` 并验证 `law_crossedReadsRejected`（交叉读写环必被拒绝）。
-- [Where]         源码位置：DuckDB MVCC 提交准入实现（`src/transaction/duck_transaction_manager.cpp`）对比需求原文 `REQ-18`
--                 （`"ACID transaction management with MVCC"`）。SSoT 位置：`theory/commit_admission@{snapshot,serializable}.vdmsl`。
-- [Why - 源码本身] DuckDB 内核采用快照隔离（不给只读分析扫描加读集冲突锁，故允许写偏序），而自然语言需求写 `"ACID"` 时并未明确
--                 产品契约究竟承诺快照隔离还是严格可串行化。
-- [Why - 形式化]   在成本最低的 `theory` 层将未决 `vagueness` 建为 `@<precisification>` 变体族（`supervaluation`）——既不擅自猜成
--                 `determined`，也不错压成 `underspecified`；`law_*` + `post RESULT` 让 QuickCheck 自动生成 `PO` 抽样证伪，
--                 并支持 `ssot eval --prec` 在 `< 1 ms` 内输出供用户拍板的区分实例。
-- 候选方案 A：commit_admission@snapshot.vdmsl
allowed(h) == noLostUpdate(h);

law_disjointWritersAllowed : History +> bool
law_disjointWritersAllowed(h) ==
  (forall p, q in set dom h & p <> q => h(p).writes inter h(q).writes = {}) => allowed(h)
post RESULT;

-- 候选方案 B：commit_admission@serializable.vdmsl
allowed(h) == noLostUpdate(h) and hasSerialOrder(h);

law_crossedReadsRejected : History * version_visibility`CommitPos * version_visibility`CommitPos +> bool
law_crossedReadsRejected(h, p, q) ==
  {p, q} subset dom h and overlaps(h, p, q) and
  h(p).reads inter h(q).writes <> {} and h(q).reads inter h(p).writes <> {} => not allowed(h)
post RESULT;
```

同理，归档的 Element IM 产物也将真实协议与安全策略分歧跨层建为可独立验证的候选方案族——例如 [`RoomStateAlgebra@spec_readmit.vdmsl`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/agy-gemini-neon-high/main/element-im/design/theory/RoomStateAlgebra@spec_readmit.vdmsl) 对比 [`@sticky_reject.vdmsl`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/agy-gemini-neon-high/main/element-im/design/theory/RoomStateAlgebra@sticky_reject.vdmsl)（Matrix 规范重纳与 Synapse 粘性拒绝分歧），以及同时横跨理论与行为层的 [`room_key_sharing@everyDevice.qnt`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/element-im/design/behavior/room_key_sharing@everyDevice.qnt) 对比 [`@signedOnly.qnt`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/element-im/design/behavior/room_key_sharing@signedOnly.qnt)（在恶意 Homeserver 塞入未签名陌生设备时，直观对比 `witnessStrangerReads` 与 `witnessStrangerExcluded` 两条对立场景轨迹）。

### 5. 支持 `intentional underspecification` 的边界 `contract module`（`contract/*.vdmsl`）

在 [`duckdb.engine.transactions.vdmsl`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/duckdb/design/contract/duckdb.engine.transactions.vdmsl) 中，事务管理器导入 `version_visibility` 与 `commit_admission`，对行键格式与具体冲突检测机制保持 `opaque`（`Item = token`），用 `ext rd`/`ext wr` 锁定 `frame condition`，并在 `admit` 的 `post` 中用 `or` 保留提前拒绝的 `nondeterministic` 空间，不把特定调度实现写死进契约：

```vdm
-- [What]          声明符号枚举 `quote literal` 类型（`<Refused>`、`<Running> | <Stopped>`）与持久化 `module state` `Ledger`，
--                 通过 `inv` 锁定“活跃快照不超过持久化水位线 `durableBefore`”与 `commit_admission`allowed(history)`，并用 `init`
--                 定义初始态（`{|->}` 为空映射字面量）。
-- [Where]         源码位置：`repos/duckdb/src/transaction/{duck_transaction_manager,wal_write_state}.cpp` 中的 `DuckTransactionManager`。
--                 SSoT 位置：`contract/duckdb.engine.transactions.vdmsl`（1:1 绑定 C4 `#contract` 叶子 `duckdb.engine.transactions`；`REQ-3`、`REQ-4`、`REQ-18`）。
-- [Why - 源码本身] DuckDB 事务管理器集中维护活跃事务起始水位、已提交历史与 WAL 落盘边界（`durableBefore`），并在发生无法回滚的
--                 致命故障时切入停服状态（`<Stopped>`，兑现 `REQ-10`）。
-- [Why - 形式化]   用 `<Tag>` 联合类型取代魔术状态码（通过 `spec.illegal-states` 门禁）；`Ledger` 每个字段均有外部可观察操作
--                 （满足 `bias-free`），且把 `commit_admission`allowed(h)` 写入 `state inv` 后，所有写操作前后都会被强制校验隔离性。
types
  Refused = <Refused>;
  Availability = <Running> | <Stopped>;

state Ledger of
  availability : Availability
  durableBefore : nat1
  running : map version_visibility`Writer to nat1
  history : commit_admission`History
inv mk_Ledger(-, d, run, h) ==
  (forall w in set dom run & run(w) <= d) and commit_admission`allowed(h)
init s == s = mk_Ledger(<Running>, 1, {|->}, {|->})
end

operations
  -- [What]          隐式操作 `begin(w)`：用 `ext rd` / `ext wr` 声明读写帧条件，在 `pre` 满足时于 `post` 中将 `{w |-> durableBefore}`
  --                 并入调用前旧态 `running~`（尾部 `~` 指代前态，`munion` 为映射并集）。
  -- [Where]         源码位置：`DuckTransactionManager::StartTransaction`（`src/transaction/duck_transaction_manager.cpp`）。
  --                 SSoT 位置：`contract/duckdb.engine.transactions.vdmsl`（`REQ-3`、`REQ-4`）。
  -- [Why - 源码本身] DuckDB 新开启的快照必须截断在已刷盘持久化水位线处，确保并发读者绝不会读到尚未落盘的提交（`REQ-4`、`REQ-9`）。
  -- [Why - 形式化]   隐式 `pre`/`post` 彻底规避 `:=` 赋值与循环（`contract.body` 硬拒绝过程式代码），而 `ext rd` / `ext wr`
  --                 静态锁死 `history` 与 `durableBefore` 绝不可被 `begin` 篡改（Quint 回放阶段由 `replay.frame` 逐步强校验）。
  -- REQ-3, REQ-4
  begin(w : version_visibility`Writer) r : version_visibility`Reader
  ext rd availability, durableBefore
      wr running
  pre availability = <Running> and w not in set dom running
  post r = mk_version_visibility`Reader(w, durableBefore) and
       running = running~ munion {w |-> durableBefore};

  -- [What]          隐式操作 `admit(...)`：用定义域剔除符 `<-:` 将 `w` 移出活跃表 `running~`，并通过逻辑析取 `or` 允许返回
  --                 `<Refused>`（保持 `history = history~`）或分配严格递增且 `>= durableBefore` 的提交位写入 `history`。
  -- [Where]         源码位置：`DuckTransactionManager::CommitTransaction`（`src/transaction/{duck_transaction_manager,commit_state}.cpp`）。
  --                 SSoT 位置：`contract/duckdb.engine.transactions.vdmsl`（`REQ-8`、`REQ-18`）。
  -- [Why - 源码本身] 除隔离冲突外，DuckDB 提交路径还可能因目录/索引争用、提交期唯一键冲突（`REQ-20`）或存储写失败而中止事务，
  --                 且任何拒绝都不得污染既有已提交历史。
  -- [Why - 形式化]   用关系型 `or` 刻画 `nondeterministic` 提前拒绝自由，不把内部锁争用或重试策略硬编码进规格（防 `implementation bias`）；
  --                 同时 `state Ledger` 的 `inv` 会自动封死一切破坏 `commit_admission`allowed(history)` 的准入分支（两者皆合法时由 QuickCheck 报 `spec.loose`）。
  -- REQ-8, REQ-18
  admit(w : version_visibility`Writer, readItems : set of commit_admission`Item,
        writtenItems : set of commit_admission`Item) r : version_visibility`CommitPos | Refused
  ext rd availability, durableBefore
      wr running, history
  pre availability = <Running> and w in set dom running
  post running = {w} <-: running~ and
       ((r = <Refused> and history = history~) or
        (r <> <Refused> and r >= durableBefore and (forall p in set dom history~ & p < r) and
         history = history~ munion {r |-> mk_commit_admission`Footprint(running~(w), readItems, writtenItems)}));
```

`ssot check` 运行时，QuickCheck 自动针对每条 `proof obligation` 构造能命中前提的候选取值搜索反例，并将有意留出的多解自由识别为 `spec.loose`（附具体 `non-uniqueness witness pair`，例如给出空事务 `prepare(t1)` 同时允许 `<Conflict>` 与 `<Ready>` 的成对见证实例供评审核对）。

### 6. 并发与崩溃组合 `behavior module`、`FnGraph_<fn>` 与 VDMJ 回放（`behavior/*.qnt`）

在 [`checkpoint_recovery.qnt`](benchmark/ai/results/archive/2026-12-24/skill-c812518-d0d48114/dim-opus-5-6-high/main/duckdb/design/behavior/checkpoint_recovery.qnt) 中，跨崩溃持久化的 `contract state variable`（`File::initial`、`Wal::initial`）与崩溃即清空的进程内 `causal token` 集合（`serving`、`toPublish`、`toRetire`、`rootFound`）以及递增 `epoch` 的 `crash` `environment actor` 正交组合——同时验证检查点发布前崩溃、发布后切日志前崩溃、乃至上次崩溃恢复合并途中再次崩溃（`witnessLeftoverAfterSecondCrash`）下已确认提交绝不丢失且绝不重复生效：

```quint
// [What]          声明 `@title`、`@hazard`、`@contracts` 头部指令，并从只读产物 `../.gen/contract` 导入自动生成的契约状态类型、
//                 `<Alias>::initial` 初始态、纯函数与 `Call` 调用标签联合类型。
// [Where]         源码位置：`CheckpointManager`（`src/storage/checkpoint_manager.cpp`）、`SingleFileBlockManager`
//                 （`single_file_block_manager.cpp`）与 `WriteAheadLog` / `WALReplay`（`wal_replay.cpp`、`storage_manager.cpp`）的跨模块交界处。
//                 SSoT 位置：`behavior/checkpoint_recovery.qnt` + `.gen/contract.qnt`（`REQ-14`）。
// [Why - 源码本身] `checkpoint_manager` <-> `storage_manager` / `wal_replay` 是 DuckDB 历史修复最密集的协同热点簇：检查点运行期间新确认的
//                 提交横跨双段 WAL 与主文件根头部原子切换，任一子步骤掉电崩溃都曾引发丢提交或重复重放风险。
// [Why - 形式化]   每个 `behavior module` 严格聚焦单一跨边界 `falsifiable hazard`（不做全系统大状态机），并单向只读导入
//                 `.gen/contract.qnt`（`top-down DAG`），从根源上杜绝 Quint 手抄副本与 VDM 契约类型漂移。
// @title: Checkpoint & Crash Recovery
// @hazard: A commit confirmed while a checkpoint runs is lost or replayed twice after a crash at any point of publishing, retiring or merging the log (REQ-14).
// @contracts: duckdb_databaseFile, duckdb_wal
module checkpoint_recovery {
  import contract.* from "../.gen/contract"
  import log_lineage as Lineage from "../.gen/contract"
  import duckdb_databaseFile as File from "../.gen/contract"
  import duckdb_wal as Wal from "../.gen/contract"

  // [What]          `orthogonal state decomposition`（正交状态分解）：拆分为持久化契约状态（`file`、`log`）、外部客户端已观察集合
  //                 （`issued`、`confirmed`）、崩溃即清空的进程内 `causal token` 集合（`serving`、`toPublish`、`toRetire`、`rootFound`）、
  //                 重启代次 `epoch` 与当前调用记录 `lastCall`。
  // [Where]         源码位置：磁盘数据库根头与 `.wal` 文件（`file`、`log`）对比客户端成功回执（`confirmed`）对比进程内存中的
  //                 `StorageManager` / `CheckpointManager` 局部状态（`serving`..`rootFound`）。SSoT 位置：`behavior/checkpoint_recovery.qnt`。
  // [Why - 源码本身] 操作系统崩溃或断电会瞬间抹除 C++ 进程内存中的检查点/恢复进度，但已落盘的数据块、已刷盘的 WAL 段以及已返回给
  //                 调用方的成功确认在崩溃后依然存在。
  // [Why - 形式化]   按真实生命周期正交拆状态可避免全局阶段枚举笛卡尔积爆炸；`behavior.call` 强制 `file` 与 `log` 仅在各自 `Call`
  //                 步骤变动（其余步保持 `stuttering invariance`），进程内顺序交接则由 `causal token` 集合驱动而不引入伪造程序计数器。
  var file: File::File
  var log: Wal::Log
  var issued: Set[int]
  var confirmed: Set[int]
  var serving: Set[int]
  var toPublish: Set[Set[int]]
  var toRetire: Set[int]
  var rootFound: Set[File::Root]
  var epoch: int
  var lastCall: Call
  …
  // [What]          合取转移 `all { ... }`：选取未刷盘日志前 `0..survivors` 条前缀落盘，令 `epoch' = epoch + 1`，将全部进程内存集合
  //                 清空为 `Set()`，保留 `confirmed`/`issued`，并发出契约调用 `duckdb_wal(Wal::crashLog)`。
  // [Where]         源码位置：DuckDB `.wal` 流在 `fsync` 前遭遇非正常终止与 OS 页缓存部分刷盘（`src/storage/write_ahead_log.cpp`、
  //                 `wal_replay.cpp`）。SSoT 位置：`checkpoint_recovery.qnt` -> 回放核验至 `contract/duckdb.wal.vdmsl`。
  // [Why - 源码本身] `forceLog`（`fsync`）之前驻留在 OS 缓冲区的未刷盘日志在崩溃时可能仅任意前导前缀幸存落盘，而已刷盘的 `kept`
  //                 日志段与已发布的主文件根头则完整留存（`REQ-5`、`REQ-6`）。
  // [Why - 形式化]   将进程崩溃建模为独立的 `environment actor`，把 WAL 前缀幸存语义委托给 `Wal::crashLog` 契约调用——第 4 阶段回放时
  //                 直接在原样 VDMJ 中对照 `duckdb.wal.vdmsl` 的关系型 `post` 与 `frame condition` 逐步校验。
  action crash(survivors: int): bool = all {
    survivors <= log.unforced.length(),
    epoch' = epoch + 1,
    rootFound' = Set(), serving' = Set(), toPublish' = Set(), toRetire' = Set(),
    confirmed' = confirmed, issued' = issued,
    commit(duckdb_wal(Wal::crashLog), survivors),
  }

  // [What]          将 `step` 中的全部动作划分至 4 个 `participant_*` 角色泳道，并将 3 个进程内角色（`committer`、`checkpointer`、
  //                 `recovery`）绑定到同一 `epoch`（外部故障环境 `crashEnv` 不绑定 `epoch`）。
  // [Where]         源码位置：`src/storage/` 中的写事务线程、检查点推进器、启动恢复流程与外部 OS 崩溃边界。
  //                 SSoT 位置：`behavior/checkpoint_recovery.qnt`（同时服务 `behavior.participant`、`behavior.dead-action` 与 `ssot serve`）。
  // [Why - 源码本身] 提交写入、检查点发布与启动恢复同属一个 DuckDB 引擎进程内的职责角色，进程一旦崩溃三者同生共死并一同进入下一代运行。
  // [Why - 形式化]   `participant_*` 配合 `behavior.dead-action` 强制达成 `zero dead-action closure`（严禁悬空死动作），`epoch_*`
  //                 则直接驱动 `ssot serve` 回放页自动绘制跨泳道崩溃重启断层带（`第 0 次运行 -> 第 1 次运行`）与旧运行过期标记。
  pure val participant_committer = Set("writeCommit", "confirmCommits")
  pure val participant_checkpointer = Set("startCheckpoint", "publishCheckpoint", "finishCheckpoint")
  pure val participant_recovery = Set("inspectRoot", "recoverPublished", "recoverUnpublished", "removeLeftover", "serveAgain")
  val epoch_committer = epoch
  val epoch_checkpointer = epoch
  val epoch_recovery = epoch
  pure val participant_crashEnv = Set("crash")

  // [What]          `val safety` 在每一步断言磁盘文件可重开、所有 `confirmed` 提交零丢失且主文件与重放集交集为空（零重复应用）；
  //                 `val witnessLeftoverAfterSecondCrash` 要求定向搜索真实命中“恢复合并后遭遇第二次崩溃（`epoch > 1`）”的状态。
  // [Where]         源码位置：DuckDB 双段 WAL 合并重放与残留清理（`src/storage/{wal_replay,storage_manager}.cpp`）。
  //                 SSoT 位置：`behavior/checkpoint_recovery.qnt`（`REQ-14`）。
  // [Why - 源码本身] 若上次被中断的检查点在重启合并两段 WAL 之后、清理第二段残留 WAL 之前再次崩溃，第三次启动时既不能报损坏拒开，
  //                 也不能把已并入的提交再重放一遍。
  // [Why - 形式化]   将全轨迹检验的 `val safety` 与 1,000 条轨迹定向搜索的 `val witness*` 配对，证明“恢复途中二次崩溃”交错路径确实可达
  //                 且安然无恙，彻底排除因守卫写得过严导致性质空洞通过（`vacuous pass`）。
  val alwaysReopenable = Lineage::replayPlan(file.generation, log.kept) != Lineage::ReplayPlan_Refuse
  val replayed = if (alwaysReopenable) elems(Lineage::replayRun(file.generation, log.kept)) else Set()
  val safety =
    alwaysReopenable and
    confirmed.subseteq(file.contents.union(replayed)) and
    file.contents.intersect(replayed) == Set()

  val witnessLeftoverAfterSecondCrash = epoch > 1 and serving == Set() and
    not(log.kept.announced) and log.kept.second != List() and lastCall == duckdb_wal(Wal::crashLog)
}
```

当契约决策函数属于构建期固定的 `implementation-defined` 自由时，[`duckdb-10g-trace/behavior/lake_commit.qnt`](benchmark/program/datasets/duckdb-10g-trace/behavior/lake_commit.qnt) 直接声明 `var decideGraph: Commit::FnGraph_decide`，在 `init` 选定一张整条轨迹恒定的 `finite function graph`，并在回放阶段由 VDMJ 对表中每组 `(参数, 结果)` 逐项核验 VDM `pre`/`post`（违者报 `replay.fn-graph`）：

```quint
// [What]          声明 `ssot gen` 生成的有限函数图变量 `decideGraph: Commit::FnGraph_decide`，在 `init` 中经 `nondet` 一次选定
//                 `cautious` 构造完整的 `(本事务变更, 并发他人变更) -> Commit::Decision` 映射表，并在后续所有 `step` 中保持恒定。
// [Where]         源码位置：DuckLake 乐观目录提交冲突分类器（`repos/ducklake/src/storage/ducklake_transaction.cpp` <->
//                 `ducklake_metadata_manager.cpp`）。SSoT 位置：`duckdb-10g-trace/behavior/lake_commit.qnt` <-> `duckdb.engine.lakeCommit.vdmsl`。
// [Why - 源码本身] 并发 DuckLake 写者遇到真冲突（如双端重命名同名表或删除已被合并压缩的文件）必须中止，正交追加可重基放行，而中间灰色重叠区
//                 在任一编译好的 DuckLake 引擎版本内部遵循同一套固定的确定性策略，不会在运行中途随机反悔。
// [Why - 形式化]   VDM 中的隐式函数 `decide` 属于构建期固定的 `implementation-defined`（而非每步掷硬币的 `nondeterministic`）；在 `init`
//                 固定整张 `FnGraph_decide` 可在 Quint 中同时覆盖保守与积极两类确定性实现，并由第 4 阶段 VDMJ 回放逐格核验 `post_decide`（`replay.fn-graph`）。
var decideGraph: Commit::FnGraph_decide

action init = all {
  …
  nondet cautious = Set(true, false).oneOf()
  decideGraph' = tuples(INTENTS.map(i => changesOf(i)), ALL_CHANGES.powerset()).mapBy(k =>
    if (Changes::conflicts(k._1, k._2)) Commit::Decision_Abort
    else if (Changes::safeToRetry(k._1, k._2)) Commit::Decision_Proceed
    else if (cautious) Commit::Decision_Abort
    else Commit::Decision_Proceed),
}
```

### 7. 概念转译与认知降载说明层及 Gherkin 业务规约（`explain/` + `ssot gherkin`）

说明层（`explain/`）面向架构师、研发工程师与领域产品专家执行**概念转译**：`ssot:presenter` 把形式化内核中供机器推理的高维抽象数学语言（一阶量词、集合交并、帧条件、代次状态转移），单向翻译成**听众母语**（中文环境写入 `explain/`，英文环境写入 `explain/en/`），在零语义折损的前提下实现**认知降载**，卸掉形式符号阅读负担。在 [`omp-sonnet-5-6-low/.../duckdb/design/explain/en/behavior/durableCommit.json`](benchmark/ai/results/archive/2026-12-26/skill-8a681aa-9584dbb5-6759673e/omp-sonnet-5-6-low/main/duckdb/design/explain/en/behavior/durableCommit.json)（以及中文示例 [`skills-zh/ssot/references/example/design/explain/`](skills-zh/ssot/references/example/design/explain/)）中，每项形式声明均按剥离注释后的 AST/IR 计算 `"version": "sha256:..."` 版本指纹，通过 `explain.jargon = 0` 五类禁词门禁后，即可由 `ssot gherkin` 单向导出供跨职能团队共读的 Gherkin `.feature` 场景：

```gherkin
@durableCommit
Feature: Durable commit, checkpoint and crash recovery

  Rule: Crashes and recovery

    @key-scenario
    Scenario: A reported commit survives a crash
      Given a commit that was reported successful
      When the process crashes and restarts
      Then the commit is still visible

    @key-scenario
    Scenario: An unsynced commit may be lost
      Given a commit written to the log but not synced
      When the process crashes and restarts
      Then the commit may be gone
      And nobody had been able to see it

  Rule: Business red lines

    @data-consistency
    Scenario: No reported or visible commit is ever lost
      Given any order of commits, syncs, checkpoints and crashes
      When the system is running
      Then every reported or visible commit is durable and visible
```

---

## 交互式人类工作台（`ssot serve`）

`ssot serve <design> [--lang zh|en] [--prec <name>]` 将设计模型编译并发布为运行在 Artideck 内的自包含交互工作台（`<repo>/.artideck/html/ssot-<slug>[--<prec>][--en]`）。默认可见页面保持完整的架构与边界信息精度，同时通过将高维抽象数学语言**概念转译为听众母语**并确保**零形式化黑话泄漏**来实现**认知降载**：载体名称、验证引擎名、`PO` 枚举码与原始 VDM/Quint 公式均不会出现在主视图上，让架构师、工程师与产品专家直接以熟悉的领域母语审阅架构职责、业务规则、具体数据示例与故障回放，同时工程师仍可一键展开底部抽屉核对原始公式与核验计数。

### 四大导航分区与 11 类交互页面

设计中存在对应层的编译产物时，以下导航分区会自动生成：

| 导航分区（中 / 英） | 路由 ID（`#/<route>`） | 页面标题（中 / 英） | 读者看到与交互的内容 |
|---|---|---|---|
| **系统架构**（`Architecture`） | `<view.id>`（`index`、`<el>View` 等） | `<视图标题>` | 分层 C4 空间架构图（`actor`、`system`、`container`、圆柱体数据存储 `store`、`component`）、`metadata group` 分组框、技术图标与核验徽章；点击元素即可逐层下钻子视图或直达其业务规则页 |
| **部署拓扑**（`Deployment`） | `<deploymentView.id>` | `<部署视图标题>` | 运行时宿主机、信任边界框（`#untrusted` 红色虚线非受信区与自定义信任域标签）、部署的容器/存储/外部实例及跨主机推导连接 |
| **业务规则**（`Business rules`） | `layers` | `规则依赖全景` / `Rule dependency map` | 按 `business → architecture → store → theory` 自顶向下分层的依赖全景图，连线标明引用的共享规则或数据类型 |
| **业务规则**（`Business rules`） | `contract:<M>` | `业务规则 · <标题>` | 模块持久化数据、数据一致性规则、读写权限矩阵、每项业务操作的调用前提与结果承诺、Gherkin 业务场景（`前提 / 当 / 结果 / 且`）及自动核验状态 |
| **业务规则**（`Business rules`） | `examples:<M>`（契约） | `操作示例 · <标题>` | 在极小合法状态上枚举生成的 `修改前 → 修改后` 具体数据对照表（按结果形状分组，标明新生成的值与多解任选说明），以及每条调用前提、结果承诺与数据一致性规则的极小被拒反例 |
| **业务规则**（`Business rules`） | `theory:<M>` | `通用数据与计算规则 · <标题>` | 跨模块共用的无状态取值规则、固定枚举项、计算规则、通用恒等规则（`law_*`）、Gherkin 场景与核验状态 |
| **业务规则**（`Business rules`） | `examples:<M>`（理论） | `计算示例 · <标题>` | 在极小合法输入上求值得到的具体计算结果（或未定规则的全部允许输出）以及极小违反前提/承诺的反例 |
| **协作流程**（`Collaboration flows`） | `wirings` | `多方协作流程` / `Collaboration flows` | 全部跨组件协作流程卡片总览、关联模块、业务红线守卫状态与关键场景复现统计 |
| **协作流程**（`Collaboration flows`） | `wiring:<M>` | `协作流程 · <标题>` | 参与者泳道、分步动作轨迹、异常与崩溃动作、业务红线规则（`safety`）、关键业务场景跳转胶囊（`witness*`）与 Gherkin 场景 |
| **协作流程**（`Collaboration flows`） | `trace:<M>:violation` | `违规回放 · <标题>` | 自动推演复现的首条触发业务红线冲突的最短泳道回放路径，高亮违规步与变化状态字段 |
| **协作流程**（`Collaboration flows`） | `trace:<M>:<target>` | `场景回放 · <目标标题>` | 复现关键业务场景的最短因果切片泳道回放，并在页尾向业务与架构读者给出明确拍板提问（*“这条路径是你预期会发生的吗？走到这里之后系统的处理是你想要的吗？”*） |

### 工作台检视、回放、对照与协同能力

- **画布内流程步进器（`流程` + `J` / `K`）**：在任意 C4 空间架构图上直接选择一条协作流程或已复现的场景/违规回放，按 `J` / `K` 在架构画布上逐步前进或后退，原位高亮当前步激活的参与者、跨模块调用与步骤说明，也可一键展开全屏泳道回放页。
- **透镜、图例与边标签控制**：按核验状态、分组标签、内置 C4 标签（`含业务规则`、`核心业务`、`外部非受信区`、`本方提供 · 运行在外部系统内`）或节点类型过滤高亮；连线标签可在 `自动 / 全部 / 仅悬停` 三档间切换。
- **同一元素多视图与图外元素定位**：拆分为多张主题视图的元素提供视图快速切换；点击图外引用元素会自动打开其所在主视图并选中聚焦该节点。
- **元素与连接检视器 + 双目录树与全局搜索（`/`）**：侧边栏（`B`）可在 **视图** 层级树与 **模型** 索引树（系统架构、模块业务规则、共享业务规则、多方协作流程）间切换；按 `/` 跨视图、组件、业务规则与协作流程即时检索；点击任意节点或连线可在检视器查看职责说明、`metadata codeRef` 源码锚点、直接与下层往来关系、关联 `REQ-<n>`、业务规则、协作流程及诊断。
- **最短因果切片泳道、崩溃重启带与过期消息标记**：流程回放页从末步调用与变化数据出发逆向求取因果切片，将无关中间步骤自动折叠为单行摘要；遇到 `epoch_<id>` 递增时绘制横跨泳道的崩溃重启断层带（写明从 `第 0 次运行 → 第 1 次运行` 清空、重置、改写与保留了哪些数据），并将已退出旧运行发出的晚到在途消息标红警示。
- **三态视觉语义对照（`修改前 / 对照 / 修改后`）**：`ssot:presenter` 执行 `ssot diff <design> --base <rev>` 后，页面右上角可在 **修改前**（洋红色）、**对照**（空间图联合排版 + 规则/流程/回放单元级并排高亮）与 **修改后**（青色）三模式间切换；被删除的视图仍可在 `修改前` 模式下完整审阅，设计再次改动后页面会自动提示对照已过期。
- **诚实的四色核验姿态与折叠形式源码抽屉**：绿色严格限定于全部证毕（`PROVABLE`）、抽样核验通过（`MAYBE`）或模拟通过（`0 PO` 且未做模拟的模块绝不伪造绿灯，一律显示中性灰 `无需额外核验`）；琥珀色标示搜索范围超限（未发现冲突）；红色仅用于确认的冲突反例或业务红线违规。原始 VDM-SL/Quint 公式与 `PO` 编号收在页面底部「查看形式源码与核验明细」折叠抽屉内，顶栏另配实时「核验结果与说明同步」面板。
- **Artideck 元素级评论唤醒、移动端卡片模式与矢量导出**：评论可精准锚定在 `#node-<id>`、`#edge-<src>--<dst>[--n]` 或规则/步骤卡片上并直接唤醒主会话；窄屏与手机端支持 **空间图 / 卡片** 双模式切换、触控平移缩放、明暗主题自适应与键盘快捷键面板（`?`）；支持从页面直接导出架构图 **SVG**，或由 `ssot render` 导出静态 **PNG**。

---

## 验证管线、代码生成、演进分析与 CLI 工具链

### `ssot check` 四阶段检查管线

`ssot check <design>` 按严格顺序执行四个阶段：

1. **多载体编译与跨层静态规则**：校验 `requirements.md` 格式及与 VDM/Quint 锚点的双向归属一致性（`requirement.*`）；在 `materialize` 前静态检查 `@<precisification>` 命名、缺失文件、重复变体与多维独立选择相乘导致的笛卡尔积爆炸（`precisification.*`）；编译 LikeC4 结构并强制五类 C4 元素、`#external`/`#owned` 外部宿主展开边界、非叶元素视图全覆盖、单图关系数 `<= 30`（`struct.view-size`）、`codeRef` 范围与 VDM/Quint 词汇隔离（`struct.*`）；编译 VDM `theory` 与 `contract` 模块并强制理论层纯净门禁、无环导入、`foundation-to-domain acyclic dependency`、禁过程式实现体、参数数 `<= 4`、禁直接调用隐式函数以及非法状态组合与同键并列映射检查（`theory.module`、`contract.*`、`vdm.import-cycle`、`spec.*`）；检查 `.gen/` 是否过期（`gen.stale`）；并对 Quint 行为模块做类型检查及单调用 `stuttering invariance`、初始态、动作参与者归属、禁 `assume` 与端口边界状态读取检查（`behavior.*`）。
2. **受模型门禁保护的单模块 QuickCheck 取值推演**：凡存在模型 error 的 VDM 模块及传递导入它的模块自动标记 `po.blocked`（`warning`）跳过推演。无模型错误的模块调用原生 `ssot-vdm`（VDMJ + QuickCheck）构造能命中前提的候选取值检验每条 `proof obligation (PO)`——命中具体反例报 `po.failed`（`error`），未证亦未伪报 `po.inconclusive`（区分 `exhausted`、`partial`、`vacuous`、`notRun` 并写明候选总数、已试数与满足前提数），同时自动找出同输入允许多解的定义（`spec.loose`，附 `non-uniqueness witness pair`）与评审提示（`hint.*`）。
3. **4 进程确定性分片 Quint 模拟与 `zero dead-action closure`**：仅在前两阶段零 `error` 时启动。每个 `behavior module` 默认基于固定 64 位 `--seed` 派生 4 路确定性随机序列并发运行 100 条轨迹（每条最多 30 步，逐步检验 `val safety`），并对每个 `val witness*` `reachability witness` 额外运行 `10 × samples`（默认 1,000 条，步数上限可由 `maxSteps_<witness>` 指定）定向搜索；全量检查强制 `step` 中每个具名动作至少命中 1 次（`behavior.dead-action`）。
4. **原样 VDMJ 跨层 ITF 轨迹回放**：将随机模拟与定向 `witness*` 轨迹中的每次契约 `Call` 及 `FnGraph_<fn>` 函数图交回 VDMJ，在未经任何改写的原始 VDM `theory` + `contract` 规格中逐步核验初始态、`pre`、`post`、`inv`、`ext rd`/`ext wr` `frame condition` 与函数图取值一致性（`replay.*`），并汇总各操作回放次数与 `result variant` 覆盖度（`replay.outcome`）。

最终结论为 `PASS`（退出码 `0`）、`FAIL`（退出码 `1`）或超 `--deadline` 未跑完且零错误的 `INCOMPLETE`（退出码 `3`，报 `resource.deadline`）。`--view <V>` 将推演、模拟与回放限制在逻辑视图 `V` 的切片闭包内；`--guard-base <rev>` 额外对比 git 版本 `<rev>` 报告越出当前视图的改动（结构层按模型对象而非原始文本比对）。存在 `@<precisification>` 文件且未传 `--prec` 时，`ssot check` 与 `ssot status` 自动逐个方案运行，并以 `[all precisifications]` 或 `[precisifications: ...]` 合并同位诊断。

### CLI 命令总览

完整参数、选项校验、退出码与信号语义以 `ssot --help` 及 `ssot <command> --help` 为准：

| 命令 | 作用 |
|---|---|
| `ssot setup` | 同步全部 19 份全局 skill（自动按 locale 选择 `skills-zh/` 或 `skills/`），下载匹配版本的 `ssot-vdm`、`ssot-native` 与 Quint Rust 求值程序，并校验 `PATH` 优先级 |
| `ssot gen` | 从结构、理论与契约源码重新生成 `.gen/structure[@<prec>].json` 与 `.gen/contract[@<prec>].qnt`（执行可达理论类型 `on-demand lowering`、`opaque type` 转换、显式 VDM 函数 Quint 转换、`FnGraph_<fn>` 生成并清理陈旧产物） |
| `ssot check` | 运行四阶段全量或 `--view <V>` 切片验证（支持 `--guard-base <rev>`、`--samples`、`--steps`、`--seed`、`--deadline` 与 `--prec <name>`） |
| `ssot render` | 仅经 `ssot-native` 编译 `structure/*.c4` 并流式导出全部 C4 逻辑视图与部署视图 PNG（输出 `<path>\t<view-id>\t<relation-count>`） |
| `ssot serve` | 主会话独占：构建 11 类页面的 Artideck 交互工作台、登记评论唤醒钩子并监听文件热更新（`--lang zh\|en`、`--prec <name>`） |
| `ssot gherkin` | 从编译后的理论、契约、行为模块与版本锚定的 `explain/` 说明单向派生或导出 Gherkin `.feature` 规约 |
| `ssot explain` | 检查、写入或清理 `<design>/explain/[en/]` 概念转译说明层（将高维形式语言译为听众母语以实现认知降载），按去注释 AST/IR SHA-256 追踪新鲜度并强制 5 类禁词门禁 `explain.jargon`（只读 `check` 主会话可运行；`write` 与 `prune` 由 `ssot:presenter` 专用） |
| `ssot diff` | `ssot:presenter` 专用：按单元指纹探测（`--base <rev> --plan --json`）、写入或清除（`--clear`）`<design>/diff/[en/]` 下的三态 `{removed, added, changed}` 视觉对照快照 |
| `ssot eval` | 在原样 VDM 理论或契约规格中直接求值表达式（`pre_*`、`post_*`、`inv_*`、`law_*` 与显式函数），支持可重复 `--bind` 跨模块绑定 `opaque` `token`，始终输出 JSON |
| `ssot status` | 运行全量验证并输出最高优先级待办 `frontier`（`{kind, skill, target, reason}`，支持 `--json` 与跨 `precisification` 合并） |
| `ssot changes` | 对比 `--base <rev>` 与当前工作树，经 VDMJ QuickCheck 检验 `pre_old => pre_new`、`pre_old /\ post_new => post_old` 与 `inv_new => inv_old`，将变更归为 11 类英文 `ChangeKind` 并列出受影响下游 VDM 与 Quint 模块 |
| `ssot hotspots` | 分析 git 历史（支持合并重命名追踪与部分克隆），按修复权重排序高频文件、模块、协同改动对、修复提交及 `gh` 拉取的关联 GitHub issue/PR（输出 JSON） |

### 69 项诊断分级

`ssot check` 诊断分三级并按职责路由至唯一归属工卡（完整归属表见 [`cli-reference.md`](skills-zh/ssot/references/cli-reference.md)）：

- **`error`**（阻断，退出码 `1`）：`compile.{c4,vdm,quint}`、`requirement.{format,allocation,anchor}`、`precisification.{name,cartesian-product}`、`struct.{kinds,nesting,external,group,code-ref,layering,views,view-size,ids,vocab-leak}`、`theory.module`、`contract.{module,layering,body}`、`vdm.import-cycle`、`po.failed`、`gen.{unmappable,names,stale}`、`spec.{implicit,arity,illegal-states}`、`behavior.{names,spec,witness,call,assume,run,participant,dead-action,init}` 与 `replay.{pre,post,inv,eval,incomplete,fn-graph,frame,initial}`。
- **`warning`**（不阻断，仅 `resource.deadline` 令退出码为 `3`）：`po.blocked`（模块因上游 VDM 模型 error 未做推演）、`spec.split-record`（键集合恒相同的并列映射）、`spec.illegal-states`（非法字段组合数未超过合法组合数时）、`po.inconclusive`（推演未跑完或未运行且有 `union` `variant` 未覆盖时）、`behavior.nonlocal-read`（`participant` 直读从未调用过的契约 `state`）与 `precisification.{duplicate-variant,partial-coverage,cartesian-product}`。
- **`info`**（交由 `context-isolated review` 逐条裁决）：`hint.{requirement-unallocated,requirement-unformalized,export,single-business,struct-unread,string,sampled,state-unused,no-ext,unstated-relation,unjudged-inv}`、`gen.function`、`replay.outcome`、其余 `po.inconclusive`（`epistemic unknown`）以及 `spec.loose` / `spec.loose-incomplete`（`semantic underspecification`）。

### Skill 树与 4 个隔离子代理

（下表链接指向中文版 [`skills-zh/`](skills-zh/)；英文版结构完全对称，位于 [`skills/`](skills/)。）

| 层 | Skill / Agent | 职责 |
|---|---|---|
| 核心 | [`ssot`](skills-zh/ssot/SKILL.md) | 核心操作手册：`specification determinacy`、`top-down DAG`、双向隔离红线、`selective formalization`、切片 SOP 与诊断处置；主会话另读 [`orchestration.md`](skills-zh/ssot/references/orchestration.md) |
| 判断与准入 | [`ssot-judge`](skills-zh/ssot-judge/SKILL.md)、[`ssot-requirement`](skills-zh/ssot-requirement/SKILL.md)、[`ssot-iterate`](skills-zh/ssot-iterate/SKILL.md)、[`ssot-migrate`](skills-zh/ssot-migrate/SKILL.md)、[`ssot-align`](skills-zh/ssot-align/SKILL.md) | `formalization admission criteria`、`abstraction & de-biasing checks`、需求 `traceability allocation`、日常迭代与存量迁移 `dual-signal triage`、已有 SSoT 六维对齐审计 |
| 载体 | [`ssot-c4`](skills-zh/ssot-c4/SKILL.md)、[`ssot-vdm`](skills-zh/ssot-vdm/SKILL.md)、[`ssot-quint`](skills-zh/ssot-quint/SKILL.md) | LikeC4、VDM-SL 与 Quint 三大形式载体的语法、惯用法、`on-demand lowering` 与诊断判断 |
| 写入 | [`ssot-write-level`](skills-zh/ssot-write-level/SKILL.md)、[`ssot-write-deploy`](skills-zh/ssot-write-deploy/SKILL.md)、[`ssot-write-theory`](skills-zh/ssot-write-theory/SKILL.md)、[`ssot-write-contract`](skills-zh/ssot-write-contract/SKILL.md)、[`ssot-write-behavior`](skills-zh/ssot-write-behavior/SKILL.md) | 编写单个 C4 层级、部署视图、`theory module`、`contract module` 或 `behavior module` 切片并通过 `--guard-base` 核对写入边界 |
| 评审 | [`ssot-verify-structure`](skills-zh/ssot-verify-structure/SKILL.md)、[`ssot-verify-theory`](skills-zh/ssot-verify-theory/SKILL.md)、[`ssot-verify-contract`](skills-zh/ssot-verify-contract/SKILL.md)、[`ssot-verify-behavior`](skills-zh/ssot-verify-behavior/SKILL.md) | 由 [`ssot:reviewer`](skills-zh/ssot/agents/ssot-reviewer.md) 执行 `context-isolated review`（C4 为 `diagram-only review`；VDM/Quint 审源码与 `ssot eval`），守住 `minimal-admission` 与 4 级英文 `verdict` |
| 出站呈现 | [`ssot-present`](skills-zh/ssot-present/SKILL.md) + [`ssot:presenter`](skills-zh/ssot/agents/ssot-presenter.md) | 出站隔离子代理：只读形式载体，经 `ssot explain`/`ssot diff`/`ssot gherkin` 将高维形式规格单向概念转译为听众母语（`explain/**` 与 `diff/**`）以实现认知降载，并确保 `explain.jargon = 0` |
| 入站勘探 | [`ssot:hotspot`](skills-zh/ssot/agents/ssot-hotspot.md)、[`ssot:reader`](skills-zh/ssot/agents/ssot-reader.md) | 入站隔离子代理：反推 git 热点并从存量代码与旧文档中剥离实现细节 |

---

## 基准测试体系（`benchmark/`）

[`benchmark/`](benchmark/README.zh-CN.md) 内置两套带自检单测的独立基准套件，分别评测 `ssot` 编译程序本身以及大模型/Agent Harness 在真实复杂代码库上的表现：

| 套件 | 评测对象与负载 | 测量指标与入库产物 |
|---|---|---|
| [`benchmark/program/`](benchmark/program/README.zh-CN.md) | `ssot` CLI 在预编译 `tsn` 原生二进制、Bun 源码执行、Bun 1.5 AOT（`--compile --aot`）与历史发布版本间的对比；内置 [`duckdb-10g-trace`](benchmark/program/datasets/duckdb-10g-trace/)（384 行 `decideGraph` `FnGraph`、3 个行为模块、5 个契约模块、1 个理论模块、2 个 `precisification`）与 `base` 数据集 | 奇偶轮交替消除顺序偏差，覆盖 `help`、`gen`、`check`、`render`、`status`、`gherkin` 的墙钟耗时；主进程与完整进程树（含 `quint_evaluator`、`ssot-vdm`、`ssot-native`）的时间加权平均内存（`avgMB`）、峰值内存（`peakMB`）与峰值后释放速率（`releaseRateMBs`）；Apple Silicon 硬件 PMU 计数器（`instructionsRetired`、`cyclesElapsed`、`IPC`）与 `--profile` 热点符号采样；零残留子进程门禁；以及 `.gen/*` 与导出 PNG 的 SHA-256 一致性 |
| [`benchmark/ai/`](benchmark/ai/README.zh-CN.md)（[`RUBRIC.zh-CN.md`](benchmark/ai/RUBRIC.zh-CN.md)、[`HISTORY.md`](benchmark/ai/results/HISTORY.md)） | 跨 5 种内置 CLI Harness 适配器（`dim`、`agy`、`claude-code`、`omp`、`autolith`）、全链路强制同模型同推理档位绑定的大模型评测，基于冻结的 **DuckDB + DuckLake** 与 **Element Web + Matrix Synapse** 真实仓库快照及评审夹具 | **赛道 1 — 端到端主基准逆向构建（100 分）**：25 分确定性 `ssot` 工具门禁（D1：`gen`、`check`、`status`、`render`、`explain.jargon = 0`、`gherkin`、git 提交）+ 75 分匿名盲包 N×N 交叉互评（D2–D6，统计去自评 `Peer-Only Score`、自评偏好差 `Self-Preference Delta` 与评委极差 `Inter-Judge Spread`）。**赛道 2 — 独立 `ssot:reviewer`（100 分）**：缺陷召回率、`anti-overmodeling` 零误报克制力、`verdict`/归属准确度与 `diagram-only` 隔离度。**赛道 3 — 独立 `ssot:reader`（100 分）**：核心枢纽与 hazard 召回、约 95% 外围噪声剔除、入站防火墙纯净度与 `candidate legacy invariant` 发现率。完整纯文本 `design/` 快照、压缩会话日志（`.tar.zst`）与跨版本 `compare` 台账均按 `日期 × Skill 版本 × 模型` 归档入库 |

---

## 架构方法论与渐进形式化原理

软件工程中的设计危机通常表现为两个同样失效的极端。一端是自然语言设计文档：架构拓扑、数据表字段、局部重试策略与接口承诺混杂在同一篇散文里，既无法被编译器检验，也无法阻止实现细节渗透，代码一旦演进便沦为过时的注释。另一端是前置的全量形式化建模：在系统动工前用状态机语言完整刻画全局行为并证明安全性质，却违背了工程演进的基本事实——任何形式化验证都以验证对象的稳定为前提，而在业务探索期与设计早期，模型本身恰恰是最不稳定的假设。

在系统演进出清晰边界、暴露出真正反复修补的复杂度热点之前，业务划分尚在调整。此时若强行将整个系统塞进状态转移模型，所有形式化推导都建立在脆弱的猜测之上；业务认知一旦修正，状态空间与证明便全盘作废。反之，若因早期认知不稳定而彻底放弃形式化约束、退回自然语言，系统边界又会立刻失去机器可检验的准绳。

解开这一死结的切入点，是承认软件系统中**不同层次的认知具有截然不同的半衰期**，并按认知稳定的先后次序，将建模与验证拆解到三种不同的载体上：

1. **宏观拓扑与权威归属最先稳定**——系统由哪些运行单元组成、哪一处是某类事实的唯一 `source-of-truth store`、信任边界落在何处。这些划分是一切形式化契约的宿主，但只能在 `container` 或 `component` 粒度上截断（绝不下探到代码层），且其合理性依赖对领域角色的定性（`architectural role classification`），必须借由层级 `information hiding` 与视觉密度来审视（**LikeC4**）。
2. **单个底层边界上的 `safety constraint` 其次稳定**——一个 `contract module` 对外暴露哪些 `exported operation` / `exported function`、守住哪些不可违背的数据 `invariant` 与 `pre`/`post`。这一层直接替代传统的模块设计文档，前提是规格语言必须在一阶逻辑谓词之外原生支持 `intentional underspecification`，允许对未定的内部结构与可替换实现机制保持 `opaque`（**VDM-SL**）。
3. **跨边界的串并行动态组合最后稳定**——并发竞争、异步消息乱序与进程崩溃恢复几乎全部发生在模块与模块的交界处；只有当单个 `contract module` 的不变量经过验证站稳之后，才针对确有交错风险的边界接入 `behavior module`，在有界模拟与跨层轨迹 replay 中检验各边界规则在组合下是否自洽（**Quint**）。

```text
LikeC4 (structure/*.c4) ──gen──▶ .gen/structure*.json（元素树、视图、#contract 叶子与模块名）
                                      │ 1:1 #contract 叶子 ↔ contract/<fqn>.vdmsl
VDM theory (theory/<M>.vdmsl，纯类型/inv/值/函数/law_*，零 state/operations，不绑 C4)
  │ import（无环：theory 只可 import theory；contract 遵守 foundation-to-domain acyclic dependency）
  ▼
VDM contract (contract/<fqn>.vdmsl) ──gen──▶ .gen/contract*.qnt（contract state/Call、on-demand lowering 可达理论类型、FnGraph_<fn>、可 lower 显式函数；只读）
                                      │ import
Quint behavior (behavior/*.qnt) ──replay──▶ ITF trace 中每次 Call 与 FnGraph_<fn> 在原样 VDM 中由 VDMJ 求值检验 pre / post / inv、frame condition 与函数值
```

SSoT 将这三层载体组织为 `top-down DAG` 单向生成与验证链，并严格执行 **`selective formalization`**：系统中的任何位置默认只停留在架构图上的一个框或一根箭头。只有当某处存在具体的 `falsifiable hazard`（源于需求或 git 历史 `ssot:hotspot` 溯源）、仅凭 C4 边界与常规编译无法定位、且向下 `formalize` 确实能揭露某类非法值、错误模块或交错缺陷时，才向下展开一层；模型精度严格收敛于挡住该 hazard 所需的最小区分，无关之处保持 `intentional underspecification`。

设计阶段工具帮助团队界定的，是每个被问到的问题所处的 **`specification determinacy`**（3 类 4 态），各自对应不同写法与消除责任：

| `specification determinacy` | 含义 | 写法 | 由谁消除 |
|---|---|---|---|
| `determined` | 单一解释、唯一允许值 | 显式函数体、`struct` 结构、唯一确定调用后状态的 `post` | 设计期已消除 |
| `underspecified`（`implementation-defined`） | 单一解释、多解，每个实现构建期固定选一 | 仅写 `pre`/`post` 的隐式函数、`token` / `opaque type`、`FnGraph_<fn>` | 实现者，构建期 |
| `underspecified`（`nondeterministic`） | 单一解释、多解，每次调用均可不同 | 隐式操作与带 `or` 的 `post`；行为中每步 `nondet` | 永不消除，调用方对每种取值均须成立 |
| `vague` | 设计者在多种候选 `precisification` 之间尚未选定 | `precisification family`（`supervaluation`）：`@<precisification>` 变体文件族；未写出的需求摘录标为 `unformalized` | 用户，设计期 `resolve` 删掉落选变体 |

严禁将 `vagueness` 压成 `underspecification`（写 `token` 会把“由用户裁决”偷换为“由实现者任选”），也不猜一个值写死为 `determined`。检查器对 `determined` 求值与验证 `PO`；对 `underspecified` 在有限的候选输入中搜索反例与多解，写明试过的范围，不把未找到反例当作证明；对 `vague` 逐个 `precisification` 独立 `materialize` 检查并标出仅在部分方案出现的诊断。设计改动后，`ssot changes --base <rev>` 将每处改动分类为 11 项英文 `ChangeKind`（`refinement`、`weakening`、`equivalent`、`sampled-equivalent`、`incomparable`、`breaking`、`inconclusive`、`precisification-resolved`、`precisification-added`、`added`、`removed`），并列出受影响的下游模块。

---

## 一、结构层（LikeC4）：为什么架构图不能按代码审查的方式审核

形式化契约不能脱离宿主单独存在。在写下任何 `pre` 或 `inv` 之前，必须先界定契约归属于哪一个架构单元。然而，在宏观层面决定“什么应当单独成为一个框”，本质上是一次无法用语法规则预先形式化的 `architectural role classification`：这个区块究竟是独立运行的操作系统进程（`container`），容器内部隐藏在接口之后的功能模块（`component`），还是某类核心事实的持久化 `source-of-truth store`（`store`）？当系统通过托管服务读写核心业务记录时，若仅按网络调用表象将其标为外部系统（`#external`）而非本系统的 `store`，权威归属与容错边界就会全面扭曲。

SSoT 早期曾尝试用类似代码审查的方式审核 LikeC4：让评审者读取 `.c4` 源码、需求清单以及工具导出的 Markdown 文本评审包。三次实测失败直接表明架构图无法用文本审查把关，并迫使结构验证全面转向 **`diagram-only review`**。

第一，源码与文本审查会把架构图推向“文字垃圾回收站”。评审者审阅 `.c4` 文本时，注意力会滑向文字逻辑是否完备，迫使作者往 `description` 里堆砌引文、需求编号与运行统计：实测中单个元素 `description` 被撑到 768 字符以上，单个 `ledger` 元素被挂上 22 个需求编号，甚至出现跳过容器层切出 84 个组件、靠 23 条 `callback` 绕过检查的畸形模型。文本编译全绿，渲染后画布却宽达 6,887px 至 11,927px，根本无法作为架构图阅读。

第二，机械文本审查规则反而诱发错误架构。早期盲评实验中，逐层文本审查不仅漏检了删边突变，还产生 `0.413 条/层` 的误报；当机械规则强迫父边必须有同向子边时，建模代理直接捏造出穿透 `Inventory` 边界的错误依赖以消掉报错，而语法与文本规则全部放行。

第三，源码完全掩盖渲染层的真实信息缺失。切换为仅向评审者提供 `ssot render` 导出的 PNG 图片且严禁看 `.c4` 源码的 `diagram-only review` 后，首轮看图即当场抓出 7 项源码审查看不见的缺陷：顶部标题栏缺失、部署图组件关系被折叠成 `[...]` 箭头、`global style` 静默失效，以及静态箭头文案把时序混入结构。

因此，SSoT 将结构验证一分为二：确定性编译器（`ssot check`）守住形式底线——限制五种 C4 元素（`actor`、`system`、`container`、`store`、`component`，不下钻代码、不展开 `store`）、`#external` 仅限顶层 `system` 且仅在含本方 `#owned` 部件或本方元素直连其内部部件时允许展开（`struct.external`）、非叶子元素须至少有一个 `view of` 且全部视图合起来覆盖所有子元素与关系（`struct.views`）、单张图关系不得超过 30 条（`struct.view-size`，触发 `READ-6` 拆分候选），并禁止在结构元数据中泄漏 VDM/Quint 标识符（`struct.vocab-leak`）；结构评审（`ssot-verify-structure`）则由 `ssot:reviewer` 纯看图执行 `diagram-only review`，任何读不懂的元素或 `visual occlusion` 一律判为结构缺陷。

---

## 二、理论与契约层（VDM-SL）：以支持 `intentional underspecification` 的一阶逻辑替代模块设计文档

当结构图上的叶子元素通过 3 项 `formalization admission criteria` 并标记 `#contract` 时，对应的 `contract module` 直接替代传统模块设计文档。模块内部绝大多数代码机制只是维持某条外部可观察不变量的手段——互斥锁、无锁队列、重试与缓存都是可替换机制；把同步原语写进规格会固化 **`implementation bias`**（Cliff Jones 1990）。规格唯一应当锁定的，是模块对外承诺的结果关系与数据 `invariant`。

| 载体类型 | 作为模块边界规格的局限 |
|---|---|
| 自然语言设计文档 | 无语法边界，易混入锁、重试、缓存与临时字段；无法类型检查或反例求值，随代码演进静默失效 |
| DDD 工具 / Schema DSL | 本质是结构化字段清单，迫使早期展开存储布局，缺乏一阶逻辑量词与集合/映射代数陈述 `invariant` |
| 证明驱动验证器（Dafny / Lean / Event-B） | 留白（`{:axiom}`、`sorry`、未证 PO）在工作流中被视为待清零警告债务，推着作者把同步机制与算法写回规格 |
| Z（经 ProB / ProZ 执行） | 需经 LaTeX 提取、Fuzz 类型检查再译至 B，强制固定结构且缺泛型定义 |
| Alloy | 擅长关系逻辑有界反例搜索，但缺带 `frame condition`（`ext rd`/`wr`）的隐式操作与 `is not yet specified`；记录与 `union type` 难以 1:1 映射至 Quint 静态类型 |
| **VDM-SL（SSoT 理论与契约载体）** | **在完整一阶逻辑（$\forall, \exists$）与集合/序列/映射代数之上，原生支持 `intentional underspecification`（`token`、`is not yet specified`、隐式操作）与 QuickCheck 反例搜索（未证毕不阻断）** |

在同一份 VDM-SL 载体中，SSoT 严格分离两种模块角色（不新增第四种形式载体）：

- **`theory module`（`design/theory/<M>.vdmsl`）**：可选的无状态、无操作值代数（`types` + `inv`、`values`、纯 `functions` 与经 QuickCheck 检验的代数定律 `law_*`；零 `state`、零 `operations`、不绑定 C4 元素）。仅在 `theory-layer purity gate` 下当某个 `falsifiable hazard` 横跨多个模块且无单一运行时持有者时引入，既消除 Michael Jackson 警示的 **`fudge factor`**（`caller-asserted boolean predicate`），又不必在 C4 捏造假组件。`single-owner`（`module-local type`）身份与枚举留在所属 `contract module`。可达 `theory` 类型经 **`on-demand lowering`** 进入 `.gen/contract.qnt`，未到达的 VDM 独有类型（递归 AST、高阶函数）自动跳过；`opaque type` 区分 **`constructor-argument lowering`**（导出显式非递归构造函数 `mkT` 时）与 **`underlying-type lowering`**（最常见为 `uninterpreted token`：`token -> str`）。
- **`contract module`（`design/contract/<fqn>.vdmsl`）**：与底层叶子 `#contract` 元素严格 1:1 对应。`exported operation` 与 `exported function` 定义模块边界，`module state` 保存跨调用持久化的权威事实，`ext rd`/`ext wr` 声明 `frame condition`；模块导入严格遵守无环依赖（`vdm.import-cycle`）与 `foundation-to-domain acyclic dependency`（`theory ← foundation/store contract ← #business contract`，`contract.layering`）。

无关身份保持 `opaque` `token`，未受约束操作写 `is not yet specified`。`ssot check` 硬拒绝过程式实现体（`dcl`/`:=`/循环，`contract.body`）、超限平铺参数（`arity` 上限 4，`spec.arity`）与直接调用隐式函数（`spec.implicit`，改用 `post_<fn>(args, result)`），并比较类型可表达的字段组合数与 `inv` 允许的合法组合数：散在并列映射、集合或可选字段上的互斥/联动事实必须合成为一个 `union type`（`spec.illegal-states`）。未决 `vagueness` 写成 `@<precisification>` 变体——放在 `theory/` 层成本最低，`ssot eval --prec` 在同一输入下的不同输出即直接区分证据。

为防止留白退化为空壳而不强求穷尽证明，模型检查与取值推演彼此分离：存在模型 error 的模块及导入它的模块不做推演（`po.blocked`）。推演将未证毕亦未证伪的 `proof obligation (PO)` 报为 `po.inconclusive`（`epistemic unknown`），写明候选总数、已试数与满足前提数；命中反例报 `po.failed` error；同输入允许多解报 `spec.loose` 并附 `non-uniqueness witness pair`（`semantic underspecification`）。每个契约须通过两项判据：**Sufficiency（$W, S \vdash R$）**（规格 $S$ 结合外部 `domain assumption` $W$ 推出需求 $R$，并用 `ssot eval` 实测拒绝具体违反实例）与 **`bias-free`**（`module state` 中的每处区分均存在 `behavioral observer`）。

---

## 三、行为层（Quint）：用 `orthogonal state decomposition` 检验跨边界并发与崩溃组合

单个 `contract module` 的不变量站稳后，最隐蔽的故障往往出现在**模块交界处**：进程半途崩溃重启、晚到的异步回复在窗口关闭后抵达、并发流程争写同一份权威状态。

把并发编码为全局阶段枚举迁移表（$S_1 \to S_2 \to S_3$）在组合下会迅速崩溃：阶段标签既不携带上游凭据也不携带不变量，一旦叠加分布式正交维度（崩溃即失的 `participant-local state`、跨崩溃留存的 `in-flight message channel`、持久化的 `contract state variable` 与重启代次 `epoch`），笛卡尔积状态表立刻爆炸。

受 Di Lavore 等人开放迁移系统反馈代数（*Span(Graph): a Canonical Feedback Algebra of Open Transition Systems*，arXiv:2010.10069）启发，SSoT 第三层采用静态类型化的 **Quint** 按 **`orthogonal state decomposition`** 围绕单个 `falsifiable hazard` 建模：

- 每个 `contract state variable` 使用 `.gen/contract.qnt` 生成的状态类型并初始化为 `<Alias>::initial`（`behavior.init`），仅在对应 `Call variant` 步骤变动，其余步骤强制 **`stuttering invariance`**（`behavior.call`）。
- 进程内顺序步骤通过 `causal token`（`handoff set`）构成 **`causal step chaining`**；跨崩溃留存的请求放入独立 `in-flight message channel`（`message soup`）；进程崩溃被建模为递增 `epoch_<id>`、清空 `participant-local state` 并保留持久化契约状态与在途消息的 `environment actor`。

因为 VDM-SL `post` 是关系谓词而 Quint 模拟需要可执行转移，`ssot check` 在运行有界模拟（验证 `observable state` 上的 `val safety` 并抵达每条 `val witness*` `reachability witness` 以排除 `vacuous pass`）后，**自动把 ITF trace 中的每次契约调用在 VDMJ 中回放至原样 VDM 规格**，逐调用检验 `pre`、`post`、`inv` 与 `frame condition`（`replay.*`）。全量检查同时强制 **`zero dead-action closure`**（`behavior.dead-action`），被裁剪的外围子系统须用 `environment abstraction`（每步 `nondeterministic environment` 或单调 `message soup`），严禁写成 `operational clone` 或造成 `environment complexity inversion`。

行为侧使用 VDM 函数时严格按 `specification determinacy` 分流：`determined` 显式函数自动 lower 为 `pure def`/`pure val`（无法 lower 报 `gen.function` info，`law_*` 仅由 QuickCheck 验证）；`implementation-defined` 函数（隐式、`is not yet specified` 或未 lower 显式函数）使用生成的 `FnGraph_<fn>` `finite function graph` 变量在 `init` 固定并在回放中逐项校验（`replay.fn-graph`）；`nondeterministic` 对端回复则每步独立 `nondet`。

---

## 四、双向隔离防火墙与可组合 Skill 体系

将大模型引入形式化设计时，首要威胁是**双向受众与上下文污染**：入站接触生产代码与原始 git diff 会把表字段、锁与重试参数带进规格；出站让形式化主会话兼顾面向人类读者的语言转换，又会催生逐字直译公式的伪译与数学术语泄漏，推高读者的认知负载。

SSoT 实施**严格对称的双向隔离架构**：

```text
存量代码 / 旧文档 / Git 历史
   ──▶ [入站防火墙] ssot:hotspot + ssot:reader（滤除表字段/锁/重试/调用栈）
   ──▶ [纯形式化核心] 主会话 + ssot-write-* + ssot:reviewer（100% 精确英文形式化原词，仅读写 .c4/.vdmsl/.qnt/requirements.md）
   ──▶ [出站防火墙] ssot:presenter + ssot-present + explain.jargon=0（单向概念转译为听众母语以认知降载，仅写 explain/** 与 diff/**）
   ──▶ [人类可视化工作台] 主会话独占常驻 ssot serve（默认呈现认知降载后的听众母语，形式源码与核验明细折叠在页面底部）
```

1. **入站隔离（`ssot-iterate` / `ssot-migrate` + `ssot:hotspot` + `ssot:reader`）**：主会话不接触业务代码、配置、旧文档或 git diff。`ssot:hotspot` 反推高频文件 → 修复 commit → issue/PR；`ssot:reader` 执行 **`dual-signal triage`**（`churn-hotspot` + 三类 `architectural locus`：`source-of-truth store`、跨模块 `value algebra`、`fault/concurrency boundary`），当场滤除常规 CRUD 与实现细节。
2. **规格与实现单向隔离 + `context-isolated review`（`ssot:reviewer`）**：写作与评审均不读代码与测试；每个切片由全新 `ssot:reviewer` 独立盲审（C4 结构看 `ssot render` PNG 做 `diagram-only review`；理论、契约、行为审源码、作用域诊断与 `ssot eval`），首步执行 `minimal-admission` 与 `anti-overmodeling & anti-scope-creep` 检查，输出 4 级英文 `verdict`（`blocker` / `non-blocking` / `tooling-bug` / `human-decision`）。
3. **存量系统手写概念提纯**：存量逆向同样受第六节永久边界约束，不做自动源码转译，也不做模型—代码一致性回验。存量候选规则须通过 5 项 **`abstraction & de-biasing checks`**（`boundary vocabulary`、`observational equivalence`、`nondeterministic relaxation`、`requirement provenance`、`accidental/legacy coupling isolation`）；任何 `candidate legacy invariant` 均附 `positive/negative witness pair` 与 `minimal distinguishing trace` 交由用户裁决。
4. **出站隔离与概念转译（`ssot:presenter` + `ssot-present` + `explain.jargon`）**：形式切片通过评审并 `git commit` 后，主会话派发 `ssot:presenter`（无源码写权限，严禁启停 `ssot serve`），仅经 `ssot explain` 与 `ssot diff` CLI 将高维抽象数学形式语义单向概念转译为听众母语，写入 `<design>/explain/**` 与 `<design>/diff/**` 实现认知降载，并由 5 类禁词防火墙（`explain.jargon = 0`）把关；主会话常驻的 `ssot serve` 自动热更新工作台。

全部 15 张任务/评审工卡均声明严格的 6 栏英文接口表（**`Input`、`Read`、`Write`、`Run`、`Output`、`Escalate`**）。交付前，5 张写作工卡通过 `ssot check <design> --view <V> --guard-base <start-rev>` 校验写入边界，`ssot-migrate` 用同一命令核对 C4 基线改动范围；上游缺口一律 `escalate` 回所属切片，严禁越界修补。紧凑教学示例见 [`skills-zh/ssot/references/example/`](skills-zh/ssot/references/example/README.md)，理论文献出处见 [`sources.md`](skills-zh/ssot/references/sources.md)。

---

## 五、开放的领域问题

SSoT 当前验证链闭合了从宏观拓扑、单模块 `safety constraint` 到单 hazard 并发组合的单向闭环，以下问题仍属开放研究域（背景文献见 [`sources.md`](skills-zh/ssot/references/sources.md)）：

- **跨层 replay 是有界安全性精化，而非全状态空间精化证明：** `behavior.call` 在非本模块 `Call` 步骤强制 `stuttering invariance`，再由 `replay.*` 对采样 trace 逐调用核验 VDM `pre`/`post`/`inv` 与 `frame condition`。这构成采样轨迹上的有界安全性精化检验，而非全可达状态空间完备证明；隐式操作的 `post` 仍需在 Quint 侧手写可执行状态推进并靠 replay 核验。
- **活性、公平性与最终收束的盲区：** 许多跨边界 hazard 本质上是活性（liveness）性质——崩溃重启、取消或撤回后在所有合理调度下*最终*收束。当前 `safety` + `reachability witness` 无法排除活锁、饥饿或无限重试；活性组合依赖显式公平性假设与 machine-closure。
- **行为层跨 hazard 组合与开放子协议复用：** 多个 Quint `behavior module` 之间的组合，以及将共用交互模式抽为可独立验证、在独立夹具下封闭检验后再保性质组合的开放子协议，仍是开放问题。

---

## 六、永久边界：只做模型—测试对齐，永远不做模型—代码对齐

SSoT 验证的是设计模型自身的单向自洽。它与生产代码的关系是一条贯穿全生命周期的永久边界：在从零正向设计、日常迭代与存量逆向中，SSoT **永远不做任何形式的模型—代码对齐，永远只做模型—测试对齐**。模型—代码对齐包括代码 1:1 形式化证明、从模型生成代码、从源码提取模型、模型—代码一致性回验，以及把规格绑定到代码类型或 AST 的精化关系。缺少这些能力是设计决定，不是待补齐的缺口。

这条边界建立在两条根本依据之上：

1. **软件设计只能设计外部可观察行为，绝不应该设计代码实现。** 规格只锁定外部可观察的结果关系与 `invariant`（做什么），数据结构、同步原语、缓存、重试与调度（怎么做）归实现者决定。任何机械化的代码对齐都要求规格指明代码的内部结构，从而把设计规格变成对实现的规定。黑盒契约测试、BDD 验收测试与故障注入集成测试只观察外部行为，观察面与 SSoT 抽象边界同构。
2. **形式规格语言与工程编程语言的类型系统永远存在结构性偏差。** VDM-SL 的有限集合、数学映射、带一阶谓词的 `inv` 子类型、不透明 `token` 与非确定 `union type` 在主流工程语言中没有等价类型。这种偏差来自两类语言的不同用途，不会因翻译层变得可靠而消失；代码级类型绑定要么削弱规格，要么约束实现。测试边界只需极薄的适配器绑定身份、输入与关系型 `test oracle`，不要求两侧类型对应。

因此，黑盒测试规格是唯一不破坏实现自由、不引入 `implementation bias` 的对齐面。测试运行在真实代码上，还能暴露代码证明覆盖不到的 `domain assumption` 失效、规格遗漏、集成偏差与性能退化。`ssot gherkin` 是模型—测试对齐已有的第一步。

SSoT 持有的是带 `intentional underspecification` 的局部设计规格（`token`、`is not yet specified`、隐式 `pre`/`post`、`po.inconclusive`、`spec.loose` 与单 hazard 行为模型），其 **`specification determinacy`** 可无损投影为测试规格：

| `specification determinacy` | 在测试规格中的落点 |
|---|---|
| `determined`（显式函数、唯一 `post`） | 确定性期望值断言 |
| `implementation-defined`（`token`、隐式 `pre`/`post`、`law_*`） | 关系型 `test oracle` 与代数性质断言——不限定实现挑哪个值，只裁决结果满足 `post` 与定律 |
| `nondeterministic`（隐式操作 `or` 分支、崩溃与乱序 `environment actor`） | 对端桩与故障注入矩阵——驱动被测系统覆盖全部可观察 `result variant` 与故障分支 |
| `vague`（`precisification family`） | 区分输入与待定验收边界——在用户 `resolve` 前显式标出依赖决策的测试分支 |

沿这条边界，SSoT 下游目标是从形式载体直接投影出三类高信号测试规格：源自操作示例页的契约边界与负向测试矩阵、源自 `theory module` 类型 `inv` 与 `law_*` 的属性测试（PBT）输入约束与定律断言，以及源自 Quint 最短因果切片 ITF trace（含 `epoch_<id>` 崩溃断层与旧运行在途消息）的确定性并发与故障注入调度剧本。

---

## 七、开源协议

SSoT（包括 CLI、原生渲染程序、VDM 桥接程序、Skill 手册与基准测试套件）采用 **GNU Affero General Public License v3.0 or later（`AGPL-3.0-or-later`）** 开源协议，完整条款见 [`LICENSE`](LICENSE)。

- **用户设计产物不受传染：** 用户使用 SSoT 编写的设计规格文件（`.c4`、`.vdmsl`、`.qnt`、`requirements.md`、`explain/`、`diff/`）以及由 `ssot gen`、`ssot render`、`ssot gherkin`、`ssot diff` 生成的产物，其版权与许可归属各自作者，不受 AGPLv3 约束。
- **第三方组件组合说明：** `ssot-vdm` 依 GPLv3 / AGPLv3 第 13 条将 [`mouriya-s-lab/vdmj`](https://github.com/mouriya-s-lab/vdmj)（`GPL-3.0-or-later`）与本仓库 Java 源码组合分发；`ssot-native` 中的 `elk-layout` 与 `ssot` 中的 `elkjs` 均选用其 `EPL-2.0 OR GPL-3.0-or-later` 双许可中的 `GPL-3.0-or-later` 分支并依第 13 条组合分发。`.github/skills/impeccable/` 保留其上游 `Apache-2.0` 协议。
- **文献精读笔记说明：** `literature/` 与 `literature-zh/` 中引述与整理的学术论文原文版权仍归原作者及出版方所有，`AGPL-3.0-or-later` 仅适用于本仓库编写的笔记文本。
