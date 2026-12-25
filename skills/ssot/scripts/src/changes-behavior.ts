import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { replaceFile } from "./files";
import { basename, join, resolve } from "node:path";
import { compileLikeC4 } from "./compile/likec4";
import { type VirtualStage, compileBehavior } from "./compile/quint";
import type { VdmProject } from "./compile/vdm";
import type { InitialStates } from "./evaluate";
import { generateContract } from "./gen/contract";
import { elementOfModule, subjectOfModule, theoryImporters } from "./model";
import { withLazyTempDir } from "./tempdir";

export type BehaviorUse =
  | { readonly kind: "resolved"; readonly name: string; readonly modules: ReadonlySet<string> }
  | { readonly kind: "text"; readonly name: string; readonly text: string };

const QUINT_NOISE = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"/g;

const stripQuintNoise = (text: string): string => text.replace(QUINT_NOISE, " ");

async function resolveBehavior(root: string, project: VdmProject, initials: InitialStates, files: readonly string[]): Promise<ReadonlyMap<string, BehaviorUse>> {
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
  const contract = generateContract(project, new Set(owner.keys()), subjectOf, initials, theoryModules);
  if (contract.diagnostics.some((d) => d.severity === "error")) return new Map();
  const generated = new Set(["contract", ...contract.generatedModules, ...owner.keys(), ...contract.callModules]);
  return withLazyTempDir<ReadonlyMap<string, BehaviorUse>>("/tmp/ssot-changes-behavior-", async (lazy) => {
    const stage = lazy.path;
    const behavior = join(stage, "behavior"), work = join(stage, "work");
    const stagedContract = join(stage, ".gen", "contract.qnt");
    const virtualFiles = new Map<string, string>();
    virtualFiles.set(resolve(stagedContract), contract.text);
    const stagedBehaviors: { readonly dst: string; readonly content: string }[] = [];
    for (const f of files) {
      const dst = join(behavior, f);
      const content = readFileSync(join(root, "behavior", f), "utf8");
      virtualFiles.set(resolve(dst), content);
      stagedBehaviors.push({ dst, content });
    }
    let materialized = false;
    const materialize = (): void => {
      if (materialized) return;
      materialized = true;
      lazy.ensure();
      mkdirSync(behavior, { recursive: true });
      mkdirSync(work, { recursive: true });
      mkdirSync(join(stage, ".gen"), { recursive: true });
      replaceFile(stagedContract, contract.text);
      for (const item of stagedBehaviors) replaceFile(item.dst, item.content);
    };
    const virtual: VirtualStage = { files: virtualFiles, materialize };
    const compiled = await Promise.all(
      files.map((f) => compileBehavior(join(behavior, f), basename(f, ".qnt"), generated, work, (p) => p, { origins: contract.origins, subjectOf }, true, false, virtual)),
    );
    const uses = new Map<string, BehaviorUse>();
    files.forEach((f, i) => {
      const c = compiled[i]!;
      if (c.kind === "ok") uses.set(f, { kind: "resolved", name: basename(f, ".qnt"), modules: new Set(c.module.contracts) });
    });
    return { kind: "discard", value: uses };
  });
}

export async function behaviorUses(root: string, project: VdmProject, initials: InitialStates): Promise<readonly BehaviorUse[]> {
  const dir = join(root, "behavior");
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".qnt")).sort() : [];
  if (files.length === 0) return [];
  const resolved = await resolveBehavior(root, project, initials, files);
  return files.map((f): BehaviorUse => resolved.get(f) ?? { kind: "text", name: basename(f, ".qnt"), text: stripQuintNoise(readFileSync(join(dir, f), "utf8")) });
}
