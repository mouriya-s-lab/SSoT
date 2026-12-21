# 眼见为实：以客户端可观察状态为核心的数据库隔离性规范

> 作者：Natacha Crooks, Youer Pu, Lorenzo Alvisi, Allen Clement（UT Austin / Cornell University / Google, Inc.）
> 出处：*Proceedings of the ACM Symposium on Principles of Distributed Computing (PODC '17)*，July 25–27, 2017，pp. 73–82，DOI: https://doi.org/10.1145/3087801.3087802
> 类型：中文精读整理（原文版权归原作者/出版方所有）

这篇整理自 Natacha Crooks、Youer Pu、Lorenzo Alvisi 与 Allen Clement 发表于 PODC 2017 的奠基性论文《Seeing is Believing: A Client-Centric Specification of Database Isolation》。为了追求多核与跨地域扩展性，商业数据库与分布式存储普遍放弃可串行化，默认运行在 Read Committed 或各类 Snapshot Isolation 变体之下。然而，学术界和工业界长期用**面向内部操作历史的模型**（如 ANSI SQL 锁异常、Bernstein/Adya 的序列化依赖图 DSG/SSG、版本序或副本时间戳协议）来定义隔离级别，导致应用开发者必须理解自己根本看不见的底层机制，且大量实现假设悄然渗入规范本身（例如多版本数据库 Oracle 12c 按单版本 ANSI 现象宣称“可串行化”，实则只提供快照隔离）。本文提出首个**完全基于客户端可观察状态的数据库隔离性形式化模型**，回答了四个核心问题：如何在彻底抛弃操作历史、依赖图与版本序的前提下，用“状态序列 + 提交测试（Commit Test）”等价刻画几乎全部主流隔离级别（含不满足原子可见性的 Read Committed）；为何状态视角能一针见血地解释写偏斜等异常；当剥离实现副产物后，文献中十余种看似迥异的快照隔离变体究竟呈现怎样的等价关系与严格层级；以及这种客户端视角如何反过来解放实现自由度，大幅缓解大规模数据中心的级联减速问题。

## 一、裁剪边界：彻底抛弃历史、依赖图与内部机制

### 1.1 为什么“基于历史”的传统规范会制造语义鸿沟

在 Adya（1999）的经典框架中，隔离级别由操作历史上的有向序列化图 $\mathrm{DSG}(H)$（读写/写写/写读冲突边）或带逻辑起止时间戳的 $\mathrm{SSG}(H)$ 中禁止的环路现象定义（`G0`、`G1`、`G2`、`G-SI(a)`、`G-SI(b)`）。Crooks 等人指出，这种以存储内部操作序为中心的定义存在三重弊端：

1. **强迫应用推理不可见对象**：客户端把存储系统视为黑盒，只能观察到每次读操作返回的值，无法观测内部版本链、锁获取顺序或逻辑时间戳；
2. **规范被具体实现污染**：单版本锁数据库的现象列表搬到多版本系统即失效；分布式快照协议把“单数据中心全序提交”“中心化时间戳”等实现细节写进规范定义，导致不同协议的保证无法横向比较；
3. **难以端到端组合推理**：依赖某一存储层内部操作的概念无法穿透系统栈向应用层传递。

相较于同样致力于声明式抽象的 Cerone 等人（CONCUR 2015），Crooks 等人进一步向前迈出两步：其一，不再依赖事务间不可见的 `VIS`/`AR` 关系，而是直接用开发者撰写应用不变量时最熟悉的**系统状态**来定义隔离；其二，不假定原子可见性，因此能够完整覆盖商业数据库最普遍的默认级别 **Read Committed** 与 **Read Uncommitted**。

### 1.2 基于状态的形式化模型与读状态集合

论文在 §3 用极简的键值状态转移系统定义黑盒存储：

- **键值状态与事务**：存储系统在键集合 $K$ 与值集合 $V$ 上定义，每个状态 $s$ 是从键到值的唯一映射（初始状态全部键映射到 $\bot$），且假设每次写入产生全局可唯一辨识的值（类似 S3/Azure 的 ETag 或唯一版本号），使得任一读返回值均可无歧义对应其写入事务。一笔事务 $T = (\Sigma_T, \xrightarrow{\mathrm{to}})$ 由读写操作集合 $\Sigma_T$（$r(k, v)$ 与 $w(k, v)$，为简化表述假设事务对同一键至多写一次）及其内部全序组成，读写键集分别为 $R_T$ 与 $W_T$。同时假定存在一个实时时间预言机 $\mathcal{O}$，为每笔事务赋予互异的起止时间戳 $T.\mathrm{start}$ 与 $T.\mathrm{commit}$；若 $T_1.\mathrm{commit} < T_2.\mathrm{start}$，记为实时先序 $T_1 <_s T_2$。
- **状态迁移与执行（Definition 1）**：将事务 $T$ 应用于状态 $s$ 得到新状态 $s'$（记作 $s \xrightarrow{T} s'$），当且仅当 $s'$ 与 $s$ 仅在 $W_T$ 上不同且将每个 $k \in W_T$ 更新为 $T$ 写入的值。称 $s$ 为 $T$ 的**父状态**（parent state，记作 $s_{p,T}$ 或 $s_p$），生成状态 $s$ 的事务记作 $T_s$，两状态键值差异集合记作 $\Delta(s, s')$。一组已提交事务 $\mathcal{T}$ 的一次**执行** $e = (S_e, \xrightarrow{T \in \mathcal{T}})$ 是从初态出发按 $\mathcal{T}$ 的某个排列依次应用全部事务生成的**全序状态序列**（用 $s \xrightarrow{*} s'$ 与 $s \xrightarrow{+} s'$ 表示零步或多步、一步或多步可达）。
- **读状态（Read States，Definition 2）**：执行 $e$ 并不指定每个读操作从哪个状态读取，而是类似 Kripke 可能世界结构，为事务 $T$ 的每个读操作 $o = r(k, v) \in \Sigma_T$ 定义与客户端观察相容的候选状态集合（禁止读未来，故不超过 $s_p$；若事务此前已写过 $(k, v)$，按读己所写约定其读状态包含 $s_p$ 及之前全部状态）：

$$\mathrm{RS}_e(o) = \{ s \in S_e \mid s \xrightarrow{*} s_p \land ((k, v) \in s \lor (\exists w(k, v) \in \Sigma_T : w(k, v) \xrightarrow{\mathrm{to}} r(k, v))) \}$$

写操作的读状态按约定为直到 $s_p$ 的全部状态。容易证明，任意操作 $o$ 的读状态在 $e$ 中构成一段连续子序列，记其首状态为 $sf_o$、末状态为 $sl_o$。据此定义两个核心谓词：

- **前序可读（Definition 3）**：$\mathrm{PREREAD}_e(T) \equiv \forall o \in \Sigma_T : \mathrm{RS}_e(o) \neq \emptyset$（每个读操作都能在 $T$ 之前找到相容状态）；
- **完备状态（Complete State，Definition 4）**：$\mathrm{COMPLETE}_{e,T}(s) \equiv s \in \bigcap_{o \in \Sigma_T} \mathrm{RS}_e(o)$（事务 $T$ 的所有操作都能同时从**同一个**历史状态 $s$ 读出，等价于读取了一致快照）。

## 二、提交测试（Commit Test）与经典隔离级别等价性

在状态模型下，隔离级别 $I$ 只做两件事：限制每笔事务的操作能从哪些候选读状态读取，以及限制哪些状态能作为该事务的父状态。论文将这两类约束统一封装为**提交测试** $\mathrm{CT}_I(T, e)$，并给出系统满足隔离级别 $I$ 的充要条件（Definition 5）：

$$\exists e : \forall T \in \mathcal{T} : \mathrm{CT}_I(T, e)$$

### 2.1 七大经典隔离级别的提交测试总表

论文 Table 1 给出了七种主流隔离级别的精确提交测试，并在 Theorems 1–6 中逐一证明其与 Adya 模型、PSI、Read Atomic 原始定义完全等价（其中 $\mathrm{NO\text{-}CONF}_T(s) \equiv \Delta(s, s_p) \cap W_T = \emptyset$；对 PSI，定义直接先序集合 $\mathrm{D\text{-}PREC}_e(\hat{T}) = \{T \mid \exists o \in \Sigma_{\hat{T}} : T = T_{sf_o}\} \cup \{T \mid s_T \xrightarrow{+} s_{\hat{T}} \land W_{\hat{T}} \cap W_T \neq \emptyset\}$，记直接先序为 $\blacktriangleright$，传递闭包为 $\triangleright$）：

| 隔离级别 | 提交测试 $\mathrm{CT}_I(T, e)$ | 与经典定义的等价定理 |
| :--- | :--- | :--- |
| **Serializability** | $\mathrm{COMPLETE}_{e,T}(s_p)$ | $\equiv \neg G1 \land \neg G2$（Theorem 1） |
| **Strict Serializability** | $\mathrm{COMPLETE}_{e,T}(s_p) \land \forall T' \in \mathcal{T} : T' <_s T \implies s_{T'} \xrightarrow{*} s_T$ | 叠加实时先序约束 |
| **Snapshot Isolation（Adya SI）** | $\exists s \in S_e.\; \mathrm{COMPLETE}_{e,T}(s) \land \mathrm{NO\text{-}CONF}_T(s)$ | $\equiv \neg G1 \land \neg G\text{-}SI$（Theorem 2） |
| **Parallel Snapshot Isolation（PSI）** | $\mathrm{PREREAD}_e(T) \land \forall T' \triangleright T : \forall o \in \Sigma_T : o.k \in W_{T'} \implies s_{T'} \xrightarrow{*} sl_o$ | $\equiv \mathrm{PSI}$（Theorem 5） |
| **Read Atomic（RA）** | $\forall r_1(k_1, v_1), r_2(k_2, v_2) \in \Sigma_T \land k_2 \in W_{T_{sf_{r_1}}} \implies sf_{r_1} \xrightarrow{*} sf_{r_2}$ | $\equiv \mathrm{RA}$（Theorem 6） |
| **Read Committed（RC）** | $\mathrm{PREREAD}_e(T)$ | $\equiv \neg G1$（Theorem 3） |
| **Read Uncommitted（RU）** | $\mathrm{True}$ | $\equiv \neg G0$（Theorem 4） |

值得玩味的是 **Read Uncommitted 的提交测试退化为 `True`**。论文坦诚解释了这一反直觉结果背后的模型边界：传统数据库隔离模型只把已提交事务纳入推理对象，因而在纯黑盒观测下，无法区分“读到已中止事务写入的值”与“读到尚未发生的未来事务写入的值”。这一现象并非状态模型的瑕疵，而是如实暴露了“仅考虑已提交事务”这一经典数据库假设在 RU 级别上的表达极限。

### 2.2 一眼看穿写偏斜（Write Skew）的根因

对比上表第一行与第三行，Serializability 与 Snapshot Isolation 的差距昭然若揭：前者要求事务从**父状态 $s_p$** 读取完备快照，后者只要求从**某个早先的完备状态 $s$** 读取，且从 $s$ 演进到 $s_p$ 的过程中没有其他事务修改过 $T$ 的写集 $W_T$。

论文 §5.1 以共享银行账户为例（图 3）：Alice 与 Bob 的支票账户 $C$ 与储蓄账户 $S$ 各有 \$30，业务不变量要求 $C + S \ge 0$；两人并发各自尝试取出 \$40。在 Serializability 下，$T_2$ 必须读取其父状态 $s_2$（已反映 $T_1$ 扣款后的 $C=-10, S=30$），因此必然失败中止；而在 SI 下，只要 $T_1$ 写 $C$、$T_2$ 写 $S$（写集不相交，$\Delta(s_1, s_2) \cap W_{T_2} = \emptyset$），两笔事务便都合法地读取同一个陈旧但完备的状态 $s_1$，从而写出 $C=-10, S=-10$ 的非法终态 $s_3$。相较于 Adya 框架中“禁止包含恰好一条反依赖边的 SSG 环路”这类隐晦表述，状态视角直接把异常根因映射到了应用开发者可直观理解的状态分叉上。

## 三、剥离实现副产物：快照隔离谱系的等价坍缩与层级重构

过去二十年间，文献围绕快照隔离提出了大量变体——Strong SI、Strong Session SI、Prefix-Consistent SI（PC-SI）、ANSI SI、Generalized SI（GSI）、Adya SI、PSI 与 PL-2+（Lazy Consistency）。它们各自以不同的时间戳分配策略、主备复制机制或站点快照规则定义，彼此几乎无法直接比较。

Crooks 等人在 §5.2 中用客户端状态视角剥去这些实现外壳，指出所有快照类隔离保证本质上只在**三个正交维度**上有所区别：

1. **时间语义（Time）**：采用逻辑序还是绑定实时提交序（$\mathrm{C\text{-}ORD}(T_{s_p}, T) \equiv T_{s_p}.\mathrm{commit} < T.\mathrm{commit}$ 与 $T_s <_s T$）；
2. **快照新鲜度（Snapshot Recency）**：读取的快照必须包含实时此前已提交的全部事务、仅包含同一会话内的先序事务，还是允许读陈旧快照；
3. **状态完备性（State Completeness）**：事务是否必须读取单一完备状态（`COMPLETE`），还是仅需因果一致快照（`CAUS-VIS`：每个操作读到其传递先序事务的写，但不同操作可落在不同状态上）。

据此，论文在 Table 2 与 Figure 4 中建立起一条完全线性、严格递减的**快照隔离层级**，并证明了**三组跨十年文献的意外等价定理**（Theorems 7–10）：

| 层级（由强到弱） | 归并的等价协议 | 核心状态约束（Table 2 摘要） |
| :--- | :--- | :--- |
| **1. Strong SI** | Strong SI | 遵守实时提交序 + 存在完备无冲突状态 $s$ + $s$ 包含全部实时先于 $T$ 的事务 |
| **2. Strong Session SI** | **Strong Session SI $\equiv$ PC-SI**（Theorem 9） | 遵守实时提交序 + 存在完备无冲突状态 $s$ + $s$ 包含同一会话内先于 $T$ 的事务（防会话内事务倒置） |
| **3. ANSI SI** | **ANSI SI $\equiv$ GSI**（Theorem 8） | 遵守实时提交序 + 存在完备无冲突状态 $s$ 且 $T_s <_s T$（允许读陈旧快照） |
| **4. Adya SI** | Adya SI | 彻底去除实时提交序与 $T_s <_s T$ 限制，仅要求存在完备无冲突状态 $s$ |
| **5. PSI** | **PSI $\equiv$ PL-2+（Lazy Consistency）**（Theorem 10） | 放弃完备状态，仅要求 `PREREAD` 与对所有 $T' \triangleright T$ 满足 `CAUS-VIS(e, T)` |

这一谱系澄清了两类长期误解：其一，曾作为 ANSI SI 可扩展替代方案提出的 GSI，在客户端可观察面上其实与 ANSI SI 完全等价；同样，Sovran 等人提出的 geo-replicated PSI 与 Adya/Liskov 早在 1997 年定义的延迟一致性 PL-2+ 在客户端观察面上完全等价。其二，ANSI SI 与 Strong Session SI 的定义中隐含了实时提交全序（`C-ORD`）与“不得读启动后提交事务”两项实现包袱，这不仅强迫跨无关对象协调，还堵死了高争用场景下提前可见未提交写等优化空间，而 Adya SI 在状态层去掉这两项子句后，在不削弱核心无写冲突快照语义的同时释放了最大实现弹性。

## 四、客户端视角释放的性能红利与模型边界

### 4.1 去除实现假象：PSI 依赖缩减 175 倍与抗级联减速

论文 §5.3 用 PSI 给出了极具说服力的工程反证：Sovran 等人的原始 PSI 规范把“每个数据中心内部强制执行单点 Snapshot Isolation”写进了抽象参考代码。这导致同一数据中心内访问完全不相交键的事务之间也被强行加上全序提交依赖；一旦某个分区节点变慢，所有被人为挂上依赖的事务都无法复制到其他站点，进而引发大规模数据中心最致命的**级联减速（slowdown cascades）**。

而在 Crooks 等人的客户端状态定义下，PSI $\equiv$ PL-2+ 根本不需要站点内全序提交——事务依赖集只需由客户端真正能观察到的读写与写写冲突关系决定。作者在异步复制键值存储 **TARDiS**（3 副本本地集群，10,000 个对象均匀访问，每事务 3 读 3 写）上实测对比发现：采用客户端视角计算的“真实依赖”比传统 PSI 定义产生的每事务依赖数**降低了两个数量级（175×）**。论文同时指出，Ardekani 等人的非单调快照隔离（NMSI）能够将快照逻辑前移以降低写-写冲突中止率，本质上正是利用了客户端视角下早晚两个快照对当前读集不可区分的状态等价性。

### 4.2 明确承认的两项模型局限

论文在 §7 清晰界定了状态模型的两处边界：

1. **不约束进行中与已中止事务**：模型无法刻画软件事务内存（STM）中的**不透明性（opacity）**或虚拟世界一致性（virtual world consistency），因为数据库默认应用不会基于未提交数据产生外部不可回滚副作用；
2. **限于读写原语模型**：尚未直接覆盖带高层语义与可交换性的抽象数据类型（ADT），作者指出未来可借助 Weikum 的多层可串行化框架将高层操作映射回底层读写。

## 五、对形式化建模边界的启示

1. **观察者无偏差是顶级契约的试金石**：Crooks 等人把“黑盒客户端能否通过返回值区分两个执行”作为隔离语义的唯一标尺，这与形式化规范中的“无实现偏差（implementation-bias free）”原则高度契合。如果一份数据库事务契约里出现了锁表、版本号、站点全序或内部时间戳，往往意味着把实现机制错当成了对外承诺。
2. **实现细节渗入规范不仅损害可读性，还会扼杀系统性能**：PSI 原始定义把“站点内 SI 全序”写死，直接诱发了 175 倍的冗余依赖与级联减速风险。反过来，把规范收口到客户端可观察的状态转移约束上，既能合并表面不同的协议变体，也能为底层并发控制与复制调度留出合法的优化空间。
3. **显式写清模型不承诺什么**：该模型对 Read Uncommitted 退化为 `True`、以及对进行中事务不作约束的坦诚分析提醒建模者——任何抽象边界都有盲区，诚实标注盲区（如未建模中止事务可见性或高层 ADT 可交换性）远比伪装无所不能更可靠。
