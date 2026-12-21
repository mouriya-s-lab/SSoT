import type { C4View, Structure } from "./compile/likec4";

export type Leaf = "ssot-requirement" | "ssot-write-level" | "ssot-write-deploy" | "ssot-write-theory" | "ssot-write-contract" | "ssot-write-behavior";

export interface Slice {
  readonly skill: Leaf;
  readonly target: string;
}

export function levelTarget(s: Structure, parent: string | null): string {
  if (parent === null) return "index";
  return s.views.find((v) => v.type === "element" && v.viewOf === parent)?.id ?? parent;
}

export const levelScope = levelTarget;

export function elementSlice(s: Structure, fqn: string): Slice {
  return { skill: "ssot-write-level", target: levelTarget(s, s.elements.get(fqn)?.parent ?? null) };
}

export function commonParent(a: string, b: string): string | null {
  const pa = a.split(".");
  const pb = b.split(".");
  let n = 0;
  while (n < pa.length - 1 && n < pb.length - 1 && pa[n] === pb[n]) n++;
  return n === 0 ? null : pa.slice(0, n).join(".");
}

export function relationSlice(s: Structure, source: string, target: string): Slice {
  return { skill: "ssot-write-level", target: levelTarget(s, commonParent(source, target)) };
}

export function viewSlice(s: Structure, id: string): Slice {
  const v = s.views.find((x) => x.id === id);
  if (v?.type === "deployment") return { skill: "ssot-write-deploy", target: id };
  return { skill: "ssot-write-level", target: v?.viewOf ? levelTarget(s, v.viewOf) : id };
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
