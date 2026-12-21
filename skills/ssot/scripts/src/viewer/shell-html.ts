import { HTML_SHEET_CSS } from "./sheet-styles";
import {
  CLIENT_ICONS_JS,
  ICON_ARROW_LEFT,
  ICON_ARROW_RIGHT,
  ICON_BACK,
  ICON_CHEVRON_DOWN,
  ICON_CLOSE,
  ICON_DOWNLOAD,
  ICON_EDGE_LABEL,
  ICON_EXPAND_SHEET,
  ICON_EXPLAIN,
  ICON_FILTER,
  ICON_FIT,
  ICON_FLOW,
  ICON_FWD,
  ICON_HELP,
  ICON_HOME,
  ICON_RECENTER,
  ICON_RESTART,
  ICON_SEARCH,
  ICON_SIDEBAR,
  ICON_ZOOM_IN,
  ICON_ZOOM_OUT,
} from "./icons";
import type { Locale } from "../locale";
import { WORKBENCH_CSS } from "./styles";

const esc = (value: string): string =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

interface ShellText {
  readonly htmlLang: string;
  readonly navAria: string;
  readonly home: string;
  readonly backTitle: string;
  readonly back: string;
  readonly fwdTitle: string;
  readonly fwd: string;
  readonly navToggleTitle: string;
  readonly navToggleAria: string;
  readonly navToggleLabel: string;
  readonly up: string;
  readonly crumbsAria: string;
  readonly statusAria: string;
  readonly searchBtnTitle: string;
  readonly searchAria: string;
  readonly explainTitle: string;
  readonly explainAria: string;
  readonly explainLabel: string;
  readonly preparing: string;
  readonly helpTitle: string;
  readonly help: string;
  readonly viewMetaAria: string;
  readonly lensRowAria: string;
  readonly modeAria: string;
  readonly modeMap: string;
  readonly modeCards: string;
  readonly flowsTitle: string;
  readonly flows: string;
  readonly flowsMenuAria: string;
  readonly filterTitle: string;
  readonly filterShort: string;
  readonly filterExtra: string;
  readonly filterAria: string;
  readonly edgeTitle: string;
  readonly edgeLabelAuto: string;
  readonly flowPlayerAria: string;
  readonly traceSelectAria: string;
  readonly staticBadge: string;
  readonly openSheetTitle: string;
  readonly openSheetAria: string;
  readonly flowCloseTitle: string;
  readonly flowClose: string;
  readonly stepSelectAria: string;
  readonly restart: string;
  readonly prevTitle: string;
  readonly prevAria: string;
  readonly prevLabel: string;
  readonly nextTitle: string;
  readonly nextAria: string;
  readonly nextLabel: string;
  readonly zoomAria: string;
  readonly zoomOutTitle: string;
  readonly zoomOut: string;
  readonly zoomResetTitle: string;
  readonly zoomResetAria: string;
  readonly zoomInTitle: string;
  readonly zoomIn: string;
  readonly fitTitle: string;
  readonly fitAria: string;
  readonly fitLabel: string;
  readonly download: string;
  readonly rescue: string;
  readonly recenter: string;
  readonly sidebarAria: string;
  readonly sidebarTabsAria: string;
  readonly tabViews: string;
  readonly tabModel: string;
  readonly sidebarClose: string;
  readonly searchPlaceholder: string;
  readonly searchClear: string;
  readonly routeNoticeClose: string;
  readonly mobileCardsAria: string;
  readonly empty: string;
  readonly inspectorAria: string;
  readonly inspectorTabsAria: string;
  readonly helpSearch: string;
  readonly helpNav: string;
  readonly helpFit: string;
  readonly helpZoom: string;
  readonly helpHistory: string;
  readonly helpStep: string;
  readonly helpEnter: string;
  readonly helpEsc: string;
  readonly diagTitle: string;
  readonly diagClose: string;
  readonly diagTabsAria: string;
  readonly diagTab: string;
  readonly explainTab: string;
  readonly patchAria: string;
  readonly patchBefore: string;
  readonly patchBoth: string;
  readonly patchAfter: string;
}

const SHELL_TEXT: { readonly [L in Locale]: ShellText } = {
  zh: {
    htmlLang: "zh-CN",
    navAria: "视图导航",
    home: "返回系统总览",
    backTitle: "后退 (Alt+←)",
    back: "后退",
    fwdTitle: "前进 (Alt+→)",
    fwd: "前进",
    navToggleTitle: "展开或收起视图与模型目录 (B)",
    navToggleAria: "视图与模型目录",
    navToggleLabel: "视图与模型",
    up: "返回上级",
    crumbsAria: "当前位置",
    statusAria: "搜索、讲解状态与诊断",
    searchBtnTitle: "搜索视图、对象、契约或流程 (/)",
    searchAria: "搜索",
    explainTitle: "查看独立讲解层新鲜度",
    explainAria: "讲解状态",
    explainLabel: "讲解",
    preparing: "准备中",
    helpTitle: "键盘快捷键 (?)",
    help: "键盘快捷键",
    viewMetaAria: "当前视图说明",
    lensRowAria: "流程与视图透镜",
    modeAria: "视图显示模式",
    modeMap: "空间图",
    modeCards: "卡片",
    flowsTitle: "在画布上逐步高亮并发流程与轨迹",
    flows: "流程",
    flowsMenuAria: "选择并发流程",
    filterTitle: "按验证覆盖、分组标签或节点种类高亮",
    filterShort: "透镜",
    filterExtra: "与图例",
    filterAria: "透镜与图例过滤",
    edgeTitle: "切换连线标签显示方式：自动 / 全部 / 仅悬停",
    edgeLabelAuto: "边标签: 自动",
    flowPlayerAria: "画布流程步进器",
    traceSelectAria: "选择轨迹或路径",
    staticBadge: "静态路径 · 待模拟",
    openSheetTitle: "在全屏泳道故事板中打开",
    openSheetAria: "打开全屏泳道故事板",
    flowCloseTitle: "关闭流程步进器 (Esc)",
    flowClose: "关闭流程步进器",
    stepSelectAria: "选择步骤",
    restart: "回到第 1 步",
    prevTitle: "上一步 (K)",
    prevAria: "上一步",
    prevLabel: "上一步",
    nextTitle: "下一步 (J)",
    nextAria: "下一步",
    nextLabel: "下一步",
    zoomAria: "画布缩放与导出",
    zoomOutTitle: "缩小 (-)",
    zoomOut: "缩小",
    zoomResetTitle: "实际大小 (0)",
    zoomResetAria: "当前缩放 100%，点击重置为 100%",
    zoomInTitle: "放大 (+)",
    zoomIn: "放大",
    fitTitle: "适应画布或聚焦当前选中节点 (F)",
    fitAria: "适应画布或聚焦当前选中节点",
    fitLabel: "适应",
    download: "导出架构图 SVG",
    rescue: "画布已移出视野",
    recenter: "重新居中",
    sidebarAria: "视图与模型浏览器",
    sidebarTabsAria: "目录切换",
    tabViews: "视图",
    tabModel: "模型",
    sidebarClose: "关闭目录",
    searchPlaceholder: "搜索视图、对象、契约或流程",
    searchClear: "清空",
    routeNoticeClose: "关闭提示",
    mobileCardsAria: "移动端架构卡片列表",
    empty: "暂无可显示的图",
    inspectorAria: "元素与连接检视器",
    inspectorTabsAria: "检视器标签页",
    helpSearch: "搜索视图、对象与契约",
    helpNav: "展开或收起视图目录",
    helpFit: "适应画布 / 聚焦选中项",
    helpZoom: "放大 / 缩小 / 100%",
    helpHistory: "后退 / 前进",
    helpStep: "步进流程或轨迹",
    helpEnter: "进入聚焦节点 / 卡片",
    helpEsc: "清除聚焦或关闭浮层",
    diagTitle: "诊断与讲解版本",
    diagClose: "关闭诊断面板",
    diagTabsAria: "诊断面板标签",
    diagTab: "诊断",
    explainTab: "讲解版本",
    patchAria: "修改前后对照",
    patchBefore: "修改前",
    patchBoth: "对照",
    patchAfter: "修改后",
  },
  en: {
    htmlLang: "en",
    navAria: "View navigation",
    home: "Back to system overview",
    backTitle: "Back (Alt+←)",
    back: "Back",
    fwdTitle: "Forward (Alt+→)",
    fwd: "Forward",
    navToggleTitle: "Show or hide the views and model index (B)",
    navToggleAria: "Views and model index",
    navToggleLabel: "Views and model",
    up: "Up one level",
    crumbsAria: "Current location",
    statusAria: "Search, explanation status and diagnostics",
    searchBtnTitle: "Search views, objects, contracts or flows (/)",
    searchAria: "Search",
    explainTitle: "Check how fresh the explanation layer is",
    explainAria: "Explanation status",
    explainLabel: "Explain",
    preparing: "Preparing",
    helpTitle: "Keyboard shortcuts (?)",
    help: "Keyboard shortcuts",
    viewMetaAria: "About the current view",
    lensRowAria: "Flows and view lenses",
    modeAria: "View display mode",
    modeMap: "Map",
    modeCards: "Cards",
    flowsTitle: "Step through concurrent flows and traces on the canvas",
    flows: "Flows",
    flowsMenuAria: "Choose a concurrent flow",
    filterTitle: "Highlight by verification coverage, group tag or node kind",
    filterShort: "Lenses",
    filterExtra: " and legend",
    filterAria: "Lens and legend filters",
    edgeTitle: "Switch edge label mode: auto / all / hover only",
    edgeLabelAuto: "Edge labels: auto",
    flowPlayerAria: "Canvas flow stepper",
    traceSelectAria: "Choose a trace or path",
    staticBadge: "Static path · not simulated",
    openSheetTitle: "Open in the full-screen swimlane storyboard",
    openSheetAria: "Open the full-screen swimlane storyboard",
    flowCloseTitle: "Close flow stepper (Esc)",
    flowClose: "Close flow stepper",
    stepSelectAria: "Choose a step",
    restart: "Back to step 1",
    prevTitle: "Previous step (K)",
    prevAria: "Previous step",
    prevLabel: "Previous",
    nextTitle: "Next step (J)",
    nextAria: "Next step",
    nextLabel: "Next",
    zoomAria: "Canvas zoom and export",
    zoomOutTitle: "Zoom out (-)",
    zoomOut: "Zoom out",
    zoomResetTitle: "Actual size (0)",
    zoomResetAria: "Zoom 100%, click to reset to 100%",
    zoomInTitle: "Zoom in (+)",
    zoomIn: "Zoom in",
    fitTitle: "Fit the canvas or focus the selected node (F)",
    fitAria: "Fit the canvas or focus the selected node",
    fitLabel: "Fit",
    download: "Export the architecture diagram as SVG",
    rescue: "The canvas is out of view",
    recenter: "Recenter",
    sidebarAria: "Views and model browser",
    sidebarTabsAria: "Index switcher",
    tabViews: "Views",
    tabModel: "Model",
    sidebarClose: "Close index",
    searchPlaceholder: "Search views, objects, contracts or flows",
    searchClear: "Clear",
    routeNoticeClose: "Dismiss notice",
    mobileCardsAria: "Architecture cards",
    empty: "No diagrams to show",
    inspectorAria: "Element and relationship inspector",
    inspectorTabsAria: "Inspector tabs",
    helpSearch: "Search views, objects and contracts",
    helpNav: "Show or hide the view index",
    helpFit: "Fit canvas / focus selection",
    helpZoom: "Zoom in / out / 100%",
    helpHistory: "Back / forward",
    helpStep: "Step through a flow or trace",
    helpEnter: "Open the focused node / card",
    helpEsc: "Clear focus or close overlays",
    diagTitle: "Diagnostics and explanation versions",
    diagClose: "Close diagnostics panel",
    diagTabsAria: "Diagnostics panel tabs",
    diagTab: "Diagnostics",
    explainTab: "Explanation versions",
    patchAria: "Before and after comparison",
    patchBefore: "Before",
    patchBoth: "Compare",
    patchAfter: "After",
  },
};

export function renderShellHtml(title: string, payloadJson: string, clientScript: string, locale: Locale): string {
  const t = SHELL_TEXT[locale];
  return `<!doctype html>
<html lang="${t.htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f7f7f8">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#121316">
<meta name="color-scheme" content="light dark">
<title>${esc(title)}</title>
<style>${HTML_SHEET_CSS}
${WORKBENCH_CSS}</style>
</head>
<body>
<input type="hidden" id="ssot-route" value="">
<input type="hidden" id="ssot-nav" value="closed">
<input type="hidden" id="ssot-inspect" value="">
<div id="app" class="nav-closed">
  <div id="sheet-top-scrim" aria-hidden="true"></div>
  <div id="hud-top-bar">
    <div id="hud-nav-pill" class="hud-pill" role="toolbar" aria-label="${t.navAria}">
      <button type="button" class="hud-icon-btn" id="homeBtn" title="${t.home}" aria-label="${t.home}">${ICON_HOME}</button>
      <button type="button" class="hud-icon-btn" id="backBtn" title="${t.backTitle}" aria-label="${t.back}" disabled>${ICON_BACK}</button>
      <button type="button" class="hud-icon-btn" id="fwdBtn" title="${t.fwdTitle}" aria-label="${t.fwd}" disabled>${ICON_FWD}</button>
      <span class="hud-sep" aria-hidden="true"></span>
      <button type="button" class="hud-btn" id="navToggle" title="${t.navToggleTitle}" aria-label="${t.navToggleAria}" aria-expanded="false" aria-controls="sidebar">${ICON_SIDEBAR}<span class="hud-btn-label">${t.navToggleLabel}</span>${ICON_CHEVRON_DOWN}</button>
      <button type="button" class="hud-icon-btn mobile-only-up hidden" id="mobileUpBtn" title="${t.up}" aria-label="${t.up}">${ICON_ARROW_LEFT}</button>
      <span class="hud-sep" aria-hidden="true"></span>
      <nav id="crumbs" aria-label="${t.crumbsAria}"></nav>
    </div>

    <div id="hud-status-pill" class="hud-pill" role="toolbar" aria-label="${t.statusAria}">
      <button type="button" class="hud-btn" id="cmdSearchBtn" title="${t.searchBtnTitle}" aria-label="${t.searchAria}">${ICON_SEARCH}<kbd class="kbd-hint">/</kbd></button>
      <span class="hud-sep" aria-hidden="true"></span>
      <button type="button" class="hud-btn" id="explainStatusBtn" title="${t.explainTitle}" aria-label="${t.explainAria}">${ICON_EXPLAIN}<span class="hud-btn-label" id="explainStatusText">${t.explainLabel}</span></button>
      <span class="hud-sep" aria-hidden="true"></span>
      <button type="button" id="status" aria-expanded="false" aria-controls="diag-drawer"><span class="dot" aria-hidden="true"></span><span id="statusText" role="status" aria-live="polite">${t.preparing}</span></button>
      <span class="hud-sep hud-help-sep" aria-hidden="true"></span>
      <button type="button" class="hud-icon-btn" id="helpBtn" title="${t.helpTitle}" aria-label="${t.help}" aria-expanded="false" aria-controls="help-popover">${ICON_HELP}</button>
    </div>
  </div>
  <div id="view-meta-popover" role="dialog" aria-label="${t.viewMetaAria}"></div>

  <div id="patch-bar" class="hud-pill hidden" role="group" aria-label="${t.patchAria}">
    <span id="patch-bar-note"></span>
    <div id="patch-modes" class="patch-modes">
      <button type="button" class="patch-mode-btn" data-patch-mode="before" aria-pressed="false"><span class="patch-swatch is-before" aria-hidden="true"></span>${t.patchBefore}</button>
      <button type="button" class="patch-mode-btn active" data-patch-mode="both" aria-pressed="true">${t.patchBoth}</button>
      <button type="button" class="patch-mode-btn" data-patch-mode="after" aria-pressed="false"><span class="patch-swatch is-after" aria-hidden="true"></span>${t.patchAfter}</button>
    </div>
  </div>

  <div id="hud-lens-row" role="toolbar" aria-label="${t.lensRowAria}">
    <div id="mobileModeToggle" class="mobile-mode-toggle" role="group" aria-label="${t.modeAria}">
      <button type="button" class="mobile-mode-btn active" data-mobile-mode="map" aria-pressed="true">${t.modeMap}</button>
      <button type="button" class="mobile-mode-btn" data-mobile-mode="cards" aria-pressed="false">${t.modeCards} <span class="hud-count-pill" id="mobileCardsCount">0</span></button>
    </div>
    <div class="lens-dropdown-wrap">
      <button type="button" class="hud-btn pill-surface" id="flowsBtn" aria-expanded="false" aria-controls="flows-menu" title="${t.flowsTitle}">${ICON_FLOW}<span>${t.flows}</span><span class="hud-count-pill" id="flowsCount">0</span>${ICON_CHEVRON_DOWN}</button>
      <div id="flows-menu" role="menu" aria-label="${t.flowsMenuAria}"></div>
    </div>
    <div class="lens-dropdown-wrap">
      <button type="button" class="hud-btn pill-surface" id="filterBtn" aria-expanded="false" aria-controls="filter-strip" title="${t.filterTitle}">${ICON_FILTER}<span class="filter-btn-short">${t.filterShort}</span><span class="filter-btn-extra">${t.filterExtra}</span>${ICON_CHEVRON_DOWN}</button>
      <div id="filter-strip" role="dialog" aria-label="${t.filterAria}"></div>
    </div>
    <button type="button" class="hud-btn pill-surface" id="edgeLabelModeBtn" title="${t.edgeTitle}">${ICON_EDGE_LABEL}<span id="edgeLabelModeText">${t.edgeLabelAuto}</span></button>
  </div>

  <section id="flow-player" role="region" aria-label="${t.flowPlayerAria}">
    <div class="flow-player-top">
      <span id="flow-title" class="flow-player-title"></span>
      <select id="flow-trace-select" class="flow-select" aria-label="${t.traceSelectAria}"></select>
      <span id="flow-static-badge" class="flow-static-badge hidden">${t.staticBadge}</span>
      <div class="flow-player-actions">
        <button type="button" class="hud-icon-btn" id="flow-open-sheet" title="${t.openSheetTitle}" aria-label="${t.openSheetAria}">${ICON_EXPAND_SHEET}</button>
        <button type="button" class="hud-icon-btn" id="flow-close" title="${t.flowCloseTitle}" aria-label="${t.flowClose}">${ICON_CLOSE}</button>
      </div>
    </div>
    <div class="flow-player-step-row">
      <select id="flow-step-select" class="flow-select" aria-label="${t.stepSelectAria}"></select>
    </div>
    <div class="flow-player-controls">
      <button type="button" class="flow-ctrl-btn" id="flow-restart" title="${t.restart}" aria-label="${t.restart}">${ICON_RESTART}</button>
      <button type="button" class="flow-ctrl-btn" id="flow-prev" title="${t.prevTitle}" aria-label="${t.prevAria}">${ICON_ARROW_LEFT}<span>${t.prevLabel}</span></button>
      <button type="button" class="flow-ctrl-btn primary" id="flow-next" title="${t.nextTitle}" aria-label="${t.nextAria}"><span>${t.nextLabel}</span>${ICON_ARROW_RIGHT}</button>
    </div>
    <div id="flow-step-body"></div>
  </section>

  <div id="hud-zoom-pill" class="hud-pill" role="toolbar" aria-label="${t.zoomAria}">
    <button type="button" class="hud-icon-btn" id="zoomOut" title="${t.zoomOutTitle}" aria-label="${t.zoomOut}">${ICON_ZOOM_OUT}</button>
    <button type="button" class="hud-btn zoom-pct-btn" id="zoomReset" title="${t.zoomResetTitle}" aria-label="${t.zoomResetAria}">100%</button>
    <button type="button" class="hud-icon-btn" id="zoomIn" title="${t.zoomInTitle}" aria-label="${t.zoomIn}">${ICON_ZOOM_IN}</button>
    <span class="hud-sep" aria-hidden="true"></span>
    <button type="button" class="hud-btn" id="fit" title="${t.fitTitle}" aria-label="${t.fitAria}">${ICON_FIT}<span>${t.fitLabel}</span></button>
    <button type="button" class="hud-icon-btn" id="download" title="${t.download}" aria-label="${t.download}">${ICON_DOWNLOAD}</button>
  </div>

  <div id="rescue-toast" role="status" aria-live="polite">
    <span>${t.rescue}</span>
    <button type="button" class="rescue-btn" id="recenterBtn">${ICON_RECENTER}<span>${t.recenter}</span></button>
  </div>

  <div id="nav-backdrop"></div>
  <div id="popover-backdrop"></div>
  <aside id="sidebar" aria-label="${t.sidebarAria}">
    <div class="sidebar-top-bar">
      <div class="sidebar-tabs" role="tablist" aria-label="${t.sidebarTabsAria}">
        <button type="button" class="sidebar-tab active" id="tabViews" role="tab" aria-selected="true" aria-controls="tree">${t.tabViews}</button>
        <button type="button" class="sidebar-tab" id="tabModel" role="tab" aria-selected="false" aria-controls="model-tree">${t.tabModel}</button>
      </div>
      <button type="button" class="hud-icon-btn" id="sidebarClose" title="${t.sidebarClose}" aria-label="${t.sidebarClose}">${ICON_CLOSE}</button>
    </div>
    <div class="sidebar-search" id="searchWrap">
      <span class="search-icon" aria-hidden="true">${ICON_SEARCH}</span>
      <input id="search" type="search" placeholder="${t.searchPlaceholder}" aria-label="${t.searchPlaceholder}" autocomplete="off" enterkeyhint="search" autocapitalize="none" autocorrect="off">
      <kbd class="search-kbd">/</kbd>
    </div>
    <div id="search-meta"><span id="search-count"></span><button type="button" class="clear-search-btn" id="searchClear">${t.searchClear}</button></div>
    <div id="tree" role="tabpanel" aria-labelledby="tabViews"></div>
    <div id="model-tree" class="hidden" role="tabpanel" aria-labelledby="tabModel"></div>
  </aside>

  <main id="viewport">
    <div id="route-notice" role="status" aria-live="polite">
      <span id="route-notice-text"></span>
      <button type="button" class="hud-icon-btn" id="routeNoticeClose" aria-label="${t.routeNoticeClose}">${ICON_CLOSE}</button>
    </div>
    <div id="spatial-canvas">
      <div id="stage">
        <div id="layer-tiers"></div>
        <div id="layer-frames"></div>
        <div id="layer-edges"></div>
        <div id="layer-nodes"></div>
        <div id="layer-labels"></div>
      </div>
    </div>
    <div id="mobile-card-list" class="hidden" aria-label="${t.mobileCardsAria}"></div>
    <div id="sheet-scroll" class="hidden">
      <div id="sheet-host"></div>
    </div>
    <div id="empty" class="hidden">${t.empty}</div>
  </main>

  <aside id="inspector" role="complementary" aria-label="${t.inspectorAria}">
    <div id="inspector-head"></div>
    <div id="inspector-tabs" role="tablist" aria-label="${t.inspectorTabsAria}"></div>
    <div id="inspector-body"></div>
  </aside>
</div>

<div id="help-popover" role="dialog" aria-label="${t.help}">
  <h2 class="help-title">${t.help}</h2>
  <div class="help-row"><span>${t.helpSearch}</span><kbd class="help-kbd">/</kbd></div>
  <div class="help-row"><span>${t.helpNav}</span><kbd class="help-kbd">B</kbd></div>
  <div class="help-row"><span>${t.helpFit}</span><kbd class="help-kbd">F</kbd></div>
  <div class="help-row"><span>${t.helpZoom}</span><kbd class="help-kbd">+ / - / 0</kbd></div>
  <div class="help-row"><span>${t.helpHistory}</span><kbd class="help-kbd">Alt+← / →</kbd></div>
  <div class="help-row"><span>${t.helpStep}</span><kbd class="help-kbd">J / K</kbd></div>
  <div class="help-row"><span>${t.helpEnter}</span><kbd class="help-kbd">Enter</kbd></div>
  <div class="help-row"><span>${t.helpEsc}</span><kbd class="help-kbd">Esc</kbd></div>
</div>

<div id="drawer-backdrop"></div>
<aside id="diag-drawer" role="dialog" aria-label="${t.diagTitle}">
  <div class="diag-head">
    <h2>${t.diagTitle}</h2>
    <button type="button" class="hud-icon-btn" id="diagClose" aria-label="${t.diagClose}">${ICON_CLOSE}</button>
  </div>
  <div id="diag-tabs" role="tablist" aria-label="${t.diagTabsAria}">
    <button type="button" class="diag-tab active" data-diag-tab="diag" role="tab" aria-selected="true">${t.diagTab}</button>
    <button type="button" class="diag-tab" data-diag-tab="explain" role="tab" aria-selected="false">${t.explainTab}</button>
  </div>
  <div id="diag-summary"></div>
  <div id="diag-fail-note" style="display:none"></div>
  <div id="diag-list"></div>
</aside>

<div id="drill-tip"></div>
<script type="application/json" id="ssot-data">${payloadJson}</script>
<script>${CLIENT_ICONS_JS}
${clientScript}</script>
</body>
</html>
`;
}
