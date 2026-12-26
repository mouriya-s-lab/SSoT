import type { Structure } from "../compile/likec4";
import type { VdmProject } from "../compile/vdm";
import { assertNever } from "../diag";
import { isBusiness } from "../model";

export type LayerTier = "business" | "architecture" | "store" | "theory";

export interface LayerModule {
  readonly module: string;
  readonly element: string | null;
  readonly title: string;
  readonly tier: LayerTier;
}

export interface LayerImport {
  readonly from: string;
  readonly to: string;
  readonly names: readonly string[];
}

export interface LayersDiagram {
  readonly modules: readonly LayerModule[];
  readonly imports: readonly LayerImport[];
}

export const TIER_ORDER: readonly LayerTier[] = ["business", "architecture", "store", "theory"];

function tierOf(s: Structure, fqn: string): LayerTier {
  const e = s.elements.get(fqn);
  if (!e) throw new Error(`contract module element ${fqn} is not in structure`);
  if (isBusiness(s, fqn)) return "business";
  return e.kind === "store" ? "store" : "architecture";
}

export function projectLayers(
  s: Structure,
  project: VdmProject,
  owner: ReadonlyMap<string, string>,
  theoryModules: ReadonlySet<string> = new Set(),
): LayersDiagram {
  const modules = project.modules
    .filter((m) => owner.has(m.name) || theoryModules.has(m.name))
    .map((m): LayerModule => {
      const fqn = owner.get(m.name);
      if (fqn !== undefined) {
        return { module: m.name, element: fqn, title: s.elements.get(fqn)?.title ?? fqn, tier: tierOf(s, fqn) };
      }
      return { module: m.name, element: null, title: m.name, tier: "theory" };
    })
    .sort((a, b) => TIER_ORDER.indexOf(a.tier) - TIER_ORDER.indexOf(b.tier) || a.module.localeCompare(b.module));
  const shown = new Set(modules.map((m) => m.module));
  const imports = project.modules
    .filter((m) => shown.has(m.name))
    .flatMap((m) => m.imports.filter((i) => shown.has(i.module)).map((i): LayerImport => ({
      from: m.name,
      to: i.module,
      names: i.items.map((item) => {
        switch (item.kind) {
          case "all": return "all";
          case "type": case "operation": case "function": case "value": return item.name;
          default: return assertNever(item);
        }
      }),
    })))
    .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  return { modules, imports };
}
