# SSoT

[English](README.md) · **简体中文**

## 安装

```sh
npx github:mouriya-s-lab/SSoT
```

在 macOS arm64、Linux x64 或 Linux arm64 上运行上述零参数命令即可完成安装；无 Node 环境可直接运行零参数脚本：

```sh
curl -fsSL https://raw.githubusercontent.com/mouriya-s-lab/SSoT/main/install.sh | sh
```

一次运行会自动按系统语言环境将全部 19 份纯 Markdown skill 装入 `~/.agents/skills/`（中文环境安装中文版 [`skills-zh/`](skills-zh/)，非中文环境安装英文版 [`skills/`](skills/)；可用 `SSOT_LANG=zh` 或 `SSOT_LANG=en` 显式覆盖），并为本机已装 Agent 建立全局技能链接（同时清理历史残留的程序子目录），再将预编译的 `ssot`（内含 LikeC4 与 Quint）下载到 `~/.local/bin/ssot`，并自动运行 `ssot setup` 下载 VDM 检查程序（内含 VDMJ 与 QuickCheck）、渲染程序与 Quint 求值器；运行时不需要 Bun、Node 或 Java。后续重跑同一零参数命令或运行 `ssot setup` 即可同步刷新全局 skill 与配套程序。环境要求与目录说明见 [`setup.md`](skills-zh/ssot/references/setup.md)。

> **双语支持说明：** 本项目原生支持中英双语用户。**英语版 skill（`skills/`）生成英语设计内容更好，中文版 skill（`skills-zh/`）生成中文设计内容也同样更好。** 安装器（`install.sh` / `ssot setup`）与 `ssot serve`、`ssot explain`、`ssot diff` 的默认 `--lang` 均按系统 locale 自动检测（中文环境默认 `skills-zh/` 与 `--lang zh`，其他环境默认 `skills/` 与 `--lang en`）。

`ssot serve` 的可视化工作台依赖 [Artideck](https://artideck.dev)。SSoT 不负责安装 Artideck：请到 Artideck 官网按说明安装，让 `adeck` 出现在 `PATH` 上；`PATH` 缺少 `adeck` 时，`ssot setup` 与 `ssot serve` 都会提示前往官网。页面评论要唤醒主会话，还需在官网为所用 agent 安装 Artideck 集成；`ssot serve` 通过它替启动自己的会话登记。

## 使用流程

SSoT 由已装 skill 的 agent 执行：让它按 `ssot` 开展设计，主会话读核心手册，挑出下一个切片，派发写作与评审，并保持工作台常开。设计目录必须位于 git 工作树内，否则 `ssot` 拒绝运行。

按现状选择起点：

| 现状 | 从哪里开始 | 得到什么 |
|---|---|---|
| 全新系统 | 向 agent 说明需求 | 系统上下文与容器视图；需求原文记入 `requirements.md`；只有通过准入的位置才继续写契约或行为模块 |
| 已有代码，没有设计 | `ssot-migrate` | C4 基线、全局需求，以及按优先级排好的待深入区域 |
| 已有设计，代码或局部方案有变 | `ssot-iterate` | 每项变化归入四类之一：C4 结构、需求、候选 hazard、留在代码 |
| 担心某处有并发、崩溃或数据一致性问题 | `ssot-judge` | 是否需要形式化，以及写在哪一层 |
| 已有 SSoT 设计，要对齐当前手册与工具 | `ssot-align` | 六维审计结果与排好次序的修改工单 |

之后每个切片重复同一循环：

1. **写作**：一张 `ssot-write-*` 工卡只改一个视图或模块，并运行 `ssot gen` 与 `ssot check`。
2. **评审**：全新上下文的 `ssot:reviewer` 独立评审；`blocker` 退回修改，`human-decision` 交给你决定。
3. **提交与呈现**：评审通过并 `git commit` 后，`ssot:presenter` 同步业务语言说明，工作台随之更新。
4. **反馈**：你在工作台上阅读和评论，agent 修改并回复；评论是否解决由你确认。

`ssot status <design>` 给出下一步该做的切片。它报告 `frontier: none` 只说明没有待修的错误或缺失的契约文件，不代表需求已全部覆盖。

默认模式描述业务系统的架构。分析运行时、编译器或类型系统等底层机制时，可明确要求使用 `mechanism-boundary mode`：顶层图只画机制边界内的对象，关键容器展开到组件，元素可附源码路径。

仓库自带一份可以直接检查的示例设计：

```sh
git clone https://github.com/mouriya-s-lab/SSoT && cd SSoT
ssot check skills-zh/ssot/references/example/design
ssot serve skills-zh/ssot/references/example/design
```

## 工作台

`ssot serve <design>` 把设计生成一组可以逐层点开的网页，读者不需要懂形式语言。设计里有对应内容时，页面分为四个导航分区：

| 分区 | 页面 | 能看到什么 |
|---|---|---|
| 系统架构 | 各层 C4 视图 | 系统由哪些部分组成、谁调用谁；点击元素进入下一层或它的业务规则 |
| 部署拓扑 | 部署视图 | 各部分运行在哪里，信任边界在哪里 |
| 业务规则 | 规则依赖全景、模块业务规则、通用数据与计算规则、操作示例、计算示例 | 每个操作的调用前提与结果承诺、数据一致性规则；示例页用具体数据列出允许的结果和会被拒绝的反例 |
| 协作流程 | 协作流程总览与详情、场景回放、违规回放 | 参与者如何配合；回放按泳道逐步展示怎样到达关键场景或触发业务红线，折叠无关步骤，并标出崩溃重启与过期消息 |

- **评论**：评论可以落在具体的节点、箭头或规则卡片上。装有 Artideck 集成时，提交评论会直接唤醒主会话。
- **修改前后对照**：`ssot diff` 写入对照后，页面右上角可在修改前、对比版本与修改后之间切换；设计再次改动后，页面会提示对照已过期。
- **核验状态**：规则页区分已证明、抽样通过、只试了一部分、发现反例与没有核验结果。
- **形式源码**：页面默认只显示业务语言，形式源码与核验明细收在「查看形式源码与核验明细」折叠区内。
- **热更新与降级**：保存设计文件后页面自动重建。某一层编译失败时，只跳过该层及依赖它的页面；结构层失败时保留上一版页面。
- **导出**：架构图可从页面导出为 SVG；`ssot render` 导出架构图与部署图的 PNG。

## 检查流程

`ssot check <design>` 依次完成以下检查：

1. **编译与规则**：编译结构、理论、契约与行为四类文件，核对命名、层级、依赖方向、需求归属，以及 `.gen/` 是否过期。
2. **单模块推演**：用 QuickCheck 为 `proof obligation` 搜索反例，并找出同一输入允许多种结果的定义。
3. **行为模拟**：前面没有 error 时才运行。每个行为模块默认随机模拟 100 条轨迹，每条最多 30 步，逐步检查 `safety`；每个 `witness*` 另做一次定向搜索，默认最多 1,000 条轨迹。随机种子固定，同一份设计每次得到相同的轨迹。
4. **回放**：把轨迹中的每次契约调用交回原样 VDM 规格求值，核对 `pre`、`post`、`inv` 与 `frame condition`。

结论为 `PASS`、`FAIL`，或超过 `--deadline` 仍未做完时的 `INCOMPLETE`。第 2、3 步都是有限搜索：`PASS` 表示在试过的范围内没有发现错误，不等于证明设计正确。`--samples`、`--steps` 与 `--seed` 可调整搜索范围；`--view <V>` 把模拟、回放与推演限制在一个视图涉及的模块内。

---

软件工程中的设计危机通常表现为两个同样失效的极端。一端是自然语言设计文档：架构拓扑、数据表字段、局部重试策略与接口承诺混杂在同一篇散文里，既无法被编译器检验，也无法阻止实现细节渗透，代码一旦演进便沦为过时的注释。另一端是前置的全量形式化建模：在系统动工前用状态机语言完整刻画全局行为并证明安全性质，却违背了工程演进的基本事实——任何形式化验证都以验证对象的稳定为前提，而在业务探索期与设计早期，模型本身恰恰是最不稳定的假设。

在系统演进出清晰边界、暴露出真正反复修补的复杂度热点之前，业务划分尚在调整。此时若强行将整个系统塞进状态转移模型，所有形式化推导都建立在脆弱的猜测之上；业务认知一旦修正，状态空间与证明便全盘作废。反之，若因早期认知不稳定而彻底放弃形式化约束、退回自然语言，系统边界又会立刻失去机器可检验的准绳。

解开这一死结的切入点，是承认软件系统中**不同层次的认知具有截然不同的半衰期**，并按认知稳定的先后次序，将建模与验证拆解到三种不同的载体上：

最先稳定的是**宏观拓扑与权威归属**——系统由哪些运行单元组成、哪一处是某类事实的唯一 `source-of-truth store`、信任边界落在何处。这些划分是一切形式化契约的宿主，但只能在 `container` 或 `component` 粒度上截断（绝不下探到代码层），且其合理性依赖对领域角色的定性，必须借由层级信息隐藏与视觉密度来审视（**LikeC4**）。其次稳定的是**单个底层边界上的 `safety constraint`**——一个 `contract module` 对外暴露哪些 `exported operation` / `exported function`、守住哪些不可违背的数据 `invariant` 与 `pre`/`post`。这一层直接替代传统的模块设计文档，前提是规格语言必须在一阶逻辑谓词之外原生支持 `intentional underspecification`，允许对未定的内部结构与可替换实现机制保持 `opaque`（**VDM-SL**）。最后稳定的才是**跨边界的串并行动态组合**——并发竞争、异步消息乱序与进程崩溃恢复几乎全部发生在模块与模块的交界处；只有当单个 `contract module` 的不变量经过验证站稳之后，才针对确有交错风险的边界接入 `behavior module`，在有界模拟与跨层轨迹 replay 中检验各边界规则在组合下是否自洽（**Quint**）。

SSoT（Single Source of Truth）将这三层载体组织为 `top-down DAG` 单向生成与验证链，并严格执行 **`selective formalization`**：系统中的任何位置默认只停留在架构图上的一个框或一根箭头。只有当某处存在具体的 `falsifiable hazard`（源于需求或 git 历史 `ssot:hotspot` 溯源）、仅凭 C4 边界与常规编译无法定位、且向下 `formalize` 确实能揭露某类非法值、错误模块或交错缺陷时，才向下展开一层；模型精度严格收敛于挡住该 hazard、兑现该需求或覆盖热点故障边界所需的最小区分，无关之处保持 `intentional underspecification`。

设计阶段工具要帮人界定的，是每个被问到的问题所处的 **`specification determinacy`**（3 类 4 态），各自对应不同写法与消除责任：

| `specification determinacy` | 含义 | 写法 | 由谁消除 |
|---|---|---|---|
| `determined` | 单一解释、唯一允许值 | 显式函数体、`struct` 结构、唯一确定调用后状态的 `post` | 设计期已消除 |
| `underspecified`（`implementation-defined`） | 单一解释、多解，每个实现构建期固定选一 | 仅写 `pre`/`post` 的隐式函数、`token` 类型、`FnGraph_<fn>` | 实现者，构建期 |
| `underspecified`（`nondeterministic`） | 单一解释、多解，每次调用均可不同 | 隐式操作与带 `or` 的 `post`；行为中每步 `nondet` | 永不消除，调用方对每种取值均须成立 |
| `vague` | 设计者在多种候选 `precisification` 之间尚未选定 | `precisification family`（`supervaluation`）：`@<precisification>` 变体文件族；未写出的需求摘录标为 `unformalized` | 用户，设计期 `resolve` 删掉落选变体 |

严禁将 `vagueness` 压成 `underspecification`（写 `token` 会把“由人裁决”偷换为“由实现者任选”），也不猜一个值写死为 `determined`。检查器对 `determined` 求值与验证 `PO`；对 `underspecified` 在有限的候选输入中搜索反例与多解，写明试过的范围，不把未找到反例当作证明；对 `vague` 逐个 `precisification` `materialize` 检查并标出仅在部分 `precisification` 出现的诊断；评审判断每份自由是否有意给出、`vague` 是否如实写成 `precisification family`；人只做选择。设计改动后，`ssot changes --base <rev>` 将每处改动分类为 11 项英文 `ChangeKind`（`refinement`、`weakening`、`equivalent`、`sampled-equivalent`、`incomparable`、`breaking`、`inconclusive`、`precisification-resolved`、`precisification-added`、`added`、`removed`），并列出受影响的下游模块。

---

## 一、结构层（LikeC4）：为什么架构图不能按代码审查的方式审核

形式化契约不能脱离宿主单独存在。在写下任何 `pre` 或 `inv` 之前，必须先界定契约归属于哪一个架构单元。然而，在宏观层面决定“什么应当单独成为一个框”，本质上是一次无法用语法规则预先形式化的 `architectural role classification`：这个区块究竟是独立运行的操作系统进程（`container`），容器内部隐藏在接口之后的功能模块（`component`），还是某类核心事实的持久化 `source-of-truth store`（`store`）？例如，当系统通过托管外部服务读写核心业务记录时，若仅按网络调用表象将其标为外部系统（`#external`）而非本系统的 `store`，权威归属、读写方向与容错边界就会全部扭曲。

SSoT 早期曾尝试用类似代码审查的方式审核 LikeC4：让评审者读取 `.c4` 源码、需求清单以及工具导出的 Markdown 文本评审包。三次实测失败直接表明架构图无法用代码或文本审查把关，并迫使结构验证全面转向 **`diagram-only review`**。

第一，源码与文本审查会把架构图推向“文字垃圾回收站”。评审者审阅 `.c4` 文本时，注意力会滑向文字逻辑是否完备，迫使作者往 `description` 里堆砌引文、需求编号与运行统计：实测中单个元素 `description` 被撑到 768 字符以上，示例 `checkout.c4` 的 `ledger` 单个框被挂上 22 个需求编号，甚至出现跳过容器层切出 84 个组件、靠 23 条 `callback` 绕过无环检查的畸形模型。文本里看似“编译全绿”，经无头浏览器渲染后画布宽达 6,887px 至 11,927px，根本无法作为架构图阅读。

第二，为配合文本审查发明的机械规则反而会诱发错误架构。早期盲评实验中，逐层文本审查不仅漏检了删边突变，还产生高达 `0.413 条/层` 的误报率；当工具新增机械规则强迫父边必须有同向子边时，建模代理直接捏造出穿透 `Inventory` 契约边界的错误依赖以消掉报错，而语法检查与文本规则全部放行。

第三，源码完全掩盖渲染层的真实信息缺失。切换为仅向评审者提供 `ssot render` 导出的 PNG 图片且严禁看 `.c4` 源码的 `diagram-only review` 后，第一轮看图即当场抓出 7 项源码审查看不见的缺陷：顶部标题栏缺失、部署图组件关系被折叠成 `[...]` 箭头、`global style` 在部署视图静默失效，以及静态箭头文案直接暴露跨连接时序混入结构。

因此，SSoT 将结构验证彻底切开：确定性编译器（`ssot check`）守住形式底线——强制仅使用五种 C4 元素（`actor`、`system`、`container`、`store`、`component`，不向代码层下钻，`store` 不展开）、外部系统只能是顶层 `system`，且仅当其中有本设计拥有的部件（标 `#owned`）或本设计元素直接接入其部件时才可展开（`struct.external`）、非叶子元素须至少有一个 `view of` 且全部视图合起来画出每个子元素及其关系（`struct.views`）、一张图画出的关系不得超过 30 条（`struct.view-size`），并禁止在结构槽位中泄漏 VDM/Quint 标识符（`struct.vocab-leak`）；而结构评审（`ssot-verify-structure`）严格执行 `diagram-only review`。LikeC4 的层级信息隐藏（`view of`）将 `information hiding` 与跨层耦合守恒转化为直接可见的几何约束：每层视图隐去下层细节，父框的每条进出箭头在下钻后均须可见承担者，独立评审代理（`ssot:reviewer`）在无源码、无诊断条件下按序审图，图上读不懂或出现 `visual occlusion` 一律判为结构缺陷。

---

## 二、理论与契约层（VDM-SL）：以支持 `intentional underspecification` 的一阶逻辑替代模块设计文档

当结构图上的叶子元素通过 3 项 `formalization admission criteria` 并标记 `#contract` 时，对应的 `contract module` 直接替代传统模块设计文档。自然语言文档、DDD Schema DSL、Z/Alloy 与证明驱动验证器在处理“模块边界该写什么、不该写什么”以及接入单向生成与 replay 链时都会遇到掣肘。

模块内部绝大多数代码机制，只是维持某条外部可观察不变量的手段。两个模块经缓冲通道交接任务时，实现层可以加写端互斥锁、读端互斥锁或采用无锁原子队列；同步原语本身绝不应进入规格——只要外部端口观察到的输入输出关系不变，锁的形态与位置可随时替换；把锁写进模型既在重复验证成熟范式，又会将特定实现固化为 **`implementation bias`**（Cliff Jones 1990）。设计唯一应当锁死的，是模块操作对外承诺的结果关系与数据 `invariant`。

| 载体类型 | 作为模块边界规格的局限 |
|---|---|
| 自然语言设计文档 | 无语法边界，易混入锁、重试、缓存与临时字段；无法类型检查或反例求值，随代码演进静默失效 |
| DDD 工具 / Schema DSL | 本质是结构化字段清单，迫使早期展开存储布局，缺乏一阶逻辑谓词与集合/映射代数陈述 `invariant` |
| 证明驱动验证器（Dafny / Lean / Event-B） | 虽可语法留白（`{:axiom}`、`sorry`、未证 PO），但在工作流中被视为待清零警告，推着作者补全证明并把同步机制与算法写回规格 |
| Z（经 ProB / ProZ 执行） | 需经 LaTeX 提取、Fuzz 类型检查再译至 B，强制固定结构且缺泛型定义，难以作为单向生成与 replay 的求值后端 |
| Alloy | 擅长关系逻辑有界反例搜索，但缺带 `frame condition`（`ext rd`/`wr`）的隐式操作与 `is not yet specified`；记录与 `union type` 难以 1:1 映射至 Quint 静态类型 |
| **VDM-SL（SSoT 理论与契约载体）** | **在完整一阶逻辑（$\forall, \exists$）与集合/序列/映射代数之上，原生支持 `intentional underspecification`（`token`、`is not yet specified`、隐式操作）与反例搜索（VDMJ + QuickCheck，`MAYBE`/`UNPROVED` 不报错）** |

SSoT 选用 VDM-SL，正在于它在数学精确性与 `intentional underspecification` 之间的平衡，且其语法直接区分 `specification determinacy`：显式体与唯一后态 `post` 为 `determined`，隐式函数与 `token` 为 `implementation-defined`，带 `or` 的隐式操作为 `nondeterministic`。在同一份 VDM-SL 载体中，SSoT 严格分离两种模块角色（不新增第四种形式载体）：

- **`theory module`（`design/theory/<M>.vdmsl`）**：可选的无状态、无操作值代数（`types` + `inv`、`values`、纯 `functions` 与经 QuickCheck 检验的代数定律 `law_*`；零 `state`、零 `operations`、不绑定 C4 元素）。仅在某个 `falsifiable hazard` 横跨多个模块且无单一运行时持有者时引入（如组合图 DAG 折叠、物理布局推导），避免跨模块领域代数退化为 Michael Jackson 警示的 **`fudge factor`**（`caller-asserted boolean predicate`），也不必在 C4 捏造假组件。`single-owner`（`module-local type`）身份与枚举留在对应 `contract module`；仅从契约导出签名或 `state` 传递可达的 `theory` 类型才执行 **`on-demand lowering`** 进入 `.gen/contract.qnt`，未到达的 VDM 独有类型自动跳过；`opaque type` 按是否有显式非递归构造函数区分 **`constructor-argument lowering`** 与 **`underlying-type lowering`**（最常见为 `uninterpreted token`: `token -> str`）。
- **`contract module`（`design/contract/<fqn>.vdmsl`）**：与底层叶子 `#contract` 元素严格 1:1 对应。`exported operation` 与 `exported function` 定义模块边界，`module state` 保存跨调用持久化的源头事实（如 `checkout_inventory` 记录 `released` 集合，唯一原因是 `reserve` 的 `post` 承诺在释放后拒绝晚到请求，而非追踪订单阶段）；`ext rd`/`ext wr` 声明 `frame condition`；模块间严格遵守无环依赖（`vdm.import-cycle`）与 `foundation-to-domain acyclic dependency`（`theory ← foundation/store contract ← #business contract`，`contract.layering`）。

无关身份与载荷保持 `opaque` `token`，未受约束操作写 `is not yet specified`，不预建无关 `state`；需要守住的边界写入隐式操作的 `ext`、`pre`/`post` 与 `state inv`，同时工具硬拒绝过程式实现体（`dcl`/`:=`/循环，`contract.body`）、超限参数（`arity` limit `≤ 4`，`spec.arity`）与直接应用隐式函数（`spec.implicit`，应改用 `post_<fn>(args, result)`）。工具还比较一个类型能写出多少种字段组合、`inv` 允许其中多少种：互斥或联动的事实若散在并列的映射、集合或可选字段里，必须合成一个 `union type`（`spec.illegal-states`）。设计未选定的 `vague` 点写成 `@<precisification>` 文件族；在 `theory/` 放 `precisification family` 成本最低，不同 `precisification` 在同一输入下求得的不同结果即直接区分证据。

为防止留白退化为空壳，SSoT 将模型检查与取值推演分开：有模型 error 的模块及 `import` 它的模块不做推演（`po.blocked`）。SSoT 不要求穷尽证明每条 `proof obligation (PO)`（未证明亦未证伪的 `PO` 报 `po.inconclusive`，写明候选输入总数、已试数与满足前提数，属 `epistemic unknown`，仅作评审提示；找到反例才报 `po.failed` error；同输入允许多解报 `spec.loose`，附 `non-uniqueness witness pair`，属 `semantic underspecification`），而是强制执行两项判据：**Sufficiency（$W, S \vdash R$）**要求规格 $S$ 结合外部世界 `domain assumption` $W$ 推出目标需求 $R$，且每条 `pre`/`post`/`inv`/`law_*` 均通过 `ssot eval` 核对拒绝具体违反实例；**`bias-free`**要求 `module state` 中的每处区分都存在 `behavioral observer`，不可观察的阶段枚举或进度标志一律当作 `implementation bias` 剔除。

---

## 三、行为层（Quint）：用 `orthogonal state decomposition` 检验跨边界并发与崩溃组合

单个 `contract module` 的不变量站稳后，系统最隐蔽的故障往往出现在**多个模块的交界处**：进程半途崩溃重启、在途异步请求晚于关闭信号到达、并发流程修改同一份权威事实。

常见的并发建模习惯是为实体定义全局阶段枚举并编写状态迁移表（$S_1 \to S_2 \to S_3$）。TLA+ 与 Quint 本身将状态定义为全部变量的赋值，并不要求阶段枚举；缺陷出在**用阶段标签编码进度**：控制流标签只是空洞标识符，既不解释系统凭什么到达该位置，也不携带上游操作交出的凭据与不变量；一旦叠加分布式正交维度（崩溃即失的 `participant-local state`、跨崩溃留存的 `in-flight message channel`、持久化的 `contract state variable`、进程重启代次 `epoch`），笛卡尔积迁移表立刻组合爆炸。

剥离人为阶段标签后，真实状态本质上是**不同生命周期维度上持有的 `causal token` 及其满足的契约不变量**。受 Di Lavore 等人开放迁移系统反馈代数（*Span(Graph): a Canonical Feedback Algebra of Open Transition Systems*，arXiv:2010.10069）启发，SSoT 第三层采用静态类型化的 **Quint** 按 **`orthogonal state decomposition`** 组织 `behavior module`：

- 每个 `contract state variable` 使用 `.gen/contract.qnt` 生成的状态类型并初始化为 `<Alias>::initial`（`behavior.init`），仅在对应 `Call variant` 步骤变动，其余步骤遵守 **`stuttering invariance`**（`behavior.call`）。
- 进程内步骤通过 `causal token`（`handoff set`）构成 **`causal step chaining`**，前一步交出的值即下一步使能守卫；跨崩溃留存的在途请求归入独立 `in-flight message channel`（`message soup`）；进程崩溃被建模为递增 `epoch_<id>`、清空 `participant-local state` 并保留持久化契约状态与在途消息的 `environment actor`。

因为 VDM-SL 隐式 `post` 是前后状态数学关系，而 Quint 模拟需要可执行状态转移，`ssot check` 在运行有界模拟（验证 `observable state` 上的 `val safety`，并通过 `val witness*` `reachability witness` 防止 `vacuous pass`）后，自动将 ITF trace 中的每次契约调用**回放至原样 VDM 规格由 VDMJ 求值**，逐歩核验 `pre`、`post`、`inv` 与 `frame condition`（`replay.*`）。同时全量检查强制 **`zero dead-action closure`**（`step` 分发中 0 次命中的 `dead action` 报 `behavior.dead-action`），外围未建模子系统须经 `environment abstraction` 简化为每步 `nondeterministic environment` 或单调 `message soup`，严禁写成 `operational clone` 或制造 `environment complexity inversion`。

行为侧使用 VDM 函数时严格按 `specification determinacy` 分流：`determined` 显式函数由 `ssot gen` lower 为 `pure def`/`pure val` 直调（无法 lower 报 `gen.function` info，`law_*` 仅由 QuickCheck 验证）；`implementation-defined`（隐式函数、`is not yet specified` 或不可 lower 显式函数）使用生成的 `FnGraph_<fn>` 类型声明 `finite function graph` 变量，在 `init` 选定并在整条 trace 内保持恒定，replay 逐项校验（违者报 `replay.fn-graph`）；`nondeterministic` 对端回复则每步独立 `nondet`。

---

## 四、双向隔离防火墙与可组合 Skill 体系

将 LLM 引入形式化工程时，首要威胁是**双向受众与上下文污染**：入站若让设计会话直读业务代码与 git diff，表字段、锁、重试参数与临时补丁会立刻污染规格；出站若让写形式规格的主会话兼职给非形式化读者写中文导读，又会逼出满仓生造伪译与两头不沾的黑话。

SSoT 确立了**严格对称的双向隔离防火墙**：

```text
存量代码 / 旧文档 / Git 历史
   ──▶ [入站防火墙] ssot:hotspot + ssot:reader（滤除表字段/锁/重试/调用栈）
   ──▶ [纯形式化核心] 主会话 + ssot-write-* + ssot:reviewer（100% 精确英文形式化原词，仅读写 .c4/.vdmsl/.qnt/requirements.md）
   ──▶ [出站防火墙] ssot:presenter + ssot-present + explain.jargon=0（单向去专业化，仅写 explain/** 与 diff/**）
   ──▶ [人类可视化工作台] 主会话独占常驻 ssot serve（默认只显示业务自然语言，形式源码与核验明细折叠在页面底部）
```

1. **入站隔离（`ssot-iterate` / `ssot-migrate` + `ssot:hotspot` + `ssot:reader`）**：主会话不接触业务代码、配置、旧文档或 git 历史。`ssot:hotspot` 运行 `ssot hotspots` 反推高频文件 → 修复 commit → issue/PR；`ssot:reader` 执行 **`dual-signal triage`**（`churn-hotspot` + 三类 `architectural locus`：`source-of-truth store`、跨模块 `value algebra`、`fault/concurrency boundary`），当场拦截实现细节与常规 CRUD。
2. **规格与实现单向隔离 + `context-isolated review`（`ssot:reviewer`）**：所有写作与评审不读代码与测试；每个切片由全新 `ssot:reviewer` 独立盲审（结构切片仅看 `ssot render` PNG 做 `diagram-only review`；理论、契约、行为直审源码、作用域诊断与 `ssot eval`），首步执行 `minimal-admission` 与 `anti-overmodeling & anti-scope-creep` 审计，给出 4 级英文 `verdict`（`blocker` / `non-blocking` / `tooling-bug` / `human-decision`）。
3. **存量手写概念提纯**：存量逆向同样受第七节的永久边界约束，不做自动源码转译，也不做模型—代码一致性回验。存量候选规则须通过 5 项 **`abstraction & de-biasing checks`**（`boundary vocabulary`、`observational equivalence`、`nondeterministic relaxation`、`requirement provenance`、`accidental/legacy coupling isolation`）；`candidate legacy invariant` 严禁 AI 擅自写死或丢弃，须输出带 `positive/negative witness pair` 与 `minimal distinguishing trace` 的审核单交用户拍板。
4. **出站隔离（`ssot:presenter` + `ssot-present` + `explain.jargon`）**：形式切片通过评审并 `git commit` 后，主会话派发 `ssot:presenter`（不授源码修改权，严禁启停 `ssot serve`），仅经 `ssot explain write`/`prune` 与 `ssot diff` CLI 将形式语义单向转译为彻底去专业化的业务表达落盘至 `<design>/explain/**` 与 `<design>/diff/**`，由 5 类禁词防火墙（`explain.jargon = 0`）把关；主会话常驻的 `ssot serve` 自动热更新呈现给人类读者。

全部 15 张工卡顶部均声明 6 栏英文接口表（**`Input`、`Read`、`Write`、`Run`、`Output`、`Escalate`**）。5 张写作工卡在交付前通过 `ssot check <design> --view <V> --guard-base <start-rev>` 执行 `write-scope guard`，`ssot-migrate` 用同一命令核对 C4 基线的改动范围；发现上游缺失或错位时严禁越权修补，必须 `escalate` 回上游切片。

---

## 五、单向验证链、双向隔离与仓库概览

### 三层载体与 `top-down DAG` 单向生成链

| 层 | 载体 | 文件 | 回答什么 |
|---|---|---|---|
| Structure | LikeC4 | `design/structure/*.c4` | C4 逐层放大架构图：`actor`、`system`、`container`、`store`、`component`、调用方向、部署与信任边界 |
| Theory & Contract | VDM-SL | `design/theory/<M>.vdmsl` 与 `design/contract/<fqn>.vdmsl` | `theory module`：跨模块无状态值代数、类型 `inv`、纯函数与 `law_*`（零 `state`/`operations`，不绑 C4）；`contract module`：叶子 `#contract`（1:1）的 `exported operation`/`function`、`module state`、`frame condition` 与 `pre`/`post`/`inv` |
| Behavior | Quint | `design/behavior/<M>.qnt` | 围绕单个 `falsifiable hazard` 的 `orthogonal state decomposition`、`causal step chaining`、崩溃 `epoch_<id>`、`safety` 与 `reachability witness` |

```text
LikeC4 (structure/*.c4) ──gen──▶ .gen/structure.json（元素树、视图、#contract 叶子与模块名）
                                     │ 1:1 #contract 叶子 ↔ contract/<fqn>.vdmsl
VDM theory (theory/<M>.vdmsl，纯类型/inv/值/函数/law_*，零 state/operations，不绑 C4)
  │ import（无环：theory 只可 import theory；contract 遵守 foundation-to-domain acyclic dependency）
  ▼
VDM contract (contract/<fqn>.vdmsl) ──gen──▶ .gen/contract.qnt（contract state/Call、on-demand lowering 可达理论类型、FnGraph_<fn>、可 lower 显式函数；只读）
                                     │ import
Quint behavior (behavior/*.qnt) ──replay──▶ ITF trace 中每次 Call 与 FnGraph_<fn> 在原样 VDM 中求值检验 pre / post / inv、frame condition 与函数值
```

需求清单 `design/requirements.md` 独立于三层载体：每条需求为顶层 `- REQ-<n> <text>` 原文列表项，下挂英文 `traceability allocation` 行（`- all: <targets>` 或 `- "<verbatim excerpt>": <targets>`），`allocation target` 取 `structure`、`theory`、`contract`、`behavior`、`code`、`unformalized`：

```markdown
- REQ-7 买家可以取消订单，取消后库存要释放，取消结果要通知买家
  - "库存要释放": contract, behavior
  - "通知买家": unformalized
```

需求编号仅紧贴附着在真正施加约束的 VDM/Quint 声明上方，严禁 `vacuous tagging`（`requirement.anchor`）；`traceability allocation` 与载体锚点双向校验（`requirement.allocation`）。完整示例见 [`skills-zh/ssot/references/example/`](skills-zh/ssot/references/example/README.md)，文献出处见 [`sources.md`](skills-zh/ssot/references/sources.md)。

### `precisification family`（`supervaluation`）

尚未选定的 `vague` 设计点写成 `@<precisification>` 变体文件（`<base>@<precisification>.<ext>`），适用于 `structure/`、`theory/`、`contract/`、`behavior/` 与 `explain/`（`requirements.md` 全员共用，建变体报 `precisification.name`）。工具为每个 `precisification` 独立 `materialize` 完整设计：

- `ssot check` 与 `ssot status` 自动逐个 `precisification` 运行并合并同位诊断（附 `[all precisifications]` 或 `[precisifications: ...]`）；传 `--precisification <name>`（短别名 `--prec <name>`）可只查单个。
- 多个独立分歧点相乘成一组时，工具在 `materialize` 之前就报出；独立选择达到 3 个或 `precisification` 超过 6 个为 error，`check`、`status` 与 `gen` 到此停止。
- `ssot gen` 自动生成 `.gen/structure@<name>.json` 与 `.gen/contract@<name>.qnt` 并清理陈旧文件。
- `ssot render`、`ssot serve`、`ssot eval`、`ssot gherkin`、`ssot explain` 与 `ssot diff` 必传 `--precisification <name>`（或 `--prec <name>`）。
- 用户选定后执行 `resolve`：删掉落选变体，仅剩一个时重命名为共用文件并重跑 `ssot gen`；`ssot changes` 分别定类为 `precisification-resolved` / `precisification-added`。

### 69 项诊断

`ssot check` 诊断分三级：**`error`**（必修）涵盖编译、`requirement.{format,allocation,anchor}`、`precisification.{name,cartesian-product}`、`struct.*`（含 `struct.vocab-leak`）、`theory.module`、`contract.{module,layering,body}`、`vdm.import-cycle`、`po.failed`、`gen.{unmappable,names,stale}`、`spec.{implicit,arity,illegal-states}`、`behavior.{names,spec,witness,call,assume,run,participant,dead-action,init}` 与 `replay.{pre,post,inv,eval,incomplete,fn-graph,frame,initial}`；**`warning`** 不阻断，含 `po.blocked`（模块因模型 error 未做推演）、`spec.split-record`（键恒相同的并列映射）、`spec.illegal-states`（非法组合不多于合法组合时）、`po.inconclusive`（未试完或未运行，且有 `variant` 未覆盖时）、`behavior.nonlocal-read`（`participant` 直读从未调用过的契约 `state`）与 `precisification.{duplicate-variant,partial-coverage,cartesian-product}`（变体重复、缺共用文件、少量独立分歧点相乘），仅 `resource.deadline`（carrier `runtime`）令退出码为 `3`；**`info`** 交评审逐条判断，含 `hint.*`（`hint.requirement-unallocated` 等）、`gen.function`、`replay.outcome`、其余 `po.inconclusive`（`epistemic unknown`）与 `spec.loose` / `spec.loose-incomplete`（`semantic underspecification`）。

### Skill 树与 4 个隔离子代理

（下表链接指向中文版 `skills-zh/`；英语版结构完全对称，位于 [`skills/`](skills/)。）

| 层 | Skill / Agent | 职责 |
|---|---|---|
| 核心 | [`ssot`](skills-zh/ssot/SKILL.md) | 核心操作手册：`specification determinacy`、`top-down DAG`、双向隔离边界、`selective formalization`、切片程序与诊断处置；主会话另读 [`orchestration.md`](skills-zh/ssot/references/orchestration.md)（路由、派发与预览） |
| 判断与准入 | [`ssot-judge`](skills-zh/ssot-judge/SKILL.md)、[`ssot-requirement`](skills-zh/ssot-requirement/SKILL.md)、[`ssot-iterate`](skills-zh/ssot-iterate/SKILL.md)、[`ssot-migrate`](skills-zh/ssot-migrate/SKILL.md)、[`ssot-align`](skills-zh/ssot-align/SKILL.md) | `formalization admission criteria` 与 `abstraction & de-biasing checks`、需求 `traceability allocation`、日常迭代与存量迁移 `dual-signal triage`、已有 SSoT 六维对齐审计 |
| 载体 | [`ssot-c4`](skills-zh/ssot-c4/SKILL.md)、[`ssot-vdm`](skills-zh/ssot-vdm/SKILL.md)、[`ssot-quint`](skills-zh/ssot-quint/SKILL.md) | 三大形式载体的写法、`on-demand lowering` 与诊断判断 |
| 写入 | [`ssot-write-level`](skills-zh/ssot-write-level/SKILL.md)、[`ssot-write-deploy`](skills-zh/ssot-write-deploy/SKILL.md)、[`ssot-write-theory`](skills-zh/ssot-write-theory/SKILL.md)、[`ssot-write-contract`](skills-zh/ssot-write-contract/SKILL.md)、[`ssot-write-behavior`](skills-zh/ssot-write-behavior/SKILL.md) | 编写单个 C4 层级、部署视图、`theory module`、`contract module` 或 `behavior module` 切片 |
| 评审 | [`ssot-verify-structure`](skills-zh/ssot-verify-structure/SKILL.md)、[`ssot-verify-theory`](skills-zh/ssot-verify-theory/SKILL.md)、[`ssot-verify-contract`](skills-zh/ssot-verify-contract/SKILL.md)、[`ssot-verify-behavior`](skills-zh/ssot-verify-behavior/SKILL.md) | 由 [`ssot:reviewer`](skills-zh/ssot/agents/ssot-reviewer.md) 执行 `context-isolated review`（结构为 `diagram-only review`，其余审源码与 `ssot eval`），守住 `minimal-admission` 与 4 级英文 `verdict` |
| 出站呈现 | [`ssot-present`](skills-zh/ssot-present/SKILL.md) + [`ssot:presenter`](skills-zh/ssot/agents/ssot-presenter.md) | 出站隔离子代理：只读形式载体，经 `ssot explain`/`ssot diff`/`ssot gherkin` 生成去专业化人类呈现层并确保 `explain.jargon = 0` |
| 入站勘探 | [`ssot:hotspot`](skills-zh/ssot/agents/ssot-hotspot.md)、[`ssot:reader`](skills-zh/ssot/agents/ssot-reader.md) | 入站隔离子代理：反推 git 热点并滤除业务代码实现细节 |

### CLI 命令

`ssot --help` 与 `ssot <command> --help` 输出完整用法、选项、参数校验与退出码：

| 命令 | 作用 |
|---|---|
| `ssot setup` | 同步全部 19 份全局 skill，下载 VDM 检查、渲染与 Quint 求值程序，并核对 `PATH` 指向本 `ssot` |
| `ssot gen` | 从结构、理论与契约源文件重新生成 `.gen/structure*.json` 与 `.gen/contract*.qnt` |
| `ssot check` | 全量或 `--view <V>` 切片检查（支持 `--guard-base <rev>` 越界核对与 `--prec <name>`） |
| `ssot render` | 仅编译 LikeC4 并导出 C4 逻辑视图与部署视图 PNG，供 `diagram-only review` |
| `ssot serve` | 主会话独占：启动去专业化 Artideck 人类工作台并热更新（`--lang zh\|en`，按系统 locale 自动检测；`--prec <name>`） |
| `ssot gherkin` | 从编译后的模块与 `explain/` 派生 Gherkin 规约 |
| `ssot explain` | 维护业务语言说明：只读的 `check` 主会话也可运行；`write <theory\|contract\|behavior>` 与 `prune` 由 `ssot:presenter` 专用，写入须通过 `explain.jargon` 门禁 |
| `ssot diff` | `ssot:presenter` 专用：`--base <rev> --plan --json` 探测差异并以三态 `{removed, added, changed}` 落盘 `design/diff/` |
| `ssot eval` | 在原样 VDM 规格中求值（构造反例、核对显式函数 `test oracle` 与 `law_*`） |
| `ssot status` | 全量检查并输出结构化 `frontier`（`{kind, skill, target, reason}`，支持 `--json`） |
| `ssot changes` | 对比 `--base <rev>` 分类 11 项英文 `ChangeKind` 并列出受影响下游 |
| `ssot hotspots` | 统计高频改动文件与协同改动对，反推修复 commit 与 issue/PR |

---

## 六、开放的领域问题

SSoT 当前验证链闭合了从宏观拓扑、单模块 `safety constraint` 到单 hazard 并发组合的单向闭环，但以下问题仍属开放研究域（背景文献见 [`sources.md`](skills-zh/ssot/references/sources.md)）：

- **跨层 replay 是有界安全性精化，而非全状态空间精化证明：** 在行为层，`contract state variable` 通过 `behavior.call` 在非本模块 `Call` 步骤保持 `stuttering invariance`，再由 `replay.*` 对采样 trace 逐调用核验 VDM `pre`/`post`/`inv` 与 `frame condition`。这构成采样轨迹上的有界安全性精化检验，而非全可达状态空间完备证明；隐式操作的 `post` 仍需在 Quint 侧手写可执行状态推进并靠 replay 兜底。
- **活性、公平性与最终收束的盲区：** 许多跨边界 hazard 本质上是活性（liveness）性质——崩溃重启、取消或撤回后在所有合理调度下*最终*收束。当前 `safety` + `reachability witness` 无法排除无限重试、饥饿或活锁；活性组合依赖显式公平性假设与 machine-closure。
- **行为层跨 hazard 组合与开放子协议复用：** 多个 Quint `behavior module` 之间的组合，以及将共用交互模式抽为可独立验证的开放子协议（分离内部状态与外部通道、经外包环境夹具封闭验证后再组合并保性质），仍是开放问题。

---

## 七、永久边界：只做模型—测试对齐，永远不做模型—代码对齐

SSoT 验证的是设计模型自身的单向自洽。它与生产代码的关系是一条贯穿全生命周期的永久边界：从零正向设计、日常迭代维护与存量逆向中，SSoT **永远不做任何形式的模型—代码对齐，永远只做模型—测试对齐**。模型—代码对齐包括代码 1:1 形式化证明、从模型生成代码、从源码提取模型、模型—代码一致性回验，以及把规格绑定到代码类型或 AST 的精化关系。缺少这些能力是设计决定，不是待补齐的缺口。

这条边界有两条根本依据：

1. **软件设计只能设计外部可观察行为，绝不应该设计代码实现。** 规格只锁定外部可观察的结果关系与 `invariant`（做什么），数据结构、同步原语、缓存、重试与调度（怎么做）归实现者决定。任何机械化的代码对齐都要求规格指明代码的内部结构，从而把设计规格变成对实现的规定。黑盒契约测试、BDD 验收测试与故障注入集成测试只观察外部行为，观察面与 SSoT 抽象边界同构。
2. **形式规格语言与工程编程语言的类型系统永远存在结构性偏差。** VDM-SL 的有限集合、数学映射、带一阶谓词的 `inv` 子类型、不透明 `token` 与非确定 `union type` 在主流工程语言中没有等价类型。这种偏差来自两类语言的不同用途，不会因翻译层变得可靠而消失；代码级类型绑定要么削弱规格，要么约束实现。测试边界只需极薄的适配器绑定身份、输入与关系型 `test oracle`，不要求两侧类型对应。

因此，黑盒测试规格是唯一不破坏实现自由、不引入 `implementation bias` 的对齐面。测试运行在真实代码上，还能暴露代码证明覆盖不到的 `domain assumption` 失效、规格遗漏、集成偏差与性能退化。`ssot gherkin` 是模型—测试对齐已有的第一步。

SSoT 持有的是带 `intentional underspecification` 的局部设计规格（`token`、`is not yet specified`、隐式 `pre`/`post`、`po.inconclusive`、`spec.loose` 与单 hazard 行为模型），其 **`specification determinacy`** 可无损投影为测试规格：

| `specification determinacy` | 在测试规格中的落点 |
|---|---|
| `determined`（显式函数、唯一 `post`） | 确定性期望值断言 |
| `implementation-defined`（`token`、隐式 `pre`/`post`、`law_*`） | 关系型 `test oracle` 与代数性质断言——不限定实现挑哪个值，只裁决结果满足 `post` 与定律 |
| `nondeterministic`（隐式操作 `or` 分支、崩溃与乱序 `environment actor`） | 对端桩与故障注入矩阵——驱动被测系统覆盖全部可观察 `result variant` 与故障场景 |
| `vague`（`precisification family`） | 区分输入与待定验收边界——在用户 `resolve` 前显式标出依赖决策的测试分支 |

沿这条边界，SSoT 下游将直接从形式载体导出三类高信号测试规格：源自操作示例的契约边界与负向测试矩阵、源自 `theory module` 类型 `inv` 与 `law_*` 的属性测试（PBT）约束与定律断言，以及源自 Quint 最短因果切片 ITF trace（含 `epoch_<id>` 崩溃断层与旧代次在途消息）的确定性并发与故障注入测试剧本。

---

## 八、开源协议

SSoT（包括 CLI、原生渲染程序、VDM 桥接程序、Skill 手册与基准测试套件）采用 **GNU Affero General Public License v3.0 or later（`AGPL-3.0-or-later`）** 开源协议，完整条款见 [`LICENSE`](LICENSE)。

- **用户设计产物不受传染：** 用户使用 SSoT 编写的设计规格文件（`.c4`、`.vdmsl`、`.qnt`、`requirements.md`、`explain/`、`diff/`）以及由 `ssot gen`、`ssot render`、`ssot gherkin`、`ssot diff` 生成的产物，其版权与许可归属各自作者，不受 AGPLv3 约束。
- **第三方组件组合说明：** `ssot-vdm` 依 GPLv3 / AGPLv3 第 13 条将 [`mouriya-s-lab/vdmj`](https://github.com/mouriya-s-lab/vdmj)（`GPL-3.0-or-later`）与本仓库 Java 源码组合分发；`ssot-native` 中的 `elk-layout` 与 `ssot` 中的 `elkjs` 均选用其 `EPL-2.0 OR GPL-3.0-or-later` 双许可中的 `GPL-3.0-or-later` 分支并依第 13 条组合分发。`.github/skills/impeccable/` 保留其上游 `Apache-2.0` 协议。
- **文献精读笔记说明：** `literature/` 与 `literature-zh/` 中引述与整理的学术论文原文版权仍归原作者及出版方所有，`AGPL-3.0-or-later` 仅适用于本仓库编写的笔记文本。
