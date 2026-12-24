import type { ElkExtendedEdge, ElkNode } from "elkjs/lib/elk-api";
import { assertNever } from "../diag";
import { layoutElk } from "../install";
import type { C4Diagram, C4DiagramGroup, C4DiagramNode } from "./c4";
import { type LayersDiagram, type LayerModule, TIER_ORDER } from "./layers";
import { remembered } from "./remembered";
import { type Face, LABEL_CLEAR, type Order, PORT_PITCH, type Point, type Rect, type RouteRequest, STUB, type Router, type Seat, openRouter, portRoom, routeCost, routeEdges } from "./route";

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
const BESIDE = 6;

type Size = { readonly width: number; readonly height: number };
export type Grown = ReadonlyMap<string, Size>;
type Segment = readonly [Point, Point];
type Spot = { readonly kind: "none" } | { readonly kind: "placed"; readonly rect: Rect } | { readonly kind: "crowded" };

const separation = (r: Rect, [a, b]: Segment): number =>
  Math.hypot(Math.max(0, r.x - Math.max(a.x, b.x), Math.min(a.x, b.x) - r.x - r.width), Math.max(0, r.y - Math.max(a.y, b.y), Math.min(a.y, b.y) - r.y - r.height));
const segmentsOf = (points: readonly Point[]): Segment[] => points.slice(1).map((b, i): Segment => [points[i]!, b]);
const bordersOf = (r: Rect): Segment[] => {
  const tl = { x: r.x, y: r.y }, tr = { x: r.x + r.width, y: r.y }, br = { x: r.x + r.width, y: r.y + r.height }, bl = { x: r.x, y: r.y + r.height };
  return [[tl, tr], [tr, br], [br, bl], [bl, tl]];
};
const onBorder = (r: Rect, borders: readonly Segment[]): boolean => borders.some((s) => separation(r, s) < LABEL_GAP);
const area = (p: Rect, q: Rect): number => Math.max(0, Math.min(p.x + p.width, q.x + q.width) - Math.max(p.x, q.x)) * Math.max(0, Math.min(p.y + p.height, q.y + q.height) - Math.max(p.y, q.y));
const clutterOf = (r: Rect, labels: readonly Rect[], obstacles: readonly Rect[]): number =>
  labels.reduce((sum, p) => sum + area(p, r) + (overlaps(p, r, 10) ? 120 : 0), 0) + obstacles.reduce((sum, o) => sum + area(o, r) + (overlaps(o, r, 6) ? 40 : 0), 0);

type Hug = { readonly rect: Rect; readonly along: Segment };
type Reach = "roomy" | "tight";

function hugging(route: readonly Point[], { width, height }: Size, reach: Reach): Hug[] {
  const length = ([a, b]: Segment): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const own = segmentsOf(route).sort((p, q) => length(q) - length(p));
  const tight = (segment: Segment): Hug[] => {
    const [a, b] = segment, upright = Math.abs(a.x - b.x) < 0.5;
    const lo = upright ? Math.min(a.y, b.y) : Math.min(a.x, b.x), hi = (upright ? Math.max(a.y, b.y) - height : Math.max(a.x, b.x) - width);
    const spots = Array.from({ length: Math.max(0, Math.floor((hi - lo) / 4)) + 1 }, (_, k) => lo + k * 4).filter((v) => v <= hi);
    return spots.flatMap((v) => (upright ? [a.x + BESIDE, a.x - width - BESIDE] : [a.y - height - 4, a.y + 4])
      .map((across): Hug => ({ rect: upright ? { x: across, y: v, width, height } : { x: v, y: across, width, height }, along: segment })));
  };
  const along = (segment: Segment, side: "on" | "beside"): Hug[] => {
    const [a, b] = segment, out: Hug[] = [];
    if (Math.abs(a.x - b.x) < 0.5) {
      const top = Math.min(a.y, b.y) + 6, bottom = Math.max(a.y, b.y) - height - 14, mid = (top + bottom) / 2;
      const xs = side === "on" ? [a.x - width / 2] : [a.x + BESIDE, a.x - width - BESIDE];
      for (let k = 0; k <= Math.max(16, (bottom - top) / 16); k++) for (const y of k === 0 ? [mid] : [mid - k * 8, mid + k * 8]) if (y >= top && y <= bottom) for (const x of xs) out.push({ rect: { x, y, width, height }, along: segment });
    } else {
      const left = Math.min(a.x, b.x) + 8, right = Math.max(a.x, b.x) - width - 8, mid = (left + right) / 2;
      const ys = side === "on" ? [a.y - height / 2] : [a.y - height - 4, a.y + 4];
      for (let k = 0; k <= Math.max(16, (right - left) / 20); k++) for (const x of k === 0 ? [mid] : [mid - k * 10, mid + k * 10]) if (x >= left && x <= right) for (const y of ys) out.push({ rect: { x, y, width, height }, along: segment });
    }
    return out;
  };
  const ordered = [...own.filter(([a, b]) => Math.abs(a.x - b.x) < 0.5), ...own.filter(([a, b]) => Math.abs(a.x - b.x) >= 0.5)];
  const whole = ({ rect, along }: Hug): Hug => ({ rect: { ...rect, x: Math.round(rect.x), y: Math.round(rect.y) }, along });
  switch (reach) {
    case "roomy": return [...ordered.flatMap((s) => along(s, "on")), ...ordered.flatMap((s) => along(s, "beside"))].map(whole);
    case "tight": return own.flatMap(tight).map(whole);
    default: return assertNever(reach);
  }
}

function placeLabels(routes: readonly (readonly Point[])[], sizes: readonly (Size | null)[], obstacles: readonly Rect[], borders: readonly Segment[], seats: readonly Seat[]): Spot[] {
  const segments = routes.map(segmentsOf);
  const placed: Rect[] = seats.map((seat) => seat.rect);
  return routes.map((_, index): Spot => {
    const size = sizes[index];
    if (!size) return { kind: "none" };
    const seat = seats.find((s) => s.edge === index);
    if (seat) return { kind: "placed", rect: seat.rect };
    const others = segments.flatMap((s, j) => j === index ? [] : s);
    let chosen: Rect | null = null, least = Infinity;
    for (const { rect: r } of hugging(routes[index]!, size, "roomy")) {
      if (placed.some((p) => overlaps(p, r, LABEL_GAP)) || obstacles.some((o) => overlaps(o, r, LABEL_GAP)) || onBorder(r, borders) || others.some((s) => separation(r, s) < LABEL_CLEAR)) continue;
      const c = clutterOf(r, placed, obstacles);
      if (c < least) { chosen = r; least = c; }
      if (c === 0) break;
    }
    if (chosen === null) return { kind: "crowded" };
    placed.push(chosen);
    return { kind: "placed", rect: chosen };
  });
}

function spineOf(route: readonly Point[], { rect, along: [a, b] }: Hug): readonly [Point, Point] | null {
  const upright = Math.abs(a.x - b.x) < 0.5, axis = (p: Point): number => upright ? p.y : p.x;
  const [near, far] = upright ? [rect.y, rect.y + rect.height] : [rect.x, rect.x + rect.width];
  const start = axis(a), end = axis(b), lo = Math.min(start, end), hi = Math.max(start, end);
  const trim = (p: Point, q: Point, [l, h]: readonly [number, number]): readonly [number, number] =>
    p.x === q.x && p.y === q.y ? (axis(p) === lo ? [Math.max(l, lo + STUB), h] : [l, Math.min(h, hi - STUB)]) : [l, h];
  const [from, to] = trim(route.at(-1)!, b, trim(route[0]!, a, [Math.max(lo, near - LABEL_CLEAR), Math.min(hi, far + LABEL_CLEAR)]));
  if (to - from < 24 || from >= far || to <= near) return null;
  const at = (v: number): Point => upright ? { x: a.x, y: v } : { x: v, y: a.y };
  return start < end ? [at(from), at(to)] : [at(to), at(from)];
}

interface Ground {
  readonly obstacles: readonly Rect[];
  readonly borders: readonly Segment[];
  readonly exits: readonly Rect[];
}

function seatFor(index: number, size: Size, routes: readonly (readonly Point[])[], { obstacles, borders, exits }: Ground, seats: readonly Seat[]): Seat | null {
  const movable = routes.flatMap((pts, j) => j === index ? [] : segmentsOf(pts));
  const seated = seats.map((s) => s.rect);
  let chosen: Seat | null = null, least = Infinity;
  for (const hug of [...hugging(routes[index]!, size, "roomy"), ...hugging(routes[index]!, size, "tight")]) {
    const r = hug.rect;
    if (obstacles.some((o) => overlaps(o, r, LABEL_GAP)) || exits.some((e) => overlaps(e, r, LABEL_CLEAR)) || onBorder(r, borders) || seated.some((s) => overlaps(s, r, LABEL_GAP)) || seats.some((s) => separation(r, s.spine) < LABEL_CLEAR)) continue;
    const spine = spineOf(routes[index]!, hug);
    if (spine === null || seats.some((s) => separation(s.rect, spine) < LABEL_CLEAR)) continue;
    const c = movable.filter((s) => separation(r, s) < LABEL_CLEAR).length * NEAR_LINE + clutterOf(r, seated, obstacles);
    if (c < least) { chosen = { edge: index, rect: r, spine }; least = c; }
  }
  return chosen;
}

const NEAR_LINE = 1_000_000;

type Crowding = { readonly kind: "crowded"; readonly node: string; readonly face: Face; readonly ends: number; readonly length: number };
type Seating =
  | { readonly kind: "seated"; readonly routes: Point[][]; readonly labels: (Rect | null)[] }
  | { readonly kind: "cramped"; readonly edge: number }
  | Crowding;
interface Labelled { readonly seating: Seating; readonly order: Order | null }

const labelled = (request: RouteRequest, sizes: readonly (Size | null)[], orders: readonly Order[]): Labelled => remembered("labels", [request, sizes, orders], () => {
  const router = openRouter(request, orders);
  return { seating: seatLabels(request, router, sizes), order: router.order() };
});

function seatLabels(request: RouteRequest, router: Router, sizes: readonly (Size | null)[]): Seating {
  const obstacles = [...request.boxes.flatMap((b) => b.kind === "node" ? [b.rect] : []), ...request.headers, ...request.pills];
  const borders = request.boxes.flatMap((b) => b.kind === "frame" ? bordersOf(b.rect) : []);
  let seats: readonly Seat[] = [], exits: readonly Rect[] = [], drawnFor = seats;
  const first = router.route();
  switch (first.kind) {
    case "routed": break;
    case "crowded": return first;
    case "obstructed": return first.crowding;
    case "unroutable": throw new Error(first.reason);
    default: return assertNever(first);
  }
  let routes = first.routes;
  for (;;) {
    const labels: (Rect | null)[] = [], crowded: number[] = [];
    for (const [index, spot] of placeLabels(routes, sizes, obstacles, borders, seats).entries()) {
      switch (spot.kind) {
        case "none": labels.push(null); break;
        case "placed": labels.push(spot.rect); break;
        case "crowded": labels.push(null); crowded.push(index); break;
        default: assertNever(spot);
      }
    }
    if (crowded.length === 0 && drawnFor === seats) return { kind: "seated", routes, labels };
    const before = seats.length;
    for (const index of crowded) {
      const seat = seatFor(index, sizes[index]!, routes, { obstacles, borders, exits }, seats);
      if (seat !== null) seats = [...seats, seat];
      else if (seats.length === before) return { kind: "cramped", edge: index };
    }
    const around = router.around(seats);
    switch (around.kind) {
      case "routed": routes = around.routes; drawnFor = seats; break;
      case "crowded": return around;
      case "obstructed": {
        const clear = seats.filter((s) => !overlaps(around.exit, s.rect, LABEL_CLEAR));
        if (clear.length === seats.length) return around.crowding;
        seats = clear;
        exits = [...exits, around.exit];
        break;
      }
      case "unroutable": return { kind: "cramped", edge: crowded[0] ?? seats[0]!.edge };
      default: return assertNever(around);
    }
  }
}

const FIT_VIEW = { width: 1600, height: 1000 }, FIT_SCALE = 0.4;
const ROOM_STEPS = 4, GROW_STEPS = 8;
const GROWABLE = Number.MAX_VALUE, UNROUTABLE = Infinity;
const FACE_NAMES: { readonly [F in Face]: string } = { top: "上", right: "右", bottom: "下", left: "左" };

export async function bestLayout(graphs: (room: number, grown: Grown) => readonly ElkNode[], request: (box: (id: string) => Rect, grown: Grown) => RouteRequest, sizes: readonly (Size | null)[]): Promise<{ readonly box: (id: string) => Rect; readonly routes: Point[][]; readonly labels: (Rect | null)[]; readonly grown: Grown }> {
  const step = Math.max(0, ...sizes.map((size) => size?.height ?? 0)) + LABEL_CLEAR;
  const grown = new Map<string, Size>(), grows = new Map<string, number>();
  const asked = (box: (id: string) => Rect): RouteRequest => request(box, grown);
  let chosen: Choice | null = null, orders: readonly Order[] = ["short", "long"];
  for (let attempt = 0; ; ) {
    const reused: boolean = chosen !== null;
    const picked: Boxed = await boxed(graphs(attempt * step, grown), asked, chosen);
    const box = picked.box;
    chosen = picked.choice;
    const { seating: result, order } = labelled(asked(box), sizes, orders);
    if (order !== null) orders = [order];
    switch (result.kind) {
      case "seated": return { box, routes: result.routes, labels: result.labels, grown };
      case "cramped":
        if (attempt === ROOM_STEPS) {
          if (!reused) throw new Error(`连线 ${result.edge} 的标签在自身连线旁找不到位置，层间距已加宽 ${attempt * step}`);
          chosen = null;
          orders = ["short", "long"];
          break;
        }
        attempt++;
        break;
      case "crowded": {
        const wide = result.face === "top" || result.face === "bottom", was = grown.get(result.node) ?? { width: 0, height: 0 };
        const length = Math.max(result.length + PORT_PITCH, portRoom(result.ends), wide ? was.width : was.height);
        const count = (grows.get(result.node) ?? 0) + 1;
        if (count > GROW_STEPS) throw new Error(`节点 ${result.node} 的${FACE_NAMES[result.face]}边放不下 ${result.ends} 个彼此分开的线头，已加长到 ${result.length}`);
        grows.set(result.node, count);
        grown.set(result.node, wide ? { width: length, height: was.height } : { width: was.width, height: length });
        break;
      }
      default: return assertNever(result);
    }
  }
}

interface Choice {
  readonly graph: number;
  readonly placement: Placement;
}

interface Boxed {
  readonly box: (id: string) => Rect;
  readonly choice: Choice;
}

async function boxed(graphs: readonly ElkNode[], request: (box: (id: string) => Rect) => RouteRequest, chosen: Choice | null): Promise<Boxed> {
  const choices = chosen !== null ? [chosen] : graphs.flatMap((_, graph) => PLACEMENTS.map((placement): Choice => ({ graph, placement })));
  const tried = await Promise.all(choices.map(async (choice): Promise<Boxed & { readonly cost: number }> => {
    const laid = await layoutElk(placed(graphs[choice.graph]!, choice.placement));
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
    if (chosen !== null) return { box, choice, cost: 0 };
    const fit = Math.min(FIT_VIEW.width / (laid.width ?? 1), FIT_VIEW.height / (laid.height ?? 1));
    const quick = routeEdges(request(box), "quick");
    switch (quick.kind) {
      case "routed": return { box, choice, cost: routeCost(quick.routes) * Math.max(1, FIT_SCALE / fit) };
      case "crowded":
      case "obstructed": return { box, choice, cost: GROWABLE };
      case "unroutable": return { box, choice, cost: UNROUTABLE };
      default: return assertNever(quick);
    }
  }));
  return tried.reduce((best, next) => next.cost < best.cost ? next : best);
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

const minimumOf = (grown: Grown, id: string, width: number): string => `(${Math.ceil(Math.max(width, grown.get(id)?.width ?? 0))},${Math.ceil(grown.get(id)?.height ?? 0)})`;

export function c4Graph(diagram: C4Diagram, hierarchy: Hierarchy, geometry: C4Geometry, room: number, grown: Grown): ElkNode {
  const dense = diagram.nodes.length >= 10;
  const pad = dense ? 32 : 40;
  const spacing = {
    "elk.spacing.nodeNode": String((dense ? 56 : 72) + room), "elk.spacing.componentComponent": dense ? "56" : "72", "elk.layered.spacing.nodeNodeBetweenLayers": String((dense ? 88 : 104) + room), "elk.spacing.edgeNode": "26",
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
      layoutOptions: { ...own(group.id), ...spacing, "elk.nodeSize.constraints": "MINIMUM_SIZE", "elk.nodeSize.minimum": minimumOf(grown, group.id, geometry.groupMinWidth(group)), "elk.padding": `[top=${geometry.groupTopPad},left=${pad},bottom=${pad},right=${pad}]` },
      children: diagram.nodes.filter((node) => node.group === group.id).map(elkNode),
      edges: edgesIn(group.id),
    })),
    ...diagram.nodes.filter((node) => node.parent === frame && node.group === null).map(elkNode),
  ];
  function elkNode(node: C4DiagramNode): ElkNode {
    const partition: Record<string, string> = node.parent === null ? { "elk.partitioning.partition": node.kind === "person" ? "0" : "1" } : {};
    if (node.boundary) {
      return { id: node.id, layoutOptions: { ...own(node.id), ...spacing, ...partition, "elk.nodeSize.constraints": "MINIMUM_SIZE", "elk.nodeSize.minimum": minimumOf(grown, node.id, geometry.boundaryMinWidth(node)), "elk.padding": `[top=${geometry.boundaryTopPad(node)},left=${pad},bottom=${pad},right=${pad}]` }, children: childrenOf(node.id), edges: edgesIn(node.id) };
    }
    const leaf = geometry.leaf(node), more = grown.get(node.id);
    return { id: node.id, width: Math.max(leaf.width, more?.width ?? 0), height: Math.max(leaf.height, more?.height ?? 0), layoutOptions: partition };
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

export function layersGraph(diagram: LayersDiagram, size: (module: LayerModule) => Size, room: number, grown: Grown): ElkNode {
  return {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered", "elk.direction": "DOWN", "elk.edgeRouting": "ORTHOGONAL", "elk.partitioning.activate": "true", "elk.separateConnectedComponents": "false", "elk.layered.thoroughness": "100",
      "elk.spacing.nodeNode": String(48 + room), "elk.layered.spacing.nodeNodeBetweenLayers": String(104 + room), "elk.spacing.edgeNode": "24", "elk.spacing.edgeEdge": "14",
      "elk.padding": "[top=26,left=20,bottom=26,right=20]",
    },
    children: diagram.modules.map((m) => ({ id: m.module, width: Math.max(size(m).width, grown.get(m.module)?.width ?? 0), height: Math.max(size(m).height, grown.get(m.module)?.height ?? 0), layoutOptions: { "elk.partitioning.partition": String(TIER_ORDER.indexOf(m.tier)) } })),
    edges: diagram.imports.map((i, index) => ({ id: `import${index}`, sources: [i.from], targets: [i.to] })),
  };
}
