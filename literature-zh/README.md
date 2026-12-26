# SSoT 参考文献库

[English](../literature/README.md) · **简体中文**

本目录收录 SSoT 设计与存量系统逆向建模所参考的一手工程博客、学术论文与访谈资料，按主题划分为 7 个子目录；所有配图与矢量图统一归档在 [assets/](../literature/assets/) 下（按文章 slug 分目录）。

- **全文转载**：原出处采用 CC BY / CC BY-NC-ND 等开放许可，原文正文未作改动，仅转为 Markdown 格式。
- **中文精读整理**：原出处为版权保留或分散系列文章，对照原文提炼核心定义、形式化机制、反例与工程启示。

与 SSoT 具体规则和设计取舍的逐条出处对照，见 [skills-zh/ssot/references/sources.md](../skills-zh/ssot/references/sources.md)。

## 目录总览

| 目录 | 篇数 | 主题范围 |
|---|---:|---|
| [foundations/](#1-foundations基础方法c4-与轻量级形式化总论) | 12 | C4 架构边界、轻量级形式化方法、概念设计与建模入门 |
| [abstraction-and-bias/](#2-abstraction-and-bias抽象边界去实现偏差与意图溯源) | 9 | 隐藏 vs 约简、WRSPM 词汇四象限、调用迹等价、隐藏代数、去可执行化与意图溯源 |
| [closed-world-slicing/](#3-closed-world-slicing局部切片封闭环境建模与降维抽象) | 9 | 局部核心切片、封闭系统公理、消息汤与抽象时钟降维、乐观组合与对抗神谕 |
| [reverse-specification/](#4-reverse-specification存量系统事后逆向规范方法论与实证) | 12 | 存量/遗留系统事后手写规范（ASM、A-7E、CICS、TCAS II、NASA、COM、VDM++、B/Event-B）及规范-实现对照边界 |
| [spec-validation-and-triage/](#5-spec-validation-and-triage规格自检闭环反空转与人机消歧) | 8 | 空转与覆盖率对偶、纯模型动画与变异测试、Amalgam 溯源、Forge 测试原语、LTL 误解库与 ARTEMIS 区分迹 |
| [cases-databases-and-storage/](#6-cases-databases-and-storage数据库隔离存储崩溃与数据湖案例) | 9 | 事务隔离公理与客户端视角、MVCC/SSI、单机异步磁盘崩溃、S3/MongoDB/CockroachDB 与 Iceberg 数据湖 |
| [cases-distributed-and-concurrency/](#7-cases-distributed-and-concurrency联邦协议共识集群协调与并发案例) | 9 | Matrix 联邦 DAG/状态消解/E2EE、Kafka 事务、Elasticsearch、Azure DNS、ZKsync BFT、glibc 与 Go 并发 |

---

## 1. `foundations/`：基础方法、C4 与轻量级形式化总论

| 文件 | 作者与年份 | 形态 | 核心要点 |
|---|---|---|---|
| [brown-2024-c4-model-misconceptions.md](foundations/brown-2024-c4-model-misconceptions.md) | Simon Brown (2024) | 中文精读整理（含图） | C4 常见误用：组件不嵌套、分组不是新层级、外部不展开、上下文+容器常已足够 |
| [moreira-can-we-trust-ai-written-code.md](foundations/moreira-can-we-trust-ai-written-code.md) | Gabriela Moreira (访谈) | 中文精读整理（含图） | 正确性由行为定义、规格要运行而非阅读、围绕单一担心建对抗环境 |
| [jackson-wing-1996-lightweight-formal-methods.md](foundations/jackson-wing-1996-lightweight-formal-methods.md) | Daniel Jackson & Jeannette Wing (1996) | 中文精读整理 | 轻量级形式化方法以部分语言/建模/分析/组合换取可分析性与实用性 |
| [jackson-2021-essence-of-software-concept-design.md](foundations/jackson-2021-essence-of-software-concept-design.md) | Daniel Jackson (2021) | 中文精读整理 | 以独立可组合的“概念（concept）”及其同步机制组织软件设计 |
| [brooker-2022-formal-methods-only-solve-half-my-problems.md](../literature/foundations/brooker-2022-formal-methods-only-solve-half-my-problems.md) | Marc Brooker (2022) | 全文转载（CC BY 4.0） | 形式化方法解决正确性而不替代性能/概率建模，清晰划定边界 |
| [brooker-2024-formal-methods-good-engineering-practice.md](../literature/foundations/brooker-2024-formal-methods-good-engineering-practice.md) | Marc Brooker (2024) | 全文转载（CC BY 4.0） | 以返工成本与 Hyrum's Law 说明形式化设计是良好工程实践 |
| [brooker-2026-spec-driven-development-isnt-waterfall.md](../literature/foundations/brooker-2026-spec-driven-development-isnt-waterfall.md) | Marc Brooker (2026) | 全文转载（CC BY 4.0） | 区分迭代式规格驱动开发与僵化瀑布流 |
| [wayne-2019-using-formal-methods-at-work.md](foundations/wayne-2019-using-formal-methods-at-work.md) | Hillel Wayne (2019) | 中文精读整理 | 工作中使用形式化方法的前提、六种实用方式及不值得建模的场景 |
| [wayne-2026-what-tla-can-and-cant-check.md](foundations/wayne-2026-what-tla-can-and-cant-check.md) | Hillel Wayne (2026) | 中文精读整理 | TLA+ 能检与不能检的边界，指出不能指望它替 AI 兜底语义意图 |
| [vanlightly-2023-primer-formal-verification-tla.md](foundations/vanlightly-2023-primer-formal-verification-tla.md) | Jack Vanlightly (2023) | 中文精读整理 | TLA+ 入门：状态、时间行为、安全性与活性的直观建立 |
| [vanlightly-2024-to-be-atomic-or-non-atomic.md](foundations/vanlightly-2024-to-be-atomic-or-non-atomic.md) | Jack Vanlightly (2024) | 中文精读整理 | 用 FizzBee 乒乓示例对比原子动作与非原子动作的粒度选择 |
| [fitzgerald-2008-vdmtools-advances.md](foundations/fitzgerald-2008-vdmtools-advances.md) | John Fitzgerald, Peter Gorm Larsen & Shin Sahara (2008) | 中文精读整理 | VDMTools 工具链组件、三种 VDM 方言与 TradeOne 等工业应用 |

---

## 2. `abstraction-and-bias/`：抽象边界、去实现偏差与意图溯源

| 文件 | 作者与年份 | 形态 | 核心要点 |
|---|---|---|---|
| [demirbas-2025-2026-hide-or-reduce-modeling-tips.md](abstraction-and-bias/demirbas-2025-2026-hide-or-reduce-modeling-tips.md) | Murat Demirbas (2025–2026) | 中文精读整理 | 区分模块化抽象（Hide）与建模抽象（Reduce），附 TLA+ 建模 11 条清单 |
| [zave-jackson-1997-four-dark-corners.md](abstraction-and-bias/zave-jackson-1997-four-dark-corners.md) | Pamela Zave & Michael Jackson (1997) | 中文精读整理 | 需求工程四个阴暗角落：指称锚定、实现偏差、控制权归属与陈述/祈使语气 |
| [gunter-2000-wrspm-reference-model.md](abstraction-and-bias/gunter-2000-wrspm-reference-model.md) | Carl A. Gunter, Elsa L. Gunter, Michael Jackson & Pamela Zave (2000) | 中文精读整理 | WRSPM 五制品参考模型与 $e_h/e_v/s_v/s_h$ 现象四象限，将 $s_h$ 拦在规格门外 |
| [bartussek-parnas-1978-trace-assertion-method.md](abstraction-and-bias/bartussek-parnas-1978-trace-assertion-method.md) | Wolfram Bartussek & David L. Parnas (1978) / Parnas & Madey (1995) | 中文精读整理 | 调用迹断言法（$L/V/\equiv$ 商集最小状态）与系统级四变量模型 |
| [goguen-malcolm-2000-hidden-agenda.md](abstraction-and-bias/goguen-malcolm-2000-hidden-agenda.md) | Joseph A. Goguen & Grant Malcolm (2000) / Sannella & Tarlecki (1987) | 中文精读整理 | 隐藏代数、可见/隐藏类分治、行为满足与隐藏共归纳 |
| [hayes-jones-1989-specs-not-necessarily-executable.md](abstraction-and-bias/hayes-jones-1989-specs-not-necessarily-executable.md) | Ian J. Hayes & Cliff B. Jones (1989) / Nipkow (1986) | 中文精读整理 | 反驳规格必须可执行，提倡隐式关系与去确定化以保留实现自由 |
| [meyer-1985-formalism-in-specifications.md](abstraction-and-bias/meyer-1985-formalism-in-specifications.md) | Bertrand Meyer (1985) / Liskov & Zilles (1975) | 中文精读整理 | 规格编写者“七宗罪”、文本排版关系重构与 ADT 最小性判据 |
| [van-lamsweerde-2001-goal-oriented-re.md](abstraction-and-bias/van-lamsweerde-2001-goal-oriented-re.md) | Axel van Lamsweerde (2001) | 中文精读整理 | GORE/KAOS 的 WHY 链溯源、AND/OR 精化分流、障碍分析与分歧管理 |
| [swartout-balzer-1982-intertwining-spec-impl.md](abstraction-and-bias/swartout-balzer-1982-intertwining-spec-impl.md) | William Swartout & Robert Balzer (1982) / Hyrum's Law (2020–2021) | 中文精读整理 | 规格与实现的必然交织、Hyrum's Law 及 220 万 Maven 依赖实证 |

---

## 3. `closed-world-slicing/`：局部切片、封闭环境建模与降维抽象

| 文件 | 作者与年份 | 形态 | 核心要点 |
|---|---|---|---|
| [boukhari-2025-quint-message-soup-consensus.md](closed-world-slicing/boukhari-2025-quint-message-soup-consensus.md) | Yassine Boukhari, Josef Widder & Gabriela Moreira (2025) | 中文精读整理 | Quint 共识规约中的“消息汤（Message Soup）”降维模式 |
| [zave-2012-2017-lightweight-modeling-chord.md](closed-world-slicing/zave-2012-2017-lightweight-modeling-chord.md) | Pamela Zave (2012 / 2017) | 中文精读整理 | 纵切 Chord 环维护击穿 7 条原不变量，以 `OneLiveSuccessor` + `SufficientPrincipals` 闭合 |
| [zave-2008-2015-understanding-sip-model-checking.md](closed-world-slicing/zave-2008-2015-understanding-sip-model-checking.md) | Pamela Zave (2008 / 2015) | 中文精读整理 | 按单 INVITE 生命周期纵切 SIP 揪出 5 项标准缺陷，并实测对比 Alloy 与 Spin |
| [abrial-2010-event-b-closed-system-modeling.md](closed-world-slicing/abrial-2010-event-b-closed-system-modeling.md) | Jean-Raymond Abrial (2010) / Abrial & Hallerstede (2007) | 中文精读整理 | Event-B 封闭系统建模公理、桥上车辆四层精化与共享变量/事件分解 |
| [lamport-2005-real-time-model-checking-simple.md](closed-world-slicing/lamport-2005-real-time-model-checking-simple.md) | Leslie Lamport (2005) | 中文精读整理 | 单变量 `now` + `Tick` + 视图对称折叠实时状态空间与非 Zeno 检查 |
| [pressler-2017-tla-in-practice-and-theory.md](closed-world-slicing/pressler-2017-tla-in-practice-and-theory.md) | Ron Pressler (2017) | 中文精读整理 | 离散动力系统视角、抽象即非确定性行为超集与精化偏序统一 |
| [de-alfaro-henzinger-2001-interface-automata.md](closed-world-slicing/de-alfaro-henzinger-2001-interface-automata.md) | Luca de Alfaro & Thomas A. Henzinger (2001) | 中文精读整理 | 接口自动机乐观组合、双人安全博弈求最一般善意环境与交替精化 |
| [dolev-yao-1983-public-key-protocols.md](closed-world-slicing/dolev-yao-1983-public-key-protocols.md) | Danny Dolev & Andrew C. Yao (1983) | 中文精读整理 | 将不可信网络坍缩为单一主动对抗神谕与理想密码自由代数 |
| [holzmann-1997-model-checker-spin.md](closed-world-slicing/holzmann-1997-model-checker-spin.md) | Gerard J. Holzmann (1997) | 中文精读整理 | SPIN 异步进程建模、Wolper 三色环境进程封闭与伪反例治理 |

---

## 4. `reverse-specification/`：存量系统事后逆向规范方法论与实证

| 文件 | 作者与年份 | 形态 | 核心要点 |
|---|---|---|---|
| [borger-2007-asm-ground-models.md](reverse-specification/borger-2007-asm-ground-models.md) | Egon Börger (2003 / 2007) | 中文精读整理 | ASM 基础模型（Ground Model）提纯、CoCoCo/CVV 准则与 `(m, n)` 精化 |
| [heninger-1980-a7e-software-requirements.md](reverse-specification/heninger-1980-a7e-software-requirements.md) | Kathryn L. Heninger (1980) | 中文精读整理 | A-7E 飞控逆向黑盒需求、模式/条件/事件表、非期望事件与 `TBD` 纪律 |
| [houston-king-1991-ibm-cics-z.md](reverse-specification/houston-king-1991-ibm-cics-z.md) | Iain S. C. Houston & Steve King (1991 / 1992) | 中文精读整理 | IBM CICS 存量重构掐尖式 Z 建模与既有 API 事后逆向区分承诺与偶然行为 |
| [leveson-1994-tcas-ii-rsml.md](reverse-specification/leveson-1994-tcas-ii-rsml.md) | Nancy G. Leveson et al. (1994) | 中文精读整理 | TCAS II 航电逆向 RSML 与 AND/OR 决策表，揭示纯读代码无法恢复意图层级 |
| [easterbrook-1998-nasa-lightweight-formal-methods.md](reverse-specification/easterbrook-1998-nasa-lightweight-formal-methods.md) | Steve Easterbrook et al. (1998) | 中文精读整理 | NASA ISS 与卡西尼号故障保护三案复盘：风险/易变性切片与双轴缺陷分级 |
| [jackson-sullivan-2000-com-revisited-alloy.md](reverse-specification/jackson-sullivan-2000-com-revisited-alloy.md) | Daniel Jackson & Kevin J. Sullivan (2000) | 中文精读整理 | Alloy 重塑微软 COM 架构，警示“形式意图偏差”并以小作用域正反例化简模型 |
| [verhoef-larsen-2006-vdmpp-distributed-embedded.md](reverse-specification/verhoef-larsen-2006-vdmpp-distributed-embedded.md) | Marcel Verhoef, Peter Gorm Larsen & Jozef Hooman (2006) / Kurita et al. (2008) | 中文精读整理 | VDM++ 功能/环境/部署三层解耦与 Mobile FeliCa 10 万行外部协议切片对照 |
| [leuschel-2020-automotive-classical-b-event-b.md](reverse-specification/leuschel-2020-automotive-classical-b-event-b.md) | Michael Leuschel, Mareike Mutz & Michelle Werth (2020) / Hansen et al. (2017) | 中文精读整理 | 奔驰汽车电控三阶段 B/Event-B 建模、VisB 轻量可视化与参考迹回放（兼起落架案） |
| [oda-2023-implementation-first-vdm-sl.md](../literature/reverse-specification/oda-2023-implementation-first-vdm-sl.md) | Tomohiro Oda et al. (2023) | 全文转载（CC BY 4.0，含图） | 先实现后补建 VDM-SL 形式语义（RE:MOBIDYC 案例） |
| [davis-2020-two-attempts-compare-tla-spec-cpp.md](reverse-specification/davis-2020-two-attempts-compare-tla-spec-cpp.md) | A. Jesse Jiryu Davis (2020) | 中文精读整理 | 对比参考：MongoDB 检验 TLA+ 规格与 C++ 实现一致性的两次尝试 |
| [ouyang-2025-multi-grained-specifications.md](../literature/reverse-specification/ouyang-2025-multi-grained-specifications.md) | Lingzhi Ouyang et al. (EuroSys '25) | 全文转载（CC BY 4.0，含图） | 对比参考：分布式系统多粒度规格模型检验与实现迹对齐 |
| [cheng-2026-specular-push-button-model-checking.md](../literature/reverse-specification/cheng-2026-specular-push-button-model-checking.md) | Qian Cheng et al. (2026) | 全文转载（CC BY 4.0，含图） | 对比参考：Specular 面向真实系统的一键模型检验与自动规格提取边界 |

---

## 5. `spec-validation-and-triage/`：规格自检闭环、反空转与人机消歧

| 文件 | 作者与年份 | 形态 | 核心要点 |
|---|---|---|---|
| [wayne-2024-alloy-facts-make-specs-fiction.md](spec-validation-and-triage/wayne-2024-alloy-facts-make-specs-fiction.md) | Hillel Wayne (2024) | 中文精读整理 | 警惕把环境假设写成全局 `fact` 剪掉坏世界导致虚构全绿 |
| [kupferman-2006-sanity-checks-formal-verification.md](spec-validation-and-triage/kupferman-2006-sanity-checks-formal-verification.md) | Orna Kupferman (2006) / Beer et al. (2001) / Kupferman & Vardi (2003) | 中文精读整理 | 将规格空转检验（Vacuity）与模型覆盖率分析统一为双侧变异对偶 |
| [leuschel-butler-2008-prob-b-method.md](spec-validation-and-triage/leuschel-butler-2008-prob-b-method.md) | Michael Leuschel & Michael J. Butler (2008) | 中文精读整理 | ProB 约束求解动画、初始化可满足性、死锁/良定义性与无胶合不变式迹精化 |
| [sullivan-wang-2017-2018-alloy-mutation-mualloy.md](spec-validation-and-triage/sullivan-wang-2017-2018-alloy-mutation-mualloy.md) | Allison Sullivan, Kaiyuan Wang et al. (2017–2018) | 中文精读整理 | 声明式规格单元测试（AUnit）与 SAT 等价判定的规格变异测试（MuAlloy） |
| [nelson-2017-amalgam-why-why-not-provenance.md](spec-validation-and-triage/nelson-2017-amalgam-why-why-not-provenance.md) | Tim Nelson, Natasha Danas, Daniel J. Dougherty & Shriram Krishnamurthi (2017) | 中文精读整理 | Amalgam 局部必然性与 Why/Why-Not 溯源，区分硬约束必然与建模自由 |
| [nelson-2024-forge-teaching-formal-methods.md](spec-validation-and-triage/nelson-2024-forge-teaching-formal-methods.md) | Tim Nelson, Ben Greenman, Shriram Krishnamurthi et al. (2024) | 中文精读整理 | Forge 三级认识论封闭语言、移除全局 `fact`、一等公民规格测试与 Wheat 机制 |
| [greenman-2023-little-tricky-logic-ltl.md](spec-validation-and-triage/greenman-2023-little-tricky-logic-ltl.md) | Ben Greenman et al. (2023 / FM 2024) | 中文精读整理 | 无限迹 LTL 与有限迹 $\text{LTL}_f$ 的 17 项人类误解实证分类学 |
| [mendoza-2026-artemis-distinguishing-traces.md](spec-validation-and-triage/mendoza-2026-artemis-distinguishing-traces.md) | Daniel Mendoza et al. (ICSE 2026) / Cosler et al. (CAV 2023) | 中文精读整理 | ARTEMIS 结构化 IR、局部代理与平衡区分轨迹实现 $O(\log n)$ 对数人机消歧 |

---

## 6. `cases-databases-and-storage/`：数据库隔离、存储崩溃与数据湖案例

| 文件 | 作者与年份 | 形态 | 核心要点 |
|---|---|---|---|
| [cerone-2015-atomic-visibility-transactional-consistency.md](cases-databases-and-storage/cerone-2015-atomic-visibility-transactional-consistency.md) | Andrea Cerone, Giovanni Bernardi & Alexey Gotsman (2015) | 中文精读整理 | 原子可见性下的 `VIS/AR` 六公理事务一致性谱系、观察精化与操作等价性 |
| [crooks-2017-client-centric-database-isolation.md](cases-databases-and-storage/crooks-2017-client-centric-database-isolation.md) | Natacha Crooks, Youer Pu, Lorenzo Alvisi & Allen Clement (2017) | 中文精读整理 | 纯客户端状态序列与 Commit Test 隔离定义、快照隔离等价坍缩与 175× 依赖缩减 |
| [hochstein-2024-mvcc-and-virtual-threads-tla.md](cases-databases-and-storage/hochstein-2024-mvcc-and-virtual-threads-tla.md) | Lorin Hochstein (2024) | 中文精读整理 | 百行 TLA+ 事后建模数据库 MVCC/SSI 契约分叉与 Java 21 虚拟线程死锁 |
| [hance-2020-veribetrkv-storage-distributed.md](cases-databases-and-storage/hance-2020-veribetrkv-storage-distributed.md) | Travis Hance et al. (OSDI '20) | 中文精读整理 | VeriBetrKV：把单机存储建成“易失内存+异步磁盘”分布式系统与多层转置精化 |
| [vanlightly-2024-apache-iceberg-consistency.md](cases-databases-and-storage/vanlightly-2024-apache-iceberg-consistency.md) | Jack Vanlightly (2024) | 中文精读整理 | Iceberg 数据湖一致性模型、MOR Undelete 异常与目录/引擎跨边界暧昧责任 |
| [vanbenschoten-2019-cockroachdb-parallel-commits-tla.md](cases-databases-and-storage/vanbenschoten-2019-cockroachdb-parallel-commits-tla.md) | Nathan VanBenschoten (2019) | 中文精读整理 | CockroachDB 并行提交 `STAGING` 态与外部可观察 `AckImpliesCommit` 解耦 |
| [bornholt-2021-amazon-s3-shardstore.md](../literature/cases-databases-and-storage/bornholt-2021-amazon-s3-shardstore.md) | James Bornholt et al. (SOSP '21) | 全文转载（CC BY-NC-ND 4.0，含图） | Amazon S3 ShardStore 轻量级形式化验证实践 |
| [davis-2020-mongodb-extreme-modelling.md](../literature/cases-databases-and-storage/davis-2020-mongodb-extreme-modelling.md) | A. Jesse Jiryu Davis, Max Hirschhorn & Judah Schvimer (PVLDB 2020) | 全文转载（CC BY-NC-ND 4.0，含图） | MongoDB 复制协议增量建模与演进实践（eXtreme Modelling） |
| [schultz-2021-mongodb-raft-reconfig.md](cases-databases-and-storage/schultz-2021-mongodb-raft-reconfig.md) | William Schultz, Ian Dardik & Stavros Tripakis (2021/2022) | 中文精读整理 | MongoDB 无日志动态重配置 `MongoRaftReconfig` 的 OSM/CSM 解耦与 TLAPS 证明 |

---

## 7. `cases-distributed-and-concurrency/`：联邦协议、共识、集群协调与并发案例

| 文件 | 作者与年份 | 形态 | 核心要点 |
|---|---|---|---|
| [jacob-2020-matrix-decomposition-sacmat.md](cases-distributed-and-concurrency/jacob-2020-matrix-decomposition-sacmat.md) | Florian Jacob, Luca Becker, Jan Grashöfer & Hannes Hartenstein (2020) | 中文精读整理 | 无最终性 TDAG 上的 LeABAC 访问控制、State Resolution v2 与 4 项真实漏洞 |
| [jacob-2021-matrix-event-graph-crdt.md](cases-distributed-and-concurrency/jacob-2021-matrix-event-graph-crdt.md) | Florian Jacob, Carolin Beer, Norbert Henze & Hannes Hartenstein (2021) | 中文精读整理 | Matrix 事件图（MEG）CRDT 收敛、$n>f$ 拜占庭容错、单播缺口与图宽度马尔可夫分析 |
| [matrix-2023-2025-hydra-state-resolution-and-e2ee.md](cases-distributed-and-concurrency/matrix-2023-2025-hydra-state-resolution-and-e2ee.md) | Matrix.org & Albrecht et al. (IEEE S&P 2023–2024 / 2025) | 中文精读整理 | Project Hydra（CVE-2025-49090 / MSC4297）与不可信服务端 E2EE（Nebuchadnezzar / DOGM） |
| [vanlightly-2024-verifying-kafka-transactions.md](cases-distributed-and-concurrency/vanlightly-2024-verifying-kafka-transactions.md) | Jack Vanlightly (2024) | 中文精读整理 | Kafka 事务形式化验证五篇日记：用 TLA+ 与 FizzBee 逆向建模 PID/fencing |
| [turner-welsch-2019-elasticsearch-cluster-coordination.md](cases-distributed-and-concurrency/turner-welsch-2019-elasticsearch-cluster-coordination.md) | David Turner & Yannick Welsch (2019) | 中文精读整理 | Elasticsearch 7.0 告别 Zen Discovery，以单可重写寄存器 `ZenWithTerms.tla` 解耦安全核与活性层 |
| [helwer-2023-azure-dns-ringmaster-tla.md](cases-distributed-and-concurrency/helwer-2023-azure-dns-ringmaster-tla.md) | Andrew Helwer (2023) | 中文精读整理 | Azure DNS RingMaster 折叠 Paxos 底座建模，12 步反例击穿“顺手优化” |
| [konnov-2024-zksync-chonkybft-quint.md](cases-distributed-and-concurrency/konnov-2024-zksync-chonkybft-quint.md) | Igor Konnov et al. (2024) | 中文精读整理 | ZKsync ChonkyBFT 的 Quint 抽象表、引导式模型检验与 $10^{410}$ 消息体瘦身反哺设计 |
| [skarupke-2020-tla-real-world-glibc-bug.md](cases-distributed-and-concurrency/skarupke-2020-tla-real-world-glibc-bug.md) | Malte Skarupke (2020) | 中文精读整理 | 用 TLA+ 降维剖析真实 glibc 条件变量丢唤醒缺陷并证伪权宜补丁 |
| [wayne-2020-finding-goroutine-bugs-tla.md](cases-distributed-and-concurrency/wayne-2020-finding-goroutine-bugs-tla.md) | Hillel Wayne (2020) | 中文精读整理 | 将 Go 协程、`defer` 与缓冲/无缓冲通道降维为 PlusCal，7 步默认死锁检测抓虫 |
