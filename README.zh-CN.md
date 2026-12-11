# SSoT

[English](README.md) · **简体中文**

## 安装

```sh
npx skills add mouriya-s-lab/SSoT --skill ssot ssot-judge ssot-requirement ssot-iterate ssot-migrate ssot-c4 ssot-vdm ssot-quint ssot-write-level ssot-write-deploy ssot-write-theory ssot-write-contract ssot-write-behavior ssot-verify-structure ssot-verify-theory ssot-verify-contract ssot-verify-behavior --global --agent codex claude-code --yes
```

安装后运行一次 `ssot setup`（首次尚未将 `ssot` 加入 `PATH` 时，执行 `bun ~/.agents/skills/ssot/scripts/ssot.ts setup`；需预装 `bun` 与 Java 21+ JDK），自动配置 VDMJ、QuickCheck、LikeC4、Quint、elkjs 与无头浏览器，并将 `ssot` 链入 `~/.local/bin/ssot`；环境要求与目录说明见 [`setup.md`](skills/ssot/references/setup.md)。

`ssot serve` 的可视化体验目前依赖 [Artideck](https://artideck.dev)。SSoT 不负责安装 Artideck：请到 Artideck 官网按说明安装，让 `adeck` 命令出现在 `PATH` 上；PATH 上没有 `adeck` 时，`ssot setup` 与 `ssot serve` 都会提示前往官网。页面评论要唤醒 agent 会话，还要在官网为所用的 agent 安装 Artideck 的集成；`ssot serve` 通过它替启动自己的会话登记。

---

软件工程中的设计危机通常表现为两个同样失效的极端。一端是自然语言设计文档：架构拓扑、数据表字段、局部重试策略与接口承诺混杂在同一篇散文里，既无法被编译器检验，也无法阻止实现细节渗透，代码一旦演进便沦为过时的注释。另一端是前置的全量形式化建模：在系统动工前用状态机语言完整刻画全局行为并证明安全性质，却违背了工程演进的基本事实——任何形式化验证都以验证对象的稳定为前提，而在业务探索期与设计早期，模型本身恰恰是最不稳定的假设。

在系统演进出清晰边界、暴露出真正反复修补的复杂度热点之前，业务划分尚在调整。此时若强行将整个系统塞进状态转移模型，所有形式化推导都建立在脆弱的猜测之上；业务认知一旦修正，状态空间与证明便全盘作废。反之，若因早期认知不稳定而彻底放弃形式化约束、退回自然语言，系统边界又会立刻失去机器可检验的准绳。

解开这一死结的切入点，是承认软件系统中**不同层次的认知具有截然不同的半衰期**，并按认知稳定的先后次序，将建模与验证拆解到三种不同的载体上：

最先稳定的是**宏观拓扑与权威归属**——系统由哪些运行单元组成、哪一处是某类事实的唯一存储源头、信任边界落在何处。这些划分是一切形式化契约的宿主，但只能在容器或组件粒度上截断（绝不下探到代码层），且其合理性依赖对领域角色的定性，必须借由层级遮蔽与视觉密度来审视（**LikeC4**）。其次稳定的是**单个底层边界上的消极约束**——一个模块对外暴露哪些端口、守住哪些不可违背的数据不变量。这一层直接替代传统的模块设计文档，但前提是规格语言必须在一阶逻辑谓词之外原生支持“局部留白”，允许对未定的内部结构与可替换的实现机制保持不透明（**VDM-SL**）。最后稳定的才是**跨边界的串并行动态组合**——并发竞争、异步消息乱序与进程崩溃恢复几乎全部发生在盒子与盒子的交界处；只有当单个盒子内部的不变量经过验证站稳之后，才针对确有交错风险的边界接入动态模型，在有界模拟与跨层轨迹回放中检验各盒子的边界规则在串并行组合下是否自洽（**Quint**）。

SSoT（Single Source of Truth）将这三层载体组织为单向生成与验证链。系统中的任何位置默认只停留在架构图上的一个框或一根箭头（默认不可见）。只有当某处存在具体的可证伪担心（由需求或 git 历史中的问题热点溯源反推出）、仅凭结构边界与常规编译检查无法定位、且向下建模确实能揭露某类错误的契约或交错时，才向下展开一层；模型的精度则严格收敛于挡住该担心、兑现该需求或覆盖热点 commit/issue 所暴露故障边界所需的最小区分，与该担心无关之处保持留白。

---

## 一、结构层（LikeC4）：为什么架构图不能按代码审查的方式审核

形式化契约不能脱离宿主单独存在。在写下任何前置条件或不变量之前，必须先界定契约归属于哪一个架构单元。然而，在宏观层面决定“什么应当单独成为一个框”，本质上是一次无法用语法规则预先形式化的本体定性：这个区块究竟是一个独立的操作系统进程（`container`），一个容器内部隐藏在接口之后的功能模块（`component`），还是某类核心事实的持久化权威源头（`store`）？例如，当系统通过外部托管服务的接口来读写某类核心业务记录时，若仅按网络调用的表象将其标为外部系统（`#external`），而非本系统的领域数据存储（`store`），围绕它的权威源头归属、读写方向与容错边界就会全部扭曲。

SSoT 早期曾尝试用类似代码审查的方式审核 LikeC4：让评审者读取 `.c4` 源码、需求清单以及工具导出的 Markdown 文本评审包（`ssot view`）。三次实测失败直接表明架构图无法用代码或文本审查的方式把关，并迫使结构验证全面转向纯视觉盲审。

第一，源码与文本审查会把架构图推向“文字垃圾回收站”。当评审者像审代码一样审阅 `.c4` 文本时，注意力会本能地滑向文字逻辑是否自洽——追问某条引文是否写明了因果推导、某个子元素描述是否列全了权限归属、某根箭头是否附带了方向理由。写作者为了通过审查不断往 `description` 里堆砌引文、需求编号与运行事故统计：在实测案例中，单个元素的 `description` 被撑到 768 字符以上，示例 `checkout.c4` 的 `ledger` 单个框被挂上 22 个需求编号，甚至出现跳过容器层按流水线步骤切出 84 个组件、再靠 23 条 `callback` 绕过无环检查的畸形模型。这些模型在 `.c4` 源码和文本评审包里看似“条理完备、编译全绿”，文本评审者也给出了“划分合理”的通过结论；但一旦用无头浏览器渲染成真实图形，画布宽度高达 6887px 至 11927px，满屏都是塞满小字、形状颜色完全相同的方框，根本无法作为架构图阅读。

第二，为配合文本审查而发明的机械规则反而会制造错误的架构设计。在早期针对文本评审包的盲评实验中，逐层文本审查不仅漏检了删边突变（删除 `api -> fulfillment`），还产生了高达 `0.413 条/层` 的误报率。当工具链试图用机械规则（如强制父层每条边必须有同向子边落实的 `view.unrealized` 检查）修补文本审查的盲区时，建模代理为了消掉报错，直接硬造出穿透 `Inventory` 契约边界的 `fulfillment -> inventory.allocator` 错误依赖——而语法检查与文本规则全部放行。

第三，源码完全掩盖了渲染层的真实信息缺失。废除文本评审包、切换为只给 `ssot render` 导出的 PNG 图片且严禁看 `.c4` 源码的盲评（`RenderReview`）后，第一轮看图就当场抓出了 7 个源码审查完全看不见的缺陷：包括未满足 LikeC4 `--description` 渲染条件导致全部 4 张导出图丢失顶部标题栏、部署图中组件级关系被自动合并成无法辨认的 `[...]` 箭头、`global style` 在部署视图静默失效导致存储桶退化为普通矩形，以及 `Cancellation -> Fulfillment` 箭头写上“等待在途锁库返回”而在画面上直接暴露出跨连接时序混入静态结构。

因此，SSoT 将结构层的验证彻底切开：由确定性的编译器（`ssot check`）守住形式底线——强制仅使用五种 C4 元素（`actor`、`system`、`container`、数据存储 `store`、`component`，不再向代码层下钻，数据存储不展开）、外部系统只能是不展开的顶层 `system`（`struct.external`）、每个非叶子元素必须具备唯一对应的下钻视图（`struct.views`），并禁止在结构元数据中夹带契约或行为层的标识符（`vocab.slots`）；而结构评审（`ssot-verify-structure`）则严禁查看渲染图之外的任何材料。结构评审只看渲染图、不看源码，依据并非主观审美，而是 LikeC4 的层级遮蔽机制（`view of`）将**信息隐藏与跨层耦合守恒**转化成了直接可见的几何约束：每一层视图隐去下层内部细节，父层框体上的每一根进出箭头在下钻到子层视图时都必须能看出由哪一个直接子元素承接，且高层不得泄漏低层概念。独立评审代理（`ssot:reviewer`）在不接触 `.c4` 源码、诊断与需求文档的条件下按序审阅渲染图，凡是在图上读不懂或视觉密度失衡的地方，一律判定为结构缺陷。

---

## 二、盒子层（VDM-SL）：以“可留白的一阶逻辑”替代模块设计文档

当结构图上的某个叶子元素（不继续展开子元素的 `container`、`store` 或 `component`）通过深入三问、决定标记 `#contract` 向下建模时，它所承担的是对传统模块设计文档的替代。但无论是自然语言文档、领域驱动设计（DDD）辅助工具、同属一阶与关系逻辑的 Z 与 Alloy，还是以证明为中心的验证工具，在处理“模块边界该写什么、不该写什么”以及如何接入单向生成与回放链时都会遇到掣肘。

模块内部绝大多数代码机制，仅仅是为了维持某条外部可观察的不变量而存在的手段。例如，两个模块经由缓冲通道交接任务时，为了防止并发读写破坏通道内的数据形态，实现层可以在写入端加互斥锁、在读取端加锁，或采用无锁原子队列。但同步原语本身绝不应进入设计规格：只要通道两端观察到的输入输出关系不变，锁的形态与位置在接口不变时随时可以替换；在设计模型里刻画互斥锁并证明其互斥性，既是在重复验证早已成熟的标准范式，又会将特定的实现手段固化为契约偏差（implementation bias）。设计唯一应当锁死的，是通道端口对外承诺的结果关系与数据不变量。

| 载体类型 | 作为模块边界规格的局限 |
|---|---|
| 自然语言设计文档 | 无语法边界，极易混入锁、重试、缓存与临时字段等实现手段；无法做类型检查或反例求值，随代码演进静默失效 |
| DDD 辅助工具 / Schema DSL | 本质是结构化字段清单，迫使设计者在早期展开 Entity 与 Value Object 的存储布局，却缺乏一阶逻辑谓词与集合/映射代数来陈述不变量 |
| 以证明为中心的验证工具（Dafny / Lean / Event-B） | 留白虽可做到（Dafny 的 `{:axiom}` 与无体方法、Lean 的 `sorry`、Event-B 的前后状态谓词 `x :| P(x, x')` 与未完成的证明义务），但在这些工具中留白是被警告、需逐条审计的例外，工作流以完成证明为终点；早期大量留白的规格会表现为一长串待清除的警告，推着建模者补全证明，进而把同步机制与算法步骤写回规格 |
| Z（经 ProB / ProZ 执行） | 一阶逻辑与隐式 schema 足以表达盒子，但可执行求值须经由 LaTeX 源提取、Fuzz 类型检查再翻译到 B 的链路，规格须符合固定结构（如必须有 `Init` schema）且不支持泛型定义，难以作为单向生成与回放的求值后端 |
| Alloy | 关系逻辑与有界分析擅长找反例，但没有带读写帧声明（`ext rd`/`wr`）的隐式操作，也没有 `is not yet specified` 式的留白；记录与 quote 并类型须改写为签名（`sig`）与原子，难以一一对应到 Quint 的静态类型 |
| **VDM-SL（SSoT 盒子载体）** | **在完整的一阶逻辑谓词（$\forall, \exists$）与集合、序列、映射代数之上，把留白（`token`、`is not yet specified`、隐式操作）与反例搜寻（VDMJ + QuickCheck，`MAYBE` 不报错）作为工具链的默认工作方式** |

SSoT 选用 VDM-SL，正是利用它在“精确数学约束”与“默认留白”之间的平衡。在同一份 VDM-SL 载体之内，SSoT 划分出两种清晰分离的模块角色（不新增第四种形式化载体）：

- **纯理论模块（`design/theory/<模块名>.vdmsl`，引入反馈之前的基础范畴 `Span(Set)`）**：可选的无状态、无操作值代数（`types` + `inv`、`values`、纯 `functions` 与经 QuickCheck 检验的代数定律 `law_*`；零 `state`、零 `operations`、不绑定任何 C4 元素）。仅在某个可证伪的担心横跨多个盒子且没有单一运行时状态持有者时引入（如组合图 DAG、多遍折叠与物理布局推导），避免跨盒子领域代数退化成 Jackson 所称的“凑数（Fudge Factor）”——由调用方自报一组布尔检查清单，也不必在 C4 图里捏造假组件。单持有者身份与状态枚举仍留在对应契约盒子；仅被契约盒子传递到达的可映射理论类型会按需降级进 `.gen/contract.qnt`，未到达的 VDM 独有类型（如递归 AST 或高阶函数）自动跳过。
- **契约盒子模块（`design/contract/<fqn>.vdmsl`，`Span(Graph)`）**：与结构图上的底层 `#contract` 叶子元素严格 1:1 对应。导出的函数与操作是盒子的**端口**，参数与返回值类型是连接端口的**线**，模块的 `state` 则是盒子自身的**反馈线**——将上一次端口调用留下的源头事实传递给下一次调用（例如 `checkout_inventory` 在反馈线上记录 `released` 集合，唯一原因是 `reserve` 端口的后置条件承诺在释放之后拒绝晚到的锁库请求，而非为了记录订单生命周期走到了哪一步）。模块之间的 import 严格遵守三层有向无环依赖（`理论 ← 架构/存储盒子 ← 业务盒子`）。

与当前担心或需求无关的身份与载荷直接声明为不透明的 `token`，未受此担心约束的端口声明为 `is not yet specified`，不预建无关的状态字段；而对深入判断锁定要守住的底线（或由热点 commit/issue 反推出的边界故障），则将其写入隐式操作的 `ext rd`/`ext wr`、`pre`/`post` 与状态 `inv`，同时工具强制拒绝任何包含局部变量（`dcl`）、赋值（`:=`）或循环的过程式实现体（`contract.body`）。

为了防止留白让规格退化成毫无约束的空壳，SSoT 不要求完成每条证明义务的证明（未决的 `MAYBE` 仅作为评审提示，由 QuickCheck 搜寻到确定反例时才报 `contract.po` 错误），但强制执行两项判据：**充分性**要求规格约束加上外部世界的领域性质（Domain Properties）足以推出所附着的需求（$\text{Spec} \land \text{Domain} \Rightarrow \text{Req}$），且每个 `pre`、`post`、`inv` 都必须能通过 `ssot eval` 在原样规格中代入具体的违反实例求值并被拒绝；**无偏差**则要求反馈线上的每一处状态区分都必须能被一串导出端口调用观察到，任何无法被外部端口区分的阶段枚举、计数器或进度标志都会被当作实现偏差剔除。

---

## 三、接线层（Quint + String Diagram）：用类型化反馈接线检验跨边界组合

单个盒子内部的不变量在 VDM-SL 中确立后，系统最隐蔽的故障往往出现在**多个盒子的交界处**：守护进程半途崩溃重启、在途异步请求晚于关闭信号到达、多个过程并发修改同一份持久化事实。

一种常见的并发建模习惯，是为每个实体定义阶段标签、再按标签编写迁移表（$S_1 \to S_2 \to S_3$）。TLA+ 与 Quint 的状态本身是全部变量的一组取值，并不要求这样写；缺陷出在**用阶段标签刻画进度**的写法上，它在跨组件组合时存在结构性问题。对于单一端口返回并类型（如 `HoldId | Rejected`）后的局部分支，常规条件判断即可表达，无需状态机；而对于真正复杂的跨进程协作，这种写法把每个节点定义为一个枚举标签（如 `Pending | Reserving | Reserved | Cancelling | Settled`），并围绕“标签如何跃迁”编写转移表。然而，控制流标签只是一个空洞的**类型标识符**——标签本身既不解释系统凭什么到达该位置，也不携带此时已经建立的数据凭据与不变量。更严重的是，分布式与并发系统中的状态分布在不同生命周期的位置上（崩溃即失的进程内存、跨崩溃留存的在途网络消息、持久化的存储源头），强行用阶段标签的笛卡尔积去穷举全局迁移表，只要增加一个正交维度（如进程重启代次 `epoch` 或异步取消触发），迁移规则就会组合爆炸。

剥离人为发明的阶段标签后，一个阶段标签背后真正的类型，实质上是**特定生命周期通道上当前持有的值（由上游端口交出的凭据）及其满足的契约不变量**。基于开放迁移系统的反馈代数（Di Lavore 等，*Span(Graph): a Canonical Feedback Algebra of Open Transition Systems*，arXiv:2010.10069，其引言概括为“Theory of Processes + Feedback = Theory of Stateful Processes”），SSoT 在第三层不按阶段标签编写迁移表，而是采用 **String Diagram（接线图）** 与具备静态类型系统和现代语法的 **Quint**（取代无类型的 TLA+）来组合多个盒子。

在一张 Quint 接线图中，每个 `var` 都是一条具有明确类型与生命周期的延迟线：契约盒子的反馈线直接采用 `.gen/contract.qnt` 从 VDM 生成的状态类型并以 `<别名>::initial` 初始化；进程内部步骤之间的传递线（如 `toReserve: Set[ItemId]`、`awaiting: Set[(ItemId, HoldId)]`）与跨崩溃留存的在途请求线（`inflight`）则各自携带对应的领域凭据类型。一串连续处理被写成顺接的步骤盒子（`action`），步骤能否触发不读任何阶段字段，只看其输入线上是否有前一步放上去的值（未调用 `writeItem` 取得 `ItemId`，下一步连入参都不存在）。`ssot render` 将模块直接渲染为“线 $\to$ 步骤 $\to$ 线 $\to$ 步骤”的组合图，任何被大量步骤共同读写的伪状态机进度变量都会在图上暴露为异常的汇聚中心；而引入进程崩溃或取消接管时，只需新增一个环境盒子，声明其清空进程内局部线、保留持久化契约反馈线与在途网络线，即可局部组合出故障重入场景。

将 Quint 置于第三层且仅按需启用，对应着工程演进的先后律：在单个盒子的 VDM 不变量尚未站稳之前，跨盒子的并发模型没有稳定的边界可言；当各个底层盒子的 `pre`/`post`/`inv` 确立后，再围绕具体的并发或崩溃担心将相关盒子接成 String Diagram。因为 VDM-SL 的隐式 `post` 是前后状态的数学关系，而 Quint 模拟需要可执行的状态推进步骤（`commit`），`ssot check` 在运行 Quint 有界模拟（验证可观察线上的安全性 `safety`，并通过 `witness*` 覆盖目标证明模型确实走到了关键交错而非空转满足）之后，会将生成的 ITF 轨迹中的每一次契约调用**自动回放到原样 VDM 规格中由 VDMJ 求值**，逐步核验 `pre`、`post`、`inv` 与 `ext rd`/`wr` 帧条件（`replay.*`），使单点契约与跨边界交错在单向链条上严格闭环。

按需启用也意味着 Quint 只针对具体的跨边界担心或 git 历史中反复出现修复 commit 与关联 issue 的问题热点引入：接线图里的环境盒子（崩溃、乱序、重入）只接触发该担心或热点 commit/issue 证实发生过的情形，使模型检验的是真实困扰该边界的交错。`ssot check` 检验的是模型自身——接线与 VDM 契约是否一致、可观察线上的性质是否成立——并不直接读取或对比业务实现代码；当模块演进或新的修复提交出现时，通过 `ssot-iterate` 与 `ssot:hotspot` 反推新的问题热点交回 `ssot-judge`。

---

## 四、防污染隔离墙与可组合的 Skill 盒子

将大语言模型引入形式化设计时，首要威胁并非语法错误，而是**上下文污染**。只要模型在上下文中接触到旧设计文档、业务实现代码或原始 git diff，就会不可避免地把旧文档里的表结构字段、校验步骤、重试参数，或现有代码里的临时补丁、锁机制与历史缺陷照搬进规格，使设计真源退化为实现细节的复述。

SSoT 在代理工作流上强制实施三道信息隔离。第一是**项目材料准入与热点溯源隔离（`ssot-iterate` / `ssot-migrate` + `ssot:reader` + `ssot:hotspot`）**：日常开发中随代码落地补充 SSoT 用 `ssot-iterate`，把整座存量项目或旧设计迁入 SSoT 用它的全景放大版 `ssot-migrate`。主会话不直接接触旧设计文档、代码目录、部署配置或 git 提交历史：由隔离的 `ssot:hotspot` 子代理运行 `ssot hotspots` 分析哪些文件与模块的代码改得最多、哪些文件总在同一修复提交里协同修改，并从热点文件反推到关键修复 commit 与关联 issue/PR，提炼出剥离了补丁细节的边界级候选担心与故障环境；由隔离的 `ssot:reader` 子代理结合热点报告勘探静态材料，当场拦截表结构字段、状态枚举、锁与重试参数及标准 CRUD 流程，仅向主会话交回 C4 结构事实、系统级需求与领域性质、带 commit/issue 溯源的候选担心，以及显式停在 C4 或留给代码的淘汰清单。第二是**规格与实现单向隔离**：全部建模（`ssot-write-*`）与评审（`ssot-verify-*`）环节只读 `design/` 目录与需求原文，严禁读取业务实现代码或测试，也不拿实现代码反向改写契约，切断由错误实现污染规格的路径。第三是**无上下文独立盲审（`ssot:reviewer`）**：每个切片完成后，派发全新的 `ssot:reviewer` 子代理执行对应的 `ssot-verify-*` 审查；评审者不接触作者的推理记录与草稿，必须先依据 `ssot render` 导出的图形（C4 视图、契约分层图、VDM 盒子图、Quint 组合图）审视边界与接线，再结合作用域诊断给出独立裁决。

为了使每次建模或演进只需动用局部能力，SSoT 将整套方法拆解为**核心判据 + 载体规则 + 独立操作盒子**。每个判断与操作 skill 都在头部声明严格的六元组接口（**输入、可读、可改、可运行、输出、上抛**），并在交付前通过 `ssot check <design> --scope <视图> --base <起始提交>` 校验改动边界：凡落在本切片可改范围之外的修改一律撤回；凡在底层建模中发现上游结构缺失或契约端口不足，严禁越权修补，必须通过**上抛**将事实交回上游切片。

这种正交的盒子化架构使 SSoT 既可用于新系统的渐进建模、日常迭代准入与存量项目迁移，也可直接作为存量系统疑难缺陷的**隔离实验场**：当某个局部模块在 git 历史中反复出现并发失步或状态错乱的修复提交与 issue 时，无需通读或迁就既有代码，可以直接通过 `ssot:hotspot` 将该热点边界与担心单独抽入 SSoT 建模实验，待不变量与接线组合在模型中彻底理顺后，再用验证清晰的结构直接重构或重写问题模块。

---

## 五、单向验证链与仓库概览

### 三层载体与单向生成链

| 层 | 载体 | 文件 | 回答什么 |
|---|---|---|---|
| 结构 | LikeC4 | `design/structure/*.c4` | 按 C4 逐层放大的架构图：人、系统、容器与数据存储、组件，谁调用谁，部署与信任边界 |
| 理论与盒子 | VDM-SL | `design/theory/<模块名>.vdmsl` 与 `design/contract/<元素 fqn>.vdmsl` | 纯理论（`Span(Set)`）：跨盒子共用的无状态值代数、类型 `inv`、纯折叠/推导与 `law_*` 代数定律（零 `state`/`operations`，不绑 C4）；契约盒子（`Span(Graph)`）：带 `#contract` 的底层元素（1:1）——导出端口、线上的类型、自身反馈线（`state`）与端口上的 `pre`/`post`/`inv` |
| 接线 | Quint | `design/behavior/<模块名>.qnt` | 围绕一个具体担心把盒子接成 String Diagram：带延迟的线、跨盒子的先后与收束、可观察线上的 `safety` 与 `witness*` 覆盖目标 |

下层只在经过深入判断决定写下时才存在，存在时严格对照上层单向验证：

```text
LikeC4 (structure/*.c4) ──gen──▶ .gen/structure.json（元素树、视图、带 #contract 的底层元素与模块名）
                                     │ 一个带 #contract 的底层元素 1:1 对应 contract/<fqn>.vdmsl
VDM 理论 (theory/<module>.vdmsl，纯类型/inv/值/函数/定律，无 state/operations，不绑 C4)
  │ import（单向无环：理论只可 import 理论；盒子可 import 理论与其他盒子）
  ▼
VDM 盒子 (contract/<fqn>.vdmsl) ──gen──▶ .gen/contract.qnt（盒子状态/Call + 按需可达的可映射理论类型；只读）
                                     │ import
Quint 接线 (behavior/*.qnt) ──回放──▶ 轨迹中每次契约调用，在原样 VDM（理论 + 盒子）中求值检验 pre / post / inv 与 frame
```

需求清单 `design/requirements.md` 独立于三层载体：每条需求以 `REQ-<编号>` 记录用户原文；一条需求可由结构图直接回答、由某份纯理论、某个盒子或接线兑现，也可留给代码实现，仅在确实兑现它的 VDM 定义或 Quint 声明上方附着编号。完整示例见 [`skills/ssot/references/example/`](skills/ssot/references/example/README.md)，方法论与学术文献出处见 [`sources.md`](skills/ssot/references/sources.md)。

### Skill 树

| 层 | Skill | 职责 |
|---|---|---|
| 核心 | [`ssot`](skills/ssot/SKILL.md) | 核心总纲：三载体定位（结构、VDM 理论与盒子、接线）、默认不可见、深度与精度两条轴、skill 组合协议、命令与诊断准则 |
| 核心 | [`ssot-judge`](skills/ssot-judge/SKILL.md) | 对一个位置或一项候选担心（含热点 commit/issue 溯源）按深入三问判断停在原处、写纯理论、写盒子还是写接线，并定精度 |
| 核心 | [`ssot-requirement`](skills/ssot-requirement/SKILL.md) | 编号收录一条需求原文，写出领域性质论证，并在同一次调用内完成深入判断 |
| 核心 | [`ssot-iterate`](skills/ssot-iterate/SKILL.md) | 日常迭代补充：随代码落地结合 [`ssot:hotspot`](skills/ssot/agents/ssot-hotspot.md) 与 [`ssot:reader`](skills/ssot/agents/ssot-reader.md) 勘探局部范围，判断哪些增量进入或更新 SSoT、哪些留在代码里 |
| 核心 | [`ssot-migrate`](skills/ssot-migrate/SKILL.md) | 存量项目迁移（`ssot-iterate` 的全景放大版）：勘探全局立起 C4 基线，并结合全仓 commit/issue 热点把存量模块分流为停在 C4 或排入 `ssot-iterate` |
| 载体 | [`ssot-c4`](skills/ssot-c4/SKILL.md)、[`ssot-vdm`](skills/ssot-vdm/SKILL.md)、[`ssot-quint`](skills/ssot-quint/SKILL.md) | 三种载体各自的写法、惯用法、工具拒绝规则与评审判据 |
| 写入 | [`ssot-write-level`](skills/ssot-write-level/SKILL.md)、[`ssot-write-deploy`](skills/ssot-write-deploy/SKILL.md)、[`ssot-write-theory`](skills/ssot-write-theory/SKILL.md)、[`ssot-write-contract`](skills/ssot-write-contract/SKILL.md)、[`ssot-write-behavior`](skills/ssot-write-behavior/SKILL.md) | 编写单个结构层级、部署视图、纯 VDM 理论、VDM 盒子或 Quint 接线切片 |
| 评审 | [`ssot-verify-structure`](skills/ssot-verify-structure/SKILL.md)、[`ssot-verify-theory`](skills/ssot-verify-theory/SKILL.md)、[`ssot-verify-contract`](skills/ssot-verify-contract/SKILL.md)、[`ssot-verify-behavior`](skills/ssot-verify-behavior/SKILL.md) | 对单个切片执行盲审（由 [`ssot:reviewer`](skills/ssot/agents/ssot-reviewer.md) 承载） |

### 命令

| 命令 | 作用 |
|---|---|
| `ssot setup` | 安装检查与渲染依赖，将 `ssot` 放入 `PATH`；PATH 上没有 `adeck` 时提示前往 Artideck 官网安装，不代为安装 |
| `ssot gen <design>` | 从结构、理论与契约重新生成 `.gen/structure.json` 与 `.gen/contract.qnt`（按需降级可达的可映射理论类型） |
| `ssot check <design>` | 全量检查：编译三种载体（含 `theory/*.vdmsl` 与 `contract/*.vdmsl`）、生成链新鲜度、跨载体规则、模拟、覆盖目标、轨迹回放、证明义务（含理论 `inv`/函数/`law_*`）；`--samples`、`--steps` 与 `--seed` 决定模拟规模与随机种子，`--deadline` 给它截止 |
| `ssot check <design> --scope <视图 id>` | 编译全部内容，但仅在该视图的切片闭包（含视图内契约盒子及其传递 import 的理论模块）内运行模拟、回放与 QuickCheck，只报告归属该切片的诊断 |
| `ssot check <design> --scope <视图 id> --base <rev>` | 额外列出 `<rev>` 之后落在该切片可改范围之外的越界改动（含作用域外的 `theory/<模块>.vdmsl`） |
| `ssot serve <design>` | 把设计的面向人读的图写成 [Artideck](https://github.com/Innei/artideck) 交互页面 `html/ssot-<设计目录>`（放在设计所在的项目里：git 仓库根，不在仓库里时是设计目录的上一级），设计文件改动后自动重画并在重载时保持当前图路由，一直运行到 Ctrl-C 或 SIGTERM，随后以 `0` 退出；打印页面链接、项目目录与图索引表（分区、图 id、路由、标题）。四个分区是 C4 视图、部署、契约（契约分层 + 每个理论模块「理论代数」+ 每个契约模块「契约规则总览」与「场景举例」）与接线（接线总览 + 每个模块「流程与底线」与各条「去噪泳道故事板」），默认展示中文业务语言并将原始 VDM/Quint 公式折叠在板底；支持直接点击元素或卡片进入子图（C4 逐层下钻或进入契约、契约分层进入理论代数与契约规则、契约规则进入场景举例、接线进入流程与泳道故事板），配合返回/前进、面包屑、侧栏树与平移缩放。每张图对应独立路由 `#/<图 id>`，使用者在节点或箭头标签上留的评论锚定到 `#node-<节点 id>` 或 `#edge-<起点>--<终点>[--n]`（字母、数字、`_`、`-` 以外的字符写成 `-`），评论用 `adeck comment` 读与回复。打印链接之前，它用 Artideck 的 agent 集成下载到 `~/.artideck/hook/` 的钩子程序替启动它的会话登记评论送达，并打印一行「评论送达」说明已登记的会话或没有登记的原因。给人看设计用，评审仍以 `ssot render` 导出的 PNG 为准 |
| `ssot explain check\|write\|prune <design> …` | 呈现期独立讲解管理（只做快速编译检查，不跑模拟或 QuickCheck，不改形式载体）：`check` 按每项 AST/IR 哈希检查 `<design>/explain/` 的 `fresh`/`stale`/`missing`/`orphaned`（含可选的模块级 `gherkin` 复合哈希条目）；`write <design> <vdm\|quint> <module>` 合并写入条目并校验 `gherkin` 结构与 `sourceKeys`/`traceTarget` 引用（`vdm` 载体覆盖理论模块与契约盒子模块，分别存为 `explain/theory/<理论模块名>.json` 与 `explain/contract/<契约模块名>.json`，`quint` 存为 `explain/behavior/<行为模块名>.json`）；`prune` 清理孤立条目 |
| `ssot gherkin <design> [--out <目录>] [--module <name>] [--json]` | 从理论、契约与接线模型以及 `<design>/explain/` 单向派生标准 Gherkin 行为规约（`Feature` / `Rule` / `Scenario`）；传 `--out <目录>` 导出 `<目录>/<theory\|contract\|behavior>/<模块名>.feature` 文件，供人类审阅或下游验收测试直接消费 |
| `ssot render <design> [--out <目录>]` | 按从宏观到微观的顺序导出 PNG 渲染图并列出 `<路径>\t<id>`：C4 视图（`index` → 逐层下钻 → 部署视图）、契约分层图（`layers`，有任意契约或理论模块时导出，含最底层「领域理论」）、每个理论模块依次是面向读者与评审的理论图（`theory:<模块名>`）以及供评审的类型图（`types:<模块名>`）与承诺图（`promises:<模块名>`）、每个契约模块依次是面向读者的契约规则总览（`contract:<模块名>`）与中文场景举例（`examples:<模块名>`）以及供评审的盒子图（`box:<模块名>`）、承诺图（`promises:<模块名>`）、类型图（`types:<模块名>`）与读写表（`access:<模块名>`，只在模块有 `state` 时）、接线总览（`wirings`，只在有可运行 Quint 模块时）、每个可运行 Quint 模块依次是面向读者的流程与底线（`wiring:<模块名>`）与去噪泳道故事板（`safety` 被违反时为 `trace:<模块名>:violation`，每个走到的覆盖目标为 `trace:<模块名>:<目标名>`；定向模拟优先取最短轨迹）以及供评审的组合图（`composition:<模块名>`）与性质图（`properties:<模块名>`） |
| `ssot eval <design> <模块> '<表达式>' [--bind …]` | 在原样 VDM 规格（支持理论模块与契约盒子模块）中对表达式求值，用于验证违反实例是否被规格拒绝 |
| `ssot status <design> [--deadline 秒]` | 按 LikeC4 → VDM 理论 → VDM 盒子 → Quint 优先级报告已写下内容中的首个 error，或已标记 `#contract` 但尚无模块的元素；均无时输出“没有前沿”；没有 error 而 `check` 被截止打断时报“验证没有做完”，以 `3` 退出 |
| `ssot hotspots <路径> [--top N] [--since <日期>]` | 分析 git 提交历史中的代码改动热点：统计改动最多的文件与模块、协同改动文件对，并从热点文件反推到关键修复 commit 与关联 issue/PR；`--since` 只统计该日期之后的提交 |

参数在任何编译之前校验，被拒的参数以 `2` 退出、不输出任何诊断：缺少 design 或该命令的必选参数、取值选项（`--scope`、`--base`、`--samples`、`--steps`、`--seed`、`--deadline`、`--out`）缺值、`--samples` 或 `--steps` 不是正整数、`--deadline` 不是正的秒数，以及 `check` 的 `--base` 没有与 `--scope` 一起使用。参数被拒时先打印 `用法错误：<原因>` 再打印用法行（缺少 design 或 `hotspots` 的路径时只打印用法行）。`ssot eval` 缺少 design、模块或表达式，出现 `--bind` 以外的选项，`--bind` 缺值或写法不对，或两个 `--bind` 用了同一个名字时，打印 kind 为 `usageError` 的 JSON。`ssot hotspots <路径>` 的选项被拒（`--top` 不是正整数、`--since` 不是 git 可识别的日期、选项未知或缺值）时，只打印它自己的 kind 为 `failed` 的 JSON，以 `2` 退出。

`ssot check` 退出码：`0` 通过；`1` 存在确证的 error；`2` 为用法错误，或 `--scope` 指到不存在的视图（后者不跑模拟与回放，只报出该 id）；`3` 无 error 但触发 `resource.deadline`（验证未在时限内跑完，不代表设计被拒绝）。`ssot status` 以 `0` 报出一项事实或“没有前沿”，以 `3` 报验证没有做完，用法错误时 `2`。`ssot eval` 以 `0` 求出一个值，`1` 求值报错、规格编译失败或命令自身出错，`2` 表达式非法或用法错误。

`check` 与 `status` 用完就删掉自己的临时工作目录；只有打印出的内容引用了目录里的模拟轨迹文件（`safety` 被违反、回放发现问题）时才保留，此时 `check` 的结论行以 `；轨迹保留在 <目录>` 结尾，`status` 不另加文字。只是提到这个目录的消息（例如 Quint 编译错误里引用的暂存路径）不会让它保留：消息里仍有这个路径，命令结束时目录已经删除。

`check`、`status`、`gen`、`render` 与 `eval` 收到 Ctrl-C（SIGINT）以 `130` 退出，收到 SIGTERM 以 `143` 退出，当时运行的 Quint 进程随之结束，`check` 与 `status` 的临时目录随退出删除。`ssot serve` 收到两者都停止监视、结束正在运行的 Quint 进程并以 `0` 退出，首次页面还没画完时也一样。
