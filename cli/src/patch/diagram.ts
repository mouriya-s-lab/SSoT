import { assertNever } from "../diag";
import { type JsonLike, sha256Version, toJson } from "../json";
import type { SiteDiagram } from "../site";
import type { SceneEdge, SceneEdgeDecor, SceneFrame, SceneFrameDecor, SceneNode, SceneNodeDecor, SpatialScene, WorkbenchModel } from "../viewer/types";
import type { TriStateUnits } from "./decode";
import { type Unit, modelUnits, pageModelOf, pageObject } from "./units";

export const nodeDecorOf = ({ x: _x, y: _y, width: _w, height: _h, patch: _p, ...decor }: SceneNode): SceneNodeDecor => decor;

export const frameDecorOf = ({ x: _x, y: _y, width: _w, height: _h, headerRect: _r, patch: _p, ...decor }: SceneFrame): SceneFrameDecor => decor;

export const edgeDecorOf = ({ index: _i, points: _pts, pathD: _d, labelRect: _l, labelPin: _a, patch: _p, ...decor }: SceneEdge): SceneEdgeDecor => decor;

const unit = (id: string, value: unknown, shown: unknown): Unit => ({
  id,
  value: toJson(value, id),
  fingerprint: sha256Version(toJson(shown, id)),
});

function numbered(ids: readonly string[]): string[] {
  const seen = new Map<string, number>();
  return ids.map((base) => {
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return n === 1 ? base : `${base}#${n}`;
  });
}

function sceneOf(d: SiteDiagram): SpatialScene {
  if (d.scene === undefined || d.scene === null) throw new Error(`diagram ${d.id} has no scene`);
  return d.scene;
}

export function diagramUnits(d: SiteDiagram, wb: WorkbenchModel): readonly Unit[] {
  const projection = d.projection;
  switch (projection.kind) {
    case "c4": {
      const scene = sceneOf(d);
      const leaves = new Map(scene.nodes.map((n) => [n.id, n]));
      const frames = new Map(scene.frames.map((f) => [f.id, f]));
      const nodes = projection.diagram.nodes.map((node) => {
        const leaf = leaves.get(node.id);
        const frame = frames.get(node.id);
        const item = node.boundary ? (frame === undefined ? undefined : frameDecorOf(frame)) : (leaf === undefined ? undefined : nodeDecorOf(leaf));
        if (item === undefined) throw new Error(`diagram ${d.id} scene is missing ${node.id}`);
        return unit(`node:${node.id}`, { projection: node, item }, { node, tags: item.tags });
      });
      const ids = numbered(projection.diagram.edges.map((e) => `edge:${e.source}->${e.target}`));
      const edges = projection.diagram.edges.map((edge, index) => {
        const placed = scene.edges[index];
        if (placed === undefined) throw new Error(`diagram ${d.id} scene is missing edge #${index + 1}`);
        const item = edgeDecorOf(placed);
        const shape = { source: edge.source, target: edge.target, label: edge.label };
        return unit(ids[index]!, { projection: shape, item }, { ...shape, dashed: item.dashed, isLowerRefinement: item.isLowerRefinement });
      });
      return [...nodes, ...edges];
    }
    case "layers": {
      const scene = sceneOf(d);
      const placed = new Map(scene.nodes.map((n) => [n.id, n]));
      const modules = projection.diagram.modules.map((module) => {
        const node = placed.get(module.module);
        if (node === undefined) throw new Error(`layers scene is missing ${module.module}`);
        const item = nodeDecorOf(node);
        return unit(`module:${module.module}`, { projection: module, item }, { module, title: item.title, description: item.description });
      });
      const ids = numbered(projection.diagram.imports.map((i) => `import:${i.from}->${i.to}`));
      const imports = projection.diagram.imports.map((imp, index) => {
        const edge = scene.edges[index];
        if (edge === undefined) throw new Error(`layers scene is missing dependency #${index + 1}`);
        return unit(ids[index]!, { projection: imp, item: edgeDecorOf(edge) }, { import: imp });
      });
      return [...modules, ...imports];
    }
    case "page": {
      const page = pageModelOf(d.kind);
      if (page === null) throw new Error(`diagram ${d.id} is not a page`);
      const model = pageObject(page, d.id, wb);
      return model === null ? [] : modelUnits(page, model);
    }
    default:
      return assertNever(projection);
  }
}

export interface DiagramMeta {
  readonly kind: SiteDiagram["kind"];
  readonly title: string;
  readonly description: string;
  readonly parent: string | null;
  readonly c4Level: SiteDiagram["c4Level"] | null;
  readonly viewOfFqn: string | null;
}

export const metaOf = (d: SiteDiagram): DiagramMeta => ({
  kind: d.kind,
  title: d.title,
  description: d.description,
  parent: d.parent,
  c4Level: d.c4Level ?? null,
  viewOfFqn: d.viewOfFqn ?? null,
});

export function siteFingerprint(units: ReadonlyMap<string, readonly Unit[]>): string {
  const shown: Record<string, JsonLike> = {};
  for (const [id, list] of [...units.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    shown[id] = list.map((u) => [u.id, u.fingerprint]);
  }
  return sha256Version(shown);
}

export function diffDiagramUnits(
  before: readonly Unit[] | undefined,
  after: readonly Unit[] | undefined,
): TriStateUnits {
  const old = new Map((before ?? []).map((u) => [u.id, u.fingerprint]));
  const now = new Map((after ?? []).map((u) => [u.id, u.fingerprint]));
  const removed: string[] = [];
  const added: string[] = [];
  const changed: string[] = [];
  for (const [id, fp] of old) {
    const next = now.get(id);
    if (next === undefined) removed.push(id);
    else if (next !== fp) changed.push(id);
  }
  for (const id of now.keys()) {
    if (!old.has(id)) added.push(id);
  }
  return { removed, added, changed };
}
