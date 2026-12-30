import { readFileSync } from "node:fs";
import type { VdmDefinition, VdmModule, VdmProject } from "./compile/vdm";
import { precedingComments } from "./reqrefs";

export type ConceptRelation = "same-as" | "distinct-from" | "subset-of";
export type Relatedness = "same" | "subset" | "distinct" | "unstated";

export interface ConceptClaim {
  readonly relation: ConceptRelation;
  readonly target: string;
}

export interface ConceptNotes {
  readonly claims: readonly ConceptClaim[];
  readonly malformed: readonly string[];
}

export interface AnnotatedDefinition {
  readonly module: VdmModule;
  readonly definition: VdmDefinition;
  readonly notes: ConceptNotes;
}

export interface Concepts {
  readonly types: ReadonlySet<string>;
  readonly annotated: readonly AnnotatedDefinition[];
  readonly relate: (a: string, b: string) => Relatedness;
  readonly contradicts: (type: string, claim: ConceptClaim) => boolean;
}

type TypeDefinition = Extract<VdmDefinition, { category: "type" }>;

const DIRECTIVE = /^@(same-as|distinct-from|subset-of):\s*(.*)$/;
const TARGET = /^[^\s`,]+`[^\s`,]+$/;

export const typeKey = (module: string, name: string): string => `${module}\`${name}`;

export const isConceptDirective = (comment: string): boolean => DIRECTIVE.test(comment);

export function conceptNotes(lines: readonly string[], line: number): ConceptNotes {
  const claims: ConceptClaim[] = [];
  const malformed: string[] = [];
  for (const comment of precedingComments(lines, line - 1, "--")) {
    const match = DIRECTIVE.exec(comment);
    if (match === null) continue;
    const relation = match[1] as ConceptRelation;
    for (const target of match[2]!.split(",").map((t) => t.trim())) {
      if (TARGET.test(target)) claims.push({ relation, target });
      else malformed.push(comment);
    }
  }
  return { claims, malformed };
}

export const sourceLines = (file: string): readonly string[] => readFileSync(file, "utf8").split(/\r?\n/);

function aliasOf(module: string, d: TypeDefinition): string | null {
  if (d.type.kind !== "ref" && d.type.kind !== "record") return null;
  const target = typeKey(d.type.module || module, d.type.name);
  return target === typeKey(module, d.name) ? null : target;
}

export function conceptsOf(project: VdmProject): Concepts {
  const types = new Set<string>();
  const annotated: AnnotatedDefinition[] = [];
  const parents = new Map<string, string>();
  const find = (key: string): string => {
    let root = key;
    for (let next = parents.get(root); next !== undefined; next = parents.get(root)) root = next;
    return root;
  };
  const subsets: (readonly [string, string])[] = [];
  const distinct: (readonly [string, string])[] = [];
  const state = (from: string, relation: ConceptRelation, to: string): void => {
    switch (relation) {
      case "same-as": {
        const a = find(from), b = find(to);
        if (a !== b) parents.set(a, b);
        return;
      }
      case "subset-of":
        subsets.push([from, to]);
        return;
      case "distinct-from":
        distinct.push([from, to]);
        return;
    }
  };
  for (const m of project.modules) for (const d of m.definitions) if (d.category === "type") types.add(typeKey(m.name, d.name));
  for (const m of project.modules) {
    const lines = sourceLines(m.file);
    for (const d of m.definitions) {
      const notes = conceptNotes(lines, d.location.line);
      if (notes.claims.length > 0 || notes.malformed.length > 0) annotated.push({ module: m, definition: d, notes });
      if (d.category !== "type") continue;
      const key = typeKey(m.name, d.name), alias = aliasOf(m.name, d);
      if (alias !== null) state(key, d.inv === null ? "same-as" : "subset-of", alias);
      for (const claim of notes.claims) if (types.has(claim.target) && claim.target !== key) state(key, claim.relation, claim.target);
    }
  }
  const supersets = new Map<string, Set<string>>();
  for (const [from, to] of subsets) {
    const set = supersets.get(find(from)) ?? new Set<string>();
    set.add(find(to));
    supersets.set(find(from), set);
  }
  const reaches = (from: string, to: string): boolean => {
    const seen = new Set([from]);
    for (const at of seen) {
      if (at === to) return true;
      for (const next of supersets.get(at) ?? []) seen.add(next);
    }
    return false;
  };
  const apart = new Set(distinct.flatMap(([a, b]) => [`${find(a)} ${find(b)}`, `${find(b)} ${find(a)}`]));
  const relate = (a: string, b: string): Relatedness => {
    const x = find(a), y = find(b);
    if (x === y) return "same";
    if (apart.has(`${x} ${y}`)) return "distinct";
    return reaches(x, y) || reaches(y, x) ? "subset" : "unstated";
  };
  const contradicts = (type: string, claim: ConceptClaim): boolean => {
    if (claim.relation !== "distinct-from") return false;
    const x = find(type), y = find(claim.target);
    return x === y || reaches(x, y) || reaches(y, x);
  };
  return { types, annotated, relate, contradicts };
}
