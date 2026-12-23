# SSoT CLI 调用约束与诊断参考

本文档列出编排时调用 `ssot` 的非显然约束、退出码处置、`ssot changes` 定类算法与全量 68 项 `diag.ts` 诊断索引。各命令的用法、选项、退出码、临时目录与信号行为由 `ssot --help` 与 `ssot <cmd> --help` 输出，本文不重复。日常速查与处置原则见 SSOT-5 与 SSOT-6。

## CLI-1 通用调用约束

> [!CAUTION]
> `ssot check`、`ssot status` 与 `ssot render` 可能运行数分钟。必须以支持截止时间的方式运行，不要在前台死等，也不要传 `--verbosity 1`。

- **命令入口**：`ssot` 由 `ssot setup` 装入 PATH，入口脚本为 `skills/ssot/scripts/ssot.ts`（安装与环境要求见 SETUP-1..SETUP-3）。
- **先查帮助**：首次调用某命令或选项前，运行 `ssot <cmd> --help`（或 `ssot help <cmd>`）读取用法、选项约束与退出码。
- **被拒即改命令**：参数被拒时以 `2` 退出且不输出诊断；按 `usage error:` 行或 JSON `usage-error` 改命令重跑，不改设计。
- **多 `precisification` 传参**：设计存在 `@<precisification>` 文件时，`render`、`serve`、`eval`、`gherkin`、`explain` 与 `diff` 必传 `--precisification <name>`（短别名 `--prec <name>`，二者不可同时传入；详查 READ-3）。
- **git 保护被拒**：命令打印 `refused:`（`eval` 输出 JSON `kind: "refused"`）并以 `2` 退出时，设计不在 git 工作树内或被 git 忽略；按 SSOT-0 向用户说明并取得授权，不改命令重试。

## CLI-2 命令帮助索引与编排要点

| 命令 | 帮助入口 | 编排要点 |
|---|---|---|
| `ssot setup` | `ssot setup --help` | 首次使用或工具新增依赖后重跑（SETUP-2） |
| `ssot gen` | `ssot gen --help` | `gen.stale` 只重跑本命令，不改源文件（SSOT-6）；禁传 `--precisification`/`--prec` |
| `ssot check` | `ssot check --help` | 切片用 `--view <view-id>`，越界核对加 `--guard-base <rev>`（SSOT-4）；部署切片用 `--view index` |
| `ssot render` | `ssot render --help` | 仅编译 LikeC4 并导出前两类 C4 逻辑视图与部署视图 PNG（GLOS-2） |
| `ssot serve` | `ssot serve --help` | 主会话独占后台常驻运行，所有子代理含 `ssot:presenter` 严禁启动（SSOT-0、SERVE-1） |
| `ssot gherkin` | `ssot gherkin --help` | 定制 Gherkin 由 `ssot:presenter` 写入 `explain/`，未定制时自动派生（SERVE-4） |
| `ssot explain` | `ssot explain --help` | 归 `ssot:presenter` 执行：`check [--pending] [--json]` → `write <theory\|contract\|behavior>` → `prune`；内置 `explain.jargon` 门禁（SERVE-4） |
| `ssot diff` | `ssot diff --help` | 归 `ssot:presenter` 执行：`--base <rev> --plan --json` 探测差异单元，写入 `design/diff/` 三态 `{removed,added,changed}`（SERVE-6） |
| `ssot eval` | `ssot eval --help` | 构造违反实例、核对 `explicit function` 输出与 `law_*`（SSOT-6） |
| `ssot status` | `ssot status --help` | 报告最高优先级 `frontier`（`{kind, skill, target, reason}`，支持 `--json`）；`frontier: none` 不说明需求已兑现或结构已足够深 |
| `ssot changes` | `ssot changes --help` | 判定 VDM 精化格关系（10 类 11 枚举）与下游影响传播（CLI-4） |
| `ssot hotspots` | `ssot hotspots --help` | 由 `ssot:hotspot` 运行，输出 git churn、修复提交与关联 issue/PR（SSOT-7） |

## CLI-3 退出码的编排处置

| 情形 | 处置 |
|---|---|
| `check` 退 `1` | 修本切片 error，其余交出（SSOT-4） |
| `check` 或 `status` 退 `3` | 验证触发 `resource.deadline` 未完成，不代表设计被拒绝；如实报告，可调大 `--deadline` 重跑 |
| `check` 退 `2` | `usage-error` 或 `--view` 视图 id 不存在；改命令，不改设计 |
| `render` 退 `1` | LikeC4 编译或结构规则失败（或导出图为空），交 `ssot-write-level` / `ssot-write-deploy` 修复 |
| `eval` 退 `2` 或 `1` | `2` 改表达式或参数；`1` 先查规格编译或 VDMJ 求值报错 |
| `explain check` 退 `1` | 存在 `missing`/`stale`/`orphaned` 或 `explain.jargon` 违例；派 `ssot:presenter` 按 SERVE-4 处理 |
| `explain write` 退 `2` | JSON 校验或 `explain.jargon` 黑话门禁拦截；改写为业务自然语言后重试 |
| `diff` 退 `1` 或 `2` | `1` 按逐条差异单元原因补列或删列后重跑；`2` 且列出未提交文件时先 `git commit` 再重跑（SERVE-6） |
| 多 `precisification` `check` | 退出码取各 `precisification` 中最重者，逐个核对结论行与跨分支标注（READ-4） |

## CLI-4 `ssot changes` 精化格定类与影响传播

`ssot changes <design> --base <rev> [--json] [--precisification <name> | --prec <name>]` 对比 `<rev>` 与当前工作区，将全部变化归入 10 类（11 个英文 `ChangeKind` 枚举）：

| `ChangeKind` | 判定条件 | `affected` 下游影响 |
|---|---|---|
| `refinement` | `pre_old => pre_new` 且 `pre_old /\ post_new => post_old`；`inv_new => inv_old`；`token` 具体化；新增 `struct` 导出（仅正向成立） | `null`（向后兼容） |
| `weakening` | 反向精化成立且正向被证伪（`pre` 变严或 `post`/`inv` 变松，契约承诺弱化） | 列出下游 VDM 与 `behavior` |
| `equivalent` | 双向均证毕，或 0 参数 `value` 精确求值相等 | `null` |
| `sampled-equivalent` | 双向在 QuickCheck 有限抽样（非空绑定）下均无反例，非完备证明 | `null` |
| `incomparable` | 双向均找到反例（精化格不可比），或 `value` 求值不等 | 列出下游 VDM 与 `behavior` |
| `breaking` | 定义类别、参数/返回签名、`state` 结构或 `init` 变化，或移除 `struct` 导出 | 列出下游 VDM 与 `behavior` |
| `inconclusive` | 不可抽样类型、多态/柯里化函数、显式操作体、只试了一部分候选输入、没有运行或空绑定 | 保守列出下游 VDM 与 `behavior` |
| `precisification-resolved` | 移除某 `precisification`（设计空间收敛） | `null` |
| `precisification-added` | 新增某 `precisification`（新增开放候选分支） | `null` |
| `added` / `removed` | 新增或删除模块及导出定义 | `added`: `null`；`removed`: 列出下游 |

- **判定法则与抽样边界**：`explicit function` 视作 `post RESULT = <body>` 纳入统一精化判定，且仅在新旧类型 `inv` 均成立的输入（`state_before`/`state_after`/`result`/`value`）上搜索反例。
- **比较范围**：`ssot changes` 仅比较 VDM 定义与 `precisification` 集合，不比较 LikeC4 与 Quint 源码内容；省略 `--precisification`/`--prec` 时自动覆盖两侧出现的全部 `precisification`。

## CLI-5 全量诊断 ID 索引（68 项）

以下 6 张表与 `skills/ssot/scripts/src/diag.ts` 的全部 68 项 `RuleId` 及 `Carrier` 一一对应。

### CLI-5.1 编译与 `precisification`（7 项）

| 诊断 ID | Carrier | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|---|
| `compile.c4` | `likec4` | error | LikeC4 编译错、图标集非法（非 `tech`/`bootstrap`/`aws`/`azure`/`gcp` 且非 http(s)）或图标不存在 | `ssot-write-level` / `ssot-write-deploy` |
| `compile.vdm` | `vdm` | error / warning | VDMJ 语法/类型错、`init` 求值失败或 VDM 投影/PO/looseness 枚举失败 | `ssot-write-theory` / `ssot-write-contract` |
| `compile.quint` | `quint` | error | Quint 编译错、模块名不符文件名或生成文件类型错 | `ssot-write-behavior` |
| `precisification.name` | `precisification` | error | `@<precisification>` 命名非法、分支名冲突或为 `requirements.md` 建变体 | 对应写作 skill（`requirements@*` 归 `ssot-requirement`） |
| `precisification.duplicate-variant` | `precisification` | warning | 变体与同组共用文件或另一变体内容相同（`READ-1.3`） | 对应写作 skill |
| `precisification.partial-coverage` | `precisification` | warning | 文件组无共用文件且未覆盖全部 `precisification`，部分分支 `materialize` 后缺该文件（`READ-1.3`） | 对应写作 skill |
| `precisification.cartesian-product` | `precisification` | error / warning | 多个独立分歧点相乘成一组 `precisification`（允许缺少部分组合）；3 个以上选择或超过 6 个 `precisification` 为 error，且不展开任何分支（`READ-1.3`） | `ssot-judge` / 用户 `resolve` |

### CLI-5.2 结构与词表（9 项）

| 诊断 ID | Carrier | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|---|
| `struct.kinds` | `likec4` | error | 使用 `actor`/`system`/`container`/`store`/`component` 之外的种类，或声明带种类关系 | `ssot-write-level` |
| `struct.nesting` | `likec4` | error | 违反 C4 严格嵌套层级（如 `store` 展开、`component` 不在 `container` 下） | `ssot-write-level` |
| `struct.external` | `likec4` | error | `#external` 标在非顶层 `system` 上；外部系统含子元素但本设计 `system` 内无元素与其部件直接有关系；外部宿主部件带 `#contract` | `ssot-write-level` |
| `struct.group` | `likec4` | error | `metadata group` 为空/非字符串，或同组元素不共享同一父元素 | `ssot-write-level` |
| `struct.code-ref` | `likec4` | error | `metadata codeRef` 标在 `actor`、`#external` `system` 或其部件上，或值为空串/含空白项 | `ssot-write-level` |
| `struct.layering` | `likec4` | error | `#business` 标在 `actor` 上，或在已带 `#business` 的祖先下重复标注 | `ssot-write-level` |
| `struct.views` | `likec4` | error | 缺/重 `index`、含动态视图、含样式/布局规则、元素遗漏/泄露、跨宿主边界关系的对方部件上提成顶层框或以 `component` 出现在容器图、视图不配对 | `ssot-write-level`（部署视图归 `ssot-write-deploy`） |
| `struct.ids` | `likec4` | error | `#contract` 元素或其祖先的标识段不满足 `^[A-Za-z][A-Za-z0-9]*$` | `ssot-write-level` |
| `struct.vocab-leak` | `likec4` | error | LikeC4 种类、标签或非 `group`/元素 `codeRef` 元数据泄漏 VDM/Quint 标识符 | `ssot-write-level` / `ssot-write-deploy` |

### CLI-5.3 需求清单（5 项）

| 诊断 ID | Carrier | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|---|
| `requirement.format` | `requirement` | error | `requirements.md` 编号重复、格式错、`allocation target` 非法或摘录不在原文内 | `ssot-requirement` |
| `requirement.allocation` | `requirement` | error | `traceability allocation` 与载体 `REQ-*` 注释锚点不匹配，或引用未知编号 | `ssot-requirement` / 对应写作 skill |
| `requirement.anchor` | `requirement` | error | `vacuous tagging`：`REQ-*` 贴在无 `inv` 的 `= token` 或无 `pre`/`post` 的 `is not yet specified` 上 | `ssot-write-theory` / `ssot-write-contract` |
| `hint.requirement-unallocated` | `requirement` | info | `requirements.md` 中某条需求下无任何 `traceability allocation` 行 | `ssot-requirement` |
| `hint.requirement-unformalized` | `requirement` | info | `requirements.md` 中某片段分配为 `unformalized` | `ssot-requirement` |

### CLI-5.4 理论、契约与生成链（16 项）

| 诊断 ID | Carrier | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|---|
| `theory.module` | `vdm` | error | `theory` 文件名/模块名非法、与契约或保留名冲突，或声明 `state`/`operations` | `ssot-write-theory` |
| `contract.module` | `vdm` | error | `#contract` 元素非叶子、缺 `contract/<fqn>.vdmsl`、孤立文件或模块名不符 | `ssot-write-contract`（非叶子归 `ssot-write-level`） |
| `vdm.import-cycle` | `vdm` | error | VDM `theory`/`contract` 模块间 `import` 成环，阻断 `.gen/contract.qnt` 生成 | `ssot-write-theory` / `ssot-write-contract` |
| `contract.layering` | `vdm` | error | `theory` import `contract`，或基础 `contract` import `#business` `contract` | `ssot-write-theory` / `ssot-write-contract` |
| `contract.body` | `vdm` | error | 显式 VDM 函数或操作体含命令式结构（局部 `dcl`、赋值或循环） | `ssot-write-theory` / `ssot-write-contract` |
| `po.failed` | `vdm` | error | `PO` 找到反例，诊断给出反例绑定 | `ssot-write-theory` / `ssot-write-contract` |
| `po.inconclusive` | `vdm` | info / warning | `PO` 未证明也无反例：`exhausted`、`partial` 或 `not run`（`epistemic unknown`）；`partial`/`not run` 且 `cases` 未覆盖全部 `variant` 时为 warning | 评审与对应写作 skill 判断 |
| `po.blocked` | `vdm` | warning | 本模块或其 `import` 的模块有模型 error，未运行 `PO`、抽样与 looseness；诊断写明根因与 `import` 链 | 先修所列根因 error |
| `spec.implicit` | `vdm` | error | 表达式直接调用 `implicit function`（无执行体，应改用 `post_<fn>`） | `ssot-write-theory` / `ssot-write-contract` |
| `spec.arity` | `vdm` | error | 函数或操作平铺参数总数超出 `arity` limit（`> 4`），需收拢为 `record` | `ssot-write-theory` / `ssot-write-contract` |
| `spec.illegal-states` | `vdm` | error / warning / info | 同一对象的字段组合有一部分被 `inv` 排除：非法多于合法为 error，否则 warning，`record` 内的普通集合划分为 info；改为 `union type` | `ssot-write-theory` / `ssot-write-contract` |
| `spec.split-record` | `vdm` | warning | 多张映射的键恒相同，且无显式 `ext wr` 只写其中一部分的操作；合为一个 `map Id to <record>` | `ssot-write-theory` / `ssot-write-contract` |
| `gen.unmappable` | `vdm` | error / warning | VDM 类型、初态或导出操作签名无法执行 Quint `lowering`（无 `contract` 模块时为 warning） | `ssot-write-theory` / `ssot-write-contract` |
| `gen.names` | `vdm` | error | 生成 Quint 标识符冲突（如类型名 `Call`、参数名 `result` 或重名） | `ssot-write-theory` / `ssot-write-contract` |
| `gen.function` | `vdm` | info | `explicit function`/常量未 lower 至 Quint（含仅由 QuickCheck 验证的 `law_*`） | 评审与对应写作 skill 判断 |
| `gen.stale` | `gen` | error | `.gen/structure*.json` 或 `.gen/contract*.qnt` 缺失或落后于源文件 | `.gen/structure*` 归 `ssot-write-level`；`.gen/contract*` 归 `ssot-write-contract`（`global`） |

### CLI-5.5 行为与回放（19 项）

| 诊断 ID | Carrier | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|---|
| `behavior.names` | `quint` | error | Quint 声明与 VDM 类型/状态/操作/函数重名 | `ssot-write-behavior` |
| `behavior.spec` | `quint` | error | 无可运行 `behavior` 模块、缺 `val safety` 或 `safety` 非无参状态谓词 | `ssot-write-behavior` |
| `behavior.witness` | `quint` | error | 缺 `val witness*`、`maxSteps_<w>` 非正整数 `pure val`、初态即达标或定向模拟未到达 | `ssot-write-behavior` |
| `behavior.call` | `quint` | error | 缺/多 `contract::Call` 状态变量，或在非对应 `Call variant` 下改动 `contract state variable` | `ssot-write-behavior` |
| `behavior.assume` | `quint` | error | `behavior` 模块声明了 `assume`（须改用显式环境动作与状态转移） | `ssot-write-behavior` |
| `behavior.init` | `quint` | error | Quint `init` 未直接用 `<M>::initial` 初始化 `contract state variable` | `ssot-write-behavior` |
| `behavior.participant` | `quint` | error | `participant_<id>` 非法、动作未归属/重归属、`step` 形态非法或 `epoch_<id>` 非整数变量别名 | `ssot-write-behavior` |
| `behavior.dead-action` | `quint` | error | `step` 分发的具名动作在模拟与 witness 轨迹中 0 次命中（`dead action`） | `ssot-write-behavior` |
| `behavior.nonlocal-read` | `quint` | warning | `participant` 的动作直读其全部动作从未调用过的契约 `state`（按 `participant` 端口边界判定，每处动作与契约各报一条） | `ssot-write-behavior` / 行为评审 |
| `behavior.run` | `quint` | error | Quint 模拟失败、违反 `val safety` 或定向 witness 搜索触发违例 | `ssot-write-behavior` |
| `replay.initial` | `quint` | error | 回放轨迹初态（第 0 步）不等于 VDM `state init` 初值 | `ssot-write-behavior` |
| `replay.pre` | `quint` | error | 回放调用时 VDM `pre_<op>` 为假或前置/构造错 | `ssot-write-behavior` |
| `replay.post` | `quint` | error | 回放调用时 `pre` 成立但 VDM `post_<op>` 为假 | `ssot-write-behavior` |
| `replay.inv` | `quint` | error | 回放过程中违反 VDM 类型 `inv` 或 `state inv` | `ssot-write-behavior` |
| `replay.frame` | `quint` | error | 违反 `frame condition`：改动了 `ext rd` 或未声明 `ext wr` 的 `state field` | `ssot-write-behavior` |
| `replay.fn-graph` | `quint` | error | `FnGraph_<fn>` 变量在中途改变，或条目违反 `pre`/`post`/显式函数值 | `ssot-write-behavior` |
| `replay.eval` | `quint` | error | 回放求值发生 VDMJ 运行错或返回非布尔值 | `ssot-write-behavior` |
| `replay.incomplete` | `quint` | error | 轨迹 Quint 值无法转回 VDM 回放，或缺失对应 `<M>::<State>` 变量 | `ssot-write-behavior` |
| `replay.outcome` | `quint` | info | 返回 `union type` 的导出操作在轨迹中命中的 `result variant` 计数与未覆盖项 | `ssot-write-behavior` / 行为评审 |

### CLI-5.6 提示、`underspecification` 与运行时资源（12 项）

| 诊断 ID | Carrier | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|---|
| `resource.deadline` | `runtime` | warning | Quint 模拟、witness 搜索或 VDM looseness 枚举超出 `--deadline`（无 error 时退 `3`） | 调大 `--deadline` 或降采样重跑 |
| `spec.loose` | `vdm` | info | 隐式操作/函数在相同输入状态下存在 `non-uniqueness witness pair`（`semantic underspecification`） | 评审确认是否为有意留出的自由 |
| `spec.loose-incomplete` | `vdm` | info | looseness 搜索达枚举上限（`inputs`/`searches`/`results`）未找到多解 | 评审用 `ssot eval` 构造同输入两结果核对 |
| `hint.export` | `vdm` | info | 导出定义无 VDM import、无 Quint 引用且无外部/actor 连入 | 评审确认是否冗余导出 |
| `hint.single-business` | `vdm` | info | 非 `#business` 基础定义仅被单个 `#business` 模块引用 | 评审确认是否属单业务泄漏 |
| `hint.struct-unread` | `vdm` | info | `struct` 导出类型无外部 `eliminator`/`projection` 消费字段或 `variant` | 评审确认是否退回 `opaque type` |
| `hint.string` | `vdm` | info | 导出类型结构含无约束字符串（`seq of char` / `seq1 of char`） | 评审确认是否改用 `token` 或具体结构 |
| `hint.sampled` | `vdm` | info | 类型 `inv`、`state inv`、`pre` 或 `post` 在 QuickCheck 抽样中恒真或恒假 | 评审确认是否退化或不可满足 |
| `hint.state-unused` | `vdm` | info | `state field` 从未被任何操作写入，或从未被操作/`inv` 读取 | 评审确认是否冗余状态 |
| `hint.no-ext` | `vdm` | info | 隐式操作未声明 `ext` `frame condition` 子句 | 评审确认是否漏写读写边界 |
| `hint.unstated-relation` | `vdm` | info | `state` 中同一身份的字段之间 `inv` 未写任何关系 | 评审确认是漏写还是确实独立 |
| `hint.unjudged-inv` | `vdm` | info | `inv` 关联同一对象的多个字段，但工具读不出允许哪些组合 | 评审判断是否该写成 `union type` |
