import type { Locale } from "../locale";
import { REQ_ID_SOURCE } from "../reqrefs";
import { jsDouble as dq, jsSingle as sq } from "./js-literal";
import { humanC4Tag, humanPoKind, uiTerms } from "./ui-terms";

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

const BUILTIN_TAG_KEYS = ["contract", "business", "untrusted", "external", "owned"] as const;

interface InspectorText {
  readonly lp: string;
  readonly rp: string;
  readonly listSep: string;
  readonly clauseSep: string;
  readonly sentenceEnd: string;
  readonly colon: string;
  readonly explainFresh: string;
  readonly explainStale: string;
  readonly explainMissing: string;
  readonly poPartial: string;
  readonly poUnchecked: string;
  readonly poFailed: string;
  readonly poDefined: string;
  readonly poAllProved: string;
  readonly poSampled: string;
  readonly poCeTitlePre: string;
  readonly poCeTitlePost: string;
  readonly poPartialTitlePre: string;
  readonly poPartialTitlePost: string;
  readonly counterexample: string;
  readonly kindTheory: string;
  readonly kindElement: string;
  readonly noDiag: string;
  readonly sevError: string;
  readonly sevWarning: string;
  readonly sevInfo: string;
  readonly locate: string;
  readonly theoryDescFallback: string;
  readonly metaLayer: string;
  readonly metaPo: string;
  readonly metaContents: string;
  readonly typesPre: string;
  readonly typesPost: string;
  readonly fnsPre: string;
  readonly fnsPost: string;
  readonly lawsPre: string;
  readonly lawsPost: string;
  readonly metaModuleId: string;
  readonly metaImports: string;
  readonly metaImportedBy: string;
  readonly diagSection: string;
  readonly allDiag: string;
  readonly topLevel: string;
  readonly collapse: string;
  readonly expandAllPre: string;
  readonly expandAllPost: string;
  readonly children: string;
  readonly tags: string;
  readonly reqs: string;
  readonly appearsIn: string;
  readonly current: string;
  readonly deployHost: string;
  readonly untrustedTag: string;
  readonly trustedZone: string;
  readonly markedUntrusted: string;
  readonly deploySection: string;
  readonly noDescription: string;
  readonly metaKind: string;
  readonly metaTech: string;
  readonly notSpecified: string;
  readonly metaParent: string;
  readonly metaGroup: string;
  readonly metaCodeRefs: string;
  readonly metaId: string;
  readonly none: string;
  readonly dirOut: string;
  readonly dirIn: string;
  readonly highlightEdge: string;
  readonly lowerConns: string;
  readonly childOut: string;
  readonly childIn: string;
  readonly outCalls: string;
  readonly inCalls: string;
  readonly referencesRules: string;
  readonly referencedByModules: string;
  readonly ruleReference: string;
  readonly oldVersion: string;
  readonly layersLegend: string;
  readonly sampleMatchedPre: string;
  readonly sampleExcludedMid: string;
  readonly sampleExcludedPost: string;
  readonly sampleLabel: string;
  readonly preSample: string;
  readonly postSample: string;
  readonly noContract: string;
  readonly invDefault: string;
  readonly stateGoverned: string;
  readonly reads: string;
  readonly writes: string;
  readonly examplePreview: string;
  readonly allExamples: string;
  readonly returns: string;
  readonly viewRaw: string;
  readonly bizNote: string;
  readonly pre: string;
  readonly preNone: string;
  readonly post: string;
  readonly postNone: string;
  readonly ghTitlePre: string;
  readonly ghRules: string;
  readonly ghScenarios: string;
  readonly fullSpec: string;
  readonly moreRulesPre: string;
  readonly moreRulesPost: string;
  readonly theoryExamples: string;
  readonly contractExamples: string;
  readonly sectionTheory: string;
  readonly sectionContract: string;
  readonly emptyTheory: string;
  readonly emptyContract: string;
  readonly noWiring: string;
  readonly pendingSim: string;
  readonly violationFound: string;
  readonly allPass: string;
  readonly stepsLead: string;
  readonly stepsMid: string;
  readonly storyLead: string;
  readonly storyPost: string;
  readonly storyZero: string;
  readonly rolesPre: string;
  readonly rolesPost: string;
  readonly safetyPre: string;
  readonly safetyPost: string;
  readonly playOnCanvas: string;
  readonly openFlow: string;
  readonly violationStoryboard: string;
  readonly wiringSection: string;
  readonly ctaDrillDesktop: string;
  readonly ctaDrillMobile: string;
  readonly ctaHomeDesktop: string;
  readonly ctaHomeMobile: string;
  readonly ctaTheoryDesktop: string;
  readonly ctaTheoryMobile: string;
  readonly ctaContractDesktop: string;
  readonly ctaContractMobile: string;
  readonly ctaFlowDesktop: string;
  readonly ctaFlowMobile: string;
  readonly closeInspector: string;
  readonly tabOverview: string;
  readonly tabConnections: string;
  readonly tabTheory: string;
  readonly tabContract: string;
  readonly tabFlow: string;
  readonly tabsAria: string;
  readonly edgeDetails: string;
  readonly lowerSummary: string;
  readonly asyncConn: string;
  readonly archConn: string;
  readonly relCountPre: string;
  readonly relCountPost: string;
  readonly asyncDep: string;
  readonly syncCall: string;
  readonly noRelMeta: string;
  readonly crossingSteps: string;
  readonly play: string;
  readonly flowOf: string;
  readonly actor: string;
  readonly archRels: string;
  readonly relatedDiag: string;
  readonly sheetHandle: string;
}

const TEXT: { readonly [L in Locale]: InspectorText } = {
  zh: {
    lp: "（",
    rp: "）",
    listSep: "，",
    clauseSep: "；",
    sentenceEnd: "。",
    colon: "：",
    explainFresh: uiTerms("zh").common.explainSync.fresh,
    explainStale: "说明待更新",
    explainMissing: uiTerms("zh").common.explainSync.missing,
    poPartial: `${uiTerms("zh").verification.partial.label} (`,
    poUnchecked: `${uiTerms("zh").verification.unchecked.label} (`,
    poFailed: `${uiTerms("zh").verification.failed.label} (`,
    poDefined: uiTerms("zh").verification.none.label,
    poAllProved: `${uiTerms("zh").verification.provable.label} (`,
    poSampled: `${uiTerms("zh").verification.sampled.label} (`,
    poCeTitlePre: "自动核验发现规则冲突（",
    poCeTitlePost: " 处）",
    poPartialTitlePre: "只试了一部分，未发现冲突（",
    poPartialTitlePost: " 项）",
    counterexample: "冲突反例：",
    kindTheory: uiTerms("zh").modelTree.sharedRules,
    kindElement: "组件",
    noDiag: "当前对象无核验问题",
    sevError: "错误",
    sevWarning: "警告",
    sevInfo: "提示",
    locate: "定位 ",
    theoryDescFallback: "跨模块共用的数据结构与计算规则（不含可变模块数据）。",
    metaLayer: "层次",
    metaPo: uiTerms("zh").common.automatedRuleChecks,
    metaContents: "组成",
    typesPre: "",
    typesPost: " 个数据类型",
    fnsPre: "",
    fnsPost: " 条计算规则",
    lawsPre: "",
    lawsPost: " 条恒等规则",
    metaModuleId: "模块标识",
    metaImports: uiTerms("zh").common.referencesRules,
    metaImportedBy: uiTerms("zh").common.referencedByModules,
    diagSection: "检查与诊断",
    allDiag: "查看全部检查 ",
    topLevel: "顶层",
    collapse: "收起",
    expandAllPre: "展开全部 ",
    expandAllPost: " 项",
    children: "包含子组件",
    tags: "标签",
    reqs: "关联需求",
    appearsIn: "出现在视图",
    current: "（当前）",
    deployHost: "部署宿主节点",
    untrustedTag: uiTerms("zh").builtinTags.untrusted.label,
    trustedZone: "受控信任域",
    markedUntrusted: `标记为${uiTerms("zh").builtinTags.untrusted.label}`,
    deploySection: "部署与信任边界",
    noDescription: "该组件尚未填写补充说明。",
    metaKind: "类型",
    metaTech: "技术栈",
    notSpecified: "未指定",
    metaParent: "所属上级",
    metaGroup: "分组",
    metaCodeRefs: "代码锚点",
    metaId: "标识",
    none: "无",
    dirOut: "发出往来",
    dirIn: "收到往来",
    highlightEdge: "高亮连线",
    lowerConns: "下层子组件汇总连接",
    childOut: "子组件发出",
    childIn: "子组件收到",
    outCalls: "发出的往来",
    inCalls: "收到的往来",
    referencesRules: uiTerms("zh").common.referencesRules,
    referencedByModules: uiTerms("zh").common.referencedByModules,
    ruleReference: uiTerms("zh").common.ruleReference,
    oldVersion: "修改前",
    layersLegend: uiTerms("zh").common.layersLegend,
    sampleMatchedPre: "：命中 ",
    sampleExcludedMid: " 次 / 排除 ",
    sampleExcludedPost: " 次",
    sampleLabel: "抽样验证",
    preSample: "调用前提抽样验证",
    postSample: "结果承诺抽样验证",
    noContract: "该组件暂无关联业务规则模块。",
    invDefault: uiTerms("zh").common.dataConsistencyRules,
    stateGoverned: "模块数据 · ",
    reads: "读 ",
    writes: "写 ",
    examplePreview: "操作示例预览",
    allExamples: "全部示例 ",
    returns: "返回：",
    viewRaw: uiTerms("zh").common.rawDetailsSummary,
    bizNote: "业务说明：",
    pre: "调用前提：",
    preNone: "无额外调用前提，数据合法时均可调用。",
    post: "结果承诺：",
    postNone: "仅声明接口输入输出边界。",
    ghTitlePre: "业务验收场景（",
    ghRules: " 规则 / ",
    ghScenarios: " 场景）",
    fullSpec: "完整场景 ",
    moreRulesPre: "其余 ",
    moreRulesPost: " 条规则…",
    theoryExamples: "查看计算示例",
    contractExamples: "查看操作示例与反例",
    sectionTheory: "计算规则与通用恒等规则",
    sectionContract: "对外业务操作与计算规则",
    emptyTheory: "本模块未对外提供计算规则。",
    emptyContract: "本模块未对外提供业务操作。",
    noWiring: "当前组件暂未参与任何多方协作流程。",
    pendingSim: "待推演",
    violationFound: "触发红线冲突",
    allPass: "全部通过",
    stepsLead: "",
    stepsMid: " 步 · ",
    storyLead: "",
    storyPost: " 条回放",
    storyZero: "0 条回放",
    rolesPre: "",
    rolesPost: " 个参与者",
    safetyPre: "",
    safetyPost: " 条红线规则",
    playOnCanvas: "在画布逐步播放流程",
    openFlow: "打开协作流程详情 ",
    violationStoryboard: "违规回放",
    wiringSection: "参与的多方协作流程",
    ctaDrillDesktop: "进入子视图",
    ctaDrillMobile: "进入下层",
    ctaHomeDesktop: "打开所在视图",
    ctaHomeMobile: "所在视图",
    ctaTheoryDesktop: "查看共享业务规则",
    ctaTheoryMobile: "共享规则",
    ctaContractDesktop: "查看模块业务规则",
    ctaContractMobile: "业务规则",
    ctaFlowDesktop: "播放协作流程",
    ctaFlowMobile: "播放流程",
    closeInspector: "关闭检查器",
    tabOverview: "概览",
    tabConnections: "连接",
    tabTheory: "共享规则",
    tabContract: "业务规则",
    tabFlow: "协作流程",
    tabsAria: "检查器分区",
    edgeDetails: "连接详情",
    lowerSummary: "下层关系汇总",
    asyncConn: "异步 / 间接连接",
    archConn: uiTerms("zh").common.directRelation,
    relCountPre: "",
    relCountPost: " 条关系",
    asyncDep: "异步 / 间接往来",
    syncCall: uiTerms("zh").common.directRelation,
    noRelMeta: "无额外底层关系说明。",
    crossingSteps: "跨越此连线的协作步骤",
    play: "播放",
    flowOf: "所属流程：",
    actor: " · 参与者：",
    archRels: "底层架构关系",
    relatedDiag: "关联检查",
    sheetHandle: "展开或收起检查器面板",
  },
  en: {
    lp: " (",
    rp: ")",
    listSep: ", ",
    clauseSep: "; ",
    sentenceEnd: ".",
    colon: ": ",
    explainFresh: uiTerms("en").common.explainSync.fresh,
    explainStale: "Note outdated",
    explainMissing: uiTerms("en").common.explainSync.missing,
    poPartial: `${uiTerms("en").verification.partial.label} (`,
    poUnchecked: `${uiTerms("en").verification.unchecked.label} (`,
    poFailed: `${uiTerms("en").verification.failed.label} (`,
    poDefined: uiTerms("en").verification.none.label,
    poAllProved: `${uiTerms("en").verification.provable.label} (`,
    poSampled: `${uiTerms("en").verification.sampled.label} (`,
    poCeTitlePre: "Rule conflicts found (",
    poCeTitlePost: ")",
    poPartialTitlePre: "Partly searched, no conflict found (",
    poPartialTitlePost: ")",
    counterexample: "Counterexample: ",
    kindTheory: uiTerms("en").modelTree.sharedRules,
    kindElement: "Component",
    noDiag: "No issues for this component",
    sevError: "Error",
    sevWarning: "Warning",
    sevInfo: "Info",
    locate: "Locate ",
    theoryDescFallback: "Shared data structures and calculation rules used across modules (no mutable stored data).",
    metaLayer: "Layer",
    metaPo: uiTerms("en").common.automatedRuleChecks,
    metaContents: "Contents",
    typesPre: "Types: ",
    typesPost: "",
    fnsPre: "Calculation rules: ",
    fnsPost: "",
    lawsPre: "Always-true rules: ",
    lawsPost: "",
    metaModuleId: "Module ID",
    metaImports: uiTerms("en").common.referencesRules,
    metaImportedBy: uiTerms("en").common.referencedByModules,
    diagSection: "Checks and diagnostics",
    allDiag: "All checks ",
    topLevel: "Top level",
    collapse: "Show less",
    expandAllPre: "Show all ",
    expandAllPost: "",
    children: "Children",
    tags: "Tags",
    reqs: "Requirements",
    appearsIn: "Appears in views",
    current: " (current)",
    deployHost: "Deployment host",
    untrustedTag: uiTerms("en").builtinTags.untrusted.label,
    trustedZone: "Trusted zone",
    markedUntrusted: `Marked as ${uiTerms("en").builtinTags.untrusted.label.toLowerCase()}`,
    deploySection: "Deployment and trust boundary",
    noDescription: "No description has been written for this component yet.",
    metaKind: "Kind",
    metaTech: "Technology",
    notSpecified: "Not specified",
    metaParent: "Parent",
    metaGroup: "Group",
    metaCodeRefs: "Code anchors",
    metaId: "ID",
    none: "None",
    dirOut: "Outgoing interaction",
    dirIn: "Incoming interaction",
    highlightEdge: "Highlight edge",
    lowerConns: "Connections of nested components",
    childOut: "Outgoing from nested components",
    childIn: "Incoming to nested components",
    outCalls: "Outgoing interactions",
    inCalls: "Incoming interactions",
    referencesRules: uiTerms("en").common.referencesRules,
    referencedByModules: uiTerms("en").common.referencedByModules,
    ruleReference: uiTerms("en").common.ruleReference,
    oldVersion: "Before",
    layersLegend: uiTerms("en").common.layersLegend,
    sampleMatchedPre: ": ",
    sampleExcludedMid: " matched / ",
    sampleExcludedPost: " excluded",
    sampleLabel: "Sampled",
    preSample: "Prerequisite sampled",
    postSample: "Outcome sampled",
    noContract: "This component has no linked business rule module.",
    invDefault: uiTerms("en").common.dataConsistencyRules,
    stateGoverned: "Stored data · ",
    reads: "Reads ",
    writes: "Writes ",
    examplePreview: "Operation example preview",
    allExamples: "All examples ",
    returns: "Returns: ",
    viewRaw: uiTerms("en").common.rawDetailsSummary,
    bizNote: "Description: ",
    pre: "Call prerequisites: ",
    preNone: "No extra prerequisites; callable whenever stored data is valid.",
    post: "Guaranteed outcome: ",
    postNone: "Declares the interface boundary only.",
    ghTitlePre: "Acceptance scenarios (rules: ",
    ghRules: ", scenarios: ",
    ghScenarios: ")",
    fullSpec: "Full scenarios ",
    moreRulesPre: "+",
    moreRulesPost: " more…",
    theoryExamples: "View calculation examples",
    contractExamples: "View operation examples and counterexamples",
    sectionTheory: "Calculation rules and always-true rules",
    sectionContract: "Exported business operations and calculation rules",
    emptyTheory: "This module exports no calculation rules.",
    emptyContract: "This module exports no business operations.",
    noWiring: "This component does not take part in any collaboration flow yet.",
    pendingSim: "Not simulated",
    violationFound: "Red-line conflict",
    allPass: "All passed",
    stepsLead: "\"Steps: \" + ",
    stepsMid: " · ",
    storyLead: "\"Replays: \" + ",
    storyPost: "",
    storyZero: "Replays: 0",
    rolesPre: "Participants: ",
    rolesPost: "",
    safetyPre: "Red-line rules: ",
    safetyPost: "",
    playOnCanvas: "Play the flow step by step on the canvas",
    openFlow: "Open collaboration flow ",
    violationStoryboard: "Violation replay",
    wiringSection: "Collaboration flows",
    ctaDrillDesktop: "Open subview",
    ctaDrillMobile: "Drill in",
    ctaHomeDesktop: "Open home view",
    ctaHomeMobile: "Home view",
    ctaTheoryDesktop: "Read shared rules",
    ctaTheoryMobile: "Shared rules",
    ctaContractDesktop: "Read business rules",
    ctaContractMobile: "Rules",
    ctaFlowDesktop: "Play related flow",
    ctaFlowMobile: "Play flow",
    closeInspector: "Close inspector",
    tabOverview: "Overview",
    tabConnections: "Connections",
    tabTheory: "Shared rules",
    tabContract: "Business rules",
    tabFlow: "Flows",
    tabsAria: "Inspector sections",
    edgeDetails: "Connection details",
    lowerSummary: "Summary of nested relations",
    asyncConn: "Async / indirect connection",
    archConn: uiTerms("en").common.directRelation,
    relCountPre: "Relations: ",
    relCountPost: "",
    asyncDep: "Async / indirect interaction",
    syncCall: uiTerms("en").common.directRelation,
    noRelMeta: "No further relation metadata.",
    crossingSteps: "Flow steps crossing this edge",
    play: "Play",
    flowOf: "Flow: ",
    actor: " · Participant: ",
    archRels: "Underlying architecture relations",
    relatedDiag: "Related checks",
    sheetHandle: "Expand or collapse the inspector panel",
  },
};

export function inspectorClientJs(locale: Locale): string {
  const t = TEXT[locale];
  const poKindMapJson = JSON.stringify(Object.fromEntries(PO_KIND_KEYS.map((k) => [k, humanPoKind(locale, k)])));
  const poKindFallback = humanPoKind(locale, "__FALLBACK__");
  const c4TagMapJson = JSON.stringify(Object.fromEntries(BUILTIN_TAG_KEYS.map((k) => [k, humanC4Tag(locale, k)])));
  return String.raw`
function createInspectorController(ctx) {
  var PO_KIND_MAP = ${poKindMapJson};
  var PO_KIND_FALLBACK = "${dq(poKindFallback)}";
  var C4_TAG_MAP = ${c4TagMapJson};
  var STYLE_ID = "ssot-inspector-style";
  var activeTab = "overview";
  var lastTargetKey = null;
  var openOps = new Set();
  var expandedChildren = false;
  var isDragging = false;
  var dragEngaged = false;
  var dragSource = null;
  var dragStartedOnInteractive = false;
  var activeTouchId = null;
  var dragStartX = 0;
  var dragStartY = 0;
  var dragStartTime = 0;
  var dragCurrentDy = 0;
  var dragDeadzone = 0;
  var dragWasExpanded = false;
  var suppressHandleClickUntil = 0;
  var suppressHeaderClickUntil = 0;
  var collapseCooldownUntil = 0;
  var snapTimer = null;

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = [
      ".insp-sheet-handle{display:none;}",
      ".insp-sheet-pill{width:36px;height:4px;border-radius:99px;background:var(--wb-line-strong);pointer-events:none;transition:transform 140ms cubic-bezier(0.23,1,0.32,1),background-color 140ms cubic-bezier(0.23,1,0.32,1);}",
      "#inspector-head{padding:14px 16px 12px;border-bottom:1px solid var(--wb-line);display:flex;flex-direction:column;gap:10px;background:var(--wb-surface);flex:0 0 auto;}",
      ".insp-head-top{display:flex;align-items:flex-start;gap:10px;}",
      ".insp-icon{width:30px;height:30px;border-radius:8px;background:var(--wb-subtle);color:var(--wb-secondary);display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;overflow:hidden;}",
      ".insp-icon svg{width:18px;height:18px;display:block;}",
      ".insp-title-wrap{min-width:0;flex:1 1 auto;display:flex;flex-direction:column;gap:2px;}",
      ".insp-title{margin:0;font-size:15px;font-weight:600;line-height:1.3;color:var(--wb-ink);word-break:break-word;}",
      ".insp-sub{font-size:12px;line-height:1.4;color:var(--wb-muted);display:flex;align-items:center;gap:6px;flex-wrap:wrap;}",
      ".insp-close-btn{width:28px;height:28px;border:none;border-radius:6px;background:transparent;color:var(--wb-secondary);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;touch-action:manipulation;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background-color 140ms cubic-bezier(0.23,1,0.32,1),color 140ms cubic-bezier(0.23,1,0.32,1);}",
      ".insp-close-btn:focus-visible{outline:2px solid var(--wb-accent);outline-offset:2px;}",
      ".insp-cta-row{display:flex;gap:8px;flex-wrap:wrap;}",
      ".insp-cta-row-mobile-only{display:none;}",
      ".insp-cta{max-width:100%;}",
      ".insp-cta>span{min-width:0;overflow:hidden;text-overflow:ellipsis;}",
      ".insp-cta-lbl-mobile{display:none;}",
      ".insp-cta{border:none;border-radius:7px;padding:6px 10px;font-family:inherit;font-size:12px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;gap:5px;line-height:1.3;touch-action:manipulation;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background-color 140ms cubic-bezier(0.23,1,0.32,1),color 140ms cubic-bezier(0.23,1,0.32,1),border-color 140ms cubic-bezier(0.23,1,0.32,1);}",
      ".insp-cta-primary{background:var(--wb-accent-soft);color:var(--wb-accent-ink);}",
      ".insp-cta-contract{background:var(--wb-contract-soft);color:var(--wb-contract-ink);}",
      ".insp-cta-theory{background:var(--wb-theory-soft);color:var(--wb-theory-ink);}",
      ".insp-cta-neutral{background:var(--wb-subtle);color:var(--wb-ink);}",
      ".insp-cta-flow{display:none;background:var(--wb-subtle);color:var(--wb-ink);}",
      ".insp-cta-danger{background:var(--wb-danger-soft);color:var(--wb-danger);}",
      ".insp-cta.insp-cta-inline{display:none;}",
      ".insp-cta:focus-visible{outline:2px solid var(--wb-accent);outline-offset:2px;}",
      "#inspector-tabs{padding:8px 12px;border-bottom:1px solid var(--wb-line);background:var(--wb-surface);flex:0 0 auto;}",
      "#inspector-tabs:empty{display:none;}",
      ".insp-tablist{width:100%;box-sizing:border-box;display:flex;gap:4px;background:var(--wb-subtle);padding:3px;border-radius:8px;}",
      ".insp-tab{flex:1 1 0;border:none;border-radius:6px;padding:6px 6px;font-family:inherit;font-size:12px;font-weight:500;color:var(--wb-secondary);background:transparent;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap;touch-action:manipulation;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background-color 140ms cubic-bezier(0.23,1,0.32,1),color 140ms cubic-bezier(0.23,1,0.32,1),box-shadow 140ms cubic-bezier(0.23,1,0.32,1);}",
      ".insp-tab.active,.insp-tab.is-active{background:var(--wb-surface);color:var(--wb-ink);font-weight:600;box-shadow:var(--wb-shadow-card);}",
      ".insp-tab:focus-visible{outline:2px solid var(--wb-accent);outline-offset:1px;}",
      ".insp-tab-count{font-family:var(--wb-mono);font-size:12px;color:var(--wb-muted);}",
      ".insp-dot{width:7px;height:7px;border-radius:50%;display:inline-block;flex:0 0 auto;}",
      ".insp-dot-ok{background:var(--wb-ok);}",
      ".insp-dot-bad{background:var(--wb-danger);}",
      ".insp-dot-warn{background:var(--wb-contract);}",
      ".insp-dot-muted{background:var(--wb-muted);}",
      "#inspector-body{padding:14px 16px 24px;overflow-y:auto;overscroll-behavior:contain;touch-action:pan-y;-webkit-overflow-scrolling:touch;flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:16px;font-size:13px;line-height:1.55;color:var(--wb-ink);background:var(--wb-surface);}",
      "#inspector .muted{color:var(--wb-muted);}",
      "#inspector .code-id{font-family:var(--wb-mono);color:var(--wb-muted);}",
      "#inspector .changed{background:var(--wb-change-bg);color:var(--wb-change-ink);}",
      ".insp-sec{display:flex;flex-direction:column;gap:10px;padding-top:12px;border-top:1px solid var(--wb-line);}",
      ".insp-sec:first-child{padding-top:0;border-top:none;}",
      ".insp-sec-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;}",
      ".insp-sec-title{margin:0;font-size:13px;font-weight:600;color:var(--wb-ink);display:inline-flex;align-items:center;gap:6px;}",
      ".insp-desc{margin:0;font-size:13px;color:var(--wb-secondary);line-height:1.6;word-break:break-word;}",
      ".insp-meta-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;}",
      ".insp-meta-cell{background:var(--wb-inset);border-radius:8px;padding:8px 10px;display:flex;flex-direction:column;gap:3px;min-width:0;}",
      ".insp-meta-cell.full{grid-column:1 / -1;}",
      ".insp-meta-k{font-size:12px;font-weight:500;color:var(--wb-muted);}",
      ".insp-meta-v{font-size:12.5px;font-weight:500;color:var(--wb-ink);word-break:break-word;display:flex;flex-wrap:wrap;gap:5px;align-items:center;}",
      ".insp-meta-v .code-id{overflow-wrap:break-word;word-break:normal;}",
      ".insp-chip{border:none;border-radius:6px;padding:3px 8px;font-family:inherit;font-size:12px;font-weight:500;line-height:1.4;background:var(--wb-subtle);color:var(--wb-ink);display:inline-flex;align-items:center;gap:4px;max-width:100%;text-align:left;}",
      ".insp-chip-btn{cursor:pointer;touch-action:manipulation;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background-color 140ms cubic-bezier(0.23,1,0.32,1),color 140ms cubic-bezier(0.23,1,0.32,1),border-color 140ms cubic-bezier(0.23,1,0.32,1);}",
      ".insp-chip-btn:focus-visible{outline:2px solid var(--wb-accent);outline-offset:1px;}",
      ".insp-chip-here{background:var(--wb-accent-soft);color:var(--wb-accent-ink);}",
      ".insp-chip-contract{background:var(--wb-contract-soft);color:var(--wb-contract-ink);}",
      ".insp-chip-theory{background:var(--wb-theory-soft);color:var(--wb-theory-ink);}",
      ".insp-chip-ok{background:var(--wb-ok-soft);color:var(--wb-ok-ink);}",
      ".insp-chip-danger{background:var(--wb-danger-soft);color:var(--wb-danger);}",
      ".insp-chip-warn{background:var(--wb-change-bg);color:var(--wb-change-ink);}",
      ".insp-link-btn{border:none;background:transparent;padding:2px 4px;border-radius:5px;font-family:inherit;font-size:12px;font-weight:600;color:var(--wb-accent-ink);cursor:pointer;display:inline-flex;align-items:center;gap:4px;touch-action:manipulation;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background-color 140ms cubic-bezier(0.23,1,0.32,1),color 140ms cubic-bezier(0.23,1,0.32,1);}",
      ".insp-link-btn:focus-visible{outline:2px solid var(--wb-accent);outline-offset:1px;}",
      ".insp-flat-box{background:var(--wb-inset);border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:6px;}",
      ".insp-flat-box.danger{background:var(--wb-danger-soft);}",
      ".insp-flat-box.contract{background:var(--wb-contract-soft);}",
      ".insp-flat-box.ok{background:var(--wb-ok-soft);}",
      ".insp-flat-box.warn{background:var(--wb-change-bg);}",
      ".insp-example-preview{background:var(--wb-surface);}",
      ".insp-rel-list{display:flex;flex-direction:column;gap:6px;}",
      ".insp-rel-row{background:var(--wb-inset);border-radius:8px;padding:9px 10px;display:flex;flex-direction:column;gap:5px;transition:background-color 140ms cubic-bezier(0.23,1,0.32,1);}",
      ".insp-rel-top{display:flex;align-items:center;justify-content:space-between;gap:6px;}",
      ".insp-rel-target{border:none;background:transparent;padding:0;font-family:inherit;font-size:13px;font-weight:600;color:var(--wb-ink);cursor:pointer;display:inline-flex;align-items:center;gap:6px;text-align:left;min-width:0;touch-action:manipulation;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),color 140ms cubic-bezier(0.23,1,0.32,1);}",
      ".insp-rel-target:focus-visible{outline:2px solid var(--wb-accent);outline-offset:2px;border-radius:4px;}",
      ".insp-rel-dir-out{color:var(--wb-accent);flex:0 0 auto;display:inline-flex;}",
      ".insp-rel-dir-in{color:var(--wb-secondary);flex:0 0 auto;display:inline-flex;}",
      ".insp-rel-label{font-size:12.5px;color:var(--wb-secondary);word-break:break-word;}",
      ".insp-op-list{display:flex;flex-direction:column;gap:6px;}",
      ".insp-op-item{background:var(--wb-inset);border-radius:8px;overflow:hidden;}",
      ".insp-op-head{width:100%;border:none;background:transparent;padding:9px 11px;font-family:inherit;font-size:13px;font-weight:600;color:var(--wb-ink);cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:left;touch-action:manipulation;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background-color 140ms cubic-bezier(0.23,1,0.32,1);}",
      ".insp-op-head:focus-visible{outline:2px solid var(--wb-accent);outline-offset:-2px;}",
      ".insp-op-head-left{display:inline-flex;align-items:center;gap:6px;min-width:0;flex:1 1 auto;}",
      ".insp-op-chev{flex:0 0 auto;color:var(--wb-muted);transition:transform 160ms cubic-bezier(0.23,1,0.32,1);}",
      ".insp-op-item.open .insp-op-chev{transform:rotate(90deg);}",
      ".insp-op-body{padding:0 11px 11px;display:flex;flex-direction:column;gap:8px;font-size:12.5px;color:var(--wb-secondary);}",
      ".insp-op-rules{margin:0;padding-left:16px;display:flex;flex-direction:column;gap:4px;}",
      ".insp-op-rules strong{color:var(--wb-ink);font-weight:600;}",
      ".insp-field-row{display:flex;flex-direction:column;gap:2px;padding:7px 10px;border-radius:7px;background:var(--wb-inset);}",
      ".insp-field-top{display:flex;align-items:baseline;justify-content:space-between;gap:6px;flex-wrap:wrap;}",
      ".insp-field-name{font-size:12.5px;font-weight:600;color:var(--wb-ink);}",
      ".insp-field-type{font-size:12px;color:var(--wb-muted);}",
      ".insp-wiring-item{background:var(--wb-inset);border-radius:8px;padding:11px 12px;display:flex;flex-direction:column;gap:8px;}",
      ".insp-wiring-top{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;}",
      ".insp-wiring-title{font-size:13.5px;font-weight:600;color:var(--wb-ink);}",
      ".insp-full-btn{width:100%;border:none;border-radius:8px;padding:9px 12px;font-family:inherit;font-size:12.5px;font-weight:600;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;touch-action:manipulation;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background-color 140ms cubic-bezier(0.23,1,0.32,1),border-color 140ms cubic-bezier(0.23,1,0.32,1);}",
      ".insp-full-contract{background:var(--wb-contract-soft);color:var(--wb-contract-ink);}",
      ".insp-full-behavior{background:var(--wb-accent-soft);color:var(--wb-accent-ink);}",
      ".insp-full-btn:focus-visible{outline:2px solid var(--wb-accent);outline-offset:2px;}",
      ".insp-edge-endpoints{display:flex;align-items:center;gap:8px;flex-wrap:wrap;background:var(--wb-inset);border-radius:8px;padding:10px 12px;}",
      ".insp-po-kv{font-family:var(--wb-mono);font-size:12px;color:var(--wb-ink);background:color-mix(in srgb,var(--wb-surface) 75%,transparent);border-radius:5px;padding:5px 8px;word-break:break-word;}",
      ".insp-diag-item{background:var(--wb-inset);border-radius:8px;padding:9px 10px;display:flex;flex-direction:column;gap:4px;}",
      ".insp-diag-item.sev-error{background:var(--wb-danger-soft);}",
      ".insp-diag-item.sev-warning{background:var(--wb-change-bg);}",
      ".insp-diag-top{display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px;}",
      ".insp-diag-msg{font-size:12.5px;color:var(--wb-ink);word-break:break-word;}",
      ".insp-flash{animation:inspFlash 1.8s cubic-bezier(0.23,1,0.32,1);}",
      "#inspector details.formula{border-top-color:var(--wb-line);}",
      "#inspector details.formula>summary{background:var(--wb-subtle);color:var(--wb-secondary);touch-action:manipulation;transition:transform 120ms cubic-bezier(0.23,1,0.32,1),background-color 140ms cubic-bezier(0.23,1,0.32,1),color 140ms cubic-bezier(0.23,1,0.32,1);}",
      "#inspector details.formula>summary>svg{transition:transform 160ms cubic-bezier(0.23,1,0.32,1);flex:0 0 auto;}",
      "#inspector details.formula[open]>summary>svg{transform:rotate(90deg);}",
      "#inspector details.formula .formula-box{background:var(--wb-subtle);color:var(--wb-secondary);}",
      ".insp-sheet-handle,.insp-close-btn,.insp-cta,.insp-tab,.insp-chip-btn,.insp-link-btn,.insp-rel-target,.insp-op-head,.insp-full-btn,#inspector details.formula>summary{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;}",
      ".insp-close-btn:active,.insp-cta:active,.insp-tab:active,.insp-chip-btn:active,.insp-link-btn:active,.insp-rel-target:active,.insp-op-head:active,.insp-full-btn:active,#inspector details.formula>summary:active{transform:scale(0.97);}",
      ".insp-close-btn:active{background:var(--wb-subtle);}",
      ".insp-op-head:active{background:color-mix(in srgb,var(--wb-ink) 6%,transparent);}",
      "@keyframes inspFlash{0%{background:color-mix(in srgb,var(--wb-accent) 18%,transparent);border-radius:8px;}100%{background:transparent;}}",
      "@media (hover: hover) and (pointer: fine){",
      ".insp-close-btn:hover{background:var(--wb-subtle);color:var(--wb-ink);}",
      ".insp-cta-primary:hover{background:color-mix(in srgb,var(--wb-accent) 12%,var(--wb-accent-soft));}",
      ".insp-cta-contract:hover{background:color-mix(in srgb,var(--wb-contract) 12%,var(--wb-contract-soft));}",
      ".insp-cta-theory:hover{background:color-mix(in srgb,var(--wb-theory) 12%,var(--wb-theory-soft));}",
      ".insp-cta-neutral:hover,.insp-cta-flow:hover{background:color-mix(in srgb,var(--wb-ink) 6%,var(--wb-subtle));}",
      ".insp-cta-danger:hover{background:color-mix(in srgb,var(--wb-danger) 10%,var(--wb-danger-soft));}",
      ".insp-tab:hover{color:var(--wb-ink);}",
      ".insp-chip-btn:hover{background:var(--wb-accent-soft);color:var(--wb-accent-ink);}",
      ".insp-link-btn:hover{background:var(--wb-accent-soft);}",
      ".insp-rel-row:hover{background:var(--wb-subtle);}",
      ".insp-rel-target:hover{color:var(--wb-accent-ink);}",
      ".insp-op-head:hover{background:color-mix(in srgb,var(--wb-ink) 4%,transparent);}",
      ".insp-full-contract:hover{background:color-mix(in srgb,var(--wb-contract) 12%,var(--wb-contract-soft));}",
      ".insp-full-behavior:hover{background:color-mix(in srgb,var(--wb-accent) 12%,var(--wb-accent-soft));}",
      "#inspector details.formula>summary:hover{background:color-mix(in srgb,var(--wb-ink) 8%,var(--wb-subtle));color:var(--wb-ink);}",
      "}",
      "@media (pointer: coarse){",
      ".insp-close-btn{width:44px;height:44px;min-width:44px;min-height:44px;border-radius:10px;}",
      ".insp-title{font-size:17px;line-height:1.3;}",
      ".insp-sub{font-size:13px;}",
      ".insp-cta-row-mobile-only{display:flex;}",
      ".insp-cta-flow{display:inline-flex;}",
      ".insp-cta{min-height:44px;padding:10px 14px;font-size:14px;border-radius:10px;justify-content:center;}",
      ".insp-mobile-actions .insp-cta{flex:1 1 calc(50% - 4px);min-width:132px;}",
      ".insp-tablist{padding:4px;border-radius:10px;gap:4px;}",
      ".insp-tab{min-height:44px;padding:8px 6px;font-size:14px;border-radius:8px;min-width:0;}",
      ".insp-tab-count{font-size:12.5px;}",
      "#inspector-body{padding:14px 16px 28px;font-size:14.5px;line-height:1.6;}",
      ".insp-sec-title{font-size:14.5px;}",
      ".insp-desc{font-size:15px;line-height:1.6;}",
      ".insp-meta-k{font-size:12.5px;}",
      ".insp-meta-v{font-size:14px;}",
      ".insp-chip{font-size:12.5px;padding:5px 10px;}",
      ".insp-chip-btn{min-height:44px;padding:8px 12px;font-size:13.5px;border-radius:8px;}",
      ".insp-link-btn{min-height:44px;padding:8px 12px;font-size:13.5px;border-radius:8px;}",
      ".insp-rel-row{padding:10px 12px;gap:6px;border-radius:10px;}",
      ".insp-rel-target{min-height:44px;padding:6px 4px;font-size:14.5px;}",
      ".insp-rel-label{font-size:14px;line-height:1.5;}",
      ".insp-op-head{min-height:48px;padding:12px 14px;font-size:14.5px;}",
      ".insp-op-body{padding:0 14px 14px;font-size:14px;line-height:1.6;}",
      ".insp-field-row{padding:10px 12px;gap:4px;}",
      ".insp-field-name{font-size:14px;}",
      ".insp-field-type{font-size:13px;}",
      ".insp-wiring-item{padding:12px 14px;gap:10px;border-radius:10px;}",
      ".insp-wiring-title{font-size:15px;}",
      ".insp-full-btn{min-height:44px;padding:10px 14px;font-size:14px;border-radius:10px;}",
      ".insp-diag-item{padding:10px 12px;gap:6px;}",
      ".insp-diag-top{font-size:12.5px;}",
      ".insp-diag-msg{font-size:14px;}",
      ".insp-po-kv{font-size:12.5px;padding:7px 10px;}",
      "#inspector details.formula>summary{min-height:44px;padding:10px 12px;font-size:13.5px;display:flex;align-items:center;gap:6px;}",
      "#inspector input,#inspector textarea,#inspector select{font-size:16px;min-height:44px;}",
      "}",
      "@media (max-width: 768px){",
      ".insp-sheet-handle{display:flex;align-items:center;justify-content:center;width:100%;box-sizing:border-box;height:18px;min-height:18px;padding:7px 0 5px;border:none;background:var(--wb-surface);cursor:grab;flex:0 0 auto;touch-action:none;-webkit-tap-highlight-color:transparent;}",
      ".insp-sheet-handle:active{cursor:grabbing;}",
      ".insp-sheet-handle:active .insp-sheet-pill{transform:scaleX(1.12);background:var(--wb-muted);}",
      ".insp-sheet-handle:focus-visible{outline:2px solid var(--wb-accent);outline-offset:-2px;}",
      "#inspector-head{padding:1px 12px 5px;gap:6px;border-bottom:none;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;}",
      "#inspector-head.insp-head-no-tabs{border-bottom:1px solid var(--wb-line);}",
      "#inspector-head.insp-head-has-actions{padding:1px 12px 8px;gap:6px;}",
      ".insp-head-top{align-items:center;gap:8px;min-height:40px;}",
      ".insp-icon{width:28px;height:28px;border-radius:7px;}",
      ".insp-icon svg{width:16px;height:16px;}",
      ".insp-title-wrap{flex-direction:row;align-items:baseline;gap:6px;min-width:0;flex:1 1 auto;overflow:hidden;}",
      ".insp-title{font-size:16px;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;}",
      ".insp-sub{font-size:12px;line-height:1.25;flex:0 0 auto;flex-wrap:nowrap;white-space:nowrap;}",
      ".insp-sub-sep,.insp-sub-tech{display:none;}",
      "#inspector.is-expanded .insp-title-wrap{flex-wrap:wrap;overflow:visible;}",
      "#inspector.is-expanded .insp-title{white-space:normal;overflow:visible;text-overflow:clip;}",
      ".insp-close-btn{width:40px;height:40px;min-width:40px;min-height:40px;border-radius:9px;}",
      ".insp-cta-lbl-desktop{display:none;}",
      ".insp-cta-lbl-mobile{display:inline;}",
      ".insp-cta-row-mobile-only{display:flex;}",
      ".insp-cta-flow{display:inline-flex;}",
      ".insp-cta-row-single-inline,.insp-cta-row.insp-cta-row-single-inline{display:none;}",
      ".insp-cta{min-height:40px;padding:8px 12px;font-size:13.5px;border-radius:9px;justify-content:center;}",
      ".insp-cta.insp-cta-inline{display:inline-flex;flex:0 0 auto;min-height:36px;height:36px;padding:0 12px;font-size:13px;border-radius:999px;white-space:nowrap;gap:4px;}",
      ".insp-mobile-actions{flex-wrap:nowrap;gap:6px;padding:0;}",
      ".insp-mobile-actions .insp-cta{flex:1 1 0;min-width:0;min-height:36px;height:36px;padding:0 10px;font-size:13px;border-radius:9px;white-space:nowrap;gap:4px;}",
      ".insp-cta.insp-cta-inline{max-width:45vw;}",
      ".insp-mobile-actions.insp-cta-row-many{flex-wrap:wrap;}",
      ".insp-mobile-actions.insp-cta-row-many .insp-cta{flex:1 1 calc(50% - 3px);}",
      "#inspector-tabs{padding:0 12px 6px;border-bottom:1px solid var(--wb-line);}",
      ".insp-tablist{padding:2px;border-radius:9px;gap:3px;}",
      ".insp-tab{min-height:36px;padding:4px 6px;font-size:13.5px;line-height:1.2;border-radius:7px;min-width:0;}",
      ".insp-tab-count{font-size:12px;}",
      "#inspector-body{padding:10px 14px 24px;gap:10px;font-size:14px;line-height:1.5;}",
      "#inspector-body.insp-fade-bottom{-webkit-mask-image:linear-gradient(to bottom,#000 calc(100% - 22px),transparent 100%);mask-image:linear-gradient(to bottom,#000 calc(100% - 22px),transparent 100%);}",
      ".insp-sec{gap:8px;padding-top:10px;}",
      ".insp-sec-title{font-size:14px;}",
      ".insp-desc{font-size:14px;line-height:1.5;}",
      ".insp-meta-grid{gap:6px;}",
      ".insp-meta-cell{padding:8px 10px;gap:2px;border-radius:8px;}",
      ".insp-meta-k{font-size:11.5px;line-height:1.3;}",
      ".insp-meta-v{font-size:13.5px;line-height:1.35;}",
      ".insp-chip{font-size:12px;padding:4px 8px;}",
      ".insp-chip-btn{min-height:36px;padding:6px 10px;font-size:13px;border-radius:7px;}",
      ".insp-link-btn{min-height:38px;padding:6px 10px;font-size:13px;border-radius:7px;}",
      ".insp-rel-row{padding:9px 11px;gap:5px;border-radius:9px;}",
      ".insp-rel-target{min-height:38px;padding:4px 2px;font-size:14px;}",
      ".insp-rel-label{font-size:13.5px;line-height:1.45;}",
      ".insp-op-head{min-height:44px;padding:10px 12px;font-size:14px;}",
      ".insp-op-body{padding:0 12px 12px;font-size:13.5px;line-height:1.55;}",
      ".insp-field-row{padding:8px 10px;gap:3px;}",
      ".insp-field-name{font-size:13.5px;}",
      ".insp-field-type{font-size:12.5px;}",
      ".insp-wiring-item{padding:10px 12px;gap:8px;border-radius:9px;}",
      ".insp-wiring-title{font-size:14.5px;}",
      ".insp-full-btn{min-height:40px;padding:8px 12px;font-size:13.5px;border-radius:9px;}",
      ".insp-diag-item{padding:9px 11px;gap:5px;}",
      ".insp-diag-top{font-size:12px;}",
      ".insp-diag-msg{font-size:13.5px;}",
      ".insp-po-kv{font-size:12px;padding:6px 9px;}",
      "#inspector details.formula>summary{min-height:40px;padding:8px 10px;font-size:13px;display:flex;align-items:center;gap:6px;}",
      "}",
      "@media (prefers-color-scheme: dark){",
      ".insp-tablist{background:var(--wb-inset);border:1px solid var(--wb-line);}",
      ".insp-tab.active,.insp-tab.is-active{background:var(--wb-subtle);color:var(--wb-ink);box-shadow:var(--wb-shadow-card),inset 0 1px 0 var(--wb-line);}",
      ".insp-cta-primary,.insp-full-behavior{border:1px solid var(--wb-accent-border);}",
      ".insp-cta-contract,.insp-full-contract{border:1px solid var(--wb-contract-border);}",
      ".insp-cta-theory{border:1px solid var(--wb-theory-border);}",
      ".insp-cta-neutral,.insp-cta-flow{border:1px solid var(--wb-line-card);}",
      ".insp-cta-danger,.insp-chip-danger{color:var(--wb-danger-ink);}",
      ".insp-cta-danger{border:1px solid var(--wb-danger-border);}",
      ".insp-meta-cell,.insp-flat-box,.insp-rel-row,.insp-op-item,.insp-field-row,.insp-wiring-item,.insp-edge-endpoints,.insp-diag-item{border:1px solid var(--wb-line);}",
      ".insp-flat-box.danger,.insp-diag-item.sev-error{border-color:rgba(248,113,113,0.32);}",
      ".insp-flat-box.contract{border-color:var(--wb-contract-border);}",
      ".insp-flat-box.ok{border-color:rgba(74,222,128,0.28);}",
      ".insp-flat-box.warn,.insp-diag-item.sev-warning{border-color:rgba(251,191,36,0.34);}",
      ".insp-example-preview{background:var(--wb-surface);border-color:var(--wb-line-card);}",
      ".insp-po-kv{background:rgba(18,19,22,0.68);border:1px solid var(--wb-line);color:var(--wb-ink);}",
      ".insp-chip{border:1px solid var(--wb-line);}",
      ".insp-chip-here{border-color:var(--wb-accent-border);}",
      ".insp-chip-contract{border-color:var(--wb-contract-border);}",
      ".insp-chip-theory{border-color:var(--wb-theory-border);}",
      ".insp-chip-ok{border-color:rgba(74,222,128,0.28);}",
      ".insp-chip-danger{border-color:rgba(248,113,113,0.32);}",
      ".insp-chip-warn{border-color:rgba(251,191,36,0.34);}",
      "#inspector details.formula>summary{background:var(--wb-subtle);color:var(--wb-secondary);border:1px solid var(--wb-line);}",
      "#inspector details.formula .formula-box{background:var(--wb-canvas);color:var(--wb-secondary);border:1px solid var(--wb-line);}",
      "}",
      "@media (prefers-color-scheme: dark) and (hover: hover) and (pointer: fine){",
      ".insp-cta-primary:hover,.insp-full-behavior:hover{background:rgba(59,130,246,0.30);}",
      ".insp-cta-contract:hover,.insp-full-contract:hover{background:rgba(249,115,22,0.30);}",
      ".insp-cta-theory:hover{background:rgba(139,92,246,0.30);}",
      ".insp-cta-neutral:hover,.insp-cta-flow:hover{background:rgba(255,255,255,0.12);}",
      ".insp-cta-danger:hover{background:rgba(239,68,68,0.30);}",
      ".insp-op-head:hover{background:rgba(255,255,255,0.06);}",
      "#inspector details.formula>summary:hover{background:rgba(255,255,255,0.10);color:var(--wb-ink);}",
      "}",
      "@media (prefers-reduced-motion: reduce){.insp-sheet-pill,.insp-close-btn,.insp-cta,.insp-tab,.insp-chip-btn,.insp-link-btn,.insp-rel-row,.insp-rel-target,.insp-op-head,.insp-op-chev,.insp-full-btn,#inspector details.formula>summary,#inspector details.formula>summary>svg{transition:none;}.insp-flash{animation:none;}}"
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

  function icon(name, size) {
    var s = size || 14;
    var lib = window.__ssotIcons;
    if (lib && typeof lib[name] === "string") return lib[name];
    var map = {
      close: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>',
      chevronRight: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.75L10.25 8 6 12.25"/></svg>',
      arrowRight: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h10M9.25 4.25L13 8l-3.75 3.75"/></svg>',
      arrowLeft: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 8H3M6.75 4.25L3 8l3.75 3.75"/></svg>',
      drillDown: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4l8 8M12 6.5V12H6.5"/></svg>',
      openFull: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 11L11.5 4.5M6.5 4.5h5v5"/></svg>',
      play: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4.5 3.25l8.25 4.75-8.25 4.75V3.25z"/></svg>',
      check: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-6.5"/></svg>',
      warn: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5l5.75 10.25H2.25L8 2.5zM8 6.5v3"/><circle cx="8" cy="11.2" r="0.6" fill="currentColor" stroke="none"/></svg>',
      link: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 9.5l3-3M5 11l-1.25 1.25a2.1 2.1 0 0 1-3-3L2 8m9-3l1.25-1.25a2.1 2.1 0 0 1 3 3L14 8"/></svg>',
      component: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="4.75" height="4.75" rx="1"/><rect x="8.75" y="2.5" width="4.75" height="4.75" rx="1"/><rect x="2.5" y="8.75" width="4.75" height="4.75" rx="1"/><rect x="8.75" y="8.75" width="4.75" height="4.75" rx="1"/></svg>',
      contract: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.25l5 2v3.6c0 2.95-2.1 5.15-5 5.9-2.9-.75-5-2.95-5-5.9v-3.6l5-2z"/></svg>',
      layers: '<svg width="' + s + '" height="' + s + '" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.25L2 5.25 8 8.25 14 5.25 8 2.25z"/><path d="M2 8.25l6 3 6-3"/><path d="M2 11.25l6 3 6-3"/></svg>'
    };
    return map[name] || map.component;
  }

  function kindIcon(kind) {
    var lib = window.__ssotIcons;
    if (lib && typeof lib.kind === "function") return lib.kind(kind || "component");
    if (lib && kind && typeof lib[kind] === "string") return lib[kind];
    if (kind === "contract" || kind === "business") return icon("contract", 16);
    if (kind === "layers" || kind === "architecture") return icon("layers", 16);
    return icon("component", 16);
  }

  function splitIdWbr(value) {
    return esc(value).replace(/([._])/g, "$1<wbr>");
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

  function getEl(id) {
    return document.getElementById(id);
  }

  function syncInspectInput(val) {
    var inp = getEl("ssot-inspect");
    if (inp) inp.value = val || "";
  }

  function explainBadgeHtml(status) {
    if (status === "fresh") return '<span class="insp-chip insp-chip-ok">${sq(t.explainFresh)}</span>';
    if (status === "stale") return '<span class="insp-chip insp-chip-warn">${sq(t.explainStale)}</span>';
    if (status === "missing") return '<span class="insp-chip">${sq(t.explainMissing)}</span>';
    return "";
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

  function poSummaryInfo(obligations) {
    var list = obligations || [];
    var failed = list.filter(function (o) { return o.status === "refuted"; });
    var partial = list.filter(function (o) { return o.status === "partial"; });
    var provable = list.filter(function (o) { return o.status === "proved"; });
    var maybe = list.filter(function (o) { return o.status === "exhausted"; });
    if (failed.length > 0) {
      return { cls: "insp-chip-danger", dot: "insp-dot-bad", text: "${dq(t.poFailed)}" + failed.length + ")", failed: failed, partial: partial };
    }
    if (partial.length > 0) {
      return { cls: "insp-chip-warn", dot: "insp-dot-warn", text: "${dq(t.poPartial)}" + partial.length + ")", failed: [], partial: partial };
    }
    if (list.length === 0) {
      return { cls: "", dot: "insp-dot-muted", text: "${dq(t.poDefined)}", failed: [], partial: [] };
    }
    if (provable.length === list.length) {
      return { cls: "insp-chip-ok", dot: "insp-dot-ok", text: "${dq(t.poAllProved)}" + provable.length + ")", failed: [], partial: [] };
    }
    if (provable.length + maybe.length === 0) {
      return { cls: "", dot: "insp-dot-muted", text: "${dq(t.poUnchecked)}" + list.length + ")", failed: [], partial: [] };
    }
    return { cls: "insp-chip-ok", dot: "insp-dot-ok", text: "${dq(t.poSampled)}" + (provable.length + maybe.length) + "/" + list.length + ")", failed: [], partial: [] };
  }

  function formatCounterexample(ce) {
    if (!ce || typeof ce !== "object") return "";
    var keys = Object.keys(ce);
    if (keys.length === 0) return "";
    return keys.map(function (k) { return k + " = " + ce[k]; }).join("${dq(t.listSep)}");
  }

  function renderFailedPOBlock(failedList, partialList) {
    var parts = [];
    if (failedList && failedList.length > 0) {
      parts.push('<div class="insp-flat-box danger">' +
        '<div style="display:flex;align-items:center;gap:6px;font-weight:600;color:var(--wb-danger)">' + icon("warn", 14) + '<span>${sq(t.poCeTitlePre)}' + failedList.length + '${sq(t.poCeTitlePost)}</span></div>' +
        failedList.map(function (po) {
          var ceText = formatCounterexample(po.counterexample);
          return '<div style="display:flex;flex-direction:column;gap:4px">' +
            '<div style="font-size:12.5px;font-weight:600;color:var(--wb-ink)">' + esc(humanPoKindLabel(po.kind)) + " · " + esc(po.name) + '</div>' +
            (po.message ? '<div style="font-size:12px;color:var(--wb-secondary)">' + esc(po.message) + '</div>' : "") +
            (ceText ? '<div class="insp-po-kv">${sq(t.counterexample)}' + esc(ceText) + '</div>' : "") +
            '</div>';
        }).join("") +
        '</div>');
    }
    if (partialList && partialList.length > 0) {
      parts.push('<div class="insp-flat-box warn">' +
        '<div style="display:flex;align-items:center;gap:6px;font-weight:600;color:var(--wb-change-ink)">' + icon("warn", 14) + '<span>${sq(t.poPartialTitlePre)}' + partialList.length + '${sq(t.poPartialTitlePost)}</span></div>' +
        partialList.map(function (po) {
          return '<div style="display:flex;flex-direction:column;gap:3px">' +
            '<div style="font-size:12.5px;font-weight:600;color:var(--wb-ink)">' + esc(humanPoKindLabel(po.kind)) + " · " + esc(po.name) + '</div>' +
            (po.message ? '<div style="font-size:12px;color:var(--wb-secondary)">' + esc(po.message) + '</div>' : "") +
            '</div>';
        }).join("") +
        '</div>');
    }
    return parts.join("");
  }

  function extractReqIds(element, contract) {
    var set = new Set();
    if (element && Array.isArray(element.reqIds)) {
      for (var i = 0; i < element.reqIds.length; i++) set.add(element.reqIds[i]);
    }
    var texts = [];
    if (element) {
      if (element.description) texts.push(element.description);
      if (Array.isArray(element.tags)) texts.push(element.tags.join(" "));
    }
    if (contract && contract.summary) texts.push(contract.summary);
    for (var t = 0; t < texts.length; t++) {
      var re = new RegExp(${JSON.stringify(REQ_ID_SOURCE)}, "gi");
      var m;
      while ((m = re.exec(texts[t])) !== null) set.add("REQ-" + m[1]);
    }
    return Array.from(set);
  }

  function isOldPatch(item) {
    return Boolean(item && (item.patch === "removed" || item.patch === "before"));
  }

  function findSceneItem(items, nodeId) {
    return items.find(function (n) { return n.id === nodeId; }) ||
      items.find(function (n) { return n.elementFqn === nodeId && !isOldPatch(n); }) ||
      null;
  }

  function resolveNodeContext(nodeId) {
    var diagram = ctx.state.current;
    var scene = diagram && diagram.scene ? diagram.scene : null;
    var sceneNode = null;
    var sceneFrame = null;
    if (scene) {
      sceneNode = findSceneItem(scene.nodes, nodeId);
      if (!sceneNode) sceneFrame = findSceneItem(scene.frames, nodeId);
    }
    var old = isOldPatch(sceneNode || sceneFrame);
    var wb = old ? null : ctx.wb;
    var fqn = (sceneNode && sceneNode.elementFqn) || (sceneFrame && sceneFrame.elementFqn) || nodeId;
    var element = wb && wb.elements ? (wb.elements[fqn] || wb.elements[nodeId] || null) : null;
    if (!element && wb && wb.contracts && wb.contracts[nodeId]) {
      var cObj = wb.contracts[nodeId];
      if (cObj.elementFqn && wb.elements && wb.elements[cObj.elementFqn]) {
        element = wb.elements[cObj.elementFqn];
        fqn = element.fqn;
      }
    }
    var contractModule = old ? null : (element && element.contractModule) ||
      (sceneNode && sceneNode.contractModule) ||
      (wb && wb.contracts && wb.contracts[nodeId] ? nodeId : null);
    var contract = contractModule && wb && wb.contracts ? (wb.contracts[contractModule] || null) : null;

    var wiringModules = [];
    var seenW = new Set();
    if (element && Array.isArray(element.wiringModules)) {
      for (var w = 0; w < element.wiringModules.length; w++) {
        if (!seenW.has(element.wiringModules[w])) {
          seenW.add(element.wiringModules[w]);
          wiringModules.push(element.wiringModules[w]);
        }
      }
    }
    if (wb && wb.wirings) {
      var allWKeys = Object.keys(wb.wirings);
      for (var k = 0; k < allWKeys.length; k++) {
        var wk = allWKeys[k];
        if (seenW.has(wk)) continue;
        var wr = wb.wirings[wk];
        var touchesContract = contractModule && Array.isArray(wr.contracts) && wr.contracts.some(function (c) { return c.module === contractModule; });
        var touchesFqn = element && Array.isArray(wr.participatingFqns) && wr.participatingFqns.indexOf(element.fqn) >= 0;
        if (touchesContract || touchesFqn) {
          seenW.add(wk);
          wiringModules.push(wk);
        }
      }
    }
    var wirings = wiringModules
      .map(function (m) { return wb && wb.wirings ? wb.wirings[m] : null; })
      .filter(Boolean);

    var isTheory = Boolean(contract && contract.kind === "theory");
    var title = (element && element.title) || (contract && contract.title) || (sceneNode && sceneNode.title) || (sceneFrame && sceneFrame.title) ||
      (diagram && diagram.nodeLabels && diagram.nodeLabels[nodeId]) || nodeId;
    var kind = isTheory ? "theory" : ((element && element.kind) || (sceneNode && sceneNode.kind) || (sceneFrame && sceneFrame.kind) || (contractModule ? "contract" : "component"));
    var kindLabel = isTheory ? "${dq(t.kindTheory)}" : ((element && element.kindLabel) || (sceneNode && sceneNode.kindLabel) || (sceneFrame && sceneFrame.kindLabel) || "${dq(t.kindElement)}");
    var isLayersDiagram = Boolean(diagram && diagram.kind === "layers");
    var rawSceneTech = (sceneNode && sceneNode.technology) || (sceneFrame && sceneFrame.technology) || null;
    var safeSceneTech = rawSceneTech && !isLayersDiagram && rawSceneTech !== contractModule && rawSceneTech !== nodeId ? rawSceneTech : null;
    var technology = element ? (element.technology || null) : safeSceneTech;
    var rawSceneDesc = (sceneNode && sceneNode.description) || (sceneFrame && sceneFrame.description) || "";
    var safeSceneDesc = rawSceneDesc && (!isLayersDiagram || (rawSceneDesc !== fqn && rawSceneDesc !== nodeId)) ? rawSceneDesc : "";
    var description = (element && element.description) || (contract && contract.summary) || safeSceneDesc || "";
    var iconSvg = (element && element.iconSvg) || (sceneNode && sceneNode.iconSvg) || (sceneFrame && sceneFrame.iconSvg) || null;
    var ownViews = ((element && element.ownViews) || []).filter(function (v) { return ctx.byId.has(v.id); });
    if (ownViews.length === 0) {
      var sceneDrill = (sceneNode && sceneNode.drillViewId) || (sceneFrame && sceneFrame.drillViewId) || null;
      if (sceneDrill && ctx.byId.has(sceneDrill)) ownViews = [{ id: sceneDrill, title: ctx.byId.get(sceneDrill).title }];
    }
    var titledViews = ownViews.length > 1;
    if (titledViews) ownViews = ownViews.filter(function (v) { return !diagram || v.id !== diagram.id; });
    var scope = diagram && diagram.kind === "view" ? diagram.viewOfFqn : null;
    var isOutside = Boolean(scope && element) && !isSameOrDescendant(element.fqn, scope) && !isSameOrDescendant(scope, element.fqn);
    var homeViewId = isOutside && element.homeViewId !== diagram.id && ctx.byId.has(element.homeViewId) ? element.homeViewId : null;

    return {
      old: old,
      nodeId: nodeId,
      fqn: isTheory ? null : (element ? element.fqn : fqn),
      element: element,
      sceneNode: sceneNode,
      sceneFrame: sceneFrame,
      contractModule: contractModule,
      contract: contract,
      isTheory: isTheory,
      wirings: wirings,
      title: title,
      kind: kind,
      kindLabel: kindLabel,
      technology: technology,
      description: description,
      iconSvg: iconSvg,
      ownViews: ownViews,
      titledViews: titledViews,
      homeViewId: homeViewId
    };
  }

  function elementDiagnostics(nodeCtx) {
    if (nodeCtx.old) return [];
    var all = (ctx.site && ctx.site.diagnostics) || [];
    return all.filter(function (d) {
      if (nodeCtx.fqn && d.elementFqn === nodeCtx.fqn) return true;
      if (d.nodeId && (d.nodeId === nodeCtx.nodeId || d.nodeId === nodeCtx.fqn)) return true;
      if (nodeCtx.fqn && d.subject && d.subject.indexOf(nodeCtx.fqn) >= 0) return true;
      if (nodeCtx.contractModule && d.subject && d.subject.indexOf(nodeCtx.contractModule) >= 0) return true;
      return false;
    });
  }

  function renderDiagItems(diags) {
    if (!diags || diags.length === 0) {
      return '<div class="insp-flat-box ok" style="flex-direction:row;align-items:center;gap:6px;color:var(--wb-ok-ink);font-size:12.5px">' +
        icon("check", 14) + '<span>${sq(t.noDiag)}</span></div>';
    }
    return diags.map(function (d) {
      var sevLabel = d.severity === "error" ? "${dq(t.sevError)}" : d.severity === "warning" ? "${dq(t.sevWarning)}" : "${dq(t.sevInfo)}";
      var sevCls = d.severity === "error" ? "insp-chip-danger" : d.severity === "warning" ? "insp-chip-warn" : "insp-chip-here";
      var jump = d.diagramId && ctx.byId.has(d.diagramId)
        ? '<button type="button" class="insp-link-btn" data-insp-open="' + esc(d.diagramId) + '"' + (d.nodeId ? ' data-insp-open-node="' + esc(d.nodeId) + '"' : "") + '>${sq(t.locate)}' + icon("arrowRight", 12) + '</button>'
        : "";
      return '<div class="insp-diag-item sev-' + esc(d.severity) + '">' +
        '<div class="insp-diag-top">' +
          '<span class="insp-chip ' + sevCls + '">' + sevLabel + '</span>' +
          '<span class="code-id">' + esc(d.carrier + "/" + d.rule) + '</span>' +
        '</div>' +
        '<div class="insp-diag-msg">' + esc(d.message) + '</div>' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;font-size:12px;color:var(--wb-muted)">' +
          '<span>' + esc(formatRelLocation(d.location) || d.subject) + '</span>' + jump +
        '</div>' +
      '</div>';
    }).join("");
  }

  function renderOldOverview(nodeCtx) {
    var item = nodeCtx.sceneNode || nodeCtx.sceneFrame;
    var tags = item.tags || [];
    return '<section class="insp-sec" id="insp-overview">' +
        (nodeCtx.description
          ? '<p class="insp-desc">' + esc(nodeCtx.description) + '</p>'
          : '<p class="insp-desc muted">${sq(t.noDescription)}</p>') +
        '<div class="insp-meta-grid">' +
          '<div class="insp-meta-cell"><span class="insp-meta-k">${sq(t.metaKind)}</span><div class="insp-meta-v">' + esc(nodeCtx.kindLabel) + '</div></div>' +
          '<div class="insp-meta-cell"><span class="insp-meta-k">${sq(t.metaTech)}</span><div class="insp-meta-v">' + esc(nodeCtx.technology || "${dq(t.notSpecified)}") + '</div></div>' +
          (item.groupName ? '<div class="insp-meta-cell full"><span class="insp-meta-k">${sq(t.metaGroup)}</span><div class="insp-meta-v">' + esc(item.groupName) + '</div></div>' : "") +
          '<div class="insp-meta-cell full"><span class="insp-meta-k">${sq(t.metaId)}</span><div class="insp-meta-v"><span class="code-id">' + splitIdWbr(item.elementFqn || item.id.replace(/~before$/, "")) + '</span></div></div>' +
          (tags.length > 0 ? '<div class="insp-meta-cell full"><div class="tag-row">' + tags.map(function (tag) { return '<span class="insp-chip">#' + esc(tag) + '</span>'; }).join("") + '</div></div>' : "") +
        '</div>' +
      '</section>';
  }

  function renderOverviewTab(nodeCtx, diags) {
    if (nodeCtx.old) return renderOldOverview(nodeCtx);
    if (nodeCtx.isTheory && nodeCtx.contract) {
      var th = nodeCtx.contract;
      var poInfo = poSummaryInfo(collectContractPOs(th));
      var importedByChips = (th.importedBy || []).map(function (imp) {
        var dest = (imp.kind === "theory" ? "theory:" : "contract:") + imp.module;
        var cls = imp.kind === "theory" ? "insp-chip-theory" : "insp-chip-contract";
        return ctx.byId.has(dest)
          ? '<button type="button" class="insp-chip insp-chip-btn ' + cls + '" data-insp-open="' + esc(dest) + '">' + esc(imp.title) + '</button>'
          : '<span class="insp-chip">' + esc(imp.title) + '</span>';
      }).join("");
      var importsChips = (th.imports || []).map(function (imp) {
        var dest = (imp.kind === "theory" ? "theory:" : "contract:") + imp.module;
        return ctx.byId.has(dest)
          ? '<button type="button" class="insp-chip insp-chip-btn insp-chip-theory" data-insp-open="' + esc(dest) + '">' + esc(imp.title) + '</button>'
          : '<span class="insp-chip">' + esc(imp.title) + '</span>';
      }).join("");
      var lawCount = (th.operations || []).filter(function (o) { return Boolean(o.isLaw); }).length;
      var fnCount = (th.operations || []).length - lawCount;
      var typeCount = th.types && Array.isArray(th.types.nodes) ? th.types.nodes.filter(function (n) { return n.module === th.module; }).length : 0;
      return '<section class="insp-sec" id="insp-overview">' +
          (nodeCtx.description
            ? '<p class="insp-desc">' + esc(nodeCtx.description) + '</p>'
            : '<p class="insp-desc muted">${sq(t.theoryDescFallback)}</p>') +
          '<div class="insp-meta-grid">' +
            '<div class="insp-meta-cell"><span class="insp-meta-k">${sq(t.metaLayer)}</span><div class="insp-meta-v"><span class="insp-chip insp-chip-theory">${sq(t.kindTheory)}</span></div></div>' +
            '<div class="insp-meta-cell"><span class="insp-meta-k">${sq(t.metaPo)}</span><div class="insp-meta-v"><span class="insp-chip ' + poInfo.cls + '">' + esc(poInfo.text) + '</span></div></div>' +
            '<div class="insp-meta-cell full"><span class="insp-meta-k">${sq(t.metaContents)}</span><div class="insp-meta-v">' +
              '<span class="insp-chip">${sq(t.typesPre)}' + typeCount + '${sq(t.typesPost)}</span>' +
              '<span class="insp-chip">${sq(t.fnsPre)}' + fnCount + '${sq(t.fnsPost)}</span>' +
              (lawCount > 0 ? '<span class="insp-chip insp-chip-ok">${sq(t.lawsPre)}' + lawCount + '${sq(t.lawsPost)}</span>' : "") +
            '</div></div>' +
            '<div class="insp-meta-cell full"><span class="insp-meta-k">${sq(t.metaModuleId)}</span><div class="insp-meta-v"><span class="code-id">' + splitIdWbr(th.module) + '</span></div></div>' +
            (importsChips ? '<div class="insp-meta-cell full"><span class="insp-meta-k">${sq(t.metaImports)}</span><div class="insp-meta-v">' + importsChips + '</div></div>' : "") +
            (importedByChips ? '<div class="insp-meta-cell full"><span class="insp-meta-k">${sq(t.metaImportedBy)}</span><div class="insp-meta-v">' + importedByChips + '</div></div>' : "") +
          '</div>' +
        '</section>' +
        '<section class="insp-sec" id="insp-diag">' +
          '<div class="insp-sec-head">' +
            '<h3 class="insp-sec-title">${sq(t.diagSection)}${sq(t.lp)}' + diags.length + '${sq(t.rp)}</h3>' +
            '<button type="button" class="insp-link-btn" data-insp-all-diag="1">${sq(t.allDiag)}' + icon("arrowRight", 12) + '</button>' +
          '</div>' +
          renderDiagItems(diags) +
        '</section>';
    }
    var el = nodeCtx.element;
    var wb = ctx.wb;
    var reqIds = extractReqIds(el, nodeCtx.contract);
    var tags = (el && el.tags) || (nodeCtx.sceneNode && nodeCtx.sceneNode.tags) || (nodeCtx.sceneFrame && nodeCtx.sceneFrame.tags) || [];

    var parentHtml = '<span class="muted">${sq(t.topLevel)}</span>';
    if (el && el.parent) {
      var pEl = wb && wb.elements ? wb.elements[el.parent] : null;
      var pLabel = pEl ? pEl.title : el.parent;
      parentHtml = '<button type="button" class="insp-chip insp-chip-btn" data-insp-locate="' + esc(el.parent) + '">' + esc(pLabel) + '</button>';
    }

    var childrenCell = "";
    if (el && Array.isArray(el.children) && el.children.length > 0) {
      var limit = expandedChildren ? el.children.length : 8;
      var shown = el.children.slice(0, limit);
      var chips = shown.map(function (cfqn) {
        var cEl = wb && wb.elements ? wb.elements[cfqn] : null;
        return '<button type="button" class="insp-chip insp-chip-btn" data-insp-locate="' + esc(cfqn) + '">' + esc(cEl ? cEl.title : cfqn) + '</button>';
      }).join("");
      var moreBtn = el.children.length > 8
        ? '<button type="button" class="insp-link-btn" data-insp-toggle-children="1">' + (expandedChildren ? "${dq(t.collapse)}" : "${dq(t.expandAllPre)}" + el.children.length + "${dq(t.expandAllPost)}") + '</button>'
        : "";
      childrenCell = '<div class="insp-meta-cell full">' +
        '<span class="insp-meta-k">${sq(t.children)}${sq(t.lp)}' + el.children.length + '${sq(t.rp)}</span>' +
        '<div class="insp-meta-v">' + chips + moreBtn + '</div>' +
      '</div>';
    }

    var codeRefs = el && Array.isArray(el.codeRefs) ? el.codeRefs : [];
    var codeRefsCell = codeRefs.length > 0
      ? '<div class="insp-meta-cell full">' +
          '<span class="insp-meta-k">${sq(t.metaCodeRefs)}</span>' +
          '<div class="insp-meta-v">' + codeRefs.map(function (ref) {
            return '<span class="insp-chip"><span class="code-id">' + esc(ref).replace(/([/._])/g, "$1<wbr>") + '</span></span>';
          }).join("") + '</div>' +
        '</div>'
      : "";

    var visibleTags = tags.filter(function (tg) {
      var mapped = C4_TAG_MAP[tg];
      return !(mapped && mapped.hidden);
    });
    var tagsCell = visibleTags.length > 0
      ? '<div class="insp-meta-cell full">' +
          '<span class="insp-meta-k">${sq(t.tags)}</span>' +
          '<div class="insp-meta-v">' + visibleTags.map(function (tg) {
            var mapped = C4_TAG_MAP[tg];
            var cls = tg === "untrusted" ? "insp-chip-danger" : tg === "contract" ? "insp-chip-contract" : "";
            var label = mapped ? mapped.label : "#" + tg;
            return '<span class="insp-chip ' + cls + '">' + esc(label) + '</span>';
          }).join("") + '</div>' +
        '</div>'
      : "";

    var reqCell = reqIds.length > 0
      ? '<div class="insp-meta-cell full">' +
          '<span class="insp-meta-k">${sq(t.reqs)}</span>' +
          '<div class="insp-meta-v">' + reqIds.map(function (r) {
            return '<span class="insp-chip insp-chip-here">' + esc(r) + '</span>';
          }).join("") + '</div>' +
        '</div>'
      : "";

    var viewApps = [];
    var seenViews = new Set();
    if (el && Array.isArray(el.appearances)) {
      for (var i = 0; i < el.appearances.length; i++) {
        var app = el.appearances[i];
        if (!seenViews.has(app.viewId) && ctx.byId.has(app.viewId)) {
          seenViews.add(app.viewId);
          viewApps.push(app);
        }
      }
    }
    var curViewId = ctx.state.current ? ctx.state.current.id : null;
    var viewsCell = viewApps.length > 0
      ? '<div class="insp-meta-cell full">' +
          '<span class="insp-meta-k">${sq(t.appearsIn)}${sq(t.lp)}' + viewApps.length + '${sq(t.rp)}</span>' +
          '<div class="insp-meta-v">' + viewApps.map(function (app) {
            var isCur = app.viewId === curViewId;
            return '<button type="button" class="insp-chip insp-chip-btn' + (isCur ? " insp-chip-here" : "") + '" data-insp-open="' + esc(app.viewId) + '" data-insp-open-node="' + esc(app.nodeId || el.fqn) + '">' +
              esc(app.viewTitle) + (isCur ? "${dq(t.current)}" : "") +
            '</button>';
          }).join("") + '</div>' +
        '</div>'
      : "";

    var deployApps = el && Array.isArray(el.appearances)
      ? el.appearances.filter(function (a) { return a.viewKind === "deployment"; })
      : [];
    var hasUntrusted = tags.indexOf("untrusted") >= 0 || deployApps.some(function (a) { return a.untrusted; });
    var deploySection = "";
    if (deployApps.length > 0 || hasUntrusted) {
      var deployRows = deployApps.map(function (dApp) {
        return '<div class="insp-flat-box' + (dApp.untrusted ? " danger" : "") + '">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">' +
            '<span style="font-weight:600;font-size:12.5px">' + esc(dApp.hostTitle || "${dq(t.deployHost)}") + '</span>' +
            (ctx.byId.has(dApp.viewId)
              ? '<button type="button" class="insp-link-btn" data-insp-open="' + esc(dApp.viewId) + '" data-insp-open-node="' + esc(dApp.nodeId || el.fqn) + '">' + esc(dApp.viewTitle) + " " + icon("openFull", 12) + '</button>'
              : '<span class="muted" style="font-size:12px">' + esc(dApp.viewTitle) + '</span>') +
          '</div>' +
          (dApp.untrusted
            ? '<div style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--wb-danger)">' + icon("warn", 13) + '<span>${sq(t.untrustedTag)}</span></div>'
            : '<div style="font-size:12px;color:var(--wb-muted)">${sq(t.trustedZone)}</div>') +
        '</div>';
      }).join("");
      if (deployApps.length === 0 && hasUntrusted) {
        deployRows = '<div class="insp-flat-box danger"><div style="display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;color:var(--wb-danger)">' + icon("warn", 14) + '<span>${sq(t.markedUntrusted)}</span></div></div>';
      }
      deploySection = '<section class="insp-sec" id="insp-deploy">' +
        '<div class="insp-sec-head"><h3 class="insp-sec-title">${sq(t.deploySection)}</h3></div>' +
        deployRows +
      '</section>';
    }

    return '<section class="insp-sec" id="insp-overview">' +
        (nodeCtx.description
          ? '<p class="insp-desc">' + esc(nodeCtx.description) + '</p>'
          : '<p class="insp-desc muted">${sq(t.noDescription)}</p>') +
        '<div class="insp-meta-grid">' +
          '<div class="insp-meta-cell"><span class="insp-meta-k">${sq(t.metaKind)}</span><div class="insp-meta-v">' + esc(nodeCtx.kindLabel) + '</div></div>' +
          '<div class="insp-meta-cell"><span class="insp-meta-k">${sq(t.metaTech)}</span><div class="insp-meta-v">' + esc(nodeCtx.technology || "${dq(t.notSpecified)}") + '</div></div>' +
          '<div class="insp-meta-cell' + (el && el.group ? "" : " full") + '"><span class="insp-meta-k">${sq(t.metaParent)}</span><div class="insp-meta-v">' + parentHtml + '</div></div>' +
          (el && el.group ? '<div class="insp-meta-cell"><span class="insp-meta-k">${sq(t.metaGroup)}</span><div class="insp-meta-v">' + esc(el.group) + '</div></div>' : "") +
          '<div class="insp-meta-cell full"><span class="insp-meta-k">${sq(t.metaId)}</span><div class="insp-meta-v"><span class="code-id">' + splitIdWbr(nodeCtx.fqn) + '</span></div></div>' +
          codeRefsCell +
          childrenCell +
          tagsCell +
          reqCell +
          viewsCell +
        '</div>' +
      '</section>' +
      deploySection +
      '<section class="insp-sec" id="insp-diag">' +
        '<div class="insp-sec-head">' +
          '<h3 class="insp-sec-title">${sq(t.diagSection)}${sq(t.lp)}' + diags.length + '${sq(t.rp)}</h3>' +
          '<button type="button" class="insp-link-btn" data-insp-all-diag="1">${sq(t.allDiag)}' + icon("arrowRight", 12) + '</button>' +
        '</div>' +
        renderDiagItems(diags) +
      '</section>';
  }

  function findSceneEdgeIndex(sourceFqn, targetFqn, relId) {
    var scene = ctx.state.current && ctx.state.current.scene;
    if (!scene || !Array.isArray(scene.edges)) return -1;
    if (relId) {
      for (var i = 0; i < scene.edges.length; i++) {
        var rids = scene.edges[i].relationIds;
        if (Array.isArray(rids) && rids.indexOf(relId) >= 0) return scene.edges[i].index;
      }
    }
    for (var j = 0; j < scene.edges.length; j++) {
      var e = scene.edges[j];
      if (e.source === sourceFqn && e.target === targetFqn) return e.index;
    }
    return -1;
  }

  function collectOldConnections(nodeCtx) {
    var scene = ctx.state.current.scene;
    var id = (nodeCtx.sceneNode || nodeCtx.sceneFrame).id;
    var ids = [id, id.replace(/~before$/, "")];
    var outDirect = [];
    var inDirect = [];
    scene.edges.forEach(function (e) {
      if (e.patch === "added" || e.patch === "after") return;
      var dir = ids.indexOf(e.source) >= 0 ? "out" : ids.indexOf(e.target) >= 0 ? "in" : null;
      if (!dir) return;
      var otherId = dir === "out" ? e.target : e.source;
      var otherOldId = otherId + "~before";
      var other = findSceneItem(scene.nodes, otherOldId) || findSceneItem(scene.frames, otherOldId) ||
        findSceneItem(scene.nodes, otherId) || findSceneItem(scene.frames, otherId);
      (dir === "out" ? outDirect : inDirect).push({
        relId: null,
        dir: dir,
        source: e.source,
        target: e.target,
        otherFqn: otherId,
        otherTitle: other ? other.title : otherId,
        otherKind: other ? other.kindLabel : "",
        label: e.label || "",
        description: "",
        kind: null,
        tags: [],
        edgeIndex: e.index
      });
    });
    return { outDirect: outDirect, inDirect: inDirect, outLower: [], inLower: [], total: outDirect.length + inDirect.length };
  }

  function collectConnections(nodeCtx) {
    if (nodeCtx.old) return collectOldConnections(nodeCtx);
    var wb = ctx.wb;
    var el = nodeCtx.element;
    var outDirect = [];
    var inDirect = [];
    var outLower = [];
    var inLower = [];

    if (el && wb && wb.relations) {
      var resolveList = function (ids, dir) {
        return (ids || []).map(function (rid) {
          var r = wb.relations[rid];
          if (!r) return null;
          var otherFqn = dir === "out" ? r.target : r.source;
          var otherEl = wb.elements ? wb.elements[otherFqn] : null;
          return {
            relId: rid,
            dir: dir,
            source: r.source,
            target: r.target,
            otherFqn: otherFqn,
            otherTitle: otherEl ? otherEl.title : otherFqn,
            otherKind: otherEl ? otherEl.kindLabel : "",
            label: r.title || "",
            description: r.description || "",
            kind: r.kind || null,
            tags: r.tags || [],
            edgeIndex: findSceneEdgeIndex(r.source, r.target, rid)
          };
        }).filter(Boolean);
      };
      outDirect = resolveList(el.directRelationsOut, "out");
      inDirect = resolveList(el.directRelationsIn, "in");
      outLower = resolveList(el.lowerRelationsOut, "out");
      inLower = resolveList(el.lowerRelationsIn, "in");
    } else if (ctx.state.current && Array.isArray(ctx.state.current.edges)) {
      var diag = ctx.state.current;
      for (var i = 0; i < diag.edges.length; i++) {
        var e = diag.edges[i];
        if (e.source === nodeCtx.nodeId) {
          outDirect.push({
            relId: null,
            dir: "out",
            source: e.source,
            target: e.target,
            otherFqn: e.target,
            otherTitle: (diag.nodeLabels && diag.nodeLabels[e.target]) || e.target,
            otherKind: "",
            label: e.label || "",
            description: "",
            kind: null,
            tags: [],
            edgeIndex: i
          });
        } else if (e.target === nodeCtx.nodeId) {
          inDirect.push({
            relId: null,
            dir: "in",
            source: e.source,
            target: e.target,
            otherFqn: e.source,
            otherTitle: (diag.nodeLabels && diag.nodeLabels[e.source]) || e.source,
            otherKind: "",
            label: e.label || "",
            description: "",
            kind: null,
            tags: [],
            edgeIndex: i
          });
        }
      }
    }

    return {
      outDirect: outDirect,
      inDirect: inDirect,
      outLower: outLower,
      inLower: inLower,
      total: outDirect.length + inDirect.length + outLower.length + inLower.length
    };
  }

  function renderRelationRows(list) {
    if (list.length === 0) {
      return '<div class="muted" style="font-size:12.5px">${sq(t.none)}</div>';
    }
    return '<div class="insp-rel-list">' + list.map(function (item) {
      var dirIcon = item.dir === "out"
        ? '<span class="insp-rel-dir-out" title="${sq(t.dirOut)}">' + icon("arrowRight", 13) + '</span>'
        : '<span class="insp-rel-dir-in" title="${sq(t.dirIn)}">' + icon("arrowLeft", 13) + '</span>';
      var edgeBtn = item.edgeIndex >= 0
        ? '<button type="button" class="insp-link-btn" data-insp-edge="' + item.edgeIndex + '">${sq(t.highlightEdge)}</button>'
        : "";
      var metaChips = [];
      if (item.kind) metaChips.push('<span class="insp-chip">' + esc(item.kind) + '</span>');
      for (var t = 0; t < item.tags.length; t++) {
        metaChips.push('<span class="insp-chip">#' + esc(item.tags[t]) + '</span>');
      }
      return '<div class="insp-rel-row">' +
        '<div class="insp-rel-top">' +
          '<button type="button" class="insp-rel-target" data-insp-locate="' + esc(item.otherFqn) + '">' +
            dirIcon +
            '<span>' + esc(item.otherTitle) + '</span>' +
            (item.otherKind ? '<span class="muted" style="font-size:12px;font-weight:400">' + esc(item.otherKind) + '</span>' : "") +
          '</button>' +
          edgeBtn +
        '</div>' +
        (item.label ? '<div class="insp-rel-label">' + esc(item.label) + '</div>' : "") +
        (item.description && item.description !== item.label ? '<div style="font-size:12px;color:var(--wb-muted)">' + esc(item.description) + '</div>' : "") +
        (metaChips.length > 0 ? '<div class="tag-row">' + metaChips.join("") + '</div>' : "") +
      '</div>';
    }).join("") + '</div>';
  }

  function renderConnectionsTab(conns) {
    var isLayers = Boolean(ctx.state.current && ctx.state.current.kind === "layers");
    var outHeading = isLayers ? "${dq(t.referencesRules)}" : "${dq(t.outCalls)}";
    var inHeading = isLayers ? "${dq(t.referencedByModules)}" : "${dq(t.inCalls)}";
    var lowerSection = "";
    if (conns.outLower.length > 0 || conns.inLower.length > 0) {
      lowerSection = '<section class="insp-sec" id="insp-connections-lower">' +
        '<div class="insp-sec-head"><h3 class="insp-sec-title">${sq(t.lowerConns)}${sq(t.lp)}' + (conns.outLower.length + conns.inLower.length) + '${sq(t.rp)}</h3></div>' +
        (conns.outLower.length > 0 ? '<div class="insp-meta-k">${sq(t.childOut)}${sq(t.lp)}' + conns.outLower.length + '${sq(t.rp)}</div>' + renderRelationRows(conns.outLower) : "") +
        (conns.inLower.length > 0 ? '<div class="insp-meta-k" style="margin-top:4px">${sq(t.childIn)}${sq(t.lp)}' + conns.inLower.length + '${sq(t.rp)}</div>' + renderRelationRows(conns.inLower) : "") +
      '</section>';
    }
    return '<section class="insp-sec" id="insp-connections">' +
        '<div class="insp-sec-head"><h3 class="insp-sec-title">' + outHeading + '${sq(t.lp)}' + conns.outDirect.length + '${sq(t.rp)}</h3></div>' +
        renderRelationRows(conns.outDirect) +
      '</section>' +
      '<section class="insp-sec">' +
        '<div class="insp-sec-head"><h3 class="insp-sec-title">' + inHeading + '${sq(t.lp)}' + conns.inDirect.length + '${sq(t.rp)}</h3></div>' +
        renderRelationRows(conns.inDirect) +
      '</section>' +
      lowerSection;
  }

  function sampleChip(label, sample) {
    if (!sample) return "";
    return '<span class="insp-chip">' + esc(label) + '${sq(t.sampleMatchedPre)}' + sample.trueCount + '${sq(t.sampleExcludedMid)}' + sample.falseCount + '${sq(t.sampleExcludedPost)}</span>';
  }

  function renderContractTab(contract) {
    if (!contract) {
      return '<section class="insp-sec" id="insp-contract"><div class="muted">${sq(t.noContract)}</div></section>';
    }
    var allPOs = collectContractPOs(contract);
    var poInfo = poSummaryInfo(allPOs);
    var topFailedHtml = (contract.blocked ? '<div class="insp-flat-box warn">' + icon("warn", 14) + '<span>' + esc(contract.blocked) + '</span></div>' : "") + renderFailedPOBlock(poInfo.failed, poInfo.partial);
    var parentMissing = contract.explainStatus === "missing";
    function itemExplainBadge(status) {
      if (!status) return "";
      if (status === "stale") return explainBadgeHtml("stale");
      if (status === "missing") return parentMissing ? "" : explainBadgeHtml("missing");
      if (status === "fresh") return parentMissing ? explainBadgeHtml("fresh") : "";
      return "";
    }

    var stateHtml = "";
    if (contract.state) {
      var st = contract.state;
      var fieldsHtml = (st.fields || []).map(function (f) {
        var same = f.title.trim() === f.name.trim();
        return '<div class="insp-field-row">' +
          '<div class="insp-field-top">' +
            '<span class="insp-field-name">' + esc(f.title) + (same ? "" : ' <span class="code-id">' + esc(f.name) + '</span>') + '</span>' +
            itemExplainBadge(f.explainStatus) +
          '</div>' +
          '<div class="insp-field-type">' + esc(f.plainType) + '</div>' +
          (f.description ? '<div style="font-size:12px;color:var(--wb-secondary)">' + esc(f.description) + '</div>' : "") +
        '</div>';
      }).join("");

      var invHtml = "";
      if (st.invDescription || (Array.isArray(st.invPlain) && st.invPlain.length > 0)) {
        var invBody = st.invDescription
          ? '<div style="font-size:12.5px;line-height:1.55;color:var(--wb-ink)">' + esc(st.invDescription) + '</div>'
          : '<ul class="insp-op-rules" style="color:var(--wb-ink)">' +
              st.invPlain.map(function (line) { return '<li>' + esc(line) + '</li>'; }).join("") +
            '</ul>';
        invHtml = '<div class="insp-flat-box contract">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">' +
            '<strong style="font-size:12.5px;color:var(--wb-contract-ink)">' + esc(st.invTitle || "${dq(t.invDefault)}") + '</strong>' +
            '<div class="tag-row">' +
              itemExplainBadge(st.invExplainStatus) +
              sampleChip("${dq(t.sampleLabel)}", st.invSample) +
            '</div>' +
          '</div>' +
          invBody +
        '</div>';
      }

      stateHtml = '<section class="insp-sec">' +
        '<div class="insp-sec-head">' +
          '<h3 class="insp-sec-title">${sq(t.stateGoverned)}' + esc(st.title) + '</h3>' +
          itemExplainBadge(st.explainStatus) +
        '</div>' +
        (st.description ? '<p class="insp-desc">' + esc(st.description) + '</p>' : "") +
        fieldsHtml +
        invHtml +
      '</section>';
    }

    var ops = contract.operations || [];
    var opsHtml = ops.map(function (op, idx) {
      var opKey = contract.module + ":" + op.name;
      var opPO = poSummaryInfo(op.obligations);
      var isOpen = openOps.has(opKey) || (openOps.size === 0 && (idx === 0 || opPO.failed.length > 0));
      var sameName = op.title.trim() === op.name.trim();
      var accessBadges = (op.reads || []).map(function (r) {
        return '<span class="insp-chip">${sq(t.reads)}' + esc(r.title) + '</span>';
      }).concat((op.writes || []).map(function (w) {
        return '<span class="insp-chip insp-chip-contract">${sq(t.writes)}' + esc(w.title) + '</span>';
      })).join("");

      var examplePreviewHtml = "";
      if (op.examples && Array.isArray(op.examples.allowedCases) && op.examples.allowedCases.length > 0) {
        var colMap = new Map();
        for (var ci = 0; ci < (op.examples.columns || []).length; ci++) {
          colMap.set(op.examples.columns[ci].id, op.examples.columns[ci].title);
        }
        var c0 = op.examples.allowedCases[0];
        var out0 = c0.outcomes && c0.outcomes[0];
        var diffParts = out0 && Array.isArray(out0.diffs)
          ? out0.diffs.filter(function (d) { return d.changed && d.after !== null; }).map(function (d) {
              var fLabel = colMap.get(d.field) || d.field;
              return esc(fLabel) + "${dq(t.colon)}" + esc(d.before) + " " + icon("arrowRight", 12) + ' <span class="changed">' + esc(d.after) + '</span>';
            })
          : [];
        examplePreviewHtml = '<div class="insp-flat-box insp-example-preview">' +
          '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px">' +
            '<span style="font-size:12px;font-weight:600;color:var(--wb-ink)">${sq(t.examplePreview)}</span>' +
            (ctx.byId.has("examples:" + contract.module)
              ? '<button type="button" class="insp-link-btn" data-insp-open="examples:' + esc(contract.module) + '" data-insp-open-node="port:' + esc(op.name) + '">${sq(t.allExamples)}' + icon("openFull", 12) + '</button>'
              : "") +
          '</div>' +
          '<div style="font-size:12px;color:var(--wb-secondary)">' + esc(c0.whenPlain) + " · " + esc(c0.callPlain) + '</div>' +
          (diffParts.length > 0 ? '<div style="font-size:12px;display:flex;flex-direction:column;gap:3px">' + diffParts.map(function (p) { return '<div>' + p + '</div>'; }).join("") + '</div>' : "") +
          (out0 && out0.resultPlain ? '<div style="font-size:12px">${sq(t.returns)}<strong>' + esc(out0.resultPlain) + '</strong></div>' : "") +
        '</div>';
      }

      var rawParts = [op.signatureRaw];
      if (op.preRaw) rawParts.push("pre " + op.preRaw);
      if (op.postRaw) rawParts.push("post " + op.postRaw);
      if (Array.isArray(op.obligations) && op.obligations.length > 0) {
        for (var poi = 0; poi < op.obligations.length; poi++) {
          var poItem = op.obligations[poi];
          rawParts.push("PO #" + poItem.number + " [" + poItem.status + "] " + poItem.kind + " · " + poItem.name);
        }
      }
      var rawFormulaHtml = '<details class="formula" style="margin-top:2px;padding-top:8px">' +
        '<summary>' + icon("chevronRight", 12) + '<span>${sq(t.viewRaw)}</span></summary>' +
        '<div class="formula-box">' + esc(rawParts.join("\n")) + '</div>' +
      '</details>';

      var bodyHtml = isOpen
        ? '<div class="insp-op-body">' +
            '<div class="code-id">' + esc(op.signaturePlain) + '</div>' +
            (accessBadges ? '<div class="tag-row">' + accessBadges + '</div>' : "") +
            '<ul class="insp-op-rules">' +
              (op.description ? '<li><strong>${sq(t.bizNote)}</strong>' + esc(op.description) + '</li>' : "") +
              '<li><strong>${sq(t.pre)}</strong>' + esc(op.prePlain && op.prePlain.length > 0 ? op.prePlain.join("${dq(t.clauseSep)}") + "${dq(t.sentenceEnd)}" : "${dq(t.preNone)}") + '</li>' +
              '<li><strong>${sq(t.post)}</strong>' + esc(op.postPlain && op.postPlain.length > 0 ? op.postPlain.join("${dq(t.clauseSep)}") + "${dq(t.sentenceEnd)}" : "${dq(t.postNone)}") + '</li>' +
            '</ul>' +
            (op.preSample || op.postSample
              ? '<div class="tag-row">' + sampleChip("${dq(t.preSample)}", op.preSample) + sampleChip("${dq(t.postSample)}", op.postSample) + '</div>'
              : "") +
            renderFailedPOBlock(opPO.failed, opPO.partial) +
            examplePreviewHtml +
            rawFormulaHtml +
          '</div>'
        : "";

      return '<div class="insp-op-item' + (isOpen ? " open" : "") + '">' +
        '<button type="button" class="insp-op-head" data-insp-op="' + esc(opKey) + '" aria-expanded="' + (isOpen ? "true" : "false") + '">' +
          '<span class="insp-op-head-left">' +
            '<span class="insp-op-chev">' + icon("chevronRight", 13) + '</span>' +
            '<span>' + esc(op.title) + (sameName ? "" : ' <span class="code-id">' + esc(op.name) + '</span>') + '</span>' +
          '</span>' +
          '<span class="tag-row">' +
            (op.explainStatus === "stale" ? '<span class="insp-dot insp-dot-warn" title="${sq(t.explainStale)}"></span>' : "") +
            '<span class="insp-dot ' + opPO.dot + '" title="' + esc(opPO.text) + '"></span>' +
          '</span>' +
        '</button>' +
        bodyHtml +
      '</div>';
    }).join("");

    var gherkinSummaryHtml = "";
    if (contract.gherkin && Array.isArray(contract.gherkin.rules) && contract.gherkin.rules.length > 0) {
      var ghTotal = contract.gherkin.rules.reduce(function (sum, r) {
        return sum + (Array.isArray(r.scenarios) ? r.scenarios.length : 0);
      }, 0);
      var ghDest = (contract.kind === "theory" ? "theory:" : "contract:") + contract.module;
      gherkinSummaryHtml = '<div class="insp-flat-box">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">' +
          '<strong style="font-size:12.5px;color:var(--wb-ink)">${sq(t.ghTitlePre)}' + contract.gherkin.rules.length + '${sq(t.ghRules)}' + ghTotal + '${sq(t.ghScenarios)}</strong>' +
          '<button type="button" class="insp-link-btn" data-insp-open="' + esc(ghDest) + '" data-insp-open-node="gherkin">${sq(t.fullSpec)}' + icon("openFull", 12) + '</button>' +
        '</div>' +
        '<ul class="insp-op-rules" style="margin-top:4px">' +
          contract.gherkin.rules.slice(0, 4).map(function (r) {
            return '<li>' + esc(r.title) + '</li>';
          }).join("") +
          (contract.gherkin.rules.length > 4 ? '<li class="muted">${sq(t.moreRulesPre)}' + (contract.gherkin.rules.length - 4) + '${sq(t.moreRulesPost)}</li>' : "") +
        '</ul>' +
      '</div>';
    }

    var examplesBtn = ctx.byId.has("examples:" + contract.module)
      ? '<button type="button" class="insp-cta insp-cta-neutral" style="width:100%;justify-content:center" data-insp-open="examples:' + esc(contract.module) + '">' + (contract.kind === "theory" ? "${dq(t.theoryExamples)}" : "${dq(t.contractExamples)}") + ' ' + icon("openFull", 13) + '</button>'
      : "";

    var sectionHeading = contract.kind === "theory" ? "${dq(t.sectionTheory)}${dq(t.lp)}" + ops.length + "${dq(t.rp)}" : "${dq(t.sectionContract)}${dq(t.lp)}" + ops.length + "${dq(t.rp)}";
    var emptyLabel = contract.kind === "theory" ? "${dq(t.emptyTheory)}" : "${dq(t.emptyContract)}";

    return '<section class="insp-sec" id="insp-contract">' +
        '<div class="tag-row">' +
          '<span class="insp-chip ' + poInfo.cls + '">' + esc(poInfo.text) + '</span>' +
          explainBadgeHtml(contract.explainStatus) +
          '<span class="code-id">' + esc(contract.module) + '</span>' +
        '</div>' +
        (contract.summary ? '<p class="insp-desc">' + esc(contract.summary) + '</p>' : "") +
        topFailedHtml +
        gherkinSummaryHtml +
        examplesBtn +
      '</section>' +
      stateHtml +
      '<section class="insp-sec">' +
        '<div class="insp-sec-head"><h3 class="insp-sec-title">' + sectionHeading + '</h3></div>' +
        '<div class="insp-op-list">' + (opsHtml || '<div class="muted">' + emptyLabel + '</div>') + '</div>' +
      '</section>';
  }

  function renderWiringTab(wirings) {
    if (!wirings || wirings.length === 0) {
      return '<section class="insp-sec" id="insp-wiring"><div class="muted">${sq(t.noWiring)}</div></section>';
    }
    var cards = wirings.map(function (w) {
      var stCls = !w.simulated ? "" : w.hasViolation ? "insp-chip-danger" : "insp-chip-ok";
      var stText = !w.simulated ? "${dq(t.pendingSim)}" : w.hasViolation ? "${dq(t.violationFound)}" : "${dq(t.allPass)}";
      var traceKeys = w.traces ? Object.keys(w.traces) : [];
      var traceCount = traceKeys.length;
      var violTrace = w.traces && w.traces.violation ? w.traces.violation : null;
      var defaultTraceKey = violTrace ? "violation" : (traceCount > 0 ? traceKeys.slice().sort()[0] : "");
      var stepCount = (w.tracks || []).reduce(function (acc, t) {
        return acc + (Array.isArray(t.steps) ? t.steps.length : 0);
      }, 0) + (Array.isArray(w.crashSteps) ? w.crashSteps.length : 0);
      var stepSummary = ${t.stepsLead}stepCount + "${dq(t.stepsMid)}" + (traceCount > 0 ? ${t.storyLead}traceCount + "${dq(t.storyPost)}" : (w.simulated ? "${dq(t.storyZero)}" : "${dq(t.pendingSim)}"));
      var partCount = w.participants ? w.participants.length : 0;
      return '<div class="insp-wiring-item">' +
        '<div class="insp-wiring-top">' +
          '<div class="insp-wiring-title">' + esc(w.title) + (w.title !== w.module ? ' <span class="code-id">' + esc(w.module) + '</span>' : "") + '</div>' +
          '<span class="insp-chip ' + stCls + '">' + stText + '</span>' +
        '</div>' +
        (w.explainStatus && w.explainStatus !== "fresh" ? '<div class="tag-row">' + explainBadgeHtml(w.explainStatus) + '</div>' : "") +
        (Array.isArray(w.concern) && w.concern.length > 0 ? '<p class="insp-desc">' + esc(w.concern.join(" ")) + '</p>' : "") +
        '<div class="tag-row">' +
          '<span class="insp-chip">' + stepSummary + '</span>' +
          (partCount > 0 ? '<span class="insp-chip">${sq(t.rolesPre)}' + partCount + '${sq(t.rolesPost)}</span>' : "") +
          '<span class="insp-chip">${sq(t.safetyPre)}' + (w.safety ? w.safety.length : 0) + '${sq(t.safetyPost)}</span>' +
        '</div>' +
        '<div style="display:flex;flex-direction:column;gap:6px">' +
          '<button type="button" class="insp-full-btn insp-full-behavior" data-insp-flow="' + esc(w.module) + '"' + (defaultTraceKey ? ' data-insp-trace="' + esc(defaultTraceKey) + '"' : "") + '>' + icon("play", 13) + '<span>${sq(t.playOnCanvas)}</span></button>' +
          '<div class="insp-cta-row">' +
            (ctx.byId.has("wiring:" + w.module)
              ? '<button type="button" class="insp-cta insp-cta-neutral" style="flex:1 1 auto;justify-content:center" data-insp-open="wiring:' + esc(w.module) + '">${sq(t.openFlow)}' + icon("openFull", 13) + '</button>'
              : "") +
            (violTrace && ctx.byId.has(violTrace.diagramId)
              ? '<button type="button" class="insp-cta insp-cta-danger" data-insp-open="' + esc(violTrace.diagramId) + '">${sq(t.violationStoryboard)}</button>'
              : "") +
          '</div>' +
        '</div>' +
      '</div>';
    }).join("");

    return '<section class="insp-sec" id="insp-wiring">' +
      '<div class="insp-sec-head"><h3 class="insp-sec-title">${sq(t.wiringSection)}${sq(t.lp)}' + wirings.length + '${sq(t.rp)}</h3></div>' +
      cards +
    '</section>';
  }

  function renderNodeInspector(nodeId) {
    var headEl = getEl("inspector-head");
    var tabsEl = getEl("inspector-tabs");
    var bodyEl = getEl("inspector-body");
    if (!headEl || !tabsEl || !bodyEl) return;

    var nodeCtx = resolveNodeContext(nodeId);
    var diags = elementDiagnostics(nodeCtx);
    var conns = collectConnections(nodeCtx);
    var hasContract = Boolean(nodeCtx.contract);
    var hasWirings = nodeCtx.wirings.length > 0;

    if (activeTab === "contract" && !hasContract) activeTab = "overview";
    if (activeTab === "wiring" && !hasWirings) activeTab = "overview";

    var ctaItems = [];
    var hasDesktopCta = false;
    if (nodeCtx.homeViewId) {
      hasDesktopCta = true;
      ctaItems.push({
        cls: "insp-cta-primary",
        attrs: 'data-insp-open="' + esc(nodeCtx.homeViewId) + '" data-insp-open-node="' + esc(nodeCtx.element.fqn) + '"',
        desktopLabel: "${dq(t.ctaHomeDesktop)}",
        mobileLabel: "${dq(t.ctaHomeMobile)}",
        iconName: "arrowRight",
        iconSize: 14
      });
    }
    nodeCtx.ownViews.forEach(function (v) {
      hasDesktopCta = true;
      ctaItems.push({
        cls: ctaItems.length === 0 ? "insp-cta-primary" : "insp-cta-neutral",
        attrs: 'data-insp-open="' + esc(v.id) + '"',
        desktopLabel: nodeCtx.titledViews ? esc(v.title) : "${dq(t.ctaDrillDesktop)}",
        mobileLabel: nodeCtx.titledViews ? esc(v.title) : "${dq(t.ctaDrillMobile)}",
        iconName: "arrowRight",
        iconSize: 14
      });
    });
    if (nodeCtx.isTheory && nodeCtx.contractModule && ctx.byId.has("theory:" + nodeCtx.contractModule)) {
      hasDesktopCta = true;
      ctaItems.push({
        cls: "insp-cta-theory",
        attrs: 'data-insp-open="theory:' + esc(nodeCtx.contractModule) + '"',
        desktopLabel: "${dq(t.ctaTheoryDesktop)}",
        mobileLabel: "${dq(t.ctaTheoryMobile)}",
        iconName: "arrowRight",
        iconSize: 14
      });
    } else if (nodeCtx.contractModule && ctx.byId.has("contract:" + nodeCtx.contractModule)) {
      hasDesktopCta = true;
      ctaItems.push({
        cls: "insp-cta-contract",
        attrs: 'data-insp-open="contract:' + esc(nodeCtx.contractModule) + '"',
        desktopLabel: "${dq(t.ctaContractDesktop)}",
        mobileLabel: "${dq(t.ctaContractMobile)}",
        iconName: "arrowRight",
        iconSize: 14
      });
    }
    if (hasWirings) {
      var firstWiring = nodeCtx.wirings[0];
      var firstTraceKeys = firstWiring.traces ? Object.keys(firstWiring.traces) : [];
      var firstTraceKey = firstWiring.traces && firstWiring.traces.violation
        ? "violation"
        : (firstTraceKeys.length > 0 ? firstTraceKeys.slice().sort()[0] : "");
      ctaItems.push({
        cls: "insp-cta-flow",
        attrs: 'data-insp-flow="' + esc(firstWiring.module) + '"' + (firstTraceKey ? ' data-insp-trace="' + esc(firstTraceKey) + '"' : ""),
        desktopLabel: "${dq(t.ctaFlowDesktop)}",
        mobileLabel: "${dq(t.ctaFlowMobile)}",
        iconName: "play",
        iconSize: 13
      });
    }

    var singleInline = ctaItems.length === 1;
    var inlineCtaHtml = singleInline
      ? '<button type="button" class="insp-cta insp-cta-inline ' + ctaItems[0].cls + '" ' + ctaItems[0].attrs + '><span>' + ctaItems[0].mobileLabel + '</span>' + icon(ctaItems[0].iconName, ctaItems[0].iconSize) + '</button>'
      : "";
    var ctasHtml = ctaItems.map(function (item) {
      return '<button type="button" class="insp-cta ' + item.cls + '" ' + item.attrs + '>' +
        '<span class="insp-cta-lbl-desktop">' + item.desktopLabel + '</span>' +
        '<span class="insp-cta-lbl-mobile">' + item.mobileLabel + '</span>' +
        icon(item.iconName, item.iconSize) +
      '</button>';
    }).join("");

    headEl.classList.remove("insp-head-no-tabs");
    headEl.classList.toggle("insp-head-has-actions", ctaItems.length >= 2);

    headEl.innerHTML =
      '<div class="insp-head-top">' +
        '<span class="insp-icon">' + (nodeCtx.iconSvg || kindIcon(nodeCtx.kind)) + '</span>' +
        '<div class="insp-title-wrap">' +
          '<h2 class="insp-title">' + esc(nodeCtx.title) + '</h2>' +
          '<div class="insp-sub">' + (nodeCtx.old ? '<span class="insp-chip">${sq(t.oldVersion)}</span>' : "") + '<span>' + esc(nodeCtx.kindLabel) + '</span>' +
            (nodeCtx.technology ? '<span class="insp-sub-sep">·</span><span class="insp-sub-tech">' + esc(nodeCtx.technology) + '</span>' : "") +
          '</div>' +
        '</div>' +
        inlineCtaHtml +
        '<button type="button" class="insp-close-btn" data-insp-close="1" aria-label="${sq(t.closeInspector)}">' + icon("close", 15) + '</button>' +
      '</div>' +
      (ctaItems.length > 0
        ? '<div class="insp-cta-row insp-mobile-actions' + (hasDesktopCta ? "" : " insp-cta-row-mobile-only") + (singleInline ? " insp-cta-row-single-inline" : "") + (nodeCtx.titledViews && ctaItems.length > 2 ? " insp-cta-row-many" : "") + '">' + ctasHtml + '</div>'
        : "");

    var tabs = [
      {
        id: "overview",
        label: "${dq(t.tabOverview)}",
        dot: diags.some(function (d) { return d.severity === "error"; })
          ? "insp-dot-bad"
          : diags.length > 0 ? "insp-dot-warn" : null,
        count: null
      },
      {
        id: "connections",
        label: "${dq(t.tabConnections)}",
        dot: null,
        count: conns.total
      }
    ];
    if (hasContract) {
      var poInfo = poSummaryInfo(collectContractPOs(nodeCtx.contract));
      tabs.push({ id: "contract", label: nodeCtx.isTheory ? "${dq(t.tabTheory)}" : "${dq(t.tabContract)}", dot: poInfo.dot, count: null });
    }
    if (hasWirings) {
      var anyBad = nodeCtx.wirings.some(function (w) { return w.hasViolation; });
      tabs.push({ id: "wiring", label: "${dq(t.tabFlow)}", dot: anyBad ? "insp-dot-bad" : null, count: nodeCtx.wirings.length });
    }

    tabsEl.innerHTML = '<div class="insp-tablist" role="tablist" aria-label="${sq(t.tabsAria)}">' +
      tabs.map(function (t) {
        var isAct = activeTab === t.id;
        return '<button type="button" class="insp-tab' + (isAct ? " active" : "") + '" role="tab" aria-selected="' + (isAct ? "true" : "false") + '" data-insp-tab="' + t.id + '">' +
          (t.dot ? '<span class="insp-dot ' + t.dot + '"></span>' : "") +
          '<span>' + t.label + '</span>' +
          (t.count !== null ? '<span class="insp-tab-count">' + t.count + '</span>' : "") +
        '</button>';
      }).join("") +
    '</div>';

    if (activeTab === "overview") {
      bodyEl.innerHTML = renderOverviewTab(nodeCtx, diags);
    } else if (activeTab === "connections") {
      bodyEl.innerHTML = renderConnectionsTab(conns);
    } else if (activeTab === "contract") {
      bodyEl.innerHTML = renderContractTab(nodeCtx.contract);
    } else if (activeTab === "wiring") {
      bodyEl.innerHTML = renderWiringTab(nodeCtx.wirings);
    }
  }

  function isSameOrDescendant(fqn, ancestorFqn) {
    if (!fqn || !ancestorFqn) return false;
    return fqn === ancestorFqn || fqn.indexOf(ancestorFqn + ".") === 0;
  }

  function renderEdgeInspector(edgeIndex) {
    var headEl = getEl("inspector-head");
    var tabsEl = getEl("inspector-tabs");
    var bodyEl = getEl("inspector-body");
    if (!headEl || !tabsEl || !bodyEl) return;

    var diagram = ctx.state.current;
    var scene = diagram && diagram.scene ? diagram.scene : null;
    var sceneEdge = scene && Array.isArray(scene.edges)
      ? (scene.edges.find(function (e) { return e.index === edgeIndex; }) || scene.edges[edgeIndex] || null)
      : null;
    var rawEdge = diagram && Array.isArray(diagram.edges) ? (diagram.edges[edgeIndex] || null) : null;
    var sourceId = (sceneEdge && sceneEdge.source) || (rawEdge && rawEdge.source) || "";
    var targetId = (sceneEdge && sceneEdge.target) || (rawEdge && rawEdge.target) || "";
    var edgeLabel = (sceneEdge && sceneEdge.label) || (rawEdge && rawEdge.label) || "";

    var old = isOldPatch(sceneEdge);
    var wb = old ? null : ctx.wb;
    var srcEl = wb && wb.elements ? wb.elements[sourceId] : null;
    var tgtEl = wb && wb.elements ? wb.elements[targetId] : null;
    var srcItem = scene ? findSceneItem(scene.nodes, sourceId) || findSceneItem(scene.frames, sourceId) : null;
    var tgtItem = scene ? findSceneItem(scene.nodes, targetId) || findSceneItem(scene.frames, targetId) : null;
    var srcTitle = (srcEl && srcEl.title) || (old && srcItem && srcItem.title) || (diagram && diagram.nodeLabels && diagram.nodeLabels[sourceId]) || sourceId;
    var tgtTitle = (tgtEl && tgtEl.title) || (old && tgtItem && tgtItem.title) || (diagram && diagram.nodeLabels && diagram.nodeLabels[targetId]) || targetId;

    var rels = [];
    if (wb && wb.relations) {
      var relIds = (sceneEdge && Array.isArray(sceneEdge.relationIds) && sceneEdge.relationIds.length > 0)
        ? sceneEdge.relationIds
        : Object.keys(wb.relations).filter(function (id) {
            var r = wb.relations[id];
            return isSameOrDescendant(r.source, sourceId) && isSameOrDescendant(r.target, targetId);
          });
      for (var i = 0; i < relIds.length; i++) {
        if (wb.relations[relIds[i]]) rels.push(wb.relations[relIds[i]]);
      }
    }

    var singleRel = rels.length === 1 ? rels[0] : null;
    var sameSingleRel = Boolean(
      singleRel &&
      singleRel.source === sourceId &&
      singleRel.target === targetId &&
      (!singleRel.title || !edgeLabel || singleRel.title === edgeLabel)
    );
    var isLayers = Boolean(diagram && diagram.kind === "layers");
    var headTitle = edgeLabel || (singleRel && singleRel.title) || "${dq(t.edgeDetails)}";
    var headSub = isLayers
      ? "${dq(t.ruleReference)}"
      : sceneEdge && sceneEdge.isLowerRefinement
        ? "${dq(t.lowerSummary)}"
        : (sceneEdge && sceneEdge.dashed ? "${dq(t.asyncConn)}" : "${dq(t.archConn)}");
    if (!isLayers && rels.length > 1) headSub += " · ${dq(t.relCountPre)}" + rels.length + "${dq(t.relCountPost)}";
    if (old) headSub = "${dq(t.oldVersion)} · " + headSub;

    headEl.classList.add("insp-head-no-tabs");
    headEl.classList.remove("insp-head-has-actions");

    headEl.innerHTML =
      '<div class="insp-head-top">' +
        '<span class="insp-icon">' + icon("link", 16) + '</span>' +
        '<div class="insp-title-wrap">' +
          '<h2 class="insp-title">' + esc(headTitle) + '</h2>' +
          '<div class="insp-sub"><span>' + esc(headSub) + '</span></div>' +
        '</div>' +
        '<button type="button" class="insp-close-btn" data-insp-close="1" aria-label="${sq(t.closeInspector)}">' + icon("close", 15) + '</button>' +
      '</div>';

    tabsEl.innerHTML = "";

    var overviewTags = [];
    if (isLayers) {
      overviewTags.push('<span class="insp-chip">${sq(t.ruleReference)}</span>');
    } else {
      if (sceneEdge && sceneEdge.isLowerRefinement) overviewTags.push('<span class="insp-chip">${sq(t.lowerSummary)}</span>');
      if (sceneEdge) {
        overviewTags.push(sceneEdge.dashed ? '<span class="insp-chip">${sq(t.asyncDep)}</span>' : '<span class="insp-chip">${sq(t.syncCall)}</span>');
      }
    }
    var singleRelMetaHtml = isLayers ? '<p class="insp-desc">${sq(t.layersLegend)}</p>' : "";
    if (sameSingleRel && singleRel) {
      if (singleRel.kind) overviewTags.push('<span class="insp-chip">' + esc(singleRel.kind) + '</span>');
      for (var st = 0; st < (singleRel.tags || []).length; st++) {
        overviewTags.push('<span class="insp-chip">#' + esc(singleRel.tags[st]) + '</span>');
      }
      var relLoc = formatRelLocation(singleRel.location);
      singleRelMetaHtml =
        (singleRel.description && singleRel.description !== headTitle ? '<p class="insp-desc">' + esc(singleRel.description) + '</p>' : "") +
        (relLoc ? '<div class="code-id">' + esc(relLoc) + '</div>' : "");
    }

    var relCards = rels.length > 0
      ? rels.map(function (r) {
          var sName = wb && wb.elements && wb.elements[r.source] ? wb.elements[r.source].title : r.source;
          var tName = wb && wb.elements && wb.elements[r.target] ? wb.elements[r.target].title : r.target;
          var chips = [];
          if (r.kind) chips.push('<span class="insp-chip">' + esc(r.kind) + '</span>');
          for (var t = 0; t < (r.tags || []).length; t++) {
            chips.push('<span class="insp-chip">#' + esc(r.tags[t]) + '</span>');
          }
          var loc = formatRelLocation(r.location);
          return '<div class="insp-flat-box">' +
            '<div style="font-size:12px;color:var(--wb-muted);display:flex;align-items:center;gap:5px;flex-wrap:wrap">' +
              '<span>' + esc(sName) + '</span>' + icon("arrowRight", 12) + '<span>' + esc(tName) + '</span>' +
            '</div>' +
            (r.title ? '<div style="font-size:13px;font-weight:600;color:var(--wb-ink)">' + esc(r.title) + '</div>' : "") +
            (r.description && r.description !== r.title ? '<div class="insp-desc">' + esc(r.description) + '</div>' : "") +
            (chips.length > 0 ? '<div class="tag-row">' + chips.join("") + '</div>' : "") +
            (loc ? '<div class="code-id">' + esc(loc) + '</div>' : "") +
          '</div>';
        }).join("")
      : '<div class="muted" style="font-size:12.5px">${sq(t.noRelMeta)}</div>';

    var relatedSteps = [];
    if (wb && wb.wirings) {
      var wKeys = Object.keys(wb.wirings);
      for (var w = 0; w < wKeys.length; w++) {
        var wr = wb.wirings[wKeys[w]];
        var allSteps = [];
        for (var tr = 0; tr < (wr.tracks || []).length; tr++) {
          allSteps = allSteps.concat(wr.tracks[tr].steps || []);
        }
        for (var s = 0; s < allSteps.length; s++) {
          var st = allSteps[s];
          var matches = (st.calls || []).some(function (c) {
            return (isSameOrDescendant(st.actorElementFqn, sourceId) && isSameOrDescendant(c.elementFqn, targetId)) ||
              (isSameOrDescendant(st.actorElementFqn, targetId) && isSameOrDescendant(c.elementFqn, sourceId));
          });
          if (matches) relatedSteps.push({ wiring: wr, step: st });
        }
      }
    }

    var wiringSec = relatedSteps.length > 0
      ? '<section class="insp-sec" id="insp-wiring">' +
          '<div class="insp-sec-head"><h3 class="insp-sec-title">${sq(t.crossingSteps)}${sq(t.lp)}' + relatedSteps.length + '${sq(t.rp)}</h3></div>' +
          relatedSteps.map(function (item) {
            return '<div class="insp-flat-box">' +
              '<div style="display:flex;align-items:center;justify-content:space-between;gap:6px">' +
                '<span style="font-weight:600;font-size:12.5px">' + esc(item.step.title) + '</span>' +
                '<button type="button" class="insp-link-btn" data-insp-flow="' + esc(item.wiring.module) + '">' + icon("play", 12) + '<span>${sq(t.play)}</span></button>' +
              '</div>' +
              '<div style="font-size:12px;color:var(--wb-muted)">${sq(t.flowOf)}' + esc(item.wiring.title) + (item.step.actorName ? "${dq(t.actor)}" + esc(item.step.actorName) : "") + '</div>' +
            '</div>';
          }).join("") +
        '</section>'
      : "";

    var diags = old ? [] : ((ctx.site && ctx.site.diagnostics) || []).filter(function (d) {
      return d.subject && d.subject.indexOf(sourceId) >= 0 && d.subject.indexOf(targetId) >= 0;
    });

    var relSectionHtml = old || sameSingleRel || (isLayers && rels.length === 0)
      ? ""
      : '<section class="insp-sec" id="insp-relations">' +
          '<div class="insp-sec-head"><h3 class="insp-sec-title">${sq(t.archRels)}${sq(t.lp)}' + rels.length + '${sq(t.rp)}</h3></div>' +
          relCards +
        '</section>';

    bodyEl.innerHTML =
      '<section class="insp-sec" id="insp-overview">' +
        '<div class="insp-edge-endpoints">' +
          '<button type="button" class="insp-chip insp-chip-btn" data-insp-locate="' + esc(sourceId) + '">' + esc(srcTitle) + '</button>' +
          '<span class="insp-rel-dir-out">' + icon("arrowRight", 14) + '</span>' +
          '<button type="button" class="insp-chip insp-chip-btn" data-insp-locate="' + esc(targetId) + '">' + esc(tgtTitle) + '</button>' +
        '</div>' +
        (overviewTags.length > 0 ? '<div class="tag-row">' + overviewTags.join("") + '</div>' : "") +
        singleRelMetaHtml +
      '</section>' +
      relSectionHtml +
      wiringSec +
      (old ? "" : '<section class="insp-sec" id="insp-diag">' +
        '<div class="insp-sec-head">' +
          '<h3 class="insp-sec-title">${sq(t.relatedDiag)}${sq(t.lp)}' + diags.length + '${sq(t.rp)}</h3>' +
          '<button type="button" class="insp-link-btn" data-insp-all-diag="1">${sq(t.allDiag)}' + icon("arrowRight", 12) + '</button>' +
        '</div>' +
        renderDiagItems(diags) +
      '</section>');
  }

  function isMobileSheet() {
    return Boolean(window.matchMedia && window.matchMedia("(max-width: 768px)").matches);
  }

  function syncBodyFade() {
    var bodyEl = getEl("inspector-body");
    if (!bodyEl) return;
    var hasMore = isMobileSheet() && (bodyEl.scrollHeight - bodyEl.scrollTop - bodyEl.clientHeight > 6);
    bodyEl.classList.toggle("insp-fade-bottom", hasMore);
  }

  function scheduleBodyFadeSync() {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(syncBodyFade);
    } else {
      syncBodyFade();
    }
  }

  function resetDragState() {
    isDragging = false;
    dragEngaged = false;
    dragSource = null;
    dragStartedOnInteractive = false;
    activeTouchId = null;
    dragDeadzone = 0;
  }

  function clearSnapTimer() {
    if (snapTimer !== null) {
      clearTimeout(snapTimer);
      snapTimer = null;
    }
  }

  function syncHandleExpanded(expanded) {
    var insp = getEl("inspector");
    if (!insp) return;
    var handle = insp.querySelector(".insp-sheet-handle");
    if (handle) handle.setAttribute("aria-expanded", expanded ? "true" : "false");
  }

  function setExpanded(expanded) {
    var insp = getEl("inspector");
    if (!insp) return;
    var wasExpanded = insp.classList.contains("is-expanded");
    var next = Boolean(expanded);
    insp.classList.toggle("is-expanded", next);
    syncHandleExpanded(next);
    if (wasExpanded && !next) {
      collapseCooldownUntil = Date.now() + 350;
    }
    scheduleBodyFadeSync();
  }

  function snapBackTransform(insp) {
    clearSnapTimer();
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      insp.style.transition = "";
      insp.style.transform = "";
      scheduleBodyFadeSync();
      return;
    }
    insp.style.transition = "transform 200ms cubic-bezier(0.32, 0.72, 0, 1)";
    insp.style.transform = "translateY(0)";
    snapTimer = setTimeout(function () {
      snapTimer = null;
      if (!isDragging) {
        insp.style.transition = "";
        insp.style.transform = "";
        scheduleBodyFadeSync();
      }
    }, 220);
  }

  function dismissInspector() {
    clearSnapTimer();
    resetDragState();
    var insp = getEl("inspector");
    if (insp) {
      insp.style.transition = "";
      insp.style.transform = "";
      insp.classList.remove("is-expanded");
    }
    syncHandleExpanded(false);
    if (typeof ctx.closeInspector === "function") {
      ctx.closeInspector();
    } else if (typeof ctx.clearSelection === "function") {
      ctx.clearSelection();
    } else {
      close();
      var appEl = getEl("app");
      if (appEl) appEl.classList.remove("inspector-open");
    }
  }

  function findTrackedTouch(touchList) {
    if (!touchList || activeTouchId === null) return null;
    for (var i = 0; i < touchList.length; i++) {
      if (touchList[i].identifier === activeTouchId) return touchList[i];
    }
    return null;
  }

  function beginSheetDrag(insp, source, e) {
    if (source === "head" && !isMobileSheet()) return;
    if (activeTouchId !== null || !e.changedTouches || e.changedTouches.length === 0) return;
    var t = e.changedTouches[0];
    var interactive = source === "head" && Boolean(
      e.target && e.target.closest && e.target.closest("button, a, input, select, textarea, [role='button']")
    );
    activeTouchId = t.identifier;
    dragSource = source;
    dragStartedOnInteractive = interactive;
    dragStartX = t.clientX;
    dragStartY = t.clientY;
    dragStartTime = Date.now();
    dragCurrentDy = 0;
    dragDeadzone = 0;
    dragWasExpanded = insp.classList.contains("is-expanded");
    if (source === "handle") {
      isDragging = true;
      dragEngaged = true;
      clearSnapTimer();
      insp.style.transition = "none";
    } else {
      isDragging = false;
      dragEngaged = false;
    }
  }

  function moveSheetDrag(insp, e) {
    if (activeTouchId === null) return;
    var t = findTrackedTouch(e.touches) || findTrackedTouch(e.changedTouches);
    if (!t) return;
    var rawDx = t.clientX - dragStartX;
    var rawDy = t.clientY - dragStartY;
    if (!dragEngaged) {
      var threshold = dragStartedOnInteractive ? 10 : 4;
      if (Math.abs(rawDy) <= threshold) return;
      if (Math.abs(rawDx) > Math.abs(rawDy)) {
        resetDragState();
        return;
      }
      dragEngaged = true;
      isDragging = true;
      dragDeadzone = rawDy > 0 ? threshold : -threshold;
      dragStartTime = Date.now();
      clearSnapTimer();
      insp.style.transition = "none";
    }
    e.preventDefault();
    var effectiveDy = rawDy - dragDeadzone;
    dragCurrentDy = effectiveDy;
    if (effectiveDy > 0) {
      insp.style.transform = "translateY(" + Math.round(effectiveDy) + "px)";
    } else if (effectiveDy < 0) {
      var damped = -Math.min(28, Math.pow(Math.abs(effectiveDy), 0.7));
      insp.style.transform = "translateY(" + damped.toFixed(1) + "px)";
    } else {
      insp.style.transform = "translateY(0)";
    }
  }

  function endSheetDrag(insp, e) {
    if (activeTouchId === null) return;
    var t = findTrackedTouch(e.changedTouches);
    if (!t && e.touches && e.touches.length > 0) return;
    var src = dragSource;
    var wasEngaged = dragEngaged;
    var finalDy = t ? (t.clientY - dragStartY - dragDeadzone) : dragCurrentDy;
    var elapsed = Math.max(1, Date.now() - dragStartTime);
    var velocity = finalDy / elapsed;
    resetDragState();

    if (!wasEngaged) return;

    if (src === "handle" && Math.abs(finalDy) < 8) {
      suppressHandleClickUntil = Date.now() + 400;
      insp.style.transition = "";
      insp.style.transform = "";
      setExpanded(!insp.classList.contains("is-expanded"));
      return;
    }

    if (src === "handle") suppressHandleClickUntil = Date.now() + 400;
    else suppressHeaderClickUntil = Date.now() + 400;

    if (finalDy < 0) {
      if (finalDy <= -24 || velocity < -0.11) {
        setExpanded(true);
      }
      snapBackTransform(insp);
      return;
    }

    if (finalDy >= 12 && (finalDy > 72 || velocity > 0.11)) {
      dismissInspector();
      return;
    }

    if (dragWasExpanded && finalDy > 24) {
      setExpanded(false);
    }
    snapBackTransform(insp);
  }

  function cancelSheetDrag(insp) {
    if (activeTouchId === null) return;
    var wasEngaged = dragEngaged;
    resetDragState();
    if (wasEngaged) {
      snapBackTransform(insp);
    }
  }

  function attachDragSurface(el, insp, source) {
    if (!el || el.__ssotDragBound) return;
    el.__ssotDragBound = true;
    el.addEventListener("touchstart", function (e) {
      beginSheetDrag(insp, source, e);
    }, { passive: true });
    el.addEventListener("touchmove", function (e) {
      moveSheetDrag(insp, e);
    }, { passive: false });
    el.addEventListener("touchend", function (e) {
      endSheetDrag(insp, e);
    }, { passive: true });
    el.addEventListener("touchcancel", function () {
      cancelSheetDrag(insp);
    }, { passive: true });
  }

  function ensureSheetHandle(insp) {
    if (!insp) return null;
    var existing = insp.querySelector(".insp-sheet-handle");
    if (existing) return existing;
    var handle = document.createElement("button");
    handle.type = "button";
    handle.className = "insp-sheet-handle";
    handle.setAttribute("aria-label", "${dq(t.sheetHandle)}");
    handle.setAttribute("aria-expanded", insp.classList.contains("is-expanded") ? "true" : "false");
    handle.innerHTML = '<span class="insp-sheet-pill" aria-hidden="true"></span>';
    insp.insertBefore(handle, insp.firstChild);

    attachDragSurface(handle, insp, "handle");

    handle.addEventListener("click", function (e) {
      e.preventDefault();
      if (Date.now() < suppressHandleClickUntil) return;
      setExpanded(!insp.classList.contains("is-expanded"));
    });

    return handle;
  }

  function close() {
    clearSnapTimer();
    resetDragState();
    var insp = getEl("inspector");
    if (insp) {
      insp.classList.remove("open");
      insp.classList.remove("is-expanded");
      insp.style.transition = "";
      insp.style.transform = "";
    }
    var bodyEl = getEl("inspector-body");
    if (bodyEl) bodyEl.classList.remove("insp-fade-bottom");
    syncHandleExpanded(false);
    syncInspectInput("");
  }

  function render() {
    ensureStyles();
    var insp = getEl("inspector");
    if (!insp) return;
    ensureSheetHandle(insp);
    var sel = ctx.state ? ctx.state.selected : null;
    if (!sel) {
      close();
      return;
    }
    var targetKey = sel.kind === "node"
      ? "node:" + sel.id
      : "edge:" + (sel.index !== undefined ? sel.index : sel.id);
    var changed = targetKey !== lastTargetKey;
    if (changed) {
      lastTargetKey = targetKey;
      expandedChildren = false;
      clearSnapTimer();
      insp.style.transition = "";
      insp.style.transform = "";
      setExpanded(false);
    }
    insp.classList.add("open");
    syncInspectInput(targetKey);
    if (sel.kind === "node") {
      renderNodeInspector(sel.id);
    } else if (sel.kind === "edge") {
      var idx = sel.index !== undefined ? sel.index : sel.id;
      renderEdgeInspector(Number(idx));
    }
    if (changed) {
      var bodyEl = getEl("inspector-body");
      if (bodyEl) bodyEl.scrollTop = 0;
    }
    scheduleBodyFadeSync();
  }

  function focusSelector(selector) {
    var insp = getEl("inspector");
    if (!insp || !selector) return false;
    var sel = ctx.state ? ctx.state.selected : null;
    if (sel && sel.kind === "node") {
      if (selector === "#insp-connections" || selector === "#insp-connections-lower") activeTab = "connections";
      else if (selector === "#insp-contract") activeTab = "contract";
      else if (selector === "#insp-wiring") activeTab = "wiring";
      else if (selector === "#insp-overview" || selector === "#insp-deploy" || selector === "#insp-diag") activeTab = "overview";
      render();
    }
    var target = null;
    try {
      target = insp.querySelector(selector);
    } catch (err) {
      return false;
    }
    if (!target) return false;
    var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
    target.classList.remove("insp-flash");
    void target.offsetWidth;
    target.classList.add("insp-flash");
    return true;
  }

  function bindEvents() {
    var insp = getEl("inspector");
    if (!insp || insp.__ssotInspBound) return;
    insp.__ssotInspBound = true;
    ensureSheetHandle(insp);

    var headEl = getEl("inspector-head");
    if (headEl) {
      attachDragSurface(headEl, insp, "head");
      headEl.addEventListener("click", function (e) {
        if (Date.now() < suppressHeaderClickUntil) {
          e.preventDefault();
          e.stopPropagation();
        }
      }, true);
    }

    var bodyEl = getEl("inspector-body");
    if (bodyEl) {
      bodyEl.addEventListener("scroll", function () {
        if (
          isMobileSheet() &&
          !isDragging &&
          Date.now() >= collapseCooldownUntil &&
          insp.classList.contains("open") &&
          !insp.classList.contains("is-expanded") &&
          bodyEl.scrollTop > 12
        ) {
          setExpanded(true);
        }
        syncBodyFade();
      }, { passive: true });
    }

    insp.addEventListener("transitionend", function (e) {
      if (e.target === insp && e.propertyName === "max-height") {
        syncBodyFade();
      }
    });

    window.addEventListener("resize", scheduleBodyFadeSync, { passive: true });

    insp.addEventListener("click", function (e) {
      var closeBtn = e.target.closest("[data-insp-close]");
      if (closeBtn) {
        e.preventDefault();
        dismissInspector();
        return;
      }
      var tabBtn = e.target.closest("[data-insp-tab]");
      if (tabBtn) {
        e.preventDefault();
        activeTab = tabBtn.dataset.inspTab;
        render();
        var scrollBody = getEl("inspector-body");
        if (scrollBody) scrollBody.scrollTop = 0;
        scheduleBodyFadeSync();
        return;
      }
      var opBtn = e.target.closest("[data-insp-op]");
      if (opBtn) {
        e.preventDefault();
        var opKey = opBtn.dataset.inspOp;
        if (openOps.has(opKey)) openOps.delete(opKey);
        else openOps.add(opKey);
        render();
        return;
      }
      var childToggle = e.target.closest("[data-insp-toggle-children]");
      if (childToggle) {
        e.preventDefault();
        expandedChildren = !expandedChildren;
        render();
        return;
      }
      var flowBtn = e.target.closest("[data-insp-flow]");
      if (flowBtn) {
        e.preventDefault();
        var mod = flowBtn.dataset.inspFlow;
        var traceKey = flowBtn.dataset.inspTrace || null;
        if (mod && typeof ctx.startFlow === "function") ctx.startFlow(mod, traceKey, 0);
        return;
      }
      var edgeBtn = e.target.closest("[data-insp-edge]");
      if (edgeBtn) {
        e.preventDefault();
        e.stopPropagation();
        var edgeIdx = Number(edgeBtn.dataset.inspEdge);
        if (!isNaN(edgeIdx) && typeof ctx.selectEdge === "function") ctx.selectEdge(edgeIdx, true);
        return;
      }
      var locateBtn = e.target.closest("[data-insp-locate]");
      if (locateBtn) {
        e.preventDefault();
        var fqn = locateBtn.dataset.inspLocate;
        if (!fqn) return;
        var cur = ctx.state && ctx.state.current;
        var matched = cur && cur.scene && cur.scene.nodes ? findSceneItem(cur.scene.nodes, fqn) : null;
        if (matched && typeof ctx.selectNode === "function") {
          ctx.selectNode(matched.id, true, true);
        } else if (typeof ctx.locateElement === "function") {
          ctx.locateElement(fqn);
        }
        return;
      }
      var openBtn = e.target.closest("[data-insp-open]");
      if (openBtn) {
        e.preventDefault();
        var dest = openBtn.dataset.inspOpen;
        var destNode = openBtn.dataset.inspOpenNode || null;
        if (dest && ctx.byId.has(dest) && typeof ctx.go === "function") {
          ctx.go(dest, destNode, "push", Boolean(destNode));
        }
        return;
      }
      var allDiagBtn = e.target.closest("[data-insp-all-diag]");
      if (allDiagBtn) {
        e.preventDefault();
        if (typeof ctx.openDiagnostics === "function") {
          ctx.openDiagnostics();
        } else {
          var stBtn = getEl("status");
          if (stBtn) stBtn.click();
        }
      }
    });

    insp.addEventListener("keydown", function (e) {
      var tabBtn = e.target.closest("[data-insp-tab]");
      if (!tabBtn) return;
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      var allTabs = Array.from(insp.querySelectorAll("[data-insp-tab]"));
      var idx = allTabs.indexOf(tabBtn);
      if (idx < 0 || allTabs.length < 2) return;
      e.preventDefault();
      var nextIdx = e.key === "ArrowRight" ? (idx + 1) % allTabs.length : (idx - 1 + allTabs.length) % allTabs.length;
      activeTab = allTabs[nextIdx].dataset.inspTab;
      render();
      var nextEl = insp.querySelector('[data-insp-tab="' + activeTab + '"]');
      if (nextEl) nextEl.focus();
    });
  }

  ensureStyles();
  bindEvents();

  return {
    render: render,
    close: close,
    focusSelector: focusSelector
  };
}
`;
}
