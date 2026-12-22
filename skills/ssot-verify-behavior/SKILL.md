---
name: ssot-verify-behavior
description: "SSoT behavior module context-isolated review 任务卡：先审 formalization admission criteria、zero dead-action closure 与 anti-overmodeling，再按自包含清单审源码、回放与诊断，交付 verdict 发现与逐条 info 判断。先读 ssot、ssot-quint 与 ssot-vdm。"
hide: true
---

# ssot-verify-behavior：`context-isolated review` 一个 `behavior module`

> [!WARNING]
> **只读 `context-isolated review` 与 `anti-overmodeling & anti-scope-creep` 红线**：绝不修改任何文件；绝不看任何渲染图；绝不读派发者推理/草稿或会话记录；绝不评切片外模块；绝不替用户在 `precisification` 间拍板；若 `falsifiable hazard` 不成立、单契约已能挡住或仅排练正常顺序流程，须判 `blocker` 做减法走 `deletion path` 或瘦身；严禁脱离 `REQ-*` 与本模块 `falsifiable hazard` 凭空要求追加崩溃/丢包/乱序故障节点、无关动作或删契约 `result variant`，绝不把 `resource.deadline` 当作通过。

`target` 是 `behavior module` 名 `Q`，评审对象为 `behavior/<Q>.qnt` 及其 `@<precisification>.qnt`；契约模块集 `M` 为 `Q` 引用的 `contract module`，视图集 `V` 按 `SSOT-4` 求取（多 `precisification` 按 `READ-4` 逐个评），派发材料见 `SSOT-7`。

| 项 | 内容 |
|---|---|
| Input | `target`（`Q`）；设计目录路径；`ssot check --view <V>` 诊断（`V` 空时为全量 `ssot check <design>` 诊断） |
| Read | `behavior/<Q>.qnt`、各变体及所 import 非生成行为模块；`.gen/contract*.qnt`；`M` 与其依赖理论的导出签名/操作 `pre`/`post`/函数 `pre`/`post` 或显式体；`M` 在 `structure/*.c4` 的描述与关系；附着 `REQ-*` 原文与 `traceability allocation`；诊断 |
| Write | 无 |
| Run | 未给诊断时 `fallback execution` 运行 `ssot check <design> --view <V>`（`V` 空则全量 `ssot check <design>`） |
| Output | 行为评审发现与逐条 `info` 判断，附所据诊断（见 `VBEH-4`） |
| Escalate | 整模块无需 `behavior module`（交 `ssot-judge` / `ssot-write-behavior` 走 `deletion path`），或根源在 `theory`（共享 `value algebra` 或纯函数有误）、`contract`（缺操作/`result variant`、`post` 与 `falsifiable hazard` 不符）与结构（缺关系、职责放错）时，写明对应 skill 与 `target` |

## VBEH-1 评审顺序

- **首步 `minimal-admission` 与反过度建模**：对模块 `// @hazard:` 与整体设计运行 `SSOT-1` `formalization admission criteria`——若 `falsifiable hazard` 泛泛不可证伪、仅排练正常顺序调用、单契约 `pre`/`post`/`inv` 已能挡住而无需跨模块交错或崩溃重启收束，或凭空编造无 `REQ-*` 与真实依据的故障环境，直判 `blocker`（整模块无必要交 `ssot-judge`/`ssot-write-behavior` 走 `deletion path`；局部塞入无关契约、多余步骤、冗余 `environment actor` 或非身份 `payload` 时，交 `ssot-write-behavior` 删减收敛）。
- **核查 `zero dead-action closure` 与防 `environment complexity inversion`**：确认 `step` 全部分支在模拟与 `reachability witness` 轨迹中均被命中、零 `dead action`（核查 `behavior.dead-action`）；确认未建模外围采用 `environment closure` + `environment abstraction`（`nondet`）而非 `operational clone`（`executable toy implementation`）；若发生 `environment complexity inversion`、拖入内部流水线步骤或阻断环境动作制造 `vacuous pass`（`vacuity`），直判 `blocker` 退回重划 `misplaced abstraction boundary`。
- **对照 `falsifiable hazard` 读码**：回答该 `falsifiable hazard` 要求哪些最小跨模块先后与收束、`participant` 各是谁及各自局部知识；对照源码按 `VBEH-2` 核对无包揽多进程的大节点、读写几乎所有状态变量的动作仅限崩溃类环境与停机接管收束、`safety` 守哪条 `observable state` 关系、`val witness*` 覆盖哪些关键交错。
- **多 `precisification` 分组**：有 `@<precisification>.qnt` 时按 `READ-4` 逐个读完源码与诊断，不拼读不同变体；违例须写明在哪个 `precisification` 的哪条性质上出现。

## VBEH-2 行为评审检查单

| 检查项 | 核对要点 |
|---|---|
| 准入与不过度建模 | `falsifiable hazard` 具体可证伪且确需跨模块交错或崩溃收束（单契约挡不住、非正常顺序复述）；`payload` 收敛至最小身份集合，无多余步骤或臆造故障节点；评审严禁脱离 `REQ-*` 与该 `falsifiable hazard` 要求追加无关故障环境或分支 |
| `falsifiable hazard` 与模块对应 | 接入的 `contract module` 恰足以表达 `// @hazard:`；无无关模块；每个 `environment actor` 都是触发该 `falsifiable hazard` 所必需 |
| `environment closure` & `environment abstraction` | 未建模外围须用 `nondet` / 单调 `message soup` 做 `environment abstraction`，严禁写成 `operational clone`；若发生 `environment complexity inversion`、拖入内部流水线步骤或阻断环境制造 `vacuous pass`（`vacuity`），直判 `blocker` 退回重划边界 |
| `zero dead-action closure` | `step` 分发的全部具名动作须在模拟与 witness 轨迹中均被命中、零 `dead action`（核查 `behavior.dead-action`）；未闭环或留死分支凑形态的判 `blocker` |
| 禁状态机进度 | 无阶段枚举、阶段字符串、实体步数计数器，无仅用于区分进度的布尔位或可选字段；无包揽多进程的大节点；`causal step chaining` 仅靠 `causal token` 推进 |
| `observable state` `safety` 与 `reachability witness` | `val safety` 写在 `observable state` 上，不复述动作守卫，不依赖影子变量；每条性质均有 `val witness*` 证明其涉及情形确实可达（防 `vacuity`） |
| `mutation / vacuity check` | 对每条 `safety` 执行 `mutation / vacuity check`：构造一个应被拦截的错误模块或错位调用（如释放后仍接纳预留）；构造不出则性质大概率 `vacuous satisfaction`，记为发现 |
| 不重写契约事实 | `contract state variable` 只用生成类型、用 `initial` 初始化、只在对应 `Call variant` 步改变；无与契约并行的第二份事实 |
| `specification determinacy` 写法对照 | 逐处核对函数结果：`determined` 直调 lowered 定义（无手写副本）；`implementation-defined` 为 `init` 选定且恒定的 `FnGraph_<fn>`（覆盖关注实现）；`nondeterministic` 为每步 `nondet`；多 `precisification` 仅在模糊点不同，不把 `vague` 压成 `FnGraph_<fn>` 或 `nondet` |
| 局部知识、`result variant` 与有界集合 | `participant` 只用局部知识（逐条判定 `behavior.nonlocal-read`）；与本 `falsifiable hazard` 相关的 `result variant` 均有后续处理；集合完整且有界表达 |
| `reachability witness` 与违例定位 | 每个 `val witness*` 确实走到目标情形；违例按诊断给出的反例轨迹定位令 `safety` 失效的那一步 |
| `REQ-*` 与 `traceability allocation` | 按 `SSOT-2` 核对本模块附着 `REQ-*` 与 `requirements.md` 中 `behavior` `allocation target` 双向一致 |

## VBEH-3 回放、闭环、`warning` 与 `info` 诊断判定

- **死动作、回放与需求 `error`**：`behavior.dead-action`、`behavior.spec`、`behavior.witness`、`replay.fn-graph` 等回放 `error`（含义见 `QNT-7`）与 `requirement.*` `error` 原样记入发现判 `blocker`，交对应写作切片修，不在评审中重判；同时人工核查是否存在阻断环境动作制造 `vacuous pass`（`vacuity`）。
- **`behavior.nonlocal-read`（`warning`）**：逐条对照结构关系判定。结构中该 `participant` 与被读契约无直接访问关系，或该值本应经在途消息、返回值到达时，判 `blocker` 交 `ssot-write-behavior`；架构确实允许直读时，写明所据关系，不构成问题。
- **`replay.outcome` 计数为 0**：仅对与本模块 `falsifiable hazard` 直接相关的被调操作核查调用方是否接住各 `result variant`（有处理但未走到属调度不可达，无处理属缺路径）；与本 `falsifiable hazard` 无关的 `result variant` 计数为 0 属 `intentional underspecification`，严禁为凑计数要求增加无关动作、`witness*` 或删契约结局。
- **`resource.deadline`（`warning`，退出码 `3`）与 `info`**：`resource.deadline` 属 `warning`（非 `info`），说明验证未完成，须记 `blocker` 且不得放行；每条 `info` 按 `SSOT-6` 逐条判断是否构成问题并写理由。

## VBEH-4 交付模板

每条发现标明 `verdict`：`blocker`（硬规范违规、过度建模、`environment complexity inversion` 或 `vacuous pass`、`behavior.dead-action` 未闭环、逻辑/状态/边界缺陷、性质空洞/违例、本切片 `error`、`resource.deadline` 未完成）、`non-blocking`（轻微表述建议）、`tooling-bug`（文件无错但检查器或回放结果与规格不符；附命令、输出与位置交用户，不改设计迁就工具）、`human-decision`（多 `precisification` 选型、无来源或冲突来源的注释/声明矛盾）。

路由归属：整模块无需建模或 `falsifiable hazard` 不成立交 `ssot-judge`（或直交 `ssot-write-behavior` 走 `deletion path`）；本模块局部问题（含冗余步骤/`environment actor` 删减）交 `ssot-write-behavior`（本 `target`）；共享理论交对应 `ssot-write-theory`；契约交对应 `ssot-write-contract`；结构交对应 `ssot-write-level`。

- **专项归属**：`gen.stale` 只重跑 `ssot gen`（`.gen/structure*.json` 交 `ssot-write-level` `index`，`.gen/contract*.qnt` 交 `ssot-write-contract` `global`）；`replay.*` 交本模块 `ssot-write-behavior`（`<Q>`）。
- **需求、注释与裁决**：`REQ-*` 锚点或 `allocation target` 错交写作切片，片段划分错交 `ssot-requirement`（`SSOT-2`）；注释矛盾以有来源方为准，双无或各有来源交用户（`SSOT-6`）；`tooling-bug` 与选 `precisification` 交用户。

```markdown
### 发现列表（无发现则写“未发现问题”）
- **[verdict: blocker | non-blocking | tooling-bug | human-decision]** `<检查项>`
  - **位置**：`<behavior/<Q>.qnt:<行>（变体写 behavior/<Q>@<precisification>.qnt:<行>）+ 声明名>`（多 precisification 标 `<name>`）
  - **事实与理由**：<观察到的事实与原因；过度建模写明为何单契约已够、属顺序复述或超出最小边界；tooling-bug 附命令、输出与设计位置>
  - **归属**：`<skill>` / `<target>`（或 `用户`）

### `info` 与 `behavior.nonlocal-read` 逐条判断
- 所据诊断：<派发材料给出的诊断，或 fallback execution 运行 `ssot check --view <V>` 输出（`V` 空时为全量 `ssot check <design>` 输出）>
- `<诊断代码> @ <位置> — 是问题 / 不构成问题 — <理由>`（是问题时同步记入发现列表）

### 零发现核对清单（仅“未发现问题”时填写；多 precisification 按名称分列）
- **过度建模核查结论**：`<说明本模块为何单契约挡不住、确需跨模块交错或崩溃收束，且 payload 与故障节点已最小化>`
- **已核对性质**：`<safety 名称列表>`
- **已核对 `reachability witness`**：`<witness* 名称列表>`
- **已核对函数图**：`<FnGraph_* 名称列表>`
```
