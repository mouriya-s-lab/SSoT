import { basename } from "node:path";
import type { Structure } from "../compile/likec4";
import type { QuintModule } from "../compile/quint";
import type { VdmModule, VdmProject } from "../compile/vdm";
import { vdmPosition } from "../compile/vdm";
import { type Diagnostic, type Subject, assertNever, diag, element, global, relation, theory } from "../diag";
import { CODE_REF_METADATA, GROUP_METADATA, THEORY_MODULE_RE, THEORY_RESERVED_MODULES, contractElements, contractFileOf, elementOfModule, isBusiness, moduleNameOf } from "../model";

export function moduleRules(s: Structure, files: readonly string[], project: VdmProject | null): Diagnostic[] {
  const out: Diagnostic[] = [];
  const byFile = new Map(contractElements(s).map((e) => [contractFileOf(e.fqn), e]));
  const present = new Set(files.map((f) => basename(f)));
  for (const [file, e] of byFile) {
    if (e.children.length > 0) out.push(diag("contract.module", element(e.fqn), e.at, `#contract element ${e.fqn} must be a leaf element`));
    if (!present.has(file)) out.push(diag("contract.module", element(e.fqn), e.at, `#contract element ${e.fqn} is missing contract/${file}`));
  }
  for (const f of files) {
    const e = byFile.get(basename(f));
    if (!e) {
      out.push(diag("contract.module", global, { file: f, line: 1, col: 1 }, `contract/${basename(f)} has no matching #contract element (filename must be element fqn)`));
      continue;
    }
    if (!project) continue;
    const mods = project.modules.filter((m) => m.file === f);
    if (mods.length !== 1)
      out.push(diag("contract.module", element(e.fqn), { file: f, line: 1, col: 1 }, `contract file must declare exactly 1 module; found ${mods.length}`));
    for (const m of mods)
      if (m.name !== moduleNameOf(e.fqn))
        out.push(diag("contract.module", element(e.fqn), vdmPosition(m.location), `module name must be ${moduleNameOf(e.fqn)} (mapped from ${e.fqn}), got ${m.name}`));
  }
  return out;
}

export function theoryModuleRules(
  s: Structure,
  files: readonly string[],
  project: VdmProject | null,
  importers: ReadonlyMap<string, readonly string[]> = new Map(),
): Diagnostic[] {
  const out: Diagnostic[] = [];
  const owner = elementOfModule(s);
  for (const f of files) {
    const fileName = basename(f);
    const modName = basename(f, ".vdmsl");
    const subj = theory(modName, importers.get(modName) ?? []);
    if (!THEORY_MODULE_RE.test(modName)) {
      out.push(diag("theory.module", subj, { file: f, line: 1, col: 1 }, `theory/${fileName}: invalid theory module name '${modName}'; must match ^[A-Za-z][A-Za-z0-9_]*$`));
    } else if (owner.has(modName)) {
      out.push(diag("theory.module", subj, { file: f, line: 1, col: 1 }, `theory/${fileName}: module name '${modName}' collides with #contract element ${owner.get(modName)!}`));
    } else if (THEORY_RESERVED_MODULES.has(modName)) {
      out.push(diag("theory.module", subj, { file: f, line: 1, col: 1 }, `theory/${fileName}: module name '${modName}' is reserved`));
    }
    if (!project) continue;
    const mods = project.modules.filter((m) => m.file === f);
    if (mods.length !== 1)
      out.push(diag("theory.module", subj, { file: f, line: 1, col: 1 }, `theory file must declare exactly 1 module; found ${mods.length}`));
    for (const m of mods) {
      if (m.name !== modName)
        out.push(diag("theory.module", subj, vdmPosition(m.location), `theory module name must match filename '${modName}', got '${m.name}'`));
      for (const d of m.definitions) {
        if (d.category === "state")
          out.push(diag("theory.module", subj, vdmPosition(d.location), `theory module ${m.name} must not declare state '${d.name}'; stateful contracts belong to #contract elements`));
        else if (d.category === "operation")
          out.push(diag("theory.module", subj, vdmPosition(d.location), `theory module ${m.name} must not declare operation '${d.name}'; theory modules may only declare types, values, and functions`));
      }
    }
  }
  return out;
}

export function importCycleRules(project: VdmProject, subjectOf: (module: string) => Subject): Diagnostic[] {
  const modules = new Map(project.modules.map((m) => [m.name, m]));
  const indices = new Map<string, number>();
  const low = new Map<string, number>();
  const stack: string[] = [];
  const active = new Set<string>();
  const out: Diagnostic[] = [];
  let index = 0;
  const visit = (name: string): void => {
    indices.set(name, index);
    low.set(name, index++);
    stack.push(name);
    active.add(name);
    const module = modules.get(name)!;
    for (const imported of module.imports) {
      if (!modules.has(imported.module)) continue;
      if (!indices.has(imported.module)) {
        visit(imported.module);
        low.set(name, Math.min(low.get(name)!, low.get(imported.module)!));
      } else if (active.has(imported.module)) low.set(name, Math.min(low.get(name)!, indices.get(imported.module)!));
    }
    if (low.get(name) !== indices.get(name)) return;
    const cycle: string[] = [];
    let member: string;
    do {
      member = stack.pop()!;
      active.delete(member);
      cycle.push(member);
    } while (member !== name);
    if (cycle.length === 1 && !module.imports.some((i) => i.module === name)) return;
    cycle.sort();
    for (const n of cycle)
      out.push(diag("vdm.import-cycle", subjectOf(n), vdmPosition(modules.get(n)!.location), `VDM module import cycle prevents .gen/contract.qnt generation: {${cycle.join(", ")}}`));
  };
  for (const name of [...modules.keys()].sort()) if (!indices.has(name)) visit(name);
  return out;
}

export function contractLayeringRules(
  s: Structure,
  project: VdmProject,
  theoryModules: ReadonlySet<string> = new Set(),
  importers: ReadonlyMap<string, readonly string[]> = new Map(),
): Diagnostic[] {
  const owner = elementOfModule(s);
  const out: Diagnostic[] = [];
  for (const m of project.modules) {
    if (theoryModules.has(m.name)) {
      for (const imported of m.imports) {
        const target = owner.get(imported.module);
        if (target !== undefined)
          out.push(diag("contract.layering", theory(m.name, importers.get(m.name) ?? []), vdmPosition(m.location), `theory module ${m.name} must not import contract module ${target} (${imported.module}); theory modules may only import other theory modules`));
      }
      continue;
    }
    const source = owner.get(m.name);
    if (source === undefined || s.elements.get(source)!.kind === "actor" || isBusiness(s, source)) continue;
    for (const imported of m.imports) {
      const target = owner.get(imported.module);
      if (target !== undefined && isBusiness(s, target))
        out.push(diag("contract.layering", element(source), vdmPosition(m.location), `foundation contract ${source} (${m.name}) must not import #business contract ${target} (${imported.module})`));
    }
  }
  return out;
}

function isExported(m: VdmModule, category: "type" | "operation" | "function" | "value", name: string): boolean {
  return m.exports.some((e) => e.kind === "all" || (e.kind === category && e.name === name));
}

function contractNames(project: VdmProject | null, behavior: readonly QuintModule[], theoryModules: ReadonlySet<string>): Map<string, string> {
  const names = new Map<string, string>();
  for (const m of project?.modules ?? []) {
    const onlyExported = theoryModules.has(m.name);
    for (const d of m.definitions) {
      switch (d.category) {
        case "type":
        case "operation":
        case "function":
          if (onlyExported && !isExported(m, d.category, d.name)) break;
          names.set(d.name, `VDM ${m.name} ${d.category}`);
          break;
        case "state":
          if (onlyExported) break;
          names.set(d.name, `VDM ${m.name} state`);
          for (const f of d.fields) names.set(f.name, `VDM ${m.name} state field`);
          break;
        case "value":
          for (const n of d.names) {
            if (onlyExported && !isExported(m, "value", n)) continue;
            names.set(n, `VDM ${m.name} value`);
          }
          break;
        default:
          return assertNever(d);
      }
    }
  }
  for (const q of behavior)
    for (const d of q.decls)
      if (d.name !== "init" && d.name !== "step" && (d.kind === "action" || d.kind === "typedef" || d.kind === "var"))
        names.set(d.name, `Quint ${q.name} ${d.kind}`);
  return names;
}

const tokens = (v: string | readonly string[]): string[] => (typeof v === "string" ? [v] : [...v]).flatMap((x) => x.match(/[A-Za-z_][A-Za-z0-9_]*/g) ?? []);

export function vocabRules(
  s: Structure,
  project: VdmProject | null,
  behavior: readonly QuintModule[],
  theoryModules: ReadonlySet<string> = new Set(),
): Diagnostic[] {
  const names = contractNames(project, behavior, theoryModules);
  const out: Diagnostic[] = [];
  const check = (subject: Subject, at: Diagnostic["at"], slot: string, word: string): void => {
    const owner = names.get(word);
    if (owner) out.push(diag("struct.vocab-leak", subject, at, `${slot} leaks ${owner} identifier '${word}'; LikeC4 must not reference VDM/Quint types, state fields, operations, or actions`));
  };
  for (const k of s.spec.elementKinds) check(global, null, "element kind", k);
  for (const k of s.spec.relationKinds) check(global, null, "relation kind", k);
  for (const t of s.spec.tags) check(global, null, "tag", t);
  for (const e of s.elements.values()) {
    for (const [k, v] of Object.entries(e.metadata)) {
      check(element(e.fqn), e.at, "metadata key", k);
      if (k === GROUP_METADATA || k === CODE_REF_METADATA) continue;
      for (const w of tokens(v)) check(element(e.fqn), e.at, `metadata '${k}' value`, w);
    }
  }
  for (const r of s.relations) {
    for (const t of r.tags) check(relation(r.source, r.target), r.at, "relation tag", t);
    for (const [k, v] of Object.entries(r.metadata)) {
      check(relation(r.source, r.target), r.at, "metadata key", k);
      if (k === GROUP_METADATA) continue;
      for (const w of tokens(v)) check(relation(r.source, r.target), r.at, `metadata '${k}' value`, w);
    }
  }
  return out;
}

export function behaviorSubject(
  s: Structure,
  modules: readonly string[],
  importers: ReadonlyMap<string, readonly string[]> = new Map(),
): Subject {
  const owner = elementOfModule(s);
  const fqns = [...new Set(modules.flatMap((m) => (owner.has(m) ? [owner.get(m)!] : (importers.get(m) ?? []))))].sort();
  return fqns.length === 0 ? global : { kind: "elements", fqns };
}

export function behaviorNameRules(
  s: Structure,
  project: VdmProject,
  behavior: readonly QuintModule[],
  theoryModules: ReadonlySet<string> = new Set(),
  importers: ReadonlyMap<string, readonly string[]> = new Map(),
): Diagnostic[] {
  const typedefs = new Map<string, { readonly module: string; readonly category: "type" | "state" }>();
  const ops = new Map<string, { readonly module: string; readonly category: "operation" | "function" }>();
  for (const m of project.modules) {
    const onlyExported = theoryModules.has(m.name);
    for (const d of m.definitions) {
      if (d.category === "type" && (!onlyExported || isExported(m, "type", d.name)))
        typedefs.set(d.name, { module: m.name, category: "type" });
      if (d.category === "state" && !onlyExported && typedefs.get(d.name)?.category !== "type")
        typedefs.set(d.name, { module: m.name, category: "state" });
      if ((d.category === "operation" || d.category === "function") && (!onlyExported || isExported(m, d.category, d.name)))
        ops.set(d.name, { module: m.name, category: d.category });
    }
  }
  const out: Diagnostic[] = [];
  for (const q of behavior)
    for (const d of q.decls) {
      const clash = d.kind === "var" || d.kind === "const" ? undefined : d.kind === "typedef" ? typedefs.get(d.name) : ops.get(d.name);
      if (clash === undefined) continue;
      const subject = behaviorSubject(s, [clash.module, ...d.modules], importers);
      out.push(diag("behavior.names", subject, d.at, `Quint declaration '${d.name}' collides with VDM ${clash.module} ${clash.category}; invoke contracts via generated Call variants and import types from .gen/contract.qnt`));
    }
  return out;
}

export function isRunnable(q: QuintModule): boolean {
  return ["init", "step"].every((n) => q.decls.some((d) => d.name === n && d.kind === "action"));
}

export function moduleSubject(
  s: Structure,
  q: QuintModule,
  importers: ReadonlyMap<string, readonly string[]> = new Map(),
): Extract<Subject, { kind: "behavior" }> {
  const owner = elementOfModule(s);
  const fqns = [...new Set(q.contracts.flatMap((m) => (owner.has(m) ? [owner.get(m)!] : (importers.get(m) ?? []))))].sort();
  return { kind: "behavior", module: q.name, fqns };
}

export function callRules(
  s: Structure,
  behavior: readonly QuintModule[],
  callModules: readonly string[],
  importers: ReadonlyMap<string, readonly string[]> = new Map(),
): Diagnostic[] {
  const out: Diagnostic[] = [];
  const runnable = behavior.filter(isRunnable);
  if (behavior.length > 0 && runnable.length === 0)
    out.push(diag("behavior.spec", global, null, "no runnable behavior module found (must declare both 'init' and 'step' actions)"));
  for (const q of behavior)
    for (const d of q.decls)
      if (d.kind === "assume")
        out.push(diag("behavior.assume", moduleSubject(s, q, importers), d.at, `${q.name} declares 'assume ${d.name}'; model environment assumptions as explicit behavior actions and state transitions instead of assume`));
  for (const q of runnable) {
    const subject = moduleSubject(s, q, importers);
    const at = q.decls.find((d) => d.name === "init")?.at ?? null;
    const vars = q.decls.filter((d) => d.isCallVar);
    if (callModules.length > 0 && vars.length !== 1)
      out.push(diag("behavior.call", subject, at, `runnable module ${q.name} must declare exactly 1 state var of type contract::Call; found ${vars.length}`));
    const safety = q.decls.find((d) => d.name === "safety");
    if (!safety) out.push(diag("behavior.spec", subject, at, `runnable module ${q.name} is missing 'val safety'`));
    else if (safety.kind !== "val")
      out.push(diag("behavior.spec", subject, safety.at, `runnable module ${q.name} 'safety' must be a parameterless state predicate 'val', got '${safety.kind}'`));
    const witnesses = q.decls.filter((d) => d.name.startsWith("witness"));
    for (const w of witnesses) {
      if (w.kind !== "val") {
        out.push(diag("behavior.witness", subject, w.at, `runnable module ${q.name} witness '${w.name}' must be a parameterless state predicate 'val', got '${w.kind}'`));
        continue;
      }
      const bound = q.decls.find((d) => d.name === `maxSteps_${w.name}`);
      if (bound && (bound.kind !== "pureval" || bound.intLiteral === null || !Number.isSafeInteger(bound.intLiteral) || bound.intLiteral <= 0))
        out.push(diag("behavior.witness", subject, bound.at, `maxSteps_${w.name} must be a positive integer literal 'pure val'`));
    }
    if (!witnesses.some((d) => d.kind === "val"))
      out.push(diag("behavior.witness", subject, at, `runnable module ${q.name} must declare at least one 'val witness*'; a vacuous model would trivially satisfy safety`));
  }
  return out;
}
