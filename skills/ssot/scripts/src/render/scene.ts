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
import { type Point, type Rect, type RouteBox, type RouteRequest, routeEdges } from "./route";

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
const FIT_VIEW = { width: 1600, height: 1000 };
const FIT_SCALE = 0.4;

const ASYNC_RELATION_RE = /async|event|notify|callback|webhook|stream|queue|indirect|异步|事件|回调|通知/i;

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
  theory: { label: "领域理论", color: "#6d28d9" },
};

const GROUP_LENS_COLORS = ["#1d5bbf", "#0f766e", "#c2410c", "#6d28d9", "#b45309", "#0369a1"] as const;
const TAG_LENS_COLORS = ["#c2410c", "#1d5bbf", "#15803d", "#6d28d9", "#b45309", "#5c5c66"] as const;

const VERIFICATION_META: Readonly<Record<Exclude<VerificationPosture, "none">, { readonly label: string; readonly color: string }>> = {
  violation: { label: "发现违例", color: "#b91c1c" },
  warning: { label: "存在诊断或待修复", color: "#b45309" },
  verified: { label: "已通过验证", color: "#15803d" },
  pending: { label: "待补全验证", color: "#5c5c66" },
};

const CROSSING_WEIGHT = 4000;
const NODE_HIT_WEIGHT = 50000;
const SHARED_PAIR_WEIGHT = 3000;
const SHARED_LEN_WEIGHT = 200;
const HEADER_HIT_WEIGHT = 600;
const BEND_WEIGHT = 60;
const LENGTH_WEIGHT = 0.5;
const JOG_LIMIT = 18;

type PlacementStrategy = "NETWORK_SIMPLEX" | "BRANDES_KOEPF";
type LayoutDirection = "DOWN" | "RIGHT";
type LayeringStrategy = "NETWORK_SIMPLEX" | "LONGEST_PATH" | "COFFMAN_GRAHAM";
type Segment = readonly [Point, Point];

interface LayoutCandidate {
  readonly graph: ElkNode;
  readonly edgeIds: readonly string[];
  readonly reversedEdges: ReadonlySet<number>;
  readonly useCenterPorts: boolean;
  readonly preferRouteEdges: boolean;
}

interface RouteMetrics {
  readonly crossings: number;
  readonly nodeHits: number;
  readonly nonOrthogonal: number;
  readonly sharedPairs: number;
  readonly sharedLength: number;
  readonly headerHits: number;
  readonly bends: number;
  readonly length: number;
}

const ELK_CROSSING_OPTIONS: Readonly<Record<string, string>> = {
  "elk.layered.thoroughness": "100",
  "elk.layered.crossingMinimization.strategy": "LAYER_SWEEP",
  "elk.layered.crossingMinimization.greedySwitch.type": "TWO_SIDED",
  "elk.layered.crossingMinimization.greedySwitchHierarchical.type": "TWO_SIDED",
  "elk.layered.crossingMinimization.forceNodeModelOrder": "false",
  "elk.layered.nodePlacement.favorStraightEdges": "true",
  "elk.portAlignment.default": "DISTRIBUTED",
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
      placedRects.reduce((sum, p) => sum + area(p, r) * 6 + (overlaps(p, r, 10) ? 1000 : 0), 0) +
      obstacles.reduce((sum, o) => sum + area(o, r) * 8 + (overlaps(o, r, 6) ? 1600 : 0), 0) +
      others.filter((s) => cuts(r, s)).length * 2400;
    const along = (segment: Segment, side: "on" | "beside"): Rect[] => {
      const [a, b] = segment;
      const out: Rect[] = [];
      if (Math.abs(a.x - b.x) < 0.5) {
        const top = Math.min(a.y, b.y) + 6;
        const bottom = Math.max(a.y, b.y) - height - 14;
        const xs = side === "on" ? [a.x - width / 2] : [a.x + 6, a.x - width - 6];
        if (top <= bottom) {
          const mid = (top + bottom) / 2;
          const half = (bottom - top) / 2;
          const stride = Math.max(12, half / 16);
          const steps = Math.ceil(half / stride);
          for (let k = 0; k <= steps; k++) {
            for (const y of k === 0 ? [mid] : [mid - k * stride, mid + k * stride]) {
              if (y >= top && y <= bottom) {
                for (const x of xs) out.push({ x, y, width, height });
              }
            }
          }
        } else if (side === "beside") {
          const y = (a.y + b.y) / 2 - height / 2;
          for (const x of xs) out.push({ x, y, width, height });
        }
      } else {
        const left = Math.min(a.x, b.x) + 8;
        const right = Math.max(a.x, b.x) - width - 8;
        const ys = side === "on" ? [a.y - height / 2] : [a.y - height - 4, a.y + 4];
        if (left <= right) {
          const mid = (left + right) / 2;
          const half = (right - left) / 2;
          const stride = Math.max(14, half / 16);
          const steps = Math.ceil(half / stride);
          for (let k = 0; k <= steps; k++) {
            for (const x of k === 0 ? [mid] : [mid - k * stride, mid + k * stride]) {
              if (x >= left && x <= right) {
                for (const y of ys) out.push({ x, y, width, height });
              }
            }
          }
        } else if (side === "beside") {
          const x = (a.x + b.x) / 2 - width / 2;
          for (const y of ys) out.push({ x, y, width, height });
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

function simplifyPolyline(points: readonly Point[]): Point[] {
  const distinct = points.filter((p, i) => i === 0 || p.x !== points[i - 1]!.x || p.y !== points[i - 1]!.y);
  return distinct.filter((p, i) => {
    const a = distinct[i - 1];
    const b = distinct[i + 1];
    return !a || !b || !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y));
  });
}

function pointOnRectBorder(p: Point, r: Rect, tol = 2): boolean {
  const onVertical = (Math.abs(p.x - r.x) <= tol || Math.abs(p.x - (r.x + r.width)) <= tol) && p.y >= r.y - tol && p.y <= r.y + r.height + tol;
  const onHorizontal = (Math.abs(p.y - r.y) <= tol || Math.abs(p.y - (r.y + r.height)) <= tol) && p.x >= r.x - tol && p.x <= r.x + r.width + tol;
  return onVertical || onHorizontal;
}

function segmentCutsRectInterior(r: Rect, a: Point, b: Point, margin = 1): boolean {
  const dx = Math.abs(a.x - b.x);
  const dy = Math.abs(a.y - b.y);
  if (dx < 0.5) {
    return a.x > r.x + margin && a.x < r.x + r.width - margin && Math.max(a.y, b.y) > r.y + margin && Math.min(a.y, b.y) < r.y + r.height - margin;
  }
  if (dy < 0.5) {
    return a.y > r.y + margin && a.y < r.y + r.height - margin && Math.max(a.x, b.x) > r.x + margin && Math.min(a.x, b.x) < r.x + r.width - margin;
  }
  return false;
}

function measureRouteMetrics(
  routes: readonly (readonly Point[])[],
  leafRects: readonly Rect[],
  headerRects: readonly Rect[],
): RouteMetrics {
  interface Seg {
    readonly edgeIdx: number;
    readonly a: Point;
    readonly b: Point;
    readonly vertical: boolean;
    readonly horizontal: boolean;
  }
  const segs: Seg[] = [];
  let bends = 0;
  let length = 0;
  let nonOrthogonal = 0;
  let nodeHits = 0;
  let headerHits = 0;
  for (let ei = 0; ei < routes.length; ei++) {
    const pts = routes[ei]!;
    bends += Math.max(0, pts.length - 2);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const dx = Math.abs(b.x - a.x);
      const dy = Math.abs(b.y - a.y);
      if (dx < 0.5 && dy < 0.5) continue;
      length += Math.hypot(dx, dy);
      const vertical = dx < 0.5;
      const horizontal = dy < 0.5;
      if (!vertical && !horizontal) {
        nonOrthogonal++;
      } else {
        segs.push({ edgeIdx: ei, a, b, vertical, horizontal });
        for (const r of leafRects) {
          if (segmentCutsRectInterior(r, a, b, 1)) nodeHits++;
        }
        for (const h of headerRects) {
          if (segmentCutsRectInterior(h, a, b, 0)) headerHits++;
        }
      }
    }
  }
  let crossings = 0;
  let sharedPairs = 0;
  let sharedLength = 0;
  for (let i = 0; i < segs.length; i++) {
    for (let j = i + 1; j < segs.length; j++) {
      const p = segs[i]!;
      const q = segs[j]!;
      if (p.edgeIdx === q.edgeIdx) continue;
      if (p.vertical && q.horizontal) {
        if (
          p.a.x > Math.min(q.a.x, q.b.x) + 0.5 &&
          p.a.x < Math.max(q.a.x, q.b.x) - 0.5 &&
          q.a.y > Math.min(p.a.y, p.b.y) + 0.5 &&
          q.a.y < Math.max(p.a.y, p.b.y) - 0.5
        ) {
          crossings++;
        }
      } else if (p.horizontal && q.vertical) {
        if (
          q.a.x > Math.min(p.a.x, p.b.x) + 0.5 &&
          q.a.x < Math.max(p.a.x, p.b.x) - 0.5 &&
          p.a.y > Math.min(q.a.y, q.b.y) + 0.5 &&
          p.a.y < Math.max(q.a.y, q.b.y) - 0.5
        ) {
          crossings++;
        }
      } else if (p.vertical && q.vertical && Math.abs(p.a.x - q.a.x) < 1.5) {
        const overlap = Math.min(Math.max(p.a.y, p.b.y), Math.max(q.a.y, q.b.y)) - Math.max(Math.min(p.a.y, p.b.y), Math.min(q.a.y, q.b.y));
        if (overlap > 1) {
          sharedPairs++;
          sharedLength += overlap;
        }
      } else if (p.horizontal && q.horizontal && Math.abs(p.a.y - q.a.y) < 1.5) {
        const overlap = Math.min(Math.max(p.a.x, p.b.x), Math.max(q.a.x, q.b.x)) - Math.max(Math.min(p.a.x, p.b.x), Math.min(q.a.x, q.b.x));
        if (overlap > 1) {
          sharedPairs++;
          sharedLength += overlap;
        }
      }
    }
  }
  return { crossings, nodeHits, nonOrthogonal, sharedPairs, sharedLength, headerHits, bends, length };
}

function layoutScore(metrics: RouteMetrics, width: number, height: number): number {
  const aspect = Math.max(width, 1) / Math.max(height, 1);
  const aspectPenalty = aspect > 2.6 ? (aspect - 2.6) * 400 : aspect < 0.45 ? (0.45 - aspect) * 400 : 0;
  const fit = Math.min(FIT_VIEW.width / Math.max(1, width), FIT_VIEW.height / Math.max(1, height));
  const scalePenalty = fit < FIT_SCALE ? (FIT_SCALE / fit - 1) * 500 : 0;
  return (
    metrics.nodeHits * NODE_HIT_WEIGHT +
    metrics.nonOrthogonal * NODE_HIT_WEIGHT +
    metrics.crossings * CROSSING_WEIGHT +
    metrics.sharedPairs * SHARED_PAIR_WEIGHT +
    metrics.sharedLength * SHARED_LEN_WEIGHT +
    metrics.headerHits * HEADER_HIT_WEIGHT +
    metrics.bends * BEND_WEIGHT +
    metrics.length * LENGTH_WEIGHT +
    aspectPenalty +
    scalePenalty
  );
}

function straightenElkRoutes(
  routes: readonly (readonly Point[])[],
  request: RouteRequest,
  leafRects: readonly Rect[],
): Point[][] {
  const out = routes.map((r) => [...r]);
  const baseCrossings = measureRouteMetrics(out, leafRects, []).crossings;
  let currentCrossings = baseCrossings;
  const parallelNear = (k: number, a: Point, b: Point): boolean =>
    out.some((other, m) =>
      m !== k &&
      other.slice(1).some((d, n) => {
        const c = other[n]!;
        if (a.x === b.x && c.x === d.x) {
          return Math.abs(a.x - c.x) < 10 && Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) > Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y));
        }
        if (a.y === b.y && c.y === d.y) {
          return Math.abs(a.y - c.y) < 10 && Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) > Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x));
        }
        return false;
      }),
    );
  const setCoord = (p: Point, vertical: boolean, v: number): Point => (vertical ? { x: v, y: p.y } : { x: p.x, y: v });
  for (let k = 0; k < out.length; k++) {
    const pts = out[k]!;
    const edge = request.edges[k]!;
    const sourceRect = request.boxes[edge.source]!.rect;
    const targetRect = request.boxes[edge.target]!.rect;
    let changed = true;
    while (changed) {
      changed = false;
      for (let i = 1; i + 2 < pts.length && !changed; i++) {
        const a = pts[i]!;
        const b = pts[i + 1]!;
        if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) >= JOG_LIMIT) continue;
        const vertical = pts[i - 1]!.x === a.x;
        for (const [lo, hi, v] of [
          [i - 1, i, vertical ? b.x : b.y],
          [i + 1, i + 2, vertical ? a.x : a.y],
        ] as const) {
          const moved = [...pts];
          moved[lo] = setCoord(moved[lo]!, vertical, v);
          moved[hi] = setCoord(moved[hi]!, vertical, v);
          if (lo === 0 && !pointOnRectBorder(moved[0]!, sourceRect, 1)) continue;
          if (hi === pts.length - 1 && !pointOnRectBorder(moved[moved.length - 1]!, targetRect, 1)) continue;
          const simplified = simplifyPolyline(moved);
          if (simplified.length < 2) continue;
          let invalid = false;
          for (let s = 1; s < simplified.length; s++) {
            const p0 = simplified[s - 1]!;
            const p1 = simplified[s]!;
            if (leafRects.some((r) => segmentCutsRectInterior(r, p0, p1, 1)) || parallelNear(k, p0, p1)) {
              invalid = true;
              break;
            }
          }
          if (invalid) continue;
          const prev = out[k]!;
          out[k] = simplified;
          const nextCrossings = measureRouteMetrics(out, leafRects, []).crossings;
          if (nextCrossings > currentCrossings) {
            out[k] = prev;
            continue;
          }
          currentCrossings = nextCrossings;
          pts.splice(0, pts.length, ...simplified);
          out[k] = pts;
          changed = true;
          break;
        }
      }
    }
  }
  return out;
}

function extractElkRoutes(
  laid: ElkNode,
  offset: ReadonlyMap<string, Point>,
  edgeIdToIndex: ReadonlyMap<string, number>,
  reversedEdges: ReadonlySet<number>,
  request: RouteRequest,
  leafRects: readonly Rect[],
): Point[][] | null {
  const count = request.edges.length;
  if (count === 0) return [];
  const routes: (Point[] | null)[] = Array.from({ length: count }, () => null);
  const visit = (node: ElkNode): void => {
    for (const edge of node.edges ?? []) {
      const idx = edgeIdToIndex.get(edge.id);
      if (idx === undefined || !edge.sections?.length) continue;
      const containerId = (edge as { readonly container?: string }).container ?? node.id;
      const off = offset.get(containerId) ?? { x: 0, y: 0 };
      const pts: Point[] = [];
      for (const section of edge.sections) {
        const rawPoints = [section.startPoint, ...(section.bendPoints ?? []), section.endPoint];
        for (const raw of rawPoints) {
          pts.push({ x: Math.round(raw.x + off.x), y: Math.round(raw.y + off.y) });
        }
      }
      if (reversedEdges.has(idx)) pts.reverse();
      routes[idx] = simplifyPolyline(pts);
    }
    for (const child of node.children ?? []) visit(child);
  };
  visit(laid);
  const resolved: Point[][] = [];
  for (let i = 0; i < count; i++) {
    const pts = routes[i];
    if (!pts || pts.length < 2) return null;
    const edge = request.edges[i]!;
    const sourceRect = request.boxes[edge.source]!.rect;
    const targetRect = request.boxes[edge.target]!.rect;
    if (!pointOnRectBorder(pts[0]!, sourceRect) || !pointOnRectBorder(pts[pts.length - 1]!, targetRect)) {
      return null;
    }
    for (let s = 1; s < pts.length; s++) {
      const a = pts[s - 1]!;
      const b = pts[s]!;
      if (Math.abs(a.x - b.x) >= 1 && Math.abs(a.y - b.y) >= 1) return null;
      if (leafRects.some((r) => segmentCutsRectInterior(r, a, b, 1))) return null;
    }
    resolved.push(pts);
  }
  return straightenElkRoutes(resolved, request, leafRects);
}

function applyCenterPorts(graph: ElkNode): ElkNode {
  const leaves = new Set<string>();
  const collect = (node: ElkNode): void => {
    if (node.children?.length) node.children.forEach(collect);
    else leaves.add(node.id);
  };
  (graph.children ?? []).forEach(collect);
  const end = (id: string, port: "in" | "out"): string => (leaves.has(id) ? `${id}\u0000${port}` : id);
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
  return { ...visit(graph), edges: mapEdges(graph.edges) };
}

async function bestLayout(
  candidates: readonly LayoutCandidate[],
  request: (box: (id: string) => Rect) => RouteRequest,
): Promise<{ readonly box: (id: string) => Rect; readonly routes: Point[][] }> {
  const { ELK } = await loadDiagramTools();
  const elk = new ELK();
  interface Evaluated {
    readonly box: (id: string) => Rect;
    readonly req: RouteRequest;
    readonly leafRects: readonly Rect[];
    readonly width: number;
    readonly height: number;
    readonly elkRoutes: Point[][] | null;
    readonly elkCost: number;
    readonly quickRouteCost: number;
    readonly preferRouteEdges: boolean;
  }
  const tried: Evaluated[] = await Promise.all(
    candidates.map(async (candidate) => {
      const input = candidate.useCenterPorts ? applyCenterPorts(candidate.graph) : candidate.graph;
      const laid = await elk.layout(input);
      const at = new Map<string, Rect>();
      const offset = new Map<string, Point>([[laid.id, { x: 0, y: 0 }]]);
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
        offset.set(node.id, { x, y });
        for (const child of node.children ?? []) collect(child, x, y);
      };
      for (const child of laid.children ?? []) collect(child, 0, 0);
      const box = (id: string): Rect => {
        const r = at.get(id);
        if (!r) throw new Error(`ELK 没有布置 ${id}`);
        return r;
      };
      const req = request(box);
      const leafRects = req.boxes.filter((b) => b.kind === "node").map((b) => b.rect);
      const width = Math.max(1, laid.width ?? 1);
      const height = Math.max(1, laid.height ?? 1);
      if (req.edges.length === 0) {
        return {
          box,
          req,
          leafRects,
          width,
          height,
          elkRoutes: [],
          elkCost: 0,
          quickRouteCost: 0,
          preferRouteEdges: candidate.preferRouteEdges,
        };
      }
      const edgeIdToIndex = new Map(candidate.edgeIds.map((id, i) => [id, i]));
      const elkRoutes = candidate.useCenterPorts
        ? null
        : extractElkRoutes(laid, offset, edgeIdToIndex, candidate.reversedEdges, req, leafRects);
      const elkCost =
        elkRoutes !== null
          ? layoutScore(measureRouteMetrics(elkRoutes, leafRects, req.headers), width, height)
          : Infinity;
      let quickRouteCost = Infinity;
      if (candidate.preferRouteEdges || elkRoutes === null) {
        const quickRoutes = routeEdges(req, "quick");
        quickRouteCost = layoutScore(measureRouteMetrics(quickRoutes, leafRects, req.headers), width, height);
      }
      return {
        box,
        req,
        leafRects,
        width,
        height,
        elkRoutes,
        elkCost,
        quickRouteCost,
        preferRouteEdges: candidate.preferRouteEdges,
      };
    }),
  );

  if (tried[0]!.req.edges.length === 0) {
    return { box: tried[0]!.box, routes: [] };
  }

  let bestBox = tried[0]!.box;
  let bestRoutes: Point[][] | null = null;
  let bestCost = Infinity;

  for (const item of tried) {
    if (item.elkRoutes !== null && item.elkCost < bestCost) {
      bestCost = item.elkCost;
      bestBox = item.box;
      bestRoutes = item.elkRoutes;
    }
  }

  const routePool = tried
    .filter(
      (item) =>
        (item.preferRouteEdges || item.elkRoutes === null) &&
        (bestRoutes === null || item.req.edges.length <= 14 || item.quickRouteCost < bestCost * 1.4),
    )
    .sort((a, b) => a.quickRouteCost - b.quickRouteCost)
    .slice(0, 1);
  const topElk =
    tried[0]!.req.edges.length <= 14
      ? tried
          .filter((item) => item.elkRoutes !== null)
          .sort((a, b) => a.elkCost - b.elkCost)
          .slice(0, 1)
      : [];
  const toRefine = [...new Set([...routePool, ...topElk])];

  for (const item of toRefine) {
    const fullRoutes = routeEdges(item.req, "full");
    const cost = layoutScore(measureRouteMetrics(fullRoutes, item.leafRects, item.req.headers), item.width, item.height);
    if (cost < bestCost) {
      bestCost = cost;
      bestBox = item.box;
      bestRoutes = fullRoutes;
    }
  }

  if (bestRoutes === null) {
    const fallback = tried[0]!;
    return { box: fallback.box, routes: routeEdges(fallback.req, "full") };
  }
  return { box: bestBox, routes: bestRoutes };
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

function forwardFlowBackEdges(diagram: C4Diagram): ReadonlySet<number> {
  const leafIds = diagram.nodes.filter((n) => !n.boundary).map((n) => n.id);
  const inDeg = new Map<string, number>(leafIds.map((id) => [id, 0]));
  const outDeg = new Map<string, number>(leafIds.map((id) => [id, 0]));
  const adj = new Map<string, string[]>(leafIds.map((id) => [id, []]));
  for (const edge of diagram.edges) {
    inDeg.set(edge.target, (inDeg.get(edge.target) ?? 0) + 1);
    outDeg.set(edge.source, (outDeg.get(edge.source) ?? 0) + 1);
    adj.get(edge.source)?.push(edge.target);
  }
  const depth = new Map<string, number>();
  const bfsFrom = (seeds: readonly string[]): void => {
    const queue: string[] = [];
    for (const id of seeds) {
      if (!depth.has(id)) {
        depth.set(id, 0);
        queue.push(id);
      }
    }
    let head = 0;
    while (head < queue.length) {
      const u = queue[head++]!;
      const d = depth.get(u)!;
      for (const v of adj.get(u) ?? []) {
        if (!depth.has(v)) {
          depth.set(v, d + 1);
          queue.push(v);
        }
      }
    }
  };
  bfsFrom(
    diagram.nodes
      .filter((n) => !n.boundary && (n.kind === "person" || (inDeg.get(n.id) ?? 0) === 0))
      .map((n) => n.id),
  );
  while (depth.size < leafIds.length) {
    const unvisited = leafIds.filter((id) => !depth.has(id));
    unvisited.sort((a, b) => (inDeg.get(a) ?? 0) - (inDeg.get(b) ?? 0) || (outDeg.get(b) ?? 0) - (outDeg.get(a) ?? 0));
    bfsFrom([unvisited[0]!]);
  }
  const groupDepth = new Map<string, number>();
  for (const group of diagram.groups) {
    const ds = diagram.nodes.filter((n) => n.group === group.id).map((m) => depth.get(m.id) ?? 99);
    groupDepth.set(group.id, ds.length > 0 ? Math.min(...ds) : 99);
  }
  const nodeGroup = new Map(diagram.nodes.map((n) => [n.id, n.group]));
  const back = new Set<number>();
  for (const [index, edge] of diagram.edges.entries()) {
    const ds = depth.get(edge.source) ?? 99;
    const dt = depth.get(edge.target) ?? 99;
    const gs = nodeGroup.get(edge.source) ?? null;
    const gt = nodeGroup.get(edge.target) ?? null;
    const gds = gs !== null ? (groupDepth.get(gs) ?? 99) : ds;
    const gdt = gt !== null ? (groupDepth.get(gt) ?? 99) : dt;
    if ((gs !== null && gt !== null && gs !== gt && gds > gdt) || ds > dt) {
      back.add(index);
    }
  }
  return back;
}

interface C4GraphVariant {
  readonly direction: LayoutDirection;
  readonly strategy: PlacementStrategy;
  readonly layering: LayeringStrategy;
  readonly flipBackEdges: boolean;
  readonly feedbackEdges: boolean;
  readonly useCenterPorts: boolean;
  readonly preferRouteEdges: boolean;
}

function buildC4Graph(
  diagram: C4Diagram,
  tagsById: ReadonlyMap<string, readonly string[]>,
  variant: C4GraphVariant,
  backEdges: ReadonlySet<number>,
): LayoutCandidate {
  const dense = diagram.nodes.length >= 10 || diagram.edges.length > 12;
  const pad = dense ? 36 : 44;
  const spacing: Record<string, string> = {
    "elk.spacing.nodeNode": dense ? "56" : "72",
    "elk.spacing.componentComponent": dense ? "56" : "72",
    "elk.layered.spacing.nodeNodeBetweenLayers": dense ? "88" : "104",
    "elk.spacing.edgeNode": "24",
    "elk.spacing.edgeEdge": "18",
    "elk.layered.spacing.edgeNodeBetweenLayers": "24",
    "elk.layered.spacing.edgeEdgeBetweenLayers": "18",
    "elk.portAlignment.default": "DISTRIBUTED",
  };
  const strategyOptions: Record<string, string> = {
    "elk.layered.nodePlacement.strategy": variant.strategy,
    "elk.layered.layering.strategy": variant.layering,
    ...(variant.strategy === "BRANDES_KOEPF"
      ? {
          "elk.layered.nodePlacement.bk.fixedAlignment": "BALANCED",
          "elk.layered.nodePlacement.bk.edgeStraightening": "IMPROVE_STRAIGHTNESS",
        }
      : {}),
    ...(variant.feedbackEdges ? { "elk.layered.feedbackEdges": "true" } : {}),
  };
  const childrenOf = (frame: string | null): ElkNode[] => [
    ...diagram.groups
      .filter((group) => group.parent === frame)
      .map((group): ElkNode => {
        const header = groupHeaderRect(group.name, 0, 0);
        return {
          id: group.id,
          layoutOptions: {
            ...spacing,
            "elk.nodeSize.constraints": "MINIMUM_SIZE",
            "elk.nodeSize.minimum": `(${Math.ceil(header.width + 24)},0)`,
            "elk.padding": `[top=54,left=${pad},bottom=${pad},right=${pad}]`,
          },
          children: diagram.nodes.filter((node) => node.group === group.id).map(elkNode),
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
          ...spacing,
          ...partition,
          "elk.nodeSize.constraints": "MINIMUM_SIZE",
          "elk.nodeSize.minimum": minimum,
          "elk.padding": `[top=${topPad},left=${pad},bottom=${pad},right=${pad}]`,
        },
        children: childrenOf(node.id),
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
  const reversedEdges = variant.flipBackEdges ? backEdges : new Set<number>();
  const edgeIds = diagram.edges.map((_, index) => `edge${index}`);
  const edges: ElkExtendedEdge[] = diagram.edges.map((edge, index) =>
    reversedEdges.has(index)
      ? { id: edgeIds[index]!, sources: [edge.target], targets: [edge.source] }
      : { id: edgeIds[index]!, sources: [edge.source], targets: [edge.target] },
  );
  return {
    graph: {
      id: "root",
      layoutOptions: {
        "elk.algorithm": "layered",
        "elk.edgeRouting": "ORTHOGONAL",
        "elk.direction": variant.direction,
        "elk.hierarchyHandling": "INCLUDE_CHILDREN",
        "elk.partitioning.activate": "true",
        ...ELK_CROSSING_OPTIONS,
        ...strategyOptions,
        ...spacing,
        "elk.padding": "[top=12,left=12,bottom=12,right=12]",
      },
      children: childrenOf(null),
      edges,
    },
    edgeIds,
    reversedEdges,
    useCenterPorts: variant.useCenterPorts,
    preferRouteEdges: variant.preferRouteEdges,
  };
}

function buildC4Candidates(diagram: C4Diagram, tagsById: ReadonlyMap<string, readonly string[]>): LayoutCandidate[] {
  const backEdges = forwardFlowBackEdges(diagram);
  const hasBack = backEdges.size > 0;
  const variants: C4GraphVariant[] = [];
  const directions: readonly LayoutDirection[] = ["DOWN", "RIGHT"];
  const strategies: readonly PlacementStrategy[] = ["NETWORK_SIMPLEX", "BRANDES_KOEPF"];
  for (const direction of directions) {
    for (const strategy of strategies) {
      variants.push({
        direction,
        strategy,
        layering: "NETWORK_SIMPLEX",
        flipBackEdges: false,
        feedbackEdges: false,
        useCenterPorts: false,
        preferRouteEdges: false,
      });
      if (hasBack) {
        variants.push({
          direction,
          strategy,
          layering: "NETWORK_SIMPLEX",
          flipBackEdges: false,
          feedbackEdges: true,
          useCenterPorts: false,
          preferRouteEdges: false,
        });
        variants.push({
          direction,
          strategy,
          layering: "NETWORK_SIMPLEX",
          flipBackEdges: true,
          feedbackEdges: false,
          useCenterPorts: false,
          preferRouteEdges: false,
        });
      }
    }
  }
  if (diagram.edges.length <= 14) {
    for (const strategy of strategies) {
      variants.push({
        direction: "DOWN",
        strategy,
        layering: "NETWORK_SIMPLEX",
        flipBackEdges: false,
        feedbackEdges: false,
        useCenterPorts: true,
        preferRouteEdges: true,
      });
    }
  }
  return variants.map((variant) => buildC4Graph(diagram, tagsById, variant, backEdges));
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
  const { box, routes } = await bestLayout(
    buildC4Candidates(diagram, tagsById),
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
  const layerEdgeIds = layers.imports.map((_, index) => `import${index}`);
  const layerCandidates: LayoutCandidate[] = (["NETWORK_SIMPLEX", "BRANDES_KOEPF"] as const).flatMap((strategy) => {
    const strategyOptions: Record<string, string> = {
      "elk.layered.nodePlacement.strategy": strategy,
      ...(strategy === "BRANDES_KOEPF"
        ? {
            "elk.layered.nodePlacement.bk.fixedAlignment": "BALANCED",
            "elk.layered.nodePlacement.bk.edgeStraightening": "IMPROVE_STRAIGHTNESS",
          }
        : {}),
    };
    const graph: ElkNode = {
      id: "root",
      layoutOptions: {
        "elk.algorithm": "layered",
        "elk.direction": "DOWN",
        "elk.edgeRouting": "ORTHOGONAL",
        "elk.partitioning.activate": "true",
        "elk.separateConnectedComponents": "false",
        ...ELK_CROSSING_OPTIONS,
        ...strategyOptions,
        "elk.spacing.nodeNode": "48",
        "elk.layered.spacing.nodeNodeBetweenLayers": "104",
        "elk.spacing.edgeNode": "24",
        "elk.spacing.edgeEdge": "18",
        "elk.layered.spacing.edgeNodeBetweenLayers": "24",
        "elk.layered.spacing.edgeEdgeBetweenLayers": "18",
        "elk.padding": "[top=24,left=20,bottom=24,right=20]",
      },
      children: layers.modules.map((m) => ({
        id: m.module,
        width: LAYER_CARD_WIDTH,
        height: m.tier === "store" ? LAYER_STORE_HEIGHT : LAYER_CARD_HEIGHT,
        layoutOptions: { "elk.partitioning.partition": String(TIER_ORDER.indexOf(m.tier)) },
      })),
      edges: layers.imports.map((imp, index) => ({
        id: layerEdgeIds[index]!,
        sources: [imp.from],
        targets: [imp.to],
      })),
    };
    return [
      { graph, edgeIds: layerEdgeIds, reversedEdges: new Set<number>(), useCenterPorts: false, preferRouteEdges: false },
      { graph, edgeIds: layerEdgeIds, reversedEdges: new Set<number>(), useCenterPorts: true, preferRouteEdges: true },
    ];
  });
  const ids = layers.modules.map((m) => m.module);
  const { box, routes: rawRoutes } = await bestLayout(layerCandidates, (b) => ({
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
    const title = contractNames.get(m.module) ?? m.title;
    const summary = descriptionsByModule?.get(m.module)?.trim() ?? "";
    const isTheory = m.tier === "theory";
    const description =
      summary !== ""
        ? summary
        : m.title !== title && m.title !== m.element
          ? m.title
          : isTheory
            ? "纯 VDM-SL 领域理论"
            : `${TIER_META[m.tier].label}契约`;
    return {
      id: m.module,
      hitId: hitNodes[m.module] ?? `node-${safeId(m.module)}`,
      elementFqn: isTheory ? null : m.element,
      contractModule: m.module,
      title,
      kind: m.tier,
      kindLabel: TIER_META[m.tier].label,
      technology: null,
      description,
      tags: isTheory ? ["theory"] : ["contract", m.tier],
      groupName: TIER_META[m.tier].label,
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
