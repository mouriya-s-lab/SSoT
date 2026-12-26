import type { C4Element, C4View, C4ViewEdge, Structure } from "../compile/likec4";
import { assertNever } from "../diag";
import { TAG_EXTERNAL, hasTag, isExternal, parseElementKind } from "../model";

export type C4NodeKind = "person" | "system" | "external" | "container" | "store" | "component" | "deploymentNode";
export type ExternalPartKind = Extract<C4NodeKind, "container" | "store" | "component">;

export function externalPartKind(kind: C4NodeKind, external: boolean): ExternalPartKind | null {
  return external && (kind === "container" || kind === "store" || kind === "component") ? kind : null;
}

export interface C4DiagramNode {
  readonly id: string;
  readonly element: string | null;
  readonly title: string;
  readonly kind: C4NodeKind;
  readonly external: boolean;
  readonly technology: string | null;
  readonly icon: string | null;
  readonly tags: readonly string[];
  readonly description: string;
  readonly parent: string | null;
  readonly group: string | null;
  readonly boundary: boolean;
}

export interface C4DiagramGroup {
  readonly id: string;
  readonly name: string;
  readonly parent: string | null;
}

export interface C4Diagram {
  readonly view: string;
  readonly title: string;
  readonly description: string;
  readonly nodes: readonly C4DiagramNode[];
  readonly groups: readonly C4DiagramGroup[];
  readonly edges: readonly C4ViewEdge[];
}

function nodeKind(e: C4Element): C4NodeKind {
  const kind = parseElementKind(e.kind);
  if (kind === null) throw new Error(`element ${e.fqn} has unsupported kind '${e.kind}'; run 'ssot check' first`);
  switch (kind) {
    case "actor": return "person";
    case "system": return hasTag(e, TAG_EXTERNAL) ? "external" : "system";
    case "container": return "container";
    case "store": return "store";
    case "component": return "component";
    default: return assertNever(kind);
  }
}

function groupName(e: C4Element): string | null {
  const value = e.metadata["group"];
  if (value === undefined) return null;
  if (typeof value !== "string") throw new Error(`element ${e.fqn} metadata group must be a single group name; run 'ssot check' first`);
  return value;
}

export function projectC4View(s: Structure, view: C4View): C4Diagram {
  if (view.type !== "element") throw new Error(`view ${view.id} is not an element view`);
  const visible = new Set(view.nodes);
  const element = (fqn: string): C4Element => {
    const e = s.elements.get(fqn);
    if (!e) throw new Error(`view ${view.id} references nonexistent element ${fqn}`);
    return e;
  };
  const visibleParent = (fqn: string): string | null => {
    let p = element(fqn).parent;
    while (p !== null && !visible.has(p)) p = element(p).parent;
    return p;
  };
  const parents = new Map(view.nodes.map((fqn) => [fqn, visibleParent(fqn)]));
  const withChildren = new Set([...parents.values()].filter((p): p is string => p !== null));
  const groups = new Map<string, C4DiagramGroup>();
  const nodes = view.nodes.map((fqn): C4DiagramNode => {
    const e = element(fqn), parent = parents.get(fqn) ?? null, name = groupName(e);
    let group: string | null = null;
    if (name !== null) {
      group = `group:${parent ?? ""}:${name}`;
      if (!groups.has(group)) groups.set(group, { id: group, name, parent });
    }
    return { id: fqn, element: fqn, title: e.title, kind: nodeKind(e), external: isExternal(s, fqn), technology: e.technology, icon: e.icon, tags: [], description: e.description, parent, group, boundary: withChildren.has(fqn) };
  });
  return {
    view: view.id,
    title: view.title ?? view.id,
    description: view.description,
    nodes,
    groups: [...groups.values()],
    edges: view.edges,
  };
}

export function projectDeploymentView(s: Structure, view: C4View): C4Diagram {
  if (view.deployment === null) throw new Error(`view ${view.id} is not a deployment view`);
  const placements = view.deployment.placements;
  const visible = new Set(placements.map((p) => p.id));
  const withChildren = new Set(placements.flatMap((p) => p.parent !== null && visible.has(p.parent) ? [p.parent] : []));
  const nodes = placements.map((p): C4DiagramNode => {
    const parent = p.parent !== null && visible.has(p.parent) ? p.parent : null;
    switch (p.kind) {
      case "node":
        return { id: p.id, element: null, title: p.title, kind: "deploymentNode", external: false, technology: p.nodeKind, icon: p.icon, tags: p.tags, description: p.description, parent, group: null, boundary: withChildren.has(p.id) };
      case "instance": {
        const e = s.elements.get(p.element);
        if (!e) throw new Error(`deployment instance ${p.id} references nonexistent element ${p.element}`);
        return { id: p.id, element: p.element, title: p.title, kind: nodeKind(e), external: isExternal(s, p.element), technology: p.technology, icon: e.icon, tags: [], description: p.description, parent, group: null, boundary: false };
      }
      default: return assertNever(p);
    }
  });
  return { view: view.id, title: view.title ?? view.id, description: view.description, nodes, groups: [], edges: view.deployment.edges };
}
