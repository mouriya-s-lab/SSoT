import type { QuintModule } from "../compile/quint";
import type { CompositionDiagram } from "./composition";

export interface WiringSummary {
  readonly module: string;
  readonly concern: readonly string[];
  readonly boxes: readonly string[];
  readonly steps: number;
  readonly wires: number;
  readonly properties: number;
  readonly targets: number;
}

export interface PropertyCard {
  readonly name: string;
  readonly comment: readonly string[];
  readonly text: string;
}
export interface CoverageTarget extends PropertyCard {
  readonly maxSteps: number | null;
}

export interface PropertiesDiagram {
  readonly module: string;
  readonly safety: PropertyCard | null;
  readonly conjuncts: readonly PropertyCard[];
  readonly targets: readonly CoverageTarget[];
}

const card = (d: QuintModule["decls"][number]): PropertyCard => {
  if (d.source === null) throw new Error(`${d.name} has no source text`);
  return { name: d.name, comment: d.source.comment, text: d.source.text };
};

const bySource = (a: QuintModule["decls"][number], b: QuintModule["decls"][number]): number => {
  if (a.at === null || b.at === null) throw new Error(`${a.at === null ? a.name : b.name} has no source location`);
  return a.at.line - b.at.line || a.at.col - b.at.col;
};

export function projectProperties(module: QuintModule): PropertiesDiagram {
  const safety = module.decls.find((d) => d.kind === "val" && d.name === "safety") ?? null;
  const conjuncts = safety === null ? [] : module.decls.filter((d) => d.kind === "val" && safety.references.includes(d.name)).sort(bySource);
  const targets = module.decls.filter((d) => d.kind === "val" && d.name.startsWith("witness")).sort(bySource).map((d): CoverageTarget => ({
    ...card(d),
    maxSteps: module.decls.find((m) => m.kind === "pureval" && m.name === `maxSteps_${d.name}`)?.intLiteral ?? null,
  }));
  return { module: module.name, safety: safety === null ? null : card(safety), conjuncts: conjuncts.map(card), targets };
}

export function projectWiring(module: QuintModule, composition: CompositionDiagram, properties: PropertiesDiagram): WiringSummary {
  const boxesAt = module.header.findIndex((line) => /^(?:@contracts:|盒子：)/.test(line.trim()));
  const raw = (boxesAt < 0 ? module.header : module.header.slice(0, boxesAt))
    .filter((line) => !/^(?:@title:|标题：)/.test(line.trim()));
  const concern = raw.map((line, i) => i === 0 ? line.replace(/^(?:@hazard:\s*|担心：)/, "") : line);
  return {
    module: module.name,
    concern,
    boxes: [...new Set(composition.edges.flatMap((e) => e.kind === "call" || e.kind === "read" ? [e.contract] : []))].sort(),
    steps: composition.nodes.filter((n) => n.kind === "step").length,
    wires: composition.nodes.filter((n) => n.kind === "wire").length,
    properties: properties.conjuncts.length,
    targets: properties.targets.length,
  };
}
