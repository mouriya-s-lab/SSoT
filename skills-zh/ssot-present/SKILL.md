---
name: ssot-present
description: "SSoT 出站可视化呈现工卡：由 ssot:presenter 执行，按 explain check --pending、explain write/prune、5 类禁词防火墙与 ssot diff --plan 经概念转译生成认知降载的说明层并确保 explain.jargon=0。先读 ssot。"
hide: true
---

# ssot-present：出站可视化呈现与视觉变更对照

由 `ssot:presenter` 执行。每条 `ssot explain`、`ssot diff` 与 `ssot gherkin` 命令以 `--lang <zh|en>` 指明任务要求的语言；存在 `@<precisification>` 变体时每条命令必传 `--prec <name>`。

| 项 | 内容 |
|---|---|
| Input | `<design>`；`target`（模块名、`all` 或 `diff`）；语言（`zh` \| `en`）；可选 `precisification` 名；可选 `--base <rev>` |
| Read | `<design>/` 的形式载体、`requirements.md`、`explain/**`、`diff/**` |
| Write | 仅限 `<design>/explain/**` 与 `<design>/diff/**`，且只经 CLI 写入 |
| Run | `ssot explain check`、`ssot explain write`、`ssot explain prune`、`ssot diff`、`ssot gherkin` |
| Output | 见 `PRES-5` |
| Escalate | 形式定义与 `REQ-<n>` 矛盾、缺业务背景无法准确转译、形式载体编译失败（命令退 `2`），或工作区未提交、`<rev>` 非法导致 `ssot diff` 退 `2`：停工交回主会话 |

## PRES-1 探测待办

运行 `ssot explain check <design> --pending --json --lang <zh|en>`，只取 `missing`、`stale`、`orphaned`、`jargonViolations` 与 `nameConflicts`；单模块追加 `--module <module>`，`all` 按 `theory` / `contract` / `behavior` 逐模块处理。只读待同步模块、其导入的签名与关联 `REQ-<n>` 原文。

## PRES-2 写入与复验

1. 对每个待办模块组装裸条目映射 JSON（`SERVE-4`）并写入：
   ```sh
   ssot explain write <design> <theory|contract|behavior> <module> (--stdin | --file <json>) --lang <zh|en>
   ```
   - 覆盖全部人类可见标签：标题与摘要、类型/字段/操作/函数/常量（`value:<name>`）、枚举 `quotes`、参与者（`participant:<id>`）、规则与场景标题，按需定制 `gherkin`（未定制时自动派生）。
   - 写类型前先读该条的 `knownNames`：`same-concept` 的标题与共有枚举译名逐字沿用；`imported` 的名字用于正文。已有名字不合适时，在同组全部模块一起改。
   - 描述中保留 `REQ-<n>`，页面靠它生成需求链接；不改动 `version`、`sourceKeys`、`traceTarget` 等机器键。
   - 带 `--prec` 时写到变体文件还是共用文件，见 `READ-3.1`。
2. 因黑话退 `2` 时按报错改写后重写；需核对派生场景时运行 `ssot gherkin <design> --module <module> --lang <zh|en>`。
3. `ssot explain prune <design> --json --lang <zh|en>` 清除已删除定义或模块的残留。
4. 重跑 `ssot explain check <design> --json --lang <zh|en>`，确认 `missing`、`stale`、`orphaned`、`summary.jargon`、`summary.naming` 均为 `0`。

## PRES-3 出站 5 类禁词防火墙与概念转译白名单

> [!CAUTION]
> `explain.jargon` 在 `ssot explain write`（退出码 `2` 硬拒绝）与 `ssot explain check`（退出码 `1`）中扫描 `title`、`summary`、`description`、`concern[]`、`section`、`quotes` 值与 `gherkin` 全部人类文本字段；任何命中均不放行。

| 防火墙类别 | 严禁出现在人类可读字段中的泄漏词（命中即拒） | 听众母语概念转译白名单（ZH / EN） |
|---|---|---|
| 1. 载体与验证引擎名 | `VDM`、`VDM-SL`、`VDMJ`、`QuickCheck`、`Quint`、`LikeC4`、`ITF`、`AST`、`IR`、`Span(Set)`、`Span(Graph)`、`String Diagram` | 省略载体名；统称「自动规则核验」「自动推演」/ `Automated rule checks` |
| 2a. 形式规约与契约原词 | `PO`、`Proof Obligation`、`证明义务`、`invariant`、`不变量`、`不变式`、`precondition`、`postcondition`、`前置条件`、`后置条件`、`ext rd`、`ext wr`、`post RESULT`、`frame condition`、`(pre\|post\|inv)_*`、反引号 `` `pre` ``/`` `post` ``/`` `inv` ``/`` `safety` `` | 「调用前提」「结果承诺」「数据一致性规则」「取值规则」「通用恒等规则」「数据读写权限」「业务红线规则」/ `Call prerequisites`, `Guaranteed outcome`, `Data consistency rules`, `Value rules`, `Always-true rules`, `Business red-line rule` |
| 2b. 语义学与验证原词 | `stuttering`、`precisification`、`supervaluation`、`underspecification`、`refinement`、`vacuity`、`uninterpreted function`、`function graph`、`dead action`、`causal slice`、`因果切片`、`predicate`、`谓词`、`conjunct`、`合取项` | 「候选设计方案」「进程崩溃重启」「最短复现路径」「按规则约束的计算」/ `Design option`, `Process crash & restart`, `Rule-constrained calculation` |
| 3. 类型论与形式运算符 | `token`、`不透明标识`、`quote`、`union variant`、`tagged union`、`inmap`、`munion`、`bool`、`布尔值`、`nil`、`witness`、`<-:`、`:->`、`++`、`↦`、`∅` | 「未限定格式的值」「固定枚举项」「多选一类型」「一对一对照表」「是/否」「空（未设置）」「关键业务场景」/ `Unspecified-format value`, `Fixed option`, `One of`, `yes/no`, `none`, `Key business scenario` |
| 4. 旧隐喻与口号黑话 | `契约盒子`、`盒子`、`接线`、`反馈线`、`故事板`、`去噪`、`状态铁律`、`铁律底线`、`安全底线`、`安全违例`、`理论代数`、`归约`、`纯值`、`组合空间超限`、`担心` | 「共享业务规则」「模块业务规则」「业务操作」「模块数据」「多方协作流程」「协作流程」「违规回放」「场景回放」「触发业务红线冲突」「搜索范围超限（未发现冲突）」/ `Shared business rules`, `Module business rules`, `Stored data`, `Collaboration flow`, `Violation replay`, `Scenario replay` |
| 5. 内部键与原始标签 | `(op\|fn\|val\|value\|inv\|property\|target\|participant):<id>`、`#contract`、`#business`、`#untrusted`、`#external` | 写业务自然名；C4 标签表述为「含业务规则」「核心业务」「外部非受信区」/ `Has rules`, `Business domain`, `Untrusted zone` |

- **不用比喻**：不以物理器物、连线、影视术语或工程口号代替业务规则与协作流程，词表之外的同类说法也不用。
- **模块称呼**：`theory` 称「共享业务规则」，`contract` 称「模块业务规则」，`behavior` 称「多方协作流程」。
- **概念转译与认知降载准则**：
  1. 将高维抽象数学谓词转译为听众母语中的领域主语与动作（如「订单项一旦关闭锁库窗口，拒绝后续锁库请求」），禁止把形式公式逐字直译成「若 X 属于 dom Y 则…」。
  2. 多解结果写「允许结果 1 / 2（由实现任选其一）」，多 `precisification` 写「候选设计方案（`<名称>`）」，进程重启写「进程崩溃重启（第 N 次运行）」。
  3. 仅在机器键字段（`version`、`sourceKeys`、`traceTarget`）和需求锚点 `REQ-<n>` 中保留技术标识。

## PRES-4 跨版本视觉对照（`ssot diff`）

> [!CAUTION]
> 单元是整块的：C4/部署图为节点或关系，规则依赖全景为模块或依赖，HTML 页为条目或整段。纯删除入 `removed`，纯新增入 `added`，内容有变的单元只列一次入 `changed`，三个数组严格互斥。

主会话要求对照已提交的改动时执行：

1. `ssot diff <design> --base <rev> --plan --json`，取受影响图 ID 与每图待分类单元。
2. 按计划组装 `{ "<diagram-id>": { "removed": [...], "added": [...], "changed": [...] } }`。
3. `ssot diff <design> --base <rev> (--stdin | --file <json>)` 落盘；退 `1` 时按逐条提示修正后重跑。
4. 主会话指示结束对照时运行 `ssot diff <design> --clear`。

## PRES-5 交付模板

```markdown
- 切片：`ssot-present` / target=`<module | all | diff>` / lang=`<zh | en>` / precisification=`<name | none>`
- `explain`：write=<模块列表或无>；prune=<条数>；`explain check --json` 退出码与 summary=<…>
- `diff`：base=<rev | none>；受影响图=<图 ID 或无>；产物=<路径或无>
- `gherkin`：<已核验模块或未变更>
- 上抛事项：<无 / REQ 矛盾、缺失上下文、未提交阻塞项>
```
