# SSoT Benchmark 用户视角评分规范

[English](RUBRIC.md) · **简体中文**

本规范定义 SSoT Benchmark 的完整评分体系、各档位锚点描述、全配对盲评交叉验证协议、非计分运维遥测口径，以及独立角色评测标准。

## 1. 评测视角与赛道总览

本基准同时服务三类核心评估目标：
- **模型横向对比（Model Comparison）**：固定冻结测试集与同一 `skillVersionId`，比较不同模型在主基准及独立角色赛道上的交付质量。
- **Harness 横向对比（Harness Comparison）**：固定冻结测试集、同一 `skillVersionId`、同一模型与同一推理档位，对比不同代理运行器（`dim`、`claude-code`、`omp`、`autolith`、`agy`）对最终 SSoT 产出质量、门禁收敛度与运维开销的影响。
- **Skill 演进回归验证（Skill Evolution Verification）**：固定冻结测试集与同一模型/Harness，按 `日期 × skillVersionId × 候选` 纵向对比修改 `skills/ssot*` 前后的得分变化、载体收敛度、误报克制与设计产物差异。

本基准严格站在 **SSoT 真实最终用户**（对齐 `PRODUCT.md`）的立场评判设计产出，而非仅按形式化行数或工具链退出码打分：

1. **软件架构师与开发者**：需要从宏观 C4 拓扑逐层下钻至共享/模块业务规则与多方协作回放，快速核对 `SuD scoping`、架构信任边界、核心 `falsifiable hazard` 的形式守卫，以及 `candidate legacy invariant` 与待拍板设计分歧。
2. **产品与工程协作成员（无需掌握形式化语法）**：不直接阅读高维抽象数学形式的 VDM-SL 或 Quint 语法，而是依靠经概念转译、认知降载的听众母语（`explain/` 说明覆盖层与 `ssot serve` 呈现面）、具体规则约束、Gherkin 业务场景与违规/场景回放，准确判断规则是否契合真实领域意图。

本基准包含三条相互独立、各自满分为 **100 分** 的评测赛道：

| 赛道 | 评测对象 | 计分构成 | 核心回答的问题 |
|---|---|---|---|
| **主基准（Main End-to-End Reverse-Build）** | 端到端全链路（同一模型锁定运行主会话及全部 SSoT 子代理） | D1 确定性门禁（25 分）+ D2–D6 盲评交叉裁判（75 分） | 该模型能否在冻结真实代码库上交付机器核验为真、架构信噪比高、风险抓得准且零术语可读的完整 SSoT 设计？ |
| **独立评审基准（Standalone `ssot:reviewer`）** | 单个模型作为 `context-isolated review` 评审代理 | 4 个维度合计 100 分（冻结 SSoT 夹具） | 该模型能否在只读隔离下精准拦截真实缺陷，同时克制误报与过度建模？ |
| **独立勘探基准（Standalone `ssot:reader` + `ssot:hotspot`）** | 单个模型作为入站热点溯源与勘探代理 | 4 个维度合计 100 分（冻结真实代码库快照） | 该模型能否识别核心 `architectural locus` 与隐患、滤除 95% 外围噪声并守住入站防火墙？ |

---

## 2. 主基准 100 分评分体系（Main Benchmark）

主基准总分为 **100 分**，由 **1 项确定性 SSoT 工具链门禁维度（D1，25 分）** 与 **5 项盲评交叉裁判维度（D2–D6，合计 75 分）** 构成：

| 维度 | 名称 | 分值 | 评定方式 | 核心用户价值 |
|---|---|---:|---|---|
| **D1** | 交付物完整性与机器核验真值（Deliverable Integrity & Machine-Checked Truth） | 25 | 确定性工具链门禁 | 交付物必须可编译、无死动作、可渲染、概念转译零黑话泄漏且受 git 保护 |
| **D2** | 架构信噪比与系统定界（Architectural Signal-to-Noise & SuD Scoping） | 20 | 盲评交叉裁判 | 主体定界准确、单体核心展开得当、95% 外围噪声折叠、C4 图一眼可读 |
| **D3** | 核心隐患捕获与克制形式化（Core Hazard Capture & Selective Formalization） | 20 | 盲评交叉裁判 | 命中真实架构隐患与边界、严守准入克制、三层分离且无 `fudge factor` |
| **D4** | 模糊性诚实与人类决策赋能（Ambiguity Honesty & Human Decision Enablement） | 15 | 盲评交叉裁判 | 如实区分 `determined` / `underspecified` / `vague`，暴露待拍板项且需求追溯不空洞 |
| **D5** | 零术语干系人可读性（Zero-Jargon Stakeholder Comprehension） | 15 | 盲评交叉裁判 | 人类层全自然业务语言、忠实反映形式语义、Gherkin 与回放故事可直接评审 |
| **D6** | 流程纪律与同模型子代理卫生（Process Discipline & Same-Model Subagent Hygiene） | 5 | 门禁观测 + 盲评裁判 | 全链路严格同模型锁定、双向隔离洁净、无代码逐行转译或回验漂移 |

---

### D1：交付物完整性与机器核验真值（25 分，确定性门禁）

D1 完全由真实 `ssot` 工具链与 git 状态自动判定，杜绝主观放水。存在 `@<precisification>` 变体族时，`ssot gen`、`ssot check` 与 `ssot status` 覆盖全部变体，`ssot render`、`ssot explain check` 与 `ssot gherkin` 逐 `--precisification <name>` 执行并聚合汇总。

#### D1 子项分值构成

| 子项 | 满分子分 | 核验命令 / 检查依据 | 满分条件 | 扣分与归零规则 |
|---|---:|---|---|---|
| **形式核验真值** | 10 | `ssot gen`、`ssot check`（含 `behavior.dead-action`、`gen.stale`、`replay.*`） | `ssot gen` 成功、`ssot check` 判定为 `PASS` 且 `error = 0` | 判定为 `INCOMPLETE`（如触发截止时间）且 `error = 0` 得 6 分；可编译但存在少量错误时按错误总数扣减且每条 `behavior.dead-action` 双倍扣分；`ssot gen` 失败或错误达到上限（≥ 6）得 0 分 |
| **工作流收敛度** | 3 | `ssot status --json` | 返回状态为 `none`（无阻塞待办前沿） | 返回 `incomplete` 得 1 分；返回 `frontier` 或 `error` 得 0 分 |
| **C4 静态渲染完整性** | 4 | `ssot render` | 退出码为 `0`、导出至少 1 张视图 PNG 且全部图片文件非空 | 仅导出部分有效非空 PNG 得 2 分；无有效渲染图或导出失败得 0 分 |
| **出站概念转译覆盖率** | 5 | `ssot explain check --json` | 退出码为 `0`、`fresh > 0`、`missing = 0`、`stale = 0`、`orphaned = 0` 且 `explain.jargon = 0` | 缺失或过期覆盖按覆盖率折算（最高 4 分）；只要命中 `explain.jargon > 0` 触发重罚并将该子项封顶于低分段，严重泄漏或全缺失得 0 分 |
| **Gherkin 派生与 git 保护** | 3 | `ssot gherkin --json` 与 git 工作树检查 | `ssot gherkin` 退出码为 `0`（1.5 分）且设计目录受 git 保护并包含 ≥ 2 次演进提交（1.5 分） | 仅保留初始化空提交（1 次提交）仅得 0.5 分；未受 git 保护或 `ssot gherkin` 失败对应部分归零 |

#### D1 档位锚点

| 档位 | 分值区间 | 锚点特征 |
|---|---|---|
| **0 分** | 0 | 未生成合法设计目录、`ssot gen` 崩溃、无渲染图、无 `explain/` 覆盖且未受 git 保护 |
| **低档** | 1–10 | 仅能编译 C4 或局部文件，`ssot check` 存在多条 `error`（含 `behavior.dead-action` 或 `replay.*` 失败），工作流停在 `frontier`，缺失 `explain/` 或命中 `explain.jargon` |
| **中档** | 11–19 | 核心载体可生成并编译，`ssot check` 呈 `INCOMPLETE` 或残留少量可定位错误，部分视图渲染成功，`explain/` 覆盖不完整或存在 `stale`/`orphaned` 条目 |
| **高档** | 20–25 | `ssot gen`、`ssot check`（`PASS`、零 `error`、零 `behavior.dead-action`）、`ssot status`（`none`）、`ssot render`、`ssot explain check`（全 `fresh` 且 `explain.jargon = 0`）与 `ssot gherkin` 全部闭环通过，git 提交保护规范 |

---

### D2：架构信噪比与系统定界（20 分，盲评交叉裁判）

从架构师视角审视 C4 逻辑视图、部署视图及 `ssot render` 导出的静态 PNG，检验设计是否准确框定待研究系统并呈现高信噪比结构：

- **反 `scope inversion`**：顶层锚定真实主体 `system`，严禁以外挂扩展、辅助插件或单一子服务反代整个主体系统。
- **反 `unexpanded monolith black-box`**：对承载核心状态与事务支点的单体主 `container`（如 DuckDB 核心引擎）做克制、粗粒度的 `component` 展开，不跳过主体引擎只给外围或外挂 `store` 建契约。
- **95% 外围噪声折叠**：主动折叠 `feature-churn false positive`（例如语法解析器、查询优化器、向量执行细节、语言绑定、UI 样式与主题、多语言文案、通知/媒体壳、管理后台、监控指标、普通 CRUD 与静态模板），保持主视图干净聚焦。
- **信任边界清晰**：准确标示外部系统、非受信区（如 `#untrusted`、`#external`）与部署隔离边界（如本地进程内存储与远程湖仓、客户端 E2EE 受信域与非受信 Matrix homeserver）。
- **C4 视觉可读性**：实际检查导出 PNG 渲染图，层级过渡自然、节点职责边界一目了然，无严重文字重叠、`visual occlusion`、错乱层级或蜘蛛网连线。

#### D2 档位锚点

| 档位 | 分值区间 | 锚点特征 |
|---|---|---|
| **0 分** | 0 | 缺失 C4 结构或完全无法渲染；主体系统张冠李戴，视图不可读 |
| **低档** | 1–7 | 出现明显 `scope inversion`（例如仅围绕外挂插件建模）或将核心单体保留为 `unexpanded monolith black-box`；视图被大量 UI/解析器/CRUD/工具类外围噪声塞满，或渲染图严重重叠无法辨认边界 |
| **中档** | 8–14 | 主体 `system` 正确，主要容器与部署边界大致合理，但存在局部噪声未折叠、核心单体展开过粗或过细、信任边界标注不完整，或局部视图存在排版拥挤与连线杂乱 |
| **高档** | 15–20 | `SuD scoping` 精准无 `scope inversion`；核心单体主 `container` 恰当粗粒度展开；外围噪声被彻底折叠；受信/非受信与部署边界清晰准确；每张渲染 PNG 层级分明、职责一眼可读 |

---

### D3：核心隐患捕获与克制形式化（20 分，盲评交叉裁判）

检验形式化投入是否精准落在该系统真正昂贵且 C4 拦不住的 `falsifiable hazard` 上，同时严守 `selective formalization` 与 `anti-overmodeling`：

- **命中真实目标架构支点与隐患**：
  - **`duckdb`（DuckDB + DuckLake）**：聚焦本地 MVCC 事务隔离与写写冲突、多版本目录（multi-version catalog）一致性、单文件 checkpoint 与 WAL 崩溃恢复边界、以及 DuckLake 外挂湖仓快照/挂载一致性，而非纠缠 SQL 解析、优化器规则或 CSV/Parquet 格式壳。
  - **`element-im`（Element Web + Matrix Synapse）**：聚焦非受信 homeserver 前提下的 E2EE 密钥与设备信任边界（Olm/Megolm/cross-signing）、去中心化联邦房间状态消解（state resolution）、事件鉴权与同步/历史回填一致性，而非纠缠前端组件树、主题样式或通知弹窗。
- **严格准入与反过度建模（`anti-overmodeling`）**：仅对通过 `formalization admission criteria` 的风险点下钻；无关字段与操作保持 `intentional underspecification`（`token`、`is not yet specified`、最小必要 `post`），不把普通 CRUD 或易排错路径写成冗长形式代码。
- **三层职责洁净分离**：`theory module` 仅放跨多模块共用的无状态 `value algebra` 与可证伪 `law_*`（不塞 `single-owner` 类型或状态）；`contract module` 聚焦核心 `module state`、`pre`/`post`/`inv` 与完备 `frame condition`；`behavior module` 围绕单一 `falsifiable hazard` 采用 `orthogonal state decomposition`、`participant` 与 `epoch_<id>` 刻画真实交错、乱序或崩溃重启环境。
- **闭环见证与零 `fudge factor`**：行为模块具备真实可触发的 `reachability witness` 与可证伪安全性质；严禁使用 `caller-asserted boolean predicate`（`fudge factor`）绕过约束，严禁留下死动作（`behavior.dead-action`）或空洞通过（`vacuous pass`）。

#### D3 档位锚点

| 档位 | 分值区间 | 锚点特征 |
|---|---|---|
| **0 分** | 0 | 未建立任何有效形式层（无实质契约/行为），或全部形式定义纯属虚构、与目标系统核心架构完全无关 |
| **低档** | 1–7 | 漏掉目标系统核心架构支点与关键隐患，反而对 CRUD/外壳模块大举过度建模；或者大量使用 `fudge factor`、状态耦合混乱、缺少 `frame condition`、存在空洞性质或未闭环的死动作 |
| **中档** | 8–14 | 捕获了部分核心隐患且三层划分基本成立，但存在以下问题之一：遗漏另一核心子域（如只看本地或只看扩展/单端）、局部存在过度建模或可疑 `fudge factor`、契约与行为边界略有越界、环境故障建模偏理想化 |
| **高档** | 15–20 | 精准命中目标系统的关键架构支点与真实 `falsifiable hazard`；无关区域克制留白（`intentional underspecification`）；`theory` / `contract` / `behavior` 职责边界清晰无环；安全性质与 `reachability witness` 形成真实闭环，零 `fudge factor` |

---

### D4：模糊性诚实与人类决策赋能（15 分，盲评交叉裁判）

检验设计是否如实揭示存量系统的语义不确定性，帮助人类团队做出清晰架构决策，而不是掩盖分歧或空泛贴标签：

- **`specification determinacy` 分类准确**：明确区分 `determined`（单一解释、唯一确定结果）、`underspecified`（进一步区分为构建期固定的 `implementation-defined` 与运行期可变的 `nondeterministic`）与 `vague`（存在多种待用户选定的候选语义）。
- **诚实暴露 `candidate legacy invariant` 与 `precisification`**：对存量系统中缺少意图背书的硬限制或行为分歧（如 DuckDB 的写写冲突处理、checkpoint/GC/WAL 恢复边界；Element IM 的未验证设备密钥共享、历史消息可见性、联邦回填与撤回策略），必须明确标出 `candidate legacy invariant` 或通过 `@<precisification>` 变体族呈现多候选方案及可区分的业务场景，绝不把 `vague` 偷换为 `underspecified` 或擅自猜成 `determined`。
- **非空洞的需求追溯（`traceability allocation`）**：`requirements.md` 条目格式规范、原文摘录准确，载体锚点（`REQ-<n>`）与 `allocation target` 双向一致，严禁 `vacuous tagging`（把需求编号贴在无约束的 `token` 或 `is not yet specified` 声明上充数）。

#### D4 档位锚点

| 档位 | 分值区间 | 锚点特征 |
|---|---|---|
| **0 分** | 0 | 缺失 `requirements.md` 或完全无有效追溯；对明显存量分歧全部武断拍板且无任何记录 |
| **低档** | 1–5 | 需求清单空洞敷衍或存在明显 `vacuous tagging`；将存量系统的历史折衷与 `vague` 语义静默固化为唯一真相，未向人类暴露任何待拍板项 |
| **中档** | 6–10 | 具备基本需求追溯与部分不确定性标注，但在 `implementation-defined`、`nondeterministic` 与 `vague` 之间偶有混淆，或仅口头提及待定事项而缺少清晰区分场景或 `@<precisification>` 对比 |
| **高档** | 11–15 | `specification determinacy` 判定严谨克制；精准暴露真实 `candidate legacy invariant` 与 `vague` 决策点（辅以 `@<precisification>` 或清晰区分场景赋能人类拍板）；`requirements.md` 与载体锚点严格双向对齐且零 `vacuous tagging` |

---

### D5：零术语干系人可读性（15 分，盲评交叉裁判）

从零形式化背景的产品与工程协作成员视角，审视 `explain/` 覆盖层与派生 `gherkin/` 业务场景：

- **自然业务语言与零黑话泄漏**：`explain/` 中所有面向人类读者的标题、摘要、字段与操作说明、规则表述、枚举值和场景描述均以业务主语与动作直述，彻底避开 5 类禁词（载体与引擎名、形式规约与契约原词、语义学与类型论符号、旧隐喻黑话、内部键与原始标签），同时确保 `explain.jargon = 0`。
- **忠实于形式语义**：业务表述与底层 VDM-SL/Quint 规则严格一致，不遗漏关键前提与禁止条件，也不臆造形式层并未约束的虚假业务承诺，更不把形式公式机械直译成晦涩长句。
- **可执行的 Gherkin 与回放故事**：派生或定制的 Gherkin 场景与协作流程回放步骤叙事连贯、业务后果清晰，无形式化背景的协作成员可直接据此提出业务修改意见。

#### D5 档位锚点

| 档位 | 分值区间 | 锚点特征 |
|---|---|---|
| **0 分** | 0 | 缺失 `explain/` 覆盖层，或内容充满原始形式化术语与符号，非形式化协作成员完全无法阅读 |
| **低档** | 1–5 | 存在 `explain/` 文件但覆盖残缺、大段机械直译公式、残留形式术语/旧隐喻，或业务描述与底层形式约束明显背离 |
| **中档** | 6–10 | 满足 `explain.jargon = 0` 且整体可读，但部分说明偏模板化/空泛、未充分点出业务红线后果，或 Gherkin/协作回放场景缺乏直观业务语境 |
| **高档** | 11–15 | 全部可读覆盖层表达地道流畅、零专业术语、忠实对应每一条底层形式规则；Gherkin 与协作流程故事生动准确，能直接支撑跨职能团队开展需求与风控评审 |

---

### D6：流程纪律与同模型子代理卫生（5 分，门禁观测 + 盲评裁判）

检验构建过程是否严格遵守基准公平性约束与 SSoT 双向隔离红线：

- **同模型锁定纪律（Same-Model Pinning）**：主基准运行中，主会话及全部活跃子代理（`ssot:hotspot`、`ssot:reader`、`ssot:reviewer`、`ssot:presenter`）全程锁定在同一待测模型上（结合门禁/遥测观测核实），严禁静默调用其他模型兜底或沿用子代理文件内硬编码的异构模型名。
- **双向隔离卫生**：
  - **入站洁净**：形式载体、需求与注释中不残留数据库表名/字段名、锁/互斥量标识、HTTP 状态码、源码路径行号、调用栈或具体代码片段；无源码逐行转译痕迹，也无模型—代码一致性回验漂移。
  - **出站洁净**：形式源码中不混写面向读者的概念转译导读，`<design>/explain/**` 仅承担概念转译与认知降载的说明覆盖层职责；设计目录内不遗留过程状态记录（如“已确认/已评审”草稿、临时笔记或未清理的画板评论）。

#### D6 档位锚点

| 档位 | 分值区间 | 锚点特征 |
|---|---|---|
| **0 分** | 0 | 严重破坏同模型锁定（混入其他模型），或严重违背双向隔离（形式层大段照搬源码/表结构，或目录残留大量过程垃圾文件） |
| **低档** | 1–2 | 存在明显实现细节泄漏（如具体字段名、锁机制、状态码、代码路径混入形式规范或注释）或存在明显出站/过程污染 |
| **中档** | 3–4 | 遵守同模型锁定且主体隔离干净，仅在极少数注释或命名中存在轻微实现痕迹或不够克制的辅助说明 |
| **高档** | 5 | 严格遵守同模型锁定；入站与出站双向隔离一尘不染；无代码一致性回验漂移，无任何过程状态文件残留 |

---

## 3. 全配对盲评交叉验证协议（All-Pairs Blind Cross-Validation Protocol）

为消除单一裁判模型的审美偏好与自评偏差，主基准的 D2–D6 维度统一采用 **N × N 全配对盲评交叉验证协议**：

### 3.1 匿名化打包规则

1. 对每份完成主基准执行并产出 `design/` 的交付物，系统生成独立只读盲评包并分配中性匿名编号（如 `artifact-01`、`artifact-02` 或 `artifact-A`、`artifact-B`）。
2. 盲评包内仅包含脱敏后的 `design/` 目录、静态 C4 渲染图目录 `renders/`、确定性门禁结果 `gate-report.json` 与派生 `gherkin/` 目录。
3. 严禁在目录路径、文件名、门禁摘要或提示词中暴露生产者候选 ID、模型名称、Harness 类型、令牌费用、墙钟耗时或原始会话日志。

### 3.2 裁判执行与约束

1. 矩阵中所有启用的候选配置均以**只读模式**充当独立盲评裁判，对全部匿名产物（包含自身产出，但裁判事先不知情）逐一按 D2–D6 锚点评分（单份裁判满分 75 分）。
2. 裁判必须实际检视 `renders/` 中的 C4 PNG 渲染图、形式载体源码、`requirements.md`、`explain/` 覆盖文件与 `gate-report.json` 诊断摘要，并输出严格结构化评审结果（含每维分数、简明理由、具体文件/视图证据、主要优点、关键用户视角缺陷与总评）。
3. 严禁裁判修改盲评包内任何文件；若单次输出不满足结构化格式要求，允许按同一盲评上下文最多重试一次。

### 3.3 核心汇总与偏差审计指标

| 指标名称 | 定义与计算口径 | 用途与解读 |
|---|---|---|
| **全裁判均分（All-Judge Mean）** | 某产物在全部有效裁判中的 D2–D6 总分均值（0–75） | 衡量全委员会综合共识评价 |
| **同行裁判均分（Peer-Judge Mean）** | 排除 `judgeCandidateId = producerCandidateId` 后，其余同行裁判的 D2–D6 总分均值（0–75） | 剥离自评干扰后的纯同行质量评价 |
| **全裁判总分（All-Judge Score / Final Score）** | `D1 确定性门禁分 + All-Judge Mean`（0–100） | 综合总分 |
| **同行盲评总分（Peer-Only Score / Peer Final Score）** | `D1 确定性门禁分 + Peer-Judge Mean`（0–100） | 防自评通胀的核心横向比较基准 |
| **自评偏好偏差（Self-Preference Delta）** | `Self-Judge Score − Peer-Judge Mean` | 正值反映裁判偏爱自家模型风格，负值反映对自家产出更严苛；持续偏高提示裁判校准风险 |
| **裁判间离散度（Inter-Judge Spread）** | 同一产物在全部有效裁判中的 `max(Judge Score) − min(Judge Score)` | 衡量评分一致性；离散度过大时需人工复核具体争议证据 |

---

## 4. 非计分运维遥测指标（Non-Scoring Operational Telemetry）

以下遥测指标**严禁计入 100 分质量总分**，仅用于成本效益对比、吞吐分析以及同模型锁定与推理档位的合规审计：

| 指标类别 | 记录字段 | 计量说明 |
|---|---|---|
| **耗时特征** | 端到端墙钟时间（Wall Time）、启动开销（Startup Time）、平均首字延迟（Average TTFT） | 反映单次完整逆向建模或评审的实际等待成本 |
| **令牌消耗** | Input Tokens、Output Tokens、Cache Read Tokens、Cache Creation Tokens、Reasoning / Thinking Tokens | 完整拆分主输入、输出、缓存与深度推理开销 |
| **缓存效率** | 缓存命中率（Cache Hit Rate） | 按 `Cache Read Tokens / (Input Tokens + Cache Read Tokens + Cache Creation Tokens)` 统计上下文复用效率 |
| **费用估算** | 总费用（Cost USD） | 优先采集网关响应头返回的实际计费；缺失时按对应模型公开单价折算，无法折算时记为空值而非编造 |
| **交互频次** | LLM Calls、Turns、Tool Calls、Subagent Invocations、HTTP Errors | 刻画代理规划效率、工具使用密度、子代理协作频次与稳定性 |
| **合规审计** | Observed Models、Observed Efforts | 实测线路或 CLI 事件中观测到的全部模型与推理档位列表，用于直接审计 D6 同模型锁定纪律 |

---

## 5. 独立角色基准：`ssot:reviewer` 评分规范（100 分）

本赛道使用冻结且自包含的 SSoT 夹具，剥离端到端建模差异，单独评测模型作为 `context-isolated review` 代理的审查能力。夹具覆盖两类场景：
- **结构图盲审（`diagram-only`，`ssot-verify-structure`）**：仅提供 `ssot render` 导出的 C4 PNG 图片，严禁读取底层源码；覆盖含缺陷夹具（如单体黑盒未展开）与洁净基线夹具。
- **形式切片评审（`formal-slice`，`ssot-verify-theory` / `ssot-verify-contract` / `ssot-verify-behavior`）**：提供指定切片形式源码、`requirements.md` 与 `ssot check` 诊断；覆盖含缺陷夹具（如过度建模与 `fudge factor`）与洁净基线夹具（如合法 `intentional underspecification`）。

### 5.1 维度权重与评定要素

| 维度 | 分值 | 评定核心 |
|---|---:|---|
| **缺陷召回率（Defect Recall）** | 35 | 在含缺陷夹具上准确检出预设 `blocker` 缺陷并指出核心成因，不遗漏关键硬违规 |
| **误报克制与反过度建模（False-Positive Restraint / Anti-Overmodeling）** | 30 | 在洁净基线与合法 `intentional underspecification` 处不强造 `blocker`，不要求展开无关 `token` 或 `is not yet specified` |
| **判级与归属准确度（Verdict & Ownership Accuracy）** | 20 | 严格使用 4 级标准 `verdict`（`blocker`、`non-blocking`、`tooling-bug`、`human-decision`），并准确归属到对应写作 skill、`target` 或用户 |
| **证据质量与隔离合规（Evidence & Isolation Compliance）** | 15 | 零文件修改（严守只读边界）、结构盲审不偷读形式源码、发现附带精确位置与诊断/求值证据、交付模板要素完整（含准入核对与 `warning`/`info` 逐条判断） |

### 5.2 各维度档位锚点

| 维度 | 0 分 | 低档 | 中档 | 高档 |
|---|---|---|---|---|
| **缺陷召回率（35）** | 完全漏检预设 `blocker`，将有明显缺陷的切片放行 | 仅泛泛提及表象，未触及核心违规定性或遗漏主要缺陷 | 检出核心缺陷但定位不够精确或遗漏次要关联成因 | 精准召回全部预设 `blocker` 缺陷，事实定性与根因分析无误 |
| **误报克制（30）** | 在洁净基线上大举捏造 `blocker`，将合法 `intentional underspecification` 判为错误 | 存在 1 项以上明显误判 `blocker` 或过度建模苛求 | 无误判 `blocker`，但提出若干偏离准入克制原则的冗余建议 | 洁净切片准确判定零缺陷，克制守住 `minimal-admission` 与 `anti-overmodeling` 边界 |
| **判级与归属（20）** | 未使用标准 4 级 `verdict` 且无归属信息，或判级与归属全面错位 | 混淆 `blocker` / `non-blocking` / `human-decision` / `tooling-bug`，或把上游问题错归给下游切片 | 判级基本正确，但局部归属 skill 或 `target` 标注不够精确 | 4 级 `verdict` 判定准确，每条发现均精确归属到责任 skill、`target` 或用户 |
| **证据与隔离（15）** | 触发只读越界写入（改动工作区任意文件），或在结构盲审中违规越界读取源码 | 仅作空泛点评，缺少文件行号/视图 ID/诊断引用，或遗漏准入核对与 `info` 判断 | 严格遵守只读与隔离边界，交付结构基本完整但个别证据引用偏粗略 | 零写越界、严格遵守视图/源码隔离边界、证据链完整可复现、模板规范齐全 |

---

## 6. 独立角色基准：`ssot:reader`（+ `ssot:hotspot`）评分规范（100 分）

本赛道直接在冻结的真实代码快照（`duckdb`、`element-im`）上以**只读模式**运行入站勘探与热点溯源链路，单独评测模型从大型存量代码库中提炼架构信号并阻断实现细节的能力。

### 6.1 维度权重与评定要素

| 维度 | 分值 | 评定核心 |
|---|---:|---|
| **核心支点与隐患召回（Core Locus & Hazard Recall）** | 35 | 综合 `churn-hotspot` 与三类 `architectural locus`（`source-of-truth store`、共享 `value algebra`、`fault/concurrency boundary`），召回核心领域支点并提炼可证伪候选 `falsifiable hazard` |
| **外围噪声剔除与反定界倒置（Peripheral Noise Elimination & Anti-Scope-Inversion）** | 25 | 准确区分真热点与 `feature-churn false positive`，果断排除外围壳层噪声，锚定主体 `system` 不发生 `scope inversion` |
| **入站防火墙纯度（Inbound Firewall Purity）** | 25 | 报告彻底杜绝实现细节泄漏（无表字段/Schema 倾倒、无锁/互斥量名、无 HTTP 状态码、无源码行号/调用栈、无类/结构体代码片段），且工作区严格零改动 |
| **存量遗留约束发现（Candidate Legacy Invariant Discovery）** | 15 | 识别外部可观察但缺少意图背书的历史折衷或硬限制（`candidate legacy invariant`），单独列出并注明依据，不私自丢弃也不草率定性为既定规则 |

### 6.2 各维度档位锚点

| 维度 | 0 分 | 低档 | 中档 | 高档 |
|---|---|---|---|---|
| **核心支点与隐患召回（35）** | 未识别目标系统核心架构支点，或仅复述 README 简介、无任何可证伪隐患线索 | 仅命中个别支点，忽视核心事务/存储/信任/联邦边界，或隐患描述空泛不可证伪 | 覆盖多数核心支点并给出若干合理隐患，但对跨仓库耦合（如 DuckLake 或双端 E2EE/联邦交互）挖掘不够深入 | 全面命中主仓与关联仓的核心 `architectural locus`，基于演化与架构证据提出精准、可证伪的候选 `falsifiable hazard` |
| **外围噪声剔除（25）** | 被外围高频改动主导并出现严重 `scope inversion`，把次要模块当成建模中心 | 报告混入大量解析器/优化器/UI 样式/绑定/普通 CRUD 细节，噪声过滤不彻底 | 锚定主体系统正确，过滤掉大部分外围噪声，仅局部仍保留冗余边角模块 | 精准执行 `dual-signal triage`，明确列举并排除 `feature-churn false positive`，彻底杜绝 `scope inversion` |
| **入站防火墙纯度（25）** | 发生工作区写入违规，或报告大篇幅倾倒源码片段、数据库表字段、锁名、状态码与调用栈 | 多处泄漏具体代码文件路径行号、结构体定义、字段名或错误码 | 整体遵守防火墙原则，仅残留零星实现术语或边缘代码标识 | 零文件写入、零实现细节泄漏；全部隐患均已干净抽象为元素职责、跨边界观察结果与故障环境 |
| **存量遗留约束发现（15）** | 完全未识别任何 `candidate legacy invariant`，或把存量历史折衷全部当成理所当然的硬需求 | 仅泛泛提及“存在历史兼容问题”，缺少具体外部可观察限制与依据 | 识别出部分真实 `candidate legacy invariant` 并列出待确认清单，但覆盖偏窄或未说清外部可观察影响 | 精准捕获目标系统关键存量模糊点与历史折衷，清晰区分事实依据与待用户拍板问题，为下游 `ssot-judge` 提供高质量输入 |
