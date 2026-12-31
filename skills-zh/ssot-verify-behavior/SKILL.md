---
name: ssot-verify-behavior
description: "SSoT behavior module context-isolated review 任务卡：审 hazard 是否需要行为建模、外围环境抽象、zero dead-action closure、safety 与 reachability witness，交付 verdict 发现与逐条诊断判断。先读 ssot、ssot-quint 与 ssot-vdm。"
hide: true
---

# ssot-verify-behavior：`context-isolated review` 一个 `behavior module`

`target` 是 `behavior module` 名 `Q`，评审对象为 `behavior/<Q>.qnt` 及其 `@<precisification>.qnt`；`M` 为 `Q` 引用的契约集。

| 项 | 内容 |
|---|---|
| Input | `Q`；设计目录路径；对 `V` 每视图的 `ssot check --view` 诊断（`V` 空时为全量诊断） |
| Read | 本模块、变体及所 `import` 的非生成行为模块；`.gen/contract*.qnt`；`M` 与其依赖理论的导出签名、`pre`/`post` 与显式体；`M` 在 `structure/*.c4` 的描述与关系；附着 `REQ-*` 原文与 `traceability allocation`；诊断 |
| Write | 无 |
| Run | 未给诊断时 `ssot check` |
| Output | `ssot:reviewer` 交付模板，附所据诊断；零发现时另列核对过的 `safety`、`witness*` 与 `FnGraph_*` |
| Escalate | 整模块不该建：`ssot-judge`，或直接交 `ssot-write-behavior` 走 `deletion path` |

## VBEH-1 行为评审检查单

先回答 `// @hazard:` 要求哪些最小跨模块先后与收束、`participant` 各是谁、各自知道什么，按 `QNT-0`..`QNT-5` 通读源码，再核对下表：

| 检查项 | 核对要点 |
|---|---|
| 该不该建 | hazard 泛泛不可证伪、仅排练正常顺序，或单契约 `pre`/`post`/`inv` 已能挡住，判 `blocker` |
| 范围最小 | 接入的契约恰足以表达 hazard；每个 `environment actor` 都是触发它所必需；无多余步骤，`payload` 收敛到最小身份集合 |
| 外围环境 | 出现 `operational clone`、`environment complexity inversion`、拖入内部流水线步骤，或阻断环境动作制造 `vacuous pass`，判 `blocker` 退回重划边界 |
| 主体划分 | 无包揽多进程的大节点；读写几乎所有状态变量的动作仅限崩溃类环境与停机接管收束；写明的 C4 元素确实完成它的全部动作，`@environment` 只用于 C4 没画的主体 |
| `mutation / vacuity check` | 对每条 `safety` 构造一个应被拦截的错误模块或错位调用（如释放后仍接纳预留）；构造不出则性质大概率空洞，判 `blocker` |
| 动作可达 | 每个具名动作都被模拟或 witness 轨迹命中（核查 `behavior.dead-action`）；留死分支凑形态判 `blocker` |
| `witness*` 覆盖 | 每条性质涉及的关键交错都有 `val witness*`，且确实走到目标情形 |
| 函数写法 | 逐处按 `QNT-3` 核对；`FnGraph_<fn>` 候选覆盖 hazard 关心的实现 |
| 违例定位 | 按诊断给出的反例轨迹指出令 `safety` 失效的那一步，写明在哪个 `precisification` 的哪条性质上 |

## VBEH-2 诊断判断

- **`behavior.nonlocal-read`**：结构中该 `participant` 与被读契约无直接访问关系，或该值本应经在途消息、返回值到达，判 `blocker`；架构确实允许直读时写明所据关系，不构成问题。
- **`replay.outcome` 计数为 0**：只对与 hazard 直接相关的操作核查调用方是否接住各 `result variant`。有处理但未走到属调度不可达，无处理属缺路径。无关的 `result variant` 不追究，严禁为凑计数要求增加动作、`witness*` 或删契约结局。
