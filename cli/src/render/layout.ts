import { assertNever } from "../diag";
import { type LayAnswer, type LayBox, type LayEdge, type LayGraph, type LayHeader, type LayRequest, layGraphs } from "../native";
import type { C4Diagram, C4DiagramGroup, C4DiagramNode } from "./c4";
import { type LayersDiagram, type LayerModule, TIER_ORDER } from "./layers";
import { type Face, LABEL_CLEAR, PORT_PITCH, type Point, type Rect, portRoom } from "./route";

type Size = { readonly width: number; readonly height: number };
export type Grown = ReadonlyMap<string, Size>;

const ROOM_STEPS = 8, GROW_STEPS = 8;
const FACE_NAMES: { readonly [F in Face]: string } = { top: "top", right: "right", bottom: "bottom", left: "left" };

export interface Outline {
  readonly boxes: readonly LayBox[];
  readonly headers: readonly LayHeader[];
  readonly edges: LayRequest["edges"];
}

export interface Laid {
  readonly box: (id: string) => Rect;
  readonly routes: Point[][];
  readonly labels: (Rect | null)[];
  readonly grown: Grown;
}

export interface Subject {
  readonly edge: (index: number) => string;
  readonly remedy: string;
}

type Seated = Extract<LayAnswer, { readonly kind: "seated" }>;

export const LINE_APART = 4, SEEN_RUN = 8;

function touchingLength(routes: Seated["routes"]): number {
  const segments = routes.flatMap((route, edge) => route.slice(1).map((b, k) => {
    const a = route[k]!, upright = a[0] === b[0];
    const [at, from, to] = upright ? [a[0], a[1], b[1]] : [a[1], a[0], b[0]];
    return { edge, upright, at, lo: Math.min(from, to), hi: Math.max(from, to) };
  })).sort((p, q) => p.at - q.at);
  let length = 0;
  for (let k = 0; k < segments.length; k++) {
    const p = segments[k]!;
    for (let m = k + 1; m < segments.length && segments[m]!.at - p.at < LINE_APART; m++) {
      const q = segments[m]!, run = Math.min(p.hi, q.hi) - Math.max(p.lo, q.lo);
      if (q.edge !== p.edge && q.upright === p.upright && run >= SEEN_RUN) length += run;
    }
  }
  return length;
}

function laidOut({ rects, routes, labels }: Seated, grown: Grown): Laid {
  const rectOf = ([x, y, width, height]: readonly [number, number, number, number]): Rect => ({ x, y, width, height });
  const at = new Map(Object.entries(rects).map(([id, rect]) => [id, rectOf(rect)]));
  const box = (id: string): Rect => {
    const rect = at.get(id);
    if (rect === undefined) throw new Error(`layout did not place ${id}`);
    return rect;
  };
  return { box, routes: routes.map((route) => route.map(([x, y]) => ({ x, y }))), labels: labels.map((rect) => rect === null ? null : rectOf(rect)), grown };
}

export async function bestLayout(graphs: (room: number, grown: Grown) => readonly LayGraph[], outline: (grown: Grown) => Outline, sizes: readonly (Size | null)[], subject: Subject): Promise<Laid> {
  const step = (Math.max(0, ...sizes.map((size) => size?.height ?? 0)) + LABEL_CLEAR) / 2;
  const grown = new Map<string, Size>(), grows = new Map<string, number>();
  const labelSizes = sizes.map((size) => size === null ? null : [size.width, size.height] as const);
  let clearest: { readonly touching: number; readonly seated: Seated; readonly grown: Grown } | null = null;
  for (let attempt = 0; ; ) {
    const answer = await layGraphs({ graphs: graphs(attempt * step, grown), ...outline(grown), sizes: labelSizes });
    switch (answer.kind) {
      case "seated": {
        const touching = touchingLength(answer.routes);
        if (clearest === null || touching < clearest.touching) clearest = { touching, seated: answer, grown: new Map(grown) };
        if (clearest.touching === 0 || attempt === ROOM_STEPS) return laidOut(clearest.seated, clearest.grown);
        attempt++;
        break;
      }
      case "cramped":
        if (attempt === ROOM_STEPS) {
          if (clearest !== null) return laidOut(clearest.seated, clearest.grown);
          throw new Error(`diagram too large: label for edge ${subject.edge(answer.edge)} does not fit. ${subject.remedy}`);
        }
        attempt++;
        break;
      case "crowded": {
        const wide = answer.face === "top" || answer.face === "bottom", was = grown.get(answer.node) ?? { width: 0, height: 0 };
        const length = Math.max(answer.length + PORT_PITCH, portRoom(answer.ends), wide ? was.width : was.height);
        const count = (grows.get(answer.node) ?? 0) + 1;
        if (count > GROW_STEPS) {
          if (clearest !== null) return laidOut(clearest.seated, clearest.grown);
          throw new Error(`diagram too large: ${FACE_NAMES[answer.face]} side of ${answer.node} cannot fit ${answer.ends} edges. ${subject.remedy}`);
        }
        grows.set(answer.node, count);
        grown.set(answer.node, wide ? { width: length, height: was.height } : { width: was.width, height: length });
        break;
      }
      case "failed": throw new Error(`layout failed: ${answer.reason}`);
      default: return assertNever(answer);
    }
  }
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

export function c4Graph(diagram: C4Diagram, hierarchy: Hierarchy, geometry: C4Geometry, room: number, grown: Grown): LayGraph {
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
  const lifted = new Map<string | null, Map<string, LayEdge>>();
  for (const [index, edge] of diagram.edges.entries()) {
    if (hierarchy === "global") continue;
    const up = chain(edge.source), down = chain(edge.target);
    const common = up.find((c) => c !== edge.source && down.includes(c)) ?? null;
    const source = up[up.indexOf(common) - 1]!, target = down[down.indexOf(common) - 1]!;
    if (source === null || target === null || source === target) continue;
    const edges = lifted.get(common) ?? new Map<string, LayEdge>();
    if (!edges.has(`${source}\u0000${target}`)) edges.set(`${source}\u0000${target}`, { id: `edge${index}`, sources: [source], targets: [target] });
    lifted.set(common, edges);
  }
  const edgesIn = (frame: string | null): LayEdge[] => [...(lifted.get(frame)?.values() ?? [])];
  const childrenOf = (frame: string | null): LayGraph[] => [
    ...diagram.groups.filter((group) => group.parent === frame).map((group): LayGraph => ({
      id: group.id,
      layoutOptions: { ...own(group.id), ...spacing, "elk.nodeSize.constraints": "MINIMUM_SIZE", "elk.nodeSize.minimum": minimumOf(grown, group.id, geometry.groupMinWidth(group)), "elk.padding": `[top=${geometry.groupTopPad},left=${pad},bottom=${pad},right=${pad}]` },
      children: diagram.nodes.filter((node) => node.group === group.id).map(elkNode),
      edges: edgesIn(group.id),
    })),
    ...diagram.nodes.filter((node) => node.parent === frame && node.group === null).map(elkNode),
  ];
  function elkNode(node: C4DiagramNode): LayGraph {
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

export function layersGraph(diagram: LayersDiagram, size: (module: LayerModule) => Size, room: number, grown: Grown): LayGraph {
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
