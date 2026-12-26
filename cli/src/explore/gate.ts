import { type VdmProject, vdmMessage } from "../compile/vdm";
import { type Diagnostic, type Subject, finding, isModelError } from "../diag";
import { type InitialStates, initialStates } from "../evaluate";

declare const admitted: unique symbol;

export interface Explorable {
  readonly [admitted]: true;
  readonly files: readonly string[];
  readonly modules: ReadonlySet<string>;
}

export interface BlockedModule {
  readonly module: string;
  readonly path: readonly string[];
  readonly reason: Diagnostic;
}

export interface Admission {
  readonly ready: Explorable;
  readonly blocked: readonly BlockedModule[];
  readonly initials: InitialStates;
  readonly diagnostics: readonly Diagnostic[];
}

function grouped(pairs: readonly (readonly [string, string])[]): ReadonlyMap<string, readonly string[]> {
  const out = new Map<string, string[]>();
  for (const [key, value] of pairs) {
    const list = out.get(key) ?? [];
    list.push(value);
    out.set(key, list);
  }
  return out;
}

function spread(reasons: ReadonlyMap<string, Diagnostic>, dependents: ReadonlyMap<string, readonly string[]>): BlockedModule[] {
  const blocked = new Map<string, BlockedModule>([...reasons].map(([module, reason]) => [module, { module, path: [module], reason }]));
  const queue = [...blocked.values()];
  for (let at = 0; at < queue.length; at++) {
    const from = queue[at]!;
    for (const module of dependents.get(from.module) ?? []) {
      if (blocked.has(module)) continue;
      const next: BlockedModule = { module, path: [module, ...from.path], reason: from.reason };
      blocked.set(module, next);
      queue.push(next);
    }
  }
  return [...blocked.values()].sort((a, b) => a.module.localeCompare(b.module));
}

export async function admit(files: readonly string[], project: VdmProject, modelDiagnostics: readonly Diagnostic[], subjectOf: (module: string) => Subject): Promise<Admission> {
  const names = project.modules.map((m) => m.name);
  const inFile = grouped(project.modules.map((m) => [m.file, m.name]));
  const dependents = grouped(project.modules.flatMap((m) => [
    ...m.imports.map((i) => [i.module, m.name] as const),
    ...inFile.get(m.file)!.flatMap((other) => (other === m.name ? [] : [[other, m.name] as const])),
  ]));
  const reasons = new Map<string, Diagnostic>();
  const blame = (file: string | undefined, reason: Diagnostic, among: readonly string[]): void => {
    const own = (file === undefined ? [] : inFile.get(file) ?? []).filter((m) => among.includes(m));
    for (const module of own.length > 0 ? own : among) if (!reasons.has(module)) reasons.set(module, reason);
  };
  for (const d of modelDiagnostics) if (isModelError(d)) blame(d.at?.file, d, names);
  const diagnostics: Diagnostic[] = [];
  for (;;) {
    const blocked = spread(reasons, dependents);
    const stopped = new Set(blocked.map((b) => b.module));
    const open = names.filter((m) => !stopped.has(m));
    const readyFiles = files.filter((f) => inFile.get(f)?.some((m) => open.includes(m)));
    const initial = await initialStates(readyFiles);
    if (initial.kind === "ok") {
      const ready = { files: readyFiles, modules: new Set(open) } as unknown as Explorable;
      return { ready, blocked, initials: initial.states, diagnostics };
    }
    const module = inFile.get(initial.message.file)?.[0];
    const failure = vdmMessage(initial.message, module === undefined ? { kind: "global" } : subjectOf(module));
    diagnostics.push(failure);
    blame(initial.message.file, failure, open);
  }
}

export function blockedRules(blocked: readonly BlockedModule[], subjectOf: (module: string) => Subject): Diagnostic[] {
  return blocked.map((b) => {
    const root = b.path.at(-1)!;
    const chain = b.path.length === 1 ? "its own model error" : `a model error in ${root} (${b.path.join(" -> ")})`;
    return finding("po.blocked", subjectOf(b.module), b.reason.at, `${b.module} was not explored: no proof obligation, sample or looseness result, because of ${chain}: ${b.reason.rule}`, "warning");
  });
}
