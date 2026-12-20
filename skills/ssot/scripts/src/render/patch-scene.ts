import type { SceneEdgeDecor, SceneFrameDecor, SceneNodeDecor, ScenePatch } from "../viewer/types";
import type { C4DiagramGroup, C4DiagramNode } from "./c4";
import type { LayerModule } from "./layers";
import {
  type C4Plan,
  type LayersPlan,
  type LayersPlanCard,
  type PlanCard,
  type PlanEdge,
  type PlanFrame,
  type PlanGroup,
  PATCH_SLOT_GAP,
  c4CardSize,
  c4Depth,
  layerCardSize,
} from "./scene";

export type C4SideNode =
  | { readonly kind: "leaf"; readonly node: C4DiagramNode; readonly decor: SceneNodeDecor }
  | { readonly kind: "frame"; readonly node: C4DiagramNode; readonly decor: SceneFrameDecor };

export interface SideEdge {
  readonly unit: string;
  readonly source: string;
  readonly target: string;
  readonly decor: SceneEdgeDecor;
}

export interface C4Side {
  readonly nodes: readonly C4SideNode[];
  readonly edges: readonly SideEdge[];
}

export interface LayersSideModule {
  readonly module: LayerModule;
  readonly decor: SceneNodeDecor;
}

export interface LayersSide {
  readonly modules: readonly LayersSideModule[];
  readonly edges: readonly SideEdge[];
}

export interface UnitChange {
  readonly removed: ReadonlySet<string>;
  readonly added: ReadonlySet<string>;
}

type Side = "before" | "after";

const BEFORE = "~before";

const nodeUnit = (id: string): string => `node:${id}`;
const moduleUnit = (id: string): string => `module:${id}`;

const beforeCopy = <T extends { readonly id: string; readonly hitId: string }>(decor: T, id: string): T => ({
  ...decor,
  id,
  hitId: `${decor.hitId}--before`,
});

type Standing = "shared" | "split" | "slot" | "only";

function edgePlans(
  before: readonly SideEdge[],
  after: readonly SideEdge[],
  change: UnitChange,
  sceneId: (side: Side, id: string) => string,
  boxKey: (side: Side, id: string) => string,
): PlanEdge[] {
  const sameBoxes = (e: SideEdge): boolean =>
    boxKey("before", e.source) === boxKey("after", e.source) && boxKey("before", e.target) === boxKey("after", e.target);
  const touched = (unit: string): boolean => change.removed.has(unit) || change.added.has(unit);
  const plans: PlanEdge[] = [];
  for (const e of after) {
    const patch: ScenePatch | null = touched(e.unit) ? "added" : sameBoxes(e) ? null : "after";
    plans.push({
      decor: { ...e.decor, source: sceneId("after", e.source), target: sceneId("after", e.target) },
      source: boxKey("after", e.source),
      target: boxKey("after", e.target),
      patch,
    });
  }
  for (const e of before) {
    const removed = touched(e.unit);
    if (!removed && sameBoxes(e)) continue;
    plans.push({
      decor: { ...e.decor, hitId: `${e.decor.hitId}--before`, source: sceneId("before", e.source), target: sceneId("before", e.target) },
      source: boxKey("before", e.source),
      target: boxKey("before", e.target),
      patch: removed ? "removed" : "before",
    });
  }
  return plans;
}

export function mergedC4Plan(view: string, before: C4Side, after: C4Side, change: UnitChange): C4Plan {
  const nodesOf: Readonly<Record<Side, ReadonlyMap<string, C4SideNode>>> = {
    before: new Map(before.nodes.map((n) => [n.node.id, n])),
    after: new Map(after.nodes.map((n) => [n.node.id, n])),
  };
  const replaced = (id: string): boolean => change.removed.has(nodeUnit(id)) && change.added.has(nodeUnit(id));
  const standingMemo = new Map<string, Standing>();
  const layoutMemo = new Map<string, string>();

  const present = (side: Side, id: string): C4SideNode => {
    const found = nodesOf[side].get(id);
    if (found === undefined) throw new Error(`视图 ${view} 的${side === "before" ? "修改前" : "修改后"}没有 ${id}`);
    return found;
  };
  const groupName = (node: C4DiagramNode): string => {
    if (node.group === null) throw new Error(`视图 ${view} 的 ${node.id} 不在分组里`);
    return node.group.slice(`group:${node.parent ?? ""}:`.length);
  };
  const layoutParent = (side: Side, node: C4DiagramNode): string | null =>
    node.parent === null ? null : layoutId(side, node.parent);
  const layoutGroup = (side: Side, node: C4DiagramNode): string | null =>
    node.group === null ? null : `group:${layoutParent(side, node) ?? ""}:${groupName(node)}`;
  const sameContainer = (id: string): boolean => {
    const b = present("before", id).node, a = present("after", id).node;
    return layoutParent("before", b) === layoutParent("after", a) && layoutGroup("before", b) === layoutGroup("after", a);
  };
  function standing(id: string): Standing {
    const memo = standingMemo.get(id);
    if (memo !== undefined) return memo;
    const b = nodesOf.before.get(id), a = nodesOf.after.get(id);
    const result: Standing =
      b === undefined || a === undefined
        ? "only"
        : !sameContainer(id)
          ? "split"
          : !replaced(id)
            ? "shared"
            : b.kind === "leaf" && a.kind === "leaf"
              ? "slot"
              : b.kind === "frame" && a.kind === "frame"
                ? "shared"
                : "split";
    standingMemo.set(id, result);
    return result;
  }
  function layoutId(side: Side, id: string): string {
    const key = `${side}\u0000${id}`;
    const memo = layoutMemo.get(key);
    if (memo !== undefined) return memo;
    const result = side === "before" && standing(id) === "split" ? `${id}${BEFORE}` : id;
    layoutMemo.set(key, result);
    return result;
  }
  const sceneId = (side: Side, id: string): string => {
    if (side === "after") return id;
    switch (standing(id)) {
      case "only": return id;
      case "shared": return replaced(id) ? `${id}${BEFORE}` : id;
      case "slot":
      case "split":
        return `${id}${BEFORE}`;
    }
  };
  const boxKey = (side: Side, id: string): string =>
    present(side, id).kind === "frame" ? layoutId(side, id) : sceneId(side, id);
  const emitted = (side: Side, id: string): boolean => side === "after" || standing(id) === "only" || standing(id) !== "shared" || replaced(id);
  const nodePatch = (side: Side, id: string): ScenePatch | null => {
    if (standing(id) === "only") return side === "before" ? "removed" : "added";
    if (replaced(id)) return side === "before" ? "removed" : "added";
    return standing(id) === "shared" ? null : side;
  };

  const layoutNodes = new Map<string, C4DiagramNode>();
  const layoutGroups = new Map<string, C4DiagramGroup>();
  const groupSides = new Map<string, Set<Side>>();
  const cards: PlanCard[] = [];
  const frames: { readonly frame: PlanFrame; readonly side: Side }[] = [];
  const sides: readonly [Side, C4Side][] = [["after", after], ["before", before]];
  for (const [side, data] of sides) {
    for (const item of data.nodes) {
      const id = item.node.id;
      const parent = layoutParent(side, item.node);
      const group = layoutGroup(side, item.node);
      if (group !== null) {
        if (!layoutGroups.has(group)) layoutGroups.set(group, { id: group, name: groupName(item.node), parent });
        groupSides.set(group, (groupSides.get(group) ?? new Set<Side>()).add(side));
      }
      if (!emitted(side, id)) continue;
      const lid = layoutId(side, id);
      if (!layoutNodes.has(lid)) layoutNodes.set(lid, { ...item.node, id: lid, parent, group });
      const sid = sceneId(side, id);
      const patch = nodePatch(side, id);
      switch (item.kind) {
        case "leaf": {
          const size = c4CardSize(item.node.kind);
          const offsetX =
            side === "after" && standing(id) === "slot" ? c4CardSize(present("before", id).node.kind).width + PATCH_SLOT_GAP : 0;
          cards.push({ decor: sid === id ? item.decor : beforeCopy(item.decor, sid), layoutId: lid, offsetX, size, patch });
          break;
        }
        case "frame":
          frames.push({ frame: { decor: sid === id ? item.decor : beforeCopy(item.decor, sid), layoutId: lid, patch }, side });
          break;
      }
    }
  }
  const nodes = [...layoutNodes.values()];
  const depth = c4Depth(nodes);
  const sideRank = (side: Side): number => (side === "before" ? 0 : 1);
  const groups: PlanGroup[] = [...layoutGroups.values()].map((g) => {
    const seen = groupSides.get(g.id) ?? new Set<Side>();
    return { ...g, patch: seen.size === 2 ? null : seen.has("before") ? "before" : "after" };
  });
  return {
    view,
    layoutNodes: nodes,
    layoutGroups: [...layoutGroups.values()],
    cards,
    frames: [...frames]
      .sort((x, y) => depth(x.frame.layoutId) - depth(y.frame.layoutId) || sideRank(x.side) - sideRank(y.side))
      .map((f) => f.frame),
    groups,
    edges: edgePlans(before.edges, after.edges, change, sceneId, boxKey),
  };
}

export function mergedLayersPlan(before: LayersSide, after: LayersSide, change: UnitChange): LayersPlan {
  const beforeOf = new Map(before.modules.map((m) => [m.module.module, m]));
  const afterOf = new Map(after.modules.map((m) => [m.module.module, m]));
  const replaced = (id: string): boolean => change.removed.has(moduleUnit(id)) && change.added.has(moduleUnit(id));
  const standing = (id: string): Standing => {
    const b = beforeOf.get(id), a = afterOf.get(id);
    if (b === undefined || a === undefined) return "only";
    if (!replaced(id)) return "shared";
    return b.module.tier === a.module.tier ? "slot" : "split";
  };
  const sceneId = (side: Side, id: string): string =>
    side === "after" || standing(id) === "only" || standing(id) === "shared" ? id : `${id}${BEFORE}`;
  const layoutId = (side: Side, id: string): string => (side === "before" && standing(id) === "split" ? `${id}${BEFORE}` : id);
  const cards: LayersPlanCard[] = [];
  const sides: readonly [Side, LayersSide][] = [["after", after], ["before", before]];
  for (const [side, data] of sides) {
    for (const item of data.modules) {
      const id = item.module.module;
      if (side === "before" && standing(id) === "shared") continue;
      const sid = sceneId(side, id);
      const before = beforeOf.get(id);
      cards.push({
        decor: sid === id ? item.decor : beforeCopy(item.decor, sid),
        layoutId: layoutId(side, id),
        offsetX: side === "after" && standing(id) === "slot" && before !== undefined ? layerCardSize(before.module.tier).width + PATCH_SLOT_GAP : 0,
        size: layerCardSize(item.module.tier),
        tier: item.module.tier,
        patch: standing(id) === "shared" ? null : side === "before" ? "removed" : "added",
      });
    }
  }
  return { cards, edges: edgePlans(before.edges, after.edges, change, sceneId, sceneId) };
}
