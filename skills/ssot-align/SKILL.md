---
name: ssot-align
description: 已有 SSoT 设计目录需按现行规范与工具对齐升级时使用：只看设计产物本身、不查 SSoT 历史也不读业务代码，先判遮蔽与硬错误，再按六维检出语义与呈现漂移，输出单向链切片任务单、全量盲审闭环与待拍板项；只报告不修改。与三大载体手册同读，先读 ssot。
hide: true
---

# ssot-align：已有 SSoT 产物的现行规范对齐

面对已经存在的 SSoT 设计目录（如 SSoT 规范或工具更新后，或怀疑设计已偏离现行规范时），仅对照磁盘上的 `<design>` 产物、当前手册与当前 `ssot` 工具做声明式盘点与升级路由，输出按单向链排序的切片任务单与全量盲审闭环。

| 项 | 内容 |
|---|---|
| 输入 | `<design>` 设计目录路径；可选局部范围（默认全设计） |
| 可读 | `<design>/` 全部产物（`requirements.md`、`structure/`、`theory/`、`contract/`、`behavior/`、`.gen/`、`explain/`）；本卡、`ssot`、`ssot-c4`、`ssot-vdm`、`ssot-quint` 与参考手册；禁读业务代码、旧非 SSoT 文档与 SSoT 仓库历史 |
| 可改 | 无（所有改动交回对应写作与需求 skill 在单切片边界内执行） |
| 可运行 | `ssot check <design>`、`ssot explain check <design> --json`、`ssot render <design>`（多解释按 `READ-3` 传 `--reading`）；对齐前后在目标 git 仓库运行 `git rev-parse HEAD` 与 `ssot changes --base` |
| 输出 | 纯产物对齐报告：盘点与遮蔽状态、解遮蔽队列、六维对齐任务单 `{skill, scope, reason}`、全量盲审切片表、呈现待同步项与待拍板清单（见 `ALN-5`） |
| 上抛 | 发现旧设计把未选定决策写死或压平、需求与载体矛盾且无出处可判，或需重判建模落点时，按归属交用户拍板或 `ssot-judge` |

> [!WARNING]
> 1. **只看产物、禁查 SSoT 历史**：严禁读取或依赖 SSoT 自身 git 历史、版本日志或旧版假设；唯一依据是 `<design>` 现有产物对照当前手册与 `ssot` 工具。
> 2. **只读不改与隔离红线**：严禁创建、修改或删除任何文件（含 `.gen/` 与 `explain/`）；严禁读取业务代码、测试、配置或旧非 SSoT 文档。
> 3. **不代拍板、不代盲审**：不替用户在模糊点或来源冲突间拍板，也不替代 `ssot:reviewer` 的全量盲审放行。

## ALN-1 产物盘点与遮蔽门禁

1. **记起点**：先运行 `git rev-parse HEAD` 记下本次对齐起点（仅用于对齐后核对改动，不翻阅任何历史提交）。设计目录不在 git 仓库内时 `ssot` 命令一律拒绝运行，停下按 `SSOT-0` 向用户说明并取得授权。
2. **纯产物清点**：扫描 `<design>/` 实有目录与文件，列出全部 `@<解释名>` 解释变体，以及不属于现行布局（`requirements.md`、`structure/`、`theory/`、`contract/`、`behavior/`、`.gen/`、`explain/`）的遗留或孤立文件（旧说明文档、孤立 `.vdmsl`/`.qnt`、陈旧 `.gen/*@*`）。
3. **只读探活**：运行 `ssot check <design>`（设充足 `--deadline`）与 `ssot explain check <design> --json`。**存在波次 1 遮蔽时跳过 `ssot render`**（`render` 仅编译 LikeC4，不检验 `.gen/` 磁盘新鲜度，绝不可代替 `check` 的解遮蔽门禁）；无遮蔽时按需运行 `ssot render <design>` 核查 C4 逻辑视图与部署视图导出完整度（无 `--deadline`，须预留足够外部超时，查完清理默认临时输出）。
4. **超时与遮蔽门禁**：
   - `check` 以 `3`（`resource.deadline`）退出时，标明“验证未做完”并调大 `--deadline` 重跑，不得视作零错误放行。
   - 若存在遮蔽下游的硬错误（`reading.name`、上层 `compile.*`、`struct.*`、`theory.module`/`contract.module` 或 `gen.fresh`），先输出波次 1 解遮蔽队列，并在 `ALN-5` 交付模板「波次 2」分项仅标注「预检发现 + 重入待补项」（如重算后的 `.gen/` 消费与 `replay.outcome`）；**待波次 1 清零后，再次运行本卡进入完整 `ALN-2`**（不保存过程状态）。

波次 1 解遮蔽与硬错误严格按单向链自上而下排序：

| 顺序 | 硬错误类别 | 路由目标 |
|---|---|---|
| 1 | `reading.name` | 对应载体写作 skill（`requirements@*` 归 `ssot-requirement`） |
| 2 | `compile.c4`、`struct.*`、`vocab.slots` | `ssot-write-level` / `ssot-write-deploy` |
| 3 | `.gen/structure*.json` 的 `gen.fresh` | `ssot-write-level`（`scope: index`，仅跑 `ssot gen`） |
| 4 | 理论层 error（`compile.vdm`、`theory.module`、`contract.imports/layering/body/po`、`spec.implicit/arity/po-space`） | `ssot-write-theory` |
| 5 | 契约层 error（`compile.vdm`、`contract.*`、`spec.implicit/arity/po-space`、`gen.unmappable`、`gen.names`） | `ssot-write-contract` |
| 6 | `.gen/contract*.qnt` 的 `gen.fresh` | `ssot-write-contract`（`scope: global`，仅跑 `ssot gen`） |
| 7 | 行为层 error（`compile.quint`、`behavior.*`、`replay.*`） | `ssot-write-behavior` |
| 8 | 需求硬错误（`requirement.format`、`requirement.answer`、`requirement.anchor`） | `ssot-requirement` / 对应写作 skill |

## ALN-2 六维纯产物规范对齐审计

在下游无遮蔽（`error = 0` 或受查层均已完整编译、模拟与回放）后，逐维检查工具未必报 `error` 的规范漂移：

| 维度 | 纯产物检查要点 | 路由归属 |
|---|---|---|
| 1. 需求与锚点（`SSOT-2`） | 查 `hint.requirement-unanswered`；查 `structure/*.c4` 是否偷写 `REQ-*`；查载体 `REQ-*` 是否贴在空占位或泛滥贴在无关定义上；核对归属行与锚点能否双向对应 | `ssot-requirement`（补片段与归属）+ 对应 `ssot-write-*`（修锚点与回答方） |
| 2. 跨层去重与生成消费（`VDM-4`、`QNT-3`） | 比对 `.gen/contract*.qnt` 已生成的 `pure def`/`pure val`/`Model_<f>` 与 `behavior/*.qnt` 的手写定义，揪出已生成却仍手写的副本；逐条分流 `gen.function`（微调 VDM 使之可翻译、接线改用 `Model_<f>` 或合理保留） | `ssot-write-behavior`（删副本直调生成定义或改模型表）；必要时 `ssot-write-theory` / `ssot-write-contract` |
| 3. 层级边界、过度建模与反凑数 | 查 C4 是否为纯值代数捏造假元素/`#theory` 或过度拆出 CRUD `component` 图；查 `theory/`/`contract/`/`behavior/` 是否存在无 `REQ-*` 且无通过深入三问可证伪担心的冗余模块或过度展开（禁凭模块头自证）；查 `theory/` 是否塞单持有者定义（`hint.single-business`）、端口是否收自报布尔标志、`state`/行为 `var` 是否藏进度字段 | `ssot-judge`（重判或删模块）、`ssot-write-level`、`ssot-write-theory`、`ssot-write-contract`、`ssot-write-behavior` |
| 4. 四种状态与模糊点（`SSOT-1`、`READ-2`） | 审 `spec.loose`、`token`、`is not yet specified`、隐式定义、无来源显式函数体与行为每步 `nondet`：实现者自由错写成每步 `nondet` 交行为改 `Model_<f>`；无法从需求与承诺边界判定是否未选定的项收入待拍板；核对已有 `@<解释名>` 变体独立完整且仅在模糊点不同 | `ssot-write-behavior`（改 `Model_<f>`）；未选定或疑似压平项交**用户**拍板 |
| 5. `info` 归组与漏检红线 | 按切片归组 `hint.export`/`struct-unread`/`string`/`sampled`/`state-unused`/`no-ext`、`po.unknown`、`replay.outcome`；抽查工具不检红线：`ext wr` 在 `post` 各 `or` 分支漏约束、单条 `safety` 合取项缺对应 `witness*`、显式函数缺期望语义注释或注释与定义矛盾 | 明确违规交对应 `ssot-write-*`；判断类 `info` 留给 `ALN-4` 全量盲审 |
| 6. 注释三层与呈现侧车（`SERVE-3`、`GLOS-1`） | 查功能性注释（VDM `state` 上 `-- <说明>`、Quint `participant_*` 泳道名与 `safety`/`witness*` 说明）；查长篇读者讲解与 `GLOS-1` 禁用术语（行为头部 `// 盒子：` 分隔符按工具契约保留）；`explain check` 查新鲜度并另扫 `explain/**/*.json` 对照载体 `REQ-*` 链接缺口 | 载体注释随对应 `ssot-write-*` 修正；`explain/` 延至 `ALN-4` 末尾同步 |

## ALN-3 依赖波次与路由准则

- **按单向链排波次**：波次 2 任务单按 `结构/部署` → `需求归属（先立片段）` → `理论` → `契约` → `.gen/contract*` → `行为` 排定先后；涉及拆合元素、去 `#contract` 或理论/契约归属变更的项，先交 `ssot-judge` 重判落点再进写作切片。
- **同层并行、跨层等绿**：同一层内互不相交且无 `import` 依赖的切片可并行交接；下游依赖上游导出或 `.gen/` 产物时，须待上游零 `error` 后再启动。
- **修法先问出处**：任务单 `reason` 只写精确文件位置、违背事实与来源依据；无需求或担心支撑的定义交写作切片删减或退回 `token`，绝不为消 `info` 捏造元素、导出或守卫。
- **遗留杂项分流**：陈旧 `.gen/*@*` 交 `ssot gen` 清理；孤立 `explain/` 留到 `ALN-4` 由 `ssot explain prune` 清理；混入 `<design>/` 的非 SSoT 旧文档单列清单交用户确认移出。
- **待拍板项面向用户写作**：`ALN-5` 交付模板「需用户拍板清单」必须用自然业务语言写给用户读——讲清真实场景、当前设计实际做法与各候选方案的行为差别（可用 `1A`/`2B` 编号速答），严禁堆砌 VDM/Quint 内部标识符、枚举名或源码行号。

## ALN-4 语义守恒、全量盲审与呈现收口

全部对齐切片落地后，按顺序完成三步收口（不得跳步）：

1. **语义守恒检查**：运行 `ssot changes <design> --base <ALN-1 起点>`（`CLI-4`）。已有资产对齐的 VDM 改动正常应以 `等价` 或预期 `精化` 为主；凡出现非预期 `放宽`、`重划` 或 `删除`，立即核查是否误改规格并修正后再推进。
2. **全量盲审放行**：无论切片本次是否修改，对 `<design>` 全部 C4 逻辑视图与部署视图、全部理论模块、全部契约模块与全部行为模块，按 `SSOT-7` 逐切片派发 `ssot:reviewer` 执行对应 `ssot-verify-*` 盲审（多解释按 `READ-4` 逐解释给材料盲审：结构导 C4 图，其余交设计目录与诊断）。发现的 `阻塞` 项（含过度建模删减项）接回对应写作 skill 或 `ssot-judge` 处置复检，直至全库零 `阻塞`。
3. **呈现层同步**：全部形式载体通过全量盲审后，再按 `SERVE-4` 依次执行 `ssot explain check <design> --json` → `write` → `prune`，补齐缺失与过期讲解及定制 Gherkin 并清理孤立侧车，随后刷新预览页。

## ALN-5 交付模板与自查检查单

交付前逐项勾选：

- [ ] 仅依据 `<design>` 现存产物与当前手册/工具审计，未查阅 SSoT 自身 git 历史、业务代码或旧非 SSoT 文档
- [ ] 未创建、修改或删除任何文件（含 `.gen/` 与 `explain/`）
- [ ] 已如实标注遮蔽状态（存在遮蔽时已标明需解遮蔽后重入本卡，未将 `resource.deadline` 视作通过）
- [ ] 全部对齐项均已拆为按单向链排序的 `{skill, scope, reason}`；未选定项均已用业务白话写入待拍板清单（未堆砌内部标识符与源码行号）
- [ ] 已给出覆盖全库的盲审切片表，并将 `explain/` 同步推迟至全量盲审之后

```markdown
### 1. 产物盘点与遮蔽状态
- 对齐起点提交：`<git rev-parse HEAD>`
- 实有产物清点：`structure`=`<n>` / `theory`=`<n>` / `contract`=`<n>` / `behavior`=`<n>` / 解释变体=`<列表或无>` / 遗留杂项=`<列表或无>`
- 工具检查状态：`ssot check` 退出码=`<0/1/2/3>`，遮蔽层=`<无 / 列出被遮蔽层及原因>`；`ssot explain check` 汇总=`<fresh/stale/missing/orphaned/optionalMissing>`
- 是否需先解遮蔽再重入：`是（先清波次 1 后重跑 ssot-align；下方波次 2 任务单为预检发现与重入待补项）/ 否（已进入六维全量对齐）`

### 2. 波次 1：解遮蔽与硬错误清零队列
- <无 / 按单向链顺序逐条写：{skill, scope, reason}>

### 3. 波次 2：六维规范对齐任务单（遮蔽态标明「预检发现 + 重入待补项」）
- 波次执行序（按 `ALN-3` 合并同切片改动，含 `.gen/contract*` 重生成节点）：`<需求/落点 → 理论 → 契约 → ssot gen → 行为>`
- 1. 需求与锚点：<无 / {skill, scope, reason}>
- 2. 跨层去重与生成消费：<无 / {skill, scope, reason}>
- 3. 层级边界与反凑数：<无 / {skill, scope, reason}>
- 4. 四种状态与模糊点（可确定修法部分）：<无 / {skill, scope, reason}>
- 5. `info` 归组与漏检红线：<无 / {skill, scope, reason} 与转交盲审的 info 摘要>
- 6. 载体注释修正：<无 / {skill, scope, reason}>

### 4. 全量盲审切片表（对齐改动落地并完成 `ssot changes --base` 后执行）
- `ssot-verify-structure`：`<全部逻辑视图与部署视图 id>`
- `ssot-verify-theory`：`<全部理论模块名>`
- `ssot-verify-contract`：`<全部 #contract 元素 fqn>`
- `ssot-verify-behavior`：`<全部行为模块名>`

### 5. 呈现层待同步项（全量盲审通过后执行）
- `explain/`：`missing`=`<n>` / `stale`=`<n>` / `orphaned`=`<n>` / `optionalMissing`=`<n>`；扫描 `explain/**/*.json` 检出缺 `REQ-*` 链接或需重写模块=`<列表或无>`

### 6. 需用户拍板清单（面向人可读：用业务白话写，禁堆砌内部标识符与源码行号）
- <无 / 按编号逐题写：一句话业务问题、当前设计的实际行为、A/B/C 候选方案的真实后果差别（附速答编号）>
```
