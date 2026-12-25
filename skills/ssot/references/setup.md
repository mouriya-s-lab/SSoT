# SSoT 安装与环境配置

当 `ssot` 不在 PATH 上，或命令报告某个依赖尚未安装时，运行一次 `bun ~/.agents/skills/ssot/scripts/ssot.ts setup`（路径换成本 skill 实际所在位置）。若安装提示缺少 Java、Bun，或 `ssot` 未出现在 PATH 上，请按本文档排查。

## SETUP-1 前置依赖

- **Bun**（必选，`bun` 在 PATH 上）：用于运行 `ssot` 并驱动 Quint。未安装时按 <https://bun.sh> 说明安装，`bun --version` 能正常输出版本号即可。
- **Java 21 或更高版本的 JDK**（必选，`java` 与 `javac` 均在 PATH 上）：`javac` 用于编译本 skill 的 `scripts/java/*.java`，`java` 用于运行 VDMJ。未安装时可用系统包管理器安装（如 `brew install openjdk` 或 `mise use -g java`）并加入 PATH，确认 `java -version` 为 21 或更高且 `javac -version` 可运行后，重新执行 `setup`。
- **Linux 的系统库与中文字体**（Linux 必选）：渲染库用到 `libfontconfig` 与 `libfreetype`，缺少时 `ssot` 不能打开它；导出图的中文需要 Noto Sans CJK 一类的字体。Debian 与 Ubuntu 运行 `apt install libfontconfig1 libfreetype6 fonts-noto-cjk`。macOS 自带所需字体，无需安装。
- **Artideck**（`ssot serve` 必需，`adeck` 在 PATH 上）：`ssot serve` 的交互工作台依赖 Artideck，主会话执行 SSoT 任务期间独占常驻运行（ORCH-4、SERVE-1）。`setup` 不自动安装它，仅在缺失时提示，其余命令不受影响；按 <https://artideck.dev> 说明安装即可，运行时与本机共用服务由 Artideck 自行管理。
  - 若需要页面评论唤醒主会话，须在安装 Artideck 时一并装上对应 agent 集成，`ssot serve` 会使用 `~/.artideck/hook/` 下的钩子程序为会话登记。

## SETUP-2 安装位置与更新

`ssot setup` 每次都会拉取各依赖的最新发布版本并写入以下位置：

| 内容 | 安装位置 |
|---|---|
| VDMJ 与 QuickCheck jar（Maven Central） | `${XDG_DATA_HOME:-~/.local/share}/ssot/` |
| LikeC4、Quint、TypeScript、@likec4/icons 与 React（节点图标）（npm） | 同目录 `node_modules/` |
| Quint 模拟用 rust 求值器（版本随所装 Quint 决定） | `~/.quint/rust-evaluator-<版本>/`（设 `QUINT_HOME` 时在其下） |
| `scripts/java/*.java` 编译产物（不由 `setup` 装，`check` 首次需要时编译；源码或 jar 变动时编译到新子目录） | 同目录 `vdm-classes/<内容哈希>/` |
| `ssot render` 渲染库（从本仓库的 GitHub Releases 下载预编译文件，支持 macOS 与 Linux 的 arm64、x64；更新本 skill 后重新运行 `setup`） | 同目录 `native/native-<内容哈希>/` |
| `ssot` 可执行启动命令 | `~/.local/bin/ssot`（调用本 skill 的 `scripts/ssot.ts`） |

需要升级到新版本，或工具新增了依赖时，直接重新运行 `ssot setup`。

## SETUP-3 安装验收检查单

1. **检查 PATH 优先级**：`setup` 结束时会校验 PATH 上的 `ssot` 是否指向 `~/.local/bin/ssot`（防止 `PATH shadowing`）；若未命中，按其提示将 `export PATH=…` 加入 shell 启动文件，再在新 shell 中运行 `command -v ssot`，确认输出 `~/.local/bin/ssot` 完整路径。
2. **验证检查链**：对一个设计目录运行 `ssot check <design>`，确认能正常输出诊断与 `PASS`、`FAIL` 或 `INCOMPLETE` 结论行。
3. **验证渲染链**：运行 `ssot render <design>`（存在 `@<precisification>` 文件时加 `--prec <name>`），确认能列出全部 C4 逻辑视图与部署视图的 PNG 路径。
4. **验证预览依赖（使用 `ssot serve` 时）**：运行 `command -v adeck`，确认输出 Artideck 的 `adeck` 可执行路径。
