import { type Diagnostic, type Severity, type Subject, assertNever, carrierOf } from "./diag";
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

interface HitMap {
  readonly nodes: Readonly<Record<string, string>>;
  readonly edges: readonly string[];
}

interface SerializedDiagnostic {
  readonly severity: Severity;
  readonly rule: string;
  readonly carrier: string;
  readonly subject: string;
  readonly location: string | null;
  readonly message: string;
  readonly diagramId: string | null;
  readonly nodeId: string | null;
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
  readonly state: { readonly kind: "ok" | "failed"; readonly diagnostics: number };
  readonly diagnostics: readonly SerializedDiagnostic[];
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

function subjectLabel(s: Subject): string {
  switch (s.kind) {
    case "element": return s.fqn;
    case "elements": return s.fqns.join(", ");
    case "behavior": return s.module;
    case "relation": return `${s.source} → ${s.target}`;
    case "view": return s.id;
    case "global": return "全局";
    default: return assertNever(s);
  }
}

function resolveDiagnosticTarget(
  d: Diagnostic,
  byId: ReadonlyMap<string, SiteDiagram>,
  diagrams: readonly SiteDiagram[],
): { readonly diagramId: string | null; readonly nodeId: string | null } {
  const s = d.subject;
  switch (s.kind) {
    case "view":
      return { diagramId: byId.has(s.id) ? s.id : null, nodeId: null };
    case "behavior": {
      const id = `wiring:${s.module}`;
      return { diagramId: byId.has(id) ? id : (byId.has("wirings") ? "wirings" : null), nodeId: null };
    }
    case "element": {
      const contract = diagrams.find((x) => x.kind === "contract" && x.description === s.fqn);
      if (contract && carrierOf(d) === "vdm") return { diagramId: contract.id, nodeId: null };
      const host = diagrams.find((x) => (x.kind === "view" || x.kind === "deployment") && x.nodes.includes(s.fqn));
      if (host) return { diagramId: host.id, nodeId: s.fqn };
      if (contract) return { diagramId: contract.id, nodeId: null };
      return { diagramId: null, nodeId: null };
    }
    case "elements": {
      for (const fqn of s.fqns) {
        const host = diagrams.find((x) => (x.kind === "view" || x.kind === "deployment") && x.nodes.includes(fqn));
        if (host) return { diagramId: host.id, nodeId: fqn };
      }
      return { diagramId: null, nodeId: null };
    }
    case "relation": {
      const host = diagrams.find((x) => (x.kind === "view" || x.kind === "deployment") && x.nodes.includes(s.source) && x.nodes.includes(s.target));
      return { diagramId: host ? host.id : null, nodeId: host ? s.source : null };
    }
    case "global":
      return { diagramId: null, nodeId: null };
    default:
      return assertNever(s);
  }
}

function serializeDiagnostics(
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
        subject: subjectLabel(d.subject),
        location,
        message: d.message,
        diagramId: target.diagramId,
        nodeId: target.nodeId,
      };
    });
}

const SHELL_CSS = `
:root {
  --shell-bg: #f7f7f8;
  --shell-surface: #ffffff;
  --shell-raised: #eff0f2;
  --shell-ink: #171717;
  --shell-secondary: #4a4a52;
  --shell-muted: #5c5c66;
  --shell-line: rgba(23, 23, 23, 0.09);
  --shell-line-strong: rgba(23, 23, 23, 0.18);
  --shell-accent: #1d5bbf;
  --shell-accent-soft: #eff6ff;
  --shell-contract: #c2410c;
  --shell-hot: #c2410c;
  --shell-warn: #b45309;
  --shell-warn-soft: #fffbeb;
  --shell-bad: #b91c1c;
  --shell-bad-soft: #fef2f2;
  --shell-ok: #15803d;
  --shell-ease: cubic-bezier(0.22, 1, 0.36, 1);
  --shell-font: "IBM Plex Sans", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", -apple-system, BlinkMacSystemFont, sans-serif;
  --shell-mono: "IBM Plex Mono", "SF Mono", "Menlo", "Consolas", monospace;
}
*, *::before, *::after { box-sizing: border-box; }
::selection { background: rgba(29, 91, 191, 0.16); color: var(--shell-ink); }
input { caret-color: var(--shell-accent); }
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
#tree, #sheet-scroll, #diag-list {
  scrollbar-width: thin;
  scrollbar-color: rgba(23, 23, 23, 0.18) transparent;
}
#tree::-webkit-scrollbar, #sheet-scroll::-webkit-scrollbar, #diag-list::-webkit-scrollbar { width: 6px; height: 6px; }
#tree::-webkit-scrollbar-thumb, #sheet-scroll::-webkit-scrollbar-thumb, #diag-list::-webkit-scrollbar-thumb {
  background: rgba(23, 23, 23, 0.18);
  border-radius: 99px;
}
#app {
  display: grid;
  grid-template-columns: 256px minmax(0, 1fr);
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
#nav-backdrop {
  display: none;
  position: fixed;
  inset: 44px 0 0 0;
  background: rgba(23, 23, 23, 0.24);
  z-index: 30;
}
@media (max-width: 860px) {
  #app {
    grid-template-columns: 0 minmax(0, 1fr);
  }
  #sidebar {
    position: fixed;
    top: 44px;
    left: 0;
    bottom: 0;
    width: min(280px, 84vw);
    z-index: 35;
    box-shadow: 4px 0 24px rgba(0, 0, 0, 0.14);
  }
  #app:not(.nav-closed) #nav-backdrop {
    display: block;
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
  z-index: 25;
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
.crumb-origin:focus-visible,
.tree-item:focus-visible,
.tree-fold:focus-visible,
.dock-btn:focus-visible,
#status:focus-visible,
.banner-btn:focus-visible,
.diag-jump:focus-visible,
.clear-search-btn:focus-visible,
.hit:focus-visible {
  outline: 2px solid var(--shell-accent);
  outline-offset: 2px;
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
.crumb-origin {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  background: var(--shell-accent-soft);
  color: var(--shell-accent);
  padding: 3px 8px;
  margin-right: 4px;
  border-radius: 6px;
  font: 500 12px/1.3 var(--shell-font);
  cursor: pointer;
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 0 0 auto;
  transition: background-color .14s var(--shell-ease);
}
.crumb-origin:hover {
  background: rgba(29, 91, 191, 0.14);
}
.crumb {
  border: 0;
  background: transparent;
  padding: 4px 6px;
  border-radius: 6px;
  color: var(--shell-muted);
  font: 400 13px/1.2 var(--shell-font);
  cursor: pointer;
  max-width: 180px;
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
  color: rgba(23, 23, 23, 0.30);
  flex: 0 0 auto;
}
.crumb-here {
  padding: 4px 6px;
  font-weight: 500;
  color: var(--shell-ink);
  overflow: hidden;
  text-overflow: ellipsis;
}
.crumb-ellipsis {
  padding: 4px 4px;
  color: var(--shell-muted);
}
#status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 9px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  font: 500 12px/1.3 var(--shell-font);
  color: var(--shell-muted);
  white-space: nowrap;
  flex: 0 0 auto;
  cursor: pointer;
  transition: background-color .14s var(--shell-ease), color .14s var(--shell-ease), border-color .14s var(--shell-ease);
}
#status:hover {
  background: var(--shell-raised);
  color: var(--shell-ink);
}
#status .dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--shell-ok);
  flex: 0 0 auto;
}
#status.has-warn .dot { background: var(--shell-warn); }
#status.has-info .dot { background: var(--shell-accent); }
#status.failed {
  background: var(--shell-bad-soft);
  border-color: rgba(185, 28, 28, 0.24);
  color: var(--shell-bad);
}
#status.failed .dot { background: var(--shell-bad); }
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
  box-shadow: 0 0 0 2px rgba(29, 91, 191, 0.12);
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
  font: 500 11px/1.3 var(--shell-mono);
  pointer-events: none;
}
.sidebar-search.has-query .search-kbd {
  display: none;
}
#search-meta {
  display: none;
  align-items: center;
  justify-content: space-between;
  padding: 2px 12px 6px;
  font-size: 12px;
  color: var(--shell-muted);
}
#search-meta.visible {
  display: flex;
}
.clear-search-btn {
  border: 0;
  background: transparent;
  color: var(--shell-accent);
  font: 500 12px/1.3 var(--shell-font);
  cursor: pointer;
  padding: 2px 4px;
  border-radius: 4px;
}
.clear-search-btn:hover {
  background: var(--shell-accent-soft);
}
#tree {
  flex: 1 1 auto;
  overflow: auto;
  padding: 2px 0 96px;
}
.tree-empty {
  padding: 28px 16px;
  text-align: center;
  color: var(--shell-muted);
  font-size: 13px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.sec-head {
  padding: 16px 16px 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--shell-muted);
}
.sec-head:first-child {
  padding-top: 8px;
}
.tree-row {
  display: flex;
  align-items: center;
  padding: 1px 8px;
  gap: 2px;
}
.tree-fold {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 24px;
  padding: 0;
  border: 0;
  flex: 0 0 20px;
  background: transparent;
  color: var(--shell-muted);
  border-radius: 5px;
  cursor: pointer;
  transition: transform .14s var(--shell-ease), background-color .12s var(--shell-ease), color .12s var(--shell-ease);
}
.tree-fold:hover {
  background: rgba(23, 23, 23, 0.07);
  color: var(--shell-ink);
}
.tree-fold.folded svg {
  transform: rotate(-90deg);
}
.tree-fold-spacer {
  display: inline-block;
  width: 20px;
  height: 24px;
  flex: 0 0 20px;
}
.tree-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 1 1 auto;
  min-width: 0;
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
#route-notice {
  position: absolute;
  top: 12px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 22;
  display: none;
  align-items: center;
  gap: 10px;
  padding: 7px 12px;
  border-radius: 8px;
  background: var(--shell-surface);
  border: 1px solid var(--shell-line-strong);
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.08);
  font-size: 12.5px;
  color: var(--shell-ink);
  max-width: calc(100% - 32px);
}
#route-notice.visible {
  display: inline-flex;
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
#scale-banner, #pin-bar {
  position: absolute;
  top: 12px;
  z-index: 16;
  display: none;
  align-items: center;
  gap: 8px;
  padding: 5px 10px;
  border-radius: 8px;
  background: var(--shell-surface);
  border: 1px solid var(--shell-line);
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.06);
  font-size: 12px;
  color: var(--shell-secondary);
}
#scale-banner { left: 12px; max-width: calc(100% - 24px); flex-wrap: wrap; }
#scale-banner.visible { display: inline-flex; }
#pin-bar { left: 50%; transform: translateX(-50%); }
#pin-bar.visible { display: inline-flex; }
@media (max-width: 1120px) {
  #scale-banner { top: 54px; }
  #pin-bar { top: 54px; }
}
.banner-btn {
  border: 0;
  border-radius: 5px;
  background: var(--shell-raised);
  color: var(--shell-ink);
  font: 500 12px/1.3 var(--shell-font);
  padding: 3px 8px;
  cursor: pointer;
}
.banner-btn:hover {
  background: rgba(23, 23, 23, 0.12);
}
.banner-btn.accent {
  background: var(--shell-accent-soft);
  color: var(--shell-accent);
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
#stage [data-edge].hot path[stroke="#52525b"],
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
  filter: brightness(.92);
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
  box-shadow: 0 0 0 2px rgba(29, 91, 191, 0.48);
  background: rgba(29, 91, 191, 0.04);
}
.hit-node:not(.hit-drillable):hover, .hit-edge:hover {
  cursor: pointer;
  box-shadow: 0 0 0 1.5px rgba(194, 65, 12, 0.4);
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
@media (max-width: 1120px) {
  #svg-tools {
    top: 12px;
    right: 12px;
    bottom: auto;
  }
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
  font-size: 12px;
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
  padding-bottom: 148px;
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
#help-popover {
  position: fixed;
  top: 50px;
  right: 12px;
  z-index: 45;
  width: 284px;
  display: none;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border-radius: 10px;
  background: var(--shell-surface);
  border: 1px solid var(--shell-line-strong);
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.12);
  font-size: 12.5px;
  color: var(--shell-secondary);
}
#help-popover.open {
  display: flex;
}
.help-title {
  margin: 0 0 2px;
  font-size: 13px;
  font-weight: 600;
  color: var(--shell-ink);
}
.help-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.help-kbd {
  font-family: var(--shell-mono);
  font-size: 11.5px;
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--shell-raised);
  color: var(--shell-ink);
  border: 1px solid var(--shell-line);
}
#drawer-backdrop {
  display: none;
  position: fixed;
  inset: 0;
  background: rgba(23, 23, 23, 0.22);
  z-index: 42;
}
#drawer-backdrop.open {
  display: block;
}
#diag-drawer {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  width: min(440px, 100vw);
  z-index: 46;
  display: none;
  flex-direction: column;
  background: var(--shell-surface);
  border-left: 1px solid var(--shell-line-strong);
  box-shadow: -8px 0 28px rgba(0, 0, 0, 0.12);
}
#diag-drawer.open {
  display: flex;
}
.diag-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--shell-line);
}
.diag-head h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--shell-ink);
}
.diag-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--shell-line);
  background: var(--shell-bg);
}
.diag-fail-note {
  margin: 12px 16px 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--shell-bad-soft);
  color: var(--shell-bad);
  font-size: 12.5px;
  line-height: 1.5;
}
#diag-list {
  flex: 1 1 auto;
  overflow: auto;
  padding: 12px 16px 32px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.diag-item {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--shell-bg);
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12.5px;
}
.diag-item.sev-error { background: var(--shell-bad-soft); }
.diag-item.sev-warning { background: var(--shell-warn-soft); }
.diag-item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.diag-rule {
  font-family: var(--shell-mono);
  font-size: 12px;
  font-weight: 600;
  color: var(--shell-ink);
}
.diag-sev-error { color: var(--shell-bad); font-weight: 600; }
.diag-sev-warning { color: var(--shell-warn); font-weight: 600; }
.diag-sev-info { color: var(--shell-accent); font-weight: 600; }
.diag-msg {
  color: var(--shell-ink);
  line-height: 1.5;
  overflow-wrap: break-word;
}
.diag-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--shell-muted);
}
.diag-jump {
  border: 0;
  background: var(--shell-surface);
  color: var(--shell-accent);
  font: 500 12px/1.3 var(--shell-font);
  padding: 3px 8px;
  border-radius: 5px;
  cursor: pointer;
}
.diag-jump:hover {
  background: var(--shell-accent-soft);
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
@media (prefers-reduced-motion: reduce) {
  .icon-btn, .crumb, .crumb-origin, #status, .tree-fold, .tree-item, .dock-btn, .hit,
  #stage [data-node]:not([data-frame]), #stage [data-edge], #stage [data-header] {
    transition: none;
  }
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
  const navBackdrop = $("nav-backdrop");
  const backBtn = $("backBtn");
  const fwdBtn = $("fwdBtn");
  const crumbs = $("crumbs");
  const svgTools = $("svg-tools");
  const zoomResetBtn = $("zoomReset");
  const statusEl = $("status");
  const statusText = $("statusText");
  const helpBtn = $("helpBtn");
  const helpPopover = $("help-popover");
  const drawerBackdrop = $("drawer-backdrop");
  const diagDrawer = $("diag-drawer");
  const diagClose = $("diagClose");
  const diagSummary = $("diag-summary");
  const diagFailNote = $("diag-fail-note");
  const diagList = $("diag-list");
  const searchWrap = $("searchWrap");
  const searchInput = $("search");
  const searchMeta = $("search-meta");
  const searchCount = $("search-count");
  const searchClear = $("searchClear");
  const treeEl = $("tree");
  const svgCanvas = $("svg-canvas");
  const stage = $("stage");
  const scaleBanner = $("scale-banner");
  const scaleBannerText = $("scale-banner-text");
  const scale100Btn = $("scale100Btn");
  const scaleBannerClose = $("scaleBannerClose");
  const pinBar = $("pin-bar");
  const pinBarText = $("pin-bar-text");
  const clearPinBtn = $("clearPinBtn");
  const routeNotice = $("route-notice");
  const routeNoticeText = $("route-notice-text");
  const routeNoticeClose = $("routeNoticeClose");
  const sheetScroll = $("sheet-scroll");
  const sheetHost = $("sheet-host");
  const drillTip = $("drill-tip");
  const emptyEl = $("empty");
  const routeInput = $("ssot-route");
  const navInput = $("ssot-nav");

  const views = new Map();
  const folded = new Set();
  const dismissedScaleBanner = new Set();
  const navStack = [];
  let navIndex = -1;
  let current = null;
  let lastHash = "";
  let pinnedTarget = null;
  let hoverTarget = null;
  let crossOrigin = null;
  let drag = null;
  let resizeRaf = 0;
  let firstMatch = null;

  const isNarrow = () => window.innerWidth <= 860;
  const reducedMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const CHEVRON_SM = '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 6.25L8 9.75l3.5-3.5"/></svg>';
  const CRUMB_SEP = '<span class="crumb-sep" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.25 4.25L10 8l-3.75 3.75"/></svg></span>';

  function kindIcon(kind) {
    switch (kind) {
      case "view":
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="5" height="4.5" rx="1"/><rect x="9" y="2.5" width="5" height="4.5" rx="1"/><rect x="5.5" y="9.5" width="5" height="4" rx="1"/><path d="M4.5 7v1.25h7V7M8 8.25V9.5"/></svg>';
      case "deployment":
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><rect x="2.25" y="2.5" width="11.5" height="4.5" rx="1.2"/><rect x="2.25" y="9" width="11.5" height="4.5" rx="1.2"/><circle cx="4.75" cy="4.75" r=".6" fill="currentColor"/><circle cx="4.75" cy="11.25" r=".6" fill="currentColor"/></svg>';
      case "layers":
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.25L2 5.5 8 8.75 14 5.5 8 2.25z"/><path d="M2 8.5l6 3.25 6-3.25"/><path d="M2 11.25l6 3.25 6-3.25"/></svg>';
      case "contract":
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.25l5 2v3.6c0 2.95-2.1 5.15-5 5.9-2.9-.75-5-2.95-5-5.9v-3.6l5-2z"/></svg>';
      case "examples":
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5"/><path d="M2.5 6.25h11M6.25 6.25v7.25"/></svg>';
      case "wirings":
      case "wiring":
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="4" cy="4" r="1.75"/><circle cx="12" cy="4" r="1.75"/><circle cx="8" cy="12" r="1.75"/><path d="M4 5.75v1.5c0 1.25 1 2 2.5 2.5M12 5.75v1.5c0 1.25-1 2-2.5 2.5"/></svg>';
      case "trace":
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4h11M2.5 8h7.5M2.5 12h11"/><circle cx="12" cy="8" r="1.4"/></svg>';
      default:
        return '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="2"/></svg>';
    }
  }

  function sidebarLabel(d, hasParentInSec) {
    if (d.kind === "contract") return d.title.replace(/^契约规则 · /, "");
    if (d.kind === "examples") return hasParentInSec ? "场景举例" : d.title.replace(/^场景举例 · /, "");
    if (d.kind === "wiring") return d.title.replace(/^流程与底线 · /, "");
    if (d.kind === "trace") return d.title.replace(/^违例故事板 · /, "违例 · ").replace(/^场景故事板 · /, "场景 · ");
    return d.title;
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
    const items = site.diagnostics || [];
    const errors = items.filter((d) => d.severity === "error").length;
    const warnings = items.filter((d) => d.severity === "warning").length;
    const infos = items.filter((d) => d.severity === "info").length;
    if (site.state.kind === "failed") {
      statusEl.className = "failed";
      statusText.textContent = "构建失败 · " + site.state.diagnostics + " 条诊断";
      statusEl.title = "点击查看失败诊断；当前保留上一次成功的 " + count + " 张图";
    } else if (site.state.diagnostics > 0) {
      statusEl.className = errors > 0 ? "failed" : warnings > 0 ? "has-warn" : "has-info";
      const breakdown = [
        errors > 0 ? errors + " 错" : "",
        warnings > 0 ? warnings + " 警" : "",
        infos > 0 ? infos + " 提示" : "",
      ].filter(Boolean).join(" / ");
      statusText.textContent = breakdown ? count + " 张图 · " + breakdown : count + " 张图 · " + site.state.diagnostics + " 条诊断";
      statusEl.title = "点击打开诊断面板查看全部 " + site.state.diagnostics + " 条诊断";
    } else {
      statusEl.className = "";
      statusText.textContent = count + " 张图 · 0 诊断";
      statusEl.title = "全部检查通过，点击查看诊断面板";
    }
  }

  function renderDiagnostics() {
    const items = site.diagnostics || [];
    const errors = items.filter((d) => d.severity === "error").length;
    const warnings = items.filter((d) => d.severity === "warning").length;
    const infos = items.filter((d) => d.severity === "info").length;
    diagSummary.innerHTML =
      '<span class="badge ' + (errors > 0 ? "badge-danger" : "badge-neutral") + '">错误 ' + errors + "</span>" +
      '<span class="badge ' + (warnings > 0 ? "badge-contract" : "badge-neutral") + '">警告 ' + warnings + "</span>" +
      '<span class="badge ' + (infos > 0 ? "badge-behavior" : "badge-neutral") + '">提示 ' + infos + "</span>";
    if (site.state.kind === "failed") {
      diagFailNote.style.display = "block";
      diagFailNote.textContent = "最近一次构建失败，画布保留上一次成功的 " + site.diagrams.length + " 张图。修复下方错误并保存设计文件后，ssot serve 将自动重画。";
    } else {
      diagFailNote.style.display = "none";
    }
    if (items.length === 0) {
      diagList.innerHTML = '<div class="tree-empty">当前构建没有诊断问题。</div>';
      return;
    }
    const sevName = (s) => s === "error" ? "错误" : s === "warning" ? "警告" : "提示";
    diagList.innerHTML = items.map((d) => {
      const jump = d.diagramId && byId.has(d.diagramId)
        ? '<button type="button" class="diag-jump" data-diag-open="' + escHtml(d.diagramId) + '"' + (d.nodeId ? ' data-diag-node="' + escHtml(d.nodeId) + '"' : "") + '>定位 →</button>'
        : "";
      return '<div class="diag-item sev-' + escHtml(d.severity) + '">' +
        '<div class="diag-item-top">' +
          '<span class="diag-sev-' + escHtml(d.severity) + '">' + sevName(d.severity) + "</span>" +
          '<span class="diag-rule">' + escHtml(d.carrier + "/" + d.rule) + "</span>" +
        "</div>" +
        '<div class="diag-msg">' + escHtml(d.message) + "</div>" +
        '<div class="diag-foot">' +
          '<span>' + escHtml(d.subject + (d.location ? " · " + d.location : "")) + "</span>" +
          jump +
        "</div>" +
      "</div>";
    }).join("");
  }

  function setDiagOpen(open) {
    if (open) {
      renderDiagnostics();
      setHelpOpen(false);
    }
    diagDrawer.classList.toggle("open", open);
    drawerBackdrop.classList.toggle("open", open);
    statusEl.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function setHelpOpen(open) {
    helpPopover.classList.toggle("open", open);
    helpBtn.setAttribute("aria-expanded", open ? "true" : "false");
  }

  function showRouteNotice(msg) {
    routeNoticeText.textContent = msg;
    routeNotice.classList.add("visible");
  }

  function hideRouteNotice() {
    routeNotice.classList.remove("visible");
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
    navToggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (!isNarrow() && current && current.content.kind === "svg") {
      const nextLeft = svgCanvas.getBoundingClientRect().left;
      const shift = prevLeft - nextLeft;
      for (const [id, v] of views) views.set(id, { ...v, x: v.x + shift });
      applyTransform();
    }
  }

  function viewOf(d) {
    return views.get(d.id) ?? { x: 28, y: 28, scale: 1, manual: false };
  }

  function updateScaleBanner(scale) {
    if (!current || current.content.kind !== "svg" || dismissedScaleBanner.has(current.id) || scale >= 0.55) {
      scaleBanner.classList.remove("visible");
      return;
    }
    scaleBannerText.textContent = "已缩放到 " + Math.round(scale * 100) + "% · 滚轮平移 / ⌘+滚轮缩放";
    scaleBanner.classList.add("visible");
  }

  function applyTransform() {
    if (!current || current.content.kind !== "svg") return;
    const v = viewOf(current);
    stage.style.transform = "translate(" + v.x + "px," + v.y + "px) scale(" + v.scale + ")";
    const pct = Math.round(v.scale * 100);
    zoomResetBtn.textContent = pct + "%";
    zoomResetBtn.setAttribute("aria-label", "当前缩放 " + pct + "%，点击重置为 100%");
    updateScaleBanner(v.scale);
  }

  function fitSvg() {
    if (!current || current.content.kind !== "svg") return;
    const rect = svgCanvas.getBoundingClientRect();
    const w = current.content.width;
    const h = current.content.height;
    if (rect.width <= 0 || rect.height <= 0 || w <= 0 || h <= 0) return;
    const padX = 28;
    const medium = window.innerWidth <= 1120;
    let padTop = medium ? 60 : 28;
    const padBottom = 132;
    let scale = Math.min(1, Math.max(0.1, Math.min((rect.width - padX * 2) / w, (rect.height - padTop - padBottom) / h)));
    if (scale < 0.55 && !dismissedScaleBanner.has(current.id)) {
      padTop = medium ? 104 : 60;
      scale = Math.min(1, Math.max(0.1, Math.min((rect.width - padX * 2) / w, (rect.height - padTop - padBottom) / h)));
    }
    const x = Math.round((rect.width - w * scale) / 2);
    const y = Math.round(padTop + Math.max(0, (rect.height - padTop - padBottom - h * scale) / 2));
    views.set(current.id, { x, y, scale, manual: false });
    applyTransform();
  }

  function zoomAt(factor, cx, cy) {
    if (!current || current.content.kind !== "svg") return;
    const v = viewOf(current);
    const next = Math.min(3, Math.max(0.1, v.scale * factor));
    const ratio = next / v.scale;
    views.set(current.id, {
      x: cx - (cx - v.x) * ratio,
      y: cy - (cy - v.y) * ratio,
      scale: next,
      manual: true,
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

  function targetDisplayLabel(t) {
    if (!t || !current) return "";
    if (t.kind === "node") return current.nodeLabels[t.id] || t.id;
    if (t.kind === "edge") {
      const e = current.edges[t.id];
      if (!e) return "";
      const s = current.nodeLabels[e.source] || e.source;
      const d = current.nodeLabels[e.target] || e.target;
      return s + " → " + d;
    }
    return "";
  }

  function updatePinBar() {
    if (!current || current.content.kind !== "svg" || !pinnedTarget) {
      pinBar.classList.remove("visible");
      return;
    }
    pinBarText.textContent = "已聚焦：" + targetDisplayLabel(pinnedTarget);
    pinBar.classList.add("visible");
  }

  function clearFocusedHit() {
    for (const el of stage.querySelectorAll(".hit-focused")) el.classList.remove("hit-focused");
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
    updatePinBar();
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
      div.setAttribute("role", "button");
      div.setAttribute("tabindex", "0");
      if (opts.nodeId) div.dataset.node = opts.nodeId;
      if (opts.edgeIndex !== undefined) div.dataset.edge = String(opts.edgeIndex);
      if (opts.open) div.dataset.open = opts.open;
      if (opts.openNode) div.dataset.openNode = opts.openNode;
      if (opts.ofId) div.dataset.of = opts.ofId;
      if (opts.label) {
        const dest = opts.open && byId.has(opts.open) ? " · 进入 " + byId.get(opts.open).title : "";
        div.setAttribute("aria-label", opts.label + dest);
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
        label: target ? target.title : open,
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
    const originHtml = crossOrigin && crossOrigin.id !== current.id && byId.has(crossOrigin.id)
      ? '<button type="button" class="crumb-origin" data-origin="1" title="返回来源视图：' + escHtml(crossOrigin.title) + '">← ' + escHtml(crossOrigin.title) + "</button>"
      : "";
    const display = chain.length > 4 ? [chain[0], null, chain[chain.length - 2], chain[chain.length - 1]] : chain;
    const chainHtml = display.map((d, idx) => {
      const sep = idx > 0 ? CRUMB_SEP : "";
      if (d === null) return sep + '<span class="crumb-ellipsis" aria-hidden="true">…</span>';
      if (idx === display.length - 1) return sep + '<span class="crumb-here" aria-current="page" title="' + escHtml(d.description || d.title) + '">' + escHtml(d.title) + "</span>";
      return sep + '<button type="button" class="crumb" data-crumb="' + escHtml(d.id) + '" title="' + escHtml(d.description || d.title) + '">' + escHtml(d.title) + "</button>";
    }).join("");
    crumbs.innerHTML = originHtml + chainHtml;
  }

  function renderTree(filterText) {
    const q = (filterText || "").trim().toLowerCase();
    searchWrap.classList.toggle("has-query", q.length > 0);
    const parts = [];
    let matchTotal = 0;
    firstMatch = null;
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
      const matchInfo = (d) => {
        if (!q) return { hit: true, node: null };
        if (d.title.toLowerCase().includes(q) || d.id.toLowerCase().includes(q) || d.description.toLowerCase().includes(q)) return { hit: true, node: null };
        for (const n of d.nodes) {
          if (n.toLowerCase().includes(q) || (d.nodeLabels[n] || "").toLowerCase().includes(q)) return { hit: true, node: n };
        }
        return { hit: false, node: null };
      };
      const hasMatchInSubtree = (d) => matchInfo(d).hit || (children.get(d.id) ?? []).some(hasMatchInSubtree);
      const secRows = [];
      const visit = (d, depth) => {
        const info = matchInfo(d);
        if (!info.hit && !(children.get(d.id) ?? []).some(hasMatchInSubtree)) return;
        if (q && info.hit) {
          matchTotal++;
          if (!firstMatch) firstMatch = { id: d.id, node: info.node };
        }
        const kids = children.get(d.id) ?? [];
        const hasKids = kids.length > 0;
        const isFolded = !q && folded.has(d.id);
        const active = current && current.id === d.id;
        const indent = depth * 14;
        const hasParentInSec = Boolean(d.parent && inSec.has(d.parent));
        const displayLabel = sidebarLabel(d, hasParentInSec);
        const tip = d.description ? d.title + " — " + d.description : d.title;
        const foldControl = hasKids
          ? '<button type="button" class="tree-fold' + (isFolded ? " folded" : "") + '" data-fold="' + escHtml(d.id) + '" aria-expanded="' + (isFolded ? "false" : "true") + '" aria-label="' + (isFolded ? "展开" : "收起") + " " + escHtml(displayLabel) + '">' + CHEVRON_SM + "</button>"
          : '<span class="tree-fold-spacer" aria-hidden="true"></span>';
        secRows.push(
          '<div class="tree-row" style="padding-left:' + (8 + indent) + 'px">' +
            foldControl +
            '<button type="button" class="tree-item' + (active ? " active" : "") + '" data-nav="' + escHtml(d.id) + '"' + (hasKids ? ' data-has-kids="1"' : "") + (active ? ' aria-current="page"' : "") + ' title="' + escHtml(tip) + '">' +
              '<span class="tree-icon kind-' + escHtml(d.kind) + '">' + kindIcon(d.kind) + "</span>" +
              '<span class="tree-title">' + escHtml(displayLabel) + "</span>" +
            "</button>" +
          "</div>"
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
    searchMeta.classList.toggle("visible", q.length > 0);
    if (q.length > 0) {
      searchCount.textContent = "匹配 " + matchTotal + " 项";
    }
    if (parts.length === 0 && q.length > 0) {
      treeEl.innerHTML =
        '<div class="tree-empty">' +
          '<div>未找到匹配「' + escHtml(filterText.trim()) + '」的视图或节点</div>' +
          '<button type="button" class="clear-search-btn" data-clear-search="1">清空搜索</button>' +
        "</div>";
    } else {
      treeEl.innerHTML = parts.join("");
      const activeItem = treeEl.querySelector(".tree-item.active");
      if (activeItem) activeItem.scrollIntoView({ block: "nearest" });
    }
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
      clearFocusedHit();
      const rect = svgCanvas.getBoundingClientRect();
      const v = viewOf(current);
      const nextScale = v.scale < 0.75 ? Math.min(1, Math.max(v.scale, 0.85)) : v.scale;
      const prevTransform = stage.style.transform;
      stage.style.transform = "none";
      const origin = stage.getBoundingClientRect();
      const targetRect = hitEl.getBoundingClientRect();
      stage.style.transform = prevTransform;
      const cx = targetRect.left - origin.left + targetRect.width / 2;
      const cy = targetRect.top - origin.top + targetRect.height / 2;
      views.set(current.id, {
        x: Math.round(rect.width / 2 - cx * nextScale),
        y: Math.round(rect.height / 2 - cy * nextScale),
        scale: nextScale,
        manual: true,
      });
      applyTransform();
      hitEl.classList.add("hit-focused");
      return;
    }
    const sel = selectorOverride || (nodeId ? '[data-node="' + CSS.escape(nodeId) + '"]' : null);
    const el = sel ? sheetHost.querySelector(sel) : null;
    if (!el) return;
    el.scrollIntoView({ behavior: reducedMotion() ? "auto" : "smooth", block: "center" });
    el.classList.add("node-flash");
    setTimeout(() => el.classList.remove("node-flash"), 2200);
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
      updatePinBar();
    } else {
      svgCanvas.classList.add("hidden");
      svgTools.classList.add("hidden");
      scaleBanner.classList.remove("visible");
      pinBar.classList.remove("visible");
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
    const requested = id;
    const diagram = byId.get(id) ?? byId.get("index") ?? site.diagrams[0];
    if (!diagram) {
      emptyEl.classList.remove("hidden");
      return;
    }
    if (requested && !byId.has(requested)) {
      showRouteNotice("未找到视图「" + requested + "」，已回退到「" + diagram.title + "」");
    }
    if (mode === "push" && current && current.section !== diagram.section) {
      if (crossOrigin && crossOrigin.id === diagram.id) {
        crossOrigin = null;
      } else {
        crossOrigin = { id: current.id, title: current.title, node: null };
      }
    } else if (crossOrigin && crossOrigin.id === diagram.id) {
      crossOrigin = null;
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
    if (isNarrow() && !app.classList.contains("nav-closed")) setNavOpen(false);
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
      views.set(current.id, { ...v, x: v.x - e.deltaX, y: v.y - e.deltaY, manual: true });
      applyTransform();
    }
  }, { passive: false });

  svgCanvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !current || current.content.kind !== "svg") return;
    if (e.target.closest("#svg-tools, #scale-banner, #pin-bar")) return;
    clearFocusedHit();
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
        views.set(current.id, { ...drag.start, x: drag.start.x + dx, y: drag.start.y + dy, manual: true });
        applyTransform();
        return;
      }
    }
    if (e.target.closest("#svg-tools, #scale-banner, #pin-bar")) {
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

  stage.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const hit = e.target.closest(".hit");
    if (!hit) return;
    e.preventDefault();
    clearFocusedHit();
    if (hit.dataset.open && byId.has(hit.dataset.open)) {
      go(hit.dataset.open, hit.dataset.openNode || null, "push");
      return;
    }
    if (hit.dataset.node) {
      const t = { kind: "node", id: hit.dataset.node, open: null, openNode: null };
      pinnedTarget = pinnedTarget && pinnedTarget.kind === "node" && pinnedTarget.id === t.id ? null : t;
      paintHighlight();
    } else if (hit.dataset.edge !== undefined) {
      const id = Number(hit.dataset.edge);
      const t = { kind: "edge", id, open: null, openNode: null };
      pinnedTarget = pinnedTarget && pinnedTarget.kind === "edge" && pinnedTarget.id === id ? null : t;
      paintHighlight();
    }
  });

  function activateSheetTrigger(target) {
    if (target.closest("details, summary, a[href]")) return false;
    const trigger = target.closest("[data-open]");
    if (!trigger) return false;
    const open = trigger.dataset.open;
    if (!open || !byId.has(open)) return false;
    go(open, trigger.dataset.openNode || null, "push");
    return true;
  }

  sheetHost.addEventListener("click", (e) => {
    if (activateSheetTrigger(e.target)) e.preventDefault();
  });

  sheetHost.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (activateSheetTrigger(e.target)) e.preventDefault();
  });

  crumbs.addEventListener("click", (e) => {
    const originBtn = e.target.closest("[data-origin]");
    if (originBtn && crossOrigin && byId.has(crossOrigin.id)) {
      const dest = crossOrigin;
      crossOrigin = null;
      go(dest.id, dest.node, "push");
      return;
    }
    const btn = e.target.closest("[data-crumb]");
    if (!btn) return;
    go(btn.dataset.crumb, null, "push");
  });

  treeEl.addEventListener("click", (e) => {
    if (e.target.closest("[data-clear-search]")) {
      searchInput.value = "";
      renderTree("");
      searchInput.focus();
      return;
    }
    const foldBtn = e.target.closest("[data-fold]");
    if (foldBtn) {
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

  treeEl.addEventListener("keydown", (e) => {
    const item = e.target.closest(".tree-item[data-has-kids]");
    if (!item) return;
    const id = item.dataset.nav;
    if (e.key === "ArrowLeft" && !folded.has(id)) {
      e.preventDefault();
      folded.add(id);
      renderTree(searchInput.value);
    } else if (e.key === "ArrowRight" && folded.has(id)) {
      e.preventDefault();
      folded.delete(id);
      renderTree(searchInput.value);
    }
  });

  navToggle.addEventListener("click", () => setNavOpen(app.classList.contains("nav-closed")));
  navBackdrop.addEventListener("click", () => setNavOpen(false));
  statusEl.addEventListener("click", () => setDiagOpen(!diagDrawer.classList.contains("open")));
  diagClose.addEventListener("click", () => setDiagOpen(false));
  drawerBackdrop.addEventListener("click", () => setDiagOpen(false));
  diagList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-diag-open]");
    if (!btn) return;
    const id = btn.dataset.diagOpen;
    if (!id || !byId.has(id)) return;
    setDiagOpen(false);
    go(id, btn.dataset.diagNode || null, "push");
  });

  helpBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    setHelpOpen(!helpPopover.classList.contains("open"));
  });
  document.addEventListener("click", (e) => {
    if (helpPopover.classList.contains("open") && !helpPopover.contains(e.target) && e.target !== helpBtn) {
      setHelpOpen(false);
    }
  });

  scale100Btn.addEventListener("click", () => {
    if (!current || current.content.kind !== "svg") return;
    const r = svgCanvas.getBoundingClientRect();
    const v = viewOf(current);
    zoomAt(1 / v.scale, r.width / 2, r.height / 2);
  });
  scaleBannerClose.addEventListener("click", () => {
    if (current) dismissedScaleBanner.add(current.id);
    scaleBanner.classList.remove("visible");
  });
  clearPinBtn.addEventListener("click", () => {
    pinnedTarget = null;
    clearFocusedHit();
    paintHighlight();
  });
  routeNoticeClose.addEventListener("click", hideRouteNotice);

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
  searchClear.addEventListener("click", () => {
    searchInput.value = "";
    renderTree("");
    searchInput.focus();
  });

  window.addEventListener("hashchange", () => {
    if (location.hash === lastHash) return;
    const { id, node } = parseRouteHash(location.hash);
    if (!id) return;
    if (!byId.has(id)) {
      go(id, null, "replace");
      return;
    }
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
      } else if (e.key === "Enter" && e.target === searchInput && firstMatch) {
        e.preventDefault();
        go(firstMatch.id, firstMatch.node, "push");
      }
      return;
    }
    if (e.key === "/") {
      e.preventDefault();
      if (app.classList.contains("nav-closed")) setNavOpen(true);
      searchInput.focus();
      searchInput.select();
    } else if (e.key === "?") {
      e.preventDefault();
      setHelpOpen(!helpPopover.classList.contains("open"));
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
      if (diagDrawer.classList.contains("open")) {
        setDiagOpen(false);
      } else if (helpPopover.classList.contains("open")) {
        setHelpOpen(false);
      } else {
        pinnedTarget = null;
        clearFocusedHit();
        paintHighlight();
      }
    } else if (e.altKey && e.key === "ArrowLeft") {
      e.preventDefault();
      backBtn.click();
    } else if (e.altKey && e.key === "ArrowRight") {
      e.preventDefault();
      fwdBtn.click();
    }
  });

  window.addEventListener("resize", () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(() => {
      if (current && current.content.kind === "svg" && !viewOf(current).manual) {
        fitSvg();
      }
    });
  });

  if (isNarrow()) {
    setNavOpen(false);
  }
  updateStatus();
  const initialHash = parseRouteHash(location.hash);
  if (initialHash.id && !byId.has(initialHash.id)) {
    const fallback = (routeInput.value && byId.has(routeInput.value))
      ? routeInput.value
      : (byId.has("index") ? "index" : (site.diagrams[0]?.id ?? null));
    if (fallback) {
      showRouteNotice("未找到视图「" + initialHash.id + "」，已回退到「" + byId.get(fallback).title + "」");
      go(fallback, null, "replace");
    } else {
      emptyEl.classList.remove("hidden");
    }
  } else {
    const initialId = (initialHash.id && byId.has(initialHash.id))
      ? initialHash.id
      : (routeInput.value && byId.has(routeInput.value))
        ? routeInput.value
        : (byId.has("index") ? "index" : (site.diagrams[0]?.id ?? null));
    if (initialId) go(initialId, initialHash.node, "replace");
    else emptyEl.classList.remove("hidden");
  }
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

  const diagnostics = serializeDiagnostics(state.items ?? [], byId, diagrams);
  const payload: SerializedSite = {
    title,
    state: { kind: state.kind, diagnostics: state.diagnostics },
    diagnostics,
    sections,
    diagrams: serialized,
  };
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
    <button type="button" class="icon-btn" id="navToggle" title="收起或展开侧栏 (B)" aria-label="收起或展开侧栏" aria-expanded="true"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="1.75" y="2.5" width="12.5" height="11" rx="2"/><path d="M5.75 2.5v11"/></svg></button>
    <div class="tool-group">
      <button type="button" class="icon-btn" id="backBtn" title="返回 (Alt+←)" aria-label="返回" disabled><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.75 3.75L5.5 8l4.25 4.25"/></svg></button>
      <button type="button" class="icon-btn" id="fwdBtn" title="前进 (Alt+→)" aria-label="前进" disabled><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.25 3.75L10.5 8l-4.25 4.25"/></svg></button>
    </div>
    <span class="v-sep" aria-hidden="true"></span>
    <nav id="crumbs" aria-label="当前位置"></nav>
    <button type="button" id="status" aria-expanded="false" aria-controls="diag-drawer"><span class="dot" aria-hidden="true"></span><span id="statusText" role="status" aria-live="polite">准备中</span></button>
    <button type="button" class="icon-btn" id="helpBtn" title="键盘快捷键 (?)" aria-label="键盘快捷键" aria-expanded="false" aria-controls="help-popover"><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M6.3 6.3a1.8 1.8 0 0 1 3.4.7c0 1.1-1.7 1.3-1.7 2.4"/><circle cx="8" cy="11.6" r=".6" fill="currentColor" stroke="none"/></svg></button>
  </header>
  <div id="nav-backdrop"></div>
  <aside id="sidebar" aria-label="视图目录">
    <div class="sidebar-search" id="searchWrap">
      <span class="search-icon" aria-hidden="true"><svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="7.25" cy="7.25" r="4.75"/><path d="M10.75 10.75L14 14"/></svg></span>
      <input id="search" type="search" placeholder="搜索视图或节点" aria-label="搜索视图或节点" autocomplete="off">
      <kbd class="search-kbd">/</kbd>
    </div>
    <div id="search-meta"><span id="search-count"></span><button type="button" class="clear-search-btn" id="searchClear">清空</button></div>
    <div id="tree"></div>
  </aside>
  <main id="viewport">
    <div id="route-notice" role="status" aria-live="polite"><span id="route-notice-text"></span><button type="button" class="banner-btn" id="routeNoticeClose" aria-label="关闭提示">×</button></div>
    <div id="svg-canvas">
      <div id="scale-banner"><span id="scale-banner-text"></span><button type="button" class="banner-btn accent" id="scale100Btn">查看 100%</button><button type="button" class="banner-btn" id="scaleBannerClose" aria-label="关闭缩放提示">×</button></div>
      <div id="pin-bar"><span id="pin-bar-text"></span><button type="button" class="banner-btn" id="clearPinBtn">清除 (Esc)</button></div>
      <div id="stage"></div>
      <div id="svg-tools">
        <button type="button" class="dock-btn" id="zoomOut" title="缩小 (-)" aria-label="缩小"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M3.5 8h9"/></svg></button>
        <button type="button" class="dock-btn dock-pct" id="zoomReset" title="实际大小 (0)" aria-label="当前缩放 100%，点击重置为 100%">100%</button>
        <button type="button" class="dock-btn" id="zoomIn" title="放大 (+)" aria-label="放大"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg></button>
        <span class="dock-sep" aria-hidden="true"></span>
        <button type="button" class="dock-btn" id="fit" title="适应窗口 (F)" aria-label="适应窗口"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 6V3.5a1 1 0 0 1 1-1H6M10 2.5h2.5a1 1 0 0 1 1 1V6M13.5 10v2.5a1 1 0 0 1-1 1H10M6 13.5H3.5a1 1 0 0 1-1-1V10"/></svg></button>
        <button type="button" class="dock-btn" id="download" title="下载 SVG" aria-label="下载 SVG"><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v7.5M5 7.25L8 10.25l3-3M2.75 12.75h10.5"/></svg></button>
      </div>
    </div>
    <div id="sheet-scroll" class="hidden">
      <div id="sheet-host"></div>
    </div>
    <div id="empty" class="hidden">暂无可显示的图</div>
  </main>
</div>
<div id="help-popover" role="dialog" aria-label="键盘快捷键">
  <h2 class="help-title">键盘快捷键</h2>
  <div class="help-row"><span>搜索视图或节点</span><kbd class="help-kbd">/</kbd></div>
  <div class="help-row"><span>展开或收起侧栏</span><kbd class="help-kbd">B</kbd></div>
  <div class="help-row"><span>画布适应窗口</span><kbd class="help-kbd">F</kbd></div>
  <div class="help-row"><span>放大 / 缩小 / 100%</span><kbd class="help-kbd">+ / - / 0</kbd></div>
  <div class="help-row"><span>后退 / 前进</span><kbd class="help-kbd">Alt+← / →</kbd></div>
  <div class="help-row"><span>进入聚焦节点 / 卡片</span><kbd class="help-kbd">Enter</kbd></div>
  <div class="help-row"><span>清除聚焦或关闭浮层</span><kbd class="help-kbd">Esc</kbd></div>
</div>
<div id="drawer-backdrop"></div>
<aside id="diag-drawer" role="dialog" aria-label="诊断详情">
  <div class="diag-head">
    <h2>设计诊断</h2>
    <button type="button" class="icon-btn" id="diagClose" aria-label="关闭诊断面板"><svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>
  </div>
  <div class="diag-summary" id="diag-summary"></div>
  <div class="diag-fail-note" id="diag-fail-note" style="display:none"></div>
  <div id="diag-list"></div>
</aside>
<div id="drill-tip"></div>
<script type="application/json" id="ssot-data">${safeJson(payload)}</script>
<script>${CLIENT_JS}</script>
</body>
</html>
`;

  return { html, entries };
}
