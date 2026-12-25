import type { C4View, Structure } from "./compile/likec4";
import { type Diagnostic, type Subject, assertNever } from "./diag";
import { viewsOf } from "./views";

export type Scope =
  | { readonly kind: "all" }
  | { readonly kind: "view"; readonly id: string; readonly nodes: ReadonlySet<string>; readonly siblings: { readonly box: string; readonly draw: ReadonlySet<string> } | null };

const pairKey = (source: string, target: string): string => `${source} -> ${target}`;

function drawnPairs(s: Structure, views: readonly C4View[]): Set<string> {
  const ids = new Set(views.flatMap((v) => v.edges.flatMap((e) => e.relations)));
  return new Set(s.relations.filter((r) => ids.has(r.id)).map((r) => pairKey(r.source, r.target)));
}

export function resolveScope(s: Structure, viewId: string | null): Scope | { kind: "unknown"; id: string } {
  if (viewId === null) return { kind: "all" };
  const v = s.views.find((x) => x.id === viewId && x.type === "element");
  if (v === undefined) return { kind: "unknown", id: viewId };
  const nodes = new Set(v.nodes);
  const others = v.viewOf === null ? [] : viewsOf(s, v.viewOf).filter((x) => x.id !== v.id);
  if (v.viewOf === null || others.length === 0) return { kind: "view", id: v.id, nodes, siblings: null };
  const own = drawnPairs(s, [v]);
  return { kind: "view", id: v.id, nodes, siblings: { box: v.viewOf, draw: new Set([...drawnPairs(s, others)].filter((p) => !own.has(p))) } };
}

function shownAs(nodes: ReadonlySet<string>, fqn: string): string | null {
  let best: string | null = null;
  for (const n of nodes) if ((fqn === n || fqn.startsWith(`${n}.`)) && (best === null || n.length > best.length)) best = n;
  return best;
}

export function inScope(scope: Scope, subject: Subject): boolean {
  if (scope.kind === "all") return true;
  switch (subject.kind) {
    case "global":
      return true;
    case "element":
      return scope.nodes.has(subject.fqn);
    case "elements":
    case "behavior":
    case "theory":
      return subject.fqns.some((f) => scope.nodes.has(f));
    case "relation": {
      const a = shownAs(scope.nodes, subject.source);
      const b = shownAs(scope.nodes, subject.target);
      if (a === null || b === null || a === b) return false;
      return scope.siblings === null || (a !== scope.siblings.box && b !== scope.siblings.box && !scope.siblings.draw.has(pairKey(subject.source, subject.target)));
    }
    case "view":
      return subject.id === scope.id;
    default:
      return assertNever(subject);
  }
}

export function partition(scope: Scope, ds: readonly Diagnostic[]): { readonly shown: Diagnostic[]; readonly hidden: number } {
  const shown = ds.filter(
    (d) =>
      inScope(scope, d.subject) ||
      (d.subject.kind === "theory" && d.subject.fqns.length === 0 && d.severity === "error"),
  );
  return { shown, hidden: ds.length - shown.length };
}
