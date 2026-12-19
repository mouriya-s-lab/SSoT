import { HTML_SHEET_CSS } from "../render/html";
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

export function renderShellHtml(title: string, payloadJson: string, clientScript: string, locale: Locale): string {
  return `<!doctype html>
<html lang="${locale === "zh" ? "zh-CN" : "en"}">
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
    <div id="hud-nav-pill" class="hud-pill" role="toolbar" aria-label="视图导航">
      <button type="button" class="hud-icon-btn" id="homeBtn" title="返回系统总览" aria-label="返回系统总览">${ICON_HOME}</button>
      <button type="button" class="hud-icon-btn" id="backBtn" title="后退 (Alt+←)" aria-label="后退" disabled>${ICON_BACK}</button>
      <button type="button" class="hud-icon-btn" id="fwdBtn" title="前进 (Alt+→)" aria-label="前进" disabled>${ICON_FWD}</button>
      <span class="hud-sep" aria-hidden="true"></span>
      <button type="button" class="hud-btn" id="navToggle" title="展开或收起视图与模型目录 (B)" aria-label="视图与模型目录" aria-expanded="false" aria-controls="sidebar">${ICON_SIDEBAR}<span class="hud-btn-label">视图与模型</span>${ICON_CHEVRON_DOWN}</button>
      <button type="button" class="hud-icon-btn mobile-only-up hidden" id="mobileUpBtn" title="返回上级" aria-label="返回上级">${ICON_ARROW_LEFT}</button>
      <span class="hud-sep" aria-hidden="true"></span>
      <nav id="crumbs" aria-label="当前位置"></nav>
    </div>

    <div id="hud-status-pill" class="hud-pill" role="toolbar" aria-label="搜索、讲解状态与诊断">
      <button type="button" class="hud-btn" id="cmdSearchBtn" title="搜索视图、对象、契约或流程 (/)" aria-label="搜索">${ICON_SEARCH}<kbd class="kbd-hint">/</kbd></button>
      <span class="hud-sep" aria-hidden="true"></span>
      <button type="button" class="hud-btn" id="explainStatusBtn" title="查看独立讲解层新鲜度" aria-label="讲解状态">${ICON_EXPLAIN}<span class="hud-btn-label" id="explainStatusText">讲解</span></button>
      <span class="hud-sep" aria-hidden="true"></span>
      <button type="button" id="status" aria-expanded="false" aria-controls="diag-drawer"><span class="dot" aria-hidden="true"></span><span id="statusText" role="status" aria-live="polite">准备中</span></button>
      <span class="hud-sep hud-help-sep" aria-hidden="true"></span>
      <button type="button" class="hud-icon-btn" id="helpBtn" title="键盘快捷键 (?)" aria-label="键盘快捷键" aria-expanded="false" aria-controls="help-popover">${ICON_HELP}</button>
    </div>
  </div>
  <div id="view-meta-popover" role="dialog" aria-label="当前视图说明"></div>

  <div id="hud-lens-row" role="toolbar" aria-label="流程与视图透镜">
    <div id="mobileModeToggle" class="mobile-mode-toggle" role="group" aria-label="视图显示模式">
      <button type="button" class="mobile-mode-btn active" data-mobile-mode="map" aria-pressed="true">空间图</button>
      <button type="button" class="mobile-mode-btn" data-mobile-mode="cards" aria-pressed="false">卡片 <span class="hud-count-pill" id="mobileCardsCount">0</span></button>
    </div>
    <div class="lens-dropdown-wrap">
      <button type="button" class="hud-btn pill-surface" id="flowsBtn" aria-expanded="false" aria-controls="flows-menu" title="在画布上逐步高亮并发流程与轨迹">${ICON_FLOW}<span>流程</span><span class="hud-count-pill" id="flowsCount">0</span>${ICON_CHEVRON_DOWN}</button>
      <div id="flows-menu" role="menu" aria-label="选择并发流程"></div>
    </div>
    <div class="lens-dropdown-wrap">
      <button type="button" class="hud-btn pill-surface" id="filterBtn" aria-expanded="false" aria-controls="filter-strip" title="按验证覆盖、分组标签或节点种类高亮">${ICON_FILTER}<span class="filter-btn-short">透镜</span><span class="filter-btn-extra">与图例</span>${ICON_CHEVRON_DOWN}</button>
      <div id="filter-strip" role="dialog" aria-label="透镜与图例过滤"></div>
    </div>
    <button type="button" class="hud-btn pill-surface" id="edgeLabelModeBtn" title="切换连线标签显示方式：自动 / 全部 / 仅悬停">${ICON_EDGE_LABEL}<span id="edgeLabelModeText">边标签: 自动</span></button>
  </div>

  <section id="flow-player" role="region" aria-label="画布流程步进器">
    <div class="flow-player-top">
      <span id="flow-title" class="flow-player-title"></span>
      <select id="flow-trace-select" class="flow-select" aria-label="选择轨迹或路径"></select>
      <span id="flow-static-badge" class="flow-static-badge hidden">静态路径 · 待模拟</span>
      <div class="flow-player-actions">
        <button type="button" class="hud-icon-btn" id="flow-open-sheet" title="在全屏泳道故事板中打开" aria-label="打开全屏泳道故事板">${ICON_EXPAND_SHEET}</button>
        <button type="button" class="hud-icon-btn" id="flow-close" title="关闭流程步进器 (Esc)" aria-label="关闭流程步进器">${ICON_CLOSE}</button>
      </div>
    </div>
    <div class="flow-player-step-row">
      <select id="flow-step-select" class="flow-select" aria-label="选择步骤"></select>
    </div>
    <div class="flow-player-controls">
      <button type="button" class="flow-ctrl-btn" id="flow-restart" title="回到第 1 步" aria-label="回到第 1 步">${ICON_RESTART}</button>
      <button type="button" class="flow-ctrl-btn" id="flow-prev" title="上一步 (K)" aria-label="上一步">${ICON_ARROW_LEFT}<span>上一步</span></button>
      <button type="button" class="flow-ctrl-btn primary" id="flow-next" title="下一步 (J)" aria-label="下一步"><span>下一步</span>${ICON_ARROW_RIGHT}</button>
    </div>
    <div id="flow-step-body"></div>
  </section>

  <div id="hud-zoom-pill" class="hud-pill" role="toolbar" aria-label="画布缩放与导出">
    <button type="button" class="hud-icon-btn" id="zoomOut" title="缩小 (-)" aria-label="缩小">${ICON_ZOOM_OUT}</button>
    <button type="button" class="hud-btn zoom-pct-btn" id="zoomReset" title="实际大小 (0)" aria-label="当前缩放 100%，点击重置为 100%">100%</button>
    <button type="button" class="hud-icon-btn" id="zoomIn" title="放大 (+)" aria-label="放大">${ICON_ZOOM_IN}</button>
    <span class="hud-sep" aria-hidden="true"></span>
    <button type="button" class="hud-btn" id="fit" title="适应画布或聚焦当前选中节点 (F)" aria-label="适应画布或聚焦当前选中节点">${ICON_FIT}<span>适应</span></button>
    <button type="button" class="hud-icon-btn" id="download" title="导出架构图 SVG" aria-label="导出架构图 SVG">${ICON_DOWNLOAD}</button>
  </div>

  <div id="rescue-toast" role="status" aria-live="polite">
    <span>画布已移出视野</span>
    <button type="button" class="rescue-btn" id="recenterBtn">${ICON_RECENTER}<span>重新居中</span></button>
  </div>

  <div id="nav-backdrop"></div>
  <div id="popover-backdrop"></div>
  <aside id="sidebar" aria-label="视图与模型浏览器">
    <div class="sidebar-top-bar">
      <div class="sidebar-tabs" role="tablist" aria-label="目录切换">
        <button type="button" class="sidebar-tab active" id="tabViews" role="tab" aria-selected="true" aria-controls="tree">视图</button>
        <button type="button" class="sidebar-tab" id="tabModel" role="tab" aria-selected="false" aria-controls="model-tree">模型</button>
      </div>
      <button type="button" class="hud-icon-btn" id="sidebarClose" title="关闭目录" aria-label="关闭目录">${ICON_CLOSE}</button>
    </div>
    <div class="sidebar-search" id="searchWrap">
      <span class="search-icon" aria-hidden="true">${ICON_SEARCH}</span>
      <input id="search" type="search" placeholder="搜索视图、对象、契约或流程" aria-label="搜索视图、对象、契约或流程" autocomplete="off" enterkeyhint="search" autocapitalize="none" autocorrect="off">
      <kbd class="search-kbd">/</kbd>
    </div>
    <div id="search-meta"><span id="search-count"></span><button type="button" class="clear-search-btn" id="searchClear">清空</button></div>
    <div id="tree" role="tabpanel" aria-labelledby="tabViews"></div>
    <div id="model-tree" class="hidden" role="tabpanel" aria-labelledby="tabModel"></div>
  </aside>

  <main id="viewport">
    <div id="route-notice" role="status" aria-live="polite">
      <span id="route-notice-text"></span>
      <button type="button" class="hud-icon-btn" id="routeNoticeClose" aria-label="关闭提示">${ICON_CLOSE}</button>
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
    <div id="mobile-card-list" class="hidden" aria-label="移动端架构卡片列表"></div>
    <div id="sheet-scroll" class="hidden">
      <div id="sheet-host"></div>
    </div>
    <div id="empty" class="hidden">暂无可显示的图</div>
  </main>

  <aside id="inspector" role="complementary" aria-label="元素与连接检视器">
    <div id="inspector-head"></div>
    <div id="inspector-tabs" role="tablist" aria-label="检视器标签页"></div>
    <div id="inspector-body"></div>
  </aside>
</div>

<div id="help-popover" role="dialog" aria-label="键盘快捷键">
  <h2 class="help-title">键盘快捷键</h2>
  <div class="help-row"><span>搜索视图、对象与契约</span><kbd class="help-kbd">/</kbd></div>
  <div class="help-row"><span>展开或收起视图目录</span><kbd class="help-kbd">B</kbd></div>
  <div class="help-row"><span>适应画布 / 聚焦选中项</span><kbd class="help-kbd">F</kbd></div>
  <div class="help-row"><span>放大 / 缩小 / 100%</span><kbd class="help-kbd">+ / - / 0</kbd></div>
  <div class="help-row"><span>后退 / 前进</span><kbd class="help-kbd">Alt+← / →</kbd></div>
  <div class="help-row"><span>步进流程或轨迹</span><kbd class="help-kbd">J / K</kbd></div>
  <div class="help-row"><span>进入聚焦节点 / 卡片</span><kbd class="help-kbd">Enter</kbd></div>
  <div class="help-row"><span>清除聚焦或关闭浮层</span><kbd class="help-kbd">Esc</kbd></div>
</div>

<div id="drawer-backdrop"></div>
<aside id="diag-drawer" role="dialog" aria-label="诊断与讲解版本">
  <div class="diag-head">
    <h2>诊断与讲解版本</h2>
    <button type="button" class="hud-icon-btn" id="diagClose" aria-label="关闭诊断面板">${ICON_CLOSE}</button>
  </div>
  <div id="diag-tabs" role="tablist" aria-label="诊断面板标签">
    <button type="button" class="diag-tab active" data-diag-tab="diag" role="tab" aria-selected="true">诊断</button>
    <button type="button" class="diag-tab" data-diag-tab="explain" role="tab" aria-selected="false">讲解版本</button>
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
