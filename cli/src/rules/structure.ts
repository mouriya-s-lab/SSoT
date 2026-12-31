import type { C4Element, C4Relation, C4View, C4ViewEdge, Structure, ViewRuleKind } from "../compile/likec4";
import { type Diagnostic, assertNever, diag, element, global, relation, view } from "../diag";
import { classifyIcon } from "../render/icon";
import { ICON_SETS } from "../render/icon-sets";
import {
  CODE_REF_METADATA,
  ELEMENT_KINDS,
  GROUP_METADATA,
  TAG_BUSINESS,
  TAG_EXTERNAL,
  TAG_OWNED,
  ancestors,
  hasTag,
  isContract,
  isExternal,
  parseCodeRefValue,
  parseElementKind,
  rootOf,
  within,
} from "../model";
import { viewsOf } from "../views";

const RULE_NAMES: Readonly<Record<ViewRuleKind, string>> = {
  group: "group",
  rank: "rank",
  autoLayout: "autoLayout",
  style: "style",
  globalStyle: "global style",
};

const ID = /^[A-Za-z][A-Za-z0-9]*$/;

const MAX_DRAWN_RELATIONS = 30;


function kinds(s: Structure): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const k of s.spec.elementKinds)
    if (parseElementKind(k) === null)
      out.push(diag("struct.kinds", { kind: "global" }, null, `specification declares unsupported element kind '${k}'; allowed: ${ELEMENT_KINDS.join("/")}`));
  for (const k of s.spec.relationKinds)
    out.push(diag("struct.kinds", { kind: "global" }, null, `specification must not declare typed relation kind '${k}'; use untyped '->'`));
  for (const e of s.elements.values())
    if (parseElementKind(e.kind) === null) out.push(diag("struct.kinds", element(e.fqn), e.at, `unsupported element kind '${e.kind}'; allowed: ${ELEMENT_KINDS.join("/")}`));
  for (const r of s.relations)
    if (r.kind !== null)
      out.push(diag("struct.kinds", relation(r.source, r.target), r.at, `typed relation kind '${r.kind}' is forbidden; use untyped '->'`));
  return out;
}

function nesting(s: Structure): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const e of s.elements.values()) {
    const k = parseElementKind(e.kind);
    if (k === null) continue;
    switch (k) {
      case "actor":
        if (e.parent !== null) out.push(diag("struct.nesting", element(e.fqn), e.at, "actor must be top-level"));
        if (e.children.length > 0) out.push(diag("struct.nesting", element(e.fqn), e.at, "actor must be a leaf element"));
        break;
      case "system":
        if (e.parent !== null) out.push(diag("struct.nesting", element(e.fqn), e.at, "system must be top-level"));
        break;
      case "container":
      case "store":
      case "component": {
        const required = k === "component" ? "container" : "system";
        const parent = e.parent === null ? null : s.elements.get(e.parent);
        if (parent?.kind !== required)
          out.push(diag("struct.nesting", element(e.fqn), e.at, `${k} parent must be ${required}`));
        if (k === "store" && e.children.length > 0)
          out.push(diag("struct.nesting", element(e.fqn), e.at, "store must be a leaf element; internal data layout is not modeled in C4"));
        break;
      }
      default:
        assertNever(k);
    }
  }
  return out;
}

function ids(s: Structure): Diagnostic[] {
  const out: Diagnostic[] = [];
  const need = new Set<string>();
  for (const e of s.elements.values()) if (isContract(e)) for (const x of [e.fqn, ...ancestors(s, e.fqn)]) need.add(x);
  for (const fqn of need) {
    const seg = fqn.split(".").at(-1)!;
    if (!ID.test(seg)) out.push(diag("struct.ids", element(fqn), s.elements.get(fqn)!.at, `#contract element and ancestors must use alphanumeric IDs (^[A-Za-z][A-Za-z0-9]*$); invalid segment '${seg}'`));
  }
  return out;
}


const inOwnSystem = (s: Structure, fqn: string): boolean => !isExternal(s, fqn) && s.elements.get(rootOf(s, fqn))?.kind === "system";

const bothWays = (r: C4Relation): readonly (readonly [string, string])[] => [[r.source, r.target], [r.target, r.source]];

function hostsOwnElements(s: Structure, e: C4Element): boolean {
  return s.relations.some((r) => bothWays(r).some(([part, other]) => part !== e.fqn && within(part, e.fqn) && isExternal(s, part) && inOwnSystem(s, other)));
}

function hasPartsWithoutOwned(s: Structure, host: C4Element): boolean {
  const parts = [...s.elements.keys()].filter((x) => x !== host.fqn && within(x, host.fqn));
  return parts.some((part) => isExternal(s, part) && parts.every((x) => !within(x, part) || isExternal(s, x)));
}

function misplacedOwned(s: Structure, e: C4Element): string | null {
  const root = s.elements.get(rootOf(s, e.fqn))!;
  const kind = parseElementKind(e.kind);
  if (kind === "actor" || kind === "system" || !hasTag(root, TAG_EXTERNAL))
    return `#owned is only allowed on a container, store or component inside a top-level #external system; ${e.fqn} is ${e.parent === null ? `a top-level ${e.kind}` : `a ${e.kind} in ${root.fqn}`}`;
  const owned = ancestors(s, e.fqn).find((a) => hasTag(s.elements.get(a)!, TAG_OWNED));
  return owned === undefined ? null : `redundant #owned on ${e.fqn}; ancestor ${owned} is already #owned`;
}

function external(s: Structure): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const e of s.elements.values()) {
    const misplaced = hasTag(e, TAG_OWNED) ? misplacedOwned(s, e) : null;
    if (misplaced !== null) out.push(diag("struct.external", element(e.fqn), e.at, misplaced));
    if (e.parent !== null && isContract(e) && isExternal(s, e.fqn))
      out.push(diag("struct.external", element(e.fqn), e.at, `${e.fqn} is part of external system ${rootOf(s, e.fqn)} and must not carry #contract; mark it #owned if this design owns it`));
    if (!hasTag(e, TAG_EXTERNAL)) continue;
    if (parseElementKind(e.kind) !== "system" || e.parent !== null)
      out.push(diag("struct.external", element(e.fqn), e.at, `#external is only allowed on top-level system; ${e.fqn} is ${e.parent === null ? e.kind : `nested ${e.kind}`}`));
    if (hasPartsWithoutOwned(s, e) && !hostsOwnElements(s, e))
      out.push(diag("struct.external", element(e.fqn), e.at, `external system ${e.fqn} must not have children that this design does not own: no own element is directly related to such a part of ${e.fqn}; remove these parts, or relate the plugged-in elements to the host parts they attach to`));
  }
  return out;
}

function groups(s: Structure): Diagnostic[] {
  const out: Diagnostic[] = [];
  const members = new Map<string, { readonly parent: string | null; readonly fqn: string }>();
  for (const e of s.elements.values()) {
    const named = e.metadata[GROUP_METADATA];
    if (named === undefined) continue;
    if (typeof named !== "string" || named.trim() === "") {
      out.push(diag("struct.group", element(e.fqn), e.at, `metadata ${GROUP_METADATA} must be a non-empty string`));
      continue;
    }
    const first = members.get(named);
    if (first === undefined) members.set(named, { parent: e.parent, fqn: e.fqn });
    else if (first.parent !== e.parent)
      out.push(diag("struct.group", element(e.fqn), e.at, `group '${named}' spans different parents (${first.fqn} vs ${e.fqn}); members must be siblings`));
  }
  return out;
}

function codeRefs(s: Structure): Diagnostic[] {
  const out: Diagnostic[] = [];
  const reported = new Set<string>();
  const validate = (e: C4Element, value: string | readonly string[], at: C4Element["at"]): void => {
    const kind = parseElementKind(e.kind);
    if (kind === "actor" || isExternal(s, e.fqn)) {
      out.push(diag("struct.code-ref", element(e.fqn), at, `metadata ${CODE_REF_METADATA} is only allowed on internal system, container, store, or component`));
      reported.add(e.fqn);
      return;
    }
    if (parseCodeRefValue(value) === null) {
      out.push(diag("struct.code-ref", element(e.fqn), at, `metadata ${CODE_REF_METADATA} must be a non-empty path string or string list`));
      reported.add(e.fqn);
    }
  };
  for (const entry of s.codeRefEntries) {
    const e = s.elements.get(entry.element);
    if (e === undefined) continue;
    validate(e, entry.values, entry.at ?? e.at);
  }
  for (const e of s.elements.values()) {
    if (reported.has(e.fqn)) continue;
    const value = e.metadata[CODE_REF_METADATA];
    if (value === undefined) continue;
    validate(e, value, e.at);
  }
  return out;
}

function layering(s: Structure): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const e of s.elements.values()) {
    if (!hasTag(e, TAG_BUSINESS)) continue;
    if (parseElementKind(e.kind) === "actor") out.push(diag("struct.layering", element(e.fqn), e.at, "actor must not carry #business"));
    const dup = ancestors(s, e.fqn).find((a) => hasTag(s.elements.get(a)!, TAG_BUSINESS));
    if (dup) out.push(diag("struct.layering", element(e.fqn), e.at, `redundant #business on ${e.fqn}; ancestor ${dup} is already #business`));
  }
  return out;
}


function views(s: Structure): Diagnostic[] {
  const out: Diagnostic[] = [];
  const indexes = s.views.filter((v) => v.declared && v.id === "index" && v.type === "element" && v.viewOf === null);
  if (indexes.length !== 1)
    out.push(diag("struct.views", { kind: "global" }, null, `expected exactly 1 top-level 'index' view; found ${indexes.length}`));
  for (const v of s.views) {
    switch (v.type) {
      case "deployment":
        for (const rule of v.writtenRules)
          out.push(diag("struct.views", view(v.id), rule.at ?? v.at, `deployment view must not use '${RULE_NAMES[rule.kind]}' rule; layout and styling are computed by ssot render`));
        continue;
      case "dynamic":
        out.push(diag("struct.views", view(v.id), v.at, "dynamic views are forbidden in LikeC4; model temporal behavior in Quint"));
        continue;
      case "element":
        break;
      default:
        return assertNever(v.type);
    }
    for (const rule of v.writtenRules)
      out.push(diag("struct.views", view(v.id), rule.at ?? v.at, `element view must not use '${RULE_NAMES[rule.kind]}' rule; layout and styling are computed by ssot render`));
    if (v.viewOf === null) {
      if (v.id !== "index") {
        out.push(diag("struct.views", view(v.id), v.at, "only one top-level view ('index') is allowed; other element views must specify 'of <element>'"));
        continue;
      }
      const present = new Set(v.nodes);
      for (const e of s.elements.values())
        if (e.parent === null && !present.has(e.fqn))
          out.push(diag("struct.views", view(v.id), v.at, `view '${v.id}' missing top-level element ${e.fqn}`));
      for (const n of v.nodes)
        if (s.elements.get(n)?.parent !== null)
          out.push(diag("struct.views", view(v.id), v.at, `top-level view '${v.id}' must contain only top-level elements; found ${n}`));
      continue;
    }
    const of = s.elements.get(v.viewOf)!;
    if (of.children.length === 0) {
      out.push(diag("struct.views", view(v.id), v.at, `leaf element ${of.fqn} must not have a 'view of'`));
      continue;
    }
    out.push(...scopedViewContents(s, of, v));
  }
  for (const e of s.elements.values()) {
    if (e.children.length === 0) continue;
    const own = viewsOf(s, e.fqn);
    if (own.length === 0) out.push(diag("struct.views", element(e.fqn), e.at, `non-leaf element ${e.fqn} must have a 'view of'`));
    if (own.length > 1) out.push(...jointCoverage(s, e, own));
  }
  for (const rule of s.viewBlockRules)
    out.push(diag("struct.views", global, rule.at, `views block must not use '${RULE_NAMES[rule.kind]}' rule; views are styled and laid out by ssot render`));
  return out;
}

function jointCoverage(s: Structure, of: C4Element, views: readonly C4View[]): Diagnostic[] {
  const names = views.map((v) => v.id).join(", ");
  const absent = of.children.filter((c) => !views.some((v) => v.nodes.includes(c)));
  const edges = views.flatMap((v) => v.edges);
  const childOf = (end: string): string | undefined => of.children.find((c) => within(end, c));
  const standsFor = (box: string, end: string): boolean => {
    const child = childOf(end);
    return child === undefined ? within(box, end) || within(end, box) : box === child;
  };
  const undrawn = s.relations.filter((r) => {
    const [from, to] = [childOf(r.source), childOf(r.target)];
    if (from === to || within(of.fqn, r.source) || within(of.fqn, r.target)) return false;
    if (absent.some((c) => c === from || c === to)) return false;
    return !edges.some((e) => standsFor(e.source, r.source) && standsFor(e.target, r.target));
  });
  return [
    ...absent.map((c) => diag("struct.views", element(of.fqn), of.at, `views ${names} of ${of.fqn} together miss direct child ${c}`)),
    ...[...new Set(undrawn.map((r) => `${r.source} -> ${r.target}`))].map((r) =>
      diag("struct.views", element(of.fqn), of.at, `views ${names} of ${of.fqn} together do not draw relation ${r}; draw it in one of them`)),
  ];
}

function crossesHost(s: Structure, a: string, b: string): boolean {
  const roots = [rootOf(s, a), rootOf(s, b)];
  return roots[0] !== roots[1] && roots.some((r) => hasTag(s.elements.get(r)!, TAG_EXTERNAL)) && (!isExternal(s, a) || !isExternal(s, b));
}

function scopedViewContents(s: Structure, of: C4Element, { id, nodes, edges, at }: C4View): Diagnostic[] {
  const out: Diagnostic[] = [];
  const present = new Set(nodes);
  const inChild = (x: string): boolean => of.children.some((c) => within(x, c));
  const drawn = new Set(edges.flatMap((e) => e.relations));
  const [children, relations] = viewsOf(s, of.fqn).length > 1
    ? [of.children.filter((c) => present.has(c)), s.relations.filter((r) => drawn.has(r.id))]
    : [of.children, s.relations];
  for (const c of children)
    if (!present.has(c)) out.push(diag("struct.views", view(id), at, `view '${id}' missing direct child ${c}`));
  const foreign = edges.filter((e) => !inChild(e.source) && !inChild(e.target));
  if (foreign.length > 0)
    out.push(diag("struct.views", view(id), at, `view '${id}' draws relations with no end in a child of ${of.fqn}: ${foreign.map((e) => `${e.source} -> ${e.target}`).join(", ")}; after 'include', write 'exclude * -> *' and 'include -> ${of.fqn}.* ->' to keep only relations of its children`));
  const outward = relations.flatMap(bothWays).filter(([inside, outside]) => inChild(inside) && !within(outside, of.fqn));
  const crossing = outward.filter(([inside, outside]) => crossesHost(s, inside, outside)).map(([, outside]) => outside);
  const related = (n: string): boolean =>
    edges.some((e) => (e.source === n && inChild(e.target)) || (e.target === n && inChild(e.source)));
  const atViewLevel = (x: string): string => {
    const e = s.elements.get(x);
    return of.parent === null && e !== undefined && e.parent !== null && parseElementKind(e.kind) === "component" ? e.parent : x;
  };
  for (const n of nodes) {
    if (n === of.fqn || of.children.includes(n)) continue;
    if (within(n, of.fqn)) {
      out.push(diag("struct.views", view(id), at, `view '${id}' expands grandchild ${n}; scoped views must contain only direct children`));
      continue;
    }
    if (!related(n) && !nodes.some((x) => x !== n && within(x, n)))
      out.push(diag("struct.views", view(id), at, `unrelated external element ${n} has no relation drawn to children of ${of.fqn} in view '${id}'; remove it from this view`));
    if (atViewLevel(n) !== n && crossing.some((x) => within(x, n) || within(n, x)))
      out.push(diag("struct.views", view(id), at, `container view '${id}' shows component ${n} across the host boundary; include its container ${atViewLevel(n)} and declare the relation at container level`));
  }
  const collapsed = crossing.flatMap((outside) => {
    const root = rootOf(s, outside);
    if (outside === root) return [];
    const shown = [outside, ...ancestors(s, outside)].find((x) => present.has(x)) ?? root;
    return shown === root ? [atViewLevel(outside)] : [];
  });
  if (collapsed.length > 0)
    out.push(diag("struct.views", view(id), at, `view '${id}' collapses ${[...new Set(collapsed)].sort().join(", ")} into its top-level system box; add these parts or their containers to 'include'`));
  return out;
}

function connectedGroups(members: readonly string[], edges: readonly C4ViewEdge[]): string[][] {
  const groups: string[][] = [];
  const seen = new Set<string>();
  for (const first of members) {
    if (seen.has(first)) continue;
    seen.add(first);
    const group = [first];
    for (const at of group)
      for (const next of members)
        if (!seen.has(next) && edges.some((e) => (e.source === at && e.target === next) || (e.source === next && e.target === at))) {
          seen.add(next);
          group.push(next);
        }
    groups.push(group);
  }
  return groups;
}

function splitAdvice(s: Structure, v: C4View): string {
  if (v.type === "deployment") return "split it into several deployment views before review";
  if (v.viewOf === null) return "split it before review by redrawing the top-level parts of the design; 'index' stays the only top-level view";
  const groups = connectedGroups(s.elements.get(v.viewOf)!.children.filter((c) => v.nodes.includes(c)), v.edges);
  const shape = groups.length === 1 ? "are all connected with each other" : `form ${groups.length} groups with no relation between groups: ${groups.map((g) => `{${g.join(", ")}}`).join(", ")}`;
  return `the direct children of ${v.viewOf} shown here ${shape}; split it before review by redrawing the parts of ${v.viewOf} or by drawing ${v.viewOf} as several views`;
}

function viewSizes(s: Structure, waived: ReadonlySet<string>): Diagnostic[] {
  return s.views.flatMap((v) => {
    const drawn = (v.deployment ?? v).edges.length;
    return v.declared && v.type !== "dynamic" && drawn > MAX_DRAWN_RELATIONS && !waived.has(v.id)
      ? [diag("struct.view-size", view(v.id), v.at, `view '${v.id}' draws ${drawn} relations, more than the limit of ${MAX_DRAWN_RELATIONS}; ${splitAdvice(s, v)}`)]
      : [];
  });
}

function iconProblem(text: string | null): string | null {
  if (text === null || text === "none") return null;
  const classified = classifyIcon(text);
  switch (classified.kind) {
    case "icon": return null;
    case "unsupported": return `invalid icon '${text}'; expected '<set>:<name>' from (${ICON_SETS.join(", ")}) or http(s) URL`;
    case "missing": return `icon '${classified.name}' not found in set '${classified.set}' ('${text}')`;
    default: return assertNever(classified);
  }
}

function icons(s: Structure): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const e of s.elements.values()) {
    const problem = iconProblem(e.icon);
    if (problem !== null) out.push(diag("compile.c4", element(e.fqn), e.at, `element ${e.fqn}: ${problem}`));
  }
  for (const d of s.deployments.values()) {
    if (d.kind !== "node") continue;
    const problem = iconProblem(d.icon);
    if (problem !== null) out.push(diag("compile.c4", global, null, `deployment node ${d.id}: ${problem}`));
  }
  return out;
}

export function structureRules(s: Structure, sizeWaived: ReadonlySet<string>): Diagnostic[] {
  return [...kinds(s), ...nesting(s), ...external(s), ...groups(s), ...codeRefs(s), ...ids(s), ...layering(s), ...views(s), ...viewSizes(s, sizeWaived), ...icons(s)];
}
