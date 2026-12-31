# SSoT 主会话编排手册

只有主会话读本手册：选 skill、派发、预览与收口。切片规则见 `ssot` 与各工卡。

> [!WARNING]
> 派发子代理严禁附主会话的推理、草稿或期望结论。`ssot serve` 只由主会话在后台常驻，严禁用 `ssot render` 导出图或散文页代替它给用户看。

## ORCH-1 任务路由

切片执行者先读 `ssot`，再读表中配套与工卡。工卡以 6 栏接口（`Input`/`Read`/`Write`/`Run`/`Output`/`Escalate`）组合，skill 树恒可读。

| 场景 | Skill / 命令 | `target` | `ssot` 之外的必读配套 |
|---|---|---|---|
| 结构/部署 | `ssot-write-level`/`ssot-write-deploy` | 视图(`index`)/部署视图(查`index`) | `ssot-c4` |
| 理论/契约 | `ssot-write-theory`/`ssot-write-contract` | `theory module`/fqn(`gen.stale` 用 `global`) | `ssot-vdm` |
| 行为建模 | `ssot-write-behavior` | `behavior module` | `ssot-vdm`+`ssot-quint` |
| 评审各层 | `ssot-verify-structure`/`ssot-verify-theory`/`ssot-verify-contract`/`ssot-verify-behavior` | 视图/模块/fqn | 对应载体(行为加`ssot-vdm`) |
| 人类呈现 | `ssot-present`（由 `ssot:presenter` 执行） | 模块/`all`/`diff` | 无 |
| 需求/判断 | `ssot-requirement`/`ssot-judge` | `REQ-<n>`/位置或 `falsifiable hazard` | 需求加`ssot-judge` |
| 迭代/迁移 | `ssot-iterate`/`ssot-migrate` | 变更路径/仓库根 | `ssot-c4` |
| 产物对齐 | `ssot-align` | `<design>` | 三载体 |

宿主、运行时、编译器等深层机制分析可由用户显式选用 `mechanism-boundary mode`（`C4-8`），与默认模式互斥。

场景手册按需读：[readings.md](readings.md)（多 `precisification`）、[serve-and-explain.md](serve-and-explain.md)（预览、评论、`explain`、`ssot diff`）、[cli-reference.md](cli-reference.md)（退出码处置、`changes` 定类、诊断归属）、[glossary.md](glossary.md)（术语、页面 ID）、[ssot-agents](../../ssot-agents/SKILL.md)（现场构建子代理）、[setup.md](setup.md)（安装）、[theory-rationale.md](theory-rationale.md) 与 [sources.md](sources.md)（原理与文献）。

## ORCH-2 编排与放行

Skill 间不互调，跨切片写明 `{skill, target, reason}`，由主会话编排：

- **`sequential dispatch`**：判断 → 写 → 评审。仅结构/部署写后跑 `ssot render` 送审；有 `struct.view-size` 时先走 `READ-6`，拆分或经用户授权不拆后再送审。
- **`review-fix loop`**：按 `SSOT-3` 的 `verdict` 处置，检查通过且无本切片 `blocker` 即放行，不求零发现。
- **`parallel dispatch`**：文件不相交的切片并行。
- **`escalation`**：上游缺陷退回上游写作 skill。
- **`precondition gating`**：迭代/需求/判断需 C4 基线，无则先 `ssot-migrate`；契约需叶子 `#contract` 及所依 `theory` 无 error；行为需所接契约与 `theory` 无 error。

选下一步用 `ssot status <design>`（按优先级报 `frontier`，`{kind, skill, target, reason}`）；`frontier: none` 不等于需求已兑现，也不等于结构已足够深。改动后查波及范围用 `ssot changes <design> --base <rev>`（`CLI-3`）。

## ORCH-3 命令速查

用法、选项、退出码与信号以 `ssot --help` 与 `ssot <cmd> --help` 为准。

| 命令 | 作用 |
|---|---|
| `ssot setup` | 同步全局 skill，下载 VDM 检查、渲染与 Quint 求值程序并核对 PATH（`SETUP-1`..`SETUP-3`） |
| `ssot gen` | 生成 `.gen/structure*.json` 与 `.gen/contract*.qnt` |
| `ssot check` | 查需求/编译/`gen.stale`/模拟/replay/PO/`spec.loose`；`--view`/`--guard-base` 切片越界 |
| `ssot render` | 仅编译 LikeC4 并导全部 C4 视图 PNG，列 `<路径>\t<id>\t<关系条数>` |
| `ssot serve` | 人类工作台、评论钩子与热更新 |
| `ssot gherkin` | 从规格与 `explain/` 派生 Gherkin |
| `ssot explain` | `ssot:presenter` 专用：同步 `explain/` |
| `ssot diff` | `ssot:presenter` 专用：三态 `visual semantic diff` 写入 `diff/` |
| `ssot eval` | 原样 VDM 求值（违反实例、显式函数边界值、`law_*`） |
| `ssot status` | 全量检查并报 `frontier` |
| `ssot changes --base` | 对比 `<rev>` 输出 12 项英文 `ChangeKind` 并列受影响下游 |
| `ssot hotspots` | 统计 git 高频文件与协同对，反推 commit 与 issue/PR |

## ORCH-4 预览与呈现收口

1. 后台常驻运行 `ssot serve`（多 `precisification` 各起一个），回复附链接，提图写路由与标题；缺 `adeck` 见 `SERVE-1`。
2. 评论用 `adeck comment list/reply` 处理，仅用户确认后 `resolve`（`SERVE-2`）。
3. 形式切片通过 `context-isolated review` 并 `git commit` 后，派发 `ssot:presenter` 同步 `explain/`；需要对照版本时附 `--base <rev>` 让它生成 `visual semantic diff`。`ssot serve` 自动热更新。

## ORCH-5 子代理派发

`agents/` 含 4 份角色模板。首次派发前，按 [ssot-agents](../../ssot-agents/SKILL.md)（`AGT-1`..`AGT-5`）为当前会话构建所需角色。

| 代理 | 派发输入 |
|---|---|
| `ssot:reviewer` | verify skill 名、`target` 与下表材料 |
| `ssot:reader` | `ssot-iterate`/`ssot-migrate`、`target`、材料路径、设计目录（若已存在）、热点报告 |
| `ssot:hotspot` | `target`（迭代为局部材料路径，迁移为整个仓库）与设计目录（若已存在）；git 勘探先派它，再把报告原样附给 `ssot:reader` |
| `ssot:presenter` | `<design>`、`target`、语言、可选 `precisification` 与 `--base <rev>` |

| 评审类型 | 送审材料 |
|---|---|
| 结构（`diagram-only review`） | `ssot render` 导出的 C4 图片路径与顺序；**不给**设计目录、诊断、需求或任何说明 |
| 理论、契约、行为 | 设计目录 + 对 V 每视图的 `ssot check --view` 诊断（V 空给全量）；**不给**渲染图 |

多 `precisification` 逐个备料并注名。子代理报告原样交付，不改写。
