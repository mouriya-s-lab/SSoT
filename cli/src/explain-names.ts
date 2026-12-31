import type { VdmModule } from "./compile/vdm";
import { type Concepts, typeKey } from "./concepts";

export interface TypeName {
  readonly module: string;
  readonly type: string;
  readonly title: string | null;
  readonly quotes: Readonly<Record<string, string>>;
  readonly location: string | null;
}

export interface KnownName extends TypeName {
  readonly relation: "same-concept" | "imported";
}

export interface NameConflict {
  readonly quote: string | null;
  readonly names: readonly {
    readonly module: string;
    readonly type: string;
    readonly name: string;
    readonly location: string | null;
  }[];
}

export type NameOf = (module: string, type: string) => TypeName | null;

type NamedType = NameConflict["names"][number];

const splitKey = (key: string): readonly [string, string] => {
  const at = key.indexOf("`");
  return [key.slice(0, at), key.slice(at + 1)];
};

const named = ({ module, type, location }: TypeName, name: string): NamedType => ({ module, type, name, location });

const disagree = (names: readonly NamedType[]): boolean => names.some((n) => n.name !== names[0]!.name);

export function nameConflicts(concepts: Concepts, nameOf: NameOf, moduleFilter: string | null): readonly NameConflict[] {
  const seen = new Set<string>();
  const conflicts: NameConflict[] = [];
  for (const key of concepts.types) {
    if (seen.has(key)) continue;
    const group = [...concepts.statedSame(key)];
    for (const member of group) seen.add(member);
    if (group.length < 2) continue;
    const members = group.map(splitKey);
    if (moduleFilter !== null && !members.some(([module]) => module === moduleFilter)) continue;
    const titles: NamedType[] = [];
    const quotes = new Map<string, NamedType[]>();
    for (const [module, type] of members) {
      const name = nameOf(module, type);
      if (name === null) continue;
      if (name.title !== null) titles.push(named(name, name.title));
      for (const [quote, label] of Object.entries(name.quotes)) {
        const labels = quotes.get(quote);
        if (labels === undefined) quotes.set(quote, [named(name, label)]);
        else labels.push(named(name, label));
      }
    }
    if (disagree(titles)) conflicts.push({ quote: null, names: titles });
    for (const [quote, labels] of quotes) if (disagree(labels)) conflicts.push({ quote, names: labels });
  }
  return conflicts;
}

function importedTypes(module: VdmModule, modules: ReadonlyMap<string, VdmModule>): readonly string[] {
  return module.imports.flatMap((from) =>
    from.items.flatMap((item) => {
      if (item.kind === "type") return [typeKey(from.module, item.name)];
      if (item.kind !== "all") return [];
      const source = modules.get(from.module);
      if (source === undefined) return [];
      return source.exports.some((e) => e.kind === "all")
        ? source.definitions.flatMap((d) => (d.category === "type" ? [typeKey(source.name, d.name)] : []))
        : source.exports.flatMap((e) => (e.kind === "type" ? [typeKey(source.name, e.name)] : []));
    }),
  );
}

export function knownNames(
  concepts: Concepts,
  modules: ReadonlyMap<string, VdmModule>,
  module: VdmModule,
  type: string,
  nameOf: NameOf,
): readonly KnownName[] {
  const own = typeKey(module.name, type);
  const same = concepts.statedSame(own);
  const imported = new Set(importedTypes(module, modules));
  const look = (keys: Iterable<string>, relation: KnownName["relation"]): KnownName[] =>
    [...keys].flatMap((key) => {
      const name = nameOf(...splitKey(key));
      return name === null ? [] : [{ relation, ...name }];
    });
  return [
    ...look([...same].filter((key) => key !== own), "same-concept"),
    ...look([...imported].filter((key) => !same.has(key)), "imported"),
  ];
}
