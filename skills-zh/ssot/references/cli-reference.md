# SSoT CLI 调用约束与诊断归属

用法、选项、退出码、临时目录与信号以 `ssot --help` 与 `ssot <cmd> --help` 为准，命令清单见 `ORCH-3`，诊断处置见 `SSOT-5`。

## CLI-1 调用约束

- **命令入口**：`ssot` 是预编译程序，由零参数 `npx github:mouriya-s-lab/SSoT` 或 `install.sh` 装到 `~/.local/bin/ssot` 并同步全部 20 份全局 skill（`SETUP-1`..`SETUP-3`）。
- **先查帮助**：首次使用某命令或选项前，先运行 `ssot <cmd> --help`。
- **被拒即改命令**：参数被拒时以 `2` 退出且不输出诊断；按 `usage error:` 行或 JSON `usage-error` 改命令重跑，不改设计。
- **git 保护被拒**：打印 `refused:`（`eval` 输出 JSON `kind: "refused"`）并以 `2` 退出时，设计不在 git 工作树内或被 git 忽略；按 `SSOT-0` 取得授权，不改命令重试。

## CLI-2 退出码的编排处置

| 情形 | 处置 |
|---|---|
| `check` 或 `status` 退 `3` | 如实报告，可调大 `--deadline` 重跑 |
| `check` 退 `2` | `usage-error` 或 `--view` 视图 id 不存在；改命令 |
| `render` 退 `1` | LikeC4 编译或结构规则失败（或导出图为空），交 `ssot-write-level` / `ssot-write-deploy`；`struct.view-size` 走 `READ-6` |
| `eval` 退 `2` 或 `1` | `2` 改表达式或参数；`1` 先查规格编译或 VDMJ 求值报错 |
| `explain check` 退 `1` | 有 `missing`/`stale`/`orphaned`、`explain.jargon` 违例，或 `@same-as` 类型业务名不一致，派 `ssot:presenter` |
| `diff` 退 `2` 且列出未提交文件 | 主会话先 `git commit`，再重派 `ssot:presenter`；其余情形由它按 `PRES-4` 处理 |
| 多 `precisification` 的 `check` | 退出码取各 `precisification` 中最重者，逐个核对结论行与跨分支标注（`READ-4`） |

## CLI-3 `ssot changes` 精化格定类与影响传播

`ssot changes <design> --base <rev> [--json] [--precisification <name> | --prec <name>]` 对比 `<rev>` 与当前工作区，将全部变化归入 11 类（12 个英文 `ChangeKind` 枚举）：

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
| `concept-relation` | 类型的概念关系标注（`VDM-3`）有增删；同时改了定义时，定义另列一条 | `null` |
| `added` / `removed` | 新增或删除模块及导出定义 | `added`: `null`；`removed`: 列出下游 |

- **判定法则与抽样边界**：`explicit function` 视作 `post RESULT = <body>` 纳入统一精化判定，且仅在新旧类型 `inv` 均成立的输入（`state_before`/`state_after`/`result`/`value`）上搜索反例。
- **比较范围**：`ssot changes` 仅比较 VDM 定义、类型的概念关系标注与 `precisification` 集合，不比较 LikeC4 与 Quint 源码内容；省略 `--precisification`/`--prec` 时自动覆盖两侧出现的全部 `precisification`。

## CLI-4 全量诊断归属（76 项）

触发条件与位置以报错原文为准。需要判断方法的诊断另见 `SSOT-5`、`VDM-7`、`QNT-6` 与 `READ-1.3`。

| 归属 | 诊断 |
|---|---|
| `ssot-write-level`（部署视图与节点归 `ssot-write-deploy`） | `compile.c4`、`struct.kinds`、`struct.nesting`、`struct.external`、`struct.group`、`struct.code-ref`、`struct.layering`、`struct.views`、`struct.ids`、`struct.vocab-leak` |
| 用户决定拆分或授权不拆（`READ-6`） | `struct.view-size` |
| 拥有该模块的 `ssot-write-theory` / `ssot-write-contract` | `compile.vdm`、`vdm.import-cycle`、`contract.layering`、`contract.body`、`spec.implicit`、`spec.arity`、`spec.illegal-states`、`spec.split-record`、`spec.concept-relation`、`po.failed`、`gen.unmappable`、`gen.names`、`requirement.anchor` |
| `ssot-write-theory` | `theory.module` |
| `ssot-write-contract` | `contract.module`（`#contract` 标在非叶子上归 `ssot-write-level`） |
| `.gen/structure*` 归 `ssot-write-level`（`index`）；`.gen/contract*` 归 `ssot-write-contract`（`global`） | `gen.stale` |
| `ssot-write-behavior` | `compile.quint`、`behavior.names`、`behavior.spec`、`behavior.witness`、`behavior.call`、`behavior.assume`、`behavior.init`、`behavior.participant`、`behavior.anchor`、`behavior.dead-action`、`behavior.concept-mix`、`behavior.run` |
| `ssot-write-behavior` | `replay.initial`、`replay.pre`、`replay.post`、`replay.inv`、`replay.frame`、`replay.fn-graph`、`replay.eval`、`replay.incomplete` |
| `ssot-requirement` | `requirement.format`、`hint.requirement-unallocated`、`hint.requirement-unformalized`；`requirement.allocation`（锚点错归对应写作 skill） |
| 对应载体的写作 skill（`requirements@*` 归 `ssot-requirement`） | `precisification.name`、`precisification.duplicate-variant`、`precisification.partial-coverage` |
| 用户 `resolve`，或 `ssot-judge` 重判 | `precisification.cartesian-product` |
| 先修所列根因 error | `po.blocked` |
| 调大 `--deadline` 或降采样重跑 | `resource.deadline` |
| 评审逐条判断，确有问题交对应写作 skill | `behavior.nonlocal-read`、`replay.outcome`、`po.inconclusive`、`gen.function`、`spec.loose`、`spec.loose-incomplete` |
| 评审逐条判断，确有问题交对应写作 skill | `hint.export`、`hint.single-business`、`hint.struct-unread`、`hint.string`、`hint.sampled`、`hint.state-unused`、`hint.no-ext`、`hint.unstated-relation`、`hint.unjudged-inv`、`hint.concept-homonym`、`hint.concept-relation`、`hint.concept-flow`、`hint.participant-anchor` |
