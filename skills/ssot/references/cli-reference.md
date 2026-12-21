# SSoT CLI 调用约束与诊断参考

本文档列出编排时调用 `ssot` 的非显然约束、退出码的处置、`ssot changes` 的定类算法与 58 项诊断 ID。各命令的用法、选项、参数校验、退出码、临时目录与信号行为由 `ssot --help` 与 `ssot <命令> --help` 输出，本文不重复。日常速查与处置原则见 SSOT-5 与 SSOT-6。

## CLI-1 通用调用约束

> [!CAUTION]
> `ssot check`、`ssot status` 与 `ssot render` 可能运行数分钟。必须以支持截止时间的方式运行，不要在前台死等，也不要传 `--verbosity 1`。

- **命令入口**：`ssot` 由 `ssot setup` 装入 PATH，入口脚本为 `skills/ssot/scripts/ssot.ts`（安装与环境要求见 SETUP-1..SETUP-3）。
- **先查帮助**：首次调用某命令或选项前，运行 `ssot <命令> --help`（或 `ssot help <命令>`）读取用法、选项约束与退出码。
- **被拒即改命令**：参数被拒时以 `2` 退出且不输出诊断；按 `用法错误：` 行或 JSON 消息改命令重跑，不改设计。
- **多解释必传 `--reading`**：设计有解释变体时，`render`、`serve`、`eval`、`gherkin` 与 `explain` 必传 `--reading <解释名>`（READ-3）。
- **git 保护被拒**：命令打印「拒绝运行：」并以 `2` 退出时，设计不在 git 工作树内或被 git 忽略；按 SSOT-0 向用户说明并取得授权，不改命令重试。

## CLI-2 命令帮助索引与编排要点

| 命令 | 帮助入口 | 编排要点 |
|---|---|---|
| `ssot setup` | `ssot setup --help` | 首次使用或工具新增依赖后重跑（SETUP-2） |
| `ssot gen` | `ssot gen --help` | `gen.fresh` 只重跑本命令，不改源文件（SSOT-6） |
| `ssot check` | `ssot check --help` | 切片用 `--scope <V>`，越界核对加 `--base <起点>`（SSOT-4）；部署切片用 `--scope index` |
| `ssot render` | `ssot render --help` | 仅编译 LikeC4 并导出 C4 逻辑视图与部署视图 PNG（见帮助与 GLOS-2） |
| `ssot serve` | `ssot serve --help` | 主会话后台运行，子代理严禁启动（SSOT-0）；预览与评论见 SERVE-1、SERVE-2 |
| `ssot gherkin` | `ssot gherkin --help` | 定制 Gherkin 写在 `explain/`，未定制时自动派生（SERVE-4） |
| `ssot explain` | `ssot explain --help` | 呈现前依次 `check` → `write` → `prune`（SERVE-4）；已提交改动送审用 `patch`（SERVE-6） |
| `ssot eval` | `ssot eval --help` | 构造违反实例、核对显式函数值与 `law_*`（SSOT-6） |
| `ssot status` | `ssot status --help` | 「没有前沿」不说明需求已兑现，也不说明结构已展开到足够深 |
| `ssot changes` | `ssot changes --help` | 定类与影响传播见 CLI-4 |
| `ssot hotspots` | `ssot hotspots --help` | 由 `ssot:hotspot` 运行（SSOT-7） |

## CLI-3 退出码的编排处置

| 情形 | 处置 |
|---|---|
| `check` 退 `1` | 修本切片 error，其余交出（SSOT-4） |
| `check` 或 `status` 退 `3` | 验证未在时限内做完，不代表设计被拒绝；如实报告，可调大 `--deadline` 重跑 |
| `check` 退 `2` | 用法错误或 `--scope` 视图不存在；改命令，不改设计 |
| `render` 退 `1` | LikeC4 结构编译或结构规则失败（或导出图为空），交 `ssot-write-level` / `ssot-write-deploy` 修复 |
| `eval` 退 `2` 或 `1` | `2` 改表达式或参数；`1` 先查规格编译或求值报错 |
| `explain check` 退 `1` | 按 SERVE-4 补写讲解再清理 |
| `explain patch` 退 `1` | 按逐条原因补列或删列单元后重跑（SERVE-6） |
| `explain patch` 退 `2` 且列出未提交文件 | 先 `git commit` 这些改动再重跑（SSOT-0） |
| 多解释 `check` | 退出码取各解释中最重的一个，逐解释看结论行 |

## CLI-4 ssot changes 定类与影响传播

- **解释族变化**：`<rev>` 与当前工作区相比，解释名减少定为**消解**，解释名增加定为**放宽**。
- **VDM 定义定类**：两侧都存在的 VDM 模块逐个定义定为精化、放宽、等价、重划、新增或删除。
  - 显式函数视为 `post RESULT = 函数体` 的隐式函数，统一用规则 `(pre旧 ⇒ pre新) ∧ (pre旧 ∧ post新 ⇒ post旧)` 判定：

| 正向成立（新精化旧） | 反向成立（旧精化新） | 定类 |
|---|---|---|
| 是 | 否 | 精化 |
| 否 | 是 | 放宽 |
| 是 | 是 | 等价 |
| 否 | 否 | 重划 |

- **抽样与反例**：由 QuickCheck 在抽样输入上搜索反例，且只在新旧类型 `inv` 均成立的值上判定。
  - 找到反例时列出反例；未找到反例的标注「（抽样）」。
  - 参数类型无法抽样或单条判定超时的定为**重划**并写明原因。
- **影响传播与比较边界**：
  - 定为**放宽**、**重划**或**删除**的定义，会列出直接与传递 import 它的 VDM 模块，以及经 Quint `import` 引用它的行为模块。
  - 不比较 LikeC4 与 Quint 文件内容。

## CLI-5 全量诊断 ID 索引

以下 6 张表覆盖 `skills/ssot/scripts/src/diag.ts` 中的全部 58 项诊断 ID。

### CLI-5.1 编译与解释变体（4 项）

| 诊断 ID | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|
| `compile.c4` | error | LikeC4 语法、引用或工作区编译错误；不支持的图标集（`tech`/`bootstrap`/`aws`/`azure`/`gcp` 以外且非 http(s) 地址）或不存在的图标 | `ssot-write-level` / `ssot-write-deploy` |
| `compile.vdm` | error / warning | VDMJ 语法/类型错、`init` 求值失败或 VDM 辅助工具错 | `ssot-write-theory` / `ssot-write-contract` |
| `compile.quint` | error | Quint 行为模块编译错、模块名不符文件名或生成文件类型错 | `ssot-write-behavior` |
| `reading.name` | error | `@<解释>` 命名非法、`requirements.md` 建变体或解释名冲突 | 对应载体写作 skill（`requirements@*` 归 `ssot-requirement`） |

### CLI-5.2 结构与词表（9 项）

| 诊断 ID | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|
| `struct.kinds` | error | 使用五种允许元素之外的种类，或声明了带种类的关系 | `ssot-write-level` |
| `struct.nesting` | error | 违反 C4 严格嵌套层级（如 `store` 展开、`component` 不在 `container` 下） | `ssot-write-level` |
| `struct.external` | error | `#external` 标在非顶层 `system` 上，或外部系统含子元素 | `ssot-write-level` |
| `struct.group` | error | `metadata.group` 为空/非字符串，或同组元素不共享同一父元素 | `ssot-write-level` |
| `struct.code-ref` | error | `metadata codeRef` 标在 `actor`/`#external` `system` 上，或值为空串/含空白项 | `ssot-write-level` |
| `struct.layering` | error | `#business` 标在 `actor` 上，或在已带 `#business` 的祖先下重复标注 | `ssot-write-level` |
| `struct.views` | error | 缺/重 `index`、含动态视图、含样式/布局规则、元素遗漏/泄露或视图不配对 | `ssot-write-level`（部署视图的规则归 `ssot-write-deploy`） |
| `struct.ids` | error | `#contract` 元素或其祖先的标识段不满足 `^[A-Za-z][A-Za-z0-9]*$` | `ssot-write-level` |
| `vocab.slots` | error | LikeC4 种类、标签或非 `group`/元素 `codeRef` 元数据与 VDM/Quint 标识符重名 | `ssot-write-level` / `ssot-write-deploy`（谁写下的种类或标签归谁） |

### CLI-5.3 需求清单（5 项）

| 诊断 ID | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|
| `requirement.format` | error | `requirements.md` 编号重复、格式错、回答方非法或摘录不在原文内 | `ssot-requirement` |
| `requirement.answer` | error | 归属行回答方与载体中 `REQ-*` 注释锚点不匹配，或引用未知编号 | `ssot-requirement` / 对应写作 skill |
| `requirement.anchor` | error | `REQ-*` 锚点贴在无约束未定定义（无 `pre`/`post` 且体为 `is not yet specified` 的显式函数/操作，或无 `inv` 的 `= token`）上 | `ssot-write-theory` / `ssot-write-contract` |
| `hint.requirement-unanswered` | info | `requirements.md` 中某条需求下没有任何归属行 | `ssot-requirement` |
| `hint.requirement-unformalized` | info | `requirements.md` 中某片段归属为「尚未形式化」 | `ssot-requirement` |

### CLI-5.4 理论、契约与生成链（14 项）

| 诊断 ID | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|
| `theory.module` | error | 理论模块文件名/模块名非法、与契约或保留名冲突，或含 `state`/`operations` | `ssot-write-theory` |
| `contract.module` | error | `#contract` 元素有子元素、缺 `contract/<fqn>.vdmsl`、孤立契约文件或模块名不符 | `ssot-write-contract`；`#contract` 标在有子元素上归 `ssot-write-level` |
| `contract.imports` | error | VDM 理论或契约模块之间 `import` 成环 | `ssot-write-theory` / `ssot-write-contract` |
| `contract.layering` | error | 理论模块 import 契约模块，或架构契约模块 import `#business` 契约模块 | `ssot-write-theory` / `ssot-write-contract` |
| `contract.body` | error | 显式 VDM 函数或操作体内出现局部可变 `dcl`、赋值或循环 | `ssot-write-theory` / `ssot-write-contract` |
| `contract.po` | error | VDMJ / QuickCheck 证明义务证伪（`FAILED`）并给出反例 | `ssot-write-theory` / `ssot-write-contract` |
| `spec.implicit` | error | VDM 表达式直接调用隐式函数（应改写为引用 `post_<函数>`） | `ssot-write-theory` / `ssot-write-contract` |
| `spec.arity` | error | VDM 函数或操作平铺声明的参数总数超过 4 个（应将相关参数收拢为结构化 record） | `ssot-write-theory` / `ssot-write-contract` |
| `spec.po-space` | error | 证明义务的 QuickCheck 绑定笛卡尔积超过 1,000,000，跳过枚举并拒绝（应将平铺参数收拢为 record 或拆分规约） | `ssot-write-theory` / `ssot-write-contract` |
| `gen.unmappable` | error / warning | VDM 类型、初态或导出操作签名无法映射到 Quint（error）；无契约模块时为 warning | `ssot-write-theory` / `ssot-write-contract` |
| `gen.names` | error | 生成 Quint 标识符冲突（如类型名 `Call`、状态与类型重名、参数名 `result` 或 Quint 重名错） | `ssot-write-theory` / `ssot-write-contract` |
| `gen.function` | info | 显式 VDM 函数或值无法翻译为 Quint `pure def`/`pure val` | 评审与对应写作 skill 判断 |
| `gen.fresh` | error | `.gen/structure*.json` 或 `.gen/contract*.qnt` 缺失或落后于源文件 | `.gen/structure*` 归 `ssot-write-level`（`index`）；`.gen/contract*` 归 `ssot-write-contract`（`global`） |
| `po.unknown` | info | 证明义务状态为 `UNPROVED`、`MAYBE`、`UNCHECKED` 或 `TIMEOUT`；`UNCHECKED` 报为「未检查」并附该义务自身的错误位置与原文 | 评审与对应写作 skill 判断 |

### CLI-5.5 行为与回放（16 项）

| 诊断 ID | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|
| `behavior.names` | error | Quint 声明与 VDM 类型/状态或操作/函数重名 | `ssot-write-behavior` |
| `behavior.call` | error | 无可运行模块、缺/多 `Call` 变量、缺 `safety`/`witness*`、`maxSteps_` 非正整数、初态即达见证或非对应 `Call` 改契约态 | `ssot-write-behavior` |
| `behavior.assume` | error | 行为模块中声明了 `assume` 语句 | `ssot-write-behavior` |
| `behavior.init` | error | Quint `init` 未用 `<模块>::initial` 直接初始化契约状态变量 | `ssot-write-behavior` |
| `behavior.participant` | error | `participant_<id>` 非法、动作未归属或重复归属参与者；`step` 非顶层 `any { ... }` 分发或单动作直接调用（`all { a, b }`、`if ... else`、内联 `all` 或经 `any` 动作包裹）；或 `run_<id>` 非整数状态变量 | `ssot-write-behavior` |
| `behavior.dead-action` | error | 可运行行为模块 `step` 分发的具名动作在模拟与覆盖轨迹中 0 次命中（删除悬空动作、修正永假守卫或补充覆盖目标） | `ssot-write-behavior`（`<模块名>`） |
| `behavior.run` | error | Quint 模拟失败、违反 `val safety` 或定向见证模拟失败 | `ssot-write-behavior` |
| `replay.initial` | error | 回放轨迹初态（第 0 步）不等于 VDM `state init` 初值 | `ssot-write-behavior` |
| `replay.pre` | error | 回放调用时 VDM `pre_<操作>` 为假（或前置/构造错） | `ssot-write-behavior` |
| `replay.post` | error | 回放调用时 `pre` 成立但 VDM `post_<操作>` 为假 | `ssot-write-behavior` |
| `replay.inv` | error | 回放过程中违反类型 `inv` 或状态 `inv` | `ssot-write-behavior` |
| `replay.frame` | error | 回放调用前后 `ext rd` 或未声明 `ext wr` 的状态分量发生变化 | `ssot-write-behavior` |
| `replay.model` | error | `Model_<函数>` 表在运行中途改变，或表项违反 `pre`/`post`/显式函数值 | `ssot-write-behavior` |
| `replay.eval` | error | 回放求值发生 VDMJ 运行错或返回非布尔值 | `ssot-write-behavior` |
| `replay.incomplete` | error | 定向模拟未在步数内到达见证目标，或轨迹值无法转回 VDM 回放 | `ssot-write-behavior` |
| `replay.outcome` | info | 各返回联合类型的导出操作在轨迹中出现的结局分支计数与未覆盖分支 | `ssot-write-behavior` / 行为评审 |

### CLI-5.6 提示、未定与资源（10 项）

| 诊断 ID | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|
| `resource.deadline` | warning | Quint 模拟、定向见证搜索或未定枚举超出 `--deadline`（无 error 时退出码为 `3`） | 调大 `--deadline` 或降采样重跑 |
| `spec.loose` | info | 隐式操作或隐式函数在相同最小输入/状态下允许至少两个不同结果 | 评审确认是否为有意留出的自由 |
| `spec.loose-incomplete` | info | 隐式操作或隐式函数的未定搜索被枚举上限截断，且上限之内没有找到两个不同结果；消息写明达到上限的枚举项 | 评审用 `ssot eval` 构造同一输入的两个结果核对是否为有意留出的自由 |
| `hint.export` | info | 导出的 VDM 定义无 VDM 引用方、无 Quint 使用方且无外部/actor 连入 | 评审确认是否冗余导出 |
| `hint.single-business` | info | 非 `#business` VDM 定义仅被单个 `#business` 模块引用 | 评审确认是否属单业务泄漏 |
| `hint.struct-unread` | info | 导出的 `struct` 类型没有任何引用方或行为模块读取其字段/分支 | 评审确认是否应退回不透明类型 |
| `hint.string` | info | 导出 VDM 类型结构中出现 `seq of char` 或 `seq1 of char`，提示消息写明实际命中的形式 | 评审确认是否应改用 `token` 或具体结构 |
| `hint.sampled` | info | 类型 `inv`、状态 `inv`、`pre` 或 `post` 在 QuickCheck 抽样中全真或全假 | 评审确认是否退化或不可满足 |
| `hint.state-unused` | info | VDM 状态分量从未被任何操作写入，或从未被任何操作/`inv` 读取 | 评审确认是否冗余状态 |
| `hint.no-ext` | info | 隐式 VDM 操作未声明 `ext` 子句 | 评审确认是否漏写读写边界 |
