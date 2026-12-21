---
name: ssot
description: SSoT 核心操作手册（必读）：三层单向建模、入口路由、需求归属、编排放行、切片交付、命令速查、诊断处置与隔离子代理派发规范。任何 SSoT 任务先读本手册。
---

# SSoT 核心操作手册

## SSOT-0 安全红线与工作边界

> [!WARNING]
> 1. **读写隔离**：主会话、写作与评审只读设计目录、用户原文批注、本 skill 树、`ssot:reader` 与 `ssot:hotspot` 报告；禁读业务代码、测试、配置、旧文档、git diff 或 issue 堆栈（代码/旧文档归 `ssot:reader`，热点/issue 归 `ssot:hotspot`）。
> 2. **子代理边界**：子代理严禁启动 `ssot serve`。
> 3. **无过程状态**：不保存“已确认/已评审/已判断”记录；画板评论不进设计目录。
> 4. **git 保护**：设计须在 git 工作树内，每改即 `git commit`；否则 `ssot` 拒跑，获用户授权后方可 `git init`。

## SSOT-1 入口路由、三层模型与核心原则

先读本手册再按表读配套 skill。载体（`ssot-c4`/`ssot-vdm`/`ssot-quint`）只定规则；判断/操作 skill 以六项接口（`输入`/`可读`/`可改`/`可运行`/`输出`/`上抛`）组合，本 skill 树恒可读。

| 场景 | Skill / 命令 | `scope` | 必读配套 |
|---|---|---|---|
| 结构/部署 | `ssot-write-level`/`ssot-write-deploy` | 视图(`index`)/部署视图(查`index`) | `ssot`+`ssot-c4` |
| 理论/契约 | `ssot-write-theory`/`ssot-write-contract` | 理论模块/fqn(`gen.fresh` 用 `global`) | `ssot`+`ssot-vdm` |
| 行为接线 | `ssot-write-behavior` | 行为模块 | `ssot`+`ssot-quint`+`ssot-vdm` |
| 评审各层 | `ssot-verify-structure`/`ssot-verify-theory`/`ssot-verify-contract`/`ssot-verify-behavior` | 视图/模块/fqn | `ssot`+对应载体(行为加`ssot-vdm`) |
| 需求/判断 | `ssot-requirement`/`ssot-judge` | `REQ-<编号>`/位置或担心(`ssot:hotspot` 伴读 `ssot`+`ssot-judge`) | `ssot`(需求加`ssot-judge`) |
| 迭代/迁移 | `ssot-iterate`/`ssot-migrate` | 变更路径/仓库根 | `ssot`+`ssot-c4` |
| 产物对齐 | `ssot-align` | `<design>` | `ssot`+三载体 |
| 影响/前沿 | `ssot changes --base`/`ssot status` | 见 `CLI-2`(无前沿≠需求已兑现) | `ssot`+`CLI-2` |

```text
LikeC4 (structure/*.c4) ─gen▶ .gen/structure.json（#contract 叶子 1:1 contract/<fqn>.vdmsl）
VDM 理论 (theory/<M>.vdmsl，无 state/operations) ─无环 import▶ VDM 契约 (contract/<fqn>.vdmsl)
  ─gen▶ .gen/contract.qnt（只读）─import▶ Quint 行为 (behavior/<M>.qnt) ─回放▶ 原样 VDM
```

- **单向与核心**：下游缺回上游改，上游不迁就下游（LikeC4 不为 import 画线或造理论元素；VDM 不迁就 Quint，`VDM-4`）。未接 Quint 契约不求轨迹；已定显式函数 `gen` 直调，其余走模型表回放对照 VDM（`QNT-3`）。只写连接不变时不改的组成、职责、承诺与次序；实现留代码；架构不引业务；不写过程与论证。
- **默认不可见与深入三问**：元素与连接默认停为框/箭头，不为常规 CRUD 或易排错处展开。C4 上下文/容器不走三问，组件层按需画；深层机制可由用户显式选「机制与代码边界模式」（互斥，`C4-8`）。下探理论/契约/行为按序答三问，任一答不出即停：1) 有何可证伪担心（需求或 `ssot:hotspot`）？2) C4+编译能否定位？能则停。3) 下探后揭露何种非法值、错误模块或接线？
- **存量逆向底线**：高于从 0 准入；代码仅作线索（禁源码转译与模型—代码回验）；锚定主体系统与外挂扩展主从定界（严禁主次倒置），单体主 `container` 须展开粗粒度 `component`（防黑盒坍缩）；按双信号与去具体化五问筛除内部机制及历史折衷，暧昧项附区分场景交用户拍板，准入转移须模型内闭环回放（`RAT-5`）。
- **精度收敛**：只写挡住担心、兑现需求或覆盖热点故障边界的最小区分；热点只述端口调用/返回、崩溃重启与持久化偏差，不带字段、锁、状态码或调用栈。

| 层 | 默认留白（无关处） | 守住边界（担心/需求/热点处） |
|---|---|---|
| 理论模块 | 不建；单持有者身份/枚举留契约 | 跨模块无状态值代数或可证伪 `law_*` 时写最小类型/`inv`/纯函数/`law_*`，取代自报布尔 |
| 契约模块 | 仅签名；`token`、`is not yet specified`、少 `post` | 写所需 `state`/`pre`/`post`/`inv`；共享值代数从 `theory/` import，不收自报布尔 |
| 行为模块 | 不接无关模块；最少状态；数据抽象为身份 | 只接涉及契约及触发交错或热点证实的环境行为节点（崩溃、乱序、重入） |

无问题时 `token`/`is not yet specified` 无害；有问题但未定选型禁写 `token` 或猜值写死，须写解释族（`RAT-1`、`RAT-2`）：

| 状态 | 含义与消除方 | 写法 |
|---|---|---|
| 已定 | 唯一解释、唯一值（已消除） | 显式体、`struct`、唯一后态 `post` |
| 实现者自由 | 唯一解释、多值（构建时选一） | 仅 `pre`/`post` 隐式函数、`token` |
| 环境自由 | 唯一解释、每次调用可不同（永不消除） | 隐式操作与带 `or` `post`；每步 `nondet` |
| 模糊 | 多种候选解释（用户设计时消除） | 解释族（`READ-1`）；未写出标 `尚未形式化` |

## SSOT-2 需求清单与归属行

`<design>/requirements.md` 非载体、全解释共用（写变体报 `reading.name`）；缺此文件跳过核对。

- **条目与归属行**：顶层 `- REQ-<编号>`（`*`/`+` 报 `requirement.format`），不改原文，缩进非列表行为续行。下挂 `- <片段>：<回答方>[、…]`（全角 `：`、顿号 `、`），不写经过；片段为 `全部` 或原文逐字子串「…」。回答方：`结构`/`理论`/`契约`/`接线`/`代码`/`尚未形式化`。
  ```
  - REQ-7 买家取消后须释放已占库存，且结果不可被覆盖。
    - 「须释放已占库存，且结果不可被覆盖」：契约、接线
  ```
- **锚点与一致**：仅在兑现需求的 VDM/Quint 声明首行上紧贴连续注释（`--`/`//`，无空行；整模块贴 `module` 上）逐个写全 `REQ-<编号>`（词边界匹配，不写范围）；禁凑数或贴在无 `inv` 的 `= token` 及无 `pre`/`post` 的 `is not yet specified` 上（`requirement.anchor`）；LikeC4 不写。
- **双向与多解释一致**：归属行与载体编号双向一致（`requirement.answer`），多解释分别核对（答案未选定的片段在每个解释变体里均须有带编号定义）。
- **分工**：`ssot-requirement` 维护片段与 `结构`/`代码`/`尚未形式化`；写作切片同步增删己方载体（替/退 `尚未形式化`）、不改原文片段，缺归属或无匹配交 `ssot-requirement`。评审发现编号或载体错归写作切片，片段错归 `ssot-requirement`。

## SSOT-3 编排协议、放行标准与预览入口

Skill 间不互调，跨切片写明 `{skill, scope, reason}`，主会话五法串联：**顺接**（判断→写→评审；仅结构/部署写后跑 `ssot render` 送审）、**反馈**（按放行表处置，检查通过且无本切片`阻塞`即放行，不求零发现）、**并接**（不相交切片并行）、**上抛**（上层错接回上层写作）、**输入先决**（迭代/需求/判断需 C4 基线，无则先 `ssot-migrate`；契约需叶子 `#contract` 及依赖理论无 error；行为需所接契约与理论无 error）。

- **双向反过度建模**：评审首步按 `SSOT-1` 核查过度建模（命中判 `阻塞` 删或退回 `token`/`is not yet specified`）；严禁脱离需求与既定担心臆造场景或把无关留白判为漏约束/模糊错写。

| 级别 | 判定条件 | 处置 | 阻塞 |
|---|---|---|---|
| `阻塞` | 硬规范违规、过度建模、逻辑/状态/边界缺陷、漏检或本切片 error | 接回写作修正/删减复检（上层则上抛） | 是 |
| `非阻塞` | 表述/可读性建议、轻微改进 | 记入交付摘要，不打回 | 否 |
| `工具缺陷` | 文件无错但结构图画错（不符/遮挡/违图例），或检查器/`ssot eval`/回放结果与规格不符 | 交用户附图 id 或命令输出及设计位置，不改设计迁就工具 | 否 |
| `需用户拍板` | 模糊选型、无来源或冲突来源的注释/定义矛盾、需求澄清 | 交用户决策（附区分场景与方案） | 挂起 |

- **预览与评论**：主会话全程后台跑 `ssot serve`（多解释各起），回复附链接，提图写路由与标题（严禁用 `ssot render` 盲审静态图或散文流水账页替代 `ssot serve`）；缺 `adeck` 见 `SERVE-1`。评论用 `adeck comment list/reply`，仅用户确认后 `resolve`（`SERVE-2`）。
- **讲解与对照**：载体只留 `SERVE-3` 功能性注释与轻量标注，讲解归 `explain/`，交付前必跑 `ssot explain check --json` → `write` → `prune` → `ssot serve`（严禁绕过 `ssot explain`，`SERVE-4`）；提交后以起点 `--base` 跑 `ssot explain patch` 供用户对照（`SERVE-6`）。

## SSOT-4 切片检查与交付标准程序

视图集 V（评审用同一 V；顶层父视图 `index`），由 `.gen/structure*.json`（元素的 `parent`、`contract` 与视图的 `of`）与 import 求出，属理论/契约/行为切片与评审「可读」：

| 切片 | 视图集 V |
|---|---|
| `ssot-write-level`/`ssot-write-deploy` | 本层视图（按 `scope`）/ `index`（越界全列部署改动） |
| `ssot-write-theory`(T)/`ssot-write-contract`(E) | 直接/传递 import T 的契约父视图（可空）/ E 父视图 |
| `ssot-write-behavior`(Q) | Q 所接契约（未建取 `reason`）元素父视图（可空） |

- [ ] **记起点**：`git rev-parse HEAD` 记起始提交。
- [ ] **生成与检查**：`ssot gen` 后对 V 跑 `ssot check --scope <V>`（V 空全量）；修本切片 error，其余交出（退 `1` 不阻交付）；info 交评审；退 `3` 如实报。
- [ ] **结构渲染自查**：仅 `ssot-write-level`/`ssot-write-deploy` 跑 `ssot render` 查 C4 图；下层不跑。
- [ ] **越界核对**：`ssot check --scope <V> --base <起点>`（V 空用 `--scope index`，只列越界不代全量）；留「可改」与 `.gen/`，撤本切片越界编辑（结构/部署再 `ssot render`）交付。

多解释模式 `check`/`status` 全跑，`render`/`serve`/`eval`/`gherkin`/`explain` 必传 `--reading <解释名>`；「可改」含全部变体（`READ-1`..`READ-5`）。

## SSOT-5 命令速查与调用约束

用法、选项、参数校验、退出码、临时目录与信号以 `ssot --help` 与 `ssot <命令> --help` 为准；编排处置与 58 诊断见 `CLI-1`..`CLI-5`。

| 命令 | 作用 |
|---|---|
| `ssot setup` | 装工具链入 PATH（`SETUP-1`..`SETUP-3`） |
| `ssot gen` | 生成 `.gen/structure*.json` 与 `.gen/contract*.qnt` |
| `ssot check` | 查需求/编译/新鲜度/模拟/回放/PO/`spec.loose`；`--scope`/`--base` 切片越界 |
| `ssot render` | 仅编译 LikeC4 并导全部 C4 视图 PNG，列 `<路径>\t<id>` |
| `ssot serve` | 交互页、评论钩子与热更新（`SERVE-1`、`SERVE-2`） |
| `ssot gherkin` | 从规格与 `explain/` 派生 Gherkin |
| `ssot explain` | 讲解核查/写入/清理、对照补丁 |
| `ssot eval` | 原样 VDM 求值（违反实例、显式函数边界值、`law_*`） |
| `ssot status` | 全量检查按优先级报 `{skill, scope, reason}`（缺模块仅 `#contract` 叶子）或“没有前沿” |
| `ssot changes --base` | 对比 `<rev>` 定类改动并列受影响下游（`CLI-4`） |
| `ssot hotspots` | 统计 git 高频文件与协同对，反推 commit 与 issue/PR |

- [ ] **设截止时间**：`check`/`status`/`render` 可能运行数分钟，必须设超时运行，不加 `--verbosity 1`。
- [ ] **退 `3` 不是拒绝**：`check`/`status` 退 `3` 表示验证未在时限内做完，不代表设计被拒绝；如实报告，不当作 error 修。

## SSOT-6 诊断处置与三方职责

- **`error` 必修**：`compile.*`/`requirement.*`/`reading.*`/`struct.*`/`vocab.*`/`gen.*`/`theory.*`/`contract.*`/`spec.{implicit,arity,po-space}`/`behavior.*`/`replay.*` 的 error。
- **专项归属**：`gen.fresh` 只重跑 `ssot gen` 不改源（`.gen/structure*.json`→`ssot-write-level` `index`，`.gen/contract*.qnt`→`ssot-write-contract` `global`），被挡下游重查前无结论；`replay.*` 交 `ssot-write-behavior`（模块名）改接线或上抛。
- **`warning`/`info`**：`warning` 不失败，仅 `resource.deadline` 退出 `3`。`info`（`hint.*`/`replay.outcome`/`gen.function`/`po.unknown`/`spec.loose`）不作待清零错，评审逐条判并写理由：
  - `po.unknown` 属工具未证明也未证伪、非允许多解；关键项用 `ssot eval` 搜反例（找到即发现，找不到写明试过实例与未证）；QuickCheck 局限（递归/大映射域）写明理由即非问题；「未检查」项按所附错误判规格写法或 `工具缺陷`。
  - `spec.loose` 属同输入允许多解的语义未定，所附双见证均满足类型/记录/字段/状态 `inv`。
- **修法先问出处（减法优先）**：无 `REQ-*`、无通过深入三问的可证伪担心或无观察者/消费者项，一律删模块/删定义/取消导出/退 `token` 或 `is not yet specified`；严禁凭模块头自写承诺或下游自造引用自证，不为消诊断捏造。注释矛盾以有来源方为准，交写作 skill 改另一方；双无或冲突交用户拍板。

| 状态 | 检查器 | 评审 | 用户 |
|---|---|---|---|
| 已定 | `law_*` 求值、`replay.model` | 先核过度建模（须有 `REQ-*` 或跨边界可证伪担心支撑，禁凭模块头自证；无出处删或退 `token`）；用 `ssot eval` 核显式函数边界值（期望取需求与说明注释，不从体推；体不求违反实例，`pre` 按 `VDM-6` 求） | 无 |
| 实现者自由 | 非空、全称、模型表、`spec.loose` 双见证 | 无关处留白（`token`、`is not yet specified`、`spec.loose`）即合法终态，禁判漏约束；仅对需求或既定担心明确追问项判是否模糊错写 | 无 |
| 环境自由 | 模拟、覆盖目标、隐式操作 `spec.loose` 双结局 | 判结局与环境节点确有需求或可证伪担心支撑（禁凭空加故障节点），且调用方接住相关结局 | 无 |
| 模糊 | 逐解释自洽、部分解释标注、`requirement.*`（`READ-4`） | 判如实写解释族、仅模糊点不同、区分场景易懂 | 删落选（`READ-5`） |

## SSOT-7 隔离子代理派发规范

`agents/` 含三代理定义；omp 拷贝/清理、`model`/工具映射与其他 harness 见 `HARN-1`..`HARN-3`。派发禁附推理、草稿或期望结论。

| 代理 | 职责与派发输入 |
|---|---|
| `ssot:reviewer` | 盲审原样交回发现与 `info` 判断；输入：verify skill 名、`scope` + 下表材料 |
| `ssot:reader` | 勘探代码/配置/旧文档滤边界事实；输入：`ssot-iterate`/`ssot-migrate`、`scope`、材料与设计路径 + 热点报告 |
| `ssot:hotspot` | 跑 `ssot hotspots` 反推文件→commit→issue；输入：`scope` + 设计目录 |

| 评审类型 | 材料 |
|---|---|
| 结构 | `ssot render` 导出的 C4 图片路径与顺序；**不给**设计目录、诊断、需求或任何说明 |
| 理论、契约、行为 | 设计目录 + 对 V 的 `check` 诊断（V 空全量）；**不给**渲染图 |

结构评审先 `ssot render`，其余评审先对 V `ssot check`；多解释逐解释备料注名并原样交付。git 勘探先 `ssot:hotspot` 再 `ssot:reader` 附热点报告并原样交付。

## SSOT-8 补充程序与参考附录索引

- [glossary.md](references/glossary.md)（`GLOS-1`..`GLOS-4`）：术语、11 类图 ID、`scope`、缩写
- [cli-reference.md](references/cli-reference.md)（`CLI-1`..`CLI-5`）：调用约束、帮助索引、退出码处置、`changes`、58 诊断
- [readings.md](references/readings.md)（`READ-1`..`READ-5`）：解释变体、命令矩阵、跨解释与消解
- [serve-and-explain.md](references/serve-and-explain.md)（`SERVE-1`..`SERVE-6`）：预览、评论、讲解、路由、对照
- [harness-omp.md](references/harness-omp.md)（`HARN-1`..`HARN-3`）：omp 拷贝/清理、模型/工具映射、harness
- [theory-rationale.md](references/theory-rationale.md)（`RAT-1`..`RAT-5`）：四种状态、保结论、范畴直觉、反凑数、存量逆向
- [setup.md](references/setup.md)（`SETUP-1`..`SETUP-3`）：依赖、安装与验收；[sources.md](references/sources.md)：文献出处
