# 原子可见性下的事务一致性模型统一框架：抽象执行、公理谱系与操作等价性

> 作者：Andrea Cerone, Giovanni Bernardi, Alexey Gotsman（IMDEA Software Institute）
> 出处：*26th International Conference on Concurrency Theory (CONCUR 2015)*，LIPIcs Vol. 42，pp. 58–71，DOI: https://doi.org/10.4230/LIPIcs.CONCUR.2015.58
> 类型：中文精读整理（原文版权归原作者/出版方所有）

这篇整理自 Andrea Cerone、Giovanni Bernardi 与 Alexey Gotsman 发表于 CONCUR 2015 的经典论文《A Framework for Transactional Consistency Models with Atomic Visibility》。现代大规模复制数据库（地理分布式云服务、支持离线同步的移动端存储）为了可用性与吞吐，往往放弃经典可串行化（Serialisability），转而提供 Read Atomic、因果一致性、并行快照隔离、前缀一致性、快照隔离等弱一致性模型。然而，这些模型在文献与工程文档中长期以非形式化散文或绑定具体复制算法的操作规约给出，既难以横向比较，也难以用于验证上层应用程序。本文回答了四个具体问题：如何借用弱内存模型与事件结构（event structures）的公理化风格，建立一套不依赖数据库内部实现的声明式事务一致性框架；如何利用现代弱一致性数据库普遍具备的**原子可见性（atomic visibility）**，将关系从事务内部单个读写事件提升到**整个事务粒度**，从而极大压缩规范复杂度；如何用极少数公理刻画并严格排序六种主流一致性模型（乃至发现新模型）、刻画事务内部合法优化的观察精化条件；以及如何证明这些简洁的声明式公理与贴近真实实现的消息传递复制算法完全等价。

## 一、裁剪边界：从复制数据库实现中抽出事务级关系代数

### 1.1 扔掉 95% 的实现与内部事件

真实的分布式事务数据库包含锁表、多版本链（MVCC）、时间戳分配器、预写日志（WAL）、缓冲池、副本间异步消息队列与提交协调协议。Cerone 等人将这些机制全部剥离，只保留客户端与数据库交互的外部接口：一组整数值对象 $\mathrm{Obj} = \{x, y, \dots\}$，以及读写操作集合 $\mathrm{Op} = \{\mathrm{read}(x, n), \mathrm{write}(x, n) \mid x \in \mathrm{Obj}, n \in \mathbb{Z}\}$。

更为关键的二次裁剪来自**原子可见性（atomic visibility）**假设：一个事务对多个对象所做的全部更新，对另一个事务要么**全部可见**，要么**全部不可见**；各种异常（anomalies）并非源自事务内部写操作被撕裂，而是源自整个事务在不同副本上何时变得可见。借助这一性质，框架无需像 Adya（1999）或弱内存模型那样在单个事件之间布满依赖边，只需在**整笔已提交事务**之间定义两条二元关系即可。同时，论文明确标出这一裁剪的适用边界：

- **只约束已提交事务**：历史（history）仅包含已提交事务，不约束中止事务或进行中事务读取到的值；
- **不包含无原子可见性的模型**：诸如 Read Committed 这类允许读取同一事务部分更新的经典数据库隔离级别不在本框架范围内；
- **会话与混合一致性留作后续扩展**：CONCUR 2015 版本尚未引入跨事务会话序（session order）或单事务自选隔离级别，作者在结语中将其列为后续在 `VIS`/`AR` 之上追加约束的扩展方向。

### 1.2 历史与抽象执行的形式化定义

论文用两层数学结构定义数据库行为（§2）：

- **历史事件与事务（Definition 1）**：历史事件形如 $(\iota, o)$，其中 $\iota \in \mathrm{EventId}$ 为唯一标识符，$o \in \mathrm{Op}$。一笔事务 $T = (E, \mathrm{po})$ 由有限非空事件集合 $E$ 与其上的程序全序 $\mathrm{po}$ 组成；一段历史 $H$ 是事件标识符两两不相交的事务集合（可有限或无限）。
- **抽象执行（Definition 2）**：抽象执行是三元组 $A = (H, \mathrm{VIS}, \mathrm{AR})$，在历史 $H$ 上附加两条事务级二元关系：
  1. **可见性关系（visibility）** $\mathrm{VIS} \subseteq H \times H$：前缀有限（prefix-finite，传递闭包下每笔事务仅有有限个前驱）且无环。$T \xrightarrow{\mathrm{VIS}} S$ 直观表示事务 $S$ 感知到了事务 $T$ 的更新（例如 $T$ 的更新日志已送达执行 $S$ 的副本）；无 $\mathrm{VIS}$ 关系的两笔事务称为并发事务。
  2. **仲裁关系（arbitration）** $\mathrm{AR} \subseteq H \times H$：前缀有限的全序，且满足 $\mathrm{AR} \supseteq \mathrm{VIS}$。$T \xrightarrow{\mathrm{AR}} S$ 表示 $S$ 写入的对象版本覆盖 $T$ 写入的版本（在实现中常由事务时间戳决定）；约束 $\mathrm{AR} \supseteq \mathrm{VIS}$ 确保后继事务的写必然覆盖它所见到的历史写，因此 $\mathrm{AR}$ 的实质作用是为并发事务的写入裁定先后。

一致性模型由一组约束抽象执行的公理集合 $\Phi$ 定义；模型允许的全部历史集合为存在性见证：

$$\mathrm{Hist}_\Phi = \{ H \mid \exists \mathrm{VIS}, \mathrm{AR}.\; (H, \mathrm{VIS}, \mathrm{AR}) \models \Phi \}$$

为使后续公理完全脱离事务内部事件细节，论文定义了两个**事务级读写摘要判断**（§3）：

- $T \vdash \mathrm{Write}\; x : n$：事务 $T$ 写过对象 $x$，且按程序序 $\mathrm{po}$ 的**最后一次写**为 $\mathrm{write}(x, n)$；
- $T \vdash \mathrm{Read}\; x : n$：事务 $T$ 对 $x$ 存在**外部读**（即在首次写 $x$ 之前的读），且按 $\mathrm{po}$ 的第一次此类读返回 $n$。

## 二、核心公理、六大一致性模型与异常谱系

### 2.1 六条基础公理

基于上述摘要判断，论文在 Figure 2 中仅用六条一阶公理便刻画了从 Read Atomic 到 Serialisability 的整条谱系：

1. **内部一致性（`Int`）**：事务内部满足顺序语义——若读事件 $e = (\_, \mathrm{read}(x, n))$ 在 $\mathrm{po}$ 之前存在对同一对象 $x$ 的读写操作，则它必须返回紧邻其前的最近一次对 $x$ 操作的值（同时保证“读己所写”与“可重复读”）。
2. **外部一致性（`Ext`）**：若 $T \vdash \mathrm{Read}\; x : n$，则在所有满足 $S \xrightarrow{\mathrm{VIS}} T$ 且写入 $x$ 的事务集合 $W = \mathrm{VIS}^{-1}(T) \cap \{S \mid S \vdash \mathrm{Write}\; x : \_ \}$ 中，若 $W = \emptyset$ 则 $n = 0$（初值），否则 $n$ 等于 $\max_{\mathrm{AR}}(W)$ 对 $x$ 的最终写入值。`Ext` 一举蕴含了**无脏读**（未提交事务不在 $H$ 中，且只看最终写）与**原子可见性**（以整笔事务为单位进入 $\mathrm{VIS}^{-1}(T)$）。
3. **可见性传递（`TransVis`）**：$\mathrm{VIS}$ 具有传递性（$\mathrm{VIS}; \mathrm{VIS} \subseteq \mathrm{VIS}$）。
4. **前缀可见（`Prefix`）**：$\mathrm{AR}; \mathrm{VIS} \subseteq \mathrm{VIS}$，即若 $T$ 见到 $S$，则 $T$ 也必须见到所有在 $\mathrm{AR}$ 上先于 $S$ 的事务（由于 $\mathrm{AR} \supseteq \mathrm{VIS}$，`Prefix` 严格强于 `TransVis`）。
5. **写冲突互斥（`NoConflict`）**：任意两笔不同事务 $T \neq S$ 若同时写入同一对象 $x$，则必有 $T \xrightarrow{\mathrm{VIS}} S$ 或 $S \xrightarrow{\mathrm{VIS}} T$（不允许写-写并发）。
6. **全序可见（`TotalVis`）**：$\mathrm{VIS}$ 为全序（结合 $\mathrm{AR} \supseteq \mathrm{VIS}$，等价于 $\mathrm{VIS} = \mathrm{AR}$）。

### 2.2 一致性模型公理对照与异常矩阵

将上述公理按不同组合叠加在基线模型 Read Atomic（`Int` + `Ext`）之上，论文得到六种既有模型的统一声明式定义及五类经典异常的精确分界（Figure 1 与 Figure 3）：

| 模型 | 公理组合 | 撕裂读（Fractured reads） | 因果违背（Causality violation） | 更新丢失（Lost update） | 长分叉（Long fork） | 写偏斜（Write skew） |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **RA**（Read Atomic） | `Int`, `Ext` | 禁止 | 允许 | 允许 | 允许 | 允许 |
| **CC**（Causal Consistency） | `Int`, `Ext`, `TransVis` | 禁止 | 禁止 | 允许 | 允许 | 允许 |
| **PSI**（Parallel Snapshot Isolation） | `Int`, `Ext`, `TransVis`, `NoConflict` | 禁止 | 禁止 | 禁止 | 允许 | 允许 |
| **PC**（Prefix Consistency） | `Int`, `Ext`, `Prefix` | 禁止 | 禁止 | 允许 | 禁止 | 允许 |
| **SI**（Snapshot Isolation） | `Int`, `Ext`, `Prefix`, `NoConflict` | 禁止 | 禁止 | 禁止 | 禁止 | 允许 |
| **SER**（Serialisability） | `Int`, `Ext`, `TotalVis` | 禁止 | 禁止 | 禁止 | 禁止 | 禁止 |

五类异常在论文 Figure 3 中分别由极简反例刻画，并直接证明了各模型之间的严格偏序包含关系（Proposition 3）：$\mathrm{RA} \subset \mathrm{CC} \subset \mathrm{PC} \subset \mathrm{SI} \subset \mathrm{SER}$ 且 $\mathrm{CC} \subset \mathrm{PSI} \subset \mathrm{SI}$（`PSI` 与 `PC` 互不包含）：

- **撕裂读（Fractured reads）**：$T_1$ 同时写入 Alice 与 Bob 互为好友，$T_2$ 仅读到其中单向关系——被 `Ext` 直接排除；
- **因果违背（Causality violation）**：$T_1$ 发帖写 $x=\mathrm{post}$，$T_2$ 读 $x=\mathrm{post}$ 后写评论 $y=\mathrm{comment}$，$T_3$ 见到 $T_2$ 却未见到 $T_1$（读到评论但没读到原帖）——被 `TransVis` 排除；
- **更新丢失（Lost update）**：两笔并发存款事务各自读余额 $0$ 后分别写入 $50$ 和 $25$——因无写-写协调，RA/CC/PC 均允许，被 `NoConflict` 排除；
- **长分叉（Long fork）**：并发的 $T_1$ 写 $x=\mathrm{post}_1$、$T_2$ 写 $y=\mathrm{post}_2$，$T_3$ 只见 $T_1$、$T_4$ 只见 $T_2$——两个观测者看到并发更新以不同次序生效，CC 与 PSI 允许，被 `Prefix` 排除；
- **写偏斜（Write skew）**：双账户初值各 $60$，$T_1$ 与 $T_2$ 均检查总余额 $>100$ 后分别从 `acct1`、`acct2` 扣款 $100$ 使总余额为负——因写集不相交，`NoConflict` 与 `Prefix` 均放行，只有 `TotalVis`（SER）禁止。

### 2.3 公理空间自然暴露的新模型与权衡带

正因为规范坍缩为几条独立正交的公理，设计空间中的空位立刻显形：论文指出，既有文献缺少 `RA + NoConflict` 这一组合，并将其命名为 **Update Atomic**。它能够在不承担因果一致性（`TransVis`）跟踪开销的前提下阻止更新丢失，尤其适合与 Read Atomic 混合使用，让程序员仅对关键事务开启 `NoConflict`。

另一方面，表格清晰暴露出分布式数据库的**极窄折衷带**：RA 与 CC 均可在无副本间提交协调（coordination-free）的条件下实现，从而在网络分区时保持高可用；但只要加上 `NoConflict`（进入 PSI/SI）防止更新丢失，就必然引入提交期跨副本协调；而从 SI 迈向 SER 只差把 `Prefix + NoConflict` 升级为 `TotalVis`，却要求彻底消除异步传播延迟，令系统吞吐付出巨大代价。

## 三、原子可见性与事务内部观察精化

为了展示“将关系提升到整笔事务粒度”的元理论威力，论文在 §3 末尾借用进程代数中的测试预序（testing preorders），定义了事务级**观察精化（observational refinement）**，用来刻画数据库在不破坏外部一致性模型 $\Phi$ 的前提下，可以对事务内部执行哪些合法优化（Theorem 4）。

设上下文 $X = (H \cup \{[\;]\}, \mathrm{VIS}, \mathrm{AR})$ 为带有一个事务空洞 $[\;]$ 的抽象执行，$X[T]$ 表示用事务 $T$ 填入空洞。若对任意上下文 $X$ 都有 $X[T_1] \models \Phi \implies X[T_2] \models \Phi$，则称 $T_1 \sqsubseteq_\Phi T_2$。对于满足 `Int` 的两笔事务 $T_1, T_2$，Theorem 4 给出了充要条件，揭示了不同模型下**出人意料的微妙差异**：

- **$\Phi = \mathrm{RA}$**：$T_2$ 不能比 $T_1$ 多读对象或改变读值（但可以少读），且 $T_1$ 与 $T_2$ 的最终写摘要必须完全一致（$T_1 \vdash \mathrm{Write}\; x : n \iff T_2 \vdash \mathrm{Write}\; x : n$）；
- **$\Phi \in \{\mathrm{CC}, \mathrm{PC}, \mathrm{SER}\}$**：允许两项与“读后写同值”相关的额外自由——若 $T_1$ 读出 $x=n$ 且写回同一个值 $n$，$T_2$ 可以省略这次冗余写；反之，若 $T_1$ 读出 $x=n$ 且未写 $x$，$T_2$ 可以安全地补写 $x=n$ 而不破坏任何上下文的读结果；
- **$\Phi \in \{\mathrm{SI}, \mathrm{PSI}\}$**：必须在 CC 条件之上额外要求 $\neg(T_1 \vdash \mathrm{Write}\; x : n) \implies \neg(T_2 \vdash \mathrm{Write}\; x : n)$。原因是 `NoConflict` 公理对写集敏感——凭空为读到的对象补写相同值会扩大写集，从而触发原本不存在的写-写冲突并使上下文失效。

## 四、操作语义等价性验证：把公理锚定回复制算法

公理框架固然简洁，但如何确信它忠实对应工业界的复制数据库？论文在 §4 构造了一套贴近真实实现（如 RAMP、COPS、GSP、Walter/PSI）的理想化多副本消息传递算法，并证明其与公理模型完全等价（Theorem 6）。

### 4.1 Read Atomic 的基础操作状态机

系统包含无限副本集合 $\mathrm{RId} = \{r_0, r_1, \dots\}$（支持动态建副本）与在途消息池 $M \in \mathrm{LogSet}$。每个副本状态为 $(D, l)$：$D$ 是本副本已提交或已接收的事务日志集合（每条日志形如 $t : \rho$，含全局唯一时间戳 $t \in \mathbb{N}$ 与更新序列 $\rho$），$l$ 为当前正在本地串行执行的事务更新缓冲区或 $\mathrm{idle}$。论文指出，令单副本本地串行执行并不失一般性，因为单副本并发引发的全部异常都会通过多副本异步传播重现。

Figure 4 的六条迁移规则（`Start`、`Write`、`Read`、`Abort`、`Commit`、`Receive`）直接勾勒出最小机制：
- `Read` 通过 $\mathrm{lastval}(x, D \cup \{\infty : \rho\})$ 读取，优先看到本地缓冲 $\rho$，否则读取 $D$ 中写入 $x$ 的最大时间戳日志——天然保证事务看到启动时刻的副本快照且无不可重复读；
- `Commit` 选择一个全局唯一且严格大于本地 $D$ 中所有已知时间戳的 $t$，将整笔日志 $t : \rho$ 一次性加入本地 $D$ 与全局消息池 $M$——单消息打包保证了原子可见性，$t > t'$ 对应了 $\mathrm{AR} \supseteq \mathrm{VIS}$；
- `Receive` 仅在副本 $\mathrm{idle}$ 时将消息池中的整笔日志并入 $D$。

### 4.2 通信约束与公理的精确对应

对更强的模型，论文不在基础状态机上修改本地读写逻辑，而是对具体执行迹 $C = (E, \prec)$ 施加四类抽象分布式通信约束（Figure 5），并在 Theorem 6 中证明 $\mathrm{history}(\mathrm{ConcExec}_\Phi) = \mathrm{Hist}_\Phi$：

| 具体执行约束 | 含义（抽象的分布式协议机制） | 对应的声明式公理 | 所属模型 |
| :--- | :--- | :--- | :--- |
| 无额外约束 | 副本随时提交、消息乱序异步送达 | `Int`, `Ext` | RA |
| `CausalDeliv` | 副本按因果序投递事务日志 | `TransVis` | CC, PSI |
| `MonTS` + `TotalDeliv` | 提交时间戳与提交序一致；事务启动时副本快照对更小时间戳闭合（如中心定序器按时间戳顺序播发） | `Prefix` | PC, SI |
| `ConflictCheck` | 副本提交修改 $x$ 的事务前，必须已收到其他副本此前所有已提交且修改 $x$ 的日志（提交期冲突检测，失败则 `Abort`） | `NoConflict` | PSI, SI |

这一等价证明的价值不仅在于验证了公理无误，更清晰地划定了两类抽象的分工：操作规范虽贴近工程师直觉，却必须追踪全副本日志、在途消息池与庞大的交错空间；声明式公理则将全部底层协议收敛为 `VIS`/`AR` 上的局部约束，使应用正确性推理成为可能。

## 五、对形式化建模边界的启示

Cerone 等人的工作为数据库事务语义的形式化建模提供了清晰的抽象范本：

1. **纯值代数与实现状态机应当分层解耦**：在定义事务隔离语义时，不应一开始就把 MVCC 版本链、Undo Buffer、时间戳分配器或消息队列塞进顶层契约；应先将可观测的事务语义抽离为无运行期组件绑定的纯关系代数（如 `VIS`/`AR` 与事务读写摘要），再以等价性或精化关系桥接底层操作模型。
2. **用单条公理的增减显式暴露架构折衷**：RA、CC、PSI、PC、SI、SER 彼此往往只差一条公理（如是否要求 `NoConflict` 或 `Prefix`），却对应截然不同的可用性、延迟与异常容忍度。形式化规范的价值恰在于把这类微妙的边界（例如 SI 允许写偏斜、Update Atomic 舍弃因果序换取无更新丢失）显式摊开，而非将其掩盖在“强一致/弱一致”的模糊标签之下。
3. **承认裁剪假设的适用范围**：本文通过假定原子可见性与仅约束已提交事务换来了极致的公理简洁度，但同时也诚实地将 Read Committed、进行中事务语义排除在边界之外。明确“因何简洁、舍弃了什么”，正是高质量形式化建模的底线。
