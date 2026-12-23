---
name: ssot
description: "SSoT 核心操作手册（必读）：top-down DAG 三层建模、双向隔离子代理、需求 traceability allocation、编排放行、切片 SOP、CLI 速查与 68 项诊断处置。任何 SSoT 任务先读本手册。"
---

# SSoT 核心操作手册

## SSOT-0 安全红线与双向隔离边界

> [!WARNING]
> 1. **入站隔离（Inbound Firewall）**：主会话、形式写作与评审只读设计目录、用户原文批注、本 skill 树、`ssot:hotspot` 与 `ssot:reader` 报告；严禁直读业务代码、测试、配置、旧文档、git 实现 diff 或 issue 堆栈（代码/旧文档归 `ssot:reader`，热点/issue 归 `ssot:hotspot`）。
> 2. **出站隔离（Outbound Firewall）与 `ssot serve` 独占**：主会话维持纯形式化英文原词上下文，严禁手写 `<design>/explain/**` 或 `<design>/diff/**`；人类呈现层由出站隔离子代理 `ssot:presenter`（按 `ssot-present`）在形式切片通过 `context-isolated review` 并提交后制作。主会话独占后台常驻 `ssot serve`，所有子代理（含 `ssot:presenter`）严禁启停 `ssot serve`。
> 3. **无过程状态**：不保存“已确认/已评审/已判断”记录；画板评论不进设计目录。
> 4. **git 保护**：设计须在 git 工作树内，每改即 `git commit`；否则 `ssot` 拒跑，获用户授权后方可 `git init`。

## SSOT-1 入口路由、三层模型与核心原则

先读本手册再按表读配套 skill。载体（`ssot-c4`/`ssot-vdm`/`ssot-quint`）只定规则；15 张判断、操作与评审工卡以 6 栏接口（`Input`/`Read`/`Write`/`Run`/`Output`/`Escalate`）组合，本 skill 树恒可读。

| 场景 | Skill / 命令 | `target` | 必读配套 |
|---|---|---|---|
| 结构/部署 | `ssot-write-level`/`ssot-write-deploy` | 视图(`index`)/部署视图(查`index`) | `ssot`+`ssot-c4` |
| 理论/契约 | `ssot-write-theory`/`ssot-write-contract` | `theory module`/fqn(`gen.stale` 用 `global`) | `ssot`+`ssot-vdm` |
| 行为建模 | `ssot-write-behavior` | `behavior module` | `ssot`+`ssot-quint`+`ssot-vdm` |
| 评审各层 | `ssot-verify-structure`/`ssot-verify-theory`/`ssot-verify-contract`/`ssot-verify-behavior` | 视图/模块/fqn | `ssot`+对应载体(行为加`ssot-vdm`) |
| 人类呈现 | `ssot-present`（由 `ssot:presenter` 执行） | 模块/`all`/`diff` | `ssot` |
| 需求/判断 | `ssot-requirement`/`ssot-judge` | `REQ-<n>`/位置或 `falsifiable hazard` | `ssot`(需求加`ssot-judge`) |
| 迭代/迁移 | `ssot-iterate`/`ssot-migrate` | 变更路径/仓库根 | `ssot`+`ssot-c4` |
| 产物对齐 | `ssot-align` | `<design>` | `ssot`+三载体 |
| 影响/前沿 | `ssot changes --base`/`ssot status` | 见 `CLI-2`(`frontier: none`≠需求已兑现) | `ssot`+`CLI-2` |

```text
LikeC4 (structure/*.c4) ─gen▶ .gen/structure.json（#contract 叶子 1:1 contract/<fqn>.vdmsl）
VDM theory (theory/<M>.vdmsl，无 state/operations) ─无环 import▶ VDM contract (contract/<fqn>.vdmsl)
  ─gen▶ .gen/contract.qnt（只读）─import▶ Quint behavior (behavior/<M>.qnt) ─replay▶ 原样 VDM
```

- **`top-down DAG` 与单向原则**：下游缺定义须 `escalate` 回上游修改，上游不迁就下游（LikeC4 不为 `import` 画线或造 `theory` 元素；VDM 不迁就 Quint，`VDM-4`）。未接入 Quint 的 `contract module` 不求轨迹；`determined` 显式函数经 `gen` 直调，其余经 `FnGraph_<fn>` 在 replay 中对照 VDM（`QNT-3`）。只写接口不变时恒成立的职责、约束与次序；实现留代码；遵守 `foundation-to-domain acyclic dependency`；不写论证过程。
- **`selective formalization` 与 `formalization admission criteria`**：元素与关系默认停在 C4，不为常规 CRUD 或易排错路径向下 `formalize`。C4 上下文与容器层不走三问，`component` 按需画；深层机制可由用户显式选 `mechanism-boundary mode`（互斥，`C4-8`）。向下建 `theory`/`contract`/`behavior` 须依次通过 3 项 `formalization admission criteria`，任一不满足即停：1) 是否存在具体 `falsifiable hazard`（源于 `REQ-*` 或 `ssot:hotspot`）？2) C4 与常规编译能否定位？能则停。3) 建模后能揭露何种非法值、错误模块或交错缺陷？
- **存量逆向底线**：准入门槛高于从 0 设计；代码仅作线索（禁源码转译与模型—代码一致性回验）；遵守 `SuD scoping`（严禁 `scope inversion`），承载核心支点的单体主 `container` 须展开粗粒度 `component`（防 `unexpanded monolith black-box`）；按 `dual-signal triage` 与 `abstraction & de-biasing checks` 筛除内部机制及历史折衷，`candidate legacy invariant` 附 `minimal distinguishing trace` 交用户拍板，准入行为转移须满足 `closed-world reachability`（`RAT-5`）。
- **精度收敛**：只写挡住 `falsifiable hazard`、兑现需求或覆盖热点故障边界的最小区分；热点只述操作调用/返回、崩溃重启与持久化偏差，不带表字段、锁、状态码或调用栈。

| 层 | `intentional underspecification`（无关处留白） | 守住边界（`falsifiable hazard` / 需求 / 热点处） |
|---|---|---|
| `theory module` | 不建；`single-owner` 身份/枚举留 `contract module` | 跨模块无状态值代数或可证伪 `law_*` 时写最小类型/`inv`/纯函数/`law_*`，取代 `fudge factor` |
| `contract module` | 仅签名；`token`、`is not yet specified`、少 `post` | 写所需 `state`/`pre`/`post`/`inv`；共享值代数从 `theory/` `import`，禁 `caller-asserted boolean predicate` |
| `behavior module` | 不接无关模块；最少 `state variable`；身份抽象为 `str` | 只接涉及契约及触发交错或热点证实的 `participant`（崩溃、乱序、重入） |

无关处 `token`/`is not yet specified` 属 `intentional underspecification`（合法终态）；存在未决 `vagueness` 时严禁压成 `underspecification` 或写死为 `determined`，须写 `precisification family`（`supervaluation`，`RAT-1`、`RAT-2`）：

| `specification determinacy` | 含义与消除方 | 写法 |
|---|---|---|
| `determined` | 单一解释、唯一值（设计期已定） | 显式体、`struct`、唯一确定后态的 `post` |
| `underspecified`（`implementation-defined`） | 单一解释、多解（构建期实现固定选一） | 仅 `pre`/`post` 隐式函数、`token`、`FnGraph_<fn>` |
| `underspecified`（`nondeterministic`） | 单一解释、多解（运行期每步可不同，永不消除） | 隐式操作与带 `or` 的 `post`；每步 `nondet` |
| `vague` | 多种候选 `precisification`（用户设计期 `resolve`） | `@<precisification>` 文件族（`READ-1`）；未写出标 `unformalized` |

## SSOT-2 需求清单与 `traceability allocation`

`<design>/requirements.md` 非载体、全 `precisification` 共用（建 `requirements@*.md` 报 `precisification.name`）；缺此文件跳过需求检查。

- **条目与英文归属语法**：顶层 `- REQ-<n> <text>`（`*`/`+` 报 `requirement.format`），不改原文，缩进非列表行为续行。下挂 `traceability allocation` 行 `- all: <targets>` 或 `- "<verbatim excerpt>": <targets>`（ASCII `:` 与 `,` 分隔），不写过程；`allocation target` 取 `structure`、`theory`、`contract`、`behavior`、`code`、`unformalized`：
  ```text
  - REQ-7 买家取消后须释放已占库存，且结果不可被覆盖。
    - "须释放已占库存，且结果不可被覆盖": contract, behavior
  ```
- **锚点与禁 `vacuous tagging`**：仅在兑现需求的 VDM/Quint 声明首行紧贴连续注释（`--`/`//`，无空行；整模块贴 `module` 上）逐个写全 `REQ-<n>`（词边界匹配，不写范围）；严禁 `vacuous tagging`（将 `REQ-*` 贴在无 `inv` 的 `= token` 或无 `pre`/`post` 的 `is not yet specified` 上，报 `requirement.anchor`）；LikeC4 不写。
- **双向与多 `precisification` 一致**：`traceability allocation` 与载体锚点须双向一致（`requirement.allocation`），多 `precisification` 分别核对（未选定片段在每个 `precisification` 均须有带编号定义）。
- **分工**：`ssot-requirement` 维护摘录与 `structure`/`code`/`unformalized`；写作切片同步增删己方 `allocation target`（移空暂标 `unformalized`）、不改原文与摘录，缺归属或无匹配交 `ssot-requirement`。

## SSOT-3 编排协议、放行 `verdict` 与双向呈现闭环

Skill 间不互调，跨切片写明 `{skill, target, reason}`，主会话以五法编排：**`sequential dispatch`**（判断→写→评审；仅结构/部署写后跑 `ssot render` 送审）、**`review-fix loop`**（按 `verdict` 表处置，检查通过且无本切片 `blocker` 即放行，不求零发现）、**`parallel dispatch`**（不相交切片并行）、**`escalation`**（上游缺陷退回上游写作）、**`precondition gating`**（迭代/需求/判断需 C4 基线，无则先 `ssot-migrate`；契约需叶子 `#contract` 及所依 `theory` 无 error；行为需所接契约与 `theory` 无 error）。

- **`minimal-admission` 与 `anti-overmodeling & anti-scope-creep`**：评审首步按 `SSOT-1` 审查过度建模（命中判 `blocker` 删或退回 `token`/`is not yet specified`）；严禁脱离需求与既定 `falsifiable hazard` 臆造边缘场景或把 `intentional underspecification` 判为漏约束。

| `verdict` | 判定条件 | 处置 | 阻塞 |
|---|---|---|---|
| `blocker` | 硬规范违规、过度建模、逻辑/状态/边界缺陷、漏检或本切片 error | 接回写作修正/删减复检（上游问题则 `escalate`） | 是 |
| `non-blocking` | 命名/可读性建议、轻微改进 | 记入交付摘要，不打回 | 否 |
| `tooling-bug` | 文件无错但结构图画错（不符/`visual occlusion`/违图例），或检查器/`ssot eval`/replay 异常 | 交用户附图 id 或命令输出及设计位置，不改设计迁就工具 | 否 |
| `human-decision` | `vague` 选型、无来源或冲突来源的注释/定义矛盾、`candidate legacy invariant` 拍板 | 交用户决策（附 `minimal distinguishing trace` 与方案） | 挂起 |

- **预览与评论**：主会话独占后台运行 `ssot serve`（多 `precisification` 各起），回复附链接，提图写路由与标题（严禁用 `ssot render` 静态导出图或散文流水账页替代 `ssot serve`）；缺 `adeck` 见 `SERVE-1`。评论用 `adeck comment list/reply`，仅用户确认后 `resolve`（`SERVE-2`）。
- **出站呈现与视觉对照**：形式载体不写外行中文导读（`SERVE-3`）；形式切片通过 `context-isolated review` 并 `git commit` 后，主会话派发 `ssot:presenter`（按 `ssot-present`）完成 `ssot explain check --pending` → `write` → `prune`（守住 `explain.jargon = 0`，严禁绕过 `ssot explain` 或在主会话手写 `explain/`，`SERVE-4`），必要时执行 `ssot diff --base <rev> --plan` 生成 `visual semantic diff`（`SERVE-6`），再由主会话 `ssot serve` 自动热更新呈现。

## SSOT-4 切片检查与交付标准程序

视图集 V（评审用同一 V；顶层父视图 `index`），由 `.gen/structure*.json`（元素的 `parent`、`contract` 与视图的 `of`）与 `import` 求出，属理论/契约/行为切片与评审 `Read`：

| 切片 | 视图集 V |
|---|---|
| `ssot-write-level`/`ssot-write-deploy` | 本层视图（按 `target`）/ `index`（`--guard-base` 全列部署改动） |
| `ssot-write-theory`(T)/`ssot-write-contract`(E) | 直接/传递 `import` T 的契约父视图（可空）/ E 父视图 |
| `ssot-write-behavior`(Q) | Q 所接契约（未建取 `reason`）元素父视图（可空） |

- [ ] **记起点**：`git rev-parse HEAD` 记起始提交。
- [ ] **生成与检查**：`ssot gen` 后对 V 跑 `ssot check --view <V>`（V 空全量）；修本切片 error，其余交出（退 `1` 不阻交付）；`info` 交评审；退 `3` 如实报。
- [ ] **结构渲染自查**：仅 `ssot-write-level`/`ssot-write-deploy` 跑 `ssot render` 查 C4 图；下层不跑。
- [ ] **`write-scope guard` 核对**：`ssot check --view <V> --guard-base <起点>`（V 空用 `--view index`，只列越界不代全量）；留 `Write` 与 `.gen/`，撤本切片越界编辑（结构/部署再 `ssot render`）交付。

多 `precisification` 模式 `check`/`status` 全跑，`render`/`serve`/`eval`/`gherkin`/`explain`/`diff` 必传 `--precisification <name>`（或 `--prec <name>`）；`Write` 含全部 `@<precisification>` 变体（`READ-1`..`READ-5`）。

## SSOT-5 命令速查与调用约束

用法、选项、参数校验、退出码、临时目录与信号以 `ssot --help` 与 `ssot <cmd> --help` 为准；编排处置与 68 项诊断见 `CLI-1`..`CLI-5`。

| 命令 | 作用 |
|---|---|
| `ssot setup` | 装工具链入 PATH（`SETUP-1`..`SETUP-3`） |
| `ssot gen` | 生成 `.gen/structure*.json` 与 `.gen/contract*.qnt` |
| `ssot check` | 查需求/编译/`gen.stale`/模拟/replay/PO/`spec.loose`；`--view`/`--guard-base` 切片越界 |
| `ssot render` | 仅编译 LikeC4 并导全部 C4 视图 PNG，列 `<路径>\t<id>` |
| `ssot serve` | 人类去专业化工作台、评论钩子与热更新（主会话独占，`SERVE-1`、`SERVE-2`） |
| `ssot gherkin` | 从规格与 `explain/` 派生 Gherkin |
| `ssot explain` | `ssot:presenter` 专用：`check --pending`/`write`/`prune` 同步 `explain/` 并守住 `explain.jargon = 0` |
| `ssot diff` | `ssot:presenter` 专用：`--base <rev> [--plan]` 产出三态 `visual semantic diff` 至 `diff/`（`SERVE-6`） |
| `ssot eval` | 原样 VDM 求值（违反实例、显式函数边界值、`law_*`） |
| `ssot status` | 全量检查按优先级报 `frontier`（`{kind, skill, target, reason}`）或 `frontier: none` |
| `ssot changes --base` | 对比 `<rev>` 输出 11 项英文 `ChangeKind` 并列受影响下游（`CLI-4`） |
| `ssot hotspots` | 统计 git 高频文件与协同对，反推 commit 与 issue/PR |

- [ ] **设截止时间**：`check`/`status`/`render` 可能运行数分钟，必须设超时运行，不加 `--verbosity 1`。
- [ ] **退 `3` 不是拒绝**：`check`/`status` 退 `3` 表示验证未在 `--deadline` 内做完（`resource.deadline`），不代表设计被拒绝；如实报告，不当作 error 修。

## SSOT-6 诊断处置与三方职责

- **`error` 必修**：`compile.*`/`requirement.*`/`precisification.{name,cartesian-product}`/`struct.*`/`gen.*`/`theory.*`/`contract.*`/`vdm.import-cycle`/`po.failed`/`spec.{implicit,arity,illegal-states}`/`behavior.*`/`replay.*` 的 error。
- **专项归属**：`gen.stale` 只重跑 `ssot gen` 不改源（`.gen/structure*.json`→`ssot-write-level` `index`，`.gen/contract*.qnt`→`ssot-write-contract` `global`），被挡下游重查前无结论；`precisification.cartesian-product` 先交用户 `resolve` 再删变体（`READ-1.3`）；`replay.*` 交 `ssot-write-behavior`（模块名）改行为或 `escalate`。
- **`warning`/`info`**：`warning` 不失败，仅 `resource.deadline` 退出 `3`；`behavior.nonlocal-read` 由行为评审逐条判，`po.blocked` 先修所列根因 error，`spec.{illegal-states,split-record}` 按 `VDM-5` 改类型，`precisification.*` 按 `READ-1.3` 修变体文件集合。`info`（`hint.*`/`replay.outcome`/`gen.function`/`po.inconclusive`/`spec.loose`/`spec.loose-incomplete`）不作待清零错，评审逐条判并写理由：
  - `po.inconclusive` 属 `epistemic unknown`（工具未证明亦未证伪，非允许多解），按所附状态判：`exhausted` 为候选输入全部试过（候选优先取满足 `inv` 与 `pre` 的值，不是全部取值）；其中 `vacuous` 为仍无一满足前提，等于没查；`partial` 只试了一部分；`not run` 写明原因。
  - 后三种的关键项用 `ssot eval` 搜反例（找到即发现，找不到写明试过实例与未证）；VDMJ 生成的 `PO` 自身有类型错误属 `tooling-bug`。
  - `spec.loose` 属 `semantic underspecification`（同输入允许多解），所附 `non-uniqueness witness pair` 均满足全部 `inv`。
- **修法先问出处（`minimal-admission`）**：无 `REQ-*`、无通过 `formalization admission criteria` 的 `falsifiable hazard` 或无观察者/消费者项，一律删模块/删定义/取消导出/退回 `token` 或 `is not yet specified`；严禁凭模块头自写承诺或下游自造引用自证，不为消诊断捏造。注释矛盾以有来源方为准，交写作 skill 改另一方；双无或冲突交 `human-decision`。

| `specification determinacy` | 检查器 | 评审 | 用户 |
|---|---|---|---|
| `determined` | `law_*` 求值、`replay.fn-graph` | 先核过度建模（须有 `REQ-*` 或 `falsifiable hazard` 支撑，禁凭模块头自证；无出处删或退 `token`）；用 `ssot eval` 核显式函数边界值（期望取需求与技术 `test oracle`，不从体推；体不求违反实例，`pre` 按 `VDM-6` 求） | 无 |
| `implementation-defined` | 非空、全称、`FnGraph_<fn>`、`spec.loose` `non-uniqueness witness pair` | `intentional underspecification`（`token`、`is not yet specified`、`spec.loose`）即合法终态，禁判漏约束；仅对需求或既定 hazard 追问项判是否把 `vague` 错写为 `underspecified` | 无 |
| `nondeterministic` | 模拟、`reachability witness`、隐式操作 `spec.loose` 多结局 | 判结局与环境 `participant` 确有需求或 `falsifiable hazard` 支撑（禁凭空加故障），且调用方接住相关 `result variant` | 无 |
| `vague` | 逐 `precisification` 自洽、跨 `precisification` 标注、`requirement.*`（`READ-4`） | 判如实写 `precisification family`、仅模糊点不同、区分场景清晰 | 删落选（`READ-5`） |

## SSOT-7 隔离子代理派发规范

`agents/` 含 4 个隔离子代理定义；omp 拷贝/清理、`model`/工具映射与其他 harness 见 `HARN-1`..`HARN-3`。派发严禁附主会话推理、草稿或期望结论。

| 代理 | 职责与派发输入 |
|---|---|
| `ssot:reviewer` | `context-isolated review`，原样交回带 `verdict` 的发现与 `info` 判断；输入：verify skill 名、`target` + 下表材料 |
| `ssot:reader` | 入站防火墙：勘探代码/配置/旧文档滤边界事实；输入：`ssot-iterate`/`ssot-migrate`、`target`、材料与设计路径 + 热点报告 |
| `ssot:hotspot` | 入站防火墙：跑 `ssot hotspots` 反推文件→commit→issue；输入：`target` + 设计目录 |
| `ssot:presenter` | 出站防火墙：按 `ssot-present` 同步 `explain/`（`explain.jargon = 0`）与 `ssot diff`；输入：`<design>`、`target`、语言、可选 `precisification` 与 `--base <rev>` |

| 评审类型 | 材料 |
|---|---|
| 结构（`diagram-only review`） | `ssot render` 导出的 C4 图片路径与顺序；**不给**设计目录、诊断、需求或任何说明 |
| 理论、契约、行为 | 设计目录 + 对 V 的 `check --view <V>` 诊断（V 空全量）；**不给**渲染图 |

结构评审先 `ssot render`，其余评审先对 V `ssot check --view <V>`；多 `precisification` 逐个备料注名并原样交付。git 勘探先 `ssot:hotspot` 再 `ssot:reader` 附热点报告并原样交付。形式切片通过评审并 `git commit` 后再派发 `ssot:presenter` 制作人类呈现层。

## SSOT-8 补充程序与参考附录索引

- [glossary.md](references/glossary.md)（`GLOS-1`..`GLOS-4`）：受控英文原词、11 类页面桥梁表、`target` 值域、缩写
- [cli-reference.md](references/cli-reference.md)（`CLI-1`..`CLI-5`）：调用约束、帮助索引、退出码处置、`changes` 11 类枚举、68 项诊断
- [readings.md](references/readings.md)（`READ-1`..`READ-5`）：`precisification`、`precisification family`、命令矩阵与 `resolve`
- [serve-and-explain.md](references/serve-and-explain.md)（`SERVE-1`..`SERVE-6`）：主会话预览、评论、两层分工、`explain.jargon`、`ssot diff`
- [harness-omp.md](references/harness-omp.md)（`HARN-1`..`HARN-3`）：4 代理 omp 拷贝/清理、模型/工具映射与 harness 适配
- [theory-rationale.md](references/theory-rationale.md)（`RAT-1`..`RAT-5`）：`specification determinacy`、保结论、`Span` 背景、`fudge factor`、存量逆向
- [setup.md](references/setup.md)（`SETUP-1`..`SETUP-3`）：依赖、安装与验收；[sources.md](references/sources.md)：文献出处
