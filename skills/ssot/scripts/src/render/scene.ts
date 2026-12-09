import type { ElkExtendedEdge, ElkNode } from "elkjs/lib/elk-api";
import type { C4View, Structure } from "../compile/likec4";
import { type Severity, assertNever } from "../diag";
import { loadDiagramTools } from "../install";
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
import { type Point, type Rect, type RouteBox, type RouteRequest, routeCost, routeEdges } from "./route";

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
const C4_STORE_HEIGHT = 148;
const LAYER_CARD_WIDTH = 264;
const LAYER_CARD_HEIGHT = 124;
const LAYER_STORE_HEIGHT = 140;
const LAYER_GUTTER = 136;
const ICON_SIZE = 20;
const SCENE_PAD_X = 32;
const SCENE_PAD_Y = 36;
const FIT_VIEW = { width: 1600, height: 1000 };
const FIT_SCALE = 0.4;

const KIND_META: Readonly<Record<C4NodeKind, { readonly label: string; readonly notation: string; readonly color: string }>> = {
  person: { label: "角色", notation: "Person", color: "#1d5bbf" },
  system: { label: "系统", notation: "Software System", color: "#1d5bbf" },
  external: { label: "外部系统", notation: "External Software System", color: "#5c5c66" },
  container: { label: "容器", notation: "Container", color: "#1e5fa8" },
  store: { label: "数据存储", notation: "Container: Data Store", color: "#15803d" },
  component: { label: "组件", notation: "Component", color: "#0f766e" },
  deploymentNode: { label: "部署节点", notation: "Deployment Node", color: "#52525b" },
};

const TIER_META: Readonly<Record<LayerTier, { readonly label: string; readonly color: string }>> = {
  business: { label: "业务层", color: "#c2410c" },
  architecture: { label: "架构层", color: "#1d5bbf" },
  store: { label: "数据存储", color: "#15803d" },
};

const GROUP_LENS_COLORS = ["#1d5bbf", "#0f766e", "#c2410c", "#6d28d9", "#b45309", "#0369a1"] as const;
const TAG_LENS_COLORS = ["#c2410c", "#1d5bbf", "#15803d", "#6d28d9", "#b45309", "#5c5c66"] as const;

const VERIFICATION_META: Readonly<Record<Exclude<VerificationPosture, "none">, { readonly label: string; readonly color: string }>> = {
  violation: { label: "发现违例", color: "#b91c1c" },
  warning: { label: "存在诊断或待修复", color: "#b45309" },
  verified: { label: "已通过验证", color: "#15803d" },
  pending: { label: "待补全验证", color: "#5c5c66" },
};

const PLACEMENTS = [
  { ports: "center", strategy: "NETWORK_SIMPLEX" },
  { ports: "center", strategy: "BRANDES_KOEPF" },
  { ports: "spread", strategy: "NETWORK_SIMPLEX" },
  { ports: "spread", strategy: "BRANDES_KOEPF" },
] as const satisfies readonly { readonly ports: "center" | "spread"; readonly strategy: "NETWORK_SIMPLEX" | "BRANDES_KOEPF" }[];

type Placement = (typeof PLACEMENTS)[number];
type Hierarchy = "global" | "nested";
type Segment = readonly [Point, Point];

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

const overlaps = (a: Rect, b: Rect, gap = 10): boolean =>
  a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;

const cuts = (r: Rect, [a, b]: Segment): boolean =>
  Math.abs(a.x - b.x) < 0.5
    ? a.x > r.x && a.x < r.x + r.width && Math.max(a.y, b.y) > r.y && Math.min(a.y, b.y) < r.y + r.height
    : a.y > r.y && a.y < r.y + r.height && Math.max(a.x, b.x) > r.x && Math.min(a.x, b.x) < r.x + r.width;

function placeLabels(
  routes: readonly (readonly Point[])[],
  sizes: readonly ({ readonly width: number; readonly height: number } | null)[],
  obstacles: readonly Rect[],
): (Rect | null)[] {
  const segments = routes.map((points) => points.slice(1).map((b, i): Segment => [points[i]!, b]));
  const length = ([a, b]: Segment): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const placedRects: Rect[] = [];
  return routes.map((_, index) => {
    const size = sizes[index];
    if (!size) return null;
    const { width, height } = size;
    const own = [...segments[index]!].sort((p, q) => length(q) - length(p));
    if (own.length === 0) return null;
    const others = segments.flatMap((s, j) => (j === index ? [] : s));
    const area = (p: Rect, q: Rect): number =>
      Math.max(0, Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x)) *
      Math.max(0, Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y));
    const clutter = (r: Rect): number =>
      placedRects.reduce((sum, p) => sum + area(p, r) + (overlaps(p, r, 10) ? 120 : 0), 0) +
      obstacles.reduce((sum, o) => sum + area(o, r) + (overlaps(o, r, 6) ? 40 : 0), 0) +
      others.filter((s) => cuts(r, s)).length * 400;
    const along = (segment: Segment, side: "on" | "beside"): Rect[] => {
      const [a, b] = segment;
      const out: Rect[] = [];
      if (Math.abs(a.x - b.x) < 0.5) {
        const top = Math.min(a.y, b.y) + 6;
        const bottom = Math.max(a.y, b.y) - height - 14;
        const mid = (top + bottom) / 2;
        const xs = side === "on" ? [a.x - width / 2] : [a.x + 6, a.x - width - 6];
        for (let k = 0; k <= 16; k++) {
          for (const y of k === 0 ? [mid] : [mid - k * 8, mid + k * 8]) {
            if (y >= top && y <= bottom) {
              for (const x of xs) out.push({ x, y, width, height });
            }
          }
        }
      } else {
        const left = Math.min(a.x, b.x) + 8;
        const right = Math.max(a.x, b.x) - width - 8;
        const mid = (left + right) / 2;
        const ys = side === "on" ? [a.y - height / 2] : [a.y - height - 4, a.y + 4];
        for (let k = 0; k <= 16; k++) {
          for (const x of k === 0 ? [mid] : [mid - k * 10, mid + k * 10]) {
            if (x >= left && x <= right) {
              for (const y of ys) out.push({ x, y, width, height });
            }
          }
        }
      }
      return out;
    };
    const vertical = own.filter(([a, b]) => Math.abs(a.x - b.x) < 0.5);
    const horizontal = own.filter(([a, b]) => Math.abs(a.x - b.x) >= 0.5);
    const ordered = [...vertical, ...horizontal];
    const candidates = [...ordered.flatMap((s) => along(s, "on")), ...ordered.flatMap((s) => along(s, "beside"))];
    const [a, b] = own[0]!;
    let chosen: Rect = { x: (a.x + b.x) / 2 - width / 2, y: (a.y + b.y) / 2 - height / 2, width, height };
    let least = Infinity;
    for (const r of candidates) {
      const c = clutter(r);
      if (c < least) {
        chosen = r;
        least = c;
      }
      if (c === 0) break;
    }
    placedRects.push(chosen);
    return chosen;
  });
}

function placedGraph(graph: ElkNode, placement: Placement): ElkNode {
  const leaves = new Set<string>();
  const collect = (node: ElkNode): void => {
    if (node.children?.length) node.children.forEach(collect);
    else leaves.add(node.id);
  };
  (graph.children ?? []).forEach(collect);
  const end = (id: string, port: "in" | "out"): string =>
    placement.ports === "center" && leaves.has(id) ? `${id}\u0000${port}` : id;
  const mapEdges = (list: ElkExtendedEdge[] | undefined): ElkExtendedEdge[] | undefined =>
    list?.map((edge) => ({
      ...edge,
      sources: edge.sources.map((id) => end(id, "out")),
      targets: edge.targets.map((id) => end(id, "in")),
    }));
  const visit = (node: ElkNode): ElkNode => {
    if (node.children?.length) {
      return { ...node, children: node.children.map(visit), edges: mapEdges(node.edges) };
    }
    if (placement.ports === "spread") return node;
    const width = node.width ?? 0;
    const height = node.height ?? 0;
    return {
      ...node,
      layoutOptions: { ...node.layoutOptions, "elk.portConstraints": "FIXED_POS" },
      ports: [
        { id: `${node.id}\u0000in`, x: width / 2, y: 0, width: 0, height: 0, layoutOptions: { "elk.port.side": "NORTH" } },
        { id: `${node.id}\u0000out`, x: width / 2, y: height, width: 0, height: 0, layoutOptions: { "elk.port.side": "SOUTH" } },
      ],
    };
  };
  const bk: Record<string, string> =
    placement.strategy === "BRANDES_KOEPF"
      ? {
          "elk.layered.nodePlacement.bk.fixedAlignment": "BALANCED",
          "elk.layered.nodePlacement.bk.edgeStraightening": "IMPROVE_STRAIGHTNESS",
        }
      : {};
  const applyStrategy = (node: ElkNode): ElkNode =>
    node.children?.length
      ? {
          ...node,
          layoutOptions: { ...node.layoutOptions, "elk.layered.nodePlacement.strategy": placement.strategy, ...bk },
          children: node.children.map(applyStrategy),
        }
      : node;
  return applyStrategy({ ...visit(graph), edges: mapEdges(graph.edges) });
}

async function bestLayout(
  graphs: readonly ElkNode[],
  request: (box: (id: string) => Rect) => RouteRequest,
): Promise<{ readonly box: (id: string) => Rect; readonly routes: Point[][] }> {
  const { ELK } = await loadDiagramTools();
  const elk = new ELK();
  const tried = await Promise.all(
    graphs
      .flatMap((graph) => PLACEMENTS.map((placement) => ({ graph, placement })))
      .map(async ({ graph, placement }) => {
        const laid = await elk.layout(placedGraph(graph, placement));
        const at = new Map<string, Rect>();
        const collect = (node: ElkNode, dx: number, dy: number): void => {
          if (node.x === undefined || node.y === undefined || node.width === undefined || node.height === undefined) {
            throw new Error(`ELK 没有布置 ${node.id}`);
          }
          const x = dx + node.x;
          const y = dy + node.y;
          at.set(node.id, {
            x: Math.round(x),
            y: Math.round(y),
            width: Math.round(node.width),
            height: Math.round(node.height),
          });
          for (const child of node.children ?? []) collect(child, x, y);
        };
        for (const child of laid.children ?? []) collect(child, 0, 0);
        const box = (id: string): Rect => {
          const r = at.get(id);
          if (!r) throw new Error(`ELK 没有布置 ${id}`);
          return r;
        };
        const fit = Math.min(FIT_VIEW.width / Math.max(1, laid.width ?? 1), FIT_VIEW.height / Math.max(1, laid.height ?? 1));
        return { box, cost: routeCost(routeEdges(request(box), "quick")) * Math.max(1, FIT_SCALE / fit) };
      }),
  );
  const { box } = tried.reduce((best, next) => (next.cost < best.cost ? next : best));
  return { box, routes: routeEdges(request(box), "full") };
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

function boundaryHeaderRect(node: C4DiagramNode, x: number, y: number, tags: readonly string[]): Rect {
  const kindText = `${KIND_META[node.kind].label}${node.technology ? ` · ${node.technology}` : ""}${tags.map((t) => ` #${t}`).join("")}`;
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

function hierarchiesOf(diagram: C4Diagram): readonly Hierarchy[] {
  return diagram.nodes.some((n) => n.boundary) || diagram.groups.length > 0 ? ["global", "nested"] : ["global"];
}

function buildC4Graph(
  diagram: C4Diagram,
  hierarchy: Hierarchy,
  tagsById: ReadonlyMap<string, readonly string[]>,
): ElkNode {
  const dense = diagram.nodes.length >= 10 || diagram.edges.length > 12;
  const pad = dense ? 36 : 44;
  const spacing = {
    "elk.spacing.nodeNode": dense ? "56" : "72",
    "elk.spacing.componentComponent": dense ? "56" : "72",
    "elk.layered.spacing.nodeNodeBetweenLayers": dense ? "88" : "104",
    "elk.spacing.edgeNode": "26",
    "elk.spacing.edgeEdge": "16",
    "elk.layered.spacing.edgeNodeBetweenLayers": "26",
    "elk.layered.spacing.edgeEdgeBetweenLayers": "14",
  };
  const holdsFrames = (frame: string | null): boolean =>
    diagram.groups.some((g) => g.parent === frame) ||
    diagram.nodes.some((n) => n.boundary && n.parent === frame && n.group === null);
  const own = (frame: string | null): Record<string, string> => {
    switch (hierarchy) {
      case "global":
        return {};
      case "nested":
        return {
          "elk.algorithm": "layered",
          "elk.direction": holdsFrames(frame) ? "RIGHT" : "DOWN",
          "elk.edgeRouting": "ORTHOGONAL",
          "elk.layered.thoroughness": "100",
        };
      default:
        return assertNever(hierarchy);
    }
  };
  const container = new Map<string, string | null>([
    ...diagram.groups.map((group): [string, string | null] => [group.id, group.parent]),
    ...diagram.nodes.map((node): [string, string | null] => [node.id, node.group ?? node.parent]),
  ]);
  const chain = (id: string): (string | null)[] => {
    const out: (string | null)[] = [id];
    let c = container.get(id) ?? null;
    while (c !== null) {
      out.push(c);
      c = container.get(c) ?? null;
    }
    out.push(null);
    return out;
  };
  const lifted = new Map<string | null, Map<string, ElkExtendedEdge>>();
  for (const [index, edge] of diagram.edges.entries()) {
    if (hierarchy === "global") continue;
    const up = chain(edge.source);
    const down = chain(edge.target);
    const common = up.find((c) => c !== edge.source && down.includes(c)) ?? null;
    const source = up[up.indexOf(common) - 1]!;
    const target = down[down.indexOf(common) - 1]!;
    if (source === null || target === null || source === target) continue;
    const edges = lifted.get(common) ?? new Map<string, ElkExtendedEdge>();
    if (!edges.has(`${source}\u0000${target}`)) {
      edges.set(`${source}\u0000${target}`, { id: `edge${index}`, sources: [source], targets: [target] });
    }
    lifted.set(common, edges);
  }
  const edgesIn = (frame: string | null): ElkExtendedEdge[] => [...(lifted.get(frame)?.values() ?? [])];
  const childrenOf = (frame: string | null): ElkNode[] => [
    ...diagram.groups
      .filter((group) => group.parent === frame)
      .map((group): ElkNode => {
        const header = groupHeaderRect(group.name, 0, 0);
        return {
          id: group.id,
          layoutOptions: {
            ...own(group.id),
            ...spacing,
            "elk.nodeSize.constraints": "MINIMUM_SIZE",
            "elk.nodeSize.minimum": `(${Math.ceil(header.width + 24)},0)`,
            "elk.padding": `[top=54,left=${pad},bottom=${pad},right=${pad}]`,
          },
          children: diagram.nodes.filter((node) => node.group === group.id).map(elkNode),
          edges: edgesIn(group.id),
        };
      }),
    ...diagram.nodes.filter((node) => node.parent === frame && node.group === null).map(elkNode),
  ];
  function elkNode(node: C4DiagramNode): ElkNode {
    const partition: Record<string, string> =
      node.parent === null ? { "elk.partitioning.partition": node.kind === "person" ? "0" : "1" } : {};
    if (node.boundary) {
      const tags = tagsById.get(node.id) ?? node.tags;
      const header = boundaryHeaderRect(node, 0, 0, tags);
      const minimum = `(${Math.ceil(header.x + header.width + 20)},0)`;
      const topPad = 60 + frameNoteLines(node).length * 17;
      return {
        id: node.id,
        layoutOptions: {
          ...own(node.id),
          ...spacing,
          ...partition,
          "elk.nodeSize.constraints": "MINIMUM_SIZE",
          "elk.nodeSize.minimum": minimum,
          "elk.padding": `[top=${topPad},left=${pad},bottom=${pad},right=${pad}]`,
        },
        children: childrenOf(node.id),
        edges: edgesIn(node.id),
      };
    }
    const height =
      node.kind === "store"
        ? C4_STORE_HEIGHT
        : node.kind === "person"
          ? C4_PERSON_HEIGHT
          : C4_CARD_HEIGHT;
    return { id: node.id, width: C4_CARD_WIDTH, height, layoutOptions: partition };
  }
  return {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.direction": "DOWN",
      ...own(null),
      "elk.hierarchyHandling": hierarchy === "global" ? "INCLUDE_CHILDREN" : "SEPARATE_CHILDREN",
      "elk.partitioning.activate": "true",
      "elk.layered.thoroughness": "100",
      ...spacing,
      "elk.padding": "[top=12,left=12,bottom=12,right=12]",
    },
    children: childrenOf(null),
    edges:
      hierarchy === "global"
        ? diagram.edges.map((edge, index) => ({ id: `edge${index}`, sources: [edge.source], targets: [edge.target] }))
        : edgesIn(null),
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

function buildC4Legend(nodes: readonly SceneNode[]): SceneLegendItem[] {
  const legend: SceneLegendItem[] = [];
  const kindOrder: readonly C4NodeKind[] = ["person", "system", "external", "container", "store", "component", "deploymentNode"];
  for (const kind of kindOrder) {
    const ids = nodes.filter((n) => n.kind === kind).map((n) => n.id);
    if (ids.length === 0) continue;
    legend.push({
      id: `kind:${kind}`,
      category: "kind",
      label: KIND_META[kind].label,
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
      label: VERIFICATION_META[posture].label,
      color: VERIFICATION_META[posture].color,
      count: ids.length,
      nodeIds: ids,
    });
  }
  return legend;
}

export async function projectC4Scene(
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
      return boundaryHeaderRect(node, r.x, r.y, tagsById.get(node.id) ?? []);
    }),
    ...diagram.groups.map((group) => {
      const r = box(group.id);
      return groupHeaderRect(group.name, r.x, r.y);
    }),
  ];
  const hierarchies = hierarchiesOf(diagram);
  const { box, routes } = await bestLayout(
    hierarchies.map((h) => buildC4Graph(diagram, h, tagsById)),
    (b) => ({
      boxes: ids.map((id, k): RouteBox => ({ kind: k < leaves.length ? "node" : "frame", rect: b(id) })),
      headers: headersAt(b),
      edges: diagram.edges.map((edge) => ({ source: indexOf(edge.source), target: indexOf(edge.target) })),
    }),
  );
  const iconUrls = diagram.nodes.map((n) => ({
    id: n.id,
    url: nodeIcon(n, KIND_META[n.kind].notation).url,
  }));
  const loadedIcons = await loadIcons(iconUrls.map((item) => item.url), ICON_SIZE);
  const iconById = new Map(iconUrls.map((item) => [item.id, loadedIcons.get(item.url) ?? null]));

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
    const rawHeader = boundaryHeaderRect(node, box(node.id).x, box(node.id).y, tags);
    const drill = drills.get(node.id);
    const isViewRoot = view?.type === "element" && node.element !== null && view.viewOf === node.element;
    return {
      id: node.id,
      hitId: hitNodes[node.id] ?? `node-${safeId(node.id)}`,
      elementFqn: node.element,
      title: node.title,
      kind: node.kind,
      kindLabel: KIND_META[node.kind].label,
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
      kindLabel: KIND_META[node.kind].label,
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
      dashed: true,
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
    legend: buildC4Legend(nodes),
  };
}

export async function projectLayersScene(
  layers: LayersDiagram,
  contractNames: ReadonlyMap<string, string>,
  drills: ReadonlyMap<string, Drill>,
  hitNodes: Readonly<Record<string, string>>,
  hitEdges: readonly string[],
  poStatusByModule: ReadonlyMap<string, PoSummaryStatus>,
  verificationByModule?: ReadonlyMap<string, VerificationBadge>,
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
  const graph: ElkNode = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "DOWN",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.partitioning.activate": "true",
      "elk.layered.thoroughness": "100",
      "elk.spacing.nodeNode": "48",
      "elk.layered.spacing.nodeNodeBetweenLayers": "104",
      "elk.spacing.edgeNode": "24",
      "elk.spacing.edgeEdge": "14",
      "elk.padding": "[top=24,left=20,bottom=24,right=20]",
    },
    children: layers.modules.map((m) => ({
      id: m.module,
      width: LAYER_CARD_WIDTH,
      height: m.tier === "store" ? LAYER_STORE_HEIGHT : LAYER_CARD_HEIGHT,
      layoutOptions: { "elk.partitioning.partition": String(TIER_ORDER.indexOf(m.tier)) },
    })),
    edges: layers.imports.map((imp, index) => ({
      id: `import${index}`,
      sources: [imp.from],
      targets: [imp.to],
    })),
  };
  const ids = layers.modules.map((m) => m.module);
  const { box, routes: rawRoutes } = await bestLayout([graph], (b) => ({
    boxes: ids.map((id): RouteBox => ({ kind: "node", rect: b(id) })),
    headers: [],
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
      label: TIER_META[tier].label,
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
    return {
      id: m.module,
      hitId: hitNodes[m.module] ?? `node-${safeId(m.module)}`,
      elementFqn: m.element,
      contractModule: m.module,
      title: contractNames.get(m.module) ?? m.title,
      kind: m.tier,
      kindLabel: TIER_META[m.tier].label,
      technology: m.module,
      description: m.element,
      tags: ["contract", m.tier],
      groupName: TIER_META[m.tier].label,
      iconSvg: null,
      x: r.x,
      y: r.y,
      width: r.width,
      height: r.height,
      drillViewId: null,
      primaryOpenId: drill?.diagram ?? `contract:${m.module}`,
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
      label: TIER_META[tier].label,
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
      label: VERIFICATION_META[posture].label,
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
