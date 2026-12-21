import type { Page } from "playwright-core";
import { assertNever } from "../diag";
import type { Locale } from "../locale";
import type { C4NodeKind } from "../render/c4";
import { type LayerTier, TIER_ORDER } from "../render/layers";
import type { Point } from "../render/route";
import { widthOf, wrap } from "../render/wrap";
import {
  ICON_ACTOR_AVATAR,
  ICON_ALERT,
  ICON_CHECK,
  ICON_CLOCK,
  ICON_DRILL_DOWN,
  KIND_ICONS,
  c4LevelIcon,
  kindIcon,
} from "./icons";
import { jsDouble } from "./js-literal";
import { WORKBENCH_CSS } from "./styles";
import type {
  C4LevelTag,
  SceneEdge,
  SceneFrame,
  SceneGroup,
  SceneNode,
  ScenePatch,
  SceneTierBand,
  SpatialScene,
  VerificationBadge,
} from "./types";

export type PatchViewMode = "before" | "both" | "after";

export interface StaticSceneInput {
  readonly id: string;
  readonly kind: "view" | "deployment" | "layers";
  readonly c4Level: C4LevelTag;
  readonly title: string;
  readonly description: string;
  readonly scene: SpatialScene;
}

export interface StaticScenePage {
  readonly width: number;
  readonly minHeight: number;
  readonly html: string;
}

export interface SvgSceneInput {
  readonly id?: string;
  readonly kind?: "view" | "deployment" | "layers";
  readonly title: string;
  readonly description: string;
  readonly scene: SpatialScene;
}

interface StaticText {
  readonly langAttr: string;
  readonly statusViolation: string;
  readonly statusFixNeeded: string;
  readonly statusReview: string;
  readonly statusTheory: string;
  readonly statusContract: string;
  readonly statusVerified: string;
  readonly statusPending: string;
  readonly untrusted: string;
  readonly drillButton: string;
  readonly edgeLower: string;
  readonly patchRemoved: string;
  readonly patchAdded: string;
  readonly leafKinds: Readonly<Record<C4NodeKind, string>>;
  readonly tiers: Readonly<Record<LayerTier, string>>;
  readonly boundaryLegend: string;
  readonly deploymentPrefix: string;
  readonly groupLegend: string;
  readonly callLegend: string;
  readonly asyncCallLegend: string;
  readonly layerDepLegend: string;
  readonly drillViewLegend: string;
  readonly drillContractLegend: string;
  readonly drillTheoryLegend: string;
}

const STATIC_TEXT: { readonly [L in Locale]: StaticText } = {
  zh: {
    langAttr: "zh-CN",
    statusViolation: "违例",
    statusFixNeeded: "待修复",
    statusReview: "待核",
    statusTheory: "理论",
    statusContract: "契约",
    statusVerified: "已验",
    statusPending: "待模",
    untrusted: "非可信边界",
    drillButton: "子视图",
    edgeLower: "下层",
    patchRemoved: "修改前",
    patchAdded: "修改后",
    leafKinds: {
      person: "角色",
      system: "系统",
      external: "外部系统",
      container: "容器",
      store: "数据存储",
      component: "组件",
      deploymentNode: "部署节点",
    },
    tiers: {
      business: "业务层",
      architecture: "架构层",
      store: "数据存储",
      theory: "领域理论",
    },
    boundaryLegend: "边界 · 本视图展开的元素",
    deploymentPrefix: "部署节点",
    groupLegend: "分组",
    callLegend: "调用 · 发起方 → 被调用方",
    asyncCallLegend: "异步或下层细化调用 · 发起方 → 被调用方",
    layerDepLegend: "依赖关系 · 引用方 → 被引用方（线上为引用的类型名）",
    drillViewLegend: "打开该元素的子视图",
    drillContractLegend: "打开该元素的契约规则",
    drillTheoryLegend: "打开该理论模块的理论代数",
  },
  en: {
    langAttr: "en",
    statusViolation: "Violation",
    statusFixNeeded: "Fix needed",
    statusReview: "Review",
    statusTheory: "Theory",
    statusContract: "Contract",
    statusVerified: "Verified",
    statusPending: "Pending",
    untrusted: "Untrusted boundary",
    drillButton: "Subview",
    edgeLower: "nested",
    patchRemoved: "Before",
    patchAdded: "After",
    leafKinds: {
      person: "Person",
      system: "Software System",
      external: "External Software System",
      container: "Container",
      store: "Container: Data Store",
      component: "Component",
      deploymentNode: "Deployment Node",
    },
    tiers: {
      business: "Business layer",
      architecture: "Architecture layer",
      store: "Data store",
      theory: "Domain theory",
    },
    boundaryLegend: "Boundary · element opened in this view",
    deploymentPrefix: "Deployment Node",
    groupLegend: "Group",
    callLegend: "Call · initiator → callee",
    asyncCallLegend: "Async or nested call · initiator → callee",
    layerDepLegend: "Dependency · user → used module (line labels name the imported definitions)",
    drillViewLegend: "opens the element's own view",
    drillContractLegend: "opens the element's contract rules",
    drillTheoryLegend: "opens the module's theory algebra",
  },
};

const SVG_FONT = "'IBM Plex Sans', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', -apple-system, BlinkMacSystemFont, sans-serif";

const FRAME_TINTS: readonly { readonly bg: string; readonly stroke: string }[] = [
  { bg: "#f4f0fb", stroke: "#6f4fb0" },
  { bg: "#eef7f1", stroke: "#2f7d4f" },
  { bg: "#fdf8e8", stroke: "#a07a12" },
  { bg: "#eff6ff", stroke: "#1d5bbf" },
];

const STATIC_EXPORT_CSS = `
:root {
  color-scheme: light;
  --wb-canvas: #f7f7f8;
  --wb-surface: #ffffff;
  --wb-subtle: #f1f2f4;
  --wb-inset: #f6f6f8;
  --wb-external: #eaecef;
  --wb-frame: rgba(239, 241, 244, 0.78);
  --wb-untrusted-bg: #fdf2ef;
  --wb-untrusted-border: #b5523b;
  --wb-untrusted-pill-bg: rgba(181, 82, 59, 0.12);
  --wb-ink: #171717;
  --wb-secondary: #4a4a52;
  --wb-muted: #5c5c66;
  --wb-line: rgba(23, 23, 23, 0.10);
  --wb-line-card: rgba(23, 23, 23, 0.14);
  --wb-line-strong: rgba(23, 23, 23, 0.20);
  --wb-accent: #1d5bbf;
  --wb-accent-ink: #1e40af;
  --wb-accent-soft: #eff6ff;
  --wb-contract: #c2410c;
  --wb-contract-ink: #9a3412;
  --wb-contract-soft: #fff7ed;
  --wb-theory: #6d28d9;
  --wb-theory-ink: #5b21b6;
  --wb-theory-soft: #f5f3ff;
  --wb-ok: #15803d;
  --wb-ok-ink: #166534;
  --wb-ok-soft: #f0fdf4;
  --wb-warn: #b45309;
  --wb-warn-ink: #92400e;
  --wb-warn-soft: #fffbeb;
  --wb-danger: #b91c1c;
  --wb-danger-ink: #991b1b;
  --wb-danger-soft: #fef2f2;
  --wb-pending: #52525b;
  --wb-pending-soft: #f4f4f5;
  --wb-before: #a21caf;
  --wb-before-soft: #fdf4ff;
  --wb-before-border: rgba(162, 28, 175, 0.42);
  --wb-after: #0e7490;
  --wb-after-soft: #ecfeff;
  --wb-after-border: rgba(14, 116, 144, 0.42);
  --wb-dot-grid: rgba(23, 23, 23, 0.11);
  --wb-tier-bg: rgba(239, 241, 244, 0.56);
  --wb-tier-border: rgba(23, 23, 23, 0.12);
  --wb-frame-border: rgba(23, 23, 23, 0.12);
  --wb-group-bg: rgba(23, 23, 23, 0.024);
  --wb-group-border: rgba(23, 23, 23, 0.14);
  --wb-group-label-bg: rgba(255, 255, 255, 0.88);
  --wb-edge-default: #64748b;
  --wb-edge-pill-bg: rgba(255, 255, 255, 0.96);
  --wb-store-body: #ffffff;
  --wb-store-top: #f4f5f7;
  --wb-store-stroke: rgba(23, 23, 23, 0.18);
  --wb-badge-ink: #ffffff;
}
html, body {
  margin: 0;
  padding: 0;
  width: auto;
  height: auto;
  overflow: visible;
  background: var(--wb-canvas);
  color: var(--wb-ink);
}
#export-root {
  display: flex;
  flex-direction: column;
  background: var(--wb-canvas);
  color: var(--wb-ink);
}
.static-header {
  padding: 18px 28px 14px;
  background: var(--wb-surface);
  border-bottom: 1px solid var(--wb-line);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.static-title-row {
  display: flex;
  align-items: center;
  gap: 9px;
}
.static-level-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: var(--wb-accent-soft);
  color: var(--wb-accent);
  flex: 0 0 24px;
}
.static-title {
  margin: 0;
  font-size: 19px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: -0.01em;
  color: var(--wb-ink);
}
.static-desc {
  margin: 0;
  padding-left: 33px;
  font-size: 13px;
  line-height: 1.45;
  color: var(--wb-secondary);
}
#static-canvas {
  position: relative;
  overflow: visible;
  background-color: var(--wb-canvas);
  background-image: radial-gradient(var(--wb-dot-grid) 1px, transparent 1px);
  background-size: 20px 20px;
}
#static-canvas #stage {
  position: absolute;
  transform: none;
}
.static-legend {
  padding: 13px 28px 15px;
  background: var(--wb-surface);
  border-top: 1px solid var(--wb-line);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 9px 20px;
}
.static-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  line-height: 1.35;
  color: var(--wb-secondary);
}
.static-legend-swatch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  color: var(--wb-secondary);
}
.static-legend-swatch svg {
  display: block;
}
.static-swatch-card {
  width: 20px;
  height: 14px;
  border-radius: 4px;
  background: var(--wb-surface);
  border: 1.5px solid var(--wb-line-strong);
}
.static-swatch-card.is-external {
  background: var(--wb-external);
}
.static-swatch-frame {
  width: 20px;
  height: 14px;
  border-radius: 4px;
  background: var(--wb-frame);
  border: 1.5px solid var(--wb-line-strong);
}
.static-swatch-group {
  width: 20px;
  height: 14px;
  border-radius: 4px;
  background: var(--wb-group-bg);
  border: 1.2px dashed var(--wb-line-strong);
}
`;

const esc = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const sizedWidth = (value: string, size: number): number => (widthOf(value) * size) / 14;

const sizedWrap = (value: string, maxWidth: number, size: number): string[] =>
  wrap(value, (maxWidth * 14) / size);

function visibleInPatch(patch: ScenePatch | null, mode: PatchViewMode | null): boolean {
  if (mode === "before") return patch !== "added" && patch !== "after";
  if (mode === "after") return patch !== "removed" && patch !== "before";
  return true;
}

function polylinePathD(points: readonly Point[]): string {
  if (points.length === 0) return "";
  return points.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x} ${p.y}`).join(" ");
}

function polylineMidpoint(points: readonly Point[]): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0]!;
  let total = 0;
  const segs: { readonly a: Point; readonly b: Point; readonly len: number }[] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    segs.push({ a, b, len });
    total += len;
  }
  let remain = total / 2;
  for (const s of segs) {
    if (remain <= s.len || s.len === 0) {
      const ratio = s.len === 0 ? 0 : remain / s.len;
      return { x: s.a.x + (s.b.x - s.a.x) * ratio, y: s.a.y + (s.b.y - s.a.y) * ratio };
    }
    remain -= s.len;
  }
  return points[Math.floor(points.length / 2)]!;
}

function buildCylinderSvg(w: number, h: number): string {
  const ry = 10;
  const pad = 1.5;
  const x0 = pad;
  const x1 = w - pad;
  const rx = (x1 - x0) / 2;
  const cx = w / 2;
  const topY = ry + pad;
  const botY = h - ry - pad;
  const bodyD =
    `M ${x0} ${topY} L ${x0} ${botY} A ${rx} ${ry} 0 0 0 ${x1} ${botY} L ${x1} ${topY} A ${rx} ${ry} 0 0 0 ${x0} ${topY} Z`;
  return (
    `<svg class="wb-cylinder-bg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">` +
    `<path d="${bodyD}" fill="var(--cyl-fill, var(--wb-store-body))" stroke="var(--cyl-stroke, var(--wb-store-stroke))" stroke-width="var(--cyl-sw)"/>` +
    `<ellipse cx="${cx}" cy="${topY}" rx="${rx}" ry="${ry}" fill="var(--cyl-cap, var(--wb-store-top))" stroke="var(--cyl-stroke, var(--wb-store-stroke))" stroke-width="var(--cyl-sw)"/>` +
    `</svg>`
  );
}

function patchAttr(patch: ScenePatch | null): string {
  return patch !== null ? ` data-patch="${esc(patch)}"` : "";
}

function patchTagHtml(t: StaticText, patch: ScenePatch | null): string {
  if (patch === "removed") return `<span class="wb-patch-tag is-removed">${esc(t.patchRemoved)}</span>`;
  if (patch === "added") return `<span class="wb-patch-tag is-added">${esc(t.patchAdded)}</span>`;
  return "";
}

function hasContractLink(node: SceneNode): boolean {
  return (
    node.verification.hasOwnContract ||
    node.contractModule !== null ||
    (node.primaryOpenId !== null && (node.primaryOpenId.startsWith("contract:") || node.primaryOpenId.startsWith("box:")))
  );
}

function hasTheoryLink(node: SceneNode): boolean {
  return node.kind === "theory" || (node.primaryOpenId !== null && node.primaryOpenId.startsWith("theory:"));
}

function statusBadgeHtml(t: StaticText, node: SceneNode): string {
  const v: VerificationBadge = node.verification;
  const hasRealViolation = v.poFailed > 0 || v.wiringViolationCount > 0 || (v.status === "violation" && v.diagnosticErrorCount === 0);
  if (hasRealViolation) return `<span class="wb-node-status is-violation">${ICON_ALERT}<span>${esc(t.statusViolation)}</span></span>`;
  if (v.diagnosticErrorCount > 0) return `<span class="wb-node-status is-warning">${ICON_ALERT}<span>${esc(t.statusFixNeeded)}</span></span>`;
  if (v.status === "warning" || v.diagnosticWarningCount > 0) return `<span class="wb-node-status is-warning">${ICON_ALERT}<span>${esc(t.statusReview)}</span></span>`;
  if (hasTheoryLink(node) && v.status === "verified") return `<span class="wb-node-status is-verified">${ICON_CHECK}<span>${esc(t.statusTheory)}</span></span>`;
  if (hasTheoryLink(node)) return `<span class="wb-node-status is-theory"><span>${esc(t.statusTheory)}</span></span>`;
  if (hasContractLink(node) && v.status === "verified") return `<span class="wb-node-status is-verified">${ICON_CHECK}<span>${esc(t.statusContract)}</span></span>`;
  if (hasContractLink(node)) return `<span class="wb-node-status is-contract"><span>${esc(t.statusContract)}</span></span>`;
  if (v.status === "verified" && v.wiringPassCount > 0) return `<span class="wb-node-status is-verified">${ICON_CHECK}<span>${esc(t.statusVerified)}</span></span>`;
  if (v.status === "pending" && v.wiringModules.length > 0) return `<span class="wb-node-status is-pending">${ICON_CLOCK}<span>${esc(t.statusPending)}</span></span>`;
  return "";
}

function renderTierBandHtml(band: SceneTierBand): string {
  return (
    `<div class="wb-tier" data-tier="${esc(band.tier)}" style="left:${band.x}px;top:${band.y}px;width:${band.width}px;height:${band.height}px">` +
    `<div class="wb-tier-label">${esc(band.label)}</div>` +
    `</div>`
  );
}

function renderFrameHtml(t: StaticText, frame: SceneFrame): string {
  const tintAttr = frame.tintIndex !== null && !frame.untrusted ? ` data-tint="${frame.tintIndex % 4}"` : "";
  const idAttr = frame.hitId ? ` id="${esc(frame.hitId)}"` : "";
  const elAttr = frame.elementFqn !== null ? ` data-element="${esc(frame.elementFqn)}"` : "";
  const metaText = frame.technology ? `${frame.kindLabel} · ${frame.technology}` : frame.kindLabel;
  const untrustedHtml = frame.untrusted
    ? `<span class="wb-untrusted-pill">${ICON_ALERT}<span>${esc(t.untrusted)}</span></span>`
    : "";
  const extraTagsHtml = frame.tags
    .filter((tag) => tag !== "untrusted")
    .map((tag) => `<span class="wb-frame-tag">#${esc(tag)}</span>`)
    .join("");
  const drillHtml = frame.drillViewId !== null
    ? `<span class="wb-node-drill" data-drill-view="${esc(frame.drillViewId)}">${ICON_DRILL_DOWN}<span>${esc(t.drillButton)}</span></span>`
    : "";
  const descHtml = frame.kind === "deploymentNode" && frame.description
    ? `<div class="wb-frame-desc">${esc(frame.description)}</div>`
    : "";
  const headTop = frame.patch !== null ? ` style="top:${frame.headerRect.y - frame.y - 2}px"` : "";
  return (
    `<div class="wb-frame${frame.untrusted ? " is-untrusted" : ""}"${idAttr}${patchAttr(frame.patch)}${tintAttr} data-frame-id="${esc(frame.id)}" data-node="${esc(frame.id)}"${elAttr} style="left:${frame.x}px;top:${frame.y}px;width:${frame.width}px;height:${frame.height}px">` +
    `<div class="wb-frame-head"${headTop}>` +
    `<span class="wb-frame-title-btn">${esc(frame.title)}</span>` +
    (metaText ? `<span class="wb-frame-meta">${esc(metaText)}</span>` : "") +
    untrustedHtml +
    extraTagsHtml +
    drillHtml +
    patchTagHtml(t, frame.patch) +
    descHtml +
    `</div>` +
    `</div>`
  );
}

function renderGroupHtml(group: SceneGroup): string {
  return (
    `<div class="wb-group"${patchAttr(group.patch)} data-group="${esc(group.id)}" style="left:${group.x}px;top:${group.y}px;width:${group.width}px;height:${group.height}px">` +
    `<span class="wb-group-label">${esc(group.name)}</span>` +
    `</div>`
  );
}

function arrowMarkerSvg(id: string, fill: string): string {
  return (
    `<marker id="${id}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">` +
    `<path d="M 1.5 1.8 L 8.8 5 L 1.5 8.2 z" fill="${fill}"/>` +
    `</marker>`
  );
}

function renderEdgesSvgHtml(width: number, height: number, edges: readonly SceneEdge[]): string {
  const defs =
    `<defs>` +
    arrowMarkerSvg("wb-arr-default", "var(--wb-edge-default)") +
    arrowMarkerSvg("wb-arr-removed", "var(--wb-before)") +
    arrowMarkerSvg("wb-arr-added", "var(--wb-after)") +
    `</defs>`;
  const items = edges
    .map((edge) => {
      const d = edge.pathD || polylinePathD(edge.points);
      const marker =
        edge.patch === "removed"
          ? "url(#wb-arr-removed)"
          : edge.patch === "added"
            ? "url(#wb-arr-added)"
            : "url(#wb-arr-default)";
      return (
        `<g class="wb-edge${edge.dashed ? " is-dashed" : ""}"${patchAttr(edge.patch)} data-edge="${edge.index}" data-source="${esc(edge.source)}" data-target="${esc(edge.target)}">` +
        `<path class="wb-edge-vis" d="${esc(d)}" marker-end="${marker}"/>` +
        `</g>`
      );
    })
    .join("");
  return `<svg class="wb-edges" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${defs}${items}</svg>`;
}

function renderNodeHtml(t: StaticText, node: SceneNode): string {
  const idAttr = node.hitId ? ` id="${esc(node.hitId)}"` : "";
  const elAttr = node.elementFqn !== null ? ` data-element="${esc(node.elementFqn)}"` : "";
  const drillAttr = node.drillViewId !== null ? ` data-drill-view="${esc(node.drillViewId)}"` : "";
  const openAttr = node.primaryOpenId !== null ? ` data-primary-open="${esc(node.primaryOpenId)}"` : "";
  const hasDrill = node.drillViewId !== null;
  const badgeHtml = statusBadgeHtml(t, node);
  const topRowHtml =
    hasDrill || badgeHtml !== ""
      ? `<div class="wb-node-top">` +
        (hasDrill
          ? `<span class="wb-node-drill" data-drill-view="${esc(node.drillViewId!)}">${ICON_DRILL_DOWN}<span>${esc(t.drillButton)}</span></span>`
          : `<span></span>`) +
        badgeHtml +
        `</div>`
      : "";
  const iconHtml = node.iconSvg ?? kindIcon(node.kind);
  const kindMeta = node.technology ? `${node.kindLabel} · ${node.technology}` : node.kindLabel;
  const actorCapHtml = node.kind === "person" ? `<div class="wb-actor-cap" aria-hidden="true">${ICON_ACTOR_AVATAR}</div>` : "";
  const cylHtml = node.kind === "store" ? buildCylinderSvg(node.width, node.height) : "";
  return (
    `<div class="wb-node"${idAttr}${patchAttr(node.patch)} data-node="${esc(node.id)}" data-kind="${esc(node.kind)}"${elAttr}${drillAttr}${openAttr} style="left:${node.x}px;top:${node.y}px;width:${node.width}px;height:${node.height}px">` +
    patchTagHtml(t, node.patch) +
    actorCapHtml +
    cylHtml +
    `<div class="wb-node-inner">` +
    topRowHtml +
    `<div class="wb-node-head">` +
    (node.kind === "person" ? "" : `<span class="wb-node-icon" aria-hidden="true">${iconHtml}</span>`) +
    `<span class="wb-node-title">${esc(node.title)}</span>` +
    `</div>` +
    (node.description ? `<div class="wb-node-desc">${esc(node.description)}</div>` : "") +
    `<div class="wb-node-kind">${esc(kindMeta)}</div>` +
    `</div>` +
    `</div>`
  );
}

function renderEdgePillHtml(
  t: StaticText,
  edge: SceneEdge,
  titleById: ReadonlyMap<string, string>,
): string {
  const pos = edge.labelRect
    ? { x: edge.labelRect.x + edge.labelRect.width / 2, y: edge.labelRect.y + edge.labelRect.height / 2 }
    : polylineMidpoint(edge.points);
  const srcTitle = titleById.get(edge.source) ?? edge.source;
  const tgtTitle = titleById.get(edge.target) ?? edge.target;
  const baseText = edge.label ?? "";
  const idAttr = edge.hitId ? ` id="${esc(edge.hitId)}"` : "";
  const maxWidthStyle = edge.labelRect ? `;max-width:${edge.labelRect.width}px` : "";
  return (
    `<div class="wb-edge-pill${baseText === "" ? " is-empty" : ""}"${idAttr}${patchAttr(edge.patch)} data-edge="${edge.index}" style="left:${pos.x}px;top:${pos.y}px${maxWidthStyle}">` +
    `<span class="wb-edge-pill-text">${esc(baseText || `${srcTitle} → ${tgtTitle}`)}</span>` +
    (edge.isLowerRefinement ? `<span class="wb-edge-lower">${esc(t.edgeLower)}</span>` : "") +
    `</div>`
  );
}

function legendItemHtml(swatchHtml: string, label: string): string {
  return (
    `<span class="static-legend-item">` +
    `<span class="static-legend-swatch" aria-hidden="true">${swatchHtml}</span>` +
    `<span class="static-legend-label">${esc(label)}</span>` +
    `</span>`
  );
}

function edgeArrowSwatch(dashed: boolean): string {
  const dash = dashed ? ` stroke-dasharray="4 3"` : "";
  return (
    `<svg width="26" height="12" viewBox="0 0 26 12" fill="none" aria-hidden="true">` +
    `<line x1="1" y1="6" x2="20" y2="6" stroke="#64748b" stroke-width="1.6"${dash}/>` +
    `<path d="M18.5 2.6L24.5 6L18.5 9.4Z" fill="#64748b"/>` +
    `</svg>`
  );
}

function storeSwatchSvg(): string {
  return (
    `<svg width="20" height="16" viewBox="0 0 20 16" fill="none" aria-hidden="true">` +
    `<path d="M2 4v8c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5V4" fill="#ffffff" stroke="rgba(23,23,23,0.28)" stroke-width="1.3"/>` +
    `<ellipse cx="10" cy="4" rx="8" ry="2.5" fill="#f4f5f7" stroke="rgba(23,23,23,0.28)" stroke-width="1.3"/>` +
    `</svg>`
  );
}

function frameTintSwatchSvg(bg: string, stroke: string): string {
  return (
    `<svg width="20" height="14" viewBox="0 0 20 14" fill="none" aria-hidden="true">` +
    `<rect x="1" y="1" width="18" height="12" rx="3.5" fill="${bg}" stroke="${stroke}" stroke-width="1.4" stroke-dasharray="4 2.5"/>` +
    `</svg>`
  );
}

function renderLegendHtml(t: StaticText, diagram: StaticSceneInput): string {
  const scene = diagram.scene;
  const items: string[] = [];

  if (diagram.kind === "layers" || scene.tierBands.length > 0) {
    const tierSwatches: Readonly<Record<LayerTier, { readonly bg: string; readonly stroke: string }>> = {
      business: { bg: "#fff7ed", stroke: "#c2410c" },
      architecture: { bg: "#eff6ff", stroke: "#1d5bbf" },
      store: { bg: "#f0fdf4", stroke: "#15803d" },
      theory: { bg: "#f5f3ff", stroke: "#6d28d9" },
    };
    for (const tier of TIER_ORDER) {
      if (!scene.nodes.some((n) => n.kind === tier)) continue;
      const sw = tierSwatches[tier];
      items.push(legendItemHtml(frameTintSwatchSvg(sw.bg, sw.stroke), t.tiers[tier]));
    }
    items.push(legendItemHtml(edgeArrowSwatch(false), t.layerDepLegend));
    if (scene.nodes.some((n) => !hasTheoryLink(n) && hasContractLink(n))) {
      items.push(legendItemHtml(`<span class="wb-node-status is-contract"><span>${esc(t.statusContract)}</span></span>`, t.drillContractLegend));
    }
    if (scene.nodes.some((n) => hasTheoryLink(n))) {
      items.push(legendItemHtml(`<span class="wb-node-status is-theory"><span>${esc(t.statusTheory)}</span></span>`, t.drillTheoryLegend));
    }
    return items.join("");
  }

  const leafOrder: readonly C4NodeKind[] = [
    "person",
    "system",
    "external",
    "container",
    "store",
    "component",
    "deploymentNode",
  ];
  for (const kind of leafOrder) {
    if (!scene.nodes.some((n) => n.kind === kind)) continue;
    const swatch =
      kind === "store"
        ? storeSwatchSvg()
        : kind === "person"
          ? kindIcon("person")
          : `<span class="static-swatch-card${kind === "external" ? " is-external" : ""}"></span>`;
    items.push(legendItemHtml(swatch, t.leafKinds[kind]));
  }

  if (scene.frames.some((f) => f.kind !== "deploymentNode")) {
    items.push(legendItemHtml(`<span class="static-swatch-frame"></span>`, t.boundaryLegend));
  }

  const deployTechs = new Map<string, string | null>();
  for (const frame of scene.frames) {
    if (frame.kind !== "deploymentNode") continue;
    if (frame.technology !== null && frame.technology !== "" && !deployTechs.has(frame.technology)) {
      deployTechs.set(frame.technology, frame.iconSvg);
    }
  }
  for (const [tech, iconSvg] of deployTechs) {
    const glyph = iconSvg ?? kindIcon("deploymentNode");
    items.push(legendItemHtml(`<span style="width:16px;height:16px;display:inline-flex">${glyph}</span>`, `${t.deploymentPrefix}: ${tech}`));
  }
  if (scene.frames.some((f) => f.kind === "deploymentNode" && (f.technology === null || f.technology === "") && f.tags.length === 0)) {
    items.push(legendItemHtml(`<span class="static-swatch-frame"></span>`, t.deploymentPrefix));
  }

  const taggedFrames = new Map<string, { readonly untrusted: boolean; readonly tintIndex: number | null }>();
  for (const frame of scene.frames) {
    if (frame.tags.length === 0) continue;
    const key = frame.tags.map((tag) => `#${tag}`).join(" ");
    if (!taggedFrames.has(key)) {
      taggedFrames.set(key, { untrusted: frame.untrusted, tintIndex: frame.tintIndex });
    }
  }
  for (const [tagKey, meta] of taggedFrames) {
    const tint = meta.untrusted
      ? { bg: "#fdf2ef", stroke: "#b5523b" }
      : FRAME_TINTS[(meta.tintIndex ?? 0) % FRAME_TINTS.length]!;
    items.push(legendItemHtml(frameTintSwatchSvg(tint.bg, tint.stroke), `${t.deploymentPrefix} ${tagKey}`));
  }

  if (scene.groups.length > 0) {
    items.push(legendItemHtml(`<span class="static-swatch-group"></span>`, t.groupLegend));
  }

  if (scene.edges.length === 0 || scene.edges.some((e) => !e.dashed)) {
    items.push(legendItemHtml(edgeArrowSwatch(false), t.callLegend));
  }
  if (scene.edges.some((e) => e.dashed)) {
    items.push(legendItemHtml(edgeArrowSwatch(true), t.asyncCallLegend));
  }

  if (scene.nodes.some((n) => n.drillViewId !== null) || scene.frames.some((f) => f.drillViewId !== null)) {
    items.push(
      legendItemHtml(
        `<span class="wb-node-drill">${ICON_DRILL_DOWN}<span>${esc(t.drillButton)}</span></span>`,
        t.drillViewLegend,
      ),
    );
  }
  if (scene.nodes.some((n) => hasContractLink(n))) {
    items.push(
      legendItemHtml(
        `<span class="wb-node-status is-contract"><span>${esc(t.statusContract)}</span></span>`,
        t.drillContractLegend,
      ),
    );
  }

  return items.join("");
}

export function renderStaticScenePage(diagram: StaticSceneInput, locale: Locale = "zh"): StaticScenePage {
  const t = STATIC_TEXT[locale];
  const scene = diagram.scene;
  const stageWidth = Math.max(scene.width, 640);
  const pageWidth = Math.max(stageWidth, 880);
  const stageOffsetX = Math.max(0, Math.floor((pageWidth - stageWidth) / 2));

  const titleById = new Map<string, string>([
    ...scene.frames.map((f): [string, string] => [f.id, f.title]),
    ...scene.nodes.map((n): [string, string] => [n.id, n.title]),
  ]);

  const tiersHtml = scene.tierBands.map(renderTierBandHtml).join("");
  const framesHtml = scene.frames.map((f) => renderFrameHtml(t, f)).join("");
  const groupsHtml = scene.groups.map(renderGroupHtml).join("");
  const edgesSvgHtml = renderEdgesSvgHtml(stageWidth, scene.height, scene.edges);
  const nodesHtml = scene.nodes.map((n) => renderNodeHtml(t, n)).join("");
  const edgePillsHtml = scene.edges.map((e) => renderEdgePillHtml(t, e, titleById)).join("");
  const legendHtml = renderLegendHtml(t, diagram);

  const html =
    `<!DOCTYPE html><html lang="${t.langAttr}"><head><meta charset="utf-8">` +
    `<style>${WORKBENCH_CSS}\n${STATIC_EXPORT_CSS}</style></head><body>` +
    `<div id="export-root" style="width:${pageWidth}px">` +
    `<header class="static-header">` +
    `<div class="static-title-row">` +
    `<span class="static-level-icon" aria-hidden="true">${c4LevelIcon(diagram.c4Level)}</span>` +
    `<h1 class="static-title">${esc(diagram.title)}</h1>` +
    `</div>` +
    (diagram.description ? `<p class="static-desc">${esc(diagram.description)}</p>` : "") +
    `</header>` +
    `<div id="static-canvas" style="width:${pageWidth}px;height:${scene.height}px">` +
    `<div id="stage" style="left:${stageOffsetX}px;top:0;width:${stageWidth}px;height:${scene.height}px">` +
    `<div id="layer-tiers">${tiersHtml}</div>` +
    `<div id="layer-frames">${framesHtml}${groupsHtml}</div>` +
    `<div id="layer-edges">${edgesSvgHtml}</div>` +
    `<div id="layer-nodes">${nodesHtml}</div>` +
    `<div id="layer-labels">${edgePillsHtml}</div>` +
    `</div>` +
    `</div>` +
    `<footer class="static-legend">${legendHtml}</footer>` +
    `</div></body></html>`;

  return {
    width: pageWidth,
    minHeight: scene.height + 180,
    html,
  };
}

export async function screenshotSceneOnPage(page: Page, rendered: StaticScenePage, path: string): Promise<void> {
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: rendered.width, height: rendered.minHeight });
  await page.setContent(rendered.html, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => document.fonts.ready);
  const root = page.locator("#export-root");
  const box = await root.boundingBox();
  if (box !== null) {
    const w = Math.ceil(box.width);
    const h = Math.ceil(box.height);
    if (w > rendered.width || h > rendered.minHeight) {
      await page.setViewportSize({
        width: Math.max(rendered.width, w),
        height: Math.max(rendered.minHeight, h),
      });
    }
  }
  await root.screenshot({ path });
}

function placeSvgFragment(fragment: string | null, x: number, y: number, size: number, color: string): string {
  if (!fragment) return "";
  const trimmed = fragment.trim();
  if (trimmed.startsWith("<svg")) {
    const openEnd = trimmed.indexOf(">");
    if (openEnd > 0) {
      const openTag = trimmed.slice(0, openEnd).replace(/\s(?:width|height|x|y)="[^"]*"/g, "");
      const vb = /\sviewBox="/.test(openTag) ? "" : ' viewBox="0 0 20 20"';
      return `<g color="${color}">${openTag}${vb} x="${x}" y="${y}" width="${size}" height="${size}">${trimmed.slice(openEnd + 1)}</g>`;
    }
  }
  return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 20 20" color="${color}">${trimmed}</svg>`;
}

function svgTextLines(
  x: number,
  y: number,
  lines: readonly string[],
  size: number,
  weight: string,
  fill: string,
  anchor: "start" | "middle" | "end" = "start",
  lineHeight = Math.round(size * 1.38),
): string {
  if (lines.length === 0) return "";
  const tspans = lines
    .map((line, index) => `<tspan x="${x}" dy="${index === 0 ? 0 : lineHeight}">${esc(line)}</tspan>`)
    .join("");
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${fill}">${tspans}</text>`;
}

function svgPill(x: number, y: number, label: string, bg: string, ink: string, border?: string): { readonly width: number; readonly svg: string } {
  const w = Math.ceil(sizedWidth(label, 11.5) + 14);
  const strokeAttr = border ? ` stroke="${border}" stroke-width="1"` : "";
  const svg =
    `<rect x="${x}" y="${y}" width="${w}" height="20" rx="5" fill="${bg}"${strokeAttr}/>` +
    `<text x="${x + w / 2}" y="${y + 14}" text-anchor="middle" font-size="11.5" font-weight="600" fill="${ink}">${esc(label)}</text>`;
  return { width: w, svg };
}

function nodeBadgeSpec(t: StaticText, node: SceneNode): { readonly label: string; readonly bg: string; readonly ink: string } | null {
  const v = node.verification;
  const hasRealViolation = v.poFailed > 0 || v.wiringViolationCount > 0 || (v.status === "violation" && v.diagnosticErrorCount === 0);
  if (hasRealViolation) return { label: t.statusViolation, bg: "#fef2f2", ink: "#b91c1c" };
  if (v.diagnosticErrorCount > 0) return { label: t.statusFixNeeded, bg: "#fffbeb", ink: "#92400e" };
  if (v.status === "warning" || v.diagnosticWarningCount > 0) return { label: t.statusReview, bg: "#fffbeb", ink: "#92400e" };
  if (hasTheoryLink(node) && v.status === "verified") return { label: `✓ ${t.statusTheory}`, bg: "#f0fdf4", ink: "#166534" };
  if (hasTheoryLink(node)) return { label: t.statusTheory, bg: "#f5f3ff", ink: "#5b21b6" };
  if (hasContractLink(node) && v.status === "verified") return { label: `✓ ${t.statusContract}`, bg: "#f0fdf4", ink: "#166534" };
  if (hasContractLink(node)) return { label: t.statusContract, bg: "#fff7ed", ink: "#9a3412" };
  if (v.status === "verified" && v.wiringPassCount > 0) return { label: `✓ ${t.statusVerified}`, bg: "#f0fdf4", ink: "#166534" };
  if (v.status === "pending" && v.wiringModules.length > 0) return { label: t.statusPending, bg: "#f4f4f5", ink: "#52525b" };
  return null;
}

export function serializeSceneSvg(
  diagram: SvgSceneInput,
  locale: Locale = "zh",
  patchMode: PatchViewMode | null = null,
): string {
  const t = STATIC_TEXT[locale];
  const scene = diagram.scene;
  const tierBands = scene.tierBands;
  const frames = scene.frames.filter((f) => visibleInPatch(f.patch, patchMode));
  const groups = scene.groups.filter((g) => visibleInPatch(g.patch, patchMode));
  const nodes = scene.nodes.filter((n) => visibleInPatch(n.patch, patchMode));
  const edges = scene.edges.filter((e) => visibleInPatch(e.patch, patchMode));

  const stageW = Math.max(scene.width, 640);
  const width = Math.max(stageW, 760);
  const offsetX = Math.max(0, Math.floor((width - stageW) / 2));
  const descLines = diagram.description ? sizedWrap(diagram.description, width - 56, 13) : [];
  const headerH = 48 + (descLines.length > 0 ? descLines.length * 18 + 8 : 0);
  const totalH = headerH + scene.height + 16;

  const titleById = new Map<string, string>([
    ...scene.frames.map((f): [string, string] => [f.id, f.title]),
    ...scene.nodes.map((n): [string, string] => [n.id, n.title]),
  ]);

  const defs =
    `<defs>` +
    `<pattern id="wb-dots" width="20" height="20" patternUnits="userSpaceOnUse">` +
    `<circle cx="10" cy="10" r="1" fill="#171717" fill-opacity="0.11"/>` +
    `</pattern>` +
    arrowMarkerSvg("wb-arr-default", "#64748b") +
    arrowMarkerSvg("wb-arr-removed", "#a21caf") +
    arrowMarkerSvg("wb-arr-added", "#0e7490") +
    `</defs>`;

  const tiersSvg = tierBands
    .map(
      (band) =>
        `<g data-tier="${esc(band.tier)}">` +
        `<rect x="${band.x}" y="${band.y}" width="${band.width}" height="${band.height}" rx="14" fill="#eff1f4" fill-opacity="0.62" stroke="#171717" stroke-opacity="0.14" stroke-dasharray="5 4"/>` +
        `<text x="${band.x + 14}" y="${band.y + 24}" font-size="12" font-weight="600" fill="#5c5c66">${esc(band.label)}</text>` +
        `</g>`,
    )
    .join("");

  const framesSvg = frames
    .map((frame) => {
      let fill = "#eff1f4";
      let fillOp = ' fill-opacity="0.78"';
      let stroke = "#171717";
      let strokeOp = ' stroke-opacity="0.14"';
      let sw = "1.5";
      let dash = frame.patch === "before" || frame.patch === "after" ? ' stroke-dasharray="6 4"' : "";
      if (frame.patch === "removed") {
        fill = "#fdf4ff";
        fillOp = "";
        stroke = "#a21caf";
        strokeOp = "";
        sw = "2";
      } else if (frame.patch === "added") {
        fill = "#ecfeff";
        fillOp = "";
        stroke = "#0e7490";
        strokeOp = "";
        sw = "2";
      } else if (frame.untrusted) {
        fill = "#fdf2ef";
        fillOp = "";
        stroke = "#b5523b";
        strokeOp = "";
        dash = ' stroke-dasharray="6 4"';
      } else if (frame.tintIndex !== null) {
        const tint = FRAME_TINTS[frame.tintIndex % FRAME_TINTS.length]!;
        fill = tint.bg;
        fillOp = "";
        stroke = tint.stroke;
        strokeOp = "";
        dash = ' stroke-dasharray="6 4"';
      }
      const headY = frame.patch !== null ? frame.headerRect.y : frame.y + 10;
      const meta = frame.technology ? `${frame.kindLabel} · ${frame.technology}` : frame.kindLabel;
      let cursorX = frame.x + 14;
      let headerParts = `<text x="${cursorX}" y="${headY + 15}" font-size="13" font-weight="600" fill="#171717">${esc(frame.title)}</text>`;
      cursorX += Math.ceil(sizedWidth(frame.title, 13)) + 10;
      if (meta) {
        headerParts += `<text x="${cursorX}" y="${headY + 15}" font-size="12" fill="#5c5c66">${esc(meta)}</text>`;
        cursorX += Math.ceil(sizedWidth(meta, 12)) + 8;
      }
      if (frame.untrusted) {
        const p = svgPill(cursorX, headY, t.untrusted, "#fae5df", "#991b1b");
        headerParts += p.svg;
        cursorX += p.width + 6;
      }
      for (const tag of frame.tags) {
        if (tag === "untrusted") continue;
        const p = svgPill(cursorX, headY, `#${tag}`, "#f1f2f4", "#4a4a52", "#d4d4d8");
        headerParts += p.svg;
        cursorX += p.width + 6;
      }
      if (frame.patch === "removed" || frame.patch === "added") {
        const p = svgPill(
          cursorX,
          headY,
          frame.patch === "removed" ? t.patchRemoved : t.patchAdded,
          frame.patch === "removed" ? "#a21caf" : "#0e7490",
          "#ffffff",
        );
        headerParts += p.svg;
      }
      const noteLines = frame.kind === "deploymentNode" && frame.description ? sizedWrap(frame.description, 400, 12) : [];
      const noteSvg = noteLines.length > 0 ? svgTextLines(frame.x + 14, headY + 34, noteLines, 12, "400", "#5c5c66") : "";
      const idAttr = frame.hitId ? ` id="${esc(frame.hitId)}"` : "";
      return (
        `<g${idAttr} data-frame-id="${esc(frame.id)}" data-node="${esc(frame.id)}"${patchAttr(frame.patch)}>` +
        `<rect x="${frame.x}" y="${frame.y}" width="${frame.width}" height="${frame.height}" rx="14" fill="${fill}"${fillOp} stroke="${stroke}"${strokeOp} stroke-width="${sw}"${dash}/>` +
        headerParts +
        noteSvg +
        `</g>`
      );
    })
    .join("");

  const groupsSvg = groups
    .map(
      (g) =>
        `<g data-group="${esc(g.id)}"${patchAttr(g.patch)}>` +
        `<rect x="${g.x}" y="${g.y}" width="${g.width}" height="${g.height}" rx="12" fill="#171717" fill-opacity="0.024" stroke="#171717" stroke-opacity="0.14" stroke-dasharray="5 4"/>` +
        `<rect x="${g.x + 11}" y="${g.y + 7}" width="${Math.ceil(sizedWidth(g.name, 12) + 16)}" height="20" rx="5" fill="#ffffff" stroke="#171717" stroke-opacity="0.10"/>` +
        `<text x="${g.x + 19}" y="${g.y + 21}" font-size="12" font-weight="600" fill="#4a4a52">${esc(g.name)}</text>` +
        `</g>`,
    )
    .join("");

  const edgesSvg = edges
    .map((edge) => {
      const d = edge.pathD || polylinePathD(edge.points);
      const stroke = edge.patch === "removed" ? "#a21caf" : edge.patch === "added" ? "#0e7490" : "#64748b";
      const sw = edge.patch === "removed" || edge.patch === "added" ? "2.2" : "1.6";
      const dash = edge.dashed ? ' stroke-dasharray="5 4"' : "";
      const marker =
        edge.patch === "removed"
          ? "url(#wb-arr-removed)"
          : edge.patch === "added"
            ? "url(#wb-arr-added)"
            : "url(#wb-arr-default)";
      return (
        `<g data-edge="${edge.index}" data-source="${esc(edge.source)}" data-target="${esc(edge.target)}"${patchAttr(edge.patch)}>` +
        `<path d="${esc(d)}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dash} marker-end="${marker}"/>` +
        `</g>`
      );
    })
    .join("");

  const nodesSvg = nodes
    .map((node) => {
      const isRemoved = node.patch === "removed";
      const isAdded = node.patch === "added";
      const cardFill = isRemoved ? "#fdf4ff" : isAdded ? "#ecfeff" : node.kind === "external" ? "#eaecef" : "#ffffff";
      const cardStroke = isRemoved ? "#a21caf" : isAdded ? "#0e7490" : "#d4d4d8";
      const sw = isRemoved || isAdded ? "2" : "1.5";
      const dash = node.patch === "before" || node.patch === "after" ? ' stroke-dasharray="5 4"' : "";

      let shapeSvg = "";
      if (node.kind === "store") {
        const ry = 10;
        const pad = 1.5;
        const x0 = node.x + pad;
        const x1 = node.x + node.width - pad;
        const rx = (x1 - x0) / 2;
        const cx = node.x + node.width / 2;
        const topY = node.y + ry + pad;
        const botY = node.y + node.height - ry - pad;
        const capFill = isRemoved ? "#fae8ff" : isAdded ? "#cffafe" : "#f4f5f7";
        const bodyD = `M ${x0} ${topY} L ${x0} ${botY} A ${rx} ${ry} 0 0 0 ${x1} ${botY} L ${x1} ${topY} A ${rx} ${ry} 0 0 0 ${x0} ${topY} Z`;
        shapeSvg =
          `<path d="${bodyD}" fill="${cardFill}" stroke="${cardStroke}" stroke-width="${sw}"${dash}/>` +
          `<ellipse cx="${cx}" cy="${topY}" rx="${rx}" ry="${ry}" fill="${capFill}" stroke="${cardStroke}" stroke-width="${sw}"${dash}/>`;
      } else {
        shapeSvg = `<rect x="${node.x}" y="${node.y}" width="${node.width}" height="${node.height}" rx="10" fill="${cardFill}" stroke="${cardStroke}" stroke-width="${sw}"${dash}/>`;
      }

      if (node.kind === "person") {
        const cx = node.x + node.width / 2;
        const cy = node.y - 2;
        shapeSvg +=
          `<circle cx="${cx}" cy="${cy}" r="17" fill="#ffffff" stroke="${cardStroke}" stroke-width="1.5"/>` +
          placeSvgFragment(ICON_ACTOR_AVATAR, cx - 9, cy - 9, 18, "#4a4a52");
      }

      let patchSvg = "";
      if (isRemoved || isAdded) {
        const label = isRemoved ? t.patchRemoved : t.patchAdded;
        const pw = Math.ceil(sizedWidth(label, 11) + 14);
        const px = node.x + node.width - pw - 10;
        const py = node.y - 10;
        patchSvg =
          `<rect x="${px}" y="${py}" width="${pw}" height="18" rx="9" fill="${isRemoved ? "#a21caf" : "#0e7490"}"/>` +
          `<text x="${px + pw / 2}" y="${py + 13}" text-anchor="middle" font-size="11" font-weight="600" fill="#ffffff">${esc(label)}</text>`;
      }

      const padX = node.kind === "store" ? 16 : 12;
      let innerY = node.y + (node.kind === "store" ? 26 : node.kind === "person" ? 19 : 10);
      const innerW = node.width - padX * 2;

      let pillsSvg = "";
      const hasDrill = node.drillViewId !== null;
      const badge = nodeBadgeSpec(t, node);
      if (hasDrill || badge !== null) {
        if (hasDrill) {
          pillsSvg += svgPill(node.x + padX, innerY, t.drillButton, "#eff6ff", "#1e40af").svg;
        }
        if (badge !== null) {
          const bw = Math.ceil(sizedWidth(badge.label, 11.5) + 14);
          pillsSvg += svgPill(node.x + node.width - padX - bw, innerY, badge.label, badge.bg, badge.ink).svg;
        }
        innerY += 25;
      }

      let titleX = node.x + padX;
      let iconSvg = "";
      if (node.kind !== "person") {
        iconSvg = placeSvgFragment(node.iconSvg ?? kindIcon(node.kind), titleX, innerY + 1, 18, "#4a4a52");
        titleX += 25;
      }
      const titleSvg = `<text x="${titleX}" y="${innerY + 15}" font-size="14" font-weight="600" fill="#171717">${esc(node.title)}</text>`;
      innerY += 23;

      const descLinesNode = node.description ? sizedWrap(node.description, innerW, 12) : [];
      const descSvg = descLinesNode.length > 0 ? svgTextLines(node.x + padX, innerY + 12, descLinesNode, 12, "400", "#4a4a52", "start", 16) : "";

      const kindMeta = node.technology ? `${node.kindLabel} · ${node.technology}` : node.kindLabel;
      const kindY = node.y + node.height - (node.kind === "store" ? 14 : 10);
      const kindSvg = `<text x="${node.x + padX}" y="${kindY}" font-size="12" fill="#5c5c66">${esc(kindMeta)}</text>`;
      const idAttr = node.hitId ? ` id="${esc(node.hitId)}"` : "";

      return (
        `<g${idAttr} data-node="${esc(node.id)}" data-kind="${esc(node.kind)}"${patchAttr(node.patch)}>` +
        shapeSvg +
        patchSvg +
        pillsSvg +
        iconSvg +
        titleSvg +
        descSvg +
        kindSvg +
        `</g>`
      );
    })
    .join("");

  const labelsSvg = edges
    .map((edge) => {
      if (!edge.label) return "";
      const rawText = edge.isLowerRefinement ? `${edge.label} (${t.edgeLower})` : edge.label;
      const maxW = edge.labelRect ? Math.max(120, edge.labelRect.width - 14) : 168;
      const lines = sizedWrap(rawText, maxW, 12);
      const boxW = edge.labelRect ? edge.labelRect.width : Math.ceil(Math.max(...lines.map((l) => sizedWidth(l, 12))) + 16);
      const boxH = edge.labelRect ? Math.max(edge.labelRect.height, lines.length * 16 + 8) : lines.length * 16 + 8;
      const center = edge.labelRect
        ? { x: edge.labelRect.x + edge.labelRect.width / 2, y: edge.labelRect.y + edge.labelRect.height / 2 }
        : polylineMidpoint(edge.points);
      const rx = Math.round(center.x - boxW / 2);
      const ry = Math.round(center.y - boxH / 2);
      const stroke = edge.patch === "removed" ? "#a21caf" : edge.patch === "added" ? "#0e7490" : "#d4d4d8";
      const ink = edge.patch === "removed" ? "#a21caf" : edge.patch === "added" ? "#0e7490" : "#4a4a52";
      const idAttr = edge.hitId ? ` id="${esc(edge.hitId)}"` : "";
      return (
        `<g${idAttr} data-edge="${edge.index}"${patchAttr(edge.patch)}>` +
        `<rect x="${rx}" y="${ry}" width="${boxW}" height="${boxH}" rx="11" fill="#ffffff" fill-opacity="0.96" stroke="${stroke}"/>` +
        svgTextLines(rx + boxW / 2, ry + 16, lines, 12, "500", ink, "middle", 16) +
        `</g>`
      );
    })
    .join("");

  const headerSvg =
    `<rect width="${width}" height="${headerH}" fill="#ffffff"/>` +
    `<line x1="0" y1="${headerH}" x2="${width}" y2="${headerH}" stroke="#171717" stroke-opacity="0.10"/>` +
    `<text x="28" y="30" font-size="18" font-weight="600" fill="#171717">${esc(diagram.title)}</text>` +
    (descLines.length > 0 ? svgTextLines(28, 52, descLines, 13, "400", "#4a4a52", "start", 18) : "");

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${totalH}" viewBox="0 0 ${width} ${totalH}" font-family="${SVG_FONT}" font-size="14">` +
    defs +
    `<rect width="${width}" height="${totalH}" fill="#f7f7f8"/>` +
    `<rect y="${headerH}" width="${width}" height="${scene.height + 16}" fill="url(#wb-dots)"/>` +
    headerSvg +
    `<g transform="translate(${offsetX},${headerH})">${tiersSvg}${framesSvg}${groupsSvg}${edgesSvg}${nodesSvg}${labelsSvg}</g>` +
    `</svg>`
  );
}

export function sceneSvgExporterJs(locale: Locale): string {
  const t = STATIC_TEXT[locale];
  const fallbackIconsJson = JSON.stringify(KIND_ICONS);
  return String.raw`
function exportSceneSvg(diagram, patchMode) {
  const SVG_FONT = ${JSON.stringify(SVG_FONT)};
  const FALLBACK_ICONS = ${fallbackIconsJson};
  const ACTOR_AVATAR = ${JSON.stringify(ICON_ACTOR_AVATAR)};
  const FRAME_TINTS = [
    { bg: "#f4f0fb", stroke: "#6f4fb0" },
    { bg: "#eef7f1", stroke: "#2f7d4f" },
    { bg: "#fdf8e8", stroke: "#a07a12" },
    { bg: "#eff6ff", stroke: "#1d5bbf" }
  ];
  const T = {
    statusViolation: "${jsDouble(t.statusViolation)}",
    statusFixNeeded: "${jsDouble(t.statusFixNeeded)}",
    statusReview: "${jsDouble(t.statusReview)}",
    statusTheory: "${jsDouble(t.statusTheory)}",
    statusContract: "${jsDouble(t.statusContract)}",
    statusVerified: "${jsDouble(t.statusVerified)}",
    statusPending: "${jsDouble(t.statusPending)}",
    untrusted: "${jsDouble(t.untrusted)}",
    drillButton: "${jsDouble(t.drillButton)}",
    edgeLower: "${jsDouble(t.edgeLower)}",
    patchRemoved: "${jsDouble(t.patchRemoved)}",
    patchAdded: "${jsDouble(t.patchAdded)}"
  };

  function esc(v) {
    return String(v == null ? "" : v)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function charWidth(ch) {
    const code = ch.codePointAt(0) || 0;
    if (
      (code >= 0x2e80 && code <= 0x9fff) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xff01 && code <= 0xff60) ||
      (code >= 0x20000 && code <= 0x2fa1f)
    ) {
      return 14;
    }
    return 7.8;
  }

  function textWidth(str, size) {
    let w = 0;
    for (const ch of String(str || "")) w += charWidth(ch);
    return (w * size) / 14;
  }

  function wrapLines(str, maxWidth, size) {
    const raw = String(str || "").trim();
    if (!raw) return [];
    const out = [];
    let cur = "";
    let curW = 0;
    for (const ch of raw) {
      if (ch === "\n") {
        if (cur) out.push(cur);
        cur = "";
        curW = 0;
        continue;
      }
      const cw = (charWidth(ch) * size) / 14;
      if (cur && curW + cw > maxWidth) {
        out.push(cur.trimEnd());
        cur = ch === " " ? "" : ch;
        curW = ch === " " ? 0 : cw;
      } else {
        cur += ch;
        curW += cw;
      }
    }
    if (cur) out.push(cur.trimEnd());
    return out;
  }

  function visibleInPatch(patch, mode) {
    if (mode === "before") return patch !== "added" && patch !== "after";
    if (mode === "after") return patch !== "removed" && patch !== "before";
    return true;
  }

  function patchAttr(patch) {
    return patch ? ' data-patch="' + esc(patch) + '"' : "";
  }

  function polylinePathD(points) {
    if (!points || points.length === 0) return "";
    return points.map((p, idx) => (idx === 0 ? "M" : "L") + p.x + " " + p.y).join(" ");
  }

  function polylineMidpoint(points) {
    if (!points || points.length === 0) return { x: 0, y: 0 };
    if (points.length === 1) return points[0];
    let total = 0;
    const segs = [];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      segs.push({ a, b, len });
      total += len;
    }
    let remain = total / 2;
    for (const s of segs) {
      if (remain <= s.len || s.len === 0) {
        const ratio = s.len === 0 ? 0 : remain / s.len;
        return { x: s.a.x + (s.b.x - s.a.x) * ratio, y: s.a.y + (s.b.y - s.a.y) * ratio };
      }
      remain -= s.len;
    }
    return points[Math.floor(points.length / 2)];
  }

  function placeSvgFragment(fragment, x, y, size, color) {
    if (!fragment) return "";
    const trimmed = String(fragment).trim();
    if (trimmed.startsWith("<svg")) {
      const openEnd = trimmed.indexOf(">");
      if (openEnd > 0) {
        const openTag = trimmed.slice(0, openEnd).replace(/\s(?:width|height|x|y)="[^"]*"/g, "");
        const vb = /\sviewBox="/.test(openTag) ? "" : ' viewBox="0 0 20 20"';
        return '<g color="' + color + '">' + openTag + vb + ' x="' + x + '" y="' + y + '" width="' + size + '" height="' + size + '">' + trimmed.slice(openEnd + 1) + "</g>";
      }
    }
    return '<svg x="' + x + '" y="' + y + '" width="' + size + '" height="' + size + '" viewBox="0 0 20 20" color="' + color + '">' + trimmed + "</svg>";
  }

  function svgTextLines(x, y, lines, size, weight, fill, anchor, lineHeight) {
    if (!lines || lines.length === 0) return "";
    const lh = lineHeight || Math.round(size * 1.38);
    const tspans = lines.map((line, idx) => '<tspan x="' + x + '" dy="' + (idx === 0 ? 0 : lh) + '">' + esc(line) + "</tspan>").join("");
    return '<text x="' + x + '" y="' + y + '" text-anchor="' + (anchor || "start") + '" font-size="' + size + '" font-weight="' + weight + '" fill="' + fill + '">' + tspans + "</text>";
  }

  function svgPill(x, y, label, bg, ink, border) {
    const w = Math.ceil(textWidth(label, 11.5) + 14);
    const strokeAttr = border ? ' stroke="' + border + '" stroke-width="1"' : "";
    return {
      width: w,
      svg: '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="20" rx="5" fill="' + bg + '"' + strokeAttr + "/>" +
        '<text x="' + (x + w / 2) + '" y="' + (y + 14) + '" text-anchor="middle" font-size="11.5" font-weight="600" fill="' + ink + '">' + esc(label) + "</text>"
    };
  }

  function arrowMarker(id, fill) {
    return '<marker id="' + id + '" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse"><path d="M 1.5 1.8 L 8.8 5 L 1.5 8.2 z" fill="' + fill + '"/></marker>';
  }

  function hasContractLink(node) {
    const v = node.verification || {};
    return Boolean(v.hasOwnContract || node.contractModule || (node.primaryOpenId && (node.primaryOpenId.startsWith("contract:") || node.primaryOpenId.startsWith("box:"))));
  }

  function hasTheoryLink(node) {
    return Boolean(node.kind === "theory" || (node.primaryOpenId && node.primaryOpenId.startsWith("theory:")));
  }

  function nodeBadgeSpec(node) {
    const v = node.verification;
    if (!v) return null;
    const hasRealViolation = v.poFailed > 0 || v.wiringViolationCount > 0 || (v.status === "violation" && !v.diagnosticErrorCount);
    if (hasRealViolation) return { label: T.statusViolation, bg: "#fef2f2", ink: "#b91c1c" };
    if (v.diagnosticErrorCount > 0) return { label: T.statusFixNeeded, bg: "#fffbeb", ink: "#92400e" };
    if (v.status === "warning" || v.diagnosticWarningCount > 0) return { label: T.statusReview, bg: "#fffbeb", ink: "#92400e" };
    if (hasTheoryLink(node) && v.status === "verified") return { label: "✓ " + T.statusTheory, bg: "#f0fdf4", ink: "#166534" };
    if (hasTheoryLink(node)) return { label: T.statusTheory, bg: "#f5f3ff", ink: "#5b21b6" };
    if (hasContractLink(node) && v.status === "verified") return { label: "✓ " + T.statusContract, bg: "#f0fdf4", ink: "#166534" };
    if (hasContractLink(node)) return { label: T.statusContract, bg: "#fff7ed", ink: "#9a3412" };
    if (v.status === "verified" && v.wiringPassCount > 0) return { label: "✓ " + T.statusVerified, bg: "#f0fdf4", ink: "#166534" };
    if (v.status === "pending" && v.wiringModules && v.wiringModules.length > 0) return { label: T.statusPending, bg: "#f4f4f5", ink: "#52525b" };
    return null;
  }

  const scene = diagram.scene;
  const tierBands = scene.tierBands || [];
  const frames = (scene.frames || []).filter((f) => visibleInPatch(f.patch, patchMode));
  const groups = (scene.groups || []).filter((g) => visibleInPatch(g.patch, patchMode));
  const nodes = (scene.nodes || []).filter((n) => visibleInPatch(n.patch, patchMode));
  const edges = (scene.edges || []).filter((e) => visibleInPatch(e.patch, patchMode));

  const stageW = Math.max(scene.width || 640, 640);
  const width = Math.max(stageW, 760);
  const offsetX = Math.max(0, Math.floor((width - stageW) / 2));
  const descLines = diagram.description ? wrapLines(diagram.description, width - 56, 13) : [];
  const headerH = 48 + (descLines.length > 0 ? descLines.length * 18 + 8 : 0);
  const sceneH = scene.height || 480;
  const totalH = headerH + sceneH + 16;

  const defs =
    "<defs>" +
    '<pattern id="wb-dots" width="20" height="20" patternUnits="userSpaceOnUse"><circle cx="10" cy="10" r="1" fill="#171717" fill-opacity="0.11"/></pattern>' +
    arrowMarker("wb-arr-default", "#64748b") +
    arrowMarker("wb-arr-removed", "#a21caf") +
    arrowMarker("wb-arr-added", "#0e7490") +
    "</defs>";

  const tiersSvg = tierBands.map((band) =>
    '<g data-tier="' + esc(band.tier) + '">' +
      '<rect x="' + band.x + '" y="' + band.y + '" width="' + band.width + '" height="' + band.height + '" rx="14" fill="#eff1f4" fill-opacity="0.62" stroke="#171717" stroke-opacity="0.14" stroke-dasharray="5 4"/>' +
      '<text x="' + (band.x + 14) + '" y="' + (band.y + 24) + '" font-size="12" font-weight="600" fill="#5c5c66">' + esc(band.label) + "</text>" +
    "</g>"
  ).join("");

  const framesSvg = frames.map((frame) => {
    let fill = "#eff1f4";
    let fillOp = ' fill-opacity="0.78"';
    let stroke = "#171717";
    let strokeOp = ' stroke-opacity="0.14"';
    let sw = "1.5";
    let dash = frame.patch === "before" || frame.patch === "after" ? ' stroke-dasharray="6 4"' : "";
    if (frame.patch === "removed") {
      fill = "#fdf4ff"; fillOp = ""; stroke = "#a21caf"; strokeOp = ""; sw = "2";
    } else if (frame.patch === "added") {
      fill = "#ecfeff"; fillOp = ""; stroke = "#0e7490"; strokeOp = ""; sw = "2";
    } else if (frame.untrusted) {
      fill = "#fdf2ef"; fillOp = ""; stroke = "#b5523b"; strokeOp = ""; dash = ' stroke-dasharray="6 4"';
    } else if (frame.tintIndex !== null && frame.tintIndex !== undefined) {
      const tint = FRAME_TINTS[frame.tintIndex % FRAME_TINTS.length];
      fill = tint.bg; fillOp = ""; stroke = tint.stroke; strokeOp = ""; dash = ' stroke-dasharray="6 4"';
    }
    const headY = frame.patch && frame.headerRect ? frame.headerRect.y : frame.y + 10;
    const meta = frame.technology ? frame.kindLabel + " · " + frame.technology : frame.kindLabel;
    let cursorX = frame.x + 14;
    let headerParts = '<text x="' + cursorX + '" y="' + (headY + 15) + '" font-size="13" font-weight="600" fill="#171717">' + esc(frame.title) + "</text>";
    cursorX += Math.ceil(textWidth(frame.title, 13)) + 10;
    if (meta) {
      headerParts += '<text x="' + cursorX + '" y="' + (headY + 15) + '" font-size="12" fill="#5c5c66">' + esc(meta) + "</text>";
      cursorX += Math.ceil(textWidth(meta, 12)) + 8;
    }
    if (frame.untrusted) {
      const p = svgPill(cursorX, headY, T.untrusted, "#fae5df", "#991b1b");
      headerParts += p.svg;
      cursorX += p.width + 6;
    }
    for (const tag of frame.tags || []) {
      if (tag === "untrusted") continue;
      const p = svgPill(cursorX, headY, "#" + tag, "#f1f2f4", "#4a4a52", "#d4d4d8");
      headerParts += p.svg;
      cursorX += p.width + 6;
    }
    if (frame.patch === "removed" || frame.patch === "added") {
      const p = svgPill(cursorX, headY, frame.patch === "removed" ? T.patchRemoved : T.patchAdded, frame.patch === "removed" ? "#a21caf" : "#0e7490", "#ffffff");
      headerParts += p.svg;
    }
    const noteLines = frame.kind === "deploymentNode" && frame.description ? wrapLines(frame.description, 400, 12) : [];
    const noteSvg = noteLines.length > 0 ? svgTextLines(frame.x + 14, headY + 34, noteLines, 12, "400", "#5c5c66", "start", 17) : "";
    const idAttr = frame.hitId ? ' id="' + esc(frame.hitId) + '"' : "";
    return "<g" + idAttr + ' data-frame-id="' + esc(frame.id) + '" data-node="' + esc(frame.id) + '"' + patchAttr(frame.patch) + ">" +
      '<rect x="' + frame.x + '" y="' + frame.y + '" width="' + frame.width + '" height="' + frame.height + '" rx="14" fill="' + fill + '"' + fillOp + ' stroke="' + stroke + '"' + strokeOp + ' stroke-width="' + sw + '"' + dash + "/>" +
      headerParts + noteSvg + "</g>";
  }).join("");

  const groupsSvg = groups.map((g) =>
    '<g data-group="' + esc(g.id) + '"' + patchAttr(g.patch) + ">" +
      '<rect x="' + g.x + '" y="' + g.y + '" width="' + g.width + '" height="' + g.height + '" rx="12" fill="#171717" fill-opacity="0.024" stroke="#171717" stroke-opacity="0.14" stroke-dasharray="5 4"/>' +
      '<rect x="' + (g.x + 11) + '" y="' + (g.y + 7) + '" width="' + Math.ceil(textWidth(g.name, 12) + 16) + '" height="20" rx="5" fill="#ffffff" stroke="#171717" stroke-opacity="0.10"/>' +
      '<text x="' + (g.x + 19) + '" y="' + (g.y + 21) + '" font-size="12" font-weight="600" fill="#4a4a52">' + esc(g.name) + "</text>" +
    "</g>"
  ).join("");

  const edgesSvg = edges.map((edge) => {
    const d = edge.pathD || polylinePathD(edge.points);
    const stroke = edge.patch === "removed" ? "#a21caf" : edge.patch === "added" ? "#0e7490" : "#64748b";
    const sw = edge.patch === "removed" || edge.patch === "added" ? "2.2" : "1.6";
    const dash = edge.dashed ? ' stroke-dasharray="5 4"' : "";
    const marker = edge.patch === "removed" ? "url(#wb-arr-removed)" : edge.patch === "added" ? "url(#wb-arr-added)" : "url(#wb-arr-default)";
    return '<g data-edge="' + edge.index + '" data-source="' + esc(edge.source) + '" data-target="' + esc(edge.target) + '"' + patchAttr(edge.patch) + ">" +
      '<path d="' + esc(d) + '" fill="none" stroke="' + stroke + '" stroke-width="' + sw + '" stroke-linecap="round" stroke-linejoin="round"' + dash + ' marker-end="' + marker + '"/>' +
    "</g>";
  }).join("");

  const nodesSvg = nodes.map((node) => {
    const isRemoved = node.patch === "removed";
    const isAdded = node.patch === "added";
    const cardFill = isRemoved ? "#fdf4ff" : isAdded ? "#ecfeff" : node.kind === "external" ? "#eaecef" : "#ffffff";
    const cardStroke = isRemoved ? "#a21caf" : isAdded ? "#0e7490" : "#d4d4d8";
    const sw = isRemoved || isAdded ? "2" : "1.5";
    const dash = node.patch === "before" || node.patch === "after" ? ' stroke-dasharray="5 4"' : "";
    let shapeSvg = "";
    if (node.kind === "store") {
      const ry = 10;
      const pad = 1.5;
      const x0 = node.x + pad;
      const x1 = node.x + node.width - pad;
      const rx = (x1 - x0) / 2;
      const cx = node.x + node.width / 2;
      const topY = node.y + ry + pad;
      const botY = node.y + node.height - ry - pad;
      const capFill = isRemoved ? "#fae8ff" : isAdded ? "#cffafe" : "#f4f5f7";
      const bodyD = "M " + x0 + " " + topY + " L " + x0 + " " + botY + " A " + rx + " " + ry + " 0 0 0 " + x1 + " " + botY + " L " + x1 + " " + topY + " A " + rx + " " + ry + " 0 0 0 " + x0 + " " + topY + " Z";
      shapeSvg = '<path d="' + bodyD + '" fill="' + cardFill + '" stroke="' + cardStroke + '" stroke-width="' + sw + '"' + dash + "/>" +
        '<ellipse cx="' + cx + '" cy="' + topY + '" rx="' + rx + '" ry="' + ry + '" fill="' + capFill + '" stroke="' + cardStroke + '" stroke-width="' + sw + '"' + dash + "/>";
    } else {
      shapeSvg = '<rect x="' + node.x + '" y="' + node.y + '" width="' + node.width + '" height="' + node.height + '" rx="10" fill="' + cardFill + '" stroke="' + cardStroke + '" stroke-width="' + sw + '"' + dash + "/>";
    }
    if (node.kind === "person") {
      const cx = node.x + node.width / 2;
      const cy = node.y - 2;
      shapeSvg += '<circle cx="' + cx + '" cy="' + cy + '" r="17" fill="#ffffff" stroke="' + cardStroke + '" stroke-width="1.5"/>' +
        placeSvgFragment(ACTOR_AVATAR, cx - 9, cy - 9, 18, "#4a4a52");
    }
    let patchSvg = "";
    if (isRemoved || isAdded) {
      const label = isRemoved ? T.patchRemoved : T.patchAdded;
      const pw = Math.ceil(textWidth(label, 11) + 14);
      const px = node.x + node.width - pw - 10;
      const py = node.y - 10;
      patchSvg = '<rect x="' + px + '" y="' + py + '" width="' + pw + '" height="18" rx="9" fill="' + (isRemoved ? "#a21caf" : "#0e7490") + '"/>' +
        '<text x="' + (px + pw / 2) + '" y="' + (py + 13) + '" text-anchor="middle" font-size="11" font-weight="600" fill="#ffffff">' + esc(label) + "</text>";
    }
    const padX = node.kind === "store" ? 16 : 12;
    let innerY = node.y + (node.kind === "store" ? 26 : node.kind === "person" ? 19 : 10);
    const innerW = node.width - padX * 2;
    let pillsSvg = "";
    const hasDrill = Boolean(node.drillViewId);
    const badge = nodeBadgeSpec(node);
    if (hasDrill || badge) {
      if (hasDrill) pillsSvg += svgPill(node.x + padX, innerY, T.drillButton, "#eff6ff", "#1e40af").svg;
      if (badge) {
        const bw = Math.ceil(textWidth(badge.label, 11.5) + 14);
        pillsSvg += svgPill(node.x + node.width - padX - bw, innerY, badge.label, badge.bg, badge.ink).svg;
      }
      innerY += 25;
    }
    let titleX = node.x + padX;
    let iconSvg = "";
    if (node.kind !== "person") {
      const fallback = FALLBACK_ICONS[node.kind] || FALLBACK_ICONS.component;
      iconSvg = placeSvgFragment(node.iconSvg || fallback, titleX, innerY + 1, 18, "#4a4a52");
      titleX += 25;
    }
    const titleSvg = '<text x="' + titleX + '" y="' + (innerY + 15) + '" font-size="14" font-weight="600" fill="#171717">' + esc(node.title) + "</text>";
    innerY += 23;
    const descLinesNode = node.description ? wrapLines(node.description, innerW, 12) : [];
    const descSvg = descLinesNode.length > 0 ? svgTextLines(node.x + padX, innerY + 12, descLinesNode, 12, "400", "#4a4a52", "start", 16) : "";
    const kindMeta = node.technology ? node.kindLabel + " · " + node.technology : node.kindLabel;
    const kindY = node.y + node.height - (node.kind === "store" ? 14 : 10);
    const kindSvg = '<text x="' + (node.x + padX) + '" y="' + kindY + '" font-size="12" fill="#5c5c66">' + esc(kindMeta) + "</text>";
    const idAttr = node.hitId ? ' id="' + esc(node.hitId) + '"' : "";
    return "<g" + idAttr + ' data-node="' + esc(node.id) + '" data-kind="' + esc(node.kind) + '"' + patchAttr(node.patch) + ">" +
      shapeSvg + patchSvg + pillsSvg + iconSvg + titleSvg + descSvg + kindSvg + "</g>";
  }).join("");

  const labelsSvg = edges.map((edge) => {
    if (!edge.label) return "";
    const rawText = edge.isLowerRefinement ? edge.label + " (" + T.edgeLower + ")" : edge.label;
    const maxW = edge.labelRect ? Math.max(120, edge.labelRect.width - 14) : 168;
    const lines = wrapLines(rawText, maxW, 12);
    const boxW = edge.labelRect ? edge.labelRect.width : Math.ceil(Math.max(...lines.map((l) => textWidth(l, 12))) + 16);
    const boxH = edge.labelRect ? Math.max(edge.labelRect.height, lines.length * 16 + 8) : lines.length * 16 + 8;
    const center = edge.labelRect
      ? { x: edge.labelRect.x + edge.labelRect.width / 2, y: edge.labelRect.y + edge.labelRect.height / 2 }
      : polylineMidpoint(edge.points);
    const rx = Math.round(center.x - boxW / 2);
    const ry = Math.round(center.y - boxH / 2);
    const stroke = edge.patch === "removed" ? "#a21caf" : edge.patch === "added" ? "#0e7490" : "#d4d4d8";
    const ink = edge.patch === "removed" ? "#a21caf" : edge.patch === "added" ? "#0e7490" : "#4a4a52";
    const idAttr = edge.hitId ? ' id="' + esc(edge.hitId) + '"' : "";
    return "<g" + idAttr + ' data-edge="' + edge.index + '"' + patchAttr(edge.patch) + ">" +
      '<rect x="' + rx + '" y="' + ry + '" width="' + boxW + '" height="' + boxH + '" rx="11" fill="#ffffff" fill-opacity="0.96" stroke="' + stroke + '"/>' +
      svgTextLines(rx + boxW / 2, ry + 16, lines, 12, "500", ink, "middle", 16) +
    "</g>";
  }).join("");

  const headerSvg =
    '<rect width="' + width + '" height="' + headerH + '" fill="#ffffff"/>' +
    '<line x1="0" y1="' + headerH + '" x2="' + width + '" y2="' + headerH + '" stroke="#171717" stroke-opacity="0.10"/>' +
    '<text x="28" y="30" font-size="18" font-weight="600" fill="#171717">' + esc(diagram.title) + "</text>" +
    (descLines.length > 0 ? svgTextLines(28, 52, descLines, 13, "400", "#4a4a52", "start", 18) : "");

  return '<svg xmlns="http:/' + '/www.w3.org/2000/svg" width="' + width + '" height="' + totalH + '" viewBox="0 0 ' + width + " " + totalH + '" font-family="' + SVG_FONT + '" font-size="14">' +
    defs +
    '<rect width="' + width + '" height="' + totalH + '" fill="#f7f7f8"/>' +
    '<rect y="' + headerH + '" width="' + width + '" height="' + (sceneH + 16) + '" fill="url(#wb-dots)"/>' +
    headerSvg +
    '<g transform="translate(' + offsetX + "," + headerH + ')">' + tiersSvg + framesSvg + groupsSvg + edgesSvg + nodesSvg + labelsSvg + "</g>" +
  "</svg>";
}
`;
}
