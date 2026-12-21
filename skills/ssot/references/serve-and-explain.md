# 实时预览、评论闭环与人类呈现规范

本规范定义主会话独占常驻 `ssot serve` 的生命周期、Artideck 评论处理闭环、形式源码与 `explain/` 的两层清洁边界、`ssot:presenter` 的出站去专业化写作与 `explain.jargon` 门禁、11 类交互页面映射，以及 `ssot diff` 变更对照送审程序。

## SERVE-1 主会话独占实时预览与生命周期

> [!WARNING]
> **隔离与正规呈现红线：** 主会话唯一拥有并管理后台常驻 `ssot serve`；严禁任何隔离子代理（`ssot:reviewer`、`ssot:reader`、`ssot:hotspot`、`ssot:presenter`）启动或重启 `ssot serve`。面向用户交付或展示 SSoT 设计时，必须且仅能通过由 `ssot:presenter` 同步 `explain/` 后的主会话 `ssot serve` 交互工作台呈现，严禁用 `ssot render` 静态导出图或另建散文流水账页面顶替 `ssot serve`。

### SERVE-1.1 主会话常驻生命周期

1. **启动与复用**：主会话执行任何 SSoT 任务期间，保持该设计的 `ssot serve <design>` 在后台终端持续运行；终端已存在则直接复用。存在 `@<precisification>` 文件时，为每个需查看的分支各启一个 `ssot serve <design> --prec <name>`；需英文界面时另启带 `--lang en` 的终端（可与 `--prec` 组合）。
2. **依赖缺失处置**：若工具提示 `PATH` 缺少 `adeck`，告知用户按 `https://artideck.dev` 安装，不阻塞纯验证任务。
3. **每次回复附链接**：主会话每次回复用户均附页面链接；提及具体图表时，同时给出路由（如 `#/checkoutView`）与图索引表中的人类标题。
4. **停止预览**：任务结束且用户不再查看页面时，停止后台预览终端（退出与信号清理行为见 `ssot serve --help`）。

### SERVE-1.2 页面落位与局部失败降级

- **页面落位与幂等**：项目目录取设计所在 git 仓库根（非 git 保护目录拒绝运行，见 SSOT-0），页面写入 `<repo>/.artideck/html/ssot-<slug>`（分支追加 `--<prec>`，英文追加 `--en`）；同一设计并发运行多个 `ssot serve` 写出相同目录。
- **启动输出**：启动后依次打印页面链接、项目目录、「评论送达」状态行与图索引表（含导航分区、图 id、路由与标题）。
- **局部编译失败策略**：下游层编译失败时，仅跳过该层及依赖它的图表（`theory`/`contract` 失败跳过「业务规则」与「协作流程」分区，`.gen/contract.qnt` 失败跳过「协作流程」分区，单个 `behavior` 模块失败仅跳过该模块页面）并打印原因；结构层编译失败时保留上一版有效页面。

## SERVE-2 Artideck 评论钩子与处理闭环

### SERVE-2.1 评论送达与唤醒机制

- `ssot serve` 打印链接前通过 `~/.artideck/hook/` 替主会话登记评论送达，并在终端打印「评论送达」状态行。
- 已安装 Artideck 集成（SETUP-1）时，用户提交评论会直接唤醒主会话；未安装集成时，在用户主动提起后由主会话拉取评论。

### SERVE-2.2 评论处理标准步骤

> [!CAUTION]
> 仅当用户明确表示某条评论「已解决」时，主会话才可运行 `adeck comment resolve`；否则保留未解决状态，由用户在页面上自行标记。

1. **拉取完整评论**：在 `ssot serve` 打印的项目目录下运行：
   ```bash
   adeck comment list --artifact <页面> --sections all --detail --json
   ```
2. **定位目标对象**：
   - 用 `anchor.route` 对照图索引表确定目标页面（如 `#/contract:Shop_Ledger`）。
   - 用 `anchor.selector` 定位元素：节点 `#node-<id>`、SVG 箭头 `#edge-<src>--<dst>[--n]`、HTML 页为对应卡片选择器。
   - 评论落在空白处或框选区域时，结合 `anchor.kind` 与附带截图确认意图。
3. **路由并处理**：依据评论内容，由主会话按 SSOT-2 路由对应形式写卡、判断卡、需求卡或 `ssot:presenter` 执行修改与呈现同步。
4. **回复处理结果**：完成后运行：
   ```bash
   adeck comment reply --artifact <页面> --thread <id> --text <说明改了什么或为何不改>
   ```

## SERVE-3 形式源码与 `explain/` 的两层清洁边界

形式源码与人类呈现层严格按双向隔离边界切分，废除在形式源码内夹写外行中文导读的做法：

| 层级 | 存放位置与写者 | 承载内容与工具覆盖规则 |
|---|---|---|
| **1. 形式源码层** | `structure/*.c4`、`theory/*.vdmsl`、`contract/*.vdmsl`、`behavior/*.qnt`（归 `ssot-write-*`） | 仅留 `REQ-<n>` 锚点、`.c4` 一句职责（供 `diagram-only review`）、头指令（`@title`/`@hazard`/`@contracts`）及 `explicit function` 简短英文 `test oracle`（供 VDM-6）；禁写外行业务导读 |
| **2. 人类呈现叠加层** | `<design>/explain/<theory\|contract\|behavior>/<M>.json`（英文 `explain/en/`）与 `<design>/diff/`（100% 归 `ssot:presenter`） | 站点构建期覆盖全部人类可见标题（含 `participant:<id>` 泳道名与 `value:<name>` 常量标签）、摘要、枚举与字段业务名、定制 Gherkin 及跨版本 `visual semantic diff` |

- **读取边界与呈现时机**：`ssot check`、`ssot status` 与 `ssot render`（仅导 C4 图）均不读写 `<design>/explain/`；`explain/` 仅在形式切片通过 `context-isolated review` 并提交后，由主会话派发 `ssot:presenter`（按 `ssot-present`）按 SERVE-4 填写与同步，严禁在未同步前交付或截图下层页面。
- **语言隔离**：中文页面仅叠加 `explain/<layer>/`，英文页面（`ssot serve --lang en`）仅叠加 `explain/en/<layer>/`；双语独立统计新鲜度与孤立项，缺项不跨语言借用。
- **页面需求链接与哈希稳定**：交互页 `reqIds` 扫描词表描述，`explain/` 描述须保留 `REQ-<n>` 以维持需求链接；`ssot explain` 计算 AST/IR 哈希时剥离全部注释，修改注释不触发 `stale`。
- **源码技术说明矛盾处置**：若源码技术 `test oracle` 与定义矛盾，按 SSOT-6 裁决（有来源为准，均无来源或冲突则交用户拍板）。

## SERVE-4 出站呈现同步与 `explain.jargon` 门禁（归 `ssot:presenter`）

形式切片通过 `context-isolated review` 并 `git commit` 后，主会话派发 `ssot:presenter`（按 `ssot-present`）执行 `ssot explain`（`check` → `write` → `prune`），严禁绕过 `ssot explain` 交付未同步页面，亦严禁主会话手写 `explain/`：

> [!CAUTION]
> `ssot explain write` 与 `ssot explain check` 内置 `explain.jargon` 静态门禁，自动扫描全部人类可读字段并硬拦截 5 类形式化黑话泄漏（违例时 `write` 退出 `2`、`check` 退出 `1`）；仅豁免 `version`、`sourceKeys`、`traceTarget` 与 `REQ-<n>` 机器键。

1. **检查待补与黑话状态**（快速编译，不跑模拟或 QuickCheck）：
   ```bash
   ssot explain check <design> [--pending] --json [--lang en] [--prec <name>]
   ```
   返回 JSON 含 `layer`、汇总 `summary.{fresh, stale, missing, orphaned, optionalMissing, jargon}`、`items[]` 与 `jargonViolations[]`；`--pending` 仅列待处理条目。
2. **写入 `annotation overlay`**：对 `missing`、`stale` 或存在 `jargonViolations` 的模块运行：
   ```bash
   ssot explain write <design> <theory|contract|behavior> <module> (--stdin | --file <json>) [--lang en] [--prec <name>]
   ```
   - 按层名落位至 `explain/<theory|contract|behavior>/<M>.json`（`--lang en` 落位 `explain/en/`），自动写入 AST/IR 哈希，并覆盖 `participant:<id>` 与 `value:<name>` 等全部人类标签。
   - 若写入可选 `gherkin`，工具校验结构及 `sourceKeys`/`traceTarget` 合法性；全部可读文本须零命中 `explain.jargon` 5 类禁词：
     1. 载体与验证引擎名（`VDM`、`VDM-SL`、`VDMJ`、`QuickCheck`、`Quint`、`LikeC4`、`ITF`、`AST`、`IR` 等）。
     2. 形式化验证与语义学原词（`PO`、`invariant`、`precondition`、`postcondition`、`ext rd`/`ext wr`、`post RESULT`、`precisification`、`refinement`、`vacuity`、`frame condition`、`dead action`、`predicate` 等）。
     3. 类型论与形式运算符（`token`、`quote`、`union variant`、`tagged union`、`inmap`、`munion`、`bool`、`nil`、`witness`、`<-:`、`:->`、`++`、`↦`、`∅` 等）。
     4. 旧非业务隐喻与黑话（严禁以物理器物、连线、影视术语或工程口号替代业务规则与协作流程表述）。
     5. 内部键与原始标签泄漏（`(op|fn|val|value|inv|property|target|participant):<id>` 与 `#(contract|business|untrusted|external)`）。
3. **清理孤立条目**：运行 `ssot explain prune <design> [--lang en] [--prec <name>]` 清除已删除定义或模块的残留覆盖。
4. **热更新生效**：`ssot:presenter` 交付退出后，主会话常驻 `ssot serve` 自动热更新页面（`ssot:presenter` 严禁启动 `ssot serve`）。

- **零手写 Gherkin 回退**：未定制 `gherkin` 时，页面与 `ssot gherkin` 自动派生去专业化 Gherkin 规约。
- **多 `precisification` 落位**：带 `--prec R` 时 `@R.json` 与共用 `.json` 规则见 READ-3.1。

## SERVE-5 交互页面分区与 11 类页面对照

### SERVE-5.1 四大导航分区与页面标题

`ssot serve` 仅在设计存在对应页面时创建导航分区（至多下表 4 个），标题与 GLOS-2 11 类桥梁表 100% 一致，支持下钻、面包屑、侧栏树、平移缩放与热更新：

| 导航分区（ZH / EN） | 包含页面（Route ID 与人类 UI 标题） | 呈现要点 |
|---|---|---|
| **系统架构** (`Architecture`) | `<view.id>`（系统架构图：`<视图标题>`） | 记法、形状、颜色与图例按元素种类绘制，图标优先取可识别 `technology` |
| **部署拓扑** (`Deployment`) | `<deploymentView.id>`（部署拓扑图：`<部署视图标题>`） | 虚线节点框标标题、节点种类、标签与描述；实例按种类绘制并附模型推导箭头 |
| **业务规则** (`Business rules`) | `layers`「规则依赖全景」、`contract:<M>`「业务规则 · `<标题>`」、`examples:<M>`「操作示例 · `<标题>`」、`theory:<M>`「通用数据与计算规则 · `<标题>`」、`examples:<M>`「计算示例 · `<标题>`」 | `layers` 自上而下呈 `business -> architecture -> store -> theory`（空层省略）；规则页展示自动规则核验态势、数据一致性规则与业务操作，形式源码折叠在底部 |
| **协作流程** (`Collaboration flows`) | `wirings`「多方协作流程」、`wiring:<M>`「协作流程 · `<标题>`」、`trace:<M>:violation`「违规回放 · `<标题>`」、`trace:<M>:<target>`「场景回放 · `<目标标题>`」 | 总览页列协作流程与红线核验状态；详情页按分节与 `participant_*` 排布流程与异常故障带，下区列红线规则与关键业务场景胶囊 |

### SERVE-5.2 操作/计算示例页与流程回放页索引

- **操作示例页 / 计算示例页（`examples:<M>`）**：极小枚举边界、按结果形状分组及前提/承诺/一致性反例呈现规则见 VDM-7。
- **违规回放页 / 场景回放页（`trace:<M>:*`）**：最短因果切片、参与者泳道、崩溃重启带、在途消息、右侧值列高亮与无关步折叠规则见 QNT-6。

### SERVE-5.3 路由、锚点与评审职责边界

- **图路由与元素锚点**：路由为 `#/<route-id>`（如 `#/index`、`#/theory:Money`、`#/wiring:checkout_retry`）；节点锚点 `#node-<id>`，SVG 箭头锚点 `#edge-<src>--<dst>[--n]`。
- **职责边界**：`ssot serve` 全部 11 类页面供人类读者阅读与评论（GLOS-2）；截图 `diagram-only review` 仅限 `ssot-verify-structure` 审阅 `ssot render` 导出的 C4 PNG，`theory`/`contract`/`behavior` 评审直接审源码与诊断，绝不看任何页面或截图。

## SERVE-6 `visual semantic diff`（`ssot diff`）送审程序（归 `ssot:presenter`）

`ssot diff` 为已提交改动生成落盘于 `<design>/diff/[en/]diff[@<prec>].json` 的整块单元级变更对照：页面右上角可切换「修改前 / 对比版本 / 修改后」，修改前单元标品红、修改后标青色，未改部分照常显示。本程序由主会话在提交后派发 `ssot:presenter`（按 `ssot-present`）执行。

> [!CAUTION]
> 单元是整块的（C4/部署图为节点或关系，规则依赖全景为模块或依赖，HTML 页为条目或整段），JSON 采用显式互斥三态 `{ "removed": [...], "added": [...], "changed": [...] }`：纯删除入 `removed`，纯新增入 `added`，任何可见内容变更的单元只列一次入 `changed`，严禁拆分字段或重复同时填入 `removed` 与 `added`。

1. **先提交**：主会话确认本次形式与 `explain/` 改动已全部 `git commit`（SSOT-0），记下改动前提交 `<rev>` 并派发 `ssot:presenter`。
2. **一等探测差异计划**：`ssot:presenter` 运行：
   ```bash
   ssot diff <design> --base <rev> --plan --json [--lang en] [--prec <name>]
   ```
   读取工具给出的受影响路由及每张图的 `removed`/`added`/`changed` 差异单元清单。
3. **生成并落盘 `diff/`**：`ssot:presenter` 按 `{ "<route-id>": { "removed": [...], "added": [...], "changed": [...] } }` 构造输入并运行：
   ```bash
   ssot diff <design> --base <rev> (--stdin | --file <json>) [--lang en] [--prec <name>]
   ```
   命令分别编译 `<rev>` 与当前设计、校验单元集合并写入 `<design>/diff/[en/]diff[@<prec>].json`。退 `1` 时按逐条原因修正单元列表后重跑。
4. **送审**：`ssot:presenter` 退出后，主会话回复用户并附 `ssot serve` 链接与受影响路由；页面默认进入对照视图。
5. **重写或清除**：设计再有改动时页面提示对照过期并仅显示当前设计；需继续对照时以同一 `<rev>` 派 `ssot:presenter` 重跑步骤 1–3；审阅结束后运行 `ssot diff <design> --clear [--lang en] [--prec <name>]` 删除。

- **布局与整图删除**：C4、部署拓扑与规则依赖全景将修改前与修改后单元联合排版；整图被删时页面仍保留该图并仅显示修改前。
- **双语与多分支**：`--lang en` 仅作用于英文页面（`diff/en/`）；`--prec R` 仅作用于分支 `R`（`diff@R.json`）。
