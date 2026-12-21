---
name: ssot-present
description: "SSoT 出站可视化呈现工卡：由 ssot:presenter 执行，按 explain check --pending、explain write/prune、5 类禁词防火墙与 ssot diff --plan 生成去专业化人类层并确保 explain.jargon=0。先读 ssot。"
hide: true
---

# ssot-present：出站可视化呈现与视觉变更对照

> [!WARNING]
> **出站隔离硬红线：**
> 1. 仅由出站隔离子代理 `ssot:presenter` 执行；严禁主会话手写 `<design>/explain/**` 或 `<design>/diff/**`。
> 2. 严禁读取业务代码、测试、配置、实现 diff 或主会话草稿；严禁修改任何形式载体文件或 `requirements.md`。
> 3. 严禁启动、重启或停止 `ssot serve`（主会话独占预览进程）；严禁运行 `ssot check`、`ssot gen`、`ssot render` 或 `ssot eval`。
> 4. 全部人类可读文本必须 100% 去专业化并通过 `explain.jargon = 0` 门禁；发现形式定义与 `REQ-<n>` 矛盾时立即 `escalate`，严禁臆造业务含义。

本工卡服务出站人类呈现层（完整 11 类页面与两层分工见 `GLOS-2`、`SERVE-3`、`SERVE-4`、`SERVE-6`）。存在 `@<precisification>` 变体时，所有命令必传 `--precisification <name>`（或 `--prec <name>`，见 `READ-3`）；制作英文呈现层时追加 `--lang en`。

| 项 | 内容 |
|---|---|
| Input | `<design>`；`target`（模块名、`all` 或 `diff`）；语言（`zh` \| `en`）；可选 `precisification` 名；可选基线提交 `--base <rev>` |
| Read | `<design>/requirements.md`、`<design>/structure/*.c4`、`<design>/theory/*.vdmsl`、`<design>/contract/*.vdmsl`、`<design>/behavior/*.qnt`、`<design>/explain/**`、`<design>/diff/**`、`ssot` 与本工卡 |
| Write | 仅限 `<design>/explain/**` 与 `<design>/diff/**`（只通过 `ssot explain write` / `prune` 与 `ssot diff` CLI 写入） |
| Run | `ssot explain check`、`ssot explain write`、`ssot explain prune`、`ssot diff`、`ssot gherkin` |
| Output | `explain check --json` 验收摘要（`jargon = 0`）、写入/清理清单、`ssot diff` 产物状态（如有）与可复制交付报告（`PRES-5`） |
| Escalate | 形式定义与 `REQ-<n>` 矛盾、缺失业务上下文无法准确转译、前置编译失败或工作区未 `git commit` 导致 `ssot diff` 被拒时，立即停工交回主会话 |

## PRES-1 增量探测待同步项（`explain check --pending`）

1. **探测待办**：运行 `ssot explain check <design> --pending --json [--lang en] [--prec <name>]`，仅拉取 `missing`、`stale`、`orphaned` 与 `jargonViolations`（忽略已新鲜条目）。
2. **区分单模块与全量**：派发 `target` 为单模块时追加 `--module <module>`；为 `all` 时按 `layer`（`theory` / `contract` / `behavior`）逐模块处理。
3. **核对前置错误**：若命令因形式载体编译失败退 `2`，立即停工 `escalate` 给主会话修复上游形式切片，不尝试改动源码。
4. **阅读对应形式上下文**：仅读取待同步模块的形式文件、其导入的类型/函数签名及关联的 `REQ-<n>` 原文，提取真实业务含义与约束边界。

## PRES-2 编写并写入 `annotation overlay`（`explain write` / `prune`）

1. **按规范层名写入**：对每个 `missing`、`stale` 或含 `jargonViolations` 的模块组装 `annotation JSON` 并运行：
   ```sh
   ssot explain write <design> <theory|contract|behavior> <module> (--stdin | --file <json>) [--json] [--lang en] [--prec <name>]
   ```
   - `theory` 落盘 `explain/theory/<M>.json`，`contract` 落盘 `explain/contract/<M>.json`，`behavior` 落盘 `explain/behavior/<M>.json`（`--lang en` 落盘 `explain/en/<layer>/`）。
   - 覆盖全部人类可见标签：模块标题与摘要、类型/字段/操作/函数/常量（`value:<name>`）、枚举 `quotes` 业务名、参与者泳道名（`participant:<id>`）、规则与关键场景标题，以及按需定制的模块级 `gherkin`。
   - 保留 `REQ-<n>` 编号以便交互页生成需求链接（`SERVE-3`），不改动 `version`、`sourceKeys`、`traceTarget` 等机器键。
2. **核验黑话门禁与定制 Gherkin**：`explain write` 自动写入剥离注释后的 AST/IR 哈希、校验 `gherkin` 引用并运行 `explain.jargon` 门禁；若因黑话违例退 `2`，按报错改写为纯业务表达后重写。需要核对派生场景时运行 `ssot gherkin <design> --module <module> [--prec <name>]`。
3. **清理孤立条目**：全部模块写毕后运行 `ssot explain prune <design> --json [--lang en] [--prec <name>]` 清除已删除定义或模块的残留文件。
4. **复验清零**：重跑 `ssot explain check <design> --json [--lang en] [--prec <name>]`，确认 `missing = 0`、`stale = 0`、`orphaned = 0`、`summary.jargon = 0` 且退出码为 `0`。

## PRES-3 出站 5 类禁词防火墙与去专业化写作白名单

> [!CAUTION]
> `explain.jargon` 在 `ssot explain write`（退出码 `2` 硬拒绝）与 `ssot explain check`（退出码 `1`）中扫描 `title`、`summary`、`description`、`concern[]`、`section`、`quotes` 值与 `gherkin` 全部人类文本字段；任何命中均不放行。

| 防火墙类别 | 严禁出现在人类可读字段中的泄漏词（命中即拒） | 替代业务白名单表达（ZH / EN） |
|---|---|---|
| 1. 载体与验证引擎名 | `VDM`、`VDM-SL`、`VDMJ`、`QuickCheck`、`Quint`、`LikeC4`、`ITF`、`AST`、`IR`、`Span(Set)`、`Span(Graph)`、`String Diagram` | 省略载体名；统称「自动规则核验」「自动推演」/ `Automated rule checks` |
| 2a. 形式规约与契约原词 | `PO`、`Proof Obligation`、`证明义务`、`invariant`、`不变量`、`不变式`、`precondition`、`postcondition`、`前置条件`、`后置条件`、`ext rd`、`ext wr`、`post RESULT`、`frame condition`、`(pre\|post\|inv)_*`、反引号 `` `pre` ``/`` `post` ``/`` `inv` ``/`` `safety` `` | 「调用前提」「结果承诺」「数据一致性规则」「取值规则」「通用恒等规则」「数据读写权限」「业务红线规则」/ `Call prerequisites`, `Guaranteed outcome`, `Data consistency rules`, `Value rules`, `Always-true rules`, `Business red-line rule` |
| 2b. 语义学与验证原词 | `stuttering`、`precisification`、`supervaluation`、`underspecification`、`refinement`、`vacuity`、`uninterpreted function`、`function graph`、`dead action`、`causal slice`、`因果切片`、`predicate`、`谓词`、`conjunct`、`合取项` | 「候选设计方案」「进程崩溃重启」「最短复现路径」「按规则约束的计算」/ `Design option`, `Process crash & restart`, `Rule-constrained calculation` |
| 3. 类型论与形式运算符 | `token`、`不透明标识`、`quote`、`union variant`、`tagged union`、`inmap`、`munion`、`bool`、`布尔值`、`nil`、`witness`、`<-:`、`:->`、`++`、`↦`、`∅` | 「未限定格式的值」「固定枚举项」「多选一类型」「一对一对照表」「是/否」「空（未设置）」「关键业务场景」/ `Unspecified-format value`, `Fixed option`, `One of`, `yes/no`, `none`, `Key business scenario` |
| 4. 旧隐喻与口号黑话 | `契约盒子`、`盒子`、`接线`、`反馈线`、`故事板`、`去噪`、`状态铁律`、`铁律底线`、`安全底线`、`安全违例`、`理论代数`、`归约`、`纯值`、`组合空间超限`、`担心` | 「共享业务规则」「模块业务规则」「业务操作」「模块数据」「多方协作流程」「协作流程」「违规回放」「场景回放」「触发业务红线冲突」「搜索范围超限（未发现冲突）」/ `Shared business rules`, `Module business rules`, `Stored data`, `Collaboration flow`, `Violation replay`, `Scenario replay` |
| 5. 内部键与原始标签 | `(op\|fn\|val\|value\|inv\|property\|target\|participant):<id>`、`#contract`、`#business`、`#untrusted`、`#external` | 写业务自然名；C4 标签表述为「含业务规则」「核心业务」「外部非受信区」/ `Has rules`, `Business domain`, `Untrusted zone` |

- **去专业化写作准则**：
  1. 以业务主语和动作直述规则（如「订单项一旦关闭锁库窗口，拒绝后续锁库请求」），禁止把形式公式逐字直译成「若 X 属于 dom Y 则…」。
  2. 多解结果写「允许结果 1 / 2（由实现任选其一）」，多 `precisification` 写「候选设计方案（`<名称>`）」，进程重启写「进程崩溃重启（第 N 次运行）」。
  3. 仅在机器键字段（`version`、`sourceKeys`、`traceTarget`）和需求锚点 `REQ-<n>` 中保留技术标识。

## PRES-4 跨版本视觉对照（`ssot diff --base <rev>`）

当主会话要求生成已提交改动的跨版本 `visual semantic diff`（`SERVE-6`）时执行以下步骤：

1. **一等探测差异计划**：先运行：
   ```sh
   ssot diff <design> --base <rev> --plan --json [--lang en] [--prec <name>]
   ```
   读取受影响图 ID 与每个图上待分类的整块单元清单；若因工作区存在未提交改动或 `<rev>` 非法退 `2`，立即 `escalate` 主会话先 `git commit`。
2. **组装互斥三态对照 JSON**：按计划为每张受影响图构造 `{ "<diagram-id>": { "removed": [...], "added": [...], "changed": [...] } }`（整块单元粒度，三个数组严格互斥；内容有改动的整块单元列入 `changed`，不再拆成重复的 `remove` + `add`）。
3. **落盘对照快照**：运行：
   ```sh
   ssot diff <design> --base <rev> (--stdin | --file <json>) [--lang en] [--prec <name>]
   ```
   将修改前/对比版本/修改后对照快照落盘至 `<design>/diff/[en/]diff[@<prec>].json`。退出码为 `1` 时按逐条不匹配提示修正清单后重跑。
4. **清除过期对照**：主会话指示结束对照审查时运行 `ssot diff <design> --clear [--lang en] [--prec <name>]`。

## PRES-5 交付检查单与交付模板

### PRES-5.1 交付前检查单

- [ ] 未读取任何业务代码、测试、配置或主会话草稿；未修改任何形式载体或 `requirements.md`；未启动或重启 `ssot serve`
- [ ] `ssot explain check <design> --json`（对应 `--lang` 与 `--prec`）退出码为 `0`：`missing = 0`、`stale = 0`、`orphaned = 0`、`summary.jargon = 0`
- [ ] 已覆盖本次改动涉及的 `value:<name>` 与 `participant:<id>` 人类标题，且保留必要的 `REQ-<n>` 链接
- [ ] 需要 `visual semantic diff` 时，已通过 `ssot diff --base <rev> --plan --json` 对齐全部受影响图并以互斥三态 `{ removed, added, changed }` 落盘 `<design>/diff/**`
- [ ] 全部人类可读文本符合业务白名单，无 5 类禁词泄漏

### PRES-5.2 交付模板

```markdown
- 切片：`ssot-present` / target=`<module | all | diff>` / lang=`<zh | en>` / precisification=`<name | none>`
- `explain` 同步：`write`=<模块列表或无>；`prune`=<清理条数>；`explain check --json` 退出码=`0`（fresh=`<n>`, missing=`0`, stale=`0`, orphaned=`0`, jargon=`0`）
- `diff` 对照：`base=<rev | none>`；受影响图=<图 ID 列表或无>；产物=`<design/diff/... | none>`
- `gherkin` 核验：<已核验模块或未变更>
- 上抛事项（`Escalate`）：<无，或列出 REQ 矛盾/缺失上下文/未提交阻塞项>
```
