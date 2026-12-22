import type { C4Element, C4Relation, Structure, ViewRuleKind } from "../compile/likec4";
import { type Diagnostic, assertNever, diag, element, global, relation, view } from "../diag";
import { ICON_SETS, classifyIcon } from "../render/icon";
import {
  CODE_REF_METADATA,
  ELEMENT_KINDS,
  GROUP_METADATA,
  TAG_BUSINESS,
  TAG_EXTERNAL,
  ancestors,
  hasTag,
  isContract,
  isExternal,
  parseCodeRefValue,
  parseElementKind,
  rootOf,
  within,
} from "../model";

const RULE_NAMES: Readonly<Record<ViewRuleKind, string>> = {
  group: "group",
  rank: "rank",
  autoLayout: "autoLayout",
  style: "style",
  globalStyle: "global style",
};

const ID = /^[A-Za-z][A-Za-z0-9]*$/;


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
  return s.relations.some((r) => bothWays(r).some(([part, other]) => part !== e.fqn && within(part, e.fqn) && inOwnSystem(s, other)));
}

function external(s: Structure): Diagnostic[] {
  const out: Diagnostic[] = [];
  for (const e of s.elements.values()) {
    if (e.parent !== null && isContract(e) && isExternal(s, e.fqn))
      out.push(diag("struct.external", element(e.fqn), e.at, `${e.fqn} is part of external system ${rootOf(s, e.fqn)} and must not carry #contract`));
    if (!hasTag(e, TAG_EXTERNAL)) continue;
    if (parseElementKind(e.kind) !== "system" || e.parent !== null)
      out.push(diag("struct.external", element(e.fqn), e.at, `#external is only allowed on top-level system; ${e.fqn} is ${e.parent === null ? e.kind : `nested ${e.kind}`}`));
    if (e.children.length > 0 && !hostsOwnElements(s, e))
      out.push(diag("struct.external", element(e.fqn), e.at, `external system ${e.fqn} must not have children: no element of this design's own system is directly related to a part of ${e.fqn}; keep it as one box, or relate the plugged-in elements to the host parts they attach to`));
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
  const nonLeaf = [...s.elements.values()].filter((e) => e.children.length > 0);
  const scoped = new Map<string, string[]>();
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
    scoped.set(of.fqn, [...(scoped.get(of.fqn) ?? []), v.id]);
    if (of.children.length === 0) {
      out.push(diag("struct.views", view(v.id), v.at, `leaf element ${of.fqn} must not have a 'view of'`));
      continue;
    }
    out.push(...scopedViewContents(s, of, v.id, v.nodes, v.at));
  }
  for (const e of nonLeaf) {
    const vs = scoped.get(e.fqn) ?? [];
    if (vs.length === 0) out.push(diag("struct.views", element(e.fqn), e.at, `non-leaf element ${e.fqn} must have a 'view of'`));
    if (vs.length > 1) out.push(diag("struct.views", element(e.fqn), e.at, `non-leaf element ${e.fqn} has multiple 'view of' declarations: ${vs.join(", ")}`));
  }
  for (const rule of s.viewBlockRules)
    out.push(diag("struct.views", global, rule.at, `views block must not use '${RULE_NAMES[rule.kind]}' rule; views are styled and laid out by ssot render`));
  return out;
}

function scopedViewContents(s: Structure, of: C4Element, id: string, nodes: readonly string[], at: C4Element["at"]): Diagnostic[] {
  const out: Diagnostic[] = [];
  const present = new Set(nodes);
  for (const c of of.children)
    if (!present.has(c)) out.push(diag("struct.views", view(id), at, `view '${id}' missing direct child ${c}`));
  const connected = (x: string): boolean =>
    s.relations.some((r) => bothWays(r).some(
      ([inside, outside]) => within(inside, of.fqn) && inside !== of.fqn && (within(outside, x) || within(x, outside)),
    ));
  const crossesHost = (x: string): boolean => (isExternal(s, of.fqn) && inOwnSystem(s, x)) || (inOwnSystem(s, of.fqn) && isExternal(s, x));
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
    if (!connected(n)) out.push(diag("struct.views", view(id), at, `unrelated external element ${n} has no relation to children of ${of.fqn}`));
    if (crossesHost(n) && atViewLevel(n) !== n)
      out.push(diag("struct.views", view(id), at, `container view '${id}' shows component ${n} across the host boundary; include its container ${atViewLevel(n)} and declare the relation at container level`));
  }
  const collapsed = s.relations.flatMap((r) => bothWays(r).flatMap(([inside, outside]) => {
    if (inside === of.fqn || !within(inside, of.fqn) || within(outside, of.fqn)) return [];
    const root = rootOf(s, outside);
    if (!crossesHost(outside) || outside === root) return [];
    const shown = [outside, ...ancestors(s, outside)].find((x) => present.has(x)) ?? root;
    return shown === root ? [atViewLevel(outside)] : [];
  }));
  if (collapsed.length > 0)
    out.push(diag("struct.views", view(id), at, `view '${id}' collapses ${[...new Set(collapsed)].sort().join(", ")} into its top-level system box; add these parts or their containers to 'include'`));
  return out;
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

export function structureRules(s: Structure): Diagnostic[] {
  return [...kinds(s), ...nesting(s), ...external(s), ...groups(s), ...codeRefs(s), ...ids(s), ...layering(s), ...views(s), ...icons(s)];
}
