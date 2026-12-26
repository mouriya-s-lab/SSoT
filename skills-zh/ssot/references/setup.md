# SSoT 安装与环境配置

运行零参数 `npx github:mouriya-s-lab/SSoT`（无 Node 时运行 `curl -fsSL https://raw.githubusercontent.com/mouriya-s-lab/SSoT/main/install.sh | sh`）即可一次性将全部 19 份纯 Markdown skill 装入 `~/.agents/skills/` 并为已装 Agent 建立全局链接，同时下载 `~/.local/bin/ssot` 并运行 `ssot setup` 就位配套程序。后续重跑同一命令或运行 `ssot setup` 即可同步刷新全局 skill 与配套程序。若安装提示平台不受支持，或 `ssot` 未出现在 PATH 上，请按本文档排查。

## SETUP-1 前置依赖

- **受支持的平台**：macOS arm64（macOS 11 起）、Linux x64 与 Linux arm64。`ssot` 与配套程序都是预编译的，运行时不需要 Bun、Node 或 Java。
- **双语 skill 与 locale 自动识别**：SSoT 提供英文（`skills/`）与中文（`skills-zh/`）两套 skill——英文 skill 更适合产出英文规格与产物，中文 skill 更适合产出中文规格与产物。安装程序与默认 `--lang` 按系统 locale 自动选择（`zh*` 装 `skills-zh/` 并默认 `--lang zh`，其余装 `skills/` 并默认 `--lang en`）；可用 `SSOT_LANG=zh|en` 显式覆盖，或用 `SSOT_SKILLS_SOURCE` 指定本地 skill 目录。
- **Linux 的系统库与中文字体**（Linux 必选）：渲染程序用到 `libfontconfig` 与 `libfreetype`，缺少时 `ssot` 不能运行它；导出图的中文需要 Noto Sans CJK 一类的字体。Debian 与 Ubuntu 运行 `apt install libfontconfig1 libfreetype6 fonts-noto-cjk`。macOS 自带所需字体，无需安装。
- **Artideck**（`ssot serve` 必需，`adeck` 在 PATH 上）：`ssot serve` 的交互工作台依赖 Artideck，主会话执行 SSoT 任务期间独占常驻运行（ORCH-4、SERVE-1）。`setup` 不自动安装它，仅在缺失时提示，其余命令不受影响；按 <https://artideck.dev> 说明安装即可，运行时与本机共用服务由 Artideck 自行管理。
  - 若需要页面评论唤醒主会话，须在安装 Artideck 时一并装上对应 agent 集成，`ssot serve` 会使用 `~/.artideck/hook/` 下的钩子程序为会话登记。

## SETUP-2 安装位置与更新

全局 skill 按 locale 从本仓库同步（`skills-zh/` 或 `skills/`），预编译程序从本仓库的 GitHub Releases 下载，Quint 求值器从 Quint 发布页下载。它们写入以下位置：

| 内容 | 安装位置 |
|---|---|
| 全部 19 份纯 Markdown skill（覆盖刷新并清除旧子目录，同时链接至已探测到的全局 Agent 技能目录） | `~/.agents/skills/ssot*` |
| `ssot` 程序，内含 LikeC4、Quint 与节点图标（由 `install.sh` 下载最新发布版本） | `~/.local/bin/ssot` |
| VDM 检查程序，内含 VDMJ 与 QuickCheck（由 `ssot setup` 下载与 `ssot` 匹配的版本） | `${XDG_DATA_HOME:-~/.local/share}/ssot/vdm/vdm-<内容哈希>/` |
| `ssot render` 渲染程序（由 `ssot setup` 下载与 `ssot` 匹配的版本） | `${XDG_DATA_HOME:-~/.local/share}/ssot/native/native-<内容哈希>/` |
| Quint 模拟用 rust 求值器（由 `ssot setup` 从 Quint 的发布页下载，版本随内含的 Quint 决定） | `~/.quint/rust-evaluator-<版本>/`（设 `QUINT_HOME` 时在其下） |

需要更新 `ssot` 程序与全局 skill 时，重新运行零参数 `npx github:mouriya-s-lab/SSoT` 或 `install.sh`；仅需刷新全局 skill 与配套程序时，运行 `ssot setup`。

## SETUP-3 安装验收检查单

1. **检查 PATH 优先级**：`ssot setup` 结束时会校验 PATH 上的 `ssot` 是否指向 `~/.local/bin/ssot`（防止 `PATH shadowing`）；若未命中，按其提示将 `export PATH=…` 加入 shell 启动文件，再在新 shell 中运行 `command -v ssot`，确认输出 `~/.local/bin/ssot` 完整路径。
2. **验证检查链**：对一个设计目录运行 `ssot check <design>`，确认能正常输出诊断与 `PASS`、`FAIL` 或 `INCOMPLETE` 结论行。
3. **验证渲染链**：运行 `ssot render <design>`（存在 `@<precisification>` 文件时加 `--prec <name>`），确认能列出全部 C4 逻辑视图与部署视图的 PNG 路径。
4. **验证预览依赖（使用 `ssot serve` 时）**：运行 `command -v adeck`，确认输出 Artideck 的 `adeck` 可执行路径。
