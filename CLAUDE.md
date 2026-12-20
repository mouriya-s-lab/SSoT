# CLAUDE.md — SSoT Skill 文本与手册规范

本仓库的 `skills/` 采用美国航司地勤操作手册（GOM / ATA / ASD-STE100）标准维护。全量 18 份 `SKILL.md`、7 份参考与补充手册及 3 份代理定义均受静态手册编译器 [manuals.ts](skills/ssot/tests/cases/manuals.ts) 强制校验。

> [!WARNING]
> **编辑 `skills/` 前必须遵守的四条硬红线：**
> 1. 严禁把 `SKILL.md` 写成方法论散文、设计讨论或 CLI 全量 man-page；必须按第 1 节分册落位。
> 2. 严禁脱离源码写手册：CLI 用法、选项、退出码与信号行为只写在 `skills/ssot/scripts/src/help.ts`（`ssot --help` 输出）；58 项诊断 ID、11 类视图/页面 ID 及注释解析以 `skills/ssot/scripts/src/` 为准。
> 3. 严禁在手册中暴露工具源码内部标识符（如 `opaqueEncoding`、`structReads`、`projectAccess`、`separateConnectedComponents`），严禁声明“权威入口”，严禁留新旧对照或变更记录。
> 4. 严禁在 `bun skills/ssot/tests/run.ts --only manuals` 失败的情况下提交或推送对 `skills/` 的改动。

---

## 1. 分册架构与落位规则

新增或修订规则前，先按职责落到唯一对应分册；禁止在多份文件中复制整段规则，跨册一律用 ATA 编号引用：

| 分册类型 | 文件路径 | 定位与职责 | 允许内容 / 禁止回灌内容 |
|---|---|---|---|
| **总册（Core）** | `skills/ssot/SKILL.md` | 每次任务必读的 1 页速查与编排总纲 | 置顶安全红线、路由表、放行标准、切片 SOP、命令速查、派发矩阵；**禁塞** CLI 参数细节、多解释边角、学术推导 |
| **补充程序（Supplementary）** | `skills/ssot/references/readings.md`、`serve-and-explain.md` | 特定模式按需加载（多解释 `--reading`、实时预览与 `explain/`） | 仅在触发对应场景时读取；主路径不重复展开其边角规则 |
| **参考附录（Reference）** | `skills/ssot/references/cli-reference.md`、`glossary.md`、`harness-omp.md`、`setup.md` | 查表手册（CLI 调用约束/58 诊断、术语/11 类视图产物/`scope`、harness 适配、安装） | 严禁复写 `ssot --help` 已输出的用法、选项、退出码与信号细则；严禁压成千字单格表格 |
| **原理附录（Rationale）** | `skills/ssot/references/theory-rationale.md`、`sources.md` | 背景原理与学术文献 | 范畴论与论文术语（`Span(Set)`、`Span(Graph)`、`String Diagram`、`Fudge Factor`）**仅允许**出现在此与 `glossary.md` |
| **载体分册（Carrier）** | `skills/ssot-{c4,vdm,quint}/SKILL.md` | 单一载体的写法、高频陷阱、降级规则与工具拒绝表 | 聚焦写作规范与硬约束；**不外包**评审检查单（检查单内联于各 `ssot-verify-*`） |
| **现场工卡（Task / Verify Card）** | 14 份操作、判断与评审 `skills/ssot-*/SKILL.md` | 现场自包含执行卡，尽量不来回翻册 | 必含 6 栏接口表、置顶警示、编号步骤、可勾选检查单、可复制交付模板 |
| **隔离子代理（Agent）** | `skills/ssot/agents/ssot-{reviewer,reader,hotspot}.md` | `omp` 兼容的独立代理任务说明 | 保留 `name`/`model`/`tools`/`spawns: false` frontmatter；正文引用 ATA 节号 |

---

## 2. 全量 `SKILL.md` 统一 GOM 强制骨架

全量 18 份 `SKILL.md` 无例外执行同一套硬骨架：

1. **YAML Frontmatter**：
   - `name` 必须与所在目录名完全一致；除根 skill `ssot` 外，其余 17 份一律保留 `hide: true`。
   - `description` 仅写“何时用 + 做什么 + 必读配套”，严格遵守长度预算（`ssot` ≤ 180 字，其余 ≤ 160 字）。
2. **置顶警示块（前 45 行内）**：
   - `skills/ssot/SKILL.md` 前 45 行内必须出现 `> [!WARNING]`；其余 17 份 `SKILL.md` 前 45 行内必须出现 `> [!WARNING]` 或 `> [!CAUTION]`。
   - **分级规则**：`WARNING` 仅用于安全/隔离红线与不可逆错误；`CAUTION` 用于高频语法/语义陷阱（如 VDM 分号、`ext wr` 漏约束、Quint 保留前缀）；`NOTE` 用于背景补充与例外说明。警示必须置于对应动作**之前**。
3. **ATA 数字节号体系**：
   - 每个 `##` 主节必须以本文件专属前缀编号（`## <PREFIX>-<N> 标题`），子节用 `### <PREFIX>-<N>.<M>`。
   - 跨文件引用一律使用精确 ATA 节号（如 `SSOT-4`、`VDM-5`、`CLI-2`），**严禁**使用 `第X节`、`「…一列」` 等易断裂中文锚点。
   - 禁止用 `REQ-` 作为文档节号前缀（保留给 `requirements.md` 的需求编号 `REQ-<n>`；需求工卡使用 `REQM-`）。

   | 前缀 | 对应文件 | 前缀 | 对应文件 |
   |---|---|---|---|
   | `SSOT` | `skills/ssot/SKILL.md` | `C4` / `VDM` / `QNT` | `skills/ssot-{c4,vdm,quint}/SKILL.md` |
   | `GLOS` / `CLI` | `references/glossary.md`、`cli-reference.md` | `JUDGE` / `REQM` | `skills/ssot-{judge,requirement}/SKILL.md` |
   | `READ` / `SERVE` | `references/readings.md`、`serve-and-explain.md` | `ITER` / `MIG` / `ALN` | `skills/ssot-{iterate,migrate,align}/SKILL.md` |
   | `HARN` / `RAT` / `SETUP` | `references/{harness-omp,theory-rationale,setup}.md` | `WLVL`/`WDPL`/`WTHY`/`WCTR`/`WBEH` | 5 份 `skills/ssot-write-*/SKILL.md` |
   | — | — | `VSTR`/`VTHY`/`VCTR`/`VBEH` | 4 份 `skills/ssot-verify-*/SKILL.md` |

4. **全量检查单要求**：
   - 全量 18 份 `SKILL.md` 均必须包含可核验检查单：操作/判断/载体/总册使用 `- [ ]` 勾选列表，4 份评审卡（`ssot-verify-*`）使用内联检查单表格（`| 检查项 | ... |`）。
5. **14 张工卡专属要求（`task-card` / `verify-card`）**：
   - 顶部必须有完整 6 栏接口表：`输入`、`可读`、`可改`、`可运行`、`输出`、`上抛`。
   - 文末必须有带编号的交付节与可复制 Markdown 交付模板。
   - 4 张评审卡必须包含全部 4 级放行严重度标签：`阻塞`、`非阻塞`、`工具缺陷`、`需用户拍板`；理论/契约/行为评审卡须包含 `info` 逐条一行判断模板。

---

## 3. 排版预算与语言风格（ASD-STE100）

### 硬预算（由 `manuals.ts` 静态强制拦截）

| 约束项 | 硬上限 | 说明 |
|---|---:|---|
| `skills/ssot/SKILL.md` 总字数 | ≤ 9,500 字 | 保持首页速查轻量，详规下沉 `references/` |
| `description` 长度 | ≤ 180 字（`ssot`）/ ≤ 160 字（其余） | 3 秒可扫的触发索引 |
| Markdown 表格单格可见长度 | ≤ 220 字（`theory-rationale.md` ≤ 240） | 剔除链接 URL 后计量；绝不把散文塞进单元格 |
| 正文单行/单条列表可见长度 | ≤ 280 字（`theory-rationale.md` ≤ 300） | 消灭文字砖块，长规则拆为编号子条或对照表 |
| 单张工卡跨文件 ATA 引用数 | ≤ 14 处 | 强制工卡现场自包含，禁止“弹珠台式翻页” |

### 写作风格规则

- **祈使句与单动作**：步骤以动词开头，每条只下达一个清晰动作；条件分支写清 `IF / THEN`（“遇 X 时执行 Y”）。
- **动作与原理分离**：步骤正文只写“做什么”，原理解释放入 `> [!NOTE]` 或 `references/theory-rationale.md`。
- **规范情态词分级**：硬禁令统一用 `严禁`/`不得`；强制动作统一用 `必须`/`须`；可选建议用 `可`/`优先`；避免双重否定和三层括号嵌套。
- **视图与导出图一律按 ID 引用**：写 `index`、`layers`、`contract:<M>`、`examples:<M>` 等视图/页面 ID，不写死 `.png` 文件名。

---

## 4. 受控术语与禁用词（一词一义、一义一词）

全库严格执行 [glossary.md](skills/ssot/references/glossary.md)（`GLOS-1`），下列同义漂移与歧义词由 `manuals.ts` 直接报错拦截：

| 唯一标准术语 | 严禁使用的同义/歧义词 | 说明 |
|---|---|---|
| `用户`（面向页面受众可用 `读者`） | `使用者`、`读图的人`、`读图人`、`普通读者` | 消除人称漂移 |
| `主会话`（代理视角对应 `派发者`） | `主代理` | 统一编排主体称谓 |
| `契约模块` | `契约盒子`（及指代模块/skill 的裸 `盒子`） | 严禁用裸 `盒子` 指代契约模块或 skill；Quint 代码模板头部保留功能分隔符 `// 盒子：` |
| `理论模块`（或 `纯值代数`） | `纯 VDM 理论`、未接 `模块` 的裸 `纯理论` | 消除理论层多称谓 |
| `行为节点` | `行为一侧的盒子` | 与契约模块、skill 彻底脱钩 |
| `解释变体` / `解释族` | 裸用 `变体` 指代类型分支 | 文件级称 `解释变体`；类型/返回级称 `Call 分支`、`结局分支`、`构造分支` |
| `示例图` | `例子图`、`例子板` | 统一 `examples:<M>` 称谓 |
| `对照补丁` | `diff 补丁` | `ssot explain patch` 写出的修改前/修改后对照文件，与 `explain write` 的讲解补丁区分 |
| `轨迹图` | `去噪故事板`、`去噪泳道故事板` | 引用交互页原文标题时加 `「…」`，且仅限 `glossary.md` / `serve-and-explain.md` |
| 工程直述（如 `调用方自报布尔标志`） | `Span(Set)`、`Span(Graph)`、`String Diagram`、`Fudge Factor`、`Anti-Fudge-Factor` | 学术术语仅允许留在 `theory-rationale.md`、`glossary.md` 与 `sources.md` |

---

## 5. 代码同步与大型修订流程

1. **工具代码改动必须同步手册**：
   - 增删改 `skills/ssot/scripts/src/diag.ts` 中的 `RULES` 时，必须同步更新 `cli-reference.md`（`CLI-5`）及对应载体/工卡（`manuals.ts` 会自动拦截漏项）。
   - 增删改 CLI 选项、退出码或信号行为时，只改 `skills/ssot/scripts/src/help.ts` 的帮助文本，手册不复写。
   - 增删 CLI 子命令或视图/页面 ID 时，同步更新 `help.ts`、`SSOT-5`/`SSOT-7`、`CLI-2`、`glossary.md`（`GLOS-2`）与受影响工卡（`manuals.ts` 按 `help.ts` 的命令清单拦截漏项）。
   - 增删 `skills/ssot*` 目录或 `references/*.md` 分册时，同步更新 `manuals.ts` 的 `REGISTRY` 与 `SSOT-1`/`SSOT-8`。
2. **注释与 `explain/` 对齐**：
   - 修改 `render`/`serve`/`explain` 注释解析逻辑时，必须同步核对 `SERVE-3` 三层注释分工（功能性注释 vs 轻量标注/说明注释 vs `explain/` 叠加）。
3. **跨多文件修订闭环**：
   - 涉及 ≥ 3 份手册的结构性重构时，遵循“先核对源码真值 → 冻结规则台账与节号 → 按依赖波次修订（底座 → 载体 → 工卡）→ 独立语义盲审与冷启动实跑”流程，防止规则静音蒸发与跨册矛盾。

---

## 6. 验收命令与提交前检查单

修改任何 `skills/**/*.md` 后，按顺序运行：

```sh
# 1. 全量或局部运行静态手册编译器（支持 --wave 1|2|3 或 --files <路径1,路径2>）
bun skills/ssot/tests/cases/manuals.ts

# 2. 通过正式测试入口跑通手册夹具（涉及 CLI/规则改动时一并跑相关夹具）
bun skills/ssot/tests/run.ts --only manuals
```

### 提交前检查单

- [ ] `bun skills/ssot/tests/run.ts --only manuals` 全部通过且退出码为 `0`
- [ ] 新增/修改的每条规则仅落在一个分册，无跨册复制与语义矛盾
- [ ] 手册未复写 `ssot --help` 的用法、选项、退出码与信号细则；58 项诊断与 11 类视图/页面 ID 与源码一致
- [ ] 无源码内部符号泄漏、无禁用同义词、无旧式 `第X节` 锚点、无“权威入口”声明
- [ ] 无临时文件残留，且保留仓库中他人未提交改动
