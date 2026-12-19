# 实时预览、评论闭环与呈现讲解规范

本规范定义 `ssot serve` 的安全运行与生命周期、Artideck 评论处理闭环、形式载体注释与 `explain/` 的三层分工，以及交互页面的路由与呈现规则。

## SERVE-1 实时预览、回环安全与 VPN 代理

> [!WARNING]
> **安全与隔离红线：**
> 1. 严禁向 `adeck start` 直接传入非回环 `--host`（会导致 Artideck 强制启用 `?key=` 认证并破坏本地免密访问）；远程查看一律通过 `ssot serve` 自动维护的 VPN 反向代理。
> 2. 严禁任何隔离子代理（`ssot:reviewer`、`ssot:reader`、`ssot:hotspot`）启动或重启 `ssot serve`；预览终端仅由主会话统一管理。

### 主会话预览常开生命周期

1. **启动与复用**：主会话执行任何 SSoT 任务期间，保持该设计的 `ssot serve <design>` 在后台终端持续运行；若终端已存在则直接复用。存在解释变体时，为每个需查看的解释各启一个 `ssot serve <design> --reading <解释名>`。用户需要英文页面时另启一个带 `--lang en` 的终端（可与 `--reading` 组合）。
2. **依赖缺失处置**：若工具报告 `PATH` 上缺少 `adeck`，告知用户按 `https://artideck.dev` 安装，不阻塞纯检查任务。
3. **每次回复附链接**：主会话每次回复用户均附上本地页面链接（存在 VPN 代理时一并附免认证 VPN 链接）；提及具体图表时，同时给出路由（如 `#/checkoutView`）与图索引表中的标题。
4. **退出与清理**：任务结束且用户不再查看页面时，向该后台终端发送 `Ctrl-C`（`SIGINT`）或 `SIGTERM`。`ssot serve` 停止文件监听、终止运行中的 Quint 与 VDMJ Java 进程、删除自己的 `ssot-site-*` 暂存目录、**仅关闭自身启动的 VPN 代理（不关闭复用的代理）**，并以退出码 `0` 退出。

### 回环服务、VPN 代理与局部失败降级

- **页面落位与幂等**：项目目录默认取设计所在 git 仓库根目录（非 git 仓库时回退为设计目录的父目录），页面写入 `<项目目录>/.artideck/html/ssot-<相对路径 slug>`（解释变体为 `html/ssot-<slug>--<解释名>`，英文页面末尾再加 `--en`）；同一设计并发启动多个 `ssot serve` 写出相同页面。
- **启动输出**：启动后依次打印「评论送达」状态行、本地与 VPN 链接、项目目录及图索引表（含分区、图 id、路由、标题；图 id 与 `ssot render` 相同）。
- **回环与 VPN 代理**：Artideck 固定监听 `127.0.0.1`（免 `?key=` 认证）。`ssot serve` 自动检测 VPN 网卡（`100.64.0.0/10`，如 NetBird/Tailscale）并启动或复用反向代理；可用 `SSOT_VPN_HOST=<ip>` 指定地址，或 `SSOT_VPN_HOST=off` 关闭代理。
- **局部编译失败策略**：某下游层编译失败时，页面仅跳过该层及依赖它的图表（跳过范围与 `ssot render` 一致）并在终端打印原因；若结构层编译失败，页面保留上一版有效内容不清空。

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
| **1. 功能性注释** | 形式载体源码 | **工具硬读取，不受 `explain/` 覆盖** | `REQ-<n>` 需求锚点；Quint `participant_<id>` 上方首行 `// <泳道名>`；Quint `safety`/合取项/`witness*` 上方 `// <说明>`（直供 `properties:<M>` 与违例轨迹）；VDM `state` 上方 `-- <说明>`（直供契约 `examples:<M>` 状态卡片） |
| **2. 轻量标注与说明注释** | 形式载体源码 | 载体允许；无 `explain/` 时作呈现回退，并作显式函数预期值依据 | VDM 模块头与定义前 `--` 说明、引号值映射、字段行尾注释；Quint `// 标题：`、`// 担心：`、`// --- <路径名> ---` 分节线及声明注释（`// 盒子：` 起之后行被忽略） |
| **3. 面向读者的完整讲解与定制 Gherkin** | `<design>/explain/`（英文：`<design>/explain/en/`） | 站点构建期（`ssot serve` 与 `ssot render`）读取并覆盖第 2 层回退文本；改注释不触发哈希过期 | `explain/<theory\|contract\|behavior>/<M>.json` 中的条目讲解与可选模块级 `gherkin`；英文讲解在 `explain/en/` 下同名子目录 |

- **读取边界与评审准绳**：`ssot check` 与 `ssot status` 不读写 `<design>/explain/`；`ssot render` 与 `ssot serve` 同走站点构建，若 `<design>/explain/` 存在会将其文案叠加到 `theory:<M>`、`examples:<M>` 及覆盖目标 `trace:<M>:*` 上（无论新鲜或过期），因此评审时须以形式源码为准（呈现前应先同步 `explain/`）。
- **讲解按语言分开**：中文页面只叠加 `explain/<层>/`，英文页面（`ssot serve --lang en`）只叠加 `explain/en/<层>/`；两种语言各自计算新鲜度与孤立项，英文缺项回退到第 2 层注释，不借用中文讲解。界面与从规格自动派生的文字随页面语言切换，设计里写的标题与注释按原文呈现。
- **页面需求链接**：交互页 `reqIds` 扫描词表描述，若 `explain/` 描述省略 `REQ-<n>` 会丢失页面上的需求链接（不影响 `ssot check` 校验）。
- **哈希稳定性**：`ssot explain` 计算 AST/IR 版本哈希时严格剥离全部 VDM `--`/`/* */` 与 Quint `//`/`/* */` 注释，修改注释永不触发 `stale`。
- **注释矛盾处置**：若载体注释与其说明的定义/声明矛盾，按 SSOT-6 裁决（有来源的一方为准，均无来源或来源冲突则交用户拍板）。

## SERVE-4 呈现前讲解与 Gherkin 同步程序

仅在准备面向用户启动或刷新交互页面前，按以下顺序同步讲解：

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

### 示例图、轨迹图与评审专用图索引

- **示例图（`examples:<M>`）**：理论「函数举例」与契约「场景举例」的极小枚举边界、按结果形状分组及 `pre`/`post`/`inv` 反例呈现规则统一见 `VDM-7`。
- **轨迹图（`trace:<M>:*`，分区内统称「去噪泳道故事板」）**：最短路径因果切片、参与者泳道、崩溃带、在途消息、右侧值列高亮与无关步骤折叠规则统一见 `QNT-6`。
- **评审专用图（`box:<M>`、`composition:<M>`、`properties:<M>` 等）**：仅经 `ssot render` 导出，不进入交互页；盒子图读法见 `VCTR-1`，组合图与性质图读法见 `QNT-6`，全部 19 类产物与导出条件见 `GLOS-2`。

### 路由与锚点规范

- **图路由**：`#/<图 id>`（例如 `#/index`、`#/theory:Money`、`#/wiring:checkout_retry`）。
- **元素锚点**：节点为 `#node-<节点 id>`，SVG 箭头为 `#edge-<起点>--<终点>[--n]`。
- **受众边界**：`ssot serve` 交互页面仅供用户阅读与评论；盲审验收一律以 `ssot render` 导出的 PNG（含评审专用图）为准。
