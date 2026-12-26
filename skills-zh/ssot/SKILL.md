---
name: ssot
description: "SSoT 核心操作手册（必读）：双向隔离红线、top-down DAG 三层模型与 formalization 准入、需求 traceability allocation、verdict、切片 SOP 与诊断处置。任何 SSoT 任务先读本手册，主会话再读 orchestration。"
---

# SSoT 核心操作手册

本手册的规则对写作、评审、勘探与呈现全部有效，配套手册不再重复。主会话接着读 [orchestration.md](references/orchestration.md)（路由、派发、预览）；子代理与切片执行者接着读任务指定的载体手册与工卡。

## SSOT-0 安全红线与双向隔离边界

> [!WARNING]
> 1. **入站隔离（Inbound Firewall）**：主会话、形式写作与评审只读设计目录、用户原文批注、本 skill 树、`ssot:hotspot` 与 `ssot:reader` 报告；严禁直读业务代码、测试、配置、旧文档、git 提交历史与实现 diff 或 issue 堆栈（代码/旧文档归 `ssot:reader`，热点/issue 归 `ssot:hotspot`）。
> 2. **出站隔离（Outbound Firewall）**：`<design>/explain/**` 与 `<design>/diff/**` 只由 `ssot:presenter` 经 CLI 写入，其他人严禁手写；形式载体与注释保持精确英文原词，不写面向外行的中文导读。`ssot serve` 由主会话独占，子代理严禁启停。
> 3. **无过程状态**：不保存“已确认/已评审/已判断”记录；画板评论不进设计目录。
> 4. **git 保护**：设计须在 git 工作树内，每改即 `git commit`；否则 `ssot` 拒跑，获用户授权后方可 `git init`。
> 5. **只动本切片**：只写工卡 `Write` 栏列出的文件；工作树中他人未提交的改动一律保留。

## SSOT-1 三层模型与 formalization 准入

```text
LikeC4 (structure/*.c4) ─gen▶ .gen/structure.json（#contract 叶子 1:1 contract/<fqn>.vdmsl）
VDM theory (theory/<M>.vdmsl，无 state/operations) ─无环 import▶ VDM contract (contract/<fqn>.vdmsl)
  ─gen▶ .gen/contract.qnt（只读）─import▶ Quint behavior (behavior/<M>.qnt) ─replay▶ 原样 VDM
```

- **`top-down DAG`**：下游缺定义须 `escalate` 回上游修改，上游不迁就下游（LikeC4 不为 `import` 画线或造 `theory` 元素；VDM 不迁就 Quint）。没有行为模块接入的契约不要求轨迹。只写接口不变时恒成立的职责、约束与次序，实现与常变业务内容留代码，不写论证过程。
- **`foundation-to-domain acyclic dependency`**：VDM `import` 只能沿 `theory ← foundation/store contract ← #business contract` 方向，不得成环；不限制 C4 调用箭头。
- **`formalization admission criteria`**：元素与关系默认停在 C4，不为常规 CRUD 或易排错路径向下 `formalize`；C4 上下文与容器层不走三问，`component` 按需画。建 `theory`/`contract`/`behavior` 须依次通过，任一不满足即停：
  1. 是否存在具体 `falsifiable hazard`（源于 `REQ-*` 或 `ssot:hotspot`）？
  2. C4 与常规编译能否定位？能则停。
  3. 建模后能揭露何种非法值、错误模块或交错缺陷？
- **精度收敛**：只写挡住 `falsifiable hazard`、兑现需求或覆盖热点故障边界的最小区分；热点只述操作调用/返回、崩溃重启与持久化偏差，不带表字段、锁、状态码或调用栈。
- **存量代码只是线索**：禁源码转译与模型—代码一致性回验。顶层锚定主体 `system`，严禁以外挂扩展反代主体（`scope inversion`）；承载核心支点的单体主 `container` 须展开（`C4-1`），不得跳过它只给外围或外挂 `store` 建契约。外部可观察、但疑似源于性能优化、资源折衷、历史兼容或缺少意图背书的硬限制是 `candidate legacy invariant`，未经用户拍板不得写成既定约束，也不得私自丢弃。
- **`dual-signal triage`**：存量位置命中任一信号才值得深入。一是 `churn-hotspot`（反复修补或跨边界协同修复的高频改动）；二是三类 `architectural locus`，近期少改也算：`source-of-truth store`、跨多模块共用的无状态 `value algebra`、`fault/concurrency boundary`（崩溃恢复、跨信任域或并发争用）。改动多但属性能调优、编解码外壳、UI 适配、CRUD、配置或静态模板的是 `feature-churn false positive`。

| 层 | `intentional underspecification`（无关处留白，合法终态） | 守住边界（`falsifiable hazard` / 需求 / 热点处） |
|---|---|---|
| `theory module` | 不建；`single-owner` 身份/枚举留 `contract module` | 跨模块无状态值代数或可证伪 `law_*` 时写最小类型/`inv`/纯函数/`law_*`，取代 `fudge factor` |
| `contract module` | 仅签名；`token`、`is not yet specified`、少 `post` | 写所需 `state`/`pre`/`post`/`inv`；共享值代数从 `theory/` `import`，禁 `caller-asserted boolean predicate` |
| `behavior module` | 不接无关模块；最少 `state variable`；身份抽象为 `str` | 只接涉及契约及触发交错或热点证实的 `participant`（崩溃、乱序、重入） |

每个定义先判 `specification determinacy`，再选写法。`vague` 严禁压成 `underspecified` 或猜成 `determined`：

| `specification determinacy` | 含义与消除方 | 写法 |
|---|---|---|
| `determined` | 单一解释、唯一值（设计期已定） | 显式体、`struct`、唯一确定后态的 `post` |
| `underspecified`（`implementation-defined`） | 单一解释、多解（构建期实现固定选一） | 仅 `pre`/`post` 隐式函数、`token`、`opaque type`、`FnGraph_<fn>` |
| `underspecified`（`nondeterministic`） | 单一解释、多解（运行期每步可不同，永不消除，调用方须对全部取值成立） | 隐式操作与带 `or` 的 `post`；每步 `nondet` |
| `vague` | 多种候选 `precisification`（用户设计期 `resolve`） | `@<precisification>` 文件族（`READ-1`、`READ-2`）；未写出标 `unformalized` |

## SSOT-2 需求清单与 `traceability allocation`

`<design>/requirements.md` 非载体、全 `precisification` 共用（建 `requirements@*.md` 报 `precisification.name`）；缺此文件跳过需求检查。

- **条目与归属语法**：顶层 `- REQ-<n> <text>`（`*`/`+` 报 `requirement.format`），不改原文，缩进非列表行为续行。下挂 `- all: <targets>` 或 `- "<verbatim excerpt>": <targets>`（ASCII `:` 与 `,` 分隔），不写过程；`allocation target` 取 `structure`、`theory`、`contract`、`behavior`、`code`、`unformalized`：
  ```text
  - REQ-7 买家取消后须释放已占库存，且结果不可被覆盖。
    - "须释放已占库存，且结果不可被覆盖": contract, behavior
  ```
- **锚点**：仅在兑现需求的 VDM/Quint 声明首行紧贴连续注释（`--`/`//`，无空行；整模块贴 `module` 上）逐个写全 `REQ-<n>`（词边界匹配，不写范围）；LikeC4 不写。严禁 `vacuous tagging`：贴在无 `inv` 的 `= token` 或无 `pre`/`post` 的 `is not yet specified` 上；改法是去掉锚点，或按需求补写约束。
- **双向一致**：`traceability allocation` 与载体锚点须双向对应；多 `precisification` 分别核对，未选定片段在每个 `precisification` 均须有带编号定义。
- **分工**：写作切片随锚点增删己方 `allocation target`（移空暂标 `unformalized`），不改原文与摘录；摘录划分、`structure`/`code`/`unformalized`、缺归属或无匹配交 `ssot-requirement`。

## SSOT-3 `verdict` 与修法

| `verdict` | 判定条件 | 处置 | 阻塞 |
|---|---|---|---|
| `blocker` | 硬规范违规、过度建模、需求或既定 hazard 下的漏约束、性质空洞、逻辑/状态/边界缺陷、图读不懂或层级与箭头有错、本切片 error | 接回写作修正/删减复检（上游问题则 `escalate`） | 是 |
| `non-blocking` | 命名/可读性建议、轻微改进 | 记入交付摘要，不打回 | 否 |
| `tooling-bug` | 文件无错，但结构图画错（不符/`visual occlusion`/违图例），或检查器、`ssot eval`、replay 的结果与规格不符 | 附图 id 或命令输出及设计位置交用户，不改设计迁就工具 | 否 |
| `human-decision` | `vague` 选型、超限图的拆分（`READ-6`）、无来源或冲突来源的注释/定义矛盾、`candidate legacy invariant`、需用户澄清 | 附 `minimal distinguishing trace` 与方案交用户，不替用户拍板 | 挂起 |

- **`minimal-admission` 先行**：写作自查与评审都先问出处。无 `REQ-*`、无通过准入的 `falsifiable hazard`、无观察者/消费者的定义判 `blocker`：删模块、删定义、取消导出，或退回 `token`/`is not yet specified`。严禁凭模块头自写的承诺或下游自造的引用自证。
- **`anti-overmodeling & anti-scope-creep`**：严禁脱离需求与既定 `falsifiable hazard` 臆造边缘场景或故障，要求展开无关处的 `token`/`is not yet specified`、补画未声明的通用设施，或把 `intentional underspecification` 判为漏约束或模糊；不为消诊断捏造元素、导出、守卫或约束。
- **注释与定义矛盾**：以有来源方为准，交写作 skill 改另一方；双方都无来源或来源冲突判 `human-decision`。

## SSOT-4 切片检查与交付标准程序

视图集 V 由 `.gen/structure*.json`（元素的 `parent`、`contract` 与视图的 `of`）与 `import` 求出，写作与评审用同一 V。父视图指父元素的视图中画出该元素的那张（多张时取 `id` 排序最前的），顶层元素为 `index`：

| 切片 | 视图集 V |
|---|---|
| `ssot-write-level`/`ssot-write-deploy` | 本层视图（按 `target`）/ `index`（`--guard-base` 全列部署改动） |
| `ssot-write-theory`(T)/`ssot-write-contract`(E) | 直接/传递 `import` T 的契约父视图（可空）/ E 父视图 |
| `ssot-write-behavior`(Q) | Q 所接契约（未建取 `reason`）元素父视图（可空） |

写作切片依次执行：

1. **记起点**：`git rev-parse HEAD`。
2. **生成与检查**：`ssot gen <design>` 后对 V 每个视图跑 `ssot check <design> --view <视图>`（V 空跑全量 `ssot check <design>`）。修本切片 error，其余列出交出（退 `1` 不阻交付）；`info` 先按载体手册的诊断判断改掉本切片确有问题的，其余列出交评审。
3. **结构渲染自查**：仅结构与部署切片跑 `ssot render` 看图；理论、契约、行为的写作与评审都不看渲染图或页面截图。
4. **`write-scope guard`**：`ssot check <design> --view <视图> --guard-base <起点>`（V 空用 `--view index`，只列越界，不代替全量检查）。保留工卡 `Write` 栏与 `.gen/` 的改动，只撤回本切片造成的越界编辑，结构/部署撤回后重跑 `ssot render`。
5. **交付**：按下面模板返回，工卡只补充本切片多出的字段。

```markdown
- 切片：`<skill>` / target=`<target>`
- 改动：<文件与要点；含 @<precisification> 与 deletion path>
- 需求：<附着/移除的 REQ-*、allocation target 改动、交 ssot-requirement 的编号>
- 检查：<命令与退出码>；留下的 warning/info：<逐条或无>；移交的 error：<诊断 → skill/target>
- Write-scope guard：<清单逐项写归属：本切片保留 / 已撤越界 / 他人未动>
- 评审材料：<设计目录与 check 诊断；结构切片为 C4 图片路径与顺序，多 precisification 按名称分组>
```

- **`deletion path`**（理论、契约、行为模块经 `ssot-judge` 或评审判定不该存在时）：删除该模块及全部 `@<precisification>` 文件；列出仍引用它的模块，交各自的写作 skill；去掉 `requirements.md` 中对应的 `allocation target`，移空的片段交 `ssot-requirement` 重判；在交付中注明遗留的 `explain/` 覆盖，由 `ssot:presenter` 清理。
- **上游缺陷即停**：撤回本次有问题的改动（与问题无关且已写好的可保留并写明），把观察到的事实 `escalate` 给归属 skill 与 `target`，不在本层变通。
- **多 `precisification`**：`gen` 生成全部且拒收选择参数，`check`/`status` 默认跑全部；`render`/`serve`/`eval`/`gherkin`/`explain`/`diff` 必传 `--precisification <name>`（或 `--prec <name>`）。写作切片的 `Write` 含本模块全部 `@<precisification>` 变体；用户拍板后按 `READ-5` `resolve`。
- **截止时间**：`check`/`status`/`render` 可能运行数分钟，设超时运行，不加 `--verbosity 1`。退 `3`（`resource.deadline`）表示验证未做完，不代表设计被拒绝，也不当 error 修：写作如实报告，评审不得据此放行。

## SSOT-5 诊断处置

诊断原文已写明位置与原因，先读原文；归属 skill 查 `CLI-4`。

- **`error` 必修**，由归属 skill 处理。`gen.stale` 只重跑 `ssot gen`，不改源；被它挡住的下游在重查前没有结论。`replay.*` 先交 `ssot-write-behavior`，证实契约有误再 `escalate`。
- **`warning` 不失败**，仅 `resource.deadline` 退出 `3`：`po.blocked` 先修所列根因 error；`behavior.nonlocal-read` 由行为评审逐条判。
- **`info` 不是待清零的错**，评审逐条判并写理由：
  - `po.inconclusive` 属 `epistemic unknown`（未证明亦未证伪，非允许多解）。`exhausted` 为候选输入全部试过（不是全部取值），其中 `vacuous` 为无一满足前提，等于没查；`partial` 只试了一部分；`not run` 写明原因。后两种未覆盖全部 `variant` 时升为 `warning`。
  - 上述 `vacuous`、`partial`、`not run` 的关键项用 `ssot eval` 搜反例：找到即发现，找不到写明试过的实例与未证。VDMJ 生成的 `PO` 自身有类型错误属 `tooling-bug`。
  - `spec.loose` 属 `semantic underspecification`（同输入允许多解），所附 `non-uniqueness witness pair` 均满足全部 `inv`；只对需求或既定 hazard 追问的项判是否把 `vague` 错写成 `underspecified`。
