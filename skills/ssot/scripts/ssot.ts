#!/usr/bin/env bun
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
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
  formatMerged,
  groupPathOf,
  materialize,
  mergeAcross,
  mergedLine,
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
import { type PatchCliOptions, parsePatchArgs, runPatchCommand } from "./src/patch/command";
import { type GherkinCliOptions, parseGherkinArgs, runGherkinCommand } from "./src/gherkin-cmd";
import { locateDesign } from "./src/git";
import { hotspotsCommand } from "./src/hotspots";
import { type HelpTopic, USAGE, helpText, isHelpTopic } from "./src/help";
import { compileLikeC4, type Structure } from "./src/compile/likec4";
import { compileBehavior, type QuintError, type QuintModule, type VirtualStage } from "./src/compile/quint";
import { checkObligations, compileVdm, type EvalItem, looseExamples, shutdownVdmPool, type VdmProject } from "./src/compile/vdm";
import { looseRules } from "./src/loose";
import { type Diagnostic, assertNever, diag, element, format, global, theory } from "./src/diag";
import { SIMULATION, coverWitnesses, runBehavior } from "./src/behavior";
import { type ContractGen, generateContract } from "./src/gen/contract";
import { contractErrorDiagnostics, generateSettled } from "./src/gen/settle";
import { generateStructure } from "./src/gen/structure";
import { NotInstalled, closeSharedBrowser } from "./src/install";
import { withRestoredIo } from "./src/io";
import { DEFAULT_LOCALE, type Locale, localeUsage, parseLocale } from "./src/locale";
import { contractElements, contractFileOf, elementOfModule, moduleNameOf, subjectOfModule, theoryImporters } from "./src/model";
import { replay } from "./src/replay";
import { behaviorNameRules, behaviorSubject, callRules, contractLayeringRules, importCycleRules, isRunnable, moduleRules, theoryModuleRules, vocabRules } from "./src/rules/cross";
import { structureRules } from "./src/rules/structure";
import { type Scope, partition, resolveScope } from "./src/scope";
import { obligationRules } from "./src/obligations";
import { deadActionRules, participantRules } from "./src/participants";
import { evalCommand, parseEvalArgs } from "./src/evalcmd";
import { hintRules } from "./src/rules/hints";
import { requirementRules } from "./src/rules/requirements";
import { initialRules } from "./src/rules/init";
import { arityRules } from "./src/rules/arity";
import { explainedInitRules, implicitRules, settleInit } from "./src/rules/implicit";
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

/** 在 compileVdm 之前轻量预扫 imports from，以便 --scope 计算初始 checked 闭包与理论错误归属。 */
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

type Sampling = { readonly kind: "skip" } | { readonly kind: "scope"; readonly view: string | null };

const SKIP_SAMPLING: Sampling = { kind: "skip" };

/**
 * 编译 LikeC4 与 VDM，并生成两份 .gen 内容（在内存中）。
 */
async function front(l: Layout, sampling: Sampling, typecheckContract = true, buildOutputs = true) {
  const diagnostics: Diagnostic[] = [];
  const c4 = await compileLikeC4(l.structure);
  diagnostics.push(...c4.diagnostics);
  if (c4.kind === "failed") {
    return {
      diagnostics,
      structure: null,
      scope: { kind: "all" } as const,
      project: null,
      contract: null,
      implicit: [] as readonly Diagnostic[],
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
  const scope = resolveScope(s, sampling.kind === "scope" ? sampling.view : null);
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
  const checkedForScope = (mods: ReadonlySet<string>, imps: ReadonlyMap<string, readonly string[]>): ReadonlySet<string> | null => {
    switch (sampling.kind) {
      case "skip":
        return new Set();
      case "scope":
        return scope.kind === "view"
          ? new Set([
              ...[...owner].filter(([, fqn]) => scope.nodes.has(fqn)).map(([m]) => m),
              ...[...mods].filter((t) => (imps.get(t) ?? []).some((fqn) => scope.nodes.has(fqn))),
            ])
          : null;
      default:
        return assertNever(sampling);
    }
  };
  const vdm = scope.kind === "unknown" ? null : await compileVdm(vdmFiles, (f) => {
    if (theoryFileSet.has(f)) {
      const mod = basename(f, ".vdmsl");
      return theory(mod, preImporters.get(mod) ?? []);
    }
    const fqn = fileOwner.get(basename(f));
    return fqn ? element(fqn) : global;
  }, checkedForScope(theoryFileModules, preImporters));
  const init = vdm === null ? null : settleInit(vdm);
  if (init !== null) diagnostics.push(...init.diagnostics);
  const initExplained = init?.explained === true;
  const project: VdmProject | null = vdm?.kind === "ok" ? vdm.project : null;
  const theoryModules = new Set(theoryFileModules);
  if (project) {
    for (const m of project.modules) if (theoryFileSet.has(m.file) && !owner.has(m.name)) theoryModules.add(m.name);
  }
  const byName = new Map((project?.modules ?? []).map((m) => [m.name, m]));
  const importers = project
    ? theoryImporters(s, theoryModules, (m) => byName.get(m)?.imports.map((i) => i.module) ?? [])
    : preImporters;
  const checked = checkedForScope(theoryModules, importers);
  const subjectOf = subjectOfModule(s, theoryModules, importers);
  if (init !== null && project) diagnostics.push(...explainedInitRules(init, project, subjectOf));
  const implicit = project && !initExplained ? implicitRules(project, subjectOf) : [];
  let contract: ContractGen | null = null;
  let contractErrors: readonly QuintError[] = [];
  if (project) {
    const cycles = importCycleRules(project, subjectOf);
    diagnostics.push(...cycles);
    diagnostics.push(...arityRules(project, subjectOf));
    if (buildOutputs && cycles.length === 0 && !initExplained) {
      if (typecheckContract) {
        const settled = await generateSettled(project, new Set(owner.keys()), subjectOf, theoryModules);
        contract = settled.contract;
        contractErrors = settled.errors;
      } else {
        contract = generateContract(project, new Set(owner.keys()), subjectOf, theoryModules);
      }
      diagnostics.push(...contract.diagnostics);
    }
  }
  return { diagnostics, structure: s, scope, project, contract, contractErrors, implicit, structureJson, vdmFiles, contractFiles, theoryFiles, theoryModules, importers, subjectOf, checked };
}

async function gen(l: Layout, extra: readonly Diagnostic[]): Promise<number> {
  const f = await front(l, SKIP_SAMPLING);
  const ds = [...extra, ...f.diagnostics];
  const errors = ds.filter((d) => d.severity === "error");
  for (const d of ds) console.log(format(d));
  if (errors.length > 0 || !f.structureJson || !f.contract) {
    console.log(`\n未生成：${errors.length} 个错误`);
    return 1;
  }
  mkdirSync(l.gen, { recursive: true });
  writeFileSync(join(l.gen, "structure.json"), f.structureJson);
  writeFileSync(join(l.gen, "contract.qnt"), f.contract.text);
  pruneGen(l.gen, GEN_FILES);
  console.log(`已生成 ${join(l.gen, "structure.json")} 与 ${join(l.gen, "contract.qnt")}`);
  return 0;
}

const GEN_FILES: readonly string[] = ["structure.json", "contract.qnt"];

function pruneGen(dir: string, keep: readonly string[]): void {
  for (const name of readdirSync(dir)) {
    const generated = GEN_FILES.includes(basename(groupPathOf(`.gen/${name}`)));
    if (generated && !keep.includes(name)) rmSync(join(dir, name));
  }
}

async function genReadings(design: DesignFiles, readings: readonly string[]): Promise<number> {
  return withTempDir("/tmp/ssot-gen-", async (stage) => {
    const outs = await Promise.all(readings.map(async (reading) => {
      const view = materialize(design, reading, join(stage, reading));
      const f = await front(layout(view.root), SKIP_SAMPLING);
      return { reading, f, diagnostics: [...design.diagnostics, ...f.diagnostics].map((d) => readingDiagnostic(view, d)) };
    }));
    const merged = mergeAcross(outs.map((o) => ({ reading: o.reading, items: o.diagnostics })), diagnosticKey);
    for (const m of merged) console.log(formatMerged(m, annotation(m.readings, readings)));
    const errors = merged.filter((m) => m.item.source.severity === "error").length;
    if (errors > 0 || outs.some((o) => !o.f.structureJson || !o.f.contract)) {
      console.log(`\n未生成：${errors} 个错误`);
      return { kind: "discard", value: 1 };
    }
    const dir = join(design.root, ".gen");
    mkdirSync(dir, { recursive: true });
    const written: string[] = [];
    for (const o of outs) {
      const structure = join(dir, `structure@${o.reading}.json`);
      const contract = join(dir, `contract@${o.reading}.qnt`);
      writeFileSync(structure, o.f.structureJson!);
      writeFileSync(contract, o.f.contract!.text);
      written.push(`${structure} 与 ${contract}`);
    }
    pruneGen(dir, readings.flatMap((reading) => [`structure@${reading}.json`, `contract@${reading}.qnt`]));
    for (const line of written) console.log(`已生成 ${line}`);
    return { kind: "discard", value: 0 };
  });
}

function freshness(l: Layout, name: string, expected: string): Diagnostic[] {
  const path = join(l.gen, name);
  const actual = existsSync(path) ? readFileSync(path, "utf8") : null;
  if (actual === expected) return [];
  return [diag("gen.fresh", global, { file: path, line: 1, col: 1 }, actual === null ? `缺少 .gen/${name}；运行 ssot gen` : `.gen/${name} 与重新生成的结果不一致（被手改或上游已变）；运行 ssot gen`)];
}

interface CheckOptions {
  readonly scope: string | null;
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
  /** 模拟、覆盖目标与回放产生的诊断 → 产生它的可运行模块。 */
  readonly behaviorOf: ReadonlyMap<Diagnostic, string>;
  readonly project: VdmProject | null;
  readonly importers: ReadonlyMap<string, readonly string[]>;
  readonly info: readonly string[];
}

/** 先挂上处理器的结果：并行启动、稍后才 await 的 promise 若在此期间失败，不成为未处理的拒绝；await 时照原样抛出。 */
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
  readonly vdmFiles: readonly string[];
  readonly behavior: readonly QuintModule[];
  readonly stage: string;
  readonly work: string;
  readonly mapFile: (p: string) => string;
  readonly options: CheckOptions;
  readonly callModules: ReadonlySet<string> | null;
  readonly importers: ReadonlyMap<string, readonly string[]>;
  readonly virtual?: VirtualStage;
}

/**
 * 每个可运行模块：模拟与覆盖目标搜索，再用全部轨迹回放。模块之间、模拟与覆盖搜索之间都并发（并发数由 quint 的进程池限定）；
 * 结果按模块次序返回，诊断与 info 的次序不随完成先后变化。
 */
function verifyBehavior(x: BehaviorInput): Promise<readonly ModuleVerification[]> {
  const { structure: s, options: o, callModules } = x;
  return Promise.all(x.behavior.filter(isRunnable).map(async (q): Promise<ModuleVerification> => {
    // 切片闭包：不引用作用域内任何生成模块（Call 变体、构造子或状态类型）的可运行模块，不模拟也不回放。
    if (callModules !== null && !q.decls.some((d) => d.modules.some((m) => callModules.has(m)) || (d.varType !== null && callModules.has(d.varType.module))))
      return { kind: "skipped", info: `行为 ${q.name}：不引用作用域内的生成模块，跳过模拟、覆盖目标与回放` };
    const callVar = q.decls.find((d) => d.isCallVar)?.name ?? null;
    const file = join(x.stage, "behavior", `${q.name}.qnt`);
    const [run, cover] = await Promise.all([
      runBehavior(file, q.name, callVar, x.work, o, x.mapFile, (mods) => behaviorSubject(s, mods, x.importers), q.stage, x.virtual),
      coverWitnesses(file, q, x.work, { samples: o.samples * 10, steps: o.steps, seed: o.seed, deadlineMs: o.deadlineMs, callModules, virtual: x.virtual }),
    ]);
    const traces = [...run.traces, ...cover.traces];
    const r = await replay({ structure: s, project: x.project, vdmFiles: x.vdmFiles, module: q, callVar, traces, callModules });
    const dead = callModules === null && run.diagnostics.length === 0 && cover.diagnostics.length === 0
      ? deadActionRules(s, q, x.project, traces, x.importers)
      : [];
    return {
      kind: "verified",
      module: q.name,
      diagnostics: [...run.diagnostics, ...cover.diagnostics, ...dead, ...r.diagnostics],
      info: [
        `行为 ${q.name}：模拟 ${run.traces.length} 条轨迹（${run.ms}ms）`,
        `行为 ${q.name}：覆盖目标 ${[...cover.reached].map(([w, c]) => `${w}（定向模拟，${c.states} 个状态，${c.ms}ms）`).join("，") || "（无）"}`,
        `行为 ${q.name}：回放 ${[...r.replayed].map(([k, n]) => `${k}×${n}`).join("，") || "（无）"}`,
        ...[...r.outcomes].map(([op, counts]) => `行为 ${q.name}：结局 ${op}：${[...counts].map(([v, n]) => `${v}×${n}`).join("，")}`),
      ],
    };
  }));
}

async function runCheck(l: Layout, o: CheckOptions, stage: string, ensureStage?: () => void): Promise<CheckRun | { readonly kind: "unknown"; readonly id: string }> {
  const f = await front(l, { kind: "scope", view: o.scope });
  const scope = f.scope;
  if (scope.kind === "unknown") return { kind: "unknown", id: scope.id };
  const ds: Diagnostic[] = [...f.diagnostics];
  const info: string[] = [];
  const s: Structure | null = f.structure;
  const obligations = s && f.project ? settle(checkObligations(f.vdmFiles, f.checked)) : null;
  const loose = s && f.project ? settle(looseExamples(f.vdmFiles, f.checked, o.deadlineMs)) : null;
  let obligationsAt = ds.length;
  if (s) {
    ds.push(...structureRules(s));
    ds.push(...freshness(l, "structure.json", f.structureJson!));
    ds.push(...moduleRules(s, f.contractFiles, f.project));
    ds.push(...theoryModuleRules(s, f.theoryFiles, f.project, f.importers));
    if (f.project) ds.push(...contractLayeringRules(s, f.project, f.theoryModules, f.importers));
    ds.push(...f.implicit);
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
      writeFileSync(staged, contract.text);
      for (const item of stagedBehaviors) writeFileSync(item.dst, item.content);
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
  if (s && f.project) ds.push(...hintRules(s, f.project, behavior, f.theoryModules, f.importers));
  if (s) ds.push(...vocabRules(s, f.project, behavior, f.theoryModules));
  ds.push(...requirementRules({
    root: l.root,
    vdm: f.project?.modules ?? null,
    theoryModules: f.theoryModules,
    behavior: behavior.length === filesIn(l.behavior, ".qnt").length ? behavior : null,
    subjectOf: f.subjectOf,
    behaviorSubjectOf: (q) => (s ? behaviorSubject(s, q.contracts, f.importers) : global),
  }));

  // 行为验证与回放只在前面没有错误时进行：类型不对时模拟没有意义。证明义务的 FAILED 也是前面的错误：
  // 模拟先与 QuickCheck 并行，QuickCheck 报出错误时丢弃模拟的全部结果，输出与等 QuickCheck 之后再决定是否模拟相同。
  const owner = s ? elementOfModule(s) : new Map<string, string>();
  const callModules = scope.kind === "all" ? null : new Set(
    (f.contract?.callModules ?? []).filter((m) => {
      const element = owner.get(m);
      return element !== undefined && scope.nodes.has(element);
    }),
  );
  let verification: Promise<Settled<readonly ModuleVerification[]>> | null = null;
  if (callModules !== null && callModules.size === 0) {
    info.push("作用域没有生成的 Call 模块：跳过模拟、覆盖目标与回放");
  } else if (s && f.project && f.contract && !ds.some((d) => d.severity === "error")) {
    verification = settle(verifyBehavior({ structure: s, project: f.project, vdmFiles: f.vdmFiles, behavior, stage, work, mapFile, options: o, callModules, importers: f.importers, virtual }));
  }
  if (obligations && s) {
    const po = unwrap(await obligations);
    switch (po.kind) {
      case "ok": {
        const r = obligationRules(s, po.obligations, f.subjectOf);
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

async function baseLines(root: string, base: string, scope: Extract<Scope, { kind: "view" }>, run: CheckRun & { readonly structure: Structure }, reading: string | null): Promise<string[]> {
  const r = await baseChanges(root, base, scope, run.structure, run.behavior, elementOfModule(run.structure), run.importers, reading);
  if (r.kind === "failed") return [`base 无法列出 ${base} 之后的改动：${r.message}`];
  if (r.changes.length === 0) return [`base ${base} 之后没有落在作用域 ${scope.id} 之外的改动`];
  return r.changes.map((c) => `base 作用域 ${scope.id} 之外的改动：${c.path}：${c.what} → ${c.owner ? `交给 ${c.owner.skill}（scope ${c.owner.scope}）` : "不属于任何切片"}`);
}

const verdictOf = (exit: 0 | 1 | 3): string => (exit === 1 ? "FAIL" : exit === 3 ? "INCOMPLETE" : "PASS");

const whereOf = (scope: Scope): string => (scope.kind === "view" ? `作用域 ${scope.id}（${[...scope.nodes].sort().join(", ")}）` : "全量");

async function check(l: Layout, extra: readonly Diagnostic[], o: CheckOptions, base: string | null): Promise<number> {
  return withLazyTempDir("/tmp/ssot-check-", async (lazy) => {
    const stage = lazy.path;
    const run = await runCheck(l, o, stage, lazy.ensure);
    if (run.kind === "unknown") {
      console.log(`没有 id 为 ${run.id} 的元素视图`);
      return { kind: "discard", value: 2 };
    }
    const scope = run.scope;
    const { shown, hidden } = partition(scope, [...extra, ...run.diagnostics]);
    const lines = shown.map(format);
    for (const i of run.info) lines.push(`info ${i}`);
    if (base !== null && scope.kind === "view" && run.structure) lines.push(...(await baseLines(l.root, base, scope, { ...run, structure: run.structure }, null)));
    const errors = shown.filter((d) => d.severity === "error").length;
    const warnings = shown.filter((d) => d.severity === "warning").length;
    const exit = exitOf(shown);
    const retain = lines.some((line) => citesTrace(stage, line));
    for (const line of lines) console.log(line);
    console.log(`\n${verdictOf(exit)} ${whereOf(scope)}：${errors} 个错误，${warnings} 个警告${hidden > 0 ? `；作用域外 ${hidden} 条未列出` : ""}${retain ? `；轨迹保留在 ${stage}` : ""}`);
    return { kind: retain ? "retain" : "discard", value: exit };
  });
}

interface ReadingCheck {
  readonly reading: string;
  readonly scope: Scope;
  readonly shown: readonly ReadingDiagnostic[];
  readonly hidden: number;
  readonly info: readonly string[];
  readonly base: readonly string[];
}

interface MissingView {
  readonly reading: string;
  readonly id: string;
}

type ReadingRuns<T> = { readonly kind: "ran"; readonly runs: readonly T[]; readonly missing: readonly MissingView[] } | ({ readonly kind: "unknown" } & MissingView);

async function runReadings<T>(design: DesignFiles, readings: readonly string[], o: CheckOptions, stage: string, use: (view: ReadingView, run: CheckRun) => Promise<T>): Promise<ReadingRuns<T>> {
  const runs = await Promise.all(readings.map(async (reading) => {
    const view = materialize(design, reading, join(stage, reading, "design"));
    const runStage = join(stage, reading, "run");
    mkdirSync(runStage, { recursive: true });
    const run = await runCheck(layout(view.root), o, runStage);
    return run.kind === "unknown" ? ({ kind: "unknown", id: run.id, reading } as const) : ({ kind: "ran", value: await use(view, run) } as const);
  }));
  const ran = runs.flatMap((r) => (r.kind === "ran" ? [r.value] : []));
  const missing = runs.flatMap((r): MissingView[] => (r.kind === "unknown" ? [{ reading: r.reading, id: r.id }] : []));
  if (ran.length === 0 && missing.length > 0) return { kind: "unknown", ...missing[0]! };
  return { kind: "ran", runs: ran, missing };
}

async function checkReadings(design: DesignFiles, readings: readonly string[], annotate: boolean, o: CheckOptions, base: string | null): Promise<number> {
  return withTempDir("/tmp/ssot-check-", async (stage) => {
    const ran = await runReadings(design, readings, o, stage, async (view, run): Promise<ReadingCheck> => {
      const { shown, hidden } = partition(run.scope, [...design.diagnostics, ...run.diagnostics]);
      const lines = base !== null && run.scope.kind === "view" && run.structure ? await baseLines(design.root, base, run.scope, { ...run, structure: run.structure }, view.reading) : [];
      return { reading: view.reading, scope: run.scope, shown: shown.map((d) => readingDiagnostic(view, d)), hidden, info: run.info.map(view.restoreText), base: lines };
    });
    if (ran.kind === "unknown") {
      console.log(`没有 id 为 ${ran.id} 的元素视图（解释 ${ran.reading}）`);
      return { kind: "discard", value: 2 };
    }
    const note = (rs: readonly string[]): string => (annotate ? annotation(rs, readings) : "");
    const diagnostics = mergeAcross(ran.runs.map((r) => ({ reading: r.reading, items: r.shown })), diagnosticKey);
    const lines = [
      ...ran.missing.map((m) => `info 解释 ${m.reading} 没有 id 为 ${m.id} 的元素视图，该解释未检查`),
      ...diagnostics.map((m) => formatMerged(m, note(m.readings))),
      ...mergeAcross(ran.runs.map((r) => ({ reading: r.reading, items: r.info })), withoutDurations).map((m) => `info ${mergedLine(m)}${note(m.readings)}`),
      ...mergeAcross(ran.runs.map((r) => ({ reading: r.reading, items: r.base })), (s) => s).map((m) => `${m.item}${note(m.readings)}`),
    ];
    const shown = diagnostics.map((m) => m.item.source);
    const count = (ds: readonly Diagnostic[], severity: Diagnostic["severity"]): number => ds.filter((d) => d.severity === severity).length;
    const sourcesOf = (r: ReadingCheck): Diagnostic[] => r.shown.map((d) => d.source);
    const exit = exitOf(shown);
    const retain = lines.some((line) => citesTrace(stage, line));
    for (const line of lines) console.log(line);
    const tally = (r: ReadingCheck): string => `${count(sourcesOf(r), "error")} 个错误，${count(sourcesOf(r), "warning")} 个警告${r.hidden > 0 ? `；作用域外 ${r.hidden} 条未列出` : ""}`;
    const kept = retain ? `；轨迹保留在 ${stage}` : "";
    const first = ran.runs[0]!;
    if (annotate) {
      console.log("");
      for (const r of ran.runs) console.log(`解释 ${r.reading}：${verdictOf(exitOf(sourcesOf(r)))} ${whereOf(r.scope)}：${tally(r)}`);
      const checked = ran.runs.map((r) => r.reading).join("、");
      const covered = ran.missing.length === 0 ? `全部解释 ${checked}` : `已检查解释 ${checked}；未检查 ${ran.missing.map((m) => m.reading).join("、")}`;
      console.log(`${verdictOf(exit)} ${first.scope.kind === "view" ? `作用域 ${first.scope.id}` : "全量"}（${covered}）：${count(shown, "error")} 个错误，${count(shown, "warning")} 个警告${kept}`);
    } else console.log(`\n${verdictOf(exit)} ${whereOf(first.scope)}（解释 ${first.reading}）：${tally(first)}${kept}`);
    return { kind: retain ? "retain" : "discard", value: exit };
  });
}

function statusLine(result: Status): string {
  switch (result.kind) {
    case "frontier":
      return JSON.stringify({ skill: result.skill, scope: result.scope, reason: result.reason });
    case "none":
      return "没有前沿：可派生的事实里没有待办（不说明需求已经兑现，也不说明结构已经展开到足够深）";
    case "incomplete":
      return `验证没有做完，不派生前沿：${result.reason}`;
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

async function status(l: Layout, extra: readonly Diagnostic[], o: CheckOptions): Promise<number> {
  return withLazyTempDir("/tmp/ssot-check-", async (lazy) => {
    const stage = lazy.path;
    const run = await runCheck(l, o, stage, lazy.ensure);
    if (run.kind === "unknown") throw new Error("全量检查不应解析出未知视图");
    const result = statusOf(l, run, [...extra, ...run.diagnostics], (file) => relativeToDesign(l.root, file));
    const line = statusLine(result);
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

function mergedStatusLine(status: Status, readings: readonly string[], all: readonly string[]): string {
  switch (status.kind) {
    case "frontier":
      return JSON.stringify({ skill: status.skill, scope: status.scope, reason: status.reason, reading: readings.length === all.length ? "全部" : readings });
    case "none":
    case "incomplete":
      return `${statusLine(status)}${annotation(readings, all)}`;
    default:
      return assertNever(status);
  }
}

async function statusReadings(design: DesignFiles, readings: readonly string[], o: CheckOptions): Promise<number> {
  return withTempDir("/tmp/ssot-check-", async (stage) => {
    const ran = await runReadings(design, readings, o, stage, async (view, run) => {
      const result = statusOf(layout(view.root), run, [...design.diagnostics, ...run.diagnostics], (file) => relativeSource(view, file));
      const status: Status = result.kind === "none" ? result : { ...result, reason: view.restoreText(result.reason) };
      return { reading: view.reading, status };
    });
    if (ran.kind === "unknown") throw new Error("全量检查不应解析出未知视图");
    const merged = mergeAcross(ran.runs.map((r) => ({ reading: r.reading, items: [r.status] })), (status) => JSON.stringify(status))
      .sort((a, b) => statusRank(a.item) - statusRank(b.item));
    const lines = merged.map((m) => mergedStatusLine(m.item, m.readings, design.readings));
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
  | { readonly kind: "explain"; readonly explain: ExplainCliCommand; readonly reading: string | null }
  | { readonly kind: "patch"; readonly options: PatchCliOptions; readonly reading: string | null }
  | { readonly kind: "gherkin"; readonly options: GherkinCliOptions; readonly reading: string | null }
  | { readonly kind: "changes"; readonly options: ChangesOptions }
  | { readonly kind: "gen"; readonly l: Layout }
  | { readonly kind: "render"; readonly l: Layout; readonly out: string | null; readonly reading: string | null }
  | { readonly kind: "serve"; readonly l: Layout; readonly reading: string | null; readonly locale: Locale }
  | { readonly kind: "eval"; readonly l: Layout; readonly request: EvalItem; readonly reading: string | null }
  | { readonly kind: "status"; readonly l: Layout; readonly options: CheckOptions; readonly reading: string | null }
  | { readonly kind: "check"; readonly l: Layout; readonly options: CheckOptions; readonly base: string | null; readonly reading: string | null };

type Parsed =
  | { readonly kind: "command"; readonly command: Command }
  | { readonly kind: "help"; readonly topic: HelpTopic | null }
  | { readonly kind: "usage"; readonly message: string | null }
  | { readonly kind: "evalUsage"; readonly message: string };

const isHelpFlag = (arg: string | undefined): boolean => arg === "--help" || arg === "-h";

const EXPLAIN_SUBCOMMANDS: readonly string[] = ["check", "write", "prune", "patch"];

function parseHelp(input: readonly string[]): Parsed | null {
  const [first, second, third] = input;
  if (input.length === 1 && (isHelpFlag(first) || first === "help")) return { kind: "help", topic: null };
  if (first === "help") {
    if (input.length > 2) return { kind: "usage", message: `help 只接受一个命令名，多出参数 ${third}` };
    return isHelpTopic(second) ? { kind: "help", topic: second } : { kind: "usage", message: `help 不认识命令 ${second}` };
  }
  if (!isHelpTopic(first)) return null;
  if (input.length === 2 && isHelpFlag(second)) return { kind: "help", topic: first };
  if (first === "explain" && input.length === 3 && EXPLAIN_SUBCOMMANDS.includes(second!) && isHelpFlag(third)) return { kind: "help", topic: first };
  return null;
}

type ReadingFlag =
  | { readonly kind: "ok"; readonly reading: string | null; readonly argv: readonly string[] }
  | { readonly kind: "usage"; readonly message: string };

const READING_FLAG = "--reading";

const isReadingFlag = (arg: string): boolean => arg === READING_FLAG || arg.startsWith(`${READING_FLAG}=`);

function takeReading(argv: readonly string[]): ReadingFlag {
  const at = argv.findIndex(isReadingFlag);
  if (at < 0) return { kind: "ok", reading: null, argv };
  const arg = argv[at]!;
  const inline = arg.startsWith(`${READING_FLAG}=`);
  const value = inline ? arg.slice(READING_FLAG.length + 1) : argv[at + 1];
  if (value === undefined || (!inline && value.startsWith("--"))) return { kind: "usage", message: "--reading 需要一个解释名" };
  const remaining = [...argv.slice(0, at), ...argv.slice(at + (inline ? 1 : 2))];
  if (remaining.some(isReadingFlag)) return { kind: "usage", message: "--reading 只能给一次" };
  return { kind: "ok", reading: value, argv: remaining };
}

function parseCommand(input: readonly string[]): Parsed {
  const help = parseHelp(input);
  if (help !== null) return help;
  if (input[0] === "setup" || input[0] === "hotspots") return parseWithReading(input, null);
  const flag = takeReading(input);
  if (flag.kind === "usage") return input[0] === "eval" ? { kind: "evalUsage", message: flag.message } : { kind: "usage", message: flag.message };
  if (input[0] === "gen" && flag.reading !== null) return { kind: "usage", message: "gen 为每个解释各写一份 .gen，不接受 --reading" };
  return parseWithReading(flag.argv, flag.reading);
}

type ValueFlag = "--scope" | "--base" | "--samples" | "--steps" | "--seed" | "--deadline" | "--out" | "--lang";

const DESIGN_FLAGS: { readonly [C in "gen" | "check" | "render" | "serve" | "status"]: readonly ValueFlag[] } = {
  gen: [],
  check: ["--scope", "--base", "--samples", "--steps", "--seed", "--deadline"],
  render: ["--out"],
  serve: ["--lang"],
  status: ["--deadline"],
};

const MAX_SEED = 18446744073709551615n;

type DesignDir = { readonly kind: "ok"; readonly root: string } | { readonly kind: "usage"; readonly message: string };

function designDir(dir: string): DesignDir {
  const root = resolve(dir);
  if (!existsSync(root)) return { kind: "usage", message: `<design> 不存在：${root}` };
  if (!statSync(root).isDirectory()) return { kind: "usage", message: `<design> 不是目录：${root}` };
  return { kind: "ok", root };
}

function parseWithReading(argv: readonly string[], reading: string | null): Parsed {
  const [cmd, dir, ...rest] = argv;
  if (cmd === "setup") return dir === undefined ? { kind: "command", command: { kind: "setup" } } : { kind: "usage", message: `setup 不接受参数 ${dir}` };
  if (cmd === "hotspots" && dir) return { kind: "command", command: { kind: "hotspots", path: dir, args: rest } };
  if (cmd === "explain" && dir === "patch") {
    const parsed = parsePatchArgs(argv.slice(2));
    if (parsed.kind === "usage") return { kind: "usage", message: parsed.message };
    return { kind: "command", command: { kind: "patch", options: parsed.options, reading } };
  }
  if (cmd === "explain") {
    const parsed = parseExplainArgs(argv.slice(1));
    if (parsed.kind === "usage") return { kind: "usage", message: parsed.message };
    return { kind: "command", command: { kind: "explain", explain: parsed.command, reading } };
  }
  if (cmd === "gherkin") {
    const parsed = parseGherkinArgs(argv.slice(1));
    if (parsed.kind === "usage") return { kind: "usage", message: parsed.message };
    return { kind: "command", command: { kind: "gherkin", options: parsed.options, reading } };
  }
  if (cmd === "changes") {
    const parsed = parseChangesArgs(argv.slice(1), reading);
    if (parsed.kind === "usage") return { kind: "usage", message: parsed.message };
    return { kind: "command", command: { kind: "changes", options: parsed.options } };
  }
  if (cmd === "eval") {
    if (!dir) return { kind: "evalUsage", message: "eval requires <design>" };
    const parsed = parseEvalArgs(rest);
    if (parsed.kind === "usage") return { kind: "evalUsage", message: parsed.message };
    const design = designDir(dir);
    if (design.kind === "usage") return { kind: "evalUsage", message: design.message };
    return { kind: "command", command: { kind: cmd, l: layout(design.root), request: parsed.request, reading } };
  }
  if (!dir || dir.startsWith("--") || (cmd !== "gen" && cmd !== "check" && cmd !== "render" && cmd !== "serve" && cmd !== "status")) {
    return { kind: "usage", message: null };
  }
  let scope: string | null = null, base: string | null = null, out: string | null = null;
  let locale: Locale = DEFAULT_LOCALE;
  let samples: number = SIMULATION.samples, steps: number = SIMULATION.steps;
  let seed: string = SIMULATION.seed, deadlineMs: number = SIMULATION.deadlineMs;
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]!;
    if (!arg.startsWith("--")) return { kind: "usage", message: `${cmd} 多出参数 ${arg}` };
    const flag = DESIGN_FLAGS[cmd].find((f) => f === arg);
    if (flag === undefined) return { kind: "usage", message: `${cmd} 不接受选项 ${arg}` };
    const value = rest[++i];
    if (value === undefined || value.startsWith("--")) return { kind: "usage", message: `${flag} 需要一个值` };
    switch (flag) {
      case "--scope": scope = value; break;
      case "--base": base = value; break;
      case "--out": out = value; break;
      case "--lang": {
        const parsed = parseLocale(value);
        if (parsed === null) return { kind: "usage", message: localeUsage(value) };
        locale = parsed;
        break;
      }
      case "--seed":
        if (!/^\d+$/.test(value) || BigInt(value) > MAX_SEED) return { kind: "usage", message: `--seed 需要无符号 64 位十进制整数，收到 ${value}` };
        seed = value;
        break;
      case "--steps":
      case "--samples": {
        const n = Number(value);
        if (!/^\d+$/.test(value) || !Number.isSafeInteger(n) || n <= 0) return { kind: "usage", message: `${flag} 需要正整数，收到 ${value}` };
        if (flag === "--steps") steps = n;
        else samples = n;
        break;
      }
      case "--deadline": {
        const seconds = Number(value);
        if (!Number.isFinite(seconds) || seconds <= 0) return { kind: "usage", message: `--deadline 需要正数（秒），收到 ${value}` };
        deadlineMs = seconds * 1000;
        break;
      }
      default: assertNever(flag);
    }
  }
  const design = designDir(dir);
  if (design.kind === "usage") return design;
  const l = layout(design.root);
  const options = { scope, samples, steps, seed, deadlineMs };
  switch (cmd) {
    case "gen": return { kind: "command", command: { kind: cmd, l } };
    case "serve": return { kind: "command", command: { kind: cmd, l, reading, locale } };
    case "render": return { kind: "command", command: { kind: cmd, l, out, reading } };
    case "status": return { kind: "command", command: { kind: cmd, l, options, reading } };
    case "check":
      if (base !== null && scope === null) return { kind: "usage", message: "--base 需要与 --scope 一起使用" };
      return { kind: "command", command: { kind: cmd, l, options, base, reading } };
    default: return assertNever(cmd);
  }
}

function usage(message: string): number {
  console.log(`用法错误：${message}`);
  console.log(USAGE);
  return 2;
}

async function inReading(design: DesignFiles, reading: string, body: (view: ReadingView) => Promise<number>): Promise<number> {
  return withTempDir("/tmp/ssot-reading-", async (dir) => {
    const view = materialize(design, reading, join(dir, "design"));
    return { kind: "discard", value: await withRestoredIo(view.restoreText, () => body(view)) };
  });
}

async function onReading(root: string, requested: string | null, body: (root: string) => Promise<number>, usageOf: (message: string) => number = usage): Promise<number> {
  const design = scanDesign(root);
  const choice = chooseOne(design, requested);
  switch (choice.kind) {
    case "usage":
      return usageOf(choice.message);
    case "plain":
      return body(root);
    case "one":
      return inReading(design, choice.reading, (view) => body(view.root));
    default:
      return assertNever(choice);
  }
}

async function explainOnReading(command: ExplainCliCommand, requested: string | null): Promise<number> {
  const design = scanDesign(command.design);
  const choice = chooseOne(design, requested);
  switch (choice.kind) {
    case "usage":
      return usage(choice.message);
    case "plain":
      return runExplainCommand(command);
    case "one":
      return inReading(design, choice.reading, async (view) => {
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

async function serveOnReading(l: Layout, requested: string | null, locale: Locale, signal?: AbortSignal): Promise<number> {
  const design = scanDesign(l.root);
  const choice = chooseOne(design, requested);
  switch (choice.kind) {
    case "usage":
      return usage(choice.message);
    case "plain":
      return serve({ source: l.root, design: l.root, reading: null, locale, restore: (text) => text, refresh: () => {} }, signal);
    case "one": {
      const reading = choice.reading;
      return withTempDir("/tmp/ssot-reading-", async (dir) => {
        let view = materialize(design, reading, join(dir, "design"));
        const code = await withRestoredIo((text) => view.restoreText(text), () =>
          serve({ source: l.root, design: view.root, reading, locale, restore: (text) => view.restoreText(text), refresh: () => { view = rematerialize(view); } }, signal));
        return { kind: "discard", value: code };
      });
    }
    default:
      return assertNever(choice);
  }
}

async function checkOnReading(l: Layout, requested: string | null, options: CheckOptions, base: string | null): Promise<number> {
  const design = scanDesign(l.root);
  const choice = chooseAny(design, requested);
  switch (choice.kind) {
    case "usage":
      return usage(choice.message);
    case "plain":
      return check(l, design.diagnostics, options, base);
    case "one":
      return checkReadings(design, [choice.reading], false, options, base);
    case "all":
      return checkReadings(design, choice.readings, true, options, base);
    default:
      return assertNever(choice);
  }
}

async function statusOnReading(l: Layout, requested: string | null, options: CheckOptions): Promise<number> {
  const design = scanDesign(l.root);
  const choice = chooseAny(design, requested);
  switch (choice.kind) {
    case "usage":
      return usage(choice.message);
    case "plain":
      return status(l, design.diagnostics, options);
    case "one":
      return statusReadings(design, [choice.reading], options);
    case "all":
      return statusReadings(design, choice.readings, options);
    default:
      return assertNever(choice);
  }
}

async function genOnReadings(l: Layout): Promise<number> {
  const design = scanDesign(l.root);
  const choice = chooseAny(design, null);
  switch (choice.kind) {
    case "usage":
      return usage(choice.message);
    case "plain":
      return gen(l, design.diagnostics);
    case "one":
      return genReadings(design, [choice.reading]);
    case "all":
      return genReadings(design, choice.readings);
    default:
      return assertNever(choice);
  }
}

function evalUsage(message: string): number {
  console.log(JSON.stringify({ kind: "usageError", message }, null, 2));
  return 2;
}

function designOf(command: Command): string | null {
  switch (command.kind) {
    case "setup":
    case "hotspots":
      return null;
    case "explain": return command.explain.design;
    case "patch": return command.options.design;
    case "gherkin": return command.options.design;
    case "changes": return command.options.design;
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
    case "usage":
      if (parsed.message !== null) console.log(`用法错误：${parsed.message}`);
      console.log(USAGE);
      return 2;
    case "evalUsage":
      return evalUsage(parsed.message);
    case "command": break;
    default: return assertNever(parsed);
  }
  const { command } = parsed;
  const design = designOf(command);
  const located = design === null ? null : locateDesign(resolve(design));
  if (located?.kind === "refused") {
    if (command.kind === "eval") console.log(JSON.stringify({ kind: "refused", message: located.message }, null, 2));
    else console.log(`拒绝运行：${located.message}`);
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
      return explainOnReading(command.explain, command.reading);
    case "patch":
      signal();
      return runPatchCommand(command.options, command.reading);
    case "gherkin": {
      signal();
      const { options } = command;
      return onReading(options.design, command.reading, (root) => runGherkinCommand({ ...options, design: root }));
    }
    case "changes":
      signal();
      return runChangesCommand(command.options);
    case "gen":
      signal();
      return genOnReadings(command.l);
    case "render": {
      signal();
      const { out } = command;
      return onReading(command.l.root, command.reading, (root) => render(layout(root).structure, out));
    }
    case "serve": return serveOnReading(command.l, command.reading, command.locale, abortSignal);
    case "eval": {
      signal();
      const { request } = command;
      return onReading(command.l.root, command.reading, (root) => evalCommand(() => front(layout(root), SKIP_SAMPLING, false, false), request), evalUsage);
    }
    case "status":
      signal();
      return statusOnReading(command.l, command.reading, command.options);
    case "check": {
      signal();
      const { l, options, base } = command;
      return checkOnReading(l, command.reading, options, base);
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
  const code = await runMain(Bun.argv.slice(2), true);
  await closeSharedBrowser();
  shutdownVdmPool();
  process.exit(code);
}
