# 目标导向的需求工程导览（GORE：WHY 链溯源与 AND/OR 精化）

> 作者：Axel van Lamsweerde
> 出处：*Proceedings of the 5th IEEE International Symposium on Requirements Engineering (RE'01)*, Toronto, August 2001, pp. 249–262, DOI: `10.1109/ISRE.2001.948567`（作者公开 PDF：`https://webperso.info.ucl.ac.be/~avl/files/RE01.pdf`）
> 类型：中文精读整理（原文版权归原作者/出版方所有）

传统的软件建模与面向对象分析习惯把编程概念向上抽象到需求层（例如直接画类图、状态机和用例），却普遍缺失了需求工程最上游的一环：**系统为什么（WHY）需要这些功能与约束？** Axel van Lamsweerde 这篇受邀在 RE'01 发表的经典综述，系统梳理了**目标导向的需求工程（Goal-Oriented Requirements Engineering, GORE）**的完整图谱——涵盖目标的本质与分类、基于 KAOS / NFR / i* 的目标建模、半形式化与实时线性时序逻辑规格、目标验证与障碍/冲突推理，并以旧金山湾区捷运（BART）自动列车控制系统为真实安全关键案例走完了从高层战略目标到软件操作契约的全流程。阅读本文可以明确回答四个问题：为什么仅有“需求”不够、必须引入“目标”来判定需求完备性与相关性；如何借由 **WHY/HOW 双向问答** 与 **AND/OR 精化树** 区分核心本质约束与可替代设计分支；目标如何通过责任分配分化为软件“需求（Requirement）”与环境“假设（Assumption）”；以及如何用形式化的**障碍分析（Obstacle Analysis）**与**分歧检测（Divergence Management）**对过于理想化的初始规格进行去理想化加固。

## 一、目标是什么，以及为什么需求工程离不开目标

van Lamsweerde 沿用 Jackson 与 Zave 的语气区分指出：**目标（Goal）是系统应当达成的意图性质，属于祈使陈述（optative statements）**。目标横跨从高层战略意图（如“运送更多乘客”“提供无处不在的现金服务”）到底层技术约束（如“加速指令按时送达”“输错密码 3 次吞卡”）的多个抽象层级，覆盖功能性关注与非功能性质量（安全、安保、准确度、性能等）。

值得注意的是，系统本质上是**复合系统（composite system）**，包含软件和环境，由人类、硬件设备与软件模块等具有行为选择权的**主体（Agents）**协同构成。单个目标往往需要多个主体协作才能达成；随着精化推进，当某个叶子目标被分配给**单个主体**负责时，便发生关键分化：

- 分配给**待建软件内部**单一主体的终端目标 $\longrightarrow$ **需求（Requirement）**（软件可强制保证）；
- 分配给**外部环境**单一主体的终端目标 $\longrightarrow$ **假设/期望（Assumption / Expectation）**（软件无法强迫，依赖物理定律、组织规范或人工操作满足）。

作者列举了目标在需求工程中的七大不可替代作用，其中前几条直击规格边界的核心：

1. **需求完备性的精确判据**：若需求 $R$、环境假设 $As$ 与领域性质 $D$ 合在一起能逻辑推出全部目标 $G$（且无矛盾）：
   $$R, As, D \models g \quad (\forall g \in G), \qquad R, As, D \not\models \text{false}$$
   则称需求规格相对于目标集 $G$ 是充分完备的。
2. **剔除无关需求的精确判据（相关性 / Pertinence）**：一条需求只有在**至少参与证明某一条目标的成立**时才是相关的；否则就是应当删去的多余约束。
3. **提供理由与纵向可追溯性**：目标精化树天然连接高层商业/安全战略与底层技术细节，解答“为什么必须有这条规则”。
4. **支撑方案空间探索**：替代性的目标精化分支恰好处于决策者可以评审的抽象高度，用来比较不同系统提案与自动化边界。
5. **稳定层与易变层解耦**：高层目标高度稳定，底层需求只是实现目标的某一种具体方案；系统演进时，新旧版本往往只是同一高层目标树下的不同替代精化分支。
6. **冲突检测与消解的根源**与**系统化驱动需求细化**（连同场景互补）。

van Lamsweerde 还特别澄清一个常见误解：GORE **绝非纯自顶向下的瀑布流程**。引用 Swartout & Balzer（1982），他强调目标识别与需求细化天然交织——工程中往往需要结合**自顶向下问 HOW（精化）**与**自底向上问 WHY（抽象）**双向推进。

## 二、目标的分类体系与建模关联

### 1. 目标分类轴
- **功能性 vs. 非功能性**：功能目标细分为满足请求目标（satisfaction goals）与信息同步目标（information goals）；非功能目标包括准确度（accuracy，即软件对象状态准确反映物理环境对象状态）、性能（时间/空间）、安全性（safety）、安保性（机密/完整/可用）等。
- **硬目标（Hard Goals）vs. 软目标（Softgoals）**：硬目标有清晰可验证的满足判据（如 KAOS 中可形式证明）；软目标（源自 Mylopoulos / Chung 等人的 NFR 框架）无法非黑即白地判定“绝对满足”，只能用**满意化（satisficing）**及正负贡献权重（`+`、`++`、`-`、`--`）来在多个备选方案间做定性权衡。
- **按时序行为模式分类（KAOS 核心四类 + 优化）**：
  - **Achieve（达成）**：$P \Rightarrow \Diamond Q$（触发条件 $P$ 成立时，未来终将达到目标状态 $Q$，生成行为）；
  - **Cease（终止）**：$P \Rightarrow \Diamond \neg Q$（某状态终将被消除）；
  - **Maintain（维持）**：$P \Rightarrow \Box Q$（或记作 $P \Rightarrow Q$，在未来所有状态持续保持 $Q$，限制行为）；
  - **Avoid（避免）**：$P \Rightarrow \Box \neg Q$（绝不允许进入危险状态 $Q$）；
  - **Optimize（优化）**：比较不同行为以偏好更能满足某软目标的方案。

### 2. AND/OR 精化图与跨子模型链接
借鉴人工智能中的问题归约图，目标之间通过 **AND/OR 精化图**组织：
- **AND-精化（AND-refinement）**：将父目标分解为一组子目标，**全部子目标同时满足**才足以推出父目标；
- **OR-精化（OR-refinement）**：将父目标关联到多组替代精化方案，**任选其中一组方案**即可达成父目标（这正是探索不同架构与自动化边界的显式载体）；
- **冲突链接（Conflict link）**：标记两个目标之间可能互相阻碍的关系。

在 KAOS 框架中，目标模型还作为驱动核心，向外链接另外三个互补子模型：通过对象引用派生**对象模型**（实体、属性、关系——只收目标需要的概念），通过责任链接（OR-责任可切换软件/环境边界）建立**主体责任模型**（由此机械导出各主体的受监测变量与受控变量接口），以及通过**操作化链接（Operationalization）**把终端目标转化为软件操作的领域前后置条件（`DomPre`/`DomPost`）与强化后的需求前后置/触发条件（`ReqPre`/`ReqPost`/`ReqTrig`）。

## 三、形式化精化模式、障碍分析与分歧管理

van Lamsweerde 用 KAOS 的“双按钮（2-button）”机制展示了如何按需启用实时线性时序逻辑（对非关键处写半形式化模板，对安全关键处写形式化公式），并在第 5–6 节详细展开了三种强有力的推理机制：

### 1. 可复用的形式精化模式
无需每次手动做繁琐的时序逻辑证明，可以直接套用经一次证毕的精化模式库，顺带揪出遗漏的隐含子目标。例如：
- **里程碑分解模式（Decomposition-by-milestone）**：将 $P \Rightarrow \Diamond Q$ 拆为 $P \Rightarrow \Diamond R$ 与 $R \Rightarrow \Diamond Q$；
- **分情况分解模式（Decomposition-by-case）**：将 $P \Rightarrow \Diamond Q$ 拆为 $P \land R \Rightarrow \Diamond Q$、$P \Rightarrow \Diamond R$ 以及极易被人工遗漏的保持条件 $P \Rightarrow P \,\mathcal{W}\, Q$（在达成 $Q$ 前维持 $P$）。在论文的列车区间前进例中，正是套用此模式自动发现了遗漏的子目标 `Maintain[TrainWaiting]`。

### 2. 障碍驱动的去理想化细化（Obstacle-Driven Elaboration）
初版目标与需求往往过于理想化，忽视了主体可能发生故障或异常行为。van Lamsweerde 定义：条件 $O$ 构成目标 $G$ 在领域 $Dom$ 下的**障碍（Obstacle）**，当且仅当：
$$\{O, Dom\} \models \neg G \quad \text{（阻碍性）}, \qquad Dom \not\models \neg O \quad \text{（领域一致性，即现实可能发生）}$$

通过将目标取反并结合领域知识做溯因推导，可以生成完备的、以目标为根的障碍树（goal-anchored fault tree）。在 BART 列车案例中，针对“加速指令按时发出/送达/安全”等子目标，系统推导出指令漏发、延迟、发错车、数据损坏、列车信息过期（`OutOfDateTrainInfo`）等障碍；进而对应六类标准消解策略：**目标替换、主体替换、目标弱化、目标恢复、障碍缓解、障碍预防**（例如把安全加速校验改派给车站安全计算机属于主体替换，引入“消息时间戳过期则全制动”属于障碍缓解）。

### 3. 冲突与分歧管理（Divergence Management）
需求工程中冲突是常态，且大量冲突并非赤裸裸的直接逻辑矛盾，而是更隐蔽的**分歧（Divergence）**——即存在某个非平凡的现实边界条件 $B$，一旦 $B$ 发生，原本各自无害的一组目标 $G_1, \dots, G_n$ 合起来就会产生逻辑矛盾：
$$\{B, \bigwedge_i G_i, Dom\} \models \text{false}, \qquad \{B, \bigwedge_{j \neq i} G_j, Dom\} \not\models \text{false}$$

在 BART 真实案例中，为了安全保持车距，目标 `Maintain[CmdedSpeedCloseToPhysicalSpeed]` 要求加速时指令速度不高于当前物理速度加与障碍距离相关的安全余量 $f(\text{dist})$；但为了行驶平顺，目标 `Maintain[CmdedSpeedAbove7mphOfPhysicalSpeed]` 又要求加速时指令速度比物理速度高出 7 mph 以上。形式化分歧检测精准定位出边界条件 $\Diamond(\exists tr.\; tr.\text{AccCM} \ge 0 \land f(\text{dist}) \le 7)$——当距离障碍很近时安全与平顺发生正面碰撞！消解结果一目了然：安全目标绝不动摇，将平顺目标弱化为“除非 $f(\text{dist}) \le 7$”。

## 四、对软件设计规格与存量逆向建模的方法论启示

前面几篇文献（Zave–Jackson、WRSPM、Bartussek–Parnas、Goguen–Malcolm、Hayes–Jones、Meyer）共同解决的是“把不可见内部实现拦在规格门外”；但存量代码里最棘手的一类陷阱恰恰在于：**某条规则完全落在共享接口 $e_v \cup s_v$ 上、100% 外部可观察，却仍然不是本质业务契约！**

van Lamsweerde（2001）的 WHY 链溯源与 AND/OR 精化树，恰好补齐了这道突破“可观察 $\neq$ 本质”盲区的关键闸门：

1. **三步 WHY 链分流检验（Goal-Traceability Test）**：面对存量代码里一条外部可观察的规则，不断向上追问“WHY 它必须成立？”，根据 WHY 链的终点分成三类：
   - **终点落回另一条内部实现选择**（如“因为底层 WAL 块大小是 4KB”“因为用了单线程事件循环”）$\longrightarrow$ **设计衍生约束（Design-Induced Constraint）**，并非原生业务需求；
   - **终点指向某个上层目标的 OR-精化分支之一**（存在其他同样能达成该上层目标的替代方案，例如“客户端带 24 小时幂等键”只是达成“防重复扣款”这一上层目标的 OR 分支之一，而非唯一方案）$\longrightarrow$ **当前方案选择 / 设计自由**，绝不能冒充唯一不可更改的本质不变量；
   - **位于上层核心领域目标的 AND 必经节点** $\longrightarrow$ 才是真正的**本质不变量**。
2. **利用“相关性判据”瘦身存量规格**：任何在 WHY 链上挂不到任何真实利益方目标、也无法解释其保护对象（障碍缓解或安全维持）的孤立规则，都应当被高度怀疑为历史遗留噪声。
3. **借助责任分配划清软件承诺与环境假设**：逆向审视存量系统的端到端目标时，务必像 KAOS 那样明确区分哪些叶子约束由本软件承担（Requirement），哪些其实是依赖外部调用方、运维规程或上游服务承担的假设（Assumption）。
