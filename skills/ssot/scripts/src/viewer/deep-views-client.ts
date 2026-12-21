import type { Locale } from "../locale";
import { jsDouble, jsSingle } from "./js-literal";
import type { GherkinStepKeyword } from "./types";
import { humanGherkinStep, humanPoKind, pageTitles, uiTerms } from "./ui-terms";

const PO_KIND_KEYS = [
  "FUNC_POST_CONDITION",
  "OP_POST_CONDITION",
  "OP_SATISFIABILITY",
  "FUNC_SATISFIABILITY",
  "STATE_INVARIANT",
  "STATE_INIT",
  "TYPE_INVARIANT",
  "INVARIANT",
  "SUB_TYPE",
  "MAP_APPLY",
  "MAP_COMPATIBLE",
  "MAP_COMPOSE",
  "MAP_ITERATE",
  "MAP_SEQ_OF_COMPATIBLE",
  "MAP_SET_OF_COMPATIBLE",
  "SEQ_APPLY",
  "CASES_EXHAUSTIVE",
  "NON_EMPTY_SET",
  "NON_EMPTY_SEQ",
  "NON_ZERO",
  "FINITE_SET",
  "FINITE_MAP",
  "UNIQUE_EXISTENCE",
  "FUNC_APPLY",
  "RECURSIVE",
  "LET_BE_EXISTS",
  "VALUE_BINDING",
  "TUPLE_SELECT",
] as const;

const GHERKIN_STEP_KEYS: readonly GherkinStepKeyword[] = ["Given", "When", "Then", "And", "But"];

const ZH = {
  comma: "，",
  semicolon: "；",
  enumComma: "、",
  colon: "：",
  period: "。",
  sample: "抽样验证",
  explainStale: "说明待更新",
  explainMissing: uiTerms("zh").common.explainSync.missing,
  explainFresh: uiTerms("zh").common.explainSync.fresh,
  poExploded: uiTerms("zh").verification.exploded.label,
  poFailed: uiTerms("zh").verification.failed.label,
  poDefined: uiTerms("zh").verification.none.label,
  poAllProven: uiTerms("zh").verification.provable.label,
  poSampled: uiTerms("zh").verification.sampled.label,
  poFailuresPre: "自动核验发现 ",
  poFailuresPost: " 处规则冲突",
  poExplodedPre: "自动核验有 ",
  poExplodedPost: " 项搜索范围超限（未发现冲突）",
  poCounterexample: "冲突反例：",
  sampleAccepted: "：命中 ",
  sampleRejected: " 次 / 排除 ",
  sampleTail: " 次",
  kindBehavior: "正常行为",
  kindRefusal: "拒绝调用",
  kindForbidden: "禁止错误",
  kindInvariant: "数据一致性",
  kindLaw: "通用恒等规则",
  kindWitness: "关键场景",
  kindViolation: "红线冲突",
  kindScenario: "场景",
  ghStaleItem: "对应规则已变更，说明待更新",
  openSwimlane: "查看流程回放",
  ghEmpty: "当前模块暂无可展示的业务验收场景。",
  ghAuthoredStale: "定制验收场景 · 待更新",
  ghAuthoredFresh: "定制验收场景 · 已同步",
  ghDerived: "自动生成验收场景",
  ghBackground: "共同前提",
  ghRuleBadge: "规则",
  ghRuleStale: "含待更新项",
  ghCopy: "复制 .feature",
  ghOpenTab: "独立场景视图",
  ghRawSummary: "查看标准验收脚本（.feature）",
  ghTitle: "业务验收场景",
  ghRulesPre: "",
  ghRulesPost: " 条规则 / ",
  ghScenariosPost: " 个场景",
  invTitleDefault: "数据一致性规则（每一步数据必须同时满足）",
  invClausesPre: "查看逐条规则明细（",
  invClausesPost: " 条）",
  stateTitle: "模块数据与一致性规则",
  readTag: "读 ",
  writeTag: "写 ",
  opDescription: "业务说明：",
  prePrefix: "调用前提：",
  preUnrestricted: "无额外调用前提，数据合法时均可调用。",
  postPrefix: "结果承诺：",
  postUnrestricted: "仅声明接口输入输出边界，未在此处限制内部实现细节。",
  clausesFold: "查看逐条调用前提与结果承诺",
  companionText: "查看具体输入输出示例、拒绝调用示例与禁止错误示例",
  companionCue: "查看操作示例 ",
  opsHeading: (n: string, fns: string): string => `${jsSingle("对外提供的 ")}' + ${n} + '${jsSingle(" 个")}' + (${fns} ? "${jsDouble("计算规则")}" : "${jsDouble("业务操作")}") + '`,
  opsEmpty: "本模块未对外提供业务操作或计算规则。",
  rawSummary: uiTerms("zh").common.rawDetailsSummary,
  exNotGenerated: "未生成示例：",
  exNoneYet: "本操作暂未生成具体示例。",
  colWhen: "当前情况",
  colCall: "发起调用",
  colResult: "返回结果",
  exNoAllowed: "在有限示例范围内未找到允许的结果",
  unchangedMark: "（不变）",
  optionPre: "允许结果 ",
  optionPost: "：",
  exAlwaysHolds: "在有限示例范围内总能满足",
  exNoWrong: "在有限示例范围内无单独反例",
  exAllowedTheory: "规则允许的结果（→ 表示对照关系）",
  exAllowedContract: "业务规则允许的结果（黄色高亮为改写后的新值，→ 表示对照关系）",
  exNoCases: "无具体示例记录",
  exRefusalTitle: "什么时候不允许调用（调用前提）",
  exUnrestricted: "无额外调用前提：数据合法时均可调用。",
  exWrongTitle: "绝不允许的错误结果（结果承诺）",
  exExplicit: "固定计算规则：结果由输入唯一确定。",
  exNoPost: "未对输出做额外限制。",
  exRawSummary: uiTerms("zh").common.rawDetailsSummary,
  exNoInvViolation: "在有限示例范围内未找到违反规则的数据组合",
  invCounterTitle: "数据一致性反例（绝不允许出现的数据组合）",
  invRawSummary: uiTerms("zh").common.rawDetailsSummary,
  theoryNoFns: "本模块没有对外提供的计算规则。",
  importedFrom: "引自 ",
  typeState: "模块数据",
  typeType: "数据类型",
  shapeRecord: "结构字段",
  shapeUnion: "多选一类型",
  shapeQuote: "固定枚举项",
  shapeAlias: "类型别名",
  invariantLabel: "取值规则：",
  typeSamplePre: "（抽样验证：命中 ",
  parenOpen: "（",
  parenClose: "）",
  refTypes: "引用类型：",
  typesTitlePre: "数据结构与跨模块引用（",
  typesDesc: "列出本模块定义的数据类型、模块数据结构以及引用的外部模块数据类型。",
  typesEmpty: "本模块未定义具名数据类型。",
  accessWrite: "写",
  accessRead: "读",
  accessReadWrite: "读写",
  accessNone: "无数据访问",
  accessFromExt: "数据访问：",
  accessFromBody: "规则推导：",
  exported: "公开",
  internal: "内部",
  accessTitle: "数据读写权限矩阵",
  accessDesc: "展示每个业务操作对各模块数据字段的读取（读）与改写（写）权限边界。",
  accessOpCol: "业务操作",
  accessNoOps: uiTerms("zh").common.accessNoOps,
  ownerComponent: "所属组件：",
  dependsOn: "引用规则：",
  importedByLabel: "被引用：",
  tabsAria: "业务规则视图切换",
  tabRules: "规则总览",
  tabGherkin: "验收场景",
  tabExamples: "操作示例",
  tabTypes: "数据结构与读写权限",
  contractBadge: uiTerms("zh").modelTree.moduleRules,
  theoryTypesTitlePre: "数据类型与取值规则（",
  theoryTypesDesc: "定义跨模块共用的数据结构与取值规则（不含可变模块数据）。",
  fnSemantics: "业务说明：",
  fnPre: "调用前提：",
  fnPost: "结果承诺：",
  fnReduction: "计算方式：",
  fnPureDef: "固定计算规则（相同输入始终得出相同结果）。",
  lawPre: "适用前提：",
  lawRawSummary: uiTerms("zh").common.rawDetailsSummary,
  lawsTitlePre: "通用恒等规则（",
  lawsTitlePost: " 条）",
  lawsDesc: "对任意合法输入始终成立的通用业务规则，由自动核验引擎持续抽样检查。",
  valuesTitlePre: "固定配置与常量（",
  theoryCompanionText: "查看计算规则的具体输入与结果、拒绝输入示例与错误结果示例",
  theoryCompanionCue: "查看计算示例 ",
  fnsTitlePre: "计算规则（",
  fnsEmpty: "本模块未对外提供额外计算规则。",
  theoryRawSummary: uiTerms("zh").common.rawDetailsSummary,
  theoryDependsOn: "引用共享规则：",
  theoryImportedBy: "被以下模块引用：",
  theoryTabsAria: "共享业务规则视图切换",
  theoryTabRules: "规则总览",
  theoryTabExamples: "计算示例",
  theoryTabTypes: "数据结构",
  theoryBadge: uiTerms("zh").modelTree.sharedRules,
  wStPending: "待补充参与者配置",
  wStViolation: "触发红线冲突",
  wStPassed: "红线规则全部通过",
  contractChip: "业务模块：",
  wStepsPre: "",
  wStepsPost: " 个步骤",
  wSafetyPre: "",
  wSafetyPost: " 条红线规则",
  wTargetsPre: "",
  wTargetsPost: " 个关键场景",
  playOnCanvas: "在画布播放流程",
  openViolation: "查看违规回放",
  openWiring: "查看协作流程",
  wiringsTitle: pageTitles("zh").wirings,
  wiringsLead: "每条协作流程围绕一个具体的并发或故障风险展开，可在架构图画布逐步回放，或查看参与者步骤、业务红线规则与流程回放。",
  wiringsBadge: pageTitles("zh").wirings,
  wiringsCountPre: "共 ",
  wiringsCountPost: " 条协作流程",
  passedPost: " 通过",
  violatedPost: " 冲突",
  pendingPost: " 待推演",
  wiringsEmpty: "当前设计暂无多方协作流程。",
  setupTitle: "如何启用自动推演与流程回放：",
  setupBody: "补充本流程各参与者的动作归属配置并保存设计，系统将自动运行推演并生成流程回放。",
  crashRestart: "（会崩溃重启）",
  callPre: "调用 ",
  readPre: "读取 ",
  callDotTitle: "调用业务规则模块",
  trackPre: "路径 ",
  trackStepsPre: "",
  trackStepsPost: " 步",
  crashTitle: "异常与崩溃（随时可能发生）：",
  processCrash: "进程崩溃重启",
  safetyPassed: "推演未发现冲突",
  pendingSim: "待推演",
  safetyDescDefault: "必须在协作流程的每一步中持续成立。",
  quintRaw: uiTerms("zh").common.rawDetailsSummary,
  openStoryboard: "查看场景回放",
  maxSteps: "步数上限：",
  targetMissed: uiTerms("zh").common.notReproduced,
  targetMissedDetail: "推演未复现 · 查看条件",
  targetPendingDetail: "待推演 · 查看条件",
  overallNotSim: "尚未推演",
  overallViolation: "触发红线冲突 · 查看违规回放",
  overallPassed: "全部红线规则通过推演",
  wiringTabsAria: "协作流程视图切换",
  wiringTabOverview: "协作流程与红线",
  rolesTitle: "参与者与协作步骤",
  rolesDesc: "按业务路径拆解每一步由谁执行、调用哪个业务规则模块；点击任意模块标签可查看其详细规则。",
  safetyTitlePre: `${uiTerms("zh").common.businessRedLine}（`,
  safetyTitlePost: " 条）",
  safetySimulated: "已由自动推演引擎在每一步持续检查。",
  safetyNotSimulated: "以下业务红线规则已记录，补充参与者配置后将自动执行推演核验。",
  safetyEmpty: "本流程未声明业务红线规则。",
  targetsLabelPre: "关键业务场景（",
  targetsSimulated: "点击已复现的场景进入交互回放",
  targetsNotSim: "点击展开各场景的目标条件",
  concernLabel: "核心关注风险：",
  wiringsBack: pageTitles("zh").wirings,
  playHighlight: "在架构图画布上逐步高亮此流程",
  initialStep: "初始状态（第 0 步）",
  stepPre: "第 ",
  stepPost: " 步",
  restartStepPost: " 步 · 进程崩溃重启",
  keyStepMid: " 步（关键步 ",
  allInitial: "所有参与者与业务模块处于初始状态",
  crashRestartPre: " 崩溃重启（第 ",
  crashRestartMid: " 次运行 → 第 ",
  crashRestartPost: " 次运行）",
  processRestart: "进程重启",
  callWord: " 调用 ",
  commaReturns: "，返回 ",
  noStateChange: "本步未改动关键模块数据。",
  changedPre: "变动 ",
  changedPost: " 项数据",
  initialState: "初始状态",
  crashRestartTag: "崩溃重启",
  callFallback: "调用",
  stepFallback: "步骤",
  lanesAria: "参与泳道",
  stepCol: "步",
  laneContract: uiTerms("zh").common.businessModule,
  laneParticipant: "参与者",
  keyState: "关键数据变化",
  keyStateSub: "黄色高亮为本步变更",
  foldPre: "已折叠 ",
  foldMid: " 步无关步骤（",
  foldPost: "） · 点击",
  collapse: "收起",
  expand: "展开",
  beforeChange: "变更前：",
  restartRunPre: " 崩溃重启（第 ",
  restartRunMid: " 次运行 → 第 ",
  restartRunPost: " 次运行）",
  actorRunPre: "（第 ",
  actorRunPost: " 次运行）",
  crashNoteOpen: "（",
  crashNoteClose: "）",
  processRestartParen: "（进程重启）",
  returnsLabel: "返回：",
  recvPre: "收到来自「",
  recvMid: "」的消息：",
  inFlight: "仍在网络中尚未送达：",
  violationEnd: "违规终点 · 触发红线冲突",
  targetReached: "复现目标场景",
  traceGhTitle: "验收场景剧本",
  traceGhDesc: "由本条最短复现路径导出，与下方每一步执行过程严格一一对应。",
  backToWiring: "返回协作流程",
  violationStoryBadge: "违规回放 · 触发业务红线冲突",
  witnessStoryBadge: "场景回放 · 已复现",
  focusLabel: "聚焦对象：",
  foldedTotalPre: "包含 ",
  foldedTotalPost: " 步可展开的折叠步骤",
  scrubberAria: "流程回放控制",
  rangeAria: "拖动定位回放步骤",
  selectAria: "选择回放步骤",
  prevStep: "上一步",
  nextStep: "下一步",
  focusCurrent: uiTerms("zh").common.focusCurrentStep,
  expandAll: uiTerms("zh").common.showAllClearly,
  playSync: "在架构图画布同步播放",
  playShort: "画布播放",
  rawSourcePre: `${uiTerms("zh").common.rawDetailsSummary}（`,
  targetFormula: "目标条件：",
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
  sample: "Sampled",
  explainStale: "Note outdated",
  explainMissing: uiTerms("en").common.explainSync.missing,
  explainFresh: uiTerms("en").common.explainSync.fresh,
  poExploded: uiTerms("en").verification.exploded.label,
  poFailed: uiTerms("en").verification.failed.label,
  poDefined: uiTerms("en").verification.none.label,
  poAllProven: uiTerms("en").verification.provable.label,
  poSampled: uiTerms("en").verification.sampled.label,
  poFailuresPre: "Rule conflicts found: ",
  poFailuresPost: "",
  poExplodedPre: "Search range exceeded (no conflict found): ",
  poExplodedPost: "",
  poCounterexample: "Counterexample: ",
  sampleAccepted: ": ",
  sampleRejected: " matched / ",
  sampleTail: " excluded",
  kindBehavior: "Normal behavior",
  kindRefusal: "Refused call",
  kindForbidden: "Forbidden mistake",
  kindInvariant: "Data consistency",
  kindLaw: "Always-true rule",
  kindWitness: "Key scenario",
  kindViolation: "Red-line conflict",
  kindScenario: "Scenario",
  ghStaleItem: "Rule changed since note was written",
  openSwimlane: "View replay",
  ghEmpty: "This module has no acceptance scenarios to show yet.",
  ghAuthoredStale: "Custom scenarios · needs update",
  ghAuthoredFresh: "Custom scenarios · synced",
  ghDerived: "Auto-derived scenarios",
  ghBackground: "Shared prerequisites",
  ghRuleBadge: "Rule",
  ghRuleStale: "Has outdated items",
  ghCopy: "Copy .feature",
  ghOpenTab: "Open scenarios view",
  ghRawSummary: "View standard .feature script",
  ghTitle: "Acceptance scenarios",
  ghRulesPre: "Rules: ",
  ghRulesPost: " · Scenarios: ",
  ghScenariosPost: "",
  invTitleDefault: "Data consistency rules (stored data must satisfy all of them)",
  invClausesPre: "Show individual rule details (",
  invClausesPost: ")",
  stateTitle: "Stored data and consistency rules",
  readTag: "Reads ",
  writeTag: "Writes ",
  opDescription: "Business note: ",
  prePrefix: "Call prerequisites: ",
  preUnrestricted: "No extra prerequisites; callable whenever stored data is valid.",
  postPrefix: "Guaranteed outcome: ",
  postUnrestricted: "Only the signature and boundary are declared; internal details are not constrained here.",
  clausesFold: "Show individual prerequisites and guaranteed outcomes",
  companionText: "See concrete input/output examples, refused-call examples and forbidden-error examples",
  companionCue: "View operation examples ",
  opsHeading: (n: string, fns: string): string => `' + (${fns} ? "Exported calculation rules" : "Exported business operations") + ' (' + ${n} + ')`,
  opsEmpty: "This module exports no business operations or calculation rules.",
  rawSummary: uiTerms("en").common.rawDetailsSummary,
  exNotGenerated: "No examples generated: ",
  exNoneYet: "No concrete examples have been generated for this operation yet.",
  colWhen: "Situation",
  colCall: "Call",
  colResult: "Result",
  exNoAllowed: "No allowed outcome found within the example range",
  unchangedMark: " (unchanged)",
  optionPre: "allowed outcome ",
  optionPost: ": ",
  exAlwaysHolds: "Always satisfied within the example range",
  exNoWrong: "No standalone counterexample within the example range",
  exAllowedTheory: "Allowed outcomes (→ maps a key to a value)",
  exAllowedContract: "Allowed outcomes (yellow marks rewritten values; → maps a key to a value)",
  exNoCases: "No concrete examples recorded",
  exRefusalTitle: "When the call is refused (call prerequisites)",
  exUnrestricted: "No extra prerequisites: callable whenever stored data is valid.",
  exWrongTitle: "Forbidden wrong outcomes (guaranteed outcome)",
  exExplicit: "Fixed calculation rule: the result is uniquely determined by the inputs.",
  exNoPost: "No extra constraint on the output.",
  exRawSummary: uiTerms("en").common.rawDetailsSummary,
  exNoInvViolation: "No violating data combination found within the example range",
  invCounterTitle: "Data consistency counterexamples (combinations that must never occur)",
  invRawSummary: uiTerms("en").common.rawDetailsSummary,
  theoryNoFns: "This module exports no calculation rules.",
  importedFrom: "From ",
  typeState: "Stored data",
  typeType: "Data type",
  shapeRecord: "Record",
  shapeUnion: "One of",
  shapeQuote: "Fixed option",
  shapeAlias: "Type alias",
  invariantLabel: "Value rules: ",
  typeSamplePre: "(Sampled: ",
  parenOpen: " (",
  parenClose: ")",
  refTypes: "References: ",
  typesTitlePre: "Data types and cross-module references (",
  typesDesc: "Lists the data types and stored data structure this module defines, plus external data types it references.",
  typesEmpty: "This module defines no named data types.",
  accessWrite: "Write",
  accessRead: "Read",
  accessReadWrite: "Read/write",
  accessNone: "No data access",
  accessFromExt: "Data access: ",
  accessFromBody: "Inferred from rules: ",
  exported: "Public",
  internal: "Internal",
  accessTitle: "Data read/write permissions",
  accessDesc: "Shows which stored data fields each operation reads (Read) and writes (Write).",
  accessOpCol: "Operation",
  accessNoOps: uiTerms("en").common.accessNoOps,
  ownerComponent: "Component: ",
  dependsOn: "References rules:",
  importedByLabel: "Referenced by:",
  tabsAria: "Business rules views",
  tabRules: "Rules",
  tabGherkin: "Acceptance scenarios",
  tabExamples: "Operation examples",
  tabTypes: "Data types & permissions",
  contractBadge: uiTerms("en").modelTree.moduleRules,
  theoryTypesTitlePre: "Data types and value rules (",
  theoryTypesDesc: "Defines shared data structures and value rules used across modules (no mutable stored data).",
  fnSemantics: "Business note: ",
  fnPre: "Call prerequisites: ",
  fnPost: "Guaranteed outcome: ",
  fnReduction: "Calculation mode: ",
  fnPureDef: "Fixed calculation rule (same inputs always produce the same output).",
  lawPre: "Applies when: ",
  lawRawSummary: uiTerms("en").common.rawDetailsSummary,
  lawsTitlePre: "Always-true rules (",
  lawsTitlePost: ")",
  lawsDesc: "General business rules that must hold for all valid inputs, continuously checked by automated sampling.",
  valuesTitlePre: "Constants (",
  theoryCompanionText: "See concrete inputs and results, refused-input examples and forbidden-result examples",
  theoryCompanionCue: "View calculation examples ",
  fnsTitlePre: "Calculation rules (",
  fnsEmpty: "This module exports no additional calculation rules.",
  theoryRawSummary: uiTerms("en").common.rawDetailsSummary,
  theoryDependsOn: "References shared rules:",
  theoryImportedBy: "Referenced by:",
  theoryTabsAria: "Shared rules views",
  theoryTabRules: "Rules",
  theoryTabExamples: "Calculation examples",
  theoryTabTypes: "Data types",
  theoryBadge: uiTerms("en").modelTree.sharedRules,
  wStPending: "Participant config missing",
  wStViolation: "Red-line conflict",
  wStPassed: "All red-line rules passed",
  contractChip: "Module: ",
  wStepsPre: "Steps: ",
  wStepsPost: "",
  wSafetyPre: "Red-line rules: ",
  wSafetyPost: "",
  wTargetsPre: "Key scenarios: ",
  wTargetsPost: "",
  playOnCanvas: "Play flow on canvas",
  openViolation: "View violation replay",
  openWiring: "Open collaboration flow",
  wiringsTitle: pageTitles("en").wirings,
  wiringsLead: "Each collaboration flow centers on one concrete concurrency or crash risk. Replay it step by step on the architecture canvas, or open its participant steps, red-line rules and flow replays.",
  wiringsBadge: pageTitles("en").wirings,
  wiringsCountPre: "Flows: ",
  wiringsCountPost: "",
  passedPost: " passed",
  violatedPost: " conflict",
  pendingPost: " not simulated",
  wiringsEmpty: "This design has no collaboration flows yet.",
  setupTitle: "How to enable automatic simulation and replays: ",
  setupBody: "Assign participant ownership for the flow's actions and save the design to generate automatic replays.",
  crashRestart: " (may crash and restart)",
  callPre: "Calls ",
  readPre: "Reads ",
  callDotTitle: "Calls module business rules",
  trackPre: "Path ",
  trackStepsPre: "Steps: ",
  trackStepsPost: "",
  crashTitle: "Faults and crashes (may happen at any time): ",
  processCrash: "Process crash & restart",
  safetyPassed: "No conflict found",
  pendingSim: "Not simulated",
  safetyDescDefault: "Must hold at every step of the flow.",
  quintRaw: uiTerms("en").common.rawDetailsSummary,
  openStoryboard: "View scenario replay",
  maxSteps: "Step limit: ",
  targetMissed: uiTerms("en").common.notReproduced,
  targetMissedDetail: "Not reproduced · view condition",
  targetPendingDetail: "Not simulated · view condition",
  overallNotSim: "Not simulated yet",
  overallViolation: "Red-line conflict · view violation replay",
  overallPassed: "All red-line rules passed",
  wiringTabsAria: "Collaboration flow views",
  wiringTabOverview: "Flow and red-line rules",
  rolesTitle: "Participants and collaboration steps",
  rolesDesc: "Breaks each business path into steps showing who acts and which rule module is called; click a module tag to open it.",
  safetyTitlePre: `${uiTerms("en").common.businessRedLine}s (`,
  safetyTitlePost: ")",
  safetySimulated: "Continuously checked at every step by the simulation engine.",
  safetyNotSimulated: "These red-line rules are recorded; automatic simulation runs once participant assignments are configured.",
  safetyEmpty: "This flow declares no red-line rules.",
  targetsLabelPre: "Key business scenarios (",
  targetsSimulated: "click a reproduced scenario to open its interactive replay",
  targetsNotSim: "click a scenario to see its target condition",
  concernLabel: "Core risk: ",
  wiringsBack: pageTitles("en").wirings,
  playHighlight: "Highlight this flow step by step on the architecture canvas",
  initialStep: "Initial state (step 0)",
  stepPre: "Step ",
  stepPost: "",
  restartStepPost: " · process crash and restart",
  keyStepMid: " (key step ",
  allInitial: "All participants and business modules are in their initial state",
  crashRestartPre: " crashed and restarted (Run #",
  crashRestartMid: " → Run #",
  crashRestartPost: ")",
  processRestart: "Process restart",
  callWord: " calls ",
  commaReturns: ", returns ",
  noStateChange: "This step changes no key stored data column.",
  changedPre: "Data changes: ",
  changedPost: "",
  initialState: "Initial state",
  crashRestartTag: "Crash & restart",
  callFallback: "Call",
  stepFallback: "Step",
  lanesAria: "Participant lanes",
  stepCol: "Step",
  laneContract: uiTerms("en").common.businessModule,
  laneParticipant: "Participant",
  keyState: "Key data changes",
  keyStateSub: "Yellow marks this step's changes",
  foldPre: "Unrelated steps folded: ",
  foldMid: " (",
  foldPost: ") · click to ",
  collapse: "collapse",
  expand: "expand",
  beforeChange: "Before: ",
  restartRunPre: " crashed and restarted (Run #",
  restartRunMid: " → Run #",
  restartRunPost: ")",
  actorRunPre: " (Run #",
  actorRunPost: ")",
  crashNoteOpen: " (",
  crashNoteClose: ")",
  processRestartParen: " (process restart)",
  returnsLabel: "Returns: ",
  recvPre: "Message from “",
  recvMid: "”: ",
  inFlight: "Still in the network, not delivered: ",
  violationEnd: "Violation end · red-line conflict",
  targetReached: "Target scenario reproduced",
  traceGhTitle: "Acceptance scenario script",
  traceGhDesc: "Derived from this shortest replay path; each step matches one row below.",
  backToWiring: "Back to collaboration flow",
  violationStoryBadge: "Violation replay · red-line conflict triggered",
  witnessStoryBadge: "Scenario replay · reproduced",
  focusLabel: "Focus: ",
  foldedTotalPre: "Folded steps you can expand: ",
  foldedTotalPost: "",
  scrubberAria: "Replay playback controls",
  rangeAria: "Drag to move through replay steps",
  selectAria: "Choose a replay step",
  prevStep: "Previous",
  nextStep: "Next",
  focusCurrent: uiTerms("en").common.focusCurrentStep,
  expandAll: uiTerms("en").common.showAllClearly,
  playSync: "Play in sync on the architecture canvas",
  playShort: "Play on canvas",
  rawSourcePre: `${uiTerms("en").common.rawDetailsSummary} (`,
  targetFormula: "Target condition: ",
  keySteps: "Key steps: ",
  ghCopied: "Copied .feature",
  patchRemoved: "Before",
  patchAdded: "After",
};

const TEXT: { readonly [L in Locale]: typeof ZH } = { zh: ZH, en: EN };

export function deepViewsClientJs(locale: Locale): string {
  const t = TEXT[locale];
  const poKindMapJson = JSON.stringify(Object.fromEntries(PO_KIND_KEYS.map((k) => [k, humanPoKind(locale, k)])));
  const poKindFallback = humanPoKind(locale, "__FALLBACK__");
  const gherkinStepMapJson = JSON.stringify(Object.fromEntries(GHERKIN_STEP_KEYS.map((k) => [k, humanGherkinStep(locale, k)])));
  return String.raw`
function createDeepViewsController(ctx) {
  var PO_KIND_MAP = ${poKindMapJson};
  var PO_KIND_FALLBACK = "${jsDouble(poKindFallback)}";
  var GHERKIN_STEP_MAP = ${gherkinStepMapJson};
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

  function humanPoKindLabel(kind) {
    var k = String(kind || "").trim().toUpperCase().replace(/[\s-]+/g, "_");
    return PO_KIND_MAP[k] || PO_KIND_FALLBACK;
  }

  function shapeKindLabel(kind) {
    if (kind === "record") return "${jsDouble(t.shapeRecord)}";
    if (kind === "union") return "${jsDouble(t.shapeUnion)}";
    if (kind === "quote") return "${jsDouble(t.shapeQuote)}";
    return "${jsDouble(t.shapeAlias)}";
  }

  function poBadgeInfo(list) {
    var arr = list || [];
    var failed = arr.filter(function (o) { return o.status === "FAILED"; });
    var exploded = arr.filter(function (o) { return o.status === "EXPLODED" || o.status === "TIMEOUT"; });
    var provable = arr.filter(function (o) { return o.status === "PROVABLE"; });
    var maybe = arr.filter(function (o) { return o.status === "MAYBE"; });
    if (failed.length > 0) {
      return { text: "${jsDouble(t.poFailed)} (" + failed.length + ")", cls: "badge-danger", failed: failed, exploded: exploded };
    }
    if (exploded.length > 0) {
      return { text: "${jsDouble(t.poExploded)} (" + exploded.length + ")", cls: "badge-warn", failed: [], exploded: exploded };
    }
    if (arr.length === 0) return { text: "${jsDouble(t.poDefined)}", cls: "badge-neutral", failed: [], exploded: [] };
    if (provable.length === arr.length) return { text: "${jsDouble(t.poAllProven)} (" + provable.length + ")", cls: "badge-ok", failed: [], exploded: [] };
    return { text: "${jsDouble(t.poSampled)} (" + (provable.length + maybe.length) + "/" + arr.length + ")", cls: "badge-ok", failed: [], exploded: [] };
  }

  function formatCounterexample(ce) {
    if (!ce || typeof ce !== "object") return "";
    var keys = Object.keys(ce);
    if (keys.length === 0) return "";
    return keys.map(function (k) { return k + " = " + ce[k]; }).join("${jsDouble(t.comma)}");
  }

  function renderPOFailures(failedList, explodedList) {
    var blocks = [];
    if (failedList && failedList.length > 0) {
      blocks.push('<div class="rule-callout" style="display:flex;flex-direction:column;gap:10px">' +
        '<div style="display:flex;align-items:center;gap:6px"><strong>' + icon("warn", 14) + ' ${jsSingle(t.poFailuresPre)}' + failedList.length + '${jsSingle(t.poFailuresPost)}</strong></div>' +
        failedList.map(function (po) {
          var ceText = formatCounterexample(po.counterexample);
          return '<div class="dv-po-item">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">' +
              '<strong>' + esc(humanPoKindLabel(po.kind)) + " · " + esc(po.name) + '</strong>' +
              (po.location ? '<span class="code-id">' + esc(formatRelLocation(po.location)) + '</span>' : "") +
            '</div>' +
            (po.message ? '<div style="font-size:12.5px;color:var(--wb-secondary)">' + esc(po.message) + '</div>' : "") +
            (ceText ? '<div class="dv-po-kv">${jsSingle(t.poCounterexample)}' + esc(ceText) + '</div>' : "") +
          '</div>';
        }).join("") +
      '</div>');
    }
    if (explodedList && explodedList.length > 0) {
      blocks.push('<div class="invariant-callout" style="background:var(--wb-change-bg);display:flex;flex-direction:column;gap:10px">' +
        '<div style="display:flex;align-items:center;gap:6px"><strong style="color:var(--wb-change-ink)">' + icon("warn", 14) + ' ${jsSingle(t.poExplodedPre)}' + explodedList.length + '${jsSingle(t.poExplodedPost)}</strong></div>' +
        explodedList.map(function (po) {
          return '<div class="dv-po-item">' +
            '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">' +
              '<strong>' + esc(humanPoKindLabel(po.kind)) + " · " + esc(po.name) + '</strong>' +
              (po.location ? '<span class="code-id">' + esc(formatRelLocation(po.location)) + '</span>' : "") +
            '</div>' +
            (po.message ? '<div style="font-size:12.5px;color:var(--wb-secondary)">' + esc(po.message) + '</div>' : "") +
          '</div>';
        }).join("") +
      '</div>');
    }
    return blocks.join("");
  }

  function samplePill(label, sample) {
    if (!sample) return "";
    return '<span class="badge badge-neutral">' + esc(label) + '${jsSingle(t.sampleAccepted)}' + sample.trueCount + '${jsSingle(t.sampleRejected)}' + sample.falseCount + '${jsSingle(t.sampleTail)}</span>';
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
      var kwText = GHERKIN_STEP_MAP[kw] || kw;
      return '<li class="gh-step"><span class="gh-kw gh-kw-' + esc(kw.toLowerCase()) + '">' + esc(kwText) + '</span><span class="gh-step-text">' + esc(st.text || "") + '</span></li>';
    }).join("") + '</ul>';
  }

  function renderGherkinScenarioCard(sc) {
    var staleBadge = Array.isArray(sc.staleKeys) && sc.staleKeys.length > 0
      ? '<span class="badge badge-warn">${jsSingle(t.ghStaleItem)}</span>'
      : "";
    var traceBtn = sc.traceDiagramId && ctx.byId.has(sc.traceDiagramId)
      ? '<button type="button" class="dv-btn dv-btn-primary" data-open="' + esc(sc.traceDiagramId) + '"><span>${jsSingle(t.openSwimlane)}</span>' + icon("arrowRight", 12) + '</button>'
      : "";
    return '<div class="gh-scenario" id="node-gh-' + safeId(sc.id || sc.title) + '">' +
      '<div class="gh-sc-head">' +
        '<div class="gh-sc-title">' + gherkinKindBadge(sc.kind) + '<span>' + esc(sc.title) + '</span>' + staleBadge + '</div>' +
        traceBtn +
      '</div>' +
      renderGherkinStepList(sc.steps) +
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
      var scenariosHtml = (r.scenarios || []).map(renderGherkinScenarioCard).join("");
      return '<div class="gh-rule" id="node-gh-rule-' + safeId(r.id || r.title) + '">' +
        '<div class="gh-rule-head">' +
          '<h3 class="gh-rule-title"><span class="gh-rule-label">${jsSingle(t.ghRuleBadge)}</span><span>' + esc(r.title) + '</span>' + ruleStale + '</h3>' +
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

  function formatRawWithPOs(raw, pos) {
    var base = String(raw || "").trim();
    if (!Array.isArray(pos) || pos.length === 0) return base;
    var lines = pos.map(function (po) {
      return "PO #" + po.number + " [" + po.status + "] " + po.kind + " · " + po.name;
    });
    return (base ? base + "\n\n" : "") + lines.join("\n");
  }

  function renderContractRulesBody(contract) {
    var allPOs = collectContractPOs(contract);
    var poInfo = poBadgeInfo(allPOs);
    var parentMissing = contract.explainStatus === "missing";
    var failureSection = (poInfo.failed.length > 0 || poInfo.exploded.length > 0)
      ? '<section class="card">' + renderPOFailures(poInfo.failed, poInfo.exploded) + '</section>'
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
            (opPO.failed.length > 0 ? '<span class="badge badge-danger">' + esc(opPO.text) + '</span>' : opPO.exploded.length > 0 ? '<span class="badge badge-warn">' + esc(opPO.text) + '</span>' : "") +
            itemExplainBadge(op.explainStatus, parentMissing) +
          '</div>' +
        '</div>' +
        '<div style="display:flex;flex-direction:column;gap:8px">' +
          '<ul class="rule-list">' + bullets.join("") + '</ul>' +
          foldedClauses +
          renderPOFailures(opPO.failed, opPO.exploded) +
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
            '<div class="formula-box">' + esc(formatRawWithPOs(raw, allPOs)) + '</div>' +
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
            (n.inv.sample ? ' <span>${jsSingle(t.typeSamplePre)}' + n.inv.sample.trueCount + '${jsSingle(t.sampleRejected)}' + n.inv.sample.falseCount + '${jsSingle(t.sampleTail)}${jsSingle(t.parenClose)}</span>' : "") +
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
    var failureSection = (poInfo.failed.length > 0 || poInfo.exploded.length > 0)
      ? '<section class="card">' + renderPOFailures(poInfo.failed, poInfo.exploded) + '</section>'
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
              (n.inv.sample ? ' <span>${jsSingle(t.typeSamplePre)}' + n.inv.sample.trueCount + '${jsSingle(t.sampleRejected)}' + n.inv.sample.falseCount + '${jsSingle(t.sampleTail)}${jsSingle(t.parenClose)}</span>' : "") +
            '</div>'
          : "";
        return '<div class="mini-box" id="node-type-' + safeId(n.name) + '" data-node="type:' + esc(n.name) + '"' + pa(n) + '>' +
          '<h3><span>' + esc(n.name) + '</span><span class="badge badge-neutral">' + esc(shapeKindLabel(n.shape.kind)) + '</span></h3>' +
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
            (fnPO.failed.length > 0 ? '<span class="badge badge-danger">' + esc(fnPO.text) + '</span>' : fnPO.exploded.length > 0 ? '<span class="badge badge-warn">' + esc(fnPO.text) + '</span>' : (fn.obligations && fn.obligations.length > 0 ? '<span class="badge ' + fnPO.cls + '">' + esc(fnPO.text) + '</span>' : "")) +
            itemExplainBadge(fn.explainStatus, parentMissing) +
          '</div>' +
        '</div>' +
        '<div style="display:flex;flex-direction:column;gap:8px">' +
          '<ul class="rule-list">' + bullets.join("") + '</ul>' +
          renderPOFailures(fnPO.failed, fnPO.exploded) +
        '</div>' +
      '</div>';
    }).join("");

    var lawsCard = "";
    if (laws.length > 0) {
      var lawItems = laws.map(function (law) {
        var lawPO = poBadgeInfo(law.obligations);
        var hasChecked = (law.obligations || []).some(function (o) { return o.status === "PROVABLE" || o.status === "MAYBE"; });
        var cardCls = lawPO.failed.length > 0 ? " failed" : lawPO.exploded.length > 0 ? " warning" : hasChecked ? " passed" : " pending";
        var rawLines = [law.signatureRaw];
        if (law.preRaw) rawLines.push("pre " + law.preRaw);
        if (law.postRaw) rawLines.push("post " + law.postRaw);
        if (Array.isArray(law.obligations) && law.obligations.length > 0) {
          for (var li = 0; li < law.obligations.length; li++) {
            var lpo = law.obligations[li];
            rawLines.push("PO #" + lpo.number + " [" + lpo.status + "] " + lpo.kind + " · " + lpo.name);
          }
        }
        return '<div class="safety-card' + cardCls + '" id="node-' + safeId(law.name) + '" data-node="' + esc(law.name) + '"' + pa(law) + '>' +
          '<div class="safety-title">' +
            '<span>' + titleWithId(law.title, law.name) + '</span>' +
            '<div class="tag-row">' + itemExplainBadge(law.explainStatus, parentMissing) + '<span class="badge ' + lawPO.cls + '">' + esc(lawPO.text) + '</span></div>' +
          '</div>' +
          (law.description ? '<div class="safety-desc">' + esc(law.description) + '</div>' : "") +
          (law.prePlain && law.prePlain.length > 0 ? '<div class="safety-desc"><strong>${jsSingle(t.lawPre)}</strong>' + esc(law.prePlain.join("${jsDouble(t.semicolon)}")) + '${jsSingle(t.period)}</div>' : "") +
          renderPOFailures(lawPO.failed, lawPO.exploded) +
          '<details class="formula">' +
            '<summary>' + icon("chevronRight", 12) + '<span>${jsSingle(t.lawRawSummary)}</span></summary>' +
            '<div class="formula-box">' + esc(rawLines.join("\n")) + '</div>' +
          '</details>' +
        '</div>';
      }).join("");
      lawsCard = '<section class="card">' +
        '<div class="card-head">' +
          '<div><h2 class="card-title">${jsSingle(t.lawsTitlePre)}' + laws.length + '${jsSingle(t.lawsTitlePost)}</h2>' +
          '<p class="card-desc">${jsSingle(t.lawsDesc)}</p></div>' +
        '</div>' +
        '<div class="safety-grid">' + lawItems + '</div>' +
      '</section>';
    }

    var valuesCard = "";
    if (Array.isArray(theory.values) && theory.values.length > 0) {
      valuesCard = '<section class="card">' +
        '<h2 class="card-title">${jsSingle(t.valuesTitlePre)}' + theory.values.length + '${jsSingle(t.parenClose)}</h2>' +
        '<div class="tag-row">' + theory.values.map(function (v) {
          var vLabel = v.title && v.title !== v.name ? esc(v.title) + ' <span class="code-id">' + esc(v.name) + '</span>' : '<span class="code-id" style="color:inherit">' + esc(v.name) + '</span>';
          return '<span class="badge badge-neutral"' + pa(v) + '>' + vLabel + ' : ' + esc(v.plainType || v.rawType) + '</span>';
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
            '<div class="formula-box">' + esc(formatRawWithPOs(raw, allPOs)) + '</div>' +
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
      ? '<div class="info-callout"><strong>${jsSingle(t.setupTitle)}</strong>${jsSingle(t.setupBody)}</div>'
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
        return r.laneTitle + "${jsDouble(t.crashRestartPre)}" + r.fromRun + "${jsDouble(t.crashRestartMid)}" + r.toRun + "${jsDouble(t.crashRestartPost)}";
      }).join("${jsDouble(t.semicolon)}") || (row.actionTitle || "${jsDouble(t.processRestart)}");
    } else if (row.call) {
      var args = row.call.argsPlain && row.call.argsPlain.length > 0 ? "(" + row.call.argsPlain.join(", ") + ")" : "";
      actionDesc = (row.actorName || "") + (row.run ? "${jsDouble(t.actorRunPre)}" + row.run + "${jsDouble(t.actorRunPost)}" : "") + "${jsDouble(t.callWord)}" + row.call.contractTitle + "·" + row.call.operationTitle + args + (row.call.resultPlain !== null ? "${jsDouble(t.commaReturns)}" + row.call.resultPlain : "");
    } else {
      actionDesc = (row.actorName ? row.actorName + (row.run ? "${jsDouble(t.actorRunPre)}" + row.run + "${jsDouble(t.actorRunPost)}" : "") + "${jsDouble(t.colon)}" : "") + (row.actionTitle || row.actionId || "");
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
          return r.laneTitle + "${jsDouble(t.restartRunPre)}" + r.fromRun + "${jsDouble(t.restartRunMid)}" + r.toRun + "${jsDouble(t.restartRunPost)}";
        }).join("${jsDouble(t.semicolon)}") || ((row.actionTitle || "${jsDouble(t.processRestart)}") + "${jsDouble(t.processRestartParen)}")) +
          (row.crashNote ? "${jsDouble(t.crashNoteOpen)}" + row.crashNote + "${jsDouble(t.crashNoteClose)}" : "");
        return '<div class="swim-row crash-row dv-row-clickable' + focusCls + '" style="grid-template-columns:' + gridCols + '" id="node-step-' + safeId(stepNum) + '" data-node="step:' + esc(stepNum) + '" data-scrubber-pos="' + playablePos + '" tabindex="0" aria-current="' + (isActive ? "step" : "false") + '">' +
          '<div class="cell-step" style="color:var(--wb-danger)"><span><span class="dv-step-prefix">${jsSingle(t.stepPre)}</span>' + esc(stepNum) + '<span class="dv-step-suffix">${jsSingle(t.stepPost)}</span></span><span class="dv-step-tag badge badge-danger">${jsSingle(t.crashRestartTag)}</span></div>' +
          '<div class="lane-stage' + (hasColumns ? "" : " no-state") + '" style="grid-column:2 / ' + (2 + laneCount) + '">' + guides + '<div class="lane-action"><div class="action-bar crash">' + icon("cross", 13) + '<span>' + esc(who) + '</span></div></div></div>' +
          stateCellsHtml +
        '</div>';
      }

      var actor = (row.actorName || "") + (row.run ? "${jsDouble(t.actorRunPre)}" + row.run + "${jsDouble(t.actorRunPost)}" : "");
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
