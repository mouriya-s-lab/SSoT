import { readFileSync } from "node:fs";
import type { VdmDefinition, VdmModule, VdmProject } from "./compile/vdm";
import { assertNever } from "./diag";
import { precedingComments } from "./reqrefs";

export type ConceptRelation = "same-as" | "distinct-from" | "subset-of";
export type Passing = "fits" | "narrows" | "distinct" | "unstated";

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
  readonly within: (a: string, b: string) => boolean;
  readonly definedFrom: (a: string, b: string) => boolean;
  readonly passing: (from: string, to: string) => Passing;
  readonly conflict: (a: string, b: string) => Conflict | null;
  readonly mutualSubset: (a: string, b: string) => boolean;
  readonly statedSame: (key: string) => ReadonlySet<string>;
}

export type Conflict =
  | { readonly kind: "related" }
  | { readonly kind: "shared-subset"; readonly type: string };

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

class Links {
  private readonly next = new Map<string, Set<string>>();
  private readonly closed = new Map<string, ReadonlySet<string>>();

  add(from: string, to: string): void {
    const targets = this.next.get(from);
    if (targets === undefined) this.next.set(from, new Set([to]));
    else targets.add(to);
  }

  from(key: string): ReadonlySet<string> {
    const known = this.closed.get(key);
    if (known !== undefined) return known;
    const seen = new Set([key]);
    for (const at of seen) for (const target of this.next.get(at) ?? []) seen.add(target);
    this.closed.set(key, seen);
    return seen;
  }
}

export function conceptsOf(project: VdmProject): Concepts {
  const types = new Set<string>();
  const annotated: AnnotatedDefinition[] = [];
  const supersets = new Links(), definitions = new Links(), same = new Links();
  const apart = new Map<string, Set<string>>();
  const separate = (a: string, b: string): void => {
    const others = apart.get(a);
    if (others === undefined) apart.set(a, new Set([b]));
    else others.add(b);
  };
  const state = (from: string, { relation, target }: ConceptClaim): void => {
    switch (relation) {
      case "same-as":
        for (const links of [supersets, definitions, same]) {
          links.add(from, target);
          links.add(target, from);
        }
        return;
      case "subset-of":
        supersets.add(from, target);
        return;
      case "distinct-from":
        separate(from, target);
        separate(target, from);
        return;
      default:
        assertNever(relation);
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
      if (alias !== null) {
        supersets.add(key, alias);
        definitions.add(key, alias);
      }
      for (const claim of notes.claims) if (types.has(claim.target) && claim.target !== key) state(key, claim);
    }
  }
  const within = (a: string, b: string): boolean => supersets.from(a).has(b);
  const definedFrom = (a: string, b: string): boolean => definitions.from(a).has(b);
  const distinct = (a: string, b: string): boolean => {
    const others = supersets.from(b);
    for (const at of supersets.from(a)) for (const other of apart.get(at) ?? []) if (others.has(other)) return true;
    return false;
  };
  const passing = (from: string, to: string): Passing =>
    within(from, to) || definedFrom(to, from) ? "fits" : within(to, from) ? "narrows" : distinct(from, to) ? "distinct" : "unstated";
  const conflict = (a: string, b: string): Conflict | null => {
    if (within(a, b) || within(b, a)) return { kind: "related" };
    for (const type of types) if (within(type, a) && within(type, b)) return { kind: "shared-subset", type };
    return null;
  };
  const mutualSubset = (a: string, b: string): boolean => within(a, b) && within(b, a) && !same.from(a).has(b);
  const statedSame = (key: string): ReadonlySet<string> => same.from(key);
  return { types, annotated, within, definedFrom, passing, conflict, mutualSubset, statedSame };
}
