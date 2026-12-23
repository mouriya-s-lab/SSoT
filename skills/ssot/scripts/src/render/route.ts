// 正交连线路由：节点位置由 ELK 定，连线在这里重新走。ELK 跨层级（INCLUDE_CHILDREN）的连线在每道框边上
// 断成几段再拼起来，留下小错位、沿框边走的线和绕圈；这里在整张图的网格上一次找完整条线，代价里同时算
// 长度、拐弯、穿框次数、与已走好的线交叉或重叠，线自然取最直、最少穿越的走法。
import { assertNever } from "../diag";
import { remembered } from "./remembered";

export type Point = { readonly x: number; readonly y: number };
export type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

/** 节点框线不能穿过；边界与分组框线可以穿进穿出，但每穿一次都有代价，也不贴着框边走。两种框都可以是线的端点。 */
export type RouteBox = { readonly kind: "node"; readonly id: string; readonly rect: Rect } | { readonly kind: "frame"; readonly id: string; readonly rect: Rect };

export type Face = "top" | "right" | "bottom" | "left";

export type Routing =
  | { readonly kind: "routed"; readonly routes: Point[][] }
  | { readonly kind: "crowded"; readonly node: string; readonly face: Face; readonly ends: number; readonly length: number }
  | { readonly kind: "obstructed"; readonly crowding: Extract<Routing, { readonly kind: "crowded" }>; readonly exit: Rect }
  | { readonly kind: "unroutable"; readonly reason: string };

export interface RouteRequest {
  readonly boxes: readonly RouteBox[];
  /** 框标题的底：线从标题后面过会被盖住，尽量绕开。 */
  readonly headers: readonly Rect[];
  readonly pills: readonly Rect[];
  /** 每条线连接 boxes 里的两个下标。 */
  readonly edges: readonly { readonly source: number; readonly target: number }[];
}

/**
 * quick：在两倍粗的网格上短线优先走一遍，只用来比较几种摆法；full：在 STEP 网格上短线优先、长线优先各走三遍取
 * 代价小的，用于最终画出的摆法。
 */
export type Effort = "quick" | "full";

export type Seat = { readonly edge: number; readonly rect: Rect; readonly spine: readonly [Point, Point] };

export const LABEL_CLEAR = 10;

const STEP = 8;
const gridStep = (effort: Effort): number => {
  switch (effort) {
    case "quick": return 2 * STEP;
    case "full": return STEP;
    default: return assertNever(effort);
  }
};
/** 线与节点框之间至少留的空。 */
const CLEARANCE = 12;
/** 线离开或进入节点时先垂直走的长度：箭头总是正对着框边。 */
export const STUB = 20;
/** 同一条框边上两个线头之间的最小距离。 */
const PORT_GAP = 32;
const PORT_APART = 16;
/** 线头离框角的最小距离。 */
const PORT_INSET = 24;
export const PORT_PITCH = 24;
export const portRoom = (ends: number): number => 2 * PORT_INSET + Math.max(0, ends - 1) * PORT_PITCH;
const CORNER_INSET = 14;
/** 两次拐弯之间短于这个长度的一段是错位，平移拉直。 */
const MIN_JOG = 24;
const BEND = 40, FRAME_CROSS = 300, EDGE_CROSS = 160, SHARED = 60, NEAR = 3, HUG = 3, HEADER = 30, OFF_CENTER = 0.3, PORT_CLASH = 1000;
/** 离框边这么近的平行线段算贴着框边走；要小于框的内边距减去 CLEARANCE，框与节点之间才留得出不算贴边的通道。 */
const HUG_DISTANCE = 14;

/** 方向：0 上 1 右 2 下 3 左。 */
type Dir = 0 | 1 | 2 | 3;
const DX = [0, 1, 0, -1] as const, DY = [-1, 0, 1, 0] as const;
/** 一条线连在节点哪条边上：出发的方向，即离开框边的方向。 */
type Side = Dir;

function sorted(values: readonly number[]): number[] {
  const out = [...new Set(values.map((v) => Math.round(v * 2) / 2))].sort((a, b) => a - b);
  return out;
}

class Heap {
  private keys: number[] = [];
  private values: number[] = [];
  get size(): number { return this.keys.length; }
  push(key: number, value: number): void {
    const keys = this.keys, values = this.values;
    let i = keys.length;
    keys.push(key); values.push(value);
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (keys[parent]! <= key) break;
      keys[i] = keys[parent]!; values[i] = values[parent]!;
      i = parent;
    }
    keys[i] = key; values[i] = value;
  }
  pop(): number {
    const keys = this.keys, values = this.values, top = values[0]!;
    const lastKey = keys.pop()!, lastValue = values.pop()!;
    if (keys.length > 0) {
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        if (l >= keys.length) break;
        const c = r < keys.length && keys[r]! < keys[l]! ? r : l;
        if (keys[c]! >= lastKey) break;
        keys[i] = keys[c]!; values[i] = values[c]!;
        i = c;
      }
      keys[i] = lastKey; values[i] = lastValue;
    }
    return top;
  }
}

/** 线头在节点框边上的一段可用范围，以及从框边伸出 STUB 后落在网格上的那条线。 */
interface Terminal { readonly node: number; readonly side: Side; readonly lo: number; readonly hi: number; readonly reachLo: number; readonly reachHi: number; readonly center: number; readonly line: number; readonly face: number }

/** 一组走好的线的代价，与路由用的代价同一把尺：长度、拐弯、线与线交叉、线与线重叠。用来在几种布局里挑一种。 */
export function routeCost(routes: readonly (readonly Point[])[]): number {
  type Seg = { readonly route: number; readonly a: Point; readonly b: Point };
  const segs: Seg[] = routes.flatMap((points, route) => points.slice(1).map((b, k): Seg => ({ route, a: points[k]!, b })));
  let cost = 0;
  for (const points of routes) cost += Math.max(0, points.length - 2) * BEND;
  for (const { a, b } of segs) cost += Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const vertical = (s: Seg): boolean => s.a.x === s.b.x;
  for (let m = 0; m < segs.length; m++) {
    for (let n = m + 1; n < segs.length; n++) {
      const p = segs[m]!, q = segs[n]!;
      if (p.route === q.route) continue;
      if (vertical(p) !== vertical(q)) {
        const v = vertical(p) ? p : q, h = vertical(p) ? q : p;
        const x = v.a.x, y = h.a.y;
        if (x > Math.min(h.a.x, h.b.x) && x < Math.max(h.a.x, h.b.x) && y > Math.min(v.a.y, v.b.y) && y < Math.max(v.a.y, v.b.y)) cost += EDGE_CROSS;
      } else if (vertical(p) ? p.a.x === q.a.x : p.a.y === q.a.y) {
        const span = (s: Seg): [number, number] => vertical(s) ? [Math.min(s.a.y, s.b.y), Math.max(s.a.y, s.b.y)] : [Math.min(s.a.x, s.b.x), Math.max(s.a.x, s.b.x)];
        const [p0, p1] = span(p), [q0, q1] = span(q);
        cost += Math.max(0, Math.min(p1, q1) - Math.max(p0, q0)) * SHARED;
      }
    }
  }
  return cost;
}

/** 去掉重合的点和直线中间的点，只留端点与拐点。 */
function simplify(points: readonly Point[]): Point[] {
  const distinct = points.filter((p, n) => n === 0 || p.x !== points[n - 1]!.x || p.y !== points[n - 1]!.y);
  return distinct.filter((p, n) => {
    const a = distinct[n - 1], b = distinct[n + 1];
    return !a || !b || !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y));
  });
}

export type Order = "short" | "long";

export interface Router {
  readonly route: () => Routing;
  readonly order: () => Order | null;
  readonly around: (seats: readonly Seat[]) => Routing;
}

class NoRoute extends Error {}

class Crowded extends Error {
  constructor(readonly node: string, readonly face: Face, readonly ends: number, readonly length: number) {
    super(`节点 ${node} 的 ${face} 边放不下 ${ends} 个彼此分开的线头`);
  }
}

class Obstructed extends Error {
  constructor(readonly crowded: Crowded, readonly exit: Rect) {
    super(`节点 ${crowded.node} 的 ${crowded.face} 边的出口被连线标签挡住`);
  }
}

const FACES = ["top", "right", "bottom", "left"] as const satisfies readonly Face[];

function outcome(solve: () => Point[][]): Routing {
  const crowding = (error: Crowded): Extract<Routing, { readonly kind: "crowded" }> => ({ kind: "crowded", node: error.node, face: error.face, ends: error.ends, length: error.length });
  try {
    return { kind: "routed", routes: solve() };
  } catch (error) {
    if (error instanceof Obstructed) return { kind: "obstructed", crowding: crowding(error.crowded), exit: error.exit };
    if (error instanceof Crowded) return crowding(error);
    if (error instanceof NoRoute) return { kind: "unroutable", reason: error.message };
    throw error;
  }
}

export function openRouter(request: RouteRequest, orders: readonly Order[]): Router {
  if (request.edges.length === 0) return { route: () => ({ kind: "routed", routes: [] }), order: () => null, around: () => ({ kind: "routed", routes: [] }) };
  const solver = openSolver(request, "full", orders);
  return { route: () => outcome(solver.first), order: solver.order, around: (seats) => outcome(() => solver.around(seats)) };
}

export function routeEdges(request: RouteRequest, effort: Effort): Routing {
  if (request.edges.length === 0) return { kind: "routed", routes: [] };
  return remembered("route", [effort, request], () => outcome(() => openSolver(request, effort, ["short", "long"]).first()));
}

interface Solver {
  readonly first: () => Point[][];
  readonly order: () => Order | null;
  readonly around: (seats: readonly Seat[]) => Point[][];
}

function openSolver(request: RouteRequest, effort: Effort, orders: readonly Order[]): Solver {
  const { boxes, edges } = request, headers = [...request.headers, ...request.pills];
  const all = boxes.map((box) => box.rect);
  const nodes = boxes.flatMap((box) => box.kind === "node" ? [box.rect] : []), frames = boxes.flatMap((box) => box.kind === "frame" ? [box.rect] : []);
  const minX = Math.min(...all.map((r) => r.x)) - 48, maxX = Math.max(...all.map((r) => r.x + r.width)) + 48;
  const minY = Math.min(...all.map((r) => r.y)) - 48, maxY = Math.max(...all.map((r) => r.y + r.height)) + 48;
  let zones: readonly (Rect & { readonly edge: number })[] = [];
  const intrudes = (k: number, a: Point, b: Point): boolean =>
    zones.some((z) => z.edge !== k && Math.max(a.x, b.x) > z.x && Math.min(a.x, b.x) < z.x + z.width && Math.max(a.y, b.y) > z.y && Math.min(a.y, b.y) < z.y + z.height);

  const sideOf = (from: Rect, to: Rect): Side =>
    to.y >= from.y + from.height ? 2 : to.y + to.height <= from.y ? 0 : to.x >= from.x + from.width ? 1 : 3;
  const terminal = (node: number, side: Side): Terminal => {
    const r = all[node]!;
    const vertical = side === 0 || side === 2;
    const start = vertical ? r.x : r.y, end = vertical ? r.x + r.width : r.y + r.height;
    let lo = start + PORT_INSET, hi = end - PORT_INSET, reachLo = start + CORNER_INSET, reachHi = end - CORNER_INSET;
    const face = side === 0 ? r.y : side === 2 ? r.y + r.height : side === 1 ? r.x + r.width : r.x;
    for (const p of request.pills) {
      const [across, acrossEnd, along, alongEnd] = vertical ? [p.y, p.y + p.height, p.x, p.x + p.width] : [p.x, p.x + p.width, p.y, p.y + p.height];
      if (across > face + STUB || acrossEnd < face - STUB) continue;
      const upper = (along + alongEnd) / 2 > (start + end) / 2;
      if (along <= reachHi && alongEnd >= reachLo) {
        if (upper) reachHi = Math.min(reachHi, along - STEP);
        else reachLo = Math.max(reachLo, alongEnd + STEP);
      }
      if (along > hi || alongEnd < lo) continue;
      if ((along + alongEnd) / 2 > (lo + hi) / 2) hi = Math.min(hi, along - STEP);
      else lo = Math.max(lo, alongEnd + STEP);
    }
    return { node, side, lo, hi, reachLo, reachHi, center: (lo + hi) / 2, face, line: face + (side === 0 || side === 3 ? -STUB : STUB) };
  };
  const ends = edges.map(({ source, target }) => {
    const out = sideOf(all[source]!, all[target]!);
    return { from: terminal(source, out), to: terminal(target, ((out + 2) % 4) as Side) };
  });

  // 网格：每 STEP 一条线，再加上每个线头伸出后的那条线和框边正中那条线：线头落在格点上，对齐的两个框能连成一条直线。
  const terminals = ends.flatMap(({ from, to }) => [from, to]);
  const step = gridStep(effort);
  const xs = sorted([...Array.from({ length: Math.ceil((maxX - minX) / step) + 1 }, (_, i) => minX + i * step),
    ...terminals.map((t) => t.side === 1 || t.side === 3 ? t.line : t.center)]);
  const ys = sorted([...Array.from({ length: Math.ceil((maxY - minY) / step) + 1 }, (_, i) => minY + i * step),
    ...terminals.map((t) => t.side === 0 || t.side === 2 ? t.line : t.center)]);
  const nx = xs.length, ny = ys.length, points = nx * ny;
  const at = (i: number, j: number): number => i * ny + j;

  // 框四周留空不能走线；上下两边留到线头伸出的那条线为止，线头那一小段竖线不会被别的线横穿或贴着走。
  const blocked = new Uint8Array(points);
  for (const r of nodes) {
    for (let i = 0; i < nx; i++) {
      const x = xs[i]!;
      if (x <= r.x - CLEARANCE || x >= r.x + r.width + CLEARANCE) continue;
      for (let j = 0; j < ny; j++) {
        const y = ys[j]!;
        if (y > r.y - STUB && y < r.y + r.height + STUB) blocked[at(i, j)] = 1;
      }
    }
  }
  const fence = new Int16Array(points), owned = new Map<number, Uint8Array>();
  const inside = (r: Rect, x: number, y: number): boolean => x > r.x && x < r.x + r.width && y > r.y && y < r.y + r.height;
  // 每一步的固定代价：穿框、贴着框边走、从标题底下过。step[at(i,j)*2] 是向右一步，*2+1 是向下一步。
  const fixed = new Float64Array(points * 2);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < ny; j++) {
      const x = xs[i]!, y = ys[j]!, p = at(i, j);
      if (i + 1 < nx) {
        const x2 = xs[i + 1]!, len = x2 - x;
        let cost = 0;
        for (const f of frames) {
          if (inside(f, x, y) !== inside(f, x2, y)) cost += FRAME_CROSS;
          if (Math.abs(y - f.y) < HUG_DISTANCE || Math.abs(y - f.y - f.height) < HUG_DISTANCE) if (Math.max(x, x2) > f.x && Math.min(x, x2) < f.x + f.width) cost += HUG * len;
        }
        for (const h of headers) if (inside(h, x, y) || inside(h, x2, y)) cost += HEADER * len;
        fixed[p * 2] = cost;
      }
      if (j + 1 < ny) {
        const y2 = ys[j + 1]!, len = y2 - y;
        let cost = 0;
        for (const f of frames) {
          if (inside(f, x, y) !== inside(f, x, y2)) cost += FRAME_CROSS;
          if (Math.abs(x - f.x) < HUG_DISTANCE || Math.abs(x - f.x - f.width) < HUG_DISTANCE) if (Math.max(y, y2) > f.y && Math.min(y, y2) < f.y + f.height) cost += HUG * len;
        }
        for (const h of headers) if (inside(h, x, y) || inside(h, x, y2)) cost += HEADER * len;
        fixed[p * 2 + 1] = cost;
      }
    }
  }

  // 每个格点在哪些框里（前 31 个框各占一位）。点与终点所在框不同的每一个框，线至少要穿一次，A* 的估计
  // 把这些穿越算进去：穿框代价远大于长度，只按长度估计时搜索几乎铺满整张网格。
  const tracked = frames.slice(0, 31);
  const member = new Uint32Array(points);
  const membership = (x: number, y: number): number => tracked.reduce((mask, f, b) => inside(f, x, y) ? mask | (1 << b) : mask, 0);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) member[at(i, j)] = membership(xs[i]!, ys[j]!);
  const bits = (v: number): number => { let n = 0; for (let w = v; w !== 0; w &= w - 1) n++; return n; };

  // 已走好的线占用的格段与格点：横着经过、竖着经过分开记，重叠与交叉都靠它算。
  const useH = new Int16Array(points), useV = new Int16Array(points), segH = new Int16Array(points), segV = new Int16Array(points);
  const ports = new Map<string, number[]>();
  const portKey = (t: Terminal): string => `${t.node}:${t.side}`;
  const index = (values: readonly number[], v: number): number => {
    let lo = 0, hi = values.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (values[mid]! < v) lo = mid + 1; else hi = mid; }
    return lo;
  };
  const nearest = (values: readonly number[], v: number): number => {
    const k = index(values, v);
    return k > 0 && Math.abs(values[k - 1]! - v) < Math.abs(values[k]! - v) ? k - 1 : k;
  };
  const faceAt = (t: Terminal, v: number): Point => t.side === 0 || t.side === 2 ? { x: v, y: t.face } : { x: t.face, y: v };
  const stubClear = (k: number, t: Terminal, v: number): boolean => !intrudes(k, faceAt(t, v), t.side === 0 || t.side === 2 ? { x: v, y: t.line } : { x: t.line, y: v });
  interface Spine { readonly cells: readonly number[]; readonly held: ReadonlySet<number>; readonly dir: Dir; readonly from: Point; readonly to: Point }
  const spineOf = ({ spine: [s, e] }: Seat): Spine => {
    const upright = Math.abs(s.x - e.x) < 0.5, forward = upright ? e.y > s.y : e.x > s.x;
    const dir: Dir = upright ? (forward ? 2 : 0) : (forward ? 1 : 3);
    const inward = (values: readonly number[], v: number, up: boolean): number => {
      const k = index(values, v);
      return up ? k : values[k]! > v ? k - 1 : k;
    };
    const i0 = upright ? nearest(xs, s.x) : inward(xs, s.x, forward), i1 = upright ? i0 : inward(xs, e.x, !forward);
    const j0 = upright ? inward(ys, s.y, forward) : nearest(ys, s.y), j1 = upright ? inward(ys, e.y, !forward) : j0;
    const cells: number[] = [];
    for (let i = i0, j = j0; ; i += DX[dir], j += DY[dir]) { cells.push(at(i, j)); if (i === i1 && j === j1) break; }
    return { cells, held: new Set(cells), dir, from: { x: xs[i0]!, y: ys[j0]! }, to: { x: xs[i1]!, y: ys[j1]! } };
  };
  const spines = new Map<number, Spine>();
  const seat = (seats: readonly Seat[]): void => {
    zones = seats.map(({ edge, rect: r }) => ({ edge, x: r.x - LABEL_CLEAR, y: r.y - LABEL_CLEAR, width: r.width + 2 * LABEL_CLEAR, height: r.height + 2 * LABEL_CLEAR }));
    fence.fill(0); owned.clear(); spines.clear();
    for (const z of zones) {
      const mine = new Uint8Array(points);
      for (let i = 0; i < nx; i++) {
        const x = xs[i]!;
        if (x <= z.x || x >= z.x + z.width) continue;
        for (let j = 0; j < ny; j++) {
          const y = ys[j]!;
          if (y > z.y && y < z.y + z.height) { fence[at(i, j)] = fence[at(i, j)]! + 1; mine[at(i, j)] = 1; }
        }
      }
      owned.set(z.edge, mine);
    }
    for (const s of seats) spines.set(s.edge, spineOf(s));
  };
  const closed = (k: number, cell: number): boolean => blocked[cell] === 1 || (fence[cell]! > (owned.get(k)?.[cell] ?? 0) && spines.get(k)?.held.has(cell) !== true);
  const covers = (pts: readonly Point[], a: Point, b: Point): boolean => pts.slice(1).some((d, n) => {
    const c = pts[n]!;
    if (a.x === b.x) return c.x === a.x && d.x === a.x && Math.min(c.y, d.y) <= Math.min(a.y, b.y) && Math.max(c.y, d.y) >= Math.max(a.y, b.y);
    return c.y === a.y && d.y === a.y && Math.min(c.x, d.x) <= Math.min(a.x, b.x) && Math.max(c.x, d.x) >= Math.max(a.x, b.x);
  });

  type Path = { readonly cells: number[]; readonly from: number; readonly to: number };
  type End = { readonly kind: "port"; readonly terminal: Terminal } | { readonly kind: "cell"; readonly cell: number; readonly dir: Dir };
  const apply = (path: Path, sign: 1 | -1): void => {
    const { cells } = path;
    for (let k = 1; k < cells.length; k++) {
      const p = cells[k - 1]!, q = cells[k]!, low = Math.min(p, q);
      const [seg, use] = Math.abs(q - p) >= ny ? [segH, useH] : [segV, useV];
      seg[low] = seg[low]! + sign; use[p] = use[p]! + sign; use[q] = use[q]! + sign;
    }
  };
  const claim = (key: string, value: number, sign: 1 | -1): void => {
    const list = ports.get(key) ?? [];
    if (sign === 1) list.push(value); else list.splice(list.indexOf(value), 1);
    ports.set(key, list);
  };

  // 一条线的搜索：起点是出发框边伸出后那条线上的任一格点，终点是目标框边伸出后那条线上的任一格点。
  const g = new Float64Array(points * 4), parent = new Int32Array(points * 4), seen = new Uint32Array(points * 4);
  let epoch = 0;
  const vertical = (t: Terminal): boolean => t.side === 0 || t.side === 2;
  const clash = (t: Terminal, v: number): number => (ports.get(portKey(t)) ?? []).some((u) => Math.abs(u - v) < PORT_GAP) ? PORT_CLASH : 0;
  const onLattice = (t: Terminal, v: number): boolean => {
    const quotient = (v - (vertical(t) ? minX : minY)) / PORT_APART;
    return Math.abs(quotient - Math.round(quotient)) < 1e-6;
  };
  const apart = (t: Terminal, v: number): boolean => (ports.get(portKey(t)) ?? []).every((u) => Math.abs(u - v) >= PORT_APART)
    && (v === t.center || onLattice(t, v));
  const aim = (k: number, to: End, strict: boolean): { readonly heuristic: (i: number, j: number, dir: Dir) => number; readonly finish: (cell: number, dir: Dir, cost: number) => number } => {
    switch (to.kind) {
      case "port": {
        const t = to.terminal;
        const toLine = vertical(t) ? index(ys, t.line) : index(xs, t.line);
        const goal = vertical(t) ? membership(t.center, t.line) : membership(t.line, t.center);
        const arrive = ((t.side + 2) % 4) as Dir;
        // 估计到终点的最小代价：剩下的长度、还要穿的框；方向不是进框方向时，要么再拐一次弯，要么斜着进框，都至少多一个 BEND。
        return {
          heuristic: (i, j, dir) => {
            const x = xs[i]!, y = ys[j]!, rest = bits(member[at(i, j)]! ^ goal) * FRAME_CROSS + (dir === arrive ? 0 : BEND);
            if (vertical(t)) return rest + Math.max(0, t.lo - x, x - t.hi) + Math.abs(y - t.line);
            return rest + Math.max(0, t.lo - y, y - t.hi) + Math.abs(x - t.line);
          },
          finish: (cell, dir, cost) => {
            const i = Math.floor(cell / ny), j = cell % ny;
            if (vertical(t) ? j !== toLine : i !== toLine) return Infinity;
            const v = vertical(t) ? xs[i]! : ys[j]!;
            if (v < t.lo || v > t.hi || !stubClear(k, t, v) || (strict && !apart(t, v))) return Infinity;
            return cost + STUB + (dir === arrive ? 0 : BEND) + OFF_CENTER * Math.abs(v - t.center) + clash(t, v);
          },
        };
      }
      case "cell": {
        const gx = xs[Math.floor(to.cell / ny)]!, gy = ys[to.cell % ny]!, goal = member[to.cell]!, arrive = to.dir;
        return {
          heuristic: (i, j, dir) => bits(member[at(i, j)]! ^ goal) * FRAME_CROSS + (dir === arrive ? 0 : BEND) + Math.abs(xs[i]! - gx) + Math.abs(ys[j]! - gy),
          finish: (cell, dir, cost) => cell !== to.cell || dir === ((arrive + 2) & 3) ? Infinity : cost + (dir === arrive ? 0 : BEND),
        };
      }
      default: return assertNever(to);
    }
  };
  const search = (k: number, from: End, to: End, strict: boolean): number[] | null => {
    epoch++;
    const heap = new Heap();
    const { heuristic, finish } = aim(k, to, strict);
    const visit = (state: number, cost: number, from: number, i: number, j: number): void => {
      if (seen[state] === epoch && g[state]! <= cost) return;
      seen[state] = epoch; g[state] = cost; parent[state] = from;
      heap.push(cost + heuristic(i, j, (state & 3) as Dir), state);
    };
    switch (from.kind) {
      case "port": {
        const t = from.terminal;
        const fromLine = vertical(t) ? index(ys, t.line) : index(xs, t.line);
        const span = vertical(t) ? xs : ys;
        for (let n = 0; n < span.length; n++) {
          const v = span[n]!;
          if (v < t.lo || v > t.hi || !stubClear(k, t, v) || (strict && !apart(t, v))) continue;
          const i = vertical(t) ? n : fromLine, j = vertical(t) ? fromLine : n;
          if (closed(k, at(i, j))) continue;
          visit(at(i, j) * 4 + t.side, STUB + OFF_CENTER * Math.abs(v - t.center) + clash(t, v), -1, i, j);
        }
        break;
      }
      case "cell":
        visit(from.cell * 4 + from.dir, 0, -1, Math.floor(from.cell / ny), from.cell % ny);
        break;
      default: assertNever(from);
    }
    let best = -1, bestCost = Infinity;
    while (heap.size > 0) {
      const state = heap.pop();
      const cost = g[state]!;
      if (cost >= bestCost) break;
      const cell = state >> 2, dir = (state & 3) as Dir, i = Math.floor(cell / ny), j = cell % ny;
      const end = finish(cell, dir, cost);
      if (end < bestCost) { bestCost = end; best = state; }
      for (let next: Dir = 0; next < 4; next = (next + 1) as Dir) {
        if (next === ((dir + 2) & 3)) continue;
        const i2 = i + DX[next], j2 = j + DY[next];
        if (i2 < 0 || j2 < 0 || i2 >= nx || j2 >= ny) continue;
        const q = at(i2, j2);
        if (closed(k, q)) continue;
        const horizontal = next === 1 || next === 3;
        const low = Math.min(cell, q);
        const len = horizontal ? Math.abs(xs[i2]! - xs[i]!) : Math.abs(ys[j2]! - ys[j]!);
        let step = len + fixed[low * 2 + (horizontal ? 0 : 1)]!;
        if (next !== dir) step += BEND;
        // 与别的线贴着平行（隔一条格线）也要付代价：并排的线至少隔开两格。
        if (horizontal) {
          step += segH[low]! * SHARED * len + ((low % ny > 0 ? segH[low - 1]! : 0) + (low % ny < ny - 1 ? segH[low + 1]! : 0)) * NEAR * len;
          if (useV[q]! > 0) step += EDGE_CROSS;
        } else {
          step += segV[low]! * SHARED * len + ((low >= ny ? segV[low - ny]! : 0) + (low + ny < points ? segV[low + ny]! : 0)) * NEAR * len;
          if (useH[q]! > 0) step += EDGE_CROSS;
        }
        visit(q * 4 + next, cost + step, state, i2, j2);
      }
    }
    if (best < 0) return null;
    const cells: number[] = [];
    for (let s = best; s >= 0; s = parent[s]!) cells.push(s >> 2);
    return cells.reverse();
  };
  const searched = (k: number, from: End, to: End): number[] => {
    const strict = search(k, from, to, true);
    if (strict !== null) return strict;
    const none = new NoRoute(`连线路由没有找到路径：节点 ${ends[k]!.from.node} → ${ends[k]!.to.node}`);
    const loose = search(k, from, to, false);
    if (loose === null) throw none;
    const crowded = (t: Terminal): Crowded => {
      const room = all[t.node]!;
      return new Crowded(boxes[t.node]!.id, FACES[t.side], terminals.filter((u) => portKey(u) === portKey(t)).length, vertical(t) ? room.width : room.height);
    };
    const obstructed = (t: Terminal): Obstructed => {
      const near = Math.min(t.face, t.line), across = Math.abs(t.line - t.face);
      return new Obstructed(crowded(t), vertical(t) ? { x: t.lo, y: near, width: t.hi - t.lo, height: across } : { x: near, y: t.lo, width: across, height: t.hi - t.lo });
    };
    for (const end of [from, to]) {
      if (end.kind !== "port") continue;
      const t = end.terminal, free = (vertical(t) ? xs : ys).filter((v) => v >= t.lo && v <= t.hi && apart(t, v));
      if (free.length === 0) throw crowded(t);
      if (!free.some((v) => stubClear(k, t, v))) throw obstructed(t);
    }
    for (const [end, cell] of [[from, loose[0]!], [to, loose[loose.length - 1]!]] as const) {
      if (end.kind !== "port") continue;
      const t = end.terminal, v = vertical(t) ? xs[Math.floor(cell / ny)]! : ys[cell % ny]!;
      if (!apart(t, v)) throw zones.length > 0 ? obstructed(t) : crowded(t);
    }
    throw none;
  };
  const routeOne = (k: number): Path => {
    const { from, to } = ends[k]!, spine = spines.get(k);
    const cells = spine === undefined
      ? searched(k, { kind: "port", terminal: from }, { kind: "port", terminal: to })
      : [
        ...searched(k, { kind: "port", terminal: from }, { kind: "cell", cell: spine.cells[0]!, dir: spine.dir }),
        ...spine.cells.slice(1),
        ...searched(k, { kind: "cell", cell: spine.cells.at(-1)!, dir: spine.dir }, { kind: "port", terminal: to }).slice(1),
      ];
    const coord = (cell: number, t: Terminal): number => vertical(t) ? xs[Math.floor(cell / ny)]! : ys[cell % ny]!;
    return { cells, from: coord(cells[0]!, from), to: coord(cells[cells.length - 1]!, to) };
  };

  const polyline = (path: Path, k: number): Point[] => {
    const { from, to } = ends[k]!;
    const grid = path.cells.map((c): Point => ({ x: xs[Math.floor(c / ny)]!, y: ys[c % ny]! }));
    return simplify([faceAt(from, path.from), ...grid, faceAt(to, path.to)]);
  };
  // 网格上的线为了躲标题、躲邻线会留下小错位：两次拐弯夹着一小段。把错位一侧的那段平移过去对齐另一侧，
  // 只要平移后的线不穿节点、不压在别的线上，线头也还在框边的可用范围里。
  const straighten = (routes: readonly Point[][]): Point[][] => {
    const out = routes.map((r) => [...r]);
    const cut = (r: Rect, a: Point, b: Point): boolean => a.x === b.x
      ? a.x > r.x && a.x < r.x + r.width && Math.max(a.y, b.y) > r.y && Math.min(a.y, b.y) < r.y + r.height
      : a.y > r.y && a.y < r.y + r.height && Math.max(a.x, b.x) > r.x && Math.min(a.x, b.x) < r.x + r.width;
    const presses = (k: number, a: Point, b: Point): boolean => out.some((other, m) => m !== k && other.slice(1).some((d, n) => {
      const c = other[n]!;
      if (a.x === b.x && c.x === d.x) return Math.abs(a.x - c.x) < STEP && Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) > Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y));
      if (a.y === b.y && c.y === d.y) return Math.abs(a.y - c.y) < STEP && Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) > Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x));
      return false;
    }));
    const set = (p: Point, vertical: boolean, v: number): Point => vertical ? { x: v, y: p.y } : { x: p.x, y: v };
    const crowds = (k: number, t: Terminal, p: Point): boolean => {
      const along = (q: Point): number => vertical(t) ? q.x : q.y;
      return out.some((other, m) => m !== k && ([[ends[m]!.from, other[0]!], [ends[m]!.to, other[other.length - 1]!]] as const).some(([u, q]) => portKey(u) === portKey(t) && Math.abs(along(q) - along(p)) < PORT_APART));
    };
    for (const [k, pts] of out.entries()) {
      const { from, to } = ends[k]!, spine = spines.get(k);
      let changed = true;
      while (changed) {
        changed = false;
        for (let i = 1; i + 2 < pts.length && !changed; i++) {
          const a = pts[i]!, b = pts[i + 1]!;
          if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) >= MIN_JOG) continue;
          // 错位两侧的段是竖段时平移 x，是横段时平移 y。
          const vertical = pts[i - 1]!.x === a.x;
          const reach = [i - 1 === 0 ? from : null, i + 2 === pts.length - 1 ? to : null].filter((t) => t !== null);
          const floor = Math.max(-Infinity, ...reach.map((t) => t.reachLo)), ceil = Math.min(Infinity, ...reach.map((t) => t.reachHi));
          const av = vertical ? a.x : a.y, bv = vertical ? b.x : b.y;
          const tries = [...new Set([bv, av, Math.min(ceil, Math.max(floor, bv)), Math.min(ceil, Math.max(floor, av))])];
          for (const v of tries) {
            if (v < floor || v > ceil) continue;
            const moved = [...pts];
            for (let n = i - 1; n <= i + 2; n++) moved[n] = set(moved[n]!, vertical, v);
            const shifted = (n: number): boolean => moved[n]!.x !== pts[n]!.x || moved[n]!.y !== pts[n]!.y;
            const touched = [i - 2, i - 1, i, i + 1, i + 2].filter((n) => n >= 0 && n + 1 < moved.length && (shifted(n) || shifted(n + 1)));
            if (touched.some((n) => nodes.some((r) => cut(r, moved[n]!, moved[n + 1]!)) || presses(k, moved[n]!, moved[n + 1]!) || intrudes(k, moved[n]!, moved[n + 1]!))) continue;
            if ((shifted(0) && crowds(k, from, moved[0]!)) || (shifted(moved.length - 1) && crowds(k, to, moved[moved.length - 1]!))) continue;
            if (spine !== undefined && !covers(simplify(moved), spine.from, spine.to)) continue;
            pts.splice(0, pts.length, ...simplify(moved));
            changed = true;
            break;
          }
        }
      }
    }
    return out;
  };
  const put = (k: number, path: Path, sign: 1 | -1): void => {
    const { from, to } = ends[k]!;
    apply(path, sign); claim(portKey(from), path.from, sign); claim(portKey(to), path.to, sign);
  };
  const occupy = (paths: readonly (Path | null)[]): void => {
    useH.fill(0); useV.fill(0); segH.fill(0); segV.fill(0); ports.clear();
    for (const [k, path] of paths.entries()) if (path !== null) put(k, path, 1);
  };
  const run = (kept: readonly (Path | null)[], order: readonly number[], passes: number): Path[] => {
    occupy(kept);
    const paths = [...kept];
    for (let pass = 0; pass < passes; pass++) {
      for (const k of order) {
        const old = paths[k] ?? null;
        if (old !== null) put(k, old, -1);
        let path: Path;
        try {
          path = routeOne(k);
        } catch (error) {
          if ((error instanceof Crowded || error instanceof Obstructed) && old !== null) path = old;
          else throw error;
        }
        put(k, path, 1);
        paths[k] = path;
      }
    }
    return paths.map((path) => path!);
  };
  const drawn = (paths: readonly Path[]): Point[][] => straighten(paths.map(polyline));
  // 先走短线还是先走长线结果不同，两种都走，取代价小的。
  const span = (k: number): number => { const s = all[edges[k]!.source]!, t = all[edges[k]!.target]!; return Math.abs(s.x + s.width / 2 - t.x - t.width / 2) + Math.abs(s.y + s.height / 2 - t.y - t.height / 2); };
  const shortFirst = edges.map((_, k) => k).sort((a, b) => span(a) - span(b));
  const none: readonly null[] = edges.map(() => null);
  let current: readonly Path[] = [], best: Order | null = null;
  const first = (): Point[][] => {
    switch (effort) {
      case "quick":
        current = run(none, shortFirst, 1);
        return drawn(current);
      case "full": {
        interface Attempt { readonly order: Order; readonly paths: readonly Path[]; readonly routes: Point[][] }
        const attempt = (order: Order): Attempt | Crowded => {
          try {
            const paths = run(none, order === "short" ? shortFirst : [...shortFirst].reverse(), 3);
            return { order, paths, routes: drawn(paths) };
          } catch (error) {
            if (error instanceof Crowded) return error;
            throw error;
          }
        };
        const results = orders.map(attempt);
        const done = results.filter((r): r is Attempt => !(r instanceof Crowded));
        if (done.length === 0) throw results[0];
        const winner = done.reduce((a, b) => routeCost(b.routes) < routeCost(a.routes) ? b : a);
        current = winner.paths;
        best = winner.order;
        return winner.routes;
      }
      default:
        return assertNever(effort);
    }
  };
  const around = (seats: readonly Seat[]): Point[][] => {
    seat(seats);
    const stays = (k: number): boolean => {
      const { from, to } = ends[k]!, path = current[k]!, spine = spines.get(k);
      if (!stubClear(k, from, path.from) || !stubClear(k, to, path.to) || path.cells.some((cell) => closed(k, cell))) return false;
      if (spine === undefined) return true;
      const start = path.cells.indexOf(spine.cells[0]!);
      return start >= 0 && spine.cells.every((cell, n) => path.cells[start + n] === cell);
    };
    const moved = shortFirst.filter((k) => !stays(k)), gone = new Set(moved);
    current = run(current.map((path, k) => gone.has(k) ? null : path), moved, 2);
    return drawn(current);
  };
  return { first, order: () => best, around };
}
