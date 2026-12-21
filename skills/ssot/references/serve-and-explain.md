# 实时预览、评论闭环与呈现讲解规范

本规范定义 `ssot serve` 的安全运行与生命周期、Artideck 评论处理闭环、形式载体注释与 `explain/` 的三层分工、交互页面的路由与呈现规则，以及修改前/修改后对照送审。

## SERVE-1 实时预览与生命周期

> [!WARNING]
> **隔离与正规呈现红线：** 严禁任何隔离子代理（`ssot:reviewer`、`ssot:reader`、`ssot:hotspot`）启动或重启 `ssot serve`；预览终端仅由主会话统一管理。面向用户交付或展示 SSoT 设计时，必须且仅能通过同步 `explain/` 后的主会话 `ssot serve` 交互工作台呈现，严禁用 `ssot render` 盲审静态导出图或另建散文流水账页面顶替 `ssot serve`。

### 主会话预览常开生命周期

1. **启动与复用**：主会话执行任何 SSoT 任务期间，保持该设计的 `ssot serve <design>` 在后台终端持续运行；若终端已存在则直接复用。存在解释变体时，为每个需查看的解释各启一个 `ssot serve <design> --reading <解释名>`。用户需要英文页面时另启一个带 `--lang en` 的终端（可与 `--reading` 组合）。
2. **依赖缺失处置**：若工具报告 `PATH` 上缺少 `adeck`，告知用户按 `https://artideck.dev` 安装，不阻塞纯检查任务。
3. **每次回复附链接**：主会话每次回复用户均附上页面链接；提及具体图表时，同时给出路由（如 `#/checkoutView`）与图索引表中的标题。
4. **退出与清理**：任务结束且用户不再查看页面时，向该后台终端发送 `Ctrl-C`（`SIGINT`）或 `SIGTERM`。`ssot serve` 停止文件监听、终止运行中的 Quint 与 VDMJ Java 进程、删除自己的 `ssot-site-*` 暂存目录，并以退出码 `0` 退出。

### 页面落位与局部失败降级

- **页面落位与幂等**：项目目录取设计所在 git 仓库根目录（设计不在 git 仓库时命令拒绝运行，见 `SSOT-0`），页面写入 `<项目目录>/.artideck/html/ssot-<相对路径 slug>`（解释变体为 `html/ssot-<slug>--<解释名>`，英文页面末尾再加 `--en`）；同一设计并发启动多个 `ssot serve` 写出相同页面。
- **启动输出**：启动后依次打印页面链接与本地链接、项目目录、「评论送达」状态行及图索引表（含分区、图 id、路由、标题）。
- **局部编译失败策略**：某下游层编译失败时，页面仅跳过该层及依赖它的图表（理论或契约失败跳过契约与接线分区，生成 `.gen/contract.qnt` 失败跳过接线分区，单个行为模块失败仅跳过该模块的图）并在终端打印原因；若结构层编译失败，页面保留上一版有效内容不清空。

## SERVE-2 Artideck 评论钩子与处理闭环

### 评论送达与唤醒机制

- `ssot serve` 打印链接前，会通过 `~/.artideck/hook/` 钩子替启动会话登记评论送达，并在终端打印「评论送达」状态行。
- 已安装 Artideck 集成（见 SETUP-1）时，用户提交评论会直接唤醒主会话；未安装集成时，仅在用户主动提起后读取评论。

### 评论处理标准步骤

1. **拉取完整评论**：在 `ssot serve` 打印的项目目录下运行：
   ```bash
   adeck comment list --artifact <页面> --sections all --detail --json
   ```
2. **定位目标对象**：
   - 用 `anchor.route` 对照图索引表确定所属图表（如 `#/contract:Shop_Ledger`）。
   - 用 `anchor.selector` 定位具体元素：节点为 `#node-<节点 id>`，SVG 箭头为 `#edge-<起点>--<终点>[--n]`，HTML 页为对应卡片选择器。
   - 若评论落在空白处或框选区域，结合 `anchor.kind` 与附带截图确认意图。
3. **路由并处理**：依据评论内容，从主手册任务入口选择对应写作、判断或需求 skill 执行修改或论证。
4. **回复处理结果**：完成后运行：
   ```bash
   adeck comment reply --artifact <页面> --thread <id> --text <说明改了什么或为何不改>
   ```

> [!CAUTION]
> 仅当用户明确表示某条评论「已解决」时，才可运行 `adeck comment resolve`；否则保留未解决状态，由用户在页面上自行标记。

## SERVE-3 形式载体注释与 `explain/` 三层分工

形式载体（`structure/*.c4`、`theory/*.vdmsl`、`contract/*.vdmsl`、`behavior/*.qnt`）保持纯粹形式化规格，不夹写面向读者的长篇中文讲解。注释与讲解严格按以下三层分工：

| 层级 | 存放位置 | 工具读取与覆盖规则 | 典型内容 |
|---|---|---|---|
| **1. 功能性注释** | 形式载体源码 | **工具硬读取，不受 `explain/` 覆盖** | `REQ-<n>` 需求锚点；Quint `participant_<id>` 上方首行 `// <泳道名>`；Quint `safety`/合取项/`witness*` 上方 `// <说明>`（直供 `wiring:<M>` 与违例轨迹）；VDM `state` 上方 `-- <说明>`（直供契约 `examples:<M>` 状态卡片） |
| **2. 轻量标注与说明注释** | 形式载体源码 | 载体允许；无 `explain/` 时作呈现回退，并作显式函数预期值依据 | VDM 模块头与定义前 `--` 说明、引号值映射、字段行尾注释；Quint `// 标题：`、`// 担心：`、`// --- <路径名> ---` 分节线及声明注释（`// 盒子：` 起之后行被忽略） |
| **3. 面向读者的完整讲解与定制 Gherkin** | `<design>/explain/`（英文：`<design>/explain/en/`） | 站点构建期（`ssot serve`）读取并覆盖第 2 层回退文本；改注释不触发哈希过期 | `explain/<theory\|contract\|behavior>/<M>.json` 中的条目讲解与可选模块级 `gherkin`；英文讲解在 `explain/en/` 下同名子目录 |

- **读取边界与呈现时机**：`ssot check`、`ssot status` 与 `ssot render`（仅导 C4 图）均不读写 `<design>/explain/`；`explain/` 仅在形式切片通过盲审后、面向用户呈现 `ssot serve` 前按 `SERVE-4` 填写与同步，严禁在未填说明前对下层页面截图或送审。
- **讲解按语言分开**：中文页面只叠加 `explain/<层>/`，英文页面（`ssot serve --lang en`）只叠加 `explain/en/<层>/`；两种语言各自计算新鲜度与孤立项，英文缺项回退到第 2 层注释，不借用中文讲解。界面与从规格自动派生的文字随页面语言切换，设计里写的标题与注释按原文呈现。
- **页面需求链接**：交互页 `reqIds` 扫描词表描述，若 `explain/` 描述省略 `REQ-<n>` 会丢失页面上的需求链接（不影响 `ssot check` 校验）。
- **哈希稳定性**：`ssot explain` 计算 AST/IR 版本哈希时严格剥离全部 VDM `--`/`/* */` 与 Quint `//`/`/* */` 注释，修改注释永不触发 `stale`。
- **注释矛盾处置**：若载体注释与其说明的定义/声明矛盾，按 SSOT-6 裁决（有来源的一方为准，均无来源或来源冲突则交用户拍板）。

## SERVE-4 呈现前讲解与 Gherkin 同步程序

准备面向用户启动、刷新或交付交互页面前，必须按以下顺序完成 `ssot explain`（`check` → `write` → `prune`）与 `ssot serve` 闭环，严禁绕过 `ssot explain` 交付未同步讲解的页面，也严禁用静态盲审图或散文流水账页面替代交互页面：

1. **检查讲解状态**（快速编译，不跑模拟或 QuickCheck）：
   ```bash
   ssot explain check <design> --json [--lang en] [--reading <解释名>]
   ```
   返回 JSON 含汇总 `summary.{fresh, stale, missing, orphaned, optionalMissing}` 及逐条明细 `items[]`（含 `status`、`required` 等字段）。
2. **写入或更新讲解**：对 `missing` 与 `stale` 模块运行：
   ```bash
   ssot explain write <design> <vdm|quint> <module> (--stdin | --file <json>) [--lang en] [--reading <解释名>]
   ```
   - `vdm` 自动落位到 `explain/theory/<M>.json` 或 `explain/contract/<M>.json`；`quint` 落位到 `explain/behavior/<M>.json`；带 `--lang en` 时落位到 `explain/en/` 下同名子目录。
   - 命令自动写入当前精确 AST/IR 版本哈希。
   - 若写入可选模块级 `gherkin` 条目，工具自动校验语法结构及 `sourceKeys`/`traceTarget` 引用合法性。
3. **清理孤立条目**：对已删除定义或模块的残留讲解运行：
   ```bash
   ssot explain prune <design> [--lang en] [--reading <解释名>]
   ```
4. **刷新预览**：启动或等待后台 `ssot serve <design>` 自动热更新。

- **英文页面**：用户要看英文页面时，带 `--lang en` 对英文讲解执行步骤 1–3，英文讲解用英文书写，再启动或等待 `ssot serve <design> --lang en`。

- **零手写 Gherkin 回退**：未在 `explain/` 编写定制 `gherkin` 时，页面与 `ssot gherkin` 均自动从形式规格与轨迹派生 Gherkin 规约。
- **多解释落位规则**：带 `--reading R` 时 `write` 与 `prune` 的 `@R.json` / 共用 `.json` 落位规则见 READ-3。

## SERVE-5 交互页面分区与路由对照

### 分区与交互能力

`ssot serve` 页面只为设计里有图的类别建分区（至多下表四个），支持点击元素下钻、前进/后退、面包屑、侧栏树、平移缩放与热更新（重载自动保留当前路由）：

| 分区 | 包含页面（图 ID 与标题） | 渲染要点 |
|---|---|---|
| **C4 视图** | `<view.id>`（自 `index` 起） | 记法、形状、颜色与图例按元素种类绘制，图标优先取可识别的 `technology`，否则回退元素种类 |
| **部署** | `<deploymentView.id>` | 虚线节点框标标题、`[Deployment Node: <种类>]`、标签与描述；实例按 `container`/`store`/`#external` 种类绘制并附模型推导箭头 |
| **契约** | `layers`「契约分层」、`theory:<M>`「理论代数」、`examples:<M>`「函数举例」、`contract:<M>`「契约规则总览」、`examples:<M>`「场景举例」 | `layers` 自上而下呈 `business -> architecture -> store -> theory`（空层省略）；`theory:<M>` 展示 PO 态势、代数类型、推导函数与 `law_*`；`contract:<M>` 展示状态铁律、中文前提/承诺与折叠原始 VDM-SL |
| **接线** | `wirings`「接线总览」、`wiring:<M>`「流程与底线」、`trace:<M>:violation`「违例故事板」、`trace:<M>:<target>`「场景故事板」 | `wirings` 展示担心卡片与底线状态；`wiring:<M>` 按分节线与 `participant_*` 排布步骤链，崩溃收入底部红色故障带，下区列底线与覆盖胶囊 |

### 示例图与轨迹图索引

- **示例图（`examples:<M>`）**：理论「函数举例」与契约「场景举例」的极小枚举边界、按结果形状分组及 `pre`/`post`/`inv` 反例呈现规则统一见 `VDM-7`。
- **轨迹图（`trace:<M>:*`，分区内统称「去噪泳道故事板」）**：最短路径因果切片、参与者泳道、崩溃带、在途消息、右侧值列高亮与无关步骤折叠规则统一见 `QNT-6`。

### 路由与锚点规范

- **图路由**：`#/<图 id>`（例如 `#/index`、`#/theory:Money`、`#/wiring:checkout_retry`）。
- **元素锚点**：节点为 `#node-<节点 id>`，SVG 箭头为 `#edge-<起点>--<终点>[--n]`。
- **职责边界**：`ssot serve` 交互页面供用户阅读与评论（11 类页面见 `GLOS-2`）；截图盲审仅限 `ssot-verify-structure` 审阅 `ssot render` 导出的 C4 逻辑视图与部署视图 PNG，理论、契约与行为盲审直接审形式源码与诊断，不看任何页面或截图。

## SERVE-6 对照补丁送审程序

对照补丁让用户在页面上 review 一次已提交的改动：修改前的单元标品红「修改前」，修改后的单元标青色「修改后」，页面右上角可切换修改前、对照与修改后。它不是逐行 diff：补丁只按整块单元替换，未改动的部分照常显示。

> [!CAUTION]
> 单元是整块的。C4 与部署图的单元是一个节点或一条关系，分层图是一个模块或一条依赖，HTML 页是一个条目（操作、类型、规律、场景、接线、步骤等）或一整段（Gherkin、状态、读写矩阵等）。单元里任何可见内容改了，都必须把整个单元同时列入 `remove` 与 `add`；严禁只列改动的字段或句子。

1. **先提交**：确认本次改动已全部 `git commit`（`SSOT-0`），记下改动前的提交作为 `<起点>`（通常是切片的「记起点」提交）。
2. **列出单元**：对每张受影响的图写 `{ "<图 id>": { "remove": [...], "add": [...] } }`，图 id 即页面路由 `#/<图 id>`。
   - 不确定单元 id 时先传空对象 `{}` 运行一次：命令逐条列出每张图里应列入而未列入的单元。
3. **写补丁**：
   ```bash
   ssot explain patch <design> --base <起点> (--stdin | --file <json>) [--lang en] [--reading <解释名>]
   ```
   命令取出 `<起点>` 时的设计，与当前设计各自编译并生成全部图，校验列出的单元，再把修改前单元的完整内容写入补丁。退 `1` 时按逐条原因补列或删列后重跑。
4. **送审**：回复用户时附页面链接与受影响图的路由；页面默认显示对照。
5. **重写或清除**：设计又有改动后页面提示补丁过期、只显示当前设计；需要继续对照时以同一 `<起点>` 重跑步骤 1–3。review 结束后运行 `ssot explain patch <design> --clear` 删除补丁。

- **布局**：C4、部署与分层图在对照时把修改前与修改后的单元一起排一次版；被替换的叶子节点两张卡并排，只看一侧时另一侧位置留空。
- **整图删除**：补丁中某张图在当前设计里已不存在时，页面仍保留这张图，只有修改前。
- **英文与多解释**：`--lang en` 的补丁只作用于英文页面；`--reading R` 的补丁只作用于该解释的页面。
