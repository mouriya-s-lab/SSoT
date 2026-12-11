---
name: ssot
description: SSoT 核心（必读）：SSoT 是随代码落地、从宏观到微观逐步建模的机会，不证明设计完美、不保证没有 bug；一个位置默认不可见，深度与精度由具体担心及问题热点溯源（高频改动文件 → commit → issue）决定；skill 树怎样分层、怎样组合；命令、诊断、评审者与准入勘探员/热点溯源员、工作边界。任何 ssot 任务先完整读本 skill，再按第五节加载要用的 skill。
---

# ssot

## 一、SSoT 是什么，不是什么

SSoT 给一个系统一个机会：随着代码落地，从宏观到微观逐步建模。设计分三层，复杂度依次升高：

| 层 | 载体 | 回答什么 |
|---|---|---|
| 结构 | LikeC4 | 由什么组成、谁调用谁、部署在哪里、信任边界在哪里 |
| 理论与盒子 | VDM-SL | 理论（`theory/`，`Span(Set)`）：跨盒子共用的无状态值代数、不变式与代数定律（`law_*`）；盒子（`contract/`，`Span(Graph)`）：一个底层元素对外有哪些端口、线上传什么、承诺什么 |
| 接线 | Quint | 盒子怎样接在一起、状态怎样反馈、跨连接的先后与收束 |

下层只在写下时才存在，存在时只对照上层检查。上游清晰时，往下填充局部才可靠；这是三层单向可验证的用处。

SSoT 不证明设计完美无缺，不保证系统没有 bug，也不是一份要写满的模板。业务边界尚在变动、也没有浮现出具体担心或反复修补的问题热点时，规格本身可能是错的；这时对全系统做前置形式化证明没有意义，无关之处应当保持留白。

## 二、默认不可见

一个位置（一个 C4 元素，或元素之间的一条连接）默认停在图上的一个框或一个箭头，里面不展开。停在这里不是欠账：局部保持不可见，别处真正出错时才不会被它干扰。

不预设一切都不可靠、每个对端都会使坏，再为这些渺小的通道一一建模。上游与业务足够清晰时，往下填充局部才变得可靠；标准范式、排错简单的地方，不值得为它展开与证明。

## 三、两条轴：深度与精度

### 深度由难度与问题热点决定

要不要把一个位置或一项跨边界值代数往下写一层（写共享的纯 VDM 理论、写某个元素的 VDM 盒子，或把盒子接进 Quint），按顺序回答三问；有一问答不出，就停在原处：

1. 这里有哪一个**具体的、可被证伪的担心**（来自要兑现的需求，或由 `ssot:hotspot` 从代码改动最多的文件 → 问题热点 → 修复 commit 与关联 issue 反推出）？
2. 只靠 C4 的边界与普通的编译检查，能不能定位它？能，就不往下写。
3. 往下写一层之后，哪一个非法值、错误的盒子或错误的接线会被模型揭露？

标准范式、写对容易、改动稳定或只是常规 CRUD 扩展的位置，第一问就答不出具体的担心。跨进程的先后、崩溃之后的收束、多方对同一份事实的并发（在 git 历史中常表现为同一批文件反复出现修复 commit、协同改动与关联 issue），常常三问都答得出。

### 精度由担心与热点反推的故障边界决定

写下盒子或接线时，不把一个元素的所有字段、分支与可能故障都写满，只精确到**挡住该担心、兑现该需求或覆盖热点 commit/issue 所暴露故障边界**所需的最小区分。热点溯源由 `ssot:hotspot` 运行 `ssot hotspots` 从高频改动文件反推到 commit 与 issue，只陈述端口调用与返回、进程崩溃重启及持久化结果的偏差，不带表字段、锁、状态码或调用栈。

| 层 | 无热点、与该担心/需求无关之处（默认留白） | 该担心/需求或热点 commit/issue 要求守住之处 |
|---|---|---|
| 理论 | 不建理论模块；单持有者身份与枚举留在对应契约盒子 | 仅当跨多个盒子共用无状态值代数（无单一运行时持有者）或存在可被 QuickCheck 证伪的代数定律（`law_*`）时，写出挡住该担心所需的最小类型、`inv`、纯函数与 `law_*`，取代调用方自报的布尔标志 |
| 盒子 | 只有端口签名；线的类型多为 `token`；函数体 `is not yet specified`；少写或不写 `post` | 写出挡住该错误或兑现该需求所需的 `state`、`pre`/`post` 与 `inv`；跨盒子共用值代数从 `theory/` import，不收调用方自报的布尔检查清单 |
| 接线 | 不接无关盒子；状态取最少的几种，数据抽象成身份 | 只接该担心涉及的盒子，以及触发该交错或热点 commit/issue 证实发生过的环境盒子（崩溃、乱序、重入） |

### C4 的基线不走深入三问

C4 的上下文与容器两层是默认画的导航图，按 C4 自己的用法写。组件层只在读图的人确实需要看清某个容器的内部划分时才画，由渲染图评审判断。三问只决定理论、盒子与接线。

## 四、只写核心

设计只写在连接不变时不会改的东西：由什么组成、各自负责什么、连接上承诺什么、跨连接的次序。在连接不变时可以替换的做法属于实现，不写进设计；一段细节保护某条不变量时，只写这条不变量。业务建在架构上，只经连接接入；架构不引用业务。设计只呈现当前的结果：决策的过程、被放弃的方案与来源论证不写进任何载体。

**需求。** `<design>/requirements.md` 不是载体：每条需求一个列表项，以 `REQ-<编号>` 开头，原文由用户给出（用户在对话里说的，或用户的材料里明写、由准入勘探摘录出来的），只编号、不改写。一条需求可以由结构回答（图上看得出），由某份纯理论、某个盒子或某张接线图兑现，也可以不建模（标准范式，留给代码）。只有当一个 VDM 定义或 Quint 声明确实兑现某条需求时，才在紧贴它首行之上的连续注释里写出编号（逐个写全，不写范围）。LikeC4 里不写需求编号。不要求每条需求都附着。

## 五、skill 树与组合

### 分层

| 层 | skill | 是什么 |
|---|---|---|
| 核心 | `ssot` | 本文件 |
| 核心 | `ssot-judge` | 对一个位置或一项候选担心（含热点 commit/issue 溯源）做深入判断 |
| 核心 | `ssot-requirement` | 收下一条需求，并在同一次调用里对它做深入判断 |
| 核心 | `ssot-iterate` | 日常迭代补充：随代码落地结合静态勘探与 commit/issue 热点溯源，判断哪些增量进入或更新 SSoT、哪些留在代码里 |
| 核心 | `ssot-migrate` | 存量项目迁移（`ssot-iterate` 的全景放大版）：勘探全局立起 C4 基线，结合全仓 commit/issue 热点把区域分流为停在 C4 或排入 `ssot-iterate` |
| 载体 | `ssot-c4` | LikeC4 的写法、惯用法与禁止项 |
| 载体 | `ssot-vdm` | VDM-SL 理论（纯值代数与 `law_*`）和盒子（端口与反馈线）的写法、按需降级到 Quint、禁止项与评审判据 |
| 载体 | `ssot-quint` | Quint 接线与反馈的写法、性质与覆盖目标、禁止项 |
| 操作 | `ssot-write-level`、`ssot-write-deploy`、`ssot-write-theory`、`ssot-write-contract`、`ssot-write-behavior` | 写一个切片 |
| 操作 | `ssot-verify-structure`、`ssot-verify-theory`、`ssot-verify-contract`、`ssot-verify-behavior` | 评一个切片 |

每个操作 skill（及 `ssot-iterate`、`ssot-migrate`）总是与它的载体 skill 一起完整读：

| skill | 同时读 |
|---|---|
| `ssot-iterate`、`ssot-migrate`、`ssot-write-level`、`ssot-write-deploy`、`ssot-verify-structure` | `ssot-c4` |
| `ssot-write-theory`、`ssot-verify-theory`、`ssot-write-contract`、`ssot-verify-contract` | `ssot-vdm` |
| `ssot-write-behavior`、`ssot-verify-behavior` | `ssot-quint`，以及它接进来的盒子所需的 `ssot-vdm` |

### 判断与操作 skill 是盒子，载体 skill 是规则

载体 skill（`ssot-c4`、`ssot-vdm`、`ssot-quint`）是一种载体的写法与判据，被操作 skill 引用，自己不执行。核心里的 `ssot-judge`、`ssot-requirement`、`ssot-iterate`、`ssot-migrate` 与全部操作 skill 是可组合的盒子，开头用六项写明接口：

| 项 | 含义 |
|---|---|
| 输入 | 它消费什么：一个位置、一条需求、一份局部改动或存量材料、一个视图、一个元素、一个担心（及热点溯源）、一组图片、一组发现 |
| 可读 | 能读哪些设计文件与工具输出；本 skill 树里的文件总是可读 |
| 可改 | 本切片拥有的文件与元素，此外一律不改 |
| 可运行 | 可运行的 `ssot` 命令 |
| 输出 | 改动；交给评审的材料（图片路径，或模块路径与诊断）；发现；判断；准入与热点分流报告 |
| 上抛 | 什么情况说明上层有误，交回什么事实 |

skill 之间不互相调用：写作 skill 不派评审，也不自己接着做别的切片；属于别的切片的事，在输出或上抛里写明该交给哪个 skill、哪个 `scope` 与 `reason`，由会话去接。读了本文件的会话按下面几种接法把它们接起来：

- **顺接：** 深入判断 → 写 → 渲染 → 评审。
- **反馈：** 评审的发现属于当前切片、且有明确的修法时，接回同一个写作 skill；属于上层的，按上抛处理；属于需要使用者拍板的判断，交给使用者。检查通过、且评审没有当前切片内的阻塞发现时结束，不以零发现为终点。
- **并接：** 互不相交的切片可以并行。
- **上抛：** 写作 skill 交回“上层划分有误”的事实（元素放错层、该有的元素不存在、关系方向或归属错了），会话把它接到上层那个切片的写作 skill。
- **先后来自输入：** 一个 skill 的输入没准备好，就先接产出它的 skill。`ssot-iterate`、收需求与深入判断需要参照已有的结构基线（存量项目还没有结构基线时，先由 `ssot-migrate` 筛出全局基线并接 `ssot-write-level` 立好，再接 `ssot-iterate`）；写契约需要元素已在结构里、没有子元素并带 `#contract`，用到共享值代数时所依赖的理论模块在 `check` 下没有 error；写行为需要它接进来的契约模块（及其依赖的理论模块）在 `check` 下没有 error。

### 从哪里开始

**预览常开。** 主会话做任何 ssot 任务，从开始到结束都让该设计的 `ssot serve` 在运行：本会话已经起过、终端还在的，直接用它；否则在后台终端起 `ssot serve <design>`。它把设计的全部面向人读的图写成 Artideck 交互页面 `html/ssot-<设计目录>`（放在设计所在的 git 仓库根的 `.artideck/` 下），始终让 Artideck 仅绑定本机回环 `127.0.0.1`（不触发 `?key=` 认证），并自动在检测到的 VPN 网卡（`100.64.0.0/10`，如 NetBird/Tailscale；可用 `SSOT_VPN_HOST` 指定地址或 `SSOT_VPN_HOST=off` 关闭）上启动或复用已有反向代理，同时打印本机链接与免认证 VPN 链接、所在项目目录及图索引表（分区、图 id、路由、标题）；绝不直接向 `adeck start` 传非回环 `--host`（那会强制开启 `?key=` 认证），远程访问一律走 `ssot serve` 的 VPN 代理。这个页面的可视化体验目前依赖 Artideck，ssot 不负责安装它：`ssot serve` 报告 PATH 上没有 `adeck` 时，把提示转告用户，请用户到 Artideck 官网 <https://artideck.dev> 按说明安装。图内支持直接点击元素或下钻卡片进入子图（C4 逐层下钻、进入契约规则与场景举例、从接线总览进入流程与底线及泳道故事板），带返回/前进、面包屑与侧栏树；设计文件改动后自动重画并保持当前所在图的路由。同一份设计同时有两个 `ssot serve` 时，它们写出的页面相同。此后每一次回复用户都附上页面链接（有 VPN 代理时一并附上免认证 VPN 链接）；说到某张图时，说明它的路由（如 `#/checkoutView`）与标题（取自图索引表，图 id 与 `ssot render` 列出的相同）。ssot 任务结束、用户不再看页面时，再结束这个终端。派出去的子代理不起 `ssot serve`。

**讲解与形式载体分离（仅呈现时同步）。** `structure/*.c4`、`theory/*.vdmsl`、`contract/*.vdmsl` 与 `behavior/*.qnt` 保持纯粹的形式化规格，不夹写面向读者的中文讲解注释（只留形式定义与必要的 `REQ-*` 编号）。日常建模、`ssot check`、`ssot status` 与评审不读写、也不依赖 `<design>/explain/`；只在准备面向人启动或刷新呈现前，运行 `ssot explain check <design> --json`，用 `ssot explain write` 补齐 `missing`、更新 `stale` 条目，并可按需为模块写入单向派生的结构化 Gherkin 行为规约（条目 `gherkin`，受模块全量形式 AST/IR 复合哈希锚定、并校验 `sourceKeys` 与 `traceTarget` 引用合法性；未定制时 `ssot serve` / `ssot gherkin` 自动从 VDM 例子、证明义务与 Quint 最短轨迹零手写派生 Gherkin 基线），按需 `ssot explain prune` 清理 `orphaned`，再运行 `ssot serve <design>`。

- 用户要建立或扩展结构：`ssot-write-level`（顶层视图是 `index`）。
- 用户给出一条需求：`ssot-requirement`。
- 用户指出某个位置，或对一项候选担心做深入判断：`ssot-judge`。
- 日常开发落地了代码、改动了某个模块或处理了故障，要补充进 SSoT：`ssot-iterate`。
- 把整座存量项目或旧设计迁入 SSoT：`ssot-migrate`（先立全局 C4 基线并结合全仓 commit/issue 热点筛掉常规 CRUD 区域，再对重点热点区域逐个接 `ssot-iterate`）。
- 用户要求评审某个切片：对应的 verify skill。
- `ssot serve` 在打印页面链接之前，替启动它的会话向 Artideck 登记评论送达，并打印一行「评论送达」说明登记结果。装有 Artideck 对该 harness 的集成（从 Artideck 官网 <https://artideck.dev> 安装）时，页面上的评论由 Artideck 直接唤醒你；没有集成时，评论只在用户提起后由你去读。被评论唤醒，或用户说页面上有评论：在 `ssot serve` 打印的项目目录下运行 `adeck comment list --artifact <页面> --sections all --detail --json` 读全。一条评论是用户对图上那个位置说的话：`anchor.route` 是哪张图（`#/<图 id>`，对照图索引表），`anchor.selector` 是 `#node-<节点 id>`、`#edge-<起点>--<终点>[--n]` 或页面卡片选择器（落在空白处或框选时看 `anchor.kind` 与截图）。按它说的内容从上面几项里选起点；处理之后用 `adeck comment reply --artifact <页面> --thread <id> --text <话>` 写明改了什么，或为什么不改。`adeck comment resolve` 只在用户说这一条已经解决时用，否则留给用户在页面上标。
- 不确定已写下的东西是否一致：运行 `ssot status <design>`。它只报两类事实：已写下内容里的 error（按 LikeC4 → VDM 理论 `ssot-write-theory` → VDM 盒子 `ssot-write-contract` → Quint `ssot-write-behavior` 的优先级交给拥有那个切片的写作 skill），以及带 `#contract` 却还没有模块的元素（这个标签是已经做出的深入选择，模块缺了说明这次深入没做完；`check` 把它报成 `contract.module` 的 error，`status` 排在其余 error 之后单独报）。“没有前沿”不说明需求已经兑现，也不说明该往下写什么。

**越界提示。** 写作 skill 开始时运行 `git rev-parse HEAD` 记下开始时的提交；交付前运行 `ssot check <design> --scope <检查用的逻辑视图> --base <开始时的提交>`。清单列出逻辑视图之外的改动，逐项写明归属。保留归本切片的改动，其余列出的改动撤回，写进交付。部署切片用 `--scope index`，自己的部署改动也会列出。

**不保存过程状态。** 没有“已确认”“已评审”“已判断”的记录；判断与评审的结论只出现在本次交付里，设计里看得到的只有被写下的载体。用户在画板上的评论是对会话说的话，不写进设计目录。

## 六、单向可验证

```text
LikeC4 (structure/*.c4) ──gen──▶ .gen/structure.json（元素树、视图、带 #contract 的底层元素与模块名）
                                     │ 一个带 #contract 的底层元素 1:1 对应 contract/<fqn>.vdmsl
VDM 理论 (theory/<module>.vdmsl，纯类型/inv/值/函数/定律，无 state/operations，不绑 C4)
  │ import（单向无环：理论只可 import 理论；盒子可 import 理论与其他盒子）
  ▼
VDM 盒子 (contract/<fqn>.vdmsl) ──gen──▶ .gen/contract.qnt（盒子状态/Call + 按需可达的可映射理论类型；只读）
                                     │ import
Quint 接线 (behavior/*.qnt) ──回放──▶ 只回放轨迹里出现的契约调用，在原样 VDM（理论 + 盒子）里求初态与每次调用的 pre/post/inv 与 frame
```

只顺着这个方向写：下游缺了什么，回到上游去改；不在下游另写一份上游的事实。上游不为下游迁就：LikeC4 不为 VDM 的 import 画关系，也不为纯理论捏造 C4 元素；VDM 理论与盒子不为 Quint 改自己的事实；生成链对 VDM 的要求只落在名字与被契约盒子可达的类型映射上（`ssot-vdm` 第四节）。没有被接进 Quint 的盒子不要求出现在轨迹里。

## 七、命令

`ssot` 由 `ssot setup` 装进 PATH，入口是 `skills/ssot/scripts/ssot.ts`。

| 命令 | 作用 |
|---|---|
| `ssot setup` | 安装检查与渲染所需的工具，把 `ssot` 装进 PATH；细节见 [`references/setup.md`](references/setup.md) |
| `ssot gen <design>` | 重新生成 `.gen/`（含 `.gen/structure.json` 与 `.gen/contract.qnt`，后者按需降级契约盒子可达的可映射理论类型） |
| `ssot check <design>` | 全量检查：编译三种载体（含 `theory/*.vdmsl` 与 `contract/*.vdmsl`）、生成链新鲜度、跨载体规则、模拟、覆盖目标、回放、证明义务（含理论 `inv`/函数/`law_*`）；`--samples`、`--steps` 与 `--seed` 决定模拟规模与随机种子，`--deadline` 给它截止 |
| `ssot check <design> --scope <V>` | 仍编译全部内容，模拟、回放、QuickCheck 只在逻辑视图 V 的切片闭包内运行（含 V 中全部契约盒子及其传递 import 的理论模块）。报告归属 V 的诊断、被 V 中盒子传递 import 的理论诊断与全局诊断；尚未被任何盒子引用的理论文件若导致 VDM 编译失败（`compile.vdm`/`theory.module`），错误保持可见。模块的 `behavior.call`、`behavior.assume`、`behavior.participant` 只在该模块引用了 V 中某个节点的契约模块时报告；没接任何契约模块的行为模块不归任何视图，这些诊断只在全量检查中报告。行为层整体的诊断（如没有可运行模块）在每个视图都报告 |
| `ssot check <design> --scope <V> --base <rev>` | 另列出 `<rev>` 之后 V 之外的改动及其归属：元素（含 `technology`、`icon`）、关系与逻辑视图归 `ssot-write-level` 和所属视图；部署节点、实例与部署视图归 `ssot-write-deploy` 和显示它们的部署视图；理论、契约与行为文件分别归对应的理论（`ssot-write-theory`）、契约与行为切片。理论文件被 V 中某个契约盒子直接或传递 import 时不列出；删除的或没有编译成功的理论文件，按契约与理论文件里出现的 `from <模块名>` 扫描传递引用关系判断（删除的取 `<rev>` 时的内容）。行为文件引用了 V 中某个节点的契约模块时不列出；删除的或没有编译成功的行为文件，按文件里出现的契约模块名判断（删除的取 `<rev>` 时的内容）。视图改动含标题、描述；部署节点与实例的改动含标题、描述、标签（含信任边界标签）、技术与嵌套。部署改动不在任何逻辑视图内，`--scope index` 也全部列出 |
| `ssot serve <design>` | 把设计的面向人读的图写成 Artideck 交互页面 `html/ssot-<设计目录>`，保持 Artideck 仅监听本机回环 `127.0.0.1`（免 `?key=` 认证），并自动在检测到的 VPN 网卡（`100.64.0.0/10`，NetBird/Tailscale；`SSOT_VPN_HOST` 可覆盖、`SSOT_VPN_HOST=off` 可关闭）启动或复用反向代理（切勿向 `adeck start` 直接传非回环 `--host`，以免强制启用 `?key=` 认证），支持直接点击元素进入子图（C4 视图逐层下钻、进入契约规则总览与场景举例、契约分层进入各契约与理论代数、接线总览进入流程与底线及去噪泳道故事板），配合返回/前进、面包屑、侧栏树、平移缩放与设计改动热更新（重载时保留当前图路由），一直运行到 Ctrl-C 或 SIGTERM，随后关闭代理并以 `0` 退出；打印本机与免认证 VPN 链接、项目目录与图索引表。打印链接之前，它用 Artideck 的 agent 集成下载到 `~/.artideck/hook/` 的钩子程序替启动它的会话登记评论送达，并打印一行「评论送达」说明结果（已登记的会话，或没有登记的原因）。四个分区是 C4 视图、部署、契约（契约分层 + 每个理论模块「理论代数」+ 每个契约模块「契约规则总览」与「场景举例」）与接线（接线总览 + 每个模块「流程与底线」与各条「去噪泳道故事板」），默认展示中文业务语言并将原始 VDM/Quint 公式折叠在板底；每张图映射到独立 hash 路由 `#/<图 id>`（如 `#/theory:<模块名>`），节点锚定到 `#node-<节点 id>`（SVG 箭头锚定到 `#edge-<起点>--<终点>[--n]`），评论用 `adeck comment` 读与回复。需要 PATH 上的 `adeck`（可视化体验目前依赖 Artideck，ssot 不安装它，缺少时到 Artideck 官网 <https://artideck.dev> 安装）；给人看设计用，评审仍以 `ssot render` 导出的 PNG 为准 |
| `ssot explain check\|write\|prune <design> …` | 呈现期独立讲解管理（只做快速编译检查，不跑模拟或 QuickCheck，不改形式载体）：`check [--json] [--module <name>]` 按每项 AST/IR 版本哈希检查 `<design>/explain/` 里的 `fresh`/`stale`/`missing`/`orphaned`（含可选的模块级 `gherkin` 复合哈希条目）；`write <design> <vdm\|quint> <module> (--stdin \| --file <json>)` 合并条目并自动写入精确的当前版本哈希，写入 `gherkin` 条目时同时校验语法结构与 `sourceKeys`/`traceTarget` 引用（`vdm` 载体覆盖理论模块与契约盒子模块，分别存为 `explain/theory/<理论模块名>.json` 与 `explain/contract/<契约模块名>.json`，`quint` 存为 `explain/behavior/<行为模块名>.json`）；`prune <design>` 清理已删除条目与模块的孤立讲解 |
| `ssot gherkin <design> [--out <目录>] [--module <name>] [--json]` | 从编译后的理论、契约（含最小例子与证明义务）与接线（含安全底线与最短因果切片轨迹）以及 `<design>/explain/` 单向派生标准 Gherkin（`Feature` / `Rule` / `Scenario` / `Given-When-Then`）：存在版本锚定的定制 `gherkin` 时优先使用并标注来源与新鲜度，否则零手写自动派生；传 `--out <目录>` 时写出 `<目录>/<theory\|contract\|behavior>/<模块名>.feature` |
| `ssot render <design> [--out <目录>]` | 导出渲染图并按顺序列出 `<路径>\t<id>`：C4 视图（`index` → 逐层下钻 → 部署视图）、契约分层图（id `layers`，有任意契约或理论模块时导出，含最底层「领域理论」）、每个理论模块依次是理论图（id `theory:<模块名>`，面向读者与评审）以及供评审的类型图（id `types:<模块名>`）与承诺图（id `promises:<模块名>`）、每个契约模块依次是面向读者的契约规则总览（id `contract:<模块名>`）与中文场景举例（id `examples:<模块名>`）以及供评审的盒子图（id `box:<模块名>`）、承诺图（id `promises:<模块名>`）、类型图（id `types:<模块名>`）与读写表（id `access:<模块名>`，只在模块有 `state` 时）、接线总览（id `wirings`，只在有可运行 Quint 模块时）、每个可运行 Quint 模块依次是面向读者的流程与底线（id `wiring:<模块名>`）与去噪故事板（`safety` 被违反时 id `trace:<模块名>:violation`，每个走到的覆盖目标 id `trace:<模块名>:<目标名>`；定向模拟优先取最短轨迹）以及供评审的组合图（id `composition:<模块名>`）与性质图（id `properties:<模块名>`） |
| `ssot eval <design> <模块> '<表达式>' [--bind …]` | 在原样规格里求一个 VDM 表达式（支持理论模块与契约盒子模块），用来构造违反实例、测试纯函数与验证 `law_*` |
| `ssot status <design> [--deadline 秒]` | 运行一次全量 `check`，按 LikeC4 → VDM 理论 → VDM 盒子 → Quint 优先级报一项第五节所说的事实 `{skill, scope, reason}`（再报缺模块的 `#contract` 元素）；都没有时输出“没有前沿”；没有 error 而 `check` 被截止打断时报“验证没有做完”，以 `3` 退出 |
| `ssot hotspots <路径> [--top N] [--since <日期>]` | 分析 git 提交历史中的代码改动热点：统计改动最多的文件与模块、协同改动文件对，并从热点文件反推到关键修复 commit 与关联 issue/PR；`--since` 只统计该日期之后的提交 |

参数在任何编译之前校验，被拒的参数以 `2` 退出、不输出任何诊断：缺少 design 或该命令的必选参数、`--scope`/`--base`/`--samples`/`--steps`/`--seed`/`--deadline`/`--out` 缺值、`--samples`/`--steps` 不是正整数、`--deadline` 不是正的秒数，以及 `check` 的 `--base` 没有与 `--scope` 一起使用。参数被拒时先打印 `用法错误：<原因>` 再打印用法行，缺少 design 或 `hotspots` 的路径时只打印用法行。`ssot eval` 缺少 design、模块或表达式，出现 `--bind` 以外的选项，`--bind` 缺值或写法不对，或两个 `--bind` 用了同一个名字时，打印 kind 为 `usageError` 的 JSON；`ssot hotspots <路径>` 的选项被拒（`--top` 不是正整数、`--since` 不是 git 可识别的日期、选项未知或缺值）时，只打印它自己的 kind 为 `failed` 的 JSON，以 `2` 退出。

`check` 的退出码：`0` 通过；`1` 有 error；`2` 用法错误，或 `--scope` 指到不存在的视图（后者不跑模拟与回放，只报出该 id）；`3` 没有 error，但有 `resource.deadline`（验证没做完，不是设计被拒绝）。`status` 以 `0` 报出一项事实或“没有前沿”，以 `3` 报“验证没有做完”，用法错误时 `2`。`ssot eval` 以 `0` 求出一个值，`1` 求值报错、规格编译失败或命令自身出错，`2` 表达式非法或用法错误。`ssot explain check` 以 `0` 表示全部必选条目最新且无孤立，`1` 表示存在未讲解、过期或孤立项，`2` 表示编译或用法错误。

`check` 与 `status` 用完就删掉自己的临时工作目录；只有打印出的内容引用了目录里的模拟轨迹文件（`safety` 被违反、回放发现问题）时才保留，此时 `check` 的结论行以 `；轨迹保留在 <目录>` 结尾，`status` 不另加文字。只是提到这个目录的消息（例如 Quint 编译错误里引用的暂存路径）不会让它保留：消息里仍有这个路径，命令结束时目录已经删除。

`check`、`status`、`gen`、`render` 与 `eval` 收到 Ctrl-C 以 `130` 退出，收到 SIGTERM 以 `143` 退出，当时仍在运行的 Quint 进程随之终止，`check` 与 `status` 的临时目录随退出删除。`ssot serve` 收到两者都停止监视、结束正在运行的 Quint 进程并以 `0` 退出，首次页面还没画完时也一样。

`check`、`status` 与 `render` 可能运行数分钟：用能设截止时间的方式运行，不在前台死等，不加 `--verbosity 1`。

## 八、诊断怎样用

- **error 是能确证的错误**（`compile.*`、`struct.*`、`vocab.*`、`gen.*`、`theory.*`、`contract.*`、`behavior.*`、`replay.*` 里报成 error 的），必须修。
- **warning 不让检查失败**：VDMJ 的编译警告、还没有任何契约模块时的 `gen.unmappable`，以及 `resource.deadline`；只有最后一项改变退出码（`3`，验证没做完）。
- **info 是提示**（`hint.*`、`replay.outcome`、MAYBE 等未解决的证明义务），交给评审判断，不是待清零的错误，也不是拒绝设计的理由。
- **修法先问出处。** 被诊断的东西没有需求或约束来源，就删掉它、取消导出或退回 `token`；只有来源确实要求而规格缺了，才补上。不为消掉诊断、通过编译或让工具满意而新增元素、关系、字段、导出、守卫、谓词或消费者。

## 九、评审者、准入勘探员与热点溯源员

`agents/` 下有三个预置定义，用的是 omp 的代理格式。用时把它原样拷进当前会话所在项目的 `.omp/agents/`（omp 从会话工作目录向上找最近的 `.omp/agents/`），用 `task` 派发（不用 `fork_task`：它会把你的上下文带过去），用完删掉拷入的文件。

**兼容。** `model` 是 omp 的有序候选列表（`provider/模型:思考档`），omp 取其中第一个本机可用的；一个都不可用时 omp 不报错，改用主会话的模型。本机没有这些 provider 时，在 omp 设置的 `task.agentModelOverrides` 里按代理名指定本机的模型。`tools` 是 omp 的内置工具名：`ssot:reader` 只读（`read`、`grep`、`glob`、`find`），`ssot:hotspot` 与 `ssot:reviewer` 另有 `bash`，前者用它运行 `ssot hotspots`、`git` 与 `gh`，后者用它运行 verify skill「可运行」里的 `ssot` 命令；三者都不再派子代理（`spawns: false`）。其他 harness 不读 `.omp/agents/`：在那里用它自己的隔离子代理承载，以定义正文为任务说明，只授予对应的工具（Claude Code 里是 `Read`、`Grep`、`Glob`，`ssot:hotspot` 与 `ssot:reviewer` 再加 `Bash`）。

三个代理：

- **`ssot:reviewer`**：没看过设计的评审者。只交给它要执行的 verify skill 名、`scope` 与评审材料，不给你的推理、草稿或期望的结论：
  - 结构：`ssot render` 列出的 C4 图片路径与顺序，不给设计目录、诊断或需求；
  - 理论：契约分层图路径（`layers.png`）、该模块的理论图路径（`theory:<模块名>`）、类型图路径（`types:<模块名>`）与承诺图路径（`promises:<模块名>`），加设计目录路径与 `check` 的诊断；
  - 契约：该模块的盒子图路径、例子图路径与 `ssot render` 列出的契约分层图路径（`layers.png`），加设计目录路径与 `check --scope` 的诊断；
  - 行为：该模块的组合图路径与轨迹图路径，加设计目录路径与 `check --scope` 的诊断。
- **`ssot:reader`**：替你勘探项目静态材料（代码库结构与配置、局部改动、旧设计文档等）的准入勘探员。只交给它要执行的 skill 名（`ssot-iterate` 或 `ssot-migrate`）、`scope`、原始材料路径、设计目录路径，以及 `ssot:hotspot` 的热点溯源报告（如有，所以 `ssot:hotspot` 先派）；它按所执行的 skill 筛出 C4 结构事实、系统级需求与领域性质、静态边界上的候选担心，以及停在 C4 或留给代码的淘汰项，把表字段、状态枚举、锁、重试与具体步骤挡在外面。
- **`ssot:hotspot`**：替你从 git 演化历史做问题热点溯源的热点溯源员。交给它勘探范围 `scope`（仓库根目录或局部代码路径）与设计目录路径；它运行 `ssot hotspots` 找出代码改动最多的文件、模块与协同改动对，反推问题热点到具体的修复 commit 与关联 issue/PR，提炼出剥离了代码补丁细节的边界级候选担心与真实故障环境（供 `ssot-migrate` 分流重点区域、供 `ssot-iterate` 与 `ssot-judge` 做深入判断与定精度）。

## 十、工作边界

- 主会话与写作、评审环节只读设计目录、用户给的需求原文与页面批注、本 skill 树，以及 `ssot:reader` 与 `ssot:hotspot` 交回的准入/溯源报告；不直接读业务实现代码、测试、配置或旧设计文档，不直接翻阅 git 提交 diff 或 issue 堆栈（`check --base` 与 `hotspots` 由工具和 `ssot:hotspot` 执行）。
- 项目的代码、配置与旧文档只由隔离的 `ssot:reader` 在 `ssot-iterate` 与 `ssot-migrate` 中勘探并过滤；项目的 git 改动热点、commit 与 issue 溯源只由隔离的 `ssot:hotspot` 分析并过滤；主会话只消费它们交回的报告。
- 方法与文献出处见 [`references/sources.md`](references/sources.md)。
