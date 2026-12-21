import { assertNever } from "../diag";
import type { JsonLike } from "../json";
import type { Locale } from "../locale";
import type { C4Diagram, C4DiagramGroup } from "../render/c4";
import type { LayersDiagram } from "../render/layers";
import { c4Svg, layersSvg } from "../render/svg";
import { type C4Side, type C4SideNode, type LayersSide, type SideEdge, type UnitChange, mergedC4Plan, mergedLayersPlan } from "../render/patch-scene";
import { placeC4, placeLayers } from "../render/scene";
import type { SiteDiagram } from "../site";
import type { PatchedPage, PatchState, SpatialScene, WorkbenchModel } from "../viewer/types";
import { PatchDecodeError, c4Node, edgeDecor, frameDecor, layerImport, layerModule, nodeDecor, object, text } from "./decode";
import { diagramUnits, siteFingerprint } from "./diagram";
import type { PatchDiagram, PatchFile, PatchRead } from "./file";
import { type Placed, composeModel, pageModelOf } from "./units";
import type { Unit } from "./units";

export interface PatchedSite {
  readonly diagrams: readonly SiteDiagram[];
  readonly patch: PatchState | null;
}

interface SideUnit {
  readonly id: string;
  readonly value: JsonLike;
}

function sides(p: PatchDiagram, current: readonly Unit[]): { readonly before: readonly SideUnit[]; readonly after: readonly SideUnit[] } {
  const now = new Map(current.map((u) => [u.id, u.value]));
  const before = p.order.map((id): SideUnit => {
    const value = p.before.get(id) ?? now.get(id);
    if (value === undefined) throw new PatchDecodeError(`差异快照的单元 ${id} 在修改前与当前设计里都找不到`);
    return { id, value };
  });
  return { before, after: current.map((u) => ({ id: u.id, value: u.value })) };
}

const projectionOf = (value: JsonLike, at: string): JsonLike | undefined => object(value, at)["projection"];
const itemOf = (value: JsonLike, at: string): JsonLike | undefined => object(value, at)["item"];

function c4SideOf(units: readonly SideUnit[]): C4Side {
  const nodes: C4SideNode[] = [];
  const edges: SideEdge[] = [];
  for (const u of units) {
    if (u.id.startsWith("node:")) {
      const node = c4Node(projectionOf(u.value, u.id), `${u.id}.projection`);
      nodes.push(
        node.boundary
          ? { kind: "frame", node, decor: frameDecor(itemOf(u.value, u.id), `${u.id}.item`) }
          : { kind: "leaf", node, decor: nodeDecor(itemOf(u.value, u.id), `${u.id}.item`) },
      );
    } else if (u.id.startsWith("edge:")) {
      const shape = object(projectionOf(u.value, u.id), `${u.id}.projection`);
      edges.push({
        unit: u.id,
        source: text(shape, "source", u.id),
        target: text(shape, "target", u.id),
        decor: edgeDecor(itemOf(u.value, u.id), `${u.id}.item`),
      });
    } else {
      throw new PatchDecodeError(`视图不认识单元 ${u.id}`);
    }
  }
  return { nodes, edges };
}

function layersSideOf(units: readonly SideUnit[]): LayersSide & { readonly diagram: LayersDiagram } {
  const modules: LayersSide["modules"][number][] = [];
  const edges: SideEdge[] = [];
  const imports: LayersDiagram["imports"][number][] = [];
  for (const u of units) {
    if (u.id.startsWith("module:")) {
      modules.push({ module: layerModule(projectionOf(u.value, u.id), `${u.id}.projection`), decor: nodeDecor(itemOf(u.value, u.id), `${u.id}.item`) });
    } else if (u.id.startsWith("import:")) {
      const imp = layerImport(projectionOf(u.value, u.id), `${u.id}.projection`);
      imports.push(imp);
      edges.push({ unit: u.id, source: imp.from, target: imp.to, decor: edgeDecor(itemOf(u.value, u.id), `${u.id}.item`) });
    } else {
      throw new PatchDecodeError(`分层图不认识单元 ${u.id}`);
    }
  }
  return { modules, edges, diagram: { modules: modules.map((m) => m.module), imports } };
}

function c4DiagramOf(view: string, p: PatchDiagram, side: C4Side): C4Diagram {
  const groups = new Map<string, C4DiagramGroup>();
  for (const { node } of side.nodes) {
    if (node.group === null) continue;
    groups.set(node.group, { id: node.group, name: node.group.slice(`group:${node.parent ?? ""}:`.length), parent: node.parent });
  }
  return {
    view,
    title: p.meta.title,
    description: p.meta.description,
    nodes: side.nodes.map((n) => n.node),
    groups: [...groups.values()],
    edges: side.edges.map((e) => ({ source: e.source, target: e.target, label: e.decor.label, relations: e.decor.relationIds })),
  };
}

export function bothOrder(p: PatchDiagram, current: readonly Unit[]): readonly { readonly id: string; readonly side: "before" | "after" }[] {
  const pureRemoved = new Set(p.removed);
  const changed = new Set(p.changed);
  const oldIndex = new Map(p.order.map((id, k) => [id, k]));
  const pending = p.order.filter((id) => pureRemoved.has(id));
  const out: { id: string; side: "before" | "after" }[] = [];
  const flushBefore = (limit: number): void => {
    while (pending.length > 0 && (oldIndex.get(pending[0]!) ?? 0) < limit) out.push({ id: pending.shift()!, side: "before" });
  };
  for (const u of current) {
    const at = oldIndex.get(u.id);
    if (at !== undefined) flushBefore(at);
    if (changed.has(u.id)) out.push({ id: u.id, side: "before" });
    out.push({ id: u.id, side: "after" });
  }
  flushBefore(Number.POSITIVE_INFINITY);
  return out;
}

function pageModels(d: { readonly id: string; readonly kind: SiteDiagram["kind"] }, p: PatchDiagram, current: readonly Unit[]): PatchedPage["models"] {
  const page = pageModelOf(d.kind);
  if (page === null) throw new PatchDecodeError(`图 ${d.id} 不是页面`);
  const beforeMarked = new Set([...p.removed, ...p.changed]);
  const afterMarked = new Set([...p.added, ...p.changed]);
  const now = new Map(current.map((u) => [u.id, u.value]));
  const before = sides(p, current).before;
  const valueOf = (id: string, side: "before" | "after"): JsonLike => {
    const v = side === "before" ? (p.before.get(id) ?? now.get(id)) : now.get(id);
    if (v === undefined) throw new PatchDecodeError(`差异快照的单元 ${id} 找不到`);
    return v;
  };
  const beforePlaced: Placed[] = before.map((u) => ({ id: u.id, value: u.value, mark: beforeMarked.has(u.id) ? "removed" : null }));
  const afterPlaced: Placed[] = current.map((u) => ({ id: u.id, value: u.value, mark: afterMarked.has(u.id) ? "added" : null }));
  const bothPlaced: Placed[] = bothOrder(p, current).map(({ id, side }) => ({
    id,
    value: valueOf(id, side),
    mark: side === "before" ? (beforeMarked.has(id) ? "removed" : null) : afterMarked.has(id) ? "added" : null,
  }));
  return { before: composeModel(page, beforePlaced), after: composeModel(page, afterPlaced), both: composeModel(page, bothPlaced) };
}

const GHOST_HTML = { width: 0, height: 0, html: "", body: "" };

async function patchDiagram(
  id: string,
  p: PatchDiagram,
  current: SiteDiagram | undefined,
  units: readonly Unit[],
  locale: Locale,
): Promise<{ readonly diagram: SiteDiagram; readonly page: PatchedPage }> {
  const change: UnitChange = {
    removed: new Set([...p.removed, ...p.changed]),
    added: new Set([...p.added, ...p.changed]),
  };
  const { before, after } = sides(p, units);
  const missing = current === undefined ? "after" : p.order.length === 0 ? "before" : null;
  const base = (content: SiteDiagram["content"], scene: SpatialScene | null, projection: SiteDiagram["projection"]): SiteDiagram => ({
    id,
    file: `${id.replaceAll(":", "-")}.png`,
    kind: p.meta.kind,
    c4Level: p.meta.c4Level,
    viewOfFqn: p.meta.viewOfFqn,
    title: p.meta.title,
    description: p.meta.description,
    parent: p.meta.parent,
    content,
    scene,
    projection,
    nodes: [],
    edges: [],
  });
  switch (p.meta.kind) {
    case "view":
    case "deployment": {
      const b = c4SideOf(before), a = c4SideOf(after);
      const scene = await placeC4(locale, mergedC4Plan(id, b, a, change));
      if (current !== undefined) return { diagram: { ...current, scene }, page: { missing, models: null } };
      const old = c4DiagramOf(id, p, b);
      const svg = await c4Svg(old, new Map(), undefined, locale);
      return { diagram: base({ kind: "svg", svg }, scene, { kind: "c4", diagram: old }), page: { missing, models: null } };
    }
    case "layers": {
      const b = layersSideOf(before), a = layersSideOf(after);
      const scene = await placeLayers(locale, mergedLayersPlan(b, a, change));
      if (current !== undefined) return { diagram: { ...current, scene }, page: { missing, models: null } };
      const svg = await layersSvg(b.diagram, new Map(), new Map(), locale);
      return { diagram: base({ kind: "svg", svg }, scene, { kind: "layers", diagram: b.diagram }), page: { missing, models: null } };
    }
    case "contract":
    case "theory":
    case "examples":
    case "wirings":
    case "wiring":
    case "trace": {
      const models = pageModels({ id, kind: p.meta.kind }, p, units);
      return { diagram: current ?? base({ kind: "html", html: GHOST_HTML }, null, { kind: "page" }), page: { missing, models } };
    }
    default:
      return assertNever(p.meta.kind);
  }
}

export function siteUnits(diagrams: readonly SiteDiagram[], wb: WorkbenchModel): Map<string, readonly Unit[]> {
  return new Map(diagrams.map((d) => [d.id, diagramUnits(d, wb)]));
}

export async function applyPatch(diagrams: readonly SiteDiagram[], wb: WorkbenchModel, read: PatchRead, locale: Locale): Promise<PatchedSite> {
  switch (read.kind) {
    case "absent":
      return { diagrams, patch: null };
    case "invalid":
      return { diagrams, patch: { kind: "invalid", message: read.message } };
    case "ok":
      break;
    default:
      return assertNever(read);
  }
  const file: PatchFile = read.file;
  const units = siteUnits(diagrams, wb);
  if (siteFingerprint(units) !== file.fingerprint) return { diagrams, patch: { kind: "stale", base: file.base, head: file.head } };
  try {
    const byId = new Map(diagrams.map((d) => [d.id, d]));
    const patched = new Map<string, SiteDiagram>();
    const ghosts: SiteDiagram[] = [];
    const pages: Record<string, PatchedPage> = {};
    for (const [id, p] of file.diagrams) {
      const current = byId.get(id);
      const { diagram, page } = await patchDiagram(id, p, current, units.get(id) ?? [], locale);
      pages[id] = page;
      if (current === undefined) ghosts.push(diagram);
      else patched.set(id, diagram);
    }
    return {
      diagrams: [...diagrams.map((d) => patched.get(d.id) ?? d), ...ghosts],
      patch: { kind: "ok", base: file.base, head: file.head, diagrams: pages },
    };
  } catch (e) {
    if (e instanceof PatchDecodeError) return { diagrams, patch: { kind: "invalid", message: `差异快照内容错误：${e.message}` } };
    throw e;
  }
}
