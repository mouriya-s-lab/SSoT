import type { ElkExtendedEdge, ElkNode } from "elkjs/lib/elk-api";
import { assertNever } from "../diag";
import { layoutElk } from "../install";
import type { C4Diagram, C4DiagramGroup, C4DiagramNode } from "./c4";
import { type LayersDiagram, type LayerModule, TIER_ORDER } from "./layers";
import { type Point, type Rect, type RouteRequest, routeCost, routeEdges } from "./route";

const PLACEMENTS = [
  { ports: "center", strategy: "NETWORK_SIMPLEX" },
  { ports: "center", strategy: "BRANDES_KOEPF" },
  { ports: "spread", strategy: "NETWORK_SIMPLEX" },
  { ports: "spread", strategy: "BRANDES_KOEPF" },
] as const satisfies readonly { readonly ports: "center" | "spread"; readonly strategy: "NETWORK_SIMPLEX" | "BRANDES_KOEPF" }[];
type Placement = (typeof PLACEMENTS)[number];

function placed(graph: ElkNode, placement: Placement): ElkNode {
  const leaves = new Set<string>();
  const collect = (node: ElkNode): void => { if (node.children?.length) node.children.forEach(collect); else leaves.add(node.id); };
  (graph.children ?? []).forEach(collect);
  const end = (id: string, port: "in" | "out"): string => placement.ports === "center" && leaves.has(id) ? `${id}\u0000${port}` : id;
  const edges = (list: ElkExtendedEdge[] | undefined): ElkExtendedEdge[] | undefined =>
    list?.map((edge) => ({ ...edge, sources: edge.sources.map((id) => end(id, "out")), targets: edge.targets.map((id) => end(id, "in")) }));
  const visit = (node: ElkNode): ElkNode => {
    if (node.children?.length) return { ...node, children: node.children.map(visit), edges: edges(node.edges) };
    if (placement.ports === "spread") return node;
    const width = node.width ?? 0, height = node.height ?? 0;
    return {
      ...node,
      layoutOptions: { ...node.layoutOptions, "elk.portConstraints": "FIXED_POS" },
      ports: [
        { id: `${node.id}\u0000in`, x: width / 2, y: 0, width: 0, height: 0, layoutOptions: { "elk.port.side": "NORTH" } },
        { id: `${node.id}\u0000out`, x: width / 2, y: height, width: 0, height: 0, layoutOptions: { "elk.port.side": "SOUTH" } },
      ],
    };
  };
  const bk: Record<string, string> = placement.strategy === "BRANDES_KOEPF" ? { "elk.layered.nodePlacement.bk.fixedAlignment": "BALANCED", "elk.layered.nodePlacement.bk.edgeStraightening": "IMPROVE_STRAIGHTNESS" } : {};
  const strategy = (node: ElkNode): ElkNode => node.children?.length
    ? { ...node, layoutOptions: { ...node.layoutOptions, "elk.layered.nodePlacement.strategy": placement.strategy, ...bk }, children: node.children.map(strategy) }
    : node;
  return strategy({ ...visit(graph), edges: edges(graph.edges) });
}

const overlaps = (a: Rect, b: Rect, gap = 10): boolean => a.x < b.x + b.width + gap && b.x < a.x + a.width + gap && a.y < b.y + b.height + gap && b.y < a.y + a.height + gap;
const LABEL_GAP = 4;

type Segment = readonly [Point, Point];
const cuts = (r: Rect, [a, b]: Segment): boolean =>
  Math.abs(a.x - b.x) < 0.5
    ? a.x > r.x && a.x < r.x + r.width && Math.max(a.y, b.y) > r.y && Math.min(a.y, b.y) < r.y + r.height
    : a.y > r.y && a.y < r.y + r.height && Math.max(a.x, b.x) > r.x && Math.min(a.x, b.x) < r.x + r.width;

export function placeLabels(routes: readonly (readonly Point[])[], sizes: readonly ({ readonly width: number; readonly height: number } | null)[], obstacles: readonly Rect[]): (Rect | null)[] {
  const segments = routes.map((points) => points.slice(1).map((b, i): Segment => [points[i]!, b]));
  const length = ([a, b]: Segment): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const placed: Rect[] = [];
  return routes.map((_, index) => {
    const size = sizes[index];
    if (!size) return null;
    const { width, height } = size, own = [...segments[index]!].sort((p, q) => length(q) - length(p));
    const others = segments.flatMap((s, j) => j === index ? [] : s);
    const area = (p: Rect, q: Rect): number => Math.max(0, Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x)) * Math.max(0, Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y));
    const clutter = (r: Rect): number => placed.reduce((sum, p) => sum + area(p, r) + (overlaps(p, r, 10) ? 120 : 0), 0)
      + obstacles.reduce((sum, o) => sum + area(o, r) + (overlaps(o, r, 6) ? 40 : 0), 0) + others.filter((s) => cuts(r, s)).length * 400;
    const blocked = (r: Rect): boolean => placed.some((p) => overlaps(p, r, LABEL_GAP)) || obstacles.some((o) => overlaps(o, r, LABEL_GAP));
    const along = (segment: Segment, side: "on" | "beside"): Rect[] => {
      const [a, b] = segment, out: Rect[] = [];
      if (Math.abs(a.x - b.x) < 0.5) {
        const top = Math.min(a.y, b.y) + 6, bottom = Math.max(a.y, b.y) - height - 14, mid = (top + bottom) / 2;
        const xs = side === "on" ? [a.x - width / 2] : [a.x + 6, a.x - width - 6];
        for (let k = 0; k <= Math.max(16, (bottom - top) / 16); k++) for (const y of k === 0 ? [mid] : [mid - k * 8, mid + k * 8]) if (y >= top && y <= bottom) for (const x of xs) out.push({ x, y, width, height });
      } else {
        const left = Math.min(a.x, b.x) + 8, right = Math.max(a.x, b.x) - width - 8, mid = (left + right) / 2;
        const ys = side === "on" ? [a.y - height / 2] : [a.y - height - 4, a.y + 4];
        for (let k = 0; k <= Math.max(16, (right - left) / 20); k++) for (const x of k === 0 ? [mid] : [mid - k * 10, mid + k * 10]) if (x >= left && x <= right) for (const y of ys) out.push({ x, y, width, height });
      }
      return out;
    };
    const vertical = own.filter(([a, b]) => Math.abs(a.x - b.x) < 0.5), horizontal = own.filter(([a, b]) => Math.abs(a.x - b.x) >= 0.5);
    const ordered = [...vertical, ...horizontal];
    const candidates = [...ordered.flatMap((s) => along(s, "on")), ...ordered.flatMap((s) => along(s, "beside"))];
    let chosen: Rect | null = null, least = Infinity;
    for (const r of candidates) {
      if (blocked(r)) continue;
      const c = clutter(r);
      if (c < least) { chosen = r; least = c; }
      if (c === 0) break;
    }
    const anchors = own.flatMap(([a, b]) => {
      const n = Math.max(1, Math.ceil(length([a, b]) / 40));
      return Array.from({ length: n + 1 }, (_, k): Point => ({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n }));
    });
    for (let radius = 8; chosen === null; radius += 8) {
      for (const p of anchors) {
        for (let t = -radius; t < radius; t += 8) {
          for (const [dx, dy] of [[t, -radius], [radius, t], [-t, radius], [-radius, -t]] as const) {
            const r = { x: p.x + dx - width / 2, y: p.y + dy - height / 2, width, height };
            if (blocked(r)) continue;
            const c = clutter(r);
            if (c < least) { chosen = r; least = c; }
          }
        }
      }
    }
    placed.push(chosen);
    return chosen;
  });
}

const FIT_VIEW = { width: 1600, height: 1000 }, FIT_SCALE = 0.4;
export async function bestLayout(graphs: readonly ElkNode[], request: (box: (id: string) => Rect) => RouteRequest): Promise<{ readonly box: (id: string) => Rect; readonly routes: Point[][] }> {
  const tried = await Promise.all(graphs.flatMap((graph) => PLACEMENTS.map((placement) => ({ graph, placement }))).map(async ({ graph, placement }) => {
    const laid = await layoutElk(placed(graph, placement));
    const at = new Map<string, Rect>();
    const collect = (node: ElkNode, dx: number, dy: number): void => {
      if (node.x === undefined || node.y === undefined || node.width === undefined || node.height === undefined) throw new Error(`ELK 没有布置 ${node.id}`);
      const x = dx + node.x, y = dy + node.y;
      at.set(node.id, { x: Math.round(x), y: Math.round(y), width: Math.round(node.width), height: Math.round(node.height) });
      for (const child of node.children ?? []) collect(child, x, y);
    };
    for (const child of laid.children ?? []) collect(child, 0, 0);
    const box = (id: string): Rect => {
      const r = at.get(id);
      if (!r) throw new Error(`ELK 没有布置 ${id}`);
      return r;
    };
    const fit = Math.min(FIT_VIEW.width / (laid.width ?? 1), FIT_VIEW.height / (laid.height ?? 1));
    return { box, cost: routeCost(routeEdges(request(box), "quick")) * Math.max(1, FIT_SCALE / fit) };
  }));
  const { box } = tried.reduce((best, next) => next.cost < best.cost ? next : best);
  return { box, routes: routeEdges(request(box), "full") };
}

export type Hierarchy = "global" | "nested";
export const hierarchiesOf = (diagram: C4Diagram): readonly Hierarchy[] => diagram.nodes.some((n) => n.boundary) || diagram.groups.length > 0 ? ["global", "nested"] : ["global"];

export interface C4Geometry {
  readonly leaf: (node: C4DiagramNode) => { readonly width: number; readonly height: number };
  readonly boundaryMinWidth: (node: C4DiagramNode) => number;
  readonly boundaryTopPad: (node: C4DiagramNode) => number;
  readonly groupMinWidth: (group: C4DiagramGroup) => number;
  readonly groupTopPad: number;
}

export function c4Graph(diagram: C4Diagram, hierarchy: Hierarchy, geometry: C4Geometry): ElkNode {
  const dense = diagram.nodes.length >= 10;
  const pad = dense ? 32 : 40;
  const spacing = {
    "elk.spacing.nodeNode": dense ? "56" : "72", "elk.spacing.componentComponent": dense ? "56" : "72", "elk.layered.spacing.nodeNodeBetweenLayers": dense ? "88" : "104", "elk.spacing.edgeNode": "26",
    "elk.spacing.edgeEdge": "16", "elk.layered.spacing.edgeNodeBetweenLayers": "26", "elk.layered.spacing.edgeEdgeBetweenLayers": "14",
  };
  const holdsFrames = (frame: string | null): boolean => diagram.groups.some((g) => g.parent === frame) || diagram.nodes.some((n) => n.boundary && n.parent === frame && n.group === null);
  const own = (frame: string | null): Record<string, string> => {
    switch (hierarchy) {
      case "global": return {};
      case "nested": return { "elk.algorithm": "layered", "elk.direction": holdsFrames(frame) ? "RIGHT" : "DOWN", "elk.edgeRouting": "ORTHOGONAL", "elk.layered.thoroughness": "100" };
      default: return assertNever(hierarchy);
    }
  };
  const container = new Map<string, string | null>([
    ...diagram.groups.map((group): [string, string | null] => [group.id, group.parent]),
    ...diagram.nodes.map((node): [string, string | null] => [node.id, node.group ?? node.parent]),
  ]);
  const chain = (id: string): (string | null)[] => {
    const out: (string | null)[] = [id];
    let c = container.get(id) ?? null;
    while (c !== null) { out.push(c); c = container.get(c) ?? null; }
    out.push(null);
    return out;
  };
  const lifted = new Map<string | null, Map<string, ElkExtendedEdge>>();
  for (const [index, edge] of diagram.edges.entries()) {
    if (hierarchy === "global") continue;
    const up = chain(edge.source), down = chain(edge.target);
    const common = up.find((c) => c !== edge.source && down.includes(c)) ?? null;
    const source = up[up.indexOf(common) - 1]!, target = down[down.indexOf(common) - 1]!;
    if (source === null || target === null || source === target) continue;
    const edges = lifted.get(common) ?? new Map<string, ElkExtendedEdge>();
    if (!edges.has(`${source}\u0000${target}`)) edges.set(`${source}\u0000${target}`, { id: `edge${index}`, sources: [source], targets: [target] });
    lifted.set(common, edges);
  }
  const edgesIn = (frame: string | null): ElkExtendedEdge[] => [...(lifted.get(frame)?.values() ?? [])];
  const childrenOf = (frame: string | null): ElkNode[] => [
    ...diagram.groups.filter((group) => group.parent === frame).map((group): ElkNode => ({
      id: group.id,
      layoutOptions: { ...own(group.id), ...spacing, "elk.nodeSize.constraints": "MINIMUM_SIZE", "elk.nodeSize.minimum": `(${Math.ceil(geometry.groupMinWidth(group))},0)`, "elk.padding": `[top=${geometry.groupTopPad},left=${pad},bottom=${pad},right=${pad}]` },
      children: diagram.nodes.filter((node) => node.group === group.id).map(elkNode),
      edges: edgesIn(group.id),
    })),
    ...diagram.nodes.filter((node) => node.parent === frame && node.group === null).map(elkNode),
  ];
  function elkNode(node: C4DiagramNode): ElkNode {
    const partition: Record<string, string> = node.parent === null ? { "elk.partitioning.partition": node.kind === "person" ? "0" : "1" } : {};
    if (node.boundary) {
      return { id: node.id, layoutOptions: { ...own(node.id), ...spacing, ...partition, "elk.nodeSize.constraints": "MINIMUM_SIZE", "elk.nodeSize.minimum": `(${Math.ceil(geometry.boundaryMinWidth(node))},0)`, "elk.padding": `[top=${geometry.boundaryTopPad(node)},left=${pad},bottom=${pad},right=${pad}]` }, children: childrenOf(node.id), edges: edgesIn(node.id) };
    }
    return { id: node.id, ...geometry.leaf(node), layoutOptions: partition };
  }
  return {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered", "elk.edgeRouting": "ORTHOGONAL", "elk.direction": "DOWN", ...own(null),
      "elk.hierarchyHandling": hierarchy === "global" ? "INCLUDE_CHILDREN" : "SEPARATE_CHILDREN",
      "elk.partitioning.activate": "true", "elk.layered.thoroughness": "100", ...spacing,
      "elk.padding": "[top=10,left=10,bottom=10,right=10]",
    },
    children: childrenOf(null),
    edges: hierarchy === "global" ? diagram.edges.map((edge, index) => ({ id: `edge${index}`, sources: [edge.source], targets: [edge.target] })) : edgesIn(null),
  };
}

export function layersGraph(diagram: LayersDiagram, size: (module: LayerModule) => { readonly width: number; readonly height: number }): ElkNode {
  return {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered", "elk.direction": "DOWN", "elk.edgeRouting": "ORTHOGONAL", "elk.partitioning.activate": "true", "elk.separateConnectedComponents": "false", "elk.layered.thoroughness": "100",
      "elk.spacing.nodeNode": "48", "elk.layered.spacing.nodeNodeBetweenLayers": "104", "elk.spacing.edgeNode": "24", "elk.spacing.edgeEdge": "14",
      "elk.padding": "[top=26,left=20,bottom=26,right=20]",
    },
    children: diagram.modules.map((m) => ({ id: m.module, ...size(m), layoutOptions: { "elk.partitioning.partition": String(TIER_ORDER.indexOf(m.tier)) } })),
    edges: diagram.imports.map((i, index) => ({ id: `import${index}`, sources: [i.from], targets: [i.to] })),
  };
}
