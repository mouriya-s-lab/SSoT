# SSoT 设计理念与形式化依据

本文档集中说明 SSoT 的概念基础、`specification determinacy` 分层、变更精化规律与形式化背景，供需要理解规则由来时查阅；日常写作与评审请直接按主手册与各载体手册操作。延伸文献见 `references/sources.md`。

## RAT-1 `specification determinacy` 与两层模型

SSoT 将设计中被追问的每个问题按 `specification determinacy` 严格划分为 3 类 4 态，并要求载体写法与消除责任一一对应：

| `specification determinacy` | 语义与取值特征 | 由谁消除 | 载体写法 |
|---|---|---|---|
| **`determined`** | 只有一种解释，允许唯一结果 | 设计阶段已消除 | `explicit function`、`struct` 结构、唯一确定调用后状态的 `post` |
| **`underspecified` (`implementation-defined`)** | 单一语义允许多个值，每个实现构建期固定选其一 | 实现者在构建期消除 | 仅写 `pre`/`post` 的 `implicit function`、`token` 类型；行为层 `init` 选定且恒定的 `FnGraph_<fn>` |
| **`underspecified` (`nondeterministic`)** | 单一语义允许多个值，每次调用或每步皆可不同 | 永不消除，调用方须对全部取值成立 | 隐式操作与带 `or` 的 `post`；行为层对端与环境的每步 `nondet` |
| **`vague`** | 存在多种候选语义，各候选允许的值集合不全相同 | 由用户在设计期消除 | 全局命名的 `precisification family`（READ-1..READ-5）；尚未落地的需求片段在 `requirements.md` 标为 `unformalized` |

- **两层不可压平**：`vagueness` 是“各候选 `precisification` 允许值集合的集合”，按 `supervaluation` 高于单语义的 `underspecification`。严禁通过以下三种方式压平 `vagueness`：
  - **取并集**：把“由用户拍板”偷换为“由实现者任选”（`implementation-defined`）。
  - **取交集**：不同候选方案的公共部分可能为空，导致规格不可满足。
  - **做成运行时开关**：等于强迫系统把每种候选方案全部实现。
- **为何必须立为 `precisification family`**：上述三种压平都丢失了决策归属。因此 `vagueness` 不能写成 `token`，也不能擅自写死为 `determined`，必须以 `@<precisification>` 文件并列保存。
- **依赖传播**：依赖某 `vague` 决策的下游承诺自身对该问题同样 `vague`；`underspecification` 则以“对全部允许值成立”的形式向下传播。在全部 `precisification` 下成立的结论，在用户 `resolve` 后依然有效。

## RAT-2 规格演进规律与 `selective formalization`

规格随认知推进发生三类变化，各自保住不同范围的既有结论（由 `ssot changes` 自动定类为 10 类 11 枚举，见 CLI-4）：

| 演进方向 | 含义 | 触发角色 | 保住哪些结论 | 重查要求 |
|---|---|---|---|---|
| **`refinement`** | 缩小单一语义允许的值集合 | 设计者或实现者 | 对全部允许值成立的结论 | 需重查 `spec.loose` 的 `non-uniqueness witness pair` |
| **`precisification-resolved`** | 删掉落选的 `precisification` 分支 | 用户 | 在全部 `precisification` 下成立的结论 | 无需重查 |
| **`weakening` / `precisification-added`** | 承诺弱化（`pre` 变严或 `post`/`inv` 变松）或新增开放分支 | 新需求 | 不保住下游结论 | 需重查 `affected` 列出的全部下游结论 |

- **`selective formalization` 与 `intentional underspecification`**：SSoT 不证明设计完美无缺，也不是必须填满的模板。当业务边界仍在变动、既无具体 `falsifiable hazard` 又无修复热点时，规格本身可能错误；无关位置默认停在 C4，非关注细节保持 `token` 或 `is not yet specified`。
- **只呈现当前状态**：形式载体只呈现当前 `precisification family` 与当前承诺，不保留历史决策日志或被否决方案。

## RAT-3 `top-down DAG` 单向可验证与范畴直觉

SSoT 由三层载体组成 `top-down DAG`（`structure → theory → contract → behavior`）：下层只在写下时才存在，存在时只对照上层检查；上游清晰时往下填充局部才可靠。

1. **结构层（LikeC4）**：回答系统由什么组成、谁调用谁、部署在哪里以及信任边界在哪里。
2. **理论与契约层（VDM-SL）**：承担两种严格分离的模块角色：
   - **`theory module`（`design/theory/<M>.vdmsl`，`Span(Set)`）**：位于引入状态反馈之前的基础范畴，承载跨模块共用的无状态值代数、`type invariant`、`explicit function` 与可证伪 `law_*`；零 `state` 与 `operations`，不假装运行期进程，也不在 C4 中捏造假元素。
   - **`contract module`（`design/contract/<fqn>.vdmsl`，`Span(Graph)`）**：与 `#contract` 叶子元素严格 1:1 对应。`exported operation` 与 `exported function` 构成模块接口边界，`module state` 是该模块自持的反馈状态（无状态模块无 `state`），`ext rd`/`ext wr` 声明 `frame condition`，`pre`/`post`/`inv` 构成边界承诺。
3. **行为层（Quint，`String Diagram`）**：围绕单个 `falsifiable hazard` 组织多 `contract` 与 `participant` 的交互与状态流转，经 `orthogonal state decomposition` 区分 `contract state variable`、崩溃清空的局部状态与跨崩溃保留的 `in-flight message channel`。
   - 理论依据来自 Di Lavore 等人的 *Span(Graph): a Canonical Feedback Algebra of Open Transition Systems*（arXiv 2010.10069）——“Theory of Processes + Feedback = Theory of Stateful Processes”。每个开放单元由边界谓词刻画，状态来自反馈组合；系统由开放单元沿共享边界组合，而非预先写死全局状态空间。

## RAT-4 `information hiding` 与防 `fudge factor`

- **`information hiding`**：只把“接口与边界承诺不变时依然成立的事实”写进设计；纯内部实现细节、临时数据结构与不改变外部承诺的重构留在代码里，不进入规格。
- **`foundation-to-domain acyclic dependency`**：稳定基础模块不得反向依赖易变 `#business` 模块，`theory module` 不得依赖任何 `contract module`，形成无环依赖。
- **防 `fudge factor`**：借鉴 Michael Jackson 关于 `Fudge Factor` 的警示，严禁在操作或函数参数中引入 `caller-asserted boolean predicate`（如 `isValid: bool`、`alreadyPaid: bool`）来绕过真实值约束；合法性必须由真实域数据、`type invariant` 或目标模块自身状态推导得出。

## RAT-5 存量逆向提纯、`abstraction & de-biasing checks` 与闭环验证

从运行中的存量代码库逆向构建形式化规格时，SSoT 的准入与提纯门槛高于从零设计，并严格守住“手写概念规格”边界：

- **手写概念提纯，而非源码转译或代码回验**：存量代码、配置与提交历史仅作定位边界与故障热点的线索，严禁引入源码自动转译、AST 规格提取、动态不变量挖掘或模型—代码 Conformance Checking，以免把历史缺陷、存储布局与并发补丁反向固化为规格。
- **`dual-signal triage` 与外围淘汰**：存量系统改动少不等于无风险。准入筛同时采信两类信号——既靠 `churn-hotspot` 反推反复失步的脆弱边界，也靠三类 `architectural locus` 识别早已稳定但属 `source-of-truth store`、跨模块 `value algebra` 或 `fault/concurrency boundary` 的核心支点；常规 CRUD、适配胶水与外围路径一律停在 C4 或留代码。
- **`SuD scoping` 与防 `unexpanded monolith black-box`**：面对“主体单体 + 可选挂载扩展/外部存储”拓扑，规范重心须锚定 `SuD`，严禁只给外挂 `store` 建契约而把单体主 `container` 留成单框（`scope inversion`）；含核心 `architectural locus` 的单体主 `container` 须展开粗粒度 `component` 视图。
- **在 `bias-free` 之上执行 5 项 `abstraction & de-biasing checks`**：存量代码经多轮演进已丢失意图层级，许多历史折衷、缓存容量、序列化次序本身已外部可观察。凡源自存量代码的候选不变量，必须依次通过 5 项检查筛除伪规范：
  1. **`boundary vocabulary`**：规则涉及的对象、属性与状态是否属于外部边界与领域共享词汇，而非内部数据结构或锁名？
  2. **`observational equivalence`**：撤掉该规则后，是否存在纯外部调用历史能让外部观察到明确的非法结果？
  3. **`nondeterministic relaxation`**：将其放宽为隐式 `pre`/`post`（`implementation-defined`）或每步 `nondet`（`nondeterministic`）后，是否仍守住全部业务红线？能松绑即不得写死确定性算法。
  4. **`requirement provenance`**：能否追到明确需求、`domain assumption` 或故障根因，而非性能优化、临时止血或特定存储限制的副产物？
  5. **`accidental/legacy coupling isolation`**：是否将本应分离的多项契约、迁移兼容或故障兜底硬焊在同一路径上，需要拆回各自边界？
- **`candidate legacy invariant` 审核协议**：源自历史折衷、性能优化或意图不明的候选不变量，严禁由建模者私自写死或静默丢弃。必须输出 `invariant classification sheet`（含溯源判定、`positive/negative witness pair` 与 `minimal distinguishing trace`）交用户拍板，或在设计未决时立为 `precisification family`（RAT-1、READ-1）。
- **`closed-world reachability`**：准入行为层须满足 `zero dead-action closure`（`behavior.dead-action` 拦截 `dead action`），严禁阻断环境制造 `vacuous pass`（`vacuity`）。
- **`environment abstraction`**：裁剪的外围子系统须建模为每步 `nondeterministic environment` 或单调 `message soup`，禁写 `operational clone`；若出现 `environment complexity inversion`，须重划 `misplaced abstraction boundary` 或退回上层。
