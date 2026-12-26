# MongoDB 动态重配置协议 MongoRaftReconfig 的 TLA+ 形式化建模与 TLAPS 机检安全证明

> 作者：William Schultz, Ian Dardik, Stavros Tripakis
> 出处：arXiv:2109.11987v2（ACM SIGPLAN CPP ’22，2021 年 12 月 / 2022 年 1 月），https://arxiv.org/abs/2109.11987
> 类型：中文精读整理（原文版权归原作者/出版方所有）

这篇整理自 William Schultz、Ian Dardik 与 Stavros Tripakis 发表于 ACM SIGPLAN CPP ’22（预印本 arXiv:2109.11987v2）的论文《Formal Verification of a Distributed Dynamic Reconfiguration Protocol》。MongoDB 的副本集复制引擎衍生自 Raft 共识协议，为了在不破坏存量复制架构的前提下安全支持动态增删成员，团队设计并落地了一套“无日志（logless）”动态重配置协议 `MongoRaftReconfig`——将配置变更彻底从主数据库操作日志（oplog）中解耦出来。此前工作（Schultz 等，OPODIS 2021 / 2022）已给出该协议的 TLA+ 规约、有限实例 TLC 模型检验结果与手工自然语言证明，而本文更进一步，完成了针对 Raft 系动态重配置协议的首个形式化归纳不变式（`MRRInd`）与首个机器可检查的 TLAPS 安全证明（证明 `LeaderCompleteness` 与 `StateMachineSafety`）。这篇文章能回答几个具体问题：在庞大的存量数据库复制引擎中，`MongoRaftReconfig` 如何以 7 个状态变量和 8 个动作的高抽象 TLA+ 规约将配置管理面与主日志复制面正交切开；无日志配置如何借助 `(configTerm, configVersion)` 偏序维系跨配置安全；怎样用 TLC 的概率性反例驱动方法在 1–2 人月内迭代构造出 20 个合取项的归纳不变式；以及将有限模型检验升级为无限状态机检证明（TLAPS）需要付出怎样的工程代价与取舍。

## 一、存量复制系统背景与动态重配置的验证痛点

现代容错分布式存储普遍以复制状态机模型为基础，而在节点故障常态化的生产环境中，必须能够动态替换故障节点、调整副本集成员，即**动态重配置（dynamic reconfiguration）**。然而在分布式共识领域，动态重配置历来是最隐蔽、最容易埋雷的环节之一：

- **既有共识算法的重配置教训**：Raft 在 2014 年首次发表时虽然给出了动态重配置算法，但既未附带形式化规约，也没有严格的正确性证明；2015 年，其单节点成员变更协议就被发现存在严重的安全漏洞（Ongaro, 2015）。同样，在论文后文讨论中作者也提到，著名的 Paxos 变体 EPaxos 尽管在发表时附带了 TLA+ 规约和手工安全证明，仍在多年后被发现存在安全缺陷（Sutra, 2020）。
- **MongoDB 存量副本集架构**：MongoDB 将文档数据库以副本集（replica set）形式部署，一组服务器 `Server = {s1, s2, ..., sn}` 构成共识组，包含唯一主节点（Primary）和若干副节点（Secondary）。其静态复制协议（论文称为 `MongoStaticRaft`）源自 Raft 并带扩展：主节点接收客户端写入并追加到有序操作日志 **oplog** 中，每条日志分配在单机内唯一且全序递增的时间戳；副节点拉取并按序回放 oplog；当主节点确认足够多节点已复制当前任期的某条日志后，将其标记为已提交（committed），确保永久持久。
- **不走教科书路线的无日志重配置**：不同于标准 Raft 将配置变更塞进主操作日志的做法，MongoDB 设计的 `MongoRaftReconfig` 建立在 `MongoStaticRaft` 之上，但采用**无日志（logless）方式**管理配置状态，把配置变更处理与主数据库 oplog 彻底解耦。每个服务器只持久化维护单个当前配置三元组 $(m, v, t)$：
  - $m \in 2^{\text{Server}}$：成员服务器子集；
  - $v \in \mathbb{N}$：配置版本号（`configVersion`）；
  - $t \in \mathbb{N}$：配置任期号（`configTerm`）。
  配置之间按 $(v, t)$ 全序比较，**优先比较 `term`，其次比较 `version`**。服务器可以安装任何比本地更新的配置；只有主节点才能响应客户端的重配置请求，更新本地配置。

## 二、大刀阔斧的 TLA+ 抽象：`MongoRaftReconfig.tla` 剖析

整份 `MongoRaftReconfig.tla` 规约（不含注释）仅 **359 行 TLA+ 代码**。作者明确指出，这份规约被刻意写在极高抽象层，舍弃了 WiredTiger 存储引擎、文档/BSON 操作、真实网络消息帧、RPC 超时、心跳线程等底层实现细节。在工程实践上，正是这种高抽象层次既清晰传达了协议的本质行为与安全机制，又使后续自动检验和机械证明成为可能。

### 1. 仅保留 7 个核心状态变量

规约通过类型谓词 `TypeOK` 完整定义了全部状态空间，恰好分为日志/共识状态与无日志配置状态两块：

| 分组 | 状态变量 | 类型定义 | 语义 |
| :--- | :--- | :--- | :--- |
| 日志与提交面 | `log` | `[Server -> Seq(Nat)]` | 每台服务器的日志序列（仅存条目任期号，彻底省略业务载荷） |
| 日志与提交面 | `committed` | `SUBSET (Nat \X Nat)` | 全局已提交条目集合，以 `(index, term)` 对表示 |
| 任期与角色面 | `term`（初始式记 `currentTerm`） | `[Server -> Nat]` | 每台服务器当前的逻辑任期号 |
| 任期与角色面 | `state` | `[Server -> {Primary, Secondary}]` | 服务器角色（省略 Candidate 中间态，选主一步原子化） |
| 无日志配置面 | `config` | `[Server -> SUBSET Server]` | 每台服务器当前持有的成员集 $m$ |
| 无日志配置面 | `configVersion` | `[Server -> Nat]` | 每台服务器当前配置版本号 $v$ |
| 无日志配置面 | `configTerm` | `[Server -> Nat]` | 每台服务器当前配置任期号 $t$ |

在初始谓词 `MRRInit` 中，所有服务器日志为空、`committed = {}`、任期为 0、角色为 `Secondary`、`configVersion = 1`、`configTerm = 0`，且共同持有同一个非空初始成员集 `initConfig`。

### 2. 八个动作的正交拆解

下一步状态关系 `MRRNext` 由 8 个动作析取组成（其中法定人数算子 `Quorums(m)` 定义为成员集 $m$ 的全部多数派集合），自然切分成两半：

- **日志复制面（4 个动作，概念上与重配置解耦）**：
  - `ClientRequest(s)`：主节点追加新日志条目；
  - `GetEntries(s, t)`：日志条目在节点间复制；
  - `RollbackEntries(s, t)`：回滚冲突日志；
  - `CommitEntry(s, Q)`：在法定人数 `Q \in Quorums(config[s])` 确认下提交条目。
- **配置与选主面（4 个动作）**：
  - `Reconfig(s, m)`：主节点 `s` 发起重配置，切换到新成员集 `m`；
  - `SendConfig(s, t)`：配置从服务器 `s` 传播到服务器 `t`（直接建模节点间状态同步，无需消息队列）；
  - `BecomeLeader(s, Q)`：服务器 `s` 经投票法定人数 `Q` 选举为主节点；
  - `UpdateTerms(s, t)`：若 `s` 任期更新，则向 `t` 传播任期。

整套系统规约即标准 TLA+ 形态：`MRRSpec == MRRInit /\ [][MRRNext]_vars`，其顶层下一步关系一览如下：

```tla
MRRNext ==
  \E s, t \in Server :
    \E Q \in Quorums(config[s]) :
      \/ ClientRequest(s)
      \/ GetEntries(s, t)
      \/ RollbackEntries(s, t)
      \/ CommitEntry(s, Q)
      \/ SendConfig(s, t)
      \/ Reconfig(s, m)
      \/ BecomeLeader(s, Q)
      \/ UpdateTerms(s, t)
```

## 三、高层安全目标与 20 合取项归纳不变式 `MRRInd`

### 1. 两大核心安全定理

论文确立并机器证明了两条高层安全不变式（Theorem 3.3 与 Theorem 3.4）：

1. **主节点完备性（`LeaderCompleteness`）**：若条目 `(cindex, cterm)` 在任期 `cterm` 被提交，则任何处于更大任期 `term[s] > cterm` 的主节点 `s` 的日志中必包含该条目：
   $$\forall s \in \text{Server}, \forall (cindex, cterm) \in committed : (state[s] = Primary \wedge cterm < term[s]) \Rightarrow InLog(cindex, cterm, s)$$
2. **状态机安全性（`StateMachineSafety`）**：若两条已提交日志位于同一索引位置，则它们的任期（内容）必然相同：
   $$\forall (ind_i, t_i), (ind_j, t_j) \in committed : (ind_i = ind_j) \Rightarrow (t_i = t_j)$$

### 2. 分层模块化的归纳不变式 `MRRInd`

要无界证明 `MRRSpec => []Inv`，必须找到满足初始性（`Init => Ind`）、递推性（`Ind /\ Next => Ind'`）和蕴含目标（`Ind => Inv`）的归纳不变式 `Ind`。令人惊喜的是，论文发现**同一条归纳不变式 `MRRInd`** 同时足以推出 `LeaderCompleteness` 与 `StateMachineSafety`。

`MRRInd` 共 **140 行 TLA+ 代码**，由 **20 个高层合取项**组成，呈现出清晰的层次结构：

| 分组 | 数量 | 核心合取项 | 在整体安全证明中的职责 |
| :--- | :--- | :--- | :--- |
| $T$ | 1 | `TypeOK` | 无类型 TLA+ 必需的基础状态类型约束 |
| $E_1$ | 6 | `ElectionSafety`、`PrimaryConfigTermEqualToCurrentTerm`、`ConfigVersionAndTermUnique`、`PrimaryInTermContainsNewestConfigOfTerm`、`ActiveConfigsOverlap`、`ActiveConfigsSafeAtTerms` | 与 `TypeOK` 合并本身即构成独立归纳不变式，证明**选举安全性**及活跃配置间法定人数交集与 `(configTerm, configVersion)` 唯一性 |
| $L_1$ | 3 | `LogEntryInTermImpliesConfigInTerm`、`PrimaryHasEntriesItCreated`、`LogMatching` | 建立 Raft 风格的**日志匹配性质**，并将日志任期锚定到配置任期 |
| $L_2$ | 3 | `PrimaryTermAtLeastAsLargeAsLogTerms`、`TermsOfEntriesGrowMonotonically`、`UniformLogEntriesInTerm` | 补充主节点任期界与日志任期单调性等辅助日志性质 |
| $C_1$ | 2 | `CommittedEntryIndexesAreNonZero`、`CommittedTermMatchesEntry` | 约束已提交条目索引非零及任期一致等基础事实 |
| $C_2$ | 4 | `LeaderCompleteness`、`LogsLaterThanCommittedMustHaveCommitted`、`ActiveConfigsOverlapWithCommittedEntry`、`NewerConfigsDisableCommitsInOlderTerm` | **全篇枢纽**：将动态配置与已提交日志集合紧密耦合，确立新配置阻止旧任期提交、活跃配置与已提交条目法定人数相交，从而闭合 `LeaderCompleteness` |
| $N$ | 1 | `ConfigsNonEmpty` | 保证所有配置均非空 |

### 3. 用 TLC 概率检验迭代“找”出归纳不变式

构造如此复杂的归纳不变式远非机械劳动，作者团队耗时约 **1–2 人月**。他们采用了 Leslie Lamport（2018）提出的方法：**利用显式状态模型检查器 TLC 对候选归纳不变式做概率性检查**。

具体流程是让 TLC 在有限实例中随机采样满足 `Ind` 的状态 $s$，检查是否存在合法一步迁移 $s \to t$ 使 $t$ 违背 `Ind`（即**归纳反例，counterexample to induction**）。每抓到一个反例，工程师就能直观看出候选不变式哪里不够强、需要补哪一条辅助约束。尽管有限实例上的概率检查无法替代数学证明，但在工程上极其高效：**通过该方法定型后的 `MRRInd`，在随后数月的 TLAPS 严格机械证明过程中竟未发现任何一处错误。**

同时作者也坦诚指出，TLC 反例只能帮你修补候选不变式，并不能凭空生出不变式——从零构思仍高度依赖人的协议直觉与分治策略（先锁定 `ElectionSafety` 和 `LogMatching` 这两个子块，再攻克最难的配置—提交耦合组 $C_2$）。

## 四、TLAPS 机检证明工程：分解、规模账本与工具体感

### 1. 矩阵式分解：$8 \times 20 = 160$ 个递推子目标

证明 `MRRInd` 是归纳不变式的核心难点在递推条件 `MRRInd /\ MRRNext => MRRInd'`。作者没有试图硬啃整块命题，而是进行了双层正交拆解：

1. 先按 `MRRInd` 的 20 个合取项拆成 20 个独立目标：`MRRInd /\ MRRNext => I_j'`；
2. 再按 `MRRNext` 的 8 个动作逐一展开，得到 $8 \times 20 = 160$ 个小目标：`MRRInd /\ A_k => I_j'`。

这种拆法让工程师可以每次只专注证明一个局部目标，同时沉淀出 `Lib.tla`、`BasicQuorumsLib.tla`、`LeaderCompletenessLib.tla` 等可复用引理库。随后，由于 `LeaderCompleteness` 本身就在 `MRRInd` 内，Lemma 5.2 直接成立；而证明 `MRRInd => StateMachineSafety`（Lemma 5.3）则借助一条额外引理 `CommitsAreLogEntries`（每条已提交条目必存在于某节点日志中），通过反证法假设同一索引存在两条不同已提交条目 `c1`、`c2`，先证其任期必不相等，再分 `c1.term > c2.term` 与 `c1.term < c2.term` 两种对称情形，利用 `LogsLaterThanCommittedMustHaveCommitted` 导出矛盾。

### 2. 真实成本统计与 Verdi 对照

论文坦诚披露了全部工程投入数据，对评估工业级形式化验证 ROI 极具参考价值：

| 指标 | `MongoRaftReconfig`（本文，TLA+ / TLAPS） | 静态 Raft（Verdi / Coq，Woos 等 2016） |
| :--- | :--- | :--- |
| 验证范围 | 含动态重配置的 `MongoRaftReconfig` 抽象协议 | 仅静态 Raft（不含动态重配置），含可运行提取代码 |
| 规约 / 证明代码量 | 总计 **3,189 行** TLA+（协议规约 359 行，归纳不变式 140 行） | 约 **50,000 行** Coq |
| 定理与不变式规模 | **3** 个顶层定理，**78** 条引理，**20** 条不变式合取项 | **90** 条不变式 |
| 人力投入 | 归纳不变式 **1–2 人月** + TLAPS 证明 **4 人月**（合计 **5–6 人月**） | 约 **18 人月** |
| 全量机检耗时 | 约 **38 分钟**（2020 MacBook Air，8 核 Apple M1） | — |

作者也审慎补充：与 Verdi 不能做简单数字对比，因为本文 TLA+ 规约处在更高抽象层，且不以直接生成可执行代码为目标。

### 3. TLAPS 实战中的两处短板

在肯定 TLAPS 层级证明结构清晰可读之余，作者也直言其两大痛点：

1. **叶子证明失败缺乏诊断信息**：当 Z3、Isabelle 或 Zenon 等后端求解器无法通过某条叶子命题时，TLAPS 无法区分“这条命题本身是假的”还是“命题为真，但对后端求解器太难，需要人工拆步骤”。
2. **标准库对序列索引归纳支持不顺滑**：TLA+ 序列下标定义在 $\mathbb{N} \setminus \{0\}$ 上，而标准库 `NaturalsInduction.tla` 面向 $\mathbb{N}$，作者不得不自行裁剪和补充序列域上的归纳引理。

## 五、对存量系统逆向建模的工程启示

1. **先按正交控制面把存量协议切开，再以极简版本偏序接线**：面对历史包袱沉重的复制引擎，MongoDB 没有推翻既有架构硬套“配置进主日志”，而是在模型和实现中都把**数据复制面**（`log`/`committed` + 4 个日志动作）与**无日志配置面**（`config`/`configVersion`/`configTerm` + 4 个配置选主动作）清楚拆开，仅通过 `(configTerm, configVersion)` 偏序和跨配置法定人数交集谓词（`C2` 组）将两者耦合。
2. **明确区分“有限模型检验”与“无限机器证明”的工程性价比**：359 行规约配合 TLC 有限检验只需较短周期即可在设计阶段抓出致命脑裂缺陷；而要推进到无界 TLAPS 机检证明，则需要额外 5–6 人月与 3,189 行证明代码。工业团队应按风险等级分层决策——大多数快速演进模块停留在有界检验或 TLC 概率归纳不变式检查即可收获绝大部分收益，唯独像动态重配置这类连论文手工证明都曾翻车（Raft 2015、EPaxos 2020）的基座协议，才值得投入全量机检证明。
3. **写归纳不变式的最大副产品是“真正看懂协议为何安全”**：相比纯自动化黑盒检验，手工拆解出 `E1`、`L1`、`C2` 等 20 条合取项迫使团队把“新配置为何能阻断旧任期提交”这类隐性假设全部显性化，这对后续工程师在生产代码中持续扩展与优化协议具有长期护栏价值。
