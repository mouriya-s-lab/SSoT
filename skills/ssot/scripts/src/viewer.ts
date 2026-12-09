import { assertNever } from "./diag";
import { HTML_SHEET_CSS } from "./render/html";
import type { DiagramKind, SiteDiagram } from "./site";

export type Section = "c4" | "deployment" | "contract" | "wiring";

const SECTIONS: readonly Section[] = ["c4", "deployment", "contract", "wiring"];

function sectionName(section: Section): string {
  switch (section) {
    case "c4": return "C4 视图";
    case "deployment": return "部署";
    case "contract": return "契约";
    case "wiring": return "接线";
    default: return assertNever(section);
  }
}

function sectionOf(kind: DiagramKind): Section {
  switch (kind) {
    case "view": return "c4";
    case "deployment": return "deployment";
    case "layers": case "contract": case "box": case "promises": case "types": case "access": case "examples": return "contract";
    case "wirings": case "wiring": case "composition": case "properties": case "trace": return "wiring";
    default: return assertNever(kind);
  }
}

export type BuildState =
  | { readonly kind: "ok"; readonly diagnostics: number }
  | { readonly kind: "failed"; readonly diagnostics: number };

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

interface HitMap {
  readonly nodes: Readonly<Record<string, string>>;
  readonly edges: readonly string[];
}

interface SerializedDiagram {
  readonly id: string;
  readonly section: Section;
  readonly kind: DiagramKind;
  readonly title: string;
  readonly description: string;
  readonly parent: string | null;
  readonly nodes: readonly string[];
  readonly nodeLabels: Readonly<Record<string, string>>;
  readonly edges: readonly { readonly source: string; readonly target: string; readonly label: string | null }[];
  readonly hits: HitMap;
  readonly content:
    | { readonly kind: "svg"; readonly width: number; readonly height: number; readonly svg: string }
    | { readonly kind: "html"; readonly width: number; readonly body: string };
}

interface SerializedSite {
  readonly title: string;
  readonly state: BuildState;
  readonly sections: readonly { readonly id: Section; readonly name: string }[];
  readonly diagrams: readonly SerializedDiagram[];
}

const esc = (value: string): string =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

const safeJson = (value: unknown): string =>
  JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");

function hitIds(d: SiteDiagram): HitMap {
  const taken = new Set<string>();
  const claim = (base: string): string => {
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    return id;
  };
  const safe = (value: string): string => value.replace(/[^A-Za-z0-9_-]/g, "-");
  const nodes = Object.fromEntries(d.nodes.map((id) => [id, claim(`node-${safe(id)}`)]));
  const seen = new Map<string, number>();
  const edges = d.edges.map((e) => {
    const pair = `edge-${safe(e.source)}--${safe(e.target)}`, n = (seen.get(pair) ?? 0) + 1;
    seen.set(pair, n);
    return claim(n === 1 ? pair : `${pair}--${n}`);
  });
  return { nodes, edges };
}

function rootOf(d: SiteDiagram, byId: ReadonlyMap<string, SiteDiagram>): SiteDiagram {
  let at = d;
  for (let parent = at.parent; parent !== null; parent = at.parent) {
    const next = byId.get(parent);
    if (next === undefined) break;
    at = next;
  }
  return at;
}

const SHELL_CSS = `
:root {
  --shell-bg: #fafafa;
  --shell-surface: #ffffff;
  --shell-raised: #f4f4f5;
  --shell-ink: #171717;
  --shell-secondary: #525252;
  --shell-muted: #737373;
  --shell-line: rgba(23, 23, 23, 0.08);
  --shell-line-strong: rgba(23, 23, 23, 0.16);
  --shell-accent: #2563eb;
  --shell-accent-soft: #eff6ff;
  --shell-contract: #c2410c;
  --shell-hot: #c2410c;
  --shell-bad: #dc2626;
  --shell-bad-soft: #fef2f2;
  --shell-ease: cubic-bezier(0.22, 1, 0.36, 1);
  --shell-font: "Inter", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", -apple-system, BlinkMacSystemFont, sans-serif;
  --shell-mono: "JetBrains Mono", "Geist Mono", "SF Mono", "Menlo", "Consolas", monospace;
}
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--shell-bg);
  color: var(--shell-ink);
  font-family: var(--shell-font);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
}
#app {
  display: grid;
  grid-template-columns: 252px minmax(0, 1fr);
  grid-template-rows: 44px minmax(0, 1fr);
  width: 100%;
  height: 100%;
}
#app.nav-closed {
  grid-template-columns: 0 minmax(0, 1fr);
}
#app.nav-closed #sidebar {
  display: none;
}
@media (max-width: 780px) {
  #app {
    grid-template-columns: 216px minmax(0, 1fr);
  }
  .sheet {
    padding: 20px 16px 24px;
  }
}
#topbar {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 0 12px;
  background: var(--shell-surface);
  border-bottom: 1px solid var(--shell-line);
  min-width: 0;
  z-index: 20;
}
.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--shell-secondary);
  cursor: pointer;
  flex: 0 0 auto;
  transition: background-color .14s var(--shell-ease), color .14s var(--shell-ease), transform .12s var(--shell-ease);
}
.icon-btn:hover:not(:disabled) {
  background: var(--shell-raised);
  color: var(--shell-ink);
}
.icon-btn:active:not(:disabled) {
  transform: scale(0.96);
}
.icon-btn:focus-visible,
.crumb:focus-visible,
.tree-item:focus-visible,
.dock-btn:focus-visible {
  outline: 2px solid var(--shell-accent);
  outline-offset: 1px;
}
.icon-btn:disabled {
  opacity: .32;
  cursor: default;
}
.icon-btn svg,
.dock-btn svg {
  display: block;
}
.tool-group {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.v-sep {
  width: 1px;
  height: 16px;
  margin: 0 6px;
  background: var(--shell-line);
  flex: 0 0 auto;
}
#crumbs {
  display: flex;
  align-items: center;
  gap: 2px;
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  font-size: 13px;
}
.crumb {
  border: 0;
  background: transparent;
  padding: 4px 6px;
  border-radius: 6px;
  color: var(--shell-muted);
  font: 400 13px/1.2 var(--shell-font);
  cursor: pointer;
  max-width: 200px;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: background-color .14s var(--shell-ease), color .14s var(--shell-ease);
}
.crumb:hover {
  background: var(--shell-raised);
  color: var(--shell-ink);
}
.crumb-sep {
  display: inline-flex;
  align-items: center;
  color: rgba(23, 23, 23, 0.28);
  flex: 0 0 auto;
}
.crumb-here {
  padding: 4px 6px;
  font-weight: 500;
  color: var(--shell-ink);
  overflow: hidden;
  text-overflow: ellipsis;
}
#status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 6px;
  font-size: 12px;
  color: var(--shell-muted);
  white-space: nowrap;
  flex: 0 0 auto;
}
#status .dot {
  display: none;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--shell-bad);
}
#status.failed {
  background: var(--shell-bad-soft);
  border: 1px solid rgba(220, 38, 38, 0.22);
  color: var(--shell-bad);
  font-weight: 500;
}
#status.failed .dot {
  display: inline-block;
}
#sidebar {
  grid-column: 1;
  grid-row: 2;
  display: flex;
  flex-direction: column;
  min-height: 0;
  background: var(--shell-bg);
  border-right: 1px solid var(--shell-line);
}
.sidebar-search {
  position: relative;
  padding: 10px 10px 6px;
}
.search-icon {
  position: absolute;
  left: 19px;
  top: 50%;
  transform: translateY(-38%);
  color: var(--shell-muted);
  pointer-events: none;
  display: flex;
}
#search {
  width: 100%;
  height: 30px;
  padding: 0 28px 0 28px;
  border: 1px solid var(--shell-line);
  border-radius: 7px;
  background: var(--shell-surface);
  color: var(--shell-ink);
  font: 12.5px/1 var(--shell-font);
  outline: none;
  transition: border-color .14s var(--shell-ease), box-shadow .14s var(--shell-ease);
}
#search::placeholder {
  color: var(--shell-muted);
}
#search:focus {
  border-color: var(--shell-line-strong);
  box-shadow: 0 0 0 2px rgba(23, 23, 23, 0.06);
}
.search-kbd {
  position: absolute;
  right: 17px;
  top: 50%;
  transform: translateY(-38%);
  padding: 1px 5px;
  border: 1px solid var(--shell-line);
  border-radius: 4px;
  background: var(--shell-bg);
  color: var(--shell-muted);
  font: 500 10.5px/1.3 var(--shell-mono);
  pointer-events: none;
}
.sidebar-search.has-query .search-kbd {
  display: none;
}
#tree {
  flex: 1 1 auto;
  overflow: auto;
  padding: 2px 0 88px;
}
.sec-head {
  padding: 16px 16px 4px;
  font-size: 11.5px;
  font-weight: 500;
  color: var(--shell-muted);
}
.sec-head:first-child {
  padding-top: 8px;
}
.tree-row {
  padding: 1px 8px;
}
.tree-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 5px;
  width: 100%;
  height: 30px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  padding: 0 8px 0 6px;
  text-align: left;
  color: var(--shell-secondary);
  font: 400 13px/1 var(--shell-font);
  cursor: pointer;
  transition: background-color .12s var(--shell-ease), color .12s var(--shell-ease), border-color .12s var(--shell-ease), box-shadow .12s var(--shell-ease);
}
.tree-item:hover {
  background: rgba(23, 23, 23, 0.045);
  color: var(--shell-ink);
}
.tree-item.active {
  background: var(--shell-surface);
  border-color: var(--shell-line);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.04);
  color: var(--shell-ink);
  font-weight: 500;
}
.tree-fold {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex: 0 0 16px;
  color: var(--shell-muted);
  border-radius: 4px;
  transition: transform .14s var(--shell-ease), background-color .12s var(--shell-ease), color .12s var(--shell-ease);
}
.tree-fold:hover {
  background: rgba(23, 23, 23, 0.07);
  color: var(--shell-ink);
}
.tree-fold.folded svg {
  transform: rotate(-90deg);
}
.tree-fold.leaf {
  visibility: hidden;
  pointer-events: none;
}
.tree-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  flex: 0 0 15px;
  color: var(--shell-muted);
}
.tree-item.active .tree-icon {
  color: var(--shell-ink);
}
.tree-icon.kind-contract,
.tree-icon.kind-examples,
.tree-icon.kind-layers {
  color: var(--shell-contract);
  opacity: .78;
}
.tree-item.active .tree-icon.kind-contract,
.tree-item.active .tree-icon.kind-examples,
.tree-item.active .tree-icon.kind-layers {
  opacity: 1;
}
.tree-title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
#viewport {
  grid-column: 2;
  grid-row: 2;
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  background: var(--shell-bg);
}
#svg-canvas {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background-color: var(--shell-bg);
  background-image: radial-gradient(rgba(23, 23, 23, 0.095) 1px, transparent 1px);
  background-size: 20px 20px;
  cursor: grab;
  user-select: none;
}
#svg-canvas.hidden {
  display: none;
}
#svg-canvas.panning {
  cursor: grabbing;
}
#stage {
  position: absolute;
  left: 0;
  top: 0;
  transform-origin: 0 0;
}
#stage > svg {
  display: block;
  border-radius: 10px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.04), 0 0 0 1px rgba(23, 23, 23, 0.07);
}
#stage.focus [data-node]:not([data-frame]):not(.hot),
#stage.focus [data-edge]:not(.hot) {
  opacity: .16;
}
#stage [data-node]:not([data-frame]),
#stage [data-edge],
#stage [data-header] {
  transition: opacity .14s var(--shell-ease);
}
#stage [data-edge].hot path[stroke="#5d6b78"],
#stage [data-edge].hot path[stroke="#59636e"] {
  stroke: var(--shell-hot);
  stroke-width: 2.5;
}
#stage [data-node].drill-hover > :first-child {
  stroke: var(--shell-accent) !important;
  stroke-width: 2.4 !important;
}
#stage g.drill.drill-hover rect {
  filter: brightness(.90);
}
#hits {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.hit {
  position: absolute;
  pointer-events: auto;
  border-radius: 6px;
  transition: box-shadow .14s var(--shell-ease), background-color .14s var(--shell-ease);
}
.hit-drillable, .hit-drill {
  cursor: pointer;
}
.hit-drillable:hover, .hit-drill:hover {
  box-shadow: 0 0 0 2px rgba(37, 99, 235, 0.42);
  background: rgba(37, 99, 235, 0.035);
}
.hit-node:not(.hit-drillable):hover, .hit-edge:hover {
  cursor: pointer;
  box-shadow: 0 0 0 1.5px rgba(194, 65, 12, 0.35);
}
.hit-focused {
  box-shadow: 0 0 0 2.5px var(--shell-hot), 0 0 0 6px rgba(194, 65, 12, 0.16) !important;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
  pointer-events: none;
}
#svg-tools {
  position: absolute;
  right: 16px;
  bottom: 16px;
  z-index: 15;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 9px;
  background: var(--shell-surface);
  border: 1px solid var(--shell-line);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.06), 0 1px 2px rgba(0, 0, 0, 0.04);
}
#svg-tools.hidden {
  display: none;
}
.dock-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  height: 28px;
  min-width: 28px;
  padding: 0 7px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--shell-secondary);
  font: 500 12px/1 var(--shell-font);
  cursor: pointer;
  white-space: nowrap;
  transition: background-color .14s var(--shell-ease), color .14s var(--shell-ease), transform .12s var(--shell-ease);
}
.dock-btn:hover {
  background: var(--shell-raised);
  color: var(--shell-ink);
}
.dock-btn:active {
  transform: scale(0.96);
}
.dock-pct {
  min-width: 44px;
  font-family: var(--shell-mono);
  font-size: 11.5px;
  font-weight: 500;
  color: var(--shell-secondary);
}
.dock-sep {
  width: 1px;
  height: 16px;
  margin: 0 2px;
  background: var(--shell-line);
}
#sheet-scroll {
  position: absolute;
  inset: 0;
  overflow: auto;
  background: var(--shell-bg);
}
#sheet-scroll.hidden {
  display: none;
}
#sheet-host {
  max-width: 1080px;
  margin: 0 auto;
  padding-bottom: 96px;
}
#sheet-host .node-flash {
  outline: 2px solid var(--shell-hot);
  outline-offset: 3px;
  border-radius: 10px;
}
#drill-tip {
  position: fixed;
  z-index: 40;
  pointer-events: none;
  display: none;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 7px;
  background: rgba(23, 23, 23, 0.92);
  color: #ffffff;
  font-size: 12px;
  font-weight: 500;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.16);
  white-space: nowrap;
}
#empty {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--shell-muted);
  font-size: 13px;
}
#empty.hidden {
  display: none;
}
`;

const CLIENT_JS = String.raw`
(() => {
  "use strict";
  const site = JSON.parse(document.getElementById("ssot-data").textContent);
  const byId = new Map(site.diagrams.map((d) => [d.id, d]));
  const $ = (id) => document.getElementById(id);

  const app = $("app");
  const navToggle = $("navToggle");
  const backBtn = $("backBtn");
  const fwdBtn = $("fwdBtn");
  const crumbs = $("crumbs");
  const svgTools = $("svg-tools");
  const zoomResetBtn = $("zoomReset");
  const statusEl = $("status");
  const statusText = $("statusText");
  const searchWrap = $("searchWrap");
  const searchInput = $("search");
  const treeEl = $("tree");
  const svgCanvas = $("svg-canvas");
  const stage = $("stage");
  const sheetScroll = $("sheet-scroll");
  const sheetHost = $("sheet-host");
  const drillTip = $("drill-tip");
  const emptyEl = $("empty");
  const routeInput = $("ssot-route");
  const navInput = $("ssot-nav");

  const views = new Map();
  const folded = new Set();
  const navStack = [];
  let navIndex = -1;
  let current = null;
  let lastHash = "";
  let pinnedTarget = null;
  let hoverTarget = null;
  let drag = null;

  const CHEVRON_SM = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 6.25L8 9.75l3.5-3.5"/></svg>';
  const CRUMB_SEP = '<span class="crumb-sep"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.25 4.25L10 8l-3.75 3.75"/></svg></span>';

  function kindIcon(kind) {
    switch (kind) {
      case "view":
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><rect x="2" y="2.5" width="5" height="4.5" rx="1"/><rect x="9" y="2.5" width="5" height="4.5" rx="1"/><rect x="5.5" y="9.5" width="5" height="4" rx="1"/><path d="M4.5 7v1.25h7V7M8 8.25V9.5"/></svg>';
      case "deployment":
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"><rect x="2.25" y="2.5" width="11.5" height="4.5" rx="1.2"/><rect x="2.25" y="9" width="11.5" height="4.5" rx="1.2"/><circle cx="4.75" cy="4.75" r=".6" fill="currentColor"/><circle cx="4.75" cy="11.25" r=".6" fill="currentColor"/></svg>';
      case "layers":
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.25L2 5.5 8 8.75 14 5.5 8 2.25z"/><path d="M2 8.5l6 3.25 6-3.25"/><path d="M2 11.25l6 3.25 6-3.25"/></svg>';
      case "contract":
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.25l5 2v3.6c0 2.95-2.1 5.15-5 5.9-2.9-.75-5-2.95-5-5.9v-3.6l5-2z"/></svg>';
      case "examples":
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M2.5 6.25h11M6.25 6.25v7.25"/></svg>';
      case "wirings":
      case "wiring":
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="4" cy="4" r="1.75"/><circle cx="12" cy="4" r="1.75"/><circle cx="8" cy="12" r="1.75"/><path d="M4 5.75v1.5c0 1.25 1 2 2.5 2.5M12 5.75v1.5c0 1.25-1 2-2.5 2.5"/></svg>';
      case "trace":
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 4h11M2.5 8h7.5M2.5 12h11"/><circle cx="12" cy="8" r="1.4"/></svg>';
      default:
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="3" y="3" width="10" height="10" rx="2"/></svg>';
    }
  }

  const selectorIndex = new Map();
  for (const d of site.diagrams) {
    for (const hitId of Object.values(d.hits.nodes)) {
      const sel = "#" + hitId;
      selectorIndex.set(sel, [...(selectorIndex.get(sel) ?? []), d.id]);
    }
    for (const edgeId of d.hits.edges) {
      const sel = "#" + edgeId;
      selectorIndex.set(sel, [...(selectorIndex.get(sel) ?? []), d.id]);
    }
  }

  function escHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function updateStatus() {
    const count = site.diagrams.length;
    if (site.state.kind === "failed") {
      statusEl.className = "failed";
      statusText.textContent = "构建失败 · " + site.state.diagnostics + " 条诊断";
      statusEl.title = "最近一次构建失败，当前保留上一次成功的 " + count + " 张图";
    } else {
      statusEl.className = "";
      statusText.textContent = site.state.diagnostics > 0
        ? count + " 张图 · " + site.state.diagnostics + " 条诊断"
        : count + " 张图";
      statusEl.title = "设计文件改动后自动重画";
    }
  }

  function parseRouteHash(rawHash) {
    const clean = (rawHash || "").replace(/^#\/?/, "");
    if (!clean) return { id: null, node: null };
    const q = clean.indexOf("?");
    const idPart = q >= 0 ? clean.slice(0, q) : clean;
    const queryPart = q >= 0 ? clean.slice(q + 1) : "";
    let id = null;
    try {
      id = decodeURIComponent(idPart);
    } catch {
      id = idPart;
    }
    const node = new URLSearchParams(queryPart).get("node");
    return { id: id || null, node };
  }

  function formatHash(id, node) {
    return "#/" + encodeURIComponent(id) + (node ? "?node=" + encodeURIComponent(node) : "");
  }

  function updateNavButtons() {
    backBtn.disabled = navIndex <= 0;
    fwdBtn.disabled = navIndex < 0 || navIndex >= navStack.length - 1;
  }

  function setNavOpen(open) {
    const prevLeft = svgCanvas.getBoundingClientRect().left;
    app.classList.toggle("nav-closed", !open);
    navInput.value = open ? "open" : "closed";
    if (current && current.content.kind === "svg") {
      const nextLeft = svgCanvas.getBoundingClientRect().left;
      const shift = prevLeft - nextLeft;
      for (const [id, v] of views) views.set(id, { ...v, x: v.x + shift });
      applyTransform();
    }
  }

  function viewOf(d) {
    return views.get(d.id) ?? { x: 28, y: 28, scale: 1 };
  }

  function applyTransform() {
    if (!current || current.content.kind !== "svg") return;
    const v = viewOf(current);
    stage.style.transform = "translate(" + v.x + "px," + v.y + "px) scale(" + v.scale + ")";
    zoomResetBtn.textContent = Math.round(v.scale * 100) + "%";
  }

  function fitSvg() {
    if (!current || current.content.kind !== "svg") return;
    const rect = svgCanvas.getBoundingClientRect();
    const w = current.content.width;
    const h = current.content.height;
    if (rect.width <= 0 || rect.height <= 0 || w <= 0 || h <= 0) return;
    const padX = 32;
    const padTop = 28;
    const padBottom = 104;
    const scale = Math.min(1, Math.max(0.18, Math.min((rect.width - padX * 2) / w, (rect.height - padTop - padBottom) / h)));
    const x = Math.round((rect.width - w * scale) / 2);
    const y = Math.round(padTop + Math.max(0, (rect.height - padTop - padBottom - h * scale) / 2));
    views.set(current.id, { x, y, scale });
    applyTransform();
  }

  function zoomAt(factor, cx, cy) {
    if (!current || current.content.kind !== "svg") return;
    const v = viewOf(current);
    const next = Math.min(3, Math.max(0.15, v.scale * factor));
    const ratio = next / v.scale;
    views.set(current.id, {
      x: cx - (cx - v.x) * ratio,
      y: cy - (cy - v.y) * ratio,
      scale: next,
    });
    applyTransform();
  }

  function zoomCenter(factor) {
    const r = svgCanvas.getBoundingClientRect();
    zoomAt(factor, r.width / 2, r.height / 2);
  }

  function hideTip() {
    drillTip.style.display = "none";
  }

  function showTip(text, clientX, clientY) {
    drillTip.textContent = text;
    drillTip.style.display = "inline-flex";
    const pad = 14;
    const tipRect = drillTip.getBoundingClientRect();
    const left = Math.min(window.innerWidth - tipRect.width - 10, clientX + pad);
    const top = Math.min(window.innerHeight - tipRect.height - 10, clientY + pad);
    drillTip.style.left = Math.max(8, left) + "px";
    drillTip.style.top = Math.max(8, top) + "px";
  }

  function relatedTo(target) {
    const nodes = new Set();
    const edges = new Set();
    if (!target || !current) return { nodes, edges };
    if (target.kind === "node") {
      nodes.add(target.id);
      current.edges.forEach((e, idx) => {
        if (e.source === target.id || e.target === target.id) {
          edges.add(idx);
          nodes.add(e.source);
          nodes.add(e.target);
        }
      });
    } else if (target.kind === "edge") {
      const e = current.edges[target.id];
      if (e) {
        edges.add(target.id);
        nodes.add(e.source);
        nodes.add(e.target);
      }
    }
    return { nodes, edges };
  }

  function paintHighlight() {
    if (!current || current.content.kind !== "svg") return;
    const active = hoverTarget ?? pinnedTarget;
    const { nodes, edges } = relatedTo(active);
    stage.classList.toggle("focus", nodes.size + edges.size > 0);
    for (const el of stage.querySelectorAll("[data-node]")) {
      const id = el.dataset.node;
      el.classList.toggle("hot", nodes.has(id));
      el.classList.toggle("drill-hover", Boolean(hoverTarget && hoverTarget.kind === "node" && hoverTarget.id === id && hoverTarget.open));
    }
    for (const el of stage.querySelectorAll("[data-edge]")) {
      el.classList.toggle("hot", edges.has(Number(el.dataset.edge)));
    }
    for (const el of stage.querySelectorAll("g.drill")) {
      const ofId = el.dataset.of;
      el.classList.toggle("drill-hover", Boolean(hoverTarget && ((hoverTarget.kind === "node" && hoverTarget.id === ofId) || (hoverTarget.kind === "drill" && hoverTarget.of === ofId))));
    }
  }

  function buildSvgHits(diagram) {
    const svg = stage.querySelector("svg");
    const hits = stage.querySelector("#hits");
    if (!svg || !hits) return;
    stage.style.transform = "none";
    const origin = stage.getBoundingClientRect();

    const drillByNode = new Map();
    const pillEls = [...svg.querySelectorAll(".drill[data-open]")];
    for (const el of pillEls) {
      const ofId = el.dataset.of;
      const open = el.dataset.open;
      if (!ofId || !open || !byId.has(open)) continue;
      if (el.hasAttribute("data-primary") || !drillByNode.has(ofId)) {
        drillByNode.set(ofId, { diagram: open, node: el.dataset.openNode || null });
      }
    }

    const measure = (elements) => {
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
      for (const el of elements) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        left = Math.min(left, r.left);
        top = Math.min(top, r.top);
        right = Math.max(right, r.right);
        bottom = Math.max(bottom, r.bottom);
      }
      if (left === Infinity) return null;
      return { left: left - origin.left, top: top - origin.top, width: right - left, height: bottom - top };
    };

    const appendHit = (box, opts) => {
      const div = document.createElement("div");
      if (opts.id) div.id = opts.id;
      div.className = opts.className;
      if (opts.nodeId) div.dataset.node = opts.nodeId;
      if (opts.edgeIndex !== undefined) div.dataset.edge = String(opts.edgeIndex);
      if (opts.open) div.dataset.open = opts.open;
      if (opts.openNode) div.dataset.openNode = opts.openNode;
      if (opts.ofId) div.dataset.of = opts.ofId;
      if (opts.label) {
        div.setAttribute("aria-label", opts.label);
        const span = document.createElement("span");
        span.className = "sr-only";
        span.textContent = opts.label;
        div.appendChild(span);
      }
      Object.assign(div.style, {
        left: box.left + "px",
        top: box.top + "px",
        width: box.width + "px",
        height: box.height + "px",
      });
      hits.appendChild(div);
    };

    diagram.hits.edges.forEach((hitId, index) => {
      const rects = [...svg.querySelectorAll('[data-edge="' + index + '"]')].filter((g) => g.firstElementChild?.tagName === "rect");
      const box = measure(rects);
      if (!box) return;
      const edge = diagram.edges[index];
      const label = edge ? ((diagram.nodeLabels[edge.source] || edge.source) + " → " + (diagram.nodeLabels[edge.target] || edge.target) + (edge.label ? "：" + edge.label : "")) : hitId;
      appendHit(box, { id: hitId, className: "hit hit-edge", edgeIndex: index, label });
    });

    const headerGroups = new Map();
    for (const el of svg.querySelectorAll("[data-header]")) {
      const id = el.dataset.header;
      if (id && diagram.hits.nodes[id]) {
        headerGroups.set(id, [...(headerGroups.get(id) ?? []), el]);
      }
    }
    const leafGroups = new Map();
    for (const el of svg.querySelectorAll("[data-node]:not([data-frame])")) {
      const id = el.dataset.node;
      if (id && diagram.hits.nodes[id]) {
        leafGroups.set(id, [...(leafGroups.get(id) ?? []), el]);
      }
    }

    for (const [nodeId, elements] of headerGroups) {
      const box = measure(elements);
      if (!box) continue;
      const drill = drillByNode.get(nodeId);
      const label = diagram.nodeLabels[nodeId] || nodeId;
      appendHit(box, {
        id: diagram.hits.nodes[nodeId],
        className: "hit hit-node" + (drill ? " hit-drillable" : ""),
        nodeId,
        open: drill ? drill.diagram : null,
        openNode: drill ? drill.node : null,
        label,
      });
    }

    const coveredPills = new Set();
    for (const [nodeId, elements] of leafGroups) {
      const ownPills = pillEls.filter((p) => p.dataset.of === nodeId);
      for (const p of ownPills) coveredPills.add(p);
      const box = measure([...elements, ...ownPills]);
      if (!box) continue;
      const drill = drillByNode.get(nodeId);
      const label = diagram.nodeLabels[nodeId] || nodeId;
      appendHit(box, {
        id: diagram.hits.nodes[nodeId],
        className: "hit hit-node" + (drill ? " hit-drillable" : ""),
        nodeId,
        open: drill ? drill.diagram : null,
        openNode: drill ? drill.node : null,
        label,
      });
    }

    for (const pill of pillEls) {
      if (coveredPills.has(pill)) continue;
      const open = pill.dataset.open;
      if (!open || !byId.has(open)) continue;
      const box = measure([pill]);
      if (!box) continue;
      const target = byId.get(open);
      const ofId = pill.dataset.of || "";
      appendHit(box, {
        className: "hit hit-drill",
        open,
        openNode: pill.dataset.openNode || null,
        ofId,
        label: target ? "进入 " + target.title : open,
      });
    }
  }

  function renderCrumbs() {
    if (!current) {
      crumbs.innerHTML = "";
      return;
    }
    const chain = [];
    const seen = new Set();
    for (let at = current; at && !seen.has(at.id); at = at.parent ? byId.get(at.parent) : null) {
      seen.add(at.id);
      chain.unshift(at);
    }
    crumbs.innerHTML = chain.map((d, idx) => {
      const sep = idx > 0 ? CRUMB_SEP : "";
      if (idx === chain.length - 1) return sep + '<span class="crumb-here" title="' + escHtml(d.description || d.title) + '">' + escHtml(d.title) + "</span>";
      return sep + '<button type="button" class="crumb" data-crumb="' + escHtml(d.id) + '" title="' + escHtml(d.description || d.title) + '">' + escHtml(d.title) + "</button>";
    }).join("");
  }

  function renderTree(filterText) {
    const q = (filterText || "").trim().toLowerCase();
    searchWrap.classList.toggle("has-query", q.length > 0);
    const parts = [];
    for (const sec of site.sections) {
      const members = site.diagrams.filter((d) => d.section === sec.id);
      if (members.length === 0) continue;
      const inSec = new Set(members.map((d) => d.id));
      const children = new Map();
      const roots = [];
      for (const d of members) {
        if (d.parent && inSec.has(d.parent)) {
          children.set(d.parent, [...(children.get(d.parent) ?? []), d]);
        } else {
          roots.push(d);
        }
      }
      const matches = (d) => {
        if (!q) return true;
        if (d.title.toLowerCase().includes(q) || d.id.toLowerCase().includes(q) || d.description.toLowerCase().includes(q)) return true;
        return d.nodes.some((n) => n.toLowerCase().includes(q) || (d.nodeLabels[n] || "").toLowerCase().includes(q));
      };
      const hasMatchInSubtree = (d) => matches(d) || (children.get(d.id) ?? []).some(hasMatchInSubtree);
      const secRows = [];
      const visit = (d, depth) => {
        if (!hasMatchInSubtree(d)) return;
        const kids = children.get(d.id) ?? [];
        const hasKids = kids.length > 0;
        const isFolded = !q && folded.has(d.id);
        const active = current && current.id === d.id;
        const padLeft = 6 + depth * 14;
        const tip = d.description ? d.title + " — " + d.description : d.title;
        secRows.push(
          '<div class="tree-row"><button type="button" class="tree-item' + (active ? " active" : "") + '" data-nav="' + escHtml(d.id) + '" title="' + escHtml(tip) + '" style="padding-left:' + padLeft + 'px">' +
            '<span class="tree-fold' + (hasKids ? (isFolded ? " folded" : "") : " leaf") + '" data-fold="' + escHtml(d.id) + '">' + CHEVRON_SM + "</span>" +
            '<span class="tree-icon kind-' + escHtml(d.kind) + '">' + kindIcon(d.kind) + "</span>" +
            '<span class="tree-title">' + escHtml(d.title) + "</span>" +
          "</button></div>"
        );
        if (!isFolded) {
          for (const c of kids) visit(c, depth + 1);
        }
      };
      for (const r of roots) visit(r, 0);
      if (secRows.length > 0) {
        parts.push('<div class="sec-head">' + escHtml(sec.name) + "</div>" + secRows.join(""));
      }
    }
    treeEl.innerHTML = parts.join("");
  }

  function revealAncestors(diagram) {
    const seen = new Set();
    for (let at = diagram.parent ? byId.get(diagram.parent) : null; at && !seen.has(at.id); at = at.parent ? byId.get(at.parent) : null) {
      seen.add(at.id);
      folded.delete(at.id);
    }
  }

  function focusNodeInCurrent(nodeId, selectorOverride) {
    if (!current) return;
    if (current.content.kind === "svg") {
      const sel = selectorOverride || (current.hits.nodes[nodeId] ? "#" + CSS.escape(current.hits.nodes[nodeId]) : null);
      const hitEl = sel ? stage.querySelector(sel) : stage.querySelector('[data-node="' + CSS.escape(nodeId) + '"]');
      if (!hitEl) return;
      const rect = svgCanvas.getBoundingClientRect();
      const v = viewOf(current);
      const prevTransform = stage.style.transform;
      stage.style.transform = "none";
      const origin = stage.getBoundingClientRect();
      const targetRect = hitEl.getBoundingClientRect();
      stage.style.transform = prevTransform;
      const cx = targetRect.left - origin.left + targetRect.width / 2;
      const cy = targetRect.top - origin.top + targetRect.height / 2;
      views.set(current.id, {
        x: Math.round(rect.width / 2 - cx * v.scale),
        y: Math.round(rect.height / 2 - cy * v.scale),
        scale: v.scale,
      });
      applyTransform();
      hitEl.classList.add("hit-focused");
      setTimeout(() => hitEl.classList.remove("hit-focused"), 1800);
      return;
    }
    const sel = selectorOverride || (nodeId ? '[data-node="' + CSS.escape(nodeId) + '"]' : null);
    const el = sel ? sheetHost.querySelector(sel) : null;
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("node-flash");
    setTimeout(() => el.classList.remove("node-flash"), 1800);
  }

  function show(diagram, focusNode) {
    current = diagram;
    pinnedTarget = null;
    hoverTarget = null;
    hideTip();
    revealAncestors(diagram);
    routeInput.value = diagram.id;
    document.title = diagram.title + " · " + site.title;
    emptyEl.classList.add("hidden");

    if (diagram.content.kind === "svg") {
      sheetScroll.classList.add("hidden");
      svgCanvas.classList.remove("hidden");
      svgTools.classList.remove("hidden");
      stage.classList.remove("focus");
      stage.innerHTML = diagram.content.svg + '<div id="hits"></div>';
      buildSvgHits(diagram);
      if (views.has(diagram.id)) applyTransform();
      else fitSvg();
    } else {
      svgCanvas.classList.add("hidden");
      svgTools.classList.add("hidden");
      sheetScroll.classList.remove("hidden");
      sheetHost.innerHTML = '<div class="sheet">' + diagram.content.body + "</div>";
      sheetScroll.scrollTop = 0;
    }

    renderCrumbs();
    renderTree(searchInput.value);
    updateNavButtons();
    if (focusNode) focusNodeInCurrent(focusNode, null);
  }

  function go(id, node = null, mode = "push") {
    const diagram = byId.get(id) ?? byId.get("index") ?? site.diagrams[0];
    if (!diagram) {
      emptyEl.classList.remove("hidden");
      return;
    }
    if (mode === "push") {
      if (navIndex < 0 || navStack[navIndex]?.id !== diagram.id || navStack[navIndex]?.node !== node) {
        navStack.splice(navIndex + 1);
        navStack.push({ id: diagram.id, node });
        navIndex = navStack.length - 1;
      }
    } else if (mode === "replace") {
      if (navIndex < 0) {
        navStack.push({ id: diagram.id, node });
        navIndex = 0;
      } else {
        navStack[navIndex] = { id: diagram.id, node };
      }
    }
    const targetHash = formatHash(diagram.id, node);
    lastHash = targetHash;
    if (location.hash !== targetHash) {
      location.hash = targetHash;
    }
    show(diagram, node);
  }

  function hitTargetAt(clientX, clientY) {
    const el = document.elementFromPoint(clientX, clientY);
    if (!el || !stage.contains(el)) return null;
    const drillHit = el.closest(".hit-drill[data-open]");
    if (drillHit) {
      return { kind: "drill", open: drillHit.dataset.open, openNode: drillHit.dataset.openNode || null, of: drillHit.dataset.of || "" };
    }
    const nodeHit = el.closest(".hit-node[data-node]");
    if (nodeHit) {
      return { kind: "node", id: nodeHit.dataset.node, open: nodeHit.dataset.open || null, openNode: nodeHit.dataset.openNode || null };
    }
    const edgeHit = el.closest(".hit-edge[data-edge]");
    if (edgeHit) {
      return { kind: "edge", id: Number(edgeHit.dataset.edge), open: null, openNode: null };
    }
    const svgDrill = el.closest("g.drill[data-open], tspan.drill[data-open]");
    if (svgDrill && byId.has(svgDrill.dataset.open)) {
      return { kind: "drill", open: svgDrill.dataset.open, openNode: svgDrill.dataset.openNode || null, of: svgDrill.dataset.of || "" };
    }
    const svgNode = el.closest("[data-node]:not([data-frame]), [data-header]");
    if (svgNode) {
      const id = svgNode.dataset.header || svgNode.dataset.node;
      return { kind: "node", id, open: null, openNode: null };
    }
    const svgEdge = el.closest("[data-edge]");
    if (svgEdge) {
      return { kind: "edge", id: Number(svgEdge.dataset.edge), open: null, openNode: null };
    }
    return null;
  }

  svgCanvas.addEventListener("wheel", (e) => {
    if (!current || current.content.kind !== "svg") return;
    e.preventDefault();
    const r = svgCanvas.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) {
      zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
    } else {
      const v = viewOf(current);
      views.set(current.id, { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY });
      applyTransform();
    }
  }, { passive: false });

  svgCanvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !current || current.content.kind !== "svg" || e.target.closest("#svg-tools")) return;
    drag = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, moved: false, start: { ...viewOf(current) } };
  });

  svgCanvas.addEventListener("pointermove", (e) => {
    if (!current || current.content.kind !== "svg") return;
    if (drag) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) >= 4) {
        drag.moved = true;
        svgCanvas.classList.add("panning");
        hideTip();
        try { svgCanvas.setPointerCapture(drag.pointerId); } catch {}
      }
      if (drag.moved) {
        views.set(current.id, { ...drag.start, x: drag.start.x + dx, y: drag.start.y + dy });
        applyTransform();
        return;
      }
    }
    if (e.target.closest("#svg-tools")) {
      hoverTarget = null;
      hideTip();
      paintHighlight();
      return;
    }
    const t = hitTargetAt(e.clientX, e.clientY);
    hoverTarget = t;
    paintHighlight();
    if (t && t.open && byId.has(t.open)) {
      const dest = byId.get(t.open);
      showTip("进入 · " + dest.title, e.clientX, e.clientY);
    } else {
      hideTip();
    }
  });

  svgCanvas.addEventListener("pointerup", (e) => {
    const was = drag;
    drag = null;
    svgCanvas.classList.remove("panning");
    if (!was || was.moved || !current || current.content.kind !== "svg") return;
    const t = hitTargetAt(e.clientX, e.clientY);
    if (t && t.open && byId.has(t.open)) {
      go(t.open, t.openNode || null, "push");
      return;
    }
    if (t && (t.kind === "node" || t.kind === "edge")) {
      const same = pinnedTarget && pinnedTarget.kind === t.kind && pinnedTarget.id === t.id;
      pinnedTarget = same ? null : t;
    } else {
      pinnedTarget = null;
    }
    paintHighlight();
  });

  svgCanvas.addEventListener("pointerleave", () => {
    hoverTarget = null;
    hideTip();
    paintHighlight();
  });

  sheetHost.addEventListener("click", (e) => {
    if (e.target.closest("details, summary, a[href]")) return;
    const trigger = e.target.closest("[data-open]");
    if (!trigger) return;
    const open = trigger.dataset.open;
    if (!open || !byId.has(open)) return;
    e.preventDefault();
    go(open, trigger.dataset.openNode || null, "push");
  });

  crumbs.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-crumb]");
    if (!btn) return;
    go(btn.dataset.crumb, null, "push");
  });

  treeEl.addEventListener("click", (e) => {
    const foldBtn = e.target.closest("[data-fold]");
    if (foldBtn && !foldBtn.classList.contains("leaf")) {
      e.stopPropagation();
      const id = foldBtn.dataset.fold;
      if (folded.has(id)) folded.delete(id);
      else folded.add(id);
      renderTree(searchInput.value);
      return;
    }
    const item = e.target.closest("[data-nav]");
    if (!item) return;
    go(item.dataset.nav, null, "push");
  });

  navToggle.addEventListener("click", () => setNavOpen(app.classList.contains("nav-closed")));
  backBtn.addEventListener("click", () => {
    if (navIndex <= 0) return;
    navIndex--;
    const entry = navStack[navIndex];
    go(entry.id, entry.node, "history");
  });
  fwdBtn.addEventListener("click", () => {
    if (navIndex < 0 || navIndex >= navStack.length - 1) return;
    navIndex++;
    const entry = navStack[navIndex];
    go(entry.id, entry.node, "history");
  });
  $("zoomIn").addEventListener("click", () => zoomCenter(1.25));
  $("zoomOut").addEventListener("click", () => zoomCenter(0.8));
  zoomResetBtn.addEventListener("click", () => {
    if (!current || current.content.kind !== "svg") return;
    const r = svgCanvas.getBoundingClientRect();
    const v = viewOf(current);
    zoomAt(1 / v.scale, r.width / 2, r.height / 2);
  });
  $("fit").addEventListener("click", fitSvg);
  $("download").addEventListener("click", () => {
    if (!current || current.content.kind !== "svg") return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([current.content.svg], { type: "image/svg+xml" }));
    a.download = current.id.replace(/[:/]/g, "-") + ".svg";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });

  searchInput.addEventListener("input", () => renderTree(searchInput.value));

  window.addEventListener("hashchange", () => {
    if (location.hash === lastHash) return;
    const { id, node } = parseRouteHash(location.hash);
    if (!id || !byId.has(id)) return;
    go(id, node, "push");
  });

  routeInput.addEventListener("change", () => {
    const restored = routeInput.value;
    if (restored && byId.has(restored) && (!current || current.id !== restored)) {
      go(restored, null, "replace");
    }
  });

  navInput.addEventListener("change", () => {
    setNavOpen(navInput.value !== "closed");
  });

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object" || data.type !== "ryugi-preview:scroll-to") return;
    const selector = typeof data.selector === "string" ? data.selector : "";
    if (!selector) return;
    if (current) {
      const local = (current.content.kind === "svg" ? stage : sheetHost).querySelector(selector);
      if (local) {
        focusNodeInCurrent(null, selector);
        return;
      }
    }
    const candidates = selectorIndex.get(selector);
    if (candidates && candidates.length === 1 && byId.has(candidates[0])) {
      go(candidates[0], null, "push");
      requestAnimationFrame(() => focusNodeInCurrent(null, selector));
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) {
      if (e.key === "Escape") {
        searchInput.value = "";
        renderTree("");
        searchInput.blur();
      }
      return;
    }
    if (e.key === "/") {
      e.preventDefault();
      if (app.classList.contains("nav-closed")) setNavOpen(true);
      searchInput.focus();
      searchInput.select();
    } else if (e.key === "b" || e.key === "B") {
      setNavOpen(app.classList.contains("nav-closed"));
    } else if (e.key === "f" || e.key === "F") {
      fitSvg();
    } else if (e.key === "=" || e.key === "+") {
      zoomCenter(1.25);
    } else if (e.key === "-") {
      zoomCenter(0.8);
    } else if (e.key === "0") {
      if (current && current.content.kind === "svg") {
        const r = svgCanvas.getBoundingClientRect();
        const v = viewOf(current);
        zoomAt(1 / v.scale, r.width / 2, r.height / 2);
      }
    } else if (e.key === "Escape") {
      pinnedTarget = null;
      paintHighlight();
    } else if (e.altKey && e.key === "ArrowLeft") {
      e.preventDefault();
      backBtn.click();
    } else if (e.altKey && e.key === "ArrowRight") {
      e.preventDefault();
      fwdBtn.click();
    }
  });

  window.addEventListener("resize", () => {
    if (current && current.content.kind === "svg" && !views.has(current.id)) fitSvg();
  });

  updateStatus();
  const initialHash = parseRouteHash(location.hash);
  const initialId = (initialHash.id && byId.has(initialHash.id))
    ? initialHash.id
    : (routeInput.value && byId.has(routeInput.value))
      ? routeInput.value
      : (byId.has("index") ? "index" : (site.diagrams[0]?.id ?? null));
  if (initialId) go(initialId, initialHash.node, "replace");
  else emptyEl.classList.remove("hidden");
})();
`;

export function projectViewer(title: string, allDiagrams: readonly SiteDiagram[], state: BuildState): ViewerBundle {
  const diagrams = allDiagrams.filter((d) => d.audience !== "review");
  const byId = new Map(diagrams.map((d) => [d.id, d]));
  const sectionOfDiagram = new Map(diagrams.map((d) => [d.id, sectionOf(rootOf(d, byId).kind)]));
  const sections = SECTIONS
    .filter((sec) => diagrams.some((d) => sectionOfDiagram.get(d.id) === sec))
    .map((sec) => ({ id: sec, name: sectionName(sec) }));

  const serialized: SerializedDiagram[] = [];
  const entries: ViewerEntry[] = [];
  for (const d of diagrams) {
    const sec = sectionOfDiagram.get(d.id)!;
    const content: SerializedDiagram["content"] = d.content.kind === "svg"
      ? { kind: "svg", width: d.content.svg.width, height: d.content.svg.height, svg: d.content.svg.svg }
      : { kind: "html", width: d.content.html.width, body: d.content.html.body };
    serialized.push({
      id: d.id,
      section: sec,
      kind: d.kind,
      title: d.title,
      description: d.description,
      parent: d.parent,
      nodes: d.nodes,
      nodeLabels: d.nodeLabels ?? {},
      edges: d.edges,
      hits: hitIds(d),
      content,
    });
    entries.push({
      diagram: d.id,
      route: `#/${encodeURIComponent(d.id)}`,
      section: sec,
      title: d.title,
      parent: d.parent,
    });
  }

  const payload: SerializedSite = { title, state, sections, diagrams: serialized };
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>${HTML_SHEET_CSS}
${SHELL_CSS}</style>
</head>
<body>
<input type="hidden" id="ssot-route" value="">
<input type="hidden" id="ssot-nav" value="open">
<div id="app">
  <header id="topbar">
    <button type="button" class="icon-btn" id="navToggle" title="收起或展开侧栏 (B)" aria-label="收起或展开侧栏"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="1.75" y="2.5" width="12.5" height="11" rx="2"/><path d="M5.75 2.5v11"/></svg></button>
    <div class="tool-group">
      <button type="button" class="icon-btn" id="backBtn" title="返回 (Alt+←)" aria-label="返回" disabled><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.75 3.75L5.5 8l4.25 4.25"/></svg></button>
      <button type="button" class="icon-btn" id="fwdBtn" title="前进 (Alt+→)" aria-label="前进" disabled><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.25 3.75L10.5 8l-4.25 4.25"/></svg></button>
    </div>
    <span class="v-sep"></span>
    <div id="crumbs"></div>
    <div id="status"><span class="dot"></span><span id="statusText">准备中</span></div>
  </header>
  <aside id="sidebar">
    <div class="sidebar-search" id="searchWrap">
      <span class="search-icon"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="7.25" cy="7.25" r="4.75"/><path d="M10.75 10.75L14 14"/></svg></span>
      <input id="search" type="search" placeholder="搜索" autocomplete="off">
      <kbd class="search-kbd">/</kbd>
    </div>
    <div id="tree"></div>
  </aside>
  <main id="viewport">
    <div id="svg-canvas">
      <div id="stage"></div>
      <div id="svg-tools">
        <button type="button" class="dock-btn" id="zoomOut" title="缩小 (-)" aria-label="缩小"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M3.5 8h9"/></svg></button>
        <button type="button" class="dock-btn dock-pct" id="zoomReset" title="实际大小 (0)">100%</button>
        <button type="button" class="dock-btn" id="zoomIn" title="放大 (+)" aria-label="放大"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M8 3.5v9M3.5 8h9"/></svg></button>
        <span class="dock-sep"></span>
        <button type="button" class="dock-btn" id="fit" title="适应窗口 (F)" aria-label="适应窗口"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6V3.5a1 1 0 0 1 1-1H6M10 2.5h2.5a1 1 0 0 1 1 1V6M13.5 10v2.5a1 1 0 0 1-1 1H10M6 13.5H3.5a1 1 0 0 1-1-1V10"/></svg></button>
        <button type="button" class="dock-btn" id="download" title="下载 SVG" aria-label="下载 SVG"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.5v7.5M5 7.25L8 10.25l3-3M2.75 12.75h10.5"/></svg></button>
      </div>
    </div>
    <div id="sheet-scroll" class="hidden">
      <div id="sheet-host"></div>
    </div>
    <div id="empty" class="hidden">暂无可显示的图</div>
  </main>
</div>
<div id="drill-tip"></div>
<script type="application/json" id="ssot-data">${safeJson(payload)}</script>
<script>${CLIENT_JS}</script>
</body>
</html>
`;

  return { html, entries };
}
