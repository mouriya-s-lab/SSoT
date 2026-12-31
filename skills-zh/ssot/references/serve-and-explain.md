# 实时预览、评论闭环与人类呈现规范

本规范定义主会话独占常驻 `ssot serve` 的生命周期、Artideck 评论处理闭环、形式源码与 `explain/` 的两层清洁边界、`ssot:presenter` 的出站概念转译写作与 `explain.jargon` 门禁、11 类交互页面映射，以及 `ssot diff` 变更对照送审程序。

## SERVE-1 主会话独占实时预览与生命周期

### SERVE-1.1 主会话常驻生命周期

1. **启动与复用**：主会话执行任何 SSoT 任务期间，保持该设计的 `ssot serve <design>` 在后台终端持续运行；终端已存在则直接复用。存在 `@<precisification>` 文件时，为每个需查看的分支各启一个 `ssot serve <design> --prec <name>`。默认 `--lang` 按系统 locale 自动识别（`zh*` 为 `zh`，其余为 `en`），可显式传 `--lang en` 或 `--lang zh` 覆盖或另启对照终端（可与 `--prec` 组合）。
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
3. **路由并处理**：依据评论内容，由主会话按 `ORCH-1` 路由对应 skill 或 `ssot:presenter` 执行。
4. **回复处理结果**：完成后运行：
   ```bash
   adeck comment reply --artifact <页面> --thread <id> --text <说明改了什么或为何不改>
   ```

## SERVE-3 形式源码与 `explain/` 的两层清洁边界

形式源码与人类呈现层严格按双向隔离边界切分，禁止在形式源码内混写面向读者的概念转译长文：

| 层级 | 存放位置与写者 | 承载内容与工具覆盖规则 |
|---|---|---|
| **1. 形式源码层** | `structure/*.c4`、`theory/*.vdmsl`、`contract/*.vdmsl`、`behavior/*.qnt`（归 `ssot-write-*`） | 仅留 `REQ-<n>` 锚点、类型的概念关系标注（`VDM-3`）、`.c4` 一句职责（供 `diagram-only review`）、头指令（`@title`/`@hazard`/`@contracts`）及 `explicit function` 简短英文 `test oracle`（供 VDM-6）；禁混写概念转译导读 |
| **2. 人类呈现叠加层** | `<design>/explain/<theory\|contract\|behavior>/<M>.json`（英文 `explain/en/`）与 `<design>/diff/`（100% 归 `ssot:presenter`） | 站点构建期覆盖全部人类可见标题（含 `participant:<id>` 泳道名与 `value:<name>` 常量标签）、摘要、枚举与字段业务名、定制 Gherkin 及跨版本 `visual semantic diff` |

- **读取边界**：`ssot check`、`ssot status` 与 `ssot render` 均不读写 `<design>/explain/`；严禁在未同步前交付或截图下层页面。
- **语言隔离**：中文页面（`--lang zh`）仅叠加 `explain/<layer>/`，英文页面（`--lang en`）仅叠加 `explain/en/<layer>/`；双语独立统计新鲜度与孤立项，缺项不跨语言借用。
- **页面需求链接与哈希稳定**：交互页 `reqIds` 扫描词表描述，`explain/` 描述须保留 `REQ-<n>` 以维持需求链接；`ssot explain` 计算 AST/IR 哈希时剥离全部注释，修改注释不触发 `stale`。

## SERVE-4 出站呈现同步

派发 `ssot:presenter` 的时机见 `ORCH-4`，写作程序与 `explain.jargon` 禁词表见 `ssot-present`。

- **查状态**：主会话可随时运行只读的 `ssot explain check <design> --json`（快速编译，不跑模拟或 QuickCheck），看 `summary.{fresh, stale, missing, orphaned, optionalMissing, jargon, naming}`、`items[]`、`jargonViolations[]` 与 `nameConflicts[]`。
- **写入输入格式**：`ssot explain write` 接收裸条目映射 `{ "<key>": { "title", "summary"?, "description"?, "concern"?, "section"?, "quotes"?, "gherkin"? } }`，不套落盘文件的 `{ schema, carrier, module, items }` 外层包装，也不写 `version` 字段（由工具自动盖哈希）。
- **落盘位置**：`explain/<theory|contract|behavior>/<M>.json`，英文在 `explain/en/`；带 `--prec R` 时的 `@R.json` 规则见 `READ-3.1`。

## SERVE-5 交互页面分区与 11 类页面对照

### SERVE-5.1 四大导航分区与页面标题

`ssot serve` 仅在设计存在对应页面时创建导航分区（至多下表 4 个），标题与 GLOS-2 11 类桥梁表 100% 一致，支持下钻、面包屑、侧栏树、平移缩放与热更新：

| 导航分区（ZH / EN） | 包含页面（Route ID 与人类 UI 标题） | 呈现要点 |
|---|---|---|
| **系统架构** (`Architecture`) | `<view.id>`（系统架构图：`<视图标题>`） | 记法、形状、颜色与图例按元素种类绘制，图标优先取可识别 `technology` |
| **部署拓扑** (`Deployment`) | `<deploymentView.id>`（部署拓扑图：`<部署视图标题>`） | 虚线节点框标标题、节点种类、标签与描述；实例按种类绘制并附模型推导箭头 |
| **业务规则** (`Business rules`) | `layers`「规则依赖全景」、`contract:<M>`「业务规则 · `<标题>`」、`examples:<M>`「操作示例 · `<标题>`」、`theory:<M>`「通用数据与计算规则 · `<标题>`」、`examples:<M>`「计算示例 · `<标题>`」 | `layers` 自上而下呈 `business -> architecture -> store -> theory`（空层省略）；规则页展示自动规则核验态势、数据一致性规则与业务操作，形式源码折叠在底部 |
| **协作流程** (`Collaboration flows`) | `wirings`「多方协作流程」、`wiring:<M>`「协作流程 · `<标题>`」、`trace:<M>:violation`「违规回放 · `<标题>`」、`trace:<M>:<target>`「场景回放 · `<目标标题>`」 | 总览页列协作流程与红线核验状态；详情页按分节与 `participant_*` 排布流程与异常故障带，下区列红线规则与关键业务场景胶囊 |

### SERVE-5.2 示例页与流程回放页

- **契约 `examples:<M>`**（操作示例页）：在极小状态（每种身份 2 个、集合/映射至多 2 项、调用可用第 3 新身份、结果至多改 2 处）枚举导出隐式操作与状态 `inv`（显式操作与契约内函数无示例），按结果形状分组并展示 `pre`/`post`/`inv` 最小反例。
- **理论 `examples:<M>`**（计算示例页）：对导出非 `law_*` 函数在极小合规输入（自然数 0..2、每种身份 2 个、集合/映射至多 2 项，满足类型、记录与字段 `inv`）上展示算出结果或全部允许结果，以及 `pre`/`post` 最小反例。
- **流程回放页（`trace:<M>:violation` 与 `trace:<M>:<target>`）**：
  - **最短因果切片**：`reachability witness` 取定向模拟到达它的最短轨迹；焦点从最后一步调用与变化实体出发，沿共同实体向前扩展，无关步骤折叠为单行并标注被折叠动作名。
  - **泳道、崩溃带与过期消息**：按声明次序绘出现参与者及右侧被调业务模块；`epoch_<id>` 变化绘跨泳道崩溃重启带；发出代次已退出的在途消息标红注代次；结束仍在途且单收件人画虚线；右侧高亮被违性质或目标相关变量变化。

### SERVE-5.3 路由与锚点

- **图路由与元素锚点**：路由为 `#/<route-id>`（如 `#/index`、`#/theory:Money`、`#/wiring:checkout_retry`）；节点锚点 `#node-<id>`，SVG 箭头锚点 `#edge-<src>--<dst>[--n]`。

## SERVE-6 `visual semantic diff`（`ssot diff`）送审

`ssot diff` 为已提交改动生成落盘于 `<design>/diff/[en/]diff[@<prec>].json` 的整块单元级变更对照：页面右上角可切换「修改前 / 对比版本 / 修改后」，修改前单元标品红、修改后标青色，未改部分照常显示。

1. **先提交**：确认形式与 `explain/` 改动已全部 `git commit`，记下改动前提交 `<rev>`，以 `--base <rev>` 派发 `ssot:presenter`（程序见 `PRES-4`）。
2. **送审**：回复用户并附 `ssot serve` 链接与受影响路由；页面默认进入对照视图。
3. **重写或清除**：设计再有改动时页面提示对照过期并仅显示当前设计；需继续对照时以同一 `<rev>` 重派；审阅结束后让它清除。

- **布局与整图删除**：C4、部署拓扑与规则依赖全景将修改前与修改后单元联合排版；整图被删时页面仍保留该图并仅显示修改前。
- **双语与多分支**：`--lang en` 仅作用于英文页面（`diff/en/`），`--lang zh` 仅作用于中文页面（`diff/`）；`--prec R` 仅作用于分支 `R`（`diff@R.json`）。
