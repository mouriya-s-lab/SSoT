# SSoT 术语表与值域字典

本参考手册定义 SSoT 双层受众术语边界：内层（`skills/**`、`CLAUDE.md` 与 CLI/诊断）面向 Agent 与形式化工具链，统一采用精确英文原词；外层（`ssot serve`、`explain/`、`diff/`）面向人类读者，由 `ssot:presenter` 彻底去专业化。

## GLOS-1 受控术语与双层边界表

| 内层标准术语（AI / 手册 / CLI） | 严禁使用的伪译/黑话 | 外层人类界面表达（ZH / EN） | 适用边界 |
|---|---|---|---|
| `用户` / `读者` | 使用者、决策人、读图的人、读图人、普通读者 | — | 拍板验收称「用户」，阅读页面称「读者」 |
| `主会话` | 主代理 | — | 唯一独占常驻 `ssot serve` 并编排切片的顶级会话 |
| `theory module` | 纯 VDM 理论、纯理论、理论代数 | 共享业务规则 / Shared business rules | 存 `theory/*.vdmsl`，零 `state`/`operations` |
| `contract module` | 契约盒子 | 模块业务规则 / Module business rules | 与 `#contract` 叶子元素 1:1 对应，存 `contract/` |
| `behavior module` | 接线、接线图 | 多方协作流程 / Collaboration flow | 围绕单个 `falsifiable hazard` 建模，存 `behavior/` |
| `exported operation` / `exported function` | 端口、盒子端口 | 业务操作 / 计算规则 | 模块边界可调用操作与无状态纯函数 |
| `module state` / `contract state variable` / `state field` | 反馈线、带延迟的线 | 维护的数据 / Stored data | 契约模块持久状态及 Quint 中对应的状态变量 |
| `state invariant` / `type invariant` | 状态铁律、铁律底线、代数不变量 | 数据一致性规则 / 取值规则 | VDM `state inv` 与类型 `inv` 约束 |
| `precondition` / `postcondition` / `frame condition` | 前置前提、后置底线、不得改变的分量 | 调用前提 / 结果承诺 / 数据读写权限 | `pre`、`post` 与 `ext rd`/`ext wr` 读写边界 |
| `law_*`（`algebraic law`） | 规律函数 | 通用恒等规则 / Always-true rules | 由 `post RESULT` 表达、经 VDMJ QuickCheck 检验的定律 |
| `explicit function` / `implicit function` / `function interpretation`（`FnGraph_<fn>`） | 模型表、模型变量 | 固定计算规则 / 按规则约束的计算 | 显式体计算 vs 隐式 `pre`/`post` 与轨迹恒定有限函数图 |
| `opaque type`（`constructor-argument lowering` vs `underlying-type lowering` / `uninterpreted token`） | 结构编码、不透明标识 | 未限定格式的值 / Unspecified-format value | 不带 `struct` 导出的类型及其两种 Quint `lowering` |
| `on-demand lowering` | 按需降级 | （纯内层机制，不外露） | 仅对从 `contract` 导出签名可达的 `theory` 定义做 Quint `lowering` |
| `quote literal` / `union type` / `variant` | 引号值、并类型、Call 变体、结局变体、构造变体 | 固定枚举项 / 多选一类型 / 结果情况 | `<Tag>` 字面量、VDM 联合类型与 Quint `tagged union` 的 `variant` |
| `specification determinacy`（`determined` / `underspecified`［`implementation-defined` \| `nondeterministic`］/ `vague`） | 三种问题状态、四种问题状态 | 允许结果 1 / 2（`underspecified` 多解） | 区分已定、构建期自由、每步运行期自由与待裁决模糊 |
| `precisification` / `precisification family` / `supervaluation` / `resolve` / `materialize` | 解释变体、解释族 | 候选设计方案 / Design option | `@<precisification>` 并列文件方案与拍板收敛流程（READ-1..READ-5） |
| `proof obligation (PO)` / `epistemic unknown` | 证明义务、认识上的未知 | 自动规则核验 / Automated rule checks | VDMJ/QuickCheck 核验断言与工具能力边界（`po.inconclusive`） |
| `participant` / `environment actor` | 行为节点、行为一侧的盒子 | 参与者 / Participant | `behavior` 中用 `participant_<id>` 分区的行为主体 |
| `orthogonal state decomposition` / `in-flight message channel` | 拆线、凭据线、在途线 | （纯内层机制，不外露） | 区分契约态、崩溃清空的局部态与跨崩溃保留的消息集合 |
| `stuttering invariance` / `epoch_<id>` | 口吃不变 | 进程崩溃重启 / 第 N 次运行 | 允许有限状态不变步以支持组合，及崩溃重启轮次计数 |
| `safety invariant` / `reachability witness` / `ITF trace` | 安全底线、去噪泳道故事板、去噪故事板 | 业务红线规则 / 关键业务场景 / 流程回放 | `val safety`、`val witness*` 与最短因果切片回放 |
| `vacuity`（`vacuous pass`） / `dead action` | 凑绿灯、悬空动作 | （纯内层门禁，不外露） | 前件永假空洞通过与 `step` 0 命中不可达动作 |
| `implementation bias` / `bias-free` / `representation exposure` | 契约偏差、消极约束 | （纯内层原则，不外露） | `state` 区分须有 `behavioral observer`，`struct` 须有 `eliminator`/`projection` |
| `fudge factor`（`caller-asserted boolean predicate`） / `vacuous tagging` | 反凑数、自报布尔 | （纯内层原则，不外露） | 禁调用方自报布尔绕过值约束；禁给空 `token`/无约束体贴 `REQ-*` |
| `nondeterministic environment` / `test oracle` / `domain assumption` | 环境神谕、预言机 | 异常与外部输入 | 外围 `havoc` 环境、显式函数独立期望值与 WRSPM 外部世界前提 $W$ |
| `selective formalization` / `dual-signal triage` / `SuD scoping` / `TCB` / `abstraction & de-biasing checks` / `candidate legacy invariant` | 双信号掐尖、主从定界、黑盒坍缩、去具体化、存量暧昧、折叠底座 | （纯内层逆向方法，不外露） | 默认停在 C4、热点+`architectural locus` 筛选与存量提纯纪律 |
| `annotation overlay`（`explain/`） / `visual semantic diff`（`diff/`） | 例子板、例子图、diff 补丁 | 说明同步 / 变更对照（修改前 / 修改后） | 由 `ssot:presenter` 独占写入的人类呈现覆盖与跨版本变更对照 |
| `verdict`：`blocker` / `non-blocking` / `tooling-bug` / `human-decision` | — | （纯内层评审分级，不外露） | 四级放行裁决：阻塞退回 / 非阻塞建议 / 工具缺陷 / 交用户拍板 |

## GLOS-2 11 类视图与页面桥梁映射表

`ssot render` 仅导出前两类 C4 架构图（PNG，供结构自查与 `diagram-only review`）；`ssot serve` 呈现全部 11 类面向人类读者的去专业化视图与页面，全部既有路由 ID 与锚点保持不变。

| Formal Route ID | 人类 UI 页面类型 (ZH) | 人类 UI 标题 (ZH / EN) | 产出入口 | 构建条件 |
|---|---|---|---|---|
| `<view.id>`（自 `index` 起） | 系统架构图 | `<视图标题>` / `<View title>` | `render` + `serve` | LikeC4 编译并通过结构规则的每个逻辑视图 |
| `<deploymentView.id>` | 部署拓扑图 | `<部署视图标题>` / `<Deployment title>` | `render` + `serve` | LikeC4 编译并通过结构规则的每个部署视图 |
| `layers` | 规则依赖全景 | 规则依赖全景 / `Rule dependency map` | 仅 `serve` | VDM 编译无错无环，且至少存在 1 个 `theory` 或 `contract` 模块 |
| `contract:<M>` | 模块业务规则页 | 业务规则 · `<标题>` / `Business rules · <Title>` | 仅 `serve` | VDM 编译无错无环的每个 `#contract` 模块 |
| `examples:<M>`（contract） | 操作示例页 | 操作示例 · `<标题>` / `Operation examples · <Title>` | 仅 `serve` | 存在最小示例枚举结果的每个 `contract` 模块 |
| `theory:<M>` | 通用规则页 | 通用数据与计算规则 · `<标题>` / `Shared rules · <Title>` | 仅 `serve` | VDM 编译无错无环的每个 `theory` 模块 |
| `examples:<M>`（theory） | 计算示例页 | 计算示例 · `<标题>` / `Calculation examples · <Title>` | 仅 `serve` | 存在最小示例枚举结果的每个 `theory` 模块 |
| `wirings` | 协作流程总览页 | 多方协作流程 / `Collaboration flows` | 仅 `serve` | `.gen/contract.qnt` 成功且至少 1 个可运行 `behavior` 模块通过编译 |
| `wiring:<M>` | 协作流程详情页 | 协作流程 · `<标题>` / `Collaboration flow · <Title>` | 仅 `serve` | 每个可运行且编译通过的 `behavior` 模块 |
| `trace:<M>:violation` | 违规回放页 | 违规回放 · `<标题>` / `Red-line violation replay · <Title>` | 仅 `serve` | 参与者合法、模拟触发 `safety` 冲突的 `behavior` 模块 |
| `trace:<M>:<target>` | 场景回放页 | 场景回放 · `<目标标题>` / `Scenario replay · <Target>` | 仅 `serve` | 参与者合法、定向模拟复现 `witness*` 目标的 `behavior` 模块 |

## GLOS-3 切片 `target` 值域与工卡映射表

本表列出 15 个操作/判断/呈现/评审 skill 与 4 个隔离子代理的切片 `target` 值域与示例。

| Skill / Agent | `target` 类型 | 示例 | 说明 |
|---|---|---|---|
| `ssot-judge` | 元素 fqn / 连接 / `falsifiable hazard` 描述 | `shop.checkout`、`结账与库存并发扣减` | 运行 `formalization admission criteria` 与 `abstraction & de-biasing checks` |
| `ssot-requirement` | 需求编号或新需求原文 | `REQ-12`、`requirements` | 录入需求、维护 `traceability allocation` 或处置需求诊断 |
| `ssot-iterate` | 容器/子系统代码目录 / 改动面 / 局部设计说明 | `src/checkout/` | 日常迭代局部勘探、`vertical lifecycle slicing` 与增量分流 |
| `ssot-migrate` | 仓库根路径 / 旧设计文档目录 / 未建入子系统 | `.`、`docs/legacy/` | 存量项目全局 C4 基线勘探与 `dual-signal triage` |
| `ssot-align` | SSoT 设计目录路径（或局部范围） | `design` | 已有 SSoT 产物的 `6-dimension conformance audit` |
| `ssot-write-level` | 逻辑视图 id 或待建视图的元素 fqn | `index`、`checkoutView`、`shop.checkout` | 写一层子元素、本层关系与逻辑视图 |
| `ssot-write-deploy` | 部署视图 id | `prodDeploy` | 写部署节点、实例、信任边界与部署视图 |
| `ssot-write-theory` | `theory` 模块名 | `Money` | 写 `theory/<M>.vdmsl` 及其 `@<precisification>` 文件 |
| `ssot-write-contract` | `#contract` 元素 fqn 或 `global` | `shop.checkout.ledger`、`global` | 写 `contract` 模块；同步 `.gen/contract*.qnt` 时为 `global` |
| `ssot-write-behavior` | `behavior` 模块名 | `checkout_retry` | 写 `behavior/<M>.qnt` 及其 `@<precisification>` 文件 |
| `ssot-present` | 设计目录路径（可选 `--module`/`--base`/`--lang`/`--prec`） | `design`、`design --base HEAD~1` | 出站人类呈现写作：`explain/` `annotation overlay` 与 `diff/` `visual semantic diff` |
| `ssot-verify-structure` | 逻辑视图 id 或部署视图 id | `index`、`prodDeploy` | 对 `ssot render` 导出图执行 `diagram-only review` |
| `ssot-verify-theory` | `theory` 模块名 | `Money` | 对 `theory` 源码、诊断与 `info` 执行 `context-isolated review` |
| `ssot-verify-contract` | `#contract` 元素 fqn | `shop.checkout.ledger` | 对 `contract` 源码、诊断与 `info` 执行 `context-isolated review` |
| `ssot-verify-behavior` | `behavior` 模块名 | `checkout_retry` | 对 `behavior` 源码、回放与 `info` 执行 `context-isolated review` |
| `ssot:reviewer` | 对应 verify skill 的 `target` | 同上 4 个 verify skill | 隔离子代理，按指定 verify skill 执行 `context-isolated review` |
| `ssot:reader` | 所执行 `ssot-iterate` / `ssot-migrate` 的 `target` | `src/orders/`、`.` | 入站隔离子代理，对照现有 C4 勘探代码或文档并拦截实现细节 |
| `ssot:hotspot` | 仓库或子目录路径 | `.`、`packages/core` | 入站隔离子代理，运行 `ssot hotspots` 溯源改动热点与历史折衷 |
| `ssot:presenter` | 所执行 `ssot-present` 的 `target` | `design` | 出站隔离子代理，独占人类呈现层写作并受 `explain.jargon` 门禁校验 |

## GLOS-4 缩写与专有名词表

| 缩写 / 词项 | 全称 | 在 SSoT 中的含义 |
|---|---|---|
| `VDM-SL` | Vienna Development Method Specification Language | 承载 `theory module` 与 `contract module` 的显式/隐式形式规格语言 |
| `PO` | Proof Obligation | VDMJ 与 QuickCheck 为类型、`inv`、`pre`/`post` 与 `law_*` 生成的待证断言 |
| `ITF` | Informal Trace Format | Quint 模拟导出的 JSON 轨迹格式（`.itf.json`），供回放与流程回放页使用 |
| `FQN` | Fully Qualified Name | C4 元素的点分路径（如 `shop.checkout.ledger`），映射 `contract` 模块名时将 `.` 改为 `_` |
| `DAG` | Directed Acyclic Graph | 拓扑有向无环图；VDM 模块导入图与 `top-down DAG` 切片链均须无环 |
| `C4` | Context / Container / Component / Code | LikeC4 结构层采用的逐层放大架构图模型（SSoT 使用前三层加部署视图） |
| `TCB` | Trusted Computing Base | 本次不怀疑内部正确性的底层基础设施假设，不展开内部协议 |
| `SuD` | System under Design | 本次规格锚定的主体系统边界，严禁与外围扩展主次颠倒（`scope inversion`） |
| `QuickCheck` | Property-based random counterexample search | VDMJ 侧对 `PO`、`inv`、`pre`/`post` 与 `law_*` 抽样证伪的引擎 |
| `Gherkin` | Given / When / Then behavioral scenario syntax | 面向读者的 `.feature` 场景规约，可由 `ssot gherkin` 派生或由 `ssot:presenter` 定制 |
| `AST/IR` | Abstract Syntax Tree / Intermediate Representation | 抽象语法树与中间表示；`ssot explain` 据其计算剥离注释后的版本哈希 |
