import type { C4View, Structure } from "./compile/likec4";
import { within } from "./model";
import { viewShowing, viewsOf } from "./views";

export type Leaf = "ssot-requirement" | "ssot-write-level" | "ssot-write-deploy" | "ssot-write-theory" | "ssot-write-contract" | "ssot-write-behavior";

export interface Slice {
  readonly skill: Leaf;
  readonly target: string;
}

const levelSlice = (target: string): Slice => ({ skill: "ssot-write-level", target });

export function ownLevelSlice(s: Structure, fqn: string): Slice {
  return levelSlice(viewsOf(s, fqn)[0]?.id ?? fqn);
}

export function elementSlice(s: Structure, fqn: string): Slice {
  const parent = s.elements.get(fqn)?.parent ?? null;
  return levelSlice(viewShowing(s, parent, fqn)?.id ?? parent ?? "index");
}

export function commonParent(a: string, b: string): string | null {
  const pa = a.split(".");
  const pb = b.split(".");
  let n = 0;
  while (n < pa.length - 1 && n < pb.length - 1 && pa[n] === pb[n]) n++;
  return n === 0 ? null : pa.slice(0, n).join(".");
}

export function relationSlice(s: Structure, source: string, target: string): Slice {
  const parent = commonParent(source, target);
  if (parent === null) return levelSlice("index");
  const ids = new Set(s.relations.filter((r) => r.source === source && r.target === target).map((r) => r.id));
  const draws = (v: C4View): boolean => v.edges.some((e) => e.relations.some((id) => ids.has(id)));
  const shows = (v: C4View): boolean => [source, target].every((end) => v.nodes.some((n) => n !== parent && within(n, parent) && within(end, n)));
  const views = viewsOf(s, parent);
  return levelSlice((views.find(draws) ?? views.find(shows) ?? views[0])?.id ?? parent);
}

export function viewSlice(s: Structure, id: string): Slice {
  return s.views.find((v) => v.id === id)?.type === "deployment" ? { skill: "ssot-write-deploy", target: id } : levelSlice(id);
}

export function deploymentSlice(s: Structure, id: string): Slice {
  let current = id;
  for (;;) {
    let view: C4View | undefined;
    for (const v of s.views) {
      if (!v.declared || !v.deployment?.placements.some((p) => p.id === current)) continue;
      const at = v.at;
      const first = view?.at;
      if (!first || (at && (at.file.localeCompare(first.file) || at.line - first.line || at.col - first.col) < 0)) view = v;
    }
    if (view) return { skill: "ssot-write-deploy", target: view.id };
    const parent = s.deployments.get(current)?.parent;
    if (!parent) return { skill: "ssot-write-deploy", target: current };
    current = parent;
  }
}

export const requirementSlice = (id: string): Slice => ({ skill: "ssot-requirement", target: id });
export const theorySlice = (module: string): Slice => ({ skill: "ssot-write-theory", target: module });
export const contractSlice = (fqn: string): Slice => ({ skill: "ssot-write-contract", target: fqn });
export const behaviorSlice = (module: string): Slice => ({ skill: "ssot-write-behavior", target: module });
