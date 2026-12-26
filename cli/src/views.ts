import type { C4View, Structure } from "./compile/likec4";

export function viewsOf(s: Structure, fqn: string): readonly C4View[] {
  return s.views.filter((v) => v.type === "element" && v.viewOf === fqn).sort((a, b) => a.id.localeCompare(b.id));
}

export function viewShowing(s: Structure, parent: string | null, fqn: string): C4View | null {
  if (parent === null) return s.views.find((v) => v.id === "index") ?? null;
  const views = viewsOf(s, parent);
  return views.find((v) => v.nodes.includes(fqn)) ?? views[0] ?? null;
}

export function parentViewOf(s: Structure, view: C4View): string | null {
  if (view.id === "index" || view.type !== "element") return null;
  let child = view.viewOf;
  while (child !== null) {
    const parent: string | null = s.elements.get(child)?.parent ?? null;
    if (parent === null) break;
    const shown = viewShowing(s, parent, child);
    if (shown !== null) return shown.id;
    child = parent;
  }
  return viewShowing(s, null, "")?.id ?? null;
}
