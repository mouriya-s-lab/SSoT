import type { C4View, Structure } from "../compile/likec4";
import { type Severity, assertNever } from "../diag";
import type { Locale } from "../locale";
import { within } from "../model";
import type {
  C4LevelTag,
  SceneEdge,
  SceneFrame,
  SceneGroup,
  SceneLegendItem,
  SceneNode,
  SceneTierBand,
  SpatialScene,
  VerificationBadge,
  VerificationPosture,
} from "../viewer/types";
import type { C4Diagram, C4DiagramNode, C4NodeKind } from "./c4";
import type { Drill } from "./drill";
import { loadIcons, nodeIcon } from "./icon";
import { type LayerTier, type LayersDiagram, TIER_ORDER } from "./layers";
import { type C4Geometry, bestLayout, c4Graph, hierarchiesOf, layersGraph, placeLabels } from "./layout";
import type { Point, Rect, RouteBox } from "./route";

export type PoSummaryStatus = "provable" | "sampled" | "failed" | "defined";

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
const ICON_SIZE = 20;
const SCENE_PAD_X = 32;
const SCENE_PAD_Y = 36;

const ASYNC_RELATION_RE = /async|event|notify|callback|webhook|stream|queue|indirect|异步|事件|回调|通知/i;

const KIND_META: Readonly<Record<C4NodeKind, { readonly notation: string; readonly color: string }>> = {
  person: { notation: "Person", color: "#1d5bbf" },
  system: { notation: "Software System", color: "#1d5bbf" },
  external: { notation: "External Software System", color: "#5c5c66" },
  container: { notation: "Container", color: "#1e5fa8" },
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
  readonly tiers: Readonly<Record<LayerTier, string>>;
  readonly verification: Readonly<Record<Exclude<VerificationPosture, "none">, string>>;
  readonly theoryDescription: string;
  readonly tierContract: (tier: string) => string;
}

const SCENE_TEXT: { readonly [L in Locale]: SceneText } = {
  zh: {
    kinds: { person: "角色", system: "系统", external: "外部系统", container: "容器", store: "数据存储", component: "组件", deploymentNode: "部署节点" },
    tiers: { business: "业务层", architecture: "架构层", store: "数据存储", theory: "领域理论" },
    verification: { violation: "发现违例", warning: "存在诊断或待修复", verified: "已通过验证", pending: "待补全验证" },
    theoryDescription: "纯 VDM-SL 领域理论",
    tierContract: (tier) => `${tier}契约`,
  },
  en: {
    kinds: { person: "Person", system: "System", external: "External system", container: "Container", store: "Data store", component: "Component", deploymentNode: "Deployment node" },
    tiers: { business: "Business layer", architecture: "Architecture layer", store: "Data store", theory: "Domain theory" },
    verification: { violation: "Violation found", warning: "Has diagnostics or open fixes", verified: "Verified", pending: "Verification incomplete" },
    theoryDescription: "Pure VDM-SL domain theory",
    tierContract: (tier) => `${tier} contract`,
  },
};

const widthOf = (value: string): number =>
  [...value].reduce((width, char) => width + (char.codePointAt(0)! > 255 ? 15 : 8.5), 0);

const sizedWidth = (value: string, size: number): number => (widthOf(value) * size) / 14;

function wrap(value: string, maxWidth: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const token of value.split(/(\s+)/)) {
    if (line && widthOf(line + token) > maxWidth) {
      lines.push(line.trimEnd());
      line = "";
    }
    const next = line ? token : token.trimStart();
    for (const char of next) {
      if (line && widthOf(line + char) > maxWidth) {
        lines.push(line);
        line = "";
      }
      line += char;
    }
  }
  if (line) lines.push(line.trimEnd());
  return lines.length > 0 ? lines : [""];
}

const sizedWrap = (value: string, maxWidth: number, size: number): string[] =>
  wrap(value, (maxWidth * 14) / size);

const labelSize = (lines: readonly string[]): { readonly width: number; readonly height: number } => ({
  width: Math.max(...lines.map((line) => sizedWidth(line, 12))) + 16,
  height: lines.length * 16 + 10,
});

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

function frameNoteLines(node: C4DiagramNode): string[] {
  return node.kind === "deploymentNode" && node.description ? sizedWrap(node.description, 400, 12) : [];
}

function boundaryHeaderRect(text: SceneText, node: C4DiagramNode, x: number, y: number, tags: readonly string[]): Rect {
  const kindText = `${text.kinds[node.kind]}${node.technology ? ` · ${node.technology}` : ""}${tags.map((t) => ` #${t}`).join("")}`;
  const notes = frameNoteLines(node);
  const topWidth = 28 + sizedWidth(node.title, 14) + 12 + sizedWidth(kindText, 12) + 28;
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

function parentViewOf(structure: Structure, view: C4View | undefined): string | null {
  if (!view || view.id === "index" || view.type !== "element") return null;
  let p = view.viewOf === null ? null : (structure.elements.get(view.viewOf)?.parent ?? null);
  while (p !== null) {
    const found = structure.views.find((v) => v.type === "element" && v.viewOf === p);
    if (found) return found.id;
    p = structure.elements.get(p)?.parent ?? null;
  }
  return structure.views.some((v) => v.id === "index") ? "index" : null;
}

const EMPTY_BADGE: VerificationBadge = {
  status: "none",
  hasOwnContract: false,
  contractModule: null,
  poTotal: 0,
  poProvable: 0,
  poMaybe: 0,
  poFailed: 0,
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
        status: "verified",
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
  let wiringCount = 0;
  let diagnosticErrorCount = 0;
  let diagnosticWarningCount = 0;
  let hasSubContract = ownContract !== null;
  const subtreeFqns = [...structure.elements.keys()].filter((k) => within(k, fqn));
  const checkFqns = subtreeFqns.length > 0 ? subtreeFqns : [fqn];
  for (const sub of checkFqns) {
    const c = options.contractFqns.get(sub);
    if (c !== undefined) {
      hasSubContract = true;
      if (c.poStatus === "failed") {
        poTotal++;
        poFailed++;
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
      : diagnosticErrorCount > 0 || diagnosticWarningCount > 0
        ? "warning"
        : poProvable > 0 || poMaybe > 0 || hasSubContract || wiringCount > 0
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
    wiringModules: [],
    wiringPassCount: wiringCount,
    wiringViolationCount: 0,
    wiringPendingCount: 0,
    diagnosticErrorCount,
    diagnosticWarningCount,
  };
}

function buildC4Legend(text: SceneText, nodes: readonly SceneNode[]): SceneLegendItem[] {
  const legend: SceneLegendItem[] = [];
  const kindOrder: readonly C4NodeKind[] = ["person", "system", "external", "container", "store", "component", "deploymentNode"];
  for (const kind of kindOrder) {
    const ids = nodes.filter((n) => n.kind === kind).map((n) => n.id);
    if (ids.length === 0) continue;
    legend.push({
      id: `kind:${kind}`,
      category: "kind",
      label: text.kinds[kind],
      color: KIND_META[kind].color,
      count: ids.length,
      nodeIds: ids,
    });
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
      const color =
        tag === "contract"
          ? "#c2410c"
          : tag === "business"
            ? "#1d5bbf"
            : tag === "untrusted"
              ? "#b91c1c"
              : tag === "external"
                ? "#5c5c66"
                : TAG_LENS_COLORS[idx % TAG_LENS_COLORS.length]!;
      legend.push({
        id: `tag:${tag}`,
        category: "tag",
        label: `#${tag}`,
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

export async function projectC4Scene(
  locale: Locale,
  diagram: C4Diagram,
  structure: Structure,
  drills: ReadonlyMap<string, Drill>,
  hitNodes: Readonly<Record<string, string>>,
  hitEdges: readonly string[],
  options: C4SceneOptions,
): Promise<SpatialScene> {
  if (diagram.nodes.length === 0) {
    return {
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
  }
  const text = SCENE_TEXT[locale];
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  const groupNameById = new Map(diagram.groups.map((g) => [g.id, g.name]));
  const tagsById = new Map<string, readonly string[]>(
    diagram.nodes.map((node) => {
      const elementTags = node.element !== null ? (structure.elements.get(node.element)?.tags ?? []) : [];
      return [node.id, [...new Set([...node.tags, ...elementTags])]];
    }),
  );
  const tagKeys = [
    ...new Set(
      diagram.nodes
        .filter((n) => n.boundary && (tagsById.get(n.id)?.length ?? 0) > 0)
        .map((n) => (tagsById.get(n.id) ?? []).map((t) => `#${t}`).join(" ")),
    ),
  ].sort();
  const depth = (id: string): number => {
    let d = 0;
    let p = byId.get(id)?.parent ?? null;
    while (p !== null) {
      d++;
      p = byId.get(p)?.parent ?? null;
    }
    return d;
  };
  const boundaries = diagram.nodes.filter((n) => n.boundary).sort((a, b) => depth(a.id) - depth(b.id));
  const leaves = diagram.nodes.filter((n) => !n.boundary);
  const ids = [...leaves.map((n) => n.id), ...boundaries.map((n) => n.id), ...diagram.groups.map((g) => g.id)];
  const indexOf = (id: string): number => {
    const k = ids.indexOf(id);
    if (k < 0) throw new Error(`视图 ${diagram.view} 的连线引用了图上没有的 ${id}`);
    return k;
  };
  const headersAt = (box: (id: string) => Rect): Rect[] => [
    ...boundaries.map((node) => {
      const r = box(node.id);
      return boundaryHeaderRect(text, node, r.x, r.y, tagsById.get(node.id) ?? []);
    }),
    ...diagram.groups.map((group) => {
      const r = box(group.id);
      return groupHeaderRect(group.name, r.x, r.y);
    }),
  ];
  const geometry: C4Geometry = {
    leaf: (node) => ({
      width: C4_CARD_WIDTH,
      height: node.kind === "store" ? C4_STORE_HEIGHT : node.kind === "person" ? C4_PERSON_HEIGHT : C4_CARD_HEIGHT,
    }),
    boundaryMinWidth: (node) => {
      const header = boundaryHeaderRect(text, node, 0, 0, tagsById.get(node.id) ?? node.tags);
      return header.x + header.width + 20;
    },
    boundaryTopPad: (node) => 60 + frameNoteLines(node).length * 17,
    groupMinWidth: (group) => groupHeaderRect(group.name, 0, 0).width + 24,
    groupTopPad: 54,
  };
  const { box, routes } = await bestLayout(
    hierarchiesOf(diagram).map((hierarchy) => c4Graph(diagram, hierarchy, geometry)),
    (b) => ({
      boxes: ids.map((id, k): RouteBox => ({ kind: k < leaves.length ? "node" : "frame", rect: b(id) })),
      headers: headersAt(b),
      pills: [],
      edges: diagram.edges.map((edge) => ({ source: indexOf(edge.source), target: indexOf(edge.target) })),
    }),
  );
  const nodeIcons = diagram.nodes.map((n) => ({
    id: n.id,
    icon: nodeIcon(n, KIND_META[n.kind].notation),
  }));
  const loadedIcons = await loadIcons(nodeIcons.map((item) => item.icon), ICON_SIZE);
  const iconById = new Map(nodeIcons.map((item) => [item.id, loadedIcons.get(item.icon.url) ?? null]));

  const labelLines = diagram.edges.map((edge) => (edge.label ? sizedWrap(edge.label, 156, 12) : ["···"]));
  const rawHeaders = headersAt(box);
  const labelBoxes = placeLabels(routes, labelLines.map(labelSize), [
    ...leaves.map((n) => box(n.id)),
    ...rawHeaders,
  ]);
  const area = extent(
    [...ids.map(box), ...rawHeaders, ...labelBoxes.filter((r): r is Rect => r !== null)],
    routes,
  );
  const dx = SCENE_PAD_X - area.x;
  const dy = SCENE_PAD_Y - area.y;

  const view = structure.views.find((v) => v.id === diagram.view);
  const stepUpTarget = options.parentViewId !== undefined ? options.parentViewId : parentViewOf(structure, view);
  const relationsById = new Map(structure.relations.map((r) => [r.id, r]));

  const frames: SceneFrame[] = boundaries.map((node) => {
    const r = shiftRect(box(node.id), dx, dy);
    const tags = tagsById.get(node.id) ?? [];
    const tagKey = tags.map((t) => `#${t}`).join(" ");
    const tintIndex = tags.length > 0 && tagKeys.includes(tagKey) ? tagKeys.indexOf(tagKey) : null;
    const rawHeader = boundaryHeaderRect(text, node, box(node.id).x, box(node.id).y, tags);
    const drill = drills.get(node.id);
    const isViewRoot = view?.type === "element" && node.element !== null && view.viewOf === node.element;
    return {
      id: node.id,
      hitId: hitNodes[node.id] ?? `node-${safeId(node.id)}`,
      elementFqn: node.element,
      title: node.title,
      kind: node.kind,
      kindLabel: text.kinds[node.kind],
      technology: node.technology,
      tags,
      description: node.description,
      iconSvg: iconById.get(node.id) ?? null,
      untrusted: tags.includes("untrusted"),
      tintIndex,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      headerRect: shiftRect(rawHeader, dx, dy),
      stepUpViewId: isViewRoot ? stepUpTarget : null,
      drillViewId: drill?.kind === "view" ? drill.diagram : null,
    };
  });

  const groups: SceneGroup[] = diagram.groups.map((group) => {
    const r = shiftRect(box(group.id), dx, dy);
    return {
      id: group.id,
      name: group.name,
      parent: group.parent,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
    };
  });

  const nodes: SceneNode[] = leaves.map((node) => {
    const r = shiftRect(box(node.id), dx, dy);
    const tags = tagsById.get(node.id) ?? [];
    const drill = drills.get(node.id);
    const contractInfo = node.element !== null ? options.contractFqns.get(node.element) ?? null : null;
    const contractModule = contractInfo?.module ?? null;
    const drillViewId = drill?.kind === "view" ? drill.diagram : null;
    const primaryOpenId =
      drillViewId ?? (contractModule !== null ? `contract:${contractModule}` : (drill?.diagram ?? null));
    const el = node.element !== null ? structure.elements.get(node.element) : undefined;
    const metaGroup = el?.metadata["group"];
    const groupName =
      node.group !== null
        ? (groupNameById.get(node.group) ?? null)
        : typeof metaGroup === "string"
          ? metaGroup
          : null;
    return {
      id: node.id,
      hitId: hitNodes[node.id] ?? `node-${safeId(node.id)}`,
      elementFqn: node.element,
      contractModule,
      title: node.title,
      kind: node.kind,
      kindLabel: text.kinds[node.kind],
      technology: node.technology,
      description: node.description,
      tags,
      groupName,
      iconSvg: iconById.get(node.id) ?? null,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      drillViewId,
      primaryOpenId,
      childCount: el?.children.length ?? 0,
      verification: synthesizeElementBadge(node.element, structure, options),
    };
  });

  const edges: SceneEdge[] = routes.map((rawPoints, index) => {
    const edge = diagram.edges[index]!;
    const pts = shiftPoints(rawPoints, dx, dy);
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
    const rawLabel = labelBoxes[index] ?? null;
    return {
      index,
      hitId: hitEdges[index] ?? `edge-${safeId(edge.source)}--${safeId(edge.target)}`,
      source: edge.source,
      target: edge.target,
      label: edge.label,
      relationIds,
      isLowerRefinement,
      points: pts,
      pathD: roundedPath(pts, 12),
      labelRect: rawLabel !== null ? shiftRect(rawLabel, dx, dy) : null,
      dashed: isLowerRefinement || isAsyncOrIndirect,
    };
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
    legend: buildC4Legend(text, nodes),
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
  if (layers.modules.length === 0) {
    return {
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
  }
  const text = SCENE_TEXT[locale];
  const graph = layersGraph(layers, (m) => ({
    width: LAYER_CARD_WIDTH,
    height: m.tier === "store" ? LAYER_STORE_HEIGHT : LAYER_CARD_HEIGHT,
  }));
  const ids = layers.modules.map((m) => m.module);
  const { box, routes: rawRoutes } = await bestLayout([graph], (b) => ({
    boxes: ids.map((id): RouteBox => ({ kind: "node", rect: b(id) })),
    headers: [],
    pills: [],
    edges: layers.imports.map((imp) => ({ source: ids.indexOf(imp.from), target: ids.indexOf(imp.to) })),
  }));
  const shiftedBox = (module: string): Rect => {
    const r = box(module);
    return { ...r, x: r.x + LAYER_GUTTER };
  };
  const routesWithGutter = rawRoutes.map((pts) => pts.map((p) => ({ x: p.x + LAYER_GUTTER, y: p.y })));
  const labelLines = layers.imports.map((imp) => sizedWrap(imp.names.join(", "), 170, 12));
  const rawLabelBoxes = placeLabels(
    routesWithGutter,
    labelLines.map(labelSize),
    layers.modules.map((m) => shiftedBox(m.module)),
  );
  const nodeExtent = extent(
    [...ids.map(shiftedBox), ...rawLabelBoxes.filter((r): r is Rect => r !== null)],
    routesWithGutter,
  );
  const bandWidth = Math.max(nodeExtent.x + nodeExtent.width + 24, 780);
  const rawBands: SceneTierBand[] = [];
  for (const tier of TIER_ORDER) {
    const members = layers.modules.filter((m) => m.tier === tier).map((m) => shiftedBox(m.module));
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
      ...ids.map(shiftedBox),
      ...rawLabelBoxes.filter((r): r is Rect => r !== null),
    ],
    routesWithGutter,
  );
  const dx = SCENE_PAD_X - area.x;
  const dy = SCENE_PAD_Y - area.y;

  const tierBands: SceneTierBand[] = rawBands.map((band) => ({
    ...band,
    ...shiftRect({ x: band.x, y: band.y, width: band.width, height: band.height }, dx, dy),
  }));

  const nodes: SceneNode[] = layers.modules.map((m) => {
    const r = shiftRect(shiftedBox(m.module), dx, dy);
    const drill = drills.get(m.module);
    const poStatus = poStatusByModule.get(m.module) ?? "defined";
    const verification = verificationByModule?.get(m.module) ?? badgeFromPoStatus(m.module, poStatus);
    const title = contractNames.get(m.module) ?? m.title;
    const summary = descriptionsByModule?.get(m.module)?.trim() ?? "";
    const isTheory = m.tier === "theory";
    const description =
      summary !== ""
        ? summary
        : m.title !== title && m.title !== m.element
          ? m.title
          : isTheory
            ? text.theoryDescription
            : text.tierContract(text.tiers[m.tier]);
    return {
      id: m.module,
      hitId: hitNodes[m.module] ?? `node-${safeId(m.module)}`,
      elementFqn: isTheory ? null : m.element,
      contractModule: m.module,
      title,
      kind: m.tier,
      kindLabel: text.tiers[m.tier],
      technology: null,
      description,
      tags: isTheory ? ["theory"] : ["contract", m.tier],
      groupName: text.tiers[m.tier],
      iconSvg: null,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      drillViewId: null,
      primaryOpenId: drill?.diagram ?? (isTheory ? `theory:${m.module}` : `contract:${m.module}`),
      childCount: 0,
      verification,
    };
  });

  const edges: SceneEdge[] = routesWithGutter.map((rawPoints, index) => {
    const imp = layers.imports[index]!;
    const pts = shiftPoints(rawPoints, dx, dy);
    const rawLabel = rawLabelBoxes[index] ?? null;
    return {
      index,
      hitId: hitEdges[index] ?? `edge-${safeId(imp.from)}--${safeId(imp.to)}`,
      source: imp.from,
      target: imp.to,
      label: imp.names.join(", "),
      relationIds: [],
      isLowerRefinement: false,
      points: pts,
      pathD: roundedPath(pts, 12),
      labelRect: rawLabel !== null ? shiftRect(rawLabel, dx, dy) : null,
      dashed: false,
    };
  });

  const legend: SceneLegendItem[] = [];
  for (const tier of TIER_ORDER) {
    const tierNodes = nodes.filter((n) => n.kind === tier).map((n) => n.id);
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
    const postureNodes = nodes.filter((n) => n.verification.status === posture).map((n) => n.id);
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
