import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { compileLikeC4 } from "./compile/likec4";
import { compileBehavior } from "./compile/quint";
import type { VdmProject } from "./compile/vdm";
import { generateContract } from "./gen/contract";
import { elementOfModule, subjectOfModule, theoryImporters } from "./model";
import { withTempDir } from "./tempdir";

export type BehaviorUse =
  | { readonly kind: "resolved"; readonly name: string; readonly modules: ReadonlySet<string> }
  | { readonly kind: "text"; readonly name: string; readonly text: string };

const QUINT_NOISE = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"/g;

const stripQuintNoise = (text: string): string => text.replace(QUINT_NOISE, " ");

async function resolveBehavior(root: string, project: VdmProject, files: readonly string[]): Promise<ReadonlyMap<string, BehaviorUse>> {
  const c4 = await compileLikeC4(join(root, "structure"));
  if (c4.kind === "failed") return new Map();
  const structure = c4.structure;
  const owner = elementOfModule(structure);
  const theoryDir = join(root, "theory");
  const theoryFiles = new Set(existsSync(theoryDir) ? readdirSync(theoryDir).filter((f) => f.endsWith(".vdmsl")).map((f) => join(theoryDir, f)) : []);
  const theoryModules = new Set(project.modules.filter((m) => theoryFiles.has(m.file) && !owner.has(m.name)).map((m) => m.name));
  const byName = new Map(project.modules.map((m) => [m.name, m]));
  const importers = theoryImporters(structure, theoryModules, (m) => byName.get(m)?.imports.map((i) => i.module) ?? []);
  const subjectOf = subjectOfModule(structure, theoryModules, importers);
  const contract = generateContract(project, new Set(owner.keys()), subjectOf, theoryModules);
  if (contract.diagnostics.some((d) => d.severity === "error")) return new Map();
  const generated = new Set(["contract", ...contract.generatedModules, ...owner.keys(), ...contract.callModules]);
  return withTempDir<ReadonlyMap<string, BehaviorUse>>("/tmp/ssot-changes-behavior-", async (stage) => {
    const behavior = join(stage, "behavior"), work = join(stage, "work");
    for (const dir of [behavior, work, join(stage, ".gen")]) mkdirSync(dir);
    writeFileSync(join(stage, ".gen", "contract.qnt"), contract.text);
    for (const f of files) copyFileSync(join(root, "behavior", f), join(behavior, f));
    const compiled = await Promise.all(
      files.map((f) => compileBehavior(join(behavior, f), basename(f, ".qnt"), generated, work, (p) => p, { origins: contract.origins, subjectOf })),
    );
    const uses = new Map<string, BehaviorUse>();
    files.forEach((f, i) => {
      const c = compiled[i]!;
      if (c.kind === "ok") uses.set(f, { kind: "resolved", name: basename(f, ".qnt"), modules: new Set(c.module.contracts) });
    });
    return { kind: "discard", value: uses };
  });
}

export async function behaviorUses(root: string, project: VdmProject): Promise<readonly BehaviorUse[]> {
  const dir = join(root, "behavior");
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".qnt")).sort() : [];
  if (files.length === 0) return [];
  const resolved = await resolveBehavior(root, project, files);
  return files.map((f): BehaviorUse => resolved.get(f) ?? { kind: "text", name: basename(f, ".qnt"), text: stripQuintNoise(readFileSync(join(dir, f), "utf8")) });
}
