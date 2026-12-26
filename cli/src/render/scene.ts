import type { C4View, Structure } from "../compile/likec4";
import { type Severity, assertNever } from "../diag";
import type { Locale } from "../locale";
import { TAG_EXTERNAL, TAG_OWNED, rootOf, within } from "../model";
import { parentViewOf } from "../views";
import type {
  C4LevelTag,
  LabelPin,
  SceneEdge,
  SceneEdgeDecor,
  SceneFrame,
  SceneFrameDecor,
  SceneGroup,
  SceneLegendItem,
  SceneNode,
  SceneNodeDecor,
  ScenePatch,
  SceneTierBand,
  SpatialScene,
  VerificationBadge,
  VerificationPosture,
} from "../viewer/types";
import { humanC4Tag, uiTerms } from "../viewer/ui-terms";
import { type C4Diagram, type C4DiagramGroup, type C4DiagramNode, type C4NodeKind, type ExternalPartKind, externalPartKind } from "./c4";
import { type Drill, isReference } from "./drill";
import { loadIcons, nodeIcon } from "./icon";
import { ICON_SIZE } from "./icon-sets";
import { type LayerTier, type LayersDiagram, TIER_ORDER } from "./layers";
import type { LayBox, LayHeader } from "../native";
import { type C4Geometry, type Grown, bestLayout, c4Graph, hierarchiesOf, layersGraph } from "./layout";
import { type Point, type Rect, portRoom } from "./route";
import { widthOf, wrap } from "./wrap";

export type PoSummaryStatus = "provable" | "sampled" | "partial" | "failed" | "defined";

export interface C4SceneOptions {
  readonly level: C4LevelTag;
  readonly parentViewId?: string | null;
  readonly contractFqns: ReadonlyMap<string, { readonly module: string; readonly poStatus: PoSummaryStatus }>;
  readonly wiringCountByFqn: ReadonlyMap<string, number>;
  readonly diagSeverityByFqn: ReadonlyMap<string, Severity>;
  readonly edgeRelations?: ReadonlyMap<number, readonly string[]>;
  readonly verificationByFqn?: ReadonlyMap<string, VerificationBadge>;
  readonly lowerEdgeIndices?: ReadonlySet<number>;
}

const C4_CARD_WIDTH = 248;
const C4_CARD_HEIGHT = 132;
const C4_PERSON_HEIGHT = 138;
const C4_STORE_HEIGHT = 154;
const LAYER_CARD_WIDTH = 264;
const LAYER_CARD_HEIGHT = 124;
const LAYER_STORE_HEIGHT = 150;
const LAYER_GUTTER = 136;
const FRAME_DRILL_WIDTH = 80;
const SCENE_PAD_X = 32;
const SCENE_PAD_Y = 36;

const ASYNC_RELATION_RE = /async|event|notify|callback|webhook|stream|queue|indirect|异步|事件|回调|通知/i;

const KIND_META: Readonly<Record<C4NodeKind, { readonly notation: string; readonly color: string }>> = {
  person: { notation: "Person", color: "#1d5bbf" },
  system: { notation: "Software System", color: "#1d5bbf" },
  external: { notation: "External Software System", color: "#5c5c66" },
  container: { notation: "Container", color: "#1d5bbf" },
  store: { notation: "Container: Data Store", color: "#15803d" },
  component: { notation: "Component", color: "#0f766e" },
  deploymentNode: { notation: "Deployment Node", color: "#52525b" },
};

const TIER_META: Readonly<Record<LayerTier, { readonly color: string }>> = {
  business: { color: "#c2410c" },
  architecture: { color: "#1d5bbf" },
  store: { color: "#15803d" },
  theory: { color: "#6d28d9" },
};

const GROUP_LENS_COLORS = ["#1d5bbf", "#0f766e", "#c2410c", "#6d28d9", "#b45309", "#0369a1"] as const;
const TAG_LENS_COLORS = ["#c2410c", "#1d5bbf", "#15803d", "#6d28d9", "#b45309", "#5c5c66"] as const;

const VERIFICATION_META: Readonly<Record<Exclude<VerificationPosture, "none">, { readonly color: string }>> = {
  violation: { color: "#b91c1c" },
  warning: { color: "#b45309" },
  verified: { color: "#15803d" },
  pending: { color: "#5c5c66" },
};

interface SceneText {
  readonly kinds: Readonly<Record<C4NodeKind, string>>;
  readonly externalParts: Readonly<Record<ExternalPartKind, string>>;
  readonly tiers: Readonly<Record<LayerTier, string>>;
  readonly verification: Readonly<Record<Exclude<VerificationPosture, "none">, string>>;
  readonly theoryDescription: string;
  readonly tierContract: (tier: string) => string;
  readonly origin: (kind: string, system: string) => string;
}

const SCENE_TEXT: { readonly [L in Locale]: SceneText } = {
  zh: {
    kinds: { person: "角色", system: "系统", external: "外部系统", container: "容器", store: "数据存储", component: "组件", deploymentNode: "部署节点" },
    externalParts: { container: "外部容器", store: "外部数据存储", component: "外部组件" },
    tiers: { business: "核心业务", architecture: "基础架构", store: "数据存储", theory: uiTerms("zh").modelTree.sharedRules },
    verification: { violation: uiTerms("zh").verification.failed.label, warning: "搜索超限或存在警告", verified: "核验通过", pending: "待推演或待核验" },
    theoryDescription: uiTerms("zh").modelTree.sharedRules,
    tierContract: (tier) => `${tier} · ${uiTerms("zh").common.businessModule}`,
    origin: (kind, system) => `${kind} · 来自 ${system}`,
  },
  en: {
    kinds: { person: "Person", system: "System", external: "External system", container: "Container", store: "Data store", component: "Component", deploymentNode: "Deployment node" },
    externalParts: { container: "External container", store: "External data store", component: "External component" },
    tiers: { business: "Business domain", architecture: "Foundation", store: "Data store", theory: uiTerms("en").modelTree.sharedRules },
    verification: { violation: uiTerms("en").verification.failed.label, warning: "Range exceeded or warning", verified: "Checks passed", pending: "Pending simulation or checks" },
    theoryDescription: uiTerms("en").modelTree.sharedRules,
    tierContract: (tier) => `${tier} · ${uiTerms("en").common.businessModule}`,
    origin: (kind, system) => `${kind} · from ${system}`,
  },
};

function kindLabelOf(text: SceneText, node: { readonly kind: C4NodeKind; readonly external: boolean }): string {
  const part = externalPartKind(node.kind, node.external);
  return part === null ? text.kinds[node.kind] : text.externalParts[part];
}

const sizedWidth = (value: string, size: number): number => (widthOf(value) * size) / 14;

const sizedWrap = (value: string, maxWidth: number, size: number): string[] =>
  wrap(value, (maxWidth * 14) / size);

const LABEL_TEXT_WIDTH = 156, BADGE_GAP = 5;

const labelSize = (lines: readonly string[], badge: string | null = null): { readonly width: number; readonly height: number } => {
  const text = Math.max(...lines.map((line) => sizedWidth(line, 12)));
  const boxed = (width: number, rows: number): { readonly width: number; readonly height: number } => ({ width: Math.ceil(width) + 16, height: rows * 16 + 10 });
  if (badge === null) return boxed(text, lines.length);
  const extra = sizedWidth(badge, 12), beside = text + BADGE_GAP + extra;
  return lines.length === 1 && beside <= LABEL_TEXT_WIDTH ? boxed(beside, lines.length) : boxed(Math.max(text, extra), lines.length + 1);
};

function roundedPath(points: readonly Point[], radius = 12): string {
  if (points.length < 2) return "";
  let d = `M${points[0]!.x},${points[0]!.y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1]!;
    const at = points[i]!;
    const next = points[i + 1]!;
    const inLen = Math.hypot(at.x - prev.x, at.y - prev.y);
    const outLen = Math.hypot(next.x - at.x, next.y - at.y);
    const k = Math.min(radius, inLen / 2, outLen / 2);
    if (k < 0.5) {
      d += ` L${at.x},${at.y}`;
      continue;
    }
    const a = { x: at.x - ((at.x - prev.x) / inLen) * k, y: at.y - ((at.y - prev.y) / inLen) * k };
    const b = { x: at.x + ((next.x - at.x) / outLen) * k, y: at.y + ((next.y - at.y) / outLen) * k };
    d += ` L${a.x},${a.y} Q${at.x},${at.y} ${b.x},${b.y}`;
  }
  const last = points[points.length - 1]!;
  return `${d} L${last.x},${last.y}`;
}

function extent(rects: readonly Rect[], routes: readonly (readonly Point[])[]): Rect {
  const xs = [...rects.flatMap((r) => [r.x, r.x + r.width]), ...routes.flat().map((p) => p.x)];
  const ys = [...rects.flatMap((r) => [r.y, r.y + r.height]), ...routes.flat().map((p) => p.y)];
  if (xs.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

const shiftRect = (r: Rect, dx: number, dy: number): Rect => ({
  x: Math.round(r.x + dx),
  y: Math.round(r.y + dy),
  width: Math.round(r.width),
  height: Math.round(r.height),
});

const shiftPoints = (pts: readonly Point[], dx: number, dy: number): Point[] =>
  pts.map((p) => ({ x: Math.round(p.x + dx), y: Math.round(p.y + dy) }));

const safeId = (value: string): string => value.replace(/[^A-Za-z0-9_-]/g, "-");

interface HeaderFields {
  readonly title: string;
  readonly kind: C4NodeKind;
  readonly kindLabel: string;
  readonly technology: string | null;
  readonly description: string;
  readonly drillViewId: string | null;
}

function frameNoteLines(node: HeaderFields): string[] {
  return node.kind === "deploymentNode" && node.description ? sizedWrap(node.description, 400, 12) : [];
}

function boundaryHeaderRect(node: HeaderFields, x: number, y: number, tags: readonly string[]): Rect {
  const kindText = `${node.kindLabel}${node.technology ? ` · ${node.technology}` : ""}${tags.map((t) => ` #${t}`).join("")}`;
  const notes = frameNoteLines(node);
  const topWidth = 28 + sizedWidth(node.title, 14) + 12 + sizedWidth(kindText, 12) + 28 + (node.drillViewId === null ? 0 : FRAME_DRILL_WIDTH);
  const noteWidth = notes.length > 0 ? Math.max(...notes.map((line) => sizedWidth(line, 12))) + 24 : 0;
  return {
    x: x + 12,
    y: y + 10,
    width: Math.ceil(Math.max(topWidth, noteWidth)),
    height: 28 + notes.length * 17,
  };
}

function groupHeaderRect(name: string, x: number, y: number): Rect {
  return {
    x: x + 12,
    y: y + 8,
    width: Math.ceil(sizedWidth(name, 13) + 56),
    height: 24,
  };
}

function originTitle(structure: Structure, view: C4View | undefined, node: C4DiagramNode): string | null {
  if (view === undefined || node.element === null || node.parent !== null || !isReference(view, node.element)) return null;
  const root = rootOf(structure, node.element);
  return root === node.element ? null : (structure.elements.get(root)?.title ?? root);
}

const EMPTY_BADGE: VerificationBadge = {
  status: "none",
  hasOwnContract: false,
  contractModule: null,
  poTotal: 0,
  poProvable: 0,
  poMaybe: 0,
  poFailed: 0,
  poPartial: 0,
  wiringModules: [],
  wiringPassCount: 0,
  wiringViolationCount: 0,
  wiringPendingCount: 0,
  diagnosticErrorCount: 0,
  diagnosticWarningCount: 0,
};

function badgeFromPoStatus(module: string, poStatus: PoSummaryStatus): VerificationBadge {
  switch (poStatus) {
    case "failed":
      return {
        ...EMPTY_BADGE,
        status: "violation",
        hasOwnContract: true,
        contractModule: module,
        poTotal: 1,
        poFailed: 1,
      };
    case "partial":
      return {
        ...EMPTY_BADGE,
        status: "warning",
        hasOwnContract: true,
        contractModule: module,
        poTotal: 1,
        poPartial: 1,
      };
    case "provable":
      return {
        ...EMPTY_BADGE,
        status: "verified",
        hasOwnContract: true,
        contractModule: module,
        poTotal: 1,
        poProvable: 1,
      };
    case "sampled":
      return {
        ...EMPTY_BADGE,
        status: "verified",
        hasOwnContract: true,
        contractModule: module,
        poTotal: 1,
        poMaybe: 1,
      };
    case "defined":
      return {
        ...EMPTY_BADGE,
        status: "none",
        hasOwnContract: true,
        contractModule: module,
      };
    default:
      return assertNever(poStatus);
  }
}

function synthesizeElementBadge(fqn: string | null, structure: Structure, options: C4SceneOptions): VerificationBadge {
  if (fqn === null) return EMPTY_BADGE;
  const provided = options.verificationByFqn?.get(fqn);
  if (provided !== undefined) return provided;
  const ownContract = options.contractFqns.get(fqn) ?? null;
  let poTotal = 0;
  let poProvable = 0;
  let poMaybe = 0;
  let poFailed = 0;
  let poPartial = 0;
  let wiringCount = 0;
  let diagnosticErrorCount = 0;
  let diagnosticWarningCount = 0;
  const subtreeFqns = [...structure.elements.keys()].filter((k) => within(k, fqn));
  const checkFqns = subtreeFqns.length > 0 ? subtreeFqns : [fqn];
  for (const sub of checkFqns) {
    const c = options.contractFqns.get(sub);
    if (c !== undefined) {
      if (c.poStatus === "failed") {
        poTotal++;
        poFailed++;
      } else if (c.poStatus === "partial") {
        poTotal++;
        poPartial++;
      } else if (c.poStatus === "provable") {
        poTotal++;
        poProvable++;
      } else if (c.poStatus === "sampled") {
        poTotal++;
        poMaybe++;
      }
    }
    wiringCount += options.wiringCountByFqn.get(sub) ?? 0;
    const sev = options.diagSeverityByFqn.get(sub);
    if (sev === "error") diagnosticErrorCount++;
    else if (sev === "warning") diagnosticWarningCount++;
  }
  const status: VerificationPosture =
    poFailed > 0
      ? "violation"
      : poPartial > 0 || diagnosticErrorCount > 0 || diagnosticWarningCount > 0
        ? "warning"
        : poProvable > 0 || poMaybe > 0 || wiringCount > 0
          ? "verified"
          : "none";
  return {
    status,
    hasOwnContract: ownContract !== null,
    contractModule: ownContract?.module ?? null,
    poTotal,
    poProvable,
    poMaybe,
    poFailed,
    poPartial,
    wiringModules: [],
    wiringPassCount: wiringCount,
    wiringViolationCount: 0,
    wiringPendingCount: 0,
    diagnosticErrorCount,
    diagnosticWarningCount,
  };
}

function buildC4Legend(locale: Locale, text: SceneText, nodes: readonly SceneNode[]): SceneLegendItem[] {
  const legend: SceneLegendItem[] = [];
  const kindOrder: readonly C4NodeKind[] = ["person", "system", "external", "container", "store", "component", "deploymentNode"];
  for (const kind of kindOrder) {
    for (const external of kind === "external" ? [true] : [false, true]) {
      const ids = nodes.filter((n) => n.kind === kind && n.external === external).map((n) => n.id);
      if (ids.length === 0) continue;
      const part = externalPartKind(kind, external);
      legend.push({
        id: part === null ? `kind:${kind}` : `kind:external-${part}`,
        category: "kind",
        label: kindLabelOf(text, { kind, external }),
        color: KIND_META[external ? "external" : kind].color,
        count: ids.length,
        nodeIds: ids,
      });
    }
  }
  const groupMap = new Map<string, string[]>();
  for (const n of nodes) {
    if (n.groupName === null) continue;
    const list = groupMap.get(n.groupName) ?? [];
    list.push(n.id);
    groupMap.set(n.groupName, list);
  }
  [...groupMap.entries()].forEach(([name, ids], idx) => {
    legend.push({
      id: `group:${name}`,
      category: "group",
      label: name,
      color: GROUP_LENS_COLORS[idx % GROUP_LENS_COLORS.length]!,
      count: ids.length,
      nodeIds: ids,
    });
  });
  const tagMap = new Map<string, string[]>();
  for (const n of nodes) {
    for (const tag of n.tags) {
      const list = tagMap.get(tag) ?? [];
      list.push(n.id);
      tagMap.set(tag, list);
    }
  }
  [...tagMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([tag, ids], idx) => {
      const mapped = humanC4Tag(locale, tag);
      if (mapped !== null && mapped.hidden) return;
      const color =
        tag === "contract"
          ? "#c2410c"
          : tag === "business"
            ? "#1d5bbf"
            : tag === "untrusted"
              ? "#b91c1c"
              : tag === "external"
                ? "#5c5c66"
                : tag === "owned"
                  ? "#0f766e"
                  : TAG_LENS_COLORS[idx % TAG_LENS_COLORS.length]!;
      legend.push({
        id: `tag:${tag}`,
        category: "tag",
        label: mapped !== null ? mapped.label : `#${tag}`,
        color,
        count: ids.length,
        nodeIds: ids,
      });
    });
  const postureOrder: readonly Exclude<VerificationPosture, "none">[] = ["violation", "warning", "verified", "pending"];
  for (const posture of postureOrder) {
    const ids = nodes.filter((n) => n.verification.status === posture).map((n) => n.id);
    if (ids.length === 0) continue;
    legend.push({
      id: `verification:${posture}`,
      category: "verification",
      label: text.verification[posture],
      color: VERIFICATION_META[posture].color,
      count: ids.length,
      nodeIds: ids,
    });
  }
  return legend;
}

export interface Size {
  readonly width: number;
  readonly height: number;
}

export const PATCH_SLOT_GAP = 32;

export const c4CardSize = (node: { readonly kind: C4NodeKind; readonly description?: string }): Size => {
  const base = node.kind === "store" ? C4_STORE_HEIGHT : node.kind === "person" ? C4_PERSON_HEIGHT : C4_CARD_HEIGHT;
  const desc = node.description?.trim() ?? "";
  if (desc === "") return { width: C4_CARD_WIDTH, height: base };
  const innerWidth = node.kind === "store" ? C4_CARD_WIDTH - 32 : C4_CARD_WIDTH - 24;
  const extra = Math.max(0, sizedWrap(desc, innerWidth, 12).length - 2) * 17;
  return { width: C4_CARD_WIDTH, height: base + extra };
};

export const layerCardSize = (tier: LayerTier): Size => ({
  width: LAYER_CARD_WIDTH,
  height: tier === "store" ? LAYER_STORE_HEIGHT : LAYER_CARD_HEIGHT,
});

export interface C4Decor {
  readonly leaves: ReadonlyMap<string, SceneNodeDecor>;
  readonly frames: ReadonlyMap<string, SceneFrameDecor>;
  readonly edges: readonly SceneEdgeDecor[];
}

export interface LayersDecor {
  readonly modules: ReadonlyMap<string, SceneNodeDecor>;
  readonly edges: readonly SceneEdgeDecor[];
}

export interface PlanCard {
  readonly decor: SceneNodeDecor;
  readonly layoutId: string;
  readonly offsetX: number;
  readonly size: Size;
  readonly patch: ScenePatch | null;
}

export interface PlanFrame {
  readonly decor: SceneFrameDecor;
  readonly layoutId: string;
  readonly patch: ScenePatch | null;
}

export interface PlanGroup {
  readonly id: string;
  readonly name: string;
  readonly parent: string | null;
  readonly patch: ScenePatch | null;
}

export interface PlanEdge {
  readonly decor: SceneEdgeDecor;
  readonly source: string;
  readonly target: string;
  readonly patch: ScenePatch | null;
}

export interface C4Plan {
  readonly view: string;
  readonly layoutNodes: readonly C4DiagramNode[];
  readonly layoutGroups: readonly C4DiagramGroup[];
  readonly cards: readonly PlanCard[];
  readonly frames: readonly PlanFrame[];
  readonly groups: readonly PlanGroup[];
  readonly edges: readonly PlanEdge[];
}

export interface LayersPlanCard extends PlanCard {
  readonly tier: LayerTier;
}

export interface LayersPlan {
  readonly cards: readonly LayersPlanCard[];
  readonly edges: readonly PlanEdge[];
}

const EMPTY_SCENE: SpatialScene = {
  width: 640,
  height: 320,
  denseEdges: false,
  tierBands: [],
  frames: [],
  groups: [],
  nodes: [],
  edges: [],
  legend: [],
};

const placedNode = (decor: SceneNodeDecor, r: Rect, patch: ScenePatch | null): SceneNode => ({
  ...decor,
  x: r.x,
  y: r.y,
  width: r.width,
  height: r.height,
  patch,
});

function midpointOf(points: readonly Point[]): Point {
  const spans = points.slice(1).map((b, i) => ({ a: points[i]!, b, length: Math.hypot(b.x - points[i]!.x, b.y - points[i]!.y) }));
  let remain = spans.reduce((sum, s) => sum + s.length, 0) / 2;
  for (const { a, b, length } of spans) {
    if (length > 0 && remain <= length) return { x: a.x + ((b.x - a.x) * remain) / length, y: a.y + ((b.y - a.y) * remain) / length };
    remain -= length;
  }
  return points[0] ?? { x: 0, y: 0 };
}

const within1d = (value: number, p: number, q: number): number => Math.min(Math.max(value, Math.min(p, q)), Math.max(p, q));

function labelPinOf(points: readonly Point[], rect: Rect | null): LabelPin {
  if (rect === null) return { ...midpointOf(points), shareX: 0.5, shareY: 0.5 };
  const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  let at = center, least = Infinity;
  for (const [i, b] of points.slice(1).entries()) {
    const a = points[i]!;
    const on = { x: within1d(center.x, a.x, b.x), y: within1d(center.y, a.y, b.y) };
    const held = { x: within1d(on.x, rect.x, rect.x + rect.width), y: within1d(on.y, rect.y, rect.y + rect.height) };
    const gap = Math.hypot(on.x - held.x, on.y - held.y);
    if (gap < least) { at = held; least = gap; }
  }
  return { ...at, shareX: (at.x - rect.x) / rect.width, shareY: (at.y - rect.y) / rect.height };
}

const placedEdge = (decor: SceneEdgeDecor, index: number, pts: Point[], labelRect: Rect | null, patch: ScenePatch | null): SceneEdge => ({
  ...decor,
  index,
  points: pts,
  pathD: roundedPath(pts, 12),
  labelRect,
  labelPin: labelPinOf(pts, labelRect),
  patch,
});

const onCurrentSide = (patch: ScenePatch | null): boolean => patch !== "removed" && patch !== "before";

const layoutUnderWay = (): Promise<void> => new Promise((resolve) => { setImmediate(resolve); });

async function c4Icons(diagram: C4Diagram): Promise<ReadonlyMap<string, string>> {
  const chosen = diagram.nodes.map((n) => ({ id: n.id, icon: nodeIcon(n, KIND_META[n.kind].notation) }));
  const loaded = loadIcons(chosen.map((item) => item.icon));
  return new Map(chosen.flatMap(({ id, icon }) => {
    const svg = loaded.get(icon.url);
    return svg === undefined ? [] : [[id, svg] as const];
  }));
}

function withIcons(scene: SpatialScene, icons: ReadonlyMap<string, string>): SpatialScene {
  const dressed = <T extends { readonly id: string; readonly iconSvg: string | null }>(part: T): T => ({ ...part, iconSvg: icons.get(part.id) ?? null });
  return { ...scene, frames: scene.frames.map(dressed), nodes: scene.nodes.map(dressed) };
}

function decorateC4(
  locale: Locale,
  diagram: C4Diagram,
  structure: Structure,
  drills: ReadonlyMap<string, Drill>,
  hitNodes: Readonly<Record<string, string>>,
  hitEdges: readonly string[],
  options: C4SceneOptions,
): C4Decor {
  const text = SCENE_TEXT[locale];
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  const groupNameById = new Map(diagram.groups.map((g) => [g.id, g.name]));
  const tagsById = new Map<string, readonly string[]>(
    diagram.nodes.map((node) => {
      const elementTags = node.element !== null ? (structure.elements.get(node.element)?.tags ?? []) : [];
      const tags = [...new Set([...node.tags, ...elementTags])];
      return [node.id, node.boundary ? tags.filter((tag) => tag !== TAG_EXTERNAL && tag !== TAG_OWNED) : tags];
    }),
  );
  const tagKeys = [
    ...new Set(
      diagram.nodes
        .filter((n) => n.boundary && (tagsById.get(n.id)?.length ?? 0) > 0)
        .map((n) => (tagsById.get(n.id) ?? []).map((t) => `#${t}`).join(" ")),
    ),
  ].sort();
  const view = structure.views.find((v) => v.id === diagram.view);
  const stepUpTarget = options.parentViewId !== undefined ? options.parentViewId : view === undefined ? null : parentViewOf(structure, view);
  const relationsById = new Map(structure.relations.map((r) => [r.id, r]));

  const frames = new Map<string, SceneFrameDecor>();
  const leaves = new Map<string, SceneNodeDecor>();
  for (const node of diagram.nodes) {
    const tags = tagsById.get(node.id) ?? [];
    const drill = drills.get(node.id);
    const origin = originTitle(structure, view, node);
    const kindLabel = origin === null ? kindLabelOf(text, node) : text.origin(kindLabelOf(text, node), origin);
    if (node.boundary) {
      const tagKey = tags.map((t) => `#${t}`).join(" ");
      const isViewRoot = view?.type === "element" && node.element !== null && view.viewOf === node.element;
      frames.set(node.id, {
        id: node.id,
        hitId: hitNodes[node.id] ?? `node-${safeId(node.id)}`,
        elementFqn: node.element,
        title: node.title,
        kind: node.kind,
        kindLabel,
        external: node.external,
        technology: node.technology,
        tags,
        description: node.description,
        iconSvg: null,
        untrusted: tags.includes("untrusted"),
        tintIndex: tags.length > 0 && tagKeys.includes(tagKey) ? tagKeys.indexOf(tagKey) : null,
        stepUpViewId: isViewRoot ? stepUpTarget : null,
        drillViewId: drill?.kind === "view" ? drill.diagram : null,
      });
      continue;
    }
    const contractInfo = node.element !== null ? options.contractFqns.get(node.element) ?? null : null;
    const contractModule = contractInfo?.module ?? null;
    const drillViewId = drill?.kind === "view" ? drill.diagram : null;
    const el = node.element !== null ? structure.elements.get(node.element) : undefined;
    const metaGroup = el?.metadata["group"];
    leaves.set(node.id, {
      id: node.id,
      hitId: hitNodes[node.id] ?? `node-${safeId(node.id)}`,
      elementFqn: node.element,
      contractModule,
      title: node.title,
      kind: node.kind,
      kindLabel,
      external: node.external,
      technology: node.technology,
      description: node.description,
      tags,
      groupName:
        node.group !== null
          ? (groupNameById.get(node.group) ?? null)
          : typeof metaGroup === "string"
            ? metaGroup
            : null,
      iconSvg: null,
      drillViewId,
      primaryOpenId: view !== undefined && node.element !== null && isReference(view, node.element)
        ? (drill?.diagram ?? null)
        : drillViewId ?? (contractModule !== null ? `contract:${contractModule}` : (drill?.diagram ?? null)),
      childCount: el?.children.length ?? 0,
      verification: synthesizeElementBadge(node.element, structure, options),
    });
  }

  const edges = diagram.edges.map((edge, index): SceneEdgeDecor => {
    const relationIds = options.edgeRelations?.get(index) ?? edge.relations;
    const sourceElement = byId.get(edge.source)?.element ?? edge.source;
    const targetElement = byId.get(edge.target)?.element ?? edge.target;
    const resolvedRelations = relationIds.flatMap((rid) => {
      const r = relationsById.get(rid);
      return r ? [r] : [];
    });
    const rolledUp =
      resolvedRelations.length > 0 &&
      !resolvedRelations.some((r) => r.source === sourceElement && r.target === targetElement);
    const isLowerRefinement = options.lowerEdgeIndices?.has(index) === true || rolledUp;
    const isAsyncOrIndirect =
      resolvedRelations.some(
        (r) =>
          (r.kind !== null && ASYNC_RELATION_RE.test(r.kind)) ||
          r.tags.some((t) => ASYNC_RELATION_RE.test(t)) ||
          (r.title !== null && ASYNC_RELATION_RE.test(r.title)),
      ) ||
      (resolvedRelations.length === 0 && edge.label !== null && ASYNC_RELATION_RE.test(edge.label));
    return {
      hitId: hitEdges[index] ?? `edge-${safeId(edge.source)}--${safeId(edge.target)}`,
      source: edge.source,
      target: edge.target,
      label: edge.label,
      relationIds,
      isLowerRefinement,
      dashed: isLowerRefinement || isAsyncOrIndirect,
    };
  });
  return { leaves, frames, edges };
}

function present<T>(map: ReadonlyMap<string, T>, id: string): T {
  const found = map.get(id);
  if (found === undefined) throw new Error(`scene is missing decoration for ${id}`);
  return found;
}

export function c4Depth(nodes: readonly C4DiagramNode[]): (id: string) => number {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return (id) => {
    let d = 0;
    let p = byId.get(id)?.parent ?? null;
    while (p !== null) {
      d++;
      p = byId.get(p)?.parent ?? null;
    }
    return d;
  };
}

export function c4TrivialPlan(diagram: C4Diagram, decor: C4Decor): C4Plan {
  const depth = c4Depth(diagram.nodes);
  return {
    view: diagram.view,
    layoutNodes: diagram.nodes,
    layoutGroups: diagram.groups,
    cards: diagram.nodes
      .filter((n) => !n.boundary)
      .map((n) => ({ decor: present(decor.leaves, n.id), layoutId: n.id, offsetX: 0, size: c4CardSize(n), patch: null })),
    frames: diagram.nodes
      .filter((n) => n.boundary)
      .sort((a, b) => depth(a.id) - depth(b.id))
      .map((n) => ({ decor: present(decor.frames, n.id), layoutId: n.id, patch: null })),
    groups: diagram.groups.map((g) => ({ ...g, patch: null })),
    edges: diagram.edges.map((e, index) => ({ decor: decor.edges[index]!, source: e.source, target: e.target, patch: null })),
  };
}

function stackedHeaders(heads: readonly SceneFrameDecor[], x: number, y: number): Rect[] {
  let top = y;
  return heads.map((head) => {
    const r = boundaryHeaderRect(head, x, top, head.tags);
    top += r.height + 6;
    return r;
  });
}

function enlarged<C extends PlanCard>(cards: readonly C[], minimum: (card: C) => Size): C[] {
  const size = (card: C): Size => {
    const least = minimum(card);
    return { width: Math.max(card.size.width, least.width), height: Math.max(card.size.height, least.height) };
  };
  return cards.map((card) => ({
    ...card,
    offsetX: card.offsetX + cards.filter((o) => o.layoutId === card.layoutId && o.offsetX < card.offsetX).reduce((sum, o) => sum + size(o).width - o.size.width, 0),
    size: size(card),
  }));
}

function slotSizes(cards: readonly PlanCard[]): Map<string, Size> {
  const sizes = new Map<string, Size>();
  for (const card of cards) {
    const was = sizes.get(card.layoutId) ?? { width: 0, height: 0 };
    sizes.set(card.layoutId, {
      width: Math.max(was.width, card.offsetX + card.size.width),
      height: Math.max(was.height, card.size.height),
    });
  }
  return sizes;
}

const edgeName = (edges: readonly PlanEdge[]) => (index: number): string => `${edges[index]!.source} -> ${edges[index]!.target}`;
const cardOutline = (card: PlanCard): LayBox => ({ kind: "node", id: card.decor.id, layout: card.layoutId, shift: [card.offsetX, 0], size: [card.size.width, card.size.height] });
const headerOutline = (layout: string, rect: Rect): LayHeader => ({ layout, shift: [rect.x, rect.y], size: [rect.width, rect.height] });

export async function placeC4(locale: Locale, plan: C4Plan): Promise<SpatialScene> {
  if (plan.cards.length === 0 && plan.frames.length === 0) return EMPTY_SCENE;
  const text = SCENE_TEXT[locale];
  const ends = new Map<string, number>();
  for (const { source, target } of plan.edges) for (const id of [source, target]) ends.set(id, (ends.get(id) ?? 0) + 1);
  const cardsAt = (grown: Grown): PlanCard[] => enlarged(plan.cards, (card) => ({
    width: Math.max(portRoom(ends.get(card.decor.id) ?? 0), grown.get(card.decor.id)?.width ?? 0),
    height: grown.get(card.decor.id)?.height ?? 0,
  }));
  const heads = new Map<string, SceneFrameDecor[]>();
  for (const frame of plan.frames) heads.set(frame.layoutId, [...(heads.get(frame.layoutId) ?? []), frame.decor]);
  const frameIds = [...heads.keys()];
  const headersOf = (layoutId: string, x: number, y: number): Rect[] => stackedHeaders(heads.get(layoutId) ?? [], x, y);
  const boxKeys = [...plan.cards.map((c) => c.decor.id), ...frameIds, ...plan.groups.map((g) => g.id)];
  const layoutOfKey = new Map<string, string>([
    ...plan.cards.map((c): [string, string] => [c.decor.id, c.layoutId]),
    ...frameIds.map((id): [string, string] => [id, id]),
    ...plan.groups.map((g): [string, string] => [g.id, g.id]),
  ]);
  const indexOf = (id: string): number => {
    const k = boxKeys.indexOf(id);
    if (k < 0) throw new Error(`edge in view ${plan.view} references unknown node ${id}`);
    return k;
  };
  const layoutOf = (id: string): string => {
    const found = layoutOfKey.get(id);
    if (found === undefined) throw new Error(`edge in view ${plan.view} references unknown node ${id}`);
    return found;
  };
  const layout: C4Diagram = {
    view: plan.view,
    title: "",
    description: "",
    nodes: plan.layoutNodes,
    groups: plan.layoutGroups,
    edges: plan.edges.map((e) => ({ source: layoutOf(e.source), target: layoutOf(e.target), label: null, relations: [] })),
  };
  const cardRect = (box: (id: string) => Rect, card: PlanCard): Rect => {
    const r = box(card.layoutId);
    return { x: r.x + card.offsetX, y: r.y, width: card.size.width, height: card.size.height };
  };
  const headersAt = (box: (id: string) => Rect): Rect[] => [
    ...frameIds.flatMap((id) => {
      const r = box(id);
      return headersOf(id, r.x, r.y);
    }),
    ...plan.groups.map((group) => {
      const r = box(group.id);
      return groupHeaderRect(group.name, r.x, r.y);
    }),
  ];
  const geometryAt = (grown: Grown): C4Geometry => {
    const leafSize = slotSizes(cardsAt(grown));
    return {
      leaf: (node) => {
        const size = leafSize.get(node.id);
        if (size === undefined) throw new Error(`node ${node.id} in view ${plan.view} has no card`);
        return size;
      },
      boundaryMinWidth: (node) => Math.max(...headersOf(node.id, 0, 0).map((h) => h.x + h.width + 20)),
      boundaryTopPad: (node) => {
        const hs = headersOf(node.id, 0, 0);
        return hs.length === 0 ? 60 : hs[hs.length - 1]!.y + hs[hs.length - 1]!.height + 22;
      },
      groupMinWidth: (group) => groupHeaderRect(group.name, 0, 0).width + 24,
      groupTopPad: 54,
    };
  };
  const labelLines = plan.edges.map((edge) => (edge.decor.label ? sizedWrap(edge.decor.label, LABEL_TEXT_WIDTH, 12) : ["···"]));
  const { box, routes, labels: labelBoxes, grown } = await bestLayout(
    (room, more) => hierarchiesOf(layout).map((hierarchy) => c4Graph(layout, hierarchy, geometryAt(more), room, more)),
    (more) => ({
      boxes: [
        ...cardsAt(more).map((card) => cardOutline(card)),
        ...[...frameIds, ...plan.groups.map((g) => g.id)].map((id) => ({ kind: "frame", id, layout: id, shift: [0, 0], size: null }) as const),
      ],
      headers: [
        ...frameIds.flatMap((id) => headersOf(id, 0, 0).map((h) => headerOutline(id, h))),
        ...plan.groups.map((g) => headerOutline(g.id, groupHeaderRect(g.name, 0, 0))),
      ],
      edges: plan.edges.map((edge) => [indexOf(edge.source), indexOf(edge.target)] as const),
    }),
    plan.edges.map((edge, k) => labelSize(labelLines[k]!, edge.decor.isLowerRefinement ? uiTerms(locale).common.edgeLower : null)),
    { edge: edgeName(plan.edges), remedy: `Edit .c4 in structure/: ${plan.view === "index" ? "re-partition the elements shown in view index" : `re-partition the elements shown in view ${plan.view}, or split it into multiple focused views`}` },
  );

  const rawHeaders = headersAt(box);
  const placedCards = cardsAt(grown);
  const cardRects = placedCards.map((card) => cardRect(box, card));
  const area = extent(
    [
      ...cardRects,
      ...frameIds.map(box),
      ...plan.groups.map((g) => box(g.id)),
      ...rawHeaders,
      ...labelBoxes.filter((r): r is Rect => r !== null),
    ],
    routes,
  );
  const dx = Math.round(SCENE_PAD_X - area.x);
  const dy = Math.round(SCENE_PAD_Y - area.y);

  const headerIndex = new Map<string, number>();
  const frames: SceneFrame[] = plan.frames.map((frame) => {
    const raw = box(frame.layoutId);
    const k = headerIndex.get(frame.layoutId) ?? 0;
    headerIndex.set(frame.layoutId, k + 1);
    const r = shiftRect(raw, dx, dy);
    return {
      ...frame.decor,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      headerRect: shiftRect(headersOf(frame.layoutId, raw.x, raw.y)[k]!, dx, dy),
      patch: frame.patch,
    };
  });

  const groups: SceneGroup[] = plan.groups.map((group) => {
    const r = shiftRect(box(group.id), dx, dy);
    return { id: group.id, name: group.name, parent: group.parent, x: r.x, y: r.y, width: r.width, height: r.height, patch: group.patch };
  });

  const nodes = plan.cards.map((card, k) => placedNode(card.decor, shiftRect(cardRects[k]!, dx, dy), card.patch));

  const edges = routes.map((rawPoints, index) => {
    const edge = plan.edges[index]!;
    const rawLabel = labelBoxes[index] ?? null;
    return placedEdge(edge.decor, index, shiftPoints(rawPoints, dx, dy), rawLabel !== null ? shiftRect(rawLabel, dx, dy) : null, edge.patch);
  });

  return {
    width: Math.ceil(area.width + SCENE_PAD_X * 2),
    height: Math.ceil(area.height + SCENE_PAD_Y * 2),
    denseEdges: edges.length > 12,
    tierBands: [],
    frames,
    groups,
    nodes,
    edges,
    legend: buildC4Legend(locale, text, nodes.filter((n) => onCurrentSide(n.patch))),
  };
}

export async function projectC4Scene(
  locale: Locale,
  diagram: C4Diagram,
  structure: Structure,
  drills: ReadonlyMap<string, Drill>,
  hitNodes: Readonly<Record<string, string>>,
  hitEdges: readonly string[],
  options: C4SceneOptions,
): Promise<SpatialScene> {
  const placing = placeC4(locale, c4TrivialPlan(diagram, decorateC4(locale, diagram, structure, drills, hitNodes, hitEdges, options)));
  const [scene, icons] = await Promise.all([placing, layoutUnderWay().then(() => c4Icons(diagram))]);
  return withIcons(scene, icons);
}

export function decorateLayers(
  locale: Locale,
  layers: LayersDiagram,
  contractNames: ReadonlyMap<string, string>,
  drills: ReadonlyMap<string, Drill>,
  hitNodes: Readonly<Record<string, string>>,
  hitEdges: readonly string[],
  poStatusByModule: ReadonlyMap<string, PoSummaryStatus>,
  verificationByModule?: ReadonlyMap<string, VerificationBadge>,
  descriptionsByModule?: ReadonlyMap<string, string>,
): LayersDecor {
  const text = SCENE_TEXT[locale];
  const modules = new Map(
    layers.modules.map((m): [string, SceneNodeDecor] => {
      const drill = drills.get(m.module);
      const poStatus = poStatusByModule.get(m.module) ?? "defined";
      const title = contractNames.get(m.module) ?? m.title;
      const summary = descriptionsByModule?.get(m.module)?.trim() ?? "";
      const isTheory = m.tier === "theory";
      return [
        m.module,
        {
          id: m.module,
          hitId: hitNodes[m.module] ?? `node-${safeId(m.module)}`,
          elementFqn: isTheory ? null : m.element,
          contractModule: m.module,
          title,
          kind: m.tier,
          kindLabel: text.tiers[m.tier],
          external: false,
          technology: null,
          description:
            summary !== ""
              ? summary
              : m.title !== title && m.title !== m.element
                ? m.title
                : isTheory
                  ? text.theoryDescription
                  : text.tierContract(text.tiers[m.tier]),
          tags: isTheory ? ["theory"] : ["contract", m.tier],
          groupName: text.tiers[m.tier],
          iconSvg: null,
          drillViewId: null,
          primaryOpenId: drill?.diagram ?? (isTheory ? `theory:${m.module}` : `contract:${m.module}`),
          childCount: 0,
          verification: verificationByModule?.get(m.module) ?? badgeFromPoStatus(m.module, poStatus),
        },
      ];
    }),
  );
  const edges = layers.imports.map((imp, index): SceneEdgeDecor => ({
    hitId: hitEdges[index] ?? `edge-${safeId(imp.from)}--${safeId(imp.to)}`,
    source: imp.from,
    target: imp.to,
    label: imp.names.join(", "),
    relationIds: [],
    isLowerRefinement: false,
    dashed: false,
  }));
  return { modules, edges };
}

export function layersTrivialPlan(layers: LayersDiagram, decor: LayersDecor): LayersPlan {
  return {
    cards: layers.modules.map((m) => ({
      decor: present(decor.modules, m.module),
      layoutId: m.module,
      offsetX: 0,
      size: layerCardSize(m.tier),
      tier: m.tier,
      patch: null,
    })),
    edges: layers.imports.map((imp, index) => ({ decor: decor.edges[index]!, source: imp.from, target: imp.to, patch: null })),
  };
}

export async function placeLayers(locale: Locale, plan: LayersPlan): Promise<SpatialScene> {
  if (plan.cards.length === 0) return EMPTY_SCENE;
  const text = SCENE_TEXT[locale];
  const cardsAt = (grown: Grown): LayersPlanCard[] => enlarged(plan.cards, (card) => grown.get(card.decor.id) ?? { width: 0, height: 0 });
  const tierOf = new Map(plan.cards.map((c) => [c.layoutId, c.tier]));
  const layoutOfCard = new Map(plan.cards.map((c) => [c.decor.id, c.layoutId]));
  const layoutOf = (id: string): string => layoutOfCard.get(id) ?? id;
  const layout: LayersDiagram = {
    modules: [...tierOf.entries()].map(([module, tier]) => ({ module, element: null, title: module, tier })),
    imports: plan.edges.map((e) => ({ from: layoutOf(e.source), to: layoutOf(e.target), names: [] })),
  };
  const cardIds = plan.cards.map((c) => c.decor.id);
  const cardRect = (box: (id: string) => Rect, card: PlanCard): Rect => {
    const r = box(card.layoutId);
    return { x: r.x + card.offsetX, y: r.y, width: card.size.width, height: card.size.height };
  };
  const labelLines = plan.edges.map((e) => sizedWrap(e.decor.label ?? "", 170, 12));
  const { box, routes: rawRoutes, labels, grown } = await bestLayout(
    (room, more) => {
      const leafSize = slotSizes(cardsAt(more));
      return [layersGraph(layout, (m) => leafSize.get(m.module) ?? layerCardSize(m.tier), room, more)];
    },
    (more) => ({
      boxes: cardsAt(more).map((card) => cardOutline(card)),
      headers: [],
      edges: plan.edges.map((e) => [cardIds.indexOf(e.source), cardIds.indexOf(e.target)] as const),
    }),
    labelLines.map((lines) => labelSize(lines)),
    { edge: edgeName(plan.edges), remedy: "Reduce imports between contract modules" },
  );
  const shiftedCard = (card: PlanCard): Rect => {
    const r = cardRect(box, card);
    return { ...r, x: r.x + LAYER_GUTTER };
  };
  const cardRects = cardsAt(grown).map(shiftedCard);
  const routesWithGutter = rawRoutes.map((pts) => pts.map((p) => ({ x: p.x + LAYER_GUTTER, y: p.y })));
  const rawLabelBoxes = labels.map((r) => (r === null ? null : { ...r, x: r.x + LAYER_GUTTER }));
  const nodeExtent = extent(
    [...cardRects, ...rawLabelBoxes.filter((r): r is Rect => r !== null)],
    routesWithGutter,
  );
  const bandWidth = Math.max(nodeExtent.x + nodeExtent.width + 24, 780);
  const rawBands: SceneTierBand[] = [];
  for (const tier of TIER_ORDER) {
    const members = cardRects.filter((_, k) => plan.cards[k]!.tier === tier);
    if (members.length === 0) continue;
    const top = Math.min(...members.map((r) => r.y)) - 18;
    const bottom = Math.max(...members.map((r) => r.y + r.height)) + 18;
    rawBands.push({
      tier,
      label: text.tiers[tier],
      x: 0,
      y: top,
      width: bandWidth,
      height: bottom - top,
    });
  }
  const area = extent(
    [
      ...rawBands.map((b): Rect => ({ x: b.x, y: b.y, width: b.width, height: b.height })),
      ...cardRects,
      ...rawLabelBoxes.filter((r): r is Rect => r !== null),
    ],
    routesWithGutter,
  );
  const dx = Math.round(SCENE_PAD_X - area.x);
  const dy = Math.round(SCENE_PAD_Y - area.y);

  const tierBands: SceneTierBand[] = rawBands.map((band) => ({
    ...band,
    ...shiftRect({ x: band.x, y: band.y, width: band.width, height: band.height }, dx, dy),
  }));

  const nodes = plan.cards.map((card, k) => placedNode(card.decor, shiftRect(cardRects[k]!, dx, dy), card.patch));

  const edges = routesWithGutter.map((rawPoints, index) => {
    const edge = plan.edges[index]!;
    const rawLabel = rawLabelBoxes[index] ?? null;
    return placedEdge(edge.decor, index, shiftPoints(rawPoints, dx, dy), rawLabel !== null ? shiftRect(rawLabel, dx, dy) : null, edge.patch);
  });

  const legendNodes = nodes.filter((n) => onCurrentSide(n.patch));
  const legend: SceneLegendItem[] = [];
  for (const tier of TIER_ORDER) {
    const tierNodes = legendNodes.filter((n) => n.kind === tier).map((n) => n.id);
    if (tierNodes.length === 0) continue;
    legend.push({
      id: `kind:${tier}`,
      category: "kind",
      label: text.tiers[tier],
      color: TIER_META[tier].color,
      count: tierNodes.length,
      nodeIds: tierNodes,
    });
  }
  const postureOrder: readonly Exclude<VerificationPosture, "none">[] = ["violation", "warning", "verified", "pending"];
  for (const posture of postureOrder) {
    const postureNodes = legendNodes.filter((n) => n.verification.status === posture).map((n) => n.id);
    if (postureNodes.length === 0) continue;
    legend.push({
      id: `verification:${posture}`,
      category: "verification",
      label: text.verification[posture],
      color: VERIFICATION_META[posture].color,
      count: postureNodes.length,
      nodeIds: postureNodes,
    });
  }

  return {
    width: Math.ceil(area.width + SCENE_PAD_X * 2),
    height: Math.ceil(area.height + SCENE_PAD_Y * 2),
    denseEdges: edges.length > 12,
    tierBands,
    frames: [],
    groups: [],
    nodes,
    edges,
    legend,
  };
}

export async function projectLayersScene(
  locale: Locale,
  layers: LayersDiagram,
  contractNames: ReadonlyMap<string, string>,
  drills: ReadonlyMap<string, Drill>,
  hitNodes: Readonly<Record<string, string>>,
  hitEdges: readonly string[],
  poStatusByModule: ReadonlyMap<string, PoSummaryStatus>,
  verificationByModule?: ReadonlyMap<string, VerificationBadge>,
  descriptionsByModule?: ReadonlyMap<string, string>,
): Promise<SpatialScene> {
  if (layers.modules.length === 0) return EMPTY_SCENE;
  const decor = decorateLayers(locale, layers, contractNames, drills, hitNodes, hitEdges, poStatusByModule, verificationByModule, descriptionsByModule);
  return placeLayers(locale, layersTrivialPlan(layers, decor));
}
