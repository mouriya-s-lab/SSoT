import { type Diagnostic, type Severity, type Subject, assertNever, carrierOf } from "./diag";
import type { Locale } from "./locale";
import { type DiagramKind, type SiteDiagram, computeHitIds } from "./site";
import { canvasClientJs } from "./viewer/canvas-client";
import { deepViewsClientJs } from "./viewer/deep-views-client";
import { inspectorClientJs } from "./viewer/inspector-client";
import { jsDouble, jsSingle } from "./viewer/js-literal";
import { renderShellHtml } from "./viewer/shell-html";
import { sceneSvgExporterJs } from "./viewer/static-scene";
import { sectionName, uiTerms } from "./viewer/ui-terms";
import type {
  Section,
  SerializedDiagram,
  SerializedDiagnostic,
  SerializedSite,
  WorkbenchModel,
  PatchState,
} from "./viewer/types";

export type { Section };

const SECTIONS: readonly Section[] = ["c4", "deployment", "contract", "wiring"];

const GLOBAL_SUBJECT: { readonly [L in Locale]: string } = { zh: "全局", en: "Global" };

function sectionOf(kind: DiagramKind): Section {
  switch (kind) {
    case "view": return "c4";
    case "deployment": return "deployment";
    case "layers": case "contract": case "theory": case "examples": return "contract";
    case "wirings": case "wiring": case "trace": return "wiring";
    default: return assertNever(kind);
  }
}

export type BuildState =
  | { readonly kind: "ok"; readonly diagnostics: number; readonly items?: readonly Diagnostic[] }
  | { readonly kind: "failed"; readonly diagnostics: number; readonly items?: readonly Diagnostic[] };

export interface ViewerEntry {
  readonly diagram: string;
  readonly route: string;
  readonly section: Section;
  readonly title: string;
  readonly parent: string | null;
}

export interface ViewerBundle {
  readonly html: string;
  readonly entries: readonly ViewerEntry[];
}

const safeJson = (value: unknown, restore: (text: string) => string): string =>
  JSON.stringify(value, (_key: string, part: unknown): unknown => (typeof part === "string" ? restore(part) : part))
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");

function rootOf(d: SiteDiagram, byId: ReadonlyMap<string, SiteDiagram>): SiteDiagram {
  let at = d;
  for (let parent = at.parent; parent !== null; parent = at.parent) {
    const next = byId.get(parent);
    if (next === undefined) break;
    at = next;
  }
  return at;
}

function subjectLabel(locale: Locale, s: Subject): string {
  switch (s.kind) {
    case "element": return s.fqn;
    case "elements": return s.fqns.join(", ");
    case "behavior": return s.module;
    case "theory": return s.module;
    case "relation": return `${s.source} → ${s.target}`;
    case "view": return s.id;
    case "global": return GLOBAL_SUBJECT[locale];
    default: return assertNever(s);
  }
}

function resolveDiagnosticTarget(
  d: Diagnostic,
  byId: ReadonlyMap<string, SiteDiagram>,
  diagrams: readonly SiteDiagram[],
): { readonly diagramId: string | null; readonly nodeId: string | null; readonly elementFqn: string | null } {
  const s = d.subject;
  switch (s.kind) {
    case "view":
      return { diagramId: byId.has(s.id) ? s.id : null, nodeId: null, elementFqn: byId.get(s.id)?.viewOfFqn ?? null };
    case "behavior": {
      const id = `wiring:${s.module}`;
      return {
        diagramId: byId.has(id) ? id : (byId.has("wirings") ? "wirings" : null),
        nodeId: null,
        elementFqn: s.fqns[0] ?? null,
      };
    }
    case "theory": {
      const id = `theory:${s.module}`;
      if (byId.has(id)) return { diagramId: id, nodeId: null, elementFqn: s.fqns[0] ?? null };
      return {
        diagramId: byId.has("layers") ? "layers" : null,
        nodeId: byId.has("layers") ? s.module : null,
        elementFqn: s.fqns[0] ?? null,
      };
    }
    case "element": {
      const contract = diagrams.find((x) => x.kind === "contract" && x.description === s.fqn);
      if (contract && carrierOf(d) === "vdm") return { diagramId: contract.id, nodeId: null, elementFqn: s.fqn };
      const host = diagrams.find((x) => (x.kind === "view" || x.kind === "deployment") && x.nodes.includes(s.fqn));
      if (host) return { diagramId: host.id, nodeId: s.fqn, elementFqn: s.fqn };
      if (contract) return { diagramId: contract.id, nodeId: null, elementFqn: s.fqn };
      return { diagramId: null, nodeId: null, elementFqn: s.fqn };
    }
    case "elements": {
      for (const fqn of s.fqns) {
        const host = diagrams.find((x) => (x.kind === "view" || x.kind === "deployment") && x.nodes.includes(fqn));
        if (host) return { diagramId: host.id, nodeId: fqn, elementFqn: fqn };
      }
      return { diagramId: null, nodeId: null, elementFqn: s.fqns[0] ?? null };
    }
    case "relation": {
      const spatial = diagrams.filter((x) => x.kind === "view" || x.kind === "deployment");
      const host = spatial.find((x) => x.edges.some((e) => e.source === s.source && e.target === s.target)) ?? spatial.find((x) => x.nodes.includes(s.source) && x.nodes.includes(s.target));
      return { diagramId: host ? host.id : null, nodeId: host ? s.source : null, elementFqn: s.source };
    }
    case "global":
      return { diagramId: null, nodeId: null, elementFqn: null };
    default:
      return assertNever(s);
  }
}

function serializeDiagnostics(
  locale: Locale,
  items: readonly Diagnostic[],
  byId: ReadonlyMap<string, SiteDiagram>,
  diagrams: readonly SiteDiagram[],
): SerializedDiagnostic[] {
  const rank = (s: Severity): number => s === "error" ? 0 : s === "warning" ? 1 : 2;
  return [...items]
    .sort((a, b) => rank(a.severity) - rank(b.severity) || a.rule.localeCompare(b.rule))
    .map((d) => {
      const target = resolveDiagnosticTarget(d, byId, diagrams);
      const location = d.at ? `${d.at.file.split("/").slice(-2).join("/")}:${d.at.line}:${d.at.col}` : null;
      return {
        severity: d.severity,
        rule: d.rule,
        carrier: carrierOf(d),
        subject: subjectLabel(locale, d.subject),
        location,
        message: d.message,
        diagramId: target.diagramId,
        nodeId: target.nodeId,
        elementFqn: target.elementFqn,
      };
    });
}

interface CoordinatorText {
  readonly buildFailed: string;
  readonly errorCount: (n: string) => string;
  readonly warningCount: (n: string) => string;
  readonly infoCount: (n: string) => string;
  readonly verified: string;
  readonly explainCountLabel: string;
  readonly explainLabel: string;
  readonly noExplainData: string;
  readonly noExplainInfo: string;
  readonly all: string;
  readonly stale: string;
  readonly orphaned: string;
  readonly missing: string;
  readonly fresh: string;
  readonly coverage: string;
  readonly noExplainMatch: string;
  readonly locate: string;
  readonly allPassNoDiag: string;
  readonly errorChip: string;
  readonly warningChip: string;
  readonly infoChip: string;
  readonly buildFailedNote: string;
  readonly noIssues: string;
  readonly errorLabel: string;
  readonly warningLabel: string;
  readonly infoLabel: string;
  readonly backTo: string;
  readonly backToParent: string;
  readonly parentLabel: string;
  readonly go: string;
  readonly viewMeta: string;
  readonly closeViewMeta: string;
  readonly noDescription: string;
  readonly chooseFlow: string;
  readonly closeFlowMenu: string;
  readonly noFlows: string;
  readonly notSimulated: string;
  readonly violationFound: string;
  readonly allPassed: string;
  readonly traceCount: (n: string) => string;
  readonly stepCountPending: (n: string) => string;
  readonly exitFlow: string;
  readonly stepN: string;
  readonly faultTrack: string;
  readonly staticPath: string;
  readonly violationPrefix: string;
  readonly scenarioPrefix: string;
  readonly noSteps: string;
  readonly noReplaySteps: string;
  readonly stepOfPrefix: string;
  readonly stepOfSuffix: string;
  readonly crashRestart: string;
  readonly listSep: string;
  readonly participant: string;
  readonly returns: string;
  readonly faultNote: string;
  readonly envNote: string;
  readonly envNoCallNote: string;
  readonly colon: string;
  readonly enumSep: string;
  readonly callPrefix: string;
  readonly readPrefix: string;
  readonly lensLegend: string;
  readonly closeLens: string;
  readonly edgeLabels: string;
  readonly onDemand: string;
  readonly auto: string;
  readonly showAll: string;
  readonly verification: string;
  readonly verificationCoverage: string;
  readonly nodeKind: string;
  readonly businessGroup: string;
  readonly tags: string;
  readonly focus: string;
  readonly clear: string;
  readonly edgeOnDemand: string;
  readonly edgeHover: string;
  readonly edgeAll: string;
  readonly edgeAuto: string;
  readonly badgeViolation: string;
  readonly badgePartial: string;
  readonly badgeNeedsFix: string;
  readonly badgeNeedsReview: string;
  readonly badgeTheoryVerified: string;
  readonly badgeTheory: string;
  readonly badgeContractVerified: string;
  readonly badgeContract: string;
  readonly badgeVerified: string;
  readonly badgeExplainStale: string;
  readonly noBrowseNodes: string;
  readonly withDrill: string;
  readonly withContract: string;
  readonly issues: string;
  readonly groupExternal: string;
  readonly groupCore: string;
  readonly groupStores: string;
  readonly groupTheories: string;
  readonly groupPeople: string;
  readonly filterCardsAria: string;
  readonly noFilteredNodes: string;
  readonly inbound: string;
  readonly outbound: string;
  readonly drillDown: string;
  readonly homeView: string;
  readonly readTheory: string;
  readonly readContract: string;
  readonly details: string;
  readonly showOnMap: string;
  readonly expandCollapse: string;
  readonly matchCount: (n: string) => string;
  readonly noViewMatchPrefix: string;
  readonly noViewMatchSuffix: string;
  readonly clearSearch: string;
  readonly noModelIndex: string;
  readonly secElements: string;
  readonly secContracts: string;
  readonly secTheories: string;
  readonly secFlows: string;
  readonly noModelMatchPrefix: string;
  readonly noModelMatchSuffix: string;
  readonly viewNotFoundA: string;
  readonly viewNotFoundB: string;
  readonly viewNotFoundC: string;
  readonly patchTitle: string;
  readonly patchSpan: string;
  readonly patchUnchanged: string;
  readonly patchStale: string;
  readonly patchInvalid: string;
  readonly patchAbsentBefore: string;
  readonly patchAbsentAfter: string;
  readonly patchTreeTitle: string;
  readonly runPrefix: string;
  readonly runSuffix: string;
  readonly patchBeforeLabel: string;
}

const COORDINATOR_TEXT: { readonly [L in Locale]: CoordinatorText } = {
  zh: {
    buildFailed: "构建失败",
    errorCount: (n) => `${n} + "${jsDouble(" 错误")}"`,
    warningCount: (n) => `${n} + "${jsDouble(" 警告")}"`,
    infoCount: (n) => `${n} + "${jsDouble(" 提示")}"`,
    verified: "核验通过",
    explainCountLabel: "说明",
    explainLabel: "说明",
    noExplainData: "无说明同步数据",
    noExplainInfo: "当前设计暂未加载说明同步信息。",
    all: "全部",
    stale: uiTerms("zh").common.explainSync.stale,
    orphaned: uiTerms("zh").common.explainSync.orphaned,
    missing: uiTerms("zh").common.explainSync.missing,
    fresh: uiTerms("zh").common.explainSync.fresh,
    coverage: "覆盖",
    noExplainMatch: "当前筛选下暂无说明条目。",
    locate: "定位",
    allPassNoDiag: "全部通过 · 无异常",
    errorChip: "错误",
    warningChip: "警告",
    infoChip: "提示",
    buildFailedNote: "最近一次构建失败，画布保留上一版可编译内容；修复下方错误后保存即可自动刷新。",
    noIssues: "当前所有系统架构、业务规则与协作流程检查均未发现问题。",
    errorLabel: "错误",
    warningLabel: "警告",
    infoLabel: "提示",
    backTo: "返回",
    backToParent: "返回上级",
    parentLabel: "所属上级：",
    go: "前往",
    viewMeta: "视图说明",
    closeViewMeta: "关闭视图说明",
    noDescription: "该视图暂无补充描述。",
    chooseFlow: "选择协作流程",
    closeFlowMenu: "关闭流程菜单",
    noFlows: "当前设计暂无协作流程",
    notSimulated: "待推演",
    violationFound: "红线冲突",
    allPassed: "全部通过",
    traceCount: (n) => `${n} + "${jsDouble(" 条回放")}"`,
    stepCountPending: (n) => `${n} + "${jsDouble(" 步 · 待推演")}"`,
    exitFlow: "退出当前流程回放",
    stepN: "步骤",
    faultTrack: "异常与崩溃",
    staticPath: "静态流程路径",
    violationPrefix: "违规",
    scenarioPrefix: "场景",
    noSteps: "暂无步骤",
    noReplaySteps: "当前流程暂无可回放步骤。",
    stepOfPrefix: "第 ",
    stepOfSuffix: " 步",
    crashRestart: "进程崩溃重启",
    listSep: "；",
    participant: "参与者",
    returns: "返回",
    faultNote: "异常与崩溃步骤：已高亮本流程全部参与节点。",
    envNote: "环境 / 内部步骤：已高亮本流程参与节点。",
    envNoCallNote: "环境 / 内部步骤：无直接业务规则调用，已高亮本流程参与节点。",
    colon: "：",
    enumSep: "、",
    callPrefix: "调用 ",
    readPrefix: "读取 ",
    lensLegend: "透镜与图例",
    closeLens: "关闭透镜面板",
    edgeLabels: "连线标签",
    onDemand: "按需显示",
    auto: "自动",
    showAll: "全部显示",
    verification: "核验状态",
    verificationCoverage: "核验覆盖",
    nodeKind: "节点类型",
    businessGroup: "业务分组",
    tags: "标签",
    focus: "聚焦",
    clear: "清除",
    edgeOnDemand: "边标签: 按需",
    edgeHover: "边标签: 仅悬停",
    edgeAll: "边标签: 全部",
    edgeAuto: "边标签: 自动",
    badgeViolation: "冲突",
    badgePartial: "部分试过",
    badgeNeedsFix: "待修复",
    badgeNeedsReview: "待检查",
    badgeTheoryVerified: "共享规则 · 通过",
    badgeTheory: "共享规则",
    badgeContractVerified: "业务规则 · 通过",
    badgeContract: "业务规则",
    badgeVerified: "通过",
    badgeExplainStale: "说明待更新",
    noBrowseNodes: "当前视图暂无可浏览节点。",
    withDrill: "有下层",
    withContract: "含业务规则",
    issues: "异常/超限",
    groupExternal: "外部与周边",
    groupCore: "核心组件",
    groupStores: "数据存储",
    groupTheories: uiTerms("zh").modelTree.sharedRules,
    groupPeople: "角色与外部系统",
    filterCardsAria: "筛选节点卡片",
    noFilteredNodes: "当前筛选下暂无节点。",
    inbound: "入",
    outbound: "出",
    drillDown: "进入下层",
    homeView: "所在视图",
    readTheory: "查看共享规则",
    readContract: "查看业务规则",
    details: "详情",
    showOnMap: "在图中看",
    expandCollapse: "展开或折叠",
    matchCount: (n) => `"${jsDouble("匹配 ")}" + ${n} + "${jsDouble(" 项")}"`,
    noViewMatchPrefix: "未找到匹配「",
    noViewMatchSuffix: "」的视图或节点",
    clearSearch: "清空搜索",
    noModelIndex: "暂无模型索引数据",
    secElements: "架构组件",
    secContracts: uiTerms("zh").modelTree.moduleRules,
    secTheories: uiTerms("zh").modelTree.sharedRules,
    secFlows: uiTerms("zh").sections.wiring,
    noModelMatchPrefix: "未找到匹配「",
    noModelMatchSuffix: "」的模型对象",
    viewNotFoundA: "未找到视图「",
    viewNotFoundB: "」，已回退到「",
    viewNotFoundC: "」",
    patchTitle: "变更对照",
    patchSpan: uiTerms("zh").common.compareVersionsPrefix,
    patchUnchanged: "本图没有改动",
    patchStale: "变更对照已过期：生成后设计又有改动，当前仅显示最新版本；请重新生成变更对照",
    patchInvalid: "变更对照无法使用：",
    patchAbsentBefore: "修改前没有这张图",
    patchAbsentAfter: "修改后没有这张图",
    patchTreeTitle: "这张图有变更对照",
    runPrefix: "第 ",
    runSuffix: " 次运行",
    patchBeforeLabel: "修改前",
  },
  en: {
    buildFailed: "Build failed",
    errorCount: (n) => `${n} + (${n} === 1 ? " error" : " errors")`,
    warningCount: (n) => `${n} + (${n} === 1 ? " warning" : " warnings")`,
    infoCount: (n) => `${n} + " info"`,
    verified: "Checks passed",
    explainCountLabel: "Notes",
    explainLabel: "Notes",
    noExplainData: "No explanation sync data",
    noExplainInfo: "No explanation sync info is loaded for this design.",
    all: "All",
    stale: uiTerms("en").common.explainSync.stale,
    orphaned: uiTerms("en").common.explainSync.orphaned,
    missing: uiTerms("en").common.explainSync.missing,
    fresh: uiTerms("en").common.explainSync.fresh,
    coverage: "Coverage",
    noExplainMatch: "No explanation entries match this filter.",
    locate: "Locate",
    allPassNoDiag: "All checks pass · no issues",
    errorChip: "Errors",
    warningChip: "Warnings",
    infoChip: "Info",
    buildFailedNote: "The last build failed, so the canvas keeps the last version that compiled. Fix the errors below and save to refresh automatically.",
    noIssues: "No architecture, business rule or collaboration flow check found a problem.",
    errorLabel: "Error",
    warningLabel: "Warning",
    infoLabel: "Info",
    backTo: "Back to",
    backToParent: "Up one level",
    parentLabel: "Parent: ",
    go: "Go",
    viewMeta: "About this view",
    closeViewMeta: "Close view details",
    noDescription: "This view has no description.",
    chooseFlow: "Choose a collaboration flow",
    closeFlowMenu: "Close flow menu",
    noFlows: "This design has no collaboration flows",
    notSimulated: "Not simulated",
    violationFound: "Red-line conflict",
    allPassed: "All passed",
    traceCount: (n) => `${n} + (${n} === 1 ? " replay" : " replays")`,
    stepCountPending: (n) => `${n} + (${n} === 1 ? " step" : " steps") + "${jsDouble(" · not simulated")}"`,
    exitFlow: "Exit flow playback",
    stepN: "Step",
    faultTrack: "Faults & crashes",
    staticPath: "Static flow path",
    violationPrefix: "Violation",
    scenarioPrefix: "Scenario",
    noSteps: "No steps",
    noReplaySteps: "This flow has no steps to replay.",
    stepOfPrefix: "Step ",
    stepOfSuffix: "",
    crashRestart: "Process crash and restart",
    listSep: "; ",
    participant: "Participant",
    returns: "Returns",
    faultNote: "Fault step: every participant of this flow is highlighted.",
    envNote: "Environment / internal step: the participants of this flow are highlighted.",
    envNoCallNote: "Environment / internal step: no direct business rule call, so the participants of this flow are highlighted.",
    colon: ": ",
    enumSep: ", ",
    callPrefix: "Calls ",
    readPrefix: "Reads ",
    lensLegend: "Lenses and legend",
    closeLens: "Close lens panel",
    edgeLabels: "Edge labels",
    onDemand: "On demand",
    auto: "Auto",
    showAll: "Show all",
    verification: "Check status",
    verificationCoverage: "Check coverage",
    nodeKind: "Node kind",
    businessGroup: "Business group",
    tags: "Tags",
    focus: "Focus",
    clear: "Clear",
    edgeOnDemand: "Edge labels: on demand",
    edgeHover: "Edge labels: hover only",
    edgeAll: "Edge labels: all",
    edgeAuto: "Edge labels: auto",
    badgeViolation: "Conflict",
    badgePartial: "Partly searched",
    badgeNeedsFix: "Needs fix",
    badgeNeedsReview: "Needs check",
    badgeTheoryVerified: "Shared rules · passed",
    badgeTheory: "Shared rules",
    badgeContractVerified: "Rules · passed",
    badgeContract: "Rules",
    badgeVerified: "Passed",
    badgeExplainStale: "Note outdated",
    noBrowseNodes: "This view has no nodes to browse.",
    withDrill: "Drill-down",
    withContract: "Has rules",
    issues: "Issues / over limit",
    groupExternal: "External and surrounding",
    groupCore: "Core components",
    groupStores: "Data stores",
    groupTheories: uiTerms("en").modelTree.sharedRules,
    groupPeople: "People and external systems",
    filterCardsAria: "Filter node cards",
    noFilteredNodes: "No nodes match this filter.",
    inbound: "In",
    outbound: "Out",
    drillDown: "Drill down",
    homeView: "Home view",
    readTheory: "Shared rules",
    readContract: "Business rules",
    details: "Details",
    showOnMap: "Show on map",
    expandCollapse: "Expand or collapse",
    matchCount: (n) => `${n} + (${n} === 1 ? " match" : " matches")`,
    noViewMatchPrefix: "No views or nodes match “",
    noViewMatchSuffix: "”",
    clearSearch: "Clear search",
    noModelIndex: "No model index data",
    secElements: uiTerms("en").modelTree.architecture,
    secContracts: uiTerms("en").modelTree.moduleRules,
    secTheories: uiTerms("en").modelTree.sharedRules,
    secFlows: uiTerms("en").sections.wiring,
    noModelMatchPrefix: "No model objects match “",
    noModelMatchSuffix: "”",
    viewNotFoundA: "View “",
    viewNotFoundB: "” not found, showing “",
    viewNotFoundC: "” instead",
    patchTitle: "Change comparison",
    patchSpan: uiTerms("en").common.compareVersionsPrefix,
    patchUnchanged: "No changes in this view",
    patchStale: "The change comparison is out of date: the design changed after it was generated, so only the latest version is shown; regenerate the diff",
    patchInvalid: "The change comparison cannot be used: ",
    patchAbsentBefore: "This view did not exist before the change",
    patchAbsentAfter: "This view does not exist after the change",
    patchTreeTitle: "This view has a change comparison",
    runPrefix: "Run #",
    runSuffix: "",
    patchBeforeLabel: "Before",
  },
};

function coordinatorJs(locale: Locale): string {
  const t = COORDINATOR_TEXT[locale];
  return String.raw`
(function() {
  const inHostFrame = (() => {
    try { return window.self !== window.top; } catch { return true; }
  })();
  document.documentElement.classList.toggle("in-artideck", inHostFrame);
  document.documentElement.classList.toggle("artideck-composer", inHostFrame && location.protocol === "http:");

  const $ = (id) => document.getElementById(id);
  const site = JSON.parse($("ssot-data").textContent || "{}");
  const byId = new Map((site.diagrams || []).map((d) => [d.id, d]));
  const wb = site.workbench || null;
  const patchState = site.patch || null;
  let patchMode = "both";

  const app = $("app");
  const patchBar = $("patch-bar");
  const patchNote = $("patch-bar-note");
  const patchModes = $("patch-modes");
  const routeInput = $("ssot-route");
  const navInput = $("ssot-nav");
  const inspectInput = $("ssot-inspect");
  const homeBtn = $("homeBtn");
  const backBtn = $("backBtn");
  const fwdBtn = $("fwdBtn");
  const navToggle = $("navToggle");
  const mobileUpBtn = $("mobileUpBtn");
  const crumbs = $("crumbs");
  const viewMetaPopover = $("view-meta-popover");
  const hudLensRow = $("hud-lens-row");
  const mobileModeToggle = $("mobileModeToggle");
  const mobileCardsCount = $("mobileCardsCount");
  const flowsBtn = $("flowsBtn");
  const flowsCount = $("flowsCount");
  const flowsMenu = $("flows-menu");
  const filterBtn = $("filterBtn");
  const filterStrip = $("filter-strip");
  const edgeLabelModeBtn = $("edgeLabelModeBtn");
  const edgeLabelModeText = $("edgeLabelModeText");
  const flowPlayer = $("flow-player");
  const flowPlayerTop = flowPlayer ? flowPlayer.querySelector(".flow-player-top") : null;
  const flowTitle = $("flow-title");
  const flowStaticBadge = $("flow-static-badge");
  const flowTraceSelect = $("flow-trace-select");
  const flowStepSelect = $("flow-step-select");
  const flowOpenSheet = $("flow-open-sheet");
  const flowClose = $("flow-close");
  const flowRestart = $("flow-restart");
  const flowPrev = $("flow-prev");
  const flowNext = $("flow-next");
  const flowStepBody = $("flow-step-body");
  const cmdSearchBtn = $("cmdSearchBtn");
  const explainStatusBtn = $("explainStatusBtn");
  const explainStatusText = $("explainStatusText");
  const statusEl = $("status");
  const statusText = $("statusText");
  const helpBtn = $("helpBtn");
  const hudZoomPill = $("hud-zoom-pill");
  const zoomOutBtn = $("zoomOut");
  const zoomResetBtn = $("zoomReset");
  const zoomInBtn = $("zoomIn");
  const fitBtn = $("fit");
  const downloadBtn = $("download");
  const rescueToast = $("rescue-toast");
  const navBackdrop = $("nav-backdrop");
  const popoverBackdrop = $("popover-backdrop");
  const sidebar = $("sidebar");
  const sidebarClose = $("sidebarClose");
  const tabViews = $("tabViews");
  const tabModel = $("tabModel");
  const searchWrap = $("searchWrap");
  const searchInput = $("search");
  const searchMeta = $("search-meta");
  const searchCount = $("search-count");
  const searchClear = $("searchClear");
  const treeEl = $("tree");
  const modelTreeEl = $("model-tree");
  const routeNotice = $("route-notice");
  const routeNoticeText = $("route-notice-text");
  const routeNoticeClose = $("routeNoticeClose");
  const spatialCanvas = $("spatial-canvas");
  const mobileCardList = $("mobile-card-list");
  const stageEl = $("stage");
  const sheetScroll = $("sheet-scroll");
  const sheetHost = $("sheet-host");
  const emptyEl = $("empty");
  const inspectorEl = $("inspector");
  const helpPopover = $("help-popover");
  const drawerBackdrop = $("drawer-backdrop");
  const diagDrawer = $("diag-drawer");
  const diagClose = $("diagClose");
  const diagTabs = $("diag-tabs");
  const diagSummary = $("diag-summary");
  const diagFailNote = $("diag-fail-note");
  const diagList = $("diag-list");

  const isMobileViewport = () => window.innerWidth <= 768;
  const isTouchOrMobile = () =>
    window.innerWidth <= 768 || Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);

  const state = {
    current: null,
    selected: null,
    lens: { verification: false, filterId: null, focusOnly: false, edgeLabels: isTouchOrMobile() ? "hover" : "auto" },
    flow: null,
    sideTab: "views",
    mobileViewMode: "map",
    mobileCardFilter: "all",
  };

  const navStack = [];
  let navIndex = -1;
  let crossOrigin = null;
  let lastHash = "";
  let firstMatch = null;
  let activeDiagTab = "diag";
  let explainFilter = "all";
  let routeNoticeTimer = 0;
  const foldedViews = new Set();
  const foldedModel = new Set();

  const icons = () => window.__ssotIcons || {
    arrowLeft: "",
    arrowRight: "",
    chevronDown: "",
    chevronRight: "",
    focus: "",
    c4Level: () => "",
    kind: () => "",
  };

  function esc(value) {
    return String(value == null ? "" : value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function isNarrow() {
    return window.innerWidth <= 860;
  }

  function isSpatialDiagram(d) {
    return Boolean(d && d.scene);
  }

  function patchEntry(d) {
    if (!patchState || patchState.kind !== "ok" || !d) return null;
    return Object.prototype.hasOwnProperty.call(patchState.diagrams, d.id) ? patchState.diagrams[d.id] : null;
  }

  function patchedWorkbench(d) {
    const entry = patchEntry(d);
    if (!entry || !entry.models || !wb) return { wb, absent: false };
    const model = entry.models[patchMode];
    if (!model) return { wb, absent: true };
    const suffix = d.id.slice(d.id.indexOf(":") + 1);
    switch (d.kind) {
      case "contract":
      case "theory":
      case "examples":
        return { wb: Object.assign({}, wb, { contracts: Object.assign({}, wb.contracts, { [suffix]: model }) }), absent: false };
      case "wiring":
        return { wb: Object.assign({}, wb, { wirings: Object.assign({}, wb.wirings, { [suffix]: model }) }), absent: false };
      case "wirings":
        return { wb: Object.assign({}, wb, { wirings: model }), absent: false };
      case "trace": {
        const parts = d.id.split(":");
        const module = parts[1];
        const key = parts.slice(2).join(":");
        const owner = wb.wirings[module] || { module, title: module, traces: {} };
        const traces = Object.assign({}, owner.traces);
        for (const k of Object.keys(traces)) if (traces[k] && traces[k].diagramId === d.id) delete traces[k];
        traces[key] = model;
        return { wb: Object.assign({}, wb, { wirings: Object.assign({}, wb.wirings, { [module]: Object.assign({}, owner, { traces }) }) }), absent: false };
      }
      default:
        return { wb, absent: false };
    }
  }

  function syncPatchBar() {
    if (!patchState) {
      patchBar.classList.add("hidden");
      stageEl.removeAttribute("data-patch-mode");
      return;
    }
    patchBar.classList.remove("hidden");
    switch (patchState.kind) {
      case "ok": {
        const here = patchEntry(state.current);
        patchModes.classList.toggle("hidden", !here);
        patchNote.textContent = !here
          ? "${jsDouble(t.patchUnchanged)}"
          : here.missing === patchMode
            ? (patchMode === "after" ? "${jsDouble(t.patchAbsentAfter)}" : "${jsDouble(t.patchAbsentBefore)}")
            : "${jsDouble(t.patchTitle)}";
        patchBar.title = "${jsDouble(t.patchSpan)}" + patchState.base.slice(0, 7) + " → " + patchState.head.slice(0, 7);
        stageEl.dataset.patchMode = patchMode;
        for (const btn of patchModes.querySelectorAll("[data-patch-mode]")) {
          const on = btn.dataset.patchMode === patchMode;
          btn.classList.toggle("active", on);
          btn.setAttribute("aria-pressed", on ? "true" : "false");
        }
        break;
      }
      case "stale":
        patchModes.classList.add("hidden");
        patchNote.textContent = "${jsDouble(t.patchStale)}";
        stageEl.removeAttribute("data-patch-mode");
        break;
      case "invalid":
        patchModes.classList.add("hidden");
        patchNote.textContent = "${jsDouble(t.patchInvalid)}" + patchState.message;
        stageEl.removeAttribute("data-patch-mode");
        break;
    }
  }

  function mountPatchedSheet(diagram, keepTab) {
    const patched = patchedWorkbench(diagram);
    ctx.wb = patched.wb;
    if (patched.absent) {
      sheetHost.innerHTML = '<div class="sheet"><section class="card patch-absent"><p class="muted">' +
        (patchMode === "after" ? "${jsDouble(t.patchAbsentAfter)}" : "${jsDouble(t.patchAbsentBefore)}") + "</p></section></div>";
      return;
    }
    const entry = patchEntry(diagram);
    const previous = entry && entry.models && patchMode === "both" && diagram.kind === "trace" && entry.models.both
      ? (entry.models.both.patchPrevious || {}).trace
      : undefined;
    let oldHtml = "";
    if (previous) {
      const scratch = document.createElement("div");
      const parts = diagram.id.split(":");
      const owner = patched.wb.wirings[parts[1]];
      ctx.wb = Object.assign({}, patched.wb, { wirings: Object.assign({}, patched.wb.wirings, { [parts[1]]: Object.assign({}, owner, { traces: Object.assign({}, owner.traces, { [parts.slice(2).join(":")]: previous }) }) }) });
      deepViews.mountSheet(diagram, scratch);
      oldHtml = scratch.innerHTML;
      ctx.wb = patched.wb;
    }
    if (keepTab) deepViews.remountSheet(diagram, sheetHost);
    else deepViews.mountSheet(diagram, sheetHost);
    if (oldHtml) {
      const old = document.createElement("section");
      old.className = "patch-old-sheet";
      old.setAttribute("data-patch", "removed");
      old.setAttribute("data-patch-label", "${jsDouble(t.patchBeforeLabel)}");
      old.inert = true;
      old.innerHTML = oldHtml;
      sheetHost.prepend(old);
    }
  }

  function formatHash(id, node) {
    return "#/" + encodeURIComponent(id) + (node ? "?node=" + encodeURIComponent(node) : "");
  }

  function parseRouteHash(hash) {
    const raw = (hash || "").replace(/^#\/?/, "");
    if (!raw) return { id: "", node: null };
    const q = raw.indexOf("?");
    const idPart = q < 0 ? raw : raw.slice(0, q);
    const query = q < 0 ? "" : raw.slice(q + 1);
    let id = "";
    try { id = decodeURIComponent(idPart); } catch { id = idPart; }
    let node = null;
    if (query) {
      try {
        const sp = new URLSearchParams(query);
        node = sp.get("node");
      } catch {}
    }
    return { id, node };
  }

  function showRouteNotice(msg) {
    clearTimeout(routeNoticeTimer);
    routeNoticeText.textContent = msg;
    routeNotice.classList.add("visible");
    routeNoticeTimer = setTimeout(() => routeNotice.classList.remove("visible"), 5000);
  }

  function hideRouteNotice() {
    clearTimeout(routeNoticeTimer);
    routeNotice.classList.remove("visible");
  }

  const selectorIndex = new Map();
  function indexSelector(sel, diagId) {
    const list = selectorIndex.get(sel) || [];
    if (!list.includes(diagId)) list.push(diagId);
    selectorIndex.set(sel, list);
  }
  for (const d of site.diagrams || []) {
    if (d.hits && d.hits.nodes) {
      for (const hitId of Object.values(d.hits.nodes)) {
        if (hitId) indexSelector("#" + hitId, d.id);
      }
    }
    if (d.hits && Array.isArray(d.hits.edges)) {
      for (const hitId of d.hits.edges) {
        if (hitId) indexSelector("#" + hitId, d.id);
      }
    }
  }

  const childrenOf = new Map();
  for (const d of site.diagrams || []) {
    if (d.parent && byId.has(d.parent)) {
      const list = childrenOf.get(d.parent) || [];
      list.push(d);
      childrenOf.set(d.parent, list);
    }
  }

  function syncPopoverBackdrop() {
    if (!popoverBackdrop) return;
    const lensSheetOpen = isMobileViewport() && (
      flowsMenu.classList.contains("open") ||
      filterStrip.classList.contains("open")
    );
    app.classList.toggle("lens-sheet-open", lensSheetOpen);
    const anyOpen = lensSheetOpen || (isMobileViewport() && viewMetaPopover.classList.contains("open"));
    popoverBackdrop.classList.toggle("open", anyOpen);
  }

  function positionViewMetaPopover() {
    if (!viewMetaPopover.classList.contains("open")) return;
    if (isMobileViewport()) {
      viewMetaPopover.style.left = "";
      return;
    }
    const btn = $("viewMetaBtn");
    if (!btn) return;
    const br = btn.getBoundingClientRect();
    const pr = viewMetaPopover.getBoundingClientRect();
    const w = pr.width || Math.min(360, window.innerWidth - 24);
    const left = Math.max(12, Math.min(window.innerWidth - w - 12, Math.round(br.left)));
    viewMetaPopover.style.left = left + "px";
  }

  function positionFilterStrip() {
    if (!filterStrip.classList.contains("open")) return;
    if (isMobileViewport()) {
      filterStrip.style.left = "";
      return;
    }
    filterStrip.style.left = "0px";
    const r = filterStrip.getBoundingClientRect();
    if (r.right > window.innerWidth - 10) {
      const shift = Math.round(window.innerWidth - 10 - r.right);
      filterStrip.style.left = shift + "px";
    }
  }

  function positionFlowPlayer() {
    if (!flowPlayer.classList.contains("open")) return;
    if (isMobileViewport() || window.innerHeight <= 540) {
      flowPlayer.style.top = "";
      flowPlayer.style.maxHeight = "";
      return;
    }
    const lensRect = hudLensRow.getBoundingClientRect();
    const top = lensRect.bottom > 0 ? Math.round(lensRect.bottom + 8) : 98;
    flowPlayer.style.top = top + "px";
    const hostInset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--wb-host-bottom")) || 0;
    const zoomRect = hudZoomPill && !hudZoomPill.classList.contains("hidden") ? hudZoomPill.getBoundingClientRect() : null;
    const flowRect = flowPlayer.getBoundingClientRect();
    let bottomLimit = window.innerHeight - (hostInset ? hostInset + 8 : 20);
    if (zoomRect && zoomRect.width > 0 && zoomRect.height > 0) {
      const horizOverlap = flowRect.left < zoomRect.right + 8 && flowRect.right > zoomRect.left - 8;
      if (horizOverlap && zoomRect.top > top + 80) {
        bottomLimit = Math.min(bottomLimit, Math.round(zoomRect.top - 10));
      }
    }
    const maxH = Math.max(160, bottomLimit - top);
    flowPlayer.style.maxHeight = maxH + "px";
  }

  function setNavOpen(open) {
    if (open) {
      setFlowsMenuOpen(false);
      setFilterStripOpen(false);
      setViewMetaOpen(false);
    }
    app.classList.toggle("nav-closed", !open);
    navToggle.classList.toggle("active", open);
    navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    navInput.value = open ? "open" : "closed";
    positionFlowPlayer();
    positionFilterStrip();
  }

  function setViewMetaOpen(open) {
    if (open) {
      setFlowsMenuOpen(false);
      setFilterStripOpen(false);
    }
    viewMetaPopover.classList.toggle("open", open);
    const btn = $("viewMetaBtn");
    if (btn) btn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      renderViewMetaPopover();
      positionViewMetaPopover();
    }
    syncPopoverBackdrop();
  }

  function setFlowsMenuOpen(open) {
    if (open) {
      setFilterStripOpen(false);
      setViewMetaOpen(false);
    }
    flowsMenu.classList.toggle("open", open);
    flowsBtn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) renderFlowsMenu();
    syncPopoverBackdrop();
  }

  function setFilterStripOpen(open) {
    if (open) {
      setFlowsMenuOpen(false);
      setViewMetaOpen(false);
    }
    filterStrip.classList.toggle("open", open);
    filterBtn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      renderFilterStrip();
      positionFilterStrip();
    }
    positionFlowPlayer();
    syncPopoverBackdrop();
  }

  function setHelpOpen(open) {
    helpPopover.classList.toggle("open", open);
    helpBtn.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function setDiagOpen(open, tab) {
    if (tab) activeDiagTab = tab;
    diagDrawer.classList.toggle("open", open);
    drawerBackdrop.classList.toggle("open", open);
    statusEl.setAttribute("aria-expanded", open && activeDiagTab === "diag" ? "true" : "false");
    if (open) renderDiagDrawer();
  }

  function updateNavButtons() {
    backBtn.disabled = navIndex <= 0;
    fwdBtn.disabled = navIndex < 0 || navIndex >= navStack.length - 1;
  }

  function updateStatusBadges() {
    const items = site.diagnostics || [];
    const errors = items.filter((d) => d.severity === "error").length;
    const warnings = items.filter((d) => d.severity === "warning").length;
    const infos = items.filter((d) => d.severity === "info").length;
    statusEl.classList.remove("failed", "has-warn", "has-info");
    if (site.state && site.state.kind === "failed") {
      statusEl.classList.add("failed");
      statusText.textContent = "${jsDouble(t.buildFailed)} (" + (errors || site.state.diagnostics || 0) + ")";
    } else if (errors > 0) {
      statusEl.classList.add("failed");
      statusText.textContent = ${t.errorCount("errors")};
    } else if (warnings > 0) {
      statusEl.classList.add("has-warn");
      statusText.textContent = ${t.warningCount("warnings")};
    } else if (infos > 0) {
      statusEl.classList.add("has-info");
      statusText.textContent = ${t.infoCount("infos")};
    } else {
      statusText.textContent = "${jsDouble(t.verified)}";
    }

    const ex = wb && wb.explain ? wb.explain : null;
    explainStatusBtn.classList.remove("has-stale", "all-fresh");
    if (ex) {
      const total = ex.fresh + ex.stale + ex.missing;
      explainStatusText.textContent = total > 0 ? "${jsDouble(t.explainCountLabel)} " + ex.fresh + "/" + total : "${jsDouble(t.explainLabel)}";
      if (ex.stale > 0 || ex.orphaned > 0) {
        explainStatusBtn.classList.add("has-stale");
      } else if (total > 0 && ex.missing === 0) {
        explainStatusBtn.classList.add("all-fresh");
      }
    } else {
      explainStatusText.textContent = "${jsDouble(t.explainLabel)}";
    }
  }

  function renderDiagDrawer() {
    for (const btn of diagTabs.querySelectorAll("[data-diag-tab]")) {
      const isAct = btn.dataset.diagTab === activeDiagTab;
      btn.classList.toggle("active", isAct);
      btn.setAttribute("aria-selected", isAct ? "true" : "false");
    }

    if (activeDiagTab === "explain") {
      diagFailNote.style.display = "none";
      const ex = wb && wb.explain ? wb.explain : null;
      if (!ex) {
        diagSummary.innerHTML = '<span class="insp-chip">${jsSingle(t.noExplainData)}</span>';
        diagList.innerHTML = '<div class="muted" style="font-size:13px">${jsSingle(t.noExplainInfo)}</div>';
        return;
      }
      const total = ex.fresh + ex.stale + ex.missing;
      const filterPills = [
        { id: "all", label: "${jsDouble(t.all)} " + (ex.items || []).length },
        ...(ex.stale > 0 ? [{ id: "stale", label: "${jsDouble(t.stale)} " + ex.stale }] : []),
        ...(ex.orphaned > 0 ? [{ id: "orphaned", label: "${jsDouble(t.orphaned)} " + ex.orphaned }] : []),
        ...(ex.missing > 0 ? [{ id: "missing", label: "${jsDouble(t.missing)} " + ex.missing }] : []),
        ...(ex.fresh > 0 ? [{ id: "fresh", label: "${jsDouble(t.fresh)} " + ex.fresh }] : []),
      ];
      if (!filterPills.some((p) => p.id === explainFilter)) explainFilter = "all";
      diagSummary.innerHTML =
        '<span class="insp-chip insp-chip-ok">${jsSingle(t.fresh)} ' + ex.fresh + "</span>" +
        (ex.stale > 0 ? '<span class="insp-chip insp-chip-warn">${jsSingle(t.stale)} ' + ex.stale + "</span>" : "") +
        (ex.missing > 0 ? '<span class="insp-chip">${jsSingle(t.missing)} ' + ex.missing + "</span>" : "") +
        (ex.orphaned > 0 ? '<span class="insp-chip insp-chip-danger">${jsSingle(t.orphaned)} ' + ex.orphaned + "</span>" : "") +
        '<span class="insp-chip">${jsSingle(t.coverage)} ' + ex.fresh + "/" + total + "</span>" +
        '<div class="diag-filter-row">' +
          filterPills.map((p) =>
            '<button type="button" class="diag-filter-pill' + (explainFilter === p.id ? " active" : "") + '" data-explain-filter="' + esc(p.id) + '">' + esc(p.label) + "</button>"
          ).join("") +
        "</div>";

      const rank = (s) => (s === "stale" ? 0 : s === "orphaned" ? 1 : s === "missing" ? 2 : 3);
      const sorted = (ex.items || [])
        .filter((it) => explainFilter === "all" || it.status === explainFilter)
        .slice()
        .sort((a, b) => rank(a.status) - rank(b.status) || a.module.localeCompare(b.module) || a.key.localeCompare(b.key));
      if (sorted.length === 0) {
        diagList.innerHTML = '<div class="muted" style="font-size:13px">${jsSingle(t.noExplainMatch)}</div>';
        return;
      }
      const explainNodeAnchor = (key) => {
        if (!key) return null;
        if (key.startsWith("op:")) return key.slice(3);
        if (key.startsWith("fn:")) return key.slice(3);
        if (key.startsWith("type:")) return key;
        if (key.startsWith("state:")) return key;
        if (key.startsWith("action:")) return "step:" + key.slice(7);
        if (key.startsWith("property:")) return key;
        if (key.startsWith("target:")) return key;
        return null;
      };
      diagList.innerHTML = sorted.map((it) => {
        const stLabel = it.status === "fresh" ? "${jsDouble(t.fresh)}" : it.status === "stale" ? "${jsDouble(t.stale)}" : it.status === "orphaned" ? "${jsDouble(t.orphaned)}" : "${jsDouble(t.missing)}";
        const stCls = it.status === "stale" ? "sev-warning" : it.status === "orphaned" ? "sev-error" : "";
        const sevTxtCls = it.status === "stale"
          ? "diag-sev-warning"
          : it.status === "orphaned"
            ? "diag-sev-error"
            : it.status === "fresh"
              ? "diag-sev-ok"
              : "diag-sev-muted";
        const anchor = explainNodeAnchor(it.key);
        const jump = it.diagramId && byId.has(it.diagramId)
          ? '<button type="button" class="diag-jump" data-diag-open="' + esc(it.diagramId) + '"' + (anchor ? ' data-diag-node="' + esc(anchor) + '"' : "") + ">${jsDouble(t.locate)} →</button>"
          : "";
        return '<div class="diag-item ' + stCls + '">' +
          '<div class="diag-item-top">' +
            '<span class="diag-rule">' + esc(it.carrier + "/" + it.module + " · " + it.key) + "</span>" +
            '<span class="' + sevTxtCls + '">' + stLabel + "</span>" +
          "</div>" +
          '<div class="diag-foot">' +
            '<span>' + esc(it.location || it.module) + "</span>" +
            jump +
          "</div>" +
        "</div>";
      }).join("");
      return;
    }

    const items = site.diagnostics || [];
    const errors = items.filter((d) => d.severity === "error").length;
    const warnings = items.filter((d) => d.severity === "warning").length;
    const infos = items.filter((d) => d.severity === "info").length;

    diagSummary.innerHTML = items.length === 0
      ? '<span class="insp-chip insp-chip-ok">${jsSingle(t.allPassNoDiag)}</span>'
      : (errors > 0 ? '<span class="insp-chip insp-chip-danger">${jsSingle(t.errorChip)} ' + errors + "</span>" : "") +
        (warnings > 0 ? '<span class="insp-chip insp-chip-warn">${jsSingle(t.warningChip)} ' + warnings + "</span>" : "") +
        (infos > 0 ? '<span class="insp-chip insp-chip-here">${jsSingle(t.infoChip)} ' + infos + "</span>" : "");

    if (site.state && site.state.kind === "failed") {
      diagFailNote.style.display = "block";
      diagFailNote.textContent = "${jsDouble(t.buildFailedNote)}";
    } else {
      diagFailNote.style.display = "none";
    }

    if (items.length === 0) {
      diagList.innerHTML = '<div class="muted" style="font-size:13px">${jsSingle(t.noIssues)}</div>';
      return;
    }

    diagList.innerHTML = items.map((d) => {
      const sevCls = d.severity === "error" ? "sev-error" : d.severity === "warning" ? "sev-warning" : "";
      const sevTextCls = d.severity === "error" ? "diag-sev-error" : d.severity === "warning" ? "diag-sev-warning" : "diag-sev-info";
      const sevLabel = d.severity === "error" ? "${jsDouble(t.errorLabel)}" : d.severity === "warning" ? "${jsDouble(t.warningLabel)}" : "${jsDouble(t.infoLabel)}";
      const jump = d.diagramId && byId.has(d.diagramId)
        ? '<button type="button" class="diag-jump" data-diag-open="' + esc(d.diagramId) + '"' + (d.nodeId ? ' data-diag-node="' + esc(d.nodeId) + '"' : "") + ">${jsDouble(t.locate)} →</button>"
        : "";
      return '<div class="diag-item ' + sevCls + '">' +
        '<div class="diag-item-top">' +
          '<span class="diag-rule">' + esc(d.carrier + "/" + d.rule) + "</span>" +
          '<span class="' + sevTextCls + '">' + sevLabel + "</span>" +
        "</div>" +
        '<div class="diag-msg">' + esc(d.message) + "</div>" +
        '<div class="diag-foot">' +
          '<span>' + esc(d.location || d.subject) + "</span>" +
          jump +
        "</div>" +
      "</div>";
    }).join("");
  }

  function updateMobileUpButton() {
    if (!mobileUpBtn) return;
    const cur = state.current;
    if (crossOrigin && byId.has(crossOrigin.id)) {
      mobileUpBtn.classList.remove("hidden");
      mobileUpBtn.dataset.upMode = "origin";
      mobileUpBtn.dataset.upTarget = crossOrigin.id;
      mobileUpBtn.title = "${jsDouble(t.backTo)} " + crossOrigin.title;
      mobileUpBtn.setAttribute("aria-label", "${jsDouble(t.backTo)} " + crossOrigin.title);
      return;
    }
    if (cur && cur.parent && byId.has(cur.parent)) {
      const parentDiag = byId.get(cur.parent);
      mobileUpBtn.classList.remove("hidden");
      mobileUpBtn.dataset.upMode = "parent";
      mobileUpBtn.dataset.upTarget = parentDiag.id;
      mobileUpBtn.title = "${jsDouble(t.backToParent)} · " + parentDiag.title;
      mobileUpBtn.setAttribute("aria-label", "${jsDouble(t.backToParent)} · " + parentDiag.title);
      return;
    }
    mobileUpBtn.classList.add("hidden");
    delete mobileUpBtn.dataset.upMode;
    delete mobileUpBtn.dataset.upTarget;
  }

  function renderCrumbs() {
    const cur = state.current;
    if (!cur) {
      crumbs.innerHTML = "";
      updateMobileUpButton();
      return;
    }
    const ic = icons();
    const parts = [];
    if (crossOrigin && byId.has(crossOrigin.id)) {
      parts.push('<button type="button" class="crumb-origin" data-origin="1"><span class="crumb-origin-arrow" aria-hidden="true">' + ic.arrowLeft + '</span><span class="crumb-origin-label">' + esc(crossOrigin.title) + "</span></button>");
    }
    const chain = [];
    const seen = new Set([cur.id]);
    for (let p = cur.parent ? byId.get(cur.parent) : null; p && !seen.has(p.id); p = p.parent ? byId.get(p.parent) : null) {
      seen.add(p.id);
      chain.unshift(p);
    }
    for (const anc of chain) {
      parts.push('<button type="button" class="crumb" data-crumb="' + esc(anc.id) + '">' + esc(anc.title) + "</button>");
      parts.push('<span class="crumb-sep" aria-hidden="true">' + ic.chevronRight + "</span>");
    }
    const lvlIcon = cur.c4Level ? ic.c4Level(cur.c4Level) : ic.kind(cur.kind);
    const metaOpen = viewMetaPopover.classList.contains("open");
    parts.push(
      '<button type="button" class="crumb-title-btn" id="viewMetaBtn" aria-expanded="' + (metaOpen ? "true" : "false") + '" aria-controls="view-meta-popover">' +
        '<span class="crumb-level-icon" aria-hidden="true">' + lvlIcon + "</span>" +
        '<span class="crumb-title-text">' + esc(cur.title) + "</span>" +
        ic.chevronDown +
      "</button>"
    );
    crumbs.innerHTML = parts.join("");
    updateMobileUpButton();
  }

  function renderViewMetaPopover() {
    const cur = state.current;
    if (!cur) return;
    const parentDiag = cur.parent && byId.has(cur.parent) ? byId.get(cur.parent) : null;
    const levelLabel = cur.c4Level || cur.kind;
    const parentHtml = parentDiag
      ? '<div class="view-meta-parent">' +
          '<span>${jsSingle(t.parentLabel)}<strong>' + esc(parentDiag.title) + "</strong></span>" +
          '<button type="button" class="banner-btn" data-meta-open="' + esc(parentDiag.id) + '">${jsSingle(t.go)}</button>' +
        "</div>"
      : "";
    viewMetaPopover.innerHTML =
      '<div class="sheet-mobile-head">' +
        '<span class="sheet-mobile-title">${jsSingle(t.viewMeta)}</span>' +
        '<button type="button" class="hud-icon-btn" data-sheet-close="meta" aria-label="${jsSingle(t.closeViewMeta)}">' + icons().close + "</button>" +
      "</div>" +
      '<div class="view-meta-head">' +
        '<h3 class="view-meta-title">' + esc(cur.title) + "</h3>" +
        '<span class="insp-chip">' + esc(levelLabel) + "</span>" +
      "</div>" +
      '<p class="view-meta-desc">' + esc(cur.description || "${jsDouble(t.noDescription)}") + "</p>" +
      parentHtml;
  }

  function allWirings() {
    if (!wb || !wb.wirings) return [];
    return Object.values(wb.wirings);
  }

  function renderFlowsMenu() {
    const wirings = allWirings();
    flowsCount.textContent = String(wirings.length);
    flowsBtn.disabled = wirings.length === 0;
    flowsBtn.classList.toggle("active", Boolean(state.flow));
    const headHtml =
      '<div class="sheet-mobile-head">' +
        '<span class="sheet-mobile-title">${jsSingle(t.chooseFlow)}</span>' +
        '<button type="button" class="hud-icon-btn" data-sheet-close="flows" aria-label="${jsSingle(t.closeFlowMenu)}">' + icons().close + "</button>" +
      "</div>";
    if (wirings.length === 0) {
      flowsMenu.innerHTML = headHtml + '<div class="muted" style="padding:8px 10px;font-size:12.5px">${jsSingle(t.noFlows)}</div>';
      return;
    }
    const items = wirings.map((w) => {
      const active = state.flow && state.flow.wiringModule === w.module;
      const traceCount = w.traces ? Object.keys(w.traces).length : 0;
      const stepCount = (w.tracks || []).reduce((acc, tr) => acc + (tr.steps ? tr.steps.length : 0), 0) + (w.crashSteps ? w.crashSteps.length : 0);
      const stText = !w.simulated ? "${jsDouble(t.notSimulated)}" : w.hasViolation ? "${jsDouble(t.violationFound)}" : "${jsDouble(t.allPassed)}";
      const modPrefix = w.title !== w.module ? w.module + " · " : "";
      const leftMeta = traceCount > 0 ? modPrefix + ${t.traceCount("traceCount")} : modPrefix + ${t.stepCountPending("stepCount")};
      const rightMeta = traceCount > 0 ? stText : "";
      return '<button type="button" class="flow-menu-item' + (active ? " active" : "") + '" data-flow-pick="' + esc(w.module) + '">' +
        "<span>" + esc(w.title) + "</span>" +
        '<span class="flow-menu-meta">' +
          "<span>" + esc(leftMeta) + "</span>" +
          (rightMeta ? "<span>" + stText + "</span>" : "") +
        "</span>" +
      "</button>";
    });
    if (state.flow) {
      items.push('<button type="button" class="flow-menu-item" data-flow-stop="1" style="color:var(--wb-danger)">${jsSingle(t.exitFlow)}</button>');
    }
    flowsMenu.innerHTML = headHtml + items.join("");
  }

  function getActiveFlowSteps(wiring, traceKey) {
    if (!wiring) return [];
    const trace = traceKey && wiring.traces && wiring.traces[traceKey] ? wiring.traces[traceKey] : null;
    if (trace && Array.isArray(trace.rows)) {
      return trace.rows
        .filter((r) => r.kind !== "initial" && r.kind !== "folded")
        .map((r, idx) => ({
          kind: "trace",
          num: r.displaySeq != null ? String(r.displaySeq) : String(idx + 1),
          title: r.actionTitle || (r.call ? r.call.operationTitle : "") || "${jsDouble(t.stepN)} " + (idx + 1),
          row: r,
          trace,
        }));
    }
    const out = [];
    for (const tr of wiring.tracks || []) {
      for (const s of tr.steps || []) out.push({ kind: "static", num: String(out.length + 1), title: s.title, track: s.track || tr.title || "", step: s });
    }
    for (const s of wiring.crashSteps || []) {
      out.push({ kind: "static", num: String(out.length + 1), title: s.title, track: s.track || "${jsDouble(t.faultTrack)}", step: s });
    }
    return out;
  }

  function renderFlowPlayer() {
    if (!state.flow || !wb || !wb.wirings || !wb.wirings[state.flow.wiringModule] || !isSpatialDiagram(state.current)) {
      flowPlayer.classList.remove("open");
      app.classList.remove("flow-open");
      flowPlayer.style.top = "";
      flowPlayer.style.maxHeight = "";
      flowsBtn.classList.remove("active");
      return;
    }
    const w = wb.wirings[state.flow.wiringModule];
    flowPlayer.classList.add("open");
    app.classList.add("flow-open");
    flowsBtn.classList.add("active");

    const displayTitle = w.title || w.module;
    if (flowTitle) {
      flowTitle.textContent = displayTitle;
      flowTitle.title = displayTitle;
    }

    const traceKeys = w.traces ? Object.keys(w.traces) : [];
    traceKeys.sort((a, b) => (a === "violation" ? -1 : b === "violation" ? 1 : a.localeCompare(b)));
    if (traceKeys.length === 0) {
      flowTraceSelect.classList.add("hidden");
      if (flowStaticBadge) flowStaticBadge.classList.remove("hidden");
      if (flowPlayerTop) flowPlayerTop.classList.remove("has-traces");
      flowTraceSelect.innerHTML = '<option value="__static__">${jsSingle(t.staticPath)}</option>';
      flowTraceSelect.value = "__static__";
    } else {
      flowTraceSelect.classList.remove("hidden");
      if (flowStaticBadge) flowStaticBadge.classList.add("hidden");
      if (flowPlayerTop) flowPlayerTop.classList.add("has-traces");
      const traceOpts = ['<option value="__static__">${jsSingle(t.staticPath)}</option>'];
      for (const tk of traceKeys) {
        const t = w.traces[tk];
        const prefix = t.kind === "violation" ? "${jsDouble(t.violationPrefix)} · " : "${jsDouble(t.scenarioPrefix)} · ";
        traceOpts.push('<option value="' + esc(tk) + '">' + esc(prefix + t.title) + "</option>");
      }
      flowTraceSelect.innerHTML = traceOpts.join("");
      flowTraceSelect.value = state.flow.traceKey && w.traces && w.traces[state.flow.traceKey] ? state.flow.traceKey : "__static__";
    }

    const steps = getActiveFlowSteps(w, state.flow.traceKey);
    if (steps.length === 0) {
      flowStepSelect.innerHTML = '<option value="0">${jsSingle(t.noSteps)}</option>';
      flowPrev.disabled = true;
      flowNext.disabled = true;
      flowRestart.disabled = true;
      flowStepBody.innerHTML = '<div class="muted">${jsSingle(t.noReplaySteps)}</div>';
      positionFlowPlayer();
      return;
    }
    const idx = Math.max(0, Math.min(steps.length - 1, state.flow.stepIndex || 0));
    state.flow.stepIndex = idx;
    flowStepSelect.innerHTML = steps.map((s, i) => '<option value="' + i + '">${jsSingle(t.stepOfPrefix)}' + (i + 1) + " / " + steps.length + "${jsDouble(t.stepOfSuffix)} · " + esc(s.title) + "</option>").join("");
    flowStepSelect.value = String(idx);
    flowPrev.disabled = idx <= 0;
    flowNext.disabled = idx >= steps.length - 1;
    flowRestart.disabled = idx <= 0;

    const active = steps[idx];
    if (active.kind === "trace") {
      const r = active.row;
      let routeHtml = "";
      if (r.kind === "restart") {
        routeHtml = '<div class="flow-step-route"><span class="insp-chip insp-chip-danger">${jsSingle(t.crashRestart)}</span><span>' +
          esc((r.restarts || []).map((x) => x.laneTitle + " (${jsDouble(t.runPrefix)}" + x.fromRun + "${jsDouble(t.runSuffix)} → ${jsDouble(t.runPrefix)}" + x.toRun + "${jsDouble(t.runSuffix)})").join("${jsDouble(t.listSep)}")) + "</span></div>";
      } else if (r.call) {
        const args = r.call.argsPlain && r.call.argsPlain.length > 0 ? "(" + r.call.argsPlain.join(", ") + ")" : "";
        routeHtml = '<div class="flow-step-route">' +
          '<span class="insp-chip">' + esc(r.actorName || "${jsDouble(t.participant)}") + "</span>" +
          icons().arrowRight +
          '<span class="insp-chip insp-chip-contract">' + esc(r.call.contractTitle + "·" + r.call.operationTitle + args) + "</span>" +
          (r.call.resultPlain !== null ? '<span class="insp-chip insp-chip-ok">${jsSingle(t.returns)} ' + esc(r.call.resultPlain) + "</span>" : "") +
        "</div>";
      } else if (r.actorName) {
        routeHtml = '<div class="flow-step-route"><span class="insp-chip">' + esc(r.actorName) + "</span></div>";
      }
      const noEndpointNote = !r.actorElementFqn && !r.call && !(r.sentMessages && r.sentMessages.length > 0) && !(r.recvMessages && r.recvMessages.length > 0) && !(r.restarts && r.restarts.length > 0)
        ? '<div class="flow-step-note">' + (r.kind === "restart" ? "${jsDouble(t.faultNote)}" : "${jsDouble(t.envNote)}") + "</div>"
        : "";
      const changed = (r.cells || []).filter((c) => c.changed);
      const diffHtml = changed.length > 0
        ? '<div class="flow-step-diff">' + changed.map((c) =>
            '<div><strong>' + esc(c.columnTitle) + "${jsDouble(t.colon)}</strong>" +
            (c.prevPlain !== null ? '<span class="muted">' + esc(c.prevPlain) + "</span> → " : "") +
            '<span class="changed">' + esc(c.valuePlain) + "</span></div>"
          ).join("") + "</div>"
        : "";
      flowStepBody.innerHTML =
        '<div class="flow-step-title">' + esc(active.num + ". " + active.title) + "</div>" +
        routeHtml +
        noEndpointNote +
        diffHtml;
    } else {
      const st = active.step;
      const trackName = st.track || active.track || "";
      const trackHtml = trackName ? '<span class="insp-chip">' + esc(trackName) + "</span>" : "";
      const callsHtml = (st.calls || []).map((c) => {
        const ops = (c.operations || []).map((o) => o.title).join("${jsDouble(t.enumSep)}");
        return '<span class="insp-chip insp-chip-contract">' + esc((c.kind === "call" ? "${jsDouble(t.callPrefix)}" : "${jsDouble(t.readPrefix)}") + c.contractTitle + (ops ? "·" + ops : "")) + "</span>";
      }).join("");
      const hasActor = Boolean(st.actorName);
      const hasCalls = Boolean(callsHtml);
      const routeParts = [];
      if (trackHtml) routeParts.push(trackHtml);
      if (hasActor) routeParts.push('<span class="insp-chip">' + esc(st.actorName) + "</span>");
      if (hasActor && hasCalls) routeParts.push(icons().arrowRight);
      if (hasCalls) routeParts.push(callsHtml);
      const noEndpointNote = !st.actorElementFqn && !(st.calls && st.calls.length > 0)
        ? '<div class="flow-step-note">' + (st.isCrash ? "${jsDouble(t.faultNote)}" : "${jsDouble(t.envNoCallNote)}") + "</div>"
        : "";
      flowStepBody.innerHTML =
        '<div class="flow-step-title">' + esc(active.num + ". " + active.title) + "</div>" +
        (routeParts.length > 0 ? '<div class="flow-step-route">' + routeParts.join("") + "</div>" : "") +
        noEndpointNote +
        (st.description ? "<div>" + esc(st.description) + "</div>" : "");
    }
    positionFlowPlayer();
  }

  function renderFilterStrip() {
    const cur = state.current;
    const legend = cur && cur.scene && Array.isArray(cur.scene.legend) ? cur.scene.legend : [];
    const hasFilter = Boolean(state.lens.verification || state.lens.filterId);
    if (!hasFilter && state.lens.focusOnly) state.lens.focusOnly = false;
    const hasActive = Boolean(hasFilter || state.lens.focusOnly);
    filterBtn.classList.toggle("active", hasFilter);

    const groups = [];
    groups.push(
      '<div class="sheet-mobile-head">' +
        '<span class="sheet-mobile-title">${jsSingle(t.lensLegend)}</span>' +
        '<button type="button" class="hud-icon-btn" data-sheet-close="filter" aria-label="${jsSingle(t.closeLens)}">' + icons().close + "</button>" +
      "</div>"
    );
    groups.push(
      '<div class="filter-group mobile-edge-label-group">' +
        '<div class="filter-group-title">${jsSingle(t.edgeLabels)}</div>' +
        '<div class="filter-group-chips">' +
          '<button type="button" class="filter-chip' + (state.lens.edgeLabels === "hover" ? " active" : "") + '" data-lens-edge-mode="hover">${jsSingle(t.onDemand)}</button>' +
          '<button type="button" class="filter-chip' + (state.lens.edgeLabels === "auto" ? " active" : "") + '" data-lens-edge-mode="auto">${jsSingle(t.auto)}</button>' +
          '<button type="button" class="filter-chip' + (state.lens.edgeLabels === "all" ? " active" : "") + '" data-lens-edge-mode="all">${jsSingle(t.showAll)}</button>' +
        "</div>" +
      "</div>"
    );
    groups.push(
      '<div class="filter-group">' +
        '<div class="filter-group-title">${jsSingle(t.verification)}</div>' +
        '<div class="filter-group-chips">' +
          '<button type="button" class="filter-chip' + (state.lens.verification ? " active" : "") + '" data-lens-verify="1">' +
            '<span class="filter-swatch" style="background:#15803d"></span><span>${jsSingle(t.verificationCoverage)}</span>' +
          "</button>" +
        "</div>" +
      "</div>"
    );

    const byCat = [
      { key: "kind", title: "${jsDouble(t.nodeKind)}" },
      { key: "group", title: "${jsDouble(t.businessGroup)}" },
      { key: "tag", title: "${jsDouble(t.tags)}" },
    ];
    for (const cat of byCat) {
      const items = legend.filter((item) => item.category === cat.key);
      if (items.length === 0) continue;
      groups.push(
        '<div class="filter-group">' +
          '<div class="filter-group-title">' + esc(cat.title) + "</div>" +
          '<div class="filter-group-chips">' +
            items.map((item) => {
              const act = state.lens.filterId === item.id;
              return '<button type="button" class="filter-chip' + (act ? " active" : "") + '" data-lens-filter="' + esc(item.id) + '">' +
                '<span class="filter-swatch" style="background:' + esc(item.color) + '"></span>' +
                "<span>" + esc(item.label) + " (" + item.count + ")</span>" +
              "</button>";
            }).join("") +
          "</div>" +
        "</div>"
      );
    }

    const footerHtml =
      '<div class="filter-footer">' +
        '<button type="button" class="filter-chip' + (state.lens.focusOnly ? " active" : "") + '" data-lens-focus="1"' + (!hasFilter ? " disabled" : "") + ">" +
          icons().focus + "<span>${jsDouble(t.focus)}</span>" +
        "</button>" +
        (hasActive ? '<button type="button" class="filter-chip" data-lens-clear="1">${jsSingle(t.clear)}</button>' : "<span></span>") +
      "</div>";

    filterStrip.innerHTML = groups.join("") + footerHtml;
  }

  function updateEdgeLabelButton() {
    const mode = state.lens.edgeLabels;
    const hoverLabel = isTouchOrMobile() ? "${jsDouble(t.edgeOnDemand)}" : "${jsDouble(t.edgeHover)}";
    edgeLabelModeText.textContent = mode === "all" ? "${jsDouble(t.edgeAll)}" : mode === "hover" ? hoverLabel : "${jsDouble(t.edgeAuto)}";
    edgeLabelModeBtn.classList.toggle("active", mode !== "auto");
  }

  function mobileCardBadgesHtml(node) {
    const out = [];
    const v = node.verification;
    if (v) {
      const hasRealViolation = v.poFailed > 0 || v.wiringViolationCount > 0 || (v.status === "violation" && !v.diagnosticErrorCount);
      if (hasRealViolation) out.push('<span class="m-card-badge is-violation">${jsSingle(t.badgeViolation)}</span>');
      else if ((v.poPartial || 0) > 0) out.push('<span class="m-card-badge is-warning">${jsSingle(t.badgePartial)}</span>');
      else if (v.diagnosticErrorCount > 0) out.push('<span class="m-card-badge is-warning">${jsSingle(t.badgeNeedsFix)}</span>');
      else if (v.status === "warning" || v.diagnosticWarningCount > 0) out.push('<span class="m-card-badge is-warning">${jsSingle(t.badgeNeedsReview)}</span>');
      else if (node.kind === "theory" && v.status === "verified") out.push('<span class="m-card-badge is-verified">${jsSingle(t.badgeTheoryVerified)}</span>');
      else if (node.kind === "theory") out.push('<span class="m-card-badge is-theory">${jsSingle(t.badgeTheory)}</span>');
      else if (v.hasOwnContract && v.status === "verified") out.push('<span class="m-card-badge is-verified">${jsSingle(t.badgeContractVerified)}</span>');
      else if (v.hasOwnContract) out.push('<span class="m-card-badge is-contract">${jsSingle(t.badgeContract)}</span>');
      else if (v.status === "verified" && v.wiringPassCount > 0) out.push('<span class="m-card-badge is-verified">${jsSingle(t.badgeVerified)}</span>');
    }
    const elMeta = wb && wb.elements ? (wb.elements[node.elementFqn || node.id] || null) : null;
    const contractMod = (elMeta && elMeta.contractModule) || node.contractModule || null;
    const contractInfo = contractMod && wb && wb.contracts ? wb.contracts[contractMod] : null;
    if (contractInfo && contractInfo.explainStatus === "stale") {
      out.push('<span class="m-card-badge is-warning">${jsSingle(t.badgeExplainStale)}</span>');
    }
    return out.join("");
  }

  function renderMobileCardList() {
    if (!mobileCardList) return;
    const cur = state.current;
    const scene = cur && cur.scene ? cur.scene : null;
    if (!scene || !Array.isArray(scene.nodes)) {
      mobileCardList.innerHTML = '<div class="m-card-empty">${jsSingle(t.noBrowseNodes)}</div>';
      return;
    }
    const ic = icons();
    const nodes = scene.nodes;
    const edges = scene.edges || [];
    const inCounts = new Map();
    const outCounts = new Map();
    for (const e of edges) {
      outCounts.set(e.source, (outCounts.get(e.source) || 0) + 1);
      inCounts.set(e.target, (inCounts.get(e.target) || 0) + 1);
    }

    const contractDiagramFor = (node) => {
      const elMeta = wb && wb.elements ? (wb.elements[node.elementFqn || node.id] || null) : null;
      if (elMeta && elMeta.contractModule && byId.has("contract:" + elMeta.contractModule)) {
        return "contract:" + elMeta.contractModule;
      }
      if (node.primaryOpenId && (node.primaryOpenId.startsWith("contract:") || node.primaryOpenId.startsWith("theory:")) && byId.has(node.primaryOpenId)) {
        return node.primaryOpenId;
      }
      return null;
    };
    const drillViewsFor = (node) => {
      const elMeta = wb && wb.elements ? wb.elements[node.elementFqn] : null;
      const ownViews = ((elMeta && elMeta.ownViews) || []).filter((v) => byId.has(v.id));
      if (ownViews.length > 0 || !node.drillViewId || !byId.has(node.drillViewId)) return ownViews;
      return [{ id: node.drillViewId, title: byId.get(node.drillViewId).title }];
    };
    const hasDrillFor = (node) => drillViewsFor(node).length > 0;
    const hasIssueFor = (node) => {
      const v = node.verification;
      return Boolean(v && (v.poFailed > 0 || (v.poPartial || 0) > 0 || v.wiringViolationCount > 0 || v.diagnosticErrorCount > 0 || v.diagnosticWarningCount > 0 || v.status === "violation" || v.status === "warning"));
    };

    const drillCount = nodes.filter(hasDrillFor).length;
    const contractCount = nodes.filter((n) => Boolean(contractDiagramFor(n))).length;
    const issueCount = nodes.filter(hasIssueFor).length;

    const filters = [
      { id: "all", label: "${jsDouble(t.all)} " + nodes.length },
      ...(drillCount > 0 ? [{ id: "drill", label: "${jsDouble(t.withDrill)} " + drillCount }] : []),
      ...(contractCount > 0 ? [{ id: "contract", label: "${jsDouble(t.withContract)} " + contractCount }] : []),
      ...(issueCount > 0 ? [{ id: "issue", label: "${jsDouble(t.issues)} " + issueCount }] : []),
    ];
    if (!filters.some((f) => f.id === state.mobileCardFilter)) state.mobileCardFilter = "all";

    const filtered = nodes.filter((n) => {
      if (state.mobileCardFilter === "drill") return hasDrillFor(n);
      if (state.mobileCardFilter === "contract") return Boolean(contractDiagramFor(n));
      if (state.mobileCardFilter === "issue") return hasIssueFor(n);
      return true;
    });

    const groups = [];
    const frames = scene.frames || [];
    if (frames.length > 0) {
      const assigned = new Set();
      for (const f of frames) {
        const members = filtered.filter((n) => {
          const cx = n.x + n.width / 2;
          const cy = n.y + n.height / 2;
          return cx >= f.x && cx <= f.x + f.width && cy >= f.y && cy <= f.y + f.height;
        });
        if (members.length > 0) {
          for (const m of members) assigned.add(m.id);
          groups.push({ title: f.title, items: members });
        }
      }
      const rest = filtered.filter((n) => !assigned.has(n.id));
      if (rest.length > 0) groups.push({ title: "${jsDouble(t.groupExternal)}", items: rest });
    } else {
      const core = filtered.filter((n) => n.kind !== "store" && n.kind !== "theory" && n.kind !== "person" && !n.external);
      const stores = filtered.filter((n) => n.kind === "store" && !n.external);
      const theories = filtered.filter((n) => n.kind === "theory");
      const external = filtered.filter((n) => n.kind === "person" || n.external);
      if (core.length > 0) groups.push({ title: "${jsDouble(t.groupCore)}", items: core });
      if (stores.length > 0) groups.push({ title: "${jsDouble(t.groupStores)}", items: stores });
      if (theories.length > 0) groups.push({ title: "${jsDouble(t.groupTheories)}", items: theories });
      if (external.length > 0) groups.push({ title: "${jsDouble(t.groupPeople)}", items: external });
    }

    const filterHtml =
      '<div class="m-card-filter-bar" role="tablist" aria-label="${jsSingle(t.filterCardsAria)}">' +
        filters.map((f) =>
          '<button type="button" class="m-card-filter-pill' + (state.mobileCardFilter === f.id ? " active" : "") + '" data-mcard-filter="' + esc(f.id) + '" role="tab" aria-selected="' + (state.mobileCardFilter === f.id ? "true" : "false") + '">' + esc(f.label) + "</button>"
        ).join("") +
      "</div>";

    const groupsHtml = groups.length === 0
      ? '<div class="m-card-empty">${jsSingle(t.noFilteredNodes)}</div>'
      : groups.map((g) => {
          const cardsHtml = g.items.map((n) => {
            const iconHtml = n.iconSvg ? n.iconSvg : ic.kind(n.kind);
            const badgesHtml = mobileCardBadgesHtml(n);
            const kindMeta = n.technology ? n.kindLabel + " · " + n.technology : n.kindLabel;
            const inC = inCounts.get(n.id) || 0;
            const outC = outCounts.get(n.id) || 0;
            const connText = "${jsDouble(t.inbound)} " + inC + " / ${jsDouble(t.outbound)} " + outC;
            const homeDiagram = !n.drillViewId && n.elementFqn && n.primaryOpenId ? byId.get(n.primaryOpenId) : null;
            const drillViews = drillViewsFor(n);
            const contractId = contractDiagramFor(n);
            const actions = [];
            if (homeDiagram && homeDiagram.kind === "view") {
              actions.push('<button type="button" class="m-card-btn primary" data-mcard-drill="' + esc(homeDiagram.id) + '" data-mcard-drill-node="' + esc(n.elementFqn) + '">${jsSingle(t.homeView)} →</button>');
            }
            for (const v of drillViews) {
              const label = drillViews.length > 1 ? esc(v.title) : "${jsDouble(t.drillDown)}";
              actions.push('<button type="button" class="m-card-btn' + (actions.length === 0 ? " primary" : "") + '" data-mcard-drill="' + esc(v.id) + '">' + label + " →</button>");
            }
            if (contractId) {
              const openLabel = contractId.startsWith("theory:") ? "${jsDouble(t.readTheory)} →" : "${jsDouble(t.readContract)} →";
              actions.push('<button type="button" class="m-card-btn contract" data-mcard-open="' + esc(contractId) + '">' + openLabel + "</button>");
            }
            actions.push('<button type="button" class="m-card-btn" data-mcard-inspect="' + esc(n.id) + '">${jsSingle(t.details)}</button>');
            actions.push('<button type="button" class="m-card-btn" data-mcard-locate="' + esc(n.id) + '">${jsSingle(t.showOnMap)}</button>');
            return '<article class="m-node-card' + (n.external ? " is-external" : "") + '" data-mcard-node="' + esc(n.id) + '">' +
              '<div class="m-card-head">' +
                '<div class="m-card-title-row">' +
                  '<span class="m-card-icon" aria-hidden="true">' + iconHtml + "</span>" +
                  '<h3 class="m-card-title">' + esc(n.title) + "</h3>" +
                "</div>" +
                (badgesHtml ? '<div class="m-card-badges">' + badgesHtml + "</div>" : "") +
              "</div>" +
              '<div class="m-card-sub">' +
                "<span>" + esc(kindMeta) + "</span>" +
                "<span>" + esc(connText) + "</span>" +
              "</div>" +
              (n.description ? '<p class="m-card-desc">' + esc(n.description) + "</p>" : "") +
              '<div class="m-card-actions">' + actions.join("") + "</div>" +
            "</article>";
          }).join("");
          return '<section class="m-card-group">' +
            '<div class="m-card-group-head"><span>' + esc(g.title) + "</span><span>" + g.items.length + "</span></div>" +
            cardsHtml +
          "</section>";
        }).join("");

    mobileCardList.innerHTML = filterHtml + groupsHtml;
  }

  function syncMobileViewMode() {
    const cur = state.current;
    const spatial = Boolean(cur && isSpatialDiagram(cur));
    const hasSceneNodes = Boolean(spatial && cur.scene && Array.isArray(cur.scene.nodes));
    if (mobileCardsCount) {
      mobileCardsCount.textContent = hasSceneNodes ? String(cur.scene.nodes.length) : "0";
    }
    if (mobileModeToggle) {
      mobileModeToggle.classList.toggle("hidden", !hasSceneNodes);
      for (const btn of mobileModeToggle.querySelectorAll("[data-mobile-mode]")) {
        const active = btn.dataset.mobileMode === state.mobileViewMode;
        btn.classList.toggle("active", active);
        btn.setAttribute("aria-pressed", active ? "true" : "false");
      }
    }
    const showCards = Boolean(hasSceneNodes && state.mobileViewMode === "cards" && isMobileViewport());
    app.classList.toggle("mobile-cards-open", showCards);
    if (mobileCardList) mobileCardList.classList.toggle("hidden", !showCards);
    if (spatial) {
      spatialCanvas.classList.toggle("hidden", showCards);
      hudZoomPill.classList.toggle("hidden", showCards);
      if (showCards) {
        rescueToast.classList.remove("visible");
        renderMobileCardList();
      }
    }
  }

  function renderViewsTree(query) {
    const q = (query || "").trim().toLowerCase();
    const ic = icons();
    const matchDiagram = (d) => {
      if (!q) return { matched: true, node: null };
      if ((d.title || "").toLowerCase().includes(q) || d.id.toLowerCase().includes(q) || (d.description || "").toLowerCase().includes(q)) {
        return { matched: true, node: null };
      }
      for (const nId of d.nodes || []) {
        const lbl = (d.nodeLabels && d.nodeLabels[nId]) || "";
        if (nId.toLowerCase().includes(q) || lbl.toLowerCase().includes(q)) {
          return { matched: true, node: nId };
        }
      }
      return { matched: false, node: null };
    };

    const parts = [];
    let count = 0;
    firstMatch = null;

    for (const sec of site.sections || []) {
      const secDiagrams = (site.diagrams || []).filter((d) => d.section === sec.id);
      const roots = secDiagrams.filter((d) => !d.parent || !byId.has(d.parent) || byId.get(d.parent).section !== sec.id);
      const secRows = [];

      const visit = (d, depth) => {
        const kids = (childrenOf.get(d.id) || []).filter((k) => k.section === sec.id);
        const selfHit = matchDiagram(d);
        const childRows = [];
        for (const k of kids) visitInto(k, depth + 1, childRows);
        if (!selfHit.matched && childRows.length === 0) return;
        if (selfHit.matched) {
          count++;
          if (!firstMatch) firstMatch = { kind: "diagram", id: d.id, node: selfHit.node };
        }
        const isFolded = !q && foldedViews.has(d.id);
        const isActive = state.current && state.current.id === d.id;
        const iconHtml = d.c4Level ? ic.c4Level(d.c4Level) : ic.kind(d.kind);
        const foldHtml = kids.length > 0
          ? '<button type="button" class="tree-fold' + (isFolded ? " folded" : "") + '" data-fold="' + esc(d.id) + '" aria-label="${jsSingle(t.expandCollapse)}">' + ic.chevronDown + "</button>"
          : '<span class="tree-fold-spacer"></span>';
        secRows.push(
          '<div class="tree-row" style="padding-left:' + (8 + depth * 14) + 'px">' +
            foldHtml +
            '<button type="button" class="tree-item' + (isActive ? " active" : "") + '" data-nav="' + esc(d.id) + '"' + (kids.length > 0 ? ' data-has-kids="1"' : "") + ">" +
              '<span class="tree-icon kind-' + esc(d.kind) + '" aria-hidden="true">' + iconHtml + "</span>" +
              '<span class="tree-title">' + esc(d.title) + "</span>" +
              (patchEntry(d) ? '<span class="tree-patch-dot" title="${jsSingle(t.patchTreeTitle)}" aria-label="${jsSingle(t.patchTreeTitle)}"></span>' : "") +
            "</button>" +
          "</div>"
        );
        if (!isFolded) {
          for (const row of childRows) secRows.push(row);
        }
      };

      const visitInto = (d, depth, target) => {
        const savedLen = secRows.length;
        visit(d, depth);
        if (secRows.length > savedLen) {
          const added = secRows.splice(savedLen);
          for (const r of added) target.push(r);
        }
      };

      for (const r of roots) visit(r, 0);
      if (secRows.length > 0) {
        parts.push('<div class="sec-head">' + esc(sec.name) + "</div>" + secRows.join(""));
      }
    }

    searchWrap.classList.toggle("has-query", Boolean(q));
    searchMeta.classList.toggle("visible", Boolean(q) && count > 0);
    if (q) searchCount.textContent = ${t.matchCount("count")};

    if (parts.length === 0) {
      treeEl.innerHTML =
        '<div class="tree-empty">' +
          "<div>${jsDouble(t.noViewMatchPrefix)}" + esc(query.trim()) + "${jsDouble(t.noViewMatchSuffix)}</div>" +
          '<button type="button" class="clear-search-btn" data-clear-search="1">${jsSingle(t.clearSearch)}</button>' +
        "</div>";
    } else {
      treeEl.innerHTML = parts.join("");
      const activeItem = treeEl.querySelector(".tree-item.active");
      if (activeItem) activeItem.scrollIntoView({ block: "nearest" });
    }
  }

  function renderModelTree(query) {
    const q = (query || "").trim().toLowerCase();
    const ic = icons();
    if (!wb) {
      modelTreeEl.innerHTML = '<div class="tree-empty"><div>${jsSingle(t.noModelIndex)}</div></div>';
      return;
    }
    const parts = [];
    let count = 0;
    firstMatch = null;

    const elements = wb.elements || {};
    const allEls = Object.values(elements);
    const roots = allEls.filter((e) => !e.parent || !elements[e.parent]);
    const elRows = [];

    const matchEl = (el) => {
      if (!q) return true;
      return el.title.toLowerCase().includes(q) ||
        el.fqn.toLowerCase().includes(q) ||
        el.kindLabel.toLowerCase().includes(q) ||
        (el.technology || "").toLowerCase().includes(q) ||
        (el.description || "").toLowerCase().includes(q) ||
        (el.tags || []).some((t) => t.toLowerCase().includes(q));
    };

    const visitEl = (el, depth, out) => {
      const kids = (el.children || []).map((c) => elements[c]).filter(Boolean);
      const childOut = [];
      for (const k of kids) visitEl(k, depth + 1, childOut);
      const selfHit = matchEl(el);
      if (!selfHit && childOut.length === 0) return;
      if (selfHit) {
        count++;
        if (!firstMatch) firstMatch = { kind: "element", fqn: el.fqn };
      }
      const isFolded = !q && foldedModel.has(el.fqn);
      const isSelected = state.selected && state.selected.kind === "node" && state.selected.id === el.fqn;
      const foldHtml = kids.length > 0
        ? '<button type="button" class="tree-fold' + (isFolded ? " folded" : "") + '" data-model-fold="' + esc(el.fqn) + '" aria-label="${jsSingle(t.expandCollapse)}">' + ic.chevronDown + "</button>"
        : '<span class="tree-fold-spacer"></span>';
      const badge = el.contractModule ? '<span class="tree-badge">${jsSingle(t.badgeContract)}</span>' : "";
      out.push(
        '<div class="tree-row" style="padding-left:' + (8 + depth * 14) + 'px">' +
          foldHtml +
          '<button type="button" class="tree-item' + (isSelected ? " active" : "") + '" data-model-fqn="' + esc(el.fqn) + '">' +
            '<span class="tree-icon" aria-hidden="true">' + ic.kind(el.kind) + "</span>" +
            '<span class="tree-title">' + esc(el.title) + "</span>" +
            badge +
          "</button>" +
        "</div>"
      );
      if (!isFolded) {
        for (const r of childOut) out.push(r);
      }
    };

    for (const r of roots) visitEl(r, 0, elRows);
    if (elRows.length > 0) {
      parts.push('<div class="sec-head">${jsSingle(t.secElements)}</div>' + elRows.join(""));
    }

    const allContracts = Object.values(wb.contracts || {}).filter((c) =>
      !q || c.title.toLowerCase().includes(q) || c.module.toLowerCase().includes(q) || (c.summary || "").toLowerCase().includes(q)
    );
    const contracts = allContracts.filter((c) => c.kind !== "theory");
    const theories = allContracts.filter((c) => c.kind === "theory");
    if (contracts.length > 0) {
      const rows = contracts.map((c) => {
        count++;
        const dest = "contract:" + c.module;
        if (!firstMatch && byId.has(dest)) firstMatch = { kind: "diagram", id: dest, node: null };
        const isAct = state.current && state.current.id === dest;
        return '<div class="tree-row" style="padding-left:8px">' +
          '<span class="tree-fold-spacer"></span>' +
          '<button type="button" class="tree-item' + (isAct ? " active" : "") + '" data-model-open="' + esc(dest) + '">' +
            '<span class="tree-icon kind-contract" aria-hidden="true">' + ic.kind("contract") + "</span>" +
            '<span class="tree-title">' + esc(c.title) + "</span>" +
          "</button>" +
        "</div>";
      });
      parts.push('<div class="sec-head">${jsSingle(t.secContracts)}</div>' + rows.join(""));
    }
    if (theories.length > 0) {
      const rows = theories.map((t) => {
        count++;
        const dest = "theory:" + t.module;
        if (!firstMatch && byId.has(dest)) firstMatch = { kind: "diagram", id: dest, node: null };
        const isAct = state.current && state.current.id === dest;
        return '<div class="tree-row" style="padding-left:8px">' +
          '<span class="tree-fold-spacer"></span>' +
          '<button type="button" class="tree-item' + (isAct ? " active" : "") + '" data-model-open="' + esc(dest) + '">' +
            '<span class="tree-icon kind-theory" aria-hidden="true">' + ic.kind("theory") + "</span>" +
            '<span class="tree-title">' + esc(t.title) + "</span>" +
          "</button>" +
        "</div>";
      });
      parts.push('<div class="sec-head">${jsSingle(t.secTheories)}</div>' + rows.join(""));
    }

    const wirings = Object.values(wb.wirings || {}).filter((w) =>
      !q || w.title.toLowerCase().includes(q) || w.module.toLowerCase().includes(q) || (w.concern || []).join(" ").toLowerCase().includes(q)
    );
    if (wirings.length > 0) {
      const rows = wirings.map((w) => {
        count++;
        const dest = "wiring:" + w.module;
        if (!firstMatch && byId.has(dest)) firstMatch = { kind: "diagram", id: dest, node: null };
        const isAct = state.current && state.current.id === dest;
        return '<div class="tree-row" style="padding-left:8px">' +
          '<span class="tree-fold-spacer"></span>' +
          '<button type="button" class="tree-item' + (isAct ? " active" : "") + '" data-model-open="' + esc(dest) + '">' +
            '<span class="tree-icon" aria-hidden="true">' + ic.kind("wiring") + "</span>" +
            '<span class="tree-title">' + esc(w.title) + "</span>" +
          "</button>" +
        "</div>";
      });
      parts.push('<div class="sec-head">${jsSingle(t.secFlows)}</div>' + rows.join(""));
    }

    searchWrap.classList.toggle("has-query", Boolean(q));
    searchMeta.classList.toggle("visible", Boolean(q) && count > 0);
    if (q) searchCount.textContent = ${t.matchCount("count")};

    if (parts.length === 0) {
      modelTreeEl.innerHTML =
        '<div class="tree-empty">' +
          "<div>${jsDouble(t.noModelMatchPrefix)}" + esc(query.trim()) + "${jsDouble(t.noModelMatchSuffix)}</div>" +
          '<button type="button" class="clear-search-btn" data-clear-search="1">${jsSingle(t.clearSearch)}</button>' +
        "</div>";
    } else {
      modelTreeEl.innerHTML = parts.join("");
    }
  }

  function renderExplorer() {
    if (state.sideTab === "model") {
      tabViews.classList.remove("active");
      tabViews.setAttribute("aria-selected", "false");
      tabModel.classList.add("active");
      tabModel.setAttribute("aria-selected", "true");
      treeEl.classList.add("hidden");
      modelTreeEl.classList.remove("hidden");
      renderModelTree(searchInput.value);
    } else {
      tabViews.classList.add("active");
      tabViews.setAttribute("aria-selected", "true");
      tabModel.classList.remove("active");
      tabModel.setAttribute("aria-selected", "false");
      modelTreeEl.classList.add("hidden");
      treeEl.classList.remove("hidden");
      renderViewsTree(searchInput.value);
    }
  }

  function revealViewAncestors(diagram) {
    const seen = new Set();
    for (let at = diagram.parent ? byId.get(diagram.parent) : null; at && !seen.has(at.id); at = at.parent ? byId.get(at.parent) : null) {
      seen.add(at.id);
      foldedViews.delete(at.id);
    }
  }

  function closeInspector() {
    clearSelection();
  }

  const ctx = {
    site,
    byId,
    wb,
    state,
    go,
    selectNode,
    selectEdge,
    clearSelection,
    closeInspector: () => closeInspector(),
    startFlow,
    stepFlow,
    stopFlow,
    locateElement,
    openDiagnostics: (tab) => setDiagOpen(true, tab || "diag"),
  };

  const canvas = createCanvasController(ctx);
  const inspector = createInspectorController(ctx);
  const deepViews = createDeepViewsController(ctx);

  function selectNode(nodeId, openInspector = true, panTo = false) {
    if (!state.current || !isSpatialDiagram(state.current)) return;
    state.selected = { kind: "node", id: nodeId };
    app.classList.toggle("inspector-open", Boolean(openInspector));
    positionFlowPlayer();
    canvas.syncHighlights();
    if (openInspector) inspector.render();
    else {
      inspectorEl.classList.remove("is-expanded");
      inspector.close();
    }
    if (panTo) {
      canvas.focusNode(nodeId);
    } else if (openInspector && isMobileViewport() && state.mobileViewMode !== "cards") {
      requestAnimationFrame(() => canvas.ensureNodeInSafeViewport(nodeId));
    }
    if (state.sideTab === "model") renderModelTree(searchInput.value);
  }

  function selectEdge(edgeIndex, openInspector = true) {
    if (!state.current || !isSpatialDiagram(state.current)) return;
    state.selected = { kind: "edge", index: edgeIndex };
    app.classList.toggle("inspector-open", Boolean(openInspector));
    positionFlowPlayer();
    canvas.syncHighlights();
    if (openInspector) inspector.render();
    else {
      inspectorEl.classList.remove("is-expanded");
      inspector.close();
    }
  }

  function clearSelection() {
    state.selected = null;
    app.classList.remove("inspector-open");
    inspectorEl.classList.remove("is-expanded");
    inspector.close();
    positionFlowPlayer();
    if (isSpatialDiagram(state.current)) canvas.syncHighlights();
    if (state.sideTab === "model") renderModelTree(searchInput.value);
  }

  function scoreViewForWiring(diagram, w) {
    if (!diagram || !isSpatialDiagram(diagram) || diagram.kind === "layers" || !diagram.scene) {
      return { distinctNodes: 0, edges: 0 };
    }
    const nodes = diagram.scene.nodes || [];
    const resolveInView = (fqn) => {
      if (!fqn) return [];
      const direct = [];
      for (const n of nodes) {
        if (n.elementFqn === fqn || n.id === fqn) direct.push(n.id);
      }
      if (direct.length > 0) return direct;
      if (wb && wb.elements) {
        let cur = wb.elements[fqn] ? wb.elements[fqn].parent : null;
        const seen = new Set([fqn]);
        while (cur && !seen.has(cur)) {
          seen.add(cur);
          const hit = [];
          for (const n of nodes) {
            if (n.elementFqn === cur || n.id === cur) hit.push(n.id);
          }
          if (hit.length > 0) return hit;
          cur = wb.elements[cur] ? wb.elements[cur].parent : null;
        }
      }
      return [];
    };
    const distinct = new Set();
    for (const fqn of w.participatingFqns || []) {
      for (const id of resolveInView(fqn)) distinct.add(id);
    }
    let edges = 0;
    for (const e of diagram.scene.edges || []) {
      if (e.source !== e.target && distinct.has(e.source) && distinct.has(e.target)) edges++;
    }
    return { distinctNodes: distinct.size, edges };
  }

  function startFlow(wiringModule, traceKey = null, initialStepIndex = 0, maybePreferredViewId = null) {
    const w = wb && wb.wirings ? wb.wirings[wiringModule] : null;
    if (!w) return;
    let resolvedStepIndex = 0;
    let preferredViewId = null;
    if (typeof initialStepIndex === "number" && Number.isFinite(initialStepIndex)) {
      resolvedStepIndex = initialStepIndex;
      if (typeof maybePreferredViewId === "string" && maybePreferredViewId) preferredViewId = maybePreferredViewId;
    } else if (typeof initialStepIndex === "string" && initialStepIndex) {
      preferredViewId = initialStepIndex;
      if (typeof maybePreferredViewId === "number" && Number.isFinite(maybePreferredViewId)) resolvedStepIndex = maybePreferredViewId;
    }

    let resolvedTraceKey = null;
    if (traceKey === "__static__") {
      resolvedTraceKey = null;
    } else if (traceKey && w.traces && w.traces[traceKey]) {
      resolvedTraceKey = traceKey;
    } else if (traceKey === null || traceKey === undefined) {
      const keys = w.traces ? Object.keys(w.traces) : [];
      if (keys.includes("violation")) resolvedTraceKey = "violation";
      else if (keys.length > 0) resolvedTraceKey = keys.sort()[0];
    }

    const recDiag = w.recommendedViewId && byId.has(w.recommendedViewId) && byId.get(w.recommendedViewId).kind !== "layers"
      ? byId.get(w.recommendedViewId)
      : null;
    let targetView = null;
    if (preferredViewId && byId.has(preferredViewId) && byId.get(preferredViewId).kind !== "layers") {
      targetView = preferredViewId;
    } else if (state.current && isSpatialDiagram(state.current) && state.current.kind !== "layers") {
      const curScore = scoreViewForWiring(state.current, w);
      const recScore = recDiag ? scoreViewForWiring(recDiag, w) : null;
      if (curScore.distinctNodes > 0 && (!recScore || (curScore.distinctNodes >= recScore.distinctNodes && curScore.edges >= recScore.edges))) {
        targetView = state.current.id;
      } else if (recDiag) {
        targetView = recDiag.id;
      } else {
        targetView = state.current.id;
      }
    } else if (recDiag) {
      targetView = recDiag.id;
    } else if (byId.has("index")) {
      targetView = "index";
    } else {
      const firstSpatial = (site.diagrams || []).find((d) => isSpatialDiagram(d) && d.kind !== "layers");
      targetView = firstSpatial ? firstSpatial.id : null;
    }

    setFlowsMenuOpen(false);
    setFilterStripOpen(false);
    if (state.mobileViewMode === "cards") {
      state.mobileViewMode = "map";
    }
    if (targetView && (!state.current || state.current.id !== targetView)) {
      go(targetView, null, "push", false);
    }
    syncMobileViewMode();
    state.selected = null;
    app.classList.remove("inspector-open");
    inspectorEl.classList.remove("is-expanded");
    inspector.close();
    positionFlowPlayer();
    const steps = getActiveFlowSteps(w, resolvedTraceKey);
    const clampedStep = steps.length > 0 ? Math.max(0, Math.min(steps.length - 1, Math.floor(resolvedStepIndex))) : 0;
    state.flow = { wiringModule, traceKey: resolvedTraceKey, stepIndex: clampedStep };
    canvas.resetFlowCamera();
    renderFlowPlayer();
    renderFlowsMenu();
    canvas.syncHighlights();
  }

  function stepFlow(deltaOrIndex, absolute = false) {
    if (!state.flow || !wb || !wb.wirings || !wb.wirings[state.flow.wiringModule]) return;
    const w = wb.wirings[state.flow.wiringModule];
    const steps = getActiveFlowSteps(w, state.flow.traceKey);
    if (steps.length === 0) return;
    const next = absolute ? Number(deltaOrIndex) : (state.flow.stepIndex || 0) + Number(deltaOrIndex);
    state.flow.stepIndex = Math.max(0, Math.min(steps.length - 1, next));
    renderFlowPlayer();
    canvas.syncHighlights();
  }

  function stopFlow() {
    if (!state.flow) return;
    state.flow = null;
    renderFlowPlayer();
    renderFlowsMenu();
    if (isSpatialDiagram(state.current)) canvas.syncHighlights();
  }

  function locateElement(fqn) {
    if (!fqn) return;
    if (state.current && state.current.scene && Array.isArray(state.current.scene.nodes)) {
      const hit = state.current.scene.nodes.find((n) => n.id === fqn || n.elementFqn === fqn);
      if (hit) {
        selectNode(hit.id, true, true);
        if (isNarrow()) setNavOpen(false);
        return;
      }
    }
    const el = wb && wb.elements ? wb.elements[fqn] : null;
    if (el) {
      const targetView = (el.homeViewId && byId.has(el.homeViewId))
        ? el.homeViewId
        : ((el.appearances || []).find((a) => byId.has(a.viewId))?.viewId || (el.ownViews || []).find((v) => byId.has(v.id))?.id || null);
      if (targetView) {
        const appEntry = (el.appearances || []).find((a) => a.viewId === targetView);
        const nodeId = appEntry ? (appEntry.nodeId || fqn) : fqn;
        go(targetView, nodeId, "push", true);
        return;
      }
      if (el.contractModule && byId.has("contract:" + el.contractModule)) {
        go("contract:" + el.contractModule, null, "push", false);
        return;
      }
    }
    for (const d of site.diagrams || []) {
      if (isSpatialDiagram(d) && (d.nodes || []).includes(fqn)) {
        go(d.id, fqn, "push", true);
        return;
      }
    }
  }

  function show(diagram, focusNodeId, inspectOnArrive) {
    state.current = diagram;
    state.flow = null;
    setViewMetaOpen(false);
    setFlowsMenuOpen(false);
    revealViewAncestors(diagram);
    routeInput.value = diagram.id;
    document.title = diagram.title + " · " + site.title;
    emptyEl.classList.add("hidden");

    const spatial = isSpatialDiagram(diagram);
    state.mobileCardFilter = "all";
    app.classList.toggle("sheet-open", !spatial);
    app.classList.remove("flow-open");
    if (spatial) {
      sheetScroll.classList.add("hidden");
      spatialCanvas.classList.remove("hidden");
      hudLensRow.classList.remove("hidden");
      hudZoomPill.classList.remove("hidden");
      state.selected = null;
      app.classList.remove("inspector-open");
      inspectorEl.classList.remove("is-expanded");
      inspector.close();
      state.lens.filterId = null;
      ctx.wb = wb;
      canvas.mountScene(diagram);
      renderFilterStrip();
      renderFlowsMenu();
      renderFlowPlayer();
      syncMobileViewMode();
      if (focusNodeId) {
        if (state.mobileViewMode === "cards" && isMobileViewport()) {
          state.mobileViewMode = "map";
          syncMobileViewMode();
        }
        if (inspectOnArrive) selectNode(focusNodeId, true, true);
        else canvas.focusNode(focusNodeId);
      }
    } else {
      spatialCanvas.classList.add("hidden");
      if (mobileCardList) mobileCardList.classList.add("hidden");
      app.classList.remove("mobile-cards-open");
      hudLensRow.classList.add("hidden");
      hudZoomPill.classList.add("hidden");
      rescueToast.classList.remove("visible");
      flowPlayer.classList.remove("open");
      state.selected = null;
      app.classList.remove("inspector-open");
      inspectorEl.classList.remove("is-expanded");
      inspector.close();
      sheetScroll.classList.remove("hidden");
      mountPatchedSheet(diagram);
      sheetScroll.scrollTop = 0;
      if (focusNodeId) {
        const hitId = diagram.hits && diagram.hits.nodes && diagram.hits.nodes[focusNodeId];
        const sel = hitId ? "#" + CSS.escape(hitId) : '[data-node="' + CSS.escape(focusNodeId) + '"]';
        deepViews.focusSelector(sel);
      }
    }

    renderCrumbs();
    renderExplorer();
    updateNavButtons();
    syncPatchBar();
  }

  patchModes.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-patch-mode]");
    if (!btn || btn.dataset.patchMode === patchMode) return;
    patchMode = btn.dataset.patchMode;
    if (state.current && !isSpatialDiagram(state.current) && patchEntry(state.current)) {
      mountPatchedSheet(state.current, true);
    }
    syncPatchBar();
  });

  function go(id, focusNodeId = null, mode = "push", inspectOnArrive = false) {
    const requested = id;
    const diagram = byId.get(id) ?? byId.get("index") ?? (site.diagrams || [])[0];
    if (!diagram) {
      emptyEl.classList.remove("hidden");
      return;
    }
    if (requested && !byId.has(requested)) {
      showRouteNotice("${jsDouble(t.viewNotFoundA)}" + requested + "${jsDouble(t.viewNotFoundB)}" + diagram.title + "${jsDouble(t.viewNotFoundC)}");
    }
    if (mode === "push" && state.current && state.current.section !== diagram.section) {
      if (crossOrigin && crossOrigin.id === diagram.id) {
        crossOrigin = null;
      } else {
        crossOrigin = { id: state.current.id, title: state.current.title, node: null };
      }
    } else if (crossOrigin && crossOrigin.id === diagram.id) {
      crossOrigin = null;
    }
    if (mode === "push") {
      if (navIndex < 0 || navStack[navIndex]?.id !== diagram.id || navStack[navIndex]?.node !== focusNodeId) {
        navStack.splice(navIndex + 1);
        navStack.push({ id: diagram.id, node: focusNodeId });
        navIndex = navStack.length - 1;
      }
    } else if (mode === "replace") {
      if (navIndex < 0) {
        navStack.push({ id: diagram.id, node: focusNodeId });
        navIndex = 0;
      } else {
        navStack[navIndex] = { id: diagram.id, node: focusNodeId };
      }
    }
    const targetHash = formatHash(diagram.id, focusNodeId);
    lastHash = targetHash;
    if (location.hash !== targetHash) {
      location.hash = targetHash;
    }
    show(diagram, focusNodeId, inspectOnArrive);
    if (isNarrow() && !app.classList.contains("nav-closed")) setNavOpen(false);
  }

  homeBtn.addEventListener("click", () => {
    crossOrigin = null;
    const home = byId.has("index") ? "index" : ((site.diagrams || [])[0]?.id ?? null);
    if (home) go(home, null, "push", false);
  });

  backBtn.addEventListener("click", () => {
    if (navIndex <= 0) return;
    navIndex--;
    const entry = navStack[navIndex];
    go(entry.id, entry.node, "history", false);
  });

  fwdBtn.addEventListener("click", () => {
    if (navIndex < 0 || navIndex >= navStack.length - 1) return;
    navIndex++;
    const entry = navStack[navIndex];
    go(entry.id, entry.node, "history", false);
  });

  navToggle.addEventListener("click", () => setNavOpen(app.classList.contains("nav-closed")));
  if (sidebarClose) sidebarClose.addEventListener("click", () => setNavOpen(false));
  navBackdrop.addEventListener("click", () => setNavOpen(false));
  if (popoverBackdrop) {
    popoverBackdrop.addEventListener("click", () => {
      setFlowsMenuOpen(false);
      setFilterStripOpen(false);
      setViewMetaOpen(false);
    });
  }
  if (mobileUpBtn) {
    mobileUpBtn.addEventListener("click", () => {
      const mode = mobileUpBtn.dataset.upMode;
      const target = mobileUpBtn.dataset.upTarget;
      if (!target || !byId.has(target)) return;
      if (mode === "origin" && crossOrigin && byId.has(crossOrigin.id)) {
        const dest = crossOrigin;
        go(dest.id, dest.node, "push", false);
        return;
      }
      crossOrigin = null;
      go(target, null, "push", false);
    });
  }
  if (mobileModeToggle) {
    mobileModeToggle.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-mobile-mode]");
      if (!btn) return;
      const next = btn.dataset.mobileMode === "cards" ? "cards" : "map";
      if (state.mobileViewMode === next) return;
      state.mobileViewMode = next;
      syncMobileViewMode();
      if (next === "map" && isSpatialDiagram(state.current)) {
        requestAnimationFrame(() => canvas.onResize());
      }
    });
  }
  if (mobileCardList) {
    mobileCardList.addEventListener("click", (e) => {
      const filterEl = e.target.closest("[data-mcard-filter]");
      if (filterEl) {
        state.mobileCardFilter = filterEl.dataset.mcardFilter || "all";
        renderMobileCardList();
        return;
      }
      const drillEl = e.target.closest("[data-mcard-drill]");
      if (drillEl) {
        const dest = drillEl.dataset.mcardDrill;
        if (dest && byId.has(dest)) go(dest, drillEl.dataset.mcardDrillNode || null, "push", Boolean(drillEl.dataset.mcardDrillNode));
        return;
      }
      const openEl = e.target.closest("[data-mcard-open]");
      if (openEl) {
        const dest = openEl.dataset.mcardOpen;
        if (dest && byId.has(dest)) go(dest, null, "push", false);
        return;
      }
      const inspEl = e.target.closest("[data-mcard-inspect]");
      if (inspEl) {
        const nid = inspEl.dataset.mcardInspect;
        if (nid) selectNode(nid, true, false);
        return;
      }
      const locEl = e.target.closest("[data-mcard-locate]");
      if (locEl) {
        const nid = locEl.dataset.mcardLocate;
        if (nid) {
          state.mobileViewMode = "map";
          syncMobileViewMode();
          requestAnimationFrame(() => selectNode(nid, false, true));
        }
      }
    });
  }

  crumbs.addEventListener("click", (e) => {
    const metaBtn = e.target.closest("#viewMetaBtn");
    if (metaBtn) {
      e.stopPropagation();
      setViewMetaOpen(!viewMetaPopover.classList.contains("open"));
      return;
    }
    const originBtn = e.target.closest("[data-origin]");
    if (originBtn && crossOrigin && byId.has(crossOrigin.id)) {
      const dest = crossOrigin;
      go(dest.id, dest.node, "push", false);
      return;
    }
    const crumbBtn = e.target.closest("[data-crumb]");
    if (crumbBtn) {
      crossOrigin = null;
      go(crumbBtn.dataset.crumb, null, "push", false);
    }
  });

  viewMetaPopover.addEventListener("click", (e) => {
    if (e.target.closest("[data-sheet-close]")) {
      setViewMetaOpen(false);
      return;
    }
    const jump = e.target.closest("[data-meta-open]");
    if (jump && byId.has(jump.dataset.metaOpen)) {
      crossOrigin = null;
      setViewMetaOpen(false);
      go(jump.dataset.metaOpen, null, "push", false);
    }
  });

  flowsBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setFlowsMenuOpen(!flowsMenu.classList.contains("open"));
  });

  flowsMenu.addEventListener("click", (e) => {
    if (e.target.closest("[data-sheet-close]")) {
      setFlowsMenuOpen(false);
      return;
    }
    const stopBtn = e.target.closest("[data-flow-stop]");
    if (stopBtn) {
      setFlowsMenuOpen(false);
      stopFlow();
      return;
    }
    const pickBtn = e.target.closest("[data-flow-pick]");
    if (pickBtn) {
      startFlow(pickBtn.dataset.flowPick, null, 0);
    }
  });

  filterBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setFilterStripOpen(!filterStrip.classList.contains("open"));
  });

  filterStrip.addEventListener("click", (e) => {
    e.stopPropagation();
    if (e.target.closest("[data-sheet-close]")) {
      setFilterStripOpen(false);
      return;
    }
    const edgeModeChip = e.target.closest("[data-lens-edge-mode]");
    if (edgeModeChip) {
      const m = edgeModeChip.dataset.lensEdgeMode;
      if (m === "hover" || m === "auto" || m === "all") {
        state.lens.edgeLabels = m;
        updateEdgeLabelButton();
        renderFilterStrip();
        canvas.syncHighlights();
      }
      return;
    }
    if (e.target.closest("[data-lens-verify]")) {
      state.lens.verification = !state.lens.verification;
      if (!state.lens.verification && !state.lens.filterId) state.lens.focusOnly = false;
      renderFilterStrip();
      canvas.syncHighlights();
      return;
    }
    const fBtn = e.target.closest("[data-lens-filter]");
    if (fBtn) {
      const fid = fBtn.dataset.lensFilter;
      state.lens.filterId = state.lens.filterId === fid ? null : fid;
      if (!state.lens.verification && !state.lens.filterId) state.lens.focusOnly = false;
      renderFilterStrip();
      canvas.syncHighlights();
      return;
    }
    const focusBtn = e.target.closest("[data-lens-focus]");
    if (focusBtn && !focusBtn.disabled) {
      state.lens.focusOnly = !state.lens.focusOnly;
      renderFilterStrip();
      canvas.syncHighlights();
      return;
    }
    if (e.target.closest("[data-lens-clear]")) {
      state.lens.verification = false;
      state.lens.filterId = null;
      state.lens.focusOnly = false;
      renderFilterStrip();
      canvas.syncHighlights();
    }
  });

  edgeLabelModeBtn.addEventListener("click", () => {
    const order = ["auto", "all", "hover"];
    const next = order[(order.indexOf(state.lens.edgeLabels) + 1) % order.length];
    state.lens.edgeLabels = next;
    updateEdgeLabelButton();
    canvas.syncHighlights();
  });

  flowTraceSelect.addEventListener("change", () => {
    if (!state.flow) return;
    const val = flowTraceSelect.value;
    state.flow.traceKey = val === "__static__" ? null : val;
    state.flow.stepIndex = 0;
    canvas.resetFlowCamera();
    renderFlowPlayer();
    canvas.syncHighlights();
  });

  flowStepSelect.addEventListener("change", () => {
    stepFlow(Number(flowStepSelect.value), true);
  });

  flowOpenSheet.addEventListener("click", () => {
    if (!state.flow) return;
    const mod = state.flow.wiringModule;
    const tk = state.flow.traceKey;
    const w = wb && wb.wirings ? wb.wirings[mod] : null;
    const steps = getActiveFlowSteps(w, tk);
    const idx = steps.length > 0 ? Math.max(0, Math.min(steps.length - 1, state.flow.stepIndex || 0)) : 0;
    const active = steps[idx] || null;
    const traceId = tk ? "trace:" + mod + ":" + tk : null;
    if (traceId && byId.has(traceId)) {
      const currentStepNumber = active && active.kind === "trace" && active.row && active.row.stepNumber != null
        ? active.row.stepNumber
        : idx + 1;
      go(traceId, "step:" + String(currentStepNumber), "push", false);
      return;
    }
    const dest = "wiring:" + mod;
    const focusStatic = active && active.kind === "static" && active.step && active.step.id
      ? "step:" + active.step.id
      : null;
    if (byId.has(dest)) go(dest, focusStatic, "push", false);
  });

  flowClose.addEventListener("click", stopFlow);
  flowRestart.addEventListener("click", () => stepFlow(0, true));
  flowPrev.addEventListener("click", () => stepFlow(-1, false));
  flowNext.addEventListener("click", () => stepFlow(1, false));

  cmdSearchBtn.addEventListener("click", () => {
    setNavOpen(true);
    searchInput.focus();
    searchInput.select();
  });

  explainStatusBtn.addEventListener("click", () => {
    const isSame = diagDrawer.classList.contains("open") && activeDiagTab === "explain";
    setDiagOpen(!isSame, "explain");
  });

  statusEl.addEventListener("click", () => {
    const isSame = diagDrawer.classList.contains("open") && activeDiagTab === "diag";
    setDiagOpen(!isSame, "diag");
  });

  diagClose.addEventListener("click", () => setDiagOpen(false));
  drawerBackdrop.addEventListener("click", () => setDiagOpen(false));

  diagTabs.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-diag-tab]");
    if (!tab) return;
    activeDiagTab = tab.dataset.diagTab;
    renderDiagDrawer();
  });

  diagSummary.addEventListener("click", (e) => {
    const fBtn = e.target.closest("[data-explain-filter]");
    if (!fBtn) return;
    explainFilter = fBtn.dataset.explainFilter || "all";
    renderDiagDrawer();
  });

  diagList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-diag-open]");
    if (!btn) return;
    const id = btn.dataset.diagOpen;
    if (!id || !byId.has(id)) return;
    setDiagOpen(false);
    const node = btn.dataset.diagNode || null;
    go(id, node, "push", Boolean(node));
  });

  helpBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setHelpOpen(!helpPopover.classList.contains("open"));
  });

  document.addEventListener("click", (e) => {
    if (helpPopover.classList.contains("open") && !helpPopover.contains(e.target) && !helpBtn.contains(e.target)) {
      setHelpOpen(false);
    }
    if (viewMetaPopover.classList.contains("open") && !viewMetaPopover.contains(e.target) && !crumbs.contains(e.target)) {
      setViewMetaOpen(false);
    }
    if (flowsMenu.classList.contains("open") && !flowsMenu.contains(e.target) && !flowsBtn.contains(e.target)) {
      setFlowsMenuOpen(false);
    }
    if (filterStrip.classList.contains("open") && !filterStrip.contains(e.target) && !filterBtn.contains(e.target)) {
      setFilterStripOpen(false);
    }
  });

  zoomInBtn.addEventListener("click", () => canvas.zoomCenter(1.25));
  zoomOutBtn.addEventListener("click", () => canvas.zoomCenter(0.8));
  zoomResetBtn.addEventListener("click", () => canvas.resetZoom());
  fitBtn.addEventListener("click", () => canvas.fitScene(true));
  downloadBtn.addEventListener("click", () => {
    if (!state.current || !state.current.scene) return;
    const activePatchMode = patchState && patchState.kind === "ok" && patchEntry(state.current) ? patchMode : null;
    const svg = exportSceneSvg(state.current, activePatchMode);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
    a.download = state.current.id.replace(/[:/]/g, "-") + ".svg";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  routeNoticeClose.addEventListener("click", hideRouteNotice);

  tabViews.addEventListener("click", () => {
    state.sideTab = "views";
    renderExplorer();
  });

  tabModel.addEventListener("click", () => {
    state.sideTab = "model";
    renderExplorer();
  });

  searchInput.addEventListener("input", () => renderExplorer());
  searchClear.addEventListener("click", () => {
    searchInput.value = "";
    renderExplorer();
    searchInput.focus();
  });

  treeEl.addEventListener("click", (e) => {
    if (e.target.closest("[data-clear-search]")) {
      searchInput.value = "";
      renderExplorer();
      searchInput.focus();
      return;
    }
    const foldBtn = e.target.closest("[data-fold]");
    if (foldBtn) {
      e.stopPropagation();
      const id = foldBtn.dataset.fold;
      if (foldedViews.has(id)) foldedViews.delete(id);
      else foldedViews.add(id);
      renderViewsTree(searchInput.value);
      return;
    }
    const item = e.target.closest("[data-nav]");
    if (item) {
      crossOrigin = null;
      setNavOpen(false);
      go(item.dataset.nav, null, "push", false);
    }
  });

  modelTreeEl.addEventListener("click", (e) => {
    if (e.target.closest("[data-clear-search]")) {
      searchInput.value = "";
      renderExplorer();
      searchInput.focus();
      return;
    }
    const foldBtn = e.target.closest("[data-model-fold]");
    if (foldBtn) {
      e.stopPropagation();
      const id = foldBtn.dataset.modelFold;
      if (foldedModel.has(id)) foldedModel.delete(id);
      else foldedModel.add(id);
      renderModelTree(searchInput.value);
      return;
    }
    const fqnBtn = e.target.closest("[data-model-fqn]");
    if (fqnBtn) {
      crossOrigin = null;
      setNavOpen(false);
      locateElement(fqnBtn.dataset.modelFqn);
      return;
    }
    const openBtn = e.target.closest("[data-model-open]");
    if (openBtn && byId.has(openBtn.dataset.modelOpen)) {
      crossOrigin = null;
      setNavOpen(false);
      go(openBtn.dataset.modelOpen, null, "push", false);
    }
  });

  window.addEventListener("hashchange", () => {
    if (location.hash === lastHash) return;
    const { id, node } = parseRouteHash(location.hash);
    if (!id) return;
    if (!byId.has(id)) {
      go(id, null, "replace", false);
      return;
    }
    go(id, node, "push", false);
  });

  routeInput.addEventListener("change", () => {
    const restored = routeInput.value;
    if (restored && byId.has(restored) && (!state.current || state.current.id !== restored)) {
      go(restored, null, "replace", false);
    }
  });

  navInput.addEventListener("change", () => {
    setNavOpen(navInput.value !== "closed");
  });

  inspectInput.addEventListener("change", () => {
    const val = inspectInput.value;
    if (!val) {
      clearSelection();
    } else if (val.startsWith("node:")) {
      selectNode(val.slice(5), true, false);
    } else if (val.startsWith("edge:")) {
      const idx = Number(val.slice(5));
      if (!Number.isNaN(idx)) selectEdge(idx, true);
    }
  });

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object" || data.type !== "ryugi-preview:scroll-to") return;
    const selector = typeof data.selector === "string" ? data.selector : "";
    if (!selector) return;
    if (inspectorEl.classList.contains("open") && inspector.focusSelector(selector)) return;
    if (state.current) {
      if (isSpatialDiagram(state.current)) {
        try {
          if (stageEl.querySelector(selector)) {
            canvas.focusSelector(selector);
            return;
          }
        } catch {}
      } else if (deepViews.focusSelector(selector)) {
        return;
      }
    }
    const candidates = selectorIndex.get(selector);
    if (candidates && candidates.length === 1 && byId.has(candidates[0])) {
      go(candidates[0], null, "push", false);
      requestAnimationFrame(() => {
        if (isSpatialDiagram(state.current)) canvas.focusSelector(selector);
        else deepViews.focusSelector(selector);
      });
    }
  });

  window.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
      e.preventDefault();
      setNavOpen(true);
      searchInput.focus();
      searchInput.select();
      return;
    }
    const targetTag = e.target && e.target.tagName ? e.target.tagName.toUpperCase() : "";
    if (targetTag === "INPUT" || targetTag === "TEXTAREA" || targetTag === "SELECT" || (e.target && e.target.isContentEditable)) {
      if (e.key === "Escape" && e.target === searchInput) {
        searchInput.value = "";
        renderExplorer();
        searchInput.blur();
      } else if (e.key === "Enter" && e.target === searchInput && firstMatch) {
        e.preventDefault();
        setNavOpen(false);
        if (firstMatch.kind === "element") locateElement(firstMatch.fqn);
        else go(firstMatch.id, firstMatch.node, "push", false);
      }
      return;
    }

    if (!isSpatialDiagram(state.current) && deepViews.onKeydown(e)) {
      return;
    }

    if (e.key === "/") {
      e.preventDefault();
      setNavOpen(true);
      searchInput.focus();
      searchInput.select();
    } else if (e.key === "?") {
      e.preventDefault();
      setHelpOpen(!helpPopover.classList.contains("open"));
    } else if (e.key === "b" || e.key === "B") {
      setNavOpen(app.classList.contains("nav-closed"));
    } else if ((e.key === "f" || e.key === "F") && isSpatialDiagram(state.current)) {
      e.preventDefault();
      canvas.fitScene(true);
    } else if ((e.key === "=" || e.key === "+") && isSpatialDiagram(state.current)) {
      canvas.zoomCenter(1.25);
    } else if (e.key === "-" && isSpatialDiagram(state.current)) {
      canvas.zoomCenter(0.8);
    } else if (e.key === "0" && isSpatialDiagram(state.current)) {
      canvas.resetZoom();
    } else if ((e.key === "j" || e.key === "J") && state.flow && isSpatialDiagram(state.current)) {
      e.preventDefault();
      stepFlow(1, false);
    } else if ((e.key === "k" || e.key === "K") && state.flow && isSpatialDiagram(state.current)) {
      e.preventDefault();
      stepFlow(-1, false);
    } else if (e.altKey && e.key === "ArrowLeft") {
      e.preventDefault();
      backBtn.click();
    } else if (e.altKey && e.key === "ArrowRight") {
      e.preventDefault();
      fwdBtn.click();
    } else if (e.key === "Escape") {
      if (diagDrawer.classList.contains("open")) {
        setDiagOpen(false);
      } else if (helpPopover.classList.contains("open")) {
        setHelpOpen(false);
      } else if (viewMetaPopover.classList.contains("open")) {
        setViewMetaOpen(false);
      } else if (filterStrip.classList.contains("open")) {
        setFilterStripOpen(false);
      } else if (flowsMenu.classList.contains("open")) {
        setFlowsMenuOpen(false);
      } else if (state.selected) {
        clearSelection();
      } else if (state.flow) {
        stopFlow();
      }
    }
  });

  window.addEventListener("resize", () => {
    positionFlowPlayer();
    positionViewMetaPopover();
    positionFilterStrip();
    syncPopoverBackdrop();
    updateEdgeLabelButton();
    syncMobileViewMode();
    if (isSpatialDiagram(state.current) && !(state.mobileViewMode === "cards" && isMobileViewport())) {
      canvas.onResize();
    }
  });

  updateStatusBadges();
  updateEdgeLabelButton();
  renderFlowsMenu();

  const initialHash = parseRouteHash(location.hash);
  if (initialHash.id && !byId.has(initialHash.id)) {
    const fallback = (routeInput.value && byId.has(routeInput.value))
      ? routeInput.value
      : (byId.has("index") ? "index" : ((site.diagrams || [])[0]?.id ?? null));
    if (fallback) {
      showRouteNotice("${jsDouble(t.viewNotFoundA)}" + initialHash.id + "${jsDouble(t.viewNotFoundB)}" + byId.get(fallback).title + "${jsDouble(t.viewNotFoundC)}");
      go(fallback, null, "replace", false);
    } else {
      emptyEl.classList.remove("hidden");
    }
  } else {
    const initialId = (initialHash.id && byId.has(initialHash.id))
      ? initialHash.id
      : (routeInput.value && byId.has(routeInput.value))
        ? routeInput.value
        : (byId.has("index") ? "index" : ((site.diagrams || [])[0]?.id ?? null));
    if (initialId) go(initialId, initialHash.node, "replace", false);
    else emptyEl.classList.remove("hidden");
  }
})();
`;
}

export function projectViewer(
  title: string,
  diagrams: readonly SiteDiagram[],
  state: BuildState,
  workbench: WorkbenchModel | null,
  patch: PatchState | null,
  restore: (text: string) => string,
  locale: Locale,
): ViewerBundle {
  const byId = new Map(diagrams.map((d) => [d.id, d]));
  const sectionOfDiagram = new Map(diagrams.map((d) => [d.id, sectionOf(rootOf(d, byId).kind)]));
  const sections = SECTIONS
    .filter((sec) => diagrams.some((d) => sectionOfDiagram.get(d.id) === sec))
    .map((sec) => ({ id: sec, name: sectionName(locale, sec) }));

  const serialized: SerializedDiagram[] = [];
  const entries: ViewerEntry[] = [];
  for (const d of diagrams) {
    const sec = sectionOfDiagram.get(d.id)!;
    serialized.push({
      id: d.id,
      section: sec,
      kind: d.kind,
      c4Level: d.c4Level ?? null,
      viewOfFqn: d.viewOfFqn ?? null,
      title: d.title,
      description: d.description,
      parent: d.parent,
      nodes: d.nodes,
      nodeLabels: d.nodeLabels ?? {},
      edges: d.edges,
      hits: computeHitIds(d.nodes, d.edges),
      scene: d.scene ?? null,
    });
    entries.push({
      diagram: d.id,
      route: `#/${encodeURIComponent(d.id)}`,
      section: sec,
      title: d.title,
      parent: d.parent,
    });
  }

  const diagnostics = serializeDiagnostics(locale, state.items ?? [], byId, diagrams);
  const payload: SerializedSite = {
    title,
    state: { kind: state.kind, diagnostics: state.diagnostics },
    diagnostics,
    sections,
    diagrams: serialized,
    workbench,
    patch,
  };

  const clientScript = [
    sceneSvgExporterJs(locale),
    canvasClientJs(locale),
    inspectorClientJs(locale),
    deepViewsClientJs(locale),
    coordinatorJs(locale),
  ].join("\n");

  const html = renderShellHtml(title, safeJson(payload, restore), clientScript, locale);
  return { html, entries };
}
