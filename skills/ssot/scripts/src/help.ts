import { SIMULATION } from "./behavior";
import { HOTSPOTS_TOP } from "./hotspots";

export type HelpTopic = "setup" | "gen" | "check" | "render" | "serve" | "gherkin" | "explain" | "eval" | "status" | "changes" | "hotspots";

interface CommandHelp {
  readonly usage: readonly string[];
  readonly summary: string;
  readonly details: readonly string[];
  readonly options: readonly (readonly [string, string])[];
  readonly exits: readonly (readonly [string, string])[];
}

const READING_OPTION = ["--reading <解释名>", "只处理该解释；--reading=<解释名> 等价；设计无解释变体或解释名不存在时按用法错误退出"] as const;
const READING_REQUIRED = ["--reading <解释名>", "设计有解释变体时必传（缺失时错误消息列出全部解释名）；--reading=<解释名> 等价"] as const;
const SIGNAL_EXITS = ["130 / 143", "收到 SIGINT / SIGTERM"] as const;

export const HELP_TOPICS: readonly HelpTopic[] = ["setup", "gen", "check", "render", "serve", "gherkin", "explain", "eval", "status", "changes", "hotspots"];

const HELP: { readonly [T in HelpTopic]: CommandHelp } = {
  setup: {
    usage: ["setup"],
    summary: "安装 VDMJ、QuickCheck、LikeC4、Quint、elkjs、Quint rust 求值器与无头浏览器，并把 ssot 启动脚本写入 ~/.local/bin/ssot",
    details: [
      "每次运行都拉取各依赖的最新发布版本；需要 bun 与 Java 21+ JDK（见 skills/ssot/references/setup.md）。",
      "PATH 缺少 adeck 时只打印前往 https://artideck.dev 安装的提示，不影响退出码。",
    ],
    options: [],
    exits: [["0", "安装完成且 PATH 上的 ssot 指向本次安装"], ["1", "缺 Java 21+ 或 PATH 上的 ssot 被其他程序遮蔽"], ["2", "用法错误（不接受任何参数，含 --reading）"], SIGNAL_EXITS],
  },
  gen: {
    usage: ["gen <design>"],
    summary: "从结构、理论与契约源文件重新生成 .gen/structure*.json 与 .gen/contract*.qnt",
    details: [
      ".gen/contract.qnt 含按需降级的可映射理论类型、导出函数的模型表类型 Model_<函数名> 与可翻译的显式函数（无参函数与 values 生成 pure val；law_* 不翻译）；无法翻译的显式函数或值报 gen.function（info）。",
      "设计有解释变体时为每个解释各写一份 .gen/…@<解释名>…；无解释变体时写普通文件并删除陈旧的 @<解释名> 派生文件。",
      "不接受 --reading。",
    ],
    options: [],
    exits: [["0", "生成完成"], ["1", "编译、import 成环或生成 error"], ["2", "用法错误、<design> 不是已存在目录或工具链未安装"], SIGNAL_EXITS],
  },
  check: {
    usage: ["check <design> [--scope <视图 id> [--base <rev>]] [--samples N] [--steps K] [--seed S] [--deadline 秒] [--reading <解释名>]"],
    summary: "全量检查：需求清单、三载体编译、.gen 新鲜度、跨载体规则、模拟、覆盖目标、回放（含模型表）、证明义务与未定见证",
    details: [
      "结论行为 PASS（无 error）、FAIL（至少一项 error）或 INCOMPLETE（无 error 但超过 --deadline）。",
      "--scope <V> 仍编译全部内容，但模拟、回放与 QuickCheck 只在逻辑视图 V 的切片闭包内运行，只报告归属 V 的诊断、被 V 中契约模块传递 import 的理论诊断与全局诊断；V 一律按视图 id 解析（none 也是视图 id），视图不存在时只报该 id 并以 2 退出。",
      "--base <rev> 另外列出 <rev> 之后 V 之外的改动及其归属 skill；结构改动按模型对象比较而不比文本；.gen/、explain/ 与 requirements.md 的改动不列出；部署改动不属于任何逻辑视图，--scope index 也全部列出。",
      "设计有解释变体且不传 --reading 时逐个解释运行：同一诊断只报一次并在行尾标「（全部解释）」或「（仅解释 a、b）」，结论行按解释分列，退出码取各解释中最重的一个。",
      "临时工作目录结束后删除；仅当输出引用其中的模拟轨迹（safety 被违反或回放发现问题）时保留，结论行以「；轨迹保留在 <目录>」结尾。",
    ],
    options: [
      ["--scope <视图 id>", "只在该逻辑视图的切片闭包内模拟、回放与证明"],
      ["--base <rev>", "与 --scope 同用，列出越界改动；单独使用按用法错误退出"],
      ["--samples N", `模拟轨迹条数，正整数，默认 ${SIMULATION.samples}；覆盖目标定向模拟用 N × 10`],
      ["--steps K", `每条轨迹最大步数，正整数，默认 ${SIMULATION.steps}`],
      ["--seed S", `模拟随机种子，0…18446744073709551615 的十进制整数，默认 ${SIMULATION.seed}`],
      ["--deadline 秒", `总时限，正数，默认 ${SIMULATION.deadlineMs / 1000}；超时报 resource.deadline`],
      READING_OPTION,
    ],
    exits: [
      ["0", "PASS"],
      ["1", "FAIL：至少一项 error"],
      ["2", "用法错误、--scope 视图不存在或工具链未安装"],
      ["3", "INCOMPLETE：无 error 但验证没有在时限内做完，不代表设计被拒绝"],
      SIGNAL_EXITS,
    ],
  },
  render: {
    usage: ["render <design> [--out <dir>] [--reading <解释名>]"],
    summary: "导出全部 PNG 图表并逐行输出 <路径>\\t<id>",
    details: [
      "顺序：C4 逻辑视图（index → 逐层下钻）与部署视图；layers；每个契约模块 contract:<M>、examples:<M>、box:<M>、promises:<M>、types:<M>、access:<M>（有 state 时）；每个理论模块 theory:<M>、examples:<M>、promises:<M>、types:<M>；wirings；每个可运行行为模块 wiring:<M>、trace:<M>:violation（safety 违例时）、trace:<M>:<目标>、composition:<M>、properties:<M>。",
      "某层编译失败时只跳过该层及其下游：理论或契约失败跳过 layers、理论、契约与接线各图；生成 .gen/contract.qnt 报 error 跳过全部接线图；单个行为模块失败只跳过该模块的图。其余图照常导出，打印跳过原因并以 1 退出；结构编译失败时什么也不导出。",
    ],
    options: [["--out <dir>", "输出目录，默认临时目录"], READING_REQUIRED],
    exits: [["0", "全部图表非空导出且无跳过"], ["1", "结构失败、图为空或有层被跳过"], ["2", "用法错误、<design> 不是已存在目录或工具链未安装"], SIGNAL_EXITS],
  },
  serve: {
    usage: ["serve <design> [--lang zh|en] [--reading <解释名>]"],
    summary: "把面向读者的图写成交互式 Artideck 页面并随设计文件变化重画，直到 Ctrl-C 或 SIGTERM",
    details: [
      "页面写到设计所在项目（git 根，git 外为设计目录的父目录）的 html/ssot-<设计目录>，带解释时为 html/ssot-<设计目录>--<解释名>，--lang en 时页面名末尾再加 --en；打印页面链接、项目目录与图索引（分区、图 id、路由、标题）。",
      "--lang en 时界面、分区、图中文字与从规格自动派生的说明为英文，讲解只叠加 explain/en/ 下的英文讲解，缺英文讲解的条目回退到形式载体的说明注释；设计里写的标题与注释按原文呈现。",
      "每张图对应路由 #/<图 id>，节点锚 #node-<节点 id>，箭头标签锚 #edge-<起点>--<终点>[--n]（字母、数字、_、- 以外的字符写成 -）；评论用 adeck comment 读与回复。",
      "打印链接前经 Artideck agent 集成下载到 ~/.artideck/hook/ 的钩子程序为启动它的会话登记评论送达，并打印一行「评论送达」说明登记结果。",
      "只监听回环地址 127.0.0.1；可启动本机 VPN 反向代理（SSOT_VPN_HOST 指定主机，设为 off 或 none 关闭）。需要 PATH 上有 adeck。评审仍以 render 导出的 PNG 为准。",
      "局部编译失败时页面只缺受影响层的图（跳过范围同 render）；结构编译失败时保留上一版页面。",
      "收到 SIGINT 或 SIGTERM 后停止监视、只关闭自己启动的 VPN 代理、终止 Quint 与 VDMJ Java 进程、删除自己的暂存目录并以 0 退出。",
    ],
    options: [["--lang zh|en", "页面语言，默认 zh"], READING_REQUIRED],
    exits: [["0", "收到 SIGINT / SIGTERM 后正常退出"], ["1", "adeck start 启动失败"], ["2", "用法错误、<design> 不是已存在目录或工具链未安装"]],
  },
  gherkin: {
    usage: ["gherkin <design> [--out <dir>] [--module <name>] [--json] [--reading <解释名>]"],
    summary: "从编译后的理论、契约、行为模块与 explain/ 单向派生 Gherkin 规约",
    details: ["存在版本锚定的定制 Gherkin 时优先使用并标注来源与新鲜度，否则自动派生。"],
    options: [
      ["--out <dir>", "写出 <dir>/<theory|contract|behavior>/<模块名>.feature"],
      ["--module <name>", "只处理该模块"],
      ["--json", "输出 JSON 摘要"],
      READING_REQUIRED,
    ],
    exits: [["0", "派生或导出成功"], ["1", "编译失败或存在跳过层"], ["2", "用法错误、模块不存在或工具链未安装"], SIGNAL_EXITS],
  },
  explain: {
    usage: [
      "explain check <design> [--json] [--module <name>] [--lang zh|en] [--reading <解释名>]",
      "explain write <design> <vdm|quint> <module> (--stdin | --file <json>) [--json] [--lang zh|en] [--reading <解释名>]",
      "explain prune <design> [--json] [--lang zh|en] [--reading <解释名>]",
    ],
    summary: "核查、写入与清理 <design>/explain/ 中的讲解，不运行模拟或 QuickCheck，不改规格",
    details: [
      "check：按剥离注释后的 AST/IR 哈希报告未讲解、过期与孤立条目。",
      "write：从标准输入或文件写入一个模块的讲解补丁，校验 gherkin 结构与 sourceKeys / traceTarget 引用，并写入各条目 sha256；vdm 写 explain/theory/ 或 explain/contract/，quint 写 explain/behavior/；带 --reading 时若该解释的载体来自变体或变体讲解已存在则写 <module>@<解释名>.json，从不删除讲解文件。",
      "prune：删除孤立条目、错放目录的讲解文件与空文件；带 --reading 时只处理该解释读到的文件。",
      "--lang en 时三个子命令改读写 explain/en/ 下同名子目录（explain/en/theory/、explain/en/contract/、explain/en/behavior/）里的英文讲解，新鲜度与孤立项按语言各自计算。",
    ],
    options: [
      ["--json", "输出 JSON 结果或错误"],
      ["--module <name>", "check 只核查该模块"],
      ["--stdin | --file <json>", "write 的补丁来源，二选一且必须给一个"],
      ["--lang zh|en", "讲解语言，默认 zh"],
      READING_REQUIRED,
    ],
    exits: [
      ["0", "check：全部最新且无孤立项；write / prune：完成"],
      ["1", "check：存在未讲解、过期或孤立项"],
      ["2", "编译错、JSON 或补丁校验错、用法错误或工具链未安装"],
      SIGNAL_EXITS,
    ],
  },
  eval: {
    usage: ["eval <design> <module> <expression> [--bind name=<module>:<expr>:<typeModule>:<typeName>]... [--reading <解释名>]"],
    summary: "在原样 VDM 规格（理论模块或契约模块）中求值表达式，始终向标准输出打印 JSON",
    details: [
      "用于构造违反实例、核对显式函数算出的值与验证 law_*。",
      "用法错误（缺 <design>、模块或表达式，出现 --bind 以外的选项，--bind 缺值、格式不对或重名，<design> 不是已存在目录）输出 kind 为 usageError 的 JSON。",
      "PATH 缺 java 或需编译 VDM 辅助进程时缺 javac：输出命令错 JSON 并以 1 退出。",
    ],
    options: [["--bind name=<module>:<expr>:<typeModule>:<typeName>", "把 <expr> 按该类型求值后绑定为 name，可重复，名字不得重复"], READING_REQUIRED],
    exits: [["0", "求值成功（value）"], ["1", "编译错、求值报错或命令错"], ["2", "用法错误（usageError）、模块未知或表达式非法"], SIGNAL_EXITS],
  },
  status: {
    usage: ["status <design> [--deadline 秒] [--reading <解释名>]"],
    summary: "运行一次全量检查，按优先级报下一步 {skill, scope, reason}，没有待办时报「没有前沿」",
    details: [
      "优先级：需求清单 error → LikeC4 结构 error 与 .gen/structure*.json 的 gen.fresh → 理论 error → 契约 error 与 .gen/contract*.qnt 的 gen.fresh → 行为 error → 带 #contract 却缺契约模块的元素。",
      "有解释变体时同一事实只报一次并给出解释名列表或「全部」。",
      "「没有前沿」不说明需求已经兑现，也不说明结构已经展开到足够深。",
      "临时工作目录规则同 check，保留时不另加文字。",
    ],
    options: [["--deadline 秒", `总时限，正数，默认 ${SIMULATION.deadlineMs / 1000}`], READING_OPTION],
    exits: [["0", "报出前沿或「没有前沿」"], ["2", "用法错误、<design> 不是已存在目录或工具链未安装"], ["3", "无高优先级 error 但验证没有做完"], SIGNAL_EXITS],
  },
  changes: {
    usage: ["changes <design> --base <rev> [--json] [--reading <解释名>]"],
    summary: "对比 git 版本 <rev> 与当前设计，定类每处改动并列出受影响的下游",
    details: [
      "解释名减少定为消解，增加定为放宽；两侧都有的 VDM 定义按 (pre旧 ⇒ pre新) ∧ (pre旧 ∧ post新 ⇒ post旧) 定为精化、放宽、等价或重划，另有新增与删除；显式函数视为 post RESULT = 函数体。",
      "QuickCheck 在满足新旧类型 inv 的抽样值上找反例：找到即列出，没找到标「（抽样）」；参数类型无法抽样或判定超时定为重划并写明原因。",
      "放宽、重划与删除列出直接或传递 import 它的 VDM 模块与经 Quint import 引用它的行为模块；不比较 LikeC4 与 Quint 内容。",
    ],
    options: [["--base <rev>", "必传，基线 git 版本"], ["--json", "输出结构化 JSON"], ["--reading <解释名>", "只比较该解释；不传时比较两侧出现的全部解释"]],
    exits: [["0", "比较完成"], ["1", "基线或工作区 VDM 编译或合成失败"], ["2", "用法错误、不在 git 仓库内或 <rev> 无效"], SIGNAL_EXITS],
  },
  hotspots: {
    usage: ["hotspots <path> [--top N] [--since <日期>]"],
    summary: "统计 <path> 所在 git 仓库的高频改动文件、模块与协同改动对，反推修复 commit 与关联 issue/PR，始终输出 JSON",
    details: [
      "用法错误（--top 非正整数、--since 不是 git 可识别的日期、未知选项、缺值或路径不存在）只输出 kind 为 failed 的 JSON。",
      "设置 SSOT_GH_DISABLED=1 跳过 gh 的 issue/PR 查询。不接受 --reading。",
      "收到 SIGINT 或 SIGTERM 时随之终止 git 子进程，不打印分析结果。",
    ],
    options: [["--top N", `返回条数，正整数，默认 ${HOTSPOTS_TOP}`], ["--since <日期>", "只统计该日期之后的提交"]],
    exits: [["0", "分析成功"], ["1", "不在 git 仓库内或读取 git 历史失败"], ["2", "用法错误或路径不存在（failed JSON）"], SIGNAL_EXITS],
  },
};

export const isHelpTopic = (value: string | undefined): value is HelpTopic => HELP_TOPICS.some((t) => t === value);

export const USAGE = `用法：ssot ${HELP_TOPICS.flatMap((t) => HELP[t].usage).join(" | ")} | help [<命令>]`;

const displayWidth = (text: string): number => [...text].reduce((n, c) => n + (c.codePointAt(0)! >= 0x2e80 ? 2 : 1), 0);

const table = (rows: readonly (readonly [string, string])[]): readonly string[] => {
  const width = Math.max(...rows.map(([k]) => displayWidth(k)));
  return rows.map(([k, v]) => `  ${k}${" ".repeat(width - displayWidth(k))}  ${v}`);
};

const GLOBAL_HELP = [
  "ssot：SSoT 设计目录的生成、检查、渲染与预览工具。",
  "",
  "用法：",
  "  ssot <命令> [参数]",
  "  ssot <命令> --help | ssot <命令> -h | ssot help <命令>    查看命令帮助",
  "",
  "命令：",
  ...table(HELP_TOPICS.map((t) => [t, HELP[t].summary])),
  "",
  "参数校验：",
  "  所有命令在任何编译之前校验参数；被拒时以 2 退出，不输出任何诊断。",
  "  一般命令先打印「用法错误：<原因>」再打印用法行；缺 <design> 时只打印用法行。eval 输出 usageError JSON，hotspots 输出 failed JSON。",
  "  每个命令只接受其用法行列出的选项；未知选项、其他命令的选项与多余位置参数都按用法错误退出。",
  "  设计有解释变体时 render、serve、eval、gherkin、explain 必须传 --reading；--reading R 与 --reading=R 等价。",
  "  PATH 缺 java，或需编译 VDM 辅助进程时缺 javac：gen、check、status、render、serve 打印一行指向 skills/ssot/references/setup.md 的提示并以 2 退出。",
  "",
  "退出码：",
  ...table([
    ["0", "成功"],
    ["1", "设计有 error、命令失败或有层被跳过"],
    ["2", "用法错误、视图不存在或工具链未安装"],
    ["3", "check / status 无 error 但验证没有在 --deadline 内做完，不代表设计被拒绝"],
  ]),
  "  各命令的确切含义见 ssot <命令> --help。",
  "",
  "临时工作目录：",
  "  check 与 status 结束后删除临时工作目录；仅当输出引用其中的模拟轨迹（safety 被违反或回放发现问题）时保留，check 结论行以「；轨迹保留在 <目录>」结尾。",
  "  诊断、位置与页面中的路径一律还原为设计目录中的源文件（解释变体写变体文件名），不出现临时目录路径。",
  "",
  "信号：",
  "  SIGINT 以 130、SIGTERM 以 143 退出，同时终止本命令启动的 Quint 与 VDMJ Java 进程并删除自己的临时与暂存目录（check 的轨迹保留规则不变）。",
  "  serve 收到 SIGINT 或 SIGTERM 后清理并以 0 退出。",
].join("\n");

function commandHelp(topic: HelpTopic): string {
  const h = HELP[topic];
  return [
    `ssot ${topic}：${h.summary}`,
    "",
    "用法：",
    ...h.usage.map((u) => `  ssot ${u}`),
    ...(h.details.length > 0 ? ["", "说明：", ...h.details.map((d) => `  ${d}`)] : []),
    ...(h.options.length > 0 ? ["", "选项：", ...table(h.options)] : []),
    "",
    "退出码：",
    ...table(h.exits),
  ].join("\n");
}

export const helpText = (topic: HelpTopic | null): string => (topic === null ? GLOBAL_HELP : commandHelp(topic));
