---
name: ssot
description: SSoT 核心操作手册（必读）：三层单向建模、入口路由、需求归属、编排放行、切片交付、命令速查、诊断处置与隔离子代理派发规范。任何 SSoT 任务先读本手册。
---

# SSoT 核心操作手册

## SSOT-0 安全红线与工作边界

> [!WARNING]
> 1. **读写隔离**：主会话、写作与评审只读设计目录、用户需求原文与批注、本 skill 树、`ssot:reader` 与 `ssot:hotspot` 报告；严禁读业务代码、测试、配置、旧文档、git diff 或 issue 堆栈（代码/旧文档归 `ssot:reader`，热点/commit/issue 归 `ssot:hotspot`）。
> 2. **回环安全**：远程访问 `ssot serve` 经自动 VPN 代理；严禁向 `adeck start` 传非回环 `--host`（会开启 `?key=` 认证）。
> 3. **子代理边界**：子代理严禁启动 `ssot serve`。
> 4. **无过程状态**：不保存“已确认/已评审/已判断”记录；画板评论不进设计目录。

## SSOT-1 入口路由、三层模型与核心原则

任何任务先读本手册再按表读配套 skill。载体 skill（`ssot-c4`/`ssot-vdm`/`ssot-quint`）只定规则不执行；判断/操作 skill 以六项接口（`输入`/`可读`/`可改`/`可运行`/`输出`/`上抛`）组合，本 skill 树恒可读。

| 场景 | Skill / 命令 | `scope` | 必读配套 |
|---|---|---|---|
| 结构/部署 | `ssot-write-level`/`ssot-write-deploy` | 视图(`index`)/部署视图(查`index`) | `ssot`+`ssot-c4` |
| 理论/契约 | `ssot-write-theory`/`ssot-write-contract` | 理论模块/fqn(`gen.fresh` 用 `global`) | `ssot`+`ssot-vdm` |
| 行为接线 | `ssot-write-behavior` | 行为模块 | `ssot`+`ssot-quint`+`ssot-vdm` |
| 评审各层 | `ssot-verify-structure`/`ssot-verify-theory`/`ssot-verify-contract`/`ssot-verify-behavior` | 视图/模块/fqn | `ssot`+对应载体(行为加`ssot-vdm`) |
| 需求/判断 | `ssot-requirement`/`ssot-judge` | `REQ-<编号>`/位置或担心(`ssot:hotspot` 伴读 `ssot`+`ssot-judge`) | `ssot`(需求加`ssot-judge`) |
| 迭代/迁移 | `ssot-iterate`/`ssot-migrate` | 变更路径/仓库根 | `ssot`+`ssot-c4` |
| 影响/前沿 | `ssot changes --base`/`ssot status` | 见 `CLI-2`(无前沿≠需求已兑现) | `ssot`+`CLI-2` |

```text
LikeC4 (structure/*.c4) ─gen▶ .gen/structure.json（#contract 底层元素 1:1 contract/<fqn>.vdmsl）
VDM 理论 (theory/<M>.vdmsl，无 state/operations，不绑 C4) ─无环 import▶ VDM 契约 (contract/<fqn>.vdmsl)
  ─gen▶ .gen/contract.qnt（只读）─import▶ Quint 行为 (behavior/<M>.qnt) ─回放▶ 原样 VDM
```

- **单向与核心**：下游缺回上游改，上游不为下游迁就（LikeC4 不为 import 画线或为理论捏造元素；VDM 不为 Quint 改事实，见 `VDM-4`）。未接 Quint 的契约不要求轨迹；已定显式函数 `gen` 翻译直调，不可翻译与隐式走模型表回放对照 VDM（`QNT-3`）。只写连接不变时不改的组成、职责、承诺与次序；实现留代码（护不变量只写不变量）；架构不引业务；不写过程、废弃方案与论证。
- **默认不可见与深入三问**：元素与连接默认停为框或箭头，不为标准范式、常规 CRUD 或排错简单处展开。C4 上下文/容器不走三问，组件层按需画。下探理论/契约/行为按序答三问，任一答不出停原处：1) 有何具体可证伪担心（需求或 `ssot:hotspot` 文件→commit→issue）？2) C4+编译能否定位？能则不下探。3) 下探后何种非法值、错误模块或接线会被揭露？
- **精度收敛**：只写挡住担心、兑现需求或覆盖热点故障边界的最小区分；热点溯源只述端口调用/返回、崩溃重启与持久化偏差，不带表字段、锁、状态码或调用栈。

| 层 | 默认留白（无关处） | 守住边界（担心/需求/热点处） |
|---|---|---|
| 理论模块 | 不建；单持有者身份/枚举留契约 | 跨模块无状态值代数或可证伪 `law_*` 时写最小类型/`inv`/纯函数/`law_*`，取代自报布尔 |
| 契约模块 | 仅签名；`token`、`is not yet specified`、少 `post` | 写所需 `state`/`pre`/`post`/`inv`；共享值代数从 `theory/` import，不收自报布尔 |
| 行为模块 | 不接无关模块；最少状态；数据抽象为身份 | 只接涉及契约及触发交错或热点证实的环境行为节点（崩溃、乱序、重入） |

无问题时 `token`/`is not yet specified` 无害；有问题但答案未选定时禁写 `token` 或猜值写死，须写解释族（原理见 `RAT-1`、`RAT-2`）：

| 状态 | 含义与消除方 | 写法 |
|---|---|---|
| 已定 | 唯一解释、唯一值（已消除） | 显式体、`struct`、唯一后态 `post` |
| 实现者自由 | 唯一解释、多值（构建时选一） | 仅 `pre`/`post` 隐式函数、`token` |
| 环境自由 | 唯一解释、每次调用可不同（永不消除） | 隐式操作与带 `or` `post`；每步 `nondet` |
| 模糊 | 多种候选解释（用户设计时消除） | 解释族（`READ-1`）；未写出标 `尚未形式化` |

## SSOT-2 需求清单与归属行

`<design>/requirements.md` 非载体、全解释共用、无变体（写变体报 `reading.name`）；无此文件跳过核对。

- **条目与归属行**：顶层 `- REQ-<编号>`（`*`/`+` 报 `requirement.format`），不改原文，缩进非列表行为续行。下挂 `- <片段>：<回答方>[、…]`（全角 `：`、顿号 `、`），不写理由经过；片段为 `全部` 或原文逐字子串「…」。回答方：`结构`/`理论`/`契约`/`接线`/`代码`/`尚未形式化`。
  ```
  - REQ-7 买家取消后须释放已占库存，且结果不可被覆盖。
    - 「须释放已占库存，且结果不可被覆盖」：契约、接线
  ```
- **锚点与一致**：仅在兑现需求的 VDM/Quint 声明首行上紧贴连续注释（`--`/`//`，无空行；整模块贴 `module` 上）逐个写全 `REQ-<编号>`（`REQ` 前后须为词边界，如 `PREREQ-3` 不算；不写范围）；禁凑数或贴在无 `inv` 的 `= token` 及无 `pre`/`post` 的 `is not yet specified` 上（`requirement.anchor`）；LikeC4 不写。
- **双向与多解释一致**：归属行与载体编号双向一致（`requirement.answer`），多解释分别核对（答案未选定的片段在每个解释变体里均须有带编号定义）。
- **分工**：`ssot-requirement` 维护片段与 `结构`/`代码`/`尚未形式化`；写作切片同切片更新己方载体（替 `尚未形式化`）、失效移出、不改原文与片段，缺归属或无匹配交 `ssot-requirement`。评审发现编号或载体错归写作切片，片段错归 `ssot-requirement`。

## SSOT-3 编排协议、放行标准与预览入口

Skill 间不互调，跨切片写明 `{skill, scope, reason}`，主会话五法串联：**顺接**（判断→写→渲染→评审）、**反馈**（按放行表处置，检查通过且无本切片`阻塞`即放行，不求零发现）、**并接**（不相交切片并行）、**上抛**（上层错接回上层写作）、**输入先决**（勘探/需求/判断需 C4 基线；契约需无子元素 `#contract` 及依赖理论无 error；行为需所接契约及依赖理论无 error）。

| 级别 | 判定条件 | 处置 | 阻塞 |
|---|---|---|---|
| `阻塞` | 硬规范违规、逻辑/状态/边界缺陷、漏检或本切片 error | 接回写作修正复检（上层则上抛） | 是 |
| `非阻塞` | 表述/可读性建议、轻微改进 | 记入交付摘要，不打回 | 否 |
| `工具缺陷` | 文件无错但图画错（不符、框/带子/文字遮挡、违背副标题/图例） | 交用户附图 id/文件名与图/设计位置，不改设计迁就图 | 否 |
| `需用户拍板` | 模糊选型、无来源或冲突来源的注释/定义矛盾、需求澄清 | 交用户决策（附区分场景与方案） | 挂起 |

- **预览与评论**：主会话全程后台跑 `ssot serve`（多解释各起），回复附页面与 VPN 链接，提图写路由与标题；缺 `adeck` 装自 <https://artideck.dev>（`SERVE-1`）。评论用 `adeck comment list/reply`，仅用户确认后 `resolve`（`SERVE-2`）。
- **讲解分离**：载体不夹写面向读者的长篇讲解，仅保留 `SERVE-3` 功能性注释（`REQ-*`、`participant_` 泳道名、`safety`/`witness*`、`state` 说明）及轻量标注/说明注释；读者讲解归 `explain/`，呈现前 `ssot explain check --json` → `write` → `prune` → `ssot serve`（`SERVE-3`、`SERVE-4`）。

## SSOT-4 切片检查与交付标准程序

视图集 V（评审用同一 V；顶层父视图 `index`），由 `.gen/structure*.json`（元素的 `parent`、`contract` 与视图的 `of`）与 import 求出，属理论/契约/行为切片与评审「可读」：

| 切片 | 视图集 V |
|---|---|
| `ssot-write-level`/`ssot-write-deploy` | 本层视图（按 `scope`）/ `index`（越界全列部署改动） |
| `ssot-write-theory`(T)/`ssot-write-contract`(E) | 直接/传递 import T 的契约父视图（可空）/ E 父视图 |
| `ssot-write-behavior`(Q) | Q 所接契约（未建取 `reason`）元素父视图（可空） |

1. **记起点**：`git rev-parse HEAD` 记起始提交。
2. **生成与检查**：`ssot gen` 后对 V 每视图 `ssot check --scope <V>`（V 空全量）。修本切片 error；下游/别切片 error 交出不改（退出 `1` 不阻交付）；info 交评审；退出 `3` 如实报。
3. **渲染自查**：`ssot render` 自查本切片图，看不懂先改。别切片 error 跳过下游退出 `1` 时本切片照常交付。
4. **越界核对**：对 V 每视图 `ssot check --scope <V> --base <起点>`（V 空用 `--scope index --base <起点>`，仅列越界，不代替第 2 步全量检查）。保留「可改」与 `.gen/`；仅撤本切片越界编辑，不动他人改动；写归属后再 `ssot render` 交付。

多解释模式 `check`/`status` 全跑，`render`/`serve`/`eval`/`gherkin`/`explain` 必传 `--reading <解释名>`；「可改」含全部变体（`READ-1`..`READ-5`）。

## SSOT-5 命令速查与退出码

`ssot` 由 `ssot setup` 装入 PATH（`skills/ssot/scripts/ssot.ts`）。`check`/`status`/`render` 设超时且不加 `--verbosity 1`。详规与 53 诊断见 `CLI-1`..`CLI-5`。

| 命令 | 作用 |
|---|---|
| `ssot setup` | 装工具链入 PATH（`SETUP-1`..`SETUP-3`） |
| `ssot gen` | 生成 `.gen/structure*.json` 与 `.gen/contract*.qnt` |
| `ssot check` | 查需求/编译/新鲜度/模拟/回放/PO/`spec.loose`；`--scope`/`--base` 切片越界 |
| `ssot render` | 导 PNG 列 `<路径>\t<id>`；单层失败跳过下游退出 `1` |
| `ssot serve` | 回环交互页、VPN 代理、评论钩子与热更新（`SERVE-1`） |
| `ssot gherkin` | 从规格与 `explain/` 派生 Gherkin |
| `ssot explain check\|write\|prune` | 讲解核查（`explain check`）、写入（`explain write`）、清理（`explain prune`） |
| `ssot eval` | 原样 VDM 求值（违反实例、显式函数边界值、`law_*`） |
| `ssot status` | 全量检查按优先级报 `{skill, scope, reason}` 或“没有前沿” |
| `ssot changes --base` | 对比 `<rev>` 定类改动并列受影响下游（`CLI-4`） |
| `ssot hotspots` | 统计 git 高频文件与协同对，反推 commit 与 issue/PR |

退出码：`check`（`0` 过/`1` error/`2` 用法或视图错/`3` 超时）；`status`（`0` 前沿或无/`2` 用法错/`3` 未做完）；`render`（`0` 全导/`1` 跳过/`2` 用法错）；`eval`（`0` 过/`1` 错/`2` 非法或用法错）；`explain check`（`0` 最新/`1` 缺/过期/孤立/`2` 编译或用法错）。

## SSOT-6 诊断处置与三方职责

- **`error` 必修**：`compile.*`/`requirement.*`/`reading.*`/`struct.*`/`vocab.*`/`gen.*`/`theory.*`/`contract.*`/`spec.implicit`/`behavior.*`/`replay.*` 的 error。
- **专项归属**：`gen.fresh` 只重跑 `ssot gen` 不改源（`.gen/structure*.json`→`ssot-write-level` `index`，`.gen/contract*.qnt`→`ssot-write-contract` `global`），被挡下游重查前无结论；`replay.*` 交 `ssot-write-behavior`（模块名）改接线或上抛。
- **`warning`/`info`**：`warning` 不失败，仅 `resource.deadline` 退出 `3`。`info`（`hint.*`/`replay.outcome`/`gen.function`/`po.unknown`/`spec.loose`）不作待清零错，评审逐条判并写理由：
  - `po.unknown` 属工具既未证明也未证伪的认识局限、不说明允许多解；关键 `po.unknown` 用 `ssot eval` 搜反例，找到即为发现，找不到须写明试过实例并说明仍未证明；仅属递归类型、大映射域等 QuickCheck 有界局限时写明理由即非问题。
  - `spec.loose` 属同输入允许多解的语义未定，所附双见证均满足类型/记录/字段/状态 `inv`。
- **修法先问出处**：无来源项删/取消导出/退 `token`，不为消诊断捏造。注释与定义/声明矛盾以有来源方为准，交拥有该文件的写作 skill 改另一方；双无或各有来源交用户拍板。

| 状态 | 检查器 | 评审 | 用户 |
|---|---|---|---|
| 已定 | `law_*` 求值、`replay.model` | 查需求/担心支撑；核显式函数边界值（先 `examples:<M>`，契约函数无示例，未覆盖用 `ssot eval`；期望值取需求与说明注释（解释变体中说明注释写该解释对模糊点的回答），不从体推；无附着需求、模块头承诺边界或下游依赖支撑时按修法先问出处；体不求违反实例，`pre` 按 `VDM-6` 求） | 无 |
| 实现者自由 | 非空、全称、模型表、`spec.loose` 双见证 | 判自由是否有意给，否则属模糊错写 | 无 |
| 环境自由 | 模拟、覆盖目标、隐式操作 `spec.loose` 双结局 | 判结局确会发生且调用方全处理；判环境行为节点确需 | 无 |
| 模糊 | 逐解释自洽、部分解释标注、`requirement.*`（`READ-4`） | 判如实写解释族、仅模糊点不同、区分场景易懂 | 删落选（`READ-5`） |

## SSOT-7 隔离子代理派发规范

`agents/` 含三代理定义；omp 拷贝/清理、`model`/工具映射与其他 harness 见 `HARN-1`..`HARN-3`。派发禁附推理、草稿或期望结论。

| 代理 | 职责与派发输入 |
|---|---|
| `ssot:reviewer` | 盲审原样交回发现与 `info` 判断；输入：verify skill 名、`scope` + 下表材料 |
| `ssot:reader` | 勘探代码/配置/旧文档滤边界事实；输入：`ssot-iterate`/`ssot-migrate`、`scope`、材料与设计路径 + 热点报告 |
| `ssot:hotspot` | 跑 `ssot hotspots` 反推文件→commit→issue；输入：`scope` + 设计目录 |

| 评审类型 | 必交 `ssot render` 图 ID | 附加材料 |
|---|---|---|
| 结构 | C4 图片路径与顺序 | **不给**设计目录、诊断或需求 |
| 理论 | `layers`、`theory:<M>`、`examples:<M>`、`types:<M>`、`promises:<M>` | 设计目录 + `check` 诊断 |
| 契约 | `layers`、`box:<M>`、`examples:<M>`、`types:<M>`、`promises:<M>`、`access:<M>`（有 `state` 时） | 设计目录 + `check --scope` 诊断 |
| 行为 | `composition:<M>`、`properties:<M>`、`trace:<M>:*` | 设计目录 + `check --scope` 诊断 |

评审先 `ssot render` 与对 V `ssot check`（结构除外），多解释每解释一套图注解释名，原样交付。勘探在 git 内先 `ssot:hotspot` 再 `ssot:reader` 附热点报告，原样交付 `ssot:reader` 报告。

## SSOT-8 补充程序与参考附录索引

- [glossary.md](references/glossary.md)（`GLOS-1`..`GLOS-4`）：术语、19 产物 ID、`scope`、缩写
- [cli-reference.md](references/cli-reference.md)（`CLI-1`..`CLI-5`）：调用、13 命令、退出码、`changes`、53 诊断
- [readings.md](references/readings.md)（`READ-1`..`READ-5`）：解释变体、命令矩阵、跨解释与消解
- [serve-and-explain.md](references/serve-and-explain.md)（`SERVE-1`..`SERVE-5`）：回环/VPN、评论、注释/讲解、路由
- [harness-omp.md](references/harness-omp.md)（`HARN-1`..`HARN-3`）：omp 拷贝/清理、模型/工具映射、harness
- [theory-rationale.md](references/theory-rationale.md)（`RAT-1`..`RAT-4`）：三状态、保结论、范畴直觉、反凑数
- [setup.md](references/setup.md)（`SETUP-1`..`SETUP-3`）：依赖、安装与验收；[sources.md](references/sources.md)：文献出处
