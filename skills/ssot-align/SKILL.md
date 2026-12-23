---
name: ssot-align
description: "已有 SSoT 设计目录按现行规范与工具对齐升级时使用：只看设计产物本身、不查 SSoT 历史也不读业务代码，先判 upstream compile gating 与 blocking error diagnostics，再做 6-dimension conformance audit，输出 top-down DAG 切片任务单、全量 context-isolated review 闭环与待拍板项；只报告不改文件。与三大载体手册同读，先读 ssot。"
hide: true
---

# ssot-align：已有 SSoT 产物的现行规范对齐

面对已有 SSoT 设计目录，仅对照磁盘 `<design>` 产物、当前手册与当前 `ssot` 工具做声明式盘点与升级路由，输出按 `top-down DAG` 排序的切片任务单与全量 `context-isolated review` 闭环。

| 项 | 内容 |
|---|---|
| Input | `<design>` 设计目录路径；可选局部范围（默认全设计） |
| Read | `<design>/` 全部产物（`requirements.md`、`structure/`、`theory/`、`contract/`、`behavior/`、`.gen/`、`explain/`）；本卡、`ssot`、`ssot-c4`、`ssot-vdm`、`ssot-quint` 与参考手册；禁读业务代码、旧非 SSoT 文档与 SSoT 仓库历史 |
| Write | 无（形式改动交对应写作与需求 skill 在单切片边界内执行；`explain/` 同步待形式评审通过后交主会话派发 `ssot:presenter`） |
| Run | `ssot check <design>`、`ssot explain check <design> --json`（只读）、`ssot render <design>`（多 `precisification` 按 `READ-3` 传 `--precisification <name>` / `--prec <name>`）；对齐前后运行 `git rev-parse HEAD` 与 `ssot changes --base` |
| Output | 纯产物对齐报告：盘点与 `upstream compile gating` 状态、`compile-blocker queue`、六维对齐任务单 `{skill, target, reason}`、全量评审切片表、`annotation overlay` 待同步项与待拍板清单（见 `ALN-5`） |
| Escalate | 发现旧设计将 `vagueness` 写死或压平、需求与载体矛盾且无出处可判，或需重判建模落点时，按归属交用户拍板或 `ssot-judge` |

> [!WARNING]
> 1. **只看产物、禁查 SSoT 历史**：严禁读取或依赖 SSoT 自身 git 历史、版本日志或旧版假设；唯一依据是 `<design>` 现存产物对照当前手册与 `ssot` 工具。
> 2. **只读不改与双隔离红线**：严禁创建、修改或删除任何文件（含 `.gen/` 与 `explain/`）；严禁读业务代码、测试或旧非 SSoT 文档；严禁运行 `explain` 写入/清理命令或 `diff` 命令。
> 3. **不代拍板、不代评审**：不替用户在 `vague` 候选项或来源冲突间拍板，也不替代 `ssot:reviewer` 的全量 `context-isolated review` 放行。

## ALN-1 产物盘点与 `upstream compile gating`

1. **记起点**：先运行 `git rev-parse HEAD` 记下本次对齐起点（仅用于对齐后核对改动，不翻阅历史提交）。设计目录不在 git 仓库内时 `ssot` 一律拒绝运行，停下按 `SSOT-0` 向用户说明并取得授权。
2. **纯产物清点**：扫描 `<design>/` 实有目录与文件，列出全部 `@<precisification>` 文件，以及不属于现行布局（`requirements.md`、`structure/`、`theory/`、`contract/`、`behavior/`、`.gen/`、`explain/`、`diff/`）的遗留或孤立文件（旧说明文档、孤立 `.vdmsl`/`.qnt`、陈旧 `.gen/*@*`）。
3. **`read-only baseline check`**：运行 `ssot check <design>`（设充足 `--deadline`）与只读 `ssot explain check <design> --json`。**存在波次 1 `upstream compile gating` 时跳过 `ssot render`**（`render` 仅编译 LikeC4，不检验 `.gen/` 新鲜度，绝不可代替 `check`）；无 `upstream compile gating` 时按需运行 `ssot render <design>` 核查 C4 视图导出完整度（无 `--deadline`，须预留足够外部超时并清理临时输出）。
4. **超时与 `upstream compile gating`**：
   - `check` 以 `3`（`resource.deadline`）退出时，标明验证未完成并调大 `--deadline` 重跑，不得视作零错误放行。
   - 若存在阻断下游的 `blocking error diagnostics`（`precisification.name`、`precisification.cartesian-product`、上层 `compile.*`、`struct.*`、`theory.module`/`contract.module` 或 `gen.stale`），先输出波次 1 `compile-blocker queue`，并在 `ALN-5`「波次 2」仅标注「预检发现 + 重入待补项」；**待波次 1 清零后，再次运行本卡进入完整 `ALN-2`**（不保存过程状态）。

波次 1 `compile-blocker queue` 严格按 `top-down DAG` 自上而下排序：

| 顺序 | `blocking error diagnostics` 类别 | 路由目标 |
|---|---|---|
| 1 | `precisification.name`；`precisification.cartesian-product` 的 error | 前者归对应载体写作 skill（`requirements@*` 归 `ssot-requirement`）；后者交用户 `resolve` |
| 2 | `compile.c4`、`struct.*`、`struct.vocab-leak` | `ssot-write-level` / `ssot-write-deploy` |
| 3 | `.gen/structure*.json` 的 `gen.stale` | `ssot-write-level`（`target: index`，仅跑 `ssot gen`） |
| 4 | `theory` 层 error（`compile.vdm`、`theory.module`、`vdm.import-cycle`、`contract.layering/body`、`po.failed`、`spec.implicit/arity/illegal-states`） | `ssot-write-theory` |
| 5 | `contract` 层 error（`compile.vdm`、`contract.*`、`vdm.import-cycle`、`po.failed`、`spec.implicit/arity/illegal-states`、`gen.unmappable/names`） | `ssot-write-contract` |
| 6 | `.gen/contract*.qnt` 的 `gen.stale` | `ssot-write-contract`（`target: global`，仅跑 `ssot gen`） |
| 7 | `behavior` 层 error（`compile.quint`、`behavior.*`、`replay.*`） | `ssot-write-behavior` |
| 8 | 需求 error（`requirement.format`、`requirement.allocation`、`requirement.anchor`） | `ssot-requirement` / 对应写作 skill |

## ALN-2 `6-dimension conformance audit`

在无 `upstream compile gating`（`error = 0` 或受查层均已完整编译、模拟与回放）后，逐维检查工具未必报 `error` 的规范漂移：

| 维度 | 纯产物检查要点 | 路由归属 |
|---|---|---|
| 1. 需求与 `traceability allocation`（`SSOT-2`） | 查 `hint.requirement-unallocated`；查 `structure/*.c4` 是否偷写 `REQ-*`；查载体 `REQ-*` 是否存在 `vacuous tagging` 或滥贴；核对英文 `traceability allocation` 与锚点双向一致 | `ssot-requirement`（补片段与归属）+ 对应 `ssot-write-*`（修锚点与 `allocation target`） |
| 2. 跨层去重与 `on-demand lowering` 消费（`VDM-4`、`QNT-3`） | 比对 `.gen/contract*.qnt` 已生成的 `pure def`/`pure val`/`FnGraph_<fn>` 与 `behavior/*.qnt` 手写定义，揪出手写副本；分流 `gen.function`（调整 VDM 使之可 lower、行为改用 `FnGraph_<fn>` 或合理保留） | `ssot-write-behavior`（删副本直调 lowered 定义或改 `FnGraph_<fn>`）；必要时 `ssot-write-theory` / `ssot-write-contract` |
| 3. 层级边界、反过度建模与 `fudge factor` | 查 C4 是否为 `value algebra` 捏造假元素/`#theory` 或过度拆 CRUD `component`；查下层是否存在无 `REQ-*` 且未过 `formalization admission criteria` 的冗余模块（禁凭模块头自证）；查 `theory/` 违背 `theory-layer purity gate`（`hint.single-business`）、操作收 `fudge factor`（`caller-asserted boolean predicate`）、`state`/行为 `var` 藏进度字段 | `ssot-judge`（重判或删模块）、`ssot-write-level`、`ssot-write-theory`、`ssot-write-contract`、`ssot-write-behavior` |
| 4. `specification determinacy` 与 `precisification`（`SSOT-1`、`READ-2`） | 审 `spec.loose`、`token`、`is not yet specified`、隐式定义、无出处显式体与每步 `nondet`：`implementation-defined` 错写成每步 `nondet` 交行为改 `FnGraph_<fn>`；无法判定是否未选定项入待拍板；核对已有 `@<precisification>` 独立完整且仅在模糊点不同 | `ssot-write-behavior`（改 `FnGraph_<fn>`）；未选定或疑似压平项交**用户**拍板 |
| 5. `info` 归组与 `manual-audit-only invariants` | 按切片归组 `hint.*`、`po.inconclusive`、`replay.outcome`；抽查工具不检红线：`ext wr` 在 `post` 各 `or` 分支漏约束、单条 `safety` 合取项缺 `reachability witness`（`val witness*`）、显式函数缺期望规格注释或与体矛盾 | 明确违规交对应 `ssot-write-*`；判断类 `info` 留给 `ALN-4` 全量评审 |
| 6. 形式头指令与 `annotation overlay`（`SERVE-3`、`GLOS-1`） | 查 `.vdmsl`/`.qnt` 头指令（`-- @title:`、`// @title:`、`// @hazard:`、`// @contracts:`）、`epoch_<id>` 及源码是否混入外行中文导读；结合只读 `explain check` 查 `explain/` 新鲜度、`explain.jargon` 违禁词与 `REQ-*` 链接缺口 | 形式头指令随对应 `ssot-write-*` 修正；`explain/` 延至 `ALN-4` 交 `ssot:presenter` 同步 |

## ALN-3 依赖波次与路由准则

- **按 `top-down DAG` 排波次**：波次 2 任务单按 `structure/deploy` → `requirement（先立片段）` → `theory` → `contract` → `.gen/contract*` → `behavior` 排定先后；涉及拆合元素、去 `#contract` 或理论/契约归属变更的项，先交 `ssot-judge` 重判落点再进写作切片。
- **同层并行、跨层等绿**：同一层内互不相交且无 `import` 依赖的切片可 `parallel dispatch`；下游依赖上游导出或 `.gen/` 产物时，须待上游零 `error` 后再启动。
- **修法先问出处**：任务单 `reason` 只写精确文件位置、违背事实与来源依据；无 `REQ-*` 或 `falsifiable hazard` 支撑的定义交写作切片删减或退回 `token`，绝不为消 `info` 捏造元素、导出或守卫。
- **遗留杂项分流**：陈旧 `.gen/*@*` 交 `ssot gen` 清理；`orphaned overlay`（孤立 `explain/`）留到 `ALN-4` 由主会话派发 `ssot:presenter` 按 `ssot-present` 清理；混入 `<design>/` 的非 SSoT 旧文档单列清单交用户确认移出。
- **待用户裁决项面向用户写作**：`ALN-5`「待用户裁决清单（`human-decision`）」必须用业务自然语言写给用户读——讲清真实场景、当前设计做法与各候选方案行为差别（可用 `1A`/`2B` 编号速答），严禁堆砌 VDM/Quint 标识符、枚举名或源码行号。

## ALN-4 `refinement preservation check`、全量评审与出站呈现收口

全部对齐切片落地后，按顺序完成三步收口（不得跳步）：

1. **`refinement preservation check`**：运行 `ssot changes <design> --base <ALN-1 起点>`（`CLI-4`）。已有资产对齐的 VDM 改动正常应以 `equivalent`、`sampled-equivalent` 或预期 `refinement` 为主；凡出现非预期 `weakening`、`incomparable`、`breaking`、`inconclusive` 或 `removed`，立即核查是否误改规格并修正后再推进。
2. **全量 `context-isolated review` 放行**：无论切片本次是否修改，对 `<design>` 全部 C4 逻辑与部署视图、全部 `theory` / `contract` / `behavior` 模块，按 `SSOT-7` 逐切片派发 `ssot:reviewer` 执行对应 `ssot-verify-*`（多 `precisification` 按 `READ-4` 逐个给材料）。发现的 `blocker` 项（含过度建模删减项）接回对应写作 skill 或 `ssot-judge` 处置复检，直至全库零 `blocker`。
3. **出站呈现层同步（双向隔离）**：全部形式载体通过全量 `context-isolated review` 并提交后，由主会话按 `SSOT-7` 与 `SERVE-4` 派发独立出站子代理 `ssot:presenter`（按 `ssot-present` 工卡）同步 `<design>/explain/**`（补齐缺失/过期 `annotation overlay`、消除 `explain.jargon` 违禁词、清理 `orphaned overlay`），随后主会话常驻 `ssot serve` 自动刷新预览页。

## ALN-5 交付模板与自查检查单

交付前逐项勾选：

- [ ] 仅依据 `<design>` 现存产物与当前手册/工具审计，未查阅 SSoT 自身 git 历史、业务代码或旧非 SSoT 文档
- [ ] 未创建、修改或删除任何文件（含 `.gen/` 与 `explain/`），未运行 `explain` 写/清理或 `diff` 命令
- [ ] 已如实标注 `upstream compile gating` 状态（存在阻断时已标明先清波次 1 再重入本卡，未将 `resource.deadline` 视作通过）
- [ ] 全部对齐项均已拆为按 `top-down DAG` 排序的 `{skill, target, reason}`；未选定项均已用业务白话写入待拍板清单
- [ ] 已给出覆盖全库的 `context-isolated review` 切片表，并将 `explain/` 同步推迟至评审通过后由主会话派发 `ssot:presenter`

```markdown
### 1. 产物盘点与 Upstream Compile Gating 状态
- 对齐起点提交：`<git rev-parse HEAD>`
- 实有产物清点：`structure`=`<n>` / `theory`=`<n>` / `contract`=`<n>` / `behavior`=`<n>` / `@<precisification>`=`<列表或无>` / 遗留杂项=`<列表或无>`
- 工具检查状态：`ssot check` 退出码=`<0/1/2/3>`，被阻断层=`<无 / 列出层及原因>`；`ssot explain check` 汇总=`<fresh/stale/missing/orphaned/jargon>`
- 是否需先清 compile-blocker queue 再重入：`是（先清波次 1 后重跑 ssot-align；波次 2 仅列预检发现）/ 否（已进入六维全量对齐）`

### 2. 波次 1：Compile-Blocker Queue（Blocking Error Diagnostics 清零）
- <无 / 按 top-down DAG 顺序逐条写：{skill, target, reason}>

### 3. 波次 2：6-Dimension Conformance Audit 任务单
- 波次执行序（合并同切片改动，含 `.gen/contract*` 重生成节点）：`<需求/落点 → theory → contract → ssot gen → behavior>`
- 1. 需求与 traceability allocation：<无 / {skill, target, reason}>
- 2. 跨层去重与 on-demand lowering 消费：<无 / {skill, target, reason}>
- 3. 层级边界、反过度建模与 fudge factor：<无 / {skill, target, reason}>
- 4. Specification determinacy 与 precisification：<无 / {skill, target, reason}>
- 5. `info` 归组与 manual-audit-only invariants：<无 / {skill, target, reason} 与转交评审的 info 摘要>
- 6. 形式头指令与注释清理：<无 / {skill, target, reason}>

### 4. 全量 Context-Isolated Review 切片表（对齐落地并完成 `ssot changes --base` 后执行）
- `ssot-verify-structure`：`<全部逻辑视图与部署视图 id>`
- `ssot-verify-theory`：`<全部 theory 模块名>`
- `ssot-verify-contract`：`<全部 #contract 元素 fqn>`
- `ssot-verify-behavior`：`<全部 behavior 模块名>`

### 5. 出站呈现层待同步项（全量评审通过并提交后，由主会话派发 `ssot:presenter` 按 `ssot-present` 执行）
- `explain/`：`missing`=`<n>` / `stale`=`<n>` / `orphaned`=`<n>` / `jargon`=`<n>`；需补 `REQ-*` 链接或重写模块=`<列表或无>`

### 6. 待用户裁决清单（human-decision，面向人可读：用业务白话写，禁堆砌内部标识符与源码行号）
- <无 / 按编号逐题写：一句话业务问题、当前设计的实际行为、A/B/C 候选方案的真实后果差别（附速答编号）>
```
