import { mkdirSync, readFileSync } from "node:fs";
import { replaceFile, viewSizeWaiver } from "./files";
import { basename, dirname, join, resolve } from "node:path";
import { type C4Result, type C4View, type Structure, c4Files, compileLikeC4 } from "./compile/likec4";
import { type QuintCompile, type QuintModule, type TraceSpool, type VirtualStage, compileBehavior, compiledIrOf, withTraceSpool } from "./compile/quint";
import { loadTrace, loadTraces } from "./itf";
import { type VdmModule, type VdmProject, compileVdm, proofQuestions } from "./compile/vdm";
import { type BlockedModule, admit, blockedRules } from "./explore/gate";
import { type ExampleModule, type Explored, type ProofObligation, blockedObligation, checkObligations, contractExamples, obligationStatus, samplePredicates } from "./explore/vdm";
import { type Diagnostic, type Severity, assertNever, global } from "./diag";
import { type ExplainCoverageSummary, type ExplainQuintInput, resolveExplainedGlossaries } from "./explain";
import { generateSettled } from "./gen/settle";
import { elementOfModule, subjectOfModule, theoryImporters } from "./model";
import type { Locale } from "./locale";
import { filesIn } from "./readings";
import { importCycleRules, isRunnable, moduleSubject } from "./rules/cross";
import { arityRules } from "./rules/arity";
import { bodyRules } from "./rules/body";
import { implicitRules } from "./rules/implicit";
import { stateSpaceRules } from "./rules/state-space";
import { structureRules } from "./rules/structure";
import { type BoxDiagram, projectBox } from "./render/box";
import { type C4Diagram, projectC4View, projectDeploymentView } from "./render/c4";
import { type CompositionDiagram, projectComposition, propertyColumns } from "./render/composition";
import { type LayersDiagram, projectLayers } from "./render/layers";
import { type Drill, isReference } from "./render/drill";
import { type QuintGlossary, type VdmGlossary, extractQuintGlossary, extractVdmGlossary, traceQuoteScope } from "./render/labels";
import { type PoSummaryStatus, projectC4Scene, projectLayersScene } from "./render/scene";
import { type ExamplesDiagram, projectExamples } from "./render/examples";
import { type TraceDiagram, type VariantNames, projectTrace, traceFlow } from "./render/trace";
import { type WorkbenchWiringInput, buildWorkbenchModel, homeViewOf, renderOrder } from "./render/workbench-model";
import { SIMULATION, coverWitnesses, probeConjuncts, runBehavior } from "./behavior";
import { type Participant, projectParticipants } from "./participants";
import { readC4 } from "./native";
import { withLazyTempDir } from "./tempdir";
import { type PropertiesDiagram, projectProperties } from "./render/wiring";
import { pageTitles, uiTerms } from "./viewer/ui-terms";
import { parentViewOf, viewsOf } from "./views";
import type { C4LevelTag, HitMap, SpatialScene, VerificationBadge, WorkbenchModel } from "./viewer/types";

export type DiagramKind =
  | "view" | "deployment"
  | "layers" | "contract" | "theory" | "examples"
  | "wirings" | "wiring" | "trace";

export interface SiteEdge {
  readonly source: string;
  readonly target: string;
  readonly label: string | null;
}

export type DiagramProjection =
  | { readonly kind: "c4"; readonly diagram: C4Diagram }
  | { readonly kind: "layers"; readonly diagram: LayersDiagram }
  | { readonly kind: "page" };

export interface SiteDiagram {
  readonly id: string;
  readonly file: string;
  readonly kind: DiagramKind;
  readonly c4Level?: C4LevelTag;
  readonly viewOfFqn?: string | null;
  readonly title: string;
  readonly description: string;
  readonly parent: string | null;
  readonly scene?: SpatialScene | null;
  readonly projection: DiagramProjection;
  readonly nodes: readonly string[];
  readonly nodeLabels?: Readonly<Record<string, string>>;
  readonly edges: readonly SiteEdge[];
}

export const BUILD_STAGES = ["structure", "rules", "checks", "replays", "pages"] as const;
export type BuildStage = (typeof BUILD_STAGES)[number];

export type SiteBuild =
  | {
      readonly kind: "ok";
      readonly diagrams: readonly SiteDiagram[];
      readonly diagnostics: readonly Diagnostic[];
      readonly skipReasons: readonly Diagnostic[];
      readonly workbench: WorkbenchModel;
      readonly explainCoverage: ExplainCoverageSummary;
    }
  | { readonly kind: "failed"; readonly diagnostics: readonly Diagnostic[] };

interface Layers {
  readonly project: VdmProject;
  readonly theoryModules: ReadonlySet<string>;
  readonly explored: Explored;
  readonly blocked: ReadonlyMap<string, BlockedModule>;
  readonly examples: readonly ExampleModule[];
  readonly modules: readonly QuintModule[];
  readonly variants: VariantNames;
  readonly diagnostics: readonly Diagnostic[];
  readonly skipReasons: readonly Diagnostic[];
  readonly virtual?: VirtualStage;
}

const isError = (d: Diagnostic): boolean => d.severity === "error";

interface SiteText {
  readonly layersTitle: string;
  readonly layersDescription: string;
  readonly contractTitle: (module: string) => string;
  readonly examplesTitle: (theory: boolean, module: string) => string;
  readonly theoryTitle: (module: string) => string;
  readonly theoryDescription: string;
  readonly wiringsTitle: string;
  readonly wiringsDescription: string;
  readonly wiringTitle: (title: string) => string;
  readonly violationTitle: (title: string) => string;
  readonly witnessTitle: (target: string) => string;
}

const SITE_TEXT: { readonly [L in Locale]: SiteText } = {
  zh: {
    layersTitle: pageTitles("zh").layers,
    layersDescription: uiTerms("zh").common.layersLegend,
    contractTitle: (module) => pageTitles("zh").contract(module),
    examplesTitle: (theory, module) =>
      theory ? pageTitles("zh").theoryExamples(module) : pageTitles("zh").contractExamples(module),
    theoryTitle: (module) => pageTitles("zh").theory(module),
    theoryDescription: uiTerms("zh").modelTree.sharedRules,
    wiringsTitle: pageTitles("zh").wirings,
    wiringsDescription: "每条协作流程围绕一个并发或故障风险展开",
    wiringTitle: (title) => pageTitles("zh").wiring(title),
    violationTitle: (title) => pageTitles("zh").violationTrace(title),
    witnessTitle: (target) => pageTitles("zh").witnessTrace(target),
  },
  en: {
    layersTitle: pageTitles("en").layers,
    layersDescription: uiTerms("en").common.layersLegend,
    contractTitle: (module) => pageTitles("en").contract(module),
    examplesTitle: (theory, module) =>
      theory ? pageTitles("en").theoryExamples(module) : pageTitles("en").contractExamples(module),
    theoryTitle: (module) => pageTitles("en").theory(module),
    theoryDescription: uiTerms("en").modelTree.sharedRules,
    wiringsTitle: pageTitles("en").wirings,
    wiringsDescription: "Each collaboration flow centers on one concurrency or crash risk",
    wiringTitle: (title) => pageTitles("en").wiring(title),
    violationTitle: (title) => pageTitles("en").violationTrace(title),
    witnessTitle: (target) => pageTitles("en").witnessTrace(target),
  },
};

function withoutVdm(diagnostics: readonly Diagnostic[]): Layers {
  return { project: { modules: [] }, theoryModules: new Set(), explored: { obligations: [], samples: new Map(), initials: new Map() }, blocked: new Map(), examples: [], modules: [], variants: new Map(), diagnostics, skipReasons: diagnostics.filter(isError) };
}

async function compileLayers(root: string, s: Structure, owner: ReadonlyMap<string, string>, stage: string, onStage: (stage: BuildStage) => void): Promise<Layers> {
  const theoryFiles = filesIn(join(root, "theory"), ".vdmsl");
  const vdmFiles = [...theoryFiles, ...filesIn(join(root, "contract"), ".vdmsl")];
  const compiledVdm = await compileVdm(vdmFiles, () => global);
  if (compiledVdm.kind === "failed") return withoutVdm(compiledVdm.diagnostics);
  const project = compiledVdm.project;
  const theoryFileSet = new Set(theoryFiles);
  const theoryModules = new Set<string>(theoryFiles.map((f) => basename(f, ".vdmsl")).filter((m) => !owner.has(m)));
  for (const m of project.modules) {
    if (theoryFileSet.has(m.file) && !owner.has(m.name)) theoryModules.add(m.name);
  }
  const byName = new Map(project.modules.map((m) => [m.name, m]));
  const importers = theoryImporters(s, theoryModules, (m) => byName.get(m)?.imports.map((i) => i.module) ?? []);
  const subjectOf = subjectOfModule(s, theoryModules, importers);
  const model = [...importCycleRules(project, subjectOf), ...arityRules(project, subjectOf), ...bodyRules(project, subjectOf), ...implicitRules(project, subjectOf), ...stateSpaceRules(project, subjectOf)];
  const admission = await admit(vdmFiles, project, model, subjectOf);
  const { ready, initials } = admission;
  const blocked = new Map(admission.blocked.map((b) => [b.module, b]));
  const explore = async (): Promise<{ readonly kind: "ok"; readonly explored: Explored; readonly examples: readonly ExampleModule[] } | { readonly kind: "failed"; readonly diagnostic: Diagnostic }> => {
    const [questions, checked, samples, examples] = await Promise.all([proofQuestions(vdmFiles, new Set(blocked.keys())), checkObligations(ready, null), samplePredicates(ready, null), contractExamples(ready)]);
    if (checked.kind === "failed") return checked;
    const waiting = questions.map((q, i) => blockedObligation({ ...q, number: checked.obligations.length + i + 1 }, blocked.get(q.module)!));
    return { kind: "ok", explored: { obligations: [...checked.obligations, ...waiting], samples, initials }, examples };
  };
  const checkedModel = [...compiledVdm.diagnostics, ...model, ...admission.diagnostics];
  if (blocked.size > 0) {
    onStage("checks");
    const outcome = await explore();
    if (outcome.kind === "failed") return withoutVdm([...checkedModel, outcome.diagnostic]);
    return {
      project, theoryModules, explored: outcome.explored, blocked, examples: outcome.examples, modules: [], variants: new Map(),
      diagnostics: [...checkedModel, ...blockedRules(admission.blocked, subjectOf)],
      skipReasons: checkedModel.filter(isError),
    };
  }
  const { contract, errors: contractErrors } = await generateSettled(project, new Set(owner.keys()), subjectOf, initials, theoryModules);
  const front = [...checkedModel, ...contract.diagnostics];
  const wired = !contract.diagnostics.some(isError);
  let virtual: VirtualStage | undefined;
  const wirings = async (): Promise<readonly QuintCompile[]> => {
    const stagedContract = join(stage, ".gen", "contract.qnt");
    const behavior = join(stage, "behavior"), work = join(stage, "work");
    const behaviorFiles = filesIn(join(root, "behavior"), ".qnt");
    const virtualFiles = new Map<string, string>();
    virtualFiles.set(resolve(stagedContract), contract.text);
    const stagedBehaviors: { readonly dst: string; readonly content: string }[] = [];
    for (const file of behaviorFiles) {
      const dst = join(behavior, basename(file));
      const content = readFileSync(file, "utf8");
      virtualFiles.set(resolve(dst), content);
      stagedBehaviors.push({ dst, content });
    }
    let materialized = false;
    const materialize = (): void => {
      if (materialized) return;
      materialized = true;
      mkdirSync(behavior, { recursive: true });
      mkdirSync(work, { recursive: true });
      mkdirSync(join(stage, ".gen"), { recursive: true });
      replaceFile(stagedContract, contract.text);
      for (const item of stagedBehaviors) replaceFile(item.dst, item.content);
    };
    virtual = { files: virtualFiles, materialize };
    const generated = new Set(["contract", ...contract.generatedModules, ...owner.keys(), ...contract.callModules]);
    const mapSiteFile = (path: string): string => {
      const n = path.startsWith("/private/tmp/") ? path.slice("/private".length) : path;
      return n.replace(stage, root);
    };
    return Promise.all(behaviorFiles.map((file) => compileBehavior(join(behavior, basename(file)), basename(file, ".qnt"), generated, work, mapSiteFile, { origins: contract.origins, subjectOf }, contractErrors.length === 0, false, virtual)));
  };
  const unwired: readonly QuintCompile[] = [];
  onStage("checks");
  const [compiled, outcome] = await Promise.all([wired ? wirings() : Promise.resolve(unwired), explore()]);
  if (outcome.kind === "failed") return withoutVdm([...front, outcome.diagnostic]);
  return {
    project,
    theoryModules,
    explored: outcome.explored,
    blocked,
    examples: outcome.examples,
    modules: compiled.flatMap((m) => m.kind === "ok" ? [m.module] : []),
    variants: contract.variants,
    diagnostics: [...front, ...compiled.flatMap((m) => m.diagnostics)],
    skipReasons: [...(wired ? [] : contract.diagnostics.filter(isError)), ...compiled.flatMap((m) => m.kind === "failed" ? m.diagnostics.filter(isError) : [])],
    virtual,
  };
}

export function computeHitIds(nodes: readonly string[], edges: readonly SiteEdge[]): HitMap {
  const taken = new Set<string>();
  const claim = (base: string): string => {
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    return id;
  };
  const safe = (value: string): string => value.replace(/[^A-Za-z0-9_-]/g, "-");
  const nodeMap = Object.fromEntries(nodes.map((id) => [id, claim(`node-${safe(id)}`)]));
  const seen = new Map<string, number>();
  const edgeList = edges.map((e) => {
    const pair = `edge-${safe(e.source)}--${safe(e.target)}`, n = (seen.get(pair) ?? 0) + 1;
    seen.set(pair, n);
    return claim(n === 1 ? pair : `${pair}--${n}`);
  });
  return { nodes: nodeMap, edges: edgeList };
}

export { renderOrder };

export interface RenderedC4Diagram {
  readonly id: string;
  readonly file: string;
  readonly kind: "view" | "deployment";
  readonly c4Level: C4LevelTag;
  readonly title: string;
  readonly description: string;
  readonly relations: number;
  readonly scene: Promise<SpatialScene>;
}

export type C4RenderBuild =
  | { readonly kind: "ok"; readonly diagrams: readonly RenderedC4Diagram[]; readonly diagnostics: readonly Diagnostic[] }
  | { readonly kind: "failed"; readonly diagnostics: readonly Diagnostic[] };

async function readStructure(dir: string): Promise<C4Result> {
  const reading = await readC4(c4Files(dir));
  switch (reading.kind) {
    case "read": return { kind: "ok", structure: reading.structure, diagnostics: [] };
    case "beyond": return compileLikeC4(dir);
    default: return assertNever(reading);
  }
}

export async function buildC4Diagrams(structure: string, locale: Locale = "zh"): Promise<C4RenderBuild> {
  const compiled = await readStructure(structure);
  if (compiled.kind === "failed") return compiled;
  const s = compiled.structure;
  const c4Diagnostics = [...compiled.diagnostics, ...structureRules(s, viewSizeWaiver(dirname(resolve(structure))))];
  if (c4Diagnostics.some((d) => d.severity === "error")) return { kind: "failed", diagnostics: c4Diagnostics };
  const owner = elementOfModule(s);
  const contractFqns = new Map<string, { readonly module: string; readonly poStatus: PoSummaryStatus }>(
    [...owner].map(([module, fqn]) => [fqn, { module, poStatus: "defined" }] as const),
  );
  const verificationByFqn = new Map<string, VerificationBadge>(
    [...s.elements.keys()].map((fqn) => {
      const info = contractFqns.get(fqn) ?? null;
      return [
        fqn,
        {
          status: "none",
          hasOwnContract: info !== null,
          contractModule: info?.module ?? null,
          poTotal: 0,
          poProvable: 0,
          poMaybe: 0,
          poFailed: 0,
          poPartial: 0,
          wiringModules: [],
          wiringPassCount: 0,
          wiringViolationCount: 0,
          wiringPendingCount: 0,
          diagnosticErrorCount: 0,
          diagnosticWarningCount: 0,
        },
      ] as const;
    }),
  );
  const emptyCounts = new Map<string, number>();
  const emptySeverities = new Map<string, Severity>();
  const links = new Links(s, owner);
  function drawn(view: C4View): RenderedC4Diagram {
    switch (view.type) {
      case "element":
      case "deployment": {
        const diagram = view.type === "element" ? projectC4View(s, view) : projectDeploymentView(s, view);
        const viewDrills = links.drills(diagram, view);
        const level = c4LevelOf(s, view);
        const pView = parentViewOf(s, view);
        const viewNodes = diagram.nodes.map((n) => n.id);
        const viewEdges = diagram.edges.map((e) => ({ source: e.source, target: e.target, label: e.label }));
        const hits = computeHitIds(viewNodes, viewEdges);
        return {
          id: view.id,
          file: `${view.id}.png`,
          kind: view.type === "element" ? "view" : "deployment",
          c4Level: level,
          title: diagram.title,
          description: diagram.description,
          relations: diagram.edges.length,
          scene: projectC4Scene(locale, diagram, s, viewDrills, hits.nodes, hits.edges, {
            level,
            parentViewId: pView,
            contractFqns,
            wiringCountByFqn: emptyCounts,
            diagSeverityByFqn: emptySeverities,
            verificationByFqn,
          }),
        };
      }
      case "dynamic":
        throw new Error(`dynamic view ${view.id} should not pass validation`);
      default:
        return assertNever(view.type);
    }
  }
  return { kind: "ok", diagrams: renderOrder(s.views).map(drawn), diagnostics: c4Diagnostics };
}

export async function buildSite(structure: string, locale: Locale, onStage: (stage: BuildStage) => void = () => {}): Promise<SiteBuild> {
  onStage("structure");
  const compiled = await compileLikeC4(structure);
  if (compiled.kind === "failed") return compiled;
  const s = compiled.structure;
  const root = dirname(resolve(structure));
  const c4Diagnostics = [...compiled.diagnostics, ...structureRules(s, viewSizeWaiver(root))];
  if (c4Diagnostics.some((d) => d.severity === "error")) return { kind: "failed", diagnostics: c4Diagnostics };
  const owner = elementOfModule(s);
  return withTraceSpool((spool) => withLazyTempDir("/tmp/ssot-site-", async (lazy) => {
    const stage = lazy.path;
    const behavior = join(stage, "behavior"), work = join(stage, "work");
    onStage("rules");
    const layered = await compileLayers(root, s, owner, stage, onStage);
    const { project, theoryModules, explored, blocked, examples, modules, variants } = layered;
    const diagnostics = [...c4Diagnostics, ...layered.diagnostics];

    interface SimulatedWiring {
      readonly module: QuintModule;
      readonly ir: unknown;
      readonly diagram: CompositionDiagram;
      readonly properties: PropertiesDiagram;
      readonly participants: readonly Participant[];
      readonly traces: readonly TraceDiagram[];
      readonly simulated: boolean;
      readonly falsifiedSafety: readonly string[];
      readonly reachedTargets: ReadonlySet<string>;
      readonly diagnostics: readonly Diagnostic[];
    }
    const compositions: SimulatedWiring[] = [];
    const params = new Map(project.modules.flatMap((m) => m.definitions.flatMap((d) => d.category === "operation" || d.category === "function" ? [[`${m.name}.${d.name}`, d.params.flatMap((p) => p.name === null ? [] : [p.name])] as const] : [])));
    onStage("replays");
    const simulated = await Promise.all(modules.map(async (module): Promise<SimulatedWiring | null> => {
      if (!isRunnable(module)) return null;
      const ir: unknown = compiledIrOf(module);
      const diagram = projectComposition(ir, module, project), properties = projectProperties(module);
      const participants = projectParticipants(module, diagram, moduleSubject(s, module));
      if (participants.kind === "invalid") {
        return { module, ir, diagram, properties, participants: [], traces: [], simulated: false, falsifiedSafety: [], reachedTargets: new Set(), diagnostics: participants.diagnostics };
      }
      const traces = await simulate(spool, locale, join(behavior, `${module.name}.qnt`), work, module, ir, diagram, properties, participants.participants, params, variants, layered.virtual);
      return { module, ir, diagram, properties, participants: participants.participants, simulated: true, ...traces };
    }));
    for (const item of simulated) {
      if (item === null) continue;
      diagnostics.push(...item.diagnostics);
      compositions.push(item);
    }
    compositions.sort((a, b) => a.module.name.localeCompare(b.module.name));
    onStage("pages");

    const contractModules = project.modules.filter((m) => owner.has(m.name)).sort((a, b) => a.name.localeCompare(b.name));
    const theoryModuleList = project.modules.filter((m) => theoryModules.has(m.name) && !owner.has(m.name)).sort((a, b) => a.name.localeCompare(b.name));
    const allVdmModules = [...theoryModuleList, ...contractModules].sort((a, b) => a.name.localeCompare(b.name));
    const rawGlossaries = new Map<string, VdmGlossary>(
      allVdmModules.map((m) => {
        const fqn = owner.get(m.name);
        const title = fqn !== undefined ? (s.elements.get(fqn)?.title ?? null) : null;
        return [m.name, extractVdmGlossary(m, title)] as const;
      }),
    );
    const rawQuintGlossaries = new Map<string, QuintGlossary>(
      compositions.map((c) => [c.module.name, extractQuintGlossary(c.module)] as const),
    );
    const quintExplainInputs: readonly ExplainQuintInput[] = compositions.map((c) => ({
      module: c.module,
      ir: c.ir,
      composition: c.diagram,
      properties: c.properties,
      participants: c.participants,
    }));
    const guide = resolveExplainedGlossaries(root, locale, allVdmModules, rawGlossaries, quintExplainInputs, rawQuintGlossaries, explored.initials, theoryModules);
    const glossaries = guide.vdmGlossaries;
    const quintGlossaries = guide.quintGlossaries;
    const quoteScope = traceQuoteScope(glossaries);
    const contractNames = new Map<string, string>([...glossaries].map(([k, g]) => [k, g.moduleTitle] as const));

    const wiringInputs: readonly WorkbenchWiringInput[] = compositions.map((c) => ({
      module: c.module,
      composition: c.diagram,
      properties: c.properties,
      participants: c.participants,
      glossary: quintGlossaries.get(c.module.name)!,
      traces: c.traces,
      simulated: c.simulated,
      falsifiedSafety: c.falsifiedSafety,
      reachedTargets: c.reachedTargets,
    }));
    const workbench = buildWorkbenchModel({
      locale,
      structure: s,
      vdmProject: project,
      owner,
      theoryModules,
      explored,
      blocked,
      examples,
      vdmGlossaries: glossaries,
      quoteScope,
      wirings: wiringInputs,
      diagnostics,
      explain: {
        itemStatus: guide.itemStatus,
        coverage: guide.coverage,
        authoredGherkin: guide.authoredGherkin,
      },
    });

    const poStatusByModule = new Map<string, PoSummaryStatus>(
      allVdmModules.map((m) => [m.name, poSummaryStatusOf(explored.obligations, m.name)] as const),
    );
    const contractFqns = new Map<string, { readonly module: string; readonly poStatus: PoSummaryStatus }>(
      contractModules.flatMap((m) => {
        const fqn = owner.get(m.name);
        return fqn === undefined ? [] : [[fqn, { module: m.name, poStatus: poStatusByModule.get(m.name) ?? "defined" }] as const];
      }),
    );
    const wiringCountByFqn = new Map<string, number>(
      Object.values(workbench.elements).map((el) => [el.fqn, el.wiringModules.length] as const),
    );
    const verificationByFqn = new Map<string, VerificationBadge>(
      Object.values(workbench.elements).map((el) => [el.fqn, el.verification] as const),
    );
    const diagSeverityByFqn = new Map<string, Severity>(
      Object.values(workbench.elements).flatMap((el): readonly (readonly [string, Severity])[] =>
        el.verification.diagnosticErrorCount > 0
          ? [[el.fqn, "error"]]
          : el.verification.diagnosticWarningCount > 0
            ? [[el.fqn, "warning"]]
            : [],
      ),
    );
    const verificationByModule = new Map<string, VerificationBadge>(
      Object.values(workbench.contracts).flatMap((c) => {
        if (c.elementFqn !== null) {
          const el = workbench.elements[c.elementFqn];
          return el ? [[c.module, el.verification] as const] : [];
        }
        const poTotal = c.obligations.length;
        const poProvable = c.obligations.filter((o) => o.status === "proved").length;
        const poMaybe = c.obligations.filter((o) => o.status === "exhausted").length;
        const poFailed = c.obligations.filter((o) => o.status === "refuted").length;
        const poPartial = c.obligations.filter((o) => o.status === "partial").length;
        const modDiags = diagnostics.filter((d) => d.subject.kind === "theory" && d.subject.module === c.module);
        const diagnosticErrorCount = modDiags.filter((d) => d.severity === "error").length;
        const diagnosticWarningCount = modDiags.filter((d) => d.severity === "warning").length;
        const status = poFailed > 0
          ? "violation"
          : poPartial > 0 || diagnosticErrorCount > 0 || diagnosticWarningCount > 0
            ? "warning"
            : poProvable > 0 || poMaybe > 0
              ? "verified"
              : poTotal > 0
                ? "pending"
                : "none";
        return [[c.module, {
          status,
          hasOwnContract: false,
          contractModule: c.module,
          poTotal,
          poProvable,
          poMaybe,
          poFailed,
          poPartial,
          wiringModules: [],
          wiringPassCount: 0,
          wiringViolationCount: 0,
          wiringPendingCount: 0,
          diagnosticErrorCount,
          diagnosticWarningCount,
        } satisfies VerificationBadge] as const];
      }),
    );

    const links = new Links(s, owner);
    const diagrams: SiteDiagram[] = [];

    for (const view of renderOrder(s.views)) {
      switch (view.type) {
        case "element":
        case "deployment": {
          const diagram = view.type === "element" ? projectC4View(s, view) : projectDeploymentView(s, view);
          const viewDrills = links.drills(diagram, view);
          const level = c4LevelOf(s, view);
          const pView = parentViewOf(s, view);
          const viewNodes = diagram.nodes.map((n) => n.id);
          const viewEdges = diagram.edges.map((e) => ({ source: e.source, target: e.target, label: e.label }));
          const hits = computeHitIds(viewNodes, viewEdges);
          const scene = await projectC4Scene(locale, diagram, s, viewDrills, hits.nodes, hits.edges, {
            level,
            parentViewId: pView,
            contractFqns,
            wiringCountByFqn,
            diagSeverityByFqn,
            verificationByFqn,
          });
          diagrams.push(c4Entry(s, view, view.type === "element" ? "view" : "deployment", diagram, scene, level));
          break;
        }
        case "dynamic":
          throw new Error(`dynamic view ${view.id} should not pass validation`);
        default:
          assertNever(view.type);
      }
    }

    if (contractModules.length + theoryModuleList.length > 0) {
      const layers = projectLayers(s, project, owner, theoryModules);
      const layerDrills = new Map<string, Drill>(
        layers.modules.map((m) => [
          m.module,
          m.tier === "theory" ? { kind: "theory", diagram: `theory:${m.module}`, node: null } : { kind: "box", diagram: `contract:${m.module}`, node: null },
        ]),
      );
      const layerNodes = layers.modules.map((m) => m.module);
      const layerEdges = layers.imports.map((i) => ({ source: i.from, target: i.to, label: i.names.join(", ") }));
      const layerHits = computeHitIds(layerNodes, layerEdges);
      const scene = await projectLayersScene(locale, layers, contractNames, layerDrills, layerHits.nodes, layerHits.edges, poStatusByModule, verificationByModule);
      diagrams.push(layersEntry(locale, layers, contractNames, scene));
    }

    for (const m of contractModules) {
      const box = projectBox(m, explored);
      const glossary = glossaries.get(m.name)!;
      const example = examples.find((e) => e.name === m.name);
      diagrams.push(contractSummaryEntry(locale, box, glossary));
      if (example !== undefined) {
        const d = projectExamples(locale, example);
        diagrams.push(examplesEntry(locale, d, glossary));
      }
    }

    for (const m of theoryModuleList) {
      const box = projectBox(m, explored, "theory");
      const glossary = glossaries.get(m.name)!;
      const example = examples.find((e) => e.name === m.name);
      diagrams.push(theorySummaryEntry(locale, m, box, glossary));
      if (example !== undefined) {
        const d = projectExamples(locale, example, "theory");
        diagrams.push(examplesEntry(locale, d, glossary));
      }
    }

    if (compositions.length > 0) {
      diagrams.push(wiringsEntry(locale, compositions.map((c) => ({ module: c.module.name }))));
      for (const item of compositions) {
        const g = quintGlossaries.get(item.module.name)!;
        diagrams.push(wiringOverviewEntry(
          locale,
          item.module.name,
          g,
          item.diagram,
          item.properties,
        ));
        for (const t of item.traces) {
          diagrams.push(traceEntry(locale, t, g));
        }
      }
    }
    return { kind: "discard", value: { kind: "ok", diagrams, diagnostics, skipReasons: layered.skipReasons, workbench, explainCoverage: guide.coverage } };
  }));
}

async function simulate(
  spool: TraceSpool,
  locale: Locale,
  file: string,
  work: string,
  module: QuintModule,
  ir: unknown,
  composition: CompositionDiagram,
  properties: PropertiesDiagram,
  participants: readonly Participant[],
  params: ReadonlyMap<string, readonly string[]>,
  variants: VariantNames,
  virtual?: VirtualStage,
): Promise<{
  readonly traces: readonly TraceDiagram[];
  readonly falsifiedSafety: readonly string[];
  readonly reachedTargets: ReadonlySet<string>;
  readonly diagnostics: readonly Diagnostic[];
}> {
  const callVar = module.decls.find((d) => d.isCallVar)?.name ?? null;
  const runVars = new Set(participants.flatMap((p) => p.run === null ? [] : [p.run]));
  const columnsOf = (names: readonly string[]): string[] => propertyColumns(ir, module.name, names).filter((c) => !runVars.has(c) && c !== callVar && !c.startsWith(`${callVar}.`));
  const [run, cover] = await Promise.all([
    runBehavior(file, module.name, callVar, work, { ...SIMULATION, spool }, (path) => path, () => global, module.stage, virtual),
    coverWitnesses(file, module, work, { spool, samples: SIMULATION.samples * 10, steps: SIMULATION.steps, seed: SIMULATION.seed, deadlineMs: SIMULATION.deadlineMs, callModules: null, nTraces: 5, virtual }),
  ]);
  const traces: TraceDiagram[] = [];
  const falsifiedSafety: string[] = [];
  const reachedTargets = new Set<string>();
  const diagnostics = [...run.diagnostics, ...cover.diagnostics];
  const violated = run.violation ?? cover.violation;
  if (violated === null && cover.reached.size === 0) return { traces, falsifiedSafety, reachedTargets, diagnostics };
  const context = { locale, module: module.name, participants, composition, params, variants, callVar, seed: SIMULATION.seed };
  const base = { ...context, flow: traceFlow(context, loadTraces([...run.traces, ...cover.traces])) };
  if (violated !== null) {
    const violation = loadTrace(violated);
    const conjuncts = properties.conjuncts;
    const held = conjuncts.length === 0 ? [] : await probeConjuncts(spool, dirname(file), module, violation.states.at(-1)!, conjuncts.map((c) => c.name), virtual?.materialize);
    const falsified = conjuncts.filter((_, i) => held[i] === false);
    const shown = falsified.length > 0 ? falsified : properties.safety === null ? [] : [{ name: "safety", comment: properties.safety.comment }];
    for (const s of shown) falsifiedSafety.push(s.name);
    traces.push(projectTrace({ ...base, target: { kind: "violation", falsified: shown.map((c) => ({ name: c.name, comment: c.comment })) }, columns: columnsOf(shown.map((c) => c.name)), trace: violation }));
  }
  for (const target of properties.targets) {
    const reached = cover.reached.get(target.name);
    if (reached !== undefined) {
      reachedTargets.add(target.name);
      traces.push(projectTrace({ ...base, target: { kind: "witness", name: target.name, comment: target.comment }, columns: columnsOf([target.name]), trace: loadTrace(reached.trace) }));
    }
  }
  return { traces, falsifiedSafety, reachedTargets, diagnostics };
}

class Links {
  private readonly moduleOf: ReadonlyMap<string, string>;
  constructor(private readonly s: Structure, owner: ReadonlyMap<string, string>) {
    this.moduleOf = new Map([...owner].map(([module, fqn]) => [fqn, module]));
  }

  drill(fqn: string, here: C4View): Drill | null {
    if (isReference(here, fqn)) {
      const home = homeViewOf(this.s, fqn);
      return home === null || home === here.id ? null : { kind: "home", diagram: home, node: fqn };
    }
    const own = here.viewOf === fqn ? undefined : viewsOf(this.s, fqn)[0];
    if (own) return { kind: "view", diagram: own.id, node: null };
    const module = this.moduleOf.get(fqn);
    return module !== undefined ? { kind: "box", diagram: `contract:${module}`, node: null } : null;
  }

  drills(diagram: C4Diagram, here: C4View): Map<string, Drill> {
    return new Map(diagram.nodes.flatMap((n) => { const d = n.element === null ? null : this.drill(n.element, here); return d === null ? [] : [[n.id, d] as const]; }));
  }
}

function c4LevelOf(s: Structure, view: C4View): C4LevelTag {
  if (view.type === "deployment") return "deployment";
  if (view.id === "index" || view.viewOf === null) return "L1";
  const el = s.elements.get(view.viewOf);
  if (el?.kind === "system" || view.viewOf.split(".").length === 1) return "L2";
  return "L3";
}

function poSummaryStatusOf(obligations: readonly ProofObligation[], moduleName: string): PoSummaryStatus {
  const mine = obligations.filter((o) => o.module === moduleName).map((o) => obligationStatus(o.answer));
  if (mine.includes("refuted")) return "failed";
  if (mine.includes("partial")) return "partial";
  if (mine.length > 0 && mine.every((status) => status === "proved")) return "provable";
  if (mine.includes("proved") || mine.includes("exhausted")) return "sampled";
  return "defined";
}

function c4Entry(
  s: Structure,
  view: C4View,
  kind: "view" | "deployment",
  diagram: C4Diagram,
  scene: SpatialScene,
  c4Level: C4LevelTag,
): SiteDiagram {
  return {
    id: view.id, file: `${view.id}.png`, kind, c4Level, viewOfFqn: view.viewOf, title: diagram.title, description: diagram.description, parent: parentViewOf(s, view),
    scene,
    projection: { kind: "c4", diagram },
    nodes: diagram.nodes.map((n) => n.id),
    nodeLabels: Object.fromEntries(diagram.nodes.map((n) => [n.id, n.title])),
    edges: diagram.edges.map((e) => ({ source: e.source, target: e.target, label: e.label })),
  };
}

function layersEntry(
  locale: Locale,
  layers: LayersDiagram,
  contractNames: ReadonlyMap<string, string>,
  scene: SpatialScene,
): SiteDiagram {
  return {
    id: "layers", file: "layers.png", kind: "layers", c4Level: "layers", viewOfFqn: null, title: SITE_TEXT[locale].layersTitle, description: SITE_TEXT[locale].layersDescription, parent: null,
    scene,
    projection: { kind: "layers", diagram: layers },
    nodes: layers.modules.map((m) => m.module),
    nodeLabels: Object.fromEntries(layers.modules.map((m) => [m.module, contractNames.get(m.module) ?? m.module])),
    edges: layers.imports.map((i) => ({ source: i.from, target: i.to, label: i.names.join(", ") })),
  };
}

const boxNodes = (box: BoxDiagram): string[] => [...box.ports.map((p) => p.name), ...(box.state ? [`state:${box.state.name}`] : [])];

function contractSummaryEntry(locale: Locale, box: BoxDiagram, glossary: VdmGlossary): SiteDiagram {
  return {
    id: `contract:${box.module}`, file: `contract-${box.module}.png`, kind: "contract",
    title: SITE_TEXT[locale].contractTitle(glossary.moduleTitle), description: box.element, parent: "layers",
    projection: { kind: "page" },
    nodes: boxNodes(box),
    edges: [],
  };
}

function examplesEntry(locale: Locale, e: ExamplesDiagram, glossary: VdmGlossary): SiteDiagram {
  return {
    id: `examples:${e.module}`, file: `examples-${e.module}.png`, kind: "examples",
    title: SITE_TEXT[locale].examplesTitle(e.kind === "theory", glossary.moduleTitle), description: e.element, parent: `${e.kind}:${e.module}`,
    projection: { kind: "page" },
    nodes: [...e.ports.map((p) => `port:${p.name}`), ...(e.state !== null ? ["state"] : [])],
    edges: [],
  };
}

function theorySummaryEntry(locale: Locale, module: VdmModule, box: BoxDiagram, glossary: VdmGlossary): SiteDiagram {
  const typeNodes = module.definitions.flatMap((d) => (d.category === "type" ? [`type:${d.name}`] : []));
  return {
    id: `theory:${box.module}`, file: `theory-${box.module}.png`, kind: "theory",
    title: SITE_TEXT[locale].theoryTitle(glossary.moduleTitle), description: glossary.moduleSummary || SITE_TEXT[locale].theoryDescription, parent: "layers",
    projection: { kind: "page" },
    nodes: [...typeNodes, ...box.ports.map((p) => p.name)],
    edges: [],
  };
}

function wiringsEntry(locale: Locale, items: readonly { readonly module: string }[]): SiteDiagram {
  return {
    id: "wirings", file: "wirings.png", kind: "wirings", title: SITE_TEXT[locale].wiringsTitle, description: SITE_TEXT[locale].wiringsDescription, parent: null,
    projection: { kind: "page" },
    nodes: items.map((w) => w.module),
    edges: [],
  };
}

function wiringOverviewEntry(locale: Locale, module: string, glossary: QuintGlossary, composition: CompositionDiagram, properties: PropertiesDiagram): SiteDiagram {
  return {
    id: `wiring:${module}`, file: `wiring-${module}.png`, kind: "wiring",
    title: SITE_TEXT[locale].wiringTitle(glossary.title), description: glossary.concern.join(" "), parent: "wirings",
    projection: { kind: "page" },
    nodes: [
      ...composition.nodes.flatMap((n) => n.kind === "step" ? [`step:${n.id}`] : []),
      ...properties.conjuncts.map((c) => `property:${c.name}`),
      ...properties.targets.map((t) => `target:${t.name}`),
    ],
    edges: [],
  };
}

function traceEntry(locale: Locale, t: TraceDiagram, glossary: QuintGlossary): SiteDiagram {
  const targetTitle = glossary.properties.get(t.target)?.title ?? t.target;
  return {
    id: `trace:${t.module}:${t.target}`, file: `trace-${t.module}-${t.target}.png`, kind: "trace",
    title: t.kind === "violation" ? SITE_TEXT[locale].violationTitle(glossary.title) : SITE_TEXT[locale].witnessTitle(targetTitle),
    description: t.headline,
    parent: `wiring:${t.module}`,
    projection: { kind: "page" },
    nodes: t.rows.flatMap((r) => r.kind === "initial" ? ["step:0"] : r.kind === "folded" ? [] : [`step:${r.step}`]),
    edges: [],
  };
}
