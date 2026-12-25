# CLAUDE.md — SSoT Skill 文本与手册规范

本仓库的 `skills/` 采用美国航司地勤操作手册（GOM / ATA / ASD-STE100）标准维护。全量 19 份 `SKILL.md`、8 份参考与补充手册及 4 份隔离子代理定义（共 31 份受管手册）均受静态手册编译器 [manuals.ts](skills/ssot/tests/cases/manuals.ts) 强制校验。

> [!WARNING]
> **编辑 `skills/` 前必须遵守的四条硬红线：**
> 1. 严禁把 `SKILL.md` 写成方法论散文、设计讨论或 CLI 全量 man-page；必须按第 1 节分册落位。
> 2. 严禁脱离源码写手册：CLI 用法、选项、退出码与信号行为只写在 `skills/ssot/scripts/src/help.ts`（`ssot --help` 输出）；69 项诊断 ID、11 类视图/页面 ID、`explain.jargon` 防火墙及注释解析以 `skills/ssot/scripts/src/` 为准。
> 3. 严禁在手册中暴露工具源码内部标识符（如 `opaqueEncoding`、`structReads`、`projectAccess`、`separateConnectedComponents`），严禁自封唯一入口声明，严禁留新旧对照或变更记录。
> 4. 严禁在 `bun skills/ssot/tests/run.ts --only manuals` 失败的情况下提交或推送对 `skills/` 的改动。

---

## 1. 分册架构与落位规则

每条规则只写在一处。执行者按固定路径读手册（写行为读 `ssot`、`ssot-vdm`、`ssot-quint`、`ssot-write-behavior`），路径上前面的手册写过的规则，后面的手册不再写，换一种说法、改成警示、检查单或评审表行也算重复。新增规则前先查它是否已存在，再依次按下列条件选落点：

1. 只有主会话需要：`references/orchestration.md`。
2. 两种及以上载体的任务都需要：`skills/ssot/SKILL.md`。
3. 同一载体的写作与评审都需要：该载体分册。
4. 只有一种任务需要：该工卡。
5. 只在特定场景需要：对应 `references/` 手册。
6. 工具报错原文已讲清原因与改法：只在 `CLI-4` 留诊断 ID 与归属。

评审卡只写评审特有的核对方法与判级，不把载体规则改写成问句。读者未必已读到的规则才用 ATA 编号引用。

各分册的内容边界：

| 分册类型 | 文件路径 | 定位与职责 | 允许内容 / 禁止回灌内容 |
|---|---|---|---|
| **总册（Core）** | `skills/ssot/SKILL.md` | 主会话与全部子代理每次任务必读 | 双向隔离红线、三层模型与准入、需求归属、`verdict`、切片 SOP、诊断处置；**禁塞** 路由与派发、命令清单、多 `precisification` 边角、学术推导 |
| **主会话分册（Orchestration）** | `skills/ssot/references/orchestration.md` | 只有主会话读 | 任务路由、编排、命令速查、预览与呈现收口、子代理派发 |
| **补充程序（Supplementary）** | `skills/ssot/references/readings.md`、`serve-and-explain.md` | 特定模式按需加载（`precisification family`、实时预览与 `explain/` + `diff/`） | 仅在触发对应场景时读取；主路径不重复展开其边角规则 |
| **参考附录（Reference）** | `skills/ssot/references/cli-reference.md`、`glossary.md`、`harness-omp.md`、`setup.md` | 查表手册（CLI 约束/69 项诊断、术语/11 类页面桥梁/`target`、4 代理 harness 适配、安装） | 严禁复写 `ssot --help` 已输出的用法、选项、退出码与信号细则；严禁压成千字单格表格 |
| **原理附录（Rationale）** | `skills/ssot/references/theory-rationale.md`、`sources.md` | 背景原理与学术文献 | 范畴论专有记法（`Span(Set)`、`Span(Graph)`、`String Diagram`）**仅允许**出现在此、`glossary.md` 与 `ssot-present`/`ssot-presenter` 防火墙条目中 |
| **载体分册（Carrier）** | `skills/ssot-{c4,vdm,quint}/SKILL.md` | 单一载体的写法、高频陷阱、`on-demand lowering` 规则与报错没讲清的判断方法 | 聚焦形式写作规范与硬约束；**严禁**要求形式作者在 `.vdmsl`/`.qnt` 中写外行中文导读；不介绍工作台页面，不复述诊断触发条件 |
| **现场工卡（Task / Verify Card）** | 15 份操作、判断、评审与出站呈现 `skills/ssot-*/SKILL.md` | 本切片特有的步骤、边界与交付格式 | 必含 6 栏英文接口表与可复制交付模板；评审卡另含检查单表；严格遵守 `explain.outbound-isolation`；**禁写** 总册与载体分册已有的规则 |
| **隔离子代理（Agent）** | `skills/ssot/agents/ssot-{reviewer,reader,hotspot,presenter}.md` | `omp` 兼容的独立代理任务说明（入站 2 + 评审 1 + 出站 1） | 保留 `name`（`ssot:*`）/`model`/`tools`/`spawns: false` frontmatter；正文引用 ATA 节号 |

---

## 2. 全量 `SKILL.md` 统一 GOM 强制骨架

全量 19 份 `SKILL.md` 无例外执行同一套硬骨架：

1. **YAML Frontmatter**：
   - `name` 必须与所在目录名完全一致；除根 skill `ssot` 外，其余 18 份一律保留 `hide: true`。
   - `description` 务必用双引号 `"..."` 包裹（防止 `#contract` 等被 YAML 当注释截断），仅写“何时用 + 做什么 + 必读配套”，严格遵守 CJK 等效宽度预算（`ssot` ≤ 180，其余 ≤ 160）。
2. **置顶警示块（前 45 行内）**：
   - `skills/ssot/SKILL.md` 前 45 行内必须出现 `> [!WARNING]`；3 份载体分册与 `orchestration.md` 前 45 行内必须出现 `> [!WARNING]` 或 `> [!CAUTION]`。工卡只在有本切片特有的红线时写警示。
   - **分级规则**：`WARNING` 仅用于隔离红线与不可逆错误；`CAUTION` 用于高频语法/语义陷阱（如 VDM 分号、`ext wr` 漏约束、Quint 保留前缀、`explain.jargon`）；`NOTE` 用于背景补充与例外说明。警示必须置于对应动作**之前**。
3. **ATA 数字节号体系**：
   - 每个 `##` 主节必须以本文件专属前缀编号（`## <PREFIX>-<N> 标题`），子节用 `### <PREFIX>-<N>.<M>`。
   - 跨文件引用一律使用精确 ATA 节号（如 `SSOT-4`、`VDM-5`、`CLI-2`、`PRES-3`），**严禁**使用 `第X节`、`「…一列」` 等易断裂中文锚点。
   - 禁止用 `REQ-` 作为文档节号前缀（保留给 `requirements.md` 的需求编号 `REQ-<n>`；需求工卡使用 `REQM-`）。

   | 前缀 | 对应文件 | 前缀 | 对应文件 |
   |---|---|---|---|
   | `SSOT` | `skills/ssot/SKILL.md` | `C4` / `VDM` / `QNT` | `skills/ssot-{c4,vdm,quint}/SKILL.md` |
   | `GLOS` / `CLI` | `references/glossary.md`、`cli-reference.md` | `JUDGE` / `REQM` | `skills/ssot-{judge,requirement}/SKILL.md` |
   | `READ` / `SERVE` | `references/readings.md`、`serve-and-explain.md` | `ITER` / `MIG` / `ALN` | `skills/ssot-{iterate,migrate,align}/SKILL.md` |
   | `HARN` / `RAT` / `SETUP` | `references/{harness-omp,theory-rationale,setup}.md` | `WLVL`/`WDPL`/`WTHY`/`WCTR`/`WBEH` | 5 份 `skills/ssot-write-*/SKILL.md` |
   | `PRES` | `skills/ssot-present/SKILL.md` | `VSTR`/`VTHY`/`VCTR`/`VBEH` | 4 份 `skills/ssot-verify-*/SKILL.md` |
   | `ORCH` | `references/orchestration.md` | | |

4. **检查单**：
   - 4 份评审卡（`ssot-verify-*`）使用内联检查单表格（`| 检查项 | ... |`）。其他手册的步骤本身就是检查依据，不在文末把步骤改写成 `- [ ]` 清单。
5. **15 张工卡专属要求（`task-card` / `verify-card`）**：
   - 顶部必须有完整 6 栏英文接口表：`Input`、`Read`、`Write`、`Run`、`Output`、`Escalate`。
   - 写作卡用 `SSOT-4` 的共用交付模板，评审卡用 `ssot:reviewer` 的共用模板，卡内只写多出的字段；其余工卡文末须有带编号的交付节与可复制 Markdown 交付模板。
   - 评审共用的判级、归属与 `info` 逐条判断写在 `ssot-reviewer.md`，它必须包含全部 4 级英文 `verdict` 标签：`blocker`、`non-blocking`、`tooling-bug`、`human-decision`。
   - **双向出站隔离静态门禁（`explain.outbound-isolation`）**：除 `ssot-present/SKILL.md` 外，其余所有工卡的 `Write`/`Run` 栏严禁出现 `explain write`、`explain prune`、`explain patch` 或 `ssot diff`；`ssot-present/SKILL.md` 的 `Write` 栏仅允许 `<design>/explain/**` 与 `<design>/diff/**`（严禁出现 `.c4`/`.vdmsl`/`.qnt`/`requirements.md`），`Run` 栏仅允许 `ssot explain`/`ssot diff`/`ssot gherkin`（严禁出现 `ssot serve`/`ssot check`/`ssot gen`/`ssot render`/`ssot eval`）。

---

## 3. 排版预算与语言风格（ASD-STE100）

### 硬预算（由 `manuals.ts` 按 CJK 等效宽度静态拦截）

`manuals.ts` 的 `visibleLength()` 在剥离 Markdown 链接 URL（`[label](url) -> label`）后，按 **CJK 等效宽度**计量：每个非 ASCII / CJK 字符计 `1`，每个连续 ASCII 词或标识符 `[A-Za-z0-9_./-]+` 计 `Math.ceil(word.length / 4)`，其余空白/标点计 `1`。该计量消除裸 UTF-16 `.length` 对英文精确原词的 3×–5× 惩罚，同时保持严格精炼度：

| 约束项 | CJK 等效宽度上限 | 说明 |
|---|---:|---|
| 每条阅读路径的总宽度 | `manuals.ts` 的 `READING_PATHS` | 一次任务必读的全部手册合计；超限时先合并重复规则，不提高上限 |
| `description` 宽度 | ≤ 180（`ssot`）/ ≤ 160（其余） | 3 秒可扫的触发索引 |
| Markdown 表格单格宽度 | ≤ 220（`theory-rationale.md` ≤ 240） | 绝不把散文塞进单元格 |
| 正文单行/单条列表宽度 | ≤ 280（`theory-rationale.md` ≤ 300） | 消灭文字砖块，长规则拆为编号子条或对照表 |

### 写作风格规则

- **祈使句 + 精确英文原词**：中文祈使句以动词开头、单条单动作；条件分支写清 `IF / THEN`；所有形式化概念、类型论术语、模型检测机制与编译器阶段直接嵌入精确英文标准原词，不附生造中文伪译。
- **动作与原理分离**：步骤正文只写“做什么”，原理解释放入 `> [!NOTE]` 或 `references/theory-rationale.md`。
- **规范情态词分级**：硬禁令统一用 `严禁`/`不得`；强制动作统一用 `必须`/`须`；可选建议用 `可`/`优先`；避免双重否定和三层括号嵌套。
- **视图与导出图一律按 ID 引用**：写 `index`、`layers`、`contract:<M>`、`examples:<M>`、`wiring:<M>`、`trace:<M>:*` 等视图/页面 ID，不写死 `.png` 文件名。

---

## 4. 内层精确英文形式化原词规范与禁用的中文伪译/水电工隐喻清单

内层（`skills/**`、`CLAUDE.md`、`ssot` CLI 与 69 项诊断）面向 AI Agent 与形式化工具链消费，严格采用最精确的学术与 PL/编译器英文原词；外层（`ssot serve` 工作台与 `ssot:presenter` 产出的 `explain/**`、`diff/**`）由 `explain.jargon` 强制彻底去专业化。下列中文伪译、水电工隐喻与土法黑话在受管手册（除 `glossary.md` 禁用列、`CLAUDE.md` 本表禁用列及出站防火墙示例外）与顶层门面文档中由 `manuals.ts` 硬拦截：

| 内层唯一标准英文原词 | 严禁使用的伪译 / 水电工隐喻 / 歧义词 | 语义要点 |
|---|---|---|
| `precisification` / `precisification family` / `supervaluation` / `resolve` / `materialize` | `解释变体`、`解释族`、`--reading` | `@<precisification>` 变体文件族与设计期消解 |
| `specification determinacy`（`determined` / `underspecified`［`implementation-defined` \| `nondeterministic`］/ `vague`） | `三种状态`、`四种问题状态` | 避免与 VDM `state` 及日常「未定/模糊」混义 |
| `on-demand lowering` / `opaque type`（`constructor-argument lowering` vs `underlying-type lowering` / `uninterpreted token`） | `按需降级`、`结构编码` | 编译器 IR 翻译与不透明类型降级策略 |
| `quote literal` / `quote type` / `union type` / `tagged union` / `variant` | `引号值`、`引号类型`、`并类型`、`Call 变体`、`结局变体` | ISO VDM-SL 与 Quint 标准类型术语 |
| `function interpretation` / `finite function graph` (`FnGraph_<fn>`) | `模型表`、`Model_<f>` | 单条 trace 内恒定的有限函数图 |
| `proof obligation (PO)` / `frame condition` / `implementation bias` (`bias-free`) | `证明义务`、`不得改变的分量`、`契约偏差`、`消极约束` | 精确对齐 `po.*`、`replay.frame` 与 Jones 1990 |
| `theory module` / `contract module` / `behavior module` / `module state` / `contract state variable` / `participant` / `epoch_<id>` | `契约盒子`、`盒子层`、`Skill 盒子`、`反馈线`、`带延迟的线`、`拆线`、`凭据线`、`传递线`、`在途线`、`可观察线`、`线上数据`、`行为节点`、`行为一侧的盒子`、`run_<id>` | 彻底消除水电工隐喻，对齐 `orthogonal state decomposition` |
| `stuttering invariance` / `fudge factor` (`caller-asserted boolean predicate`) / `vacuous tagging` | `口吃不变`、`反凑数`、`自报布尔` | 精确区分 Jackson `fudge factor` 与 `requirement.anchor` |
| `nondeterministic environment` vs `test oracle` / `domain assumption` / `reachability witness` / `dead action` / `vacuity` (`vacuous pass`) | `环境神谕`、`预言机`、`悬空动作`、`悬空死动作`、`凑绿灯` | 严格区分外围非确定环境与测试后置裁决 |
| `selective formalization` / `formalization admission criteria` / `SuD scoping` / `scope inversion` / `unexpanded monolith black-box` / `dual-signal triage` / `abstraction & de-biasing checks` / `candidate legacy invariant` / `TCB` | `黑盒坍缩`、`主从定界`、`去具体化`、`双信号掐尖`、`存量暧昧`、`折叠底座` | 逆向准入与防过度建模标准工程术语 |
| `annotation overlay` (`explain/`) / `visual semantic diff` (`ssot diff`) / `用户` / `主会话` | `diff 补丁`、`使用者`、`决策人`、`读图的人`、`读图人`、`普通读者`、`主代理`、`例子板`、`例子图`、`去噪泳道故事板`、`去噪故事板`、`storyboard`、`权威入口` | 统一呈现产物、主体称谓与无自封入口规范 |

---

## 5. 代码同步与大型修订流程

1. **工具代码改动必须同步手册**：
   - 增删改 `skills/ssot/scripts/src/diag.ts` 中的 `RULES`（69 项）时，必须同步更新 `cli-reference.md`（`CLI-4`，`manuals.ts` 自动拦截漏项）；报错原文没讲清判断方法时才另写入对应载体或工卡。
   - 增删改 CLI 选项、退出码或信号行为时，只改 `skills/ssot/scripts/src/help.ts` 的帮助文本，手册不复写。
   - 增删 CLI 子命令（含 `ssot diff`）或 11 类视图/页面 ID 时，同步更新 `help.ts`、`ORCH-3`、`glossary.md`（`GLOS-2`）与受影响工卡（`manuals.ts` 按 `help.ts` 命令清单拦截漏项）。
   - 增删 `skills/ssot*` 目录、`references/*.md` 或 `agents/*.md` 时，同步更新 `manuals.ts` 的 `REGISTRY`、`READING_PATHS` 与 `ORCH-1`/`ORCH-5`。
2. **出站防火墙与两层洁净边界对齐**：
   - 修改 `jargon-firewall.ts`、`explain.ts`（含 `participant:<id>` 与 `value:<name>` Overlay）或 `ssot diff` 逻辑时，同步核对 `SERVE-3`/`SERVE-4`/`SERVE-6` 与 `ssot-present`（`PRES-1`..`PRES-4`）。
3. **跨多文件修订闭环**：
   - 涉及 ≥ 3 份手册的结构性重构时，遵循“核对源码真值 → 冻结节号与术语表 → 按依赖波次修订（底座 → 载体 → 工卡）→ 独立语义盲审与冷启动实跑”流程，防止规则静音蒸发与跨册矛盾。

---

## 6. 验收命令与提交前检查单

修改任何 `skills/**/*.md` 或顶层门面文档后，按顺序运行：

```sh
# 1. 全量或局部运行静态手册编译器（支持 --wave 1|2|3 或 --files <路径1,路径2>）
bun skills/ssot/tests/cases/manuals.ts

# 2. 通过正式测试入口跑通手册夹具（涉及 CLI/规则改动时一并跑相关夹具）
bun skills/ssot/tests/run.ts --only manuals
```

### 提交前检查单

- [ ] `bun skills/ssot/tests/run.ts --only manuals` 全部通过且退出码为 `0`
- [ ] 新增/修改的每条规则仅落在一个分册，无跨册复制与语义矛盾
- [ ] 手册未复写 `ssot --help` 的用法、选项、退出码与信号细则；69 项诊断与 11 类视图/页面 ID 与源码一致
- [ ] 无源码内部符号泄漏、无中文伪译/水电工隐喻、无旧式 `第X节` 锚点、无自封唯一入口声明，且 `explain.outbound-isolation` 全部通过
- [ ] 无临时文件残留，且保留仓库中他人未提交改动
