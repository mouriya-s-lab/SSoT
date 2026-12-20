import type { Locale } from "../locale";
import { jsDouble, jsSingle } from "./js-literal";

const ZH = {
  comma: "，",
  semicolon: "；",
  enumComma: "、",
  colon: "：",
  period: "。",
  sample: "采样",
  explainStale: "讲解待更新",
  explainMissing: "未独立讲解",
  explainFresh: "讲解最新",
  poExploded: "组合空间超限",
  poFailed: "发现证明反例",
  poDefined: "已定义",
  poAllProven: "全部已证明",
  poSampled: "采样通过",
  poFailuresPre: "发现 ",
  poFailuresPost: " 条证明义务反例",
  poCounterexample: "具体反例：",
  sampleAccepted: "：满足 ",
  sampleRejected: " / 拒绝 ",
  kindBehavior: "正常行为",
  kindRefusal: "拒绝调用",
  kindForbidden: "禁止错误",
  kindInvariant: "铁律底线",
  kindLaw: "代数定律",
  kindWitness: "关键场景",
  kindViolation: "安全违例",
  kindScenario: "场景",
  ghStaleItem: "对应形式项待更新",
  openSwimlane: "查看泳道故事板",
  ghEmpty: "当前模块暂无可展示的行为规约。",
  ghAuthoredStale: "定制 Gherkin · 待更新",
  ghAuthoredFresh: "定制 Gherkin · 已锚定形式版本",
  ghDerived: "自动派生 Gherkin（零手写基线）",
  ghBackground: "Background · 共同前提",
  ghRuleStale: "含待更新项",
  ghCopy: "复制 .feature",
  ghOpenTab: "独立 Gherkin 视图",
  ghRawSummary: "查看标准 .feature 源码（可直接用于验收测试）",
  ghTitle: "行为规约 · Gherkin",
  ghRulesPre: "",
  ghRulesPost: " 条规则 / ",
  ghScenariosPost: " 个场景",
  invTitleDefault: "状态铁律（每一步状态必须同时满足）",
  invClausesPre: "查看逐条状态谓词展开（",
  invClausesPost: " 条）",
  stateTitle: "管辖状态与铁律",
  readTag: "读 ",
  writeTag: "写 ",
  opDescription: "业务说明：",
  prePrefix: "调用前提：",
  preUnrestricted: "无特殊限制，满足状态铁律时均可调用。",
  postPrefix: "业务承诺：",
  postUnrestricted: "仅声明接口签名与边界，未在此处限制内部结果。",
  clausesFold: "查看逐条前置/后置谓词",
  companionText: "查看最小具体输入输出例子、拒绝调用反例与错误实现反例",
  companionCue: "进入最小场景与反例 ",
  opsHeading: (n: string, fns: string): string => `${jsSingle("对外提供的 ")}' + ${n} + '${jsSingle(" 个")}' + (${fns} ? "${jsDouble("函数")}" : "${jsDouble("操作")}") + '`,
  opsEmpty: "本模块未导出操作或函数。",
  rawSummary: "查看完整 VDM-SL 原文与证明义务",
  exNotGenerated: "未生成例子：",
  exNoneYet: "本操作暂未生成最小具体例子。",
  colWhen: "当前情况",
  colCall: "发起调用",
  colResult: "返回结果",
  exNoAllowed: "在最小例子范围内未找到允许结果",
  unchangedMark: "（不变）",
  optionPre: "方案",
  optionPost: "：",
  exAlwaysHolds: "在最小例子范围内总能满足",
  exNoWrong: "在最小例子范围内无单独反例",
  exAllowedTheory: "规格允许的结果（↦ 表示键值映射）",
  exAllowedContract: "契约允许的结果（黄色高亮为改写后的新值，↦ 表示键值映射）",
  exNoCases: "无具体场景记录",
  exRefusalTitle: "什么时候不允许调用（拒绝反例）",
  exUnrestricted: "无前置限制：满足状态铁律时均可调用。",
  exWrongTitle: "绝不允许的错误做法（后置底线）",
  exExplicit: "显式函数：结果由函数体唯一确定。",
  exNoPost: "未额外限制后置结果。",
  exRawSummary: "查看原始 pre / post 条件表达式",
  exNoInvViolation: "在最小例子范围内未找到违反状态",
  invCounterTitle: "状态铁律反例（绝不允许出现的数据组合）",
  invRawSummary: "查看原始状态不变式",
  theoryNoFns: "本理论模块没有导出的非定律函数。",
  importedFrom: "引自 ",
  typeState: "状态",
  typeType: "类型",
  invariantLabel: "不变式：",
  typeSamplePre: "（采样 满足 ",
  parenOpen: "（",
  parenClose: "）",
  refTypes: "引用类型：",
  typesTitlePre: "类型结构与跨模块引用（",
  typesDesc: "列出本模块定义的数据类型、状态结构以及显式引入的外部契约类型。",
  typesEmpty: "本模块未定义具名类型。",
  accessWrite: "写",
  accessRead: "读",
  accessReadWrite: "读写",
  accessNone: "无状态访问",
  accessFromExt: "状态访问：",
  accessFromBody: "规则推导：",
  exported: "公开",
  internal: "内部",
  accessTitle: "状态读写矩阵",
  accessDesc: "展示每个操作对各状态字段的读取（读）与改写（写）权限边界。",
  accessOpCol: "操作",
  accessNoOps: "无状态操作",
  ownerComponent: "所属组件：",
  dependsOn: "依赖：",
  importedByLabel: "被引用：",
  tabsAria: "契约视图切换",
  tabRules: "规则总览",
  tabGherkin: "行为规约 (Gherkin)",
  tabExamples: "最小场景与反例",
  tabTypes: "类型与读写矩阵",
  contractBadge: "契约规则 · VDM-SL",
  theoryTypesTitlePre: "代数类型与不变量（",
  theoryTypesDesc: "定义跨契约共享的值空间、记录结构与类型级不变量（无运行时状态）。",
  fnSemantics: "语义说明：",
  fnPre: "前置条件：",
  fnPost: "后置性质：",
  fnReduction: "归约形式：",
  fnPureDef: "纯函数定义（确定性求值）。",
  lawPre: "适用前提：",
  lawRawSummary: "查看定律签名与条件",
  lawsTitlePre: "代数定律（",
  lawsTitlePost: " 条）",
  lawsDescPre: "以布尔函数 + ",
  lawsDescPost: " 声明，由 VDMJ QuickCheck 自动抽样证伪。",
  valuesTitlePre: "常量定义（",
  theoryCompanionText: "查看函数的具体输入与结果、拒绝输入反例与错误结果反例",
  theoryCompanionCue: "进入函数举例 ",
  fnsTitlePre: "纯函数与归约（",
  fnsEmpty: "本理论模块未导出额外归约函数。",
  theoryRawSummary: "查看完整 VDM-SL 理论原文与证明义务",
  theoryDependsOn: "依赖理论：",
  theoryImportedBy: "引用方：",
  theoryTabsAria: "领域理论视图切换",
  theoryTabRules: "理论与定律",
  theoryTabExamples: "函数举例",
  theoryTabTypes: "类型结构",
  theoryBadge: "领域理论 · VDM-SL",
  wStPending: "待补充参与者声明",
  wStViolation: "发现违例",
  wStPassed: "底线全部通过",
  contractChip: "契约：",
  wStepsPre: "",
  wStepsPost: " 个步骤",
  wSafetyPre: "",
  wSafetyPost: " 条底线",
  wTargetsPre: "",
  wTargetsPost: " 个关键场景",
  playOnCanvas: "在画布播放流程",
  openViolation: "查看违例故事板",
  openWiring: "进入流程与底线",
  wiringsTitle: "并发与跨组件协作清单",
  wiringsLead: "每张接线图围绕一个具体并发或崩溃担心展开，可在 C4 拓扑画布逐步回放，或进入对应的角色流程地图、安全底线与场景故事板。",
  wiringsBadge: "接线总览 · Quint",
  wiringsCountPre: "共 ",
  wiringsCountPost: " 张接线图",
  passedPost: " 通过",
  violatedPost: " 违例",
  pendingPost: " 待模拟",
  wiringsEmpty: "当前设计暂无 Quint 接线模块。",
  setupTitle: "如何启用自动模拟与故事板：",
  setupIn: "在 ",
  setupAdd: " 中为每个参与角色补充 ",
  setupRole: "角色名",
  setupAction: "动作1",
  setupDeclare: " 声明并覆盖全部业务动作；保存后 ",
  setupAfter: " 将自动运行随机模拟并生成故事板。",
  crashRestart: "（会崩溃重启）",
  callPre: "调用 ",
  readPre: "读取 ",
  callDotTitle: "调用持久契约",
  trackPre: "路径 ",
  trackStepsPre: "",
  trackStepsPost: " 步",
  crashTitle: "故障扰动（随时可能发生）：",
  processCrash: "进程中断",
  safetyPassed: "已通过",
  pendingSim: "待模拟",
  safetyDescDefault: "必须在模拟的每一步状态中持续成立。",
  quintRaw: "查看 Quint 原公式",
  openStoryboard: "查看故事板",
  maxSteps: "步数上限：",
  targetMissed: "未到达",
  targetMissedDetail: "未到达 · 查看条件",
  targetPendingDetail: "待模拟 · 查看条件",
  overallNotSim: "尚未模拟",
  overallViolation: "存在违例 · 查看故事板",
  overallPassed: "全部通过模拟检查",
  wiringTabsAria: "接线视图切换",
  wiringTabOverview: "流程与底线",
  rolesTitle: "参与角色与业务流程地图",
  rolesDesc: "按业务路径拆解每一步由谁执行、调用哪个契约；点击任意契约标注进入契约详情。",
  safetyTitlePre: "系统绝对不能打破的底线（",
  safetyTitlePost: " 条）",
  safetySimulated: "由 Quint 随机模拟在每一步状态持续检查。",
  safetyNotSimulated: "以下底线已在模型中声明，补充参与者声明后将自动执行模拟校验。",
  safetyEmpty: "本模块未声明安全底线。",
  targetsLabelPre: "关键业务场景覆盖（",
  targetsSimulated: "点击已到达的场景进入交互故事板",
  targetsNotSim: "点击展开各场景的目标条件",
  concernLabel: "核心担心：",
  wiringsBack: "接线总览",
  playHighlight: "在 C4 画布上逐步高亮此流程",
  initialStep: "初始状态（第 0 步）",
  stepPre: "第 ",
  stepPost: " 步",
  restartStepPost: " 步 · 进程崩溃重启",
  keyStepMid: " 步（关键步 ",
  allInitial: "所有参与者与契约处于初始状态",
  crashRestartPre: " 崩溃重启（#",
  processRestart: "进程重启",
  callWord: " 调用 ",
  commaReturns: "，返回 ",
  noStateChange: "本步未改动关键持久化状态列。",
  changedPre: "变动 ",
  changedPost: " 项状态",
  initialState: "初始状态",
  crashRestartTag: "崩溃重启",
  callFallback: "调用",
  stepFallback: "步骤",
  lanesAria: "参与泳道",
  stepCol: "步",
  laneContract: "持久化契约",
  laneParticipant: "参与角色",
  keyState: "关键状态变化",
  keyStateSub: "黄色高亮为本步变更",
  foldPre: "已折叠 ",
  foldMid: " 步无关步骤（",
  foldPost: "） · 点击",
  collapse: "收起",
  expand: "展开",
  beforeChange: "变更前：",
  restartRunPre: " 崩溃重启：运行 #",
  crashNoteOpen: "（",
  crashNoteClose: "）",
  processRestartParen: "（进程重启）",
  returnsLabel: "返回：",
  recvPre: "收到来自「",
  recvMid: "」的消息：",
  inFlight: "仍在网络中尚未送达：",
  violationEnd: "违例终点 · 底线打破",
  targetReached: "到达目标场景",
  traceGhTitle: "Gherkin 场景剧本",
  traceGhDesc: "由本条最短因果切片轨迹单向派生，与下方泳道每一步严格一一对应。",
  backToWiring: "返回流程与底线",
  violationStoryBadge: "违例故事板 · 安全底线被打破",
  witnessStoryBadge: "场景故事板 · 已验证可到达",
  focusLabel: "聚焦对象：",
  foldedTotalPre: "包含 ",
  foldedTotalPost: " 步可展开的折叠步骤",
  scrubberAria: "故事板播放控制",
  rangeAria: "拖动定位故事板步骤",
  selectAria: "选择故事板步骤",
  prevStep: "上一步",
  nextStep: "下一步",
  focusCurrent: "聚焦当前步",
  expandAll: "全部展开",
  playSync: "在 C4 画布同步播放",
  playShort: "画布播放",
  rawSourcePre: "查看原始模拟来源与底层步序（",
  targetFormula: "目标公式：",
  keySteps: "关键步序：",
  ghCopied: "已复制 .feature",
  patchRemoved: "修改前",
  patchAdded: "修改后",
};

const EN: typeof ZH = {
  comma: ", ",
  semicolon: "; ",
  enumComma: ", ",
  colon: ": ",
  period: ".",
  sample: "Sampling",
  explainStale: "Explanation outdated",
  explainMissing: "No separate explanation",
  explainFresh: "Explanation up to date",
  poExploded: "Combination space exceeded",
  poFailed: "Proof counterexample found",
  poDefined: "Defined",
  poAllProven: "All proven",
  poSampled: "Sampling passed",
  poFailuresPre: "Proof obligation counterexamples: ",
  poFailuresPost: "",
  poCounterexample: "Counterexample: ",
  sampleAccepted: ": accepted ",
  sampleRejected: " / rejected ",
  kindBehavior: "Normal behavior",
  kindRefusal: "Refused call",
  kindForbidden: "Forbidden mistake",
  kindInvariant: "Invariant",
  kindLaw: "Algebraic law",
  kindWitness: "Key scenario",
  kindViolation: "Safety violation",
  kindScenario: "Scenario",
  ghStaleItem: "Formal item changed since written",
  openSwimlane: "View swimlane storyboard",
  ghEmpty: "This module has no behavior specification to show yet.",
  ghAuthoredStale: "Custom Gherkin · outdated",
  ghAuthoredFresh: "Custom Gherkin · pinned to the formal version",
  ghDerived: "Auto-derived Gherkin (no hand-written baseline)",
  ghBackground: "Background · Shared preconditions",
  ghRuleStale: "Has outdated items",
  ghCopy: "Copy .feature",
  ghOpenTab: "Open Gherkin view",
  ghRawSummary: "View the standard .feature source (ready for acceptance tests)",
  ghTitle: "Behavior specification · Gherkin",
  ghRulesPre: "Rules: ",
  ghRulesPost: " · Scenarios: ",
  ghScenariosPost: "",
  invTitleDefault: "State invariant (must hold in every state)",
  invClausesPre: "Show each state predicate (",
  invClausesPost: ")",
  stateTitle: "Owned state and invariants",
  readTag: "Reads ",
  writeTag: "Writes ",
  opDescription: "Description: ",
  prePrefix: "Precondition: ",
  preUnrestricted: "None; callable whenever the state invariant holds.",
  postPrefix: "Guarantee: ",
  postUnrestricted: "Only the signature and boundary are declared; the result is not constrained here.",
  clausesFold: "Show each pre/postcondition",
  companionText: "See minimal concrete input/output examples, refused-call counterexamples and wrong-implementation counterexamples",
  companionCue: "Open minimal scenarios and counterexamples ",
  opsHeading: (n: string, fns: string): string => `' + (${fns} ? "Exported functions" : "Exported operations") + ' (' + ${n} + ')`,
  opsEmpty: "This module exports no operations or functions.",
  rawSummary: "View the full VDM-SL source and proof obligations",
  exNotGenerated: "No examples generated: ",
  exNoneYet: "No minimal concrete examples have been generated for this operation yet.",
  colWhen: "Situation",
  colCall: "Call",
  colResult: "Result",
  exNoAllowed: "No allowed result found within the minimal example range",
  unchangedMark: " (unchanged)",
  optionPre: "Option ",
  optionPost: ": ",
  exAlwaysHolds: "Always satisfied within the minimal example range",
  exNoWrong: "No standalone counterexample within the minimal example range",
  exAllowedTheory: "Results the specification allows (↦ marks a key-value mapping)",
  exAllowedContract: "Results the contract allows (yellow marks values after the write; ↦ marks a key-value mapping)",
  exNoCases: "No concrete scenarios recorded",
  exRefusalTitle: "When the call is not allowed (refusal counterexamples)",
  exUnrestricted: "No precondition: callable whenever the state invariant holds.",
  exWrongTitle: "Mistakes that are never allowed (postcondition guarantees)",
  exExplicit: "Explicit function: the body determines the result uniquely.",
  exNoPost: "No extra constraint on the result.",
  exRawSummary: "View the raw pre / post condition expressions",
  exNoInvViolation: "No violating state found within the minimal example range",
  invCounterTitle: "State invariant counterexamples (data combinations that must never occur)",
  invRawSummary: "View the raw state invariant",
  theoryNoFns: "This theory module exports no functions other than laws.",
  importedFrom: "From ",
  typeState: "State",
  typeType: "Type",
  invariantLabel: "Invariant: ",
  typeSamplePre: "(sampling: accepted ",
  parenOpen: " (",
  parenClose: ")",
  refTypes: "References: ",
  typesTitlePre: "Types and cross-module references (",
  typesDesc: "Lists the data types and state structure this module defines, plus the external contract types it imports explicitly.",
  typesEmpty: "This module defines no named types.",
  accessWrite: "Write",
  accessRead: "Read",
  accessReadWrite: "Read/write",
  accessNone: "No state access",
  accessFromExt: "State access: ",
  accessFromBody: "Inferred from rules: ",
  exported: "Public",
  internal: "Internal",
  accessTitle: "State read/write matrix",
  accessDesc: "Shows which state fields each operation reads (Read) and writes (Write).",
  accessOpCol: "Operation",
  accessNoOps: "No stateful operations",
  ownerComponent: "Component: ",
  dependsOn: "Depends on:",
  importedByLabel: "Used by:",
  tabsAria: "Contract views",
  tabRules: "Rules",
  tabGherkin: "Behavior (Gherkin)",
  tabExamples: "Scenarios and counterexamples",
  tabTypes: "Types and access",
  contractBadge: "Contract rules · VDM-SL",
  theoryTypesTitlePre: "Algebraic types and invariants (",
  theoryTypesDesc: "Defines the value spaces, record structures and type-level invariants shared across contracts (no runtime state).",
  fnSemantics: "Meaning: ",
  fnPre: "Precondition: ",
  fnPost: "Postcondition: ",
  fnReduction: "Form: ",
  fnPureDef: "Pure function definition (deterministic evaluation).",
  lawPre: "Applies when: ",
  lawRawSummary: "View the law signature and conditions",
  lawsTitlePre: "Algebraic laws (",
  lawsTitlePost: ")",
  lawsDescPre: "Declared as boolean functions with ",
  lawsDescPost: "; VDMJ QuickCheck tries to falsify them by sampling.",
  valuesTitlePre: "Constants (",
  theoryCompanionText: "See concrete inputs and results, refused-input counterexamples and wrong-result counterexamples",
  theoryCompanionCue: "Open function examples ",
  fnsTitlePre: "Pure functions and reductions (",
  fnsEmpty: "This theory module exports no further functions.",
  theoryRawSummary: "View the full VDM-SL theory source and proof obligations",
  theoryDependsOn: "Depends on theories:",
  theoryImportedBy: "Used by:",
  theoryTabsAria: "Theory views",
  theoryTabRules: "Theory and laws",
  theoryTabExamples: "Function examples",
  theoryTabTypes: "Types",
  theoryBadge: "Domain theory · VDM-SL",
  wStPending: "Participant declarations missing",
  wStViolation: "Violation found",
  wStPassed: "All safety rules pass",
  contractChip: "Contract: ",
  wStepsPre: "Steps: ",
  wStepsPost: "",
  wSafetyPre: "Safety rules: ",
  wSafetyPost: "",
  wTargetsPre: "Key scenarios: ",
  wTargetsPost: "",
  playOnCanvas: "Play flow on canvas",
  openViolation: "View violation storyboard",
  openWiring: "Open flow and safety rules",
  wiringsTitle: "Concurrency and cross-component collaboration",
  wiringsLead: "Each wiring centers on one concrete concurrency or crash concern. Replay it step by step on the C4 canvas, or open its role flow map, safety rules and scenario storyboards.",
  wiringsBadge: "Wirings · Quint",
  wiringsCountPre: "Wirings: ",
  wiringsCountPost: "",
  passedPost: " passed",
  violatedPost: " violated",
  pendingPost: " not simulated",
  wiringsEmpty: "This design has no Quint wiring modules yet.",
  setupTitle: "How to enable automatic simulation and storyboards: ",
  setupIn: "In ",
  setupAdd: ", add a ",
  setupRole: "role",
  setupAction: "action1",
  setupDeclare: " declaration for each participant role, covering all of its business actions. After saving, ",
  setupAfter: " runs random simulation automatically and generates storyboards.",
  crashRestart: " (may crash and restart)",
  callPre: "Calls ",
  readPre: "Reads ",
  callDotTitle: "Calls a persistent contract",
  trackPre: "Path ",
  trackStepsPre: "Steps: ",
  trackStepsPost: "",
  crashTitle: "Faults (may happen at any time): ",
  processCrash: "Process crash",
  safetyPassed: "Passed",
  pendingSim: "Not simulated",
  safetyDescDefault: "Must hold in every simulated state.",
  quintRaw: "View the original Quint formula",
  openStoryboard: "View storyboard",
  maxSteps: "Step limit: ",
  targetMissed: "Not reached",
  targetMissedDetail: "Not reached · view condition",
  targetPendingDetail: "Not simulated · view condition",
  overallNotSim: "Not simulated yet",
  overallViolation: "Violation found · view storyboard",
  overallPassed: "All simulation checks passed",
  wiringTabsAria: "Wiring views",
  wiringTabOverview: "Flow and safety rules",
  rolesTitle: "Participants and business flow map",
  rolesDesc: "Breaks each business path into steps showing who acts and which contract is called; click a contract tag to open it.",
  safetyTitlePre: "Safety rules the system must never break (",
  safetyTitlePost: ")",
  safetySimulated: "Checked in every state by Quint random simulation.",
  safetyNotSimulated: "These safety rules are declared in the model; simulation checks run automatically once participant declarations are added.",
  safetyEmpty: "This module declares no safety rules.",
  targetsLabelPre: "Key business scenario coverage (",
  targetsSimulated: "click a reached scenario to open its interactive storyboard",
  targetsNotSim: "click a scenario to see its target condition",
  concernLabel: "Core concern: ",
  wiringsBack: "Wirings",
  playHighlight: "Highlight this flow step by step on the C4 canvas",
  initialStep: "Initial state (step 0)",
  stepPre: "Step ",
  stepPost: "",
  restartStepPost: " · process crash and restart",
  keyStepMid: " (key step ",
  allInitial: "All participants and contracts are in their initial state",
  crashRestartPre: " crashed and restarted (#",
  processRestart: "Process restart",
  callWord: " calls ",
  commaReturns: ", returns ",
  noStateChange: "This step changes no key persistent state column.",
  changedPre: "State changes: ",
  changedPost: "",
  initialState: "Initial state",
  crashRestartTag: "Crash restart",
  callFallback: "Call",
  stepFallback: "Step",
  lanesAria: "Participant lanes",
  stepCol: "Step",
  laneContract: "Persistent contract",
  laneParticipant: "Participant",
  keyState: "Key state changes",
  keyStateSub: "Yellow marks this step's changes",
  foldPre: "Unrelated steps folded: ",
  foldMid: " (",
  foldPost: ") · click to ",
  collapse: "collapse",
  expand: "expand",
  beforeChange: "Before: ",
  restartRunPre: " crashed and restarted: run #",
  crashNoteOpen: " (",
  crashNoteClose: ")",
  processRestartParen: " (process restart)",
  returnsLabel: "Returns: ",
  recvPre: "Message from “",
  recvMid: "”: ",
  inFlight: "Still in the network, not delivered: ",
  violationEnd: "Violation end · safety rule broken",
  targetReached: "Target scenario reached",
  traceGhTitle: "Gherkin scenario script",
  traceGhDesc: "Derived one way from this shortest causal-slice trace; each step matches one swimlane step below.",
  backToWiring: "Back to flow and safety rules",
  violationStoryBadge: "Violation storyboard · safety rule broken",
  witnessStoryBadge: "Scenario storyboard · verified reachable",
  focusLabel: "Focus: ",
  foldedTotalPre: "Folded steps you can expand: ",
  foldedTotalPost: "",
  scrubberAria: "Storyboard playback controls",
  rangeAria: "Drag to move through storyboard steps",
  selectAria: "Choose a storyboard step",
  prevStep: "Previous",
  nextStep: "Next",
  focusCurrent: "Focus current step",
  expandAll: "Show all",
  playSync: "Play in sync on the C4 canvas",
  playShort: "Play on canvas",
  rawSourcePre: "View the raw simulation source and underlying steps (",
  targetFormula: "Target formula: ",
  keySteps: "Key steps: ",
  ghCopied: "Copied .feature",
  patchRemoved: "Before",
  patchAdded: "After",
};

const TEXT: { readonly [L in Locale]: typeof ZH } = { zh: ZH, en: EN };

export function deepViewsClientJs(locale: Locale): string {
  const t = TEXT[locale];
  return String.raw`
function createDeepViewsController(ctx) {
  var STYLE_ID = "ssot-deep-views-style";
  var ROLE_DOT_COUNT = 6;
  var mountedHost = null;
  var mountedDiagram = null;
  var contractSubTab = "rules";
  var pendingContractSubTab = null;
  var wiringSubTab = "overview";
  var traceState = null;

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".sheet .title,.sheet h1,.sheet h2,.sheet code,.sheet .code-id,.sheet .card-title,.sheet .lead,.sheet .card-desc,.sheet .op-name{overflow-wrap:anywhere;word-break:break-word;min-width:0;max-width:100%;}",
      ".sheet .card,.sheet .mini-box,.sheet .track,.sheet .safety-card,.sheet .dv-diff-panel,.sheet .companion-note{min-width:0;max-width:100%;}",
      ".sheet .table-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;max-width:100%;overscroll-behavior-x:contain;}",
      ".dv-tab,.dv-btn,.dv-step-counter,.dv-fold-btn,.sheet details.formula>summary,.sheet .target-detail>summary,.sheet .drill-pill,.sheet .role-chip.drill-link,.sheet .badge.drill-link,.sheet .step-call.drill-link,.sheet .step-read.drill-link,.sheet .drill-card{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;touch-action:manipulation;}",
      ".dv-tabs{display:flex;align-items:center;gap:6px;flex-wrap:wrap;background:var(--wb-subtle);padding:4px;border-radius:10px;align-self:flex-start;}",
      ".dv-tab{border:none;border-radius:7px;padding:7px 14px;font-family:inherit;font-size:13px;font-weight:500;color:var(--wb-secondary);background:transparent;cursor:pointer;display:inline-flex;align-items:center;gap:6px;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background-color 140ms cubic-bezier(0.23,1,0.32,1),color 140ms cubic-bezier(0.23,1,0.32,1),box-shadow 140ms cubic-bezier(0.23,1,0.32,1);}",
      ".dv-tab:active{transform:scale(0.97);}",
      ".dv-tab.active{background:var(--wb-surface);color:var(--wb-ink);font-weight:600;box-shadow:var(--wb-shadow-card);}",
      ".dv-tab:focus-visible{outline:2px solid var(--wb-accent);outline-offset:1px;}",
      ".dv-tab-count{font-family:var(--wb-mono);font-size:12px;color:var(--wb-muted);}",
      ".dv-btn{border:none;border-radius:7px;padding:7px 12px;font-family:inherit;font-size:12.5px;font-weight:600;color:var(--wb-ink);background:var(--wb-subtle);cursor:pointer;display:inline-flex;align-items:center;gap:6px;line-height:1.3;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background-color 140ms cubic-bezier(0.23,1,0.32,1),color 140ms cubic-bezier(0.23,1,0.32,1);}",
      ".dv-btn:active:not(:disabled){transform:scale(0.97);}",
      ".dv-btn:disabled{opacity:0.45;cursor:not-allowed;}",
      ".dv-btn:focus-visible{outline:2px solid var(--wb-accent);outline-offset:2px;}",
      ".dv-btn-primary{background:var(--wb-accent-soft);color:var(--wb-accent-ink);}",
      ".dv-btn-contract{background:var(--wb-contract-soft);color:var(--wb-contract-ink);}",
      ".dv-btn-danger{background:var(--wb-danger-soft);color:var(--wb-danger);}",
      ".dv-btn-active{background:var(--wb-accent);color:var(--wb-surface);}",
      ".sheet details.formula>summary,.sheet .target-detail>summary,.sheet .drill-pill,.sheet .role-chip.drill-link,.sheet .badge.drill-link,.sheet .step-call.drill-link,.sheet .step-read.drill-link{transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background-color 140ms cubic-bezier(0.23,1,0.32,1),color 140ms cubic-bezier(0.23,1,0.32,1);}",
      ".sheet details.formula>summary:active,.sheet .target-detail>summary:active,.sheet .drill-pill:active,.sheet .role-chip.drill-link:active,.sheet .badge.drill-link:active,.sheet .step-call.drill-link:active,.sheet .step-read.drill-link:active{transform:scale(0.97);}",
      ".sheet .drill-card{transition:transform 120ms cubic-bezier(0.23,1,0.32,1),border-color 150ms cubic-bezier(0.23,1,0.32,1),box-shadow 150ms cubic-bezier(0.23,1,0.32,1),background-color 150ms cubic-bezier(0.23,1,0.32,1);}",
      ".sheet .drill-card:active{transform:scale(0.985);}",
      ".badge-warn{background:var(--wb-change-bg);color:var(--wb-change-ink);}",
      ".dv-role-dot-0{background:#1d4ed8;}",
      ".dv-role-dot-1{background:#0f766e;}",
      ".dv-role-dot-2{background:#7c3aed;}",
      ".dv-role-dot-3{background:#b45309;}",
      ".dv-role-dot-4{background:#0369a1;}",
      ".dv-role-dot-5{background:#4f46e5;}",
      ".dv-role-dot-contract{background:var(--wb-contract);}",
      ".dv-action-bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding-top:10px;border-top:1px solid var(--wb-line);}",
      ".dv-action-group{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}",
      ".dv-po-item{background:color-mix(in srgb,var(--wb-surface) 72%,transparent);border-radius:7px;padding:10px 12px;display:flex;flex-direction:column;gap:4px;}",
      ".dv-po-kv{font-family:var(--wb-mono);font-size:12px;color:var(--wb-ink);background:var(--wb-subtle);border-radius:5px;padding:6px 8px;word-break:break-word;}",
      ".dv-type-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px;}",
      ".dv-type-fields{display:flex;flex-direction:column;gap:4px;margin-top:6px;}",
      ".dv-type-field{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:12.5px;padding:3px 0;border-top:1px solid var(--wb-line);}",
      ".dv-type-field:first-child{border-top:none;}",
      ".dv-access-wr{display:inline-flex;align-items:center;justify-content:center;padding:2px 8px;border-radius:5px;font-size:12px;font-weight:600;background:var(--wb-contract-soft);color:var(--wb-contract-ink);}",
      ".dv-access-rd{display:inline-flex;align-items:center;justify-content:center;padding:2px 8px;border-radius:5px;font-size:12px;font-weight:600;background:var(--wb-accent-soft);color:var(--wb-accent-ink);}",
      ".dv-scrubber{position:sticky;top:8px;z-index:12;background:color-mix(in srgb,var(--wb-surface) 96%,transparent);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);border:1px solid var(--wb-line);border-radius:10px;box-shadow:var(--wb-shadow-hud);padding:10px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;}",
      ".dv-scrubber::before{content:\"\";position:absolute;left:-2px;right:-2px;top:-10px;height:10px;background:var(--wb-canvas);pointer-events:none;}",
      ".dv-scrubber-left,.dv-scrubber-right,.dv-scrubber-progress,.dv-scrubber-nav{display:flex;align-items:center;gap:8px;flex-wrap:wrap;}",
      ".dv-step-counter{font-family:var(--wb-mono);font-size:13px;font-weight:600;color:var(--wb-ink);background:var(--wb-subtle);padding:5px 10px;border-radius:7px;white-space:nowrap;}",
      ".dv-range{width:130px;accent-color:var(--wb-accent);cursor:pointer;}",
      ".dv-step-select{display:none;font-family:inherit;font-size:14px;font-weight:500;color:var(--wb-ink);background:var(--wb-subtle);border:1px solid var(--wb-line-strong);border-radius:8px;padding:0 10px;min-width:0;max-width:100%;}",
      ".dv-step-select:focus-visible{outline:2px solid var(--wb-accent);outline-offset:1px;}",
      ".dv-play-short,.dv-story-lanes,.dv-step-prefix,.dv-step-suffix,.dv-step-tag{display:none;}",
      ".dv-diff-panel{background:var(--wb-surface);border:1px solid var(--wb-line);border-radius:10px;box-shadow:var(--wb-shadow-card);padding:14px 18px;display:flex;flex-direction:column;gap:10px;}",
      ".dv-diff-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;}",
      ".dv-diff-title{margin:0;font-size:13.5px;font-weight:600;color:var(--wb-ink);display:flex;align-items:center;gap:8px;flex-wrap:wrap;}",
      ".dv-diff-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:8px;}",
      ".dv-diff-item{background:var(--wb-inset);border-radius:7px;padding:8px 10px;display:flex;flex-direction:column;gap:4px;font-size:12.5px;}",
      ".dv-diff-item.is-changed{background:var(--wb-change-bg);}",
      ".dv-diff-k{font-size:12px;font-weight:600;color:var(--wb-secondary);}",
      ".dv-diff-v{display:flex;align-items:center;gap:6px;flex-wrap:wrap;color:var(--wb-ink);word-break:break-word;}",
      ".swim-row{scroll-margin-top:120px;}",
      ".swim-row.dv-row-clickable{cursor:pointer;transition:background-color 140ms cubic-bezier(0.23,1,0.32,1),opacity 160ms cubic-bezier(0.23,1,0.32,1),box-shadow 140ms cubic-bezier(0.23,1,0.32,1);}",
      ".swim-row.dv-row-clickable:focus-visible{outline:2px solid var(--wb-accent);outline-offset:-2px;}",
      ".swim-row.dv-row-active{box-shadow:inset 0 0 0 2px var(--wb-accent);background:color-mix(in srgb,var(--wb-accent-soft) 55%,transparent);}",
      ".swim-row.dv-row-active.crash-row,.swim-row.dv-row-active.final-bad{box-shadow:inset 0 0 0 2px var(--wb-danger);background:var(--wb-danger-soft);}",
      ".swim-row.dv-row-active.final-ok{box-shadow:inset 0 0 0 2px var(--wb-ok);background:var(--wb-ok-soft);}",
      ".swim-row.dv-row-dim{opacity:0.32;}",
      ".swim-row.dv-row-past{opacity:0.86;}",
      ".dv-fold-row{border-bottom:1px solid var(--wb-line);background:var(--wb-inset);}",
      ".dv-fold-btn{width:100%;border:none;background:transparent;padding:8px 14px;font-family:inherit;font-size:12px;font-weight:500;color:var(--wb-secondary);cursor:pointer;display:flex;align-items:center;gap:8px;text-align:left;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background-color 140ms cubic-bezier(0.23,1,0.32,1),color 140ms cubic-bezier(0.23,1,0.32,1);}",
      ".dv-fold-btn:active{transform:scale(0.985);}",
      ".dv-fold-btn:focus-visible{outline:2px solid var(--wb-accent);outline-offset:-2px;}",
      ".dv-fold-chev{flex:0 0 auto;transition:transform 160ms cubic-bezier(0.23,1,0.32,1);}",
      ".dv-fold-row.open .dv-fold-chev{transform:rotate(90deg);}",
      ".dv-fold-list{padding:4px 16px 10px 36px;display:flex;flex-direction:column;gap:4px;}",
      ".dv-fold-item{font-size:12px;color:var(--wb-secondary);display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;}",
      ".target-detail{padding:0;overflow:hidden;}",
      ".target-detail>summary{display:flex;align-items:center;width:100%;padding:6px 12px;}",
      ".target-detail>summary svg{transition:transform 160ms cubic-bezier(0.23,1,0.32,1);flex:0 0 auto;}",
      ".target-detail[open]>summary svg{transform:rotate(90deg);}",
      ".target-detail>.formula-box,.target-detail>div{margin:0 12px 10px;}",
      ".target-flat{background:var(--wb-inset);border-radius:var(--radius-md,8px);padding:6px 12px;font-size:12.5px;color:var(--wb-ink);display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap;max-width:100%;}",
      ".step-node>.badge{align-self:flex-start;max-width:100%;}",
      ".step-call,.step-read{display:inline-flex;align-items:flex-start;gap:4px;flex-wrap:wrap;max-width:100%;min-width:0;line-height:1.45;overflow-wrap:anywhere;word-break:break-word;}",
      ".step-call svg,.step-read svg{flex:0 0 auto;margin-top:2px;}",
      ".step-node .code-id{overflow-wrap:anywhere;word-break:break-word;}",
      ".safety-title{overflow-wrap:anywhere;word-break:break-word;}",
      ".safety-title>span{min-width:0;overflow-wrap:anywhere;}",
      ".lane-guides{inset:0 -1px 0 0;}",
      ".lane-guides>span::after{left:auto;right:0;}",
      ".lane-guides>span:last-child::after{display:none;}",
      "details.formula>summary>svg{transition:transform 160ms cubic-bezier(0.23,1,0.32,1);flex:0 0 auto;}",
      "details.formula[open]>summary>svg{transform:rotate(90deg);}",
      ".dv-flash{animation:dvFlash 1.8s cubic-bezier(0.23,1,0.32,1);}",
      "@keyframes dvFlash{0%{box-shadow:inset 0 0 0 2px var(--wb-accent);background:color-mix(in srgb,var(--wb-accent) 12%,transparent);}100%{box-shadow:none;}}",
      "@media (hover: hover) and (pointer: fine){",
      ".dv-tab:hover{color:var(--wb-ink);}",
      ".dv-btn:hover:not(:disabled){background:color-mix(in srgb,var(--wb-ink) 7%,var(--wb-subtle));}",
      ".dv-btn-primary:hover:not(:disabled){background:color-mix(in srgb,var(--wb-accent) 12%,var(--wb-accent-soft));}",
      ".dv-btn-contract:hover:not(:disabled){background:color-mix(in srgb,var(--wb-contract) 12%,var(--wb-contract-soft));}",
      ".dv-btn-danger:hover:not(:disabled){background:color-mix(in srgb,var(--wb-danger) 10%,var(--wb-danger-soft));}",
      ".dv-btn-active:hover:not(:disabled){background:var(--wb-accent-ink);}",
      ".swim-row.dv-row-clickable:hover{background:color-mix(in srgb,var(--wb-accent) 4%,transparent);}",
      ".dv-fold-btn:hover{background:var(--wb-subtle);color:var(--wb-ink);}",
      "}",
      "@media (prefers-color-scheme: dark){",
      "#sheet-host,.sheet{--bg-page:var(--wb-canvas);--bg-surface:var(--wb-surface);--bg-subtle:var(--wb-subtle);--bg-inset:var(--wb-inset);--ink-primary:var(--wb-ink);--ink-secondary:var(--wb-secondary);--ink-muted:var(--wb-muted);--border-hairline:var(--wb-line);--border-strong:var(--wb-line-strong);--contract-accent:var(--wb-contract);--contract-ink:var(--wb-contract-ink);--contract-soft:var(--wb-contract-soft);--contract-border:var(--wb-contract-border);--theory-accent:var(--wb-theory);--theory-ink:var(--wb-theory-ink);--theory-soft:var(--wb-theory-soft);--theory-border:var(--wb-theory-border);--behavior-accent:var(--wb-accent);--behavior-ink:var(--wb-accent-ink);--behavior-soft:var(--wb-accent-soft);--behavior-border:var(--wb-accent-border);--ok-accent:var(--wb-ok);--ok-ink:var(--wb-ok-ink);--ok-soft:var(--wb-ok-soft);--ok-border:var(--wb-ok-border);--danger-accent:var(--wb-danger);--danger-soft:var(--wb-danger-soft);--danger-border:var(--wb-danger-border);--change-bg:var(--wb-change-bg);--change-ink:var(--wb-change-ink);--shadow-card:var(--wb-shadow-card);}",
      ".dv-role-dot-0{background:#60a5fa;}",
      ".dv-role-dot-1{background:#2dd4bf;}",
      ".dv-role-dot-2{background:#a78bfa;}",
      ".dv-role-dot-3{background:#fbbf24;}",
      ".dv-role-dot-4{background:#38bdf8;}",
      ".dv-role-dot-5{background:#818cf8;}",
      ".dv-tabs{background:var(--wb-inset);border:1px solid var(--wb-line);}",
      ".dv-tab.active{background:var(--wb-subtle);color:var(--wb-ink);box-shadow:var(--wb-shadow-card),inset 0 1px 0 var(--wb-line);}",
      ".dv-btn{border:1px solid var(--wb-line);}",
      ".dv-btn-primary{border-color:var(--wb-accent-border);}",
      ".dv-btn-contract{border-color:var(--wb-contract-border);}",
      ".dv-btn-danger{color:var(--wb-danger-ink);border-color:rgba(248,113,113,0.32);}",
      ".dv-btn-active{background:var(--wb-accent);color:var(--wb-canvas);border-color:transparent;}",
      ".dv-scrubber{background:rgba(27,29,34,0.92);border-color:var(--wb-line-card);box-shadow:var(--wb-shadow-hud);}",
      ".dv-scrubber::before{background:var(--wb-canvas);}",
      ".dv-step-counter{border:1px solid var(--wb-line);}",
      ".dv-step-select{background:var(--wb-subtle);border-color:var(--wb-line-card);color:var(--wb-ink);}",
      ".dv-diff-panel{background:var(--wb-surface);border-color:var(--wb-line-card);box-shadow:var(--wb-shadow-card);}",
      ".dv-diff-item{background:var(--wb-inset);border:1px solid var(--wb-line);}",
      ".dv-diff-item.is-changed{background:var(--wb-change-bg);border-color:rgba(251,191,36,0.34);}",
      ".dv-po-item{background:rgba(18,19,22,0.68);border:1px solid var(--wb-line);color:var(--wb-ink);}",
      ".dv-po-kv{background:var(--wb-canvas);border:1px solid var(--wb-line);color:var(--wb-ink);}",
      ".dv-access-wr{border:1px solid var(--wb-contract-border);}",
      ".dv-access-rd{border:1px solid var(--wb-accent-border);}",
      ".sheet .card,.sheet .story-card,.sheet .companion-note{background:var(--wb-surface);border-color:var(--wb-line-card);}",
      ".sheet .mini-box,.sheet .track,.sheet .safety-card,.sheet .target-detail,.sheet .target-flat,.sheet .gh-scenario,.sheet .gh-bg{border:1px solid var(--wb-line);}",
      ".sheet .gh-rule{border-top-color:var(--wb-line);}",
      ".sheet .gh-kw-given{background:var(--wb-subtle);color:var(--wb-secondary);border:1px solid var(--wb-line);}",
      ".sheet .gh-kw-when{background:var(--wb-accent-soft);color:var(--wb-accent-ink);border:1px solid var(--wb-accent-border);}",
      ".sheet .gh-kw-then{background:var(--wb-ok-soft);color:var(--wb-ok-ink);border:1px solid rgba(74,222,128,0.28);}",
      ".sheet .gh-source-chip{background:var(--wb-subtle);color:var(--wb-secondary);border:1px solid var(--wb-line);}",
      ".sheet .step-node{background:var(--wb-surface);border:1px solid var(--wb-line-card);}",
      ".sheet .swim-head{background:var(--wb-subtle);border-bottom-color:var(--wb-line-card);color:var(--wb-secondary);}",
      ".sheet .swim-head>div{border-right-color:var(--wb-line);}",
      ".sheet .swim-row{border-bottom-color:var(--wb-line);}",
      ".sheet .cell-step,.sheet .lane-stage{border-right-color:var(--wb-line);}",
      ".sheet .lane-guides>span::after{background:var(--wb-line);}",
      ".swim-row.dv-row-active{box-shadow:inset 0 0 0 2px var(--wb-accent);background:rgba(59,130,246,0.16);}",
      ".swim-row.dv-row-active.crash-row,.swim-row.dv-row-active.final-bad{box-shadow:inset 0 0 0 2px var(--wb-danger);background:var(--wb-danger-soft);}",
      ".swim-row.dv-row-active.final-ok{box-shadow:inset 0 0 0 2px var(--wb-ok);background:var(--wb-ok-soft);}",
      ".dv-fold-row{background:var(--wb-inset);border-bottom-color:var(--wb-line);}",
      ".sheet .action-bar{border:1px solid var(--wb-line);}",
      ".sheet .action-bar.call{border-color:var(--wb-contract-border);}",
      ".sheet .action-bar.msg{border-color:var(--wb-accent-border);}",
      ".sheet .action-bar.crash{background:rgba(18,19,22,0.74);border-color:rgba(248,113,113,0.36);color:var(--wb-danger-ink);}",
      ".sheet .action-from,.sheet .action-to{background:rgba(18,19,22,0.74);border:1px solid var(--wb-line);}",
      ".sheet .action-to.net{background:rgba(168,85,247,0.22);border-color:rgba(192,132,252,0.34);color:#d8b4fe;}",
      ".sheet .badge-neutral,.sheet .role-chip,.sheet .witness-pill{border:1px solid var(--wb-line);}",
      ".sheet .badge-danger{color:var(--wb-danger-ink);}",
      ".sheet .badge-warn{border:1px solid rgba(251,191,36,0.34);}",
      ".sheet .invariant-callout{border:1px solid var(--wb-contract-border);}",
      ".sheet .rule-callout,.sheet .crash-strip,.sheet .stale-banner{border:1px solid rgba(248,113,113,0.32);}",
      ".sheet .stale-banner{color:var(--wb-danger-ink);}",
      ".sheet .info-callout,.sheet .inflight-banner{border:1px solid var(--wb-accent-border);}",
      ".sheet .info-callout code{background:rgba(96,165,250,0.16);color:var(--wb-accent-ink);}",
      ".sheet .ok-callout,.sheet .safety-card.passed{border:1px solid rgba(74,222,128,0.28);}",
      ".sheet .safety-card.failed{border-color:rgba(248,113,113,0.32);}",
      ".sheet table.spec-table th{background:var(--wb-subtle);color:var(--wb-secondary);border-bottom-color:var(--wb-line-card);}",
      ".sheet table.spec-table td{border-bottom-color:var(--wb-line);color:var(--wb-ink);}",
      ".sheet details.formula{border-top-color:var(--wb-line);}",
      ".sheet details.formula>summary{background:var(--wb-subtle);color:var(--wb-secondary);border:1px solid var(--wb-line);}",
      ".sheet .formula-box,.sheet .target-detail .formula-box{background:var(--wb-canvas);color:var(--wb-secondary);border:1px solid var(--wb-line);}",
      "}",
      "@media (hover: hover) and (pointer: fine) and (prefers-color-scheme: dark){",
      ".dv-btn:hover:not(:disabled){background:rgba(255,255,255,0.12);}",
      ".dv-btn-primary:hover:not(:disabled){background:rgba(59,130,246,0.30);}",
      ".dv-btn-contract:hover:not(:disabled){background:rgba(249,115,22,0.30);}",
      ".dv-btn-danger:hover:not(:disabled){background:rgba(239,68,68,0.30);}",
      ".dv-btn-active:hover:not(:disabled){background:var(--wb-accent-ink);color:var(--wb-canvas);}",
      ".swim-row.dv-row-clickable:hover{background:rgba(96,165,250,0.08);}",
      ".dv-fold-btn:hover{background:var(--wb-subtle);color:var(--wb-ink);}",
      ".sheet details.formula>summary:hover{background:rgba(255,255,255,0.10);color:var(--wb-ink);}",
      ".sheet .drill-card:hover{border-color:var(--wb-line-strong);box-shadow:var(--wb-shadow-hud);}",
      "}",
      "@media (pointer: coarse){",
      ".dv-kbd-hint{display:none;}",
      ".sheet input:not([type=\"range\"]),.sheet textarea,.sheet select,.dv-step-select{font-size:16px;min-height:44px;}",
      ".dv-range{min-height:44px;height:44px;touch-action:pan-x;}",
      ".dv-tab,.dv-btn,.dv-fold-btn,.sheet details.formula>summary,.sheet .target-detail>summary,.sheet .role-chip.drill-link,.sheet .badge.drill-link,.sheet .witness-pill.drill-pill,.sheet .step-call.drill-link,.sheet .step-read.drill-link,.sheet .companion-note.drill-card{min-height:44px;}",
      "}",
      "@media (max-width: 768px){",
      ".dv-kbd-hint{display:none;}",
      ".sheet,#sheet-host .sheet{padding-top:16px;padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px));padding-bottom:calc(32px + var(--wb-bottom-obstruction,env(safe-area-inset-bottom,0px)));gap:16px;font-size:14.5px;line-height:1.6;overflow-x:clip;}",
      ".sheet .title{font-size:20px;line-height:1.3;gap:6px 8px;}",
      ".sheet .lead{font-size:14.5px;line-height:1.6;}",
      ".sheet .card{padding:16px;gap:14px;}",
      ".sheet .card-title{font-size:16px;line-height:1.35;}",
      ".sheet .card-desc{font-size:14px;line-height:1.55;}",
      ".sheet .op-name{font-size:15px;}",
      ".sheet .rule-list,.sheet .mini-box ul,.sheet .safety-desc,.sheet .invariant-callout,.sheet .rule-callout,.sheet .info-callout,.sheet .ok-callout{font-size:14.5px;line-height:1.6;}",
      ".sheet .meta-bar{gap:8px;font-size:13px;}",
      ".sheet .badge{font-size:12.5px;white-space:normal;max-width:100%;overflow-wrap:anywhere;}",
      ".sheet .code-id{font-size:12.5px;}",
      ".sheet .section-label{font-size:12.5px;}",
      ".sheet .two-col,.sheet .dv-type-grid,.sheet .safety-grid,.sheet .dv-diff-grid{grid-template-columns:1fr;}",
      ".sheet .dv-type-field{flex-wrap:wrap;font-size:13.5px;gap:4px 8px;}",
      ".sheet .op-row{grid-template-columns:1fr;gap:12px;}",
      ".dv-tabs{width:100%;overflow-x:auto;flex-wrap:nowrap;-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain;}",
      ".dv-tab{min-height:44px;padding:10px 14px;font-size:13.5px;white-space:nowrap;flex:1 0 auto;justify-content:center;}",
      ".dv-btn{min-height:44px;padding:10px 14px;font-size:14px;justify-content:center;}",
      ".dv-action-bar{flex-direction:column;align-items:stretch;gap:8px;}",
      ".dv-action-group{width:100%;}",
      ".dv-action-bar .dv-btn{flex:1 1 auto;}",
      ".dv-wiring-play-btn{width:100%;margin-left:0!important;margin-top:4px;}",
      ".sheet details.formula>summary{min-height:44px;padding:10px 14px;font-size:13.5px;width:100%;}",
      ".sheet .target-detail{width:100%;}",
      ".sheet .target-detail>summary{min-height:44px;padding:10px 14px;font-size:13.5px;flex-wrap:wrap;}",
      ".sheet .role-chip{min-height:40px;padding:8px 12px;font-size:13.5px;max-width:100%;}",
      ".sheet .role-chip.drill-link{min-height:44px;}",
      ".sheet .badge.drill-link{min-height:44px;padding:8px 12px;font-size:13px;}",
      ".sheet .witness-row{flex-direction:column;align-items:stretch;}",
      ".sheet .witness-pill,.sheet .target-flat{min-height:44px;padding:10px 14px;font-size:13.5px;width:100%;justify-content:space-between;flex-wrap:wrap;}",
      ".sheet .companion-note.drill-card{min-height:44px;padding:14px 16px;font-size:14px;}",
      ".sheet .track{padding:12px;}",
      ".sheet .step-chain{grid-template-columns:1fr;gap:10px;}",
      ".sheet .step-node{padding:12px 14px;gap:8px;min-width:0;max-width:100%;}",
      ".sheet .step-name{font-size:14.5px;line-height:1.45;overflow-wrap:anywhere;word-break:break-word;}",
      ".sheet .step-call.drill-link,.sheet .step-read.drill-link{min-height:44px;padding:8px 12px;font-size:13.5px;border-radius:8px;background:var(--wb-subtle);border:1px solid var(--wb-line);width:100%;align-items:center;justify-content:space-between;}",
      ".sheet .dv-examples-table,.sheet .dv-access-table{display:block;width:100%;}",
      ".sheet .dv-examples-table thead,.sheet .dv-access-table thead{display:none;}",
      ".sheet .dv-examples-table tbody,.sheet .dv-access-table tbody{display:flex;flex-direction:column;gap:10px;width:100%;}",
      ".sheet .dv-examples-table tbody tr,.sheet .dv-access-table tbody tr{display:flex;flex-direction:column;gap:8px;background:var(--wb-inset);border:1px solid var(--wb-line);border-radius:10px;padding:12px 14px;width:100%;}",
      ".sheet .dv-examples-table tbody td{display:flex;flex-direction:column;gap:3px;padding:8px 0 0;border-bottom:none;border-top:1px solid var(--wb-line);font-size:14px;line-height:1.55;min-width:0;overflow-wrap:anywhere;word-break:break-word;}",
      ".sheet .dv-examples-table tbody td:first-child{padding-top:0;border-top:none;}",
      ".sheet .dv-examples-table tbody td[data-label]::before{content:attr(data-label);font-size:12px;font-weight:600;color:var(--wb-muted);}",
      ".sheet .dv-examples-table tbody td.dv-case-when{font-size:14.5px;color:var(--wb-ink);}",
      ".sheet .dv-examples-table tbody td.dv-case-empty:not(:first-child){border-top:1px solid var(--wb-line);padding-top:8px;}",
      ".sheet .dv-access-table tbody td{padding:4px 0;border-bottom:none;font-size:14px;min-width:0;overflow-wrap:anywhere;}",
      ".sheet .dv-access-table tbody td.dv-access-op{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:0 0 8px;border-bottom:1px solid var(--wb-line);text-align:left;}",
      ".sheet .dv-access-table tbody td.dv-access-cell{display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:right!important;}",
      ".sheet .dv-access-table tbody td.dv-access-cell::before{content:attr(data-label);font-size:13px;font-weight:500;color:var(--wb-secondary);text-align:left;}",
      ".dv-scrubber{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:6px;padding:8px;top:6px;}",
      ".dv-scrubber-left,.dv-scrubber-right,.dv-scrubber-progress,.dv-scrubber-nav{display:contents;}",
      ".dv-step-counter{grid-column:1;grid-row:1;min-height:44px;padding:0 8px;font-size:12px;display:inline-flex;align-items:center;justify-content:center;white-space:nowrap;}",
      ".dv-range{display:none;}",
      ".dv-step-select{display:block;grid-column:2;grid-row:1;min-height:44px;height:44px;width:100%;font-size:16px;padding:0 8px;}",
      ".dv-scrubber-mode{grid-column:3;grid-row:1;min-height:44px;padding:0 10px;font-size:12.5px;white-space:nowrap;}",
      ".dv-scrubber-prev{grid-column:1;grid-row:2;min-height:44px;padding:0 10px;font-size:13.5px;white-space:nowrap;}",
      ".dv-scrubber-next{grid-column:2;grid-row:2;min-height:44px;padding:0 10px;font-size:13.5px;white-space:nowrap;}",
      ".dv-scrubber-play{grid-column:3;grid-row:2;min-height:44px;padding:0 10px;font-size:13.5px;white-space:nowrap;}",
      ".dv-play-full{display:none;}",
      ".dv-play-short{display:inline;}",
      ".dv-diff-panel{padding:12px 14px;}",
      ".dv-diff-title{font-size:14px;line-height:1.45;overflow-wrap:anywhere;word-break:break-word;}",
      ".dv-diff-item{font-size:13.5px;padding:10px 12px;}",
      ".dv-story-lanes{display:flex;flex-wrap:wrap;gap:8px;}",
      ".sheet .story-card{overflow-x:visible;background:transparent;border:none;box-shadow:none;display:flex;flex-direction:column;gap:10px;}",
      ".sheet .story-card .swim-head{display:none;}",
      ".sheet .story-card .swim-row{display:flex!important;flex-direction:column;grid-template-columns:none!important;background:var(--wb-surface);border:1px solid var(--wb-line-card,var(--wb-line));border-radius:12px;overflow:hidden;box-shadow:var(--wb-shadow-card);scroll-margin-top:136px;}",
      ".sheet .story-card .swim-row.final-ok{background:var(--wb-ok-soft);border-color:var(--wb-ok-border);}",
      ".sheet .story-card .swim-row.final-bad,.sheet .story-card .swim-row.crash-row{background:var(--wb-danger-soft);border-color:var(--wb-danger-border);}",
      ".sheet .story-card .swim-row.dv-row-active{box-shadow:inset 0 0 0 2px var(--wb-accent),var(--wb-shadow-card);border-color:var(--wb-accent);}",
      ".sheet .story-card .swim-row.dv-row-active.crash-row,.sheet .story-card .swim-row.dv-row-active.final-bad{box-shadow:inset 0 0 0 2px var(--wb-danger),var(--wb-shadow-card);border-color:var(--wb-danger);background:var(--wb-danger-soft);}",
      ".sheet .story-card .swim-row.dv-row-active.final-ok{box-shadow:inset 0 0 0 2px var(--wb-ok),var(--wb-shadow-card);border-color:var(--wb-ok);background:var(--wb-ok-soft);}",
      ".sheet .story-card .cell-step{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:10px 14px 8px;border-right:none;border-bottom:1px solid var(--wb-line);text-align:left;font-size:13px;background:color-mix(in srgb,var(--wb-subtle) 65%,transparent);}",
      ".dv-step-prefix,.dv-step-suffix{display:inline;}",
      ".dv-step-tag{display:inline-flex;}",
      ".sheet .story-card .lane-guides{display:none;}",
      ".sheet .story-card .lane-stage{grid-column:auto!important;border-right:none;padding:10px 14px;min-height:0;}",
      ".sheet .story-card .action-bar{margin-left:0!important;width:100%!important;padding:10px 12px;gap:6px 8px;font-size:14px;line-height:1.5;}",
      ".sheet .story-card .action-bar .drill-link{display:inline-flex;align-items:center;min-height:44px;margin:-8px 0;}",
      ".sheet .story-card .action-from,.sheet .story-card .action-to{white-space:normal;overflow-wrap:anywhere;font-size:12.5px;padding:3px 8px;}",
      ".sheet .story-card .action-text{flex:1 1 100%;font-size:14px;overflow-wrap:anywhere;word-break:break-word;}",
      ".sheet .story-card .action-sub{margin-left:0;width:100%;white-space:normal;overflow-wrap:anywhere;font-size:13px;padding-top:6px;border-top:1px dashed var(--wb-line);}",
      ".sheet .story-card .cell-state{border-top:1px solid var(--wb-line);padding:10px 14px 12px;gap:6px;font-size:13.5px;background:color-mix(in srgb,var(--wb-inset) 70%,transparent);}",
      ".sheet .story-card .state-kv{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 6px;overflow-wrap:anywhere;word-break:break-word;}",
      ".sheet .story-card .dv-fold-row{border:1px solid var(--wb-line);border-radius:10px;overflow:hidden;}",
      ".sheet .story-card .dv-fold-btn{min-height:44px;padding:10px 14px;font-size:13px;line-height:1.45;}",
      ".sheet .story-card .dv-fold-list{padding:6px 14px 12px 24px;}",
      "}",
      "@media (max-height: 540px){",
      ".sheet,#sheet-host .sheet{padding-left:max(16px,env(safe-area-inset-left,0px));padding-right:max(16px,env(safe-area-inset-right,0px));padding-bottom:calc(32px + var(--wb-bottom-obstruction,env(safe-area-inset-bottom,0px)));}",
      ".dv-scrubber{position:static;}",
      "}",
      "@media (prefers-reduced-motion: reduce){.dv-tab,.dv-btn,.swim-row.dv-row-clickable,.dv-fold-btn,.dv-fold-chev,.sheet details.formula>summary,.sheet .target-detail>summary,.sheet .drill-pill,.sheet .role-chip.drill-link,.sheet .badge.drill-link,.sheet .step-call.drill-link,.sheet .step-read.drill-link,.sheet .drill-card{transition:none;}.dv-tab:active,.dv-btn:active:not(:disabled),.dv-fold-btn:active,.sheet details.formula>summary:active,.sheet .target-detail>summary:active,.sheet .drill-pill:active,.sheet .role-chip.drill-link:active,.sheet .badge.drill-link:active,.sheet .step-call.drill-link:active,.sheet .step-read.drill-link:active,.sheet .drill-card:active{transform:none;}.dv-flash{animation:none;}}"
    ].join("\n");
    document.head.appendChild(style);
  }

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function safeId(v) {
    return String(v == null ? "" : v).replace(/[^A-Za-z0-9_-]/g, "-");
  }

  function patchAttr(mark) {
    if (mark === "removed") return ' data-patch="removed" data-patch-label="${jsSingle(t.patchRemoved)}"';
    if (mark === "added") return ' data-patch="added" data-patch-label="${jsSingle(t.patchAdded)}"';
    return "";
  }

  function pa(item) {
    return patchAttr(item ? item.patch : null);
  }

  function sm(model, unit) {
    return patchAttr(model && model.patchMarks ? model.patchMarks[unit] : null);
  }

  function unitBlock(attr, html) {
    return attr && html ? '<div class="patch-unit"' + attr + '>' + html + '</div>' : html;
  }

  function oldUnit(model, unit, render) {
    var prev = model && model.patchPrevious ? model.patchPrevious[unit] : undefined;
    return prev == null ? "" : unitBlock(patchAttr("removed"), render(prev));
  }

  function withPrevious(model, unit, current, render) {
    return oldUnit(model, unit, render) + (current == null ? "" : unitBlock(sm(model, unit), render(current)));
  }

  function sideOf(model, drop) {
    var out = {};
    Object.keys(model).forEach(function (k) {
      var v = model[k];
      out[k] = Array.isArray(v) ? v.filter(function (item) { return !(item && item.patch === drop); }) : v;
    });
    return out;
  }

  function oldHeader(model, lead, metaBar) {
    return oldUnit(model, "header", function (prev) {
      var old = sideOf(Object.assign({}, model, prev), "added");
      var leadHtml = lead(old);
      return '<div class="header"><h1 class="title">' + titleWithId(old.title, old.module) + '</h1>' +
        leadHtml + '<div class="meta-bar">' + metaBar(old) + '</div></div>';
    });
  }

  function splitCamelWbr(value) {
    return esc(value)
      .replace(/([a-z0-9])([A-Z])/g, "$1<wbr>$2")
      .replace(/_/g, "_<wbr>");
  }

  function titleWithId(title, id) {
    var t = String(title || "").trim();
    var i = String(id || "").trim();
    return t === i ? splitCamelWbr(t) : esc(t) + ' <span class="code-id">' + splitCamelWbr(i) + '</span>';
  }

  function icon(name, size) {
    var s = size || 13;
    var lib = window.__ssotIcons;
    if (lib && typeof lib[name] === "string") return lib[name];
    var map = {
      chevronRight: '<svg class="summary-chev" width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.75L10.25 8 6 12.25"/></svg>',
      arrowRight: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h10M9.25 4.25L13 8l-3.75 3.75"/></svg>',
      arrowLeft: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 8H3M6.75 4.25L3 8l3.75 3.75"/></svg>',
      openFull: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11L11.5 4.5M6.5 4.5h5v5"/></svg>',
      play: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4.5 3.25l8.25 4.75-8.25 4.75V3.25z"/></svg>',
      warn: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5l5.75 10.25H2.25L8 2.5zM8 6.5v3"/><circle cx="8" cy="11.2" r="0.6" fill="currentColor" stroke="none"/></svg>',
      cross: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>'
    };
    return map[name] || map.arrowRight;
  }

  function explainBadge(status, showFresh) {
    if (status === "stale") return '<span class="badge badge-warn">${jsSingle(t.explainStale)}</span>';
    if (status === "missing") return '<span class="badge badge-neutral">${jsSingle(t.explainMissing)}</span>';
    if (status === "fresh" && showFresh) return '<span class="badge badge-ok">${jsSingle(t.explainFresh)}</span>';
    return "";
  }

  function itemExplainBadge(status, parentMissing) {
    if (status === "stale") return explainBadge("stale", false);
    if (status === "missing") return parentMissing ? "" : explainBadge("missing", false);
    if (status === "fresh") return parentMissing ? explainBadge("fresh", true) : "";
    return "";
  }

  function formatVdmTypeName(raw, localModule) {
    if (raw == null) return "";
    return String(raw).replace(/([A-Za-z0-9_]+)\x60([A-Za-z0-9_]+)/g, function (_m, mod, name) {
      if (mod === localModule) return name;
      return mod + " · " + name;
    });
  }

  function formatRelLocation(loc) {
    if (!loc) return "";
    var s = String(loc).trim();
    if (!s) return "";
    var normalized = s.replace(/\\/g, "/");
    var designIdx = normalized.indexOf("/design/");
    if (designIdx >= 0) return normalized.slice(designIdx + 1);
    if (normalized.indexOf("/") === 0 || (normalized.length >= 3 && normalized.charAt(1) === ":" && normalized.charAt(2) === "/")) {
      var parts = normalized.split("/").filter(Boolean);
      return parts.slice(-2).join("/");
    }
    return normalized;
  }

  function resolveTraceFocusPos(rows, playableIndices, focusItem) {
    if (!focusItem || !Array.isArray(playableIndices) || playableIndices.length === 0) return null;
    var m = String(focusItem).match(/^step:(\d+)$/);
    if (!m) return null;
    var num = Number(m[1]);
    if (isNaN(num)) return null;
    for (var i = 0; i < playableIndices.length; i++) {
      var r = rows[playableIndices[i]];
      if (r && r.stepNumber === num) return i;
    }
    return Math.max(0, Math.min(playableIndices.length - 1, num));
  }

  function collectContractPOs(contract) {
    var seen = new Set();
    var out = [];
    function addList(list) {
      if (!Array.isArray(list)) return;
      for (var i = 0; i < list.length; i++) {
        var po = list[i];
        var key = po.number + ":" + po.name + ":" + po.kind;
        if (!seen.has(key)) {
          seen.add(key);
          out.push(po);
        }
      }
    }
    addList(contract.obligations);
    if (contract.state) addList(contract.state.obligations);
    if (Array.isArray(contract.operations)) {
      for (var j = 0; j < contract.operations.length; j++) addList(contract.operations[j].obligations);
    }
    return out;
  }

  function poBadgeInfo(list) {
    var arr = list || [];
    var failed = arr.filter(function (o) { return o.status === "FAILED" || o.status === "EXPLODED"; });
    var exploded = arr.filter(function (o) { return o.status === "EXPLODED"; });
    var provable = arr.filter(function (o) { return o.status === "PROVABLE"; });
    var maybe = arr.filter(function (o) { return o.status === "MAYBE"; });
    if (failed.length > 0) {
      var text = exploded.length === failed.length ? "${jsDouble(t.poExploded)} (" + exploded.length + ")" : "${jsDouble(t.poFailed)} (" + failed.length + ")";
      return { text: text, cls: "badge-danger", failed: failed };
    }
    if (arr.length === 0) return { text: "${jsDouble(t.poDefined)}", cls: "badge-neutral", failed: [] };
    if (provable.length === arr.length) return { text: "${jsDouble(t.poAllProven)} (" + provable.length + ")", cls: "badge-ok", failed: [] };
    return { text: "${jsDouble(t.poSampled)} (" + (provable.length + maybe.length) + "/" + arr.length + ")", cls: "badge-ok", failed: [] };
  }

  function formatCounterexample(ce) {
    if (!ce || typeof ce !== "object") return "";
    var keys = Object.keys(ce);
    if (keys.length === 0) return "";
    return keys.map(function (k) { return k + " = " + ce[k]; }).join("${jsDouble(t.comma)}");
  }

  function renderPOFailures(failedList) {
    if (!failedList || failedList.length === 0) return "";
    return '<div class="rule-callout" style="display:flex;flex-direction:column;gap:10px">' +
      '<div style="display:flex;align-items:center;gap:6px"><strong>' + icon("warn", 14) + ' ${jsSingle(t.poFailuresPre)}' + failedList.length + '${jsSingle(t.poFailuresPost)}</strong></div>' +
      failedList.map(function (po) {
        var ceText = formatCounterexample(po.counterexample);
        return '<div class="dv-po-item">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">' +
            '<strong>#' + esc(po.number) + " " + esc(po.kind) + " · " + esc(po.name) + '</strong>' +
            (po.location ? '<span class="code-id">' + esc(formatRelLocation(po.location)) + '</span>' : "") +
          '</div>' +
          (po.message ? '<div style="font-size:12.5px;color:var(--wb-secondary)">' + esc(po.message) + '</div>' : "") +
          (ceText ? '<div class="dv-po-kv">${jsSingle(t.poCounterexample)}' + esc(ceText) + '</div>' : "") +
        '</div>';
      }).join("") +
    '</div>';
  }

  function samplePill(label, sample) {
    if (!sample) return "";
    return '<span class="badge badge-neutral">' + esc(label) + '${jsSingle(t.sampleAccepted)}' + sample.trueCount + '${jsSingle(t.sampleRejected)}' + sample.falseCount + '</span>';
  }

  function gherkinKindBadge(kind) {
    var map = {
      behavior: { label: "${jsDouble(t.kindBehavior)}", cls: "badge-ok" },
      refusal: { label: "${jsDouble(t.kindRefusal)}", cls: "badge-warn" },
      forbidden: { label: "${jsDouble(t.kindForbidden)}", cls: "badge-danger" },
      invariant: { label: "${jsDouble(t.kindInvariant)}", cls: "badge-contract" },
      law: { label: "${jsDouble(t.kindLaw)}", cls: "badge-theory" },
      witness: { label: "${jsDouble(t.kindWitness)}", cls: "badge-behavior" },
      violation: { label: "${jsDouble(t.kindViolation)}", cls: "badge-danger" }
    };
    var info = map[kind] || { label: kind || "${jsDouble(t.kindScenario)}", cls: "badge-neutral" };
    return '<span class="badge ' + info.cls + '">' + esc(info.label) + '</span>';
  }

  function renderGherkinStepList(steps) {
    return '<ul class="gh-steps">' + (steps || []).map(function (st) {
      var kw = String(st.keyword || "And");
      return '<li class="gh-step"><span class="gh-kw gh-kw-' + esc(kw.toLowerCase()) + '">' + esc(kw) + '</span><span class="gh-step-text">' + esc(st.text || "") + '</span></li>';
    }).join("") + '</ul>';
  }

  function renderGherkinScenarioCard(sc) {
    var staleBadge = Array.isArray(sc.staleKeys) && sc.staleKeys.length > 0
      ? '<span class="badge badge-warn">${jsSingle(t.ghStaleItem)}</span>'
      : "";
    var traceBtn = sc.traceDiagramId && ctx.byId.has(sc.traceDiagramId)
      ? '<button type="button" class="dv-btn dv-btn-primary" data-open="' + esc(sc.traceDiagramId) + '"><span>${jsSingle(t.openSwimlane)}</span>' + icon("arrowRight", 12) + '</button>'
      : "";
    var srcChips = Array.isArray(sc.sourceKeys) && sc.sourceKeys.length > 0
      ? '<div class="tag-row">' + sc.sourceKeys.map(function (k) {
          return '<span class="gh-source-chip">' + esc(k) + '</span>';
        }).join("") + '</div>'
      : "";
    return '<div class="gh-scenario" id="node-gh-' + safeId(sc.id || sc.title) + '">' +
      '<div class="gh-sc-head">' +
        '<div class="gh-sc-title">' + gherkinKindBadge(sc.kind) + '<span>' + esc(sc.title) + '</span>' + staleBadge + '</div>' +
        traceBtn +
      '</div>' +
      renderGherkinStepList(sc.steps) +
      srcChips +
    '</div>';
  }

  function gherkinScenarioCount(gherkin) {
    if (!gherkin || !Array.isArray(gherkin.rules)) return 0;
    return gherkin.rules.reduce(function (sum, r) {
      return sum + (Array.isArray(r.scenarios) ? r.scenarios.length : 0);
    }, 0);
  }

  function renderGherkinCard(gherkin, opts) {
    if (!gherkin || !Array.isArray(gherkin.rules) || gherkin.rules.length === 0) {
      return '<section class="card"><p class="muted">${jsSingle(t.ghEmpty)}</p></section>';
    }
    var options = opts || {};
    var totalScenarios = gherkinScenarioCount(gherkin);
    var statusBadge = gherkin.source === "authored"
      ? (gherkin.status === "stale"
          ? '<span class="badge badge-warn">${jsSingle(t.ghAuthoredStale)}</span>'
          : '<span class="badge badge-ok">${jsSingle(t.ghAuthoredFresh)}</span>')
      : '<span class="badge badge-neutral">${jsSingle(t.ghDerived)}</span>';

    var bgHtml = Array.isArray(gherkin.background) && gherkin.background.length > 0
      ? '<div class="gh-bg"><div class="section-label" style="margin:0">${jsSingle(t.ghBackground)}</div>' + renderGherkinStepList(gherkin.background) + '</div>'
      : "";

    var rulesHtml = gherkin.rules.map(function (r) {
      var ruleStale = Array.isArray(r.staleKeys) && r.staleKeys.length > 0
        ? '<span class="badge badge-warn">${jsSingle(t.ghRuleStale)}</span>'
        : "";
      var srcChips = Array.isArray(r.sourceKeys) && r.sourceKeys.length > 0
        ? '<div class="tag-row">' + r.sourceKeys.map(function (k) { return '<span class="gh-source-chip">' + esc(k) + '</span>'; }).join("") + '</div>'
        : "";
      var scenariosHtml = (r.scenarios || []).map(renderGherkinScenarioCard).join("");
      return '<div class="gh-rule" id="node-gh-rule-' + safeId(r.id || r.title) + '">' +
        '<div class="gh-rule-head">' +
          '<h3 class="gh-rule-title"><span class="gh-rule-label">Rule</span><span>' + esc(r.title) + '</span>' + ruleStale + '</h3>' +
          srcChips +
        '</div>' +
        (r.description ? '<p class="gh-rule-desc">' + esc(r.description) + '</p>' : "") +
        '<div class="gh-scenarios">' + scenariosHtml + '</div>' +
      '</div>';
    }).join("");

    var actionsHtml = '<div class="tag-row">' +
      statusBadge +
      '<button type="button" class="dv-btn" data-copy-gherkin="1">${jsSingle(t.ghCopy)}</button>' +
      (options.openTabAttr ? '<button type="button" class="dv-btn dv-btn-primary" ' + options.openTabAttr + '><span>${jsSingle(t.ghOpenTab)}</span>' + icon("arrowRight", 12) + '</button>' : "") +
    '</div>';

    var rawDetails = '<details class="formula"' + (options.expandRaw ? " open" : "") + '>' +
      '<summary>' + icon("chevronRight", 12) + '<span>${jsSingle(t.ghRawSummary)}</span></summary>' +
      '<div class="formula-box" data-gherkin-source="1">' + esc((gherkin.text || "").trim()) + '</div>' +
    '</details>';

    return '<section class="card" id="node-gherkin" data-node="gherkin">' +
      '<div class="card-head">' +
        '<div>' +
          '<h2 class="card-title">${jsSingle(t.ghTitle)} <span class="badge badge-neutral">${jsSingle(t.ghRulesPre)}' + gherkin.rules.length + '${jsSingle(t.ghRulesPost)}' + totalScenarios + '${jsSingle(t.ghScenariosPost)}</span></h2>' +
          (gherkin.narrative ? '<p class="card-desc">' + esc(gherkin.narrative) + '</p>' : "") +
        '</div>' +
        actionsHtml +
      '</div>' +
      bgHtml +
      rulesHtml +
      rawDetails +
    '</section>';
  }

  function renderContractRulesBody(contract) {
    var allPOs = collectContractPOs(contract);
    var poInfo = poBadgeInfo(allPOs);
    var parentMissing = contract.explainStatus === "missing";
    var failureSection = poInfo.failed.length > 0
      ? '<section class="card">' + renderPOFailures(poInfo.failed) + '</section>'
      : "";

    function buildState(st) {
      var stPO = poBadgeInfo(st.obligations);
      var fieldBoxes = (st.fields || []).map(function (f) {
        var same = f.title.trim() === f.name.trim();
        return '<div class="mini-box">' +
          '<h3><span>' + esc(f.title) + (same ? "" : ' <span class="code-id">' + esc(f.name) + '</span>') + '</span>' +
            itemExplainBadge(f.explainStatus, parentMissing) +
          '</h3>' +
          '<div class="muted" style="font-size:13px">' + esc(f.plainType) + '</div>' +
          (f.description ? '<div class="muted" style="font-size:12.5px;margin-top:4px">' + esc(f.description) + '</div>' : "") +
        '</div>';
      }).join("");

      var invHtml = "";
      if (st.invDescription || (Array.isArray(st.invPlain) && st.invPlain.length > 0)) {
        var invTitleText = st.invTitle || "${jsDouble(t.invTitleDefault)}";
        var invHead = '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">' +
          '<strong>' + esc(invTitleText) + '${jsSingle(t.colon)}</strong>' +
          '<div class="tag-row">' +
            itemExplainBadge(st.invExplainStatus, parentMissing) +
            samplePill("${jsDouble(t.sample)}", st.invSample) +
          '</div>' +
        '</div>';
        if (st.invDescription) {
          var clausesFold = Array.isArray(st.invPlain) && st.invPlain.length > 0
            ? '<details class="formula" style="border-top:none;padding-top:4px;margin-top:2px">' +
                '<summary>' + icon("chevronRight", 12) + '<span>${jsSingle(t.invClausesPre)}' + st.invPlain.length + '${jsSingle(t.invClausesPost)}</span></summary>' +
                '<ul>' + st.invPlain.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join("") + '</ul>' +
              '</details>'
            : "";
          invHtml = '<div class="invariant-callout">' + invHead + '<div>' + esc(st.invDescription) + '</div>' + clausesFold + '</div>';
        } else {
          invHtml = '<div class="invariant-callout">' + invHead +
            (st.invPlain.length > 1
              ? '<ul>' + st.invPlain.map(function (c) { return '<li>' + esc(c) + '</li>'; }).join("") + '</ul>'
              : '<div>' + esc(st.invPlain[0]) + '${jsSingle(t.period)}</div>') +
          '</div>';
        }
      }

      return '<section class="card" id="node-state-' + safeId(st.name) + '" data-node="state:' + esc(st.name) + '">' +
        '<div class="card-head">' +
          '<div>' +
            '<h2 class="card-title">${jsSingle(t.stateTitle)} <span class="code-id">' + esc(st.name) + '</span></h2>' +
            (st.description ? '<p class="card-desc">' + esc(st.description) + '</p>' : "") +
          '</div>' +
          '<div class="tag-row">' + itemExplainBadge(st.explainStatus, parentMissing) + '<span class="badge ' + stPO.cls + '">' + esc(stPO.text) + '</span></div>' +
        '</div>' +
        '<div class="two-col">' + fieldBoxes + '</div>' +
        invHtml +
      '</section>';
    }
    var stateSection = withPrevious(contract, "state", contract.state, buildState);

    var hasAuthoredGherkin = Boolean(contract.gherkin && contract.gherkin.source === "authored");
    var ops = contract.operations || [];
    var allFns = ops.length > 0 && ops.every(function (p) { return p.kind === "function"; });
    var opRows = ops.map(function (op) {
      var opPO = poBadgeInfo(op.obligations);
      var readTags = (op.reads || []).map(function (r) { return '<span class="badge badge-neutral">${jsSingle(t.readTag)}' + esc(r.title) + '</span>'; }).join("");
      var writeTags = (op.writes || []).map(function (w) { return '<span class="badge badge-contract">${jsSingle(t.writeTag)}' + esc(w.title) + '</span>'; }).join("");
      var bullets = [];
      var detailBullets = [];
      if (op.description) bullets.push('<li><strong>${jsSingle(t.opDescription)}</strong>' + esc(op.description) + '</li>');
      if (op.prePlain && op.prePlain.length > 0) {
        var preLine = '<li><strong>${jsSingle(t.prePrefix)}</strong>' + esc(op.prePlain.join("${jsDouble(t.semicolon)}")) + '${jsSingle(t.period)}' + (op.preSample ? " " + samplePill("${jsDouble(t.sample)}", op.preSample) : "") + '</li>';
        if (hasAuthoredGherkin && op.description) detailBullets.push(preLine);
        else bullets.push(preLine);
      } else if (!hasAuthoredGherkin || !op.description) {
        bullets.push('<li><strong>${jsSingle(t.prePrefix)}</strong>${jsSingle(t.preUnrestricted)}</li>');
      }
      if (op.postPlain && op.postPlain.length > 0) {
        var postLine = '<li><strong>${jsSingle(t.postPrefix)}</strong>' + esc(op.postPlain.join("${jsDouble(t.semicolon)}")) + '${jsSingle(t.period)}' + (op.postSample ? " " + samplePill("${jsDouble(t.sample)}", op.postSample) : "") + '</li>';
        if (hasAuthoredGherkin && op.description) detailBullets.push(postLine);
        else bullets.push(postLine);
      } else if (!hasAuthoredGherkin || !op.description) {
        bullets.push('<li><strong>${jsSingle(t.postPrefix)}</strong>${jsSingle(t.postUnrestricted)}</li>');
      }
      var foldedClauses = detailBullets.length > 0
        ? '<details class="formula" style="border-top:none;padding-top:2px;margin-top:0"><summary>' + icon("chevronRight", 12) + '<span>${jsSingle(t.clausesFold)}</span></summary><ul class="rule-list" style="margin-top:8px">' + detailBullets.join("") + '</ul></details>'
        : "";
      return '<div class="op-row" id="node-' + safeId(op.name) + '" data-node="' + esc(op.name) + '"' + pa(op) + '>' +
        '<div class="op-meta">' +
          '<div class="op-name">' + titleWithId(op.title, op.name) + '</div>' +
          '<div class="code-id">' + esc(op.signaturePlain) + '</div>' +
          '<div class="tag-row">' +
            readTags + writeTags +
            (opPO.failed.length > 0 ? '<span class="badge badge-danger">' + esc(opPO.text) + '</span>' : "") +
            itemExplainBadge(op.explainStatus, parentMissing) +
          '</div>' +
        '</div>' +
        '<div style="display:flex;flex-direction:column;gap:8px">' +
          '<ul class="rule-list">' + bullets.join("") + '</ul>' +
          foldedClauses +
          renderPOFailures(opPO.failed) +
        '</div>' +
      '</div>';
    }).join("");

    var gherkinLead = withPrevious(contract, "gherkin", contract.gherkin, function (g) {
      return g.source === "authored" ? renderGherkinCard(g, { openTabAttr: 'data-deep-tab="gherkin"' }) : "";
    });

    var companion = ctx.byId.has("examples:" + contract.module)
      ? '<div class="companion-note drill-card" role="button" tabindex="0" data-open="examples:' + esc(contract.module) + '">' +
          '<span>${jsSingle(t.companionText)}</span>' +
          '<span class="drill-cue contract">${jsSingle(t.companionCue)}' + icon("arrowRight", 13) + '</span>' +
        '</div>'
      : "";

    return failureSection +
      gherkinLead +
      stateSection +
      '<section class="card">' +
        '<h2 class="card-title">${t.opsHeading("ops.length", "allFns")}</h2>' +
        (opRows || '<p class="muted">${jsSingle(t.opsEmpty)}</p>') +
        withPrevious(contract, "raw", contract.rawSummary || "", function (raw) {
          return '<details class="formula">' +
            '<summary>' + icon("chevronRight", 12) + '<span>${jsSingle(t.rawSummary)}</span></summary>' +
            '<div class="formula-box">' + esc(raw) + '</div>' +
          '</details>';
        }) +
      '</section>' +
      companion;
  }

  function renderContractExamplesBody(contract) {
    var isTheory = contract.kind === "theory";
    var ops = (contract.operations || []).filter(function (o) { return !(isTheory && o.isLaw); });
    var parentMissing = contract.explainStatus === "missing";
    var portCards = ops.map(function (op) {
      var readTags = (op.reads || []).map(function (r) { return '<span class="badge badge-neutral">${jsSingle(t.readTag)}' + esc(r.title) + '</span>'; }).join("");
      var writeTags = (op.writes || []).map(function (w) { return '<span class="badge badge-contract">${jsSingle(t.writeTag)}' + esc(w.title) + '</span>'; }).join("");
      var ex = op.examples;
      if (ex && ex.skipped) {
        return '<section class="card" id="node-port-' + safeId(op.name) + '" data-node="port:' + esc(op.name) + '"' + pa(op) + '>' +
          '<div class="card-head">' +
            '<div><h2 class="card-title">' + titleWithId(op.title, op.name) + '</h2>' +
            (op.description ? '<p class="card-desc">' + esc(op.description) + '</p>' : "") + '</div>' +
            '<div class="tag-row">' + itemExplainBadge(op.explainStatus, parentMissing) + '</div>' +
          '</div>' +
          '<p class="muted">${jsSingle(t.exNotGenerated)}' + esc(ex.skipped) + '</p>' +
        '</section>';
      }
      if (!ex) {
        return '<section class="card" id="node-port-' + safeId(op.name) + '" data-node="port:' + esc(op.name) + '"' + pa(op) + '>' +
          '<div class="card-head">' +
            '<div><h2 class="card-title">' + titleWithId(op.title, op.name) + '</h2>' +
            (op.description ? '<p class="card-desc">' + esc(op.description) + '</p>' : "") + '</div>' +
            '<div class="tag-row">' + readTags + writeTags + itemExplainBadge(op.explainStatus, parentMissing) + '</div>' +
          '</div>' +
          '<p class="muted">${jsSingle(t.exNoneYet)}</p>' +
        '</section>';
      }

      var cols = ex.columns || [];
      var cases = ex.allowedCases || [];
      var hasResult = cases.some(function (c) {
        return (c.outcomes || []).some(function (o) { return o.resultPlain !== null; });
      });

      var colHeaders = cols.map(function (c) { return '<th>' + esc(c.title) + '</th>'; }).join("");
      var caseRows = cases.map(function (c) {
        var outcomes = c.outcomes || [];
        var noteHtml = c.note ? '<div class="case-or">' + esc(c.note) + '</div>' : "";
        if (outcomes.length === 0) {
          return '<tr><td data-label="${jsSingle(t.colWhen)}" class="dv-case-when"><strong>' + esc(c.whenPlain) + '</strong></td><td data-label="${jsSingle(t.colCall)}" class="dv-case-call">' + esc(c.callPlain) + '</td><td colspan="' + (cols.length + (hasResult ? 1 : 0)) + '" class="muted dv-case-empty">${jsSingle(t.exNoAllowed)}</td></tr>';
        }
        var fieldCols = cols.map(function (col) {
          var lines = outcomes.map(function (o, oi) {
            var d = (o.diffs || []).find(function (x) { return x.field === col.id || x.field === col.title; });
            var cellHtml = "—";
            if (d) {
              if (!d.changed || d.after === null) {
                cellHtml = esc(d.before) + (d.after !== null ? '<span class="muted">${jsSingle(t.unchangedMark)}</span>' : "");
              } else {
                cellHtml = '<span class="diff-cell"><span class="diff-before">' + esc(d.before) + '</span>' + icon("arrowRight", 12) + '<span class="changed">' + esc(d.after) + '</span></span>';
              }
            }
            var prefix = outcomes.length > 1 ? '<span class="muted">${jsSingle(t.optionPre)}' + (oi + 1) + '${jsSingle(t.optionPost)}</span>' : "";
            return '<div>' + prefix + cellHtml + '</div>';
          }).join("");
          return '<td data-label="' + esc(col.title) + '">' + lines + '</td>';
        }).join("");

        var resCol = hasResult
          ? '<td data-label="${jsSingle(t.colResult)}" class="dv-case-result">' + outcomes.map(function (o, oi) {
              var prefix = outcomes.length > 1 ? '<span class="muted">${jsSingle(t.optionPre)}' + (oi + 1) + '${jsSingle(t.optionPost)}</span>' : "";
              return '<div>' + prefix + '<strong>' + esc(o.resultPlain === null ? "—" : o.resultPlain) + '</strong></div>';
            }).join("") + noteHtml + '</td>'
          : "";

        return '<tr><td data-label="${jsSingle(t.colWhen)}" class="dv-case-when"><strong>' + esc(c.whenPlain) + '</strong>' + (!hasResult ? noteHtml : "") + '</td><td data-label="${jsSingle(t.colCall)}" class="dv-case-call">' + esc(c.callPlain) + '</td>' + fieldCols + resCol + '</tr>';
      }).join("");

      var refusalItems = (ex.refusals || []).map(function (r) {
        return '<li><strong>' + esc(r.plainClause) + '</strong><br><span class="muted">' + esc(r.counterexample || "${jsDouble(t.exAlwaysHolds)}") + '</span></li>';
      }).join("");

      var wrongItems = (ex.wrongs || []).map(function (w) {
        return '<li><strong>' + esc(w.plainClause) + '</strong><br><span class="muted">' + esc(w.counterexample || "${jsDouble(t.exNoWrong)}") + '</span></li>';
      }).join("");

      var rawLines = [];
      if (op.preRaw) rawLines.push("pre " + op.preRaw);
      if (op.postRaw) rawLines.push("post " + op.postRaw);
      for (var ri = 0; ri < (ex.refusals || []).length; ri++) rawLines.push("pre #" + (ri + 1) + ": " + ex.refusals[ri].rawClause);
      for (var wi = 0; wi < (ex.wrongs || []).length; wi++) rawLines.push("post #" + (wi + 1) + ": " + ex.wrongs[wi].rawClause);

      return '<section class="card" id="node-port-' + safeId(op.name) + '" data-node="port:' + esc(op.name) + '"' + pa(op) + '>' +
        '<div class="card-head">' +
          '<div><h2 class="card-title">' + titleWithId(op.title, op.name) + '</h2>' +
          (op.description ? '<p class="card-desc">' + esc(op.description) + '</p>' : "") + '</div>' +
          '<div class="tag-row">' + readTags + writeTags + itemExplainBadge(op.explainStatus, parentMissing) + '</div>' +
        '</div>' +
        '<div>' +
          '<p class="section-label">' + (isTheory ? "${jsDouble(t.exAllowedTheory)}" : "${jsDouble(t.exAllowedContract)}") + '</p>' +
          '<div class="table-wrap"><table class="spec-table dv-examples-table">' +
            '<thead><tr><th style="width:24%">${jsSingle(t.colWhen)}</th><th style="width:20%">${jsSingle(t.colCall)}</th>' + colHeaders + (hasResult ? '<th style="width:18%">${jsSingle(t.colResult)}</th>' : "") + '</tr></thead>' +
            '<tbody>' + (caseRows || '<tr><td colspan="' + (2 + cols.length + (hasResult ? 1 : 0)) + '" class="muted dv-case-empty">${jsSingle(t.exNoCases)}</td></tr>') + '</tbody>' +
          '</table></div>' +
          (ex.coverage && ex.coverage.incomplete ? '<p class="muted" style="font-size:13px">' + esc(ex.coverage.incomplete) + '${jsSingle(t.period)}</p>' : "") +
        '</div>' +
        '<div class="two-col">' +
          '<div class="mini-box"><h3>${jsSingle(t.exRefusalTitle)}</h3>' +
            (refusalItems
              ? '<ul>' + refusalItems + '</ul>' + (ex.coverage && ex.coverage.errored ? '<div class="muted" style="font-size:13px">' + esc(ex.coverage.errored) + '${jsSingle(t.period)}</div>' : "")
              : '<div class="muted" style="font-size:13px">' + esc(ex.coverage ? ex.coverage.unrestricted : "${jsDouble(t.exUnrestricted)}") + '</div>') +
          '</div>' +
          '<div class="mini-box"><h3>${jsSingle(t.exWrongTitle)}</h3>' +
            (wrongItems ? '<ul>' + wrongItems + '</ul>' : '<div class="muted" style="font-size:13px">' + (ex.mode === "explicit" ? "${jsDouble(t.exExplicit)}" : "${jsDouble(t.exNoPost)}") + '</div>') +
          '</div>' +
        '</div>' +
        (rawLines.length > 0
          ? '<details class="formula"><summary>' + icon("chevronRight", 12) + '<span>${jsSingle(t.exRawSummary)}</span></summary><div class="formula-box">' + esc(rawLines.join("\n")) + '</div></details>'
          : "") +
      '</section>';
    }).join("");

    var stateCard = withPrevious(contract, "state", contract.state, function (state) {
      if (!Array.isArray(state.invCounterexamples) || state.invCounterexamples.length === 0) return "";
      var invItems = state.invCounterexamples.map(function (c) {
        return '<li><strong>' + esc(c.plainClause) + '</strong><br><span class="muted">' + esc(c.counterexample || "${jsDouble(t.exNoInvViolation)}") + '</span></li>';
      }).join("");
      return '<section class="card" id="node-state" data-node="state">' +
        '<h2 class="card-title">${jsSingle(t.invCounterTitle)}</h2>' +
        (state.description ? '<p class="card-desc">' + esc(state.description) + '</p>' : "") +
        '<div class="mini-box"><ul>' + invItems + '</ul></div>' +
        (state.invRaw
          ? '<details class="formula"><summary>' + icon("chevronRight", 12) + '<span>${jsSingle(t.invRawSummary)}</span></summary><div class="formula-box">' + esc(state.invRaw) + '</div></details>'
          : "") +
      '</section>';
    });

    return (portCards || (isTheory ? '<section class="card"><p class="muted">${jsSingle(t.theoryNoFns)}</p></section>' : "")) + stateCard;
  }

  function renderContractTypesAndAccessBody(contract) {
    var types = contract.types;
    var nodes = types && Array.isArray(types.nodes) ? types.nodes : [];
    var edges = types && Array.isArray(types.edges) ? types.edges : [];
    var edgesBySource = new Map();
    for (var i = 0; i < edges.length; i++) {
      var e = edges[i];
      if (!edgesBySource.has(e.source)) edgesBySource.set(e.source, []);
      edgesBySource.get(e.source).push(e);
    }

    var typeCards = nodes.map(function (n) {
      var isForeign = n.module !== contract.module;
      var originBadge = isForeign
        ? (ctx.byId.has("theory:" + n.module)
            ? '<span class="badge badge-theory drill-link" role="button" tabindex="0" data-open="theory:' + esc(n.module) + '">${jsSingle(t.importedFrom)}' + esc(n.module) + ' ' + icon("openFull", 12) + '</span>'
            : ctx.byId.has("contract:" + n.module)
              ? '<span class="badge badge-contract drill-link" role="button" tabindex="0" data-open="contract:' + esc(n.module) + '">${jsSingle(t.importedFrom)}' + esc(n.module) + ' ' + icon("openFull", 12) + '</span>'
              : '<span class="badge badge-neutral">${jsSingle(t.importedFrom)}' + esc(n.module) + '</span>')
        : '<span class="badge ' + (n.category === "state" ? "badge-contract" : "badge-neutral") + '">' + (n.category === "state" ? "${jsDouble(t.typeState)}" : "${jsDouble(t.typeType)}") + '</span>';

      var shapeHtml = "";
      if (n.shape.kind === "record") {
        shapeHtml = '<div class="dv-type-fields">' + n.shape.fields.map(function (f) {
          return '<div class="dv-type-field"><strong>' + esc(f.name) + '</strong><span class="code-id">' + esc(formatVdmTypeName(f.type, contract.module)) + '</span></div>';
        }).join("") + '</div>';
      } else if (n.shape.kind === "union") {
        shapeHtml = '<div class="tag-row" style="margin-top:6px">' + n.shape.alternatives.map(function (a) {
          return '<span class="badge badge-neutral"><span class="code-id" style="color:inherit">' + esc(formatVdmTypeName(a, contract.module)) + '</span></span>';
        }).join("") + '</div>';
      } else if (n.shape.kind === "quote") {
        shapeHtml = '<div style="margin-top:6px"><span class="badge badge-contract">' + esc(n.shape.value) + '</span></div>';
      } else {
        shapeHtml = '<div class="code-id" style="margin-top:6px">' + esc(formatVdmTypeName(n.shape.type, contract.module)) + '</div>';
      }

      var invHtml = n.inv
        ? '<div class="invariant-callout" style="margin-top:8px;padding:8px 10px;font-size:12px"><strong>${jsSingle(t.invariantLabel)}</strong><span class="code-id" style="color:inherit">' + esc(formatVdmTypeName(n.inv.text, contract.module)) + '</span>' +
            (n.inv.sample ? ' <span>${jsSingle(t.typeSamplePre)}' + n.inv.sample.trueCount + '${jsSingle(t.sampleRejected)}' + n.inv.sample.falseCount + '${jsSingle(t.parenClose)}</span>' : "") +
          '</div>'
        : "";

      var refs = edgesBySource.get(n.id) || [];
      var refsHtml = refs.length > 0
        ? '<div class="muted" style="font-size:12px;margin-top:8px">${jsSingle(t.refTypes)}' + refs.map(function (r) {
            return esc(formatVdmTypeName(r.target, contract.module)) + (r.fields.length > 0 ? "${jsDouble(t.parenOpen)}" + esc(r.fields.join("${jsDouble(t.enumComma)}")) + "${jsDouble(t.parenClose)}" : "");
          }).join("${jsDouble(t.semicolon)}") + '</div>'
        : "";

      return '<div class="mini-box" id="node-type-' + safeId(n.name) + '" data-node="type:' + esc(n.name) + '"' + pa(n) + '>' +
        '<h3><span>' + esc(formatVdmTypeName(n.name, contract.module)) + '</span>' + originBadge + '</h3>' +
        shapeHtml + invHtml + refsHtml +
      '</div>';
    }).join("");

    var typesCard = '<section class="card">' +
      '<div class="card-head">' +
        '<div><h2 class="card-title">${jsSingle(t.typesTitlePre)}' + nodes.length + '${jsSingle(t.parenClose)}</h2>' +
        '<p class="card-desc">${jsSingle(t.typesDesc)}</p></div>' +
      '</div>' +
      (typeCards ? '<div class="dv-type-grid">' + typeCards + '</div>' : '<p class="muted">${jsSingle(t.typesEmpty)}</p>') +
    '</section>';

    function buildAccess(acc) {
      var fieldTitleByName = new Map();
      if (contract.state && Array.isArray(contract.state.fields)) {
        for (var fi = 0; fi < contract.state.fields.length; fi++) {
          fieldTitleByName.set(contract.state.fields[fi].name, contract.state.fields[fi].title);
        }
      }
      var opTitleByName = new Map();
      for (var oi = 0; oi < (contract.operations || []).length; oi++) {
        opTitleByName.set(contract.operations[oi].name, contract.operations[oi].title);
      }

      var headerCells = acc.fields.map(function (f) {
        return '<th style="text-align:center">' + esc(fieldTitleByName.get(f) || f) + '</th>';
      }).join("");

      var bodyRows = acc.rows.map(function (row) {
        var opTitle = opTitleByName.get(row.operation) || row.operation;
        var cells = row.cells.map(function (c, ci) {
          var fieldLabel = fieldTitleByName.get(acc.fields[ci]) || acc.fields[ci] || "";
          if (c === "wr") return '<td class="dv-access-cell" data-label="' + esc(fieldLabel) + '" style="text-align:center"><span class="dv-access-wr">${jsSingle(t.accessWrite)}</span></td>';
          if (c === "rd") return '<td class="dv-access-cell" data-label="' + esc(fieldLabel) + '" style="text-align:center"><span class="dv-access-rd">${jsSingle(t.accessRead)}</span></td>';
          return '<td class="dv-access-cell muted" data-label="' + esc(fieldLabel) + '" style="text-align:center">—</td>';
        }).join("");
        var hasWr = (row.cells || []).indexOf("wr") >= 0;
        var hasRd = (row.cells || []).indexOf("rd") >= 0;
        var accessSummary = hasWr && hasRd ? "${jsDouble(t.accessReadWrite)}" : hasWr ? "${jsDouble(t.accessWrite)}" : hasRd ? "${jsDouble(t.accessRead)}" : "${jsDouble(t.accessNone)}";
        var sourceLabel = row.source === "ext"
          ? "${jsDouble(t.accessFromExt)}" + accessSummary
          : row.source === "body"
            ? "${jsDouble(t.accessFromBody)}" + accessSummary
            : accessSummary;
        return '<tr>' +
          '<td class="dv-access-op"><strong>' + titleWithId(opTitle, row.operation) + '</strong> ' +
            '<span class="badge badge-neutral">' + (row.exported ? "${jsDouble(t.exported)}" : "${jsDouble(t.internal)}") + '</span> ' +
            '<span class="badge ' + (hasWr ? "badge-contract" : hasRd ? "badge-behavior" : "badge-neutral") + '">' + esc(sourceLabel) + '</span>' +
          '</td>' +
          cells +
        '</tr>';
      }).join("");

      return '<section class="card">' +
        '<div class="card-head">' +
          '<div><h2 class="card-title">${jsSingle(t.accessTitle)} <span class="code-id">' + esc(acc.state) + '</span></h2>' +
          '<p class="card-desc">${jsSingle(t.accessDesc)}</p></div>' +
        '</div>' +
        '<div class="table-wrap"><table class="spec-table dv-access-table">' +
          '<thead><tr><th>${jsSingle(t.accessOpCol)}</th>' + headerCells + '</tr></thead>' +
          '<tbody>' + (bodyRows || '<tr><td colspan="' + (acc.fields.length + 1) + '" class="muted dv-case-empty">${jsSingle(t.accessNoOps)}</td></tr>') + '</tbody>' +
        '</table></div>' +
      '</section>';
    }
    var accessCard = withPrevious(contract, "access", contract.access, buildAccess);

    return typesCard + accessCard;
  }

  function renderContractWorkspace(diagram, hostEl) {
    var mod = diagram.id.slice(diagram.id.indexOf(":") + 1);
    var contract = ctx.wb && ctx.wb.contracts ? ctx.wb.contracts[mod] : null;
    if (!contract) {
      hostEl.innerHTML = '<div class="sheet">' + (diagram.content && diagram.content.body ? diagram.content.body : "") + '</div>';
      return;
    }

    var hasExamplesRoute = ctx.byId.has("examples:" + mod);
    var isExamplesRoute = diagram.id.indexOf("examples:") === 0;
    var activeTab = contractSubTab;

    function lead(m) {
      return m.summary ? '<p class="lead">' + esc(m.summary) + '</p>' : "";
    }

    function metaBar(m) {
      var poInfo = poBadgeInfo(collectContractPOs(m));
      var compChip = m.homeViewId && ctx.byId.has(m.homeViewId)
        ? '<span class="badge badge-neutral drill-link" role="button" tabindex="0" data-open="' + esc(m.homeViewId) + '" data-open-node="' + esc(m.elementFqn) + '">${jsSingle(t.ownerComponent)}' + esc(m.elementTitle || m.elementFqn) + ' ' + icon("openFull", 12) + '</span>'
        : '<span class="badge badge-neutral">${jsSingle(t.ownerComponent)}' + esc(m.elementTitle || m.elementFqn) + '</span>';
      var depChips = (m.imports || []).length > 0
        ? '<span>·</span><span>${jsSingle(t.dependsOn)}</span>' + m.imports.map(function (imp) {
            var isTh = imp.kind === "theory" || ctx.byId.has("theory:" + imp.module);
            var dest = (isTh ? "theory:" : "contract:") + imp.module;
            var cls = isTh ? "badge-theory" : "badge-contract";
            return '<span class="badge ' + cls + ' drill-link" role="button" tabindex="0" data-open="' + esc(dest) + '">' + esc(imp.title) + ' ' + icon("openFull", 12) + '</span>';
          }).join("")
        : "";
      var importedByChips = (m.importedBy || []).length > 0
        ? '<span>·</span><span>${jsSingle(t.importedByLabel)}</span>' + m.importedBy.map(function (imp) {
            var isTh = imp.kind === "theory" || ctx.byId.has("theory:" + imp.module);
            var dest = (isTh ? "theory:" : "contract:") + imp.module;
            return '<span class="badge badge-neutral drill-link" role="button" tabindex="0" data-open="' + esc(dest) + '">' + esc(imp.title) + ' ' + icon("openFull", 12) + '</span>';
          }).join("")
        : "";
      return '<span class="badge badge-contract">${jsSingle(t.contractBadge)}</span>' +
        '<span class="badge ' + poInfo.cls + '">' + esc(poInfo.text) + '</span>' +
        explainBadge(m.explainStatus, true) +
        compChip + depChips + importedByChips;
    }

    var rulesTabAttrs = isExamplesRoute
      ? 'data-open="contract:' + esc(mod) + '"'
      : 'data-deep-tab="rules"';
    var examplesTabAttrs = (!isExamplesRoute && hasExamplesRoute)
      ? 'data-open="examples:' + esc(mod) + '"'
      : 'data-deep-tab="examples"';
    var typeNodeCount = contract.types && Array.isArray(contract.types.nodes) ? contract.types.nodes.length : 0;
    var ghCount = gherkinScenarioCount(contract.gherkin);

    var tabsHtml = '<div class="dv-tabs" role="tablist" aria-label="${jsSingle(t.tabsAria)}">' +
      '<button type="button" class="dv-tab' + (activeTab === "rules" ? " active" : "") + '" role="tab" aria-selected="' + (activeTab === "rules" ? "true" : "false") + '" ' + rulesTabAttrs + '>${jsSingle(t.tabRules)}</button>' +
      '<button type="button" class="dv-tab' + (activeTab === "gherkin" ? " active" : "") + '" role="tab" aria-selected="' + (activeTab === "gherkin" ? "true" : "false") + '" data-deep-tab="gherkin">${jsSingle(t.tabGherkin)}' + (ghCount > 0 ? ' <span class="dv-tab-count">' + ghCount + '</span>' : "") + '</button>' +
      '<button type="button" class="dv-tab' + (activeTab === "examples" ? " active" : "") + '" role="tab" aria-selected="' + (activeTab === "examples" ? "true" : "false") + '" ' + examplesTabAttrs + '>${jsSingle(t.tabExamples)}</button>' +
      '<button type="button" class="dv-tab' + (activeTab === "types" ? " active" : "") + '" role="tab" aria-selected="' + (activeTab === "types" ? "true" : "false") + '" data-deep-tab="types">${jsSingle(t.tabTypes)}' + (typeNodeCount > 0 ? ' <span class="dv-tab-count">' + typeNodeCount + '</span>' : "") + '</button>' +
    '</div>';

    var bodyHtml = "";
    if (activeTab === "gherkin") bodyHtml = oldUnit(contract, "gherkin", function (g) { return renderGherkinCard(g, { expandRaw: false }); }) + unitBlock(sm(contract, "gherkin"), renderGherkinCard(contract.gherkin, { expandRaw: false }));
    else if (activeTab === "examples") bodyHtml = renderContractExamplesBody(contract);
    else if (activeTab === "types") bodyHtml = renderContractTypesAndAccessBody(contract);
    else bodyHtml = renderContractRulesBody(contract);

    hostEl.innerHTML = '<div class="sheet">' +
      oldHeader(contract, lead, metaBar) +
      '<header class="header"' + sm(contract, "header") + '>' +
        '<h1 class="title">' + titleWithId(contract.title, contract.module) + '</h1>' +
        lead(contract) +
        '<div class="meta-bar">' + metaBar(sideOf(contract, "removed")) + '</div>' +
        tabsHtml +
      '</header>' +
      bodyHtml +
    '</div>';
  }

  function renderTheoryRulesBody(theory) {
    var allPOs = collectContractPOs(theory);
    var poInfo = poBadgeInfo(allPOs);
    var parentMissing = theory.explainStatus === "missing";
    var failureSection = poInfo.failed.length > 0
      ? '<section class="card">' + renderPOFailures(poInfo.failed) + '</section>'
      : "";

    var ops = theory.operations || [];
    var laws = ops.filter(function (o) { return Boolean(o.isLaw); });
    var fns = ops.filter(function (o) { return !o.isLaw; });

    var ownTypes = theory.types && Array.isArray(theory.types.nodes)
      ? theory.types.nodes.filter(function (n) { return n.module === theory.module && n.category === "type"; })
      : [];

    var typesSummaryCard = "";
    if (ownTypes.length > 0) {
      var typeBoxes = ownTypes.map(function (n) {
        var shapeHtml = "";
        if (n.shape.kind === "record") {
          shapeHtml = '<div class="dv-type-fields">' + n.shape.fields.map(function (f) {
            return '<div class="dv-type-field"><strong>' + esc(f.name) + '</strong><span class="code-id">' + esc(formatVdmTypeName(f.type, theory.module)) + '</span></div>';
          }).join("") + '</div>';
        } else if (n.shape.kind === "union") {
          shapeHtml = '<div class="tag-row" style="margin-top:6px">' + n.shape.alternatives.map(function (a) {
            return '<span class="badge badge-neutral"><span class="code-id" style="color:inherit">' + esc(formatVdmTypeName(a, theory.module)) + '</span></span>';
          }).join("") + '</div>';
        } else if (n.shape.kind === "quote") {
          shapeHtml = '<div style="margin-top:6px"><span class="badge badge-theory">' + esc(n.shape.value) + '</span></div>';
        } else {
          shapeHtml = '<div class="code-id" style="margin-top:6px">= ' + esc(formatVdmTypeName(n.shape.type, theory.module)) + '</div>';
        }
        var invHtml = n.inv
          ? '<div class="invariant-callout" style="margin-top:8px;padding:8px 10px;font-size:12px"><strong>${jsSingle(t.invariantLabel)}</strong><span class="code-id" style="color:inherit">' + esc(formatVdmTypeName(n.inv.text, theory.module)) + '</span>' +
              (n.inv.sample ? ' <span>${jsSingle(t.typeSamplePre)}' + n.inv.sample.trueCount + '${jsSingle(t.sampleRejected)}' + n.inv.sample.falseCount + '${jsSingle(t.parenClose)}</span>' : "") +
            '</div>'
          : "";
        return '<div class="mini-box" id="node-type-' + safeId(n.name) + '" data-node="type:' + esc(n.name) + '"' + pa(n) + '>' +
          '<h3><span>' + esc(n.name) + '</span><span class="badge badge-neutral">' + esc(n.shape.kind) + '</span></h3>' +
          shapeHtml + invHtml +
        '</div>';
      }).join("");
      typesSummaryCard = '<section class="card">' +
        '<div class="card-head">' +
          '<div><h2 class="card-title">${jsSingle(t.theoryTypesTitlePre)}' + ownTypes.length + '${jsSingle(t.parenClose)}</h2>' +
          '<p class="card-desc">${jsSingle(t.theoryTypesDesc)}</p></div>' +
        '</div>' +
        '<div class="dv-type-grid">' + typeBoxes + '</div>' +
      '</section>';
    }

    var fnRows = fns.map(function (fn) {
      var fnPO = poBadgeInfo(fn.obligations);
      var bullets = [];
      if (fn.description) bullets.push('<li><strong>${jsSingle(t.fnSemantics)}</strong>' + esc(fn.description) + '</li>');
      if (fn.prePlain && fn.prePlain.length > 0) {
        bullets.push('<li><strong>${jsSingle(t.fnPre)}</strong>' + esc(fn.prePlain.join("${jsDouble(t.semicolon)}")) + '${jsSingle(t.period)}' + (fn.preSample ? " " + samplePill("${jsDouble(t.sample)}", fn.preSample) : "") + '</li>');
      }
      if (fn.postPlain && fn.postPlain.length > 0) {
        bullets.push('<li><strong>${jsSingle(t.fnPost)}</strong>' + esc(fn.postPlain.join("${jsDouble(t.semicolon)}")) + '${jsSingle(t.period)}' + (fn.postSample ? " " + samplePill("${jsDouble(t.sample)}", fn.postSample) : "") + '</li>');
      } else {
        bullets.push('<li><strong>${jsSingle(t.fnReduction)}</strong>${jsSingle(t.fnPureDef)}</li>');
      }
      return '<div class="op-row" id="node-' + safeId(fn.name) + '" data-node="' + esc(fn.name) + '"' + pa(fn) + '>' +
        '<div class="op-meta">' +
          '<div class="op-name">' + titleWithId(fn.title, fn.name) + '</div>' +
          '<div class="code-id">' + esc(fn.signaturePlain) + '</div>' +
          '<div class="tag-row">' +
            (fnPO.failed.length > 0 ? '<span class="badge badge-danger">' + esc(fnPO.text) + '</span>' : (fn.obligations && fn.obligations.length > 0 ? '<span class="badge ' + fnPO.cls + '">' + esc(fnPO.text) + '</span>' : "")) +
            itemExplainBadge(fn.explainStatus, parentMissing) +
          '</div>' +
        '</div>' +
        '<div style="display:flex;flex-direction:column;gap:8px">' +
          '<ul class="rule-list">' + bullets.join("") + '</ul>' +
          renderPOFailures(fnPO.failed) +
        '</div>' +
      '</div>';
    }).join("");

    var lawsCard = "";
    if (laws.length > 0) {
      var lawItems = laws.map(function (law) {
        var lawPO = poBadgeInfo(law.obligations);
        var hasChecked = (law.obligations || []).some(function (o) { return o.status === "PROVABLE" || o.status === "MAYBE"; });
        var cardCls = lawPO.failed.length > 0 ? " failed" : hasChecked ? " passed" : " pending";
        var rawLines = [law.signatureRaw];
        if (law.preRaw) rawLines.push("pre " + law.preRaw);
        if (law.postRaw) rawLines.push("post " + law.postRaw);
        return '<div class="safety-card' + cardCls + '" id="node-' + safeId(law.name) + '" data-node="' + esc(law.name) + '"' + pa(law) + '>' +
          '<div class="safety-title">' +
            '<span>' + titleWithId(law.title, law.name) + '</span>' +
            '<div class="tag-row">' + itemExplainBadge(law.explainStatus, parentMissing) + '<span class="badge ' + lawPO.cls + '">' + esc(lawPO.text) + '</span></div>' +
          '</div>' +
          (law.description ? '<div class="safety-desc">' + esc(law.description) + '</div>' : "") +
          (law.prePlain && law.prePlain.length > 0 ? '<div class="safety-desc"><strong>${jsSingle(t.lawPre)}</strong>' + esc(law.prePlain.join("${jsDouble(t.semicolon)}")) + '${jsSingle(t.period)}</div>' : "") +
          renderPOFailures(lawPO.failed) +
          '<details class="formula">' +
            '<summary>' + icon("chevronRight", 12) + '<span>${jsSingle(t.lawRawSummary)}</span></summary>' +
            '<div class="formula-box">' + esc(rawLines.join("\n")) + '</div>' +
          '</details>' +
        '</div>';
      }).join("");
      lawsCard = '<section class="card">' +
        '<div class="card-head">' +
          '<div><h2 class="card-title">${jsSingle(t.lawsTitlePre)}' + laws.length + '${jsSingle(t.lawsTitlePost)}</h2>' +
          '<p class="card-desc">${jsSingle(t.lawsDescPre)}<code>post RESULT</code>${jsSingle(t.lawsDescPost)}</p></div>' +
        '</div>' +
        '<div class="safety-grid">' + lawItems + '</div>' +
      '</section>';
    }

    var valuesCard = "";
    if (Array.isArray(theory.values) && theory.values.length > 0) {
      valuesCard = '<section class="card">' +
        '<h2 class="card-title">${jsSingle(t.valuesTitlePre)}' + theory.values.length + '${jsSingle(t.parenClose)}</h2>' +
        '<div class="tag-row">' + theory.values.map(function (v) {
          return '<span class="badge badge-neutral"' + pa(v) + '><span class="code-id" style="color:inherit">' + esc(v.name) + ' : ' + esc(v.rawType) + '</span></span>';
        }).join("") + '</div>' +
      '</section>';
    }

    var theoryGherkinLead = withPrevious(theory, "gherkin", theory.gherkin, function (g) {
      return g.source === "authored" ? renderGherkinCard(g, { openTabAttr: 'data-deep-tab="gherkin"' }) : "";
    });

    var examplesCompanion = ctx.byId.has("examples:" + theory.module)
      ? '<div class="companion-note drill-card" role="button" tabindex="0" data-open="examples:' + esc(theory.module) + '">' +
          '<span>${jsSingle(t.theoryCompanionText)}</span>' +
          '<span class="drill-cue contract">${jsSingle(t.theoryCompanionCue)}' + icon("arrowRight", 13) + '</span>' +
        '</div>'
      : "";

    return failureSection +
      theoryGherkinLead +
      typesSummaryCard +
      '<section class="card">' +
        '<h2 class="card-title">${jsSingle(t.fnsTitlePre)}' + fns.length + '${jsSingle(t.parenClose)}</h2>' +
        (fnRows || '<p class="muted">${jsSingle(t.fnsEmpty)}</p>') +
        withPrevious(theory, "raw", theory.rawSummary || "", function (raw) {
          return '<details class="formula">' +
            '<summary>' + icon("chevronRight", 12) + '<span>${jsSingle(t.theoryRawSummary)}</span></summary>' +
            '<div class="formula-box">' + esc(raw) + '</div>' +
          '</details>';
        }) +
      '</section>' +
      examplesCompanion +
      lawsCard +
      valuesCard;
  }

  function isTheoryDiagram(diagram) {
    var mod = diagram.id.slice(diagram.id.indexOf(":") + 1);
    var entry = ctx.wb && ctx.wb.contracts ? ctx.wb.contracts[mod] : null;
    return diagram.id.indexOf("theory:") === 0 || Boolean(entry && entry.kind === "theory");
  }

  function renderTheoryWorkspace(diagram, hostEl) {
    var mod = diagram.id.slice(diagram.id.indexOf(":") + 1);
    var theory = ctx.wb && ctx.wb.contracts ? ctx.wb.contracts[mod] : null;
    if (!theory) {
      hostEl.innerHTML = '<div class="sheet">' + (diagram.content && diagram.content.body ? diagram.content.body : "") + '</div>';
      return;
    }

    var isExamplesRoute = diagram.id.indexOf("examples:") === 0;
    var hasExamplesRoute = ctx.byId.has("examples:" + mod);
    var activeTab = contractSubTab === "types" ? "types" : contractSubTab === "gherkin" ? "gherkin" : contractSubTab === "examples" && isExamplesRoute ? "examples" : "rules";
    var rulesTabAttrs = isExamplesRoute ? 'data-open="theory:' + esc(mod) + '"' : 'data-deep-tab="rules"';
    var examplesTabAttrs = !isExamplesRoute && hasExamplesRoute ? 'data-open="examples:' + esc(mod) + '"' : 'data-deep-tab="examples"';

    function lead(m) {
      return m.summary ? '<p class="lead">' + esc(m.summary) + '</p>' : "";
    }

    function metaBar(m) {
      var poInfo = poBadgeInfo(collectContractPOs(m));
      var depChips = (m.imports || []).length > 0
        ? '<span>·</span><span>${jsSingle(t.theoryDependsOn)}</span>' + m.imports.map(function (imp) {
            return '<span class="badge badge-theory drill-link" role="button" tabindex="0" data-open="theory:' + esc(imp.module) + '">' + esc(imp.title) + ' ' + icon("openFull", 12) + '</span>';
          }).join("")
        : "";
      var importedByChips = (m.importedBy || []).length > 0
        ? '<span>·</span><span>${jsSingle(t.theoryImportedBy)}</span>' + m.importedBy.map(function (imp) {
            var isTh = imp.kind === "theory" || ctx.byId.has("theory:" + imp.module);
            var dest = (isTh ? "theory:" : "contract:") + imp.module;
            var cls = isTh ? "badge-theory" : "badge-contract";
            return '<span class="badge ' + cls + ' drill-link" role="button" tabindex="0" data-open="' + esc(dest) + '">' + esc(imp.title) + ' ' + icon("openFull", 12) + '</span>';
          }).join("")
        : "";
      return '<span class="badge badge-theory">${jsSingle(t.theoryBadge)}</span>' +
        '<span class="badge ' + poInfo.cls + '">' + esc(poInfo.text) + '</span>' +
        explainBadge(m.explainStatus, true) +
        depChips + importedByChips;
    }

    var typeNodeCount = theory.types && Array.isArray(theory.types.nodes) ? theory.types.nodes.length : 0;
    var ghCount = gherkinScenarioCount(theory.gherkin);
    var tabsHtml = '<div class="dv-tabs" role="tablist" aria-label="${jsSingle(t.theoryTabsAria)}">' +
      '<button type="button" class="dv-tab' + (activeTab === "rules" ? " active" : "") + '" role="tab" aria-selected="' + (activeTab === "rules" ? "true" : "false") + '" ' + rulesTabAttrs + '>${jsSingle(t.theoryTabRules)}</button>' +
      '<button type="button" class="dv-tab' + (activeTab === "gherkin" ? " active" : "") + '" role="tab" aria-selected="' + (activeTab === "gherkin" ? "true" : "false") + '" data-deep-tab="gherkin">${jsSingle(t.tabGherkin)}' + (ghCount > 0 ? ' <span class="dv-tab-count">' + ghCount + '</span>' : "") + '</button>' +
      (hasExamplesRoute ? '<button type="button" class="dv-tab' + (activeTab === "examples" ? " active" : "") + '" role="tab" aria-selected="' + (activeTab === "examples" ? "true" : "false") + '" ' + examplesTabAttrs + '>${jsSingle(t.theoryTabExamples)}</button>' : "") +
      '<button type="button" class="dv-tab' + (activeTab === "types" ? " active" : "") + '" role="tab" aria-selected="' + (activeTab === "types" ? "true" : "false") + '" data-deep-tab="types">${jsSingle(t.theoryTabTypes)}' + (typeNodeCount > 0 ? ' <span class="dv-tab-count">' + typeNodeCount + '</span>' : "") + '</button>' +
    '</div>';

    var bodyHtml = activeTab === "gherkin"
      ? oldUnit(theory, "gherkin", function (g) { return renderGherkinCard(g, { expandRaw: false }); }) + unitBlock(sm(theory, "gherkin"), renderGherkinCard(theory.gherkin, { expandRaw: false }))
      : activeTab === "types"
        ? renderContractTypesAndAccessBody(theory)
        : activeTab === "examples"
          ? renderContractExamplesBody(theory)
          : renderTheoryRulesBody(theory);

    hostEl.innerHTML = '<div class="sheet">' +
      oldHeader(theory, lead, metaBar) +
      '<header class="header"' + sm(theory, "header") + '>' +
        '<h1 class="title">' + titleWithId(theory.title, theory.module) + '</h1>' +
        lead(theory) +
        '<div class="meta-bar">' + metaBar(sideOf(theory, "removed")) + '</div>' +
        tabsHtml +
      '</header>' +
      bodyHtml +
    '</div>';
  }

  function renderWiringsIndex(diagram, hostEl) {
    var wb = ctx.wb;
    var wiringsObj = wb && wb.wirings ? wb.wirings : null;
    if (!wiringsObj) {
      hostEl.innerHTML = '<div class="sheet">' + (diagram.content && diagram.content.body ? diagram.content.body : "") + '</div>';
      return;
    }
    var list = Object.keys(wiringsObj).map(function (k) { return wiringsObj[k]; });
    var passedCount = list.filter(function (w) { return w.simulated && !w.hasViolation; }).length;
    var badCount = list.filter(function (w) { return w.simulated && w.hasViolation; }).length;
    var pendingCount = list.filter(function (w) { return !w.simulated; }).length;

    var cards = list.map(function (w) {
      var stCls = !w.simulated ? "badge-neutral" : w.hasViolation ? "badge-danger" : "badge-ok";
      var stText = !w.simulated ? "${jsDouble(t.wStPending)}" : w.hasViolation ? "${jsDouble(t.wStViolation)}" : "${jsDouble(t.wStPassed)}";
      var stepTotal = (w.tracks || []).reduce(function (acc, t) { return acc + (t.steps ? t.steps.length : 0); }, 0) + (w.crashSteps ? w.crashSteps.length : 0);
      var violTrace = w.traces && w.traces.violation ? w.traces.violation : null;
      return '<section class="card" id="node-' + safeId(w.module) + '" data-node="' + esc(w.module) + '"' + pa(w) + '>' +
        '<div class="card-head">' +
          '<div>' +
            '<h2 class="card-title">' + titleWithId(w.title, w.module) + '</h2>' +
            (Array.isArray(w.concern) && w.concern.length > 0 ? '<p class="card-desc">' + esc(w.concern.join(" ")) + '</p>' : "") +
          '</div>' +
          '<div class="tag-row">' + explainBadge(w.explainStatus, false) + '<span class="badge ' + stCls + '">' + stText + '</span></div>' +
        '</div>' +
        '<div class="tag-row">' +
          (w.contracts || []).map(function (c) {
            return '<span class="badge badge-contract drill-link" role="button" tabindex="0" data-open="contract:' + esc(c.module) + '">${jsSingle(t.contractChip)}' + esc(c.title) + ' ' + icon("openFull", 12) + '</span>';
          }).join("") +
          '<span class="badge badge-neutral">${jsSingle(t.wStepsPre)}' + stepTotal + '${jsSingle(t.wStepsPost)}</span>' +
          '<span class="badge badge-neutral">${jsSingle(t.wSafetyPre)}' + (w.safety ? w.safety.length : 0) + '${jsSingle(t.wSafetyPost)}</span>' +
          '<span class="badge badge-neutral">${jsSingle(t.wTargetsPre)}' + (w.targets ? w.targets.length : 0) + '${jsSingle(t.wTargetsPost)}</span>' +
        '</div>' +
        '<div class="dv-action-bar">' +
          '<div class="dv-action-group">' +
            '<button type="button" class="dv-btn dv-btn-primary" data-start-flow="' + esc(w.module) + '"' + (w.recommendedViewId ? ' data-flow-view="' + esc(w.recommendedViewId) + '"' : "") + '>' + icon("play", 13) + '<span>${jsSingle(t.playOnCanvas)}</span></button>' +
            (violTrace && ctx.byId.has(violTrace.diagramId)
              ? '<button type="button" class="dv-btn dv-btn-danger" data-open="' + esc(violTrace.diagramId) + '">${jsSingle(t.openViolation)}</button>'
              : "") +
          '</div>' +
          '<button type="button" class="dv-btn" data-open="wiring:' + esc(w.module) + '"><span>${jsSingle(t.openWiring)}</span>' + icon("arrowRight", 13) + '</button>' +
        '</div>' +
      '</section>';
    }).join("");

    hostEl.innerHTML = '<div class="sheet">' +
      '<header class="header">' +
        '<h1 class="title">${jsSingle(t.wiringsTitle)}</h1>' +
        '<p class="lead">${jsSingle(t.wiringsLead)}</p>' +
        '<div class="meta-bar">' +
          '<span class="badge badge-behavior">${jsSingle(t.wiringsBadge)}</span>' +
          '<span>${jsSingle(t.wiringsCountPre)}' + list.length + '${jsSingle(t.wiringsCountPost)}</span>' +
          (passedCount > 0 ? '<span class="badge badge-ok">' + passedCount + '${jsSingle(t.passedPost)}</span>' : "") +
          (badCount > 0 ? '<span class="badge badge-danger">' + badCount + '${jsSingle(t.violatedPost)}</span>' : "") +
          (pendingCount > 0 ? '<span class="badge badge-neutral">' + pendingCount + '${jsSingle(t.pendingPost)}</span>' : "") +
        '</div>' +
      '</header>' +
      (cards || '<section class="card"><p class="muted">${jsSingle(t.wiringsEmpty)}</p></section>') +
    '</div>';
  }

  function renderWiringOverview(diagram, hostEl) {
    var mod = diagram.id.slice("wiring:".length);
    var w = ctx.wb && ctx.wb.wirings ? ctx.wb.wirings[mod] : null;
    if (!w) {
      hostEl.innerHTML = '<div class="sheet">' + (diagram.content && diagram.content.body ? diagram.content.body : "") + '</div>';
      return;
    }

    var setupNotice = !w.simulated
      ? '<div class="info-callout"><strong>${jsSingle(t.setupTitle)}</strong>${jsSingle(t.setupIn)}<code>' + esc(w.module) + '.qnt</code>${jsSingle(t.setupAdd)}<code>pure val participant_&lt;${jsSingle(t.setupRole)}&gt; = Set("${jsSingle(t.setupAction)}", ...)</code>${jsSingle(t.setupDeclare)}<code>ssot serve</code>${jsSingle(t.setupAfter)}</div>'
      : "";

    var roleChips = (w.participants || []).map(function (p, i) {
      var dotCls = "dv-role-dot-" + (i % ROLE_DOT_COUNT);
      var extra = p.crashRestart ? "${jsDouble(t.crashRestart)}" : "";
      if (p.elementFqn) {
        return '<span class="role-chip drill-link" role="button" tabindex="0" data-locate-fqn="' + esc(p.elementFqn) + '"' + pa(p) + '><span class="role-dot ' + dotCls + '"></span>' + esc(p.name) + extra + '</span>';
      }
      return '<span class="role-chip"' + pa(p) + '><span class="role-dot ' + dotCls + '"></span>' + esc(p.name) + extra + '</span>';
    }).concat((w.contracts || []).map(function (c) {
      return '<span class="role-chip drill-link" role="button" tabindex="0" data-open="contract:' + esc(c.module) + '"><span class="role-dot dv-role-dot-contract"></span>${jsSingle(t.contractChip)}' + esc(c.title) + ' ' + icon("openFull", 12) + '</span>';
    })).join("");

    var wiringMissing = w.explainStatus === "missing";
    var trackBlocks = (w.tracks || []).map(function (tr, idx) {
      var steps = tr.steps || [];
      var stepCards = steps.map(function (s, i) {
        var isRawId = s.title.trim() === s.id.trim();
        var hasCall = (s.calls || []).some(function (c) { return c.kind === "call"; });
        var callHtml = (s.calls || []).map(function (c) {
          if (c.kind === "call") {
            var opsText = (c.operations || []).map(function (o) { return o.title; }).join("${jsDouble(t.enumComma)}");
            var openNode = c.operations && c.operations.length === 1 ? ' data-open-node="' + esc(c.operations[0].id) + '"' : "";
            return '<span class="step-call drill-link" role="button" tabindex="0" data-open="contract:' + esc(c.contract) + '"' + openNode + '><span>${jsSingle(t.callPre)}' + esc(c.contractTitle) + '·' + splitCamelWbr(opsText) + '</span>' + icon("openFull", 12) + '</span>';
          }
          return '<span class="step-read drill-link" role="button" tabindex="0" data-open="contract:' + esc(c.contract) + '"><span>${jsSingle(t.readPre)}' + esc(c.contractTitle) + '</span>' + icon("openFull", 12) + '</span>';
        }).join("");
        return '<div class="step-node" id="node-step-' + safeId(s.id) + '" data-node="step:' + esc(s.id) + '">' +
          '<div class="step-top">' +
            '<span class="step-top-left">' +
              '<span class="step-index">' + esc(s.seq || String(i + 1).padStart(2, "0")) + '</span>' +
              (s.actorName ? '<span class="step-actor">' + esc(s.actorName) + '</span>' : "") +
              (hasCall ? '<span class="step-contract-dot" title="${jsSingle(t.callDotTitle)}"></span>' : "") +
            '</span>' +
            (i < steps.length - 1 ? icon("arrowRight", 12) : "") +
          '</div>' +
          '<span class="step-name' + (isRawId ? " is-id" : "") + '">' + (isRawId ? splitCamelWbr(s.id) : esc(s.title)) + '</span>' +
          (!isRawId ? '<span class="code-id">' + splitCamelWbr(s.id) + '</span>' : "") +
          (s.description && s.description !== s.title ? '<span class="muted" style="font-size:12px">' + esc(s.description) + '</span>' : "") +
          itemExplainBadge(s.explainStatus, wiringMissing) +
          callHtml +
        '</div>';
      }).join("");
      return '<div class="track"' + pa(tr) + '>' +
        '<div class="track-head"><span class="track-title">${jsSingle(t.trackPre)}' + (idx + 1) + ' · ' + esc(tr.title) + '</span><span class="badge badge-neutral">${jsSingle(t.trackStepsPre)}' + steps.length + '${jsSingle(t.trackStepsPost)}</span></div>' +
        '<div class="step-chain">' + stepCards + '</div>' +
      '</div>';
    }).join("");

    var crashStrip = withPrevious(w, "crash", (w.crashSteps || []).length > 0 ? w.crashSteps : null, function (crashSteps) {
      if (!Array.isArray(crashSteps) || crashSteps.length === 0) return "";
      return '<div class="crash-strip" id="node-step-' + safeId(crashSteps[0].id) + '" data-node="step:' + esc(crashSteps[0].id) + '">' +
          '<div><strong style="color:var(--wb-danger)">${jsSingle(t.crashTitle)}</strong>' +
            esc(crashSteps.map(function (c) { return c.description || c.title || c.id; }).join("${jsDouble(t.semicolon)}")) +
          '</div>' +
          '<span class="badge badge-danger">${jsSingle(t.processCrash)}</span>' +
        '</div>';
    });

    var safetyList = w.safety || [];
    var safetyCards = safetyList.map(function (p) {
      var st = p.status;
      var cardCls = st === "passed" ? " passed" : st === "failed" ? " failed" : " pending";
      var bCls = st === "passed" ? "badge-ok" : st === "failed" ? "badge-danger" : "badge-neutral";
      var bText = st === "passed" ? "${jsDouble(t.safetyPassed)}" : st === "failed" ? "${jsDouble(t.wStViolation)}" : "${jsDouble(t.pendingSim)}";
      var violBtn = st === "failed" && p.violationDiagramId && ctx.byId.has(p.violationDiagramId)
        ? '<button type="button" class="dv-btn dv-btn-danger" data-open="' + esc(p.violationDiagramId) + '">${jsSingle(t.openViolation)} ' + icon("arrowRight", 12) + '</button>'
        : "";
      return '<div class="safety-card' + cardCls + '" id="node-property-' + safeId(p.id) + '" data-node="property:' + esc(p.id) + '"' + pa(p) + '>' +
        '<div class="safety-title">' +
          '<span>' + splitCamelWbr(p.title) + '</span>' +
          '<div class="tag-row">' + itemExplainBadge(p.explainStatus, wiringMissing) + '<span class="badge ' + bCls + '">' + bText + '</span></div>' +
        '</div>' +
        '<div class="safety-desc">' + esc(p.description || "${jsDouble(t.safetyDescDefault)}") + '</div>' +
        violBtn +
        '<details class="formula">' +
          '<summary>' + icon("chevronRight", 12) + '<span>${jsSingle(t.quintRaw)}</span></summary>' +
          '<div class="formula-box">' + esc(p.rawFormula) + '</div>' +
        '</details>' +
      '</div>';
    }).join("");

    var targets = w.targets || [];
    var targetPills = targets.map(function (t) {
      if (t.status === "reached" && t.traceDiagramId && ctx.byId.has(t.traceDiagramId)) {
        return '<span class="witness-pill drill-pill" role="button" tabindex="0" id="node-target-' + safeId(t.id) + '" data-node="target:' + esc(t.id) + '" data-open="' + esc(t.traceDiagramId) + '"' + pa(t) + '>' +
          '<span class="dot-ok"></span>' +
          '<span>' + splitCamelWbr(t.title) + '</span>' +
          '<span class="drill-cue">${jsSingle(t.openStoryboard)} ' + icon("arrowRight", 12) + '</span>' +
        '</span>';
      }
      var dotCls = t.status === "missed" ? "dot-miss" : "dot-pending";
      var hasExtraDesc = Boolean(t.description && String(t.description).trim() !== String(t.title || "").trim());
      var hasRawFormula = Boolean(t.rawFormula && String(t.rawFormula).trim());
      var maxStepsBadge = t.maxSteps ? '<span class="badge badge-neutral">${jsSingle(t.maxSteps)}' + esc(t.maxSteps) + '</span>' : "";
      if (!hasExtraDesc && !hasRawFormula) {
        var flatStatus = t.status === "missed" ? "${jsDouble(t.targetMissed)}" : "${jsDouble(t.pendingSim)}";
        return '<div class="target-flat" id="node-target-' + safeId(t.id) + '" data-node="target:' + esc(t.id) + '"' + pa(t) + '>' +
          '<span class="' + dotCls + '"></span>' +
          '<span>' + splitCamelWbr(t.title) + '</span>' +
          maxStepsBadge +
          '<span class="code-id">' + flatStatus + '</span>' +
        '</div>';
      }
      var stLabel = t.status === "missed" ? "${jsDouble(t.targetMissedDetail)}" : "${jsDouble(t.targetPendingDetail)}";
      return '<details class="target-detail" id="node-target-' + safeId(t.id) + '" data-node="target:' + esc(t.id) + '"' + pa(t) + '>' +
        '<summary>' +
          '<span class="' + dotCls + '"></span>' +
          '<span>' + splitCamelWbr(t.title) + '</span>' +
          maxStepsBadge +
          '<span class="code-id">' + stLabel + '</span>' +
          icon("chevronRight", 12) +
        '</summary>' +
        (hasExtraDesc ? '<div style="margin-top:8px;font-size:12.5px;color:var(--wb-secondary)">' + esc(t.description) + '</div>' : "") +
        (hasRawFormula ? '<div class="formula-box">' + esc(t.rawFormula) + '</div>' : "") +
      '</details>';
    }).join("");

    var overallCls = !w.simulated ? "badge-neutral" : w.hasViolation ? "badge-danger drill-link" : "badge-ok";
    var overallText = !w.simulated ? "${jsDouble(t.overallNotSim)}" : w.hasViolation ? "${jsDouble(t.overallViolation)}" : "${jsDouble(t.overallPassed)}";
    var violId = w.traces && w.traces.violation ? w.traces.violation.diagramId : null;
    var overallAttr = w.hasViolation && violId && ctx.byId.has(violId)
      ? ' role="button" tabindex="0" data-open="' + esc(violId) + '"'
      : "";

    var ghCount = gherkinScenarioCount(w.gherkin);
    var activeWiringTab = wiringSubTab === "gherkin" ? "gherkin" : "overview";
    var wiringTabsHtml = '<div class="dv-tabs" role="tablist" aria-label="${jsSingle(t.wiringTabsAria)}">' +
      '<button type="button" class="dv-tab' + (activeWiringTab === "overview" ? " active" : "") + '" role="tab" aria-selected="' + (activeWiringTab === "overview" ? "true" : "false") + '" data-wiring-tab="overview">${jsSingle(t.wiringTabOverview)}</button>' +
      '<button type="button" class="dv-tab' + (activeWiringTab === "gherkin" ? " active" : "") + '" role="tab" aria-selected="' + (activeWiringTab === "gherkin" ? "true" : "false") + '" data-wiring-tab="gherkin">${jsSingle(t.tabGherkin)}' + (ghCount > 0 ? ' <span class="dv-tab-count">' + ghCount + '</span>' : "") + '</button>' +
    '</div>';

    var overviewBodyHtml = setupNotice +
      withPrevious(w, "gherkin", w.gherkin, function (g) {
        return g.source === "authored" ? renderGherkinCard(g, { openTabAttr: 'data-wiring-tab="gherkin"' }) : "";
      }) +
      '<section class="card">' +
        '<div class="card-head"><div><h2 class="card-title">${jsSingle(t.rolesTitle)}</h2><p class="card-desc">${jsSingle(t.rolesDesc)}</p></div></div>' +
        '<div class="flow-wrap">' +
          (roleChips ? '<div class="role-bar">' + roleChips + '</div>' : "") +
          '<div class="lane-flow">' + trackBlocks + crashStrip + '</div>' +
        '</div>' +
      '</section>' +
      '<section class="card">' +
        '<div class="card-head">' +
          '<div><h2 class="card-title">${jsSingle(t.safetyTitlePre)}' + safetyList.length + '${jsSingle(t.safetyTitlePost)}</h2>' +
          '<p class="card-desc">' + (w.simulated ? "${jsDouble(t.safetySimulated)}" : "${jsDouble(t.safetyNotSimulated)}") + '</p></div>' +
          '<span class="badge ' + overallCls + '"' + overallAttr + '>' + overallText + '</span>' +
        '</div>' +
        (safetyCards ? '<div class="safety-grid">' + safetyCards + '</div>' : '<p class="muted">${jsSingle(t.safetyEmpty)}</p>') +
        (targets.length > 0 ? '<div><p class="section-label">${jsSingle(t.targetsLabelPre)}' + (w.simulated ? "${jsDouble(t.targetsSimulated)}" : "${jsDouble(t.targetsNotSim)}") + '${jsSingle(t.parenClose)}</p><div class="witness-row">' + targetPills + '</div></div>' : "") +
      '</section>';

    function lead(m) {
      return Array.isArray(m.concern) && m.concern.length > 0 ? '<p class="lead"><strong>${jsSingle(t.concernLabel)}</strong>' + esc(m.concern.join(" ")) + '</p>' : "";
    }

    function metaBar(m) {
      return '<span class="badge badge-behavior drill-link" role="button" tabindex="0" data-open="wirings">' + icon("arrowLeft", 12) + '<span>${jsSingle(t.wiringsBack)}</span></span>' +
        explainBadge(m.explainStatus, true) +
        (m.contracts || []).map(function (c) {
          return '<span class="badge badge-contract drill-link" role="button" tabindex="0" data-open="contract:' + esc(c.module) + '">' + esc(c.title) + ' ' + icon("openFull", 12) + '</span>';
        }).join("");
    }

    hostEl.innerHTML = '<div class="sheet">' +
      oldHeader(w, lead, metaBar) +
      '<header class="header"' + sm(w, "header") + '>' +
        '<h1 class="title">' + titleWithId(w.title, w.module) + '</h1>' +
        lead(w) +
        '<div class="meta-bar">' +
          metaBar(w) +
          '<button type="button" class="dv-btn dv-btn-primary dv-wiring-play-btn" style="margin-left:auto" data-start-flow="' + esc(w.module) + '"' + (w.recommendedViewId ? ' data-flow-view="' + esc(w.recommendedViewId) + '"' : "") + '>' + icon("play", 13) + '<span>${jsSingle(t.playHighlight)}</span></button>' +
        '</div>' +
        wiringTabsHtml +
      '</header>' +
      (activeWiringTab === "gherkin" ? oldUnit(w, "gherkin", function (g) { return renderGherkinCard(g, { expandRaw: false }); }) + unitBlock(sm(w, "gherkin"), renderGherkinCard(w.gherkin, { expandRaw: false })) : overviewBodyHtml) +
    '</div>';
  }

  function laneSpanStyle(fromIdx, toIdx, laneCount) {
    if (laneCount <= 1 || fromIdx < 0) return "";
    var endIdx = toIdx >= 0 ? toIdx : fromIdx;
    var lo = Math.min(fromIdx, endIdx);
    var hi = Math.max(fromIdx, endIdx);
    var colW = 100 / laneCount;
    var left = lo * colW;
    var span = (hi - lo + 1) * colW;
    var minW = Math.min(100, Math.max(46, colW * 1.4));
    if (span < minW) {
      var extra = minW - span;
      left = Math.max(0, Math.min(100 - minW, left - extra / 2));
      span = minW;
    }
    return "margin-left:" + left.toFixed(1) + "%;width:" + span.toFixed(1) + "%";
  }

  function findTraceByDiagramId(diagramId) {
    var wb = ctx.wb;
    if (!wb || !wb.wirings) return null;
    var parts = diagramId.split(":");
    if (parts.length >= 3 && wb.wirings[parts[1]]) {
      var targetKey = parts.slice(2).join(":");
      var direct = wb.wirings[parts[1]].traces && wb.wirings[parts[1]].traces[targetKey];
      if (direct) return { wiring: wb.wirings[parts[1]], trace: direct };
    }
    var wKeys = Object.keys(wb.wirings);
    for (var i = 0; i < wKeys.length; i++) {
      var w = wb.wirings[wKeys[i]];
      var tKeys = w.traces ? Object.keys(w.traces) : [];
      for (var j = 0; j < tKeys.length; j++) {
        if (w.traces[tKeys[j]].diagramId === diagramId) {
          return { wiring: w, trace: w.traces[tKeys[j]] };
        }
      }
    }
    return null;
  }

  function buildDiffPanelHtml(trace, row, pos, totalSteps) {
    if (!row) return "";
    var badgeCls = row.kind === "restart" || (row.isFinal && trace.kind === "violation")
      ? "badge-danger"
      : (row.isFinal && trace.kind === "witness" ? "badge-ok" : "badge-behavior");
    var rowStepNum = row.stepNumber !== null && row.stepNumber !== undefined ? row.stepNumber : pos;
    var stepLabel = row.kind === "initial"
      ? "${jsDouble(t.initialStep)}"
      : row.kind === "restart"
        ? "${jsDouble(t.stepPre)}" + rowStepNum + "${jsDouble(t.restartStepPost)}"
        : (rowStepNum !== pos
            ? "${jsDouble(t.stepPre)}" + rowStepNum + "${jsDouble(t.keyStepMid)}" + pos + " / " + totalSteps + "${jsDouble(t.parenClose)}"
            : "${jsDouble(t.stepPre)}" + pos + " / " + totalSteps + "${jsDouble(t.stepPost)}");

    var actionDesc = "";
    if (row.kind === "initial") {
      actionDesc = "${jsDouble(t.allInitial)}";
    } else if (row.kind === "restart") {
      actionDesc = (row.restarts || []).map(function (r) {
        return r.laneTitle + "${jsDouble(t.crashRestartPre)}" + r.fromRun + " -> #" + r.toRun + "${jsDouble(t.parenClose)}";
      }).join("${jsDouble(t.semicolon)}") || (row.actionTitle || "${jsDouble(t.processRestart)}");
    } else if (row.call) {
      var args = row.call.argsPlain && row.call.argsPlain.length > 0 ? "(" + row.call.argsPlain.join(", ") + ")" : "";
      actionDesc = (row.actorName || "") + (row.run ? " #" + row.run : "") + "${jsDouble(t.callWord)}" + row.call.contractTitle + "·" + row.call.operationTitle + args + (row.call.resultPlain !== null ? "${jsDouble(t.commaReturns)}" + row.call.resultPlain : "");
    } else {
      actionDesc = (row.actorName ? row.actorName + (row.run ? " #" + row.run : "") + "${jsDouble(t.colon)}" : "") + (row.actionTitle || row.actionId || "");
    }

    var cells = row.cells || [];
    var changedCells = cells.filter(function (c) { return c.changed; });
    var gridHtml = "";
    if (row.kind === "initial" && cells.length > 0) {
      gridHtml = '<div class="dv-diff-grid">' + cells.map(function (c) {
        return '<div class="dv-diff-item"><span class="dv-diff-k">' + esc(c.columnTitle) + '</span><div class="dv-diff-v">' + esc(c.valuePlain) + '</div></div>';
      }).join("") + '</div>';
    } else if (changedCells.length > 0) {
      gridHtml = '<div class="dv-diff-grid">' + changedCells.map(function (c) {
        return '<div class="dv-diff-item is-changed">' +
          '<span class="dv-diff-k">' + esc(c.columnTitle) + '</span>' +
          '<div class="dv-diff-v">' +
            (c.prevPlain !== null ? '<span class="diff-before">' + esc(c.prevPlain) + '</span>' + icon("arrowRight", 12) : "") +
            '<strong>' + esc(c.valuePlain) + '</strong>' +
          '</div>' +
        '</div>';
      }).join("") + '</div>';
    } else {
      gridHtml = '<div class="muted" style="font-size:12.5px">${jsSingle(t.noStateChange)}</div>';
    }

    return '<div class="dv-diff-head">' +
        '<h3 class="dv-diff-title"><span class="badge ' + badgeCls + '">' + esc(stepLabel) + '</span><span>' + esc(actionDesc) + '</span></h3>' +
        (changedCells.length > 0 ? '<span class="badge badge-warn">${jsSingle(t.changedPre)}' + changedCells.length + '${jsSingle(t.changedPost)}</span>' : "") +
      '</div>' +
      gridHtml;
  }

  function traceRowShortLabel(row, pos) {
    if (!row) return "${jsDouble(t.stepPre)}" + pos + "${jsDouble(t.stepPost)}";
    var num = row.stepNumber !== null && row.stepNumber !== undefined ? row.stepNumber : pos;
    if (row.kind === "initial") return "0 · ${jsDouble(t.initialState)}";
    if (row.kind === "restart") return num + " · ${jsDouble(t.crashRestartTag)}";
    if (row.call) return num + " · " + (row.call.operationTitle || row.call.operationId || "${jsDouble(t.callFallback)}");
    return num + " · " + (row.actionTitle || row.actionId || "${jsDouble(t.stepFallback)}");
  }

  function renderTraceStoryboard(diagram, hostEl, focusItem) {
    var found = findTraceByDiagramId(diagram.id);
    if (!found) {
      traceState = null;
      hostEl.innerHTML = '<div class="sheet">' + (diagram.content && diagram.content.body ? diagram.content.body : "") + '</div>';
      return;
    }

    var wiring = found.wiring;
    var trace = found.trace;
    var rows = trace.rows || [];
    var playableIndices = [];
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].kind !== "folded") playableIndices.push(i);
    }

    var focusPos = resolveTraceFocusPos(rows, playableIndices, focusItem);
    if (!traceState || traceState.diagramId !== diagram.id) {
      traceState = {
        diagramId: diagram.id,
        wiring: wiring,
        trace: trace,
        playableIndices: playableIndices,
        currentPos: focusPos !== null ? focusPos : 0,
        focusMode: false,
        expandedFolds: new Set()
      };
    } else {
      traceState.wiring = wiring;
      traceState.trace = trace;
      traceState.playableIndices = playableIndices;
      if (focusPos !== null) {
        traceState.currentPos = focusPos;
      } else if (traceState.currentPos >= playableIndices.length) {
        traceState.currentPos = Math.max(0, playableIndices.length - 1);
      }
    }

    var lanes = trace.lanes || [];
    var columns = trace.columns || [];
    var hasColumns = columns.length > 0;
    var laneCount = Math.max(1, lanes.length);
    var laneTrack = lanes.map(function () { return "minmax(125px, 1fr)"; }).join(" ");
    var gridCols = hasColumns ? "48px " + laneTrack + " 260px" : "48px " + laneTrack;
    var laneIndex = new Map();
    for (var li = 0; li < lanes.length; li++) laneIndex.set(lanes[li].id, li);

    var mobileLanesHtml = lanes.length > 0
      ? '<div class="dv-story-lanes" aria-label="${jsSingle(t.lanesAria)}">' +
          lanes.map(function (l, idx) {
            var dotCls = l.kind === "contract" ? "dv-role-dot-contract" : ("dv-role-dot-" + (idx % ROLE_DOT_COUNT));
            var clickAttr = l.kind === "contract"
              ? ' class="role-chip drill-link" role="button" tabindex="0" data-open="contract:' + esc(l.contractModule || l.id) + '"'
              : (l.elementFqn ? ' class="role-chip drill-link" role="button" tabindex="0" data-locate-fqn="' + esc(l.elementFqn) + '"' : ' class="role-chip"');
            return '<span' + clickAttr + '><span class="role-dot ' + dotCls + '"></span><span>' + esc(l.title) + '</span>' + (l.kind === "contract" ? " " + icon("openFull", 12) : "") + '</span>';
          }).join("") +
        '</div>'
      : "";

    var headHtml = '<div class="swim-head" style="grid-template-columns:' + gridCols + '">' +
      '<div style="text-align:center">${jsSingle(t.stepCol)}</div>' +
      lanes.map(function (l) {
        var clickAttr = l.kind === "contract"
          ? ' class="drill-link" role="button" tabindex="0" data-open="contract:' + esc(l.contractModule || l.id) + '"'
          : (l.elementFqn ? ' class="drill-link" role="button" tabindex="0" data-locate-fqn="' + esc(l.elementFqn) + '"' : "");
        return '<div' + clickAttr + '>' +
          '<span class="lane-title' + (l.kind === "contract" ? " contract" : "") + '">' + esc(l.title) + (l.kind === "contract" ? " " + icon("openFull", 12) : "") + '</span>' +
          '<span class="lane-sub">' + esc(l.sub || (l.kind === "contract" ? "${jsDouble(t.laneContract)}" : "${jsDouble(t.laneParticipant)}")) + '</span>' +
        '</div>';
      }).join("") +
      (hasColumns ? '<div><span class="lane-title">${jsSingle(t.keyState)}</span><span class="lane-sub">${jsSingle(t.keyStateSub)}</span></div>' : "") +
    '</div>';

    var guides = '<div class="lane-guides" style="grid-template-columns:' + laneTrack + '">' +
      lanes.map(function () { return "<span></span>"; }).join("") + '</div>';

    var foldedTotal = rows.reduce(function (acc, r) {
      return acc + (r.kind === "folded" && Array.isArray(r.foldedItems) ? r.foldedItems.length : 0);
    }, 0);

    var playablePos = -1;
    var rowsHtml = rows.map(function (row, rowIdx) {
      if (row.kind === "folded") {
        var items = row.foldedItems || [];
        var isOpen = traceState.expandedFolds.has(rowIdx);
        var uniqueNames = [];
        var seenN = new Set();
        for (var fi = 0; fi < items.length; fi++) {
          var nm = items[fi].actionTitle || items[fi].actionId;
          if (!seenN.has(nm)) {
            seenN.add(nm);
            uniqueNames.push(nm);
          }
        }
        var rangeText = items.length > 0
          ? "${jsDouble(t.stepPre)}" + items[0].step + (items.length > 1 ? "–" + items[items.length - 1].step : "") + "${jsDouble(t.stepPost)}"
          : (row.stepNumber !== null && row.stepNumber !== undefined ? "${jsDouble(t.stepPre)}" + row.stepNumber + "${jsDouble(t.stepPost)}" : "");
        var listHtml = isOpen
          ? '<div class="dv-fold-list">' + items.map(function (it) {
              return '<div class="dv-fold-item">' +
                '<span class="code-id">${jsSingle(t.stepPre)}' + esc(it.step) + '${jsSingle(t.stepPost)}</span>' +
                '<strong>' + esc(it.actionTitle) + '</strong>' +
                (it.actionTitle !== it.actionId ? '<span class="code-id">' + esc(it.actionId) + '</span>' : "") +
              '</div>';
            }).join("") + '</div>'
          : "";
        return '<div class="dv-fold-row' + (isOpen ? " open" : "") + '">' +
          '<button type="button" class="dv-fold-btn" data-fold-toggle="' + rowIdx + '" aria-expanded="' + (isOpen ? "true" : "false") + '">' +
            '<span class="dv-fold-chev">' + icon("chevronRight", 12) + '</span>' +
            '<span>${jsSingle(t.foldPre)}' + items.length + '${jsSingle(t.foldMid)}' + esc(rangeText) + (uniqueNames.length > 0 ? "${jsDouble(t.colon)}" + esc(uniqueNames.join("${jsDouble(t.enumComma)}")) : "") + '${jsSingle(t.foldPost)}' + (isOpen ? "${jsDouble(t.collapse)}" : "${jsDouble(t.expand)}") + '</span>' +
          '</button>' +
          listHtml +
        '</div>';
      }

      playablePos++;
      var isActive = playablePos === traceState.currentPos;
      var focusCls = traceState.focusMode
        ? (isActive ? " dv-row-active" : playablePos > traceState.currentPos ? " dv-row-dim" : " dv-row-past")
        : (isActive ? " dv-row-active" : "");

      var stateCellsHtml = hasColumns
        ? '<div class="cell-state">' + (row.cells || []).map(function (cell) {
            var tip = cell.changed && cell.prevPlain !== null ? ' title="${jsSingle(t.beforeChange)}' + esc(cell.prevPlain) + '"' : "";
            return '<div class="state-kv"' + tip + '><span class="state-k">' + esc(cell.columnTitle) + '${jsSingle(t.colon)}</span>' +
              (cell.changed ? '<span class="changed">' + esc(cell.valuePlain) + '</span>' : '<span>' + esc(cell.valuePlain) + '</span>') +
            '</div>';
          }).join("") + '</div>'
        : "";

      if (row.kind === "initial") {
        return '<div class="swim-row dv-row-clickable' + focusCls + '" style="grid-template-columns:' + gridCols + '" id="node-step-0" data-node="step:0" data-scrubber-pos="' + playablePos + '" tabindex="0" aria-current="' + (isActive ? "step" : "false") + '">' +
          '<div class="cell-step"><span><span class="dv-step-prefix">${jsSingle(t.stepPre)}</span>0<span class="dv-step-suffix">${jsSingle(t.stepPost)}</span></span><span class="dv-step-tag badge badge-neutral">${jsSingle(t.initialState)}</span></div>' +
          '<div class="lane-stage' + (hasColumns ? "" : " no-state") + '" style="grid-column:2 / ' + (2 + laneCount) + '">' + guides + '<div class="lane-action"><span class="muted" style="font-size:12.5px">${jsSingle(t.initialState)}</span></div></div>' +
          stateCellsHtml +
        '</div>';
      }

      var stepNum = row.stepNumber !== null && row.stepNumber !== undefined
        ? row.stepNumber
        : (row.displaySeq !== null && row.displaySeq !== undefined ? row.displaySeq : playablePos);

      if (row.kind === "restart") {
        var who = ((row.restarts || []).map(function (r) {
          return r.laneTitle + "${jsDouble(t.restartRunPre)}" + r.fromRun + " -> #" + r.toRun;
        }).join("${jsDouble(t.semicolon)}") || ((row.actionTitle || "${jsDouble(t.processRestart)}") + "${jsDouble(t.processRestartParen)}")) +
          (row.crashNote ? "${jsDouble(t.crashNoteOpen)}" + row.crashNote + "${jsDouble(t.crashNoteClose)}" : "");
        return '<div class="swim-row crash-row dv-row-clickable' + focusCls + '" style="grid-template-columns:' + gridCols + '" id="node-step-' + safeId(stepNum) + '" data-node="step:' + esc(stepNum) + '" data-scrubber-pos="' + playablePos + '" tabindex="0" aria-current="' + (isActive ? "step" : "false") + '">' +
          '<div class="cell-step" style="color:var(--wb-danger)"><span><span class="dv-step-prefix">${jsSingle(t.stepPre)}</span>' + esc(stepNum) + '<span class="dv-step-suffix">${jsSingle(t.stepPost)}</span></span><span class="dv-step-tag badge badge-danger">${jsSingle(t.crashRestartTag)}</span></div>' +
          '<div class="lane-stage' + (hasColumns ? "" : " no-state") + '" style="grid-column:2 / ' + (2 + laneCount) + '">' + guides + '<div class="lane-action"><div class="action-bar crash">' + icon("cross", 13) + '<span>' + esc(who) + '</span></div></div></div>' +
          stateCellsHtml +
        '</div>';
      }

      var actor = (row.actorName || "") + (row.run ? " #" + row.run : "");
      var fromIdx = row.actorLaneId && laneIndex.has(row.actorLaneId) ? laneIndex.get(row.actorLaneId) : -1;
      var sent = row.sentMessages || [];
      var recv = row.recvMessages || [];
      var barHtml = "";

      if (row.call) {
        var toIdx = laneIndex.has(row.call.contract) ? laneIndex.get(row.call.contract) : -1;
        var spanStyle = laneSpanStyle(fromIdx, toIdx, laneCount);
        var argsText = row.call.argsPlain && row.call.argsPlain.length > 0 ? "(" + row.call.argsPlain.join(", ") + ")" : "";
        var retText = row.call.resultPlain !== null ? "${jsDouble(t.returnsLabel)}" + row.call.resultPlain : "";
        barHtml = '<div class="action-bar call"' + (spanStyle ? ' style="' + spanStyle + '"' : "") + '>' +
          '<span class="action-from">' + esc(actor) + '</span>' +
          '<span class="muted">' + icon("arrowRight", 12) + '</span>' +
          '<span class="drill-link" role="button" tabindex="0" data-open="contract:' + esc(row.call.contract) + '"' + (row.call.operationId ? ' data-open-node="' + esc(row.call.operationId) + '"' : "") + '><span class="action-to">' + esc(row.call.contractTitle) + '</span></span>' +
          '<span class="action-text">' + esc(row.call.operationTitle) + esc(argsText) + '</span>' +
          (retText ? '<span class="action-sub">' + esc(retText) + '</span>' : "") +
        '</div>';
      } else if (sent.length > 0) {
        var toIdxMsg = laneIndex.has(sent[0].toLaneId) ? laneIndex.get(sent[0].toLaneId) : -1;
        var spanMsg = laneSpanStyle(fromIdx, toIdxMsg, laneCount);
        var msgSummary = sent.map(function (m) { return m.labelPlain; }).join("${jsDouble(t.semicolon)}");
        barHtml = '<div class="action-bar msg"' + (spanMsg ? ' style="' + spanMsg + '"' : "") + '>' +
          '<span class="action-from">' + esc(actor) + '</span>' +
          '<span class="muted">' + icon("arrowRight", 12) + '</span>' +
          '<span class="action-to net">' + esc(sent[0].toTitle) + '</span>' +
          '<span class="action-text">' + esc(row.actionTitle || row.actionId || "") + '</span>' +
          '<span class="action-sub">' + esc(msgSummary) + '</span>' +
        '</div>';
      } else {
        var spanSelf = laneSpanStyle(fromIdx, fromIdx, laneCount);
        barHtml = '<div class="action-bar msg"' + (spanSelf ? ' style="' + spanSelf + '"' : "") + '>' +
          '<span class="action-from">' + esc(actor) + '</span>' +
          '<span class="action-text">' + esc(row.actionTitle || row.actionId || "") + '</span>' +
        '</div>';
      }

      var recvNotes = recv.map(function (m) {
        var cls = m.stale !== null ? "stale-banner" : "inflight-banner";
        return '<div class="' + cls + '">${jsSingle(t.recvPre)}' + esc(m.fromTitle) + '${jsSingle(t.recvMid)}' + esc(m.labelPlain) + (m.stale !== null ? "${jsDouble(t.parenOpen)}" + esc(m.stale) + "${jsDouble(t.parenClose)}" : "") + '</div>';
      }).join("");

      var tailNotes = row.isFinal && Array.isArray(trace.inFlightAtEnd)
        ? trace.inFlightAtEnd.map(function (m) {
            var cls = m.stale !== null ? "stale-banner" : "inflight-banner";
            return '<div class="' + cls + '">${jsSingle(t.inFlight)}' + esc(m.fromTitle) + ' -> ' + esc(m.toTitle) + '${jsSingle(t.parenOpen)}' + esc(m.labelPlain) + '${jsSingle(t.parenClose)}' + (m.stale !== null ? " · " + esc(m.stale) : "") + '</div>';
          }).join("")
        : "";

      var finalCls = row.isFinal ? (trace.kind === "violation" ? " final-bad" : " final-ok") : "";
      var numColor = row.isFinal ? (trace.kind === "violation" ? "var(--wb-danger)" : "var(--wb-ok)") : "var(--wb-muted)";
      var finalStepTag = row.isFinal
        ? '<span class="dv-step-tag badge ' + (trace.kind === "violation" ? "badge-danger" : "badge-ok") + '">' + (trace.kind === "violation" ? "${jsDouble(t.violationEnd)}" : "${jsDouble(t.targetReached)}") + '</span>'
        : "";

      return '<div class="swim-row dv-row-clickable' + finalCls + focusCls + '" style="grid-template-columns:' + gridCols + '" id="node-step-' + safeId(stepNum) + '" data-node="step:' + esc(stepNum) + '" data-scrubber-pos="' + playablePos + '" tabindex="0" aria-current="' + (isActive ? "step" : "false") + '">' +
        '<div class="cell-step" style="color:' + numColor + '"><span><span class="dv-step-prefix">${jsSingle(t.stepPre)}</span>' + esc(stepNum) + '<span class="dv-step-suffix">${jsSingle(t.stepPost)}</span></span>' + finalStepTag + '</div>' +
        '<div class="lane-stage' + (hasColumns ? "" : " no-state") + '" style="grid-column:2 / ' + (2 + laneCount) + '">' + guides + '<div class="lane-action">' + barHtml + recvNotes + tailNotes + '</div></div>' +
        stateCellsHtml +
      '</div>';
    }).join("");

    var maxPos = Math.max(0, playableIndices.length - 1);
    var activeRow = rows[playableIndices[traceState.currentPos]] || null;
    var selectOptions = playableIndices.map(function (rowIndex, pos) {
      var r = rows[rowIndex];
      var sel = pos === traceState.currentPos ? " selected" : "";
      return '<option value="' + pos + '"' + sel + '>' + esc(traceRowShortLabel(r, pos)) + '</option>';
    }).join("");
    var rawSteps = rows.map(function (r) {
      if (r.kind === "folded") return "[folded " + (r.foldedItems ? r.foldedItems.length : 0) + " steps]";
      if (r.kind === "initial") return "step 0: init";
      return "step " + r.stepNumber + ": " + (r.actionId || r.actionTitle || r.kind) + (r.call ? " [" + r.call.contract + "." + (r.call.operationId || r.call.operationTitle) + "]" : "");
    }).join(" -> ");

    var traceGherkinHtml = trace.gherkinScenario && Array.isArray(trace.gherkinScenario.steps) && trace.gherkinScenario.steps.length > 0
      ? '<section class="card" id="node-trace-gherkin">' +
          '<div class="card-head">' +
            '<div><h2 class="card-title">${jsSingle(t.traceGhTitle)}</h2><p class="card-desc">${jsSingle(t.traceGhDesc)}</p></div>' +
            gherkinKindBadge(trace.gherkinScenario.kind) +
          '</div>' +
          '<div class="gh-scenario">' + renderGherkinStepList(trace.gherkinScenario.steps) + '</div>' +
        '</section>'
      : "";

    hostEl.innerHTML = '<div class="sheet"' + sm(trace, "trace") + '>' +
      '<header class="header">' +
        '<h1 class="title">' + titleWithId(trace.title, trace.target) + '</h1>' +
        (trace.detail || trace.question
          ? '<p class="lead">' + esc(trace.detail || "") + (trace.question ? ' <strong>' + esc(trace.question) + '</strong>' : "") + '</p>'
          : "") +
        '<div class="meta-bar">' +
          '<span class="badge badge-behavior drill-link" role="button" tabindex="0" data-open="wiring:' + esc(trace.module) + '">' + icon("arrowLeft", 12) + '<span>${jsSingle(t.backToWiring)}</span></span>' +
          '<span class="badge ' + (trace.kind === "violation" ? "badge-danger" : "badge-ok") + '">' + (trace.kind === "violation" ? "${jsDouble(t.violationStoryBadge)}" : "${jsDouble(t.witnessStoryBadge)}") + '</span>' +
          (Array.isArray(trace.focus) && trace.focus.length > 0 ? '<span>${jsSingle(t.focusLabel)}' + esc(trace.focus.join("${jsDouble(t.enumComma)}")) + '</span>' : "") +
          (foldedTotal > 0 ? '<span>·</span><span>${jsSingle(t.foldedTotalPre)}' + foldedTotal + '${jsSingle(t.foldedTotalPost)}</span>' : "") +
        '</div>' +
      '</header>' +
      traceGherkinHtml +
      '<div class="dv-scrubber" role="region" aria-label="${jsSingle(t.scrubberAria)}">' +
        '<div class="dv-scrubber-left">' +
          '<div class="dv-scrubber-progress">' +
            '<span class="dv-step-counter" id="dv-step-counter">${jsSingle(t.stepPre)}' + traceState.currentPos + ' / ' + maxPos + '${jsSingle(t.stepPost)}</span>' +
            '<input type="range" class="dv-range" id="dv-step-range" min="0" max="' + maxPos + '" value="' + traceState.currentPos + '" aria-label="${jsSingle(t.rangeAria)}">' +
            '<select class="dv-step-select" id="dv-step-select" aria-label="${jsSingle(t.selectAria)}">' + selectOptions + '</select>' +
          '</div>' +
          '<div class="dv-scrubber-nav">' +
            '<button type="button" class="dv-btn dv-scrubber-prev" data-scrubber-prev="1"' + (traceState.currentPos <= 0 ? " disabled" : "") + '>' + icon("arrowLeft", 12) + '<span>${jsSingle(t.prevStep)}<span class="dv-kbd-hint"> (K)</span></span></button>' +
            '<button type="button" class="dv-btn dv-scrubber-next" data-scrubber-next="1"' + (traceState.currentPos >= maxPos ? " disabled" : "") + '><span>${jsSingle(t.nextStep)}<span class="dv-kbd-hint"> (J)</span></span>' + icon("arrowRight", 12) + '</button>' +
          '</div>' +
        '</div>' +
        '<div class="dv-scrubber-right">' +
          '<button type="button" class="dv-btn dv-scrubber-mode' + (traceState.focusMode ? " dv-btn-active" : "") + '" data-scrubber-mode="1" aria-pressed="' + (traceState.focusMode ? "true" : "false") + '">' + (traceState.focusMode ? "${jsDouble(t.focusCurrent)}" : "${jsDouble(t.expandAll)}") + '</button>' +
          '<button type="button" class="dv-btn dv-btn-primary dv-scrubber-play" data-scrubber-play="1">' + icon("play", 13) + '<span class="dv-play-full">${jsSingle(t.playSync)}</span><span class="dv-play-short">${jsSingle(t.playShort)}</span></button>' +
        '</div>' +
      '</div>' +
      '<section class="dv-diff-panel" id="dv-diff-panel" aria-live="polite">' +
        buildDiffPanelHtml(trace, activeRow, traceState.currentPos, maxPos) +
      '</section>' +
      mobileLanesHtml +
      '<section class="story-card">' +
        headHtml +
        rowsHtml +
      '</section>' +
      '<details class="formula" style="border-top:none;padding-top:0">' +
        '<summary>' + icon("chevronRight", 12) + '<span>${jsSingle(t.rawSourcePre)}' + esc(trace.source) + '${jsSingle(t.parenClose)}</span></summary>' +
        '<div class="formula-box">' + esc([trace.rawFormula ? "${jsDouble(t.targetFormula)}" + trace.rawFormula : "", "${jsDouble(t.keySteps)}" + rawSteps].filter(Boolean).join("\n")) + '</div>' +
      '</details>' +
    '</div>';

    if (focusPos !== null) {
      var targetRow = hostEl.querySelector('.swim-row[data-scrubber-pos="' + traceState.currentPos + '"]');
      if (targetRow) {
        var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        requestAnimationFrame(function () {
          targetRow.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
        });
      }
    }
  }

  function updateTraceStep(nextPos, scrollIntoView) {
    if (!traceState || !mountedHost) return;
    var maxPos = Math.max(0, traceState.playableIndices.length - 1);
    var clamped = Math.max(0, Math.min(maxPos, nextPos));
    traceState.currentPos = clamped;

    var counter = mountedHost.querySelector("#dv-step-counter");
    if (counter) counter.textContent = "${jsDouble(t.stepPre)}" + clamped + " / " + maxPos + "${jsDouble(t.stepPost)}";
    var range = mountedHost.querySelector("#dv-step-range");
    if (range) range.value = String(clamped);
    var stepSelect = mountedHost.querySelector("#dv-step-select");
    if (stepSelect) stepSelect.value = String(clamped);
    var prevBtn = mountedHost.querySelector("[data-scrubber-prev]");
    if (prevBtn) prevBtn.disabled = clamped <= 0;
    var nextBtn = mountedHost.querySelector("[data-scrubber-next]");
    if (nextBtn) nextBtn.disabled = clamped >= maxPos;

    var activeRow = traceState.trace.rows[traceState.playableIndices[clamped]] || null;
    var diffPanel = mountedHost.querySelector("#dv-diff-panel");
    if (diffPanel) {
      diffPanel.innerHTML = buildDiffPanelHtml(traceState.trace, activeRow, clamped, maxPos);
    }

    var rowEls = mountedHost.querySelectorAll(".swim-row[data-scrubber-pos]");
    var activeEl = null;
    for (var i = 0; i < rowEls.length; i++) {
      var el = rowEls[i];
      var pos = Number(el.dataset.scrubberPos);
      var isAct = pos === clamped;
      el.classList.toggle("dv-row-active", isAct);
      el.classList.toggle("dv-row-dim", traceState.focusMode && pos > clamped);
      el.classList.toggle("dv-row-past", traceState.focusMode && pos < clamped);
      el.setAttribute("aria-current", isAct ? "step" : "false");
      if (isAct) activeEl = el;
    }

    if (scrollIntoView && activeEl) {
      var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      activeEl.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    }
  }

  function bindHostEvents(hostEl) {
    if (!hostEl || hostEl.__ssotDeepBound) return;
    hostEl.__ssotDeepBound = true;

    hostEl.addEventListener("input", function (e) {
      if (e.target && e.target.id === "dv-step-range" && traceState) {
        updateTraceStep(Number(e.target.value), true);
      }
    });

    hostEl.addEventListener("change", function (e) {
      if (e.target && e.target.id === "dv-step-select" && traceState) {
        updateTraceStep(Number(e.target.value), true);
      }
    });

    hostEl.addEventListener("click", function (e) {
      var wiringTabBtn = e.target.closest("[data-wiring-tab]");
      if (wiringTabBtn) {
        e.preventDefault();
        e.stopPropagation();
        wiringSubTab = wiringTabBtn.dataset.wiringTab === "gherkin" ? "gherkin" : "overview";
        if (mountedDiagram && mountedHost && mountedDiagram.id.indexOf("wiring:") === 0) {
          renderWiringOverview(mountedDiagram, mountedHost);
        }
        return;
      }

      var copyGhBtn = e.target.closest("[data-copy-gherkin]");
      if (copyGhBtn) {
        e.preventDefault();
        e.stopPropagation();
        var card = copyGhBtn.closest("#node-gherkin") || mountedHost;
        var srcEl = card ? card.querySelector("[data-gherkin-source]") : null;
        var textToCopy = srcEl ? (srcEl.textContent || "") : "";
        if (textToCopy) {
          var markCopied = function () {
            var prev = copyGhBtn.textContent;
            copyGhBtn.textContent = "${jsDouble(t.ghCopied)}";
            setTimeout(function () { copyGhBtn.textContent = prev || "${jsDouble(t.ghCopy)}"; }, 1600);
          };
          if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
            navigator.clipboard.writeText(textToCopy).then(markCopied, function () {
              try {
                var ta = document.createElement("textarea");
                ta.value = textToCopy;
                ta.style.position = "fixed";
                ta.style.opacity = "0";
                document.body.appendChild(ta);
                ta.select();
                document.execCommand("copy");
                document.body.removeChild(ta);
                markCopied();
              } catch (_err) {}
            });
          } else {
            try {
              var ta2 = document.createElement("textarea");
              ta2.value = textToCopy;
              ta2.style.position = "fixed";
              ta2.style.opacity = "0";
              document.body.appendChild(ta2);
              ta2.select();
              document.execCommand("copy");
              document.body.removeChild(ta2);
              markCopied();
            } catch (_err2) {}
          }
        }
        return;
      }

      var tabBtn = e.target.closest("[data-deep-tab]");
      if (tabBtn) {
        e.preventDefault();
        e.stopPropagation();
        var nextTab = tabBtn.dataset.deepTab;
        if (mountedDiagram && mountedDiagram.id.indexOf("examples:") === 0 && nextTab !== "examples") {
          var modName = mountedDiagram.id.slice("examples:".length);
          var homeRoute = (isTheoryDiagram(mountedDiagram) ? "theory:" : "contract:") + modName;
          if (ctx.byId.has(homeRoute) && typeof ctx.go === "function") {
            pendingContractSubTab = nextTab;
            ctx.go(homeRoute, null, "replace", false);
            return;
          }
        }
        contractSubTab = nextTab;
        if (mountedDiagram && mountedHost) {
          if (isTheoryDiagram(mountedDiagram)) renderTheoryWorkspace(mountedDiagram, mountedHost);
          else renderContractWorkspace(mountedDiagram, mountedHost);
        }
        return;
      }

      var prevBtn = e.target.closest("[data-scrubber-prev]");
      if (prevBtn && traceState) {
        e.preventDefault();
        e.stopPropagation();
        updateTraceStep(traceState.currentPos - 1, true);
        return;
      }

      var nextBtn = e.target.closest("[data-scrubber-next]");
      if (nextBtn && traceState) {
        e.preventDefault();
        e.stopPropagation();
        updateTraceStep(traceState.currentPos + 1, true);
        return;
      }

      var modeBtn = e.target.closest("[data-scrubber-mode]");
      if (modeBtn && traceState) {
        e.preventDefault();
        e.stopPropagation();
        traceState.focusMode = !traceState.focusMode;
        modeBtn.classList.toggle("dv-btn-active", traceState.focusMode);
        modeBtn.setAttribute("aria-pressed", traceState.focusMode ? "true" : "false");
        modeBtn.textContent = traceState.focusMode ? "${jsDouble(t.focusCurrent)}" : "${jsDouble(t.expandAll)}";
        updateTraceStep(traceState.currentPos, false);
        return;
      }

      var playTraceBtn = e.target.closest("[data-scrubber-play]");
      if (playTraceBtn && traceState) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof ctx.startFlow === "function") {
          ctx.startFlow(traceState.trace.module, traceState.trace.target, Math.max(0, traceState.currentPos - 1));
        }
        return;
      }

      var startFlowBtn = e.target.closest("[data-start-flow]");
      if (startFlowBtn) {
        e.preventDefault();
        e.stopPropagation();
        var mod = startFlowBtn.dataset.startFlow;
        if (mod && typeof ctx.startFlow === "function") {
          ctx.startFlow(mod, null, 0);
        }
        return;
      }

      var locateBtn = e.target.closest("[data-locate-fqn]");
      if (locateBtn) {
        e.preventDefault();
        e.stopPropagation();
        if (typeof ctx.locateElement === "function") {
          ctx.locateElement(locateBtn.dataset.locateFqn);
        }
        return;
      }

      var foldBtn = e.target.closest("[data-fold-toggle]");
      if (foldBtn && traceState) {
        e.preventDefault();
        e.stopPropagation();
        var rIdx = Number(foldBtn.dataset.foldToggle);
        if (traceState.expandedFolds.has(rIdx)) traceState.expandedFolds.delete(rIdx);
        else traceState.expandedFolds.add(rIdx);
        if (mountedDiagram && mountedHost) renderTraceStoryboard(mountedDiagram, mountedHost);
        return;
      }

      if (e.target.closest("details, summary, a[href]")) return;

      var openTrigger = e.target.closest("[data-open]");
      if (openTrigger) {
        var dest = openTrigger.dataset.open;
        if (dest && ctx.byId.has(dest) && typeof ctx.go === "function") {
          e.preventDefault();
          e.stopPropagation();
          ctx.go(dest, openTrigger.dataset.openNode || null, "push");
          return;
        }
      }

      var stepRow = e.target.closest(".swim-row[data-scrubber-pos]");
      if (stepRow && traceState) {
        updateTraceStep(Number(stepRow.dataset.scrubberPos), false);
      }
    });

    hostEl.addEventListener("keydown", function (e) {
      if (e.key !== "Enter" && e.key !== " ") return;
      if (e.target.closest("details, summary, a[href], input, textarea, select")) return;
      var openTrigger = e.target.closest("[data-open]");
      if (openTrigger) {
        var dest = openTrigger.dataset.open;
        if (dest && ctx.byId.has(dest) && typeof ctx.go === "function") {
          e.preventDefault();
          e.stopPropagation();
          ctx.go(dest, openTrigger.dataset.openNode || null, "push");
          return;
        }
      }
      var locateBtn = e.target.closest("[data-locate-fqn]");
      if (locateBtn && typeof ctx.locateElement === "function") {
        e.preventDefault();
        e.stopPropagation();
        ctx.locateElement(locateBtn.dataset.locateFqn);
        return;
      }
      var stepRow = e.target.closest(".swim-row[data-scrubber-pos]");
      if (stepRow && traceState) {
        e.preventDefault();
        updateTraceStep(Number(stepRow.dataset.scrubberPos), false);
      }
    });
  }

  function mountSheet(diagram, hostEl, focusItem) {
    ensureStyles();
    mountedDiagram = diagram;
    mountedHost = hostEl;
    bindHostEvents(hostEl);
    traceState = null;

    if (!diagram || !hostEl) return;
    if (!ctx.wb) {
      hostEl.innerHTML = '<div class="sheet">' + (diagram.content && diagram.content.body ? diagram.content.body : "") + '</div>';
      return;
    }

    if (diagram.id.indexOf("contract:") === 0) {
      contractSubTab = pendingContractSubTab || "rules";
      pendingContractSubTab = null;
      renderContractWorkspace(diagram, hostEl);
      return;
    }
    if (diagram.id.indexOf("theory:") === 0) {
      contractSubTab = pendingContractSubTab === "types" || pendingContractSubTab === "gherkin" ? pendingContractSubTab : "rules";
      pendingContractSubTab = null;
      renderTheoryWorkspace(diagram, hostEl);
      return;
    }
    if (diagram.id.indexOf("examples:") === 0) {
      contractSubTab = "examples";
      if (isTheoryDiagram(diagram)) renderTheoryWorkspace(diagram, hostEl);
      else renderContractWorkspace(diagram, hostEl);
      return;
    }
    if (diagram.id === "wirings") {
      renderWiringsIndex(diagram, hostEl);
      return;
    }
    if (diagram.id.indexOf("wiring:") === 0) {
      wiringSubTab = "overview";
      renderWiringOverview(diagram, hostEl);
      return;
    }
    if (diagram.id.indexOf("trace:") === 0) {
      renderTraceStoryboard(diagram, hostEl, focusItem || null);
      return;
    }
    hostEl.innerHTML = '<div class="sheet">' + (diagram.content && diagram.content.body ? diagram.content.body : "") + '</div>';
  }

  function focusSelector(selector) {
    if (!mountedHost || !selector) return false;
    var el = null;
    try {
      el = mountedHost.querySelector(selector);
    } catch (err) {
      el = null;
    }
    if (!el && traceState && mountedDiagram && mountedDiagram.id.indexOf("trace:") === 0) {
      var stepMatch = String(selector).match(/step[:\-](\d+)/);
      if (stepMatch) {
        var fallbackPos = resolveTraceFocusPos(traceState.trace.rows, traceState.playableIndices, "step:" + stepMatch[1]);
        if (fallbackPos !== null) {
          el = mountedHost.querySelector('.swim-row[data-scrubber-pos="' + fallbackPos + '"]');
        }
      }
    }
    if (!el && mountedDiagram && mountedDiagram.id.indexOf("theory:") === 0) {
      if ((selector === "#node-gherkin" || selector.indexOf("gherkin") >= 0) && contractSubTab !== "gherkin") {
        contractSubTab = "gherkin";
        renderTheoryWorkspace(mountedDiagram, mountedHost);
      } else if ((selector.indexOf("#node-type-") === 0 || selector.indexOf("type:") >= 0) && contractSubTab !== "rules") {
        contractSubTab = "rules";
        renderTheoryWorkspace(mountedDiagram, mountedHost);
      } else if ((selector.indexOf("#node-") === 0 || selector.indexOf("data-node=") >= 0) && contractSubTab !== "rules") {
        contractSubTab = "rules";
        renderTheoryWorkspace(mountedDiagram, mountedHost);
      }
      try {
        el = mountedHost.querySelector(selector);
      } catch (err3) {
        return false;
      }
    }
    if (!el && mountedDiagram && (mountedDiagram.id.indexOf("contract:") === 0 || mountedDiagram.id.indexOf("examples:") === 0)) {
      var rerender = isTheoryDiagram(mountedDiagram) ? renderTheoryWorkspace : renderContractWorkspace;
      if ((selector === "#node-gherkin" || selector.indexOf("gherkin") >= 0) && contractSubTab !== "gherkin") {
        contractSubTab = "gherkin";
        rerender(mountedDiagram, mountedHost);
      } else if ((selector.indexOf("#node-port-") === 0 || selector.indexOf("port:") >= 0) && contractSubTab !== "examples") {
        contractSubTab = "examples";
        rerender(mountedDiagram, mountedHost);
      } else if ((selector.indexOf("#node-") === 0 || selector.indexOf("data-node=") >= 0) && contractSubTab !== "rules") {
        contractSubTab = "rules";
        rerender(mountedDiagram, mountedHost);
      }
      try {
        el = mountedHost.querySelector(selector);
      } catch (err2) {
        return false;
      }
    }
    if (!el && mountedDiagram && mountedDiagram.id.indexOf("wiring:") === 0) {
      if ((selector === "#node-gherkin" || selector.indexOf("gherkin") >= 0) && wiringSubTab !== "gherkin") {
        wiringSubTab = "gherkin";
        renderWiringOverview(mountedDiagram, mountedHost);
      }
      try {
        el = mountedHost.querySelector(selector);
      } catch (err4) {
        return false;
      }
    }
    if (!el) return false;
    if (traceState && el.dataset && el.dataset.scrubberPos !== undefined) {
      updateTraceStep(Number(el.dataset.scrubberPos), true);
    } else {
      var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "center" });
    }
    el.classList.remove("dv-flash");
    void el.offsetWidth;
    el.classList.add("dv-flash");
    return true;
  }

  function onKeydown(e) {
    if (!traceState || !mountedDiagram || mountedDiagram.id.indexOf("trace:") !== 0) return false;
    if (e.metaKey || e.ctrlKey || e.altKey) return false;
    var tag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (e.target && e.target.isContentEditable)) return false;

    if (e.key === "j" || e.key === "J" || e.key === "ArrowDown") {
      e.preventDefault();
      updateTraceStep(traceState.currentPos + 1, true);
      return true;
    }
    if (e.key === "k" || e.key === "K" || e.key === "ArrowUp") {
      e.preventDefault();
      updateTraceStep(traceState.currentPos - 1, true);
      return true;
    }
    if (e.key === "Home") {
      e.preventDefault();
      updateTraceStep(0, true);
      return true;
    }
    if (e.key === "End") {
      e.preventDefault();
      updateTraceStep(Math.max(0, traceState.playableIndices.length - 1), true);
      return true;
    }
    return false;
  }

  function remountSheet(diagram, hostEl) {
    var keepWiring = wiringSubTab;
    pendingContractSubTab = contractSubTab;
    mountSheet(diagram, hostEl);
    if (diagram && ctx.wb && diagram.id.indexOf("wiring:") === 0 && keepWiring !== "overview") {
      wiringSubTab = keepWiring;
      renderWiringOverview(diagram, hostEl);
    }
  }

  return {
    mountSheet: mountSheet,
    remountSheet: remountSheet,
    renderDeepView: mountSheet,
    focusSelector: focusSelector,
    onKeydown: onKeydown
  };
}
`;
}
