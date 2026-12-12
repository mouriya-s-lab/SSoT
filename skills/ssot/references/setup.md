# 安装

`ssot` 不在 PATH 上，或者命令报告某个依赖尚未安装时，运行一次 `bun ~/.agents/skills/ssot/scripts/ssot.ts setup`（路径换成本 skill 所在的位置）。安装输出报告缺少 Java 或 Bun，或者 `ssot` 没有出现在 PATH 上时读这一篇。

## 依赖

- **Bun**，`bun` 在 PATH 上：运行 `ssot`，也用来执行 Quint。没有时按 <https://bun.sh> 的说明安装，`bun --version` 能报出版本号即可。
- **Artideck**，`adeck` 在 PATH 上：`ssot serve` 的可视化体验目前依赖 Artideck。`setup` 不安装它，只在 PATH 上找不到 `adeck` 时提示；到 Artideck 官网 <https://artideck.dev> 按说明安装，`adeck` 的运行时与本机共用的 Artideck 服务由 Artideck 自己管理。页面评论要唤醒 agent 会话，还要在官网安装时为所用的 agent 装上 Artideck 的集成：`ssot serve` 用这个集成下载到 `~/.artideck/hook/` 的钩子程序替会话登记。
- **Java 21 或更高版本的 JDK**，`java` 与 `javac` 都在 PATH 上：`javac` 把本 skill 的 `scripts/java/Vdm.java` 编译成 class，`java` 用它运行 VDMJ。没有时用系统的包管理器安装，例如 `brew install openjdk` 或 `mise use -g java`，按包管理器的提示把它们放进 PATH；`java -version` 报出 21 或更高的版本号、`javac -version` 能运行即可。装好之后重新运行 `setup`。

## 装了什么、装在哪

`setup` 每次都取各依赖的最新发布：

| 内容 | 位置 |
|---|---|
| VDMJ 与 QuickCheck 的 jar（Maven Central） | `${XDG_DATA_HOME:-~/.local/share}/ssot/` |
| LikeC4、Quint、TypeScript、elkjs（各种图的节点排版）、@likec4/icons 与 React（节点图标）（npm） | 同一目录下的 `node_modules/` |
| Quint 模拟用的 rust 求值器（版本由所装的 Quint 决定） | `~/.quint/rust-evaluator-<版本>/`；设了 `QUINT_HOME` 时在它下面 |
| `ssot render` 把每张图截成 PNG 用的无头浏览器（版本由所装 LikeC4 带的 Playwright 决定） | Playwright 的浏览器缓存目录（macOS 为 `~/Library/Caches/ms-playwright/`） |
| `Vdm.java` 编译出的 class（不由 `setup` 装，`check` 第一次需要时编译；`Vdm.java` 或 jar 一变就编译到新的子目录） | 同一目录下的 `vdm-classes/<内容哈希>/` |
| `ssot` 命令 | `~/.local/bin/ssot`，运行本 skill 的 `scripts/ssot.ts` |

想换到更新的版本，或工具新增了依赖（例如排版各种图要用的 elkjs），再运行一次 `ssot setup`。

## 怎么确认

`setup` 最后检查 PATH 上的 `ssot` 是不是 `~/.local/bin/ssot`，不是时打印要加进 shell 启动文件的 `export PATH=…`。照做之后在新 shell 里运行 `command -v ssot`，应当输出 `~/.local/bin/ssot` 的完整路径；再对一个设计目录运行 `ssot check <design>`，能输出诊断与 `PASS`、`FAIL` 或 `INCOMPLETE` 的结论行，运行 `ssot render <design>`（设计有解释变体时加 `--reading <解释名>`）能列出每个 C4 视图、部署视图、契约分层图、理论图、契约规则总览、场景举例、盒子图、承诺图、类型图、读写表、接线总览、流程与底线、轨迹图（去噪故事板）、组合图与性质图的图片路径，即装好了。要用 `ssot serve` 时，`command -v adeck` 还应当输出 Artideck 的 `adeck` 路径。
