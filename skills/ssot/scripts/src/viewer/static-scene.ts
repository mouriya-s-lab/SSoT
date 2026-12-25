import type { Locale } from "../locale";
import { type C4NodeKind, type ExternalPartKind, externalPartKind } from "../render/c4";
import { type LayerTier, TIER_ORDER } from "../render/layers";
import type { Point, Rect } from "../render/route";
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
import { uiTerms } from "./ui-terms";
import type {
  C4LevelTag,
  SceneEdge,
  SceneFrame,
  SceneNode,
  ScenePatch,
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

export interface Badge {
  readonly icon: string | null;
  readonly text: string;
}

export type StatusTone = "violation" | "warning" | "verified" | "theory" | "contract" | "pending";

export interface DrawnStatus {
  readonly tone: StatusTone;
  readonly badge: Badge;
}

export type Swatch =
  | { readonly kind: "svg"; readonly svg: string }
  | { readonly kind: "glyph"; readonly svg: string }
  | { readonly kind: "card" | "frame"; readonly external: boolean }
  | { readonly kind: "group" }
  | { readonly kind: "drill"; readonly badge: Badge }
  | { readonly kind: "status"; readonly status: DrawnStatus };

export interface DrawnTier extends Rect {
  readonly label: string;
}

export interface DrawnFrame extends Rect {
  readonly look: "plain" | "external" | "untrusted" | "tint0" | "tint1" | "tint2" | "tint3";
  readonly patch: ScenePatch | null;
  readonly headTop: number;
  readonly title: string;
  readonly meta: string | null;
  readonly untrusted: Badge | null;
  readonly tags: readonly string[];
  readonly drill: Badge | null;
  readonly patchTag: string | null;
  readonly note: string | null;
}

export interface DrawnGroup extends Rect {
  readonly name: string;
}

export interface DrawnEdge {
  readonly path: string;
  readonly dashed: boolean;
  readonly patch: ScenePatch | null;
}

export interface DrawnCard extends Rect {
  readonly look: "card" | "person" | "store";
  readonly external: boolean;
  readonly patch: ScenePatch | null;
  readonly patchTag: string | null;
  readonly icon: string;
  readonly drill: Badge | null;
  readonly status: DrawnStatus | null;
  readonly title: string;
  readonly description: string | null;
  readonly kind: string;
}

export interface DrawnPill {
  readonly edge: number;
  readonly x: number;
  readonly y: number;
  readonly shareX: number;
  readonly shareY: number;
  readonly maxWidth: number | null;
  readonly text: string;
  readonly lower: string | null;
  readonly patch: ScenePatch | null;
}

export interface DrawnLegendItem {
  readonly swatch: Swatch;
  readonly label: string;
}

export interface SceneDrawing {
  readonly lang: "zh-CN" | "en";
  readonly width: number;
  readonly stageX: number;
  readonly height: number;
  readonly icon: string;
  readonly title: string;
  readonly description: string | null;
  readonly tiers: readonly DrawnTier[];
  readonly frames: readonly DrawnFrame[];
  readonly groups: readonly DrawnGroup[];
  readonly edges: readonly DrawnEdge[];
  readonly cards: readonly DrawnCard[];
  readonly pills: readonly DrawnPill[];
  readonly legend: readonly DrawnLegendItem[];
}

export interface SvgSceneInput {
  readonly id?: string;
  readonly kind?: "view" | "deployment" | "layers";
  readonly title: string;
  readonly description: string;
  readonly scene: SpatialScene;
}

interface StaticText {
  readonly statusViolation: string;
  readonly statusPartial: string;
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
  readonly externalParts: Readonly<Record<ExternalPartKind, string>>;
  readonly externalBoundaryLegend: string;
  readonly tiers: Readonly<Record<LayerTier, string>>;
  readonly boundaryLegend: string;
  readonly boundaryPrefix: string;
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
    statusViolation: "冲突",
    statusPartial: "部分试过",
    statusFixNeeded: "待修复",
    statusReview: "待检查",
    statusTheory: "共享规则",
    statusContract: "业务规则",
    statusVerified: "通过",
    statusPending: "待推演",
    untrusted: uiTerms("zh").builtinTags.untrusted.label,
    drillButton: "子视图",
    edgeLower: uiTerms("zh").common.edgeLower,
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
    externalParts: { container: "外部容器", store: "外部数据存储", component: "外部组件" },
    externalBoundaryLegend: "边界 · 外部系统及其部件",
    tiers: {
      business: "核心业务",
      architecture: "基础架构",
      store: "数据存储",
      theory: uiTerms("zh").modelTree.sharedRules,
    },
    boundaryLegend: "边界 · 本视图展开的元素",
    boundaryPrefix: "边界",
    deploymentPrefix: "部署节点",
    groupLegend: "分组",
    callLegend: "调用 · 发起方 → 被调用方",
    asyncCallLegend: "异步或下层细化调用 · 发起方 → 被调用方",
    layerDepLegend: uiTerms("zh").common.layersLegend,
    drillViewLegend: "打开该元素的子视图",
    drillContractLegend: "打开该元素的业务规则",
    drillTheoryLegend: "打开该模块的共享业务规则",
  },
  en: {
    statusViolation: "Conflict",
    statusPartial: "Partly searched",
    statusFixNeeded: "Fix needed",
    statusReview: "Review",
    statusTheory: "Shared rules",
    statusContract: "Rules",
    statusVerified: "Passed",
    statusPending: "Pending",
    untrusted: uiTerms("en").builtinTags.untrusted.label,
    drillButton: "Subview",
    edgeLower: uiTerms("en").common.edgeLower,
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
    externalParts: { container: "External Container", store: "External Container: Data Store", component: "External Component" },
    externalBoundaryLegend: "Boundary · External system and its parts",
    tiers: {
      business: "Business domain",
      architecture: "Foundation",
      store: "Data store",
      theory: uiTerms("en").modelTree.sharedRules,
    },
    boundaryLegend: "Boundary · element opened in this view",
    boundaryPrefix: "Boundary",
    deploymentPrefix: "Deployment Node",
    groupLegend: "Group",
    callLegend: "Call · initiator → callee",
    asyncCallLegend: "Async or nested call · initiator → callee",
    layerDepLegend: uiTerms("en").common.layersLegend,
    drillViewLegend: "opens the element's own view",
    drillContractLegend: "opens the element's business rules",
    drillTheoryLegend: "opens the module's shared business rules",
  },
};

const SVG_FONT = "'IBM Plex Sans', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', -apple-system, BlinkMacSystemFont, sans-serif";

const FRAME_TINTS: readonly { readonly bg: string; readonly stroke: string }[] = [
  { bg: "#f4f0fb", stroke: "#6f4fb0" },
  { bg: "#eef7f1", stroke: "#2f7d4f" },
  { bg: "#fdf8e8", stroke: "#a07a12" },
  { bg: "#eff6ff", stroke: "#1d5bbf" },
];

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

const drillBadge = (t: StaticText): Badge => ({ icon: ICON_DRILL_DOWN, text: t.drillButton });

const contractStatus = (t: StaticText): DrawnStatus => ({ tone: "contract", badge: { icon: null, text: t.statusContract } });

const theoryStatus = (t: StaticText): DrawnStatus => ({ tone: "theory", badge: { icon: null, text: t.statusTheory } });

function drawnStatus(t: StaticText, node: SceneNode): DrawnStatus | null {
  const v: VerificationBadge = node.verification;
  const warning = (text: string): DrawnStatus => ({ tone: "warning", badge: { icon: ICON_ALERT, text } });
  const verified = (text: string): DrawnStatus => ({ tone: "verified", badge: { icon: ICON_CHECK, text } });
  const hasRealViolation = v.poFailed > 0 || v.wiringViolationCount > 0 || (v.status === "violation" && v.diagnosticErrorCount === 0);
  if (hasRealViolation) return { tone: "violation", badge: { icon: ICON_ALERT, text: t.statusViolation } };
  if ((v.poPartial ?? 0) > 0) return warning(t.statusPartial);
  if (v.diagnosticErrorCount > 0) return warning(t.statusFixNeeded);
  if (v.status === "warning" || v.diagnosticWarningCount > 0) return warning(t.statusReview);
  if (hasTheoryLink(node)) return v.status === "verified" ? verified(t.statusTheory) : theoryStatus(t);
  if (hasContractLink(node)) return v.status === "verified" ? verified(t.statusContract) : contractStatus(t);
  if (v.status === "verified" && v.wiringPassCount > 0) return verified(t.statusVerified);
  if (v.status === "pending" && v.wiringModules.length > 0) return { tone: "pending", badge: { icon: ICON_CLOCK, text: t.statusPending } };
  return null;
}

function patchTagText(t: StaticText, patch: ScenePatch | null): string | null {
  if (patch === "removed") return t.patchRemoved;
  if (patch === "added") return t.patchAdded;
  return null;
}

const boxOf = (r: Rect): Rect => ({ x: r.x, y: r.y, width: r.width, height: r.height });

const FRAME_TINT_LOOKS = ["tint0", "tint1", "tint2", "tint3"] as const;

function frameLook(frame: SceneFrame): DrawnFrame["look"] {
  if (frame.untrusted) return "untrusted";
  if (frame.tintIndex !== null) return FRAME_TINT_LOOKS[frame.tintIndex % FRAME_TINT_LOOKS.length]!;
  return frame.external ? "external" : "plain";
}

function drawnFrame(t: StaticText, frame: SceneFrame): DrawnFrame {
  return {
    ...boxOf(frame),
    look: frameLook(frame),
    patch: frame.patch,
    headTop: frame.patch === null ? 8 : frame.headerRect.y - frame.y - 2,
    title: frame.title,
    meta: (frame.technology ? `${frame.kindLabel} · ${frame.technology}` : frame.kindLabel) || null,
    untrusted: frame.untrusted ? { icon: ICON_ALERT, text: t.untrusted } : null,
    tags: frame.tags.filter((tag) => tag !== "untrusted").map((tag) => `#${tag}`),
    drill: frame.drillViewId === null ? null : drillBadge(t),
    patchTag: patchTagText(t, frame.patch),
    note: frame.kind === "deploymentNode" ? frame.description || null : null,
  };
}

function drawnCard(t: StaticText, node: SceneNode): DrawnCard {
  return {
    ...boxOf(node),
    look: node.kind === "person" || node.kind === "store" ? node.kind : "card",
    external: node.external,
    patch: node.patch,
    patchTag: patchTagText(t, node.patch),
    icon: node.kind === "person" ? ICON_ACTOR_AVATAR : node.iconSvg ?? kindIcon(node.kind),
    drill: node.drillViewId === null ? null : drillBadge(t),
    status: drawnStatus(t, node),
    title: node.title,
    description: node.description || null,
    kind: node.technology ? `${node.kindLabel} · ${node.technology}` : node.kindLabel,
  };
}

function drawnPill(t: StaticText, edge: SceneEdge): DrawnPill | null {
  if (!edge.label) return null;
  return {
    edge: edge.index,
    ...edge.labelPin,
    maxWidth: edge.labelRect?.width ?? null,
    text: edge.label,
    lower: edge.isLowerRefinement ? t.edgeLower : null,
    patch: edge.patch,
  };
}

function polylinePathD(points: readonly Point[]): string {
  return points.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x} ${p.y}`).join(" ");
}

function edgeArrowSwatch(dashed: boolean): Swatch {
  const dash = dashed ? ` stroke-dasharray="4 3"` : "";
  return {
    kind: "svg",
    svg:
      `<svg width="26" height="12" viewBox="0 0 26 12" fill="none">` +
      `<line x1="1" y1="6" x2="20" y2="6" stroke="#64748b" stroke-width="1.6"${dash}/>` +
      `<path d="M18.5 2.6L24.5 6L18.5 9.4Z" fill="#64748b"/>` +
      `</svg>`,
  };
}

function storeSwatch(external: boolean): Swatch {
  return {
    kind: "svg",
    svg:
      `<svg width="20" height="16" viewBox="0 0 20 16" fill="none">` +
      `<path d="M2 4v8c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5V4" fill="${external ? "#eaecef" : "#ffffff"}" stroke="rgba(23,23,23,0.28)" stroke-width="1.3"/>` +
      `<ellipse cx="10" cy="4" rx="8" ry="2.5" fill="#f4f5f7" stroke="rgba(23,23,23,0.28)" stroke-width="1.3"/>` +
      `</svg>`,
  };
}

function frameTintSwatch(tint: { readonly bg: string; readonly stroke: string }): Swatch {
  return {
    kind: "svg",
    svg:
      `<svg width="20" height="14" viewBox="0 0 20 14" fill="none">` +
      `<rect x="1" y="1" width="18" height="12" rx="3.5" fill="${tint.bg}" stroke="${tint.stroke}" stroke-width="1.4" stroke-dasharray="4 2.5"/>` +
      `</svg>`,
  };
}

const UNTRUSTED_TINT = { bg: "#fdf2ef", stroke: "#b5523b" };

const TIER_TINTS: Readonly<Record<LayerTier, { readonly bg: string; readonly stroke: string }>> = {
  business: { bg: "#fff7ed", stroke: "#c2410c" },
  architecture: { bg: "#eff6ff", stroke: "#1d5bbf" },
  store: { bg: "#f0fdf4", stroke: "#15803d" },
  theory: { bg: "#f5f3ff", stroke: "#6d28d9" },
};

const LEAF_ORDER: readonly C4NodeKind[] = ["person", "system", "external", "container", "store", "component", "deploymentNode"];

function layersLegend(t: StaticText, scene: SpatialScene): readonly DrawnLegendItem[] {
  const items: DrawnLegendItem[] = TIER_ORDER
    .filter((tier) => scene.nodes.some((n) => n.kind === tier))
    .map((tier) => ({ swatch: frameTintSwatch(TIER_TINTS[tier]), label: t.tiers[tier] }));
  items.push({ swatch: edgeArrowSwatch(false), label: t.layerDepLegend });
  if (scene.nodes.some((n) => !hasTheoryLink(n) && hasContractLink(n))) items.push({ swatch: { kind: "status", status: contractStatus(t) }, label: t.drillContractLegend });
  if (scene.nodes.some(hasTheoryLink)) items.push({ swatch: { kind: "status", status: theoryStatus(t) }, label: t.drillTheoryLegend });
  return items;
}

function c4Legend(t: StaticText, scene: SpatialScene): readonly DrawnLegendItem[] {
  const items: DrawnLegendItem[] = [];
  for (const kind of LEAF_ORDER) {
    for (const external of kind === "external" ? [true] : [false, true]) {
      if (!scene.nodes.some((n) => n.kind === kind && n.external === external)) continue;
      const part = externalPartKind(kind, external);
      const swatch: Swatch = kind === "store" ? storeSwatch(external) : kind === "person" ? { kind: "svg", svg: kindIcon("person") } : { kind: "card", external };
      items.push({ swatch, label: part === null ? t.leafKinds[kind] : t.externalParts[part] });
    }
  }

  if (scene.frames.some((f) => f.kind !== "deploymentNode" && !f.external)) items.push({ swatch: { kind: "frame", external: false }, label: t.boundaryLegend });
  if (scene.frames.some((f) => f.external)) items.push({ swatch: { kind: "frame", external: true }, label: t.externalBoundaryLegend });

  const deployTechs = new Map<string, string | null>();
  for (const frame of scene.frames) {
    if (frame.kind === "deploymentNode" && frame.technology && !deployTechs.has(frame.technology)) deployTechs.set(frame.technology, frame.iconSvg);
  }
  for (const [tech, iconSvg] of deployTechs) {
    items.push({ swatch: { kind: "glyph", svg: iconSvg ?? kindIcon("deploymentNode") }, label: `${t.deploymentPrefix}: ${tech}` });
  }
  if (scene.frames.some((f) => f.kind === "deploymentNode" && !f.technology && f.tags.length === 0)) {
    items.push({ swatch: { kind: "frame", external: false }, label: t.deploymentPrefix });
  }

  const taggedFrames = new Map<string, SceneFrame>();
  for (const frame of scene.frames) {
    if (frame.tags.length === 0) continue;
    const key = `${frame.kind === "deploymentNode" ? t.deploymentPrefix : t.boundaryPrefix} ${frame.tags.map((tag) => `#${tag}`).join(" ")}`;
    if (!taggedFrames.has(key)) taggedFrames.set(key, frame);
  }
  for (const [label, frame] of taggedFrames) {
    items.push({ swatch: frameTintSwatch(frame.untrusted ? UNTRUSTED_TINT : FRAME_TINTS[(frame.tintIndex ?? 0) % FRAME_TINTS.length]!), label });
  }

  if (scene.groups.length > 0) items.push({ swatch: { kind: "group" }, label: t.groupLegend });
  if (scene.edges.length === 0 || scene.edges.some((e) => !e.dashed)) items.push({ swatch: edgeArrowSwatch(false), label: t.callLegend });
  if (scene.edges.some((e) => e.dashed)) items.push({ swatch: edgeArrowSwatch(true), label: t.asyncCallLegend });
  if (scene.nodes.some((n) => n.drillViewId !== null) || scene.frames.some((f) => f.drillViewId !== null)) {
    items.push({ swatch: { kind: "drill", badge: drillBadge(t) }, label: t.drillViewLegend });
  }
  if (scene.nodes.some(hasContractLink)) items.push({ swatch: { kind: "status", status: contractStatus(t) }, label: t.drillContractLegend });
  return items;
}

export function sceneDrawing(diagram: StaticSceneInput, locale: Locale = "zh"): SceneDrawing {
  const t = STATIC_TEXT[locale];
  const scene = diagram.scene;
  const stageWidth = Math.max(scene.width, 640);
  const width = Math.max(stageWidth, 880);
  return {
    lang: locale === "zh" ? "zh-CN" : "en",
    width,
    stageX: Math.floor((width - stageWidth) / 2),
    height: scene.height,
    icon: c4LevelIcon(diagram.c4Level),
    title: diagram.title,
    description: diagram.description || null,
    tiers: scene.tierBands.map((band) => ({ ...boxOf(band), label: band.label })),
    frames: scene.frames.map((frame) => drawnFrame(t, frame)),
    groups: scene.groups.map((group) => ({ ...boxOf(group), name: group.name })),
    edges: scene.edges.map((edge) => ({ path: edge.pathD || polylinePathD(edge.points), dashed: edge.dashed, patch: edge.patch })),
    cards: scene.nodes.map((node) => drawnCard(t, node)),
    pills: scene.edges.map((edge) => drawnPill(t, edge)).filter((pill) => pill !== null),
    legend: diagram.kind === "layers" || scene.tierBands.length > 0 ? layersLegend(t, scene) : c4Legend(t, scene),
  };
}

interface SvgExporterConfig {
  readonly svgFont: string;
  readonly fallbackIcons: Readonly<Record<string, string>>;
  readonly actorAvatar: string;
  readonly frameTints: readonly { readonly bg: string; readonly stroke: string }[];
  readonly text: {
    readonly statusViolation: string;
    readonly statusPartial: string;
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
  };
}

function svgExporterConfig(locale: Locale): SvgExporterConfig {
  const t = STATIC_TEXT[locale];
  return {
    svgFont: SVG_FONT,
    fallbackIcons: KIND_ICONS,
    actorAvatar: ICON_ACTOR_AVATAR,
    frameTints: FRAME_TINTS,
    text: {
      statusViolation: t.statusViolation,
      statusPartial: t.statusPartial,
      statusFixNeeded: t.statusFixNeeded,
      statusReview: t.statusReview,
      statusTheory: t.statusTheory,
      statusContract: t.statusContract,
      statusVerified: t.statusVerified,
      statusPending: t.statusPending,
      untrusted: t.untrusted,
      drillButton: t.drillButton,
      edgeLower: t.edgeLower,
      patchRemoved: t.patchRemoved,
      patchAdded: t.patchAdded,
    },
  };
}

function exportSceneSvgCore(
  diagram: SvgSceneInput,
  patchMode: PatchViewMode | null,
  cfg: SvgExporterConfig,
): string {
  const T = cfg.text;
  const escXml = (v: string): string =>
    String(v ?? "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");

  const rawWidth = (str: string): number =>
    [...String(str ?? "")].reduce((acc, ch) => acc + ((ch.codePointAt(0) ?? 0) > 255 ? 15 : 8.5), 0);

  const textWidth = (str: string, size: number): number => (rawWidth(str) * size) / 14;

  const wrapPieces = /\s+|[^\x00-\xff]|[^\s\u0100-\u{10ffff}]+/gu;

  const wrapLines = (str: string, maxWidth: number, size: number): string[] => {
    const raw = String(str ?? "").trim();
    if (!raw) return [];
    const limit = (maxWidth * 14) / size;
    const lines: string[] = [];
    let line = "";
    const pieces = raw.match(wrapPieces) ?? [];
    for (const piece of pieces) {
      if (piece.includes("\n")) {
        const sub = piece.split("\n");
        for (let i = 0; i < sub.length; i++) {
          const part = sub[i]!;
          if (part.trim()) {
            const candidate = line ? line + part : part.trimStart();
            if (line && rawWidth(candidate) > limit) {
              lines.push(line.trimEnd());
              line = part.trimStart();
            } else {
              line = candidate;
            }
          }
          if (i < sub.length - 1 && line) {
            lines.push(line.trimEnd());
            line = "";
          }
        }
        continue;
      }
      if (line && rawWidth(line + piece) > limit) {
        lines.push(line.trimEnd());
        line = "";
      }
      const next = line ? piece : piece.trimStart();
      if (rawWidth(line + next) <= limit) {
        line += next;
        continue;
      }
      for (const ch of next) {
        if (line && rawWidth(line + ch) > limit) {
          lines.push(line);
          line = "";
        }
        line += ch;
      }
    }
    if (line) lines.push(line.trimEnd());
    return lines;
  };

  const visible = (patch: ScenePatch | null): boolean => {
    if (patchMode === "before") return patch !== "added" && patch !== "after";
    if (patchMode === "after") return patch !== "removed" && patch !== "before";
    return true;
  };

  const patchDataAttr = (patch: ScenePatch | null): string =>
    patch !== null && patch !== undefined ? ` data-patch="${escXml(patch)}"` : "";

  const pathDOf = (points: readonly Point[]): string => {
    if (!points || points.length === 0) return "";
    return points.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x} ${p.y}`).join(" ");
  };

  const placeFragment = (fragment: string | null | undefined, x: number, y: number, size: number, color: string): string => {
    if (!fragment) return "";
    const trimmed = String(fragment).trim();
    if (trimmed.startsWith("<svg")) {
      const openEnd = trimmed.indexOf(">");
      if (openEnd > 0) {
        const openTag = trimmed.slice(0, openEnd).replace(/\s(?:width|height|x|y)="[^"]*"/g, "");
        const vb = /\sviewBox="/.test(openTag) ? "" : ' viewBox="0 0 20 20"';
        return `<g color="${color}">${openTag}${vb} x="${x}" y="${y}" width="${size}" height="${size}">${trimmed.slice(openEnd + 1)}</g>`;
      }
    }
    return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 20 20" color="${color}">${trimmed}</svg>`;
  };

  const textLinesSvg = (
    x: number,
    y: number,
    lines: readonly string[],
    size: number,
    weight: string,
    fill: string,
    anchor: "start" | "middle" | "end" = "start",
    lineHeight?: number,
  ): string => {
    if (!lines || lines.length === 0) return "";
    const lh = lineHeight ?? Math.round(size * 1.38);
    const tspans = lines
      .map((line, index) => `<tspan x="${x}" dy="${index === 0 ? 0 : lh}">${escXml(line)}</tspan>`)
      .join("");
    return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${fill}">${tspans}</text>`;
  };

  const pillSvg = (
    x: number,
    y: number,
    label: string,
    bg: string,
    ink: string,
    border?: string,
  ): { readonly width: number; readonly svg: string } => {
    const w = Math.ceil(textWidth(label, 11.5) + 14);
    const strokeAttr = border ? ` stroke="${border}" stroke-width="1"` : "";
    return {
      width: w,
      svg:
        `<rect x="${x}" y="${y}" width="${w}" height="20" rx="5" fill="${bg}"${strokeAttr}/>` +
        `<text x="${x + w / 2}" y="${y + 14}" text-anchor="middle" font-size="11.5" font-weight="600" fill="${ink}">${escXml(label)}</text>`,
    };
  };

  const markerSvg = (id: string, fill: string): string =>
    `<marker id="${id}" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">` +
    `<path d="M 1.5 1.8 L 8.8 5 L 1.5 8.2 z" fill="${fill}"/>` +
    `</marker>`;

  const nodeHasContract = (node: SceneNode): boolean => {
    const v = node.verification;
    return Boolean(
      (v && v.hasOwnContract) ||
      node.contractModule ||
      (node.primaryOpenId && (node.primaryOpenId.startsWith("contract:") || node.primaryOpenId.startsWith("box:"))),
    );
  };

  const nodeHasTheory = (node: SceneNode): boolean =>
    Boolean(node.kind === "theory" || (node.primaryOpenId && node.primaryOpenId.startsWith("theory:")));

  const badgeOfNode = (node: SceneNode): { readonly label: string; readonly bg: string; readonly ink: string } | null => {
    const v = node.verification;
    if (!v) return null;
    const hasRealViolation = v.poFailed > 0 || v.wiringViolationCount > 0 || (v.status === "violation" && !v.diagnosticErrorCount);
    if (hasRealViolation) return { label: T.statusViolation, bg: "#fef2f2", ink: "#b91c1c" };
    if ((v.poPartial ?? 0) > 0) return { label: T.statusPartial, bg: "#fffbeb", ink: "#92400e" };
    if (v.diagnosticErrorCount > 0) return { label: T.statusFixNeeded, bg: "#fffbeb", ink: "#92400e" };
    if (v.status === "warning" || v.diagnosticWarningCount > 0) return { label: T.statusReview, bg: "#fffbeb", ink: "#92400e" };
    if (nodeHasTheory(node) && v.status === "verified") return { label: `\u2713 ${T.statusTheory}`, bg: "#f0fdf4", ink: "#166534" };
    if (nodeHasTheory(node)) return { label: T.statusTheory, bg: "#f5f3ff", ink: "#5b21b6" };
    if (nodeHasContract(node) && v.status === "verified") return { label: `\u2713 ${T.statusContract}`, bg: "#f0fdf4", ink: "#166534" };
    if (nodeHasContract(node)) return { label: T.statusContract, bg: "#fff7ed", ink: "#9a3412" };
    if (v.status === "verified" && v.wiringPassCount > 0) return { label: `\u2713 ${T.statusVerified}`, bg: "#f0fdf4", ink: "#166534" };
    if (v.status === "pending" && v.wiringModules && v.wiringModules.length > 0) return { label: T.statusPending, bg: "#f4f4f5", ink: "#52525b" };
    return null;
  };

  const scene = diagram.scene;
  const tierBands = scene.tierBands ?? [];
  const frames = (scene.frames ?? []).filter((f) => visible(f.patch));
  const groups = (scene.groups ?? []).filter((g) => visible(g.patch));
  const nodes = (scene.nodes ?? []).filter((n) => visible(n.patch));
  const edges = (scene.edges ?? []).filter((e) => visible(e.patch));

  const stageW = Math.max(scene.width || 640, 640);
  const width = Math.max(stageW, 760);
  const offsetX = Math.max(0, Math.floor((width - stageW) / 2));
  const descLines = diagram.description ? wrapLines(diagram.description, width - 56, 13) : [];
  const headerH = 48 + (descLines.length > 0 ? descLines.length * 18 + 8 : 0);
  const sceneH = scene.height || 480;
  const totalH = headerH + sceneH + 16;

  const defs =
    `<defs>` +
    `<pattern id="wb-dots" width="20" height="20" patternUnits="userSpaceOnUse">` +
    `<circle cx="10" cy="10" r="1" fill="#171717" fill-opacity="0.11"/>` +
    `</pattern>` +
    markerSvg("wb-arr-default", "#64748b") +
    markerSvg("wb-arr-removed", "#a21caf") +
    markerSvg("wb-arr-added", "#0e7490") +
    `</defs>`;

  const tiersSvg = tierBands
    .map(
      (band) =>
        `<g data-tier="${escXml(band.tier)}">` +
        `<rect x="${band.x}" y="${band.y}" width="${band.width}" height="${band.height}" rx="14" fill="#eff1f4" fill-opacity="0.62" stroke="#171717" stroke-opacity="0.14" stroke-dasharray="5 4"/>` +
        `<text x="${band.x + 14}" y="${band.y + 24}" font-size="12" font-weight="600" fill="#5c5c66">${escXml(band.label)}</text>` +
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
      } else if (frame.external) {
        fill = "#eaecef";
        fillOp = "";
      } else if (frame.tintIndex !== null && frame.tintIndex !== undefined) {
        const tint = cfg.frameTints[frame.tintIndex % cfg.frameTints.length]!;
        fill = tint.bg;
        fillOp = "";
        stroke = tint.stroke;
        strokeOp = "";
        dash = ' stroke-dasharray="6 4"';
      }
      const headY = frame.patch && frame.headerRect ? frame.headerRect.y : frame.y + 10;
      const meta = frame.technology ? `${frame.kindLabel} \u00b7 ${frame.technology}` : frame.kindLabel;
      let cursorX = frame.x + 14;
      let headerParts = `<text x="${cursorX}" y="${headY + 15}" font-size="13" font-weight="600" fill="#171717">${escXml(frame.title)}</text>`;
      cursorX += Math.ceil(textWidth(frame.title, 13)) + 10;
      if (meta) {
        headerParts += `<text x="${cursorX}" y="${headY + 15}" font-size="12" fill="#5c5c66">${escXml(meta)}</text>`;
        cursorX += Math.ceil(textWidth(meta, 12)) + 8;
      }
      if (frame.untrusted) {
        const p = pillSvg(cursorX, headY, T.untrusted, "#fae5df", "#991b1b");
        headerParts += p.svg;
        cursorX += p.width + 6;
      }
      for (const tag of frame.tags ?? []) {
        if (tag === "untrusted") continue;
        const p = pillSvg(cursorX, headY, `#${tag}`, "#f1f2f4", "#4a4a52", "#d4d4d8");
        headerParts += p.svg;
        cursorX += p.width + 6;
      }
      if (frame.patch === "removed" || frame.patch === "added") {
        const p = pillSvg(
          cursorX,
          headY,
          frame.patch === "removed" ? T.patchRemoved : T.patchAdded,
          frame.patch === "removed" ? "#a21caf" : "#0e7490",
          "#ffffff",
        );
        headerParts += p.svg;
      }
      const noteLines = frame.kind === "deploymentNode" && frame.description ? wrapLines(frame.description, 400, 12) : [];
      const noteSvg = noteLines.length > 0 ? textLinesSvg(frame.x + 14, headY + 34, noteLines, 12, "400", "#5c5c66", "start", 17) : "";
      const idAttr = frame.hitId ? ` id="${escXml(frame.hitId)}"` : "";
      return (
        `<g${idAttr} data-frame-id="${escXml(frame.id)}" data-node="${escXml(frame.id)}"${patchDataAttr(frame.patch)}>` +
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
        `<g data-group="${escXml(g.id)}"${patchDataAttr(g.patch)}>` +
        `<rect x="${g.x}" y="${g.y}" width="${g.width}" height="${g.height}" rx="12" fill="#171717" fill-opacity="0.024" stroke="#171717" stroke-opacity="0.14" stroke-dasharray="5 4"/>` +
        `<rect x="${g.x + 11}" y="${g.y + 7}" width="${Math.ceil(textWidth(g.name, 12) + 16)}" height="20" rx="5" fill="#ffffff" stroke="#171717" stroke-opacity="0.10"/>` +
        `<text x="${g.x + 19}" y="${g.y + 21}" font-size="12" font-weight="600" fill="#4a4a52">${escXml(g.name)}</text>` +
        `</g>`,
    )
    .join("");

  const edgesSvg = edges
    .map((edge) => {
      const d = edge.pathD || pathDOf(edge.points);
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
        `<g data-edge="${edge.index}" data-source="${escXml(edge.source)}" data-target="${escXml(edge.target)}"${patchDataAttr(edge.patch)}>` +
        `<path d="${escXml(d)}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dash} marker-end="${marker}"/>` +
        `</g>`
      );
    })
    .join("");

  const nodesSvg = nodes
    .map((node) => {
      const isRemoved = node.patch === "removed";
      const isAdded = node.patch === "added";
      const cardFill = isRemoved ? "#fdf4ff" : isAdded ? "#ecfeff" : node.external ? "#eaecef" : "#ffffff";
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
          placeFragment(cfg.actorAvatar, cx - 9, cy - 9, 18, "#4a4a52");
      }

      let patchSvg = "";
      if (isRemoved || isAdded) {
        const label = isRemoved ? T.patchRemoved : T.patchAdded;
        const pw = Math.ceil(textWidth(label, 11) + 14);
        const px = node.x + node.width - pw - 10;
        const py = node.y - 10;
        patchSvg =
          `<rect x="${px}" y="${py}" width="${pw}" height="18" rx="9" fill="${isRemoved ? "#a21caf" : "#0e7490"}"/>` +
          `<text x="${px + pw / 2}" y="${py + 13}" text-anchor="middle" font-size="11" font-weight="600" fill="#ffffff">${escXml(label)}</text>`;
      }

      const padX = node.kind === "store" ? 16 : 12;
      let innerY = node.y + (node.kind === "store" ? 26 : node.kind === "person" ? 19 : 10);
      const innerW = node.width - padX * 2;

      let pillsSvg = "";
      const hasDrill = Boolean(node.drillViewId);
      const badge = badgeOfNode(node);
      if (hasDrill || badge !== null) {
        if (hasDrill) {
          pillsSvg += pillSvg(node.x + padX, innerY, T.drillButton, "#eff6ff", "#1e40af").svg;
        }
        if (badge !== null) {
          const bw = Math.ceil(textWidth(badge.label, 11.5) + 14);
          pillsSvg += pillSvg(node.x + node.width - padX - bw, innerY, badge.label, badge.bg, badge.ink).svg;
        }
        innerY += 25;
      }

      let titleX = node.x + padX;
      let iconSvg = "";
      if (node.kind !== "person") {
        const fallback = cfg.fallbackIcons[node.kind] ?? cfg.fallbackIcons["component"] ?? "";
        iconSvg = placeFragment(node.iconSvg ?? fallback, titleX, innerY + 1, 18, "#4a4a52");
        titleX += 25;
      }
      const titleSvg = `<text x="${titleX}" y="${innerY + 15}" font-size="14" font-weight="600" fill="#171717">${escXml(node.title)}</text>`;
      innerY += 23;

      const descLinesNode = node.description ? wrapLines(node.description, innerW, 12) : [];
      const descSvg = descLinesNode.length > 0 ? textLinesSvg(node.x + padX, innerY + 12, descLinesNode, 12, "400", "#4a4a52", "start", 16) : "";

      const kindMeta = node.technology ? `${node.kindLabel} \u00b7 ${node.technology}` : node.kindLabel;
      const kindY = node.y + node.height - (node.kind === "store" ? 14 : 10);
      const kindSvg = `<text x="${node.x + padX}" y="${kindY}" font-size="12" fill="#5c5c66">${escXml(kindMeta)}</text>`;
      const idAttr = node.hitId ? ` id="${escXml(node.hitId)}"` : "";

      return (
        `<g${idAttr} data-node="${escXml(node.id)}" data-kind="${escXml(node.kind)}"${patchDataAttr(node.patch)}>` +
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
      const rawText = edge.isLowerRefinement ? `${edge.label} (${T.edgeLower})` : edge.label;
      const maxW = edge.labelRect ? Math.max(120, edge.labelRect.width - 14) : 168;
      const lines = wrapLines(rawText, maxW, 12);
      const boxW = edge.labelRect ? edge.labelRect.width : Math.ceil(Math.max(...lines.map((l) => textWidth(l, 12))) + 16);
      const boxH = edge.labelRect ? Math.max(edge.labelRect.height, lines.length * 16 + 8) : lines.length * 16 + 8;
      const center = edge.labelRect
        ? { x: edge.labelRect.x + edge.labelRect.width / 2, y: edge.labelRect.y + edge.labelRect.height / 2 }
        : edge.labelPin;
      const rx = Math.round(center.x - boxW / 2);
      const ry = Math.round(center.y - boxH / 2);
      const stroke = edge.patch === "removed" ? "#a21caf" : edge.patch === "added" ? "#0e7490" : "#d4d4d8";
      const ink = edge.patch === "removed" ? "#a21caf" : edge.patch === "added" ? "#0e7490" : "#4a4a52";
      const idAttr = edge.hitId ? ` id="${escXml(edge.hitId)}"` : "";
      return (
        `<g${idAttr} data-edge="${edge.index}"${patchDataAttr(edge.patch)}>` +
        `<rect x="${rx}" y="${ry}" width="${boxW}" height="${boxH}" rx="11" fill="#ffffff" fill-opacity="0.96" stroke="${stroke}"/>` +
        textLinesSvg(rx + boxW / 2, ry + 16, lines, 12, "500", ink, "middle", 16) +
        `</g>`
      );
    })
    .join("");

  const headerSvg =
    `<rect width="${width}" height="${headerH}" fill="#ffffff"/>` +
    `<line x1="0" y1="${headerH}" x2="${width}" y2="${headerH}" stroke="#171717" stroke-opacity="0.10"/>` +
    `<text x="28" y="30" font-size="18" font-weight="600" fill="#171717">${escXml(diagram.title)}</text>` +
    (descLines.length > 0 ? textLinesSvg(28, 52, descLines, 13, "400", "#4a4a52", "start", 18) : "");

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${totalH}" viewBox="0 0 ${width} ${totalH}" font-family="${cfg.svgFont}" font-size="14">` +
    defs +
    `<rect width="${width}" height="${totalH}" fill="#f7f7f8"/>` +
    `<rect y="${headerH}" width="${width}" height="${sceneH + 16}" fill="url(#wb-dots)"/>` +
    headerSvg +
    `<g transform="translate(${offsetX},${headerH})">${tiersSvg}${framesSvg}${groupsSvg}${edgesSvg}${nodesSvg}${labelsSvg}</g>` +
    `</svg>`
  );
}

export function serializeSceneSvg(
  diagram: SvgSceneInput,
  locale: Locale = "zh",
  patchMode: PatchViewMode | null = null,
): string {
  return exportSceneSvgCore(diagram, patchMode, svgExporterConfig(locale));
}

export function sceneSvgExporterJs(locale: Locale): string {
  const cfgJson = JSON.stringify(svgExporterConfig(locale)).replaceAll("</", "<\\/");
  return [
    `const __ssotSvgCfg = ${cfgJson};`,
    `const __ssotExportSceneSvgCore = ${exportSceneSvgCore.toString()};`,
    `function exportSceneSvg(diagram, patchMode) { return __ssotExportSceneSvgCore(diagram, patchMode, __ssotSvgCfg); }`,
  ].join("\n");
}
