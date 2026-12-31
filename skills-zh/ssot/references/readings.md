# `precisification` 与 `precisification family` 操作规范

当设计存在尚未拍板的 `vagueness` 时，SSoT 按 `supervaluation` 原则在文件层并列维护多套候选 `precisification`（构成 `precisification family`），避免将未决业务分支混入单一规格文件或错误压平为 `underspecification`。本规范定义命名、写作、命令矩阵、跨分支诊断与 `resolve` 收敛程序。

## READ-1 命名、`materialize` 与合法性规则

### READ-1.1 命名与生效范围

- `@<precisification>` 文件仅在设计源文件与呈现层目录生效：`structure/*.c4`、`theory/*.vdmsl`、`contract/*.vdmsl`、`behavior/*.qnt`、`explain/**/*.json` 与 `diff/**/*.json`。
- 文件名格式为 `<base>@<precisification>.<ext>`（例如 `structure/core@optimistic.c4`、`theory/Money@banker.vdmsl`）。
- `<precisification>` 名称必须匹配正则 `^[A-Za-z][A-Za-z0-9_]*$`（以字母开头，仅含 ASCII 字母、数字与下划线）。
- 非设计源文件（如图片资源、`.gen/` 下的派生文件）文件名中的 `@` 无特殊含义，也不定义新 `precisification`。
- 设计目录内的悬空符号链接与指向目录的符号链接均不跟随。
- `requirements.md` 严禁存在 `@<precisification>` 文件；全部 `precisification` 共用同一份需求清单。

### READ-1.2 `precisification.name` 错误触发条件

出现以下任一情况时，工具报 `precisification.name`（error），其余检查照常进行：

1. 设计源文件名包含 `@`，但不符合 `<base>@<precisification>.<ext>` 规范（或名称不匹配 `^[A-Za-z][A-Za-z0-9_]*$`）：该文件不参与任何 `precisification`。
2. 为 `requirements.md` 创建了带 `@<precisification>` 的文件：该文件被忽略。
3. 两个不同名称仅大小写不同，或转换为 `ssot serve` 页面 slug 后发生碰撞：按字典序靠后的名称不参与任何命令。

### READ-1.3 `precisification family` 建模缺陷

工具在 `materialize` 任何分支之前扫描 `structure/`、`theory/`、`contract/`、`behavior/` 的文件组，报出以下诊断；除下文注明的 `error` 外均为 `warning`。内容比较忽略空白、空行与整行注释，保留注释中的 `REQ-*`：

| 诊断 | 触发条件 | 修法 |
|---|---|---|
| `precisification.duplicate-variant` | 变体与同组共用文件内容相同，或同组两个及以上变体内容相同 | 删除与共用文件相同的变体；重复变体合为一份共用文件 |
| `precisification.partial-coverage` | 文件组无共用文件，且未为全部 `<precisification>` 提供变体，缺失处 `materialize` 后没有该文件 | 补共用文件或缺失变体；互不相关的分歧点按下一行处理 |
| `precisification.cartesian-product` | 随内容变化的文件组可归入两个及以上独立选择（一个选择可含多个文件组），且各选择取值数之积等于内容互不相同的 `<precisification>` 数（缺文件也算一种取值），或只缺少其中一部分组合；随多个选择变化的文件组在诊断末尾另列 | 先请用户 `resolve` 其中一个分歧点，或拆成独立设计分别裁决 |

`precisification.cartesian-product` 的级别与处置：

- **`error`**：独立选择达到 3 个，或内容互不相同的 `<precisification>` 超过 6 个。`check`、`status` 与 `gen` 只报该诊断，不展开任何分支；传 `--prec <name>` 单查时降为 `warning` 并照常检查该分支。
- **`warning`**：其余乘积，以及文件组变化方式过多、工具无法判断是否相乘的情形；后者逐个核对全部 `<precisification>` 是否回答同一个分歧点。
- 同一个分歧点的候选答案再多也不属于相乘，不报本诊断。

### READ-1.4 `materialize` 与链外生成

- `<precisification>` 名称在整份设计内全局共享，所有同名文件组成一套完整候选规格；无 `@` 后缀的文件在全部 `precisification` 下共用。
- 检查或生成时，工具为每个 `precisification` 独立 `materialize` 一份完整设计视图（存在同名文件则取该文件，否则取共用文件）。
- `ssot gen` 为每个 `precisification` 分别输出 `.gen/structure@<name>.json` 与 `.gen/contract@<name>.qnt`，并清理陈旧的 `.gen/*@*` 文件。
- `precisification family` 完全停留在工具链外，不进入 VDM-SL 或 Quint 语法。

## READ-2 各层 `precisification` 写作原则

- **完整独立文件**：每个 `@<precisification>` 文件必须是该候选分支下可独立编译的完整文件；严禁在同一文件内按分支写条件逻辑，也严禁在一张图或一个模块里并列多种候选方案。
- **只在 `vagueness` 处不同**：各分支的相同部分保持完全一致的文本，仅在未决分歧点体现差异。
- **跨层沿用名称**：同一分歧点在其他文件已命名 `<precisification>` 时，直接沿用该名称，不另起新名。
- **按需派生下游文件**：依赖该分歧点的下游文件，仅当自身内容确实随分支变化时才新建同名 `@<precisification>` 文件；内容不变则保持共用。
- **一次只展开一个独立分歧点**：两个互不依赖的分歧点严禁相乘成复合名称（如 `ceil_loose`、`floor_strict`）；先 `resolve` 其一再展开另一个（`READ-1.3`）。
- **最低成本落点**：分歧若可归结为纯值代数差异，优先在 `theory/` 写 `@<precisification>` 文件，避免无谓扩散到 `contract` 与 `behavior` 层。
- **部分承诺定律**：仅部分分支承诺的 `law_*` 只写进对应分支文件，不放进共用文件。
- **结构与行为分支细则**：
  - 结构分支命名为 `structure/<base>@<precisification>.c4`。
  - 行为分支命名为 `behavior/<module>@<precisification>.qnt`，模块名仍保持 `<module>`，导入路径仍写 `../.gen/contract`（工具 `materialize` 时自动绑定对应分支生成的契约）。
  - 严禁将待用户裁决的 `vagueness` 压成行为层的每步 `nondet` 或多组候选 `FnGraph_<fn>`。

## READ-3 多 `precisification` 模式下的命令矩阵

当设计中存在至少一个 `@<precisification>` 文件时，各子命令对 `--precisification <name>`（短别名 `--prec <name>`）的要求如下：

| 命令 | `--precisification` / `--prec` 要求 | 多 `precisification` 模式行为 |
|---|---|---|
| `ssot check` | 可选（省略则自动全跑） | 逐分支 `materialize` 并合并诊断，附 `[all precisifications]` 或 `[precisifications: ...]`；报 `precisification.cartesian-product` error 时不展开（`READ-1.3`） |
| `ssot status` | 可选（省略则自动全跑） | 逐分支求 `frontier`；`{skill, target, reason}` 相同则合并并标注 `"precisifications": "all"` 或列表；分支集合的 `warning` 一并列出 |
| `ssot changes` | 可选（省略则自动全跑） | 自动对比基线与工作区两侧出现的全部分支，并检出 `precisification-resolved` / `precisification-added` |
| `ssot gen` | **禁止传入** | 自动为全部分支生成 `.gen/*@<name>.*` 并清理陈旧派生文件 |
| `ssot render` | **必传** | 每次导出单个分支的 C4 PNG；自查或送审时为每个涉及分支各导一套并注明分支名 |
| `ssot serve` | **必传** | 为单个分支启动交互页 `html/ssot-<slug>--<name>`（`--lang en` 追加 `--en`）；多分支各启一个主会话终端 |
| `ssot eval` | **必传** | 在指定分支 `materialize` 环境下求值表达式或证伪 `law_*` |
| `ssot gherkin` | **必传** | 导出或打印指定分支的 Gherkin 规约 |
| `ssot explain` | **必传** | 由 `ssot:presenter` 在指定分支下执行 `check`、`write` 或 `prune` |
| `ssot diff` | **必传** | 由 `ssot:presenter` 在指定分支下执行 `--plan`、写入或清除 `design/diff/` |

### READ-3.1 `ssot explain` 与 `ssot diff` 的 `precisification` 落位规则

- **`ssot explain write --prec R`**：若目标模块在分支 `R` 下来自载体 `@R` 文件，或该语言目录（`explain/<layer>/` 或 `explain/en/<layer>/`）下的 `<module>@R.json` 已存在，则写入 `@R.json`；否则写入共用 `<module>.json`。`write` 永不删除任何文件。
- **`ssot explain prune --prec R`**：仅清理或清空分支 `R` 下实际读取到的覆盖文件；共用 `<module>.json` 仅在**全部 `precisification`** 下均无对应载体时才被删除。
- **`ssot diff --prec R`**：`visual semantic diff` 总是写入 `design/diff/[en/]diff@R.json`，仅作用于分支 `R` 的预览页；基线与当前设计均按分支 `R` 执行 `materialize` 后比较（SERVE-6）。

## READ-4 跨 `precisification` 诊断标注、区分证据与评审

### READ-4.1 跨 `precisification` 诊断标注

- `[all precisifications]`：该诊断在全部分支下均成立，用户后续 `resolve` 选定任一分支后该结论依然有效。
- `[precisifications: a, b]`：该诊断仅在列出的分支中出现。交付与评审报告必须原样保留分支标注。
- `precisification.*` 诊断描述变体文件集合本身，多分支检查时固定标注 `[all precisifications]`；`resolve` 后须重新检查，不沿用原结论。

### READ-4.2 单 `precisification` 自洽与修复原则

- 每个 `precisification` 自身必须自洽。标注 `[precisifications: ...]` 的 `error` 表明对应分支存在规格错误，须在出现该错误的 `@<precisification>` 文件（或共用文件）中修复。
- 严禁为消除某个分支的 `error` 而把各分支改成一致，也严禁削弱 `safety` 或 `inv` 来掩盖违例。
- 若某个分支的 `error` 证明它无法守住共同承担的 `REQ-*`，不应强行修补，而应将其作为淘汰该候选方案的证据提交用户。

### READ-4.3 区分证据与评审交付

- 向用户呈现候选方案差异时，提供三类区分证据：
  1. 仅在部分分支出现的 `info` 诊断（如 `spec.loose`、`replay.outcome`）。
  2. 同一输入在各分支下经 `ssot eval --prec <name>` 求出的不同结果（及交互页 `examples:<M>` 呈现的差异）。
  3. 对仅部分分支承诺的 `law_*`，用 `ssot eval --prec <other>` 求值得到 `false` 的区分输入。
- 多 `precisification` 模式下，送审材料按每个涉及分支分别提供（结构评审为 C4 图，其余为源码与诊断），并逐分支核对。

## READ-5 `resolve`（消解收敛）标准程序

当用户拍板选定某一 `precisification`（或淘汰部分候选分支）后，按以下步骤执行 `resolve`：

1. **删除落选文件**：由拥有对应文件的写作 skill 删除落选分支的全部 `@<precisification>` 文件（`structure/`、`theory/`、`contract/`、`behavior/`），并派 `ssot:presenter` 清理对应 `explain/` 与 `diff/` 文件，不在设计内保留历史决策日志。
2. **检查剩余分支数量**：
   - 若仍剩余 2 个及以上 `precisification`，保留剩余分支的 `@<precisification>` 文件名。
   - 若整份设计仅剩 1 个 `precisification`，将其全部 `@<precisification>` 文件重命名为无 `@` 后缀的共用文件（覆盖原共用文件），彻底移除该分支名。
3. **清理派生文件**：运行 `ssot gen <design>`，重写共用 `.gen/structure.json`、`.gen/contract.qnt` 并自动清除陈旧 `.gen/*@*`。
4. **回归验证与呈现同步**：运行 `ssot check <design>` 确认零错误（`ssot changes --base <rev>` 将被删分支定类为 `precisification-resolved`，新增分支定类为 `precisification-added`，见 CLI-3），随后派 `ssot:presenter` 按 SERVE-4 同步 `explain/` 并刷新主会话 `ssot serve`。

## READ-6 超限图的拆分与授权不拆

任何一张图报 `struct.view-size` 时执行本程序。怎样拆、是否授权某张图不拆，都由用户定，写作者只出候选；两种拆法及适用条件见 `C4-4`。

> [!WARNING]
> 未经用户对所加每个视图 id 的授权，严禁写 `<design>/.view-size-waiver`。

### READ-6.1 写候选

由一个 `ssot-write-level` 切片（`target` 为 `index`）为整份结构写候选。本程序内，它的 `Write` 范围是全部 `structure/<文件名>@<precisification>.c4`，含部署视图；共用文件不动。

1. **先清旧分歧**：设计已有未选定的 `precisification` 时，先请用户 `resolve`（`READ-5`），再写拆分候选。
2. **写 2 到 3 个候选**：每个候选是整份结构的一个 `precisification`，一次解决全部超限图。所有超限图同属「怎样拆」这一个分歧点，严禁按图相乘（`READ-1.3`）。
3. **逐图选拆法并写理由**：候选内每张超限图各自选择重新划分组成部分，或把同一部分画成多张主题视图。候选之间须在划分或主题上真有差别，不凑数。
4. **不得作假**：严禁靠再声明一个指代同一对象的元素（`C4-0`）、排除子元素的关系或删掉真实关系来降低条数。
5. **逐个检查并出图**：先 `ssot gen <design>`，再对每个候选运行 `ssot check <design> --prec <name>` 与 `ssot render <design> --prec <name>`。每个候选都不得有 `struct.*` 与 `compile.c4` error，并按 `C4-7` 看图自查。

> [!NOTE]
> 候选改了带 `#contract` 元素的 FQN 时，`check` 报 `contract.module`，接入该契约的行为模块随之报 `compile.quint`。这些 error 是该候选的代价，照实列出；选定之前不改 `theory/`、`contract/`、`behavior/`。它们不影响 `ssot render` 与 `ssot serve` 画出结构图。

### READ-6.2 交付候选

每个候选返回一份，理由与代价只写在交付里，不写进设计目录：

```markdown
- 候选：`<precisification>`；图片：<路径，按 ssot render 顺序>
- 超限图的拆法：<原视图 id → 重新划分 / 多张主题视图；理由>
- 视图：<视图 id｜画了什么｜关系条数（ssot render 输出第 3 列）>
- 代价：<新增、删除、改名或移动的元素；FQN 改变的 contract module 与接入它的 behavior module；无则写「无」>
```

### READ-6.3 用户决定与收口

1. 主会话为每个候选启动 `ssot serve <design> --prec <name>`（`SERVE-1.1`），把各候选的链接与上面四项一起交给用户。
2. 在候选之外给出「授权不拆」选项，逐个列出超限视图 id 与关系条数。主会话可说明取舍，不代为决定。
3. 用户对任一视图授权不拆时，按 `READ-6.4` 执行。
4. 用户未授权且不接受任何候选时，按意见重写候选。

用户选定后依次收口。选中的候选可能改了契约名，此时达不到 `READ-5` 第 4 步的零错误，所以只用它的第 1 至 3 步：

1. 按 `READ-5` 第 1 至 3 步删除落选候选，把选中的改名为共用文件，运行 `ssot gen`。候选没有 `explain/` 与 `diff/` 文件，不派 `ssot:presenter`。
2. 运行 `ssot check <design>`，确认没有 `struct.*` 与 `compile.c4` error；`contract.module` 与由它引起的下游 error 留到第 4 步。
3. 把结构切片送评审，改到放行。
4. FQN 改变的契约模块按 `WLVL-3` 移交，接入它的行为模块随后改导入，各自评审，直到 `ssot check` 零错误。
5. 最后按 `ORCH-4` 派 `ssot:presenter`。

### READ-6.4 授权不拆

1. 删除全部拆分候选的 `@<precisification>` 文件，运行 `ssot gen <design>`。
2. 把每个获授权的视图 id 写入 `<design>/.view-size-waiver`，每行一个。
3. 运行 `ssot check <design>`。
4. 未列出的视图仍报 `struct.view-size` 时，为它们重新执行 `READ-6.1`。
5. 否则 `git commit`，照常把结构切片送评审（`ORCH-2`）。
