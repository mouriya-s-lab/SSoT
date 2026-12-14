# SSoT 术语表与值域字典

本参考手册定义 SSoT 全套手册的受控术语、渲染产物 ID、`scope` 值域与缩写全称。所有手册、任务卡与代理定义须统一采用本表标准术语。

## GLOS-1 受控术语表

| 概念 | 标准术语 | 禁用同义/歧义词 | 适用说明 |
|---|---|---|---|
| 拍板与验收的人类 | 用户 | 使用者 | 唯一拥有业务拍板、选定解释与解决评论权限的角色 |
| 阅读交互页或报告的人 | 读者 | 读图的人、读图人、普通读者 | 面向人阅读的页面讲解与图例受众；需拍板时称「用户」 |
| 编排任务的顶级会话 | 主会话 | 主代理 | 负责维护预览、派发隔离子代理与汇总交付 |
| 带 `#contract` 的 VDM 模块 | 契约模块 | 契约盒子 | 与带 `#contract` 的底层 C4 元素 1:1 对应，存 `contract/` |
| 不绑元素的纯值 VDM 模块 | 理论模块 | 纯 VDM 理论、纯理论 | 跨模块共用的无状态值代数，存 `theory/`，零 `state`/`operations` |
| Quint 并发/崩溃接线文件 | 行为模块 | — | 围绕单个担心编排步骤与反馈线，存 `behavior/` |
| 行为模块中非契约的参与者步骤 | 行为节点 | 行为一侧的盒子 | 表达进程步骤、在途队列或崩溃环境的行为侧单元 |
| 模糊点下的单解释源文件 | 解释变体 | — | 形如 `<文件名>@<解释名>.<扩展名>` 的完整独立文件 |
| 同一模糊点的全部候选解释 | 解释族 | — | 由共享解释名的一组解释变体构成，详查 READ-1 |
| 联合返回或调用标签的分支 | 结局分支 / Call 分支 / 类型分支 | Call 变体、结局变体 | 与「解释变体」严格区分，禁止在类型/调用分支上使用「变体」 |
| 枚举允许结果与反例的 HTML 图 | 示例图 | 例子板、例子图 | 对应 `examples:<M>`；交互页标题为「函数举例」或「场景举例」 |
| 理论模块的规则与定律页 | 理论图 | — | 对应 `theory:<M>`；交互页标题为「理论代数」 |
| 契约模块的端口与反馈线 SVG | 盒子图 | — | 对应 `box:<M>`；仅面向盲审，不进入 `ssot serve` |
| 契约模块的规则摘要页 | 契约总览 | — | 对应 `contract:<M>`；交互页标题为「契约规则总览」 |
| 行为违例或覆盖路径的泳道图 | 轨迹图 | 去噪泳道故事板、去噪故事板 | 对应 `trace:<M>:*`；仅引用 UI 标题时可用「去噪泳道故事板」 |
| 行为模块的步骤与安全底线页 | 流程与底线 | — | 对应 `wiring:<M>`；交互页标题为「流程与底线」 |
| 行为模块的盒子与连线 SVG | 组合图 | — | 对应 `composition:<M>`；仅面向盲审，不进入 `ssot serve` |
| 行为模块的底线与目标清单 SVG | 性质图 | — | 对应 `properties:<M>`；仅面向盲审，不进入 `ssot serve` |
| 评审发现：必须修复才可放行 | 阻塞 | — | 影响正确性、一致性或守不住需求的发现，须退回作者修复 |
| 评审发现：建议改进不拦放行 | 非阻塞 | — | 命名、可读性或可选收敛建议，可记录后继续推进 |
| 评审发现：工具渲染或检查器异常 | 工具缺陷 | — | 设计文件本身无误但图画错或工具异常，直接上报用户 |
| 评审发现：来源缺失或冲突待选 | 需用户拍板 | — | 设计者未选定的模糊点或来源冲突，交用户决策 |

## GLOS-2 渲染图与交互页 ID 对照表

`ssot render` 导出全部 19 类产物（PNG）；`ssot serve` 仅呈现受众为「两者」的产物，受众为「评审」的产物仅用于盲审。

| 图 ID | 标准术语 | 交互页标题 | 受众 | 导出条件 |
|---|---|---|---|---|
| `<view.id>`（自 `index` 起） | C4 逻辑视图 | 视图定义标题 | 两者 | LikeC4 结构编译并通过结构规则的每个元素视图 |
| `<deploymentView.id>` | C4 部署视图 | 视图定义标题 | 两者 | LikeC4 结构编译并通过结构规则的每个部署视图 |
| `layers` | 契约分层图 | 「契约分层」 | 两者 | VDM 编译无错无环，且至少存在 1 个理论或契约模块 |
| `theory:<M>` | 理论图 | 「理论代数」 | 两者 | VDM 编译无错无环的每个 `theory/` 理论模块 |
| `examples:<M>`（理论） | 示例图 | 「函数举例」 | 两者 | 存在示例枚举结果的每个理论模块 |
| `types:<M>`（理论） | 类型图 | —（仅 PNG） | 评审 | VDM 编译无错无环的每个理论模块 |
| `promises:<M>`（理论） | 承诺图 | —（仅 PNG） | 评审 | VDM 编译无错无环的每个理论模块 |
| `contract:<M>` | 契约总览 | 「契约规则总览」 | 两者 | VDM 编译无错无环的每个 `#contract` 契约模块 |
| `examples:<M>`（契约） | 示例图 | 「场景举例」 | 两者 | 存在示例枚举结果的每个契约模块 |
| `box:<M>` | 盒子图 | —（仅 PNG） | 评审 | VDM 编译无错无环的每个契约模块 |
| `promises:<M>`（契约） | 承诺图 | —（仅 PNG） | 评审 | VDM 编译无错无环的每个契约模块 |
| `types:<M>`（契约） | 类型图 | —（仅 PNG） | 评审 | VDM 编译无错无环的每个契约模块 |
| `access:<M>` | 读写表 | —（仅 PNG） | 评审 | 含 `state` 定义的每个契约模块 |
| `wirings` | 接线总览 | 「接线总览」 | 两者 | `.gen/contract.qnt` 成功且至少 1 个可运行行为模块编译通过 |
| `wiring:<M>` | 流程与底线 | 「流程与底线」 | 两者 | 每个可运行且编译通过的行为模块 |
| `trace:<M>:violation` | 轨迹图 | 「违例故事板」 | 两者 | 参与者合法、完成模拟且 `safety` 被违例的行为模块 |
| `trace:<M>:<target>` | 轨迹图 | 「场景故事板」 | 两者 | 参与者合法、完成模拟且定向模拟到达 `witness*` 的目标 |
| `composition:<M>` | 组合图 | —（仅 PNG） | 评审 | 每个可运行且编译通过的行为模块 |
| `properties:<M>` | 性质图 | —（仅 PNG） | 评审 | 每个可运行且编译通过的行为模块 |

> [!NOTE]
> `trace:<M>:*` 在交互页分区说明中也统称为「去噪泳道故事板」。在手册正文、评审报告与诊断中统一称「轨迹图」。

## GLOS-3 scope 值域字典

本表列出 14 个操作/判断 skill 与 3 个隔离子代理的 `scope` 值域与示例。

| Skill / Agent | `scope` 类型 | 示例 | 说明 |
|---|---|---|---|
| `ssot-judge` | 元素 fqn / 连接 / 候选担心描述 | `shop.checkout`、`结账与库存并发扣减` | 待判断落点、精度与状态的位置或担心 |
| `ssot-requirement` | 需求编号或新需求原文 | `REQ-12`、`requirements` | 录入新需求、更新归属行或处置需求诊断 |
| `ssot-iterate` | 容器/子系统代码目录 / 提交或分支改动面 / 局部设计说明 | `src/checkout/` | 日常迭代局部勘探与增量分流 |
| `ssot-migrate` | 仓库根路径 / 旧设计文档目录 / 未建入 SSoT 的大型子系统 | `.`、`docs/legacy/` | 存量项目全局 C4 基线勘探与热点分流 |
| `ssot-align` | SSoT 设计目录路径（或局部范围） | `design` | 已有 SSoT 产物按现行规范与工具的声明式对齐审计 |
| `ssot-write-level` | 逻辑视图 id 或待建视图的元素 fqn | `index`、`checkoutView`、`shop.checkout` | 写一层子元素、本层关系与逻辑视图 |
| `ssot-write-deploy` | 部署视图 id | `prodDeploy` | 写部署节点、实例、信任边界与部署视图 |
| `ssot-write-theory` | 理论模块名 | `Money` | 写 `theory/<模块>.vdmsl` 及其解释变体 |
| `ssot-write-contract` | `#contract` 元素 fqn 或 `global` | `shop.checkout.ledger`、`global` | 写契约模块；同步 `.gen/contract*.qnt` 时为 `global` |
| `ssot-write-behavior` | 行为模块名 | `checkout_retry` | 写 `behavior/<模块>.qnt` 及其解释变体 |
| `ssot-verify-structure` | 逻辑视图 id 或部署视图 id | `index`、`prodDeploy` | 盲审 C4 逻辑视图或部署视图渲染图 |
| `ssot-verify-theory` | 理论模块名 | `Money` | 先图后码评审理论模块与 `info` 判断 |
| `ssot-verify-contract` | `#contract` 元素 fqn | `shop.checkout.ledger` | 先图后码评审契约模块与 `info` 判断 |
| `ssot-verify-behavior` | 行为模块名 | `checkout_retry` | 先图后码评审行为模块与回放/轨迹 |
| `ssot:reviewer` | 对应 verify skill 的 `scope` | 同上 4 个 verify skill | 隔离子代理，按指定 verify skill 盲审 |
| `ssot:reader` | 所执行 `ssot-iterate` / `ssot-migrate` 的 `scope` | `src/orders/`、`.` | 隔离子代理，对照现有 C4 勘探代码或文档 |
| `ssot:hotspot` | 仓库或子目录路径 | `.`、`packages/core` | 隔离子代理，运行 `ssot hotspots` 溯源改动热点 |

## GLOS-4 缩写与专有名词表

| 缩写 / 词项 | 全称 / 中文名 | 在 SSoT 中的含义 |
|---|---|---|
| `VDM-SL` | Vienna Development Method Specification Language | 承载理论模块与契约模块的显式/隐式形式规格语言 |
| `PO` | Proof Obligation（证明义务） | VDMJ 与 QuickCheck 为类型、`inv`、`pre`/`post` 与 `law_*` 生成的待证断言 |
| `ITF` | Informal Trace Format | Quint 模拟导出的 JSON 轨迹格式（`.itf.json`），供回放与轨迹图使用 |
| `FQN` | Fully Qualified Name（全限定名） | C4 元素的点分路径（如 `shop.checkout.ledger`），映射契约模块名时将 `.` 改为 `_` |
| `DAG` | Directed Acyclic Graph（有向无环图） | VDM 模块导入图必须满足无环约束，防止循环依赖阻断代码生成 |
| `C4` | Context / Container / Component / Code（C4 架构模型） | LikeC4 结构层采用的逐层放大架构图模型（SSoT 使用前三层加部署视图） |
| `QuickCheck` | 基于性质的随机反例搜索 | VDMJ 侧对 `PO`、`inv`、`pre`/`post` 与 `law_*` 抽样证伪的引擎 |
| `Gherkin` | Given / When / Then 行为规约语法 | 面向读者的 `.feature` 场景规约，可由 `ssot gherkin` 自动派生或在 `explain/` 定制 |
| `AST/IR` | Abstract Syntax Tree / Intermediate Representation | 抽象语法树与中间表示；`ssot explain` 据其计算剥离注释后的版本哈希 |
