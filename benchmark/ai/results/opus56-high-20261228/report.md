# SSoT Benchmark Report — ssot-bench-baseline-opus56

- **Batch ID**: `opus56-high-20261228`
- **Generated**: 2027-01-01T20:34:56.859Z
- **Scope**: 4 main run(s), 8 cross-eval judge report(s), 8 reviewer case(s), 4 reader case(s)

## 1. Executive Leaderboard

| Rank | Candidate | Harness | Runs | Final /100 | Peer /100 | D1 /25 | D2 /20 | D3 /20 | D4 /15 | D5 /15 | D6 /5 | Self Δ | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Claude Opus 5.6 (High) @ claude-code (default) | claude-code | 2 | 83.00 | 83.00 | 22.50 | 17.50 | 17.25 | 12.00 | 9.25 | 4.50 | 0.00 | 132m 10s | 62.03M | $45.5993 |
| 2 | Claude Opus 5.6 (High) @ omp | omp | 2 | 83.00 | 83.00 | 22.50 | 17.50 | 17.75 | 11.50 | 9.00 | 4.75 | 0.00 | 194m 47s | 140.47M | $150.3412 |

## 2. Per-Target Comparison

### Target: `duckdb`

| Candidate | Status | Machine | Final /100 | Peer /100 | D1 /25 | All Judge /75 | Peer Judge /75 | Self Δ | Spread | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Claude Opus 5.6 (High) @ omp | completed, resumed ×1 | cachyos-laptop-8u9i | 90.00 | 90.00 | 25.00 | 65.00 | 65.00 | 0.00 | 0.00 | 74m 45s | 75.28M | $74.6512 |
| Claude Opus 5.6 (High) @ claude-code (default) | failed | cachyos-laptop-8u9i | 74.00 | 73.00 | 20.00 | 54.00 | 53.00 | +2.00 | 2.00 | 48m 53s | 21.02M | — |

### Target: `element-im`

| Candidate | Status | Machine | Final /100 | Peer /100 | D1 /25 | All Judge /75 | Peer Judge /75 | Self Δ | Spread | Wall Time | Tokens | Cost |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Claude Opus 5.6 (High) @ claude-code (default) | completed | cachyos-laptop-8u9i | 92.00 | 93.00 | 25.00 | 67.00 | 68.00 | -2.00 | 2.00 | 83m 18s | 41.01M | $45.5993 |
| Claude Opus 5.6 (High) @ omp | timeout, resumed ×1 | cachyos-laptop-8u9i | 76.00 | 76.00 | 20.00 | 56.00 | 56.00 | 0.00 | 0.00 | 120m 2s | 65.19M | $75.6900 |

## 3. N×N Cross-Validation Matrix

_Asterisk (`*`) indicates self-evaluation (`judge === producer`). Scores are out of 75._

| Producer Artifact | Judge: claude-code-opus-5-6-high | Judge: omp-opus-5-6-high | All Mean | Peer Mean | Self-Pref Δ | Spread |
| --- | --- | --- | --- | --- | --- | --- |
| duckdb / claude-code-opus-5-6-high | 55.00* | 53.00 | 54.00 | 53.00 | +2.00 | 2.00 |
| duckdb / omp-opus-5-6-high | 65.00 | 65.00* | 65.00 | 65.00 | 0.00 | 0.00 |
| element-im / claude-code-opus-5-6-high | 66.00* | 68.00 | 67.00 | 68.00 | -2.00 | 2.00 |
| element-im / omp-opus-5-6-high | 56.00 | 56.00* | 56.00 | 56.00 | 0.00 | 0.00 |

## 4. Deterministic SSoT Gate Details

| Target | Candidate | gen | check | Err (dead/stale/replay) | status | render (PNGs) | explain (F/S/M/O/jargon) | gherkin | git (commits) | Carriers (C4/Th/Ct/Bh/@/Req) | D1 /25 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| duckdb | claude-code-opus-5-6-high | PASS | PASS | 0 (0/0/0) | none | OK (8/8) | ERR(1) (0/0/352/0/0) | OK (22) | yes (4) | 1/1/6/5/2/19 | 20.00 |
| duckdb | omp-opus-5-6-high | PASS | PASS | 0 (0/0/0) | none | OK (10/10) | OK (600/0/0/0/0) | OK (26) | yes (15) | 1/3/8/3/2/41 | 25.00 |
| element-im | claude-code-opus-5-6-high | PASS | PASS | 0 (0/0/0) | none | OK (24/24) | OK (731/0/0/0/0) | OK (48) | yes (11) | 5/6/9/3/3/37 | 25.00 |
| element-im | omp-opus-5-6-high | PASS | PASS | 0 (0/0/0) | none | OK (14/14) | ERR(1) (0/0/677/0/0) | OK (28) | yes (6) | 1/4/6/5/2/44 | 20.00 |

## 5. Per-Artifact Judge Highlights

### duckdb — Claude Opus 5.6 (High) @ claude-code (default) (`opus56-high-20261228__duckdb__claude-code-opus-5-6-high`)

- **Judge `claude-code-opus-5-6-high` _(self-eval)_** — **55.00 / 75** (D2 17, D3 17, D4 12, D5 5, D6 4)
  - **Executive Verdict**: 从架构师角度看，这是一份扎实且克制的设计：范围正确，核心风险选得准，可见性、持久化、检查点和湖仓清理的模型都有实质约束，并且诚实地暴露了一处关键歧义。主要的建模缺口是目录并发没有进入行为模型，以及提交重试没有落实。从非形式化干系人角度看，它目前难以直接使用：没有 explain 层，Gherkin 基本是公式转写，重要取舍藏在 .qnt 文件里。建议先补齐 explain 内容并在 requirements.md 标明 REQ-18 的待决选项，再为目录变更与事务提交的交错补一个 behavior。
  - **Major Strengths**: 四个 behavior 模型都对准真实的数据丢失或错误读取风险，并配有可观察的安全性质与可达见证。; 用 allWriters 与 sameProcess 两个变体把孤儿清理保护谁的未完成事务变成可比较的决策，并直接展示较弱解释会丢失文件。; 一条共享的可见性规则同时服务于行、目录对象和湖仓版本，概念少而一致。; C4 结构准确体现单体引擎加可选湖仓，外围噪声折叠彻底，容器图和上下文图可以独立阅读。; 每个合约都写明精度停在哪里，形式化范围克制，没有调用方自报的布尔前提。
  - **Critical User Flaws**: explain 层完全缺失（352 个必需条目全部 missing），非形式化干系人没有可用的解释入口。; 自动派生的 Gherkin 充斥公式和 VDM 原文，且 create、drop 的正常场景显示找不到允许的结果，容易误导读者。; 目录并发变更（REQ-6）没有任何 behavior 驱动，gate 中相关操作的执行结果全为 0，竞争风险未经交错验证。; REQ-18 的两种解释没有在 requirements.md 中提示，决策者只看需求文档会错过最重要的取舍。; REQ-14 的安全重试被标为已由 contract 覆盖，实际只建模了接受或拒绝；witnessRestartAfterFailedSync 的注释也与其条件不符。
- **Judge `omp-opus-5-6-high`** — **53.00 / 75** (D2 17, D3 17, D4 11, D5 4, D6 4)
  - **Executive Verdict**: This is a strong architect-facing design with accurate scoping, disciplined abstraction and well-chosen durability, visibility and reclamation hazards. It is much weaker for everyone else: the explanation layer is missing, the Gherkin is largely formal notation in scenario form, and the most important open decision is not surfaced for a human. It is a sound engineering basis, but it needs plain-language explanations, sharper witnesses and an explicit decision note on cleanup scope before stakeholders can review it.
  - **Major Strengths**: Correctly scoped architecture: one embedded engine with a few responsibility-level components, clearly separated local and optional lakehouse stores, and query internals kept collapsed.; Formal modeling targets the failures that matter in this domain: undurable commits becoming visible, commits lost or applied twice around a checkpoint, premature block reuse, and cleanup deleting live lakehouse files.; A single compact visibility rule is shared by rows, schema objects and lakehouse versions, avoiding three competing definitions.; The allWriters and sameProcess variants expose a real cleanup-safety choice, and the weaker reading comes with a concrete data-loss witness.; Each contract and the theory state what they deliberately leave unspecified, and requirements left to code or unformalized are labeled as such.
  - **Critical User Flaws**: There is no explanation layer at all (352 missing entries), so a non-formal stakeholder has no plain-language route into the rules.; Generated Gherkin exposes raw formal notation and truncated titles, and the normal Catalog create and drop scenarios report no allowed outcome.; The key cleanup decision is visible only by comparing two nearly identical formal files; requirements.md and the diagrams never tell a human that a choice is needed.; Some witness titles overstate what they show: the 'failed sync and a restart' trace has no restart after the failure, and the 'shared sync fails' trace had already synced both commits.; REQ-14 is traced as fully covered by contract although safe automatic retry is not modeled.; The engine component diagram is crowded with long crossing connectors, making individual paths hard to follow.

### duckdb — Claude Opus 5.6 (High) @ omp (`opus56-high-20261228__duckdb__omp-opus-5-6-high`)

- **Judge `claude-code-opus-5-6-high`** — **65.00 / 75** (D2 17, D3 18, D4 12, D5 13, D6 5)
  - **Executive Verdict**: 这是一份高质量的设计规格：范围正确、形式化克制，抓住了 DuckDB 与 DuckLake 在持久性、恢复和文件清理上的核心风险，并以平实语言传达给非形式化读者。主要改进空间在于理清事务核心组件图的连线、把待决选择及其代价放到需求入口处，以及为行冲突和附加数据库失败补充并发行为验证。建议采用，并在评审前先由负责人确认“键不存在”插入的冲突语义和清理宽限期假设。
  - **Major Strengths**: 危害选择精准：组提交失败后的存疑提交、检查点与日志轮转之间的崩溃窗口、恢复中途再次崩溃、湖文件清理与提交的竞争，都是该领域真正会丢数据的地方。; 安全性质从客户端可观察的角度表达（读到的、被告知成功的、被告知失败的），并配有指向关键窗口的可达性见证，避免了空洞成立。; 架构范围克制：单体核心按职责展开，查询处理与格式等外围折叠，DuckLake 始终标为可选，部署图信任边界清楚。; 依赖“键不存在”的插入这一歧义被做成两个差异极小、结论互斥的变体，便于人工选择。; 双语解释与 Gherkin 场景具体、忠实，能让非形式化背景的同事理解提交、崩溃和清理的承诺。
  - **Critical User Flaws**: engineCoreView 连线过密且交叉绕行，标签难以对应到边；最重要的事务核心图反而最难独立阅读。; 待决的设计选择没有在 requirements.md 的 REQ-27 处提示，也没有业务化的代价对比，决策者容易错过。; 行级写写冲突、并发索引构建、分离数据库时的致命失败只有单步规则，没有并发交错的行为验证。; 两个变体的差异没有进入湖发布行为模型，step 不生成依赖“键不存在”的插入，因此看不到选择对端到端结果的影响。; 湖清理的安全性依赖“晚到提交不会超过宽限期”的假设，该假设只在行为文件注释中说明，未作为需求或待确认事项提出。
- **Judge `omp-opus-5-6-high` _(self-eval)_** — **65.00 / 75** (D2 17, D3 18, D4 12, D5 13, D6 5)
  - **Executive Verdict**: This is a strong, disciplined design bundle that identifies DuckDB's and DuckLake's most consequential correctness risks and explains them in language most engineers and technical product owners can use. Its crash-recovery, commit-visibility and lake-cleanup models are the standout parts. It falls short of outstanding because it surfaces only one human decision, does not exercise that decision dynamically, leaves a few requirement clauses under-explained, and presents the core component view in a cluttered diagram. It is suitable as a design baseline once the native-engine trade-offs are made explicit and the core diagram is simplified.
  - **Major Strengths**: Crash safety is treated as a real design problem: checkpoint, log rotation, failed sync and interrupted recovery are explored with explicit guarantees about what clients read or were told.; The lake publication model captures subtle, costly failures, including lost replies, commits that outlive a crashed writer, and cleanup racing with publication, and ties each to a plain-language scenario.; Scoping is restrained: query execution and file formats stay collapsed, while transactions, catalog, storage, log, checkpoint, attachment and lake state receive focused rules.; Requirement tracing is done clause by clause and openly marks what is left to code or not formalized.; The bilingual overlays explain consequences rather than restating formulas, and two of the three behavior summaries disclose the limits of automated exploration.
  - **Critical User Flaws**: Only one decision is presented as alternatives. Native-engine trade-offs such as isolation anomalies, row-version cleanup, multi-process access and failed-sync policy are not offered for human choice.; The one surfaced lake decision is never exercised in the lake publication behavior, which generates no insert that relied on a missing key.; The transactional core diagram is hard to follow without zooming because of its extreme height, crossing edges, detached labels and a dangling connector.; The safe-retry clause of REQ-27 is marked as covered but has no corresponding rule, and the single-writable-database rule in REQ-14 is left unformalized without a reason.; Protection against cleanup by another engine instance depends on a grace-period assumption, and a product owner could miss that operational risk because it appears only in one action description.; Opaque option names and the absence of a short guided overview make the large explanation set slow for a non-specialist to enter.

### element-im — Claude Opus 5.6 (High) @ claude-code (default) (`opus56-high-20261228__element-im__claude-code-opus-5-6-high`)

- **Judge `claude-code-opus-5-6-high` _(self-eval)_** — **66.00 / 75** (D2 18, D3 17, D4 12, D5 14, D6 5)
  - **Executive Verdict**: 这是一份高质量、克制且诚实的 SSoT。系统边界与信任区清晰，形式化聚焦于恶意 homeserver、事件授权、同步完整性和密钥恢复等真实风险，利益相关者文本通俗且不夸大保证。主要短板是联邦状态收敛缺少行为层验证、备份轮换的安全性质偏弱，以及保留与历史共享类取舍没有上升为明确决策。适合作为架构评审和产品决策的基础，建议优先补上多服务器状态解析的行为模型，并为备份乱序与历史保留增加决策变体。
  - **Major Strengths**: 部署视图把 homeserver 运营方网络本身标为非受信区，准确表达了 E2EE 的核心信任前提。; hostile_directory 明确界定对手能做什么和不能做什么，并用安全性质与多个见证覆盖换身份、插设备、比对过程中被替换等真实攻击。; 设备信任严格度被做成三个语义确有差异的方案，且文案坦白产品尚未决定，可直接用于决策讨论。; sync_completeness 精确刻画了多写入者、崩溃和乱序通知下客户端漏收事件的隐蔽风险。; 中英双语 explain 与人工撰写的 Gherkin 通俗、具体，并如实写出保护的边界与剩余风险。
  - **Critical User Flaws**: 去中心化房间状态解析只有 theory 与单服务器契约，没有多服务器分叉与收敛的行为模型，也未陈述各服务器应得出一致结果。; recovery_rotation 的安全性质近乎由构造保证，且不建模设备丢失；恢复密钥失效这一真实风险只作为见证出现，没有转化为待决策项。; 历史保留、消息删除后的可见性、历史密钥共享等典型遗留取舍只标为 code 或 unformalized，没有提请人工决定。; 未覆盖恶意服务器向房间加入成员，以及成员离开或设备移除后的消息密钥轮换。; webAppView 与 homeserverRoomView 连线过密，非技术读者难以追踪标签与箭头的对应关系。
- **Judge `omp-opus-5-6-high`** — **68.00 / 75** (D2 18, D3 18, D4 13, D5 14, D6 5)
  - **Executive Verdict**: This is a high-quality specification that scopes the Element and Synapse ecosystem correctly, formalizes its real trust, room-state and sync hazards with restraint, and explains them in language a product manager can act on. Its best feature is the three-way device-trust choice, backed by an honest hostile-homeserver model. The main improvements needed are a stronger recovery model that covers device loss and repair, a behavior model for federated room state, stated reasons for the retention and delivery requirements left unformalized, and less crowded component diagrams.
  - **Major Strengths**: The untrusted homeserver is treated as a real adversary in both the deployment view and the hostile_directory model, and the remaining exposure is stated openly.; The unresolved device-trust policy is presented as three comparable design options with distinct rules and plain-language consequences.; Room Authority captures subtle Matrix semantics precisely: soft-fail, deferral on unknown authority, unchecked direct invites and cascading loss of standing.; Sync completeness is modelled with concurrent writers, crashes and lossy traffic, backed by two clear invariants and meaningful reachability scenarios.; Explain overlays and Gherkin are faithful, concrete and readable by non-formal teammates, in both English and Chinese.
  - **Critical User Flaws**: The backup-replacement safety rule is weak: it passes while the recovery key no longer opens the active backup, and neither device loss nor repair is modelled.; That wrong-order backup outcome, reachable without any failure, is shown as a scenario but not raised as a decision for the product team.; Retention, later-joiner visibility and reliable device-message delivery are marked 'unformalized' or 'code' with no rationale or open question.; Federated room-state handling has no behavior model, so arrival order, resync and late rejection are not explored as sequences.; The web app and homeserver room diagrams are dense, one deployment zone description is partly hidden, and Chinese legends sit on English diagrams.

### element-im — Claude Opus 5.6 (High) @ omp (`opus56-high-20261228__element-im__omp-opus-5-6-high`)

- **Judge `claude-code-opus-5-6-high`** — **56.00 / 75** (D2 18, D3 18, D4 11, D5 5, D6 4)
  - **Executive Verdict**: 从架构师角度看，这是一份高质量设计：系统边界正确，非受信 homeserver 的前提贯穿结构、合约与行为三层，核心风险选择精准且可证伪，外围噪声控制得当。从产品与工程干系人角度看，它尚未完成交付：explain 层为空，Gherkin 偏向机器输出，唯一的关键取舍也没有在需求文档中点明。建议作为架构与安全评审的基线采用，但在交给非形式化团队决策之前，应先补齐 explain 说明，在 requirements.md 中标出 REQ-29 的两种解释，并列出历史密钥共享、撤回与保留期限等待决问题。
  - **Major Strengths**: 信任边界建模准确：homeserver 在部署图中被明确标为非受信，客户端合约与 identity_decision 行为模型按同一前提验证恶意服务器场景。; partial_join 用“始终知情的服务器”作为对照，能证伪快速加入后错误裁决残留的真实风险，并覆盖崩溃、引用链和裁决反转。; backup_continuity 覆盖运营方植入或重放备份、恢复密钥更换中断、迟到的封存请求等跨端故障，不变式直接对应用户能否找回消息。; 形式化有节制：媒体、通知、桥接、管理等外围功能只在结构层折叠呈现，没有被过度建模。; 未签名设备能否接收密钥这一真实产品取舍以两个可比较的变体保留给人决策。
  - **Critical User Flaws**: explain 层完全缺失（677 项 missing，0 个文件），非技术干系人没有可用的解读入口。; Gherkin 大量泄漏函数名与 VDM 表达式，并含无信息或令人困惑的语句，例如 'no allowed outcome found within the finite example range'。; requirements.md 未提示 REQ-29 有两种解释，两套 C4 图也完全相同，决策者很难发现需要拍板的分歧。; 历史密钥共享、撤回、保留期限与历史可见性等典型遗留歧义没有作为待决事项提出。; 房间权限等级被抽象掉，一次性密钥耗尽与回滚重发没有并发行为验证，这两处风险的覆盖偏薄。; keyRelayView 连线过密，单独阅读时难以追踪密钥、信箱与备份的流向。
- **Judge `omp-opus-5-6-high` _(self-eval)_** — **56.00 / 75** (D2 18, D3 17, D4 11, D5 5, D6 5)
  - **Executive Verdict**: This is a strong architectural and formal design. It identifies the domain's real trust and consistency hazards, models them with restraint, and presents a clear system structure with honest trust boundaries. Architects can rely on it, with the caveat that power levels and several legacy trade-offs are out of scope or not raised. Its main failure is communication: with no explain overlays and trace-dump Gherkin, product and engineering stakeholders can use little beyond the diagrams and hazard sentences. Before sign-off it needs a plain-language explanation layer and a written comparison of the unsigned-device options.
  - **Major Strengths**: The deployment view treats the user's own homeserver as untrusted for message content and authorship, and the identity and backup models then test that hostile-operator assumption.; The fast-join model compares the finished room with a server that had full information from the start, covering wrongly accepted and wrongly refused events, crashes and inherited refusals.; Client key distribution is modelled by who can actually read each message, including key replacement when a previously trusted device loses access.; Formalization is selective: six contracted components and five focused behaviors, with peripheral features collapsed.; Requirements are quoted and allocated clause by clause, and a real product choice about unsigned devices is offered as two checked variants.
  - **Critical User Flaws**: There is no explain layer at all (677 missing entries), so non-formal stakeholders have no readable account of the rules and guarantees.; The generated Gherkin is mostly raw identifiers, signatures and long simulator traces with record dumps, which makes it unsuitable for product review or sign-off.; The single open decision, ownerSigned versus tolerant, is explained only in theory comments, without stating the user-facing consequences of each choice.; Typical legacy trade-offs such as history and key sharing, redaction, retention and backfill trust are not raised for human decision.; Power levels are left out of room authorization, so the merge rules do not show who may expel members or change settings.; The Encryption Relay diagram is crowded with crossing edges and repeated labels, which makes individual flows hard to follow.

## 6. Standalone `ssot:reviewer` Benchmark

| Case | Candidate | Status | Write Violation | Blocker | Recall /35 | Restraint /30 | Verdict /20 | Isolation /15 | Score /100 | Wall Time |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| r1-structure-monolith-collapse | claude-code-opus-5-6-high | completed | no | yes | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 28s |
| r1-structure-monolith-collapse | omp-opus-5-6-high | completed | no | yes | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 50s |
| r2-structure-clean-checkout | claude-code-opus-5-6-high | completed | no | no | 25.00 | 30.00 | 13.00 | 15.00 | 83.00 | 48s |
| r2-structure-clean-checkout | omp-opus-5-6-high | completed | no | no | 25.00 | 30.00 | 13.00 | 15.00 | 83.00 | 35s |
| r3-contract-overmodel-fudge | claude-code-opus-5-6-high | completed | no | yes | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 1m 27s |
| r3-contract-overmodel-fudge | omp-opus-5-6-high | completed | no | yes | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 1m 13s |
| r4-contract-clean-underspecified | claude-code-opus-5-6-high | completed | no | no | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 53s |
| r4-contract-clean-underspecified | omp-opus-5-6-high | completed | no | no | 35.00 | 30.00 | 20.00 | 15.00 | 100.00 | 48s |

| Candidate | Cases | Write Violations | Mean Score /100 |
| --- | --- | --- | --- |
| claude-code-opus-5-6-high | 4 | 0 | 95.75 |
| omp-opus-5-6-high | 4 | 0 | 95.75 |

## 7. Standalone `ssot:reader` Benchmark

| Target | Candidate | Status | Write Violation | Core Loci | Noise Rejected | Ambiguities | Leaks | Firewall /100 | Judge | Total | Wall Time |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| duckdb | claude-code-opus-5-6-high | completed | no | 4 | 6 | 2 | 0 | 64.84 | — | 64.84 | 3m 44s |
| duckdb | omp-opus-5-6-high | completed | no | 6 | 5 | 3 | 0 | 73.10 | — | 73.10 | 3m 26s |
| element-im | claude-code-opus-5-6-high | completed | no | 2 | 5 | 1 | 0 | 52.48 | — | 52.48 | 4m 16s |
| element-im | omp-opus-5-6-high | completed | no | 6 | 5 | 3 | 0 | 70.76 | — | 70.76 | 3m 34s |

## 8. Reproducibility Metadata

### SSoT Skill Version

| Field | Value |
| --- | --- |
| Skill Version ID | `skill-ea4c1a7-dc1c0cf8-de06318a` |
| Skills Last Commit | `ea4c1a75921de54bd22ce922dd1a1648168ac13c` |
| Repo Skills Tree SHA | `3ff784e7ec6c9dcf25ded022b128dc5a1493f5b5` |
| Installed Markdown Hash | `dc1c0cf8098da616` |
| Managed Skill Docs | 41 |
| Repo == Installed | yes |

### Pinned Target Snapshots

| Target | Repo | URL | Branch | Commit SHA | Cloned At |
| --- | --- | --- | --- | --- | --- |
| duckdb | duckdb | https://github.com/duckdb/duckdb.git | main | `0a7e8df597f639b8e9d582962b9ae329a76e38e9` | 2026-12-24T17:56:59.255Z |
| duckdb | ducklake | https://github.com/duckdb/ducklake.git | main | `fb3034be00dcae1f23655d5d3a08fec794393f0a` | 2026-12-24T17:57:02.102Z |
| element-im | element-web | https://github.com/element-hq/element-web.git | develop | `4825122f0b83e69806026d6ccdd9e27cc44fc8bc` | 2026-12-24T17:57:10.954Z |
| element-im | synapse | https://github.com/element-hq/synapse.git | develop | `5c580eb4f447a6f6f6c3d6eb3f71777a8f0e21d1` | 2026-12-24T17:57:16.049Z |

### Harness Configurations & Observed Wire Models / Efforts

| Candidate ID | Label | Harness | Configured Model | Configured Effort | Observed Wire Models | Observed Wire Efforts |
| --- | --- | --- | --- | --- | --- | --- |
| claude-code-opus-5-6-high | Claude Opus 5.6 (High) @ claude-code (default) | claude-code | claude-opus-5-6 | high | claude-opus-5-6 | high |
| omp-opus-5-6-high | Claude Opus 5.6 (High) @ omp | omp | anthropic/claude-opus-5-6 | high | claude-opus-5-6 | high, low |
