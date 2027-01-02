#!/usr/bin/env bun
import pkg from "../package.json" with { type: "json" };
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { replaceFile, viewSizeWaiver } from "./src/files";
import { withLazyTempDir, withTempDir } from "./src/tempdir";
import { basename, join, resolve } from "node:path";
import {
  type DesignFiles,
  type ReadingDiagnostic,
  type ReadingView,
  annotation,
  chooseAny,
  chooseOne,
  diagnosticKey,
  filesIn,
  forOnePrecisification,
  formatMerged,
  groupPathOf,
  materialize,
  mergeAcross,
  mergedLine,
  oversizedFamily,
  relativeSource,
  rematerialize,
  readingDiagnostic,
  relativeToDesign,
  scanDesign,
  snapshotExplain,
  withoutDurations,
  writeBackExplain,
} from "./src/readings";
import { baseChanges } from "./src/base";
import { type ChangesOptions, parseChangesArgs, runChangesCommand } from "./src/changes";
import { type ExplainCliCommand, parseExplainArgs, runExplainCommand } from "./src/explain";
import { type DiffCliOptions, parseDiffArgs, runDiffCommand } from "./src/patch/command";
import { type GherkinCliOptions, parseGherkinArgs, runGherkinCommand } from "./src/gherkin-cmd";
import { locateDesign } from "./src/git";
import { hotspotsCommand } from "./src/hotspots";
import { type HelpTopic, USAGE, helpText, isHelpTopic } from "./src/help";
import { compileLikeC4, type Structure } from "./src/compile/likec4";
import { compileBehavior, type QuintError, type QuintModule, type TraceSpool, type VirtualStage, withTraceSpool } from "./src/compile/quint";
import { compileVdm, type VdmProject } from "./src/compile/vdm";
import { shutdownVdmPool } from "./src/compile/vdm-host";
import type { EvalItem } from "./src/evaluate";
import { type Admission, admit, blockedRules } from "./src/explore/gate";
import { sampleRules } from "./src/explore/samples";
import { checkObligations, looseExamples, samplePredicates } from "./src/explore/vdm";
import { looseRules } from "./src/loose";
import { type Diagnostic, assertNever, diag, element, format, global, theory } from "./src/diag";
import { SIMULATION, coverWitnesses, runBehavior } from "./src/behavior";
import { type ContractGen, generateContract } from "./src/gen/contract";
import { contractErrorDiagnostics, generateSettled } from "./src/gen/settle";
import { generateStructure } from "./src/gen/structure";
import { NotInstalled } from "./src/install";
import { withRestoredIo } from "./src/io";
import { type Locale, defaultLocale, localeUsage, parseLocale } from "./src/locale";
import { contractElements, contractFileOf, elementOfModule, moduleNameOf, subjectOfModule, theoryImporters } from "./src/model";
import { replay } from "./src/replay";
import { behaviorNameRules, behaviorSubject, callRules, contractLayeringRules, importCycleRules, isRunnable, moduleRules, theoryModuleRules, vocabRules } from "./src/rules/cross";
import { structureRules } from "./src/rules/structure";
import { type Scope, partition, resolveScope } from "./src/scope";
import { obligationRules } from "./src/obligations";
import { deadActionRules, participantRules } from "./src/participants";
import { evalCommand, parseEvalArgs } from "./src/evalcmd";
import { conceptRules } from "./src/rules/concepts";
import { hintRules } from "./src/rules/hints";
import { requirementRules } from "./src/rules/requirements";
import { initialRules } from "./src/rules/init";
import { arityRules } from "./src/rules/arity";
import { bodyRules } from "./src/rules/body";
import { implicitRules } from "./src/rules/implicit";
import { stateSpaceRules } from "./src/rules/state-space";
import { setup } from "./src/setup";
import { type Status, deriveStatus } from "./src/status";
import { render } from "./src/render";
import { serve } from "./src/serve";

interface Layout {
  readonly root: string;
  readonly structure: string;
  readonly theory: string;
  readonly contract: string;
  readonly behavior: string;
  readonly gen: string;
}

const layout = (root: string): Layout => ({
  root,
  structure: join(root, "structure"),
  theory: join(root, "theory"),
  contract: join(root, "contract"),
  behavior: join(root, "behavior"),
  gen: join(root, ".gen"),
});

function scanVdmImports(file: string): readonly string[] {
  try {
    const text = readFileSync(file, "utf8").replace(/--[^\n]*/g, "");
    const header = text.match(/\bimports\b([\s\S]*?)\b(?:exports|definitions)\b/);
    if (!header) return [];
    return [...header[1]!.matchAll(/\bfrom\s+([A-Za-z][A-Za-z0-9_]*)\b/g)].map((m) => m[1]!);
  } catch {
    return [];
  }
}

async function front(l: Layout, view: string | null, typecheckContract = true, buildOutputs = true) {
  const diagnostics: Diagnostic[] = [];
  const c4 = await compileLikeC4(l.structure);
  diagnostics.push(...c4.diagnostics);
  if (c4.kind === "failed") {
    return {
      diagnostics,
      structure: null,
      scope: { kind: "all" } as const,
      project: null,
      admission: null,
      contract: null,
      structureJson: null,
      vdmFiles: [] as string[],
      contractFiles: [] as string[],
      theoryFiles: [] as string[],
      theoryModules: new Set<string>(),
      importers: new Map<string, readonly string[]>(),
      subjectOf: () => global,
      checked: null,
      contractErrors: [] as readonly QuintError[],
    };
  }
  const s = c4.structure;
  const scope = resolveScope(s, view);
  const structureJson = buildOutputs ? generateStructure(s) : null;
  const theoryFiles = filesIn(l.theory, ".vdmsl");
  const contractFiles = filesIn(l.contract, ".vdmsl");
  const vdmFiles = [...theoryFiles, ...contractFiles];
  const fileOwner = new Map(contractElements(s).map((e) => [contractFileOf(e.fqn), e.fqn]));
  const owner = elementOfModule(s);
  const theoryFileSet = new Set(theoryFiles);
  const theoryFileModules = new Set(theoryFiles.map((f) => basename(f, ".vdmsl")).filter((m) => !owner.has(m)));
  const preImports = new Map<string, readonly string[]>();
  for (const f of contractFiles) {
    const fqn = fileOwner.get(basename(f));
    if (fqn !== undefined) preImports.set(moduleNameOf(fqn), scanVdmImports(f));
  }
  for (const f of theoryFiles) {
    const mod = basename(f, ".vdmsl");
    if (!owner.has(mod)) preImports.set(mod, scanVdmImports(f));
  }
  const preImporters = theoryImporters(s, theoryFileModules, (m) => preImports.get(m) ?? []);
  const vdm = scope.kind === "unknown" ? null : await compileVdm(vdmFiles, (f) => {
    if (theoryFileSet.has(f)) {
      const mod = basename(f, ".vdmsl");
      return theory(mod, preImporters.get(mod) ?? []);
    }
    const fqn = fileOwner.get(basename(f));
    return fqn ? element(fqn) : global;
  });
  if (vdm !== null) diagnostics.push(...vdm.diagnostics);
  const project: VdmProject | null = vdm?.kind === "ok" ? vdm.project : null;
  const theoryModules = new Set(theoryFileModules);
  if (project) {
    for (const m of project.modules) if (theoryFileSet.has(m.file) && !owner.has(m.name)) theoryModules.add(m.name);
  }
  const byName = new Map((project?.modules ?? []).map((m) => [m.name, m]));
  const importers = project
    ? theoryImporters(s, theoryModules, (m) => byName.get(m)?.imports.map((i) => i.module) ?? [])
    : preImporters;
  const checked = scope.kind === "view"
    ? new Set([
        ...[...owner].filter(([, fqn]) => scope.nodes.has(fqn)).map(([m]) => m),
        ...[...theoryModules].filter((t) => (importers.get(t) ?? []).some((fqn) => scope.nodes.has(fqn))),
      ])
    : null;
  const subjectOf = subjectOfModule(s, theoryModules, importers);
  let admission: Admission | null = null;
  let contract: ContractGen | null = null;
  let contractErrors: readonly QuintError[] = [];
  if (project) {
    const model = [...importCycleRules(project, subjectOf), ...arityRules(project, subjectOf), ...bodyRules(project, subjectOf), ...implicitRules(project, subjectOf), ...stateSpaceRules(project, subjectOf)];
    admission = await admit(vdmFiles, project, model, subjectOf);
    diagnostics.push(...model, ...admission.diagnostics);
    if (buildOutputs && admission.blocked.length === 0) {
      if (typecheckContract) {
        const settled = await generateSettled(project, new Set(owner.keys()), subjectOf, admission.initials, theoryModules);
        contract = settled.contract;
        contractErrors = settled.errors;
      } else {
        contract = generateContract(project, new Set(owner.keys()), subjectOf, admission.initials, theoryModules);
      }
      diagnostics.push(...contract.diagnostics);
    }
  }
  return { diagnostics, structure: s, scope, project, admission, contract, contractErrors, structureJson, vdmFiles, contractFiles, theoryFiles, theoryModules, importers, subjectOf, checked };
}

async function gen(l: Layout, extra: readonly Diagnostic[]): Promise<number> {
  const f = await front(l, null);
  const ds = [...extra, ...f.diagnostics];
  const errors = ds.filter((d) => d.severity === "error");
  for (const d of ds) console.log(format(d));
  if (errors.length > 0 || !f.structureJson || !f.contract) {
    console.log(`\nnot generated: ${errors.length} error(s)`);
    return 1;
  }
  mkdirSync(l.gen, { recursive: true });
  replaceFile(join(l.gen, "structure.json"), f.structureJson);
  replaceFile(join(l.gen, "contract.qnt"), f.contract.text);
  pruneGen(l.gen, GEN_FILES);
  console.log(`generated ${join(l.gen, "structure.json")} and ${join(l.gen, "contract.qnt")}`);
  return 0;
}

const GEN_FILES: readonly string[] = ["structure.json", "contract.qnt"];

function pruneGen(dir: string, keep: readonly string[]): void {
  for (const name of readdirSync(dir)) {
    const generated = GEN_FILES.includes(basename(groupPathOf(`.gen/${name}`)));
    if (generated && !keep.includes(name)) rmSync(join(dir, name));
  }
}

function reportFamily(design: DesignFiles, conclusion: string): number {
  const note = annotation(design.readings, design.readings);
  for (const d of design.diagnostics) console.log(`${format(d)}${note}`);
  const count = (severity: Diagnostic["severity"]): number => design.diagnostics.filter((d) => d.severity === severity).length;
  console.log(`\n${conclusion}: ${count("error")} error(s), ${count("warning")} warning(s); none of the ${design.readings.length} precisifications was expanded`);
  return 1;
}

async function genPrecisifications(design: DesignFiles, precisifications: readonly string[]): Promise<number> {
  if (oversizedFamily(design) !== null) return reportFamily(design, "not generated");
  return withTempDir("/tmp/ssot-gen-", async (stage) => {
    const outs = await Promise.all(precisifications.map(async (precisification) => {
      const view = materialize(design, precisification, join(stage, precisification));
      const f = await front(layout(view.root), null);
      return { precisification, f, diagnostics: [...design.diagnostics, ...f.diagnostics].map((d) => readingDiagnostic(view, d)) };
    }));
    const merged = mergeAcross(outs.map((o) => ({ reading: o.precisification, items: o.diagnostics })), diagnosticKey);
    for (const m of merged) console.log(formatMerged(m, annotation(m.readings, precisifications)));
    const errors = merged.filter((m) => m.item.source.severity === "error").length;
    if (errors > 0 || outs.some((o) => !o.f.structureJson || !o.f.contract)) {
      console.log(`\nnot generated: ${errors} error(s)`);
      return { kind: "discard", value: 1 };
    }
    const dir = join(design.root, ".gen");
    mkdirSync(dir, { recursive: true });
    const written: string[] = [];
    for (const o of outs) {
      const structure = join(dir, `structure@${o.precisification}.json`);
      const contract = join(dir, `contract@${o.precisification}.qnt`);
      replaceFile(structure, o.f.structureJson!);
      replaceFile(contract, o.f.contract!.text);
      written.push(`${structure} and ${contract}`);
    }
    pruneGen(dir, precisifications.flatMap((p) => [`structure@${p}.json`, `contract@${p}.qnt`]));
    for (const line of written) console.log(`generated ${line}`);
    return { kind: "discard", value: 0 };
  });
}

function freshness(l: Layout, name: string, expected: string): Diagnostic[] {
  const path = join(l.gen, name);
  const actual = existsSync(path) ? readFileSync(path, "utf8") : null;
  if (actual === expected) return [];
  return [
    diag(
      "gen.stale",
      global,
      { file: path, line: 1, col: 1 },
      actual === null
        ? `.gen/${name} is missing; run 'ssot gen'`
        : `.gen/${name} is stale (differs from regenerated output); run 'ssot gen'`,
    ),
  ];
}

interface CheckOptions {
  readonly view: string | null;
  readonly samples: number;
  readonly steps: number;
  readonly seed: string;
  readonly deadlineMs: number;
}

interface CheckRun {
  readonly kind: "ran";
  readonly structure: Structure | null;
  readonly scope: Scope;
  readonly diagnostics: readonly Diagnostic[];
  readonly behavior: readonly QuintModule[];
  readonly behaviorOf: ReadonlyMap<Diagnostic, string>;
  readonly project: VdmProject | null;
  readonly importers: ReadonlyMap<string, readonly string[]>;
  readonly info: readonly string[];
}

type Settled<T> = { readonly kind: "value"; readonly value: T } | { readonly kind: "thrown"; readonly error: unknown };

function settle<T>(p: Promise<T>): Promise<Settled<T>> {
  return p.then((value): Settled<T> => ({ kind: "value", value }), (error: unknown): Settled<T> => ({ kind: "thrown", error }));
}

function unwrap<T>(s: Settled<T>): T {
  if (s.kind === "thrown") throw s.error;
  return s.value;
}

type ModuleVerification =
  | { readonly kind: "skipped"; readonly info: string }
  | { readonly kind: "verified"; readonly module: string; readonly diagnostics: readonly Diagnostic[]; readonly info: readonly string[] };

interface BehaviorInput {
  readonly structure: Structure;
  readonly project: VdmProject;
  readonly admission: Admission;
  readonly vdmFiles: readonly string[];
  readonly behavior: readonly QuintModule[];
  readonly stage: string;
  readonly work: string;
  readonly mapFile: (p: string) => string;
  readonly options: CheckOptions;
  readonly callModules: ReadonlySet<string> | null;
  readonly importers: ReadonlyMap<string, readonly string[]>;
  readonly virtual?: VirtualStage;
  readonly spool: TraceSpool;
}

function verifyBehavior(x: BehaviorInput): Promise<readonly ModuleVerification[]> {
  const { structure: s, options: o, callModules } = x;
  return Promise.all(x.behavior.filter(isRunnable).map(async (q): Promise<ModuleVerification> => {
    if (callModules !== null && !q.decls.some((d) => d.modules.some((m) => callModules.has(m)) || (d.varType !== null && callModules.has(d.varType.module))))
      return { kind: "skipped", info: `behavior ${q.name}: does not reference generated modules in view; skipping simulation, witnesses, and replay` };
    const callVar = q.decls.find((d) => d.isCallVar)?.name ?? null;
    const file = join(x.stage, "behavior", `${q.name}.qnt`);
    const [run, cover] = await Promise.all([
      runBehavior(file, q.name, callVar, x.work, { ...o, spool: x.spool }, x.mapFile, (mods) => behaviorSubject(s, mods, x.importers), q.stage, x.virtual),
      coverWitnesses(file, q, x.work, { spool: x.spool, samples: o.samples * 10, steps: o.steps, seed: o.seed, deadlineMs: o.deadlineMs, callModules, virtual: x.virtual }),
    ]);
    const traces = [...run.traces, ...cover.traces];
    const r = await replay({ structure: s, project: x.project, initials: x.admission.initials, vdmFiles: x.vdmFiles, module: q, callVar, traces, callModules });
    const dead = callModules === null && run.diagnostics.length === 0 && cover.diagnostics.length === 0
      ? deadActionRules(s, q, x.project, traces, x.importers)
      : [];
    return {
      kind: "verified",
      module: q.name,
      diagnostics: [...run.diagnostics, ...cover.diagnostics, ...dead, ...r.diagnostics],
      info: [
        `behavior ${q.name}: simulated ${run.traces.length} trace(s) (${run.ms}ms)`,
        `behavior ${q.name}: witnesses ${[...cover.reached].map(([w, c]) => `${w} (directed, ${c.states} states, ${c.ms}ms)`).join(", ") || "(none)"}`,
        `behavior ${q.name}: replayed ${[...r.replayed].map(([k, n]) => `${k}x${n}`).join(", ") || "(none)"}`,
        ...[...r.outcomes].map(([op, counts]) => `behavior ${q.name}: outcomes ${op}: ${[...counts].map(([v, n]) => `${v}x${n}`).join(", ")}`),
      ],
    };
  }));
}

async function runCheck(l: Layout, o: CheckOptions, stage: string, spool: TraceSpool, ensureStage?: () => void): Promise<CheckRun | { readonly kind: "unknown"; readonly id: string }> {
  const f = await front(l, o.view);
  const scope = f.scope;
  if (scope.kind === "unknown") return { kind: "unknown", id: scope.id };
  const ds: Diagnostic[] = [...f.diagnostics];
  const info: string[] = [];
  const s: Structure | null = f.structure;
  const ready = s && f.admission ? f.admission.ready : null;
  const obligations = ready ? settle(checkObligations(ready, f.checked)) : null;
  const samples = ready ? settle(samplePredicates(ready, f.checked)) : null;
  const loose = ready ? settle(looseExamples(ready, f.checked, o.deadlineMs)) : null;
  let obligationsAt = ds.length;
  if (s) {
    ds.push(...structureRules(s, viewSizeWaiver(l.root)));
    ds.push(...freshness(l, "structure.json", f.structureJson!));
    ds.push(...moduleRules(s, f.contractFiles, f.project));
    ds.push(...theoryModuleRules(s, f.theoryFiles, f.project, f.importers));
    if (f.project) ds.push(...contractLayeringRules(s, f.project, f.theoryModules, f.importers));
    obligationsAt = ds.length;
  }

  const behavior: QuintModule[] = [];
  const work = join(stage, "work");
  let stageMaterialized = false;
  let virtual: VirtualStage | undefined;
  const mapFile = (p: string): string => {
    const n = p.startsWith("/private/tmp/") ? p.slice("/private".length) : p;
    if (n.startsWith(join(stage, "behavior"))) return join(l.behavior, n.slice(join(stage, "behavior").length + 1));
    if (n.startsWith(join(stage, ".gen"))) return join(l.gen, n.slice(join(stage, ".gen").length + 1));
    return n;
  };
  if (s && f.contract) {
    const contract = f.contract;
    ds.push(...freshness(l, "contract.qnt", contract.text));
    const staged = join(stage, ".gen", "contract.qnt");
    const owner = elementOfModule(s);
    const generated = new Set(["contract", ...contract.generatedModules, ...owner.keys()]);
    const behaviorFiles = filesIn(l.behavior, ".qnt");
    const virtualFiles = new Map<string, string>();
    virtualFiles.set(resolve(staged), contract.text);
    const stagedBehaviors: { readonly dst: string; readonly content: string }[] = [];
    for (const file of behaviorFiles) {
      const dst = join(stage, "behavior", basename(file));
      const content = readFileSync(file, "utf8");
      virtualFiles.set(resolve(dst), content);
      stagedBehaviors.push({ dst, content });
    }
    const materialize = (): void => {
      if (stageMaterialized) return;
      stageMaterialized = true;
      ensureStage?.();
      mkdirSync(join(stage, "behavior"), { recursive: true });
      mkdirSync(join(stage, ".gen"), { recursive: true });
      mkdirSync(work, { recursive: true });
      replaceFile(staged, contract.text);
      for (const item of stagedBehaviors) replaceFile(item.dst, item.content);
    };
    virtual = { files: virtualFiles, materialize };
    const compiled = await Promise.all(behaviorFiles.map((file) =>
      compileBehavior(join(stage, "behavior", basename(file)), basename(file, ".qnt"), generated, work, mapFile, {
        origins: contract.origins,
        subjectOf: f.subjectOf,
      }, f.contractErrors.length === 0, false, virtual)));
    const generatedFile = join(l.gen, "contract.qnt");
    ds.push(...contractErrorDiagnostics(contract, f.contractErrors, f.subjectOf, generatedFile));
    for (const r of compiled) {
      ds.push(...(f.contractErrors.length > 0 ? r.diagnostics.filter((d) => d.at?.file !== generatedFile) : r.diagnostics));
      if (r.kind === "ok") behavior.push(r.module);
    }
    if (f.project) {
      ds.push(...behaviorNameRules(s, f.project, behavior, f.theoryModules, f.importers));
      ds.push(...callRules(s, behavior, contract.callModules, f.importers));
      ds.push(...(await participantRules(s, behavior, f.project, f.importers)));
      ds.push(...(await initialRules(s, f.project, behavior)));
    }
  }
  if (s && f.project && f.contract) ds.push(...hintRules(s, f.project, behavior, f.theoryModules, f.importers));
  if (s && f.project) ds.push(...conceptRules({
    project: f.project,
    behavior,
    subjectOf: f.subjectOf,
    behaviorSubjectOf: (q) => behaviorSubject(s, q.contracts, f.importers),
  }));
  if (s) ds.push(...vocabRules(s, f.project, behavior, f.theoryModules));
  ds.push(...requirementRules({
    root: l.root,
    vdm: f.project?.modules ?? null,
    theoryModules: f.theoryModules,
    behavior: behavior.length === filesIn(l.behavior, ".qnt").length ? behavior : null,
    subjectOf: f.subjectOf,
    behaviorSubjectOf: (q) => (s ? behaviorSubject(s, q.contracts, f.importers) : global),
  }));

  const owner = s ? elementOfModule(s) : new Map<string, string>();
  const callModules = scope.kind === "all" ? null : new Set(
    (f.contract?.callModules ?? []).filter((m) => {
      const element = owner.get(m);
      return element !== undefined && scope.nodes.has(element);
    }),
  );
  let verification: Promise<Settled<readonly ModuleVerification[]>> | null = null;
  if (f.admission && f.admission.blocked.length > 0) {
    ds.push(...blockedRules(f.admission.blocked, f.subjectOf));
    info.push("contract.qnt and behavior were not generated, compared or run: some VDM modules have model errors");
  } else if (callModules !== null && callModules.size === 0) {
    info.push("view has no generated Call modules: skipping simulation, witnesses, and replay");
  } else if (s && f.project && f.admission && f.contract && !ds.some((d) => d.severity === "error")) {
    verification = settle(verifyBehavior({ structure: s, project: f.project, admission: f.admission, vdmFiles: f.vdmFiles, behavior, stage, work, mapFile, options: o, callModules, importers: f.importers, virtual, spool }));
  }
  if (obligations && s) {
    const po = unwrap(await obligations);
    switch (po.kind) {
      case "ok": {
        const r = obligationRules(po.obligations, f.subjectOf);
        ds.splice(obligationsAt, 0, ...r.diagnostics);
        info.unshift(r.summary);
        break;
      }
      case "failed":
        ds.splice(obligationsAt, 0, po.diagnostic);
        break;
      default:
        assertNever(po);
    }
  }
  if (samples && f.project) ds.push(...sampleRules(f.project, unwrap(await samples), f.subjectOf));
  if (loose) {
    const r = unwrap(await loose);
    switch (r.kind) {
      case "ok":
        ds.push(...looseRules(r.modules, f.subjectOf));
        break;
      case "failed":
      case "deadline":
        ds.push(r.diagnostic);
        break;
      default:
        assertNever(r);
    }
  }
  const behaviorOf = new Map<Diagnostic, string>();
  if (verification) {
    const modules = unwrap(await verification);
    if (!ds.some((d) => d.severity === "error")) {
      for (const m of modules) {
        switch (m.kind) {
          case "skipped":
            info.push(m.info);
            break;
          case "verified":
            for (const d of m.diagnostics) behaviorOf.set(d, m.module);
            ds.push(...m.diagnostics);
            info.push(...m.info);
            break;
          default:
            assertNever(m);
        }
      }
    }
  }
  return { kind: "ran", structure: s, scope, diagnostics: ds, behavior, behaviorOf, project: f.project, importers: f.importers, info };
}

function citesTrace(stage: string, text: string): boolean {
  return text.split(`${stage}/`).slice(1).some((rest) => /^(?:[^\s/]+\/){2,}t_\d+\.itf\.json(?![\w.-])/.test(rest));
}

function exitOf(ds: readonly Diagnostic[]): 0 | 1 | 3 {
  return ds.some((d) => d.severity === "error") ? 1 : ds.some((d) => d.rule === "resource.deadline") ? 3 : 0;
}

async function baseLines(root: string, base: string, scope: Extract<Scope, { kind: "view" }>, run: CheckRun & { readonly structure: Structure }, precisification: string | null): Promise<string[]> {
  const r = await baseChanges(root, base, scope, run.structure, run.behavior, elementOfModule(run.structure), run.importers, precisification);
  if (r.kind === "failed") return [`guard: failed to list changes since ${base}: ${r.message}`];
  if (r.changes.length === 0) return [`guard: no out-of-view changes since ${base} for view ${scope.id}`];
  return r.changes.map((c) => `guard: out-of-view change since ${base}: ${c.path} (${c.what}) -> ${c.owner ? `delegate to ${c.owner.skill} (target: ${c.owner.target})` : "unassigned"}`);
}

const verdictOf = (exit: 0 | 1 | 3): string => (exit === 1 ? "FAIL" : exit === 3 ? "INCOMPLETE" : "PASS");

const whereOf = (scope: Scope): string => (scope.kind === "view" ? `view ${scope.id} (${[...scope.nodes].sort().join(", ")})` : "all");

async function check(l: Layout, extra: readonly Diagnostic[], o: CheckOptions, guardBase: string | null): Promise<number> {
  return withLazyTempDir("/tmp/ssot-check-", async (lazy) => {
    const stage = lazy.path;
    const run = await withTraceSpool((spool) => runCheck(l, o, stage, spool, lazy.ensure));
    if (run.kind === "unknown") {
      console.log(`no element view with id '${run.id}'`);
      return { kind: "discard", value: 2 };
    }
    const scope = run.scope;
    const { shown, hidden } = partition(scope, [...extra, ...run.diagnostics]);
    const lines = shown.map(format);
    for (const i of run.info) lines.push(`info ${i}`);
    if (guardBase !== null && scope.kind === "view" && run.structure) lines.push(...(await baseLines(l.root, guardBase, scope, { ...run, structure: run.structure }, null)));
    const errors = shown.filter((d) => d.severity === "error").length;
    const warnings = shown.filter((d) => d.severity === "warning").length;
    const exit = exitOf(shown);
    const retain = lines.some((line) => citesTrace(stage, line));
    for (const line of lines) console.log(line);
    console.log(`\n${verdictOf(exit)} ${whereOf(scope)}: ${errors} error(s), ${warnings} warning(s)${hidden > 0 ? `; ${hidden} out-of-view omitted` : ""}${retain ? `; traces retained at ${stage}` : ""}`);
    return { kind: retain ? "retain" : "discard", value: exit };
  });
}

interface PrecisificationCheck {
  readonly precisification: string;
  readonly scope: Scope;
  readonly shown: readonly ReadingDiagnostic[];
  readonly hidden: number;
  readonly info: readonly string[];
  readonly base: readonly string[];
}

interface MissingView {
  readonly precisification: string;
  readonly id: string;
}

type PrecisificationRuns<T> = { readonly kind: "ran"; readonly runs: readonly T[]; readonly missing: readonly MissingView[] } | ({ readonly kind: "unknown" } & MissingView);

async function runPrecisifications<T>(design: DesignFiles, precisifications: readonly string[], o: CheckOptions, stage: string, use: (view: ReadingView, run: CheckRun) => Promise<T>): Promise<PrecisificationRuns<T>> {
  const runs = await withTraceSpool((spool) => Promise.all(precisifications.map(async (precisification) => {
    const view = materialize(design, precisification, join(stage, precisification, "design"));
    const runStage = join(stage, precisification, "run");
    mkdirSync(runStage, { recursive: true });
    const run = await runCheck(layout(view.root), o, runStage, spool);
    return run.kind === "unknown" ? ({ kind: "unknown", id: run.id, precisification } as const) : ({ kind: "ran", value: await use(view, run) } as const);
  })));
  const ran = runs.flatMap((r) => (r.kind === "ran" ? [r.value] : []));
  const missing = runs.flatMap((r): MissingView[] => (r.kind === "unknown" ? [{ precisification: r.precisification, id: r.id }] : []));
  if (ran.length === 0 && missing.length > 0) return { kind: "unknown", ...missing[0]! };
  return { kind: "ran", runs: ran, missing };
}

async function checkPrecisifications(design: DesignFiles, precisifications: readonly string[], annotate: boolean, o: CheckOptions, guardBase: string | null): Promise<number> {
  return withTempDir("/tmp/ssot-check-", async (stage) => {
    const ran = await runPrecisifications(design, precisifications, o, stage, async (view, run): Promise<PrecisificationCheck> => {
      const { shown, hidden } = partition(run.scope, [...design.diagnostics, ...run.diagnostics]);
      const lines = guardBase !== null && run.scope.kind === "view" && run.structure ? await baseLines(design.root, guardBase, run.scope, { ...run, structure: run.structure }, view.reading) : [];
      return { precisification: view.reading, scope: run.scope, shown: shown.map((d) => readingDiagnostic(view, d)), hidden, info: run.info.map(view.restoreText), base: lines };
    });
    if (ran.kind === "unknown") {
      console.log(`no element view with id '${ran.id}' (precisification ${ran.precisification})`);
      return { kind: "discard", value: 2 };
    }
    const note = (ps: readonly string[]): string => (annotate ? annotation(ps, precisifications) : "");
    const diagnostics = mergeAcross(ran.runs.map((r) => ({ reading: r.precisification, items: r.shown })), diagnosticKey);
    const lines = [
      ...ran.missing.map((m) => `info precisification ${m.precisification} has no element view with id '${m.id}'; skipped`),
      ...diagnostics.map((m) => formatMerged(m, note(m.readings))),
      ...mergeAcross(ran.runs.map((r) => ({ reading: r.precisification, items: r.info })), withoutDurations).map((m) => `info ${mergedLine(m)}${note(m.readings)}`),
      ...mergeAcross(ran.runs.map((r) => ({ reading: r.precisification, items: r.base })), (s) => s).map((m) => `${m.item}${note(m.readings)}`),
    ];
    const shown = diagnostics.map((m) => m.item.source);
    const count = (ds: readonly Diagnostic[], severity: Diagnostic["severity"]): number => ds.filter((d) => d.severity === severity).length;
    const sourcesOf = (r: PrecisificationCheck): Diagnostic[] => r.shown.map((d) => d.source);
    const exit = exitOf(shown);
    const retain = lines.some((line) => citesTrace(stage, line));
    for (const line of lines) console.log(line);
    const tally = (r: PrecisificationCheck): string => `${count(sourcesOf(r), "error")} error(s), ${count(sourcesOf(r), "warning")} warning(s)${r.hidden > 0 ? `; ${r.hidden} out-of-view omitted` : ""}`;
    const kept = retain ? `; traces retained at ${stage}` : "";
    const first = ran.runs[0]!;
    if (annotate) {
      console.log("");
      for (const r of ran.runs) console.log(`precisification ${r.precisification}: ${verdictOf(exitOf(sourcesOf(r)))} ${whereOf(r.scope)}: ${tally(r)}`);
      const checked = ran.runs.map((r) => r.precisification).join(", ");
      const covered = ran.missing.length === 0 ? `all precisifications: ${checked}` : `checked: ${checked}; skipped: ${ran.missing.map((m) => m.precisification).join(", ")}`;
      console.log(`${verdictOf(exit)} ${first.scope.kind === "view" ? `view ${first.scope.id}` : "all"} (${covered}): ${count(shown, "error")} error(s), ${count(shown, "warning")} warning(s)${kept}`);
    } else console.log(`\n${verdictOf(exit)} ${whereOf(first.scope)} (precisification ${first.precisification}): ${tally(first)}${kept}`);
    return { kind: retain ? "retain" : "discard", value: exit };
  });
}

const STATUS_NONE_NOTE = "no derived errors or missing #contract modules; does not prove requirement coverage or decomposition depth";

function statusLine(result: Status, json: boolean): string {
  switch (result.kind) {
    case "frontier":
      return JSON.stringify({ kind: "frontier", skill: result.skill, target: result.target, reason: result.reason });
    case "none":
      return json
        ? JSON.stringify({ kind: "none", frontier: null, note: STATUS_NONE_NOTE })
        : `frontier: none (${STATUS_NONE_NOTE})`;
    case "incomplete":
      return json
        ? JSON.stringify({ kind: "incomplete", frontier: null, reason: result.reason })
        : `frontier: blocked (incomplete: ${result.reason})`;
    default:
      return assertNever(result);
  }
}

function statusOf(l: Layout, run: CheckRun, diagnostics: readonly Diagnostic[], shownPath: (file: string) => string): Status {
  return deriveStatus({
    root: l.root,
    structure: run.structure,
    diagnostics,
    behaviorOf: run.behaviorOf,
    behaviorModules: filesIn(l.behavior, ".qnt").map((f) => basename(f, ".qnt")),
    contractFiles: new Set(filesIn(l.contract, ".vdmsl").map((f) => basename(f))),
    exit: exitOf(diagnostics),
    shownPath,
  });
}

async function status(l: Layout, extra: readonly Diagnostic[], o: CheckOptions, json: boolean): Promise<number> {
  return withLazyTempDir("/tmp/ssot-check-", async (lazy) => {
    const stage = lazy.path;
    const run = await withTraceSpool((spool) => runCheck(l, o, stage, spool, lazy.ensure));
    if (run.kind === "unknown") throw new Error("full check should not resolve an unknown view");
    const result = statusOf(l, run, [...extra, ...run.diagnostics], (file) => relativeToDesign(l.root, file));
    const line = statusLine(result, json);
    console.log(line);
    return { kind: citesTrace(stage, line) ? "retain" : "discard", value: result.kind === "incomplete" ? 3 : 0 };
  });
}

const statusRank = (status: Status): 0 | 1 | 2 => {
  switch (status.kind) {
    case "frontier":
      return 0;
    case "incomplete":
      return 1;
    case "none":
      return 2;
    default:
      return assertNever(status);
  }
};

function mergedStatusLine(result: Status, precisifications: readonly string[], all: readonly string[], warnings: readonly string[], json: boolean): string {
  const shared = { precisifications: precisifications.length === all.length ? "all" : precisifications, ...(warnings.length === 0 ? {} : { warnings }) };
  const text = (): string => `${statusLine(result, false)}${annotation(precisifications, all)}`;
  switch (result.kind) {
    case "frontier":
      return JSON.stringify({ kind: "frontier", skill: result.skill, target: result.target, reason: result.reason, ...shared });
    case "none":
      return json ? JSON.stringify({ kind: "none", frontier: null, note: STATUS_NONE_NOTE, ...shared }) : text();
    case "incomplete":
      return json ? JSON.stringify({ kind: "incomplete", frontier: null, reason: result.reason, ...shared }) : text();
    default:
      return assertNever(result);
  }
}

function statusLines(merged: readonly { readonly item: Status; readonly readings: readonly string[] }[], design: DesignFiles, json: boolean): string[] {
  const warnings = design.diagnostics.filter((d) => d.severity === "warning").map((d) => `${d.rule}: ${d.message}`);
  const lines = merged.map((m) => mergedStatusLine(m.item, m.readings, design.readings, warnings, json));
  const carried = json || merged.some((m) => m.item.kind === "frontier");
  return carried ? lines : [...lines, ...warnings.map((w) => `warning ${w}`)];
}

function familyStatus(design: DesignFiles, json: boolean): number {
  const result = deriveStatus({
    root: design.root,
    structure: null,
    diagnostics: design.diagnostics,
    behaviorOf: new Map(),
    behaviorModules: [],
    contractFiles: new Set(),
    exit: 1,
    shownPath: (file) => relativeToDesign(design.root, file),
  });
  for (const line of statusLines([{ item: result, readings: design.readings }], design, json)) console.log(line);
  return 0;
}

async function statusPrecisifications(design: DesignFiles, precisifications: readonly string[], o: CheckOptions, json: boolean): Promise<number> {
  return withTempDir("/tmp/ssot-check-", async (stage) => {
    const ran = await runPrecisifications(design, precisifications, o, stage, async (view, run) => {
      const result = statusOf(layout(view.root), run, [...design.diagnostics, ...run.diagnostics], (file) => relativeSource(view, file));
      const next: Status = result.kind === "none" ? result : { ...result, reason: view.restoreText(result.reason) };
      return { precisification: view.reading, status: next };
    });
    if (ran.kind === "unknown") throw new Error("full check should not resolve an unknown view");
    const merged = mergeAcross(ran.runs.map((r) => ({ reading: r.precisification, items: [r.status] })), (s) => JSON.stringify(s))
      .sort((a, b) => statusRank(a.item) - statusRank(b.item));
    const lines = statusLines(merged, design, json);
    for (const line of lines) console.log(line);
    return {
      kind: lines.some((line) => citesTrace(stage, line)) ? "retain" : "discard",
      value: ran.runs.some((r) => r.status.kind === "incomplete") ? 3 : 0,
    };
  });
}

type Command =
  | { readonly kind: "setup" }
  | { readonly kind: "hotspots"; readonly path: string; readonly args: readonly string[] }
  | { readonly kind: "explain"; readonly explain: ExplainCliCommand; readonly precisification: string | null }
  | { readonly kind: "diff"; readonly options: DiffCliOptions; readonly precisification: string | null }
  | { readonly kind: "gherkin"; readonly options: GherkinCliOptions; readonly precisification: string | null }
  | { readonly kind: "changes"; readonly options: ChangesOptions }
  | { readonly kind: "gen"; readonly l: Layout }
  | { readonly kind: "render"; readonly l: Layout; readonly out: string | null; readonly precisification: string | null }
  | { readonly kind: "serve"; readonly l: Layout; readonly precisification: string | null; readonly locale: Locale }
  | { readonly kind: "eval"; readonly l: Layout; readonly request: EvalItem; readonly precisification: string | null }
  | { readonly kind: "status"; readonly l: Layout; readonly options: CheckOptions; readonly precisification: string | null; readonly json: boolean }
  | { readonly kind: "check"; readonly l: Layout; readonly options: CheckOptions; readonly guardBase: string | null; readonly precisification: string | null };

type Parsed =
  | { readonly kind: "command"; readonly command: Command }
  | { readonly kind: "help"; readonly topic: HelpTopic | null }
  | { readonly kind: "version" }
  | { readonly kind: "usage"; readonly message: string | null }
  | { readonly kind: "evalUsage"; readonly message: string }
  | { readonly kind: "hotspotsUsage"; readonly message: string }
  | { readonly kind: "changesJsonUsage"; readonly message: string };

const isHelpFlag = (arg: string | undefined): boolean => arg === "--help" || arg === "-h";
const isVersionFlag = (arg: string | undefined): boolean => arg === "--version" || arg === "-V";

const EXPLAIN_SUBCOMMANDS: readonly string[] = ["check", "write", "prune"];

function parseHelp(input: readonly string[]): Parsed | null {
  const [first, second, third] = input;
  if (isVersionFlag(first)) {
    if (input.length > 1) return { kind: "usage", message: `${first} does not accept argument ${second}` };
    return { kind: "version" };
  }
  if (input.length === 1 && (isHelpFlag(first) || first === "help")) return { kind: "help", topic: null };
  if (first === "help") {
    if (input.length > 2) return { kind: "usage", message: `help accepts at most one command name; unexpected argument ${third}` };
    return isHelpTopic(second) ? { kind: "help", topic: second } : { kind: "usage", message: `unknown help topic ${second}` };
  }
  if (!isHelpTopic(first)) return null;
  if (input.length === 2 && isHelpFlag(second)) return { kind: "help", topic: first };
  if (first === "explain" && input.length === 3 && EXPLAIN_SUBCOMMANDS.includes(second!) && isHelpFlag(third)) return { kind: "help", topic: first };
  return null;
}

type PrecisificationFlag =
  | { readonly kind: "ok"; readonly precisification: string | null; readonly argv: readonly string[] }
  | { readonly kind: "usage"; readonly message: string };

const PRECISIFICATION_FLAGS = ["--precisification", "--prec"] as const;

function matchedPrecisificationFlag(arg: string): string | null {
  for (const flag of PRECISIFICATION_FLAGS) {
    if (arg === flag || arg.startsWith(`${flag}=`)) return flag;
  }
  return null;
}

function takePrecisification(argv: readonly string[]): PrecisificationFlag {
  const at = argv.findIndex((arg) => matchedPrecisificationFlag(arg) !== null);
  if (at < 0) return { kind: "ok", precisification: null, argv };
  const arg = argv[at]!;
  const flag = matchedPrecisificationFlag(arg)!;
  const inline = arg.startsWith(`${flag}=`);
  const value = inline ? arg.slice(flag.length + 1) : argv[at + 1];
  if (value === undefined || (!inline && value.startsWith("--"))) return { kind: "usage", message: `${flag} requires a precisification name` };
  const remaining = [...argv.slice(0, at), ...argv.slice(at + (inline ? 1 : 2))];
  if (remaining.some((a) => matchedPrecisificationFlag(a) !== null)) return { kind: "usage", message: "--precisification / --prec may only be specified once" };
  return { kind: "ok", precisification: value, argv: remaining };
}

function parseCommand(input: readonly string[]): Parsed {
  const help = parseHelp(input);
  if (help !== null) return help;
  if (input[0] === "setup" || input[0] === "hotspots") return parseWithPrecisification(input, null);
  const flag = takePrecisification(input);
  if (flag.kind === "usage") {
    if (input[0] === "eval") return { kind: "evalUsage", message: flag.message };
    if (input[0] === "changes" && input.includes("--json")) return { kind: "changesJsonUsage", message: flag.message };
    return { kind: "usage", message: flag.message };
  }
  if (input[0] === "gen" && flag.precisification !== null) return { kind: "usage", message: "gen writes .gen outputs for all precisifications and does not accept --precisification / --prec" };
  return parseWithPrecisification(flag.argv, flag.precisification);
}

type ValueFlag = "--view" | "--guard-base" | "--samples" | "--steps" | "--seed" | "--deadline" | "--out" | "--lang";
type BoolFlag = "--json";

const DESIGN_FLAGS: { readonly [C in "gen" | "check" | "render" | "serve" | "status"]: readonly ValueFlag[] } = {
  gen: [],
  check: ["--view", "--guard-base", "--samples", "--steps", "--seed", "--deadline"],
  render: ["--out"],
  serve: ["--lang"],
  status: ["--deadline"],
};

const DESIGN_BOOL_FLAGS: { readonly [C in "gen" | "check" | "render" | "serve" | "status"]: readonly BoolFlag[] } = {
  gen: [],
  check: [],
  render: [],
  serve: [],
  status: ["--json"],
};

const MAX_SEED = 18446744073709551615n;

type DesignDir = { readonly kind: "ok"; readonly root: string } | { readonly kind: "usage"; readonly message: string };

function designDir(dir: string): DesignDir {
  const root = resolve(dir);
  if (!existsSync(root)) return { kind: "usage", message: `<design> does not exist: ${root}` };
  if (!statSync(root).isDirectory()) return { kind: "usage", message: `<design> is not a directory: ${root}` };
  return { kind: "ok", root };
}

function parseWithPrecisification(argv: readonly string[], precisification: string | null): Parsed {
  const [cmd, dir, ...rest] = argv;
  if (cmd === "setup") return dir === undefined ? { kind: "command", command: { kind: "setup" } } : { kind: "usage", message: `setup does not accept argument ${dir}` };
  if (cmd === "hotspots") {
    if (!dir || dir.startsWith("--")) return { kind: "hotspotsUsage", message: "hotspots requires <path>" };
    return { kind: "command", command: { kind: "hotspots", path: dir, args: rest } };
  }
  if (cmd === "diff") {
    const parsed = parseDiffArgs(argv.slice(1));
    if (parsed.kind === "usage") return { kind: "usage", message: parsed.message };
    return { kind: "command", command: { kind: "diff", options: parsed.options, precisification } };
  }
  if (cmd === "explain") {
    const parsed = parseExplainArgs(argv.slice(1));
    if (parsed.kind === "usage") return { kind: "usage", message: parsed.message };
    return { kind: "command", command: { kind: "explain", explain: parsed.command, precisification } };
  }
  if (cmd === "gherkin") {
    const parsed = parseGherkinArgs(argv.slice(1));
    if (parsed.kind === "usage") return { kind: "usage", message: parsed.message };
    return { kind: "command", command: { kind: "gherkin", options: parsed.options, precisification } };
  }
  if (cmd === "changes") {
    const parsed = parseChangesArgs(argv.slice(1), precisification);
    if (parsed.kind === "usage") {
      if (argv.includes("--json")) return { kind: "changesJsonUsage", message: parsed.message ?? "changes requires <design> and --base <rev>" };
      return { kind: "usage", message: parsed.message };
    }
    return { kind: "command", command: { kind: "changes", options: parsed.options } };
  }
  if (cmd === "eval") {
    if (!dir) return { kind: "evalUsage", message: "eval requires <design>" };
    const parsed = parseEvalArgs(rest);
    if (parsed.kind === "usage") return { kind: "evalUsage", message: parsed.message };
    const design = designDir(dir);
    if (design.kind === "usage") return { kind: "evalUsage", message: design.message };
    return { kind: "command", command: { kind: cmd, l: layout(design.root), request: parsed.request, precisification } };
  }
  if (!dir || dir.startsWith("--") || (cmd !== "gen" && cmd !== "check" && cmd !== "render" && cmd !== "serve" && cmd !== "status")) {
    return { kind: "usage", message: null };
  }
  let view: string | null = null, guardBase: string | null = null, out: string | null = null;
  let json = false;
  let locale: Locale = defaultLocale();
  let samples: number = SIMULATION.samples, steps: number = SIMULATION.steps;
  let seed: string = SIMULATION.seed, deadlineMs: number = SIMULATION.deadlineMs;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!;
    if (!arg.startsWith("--")) return { kind: "usage", message: `${cmd} unexpected argument ${arg}` };
    const boolFlag = DESIGN_BOOL_FLAGS[cmd].find((f) => f === arg);
    if (boolFlag !== undefined) {
      switch (boolFlag) {
        case "--json": json = true; break;
        default: assertNever(boolFlag);
      }
      continue;
    }
    const flag = DESIGN_FLAGS[cmd].find((f) => f === arg);
    if (flag === undefined) return { kind: "usage", message: `${cmd} does not accept option ${arg}` };
    const value = rest[++i];
    if (value === undefined || value.startsWith("--")) return { kind: "usage", message: `${flag} requires a value` };
    switch (flag) {
      case "--view": view = value; break;
      case "--guard-base": guardBase = value; break;
      case "--out": out = value; break;
      case "--lang": {
        const parsed = parseLocale(value);
        if (parsed === null) return { kind: "usage", message: localeUsage(value) };
        locale = parsed;
        break;
      }
      case "--seed":
        if (!/^\d+$/.test(value) || BigInt(value) > MAX_SEED) return { kind: "usage", message: `--seed requires an unsigned 64-bit decimal integer, got ${value}` };
        seed = value;
        break;
      case "--steps":
      case "--samples": {
        const n = Number(value);
        if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n <= 0) return { kind: "usage", message: `${flag} requires a positive integer, got ${value}` };
        if (flag === "--steps") steps = n;
        else samples = n;
        break;
      }
      case "--deadline": {
        const seconds = Number(value);
        if (!Number.isFinite(seconds) || seconds <= 0) return { kind: "usage", message: `--deadline requires a positive number of seconds, got ${value}` };
        deadlineMs = seconds * 1000;
        break;
      }
      default: assertNever(flag);
    }
  }
  const design = designDir(dir);
  if (design.kind === "usage") return design;
  const l = layout(design.root);
  const options = { view, samples, steps, seed, deadlineMs };
  switch (cmd) {
    case "gen": return { kind: "command", command: { kind: cmd, l } };
    case "serve": return { kind: "command", command: { kind: cmd, l, precisification, locale } };
    case "render": return { kind: "command", command: { kind: cmd, l, out, precisification } };
    case "status": return { kind: "command", command: { kind: cmd, l, options, precisification, json } };
    case "check":
      if (guardBase !== null && view === null) return { kind: "usage", message: "--guard-base requires --view" };
      return { kind: "command", command: { kind: cmd, l, options, guardBase, precisification } };
    default: return assertNever(cmd);
  }
}

function usage(message: string): number {
  console.log(`usage error: ${message}`);
  console.log(USAGE);
  return 2;
}

async function inPrecisification(design: DesignFiles, precisification: string, body: (view: ReadingView) => Promise<number>): Promise<number> {
  return withTempDir("/tmp/ssot-prec-", async (dir) => {
    const view = materialize(design, precisification, join(dir, "design"));
    return { kind: "discard", value: await withRestoredIo(view.restoreText, () => body(view)) };
  });
}

async function onPrecisification(root: string, requested: string | null, body: (root: string) => Promise<number>, usageOf: (message: string) => number = usage): Promise<number> {
  const design = scanDesign(root);
  const choice = chooseOne(design, requested);
  switch (choice.kind) {
    case "usage":
      return usageOf(choice.message);
    case "plain":
      return body(root);
    case "one":
      return inPrecisification(design, choice.reading, (view) => body(view.root));
    default:
      return assertNever(choice);
  }
}

async function explainOnPrecisification(command: ExplainCliCommand, requested: string | null): Promise<number> {
  const design = scanDesign(command.design);
  const choice = chooseOne(design, requested);
  switch (choice.kind) {
    case "usage":
      return usage(choice.message);
    case "plain":
      return runExplainCommand(command);
    case "one":
      return inPrecisification(design, choice.reading, async (view) => {
        const before = snapshotExplain(view);
        const code = await runExplainCommand({ ...command, design: view.root });
        switch (command.kind) {
          case "write":
          case "prune":
            writeBackExplain(view, before);
            break;
          case "check":
            break;
          default:
            assertNever(command);
        }
        return code;
      });
    default:
      return assertNever(choice);
  }
}

async function serveOnPrecisification(l: Layout, requested: string | null, locale: Locale, signal?: AbortSignal): Promise<number> {
  const design = scanDesign(l.root);
  const choice = chooseOne(design, requested);
  switch (choice.kind) {
    case "usage":
      return usage(choice.message);
    case "plain":
      return serve({ source: l.root, design: l.root, reading: null, locale, restore: (text) => text, refresh: () => {} }, signal);
    case "one": {
      const precisification = choice.reading;
      return withTempDir("/tmp/ssot-prec-", async (dir) => {
        let view = materialize(design, precisification, join(dir, "design"));
        const code = await withRestoredIo((text) => view.restoreText(text), () =>
          serve({ source: l.root, design: view.root, reading: precisification, locale, restore: (text) => view.restoreText(text), refresh: () => { view = rematerialize(view); } }, signal));
        return { kind: "discard", value: code };
      });
    }
    default:
      return assertNever(choice);
  }
}

async function checkOnPrecisification(l: Layout, requested: string | null, options: CheckOptions, guardBase: string | null): Promise<number> {
  const design = scanDesign(l.root);
  const choice = chooseAny(design, requested);
  switch (choice.kind) {
    case "usage":
      return usage(choice.message);
    case "plain":
      return check(l, design.diagnostics, options, guardBase);
    case "one":
      return checkPrecisifications(forOnePrecisification(design), [choice.reading], false, options, guardBase);
    case "all":
      return oversizedFamily(design) === null ? checkPrecisifications(design, choice.readings, true, options, guardBase) : reportFamily(design, "FAIL all");
    default:
      return assertNever(choice);
  }
}

async function statusOnPrecisification(l: Layout, requested: string | null, options: CheckOptions, json: boolean): Promise<number> {
  const design = scanDesign(l.root);
  const choice = chooseAny(design, requested);
  switch (choice.kind) {
    case "usage":
      return usage(choice.message);
    case "plain":
      return status(l, design.diagnostics, options, json);
    case "one":
      return statusPrecisifications(forOnePrecisification(design), [choice.reading], options, json);
    case "all":
      return oversizedFamily(design) === null ? statusPrecisifications(design, choice.readings, options, json) : familyStatus(design, json);
    default:
      return assertNever(choice);
  }
}

async function genOnPrecisifications(l: Layout): Promise<number> {
  const design = scanDesign(l.root);
  const choice = chooseAny(design, null);
  switch (choice.kind) {
    case "usage":
      return usage(choice.message);
    case "plain":
      return gen(l, design.diagnostics);
    case "one":
      return genPrecisifications(design, [choice.reading]);
    case "all":
      return genPrecisifications(design, choice.readings);
    default:
      return assertNever(choice);
  }
}

function evalUsage(message: string): number {
  console.log(JSON.stringify({ kind: "usage-error", message }, null, 2));
  return 2;
}

function hotspotsUsage(message: string): number {
  console.log(JSON.stringify({ kind: "usage-error", message }, null, 2));
  return 2;
}

function changesJsonUsage(message: string): number {
  console.log(JSON.stringify({ kind: "usage-error", message }, null, 2));
  return 2;
}

function designOf(command: Command): string | null {
  switch (command.kind) {
    case "setup":
    case "hotspots":
    case "changes":
      return null;
    case "explain": return command.explain.design;
    case "diff": return command.options.design;
    case "gherkin": return command.options.design;
    case "gen":
    case "render":
    case "serve":
    case "eval":
    case "status":
    case "check":
      return command.l.root;
    default: return assertNever(command);
  }
}

function exitOnSignal(): void {
  process.on("SIGINT", () => process.exit(130));
  process.on("SIGTERM", () => process.exit(143));
}

async function main(argv: readonly string[], installSignalHandlers: boolean, abortSignal?: AbortSignal): Promise<number> {
  const signal = (): void => {
    if (installSignalHandlers) exitOnSignal();
  };
  const parsed = parseCommand(argv);
  switch (parsed.kind) {
    case "help":
      console.log(helpText(parsed.topic));
      return 0;
    case "version":
      console.log(pkg.version);
      return 0;
    case "usage":
      if (parsed.message !== null) console.log(`usage error: ${parsed.message}`);
      console.log(USAGE);
      return 2;
    case "evalUsage":
      return evalUsage(parsed.message);
    case "hotspotsUsage":
      return hotspotsUsage(parsed.message);
    case "changesJsonUsage":
      return changesJsonUsage(parsed.message);
    case "command": break;
    default: return assertNever(parsed);
  }
  const { command } = parsed;
  const design = designOf(command);
  const located = design === null ? null : locateDesign(resolve(design));
  if (located?.kind === "refused") {
    if (command.kind === "eval") console.log(JSON.stringify({ kind: "refused", message: located.message }, null, 2));
    else console.log(`refused: ${located.message}`);
    return 2;
  }
  switch (command.kind) {
    case "setup":
      signal();
      return setup();
    case "hotspots":
      signal();
      return hotspotsCommand(command.path, command.args);
    case "explain":
      signal();
      return explainOnPrecisification(command.explain, command.precisification);
    case "diff":
      signal();
      return runDiffCommand(command.options, command.precisification);
    case "gherkin": {
      signal();
      const { options } = command;
      return onPrecisification(options.design, command.precisification, (root) => runGherkinCommand({ ...options, design: root }, command.precisification));
    }
    case "changes":
      signal();
      return runChangesCommand(command.options);
    case "gen":
      signal();
      return genOnPrecisifications(command.l);
    case "render": {
      signal();
      const { out } = command;
      return onPrecisification(command.l.root, command.precisification, (root) => render(layout(root).structure, out));
    }
    case "serve": return serveOnPrecisification(command.l, command.precisification, command.locale, abortSignal);
    case "eval": {
      signal();
      const { request } = command;
      return onPrecisification(command.l.root, command.precisification, (root) => evalCommand(() => front(layout(root), null, false, false), request), evalUsage);
    }
    case "status":
      signal();
      return statusOnPrecisification(command.l, command.precisification, command.options, command.json);
    case "check": {
      signal();
      const { l, options, guardBase } = command;
      return checkOnPrecisification(l, command.precisification, options, guardBase);
    }
    default: return assertNever(command);
  }
}

export async function runMain(argv: readonly string[], installSignalHandlers = false, options?: { readonly signal?: AbortSignal }): Promise<number> {
  try {
    return await main(argv, installSignalHandlers, options?.signal);
  } catch (e) {
    if (!(e instanceof NotInstalled)) throw e;
    console.error(e.message);
    return 2;
  }
}

if (import.meta.main) {
  const code = await runMain(process.argv.slice(2), true);
  shutdownVdmPool();
  process.exit(code);
}
