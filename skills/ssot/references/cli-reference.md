# SSoT CLI 命令与诊断参考

本文档说明 `ssot` 全部 13 个子命令的调用规则、选项规格、退出码与信号行为、变更定类算法以及 53 项诊断 ID。日常速查与处置原则见 SSOT-5 与 SSOT-6。

## CLI-1 通用调用规则

> [!CAUTION]
> `ssot check`、`ssot status` 与 `ssot render` 可能运行数分钟。必须以支持截止时间的方式运行，不要在前台死等，也不要传 `--verbosity 1`。

- **命令入口**：`ssot` 由 `ssot setup` 装入 PATH，入口脚本为 `skills/ssot/scripts/ssot.ts`（安装与环境要求见 SETUP-1..SETUP-3）。
- **编译前参数校验**：所有命令在任何编译之前校验参数；被拒时以 `2` 退出，不输出任何诊断。
- **被拒参数情形**：
  - 缺少 `<design>` 或必选参数，或 `--scope`、`--base`、`--samples`、`--steps`、`--seed`、`--deadline`、`--out`、`--reading` 缺值。
  - `--samples`、`--steps` 非正整数，或 `--deadline` 非正秒数。
  - 只接受各命令用法行列出的选项；未知选项、其他子命令的选项与多余位置参数按用法错误退出（`setup` 不接受任何参数）。
  - `check` 的 `--seed` 必须是 0…18446744073709551615 的无符号 64 位十进制整数；负数、空值、非数字或超出该范围按用法错误退出。
  - `check` 的 `--base` 未与 `--scope` 同时使用。
  - `--reading` 给出了不存在的解释名，或用于没有解释变体的设计。
  - 设计存在解释变体时，`render`、`serve`、`eval`、`gherkin`、`explain` 未传 `--reading`（错误消息列出全部解释名）。
  - `setup`、`gen`、`hotspots` 传入 `--reading`。
- **`--reading` 语法**：`--reading R` 与 `--reading=R` 等价。
- **用法错误输出格式**：
  - 一般命令：先打印 `用法错误：<原因>`，再打印用法行（缺 `<design>` 或 `hotspots` 缺 `<路径>` 时只打印用法行）。
  - `ssot eval`：缺 `<design>`/模块/表达式、出现 `--bind` 以外选项、`--bind` 缺值或格式不对、或两个 `--bind` 同名时，输出 `kind` 为 `usageError` 的 JSON。
  - `ssot hotspots`：`--top` 非正整数、`--since` 非 git 可识别日期、未知选项或缺值（缺值时消息说明该选项需要一个值）、或路径不存在时，只输出 `kind` 为 `failed` 的 JSON。
- **临时目录与轨迹保留**：`check` 与 `status` 结束后自动删除临时工作目录；仅当输出引用目录中的模拟轨迹文件（`safety` 被违反或回放发现问题）时保留。保留时 `check` 结论行以 `；轨迹保留在 <目录>` 结尾，`status` 不另加文字。
- **源文件路径还原**：所有命令的诊断、位置与页面中指向设计文件的路径一律还原为设计目录中的源文件路径（解释变体写变体文件名），不出现临时目录路径。
- **`--scope` 取值**：`check` 的 `--scope` 一律按视图 id 解析，`none` 也是普通视图 id；指到不存在的视图时以 `2` 退出，不跑模拟与回放，仅报出该视图 ID。
- **`<design>` 目录校验**：`gen`/`check`/`render`/`serve`/`status`/`eval` 的 `<design>` 不是已存在的目录时按用法错误退出（`eval` 输出 `usageError` JSON），且不在该路径创建任何文件。
- **未安装 JDK 工具**：PATH 缺少 `java`，或需编译 VDM 辅助进程（首次运行或类缓存失效）而缺少 `javac` 时，`gen`/`check`/`status`/`render`/`serve` 打印一行指向 `references/setup.md` 的提示并以 `2` 退出，不打印堆栈；`eval` 输出命令错 JSON 并以 `1` 退出。

## CLI-2 子命令详细规格

### ssot setup

```bash
ssot setup
```

- 安装 VDMJ/QuickCheck jar、npm 依赖、Playwright 无头浏览器与 Quint rust 求值器，并把 `ssot` 启动脚本写入 `~/.local/bin/ssot`（详查 SETUP-1..SETUP-3）。
- 不接受 `--reading` 或额外参数。
- PATH 缺少 `adeck` 时打印提示，但只要 Java 21+ JDK 与 `ssot` 启动路径正常，仍以 `0` 退出。

### ssot gen

```bash
ssot gen <design>
```

- 重新生成 `.gen/`（含 `.gen/structure.json` 与 `.gen/contract.qnt`）。
- `.gen/contract.qnt` 包含按需降级的可映射类型、导出函数的模型表类型 `Model_<函数名>` 与可翻译的显式函数（无参函数与 `values` 生成 `pure val`；`law_*` 不翻译，也不报 `gen.function`）。
- 无法翻译为 Quint 的显式函数或值报 `gen.function`（`info`）。
- 存在解释变体时，为每个解释各生成一份 `.gen/…@<解释名>…`；无解释变体时写普通文件并删除陈旧的 `@<解释名>` 派生文件。
- 不接受 `--reading`。

### ssot check

```bash
ssot check <design> [--scope <视图 id> [--base <rev>]] [--samples N] [--steps K] [--seed S] [--deadline 秒] [--reading <解释名>]
```

- 执行全量检查：需求清单、编译三种载体（含 `theory/*.vdmsl` 与 `contract/*.vdmsl`）、生成链新鲜度、跨载体规则、模拟、覆盖目标、回放（含模型表）、证明义务（含理论 `inv`/函数/`law_*`）与未定见证。
- 模拟与超时选项：`--samples N`（正整数，默认 `100`，见证搜索用 `N * 10`）、`--steps K`（正整数，默认 `30`）、`--seed S`（默认 `"20261103"`）、`--deadline 秒`（正数，默认 `600`）。
- 多解释合并：不传 `--reading` 时逐个解释运行；同一诊断只报一次，行尾标 `（全部解释）` 或 `（仅解释 a、b）`，位置并列各解释源文件（同一文件只列一次），结论行按解释分列。传 `--reading` 只查该解释。
- `--scope <V>` 切片过滤：仍编译全部内容，但模拟、回放与 QuickCheck 仅在逻辑视图 `V` 的切片闭包内运行（含 `V` 中全部契约模块及其传递 import 的理论模块）。
  - 仅报告归属 `V` 的诊断、被 `V` 中契约模块传递 import 的理论诊断与全局诊断。
  - 尚未被任何契约模块引用的理论文件若导致 VDM 编译失败（`compile.vdm`、`theory.module`），错误保持可见。
  - 行为模块的 `behavior.call`、`behavior.assume`、`behavior.participant` 仅在该模块引用了 `V` 中某节点的契约模块时报告；未接任何契约模块的行为模块只在全量检查中报告。
  - 行为层整体诊断（如没有可运行行为模块）在每个视图都报告。
- `--scope <V> --base <rev>` 越界改动核对：列出 `<rev>` 之后 `V` 之外的全部改动及其归属。
  - 元素（含 `technology`、`icon`）、关系与逻辑视图（含标题、描述）归 `ssot-write-level` 与所属视图。
  - 部署节点、实例（含标题、描述、标签/信任边界、技术与嵌套）与部署视图归 `ssot-write-deploy` 与对应部署视图；部署改动不在任何逻辑视图内，`--scope index` 也全部列出。
  - 理论、契约与行为文件分别归 `ssot-write-theory`、`ssot-write-contract` 与 `ssot-write-behavior`。
  - 被 `V` 中契约模块直接或传递 import 的理论文件不列出（删除或编译失败时按文件内 `from <模块名>` 扫描传递引用，删除的文件取 `<rev>` 内容）。
  - 引用了 `V` 中某节点契约模块的行为文件不列出（删除或编译失败时按文件内契约模块名判断，删除的文件取 `<rev>` 内容）。
  - `.gen/`、`explain/` 与 `requirements.md` 的改动不列出。
  - 有解释变体时，变体文件归属其对应的元素或模块，结构改动按解释分别比较；传 `--reading` 只比较并列出该解释下可见的改动。

### ssot render

```bash
ssot render <design> [--out <目录>] [--reading <解释名>]
```

- 导出全部面向读者与供评审的 PNG 图表，按固定顺序输出 `<路径>\t<id>`：
  1. C4 逻辑视图（`index` → 逐层下钻）与部署视图。
  2. 契约分层图（`layers`，存在任意理论或契约模块时导出，最底层为「领域理论」）。
  3. 每个契约模块：`contract:<模块>`（契约总览）、`examples:<模块>`（示例图）、`box:<模块>`（盒子图）、`promises:<模块>`（承诺图）、`types:<模块>`（类型图）、`access:<模块>`（读写表，仅在模块有 `state` 时）。
  4. 每个理论模块：`theory:<模块>`（理论图）、`examples:<模块>`（示例图）、`promises:<模块>`（承诺图）、`types:<模块>`（类型图）。
  5. 接线总览（`wirings`，存在可运行行为模块时）。
  6. 每个可运行行为模块：`wiring:<模块>`（流程与底线）、`trace:<模块>:violation`（`safety` 违例时）、`trace:<模块>:<目标>`（走到的覆盖目标）、`composition:<模块>`（组合图）、`properties:<模块>`（性质图）。
- 局部失败降级：理论或契约编译失败时跳过契约分层图、理论、契约与接线各图；生成 `.gen/contract.qnt` 报 error 时跳过全部接线图；单个行为模块编译失败时只跳过该模块图；其余图照常导出并列出，打印跳过原因并以 `1` 退出。结构编译失败时什么也不导出。
- 选项：`--out <目录>` 指定输出目录（默认临时目录）；有解释变体时必传 `--reading`。

### ssot serve

```bash
ssot serve <design> [--reading <解释名>]
```

- 启动基于 Artideck 的交互式设计预览并监视文件变更，自动过滤掉仅评审可见的图表（详细运行、回环安全与评论处理见 SERVE-1..SERVE-5）。
- 仅监听回环地址 `127.0.0.1`（禁止对 `adeck start` 传非回环 `--host`）；可选启动本机 VPN 反向代理（通过 `SSOT_VPN_HOST` 指定或设为 `off`/`none` 关闭）。
- 局部编译失败时页面只缺受影响层的图（跳过范围同 `ssot render`）并打印原因；结构编译失败时页面保留上一版。
- 有解释变体时必传 `--reading`。

### ssot gherkin

```bash
ssot gherkin <design> [--out <目录>] [--module <name>] [--json] [--reading <解释名>]
```

- 从编译后的理论、契约（含最小例子与证明义务）与行为模块（含安全底线与最短因果切片轨迹）及 `<design>/explain/` 单向派生或输出标准 Gherkin（`Feature` / `Rule` / `Scenario` / `Given-When-Then`）。
- 存在版本锚定的定制 Gherkin 时优先使用并标注来源与新鲜度，否则自动派生。
- `--out <目录>` 写出 `<目录>/<theory|contract|behavior>/<模块名>.feature`；`--module <name>` 过滤单个模块；`--json` 输出 JSON 摘要；有解释变体时必传 `--reading`。

### ssot explain check

```bash
ssot explain check <design> [--json] [--module <name>] [--reading <解释名>]
```

- 检查 `<design>/explain/` 与当前规格的同步状态，报告未讲解必选项、内容哈希过期项与孤立项（详见 SERVE-4）。
- 支持 `--json` 输出结构化报告、`--module <name>` 过滤单个模块；有解释变体时必传 `--reading`，输出路径还原为源文件或变体路径。

### ssot explain write

```bash
ssot explain write <design> <vdm|quint> <module> (--stdin | --file <json>) [--json] [--reading <解释名>]
```

- 从标准输入（`--stdin`）或文件（`--file <json>`，二选一）写入指定 `vdm` 或 `quint` 模块的讲解补丁，自动计算并写入各条目 `sha256` 版本哈希。
- 支持 `--json` 输出结果或错误；有解释变体时必传 `--reading`，若对应载体或讲解文件为变体则回写至 `@<解释名>.json`。

### ssot explain prune

```bash
ssot explain prune <design> [--json] [--reading <解释名>]
```

- 清理 `<design>/explain/` 中的孤立条目、错放子目录（`theory` vs `contract`）的讲解文件及空文件。
- 支持 `--json`；有解释变体时必传 `--reading`。

### ssot eval

```bash
ssot eval <design> <模块> '<表达式>' [--bind name=<module>:<expr>:<typeModule>:<typeName>]... [--reading <解释名>]
```

- 在原样 VDM 规格里求值（同时支持理论模块与契约模块），用于构造违反实例、核对显式函数算出的值与验证 `law_*`。
- 始终向标准输出打印 JSON；`--bind` 可重复但绑定名不可重名；有解释变体时必传 `--reading`。

### ssot status

```bash
ssot status <design> [--deadline 秒] [--reading <解释名>]
```

- 运行一次全量 `check`（强制全局范围），按固定优先级输出单条下一步事实 `{skill, scope, reason}`：
  1. 需求清单 error → `ssot-requirement`（`scope` 取消息里第一个 `REQ-*` 编号，无编号时为 `requirements`）。
  2. LikeC4 结构 error 及 `.gen/structure*.json` 的 `gen.fresh` → `ssot-write-level`（`gen.fresh` 的 `scope` 为 `index`）或 `ssot-write-deploy`。
  3. 理论模块 error → `ssot-write-theory`。
  4. 契约模块 error 及 `.gen/contract*.qnt` 的 `gen.fresh` → `ssot-write-contract`（`gen.fresh` 的 `scope` 为 `global`）。
  5. 行为模块 error → `ssot-write-behavior`。
  6. 无上述 error 时，报带 `#contract` 却缺少契约模块的元素（`contract.module`）。
- 多解释合并：`{skill, scope, reason}` 逐字相同的事实合并为一条（`reason` 中的位置或轨迹路径随解释不同时各报一条），`reading` 给出解释名列表或「全部」。
- 无待办项时输出「没有前沿：可派生的事实里没有待办（不说明需求已经兑现，也不说明结构已经展开到足够深）」；无 error 但被 `--deadline` 打断时输出「验证没有做完」并以 `3` 退出（多解释下同样只报一次）。

### ssot changes

```bash
ssot changes <design> --base <rev> [--json] [--reading <解释名>]
```

- 将 git 版本 `<rev>` 的设计与当前工作区比较，输出解释族增减与每个 VDM 定义的变更定类及下游影响（算法见 CLI-4）。
- `--base <rev>` 必传；`--json` 输出结构化 JSON；不传 `--reading` 时比较两侧出现的全部解释。

### ssot hotspots

```bash
ssot hotspots <路径> [--top N] [--since <日期>]
```

- 分析 `<路径>` 所在 git 仓库的历史改动热点：统计高频改动文件与模块、协同改动文件对，并反推关键修复 commit 与关联 issue/PR。
- 始终输出 JSON，不接受 `--reading`。
- `--top N` 指定返回条数（正整数，默认 `15`）；`--since <日期>` 仅统计该日期之后提交；设环境变量 `SSOT_GH_DISABLED=1` 可跳过 `gh` issue/PR 查询。

## CLI-3 退出码与信号汇总

| 命令 | `0` | `1` | `2` | `3` | `SIGINT` / `SIGTERM` |
|---|---|---|---|---|---|
| `setup` | 安装完成且 PATH 正确 | 缺 Java 21+ 或 PATH 被遮蔽 | 用法错误（不接受任何参数） | — | `130` / `143` |
| `gen` | 生成完成并清理旧产物 | 编译、环或生成 error | 用法错误 / 未安装（含缺 JDK 工具） | — | `130` / `143` |
| `check` | `PASS`（无 error 且未超时） | `FAIL`（至少一项 error） | 用法错误 / 视图不存在 / 未安装（含缺 JDK 工具） | `INCOMPLETE`（无 error 但有 `resource.deadline`） | `130` / `143`（终止 Quint 与 Java 进程、删临时目录） |
| `render` | 全部图表非空导出且无跳过 | 结构失败、图为空或局部层跳过 | 用法错误 / 未安装（含缺 JDK 工具） | — | `130` / `143`（终止 Quint 与 Java 进程、删暂存目录） |
| `serve` | 收到信号后正常退出 | `adeck start` 启动失败 | 用法错误 / 未安装（含缺 JDK 工具） | — | `0` / `0`（停监视、终止 Quint 与 Java 进程、删暂存目录、仅关自启代理） |
| `gherkin` | 派生或导出成功 | 编译失败或存在跳过层 | 用法错误 / 模块不存在 / 未安装 | — | `130` / `143` |
| `explain check` | 必选最新且无孤立项 | 存在未讲解、过期或孤立项 | 编译或 JSON 错 / 用法错误 / 未安装 | — | `130` / `143` |
| `explain write` | 写入成功 | — | 校验/编译/JSON 错 / 用法错误 / 未安装 | — | `130` / `143` |
| `explain prune` | 清理完成 | — | 编译/JSON 错 / 用法错误 / 未安装 | — | `130` / `143` |
| `eval` | 求值成功（`value`） | 编译错 / 求值报错 / 命令错（含缺 JDK 工具） | 用法错（`usageError`）/ 模块未知 / 表达式非法 | — | `130` / `143` |
| `status` | 报出前沿或「没有前沿」 | — | 用法错误 / 未安装（含缺 JDK 工具） | 「验证没有做完」（超时且无高优先级 error） | `130` / `143`（终止 Quint 与 Java 进程、删临时目录） |
| `changes` | 比较完成 | 基线或工作区 VDM 编译/合成失败 | 用法错误 / 非 git 仓库 / `<rev>` 无效 | — | `130` / `143` |
| `hotspots` | 热点分析成功 | 不在 git 仓库内或读取 git 历史失败 | 用法错误或路径不存在（`failed` JSON） | — | `130` / `143`（git 子进程随之终止，不打印分析结果） |

- **多解释退出码**：`ssot check` 在存在解释变体时取所有解释中最重的退出码。
- **信号退出清理**：`gen`/`check`/`status`/`render`/`eval` 收到 SIGINT/SIGTERM 后以 `130`/`143` 退出，`serve` 以 `0` 退出；退出时终止本命令启动的 Quint 与 VDMJ Java 进程并删除自己的临时目录与暂存目录（`check` 的轨迹保留规则不变）。
- **`ssot serve` 信号清理**：`serve` 一直运行至收到 Ctrl-C 或 SIGTERM，随后停止文件监视、仅关闭自己启动的 VPN 反向代理（复用的代理不关）、终止运行中的 Quint 与 VDMJ Java 进程、删除自己的 `ssot-site-*` 暂存目录并以 `0` 退出；首次页面尚未画完时亦同。

## CLI-4 ssot changes 定类与影响传播

- **解释族变化**：`<rev>` 与当前工作区相比，解释名减少定为**消解**，解释名增加定为**放宽**。
- **VDM 定义定类**：两侧都存在的 VDM 模块逐个定义定为精化、放宽、等价、重划、新增或删除。
  - 显式函数视为 `post RESULT = 函数体` 的隐式函数，统一用规则 `(pre旧 ⇒ pre新) ∧ (pre旧 ∧ post新 ⇒ post旧)` 判定：

| 正向成立（新精化旧） | 反向成立（旧精化新） | 定类 |
|---|---|---|
| 是 | 否 | 精化 |
| 否 | 是 | 放宽 |
| 是 | 是 | 等价 |
| 否 | 否 | 重划 |

- **抽样与反例**：由 QuickCheck 在抽样输入上搜索反例，且只在新旧类型 `inv` 均成立的值上判定。
  - 找到反例时列出反例；未找到反例的标注「（抽样）」。
  - 参数类型无法抽样或单条判定超时的定为**重划**并写明原因。
- **影响传播与比较边界**：
  - 定为**放宽**、**重划**或**删除**的定义，会列出直接与传递 import 它的 VDM 模块，以及经 Quint `import` 引用它的行为模块。
  - 不比较 LikeC4 与 Quint 文件内容。

## CLI-5 全量诊断 ID 索引

以下 6 张表覆盖 `skills/ssot/scripts/src/diag.ts` 中的全部 53 项诊断 ID。

### 编译与解释变体（4 项）

| 诊断 ID | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|
| `compile.c4` | error | LikeC4 语法、引用或工作区编译错误；不支持的图标集（`tech`/`bootstrap`/`aws`/`azure`/`gcp` 以外且非 http(s) 地址）或不存在的图标 | `ssot-write-level` / `ssot-write-deploy` |
| `compile.vdm` | error / warning | VDMJ 语法/类型错、`init` 求值失败或 VDM 辅助工具错 | `ssot-write-theory` / `ssot-write-contract` |
| `compile.quint` | error | Quint 行为模块编译错、模块名不符文件名或生成文件类型错 | `ssot-write-behavior` |
| `reading.name` | error | `@<解释>` 命名非法、`requirements.md` 建变体或解释名冲突 | 对应载体写作 skill |

### 结构与词表（8 项）

| 诊断 ID | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|
| `struct.kinds` | error | 使用五种允许元素之外的种类，或声明了带种类的关系 | `ssot-write-level` |
| `struct.nesting` | error | 违反 C4 严格嵌套层级（如 `store` 展开、`component` 不在 `container` 下） | `ssot-write-level` |
| `struct.external` | error | `#external` 标在非顶层 `system` 上，或外部系统含子元素 | `ssot-write-level` |
| `struct.group` | error | `metadata.group` 为空/非字符串，或同组元素不共享同一父元素 | `ssot-write-level` |
| `struct.layering` | error | `#business` 标在 `actor` 上，或在已带 `#business` 的祖先下重复标注 | `ssot-write-level` |
| `struct.views` | error | 缺/重 `index`、含动态视图、含样式/布局规则、元素遗漏/泄露或视图不配对 | `ssot-write-level`（部署视图的规则归 `ssot-write-deploy`） |
| `struct.ids` | error | `#contract` 元素或其祖先的标识段不满足 `^[A-Za-z][A-Za-z0-9]*$` | `ssot-write-level` |
| `vocab.slots` | error | LikeC4 种类、标签或非 `group` 元数据与 VDM/Quint 标识符重名 | `ssot-write-level` / `ssot-write-deploy`（谁写下的种类或标签归谁） |

### 需求清单（5 项）

| 诊断 ID | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|
| `requirement.format` | error | `requirements.md` 编号重复、格式错、回答方非法或摘录不在原文内 | `ssot-requirement` |
| `requirement.answer` | error | 归属行回答方与载体中 `REQ-*` 注释锚点不匹配，或引用未知编号 | `ssot-requirement` / 对应写作 skill |
| `requirement.anchor` | error | `REQ-*` 锚点贴在无约束未定定义（无 `pre`/`post` 且体为 `is not yet specified` 的显式函数/操作，或无 `inv` 的 `= token`）上 | `ssot-write-theory` / `ssot-write-contract` |
| `hint.requirement-unanswered` | info | `requirements.md` 中某条需求下没有任何归属行 | `ssot-requirement` |
| `hint.requirement-unformalized` | info | `requirements.md` 中某片段归属为「尚未形式化」 | `ssot-requirement` |

### 理论、契约与生成链（12 项）

| 诊断 ID | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|
| `theory.module` | error | 理论模块文件名/模块名非法、与契约或保留名冲突，或含 `state`/`operations` | `ssot-write-theory` |
| `contract.module` | error | `#contract` 元素有子元素、缺 `contract/<fqn>.vdmsl`、孤立契约文件或模块名不符 | `ssot-write-contract`；`#contract` 标在有子元素上归 `ssot-write-level` |
| `contract.imports` | error | VDM 理论或契约模块之间 `import` 成环 | `ssot-write-theory` / `ssot-write-contract` |
| `contract.layering` | error | 理论模块 import 契约模块，或架构契约模块 import `#business` 契约模块 | `ssot-write-theory` / `ssot-write-contract` |
| `contract.body` | error | 显式 VDM 函数或操作体内出现局部可变 `dcl`、赋值或循环 | `ssot-write-theory` / `ssot-write-contract` |
| `contract.po` | error | VDMJ / QuickCheck 证明义务证伪（`FAILED`）并给出反例 | `ssot-write-theory` / `ssot-write-contract` |
| `spec.implicit` | error | VDM 表达式直接调用隐式函数（应改写为引用 `post_<函数>`） | `ssot-write-theory` / `ssot-write-contract` |
| `gen.unmappable` | error / warning | VDM 类型、初态或导出操作签名无法映射到 Quint（error）；无契约模块时为 warning | `ssot-write-theory` / `ssot-write-contract` |
| `gen.names` | error | 生成 Quint 标识符冲突（如类型名 `Call`、状态与类型重名、参数名 `result` 或 Quint 重名错） | `ssot-write-theory` / `ssot-write-contract` |
| `gen.function` | info | 显式 VDM 函数或值无法翻译为 Quint `pure def`/`pure val` | 评审与对应写作 skill 判断 |
| `gen.fresh` | error | `.gen/structure*.json` 或 `.gen/contract*.qnt` 缺失或落后于源文件 | `.gen/structure*` 归 `ssot-write-level`（`index`）；`.gen/contract*` 归 `ssot-write-contract`（`global`） |
| `po.unknown` | info | 证明义务状态为 `UNPROVED`、`MAYBE`、`UNCHECKED` 或 `TIMEOUT` | 评审与对应写作 skill 判断 |

### 行为与回放（15 项）

| 诊断 ID | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|
| `behavior.names` | error | Quint 声明与 VDM 类型/状态或操作/函数重名 | `ssot-write-behavior` |
| `behavior.call` | error | 无可运行模块、缺/多 `Call` 变量、缺 `safety`/`witness*`、`maxSteps_` 非正整数、初态即达见证或非对应 `Call` 改契约态 | `ssot-write-behavior` |
| `behavior.assume` | error | 行为模块中声明了 `assume` 语句 | `ssot-write-behavior` |
| `behavior.init` | error | Quint `init` 未用 `<模块>::initial` 直接初始化契约状态变量 | `ssot-write-behavior` |
| `behavior.participant` | error | `participant_<id>` 非法、动作未归属或重复归属参与者；`step` 非顶层 `any { ... }` 分发或单动作直接调用（`all { a, b }`、`if ... else`、内联 `all` 或经 `any` 动作包裹）；或 `run_<id>` 非整数状态变量 | `ssot-write-behavior` |
| `behavior.run` | error | Quint 模拟失败、违反 `val safety` 或定向见证模拟失败 | `ssot-write-behavior` |
| `replay.initial` | error | 回放轨迹初态（第 0 步）不等于 VDM `state init` 初值 | `ssot-write-behavior` |
| `replay.pre` | error | 回放调用时 VDM `pre_<操作>` 为假（或前置/构造错） | `ssot-write-behavior` |
| `replay.post` | error | 回放调用时 `pre` 成立但 VDM `post_<操作>` 为假 | `ssot-write-behavior` |
| `replay.inv` | error | 回放过程中违反类型 `inv` 或状态 `inv` | `ssot-write-behavior` |
| `replay.frame` | error | 回放调用前后 `ext rd` 或未声明 `ext wr` 的状态分量发生变化 | `ssot-write-behavior` |
| `replay.model` | error | `Model_<函数>` 表在运行中途改变，或表项违反 `pre`/`post`/显式函数值 | `ssot-write-behavior` |
| `replay.eval` | error | 回放求值发生 VDMJ 运行错或返回非布尔值 | `ssot-write-behavior` |
| `replay.incomplete` | error | 定向模拟未在步数内到达见证目标，或轨迹值无法转回 VDM 回放 | `ssot-write-behavior` |
| `replay.outcome` | info | 各返回联合类型的导出操作在轨迹中出现的结局分支计数与未覆盖分支 | `ssot-write-behavior` / 行为评审 |

### 提示、未定与资源（9 项）

| 诊断 ID | 级别 | 触发条件 | 归属 skill |
|---|---|---|---|
| `resource.deadline` | warning | Quint 模拟、定向见证搜索或未定枚举超出 `--deadline`（无 error 时退出码为 `3`） | 调大 `--deadline` 或降采样重跑 |
| `spec.loose` | info | 隐式操作或隐式函数在相同最小输入/状态下允许至少两个不同结果 | 评审确认是否为有意留出的自由 |
| `hint.export` | info | 导出的 VDM 定义无 VDM 引用方、无 Quint 使用方且无外部/actor 连入 | 评审确认是否冗余导出 |
| `hint.single-business` | info | 非 `#business` VDM 定义仅被单个 `#business` 模块引用 | 评审确认是否属单业务泄漏 |
| `hint.struct-unread` | info | 导出的 `struct` 类型没有任何引用方或行为模块读取其字段/分支 | 评审确认是否应退回不透明类型 |
| `hint.string` | info | 导出 VDM 类型结构中出现 `seq of char` 或 `seq1 of char`，提示消息写明实际命中的形式 | 评审确认是否应改用 `token` 或具体结构 |
| `hint.sampled` | info | 类型 `inv`、状态 `inv`、`pre` 或 `post` 在 QuickCheck 抽样中全真或全假 | 评审确认是否退化或不可满足 |
| `hint.state-unused` | info | VDM 状态分量从未被任何操作写入，或从未被任何操作/`inv` 读取 | 评审确认是否冗余状态 |
| `hint.no-ext` | info | 隐式 VDM 操作未声明 `ext` 子句 | 评审确认是否漏写读写边界 |
