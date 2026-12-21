# 出处

「理论参考」之前的各节按各 skill 的规则列出所依据的来源，供核对论据，只说明每条规则从哪里来。「理论参考」一节列出与具体规则不对应的理论文献，只写每篇确立了什么。仓库内已归档的全文转载与中文精读整理总索引见 [`literature/README.md`](../../../literature/README.md)。设计文档不需要引用这些来源，也不按来源组织。

## SSoT 是什么：逐步建模的机会

- Brown, S. (2024)，出处见「架构与优先级」：多数组织只画上下文与容器两层，第三、四层有价值时再画；四层抽象保留是为了“落地”，即能从高层追溯到代码，不等于每层都要画出来。据此一个位置默认停在图上的框，往下写只在有理由时发生，C4 的上下文与容器是默认基线。
- Moreira, G. 访谈 "Can We Trust AI-Written Code?"（仓库 `literature/foundations/moreira-can-we-trust-ai-written-code.md`）：正确性用行为定义，规格要运行而不是阅读；模型是更抽象而不是更简单的版本，不担心的部分（如排序）只写输入输出；好模型的判据是足以捕获某一类 bug，因而要建出对抗它的环境；先让错误的版本打破性质，并确认模型确实在做事；行为的粒度取“足够小、又值得研究”的状态机；没有理解就没有信心。据此规定深入三问、不担心的盒子只留签名、性质写在可观察的线上并配覆盖目标、评审追问“换掉一个盒子会怎样”，以及一个接线模块只围绕一个担心。
- Tornhill, A. (2015). *Your Code as a Crime Scene*. Pragmatic Bookshelf：代码改动频次（churn）与缺陷修复提交的交叉点揭示系统中真正的复杂度热点，高频协同修改（temporal coupling）暴露跨模块隐式耦合。据此提供 `ssot hotspots` 与 `ssot:hotspot`，从改动最多的文件与协同改动对反推问题热点、修复 commit 与关联 issue。
- 规格本身可能是错的、没有具体担心或问题热点时前置全量形式化证明没有意义、精度由担心与热点故障边界决定，是本项目用户给出的方法。

## 四种问题状态：模糊、未定的两种自由、已定

- Fine, K. (1975). "Vagueness, Truth and Logic." *Synthese* 30(3–4), 265–300：超赋值（supervaluation）：一个模糊的句子在每一种可接受的精确化下各有真值；在全部精确化下都为真的句子为真，全部为假的为假，其余没有确定的真值；精确化是对整个语言的联合精确化，各处分别精确化会丢掉“红的就不是粉的”这类半影联系（penumbral connection）。据此把模糊写成解释族，而不是逐个位置各自取值：解释名在整份设计里共享，同名变体组成一套，没有变体的文件在所有解释里共用，没有命名的组合不检查（`READ-1`）；在全部解释下成立的结论在人做出选择后依然成立，诊断行尾的 `（全部解释）` 与 `（仅解释 a、b）` 区分这两类结论（`RAT-1`、`READ-4`）。
- Famelis, M., Salay, R., Chechik, M. (2012). "Partial Models: Towards Modeling and Reasoning with Uncertainty." *ICSE 2012*, 573–583（[作者版](http://www.cs.toronto.edu/~chechik/pubs/icse12.pdf)）：用部分模型表达建模者在设计期的不确定：一个部分模型在语义上代表一组经典模型（它的具体化），用标注标出可能存在、也可能不存在的元素；没有任何具体化的部分模型是不一致的；精化减少具体化，不确定消除时只留下选中的具体化。据此把设计者还没选定的答案写成一组具体的候选解释，每个解释在物化后都是一份完整的设计，`check` 与 `status` 逐个解释检查；人做出选择时删掉落选的解释，即消解（`READ-1`、`READ-3`、`READ-5`）。论文对部分模型的推理不逐个枚举具体化；本项目的解释由设计者逐个命名写出、数量很少，所以逐个检查。
- Larsen, P. G., Hansen, B. S. (1996). "Semantics of Under-Determined Expressions." *Formal Aspects of Computing* 8(1), 47–66：区分欠定（under-determinedness）与非确定（non-determinism）：欠定的函数在每个模型里是一个固定的确定函数，同一实现对同一参数总得到同一结果，只是规格不规定是哪一个；非确定的操作每次调用都可以得到不同结果。据此把未定分成实现者的自由与环境的自由（`SSOT-1`）：接线里实现者的自由写成 `init` 选定、之后不变的模型表 `Model_<函数名>`，环境的自由写成每一步的 `nondet`，模型表在一条轨迹中途变化由 `replay.model` 拒绝（`QNT-3`）。
- Guttag, J. V., Horning, J. J. (1978). "The Algebraic Specification of Abstract Data Types." *Acta Informatica* 10(1), 27–52：抽象数据类型由操作的签名与操作之间的公理给出；只写签名与公理的规格本身就可以检查和使用，公理没有约束的部分留给实现选择，规格可以随需要逐步补全。据此 `token`、只写 `pre`/`post` 的隐式函数与 `law_*` 定律是合法的规格，可以一直保留，不是待补的欠账（`VDM-2`、`VDM-5`）；它们表示实现者的自由，问题已经存在而设计者还没选定的答案不写成这样（`SSOT-1`）。
- Wadler, P. (1989). "Theorems for free!" *FPCA 1989*, 347–359：参数多态函数满足的一类定理可以只从它的类型推出（参数性），类型签名本身约束了所有实现。据此不在三层载体之外另加一种类型语言：VDM 理论模块的签名（含多态 `@T`）已经承载一部分定律，其余写成 `inv`、`pre`/`post` 与 `law_*`（`SSOT-1`、`VDM-1`）。

## String Diagram：盒子、接线与反馈

- Di Lavore, E., Gianola, A., Román, M., Sabadini, N., Sobociński, P. (2020). "Span(Graph): a Canonical Feedback Algebra of Open Transition Systems." [arXiv:2010.10069](https://arxiv.org/abs/2010.10069)：Span(Graph) 是 Span(Set) 上自由的反馈范畴——“Theory of Processes + Feedback = Theory of Stateful Processes”；基础范畴 `Set` / `Span(Set)` 在引入反馈之前刻画线的类型与纯值代数（同态、折叠、布局推导与代数定律），加反馈后得到 `Span(Graph)` 中的开放迁移系统，再沿共同边界同步组合。据此将无状态、无操作的共享值代数放进 `design/theory/<模块>.vdmsl`（`Span(Set)`，不绑 C4 元素），把有端口与反馈线的 VDM 契约模块（`design/contract/<fqn>.vdmsl`）读成 `Span(Graph)` 中的盒子（端口上的谓词，`state` 是它自己的反馈线），把 Quint 模块读成接线（每个 `var` 是一条带延迟的线：盒子的反馈或盒子之间在途的值；顺接的步骤写成一串盒子），不把纯值代数伪装成运行期进程，也不直接写全局状态图或为实体记进度。
- Piedeleu, R., Zanasi, F. (2023). "An Introduction to String Diagrams for Computer Scientists." [arXiv:2305.08768](https://arxiv.org/abs/2305.08768)：把 string diagram 当作带语义的语法，盒子、线、顺序与并行组合。据此组织契约端口/反馈线与行为接线步骤的数据投影。

## 设计是什么

- Brooks, F. *The Mythical Man-Month*, ch. 4：架构说明发生什么，实现说明怎样让它发生（"architecture tells what happens, implementation tells how it is made to happen"）。据此把组合成整体与逐情形的处理划给实现。
- Parnas, D. L. (1972). "On the Criteria To Be Used in Decomposing Systems into Modules." *CACM* 15(12)：模块隐藏的决定可以在接口不变时改变。据此把“在连接不变时可以替换的做法”定为实现。
- Lamport, L. (2015). "Who Builds a House without Drawing Blueprints?" *CACM* 58(4)：规格写在代码之上的抽象层，省略实现细节；规格是检验实现的参照。（"Who Builds a Skyscraper…" 是他 2014 年的同题演讲。）
- Parnas, D. L., Clements, P. C. (1986). "A Rational Design Process: How and Why to Fake It." *IEEE TSE* SE-12(2)：文档呈现当前的设计，不记录试错过程。

## 架构与优先级

- Perry, D. E., Wolf, A. L. (1992). "Foundations for the Study of Software Architecture." *ACM SIGSOFT SEN* 17(4)：`Architecture = {Elements, Form, Rationale}`。本项目的载体只写元素与形式；理由不进设计，见「设计只呈现结果」。
- Kruchten, P. (1995). "The 4+1 View Model of Architecture." *IEEE Software* 12(6)：进程视图与物理视图中部件运行在哪里、随谁部署，是与模块分解不同的投影。据此把部署与信任边界写成 LikeC4 的部署模型，与元素树分开。
- Booch, G. (2006). "On Architecture." *IEEE Software*，DOI 10.1109/MS.2006.52：架构是一组重要决定，必须保持可见。把架构与业务用 `#business` 标签分开是本项目自己的划分，这篇文章不给出它。
- Brown, S. *The C4 model for visualising software architecture*（[c4model.com](https://c4model.com)）：person、software system、container、component 四种抽象与逐级放大的图；container 是必须运行起来系统才能工作的应用或数据存储，component 是 container 内、在明确接口后面的一组功能，不能单独运行；每个元素写类型、技术与一句职责，每张图带标题与图例、能离开旁白独立读懂（[notation](https://c4model.com/diagrams/notation)、[review checklist](https://c4model.com/diagrams/checklist)）。据此用 LikeC4 只画这四种抽象（container 拆成应用 `container` 与数据存储 `store` 两个种类，见下一条 IcePanel）、逐层视图，并以渲染图评审结构。
- Brown, S. (2024). "The C4 Model – Misconceptions, Misuses & Mistakes." GOTO 2024（仓库 `literature/foundations/brown-2024-c4-model-misconceptions.md` 有整理）：组件不再嵌套组件；子系统、分层等是组织结构，用分组表达，不是新的抽象层级；外部系统与别的团队的容器不画进自己的图；上下文图与容器图通常就够；图不表达决策；C4 元素严格表示运行期构件与调用箭头。据此规定严格的 C4 层级、外部不展开、逻辑分组写成元素上的 metadata `group`（只在同一父元素的兄弟之间）、不强制展开到底、C4 里不写依据，且禁止为了承载共享纯值代数而在 `structure/*.c4` 里捏造假元素或 `#theory` 标签；将理论模块独立到 `design/theory/` 同时也保住了 `design/contract/<fqn>.vdmsl` 与 `#contract` 叶子元素之间的严格 1:1 映射。
- IcePanel 的模型对象类型（[Model Objects](https://developer.icepanel.io/core-concepts/model-objects)、[Modelling](https://docs.icepanel.io/core-features/modelling)）：只用 C4 的前三层；container 分成 app 与 store 两种类型，二者只能放在 system 下；external 是对象上的标记，第三方系统才是外部，本系统拥有、托管在别处的服务是自己的容器。据此把数据存储定为元素种类 `store`、把 `#external` 限定在不展开的顶层 system 上，由 `ssot check` 拒绝违反。它的教程示例展开外部系统、在部署图里新建连线，与上一条 Brown 的做法相悖，这些不采用。
- LikeC4 官方示例 [likec4/template](https://github.com/likec4/template)：元素种类、关系、逐层视图与部署模型的写法。据此规定示例与总纲里的 LikeC4 模型写法；图的形状、颜色、图例与纵向顺序不取视图样式，由 `ssot render` 按元素种类与调用方向绘制。

## 两条轴与依赖方向

- Parnas, D. L. (1972)，出处见「设计是什么」：按难的或会变的决定划分模块，模块向外只暴露接口。据此区分元素的对外连接与内部划分，每一层只说这一层。
- C4 的箭头表示运行期由谁发起调用，不表示 Parnas 意义上的 uses 依赖，所以结构不做依赖无环检查。契约模块之间的 import 无环，是因为生成的 Quint 模块不允许循环引用，与结构无关。

## 规格：VDM-SL

- Jones, C. B. (1990). *Systematic Software Development using VDM*, 2nd ed. Prentice Hall：以类型、不变式、前置与后置条件写规格，隐式规格说明做到什么而不说明怎么做。据此先写隐式规格，只在计算本身是设计决定时写显式体。
- Fitzgerald, J., Larsen, P. G. (2009). *Modelling Systems: Practical Tools and Techniques in Software Engineering*, 2nd ed. Cambridge University Press：用 VDM-SL 的模块、状态与操作为系统建模并以工具验证。据此用模块的 `exports` 表达连接、用状态不变式表达连接面共享的规则。
- ISO/IEC 13817-1:1996, *Vienna Development Method — Specification Language — Part 1: Base language*：VDM-SL 的语法与语义。
- Overture, *VDM-10 Language Manual* (TR-001)：Overture 与 VDMJ 实现的语言版本，包括模块的 imports/exports 与 `struct` 导出。据此用不带 `struct` 的导出表达不承诺结构。
- Minsky, Y. "Effective ML."（"make illegal states unrepresentable"）：用类型排除不可能的组合。本项目只在观察者确实要按分支或读字段时才这样做，其余先写进 `inv` 与 `pre`/`post`。
- Liskov, B., Wing, J. (1994). "A Behavioral Notion of Subtyping." *ACM TOPLAS* 16(6)：可替换性取决于行为规格，不只取决于签名。据此把准入定律写成前置条件、后置条件与不变式，签名相容不等于可以接入。
- Parnas, D. L., Clements, P. C. (1986)，出处见「设计是什么」：接口规格包含 undesired events，即使用方能观察到的失败。据此要求可观察的失败是结局中的一支。

## 判据：充分与无偏差

- Jackson, M. (2000). "Problem Analysis and Structure." NATO Summer School, Marktoberdorf（[作者手稿](https://people.csail.mit.edu/dnj/teaching/6898/papers/mj-marktoberdorf.pdf)）；Jackson, M. (2005). "Problem frames and software engineering." *Information and Software Technology* 47, 903–912, DOI 10.1016/j.infsof.2005.08.004：需求、领域性质与机器规格是三份描述，要论证“规格 ∧ 领域性质 ⇒ 需求”。据此 `ssot-requirement` 为每条需求写领域性质与论证。机器与环境只经共享现象交互，环境一方只能观察机器交出的现象；据此要求参与者每一步用的值，都是它本来知道的或前一个连接交给它的。他在 *Software Requirements & Specifications*（1995）“The Fudge Factor” 一条与 *Problem Frames*（2001）中指出把环境目标写成不变式、或让调用方/环境直接断言“合法”会让系统本职的检验消失：一方面据此规定领域性质不写成不变式，另一方面据此提供理论模块层（`design/theory/`），避免跨模块领域代数退化成由调用方勾选的布尔检查清单（如一组 `isValid`/`checked* : bool`）或遮蔽一切约束的不透明 `token`，使规格真正能证伪非法值。
- Jones, C. B. (1990)，出处见「规格：VDM-SL」，§9.3：一个模型有偏差（bias），当且仅当存在两个不同的状态，任何一串可用的操作都区分不了它们；无偏差的模型只保留操作观察得到的区分。据此把“观察者需要才展开”落成无偏差判据，由 `ssot-verify-contract` 判断。§3.1：确定的函数也可以隐式规定，显式体是一种设计选择，不由“结果唯一”推出。
- Wing, J. M. (1990). "A Specifier's Introduction to Formal Methods." *Computer* 23(9), 8–22，DOI 10.1109/2.58215：规格要排除不可接受的实现，同时不带实现偏差（implementation bias）。据此要求每条约束的违反情形被规格拒绝，体与谓词只写约束要求的承诺。
- 工具的落地是本项目自己的近似，不是上述作者的方法：`ssot eval` 求出的违反实例只证明规格拒绝或接受了写下的那一个值；`hint.*` 只认得出语法上确定的迹象（没有 importer 或接线引用、没有读字段或按分支匹配者、没有被读写的状态分量），是否构成偏差由评审判断。

## 次序：Quint

- Lamport, L. (2002). *Specifying Systems*. Addison-Wesley：用状态与时序性质描述并发系统，在要检验的性质涉及崩溃与交错时对它们建模。据此把跨连接的先后、交错、停机与崩溃收束写成 Quint 接线，不写进 VDM。
- Newcombe, C. et al. (2015). "How Amazon Web Services Uses Formal Methods." *CACM* 58(4)：对设计做有界的模型检验，能找出测试难以触发的交错。据此用模拟与覆盖目标（`witness…`）检验少见的交错。
- Cockburn, A. (2000). *Writing Effective Use Cases*：主流程之外，每个失败分支都是一条扩展。据此要求被调连接返回的每一支可观察结局，调用方都有处理。

## 设计只呈现结果

- Parnas, D. L., Clements, P. C. (1986)，出处见「设计是什么」：文档呈现当前的设计，不记录试错过程。
- Brown, S. (2024)，出处见「架构与优先级」：架构图展示决策的结果，不表达决策本身。本项目不另设决策记录，依据、来源与被放弃的方案不写进任何载体。
- Jackson, M. (2001). *Problem Frames*：区分世界中系统不能设计的性质与系统本身；需求是期望在问题域中成立的性质，不是机器的功能列表。据此需求由结构回答、由盒子或接线兑现，或留给代码；需求的论证在 `ssot-requirement` 里只用来做深入判断。

## 工具

- [LikeC4](https://likec4.dev)：元素、关系、标签、逐层视图与部署模型的建模语言与模型 API；`check` 与 `render` 用它的进程内模型读出元素树、关系与视图；图由 `ssot render` 自己排版绘制，不用 LikeC4 的渲染。
- [VDMJ](https://github.com/nickbattle/vdmj)：VDM-SL 的解析器、类型检查器、证明义务生成器与解释器；`check` 用它做类型检查、证明义务与回放时的求值，`ssot eval` 用它在原样规格里求值。
- Battle, N., Ellyton, M. (2024). ["QuickCheck for VDM"](https://arxiv.org/abs/2410.02046). *Proceedings of the 22nd Overture Workshop*：为证明义务寻找反例或证明；`check` 把反例报成 `contract.po` 错误，把既没有证明、也没有找到反例的义务报成 `po.unknown` 提示交给评审；`ssot changes` 用它在抽样上为改动定类搜反例。
- [Quint](https://quint-lang.org)：基于 TLA 的规格语言；`check` 用它的类型检查、模拟与 ITF 轨迹输出。

## 存量系统逆向建模：核心裁剪、去具体化与模型内闭环

- Demirbas, M. (2025–2026). ["TLA+ Modeling Tips"](https://muratbuffalo.blogspot.com/2025/12/tla-modeling-tips.html) / ["The Two Abstractions of System Design: Hide or Reduce"](https://muratbuffalo.blogspot.com/2026/05/the-two-abstractions-of-system-design.html)（仓库 `literature/abstraction-and-bias/demirbas-2025-2026-hide-or-reduce-modeling-tips.md`）：区分沿代码目录封装的模块化抽象（Hide）与沿单一担心暴露并发交错的建模抽象（Reduce），提出默认省略、派生状态不入变量、排查非法全局知识及蓄意破坏注入检验。据此规定存量逆向按单一担心与核心本体纵切而不按代码目录 1:1 映射，并先用反例确认模型真的能拦住缺陷（`RAT-5`）。
- Houston, I., King, S. (1991). "CICS project report: Experiences and results from the use of Z in IBM." *VDM '91*, LNCS 551, DOI 10.1007/3-540-54834-3_34（仓库 `literature/reverse-specification/houston-king-1991-ibm-cics-z.md`）；Easterbrook, S. et al. (1998). "Experiences Using Lightweight Formal Methods for Requirements Modeling." *IEEE TSE* 24(1), DOI 10.1109/32.663994（仓库 `literature/reverse-specification/easterbrook-1998-nasa-lightweight-formal-methods.md`）：面对百万行存量系统与航天容错系统，主张掐尖式切片（只切高风险重构咽喉、跨子系统故障保护与模式切换，绝不全量补建）并按歧义类型与严重度分级送审。据此打破对单一 `git hotspots` 的排他依赖，建立“核心本体支点 + 修复热点”双信号掐尖与外围 95% 淘汰准则（`MIG-2`、`ITER-2`、`RAT-5`）。
- Zave, P. (2008). "Understanding SIP through Model-Checking." *IPTComm 2008*, LNCS 5310, DOI 10.1007/978-3-540-89054-6_13（仓库 `literature/closed-world-slicing/zave-2008-2015-understanding-sip-model-checking.md`）；Zave, P. (2012). "Using Lightweight Modeling to Understand Chord." *ACM SIGCOMM CCR* 42(2), DOI 10.1145/2185376.2185383；Zave, P. (2017). "How to Make Chord Correct." *IEEE TSE* 43(12), DOI 10.1109/TSE.2017.2655056（仓库 `literature/closed-world-slicing/zave-2012-2017-lightweight-modeling-chord.md`）：对庞大协议标准与既有环维护协议按单一完整生命周期纵切，以极简非确定环境事件封口；当极简环境击穿不变量时，绝不拖入外围代码凑绿灯，而是识别真实协议缺陷或显式补齐边界环境前提。据此规定存量逆向沿单一生命周期纵切核心切片，并用最小边界前提而非拉入外围实现消解假反例。
- Abrial, J.-R. (2010). *Modeling in Event-B: System and Software Engineering*, Ch. 2. Cambridge University Press, DOI 10.1017/CBO9781139195881（仓库 `literature/closed-world-slicing/abrial-2010-event-b-closed-system-modeling.md`）；Pressler, R. (2017). ["TLA+ in Practice and Theory (Part 1 & Part 4)"](https://pron.github.io/posts/tlaplus_part1)（仓库 `literature/closed-world-slicing/pressler-2017-tla-in-practice-and-theory.md`）：封闭系统建模要求将控制器逻辑与极简可观察环境动作组合为自足宇宙；抽象即行为超集，被裁剪的外围子系统必须坍缩为更宽松的非确定性神谕，而非写成缩水版实现代码桩。据此规定行为层封闭环境用每步 `nondet` 环境动作建模，严禁为跑通模型而复刻外围内部路由与状态（`QNT-4`、`RAT-5`）。
- de Alfaro, L., Henzinger, T. A. (2001). "Interface Automata." *ESEC/FSE 2001*, DOI 10.1145/503209.503226（仓库 `literature/closed-world-slicing/de-alfaro-henzinger-2001-interface-automata.md`）；Dolev, D., Yao, A. C. (1983). "On the Security of Public Key Protocols." *IEEE Transactions on Information Theory* 29(2), DOI 10.1109/TIT.1983.1056650（仓库 `literature/closed-world-slicing/dolev-yao-1983-public-key-protocols.md`）：接口自动机以“存在善意封闭环境避开非法态”判定开放切片的相容性；Dolev-Yao 模型将复杂不可信网络与中介整体坍缩为单一非确定对抗神谕。据此确立封闭环境复杂度反倒挂判据——若最小合法环境比核心切片本身更重，说明切口划在了高内聚模块内部，须退回重切（`VBEH-2`、`RAT-5`）。
- Boukhari, Y., Widder, J., Moreira, G. (2025). ["Message Soup: the Secret Sauce for Consensus Specifications"](https://quint.sh/posts/soup)（仓库 `literature/closed-world-slicing/boukhari-2025-quint-message-soup-consensus.md`）：在 Quint 建模存量共识协议时，剥离点对点队列、收件箱与去重表，将全网在途与历史消息降维为单调递增集合加阈值守卫，仅当担心本身涉及队列溢满或回收时才展开通道。据此规定行为层在传输细节非关注点时优先采用单调消息集合降维封闭环境（`QNT-4`）。
- Skarupke, M. (2020). ["Using TLA+ in the Real World to Understand a Glibc Bug"](https://probablydance.com/2020/10/31/using-tla-in-the-real-world-to-understand-a-glibc-bug/)（仓库 `literature/cases-distributed-and-concurrency/skarupke-2020-tla-real-world-glibc-bug.md`）；VanBenschoten, N. (2019). ["Parallel Commits: An atomic commit protocol for globally distributed transactions"](https://www.cockroachlabs.com/blog/parallel-commits/)（仓库 `literature/cases-databases-and-storage/vanbenschoten-2019-cockroachdb-parallel-commits-tla.md`）：对存量 C 标准库锁原语与分布式事务引擎做降维建模，将不怀疑的底层锁/内核原语与单分片共识替换为最简原子替身，并用外部可观察提交谓词包裹内部优化态（如 `STAGING`），不把内部优化机制写死为外部不变量。据此规定存量逆向把已依赖底层底座坍缩为原子替身或 `token`，且仅在外部可观察端口表述承诺。
- Hochstein, L. (2024). ["Reproducing a Java 21 virtual threads deadlock scenario with TLA+"](https://surfingcomplexity.blog/2024/08/01/reproducing-a-java-21-virtual-threads-deadlock-scenario-with-tla/) / ["Multi-version concurrency control in TLA+"](https://surfingcomplexity.blog/2024/10/31/multi-version-concurrency-control-in-tla/) / ["Extending MVCC to be serializable, in TLA+"](https://surfingcomplexity.blog/2024/11/03/extending-mvcc-to-be-serializable-in-tla/)（仓库 `literature/cases-databases-and-storage/hochstein-2024-mvcc-and-virtual-threads-tla.md`）：仅用数个状态变量重现 JVM 虚拟线程固定死锁并校准错误心智模型，同时展示标准 MVCC（快照隔离）与 SSI（可串行化）是故意的产品/性能契约分叉而非一律须消除的缺陷。据此规定存量逆向须严格区分违背基本底线的真实缺陷与应留给产品拍板的隔离/一致性契约取舍。
- Vanlightly, J. (2024). ["Understanding Apache Iceberg's Consistency Model"](https://jack-vanlightly.com/analyses/2024/8/6/apache-icebergs-consistency-model-part-3) 系列与 [table-formats-tlaplus](https://github.com/Vanlightly/table-formats-tlaplus)（仓库 `literature/cases-databases-and-storage/vanlightly-2024-apache-iceberg-consistency.md`）：剥离 Parquet 列编码与查询优化器，以不可变对象存储、原子目录提交与 Compaction/RowDelta 暴露 Undelete 异常，揭示“目录库提供可选校验、计算引擎决定开启组合”及孤儿文件回收的跨边界暧昧责任。据此规定存量逆向把后台维护动作纳入并发闭环，并将跨模块委托的策略开关显式标为暧昧候选交由人裁决。
- Matrix.org Security Team & Spec Core Team (2025). ["Project Hydra: Improving state resolution in Matrix"](https://matrix.org/blog/2025/08/14/project-hydra-improving-state-resolution-in-matrix) 与 [MSC4297](https://github.com/matrix-org/matrix-spec-proposals/blob/main/proposals/4297-state-resolution-v2_1.md)；Albrecht, M. R., Celi, S., Dowling, B., Jones, D. (2023). "Practically-Exploitable Cryptographic Vulnerabilities in Matrix." *IEEE S&P 2023*, DOI 10.1109/SP46215.2023.10351027；Albrecht, M. R., Dowling, B., Jones, D. (2024). "Device-Oriented Group Messaging: A Formal Cryptographic Analysis of Matrix's Core." *IEEE S&P 2024*, DOI 10.1109/SP54263.2024.00075（仓库 `literature/cases-distributed-and-concurrency/matrix-2023-2025-hydra-state-resolution-and-e2ee.md`）：将联邦事件 DAG 状态消解纯函数代数与不可信 Homeserver 对抗下的多设备 E2EE 信任状态机正交拆开，既定位了两处集合定义缺陷（CVE-2025-49090）与类型域隔离缺失，又证明“新设备历史密钥共享”与“严格前向保密 FS / 受损后安全 PCS”在逻辑上互斥。据此规定正交机制拆分为独立理论/行为切片，互斥的产品与安全诉求立为命名解释族交由人拍板。
- Zave, P., Jackson, M. (1997). "Four Dark Corners of Requirements Engineering." *ACM TOSEM* 6(1), DOI 10.1145/237432.237434（仓库 `literature/abstraction-and-bias/zave-jackson-1997-four-dark-corners.md`）；Gunter, C. A., Gunter, E. L., Jackson, M., Zave, P. (2000). "A Reference Model for Requirements and Specifications." *IEEE Software* 17(3), DOI 10.1109/52.896248（仓库 `literature/abstraction-and-bias/gunter-2000-wrspm-reference-model.md`）：将现象词汇划分为环境隐藏、环境可见、系统可见与系统隐藏四象限，并区分环境陈述语气与系统祈使语气。据此建立去具体化五问的第一道词汇闸门：凡含系统私有实现词汇且无法改写为外部共享现象的候选规则，一律判为内部实现不变量予以淘汰（`JUDGE-2`、`RAT-5`）。
- Bartussek, W., Parnas, D. L. (1978). "Using Assertions About Traces to Write Abstract Specifications for Software Modules." *LNCS* 65, DOI 10.1007/3-540-08934-9_80（仓库 `literature/abstraction-and-bias/bartussek-parnas-1978-trace-assertion-method.md`）；Goguen, J., Malcolm, G. (2000). "A Hidden Agenda." *Theoretical Computer Science* 245(1), DOI 10.1016/S0304-3975(99)00275-3（仓库 `literature/abstraction-and-bias/goguen-malcolm-2000-hidden-agenda.md`）：以可见值域与隐藏状态域的外部调用迹等价商集界定模块抽象状态。据此建立去具体化第二道调用迹闸门：逆向拟写入契约 `state` 的任何状态分量或不变量，必须存在两条外部调用历史及后续观察后缀使其在可见端口产生可区分行为，否则淘汰（`JUDGE-2`、`VCTR-2`、`RAT-5`）。
- Hayes, I. J., Jones, C. B. (1989). "Specifications are not (necessarily) executable." *Software Engineering Journal* 4(6), DOI 10.1049/sej.1989.0045（仓库 `literature/abstraction-and-bias/hayes-jones-1989-specs-not-necessarily-executable.md`）；Meyer, B. (1985). "On Formalism in Specifications." *IEEE Software* 2(1), DOI 10.1109/MS.1985.229776（仓库 `literature/abstraction-and-bias/meyer-1985-formalism-in-specifications.md`）：可执行代码被迫在平局决胜、遍历顺序等处做出确定性选择，而规格无需可执行，剔除后不放大合法实现集的条款属于噪声。据此建立去具体化第三道去确定化松绑闸门：将代码的偶然确定性退化为隐式 `pre`/`post` 或非确定自由后，若仅放进等价好实现，则禁止写死显式体或唯一确定后置条件（`JUDGE-2`、`RAT-5`）。
- van Lamsweerde, A. (2001). "Goal-Oriented Requirements Engineering: A Guided Tour." *RE 2001*, DOI 10.1109/ISRE.2001.948567（仓库 `literature/abstraction-and-bias/van-lamsweerde-2001-goal-oriented-re.md`）；Swartout, W., Balzer, R. (1982). "On the Inevitable Intertwining of Specification and Implementation." *CACM* 25(7), DOI 10.1145/358557.358572（仓库 `literature/abstraction-and-bias/swartout-balzer-1982-intertwining-spec-impl.md`）：区分沿目标分解链上溯的 AND 必经目标与 OR 可选技术分支，并指出既有系统的规格与历史实现决策在演化中必然交织外泄。据此建立去具体化第四、五道溯源与历史交织闸门：即便某条规则外部可观察，只要源于历史技术折衷或 OR 替代方案，禁止 AI 私自固化或删除，必须送审或落为命名解释族（`JUDGE-2`、`RAT-5`）。
- Heninger, K. L. (1980). "Specifying Software Requirements for Complex Systems: New Techniques and Their Application." *IEEE TSE* SE-6(1), DOI 10.1109/TSE.1980.230208（仓库 `literature/reverse-specification/heninger-1980-a7e-software-requirements.md`）；Leveson, N. G. et al. (1994). "Requirements Specification for Process-Control Systems." *IEEE TSE* 20(9), DOI 10.1109/32.317428（仓库 `literature/reverse-specification/leveson-1994-tcas-ii-rsml.md`）：在 A-7E 与 TCAS II 存量系统逆向中确立“旧代码仅作线索、意图存疑强制标注待决并附业务质询单”的纪律，指出单看存量代码无法恢复丢失的意图层级。据此规定逆向不以源码结构为蓝本，对代码丢失意图层级的暧昧规则强制输出人类审核单而非由 AI 代裁（`ITER-3`、`JUDGE-3`、`RAT-5`）。
- Börger, E. (2007). "Construction and analysis of ground models and their refinements as a foundation for validating computer-based systems." *Formal Aspects of Computing* 19(2), DOI 10.1007/s00165-006-0019-y（仓库 `literature/reverse-specification/borger-2007-asm-ground-models.md`）；Leuschel, M., Butler, M. (2008). "ProB: An Automated Analysis Toolset for the B Method." *STTT* 10(2), DOI 10.1007/s10009-007-0063-9（仓库 `literature/spec-validation-and-triage/leuschel-butler-2008-prob-b-method.md`）：主张从存量系统提纯可执行基础模型（Ground Model），在不绑定业务代码的前提下于纯模型内检验初始态可满足、无意外死锁汇态与全部操作守卫真实可达。据此坚持纯手写模型内闭环验证，不引入源码自动转译或模型—代码 Trace 一致性回验（`SSOT-1`、`RAT-5`）。
- Kupferman, O. (2006). "Sanity Checks in Formal Verification." *CONCUR 2006*, LNCS 4137, DOI 10.1007/11817949_3（仓库 `literature/spec-validation-and-triage/kupferman-2006-sanity-checks-formal-verification.md`）；Wayne, H. (2024). ["Don't let Alloy facts make your specs a fiction"](https://www.hillelwayne.com/post/alloy-facts/)（仓库 `literature/spec-validation-and-triage/wayne-2024-alloy-facts-make-specs-fiction.md`）：指出绿灯通过可能源于前件永不触发的规格空转或模型悬空死动作，且把“环境不会出错”写成全局公理会剪掉坏世界导致虚构全绿。据此在 `ssot check` 中新增 `behavior.dead-action`（`error`）拦截 `step` 分发中 0 次命中的悬空死动作，并禁止把环境假定写成全局不变式或靠阻断环境动作凑绿灯（`CLI-5`、`QNT-4`、`RAT-5`）。
- Nelson, T., Danas, N., Dougherty, D. J., Krishnamurthi, S. (2017). "The Power of 'Why' and 'Why Not': Enriching Scenario Exploration with Provenance." *ESEC/FSE 2017*, DOI 10.1145/3106237.3106272（仓库 `literature/spec-validation-and-triage/nelson-2017-amalgam-why-why-not-provenance.md`）；Nelson, T. et al. (2024). "Forge: A Tool and Language for Teaching Formal Methods." *PACMPL* 8 (OOPSLA1), DOI 10.1145/3649833（仓库 `literature/spec-validation-and-triage/nelson-2024-forge-teaching-formal-methods.md`）；Greenman, B., Saarinen, S., Nelson, T., Krishnamurthi, S. (2023). "Little Tricky Logic: Misconceptions in the Understanding of LTL." *The Art, Science, and Engineering of Programming* 7(2), DOI 10.22152/programming-journal.org/2023/7/7（仓库 `literature/spec-validation-and-triage/greenman-2023-little-tricky-logic-ltl.md`）；Mendoza, D., Mavridou, A., Katis, A., Trippel, C. (2026). "ARTEMIS: Automating Requirements Formalization Using LLMs and Low-Complexity Distinguishing Traces for Semantic Validation." *ICSE 2026*, DOI 10.1145/3744916.3787815（仓库 `literature/spec-validation-and-triage/mendoza-2026-artemis-distinguishing-traces.md`）：分别提出约束溯源（Amalgam 的 Why/Why-Not 判定蕴含、过约束或真分歧）、正反对照见证对（Forge 的 Wheat/Chaff）、时序语义高频歧义槽位分类学，以及以低复杂度平衡区分轨迹让人类通过“允许 / 禁止”对数级消解候选解释（ARTEMIS）。据此规定暧昧候选规则审核单必须包含“溯源判定 + 正反见证对 + 最短区分场景二选一拍板题”，严禁只抛抽象公式给用户（`JUDGE-3`、`ITER-3`、`RAT-5`）。

## 理论参考

### 不精确的规格与精化

- Siek, J. G., Vitousek, M. M., Cimini, M., Boyland, J. T. (2015). "Refined Criteria for Gradual Typing." *SNAPL 2015*, LIPIcs 32, 274–293（[DROPS](https://drops.dagstuhl.de/entities/document/10.4230/LIPIcs.SNAPL.2015.274)）：提出 gradual guarantee，刻画只在类型标注的精度上不同的两个程序之间的关系：把标注改得更不精确，原本能通过类型检查的程序仍然通过，原本能无错运行的程序仍然无错运行。
- Garcia, R., Clark, A. M., Tanter, É. (2016). "Abstracting Gradual Typing." *POPL 2016*, 429–442（[作者版](https://pleiad.cl/papers/2016/garciaAl-popl2016.pdf)）：用抽象解释给不精确的类型下语义：具体化函数把一个不精确类型映到它可能代表的精确类型的集合，抽象函数反向，二者构成 Galois 连接；类型之间的精度序与具体化集合的包含重合；静态关系按“存在某个精确实例使之成立”提升，判断的是成立的可能性。
- Bader, J., Aldrich, J., Tanter, É. (2018). "Gradual Program Verification." *VMCAI 2018*, LNCS 10747, 25–46（[Springer](https://link.springer.com/chapter/10.1007/978-3-319-73721-8_2)）：把渐进类型的方法用于程序验证：规格用 `?` 标出不精确的部分；静态验证在必要且不矛盾时乐观地加强不精确的规格，并在这些位置插入运行期检查；规格全部精确时等同静态验证，全部不精确时等同动态验证。
- Zimmerman, C., DiVincenzo, J., Aldrich, J. (2024). "Sound Gradual Verification with Symbolic Execution." *PACMPL* 8 (POPL), Article 85（[ACM](https://dl.acm.org/doi/10.1145/3632927)）：为基于符号执行的渐进验证给出形式化与可靠性证明，覆盖运行期检查的生成；形式化过程中找出并修正了一个已实现工具的可靠性缺陷。
- Omar, C., Voysey, I., Hilton, M., Aldrich, J., Hammer, M. A. (2017). "Hazelnut: A Bidirectionally Typed Structure Editor Calculus." *POPL 2017*（[arXiv](https://arxiv.org/abs/1607.04180)）：带洞（hole）的双向类型 λ 演算；编辑动作作用在静态上有意义的不完整项上，每一个编辑状态都良类型；元理论在 Agda 中机械化。
- Omar, C., Voysey, I., Chugh, R., Hammer, M. A. (2019). "Live Functional Programming with Typed Holes." *PACMPL* 3 (POPL), Article 14（[arXiv](https://arxiv.org/abs/1805.00155)）：为不完整的函数式程序给出动态语义：空洞代表缺失的表达式或类型，非空洞包住类型不一致之处；求值遇到洞不中止，而是绕过洞继续，并记录每个洞实例所处的闭包。

### 接口与契约的代数

- Raclet, J.-B., Badouel, É., Benveniste, A., Caillaud, B., Legay, A., Passerone, R. (2011). "A Modal Interface Theory for Component-based Design." *Fundamenta Informaticae* 108(1–2), 119–149（[HAL](https://hal.archives-ouvertes.fr/inria-00554283)）：统一接口自动机与模态规格：模态规格的迁移分为 must（每个实现都必须有）与 may（实现可以有），没有的迁移即禁止；模态精化要求抽象规格的 must 迁移在具体规格中出现，具体规格的 may 迁移为抽象规格所允许；完整给出模态接口代数。
- Benveniste, A., Caillaud, B., Nickovic, D., Passerone, R., Raclet, J.-B., Reinkemeier, P., Sangiovanni-Vincentelli, A., Damm, W., Henzinger, T. A., Larsen, K. G. (2018). "Contracts for System Design." *Foundations and Trends in Electronic Design Automation* 12(2–3), 124–400（[作者版](https://people.rennes.inria.fr/Albert.Benveniste/pub/ContractsMonograph2018.pdf)）：契约的元理论：契约之间有精化序，合成对精化单调，覆盖假设/保证契约、rely/guarantee、接口自动机与模态接口等具体理论；假设/保证契约是二元组 (A, G)，A 刻画组件被期望运行的环境，G 刻画组件在这些环境下的承诺。
- Incer, I. (2022). *The Algebra of Contracts*. PhD thesis, UC Berkeley, EECS-2022-99（[技术报告](https://www2.eecs.berkeley.edu/Pubs/TechRpts/2022/EECS-2022-99.pdf)）：把契约的运算整理成代数：商是合成的伴随，回答“已知整体规格与一部分组件时，其余组件必须满足什么”；给出假设/保证契约的商的显式公式，并把满足要求的契约全体（商集）刻画为一个区间。
- Clarkson, M. R., Schneider, F. B. (2010). "Hyperproperties." *Journal of Computer Security* 18(6), 1157–1210（[作者版](https://www.cs.cornell.edu/fbs/publications/Hyperproperties.JCS.pdf)）：超性质是迹性质的集合，约束多次执行之间的关系，能表达信息流等单条迹表达不了的性质；安全与活性推广到超性质；精化对安全超性质适用，但与迹性质不同，精化可能破坏超性质。
- Incer, I., Benveniste, A., Sangiovanni-Vincentelli, A., Seshia, S. A. (2022). "Hypercontracts." *NFM 2022*, LNCS 13260, 674–692（[arXiv](https://arxiv.org/abs/2106.02449)）：环境与实现都用超性质表达的假设/保证形式，带精化、合成与商；其中的 conic hypercontracts 以假设/保证契约为特例。

### 从模型发现定律

- Smallbone, N., Johansson, M., Claessen, K., Algehed, M. (2017). "Quick Specifications for the Busy Programmer." *Journal of Functional Programming* 27, e18（[作者版](https://smallbone.se/papers/quickspec2.pdf)）：QuickSpec 2：给定一组函数与测试数据生成器，按项的大小枚举候选等式并用测试筛选，得出这组函数满足的等式定律；能由已发现定律推出的候选不再测试；输出的定律只经过测试，没有证明。

### 意图与形式之间

- Lahiri, S. K. (2024). "Evaluating LLM-driven User-Intent Formalization for Verification-Aware Languages." *FMCAD 2024*, 142–147（[arXiv](https://arxiv.org/abs/2406.09757)）：检查实现是否满足规格可以机械地定义，但没有算法能保证规格本身正确表达了用户意图；以测试作为代理判定者定义两项度量：规格在全部验证测试上接受参考实现（正确性），规格拒绝参考实现的变异输出（完备性）；基准集作者标为强规格的一份 Dafny 规格，在变异测试下完备性只有 0.6。
- Sun, C., Sheng, Y., Padon, O., Barrett, C. (2024). "Clover: Closed-Loop Verifiable Code Generation." *SAIV 2024*, LNCS, 134–155（[arXiv](https://arxiv.org/abs/2310.17807)）：对代码、形式标注与自然语言说明做闭环一致性检查：由其中一份生成另一份再与原件比较，并用验证器检查代码满足标注；论文的假设是检查全部通过时，代码相对标注正确、标注完整刻画功能、说明准确反映代码；在 Dafny 上评估。

### 异构规格

- Object Management Group (2018). *The Distributed Ontology, Model, and Specification Language (DOL)*, Version 1.0（[OMG](https://www.omg.org/spec/DOL/)）：一种元语言，组织用不同逻辑写成的本体、模型与规格及它们之间的映射；语义建在由多个 institution 及其态射、余态射组成的逻辑图上；由 Heterogeneous Tool Set（Hets）实现。

### 行为规格的组合、开放边界与活性

- Abadi, M., Lamport, L. (1993). "Composing Specifications." *ACM TOPLAS* 15(1), 73–132，DOI 10.1145/151646.151649：给出并发开放系统假设/保证规格的组合原理：口吃不变性（stuttering invariance）允许不同抽象层与不同步调的组件沿共享边界精化与组合；安全性（safety）在循环依赖的假设/保证下仍可按有限前缀归纳组合，而活性（liveness）不能随意组合，须借助机器封闭性（machine-closed，活性约束不排除任何合法有限前缀）避免与安全性冲突。
- Wayne, H. (2021). ["Why Specifications Don't Compose"](https://www.hillelwayne.com/post/spec-composition/)：以线性时序逻辑说明为什么两条独立的行为规格不能简单合取或析取拼装：异步交错会触发帧问题（未提及的变量可任意变化）、破坏依赖“下一步”的性质与原有公平性假设；口吃不变性在变量不相交时恢复合取组合性，但一旦存在共享状态，各自封闭的规格会在共享变量上产生互斥约束。
- Wayne, H. (2024). ["Composing TLA+ Specifications with State Machines"](https://www.hillelwayne.com/post/composing-tla/)：演示一种在 TLA+ 中组合开放规格的模式：被组合组件将状态区分为 `internal` 与 `external` 并仅对内部状态保持口吃不变（`[][Next]_internal`），单独检验时通过外包环境驱动（`MC*`）封闭开放世界；系统层检验对各组件的精化，使组件各自证得的性质（含公平性下的活性，如暴露无限重试活锁）沿精化关系传递；同时指出该模式不适用于对等组件与一对多（1-to-N）参数化实例组合。
