# CockroachDB 并行提交（Parallel Commits）：分布式事务协议的重构与 TLA+ 形式化建模

这篇整理自 Nathan VanBenschoten 发表于 Cockroach Labs 官方博客的文章《Parallel Commits: An atomic commit protocol for globally distributed transactions》，发表于 2019 年 11 月 7 日，原文 URL：https://www.cockroachlabs.com/blog/parallel-commits/ 。文章介绍 CockroachDB 19.2 引入的新原子提交协议 Parallel Commits：在面向全球多区域部署、跨分区 Raft 共识组（ranges）的存量分布式事务引擎上，如何扔掉传统的两阶段提交（2PC）瓶颈，将分布式事务提交所需的串行共识往返（round-trip）从 2 次砍成 1 次，同时通过 Flexible Paxos 给出统一理论解释，并用 TLA+（`ParallelCommits.tla`）对核心状态与协调者宕机恢复闭环进行形式化验证。这篇文章能回答几个具体问题：分布式事务的原子性本质上为什么是“可见性管理”而非同时写入；CockroachDB 如何在不破坏存量交互式 SQL 语义、悲观冲突发现与高可用的四条硬约束下引入 `STAGING` 隐式提交态；怎样区分“保证原子性的核心不变量”与“纯粹为了性能的异步优化（如意图清理、心跳、PostgreSQL hint bits）”；以及 `ParallelCommits.tla` 如何剥离底层存储与复制细节，只用 `ImplicitlyCommitted`、`ExplicitlyCommitted`、`AckImpliesCommit` 和非公平协调者进程就在纯模型内闭合整个提交与崩溃恢复生命周期。

## 一、存量系统背景与两阶段提交的延迟痛点

CockroachDB 的核心目标是支持全球分布式部署下的强一致 ACID 事务，这类集群的节点间网络延迟极高。在更早发布的 2.1 版本中，团队已经引入了**事务流水线（Transactional Pipelining）**，在交互式事务执行期间将写意图（write intents）流水化下发，显著缩短了端到端延迟。但进一步压低全球事务延迟时，瓶颈落在了底层的原子提交协议上。

### 原子性的本质：不是“同时改写”，而是“瞬时可见性切换”

作者先用 PostgreSQL 做对照来揭示事务原子性的本质：

- PostgreSQL 的每一行版本元组（tuple）都带有写入它的事务 ID，事务进行中这些临时元组对其他事务不可见；
- 所有事务的最终命运集中记在提交日志（commit log，简称 `clog`）里，遇到冲突元组时就去查 `clog` 决定是否可见；
- 提交的瞬间，只需往 `clog` 写下“已提交”这一条事实，所有元组对外部观察者而言便瞬间同时可见；
- 之后 PostgreSQL 还会异步给各元组打上“提示位（hint bit）”，免去后续重复查 `clog`——**作者明确指出，这一步纯粹是性能优化，并非原子性所必需。**

CockroachDB 的机制与此高度对称，差别只在于写入分布在不同机器上，且事务记录（transaction record）本身也分散存放在集群中以提升访问局部性。在 19.2 版本之前，CockroachDB 处理写事务的流程是：

1. 随着每条 SQL 变更语句到达，流水线式地向对应 range 写下带事务 ID 的**写意图（write intents）**，并在写第一个意图时同步写下状态为 `PENDING` 的事务记录；
2. 客户端发来 `COMMIT` 后，等待所有写意图完成持久化 Raft 复制；
3. 全部写意图复制成功后，再把事务记录改写为 `COMMITTED` 并再次通过 Raft 持久化复制，完成后即向 SQL 客户端返回提交确认；
4. 确认之后再异步清理各条写意图并删除事务记录（同样，**这一步与 PostgreSQL 的 hint bit 一样，纯属性能优化，不决定原子性**）。

### 2PC 叠加分区共识组的双倍延迟悬崖

上述流程本质上是把两阶段提交（2PC）叠在互不相交的 Raft 共识组（ranges）之上：写意图对应 2PC 的 prepare 阶段，把事务记录标为 `COMMITTED` 对应 commit 阶段。为了克服经典 2PC 协调者宕机即阻塞（blocking）的缺陷，CockroachDB 把事务记录也和写意图一样做了共识复制。

代价是跨分片事务必须经历**两轮串行的共识写入**：哪怕多个 range 上的写意图可以并行达成共识，事务记录也必须等到它们全部成功后才能发起第二轮共识。这就导致跨分片事务延迟变成了单次共识写入延迟的两倍。用户甚至在加索引时撞上了一个令人意外的“延迟悬崖”：给表加上第一个二级索引后，原本只需单 range 快速路径（one-phase commit）的 `INSERT` 立刻升级成跨 range 事务，延迟瞬间翻倍。

作者也梳理了学术界在 Google Spanner（2012）之后提出的四类降延迟方案，以及为什么它们无法直接套进存量 CockroachDB：

- **MDCC（Kraska 等，2013）**：基于广义 Paxos 复制可交换的更新选项；
- **Replicated Commit（Mahmoud 等，2013）**：在每个数据中心放独立协调者，用 Paxos 跨数据中心共识事务结果；
- **TAPIR（Zhang 等，2015）**：将事务协议直接构建在无序、不保证一致性的复制层之上以省去同步协调；
- **Carousel（Yan 等，2018）**：面向两轮固定写集交互事务（以及更极端的 Calvin，要求事务启动前预先声明写集）。

这些工作证明了“2PC 叠强复制带来的双倍延迟并非不可避免”，但它们都对事务模型做出了不同取舍，没有一份能直接照搬到 CockroachDB 的存量架构中。

## 二、改造存量协议的四条硬约束与 `STAGING` 隐式提交

重新设计提交协议时，CockroachDB 明确划定了四条不可动摇的系统前提：

1. **写入先复制后提交**：在所有写操作完成持久复制前，事务绝不能提交，以守住持久性与单键一致性。
2. **提交状态本身必须高可用复制**：必须保留经共识复制的事务记录，不能以牺牲提交信息可用性换延迟。
3. **保留悲观并发控制与及早发现冲突**：CockroachDB 早期就放弃了纯乐观并发控制（OCC），转而贴近两阶段锁（2PL），让冲突语句在执行期同步排队而非把重试循环推给客户端应用。
4. **绝不要求预先声明写集**：必须完整支持交互式 SQL 事务，不能像 Calvin 那样假设写集在事务开始前已知。

### 从集中式提交条件变为分布式提交条件

Parallel Commits 的破局点在于**重新定义“什么叫事务已提交”**：

- **旧定义（集中式）**：事务记录处于 `COMMITTED` 状态（`TransactionRecord{ Status: COMMITTED, ... }`）。这迫使协调者必须等所有写意图落地后，才能去写这条记录。
- **新定义（分布式，`STAGING` 态）**：引入新的事务记录状态 `STAGING`，同时在记录里列出所有正在途中的写意图键集合（`TransactionRecord{ Status: STAGING, Writes: []Key{"A", "C", ...}, ... }`）。**一个事务被视为已提交，当且仅当其事务记录处于 `STAGING` 状态，并且观察者能够证明该记录中列出的所有写入都已经成功达成共识。**

这一定义改变了并行度：SQL 变更仍按原样流水化下发写意图；当客户端发出 `COMMIT` 时，协调者不再傻等写意图落盘，而是**立即把 `STAGING` 事务记录与在途写意图并行下发**，只等待这一轮并行共识全部完成，就能立刻向客户端确认提交成功。跨 range 事务的共识往返直接减半为 **1 次**。

### 慢路径兜底：事务状态恢复流程与热路径优化边界

协调者自己手里握着所有写请求的回执，很容易判断何时向客户端回包；但别的冲突事务如果碰上一个处于 `STAGING` 态的写意图，看到的是一个**待定状态**（可能已经隐式提交，也可能因部分写失败而应中止）。这就必须靠**事务状态恢复流程（Transaction Status Recovery Procedure）**来保证故障下的原子性闭环：

1. 冲突事务读取 `STAGING` 记录中列出的每一个写意图键，逐一核查是否已成功复制；
2. 只要发现**任意一条意图缺失**，就借助 CockroachDB 内存中的**时间戳缓存（timestamp cache）**阻断该缺失写入在未来再成功的可能，随即将事务裁定为 `ABORTED`；
3. 如果**全部意图都已持久复制**，则将事务裁定为 `COMMITTED`；
4. 无论结果如何，观察者都会把最终确定的状态写回事务记录，避免后续观察者重复执行昂贵的恢复流程。

作者同样把“保证安全的恢复机制”与“避免走慢路径的热路径优化”划得清清楚楚：

- **优化 1**：协调者在提交后尽快异步把 `STAGING` 改写为显式 `COMMITTED`；
- **优化 2**：协调者定期向事务记录发送心跳（heartbeats），只要事务尚未过期、协调者还活着，冲突事务就不触发状态恢复流程。

两者合起来意味着，在正常运行时几乎不会走到恢复慢路径，只有在协调者意外宕机时才由其他参与者接手收口。

### 基准测试结果

文章给出了两组直接对照实验数据：

- **二级索引 `INSERT` 延迟实验**：在 `us-east1-b`、`us-west1-b` 和 `europe-west2-b` 三地虚拟机复制的数据表上，逐步增加二级索引数量。开启 Parallel Commits 前，加上第一个二级索引时出现明显的双倍延迟断崖；开启后断崖消失，单 range 与跨 range 写入延迟基本持平。
- **TPC-C New Order 实验**：New Order 事务包含 4 条读语句、5 条写语句，最多修改 33 行。在三台虚拟机上用 Linux `tc` 工具人为拉大节点间 RTT，未开启 Parallel Commits 时客户端感知延迟以 **2 倍于 RTT** 的斜率增长，开启后增长斜率正好降为 **1 倍于 RTT**。

## 三、理论收口：用 Flexible Paxos 统一分布式事务与共识

作者指出，学术界和工程界（包括 CockroachDB 自己）长期把“分布式事务层”与“分区复制层”当成两套割裂的问题。设计 Parallel Commits 迫使他们借助 Heidi Howard 的 **Flexible Paxos** 把二者统一到了同一个**两层分层 Paxos（hierarchical Paxos）**框架下：

Flexible Paxos 的核心洞见是：Paxos 并不要求任意两个法定人数都相交，只要求选主阶段法定人数 `Q1` 与复制阶段法定人数 `Q2` 相交即可。套到分区共识数据库上：

- **下层（意图级）**：每个 range 内部为了写入高可用，沿用多数派 `Q1` 与多数派 `Q2`（即标准 Raft），就“单条写意图能否落盘”达成共识。
- **上层（事务级）**：为了让任意节点都能并发执行可能冲突的事务而不必设立全局“事务主节点”，取 **`Q1 = 1`（单节点协调者本地隐式完成第一阶段）**；按 Flexible Paxos 约束，这要求 **`Q2` 覆盖全部参与者**。由于互不相交键集合上的事务不会冲突，上层 `Q2` 立刻约简为**该事务实际写入的所有键**——每条写意图达成下层共识，就相当于为事务提交投出一票。因为每个键本身已经由下层 Raft 副本高可用保护，要求所有涉及键投票并不会拖垮系统可用性。

更妙的是，只要在这个框架上调节上层 `Q1`/`Q2` 的大小，就能把两类看似完全不同的分布式数据库统一到同一光谱两端：如果把上层 `Q1` 放大到全员（选出全局事务主节点预先给所有事务定序以消除冲突），`Q2` 就可以缩到零远程投票——这在形态上恰好退化成了像 **CalvinDB** 那样的确定性数据库。

## 四、TLA+ 形式化建模与闭环验证（`ParallelCommits.tla`）

团队并不满足于压测跑出双倍提速，而是趁着邀请 *Practical TLA+* 作者 **Hillel Wayne** 来 Cockroach Labs 开展内部工作坊的契机，花了一周时间编写了协议的正式 TLA+ 规约 `ParallelCommits.tla`，用模型检查器穷举验证原子性与持久性。

### 1. 砍掉 95% 存量数据库引擎，只留状态机与核心谓词

从文章展示的 `ParallelCommits.tla` 片段可以看出，规约彻底剥离了 SQL 执行、Range 分裂、RocksDB 引擎、Raft 日志复制、异步意图清理与协调者心跳等海量存量实现细节，把整个协议压缩到事务记录（`record.epoch`、`record.ts`、`RecordStaging`、`RecordCommitted`）、各键写意图状态（`KEYS` 上的 `intent_writes[k].epoch` 与 `intent_writes[k].ts`）以及客户端确认标志（`commit_ack`）之上，先用两个纯状态算子界定两种提交形态：

```tla
ImplicitlyCommitted == /\ RecordStaging
                       /\ \A k \in KEYS:
                          /\ intent_writes[k].epoch = record.epoch
                          /\ intent_writes[k].ts   <= record.ts

ExplicitlyCommitted == RecordCommitted
```

`ImplicitlyCommitted` 精确刻画了 Parallel Commits 引入的分布式隐式提交条件：事务记录处于 `STAGING` 态，且 `KEYS` 中的每条写意图均以匹配的 `epoch` 和不超过记录时间戳 `record.ts` 的条件成功落地；`ExplicitlyCommitted` 则是传统的集中式 `COMMITTED` 态。

### 2. 不把内部优化态写死为外部不变量，并用非公平进程闭合崩溃恢复

接下来，规约用一安全、一活性两条核心性质锁住协议正确性：

```tla
\* If the transaction ever becomes implicitly committed, it should
\* eventually become explicitly committed.
ImplicitCommitLeadsToExplicitCommit == ImplicitlyCommitted ~> ExplicitlyCommitted

\* If the client is acked, the transaction must be committed.
AckImpliesCommit == commit_ack => (ImplicitlyCommitted \/ ExplicitlyCommitted)
```

这两条性质的设计示范了工业界在给存量系统做性能优化后，如何既保护外部本质承诺、又让模型自足闭环：

1. **外部安全不变式对内部优化态保持析取宽容**：`AckImpliesCommit` 断言“只要向客户端返回了 `commit_ack`，事务就必须已提交”，但它**刻意没有把外部承诺写死成必须处于传统的 `ExplicitlyCommitted`**，而是把新引入的 `STAGING` 隐式提交态作为合法析取项包进来（`ImplicitlyCommitted \/ ExplicitlyCommitted`）。规约还另配一条稳定性性质，保证一旦事务提交，无论发生什么都永远保持已提交。
2. **用“非公平协调者 + 其他恢复参与者”在纯模型内闭合故障恢复**：`ImplicitCommitLeadsToExplicitCommit` 使用时序算子 `~>` 保证隐式提交最终必收敛到显式提交。为了真正检验协调者随时宕机的恶劣场景，规约把**事务协调者进程标记为非公平进程（unfair process）**——允许它在任意一步突然永久停摆；模型检查器随即验证：只要系统中还有其他参与者可以触发事务状态恢复流程，已隐式提交的事务就必然能收敛到显式提交态，不会悬空卡死。

通过这份脱离生产代码库独立运行的 TLA+ 规约，团队不仅确认了 Parallel Commits 协议本身的严密性，也增强了将其集成进 CockroachDB 19.2 并设为默认提交协议的信心。
