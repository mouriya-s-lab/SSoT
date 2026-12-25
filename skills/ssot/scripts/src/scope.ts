import type { Structure } from "./compile/likec4";
import { type Diagnostic, type Subject, assertNever } from "./diag";
import { within } from "./model";
import { viewsOf } from "./views";

export type Scope =
  | { readonly kind: "all" }
  | { readonly kind: "view"; readonly id: string; readonly nodes: ReadonlySet<string>; readonly shownBySiblings: readonly string[] };

export function resolveScope(s: Structure, viewId: string | null): Scope | { kind: "unknown"; id: string } {
  if (viewId === null) return { kind: "all" };
  const v = s.views.find((x) => x.id === viewId && x.type === "element");
  if (v === undefined) return { kind: "unknown", id: viewId };
  const nodes = new Set(v.nodes);
  const siblings = v.viewOf === null ? [] : viewsOf(s, v.viewOf).flatMap((x) => x.nodes);
  return { kind: "view", id: v.id, nodes, shownBySiblings: siblings.filter((n) => !nodes.has(n) && s.elements.get(n)?.parent === v.viewOf) };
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
      if (scope.shownBySiblings.some((c) => within(subject.source, c) || within(subject.target, c))) return false;
      const a = shownAs(scope.nodes, subject.source);
      const b = shownAs(scope.nodes, subject.target);
      return a !== null && b !== null && a !== b;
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
