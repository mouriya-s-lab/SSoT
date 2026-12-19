import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { type C4View, type Structure, compileLikeC4 } from "./compile/likec4";
import { type QuintCompile, type QuintModule, type VirtualStage, compileBehavior, compiledIrOf } from "./compile/quint";
import { type ExampleModule, type ProofObligation, type VdmModule, type VdmProject, checkObligations, compileVdm, contractExamples } from "./compile/vdm";
import { type Diagnostic, type Severity, assertNever, global } from "./diag";
import { type ExplainCoverageSummary, type ExplainQuintInput, resolveExplainedGlossaries } from "./explain";
import { generateSettled } from "./gen/settle";
import { elementOfModule, subjectOfModule, theoryImporters } from "./model";
import type { Locale } from "./locale";
import { filesIn } from "./readings";
import { importCycleRules, isRunnable, moduleSubject } from "./rules/cross";
import { explainedInitRules, settleInit } from "./rules/implicit";
import { structureRules } from "./rules/structure";
import { type AccessTable, projectAccess } from "./render/access";
import { type BoxDiagram, projectBox } from "./render/box";
import { type C4Diagram, projectC4View, projectDeploymentView } from "./render/c4";
import { type CompositionDiagram, projectComposition, propertyColumns } from "./render/composition";
import { type LayersDiagram, projectLayers } from "./render/layers";
import type { BoxDrills, Drill } from "./render/drill";
import { type HtmlPart, contractSummaryHtml, examplesHtml, theorySummaryHtml, traceHtml, wiringOverviewHtml, wiringsIndexHtml } from "./render/html";
import { type QuintGlossary, type VdmGlossary, extractQuintGlossary, extractVdmGlossary, stateQuotes, traceQuoteScope } from "./render/glossary";
import { type PoSummaryStatus, projectC4Scene, projectLayersScene } from "./render/scene";
import { type SvgPart, accessSvg, boxSvg, c4Svg, compositionSvg, layersSvg, promisesSvg, propertiesSvg, typesSvg } from "./render/svg";
import { type ExamplesDiagram, projectExamples } from "./render/examples";
import { type TraceDiagram, type VariantNames, projectTrace } from "./render/trace";
import { type WorkbenchWiringInput, buildWorkbenchModel } from "./render/workbench-model";
import { SIMULATION, coverWitnesses, probeConjuncts, runBehavior } from "./behavior";
import { type Participant, projectParticipants } from "./participants";
import { type TypesDiagram, projectTypes } from "./render/types";
import { withLazyTempDir } from "./tempdir";
import { type PropertiesDiagram, projectProperties, projectWiring } from "./render/wiring";
import type { C4LevelTag, HitMap, SpatialScene, VerificationBadge, WorkbenchModel } from "./viewer/types";

export type DiagramKind =
  | "view" | "deployment"
  | "layers" | "contract" | "theory" | "examples" | "box" | "promises" | "types" | "access"
  | "wirings" | "wiring" | "trace" | "composition" | "properties";

export type DiagramAudience = "board" | "review" | "both";

export type DiagramContent =
  | { readonly kind: "svg"; readonly svg: SvgPart }
  | { readonly kind: "html"; readonly html: HtmlPart };

export interface SiteEdge {
  readonly source: string;
  readonly target: string;
  readonly label: string | null;
}

export interface SiteDiagram {
  readonly id: string;
  readonly file: string;
  readonly kind: DiagramKind;
  readonly audience: DiagramAudience;
  readonly c4Level?: C4LevelTag;
  readonly viewOfFqn?: string | null;
  readonly title: string;
  readonly description: string;
  readonly parent: string | null;
  readonly content: DiagramContent;
  readonly scene?: SpatialScene | null;
  readonly nodes: readonly string[];
  readonly nodeLabels?: Readonly<Record<string, string>>;
  readonly edges: readonly SiteEdge[];
}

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
  readonly obligations: readonly ProofObligation[];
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
    layersTitle: "契约分层",
    layersDescription: "谁引用了谁的定义",
    contractTitle: (module) => `契约规则 · ${module}`,
    examplesTitle: (theory, module) => `${theory ? "函数举例" : "场景举例"} · ${module}`,
    theoryTitle: (module) => `理论代数 · ${module}`,
    theoryDescription: "纯 VDM-SL 领域理论",
    wiringsTitle: "接线总览",
    wiringsDescription: "每张接线图围绕一个并发或崩溃担心展开",
    wiringTitle: (title) => `流程与底线 · ${title}`,
    violationTitle: (title) => `违例故事板 · ${title}`,
    witnessTitle: (target) => `场景故事板 · ${target}`,
  },
  en: {
    layersTitle: "Contract layers",
    layersDescription: "Who uses whose definitions",
    contractTitle: (module) => `Contract rules · ${module}`,
    examplesTitle: (theory, module) => `${theory ? "Function examples" : "Scenario examples"} · ${module}`,
    theoryTitle: (module) => `Theory algebra · ${module}`,
    theoryDescription: "Pure VDM-SL domain theory",
    wiringsTitle: "Wirings overview",
    wiringsDescription: "Each wiring diagram is built around one concurrency or crash concern",
    wiringTitle: (title) => `Flow and guardrails · ${title}`,
    violationTitle: (title) => `Violation storyboard · ${title}`,
    witnessTitle: (target) => `Scenario storyboard · ${target}`,
  },
};

function withoutVdm(diagnostics: readonly Diagnostic[]): Layers {
  return { project: { modules: [] }, theoryModules: new Set(), obligations: [], examples: [], modules: [], variants: new Map(), diagnostics, skipReasons: diagnostics.filter(isError) };
}

async function compileLayers(root: string, s: Structure, owner: ReadonlyMap<string, string>, stage: string): Promise<Layers> {
  const theoryFiles = filesIn(join(root, "theory"), ".vdmsl");
  const vdmFiles = [...theoryFiles, ...filesIn(join(root, "contract"), ".vdmsl")];
  const compiledVdm = await compileVdm(vdmFiles, () => global, null);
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
  const init = settleInit(compiledVdm);
  const cycles = importCycleRules(project, subjectOf);
  if (init.explained || cycles.length > 0) return withoutVdm([...init.diagnostics, ...explainedInitRules(init, project, subjectOf), ...cycles]);
  const { contract, errors: contractErrors } = await generateSettled(project, new Set(owner.keys()), subjectOf, theoryModules);
  const front = [...init.diagnostics, ...contract.diagnostics];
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
      writeFileSync(stagedContract, contract.text);
      for (const item of stagedBehaviors) writeFileSync(item.dst, item.content);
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
  const [compiled, checked, examples] = await Promise.all([wired ? wirings() : Promise.resolve(unwired), checkObligations(vdmFiles, null), contractExamples(vdmFiles)]);
  if (checked.kind === "failed") return withoutVdm([...front, checked.diagnostic]);
  return {
    project,
    theoryModules,
    obligations: checked.obligations,
    examples,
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

export function renderOrder(views: readonly C4View[]): C4View[] {
  const rank = (v: C4View): number => v.id === "index" ? 0 : v.type === "deployment" ? 2 : 1;
  return [...views].sort((a, b) => rank(a) - rank(b)
    || (a.viewOf?.split(".").length ?? 0) - (b.viewOf?.split(".").length ?? 0)
    || (a.viewOf ?? a.id).localeCompare(b.viewOf ?? b.id)
    || a.id.localeCompare(b.id));
}

export async function buildSite(structure: string, locale: Locale): Promise<SiteBuild> {
  const compiled = await compileLikeC4(structure);
  if (compiled.kind === "failed") return compiled;
  const s = compiled.structure;
  const c4Diagnostics = [...compiled.diagnostics, ...structureRules(s)];
  if (c4Diagnostics.some((d) => d.severity === "error")) return { kind: "failed", diagnostics: c4Diagnostics };
  const root = dirname(resolve(structure));
  const owner = elementOfModule(s);
  return withLazyTempDir("/tmp/ssot-site-", async (lazy) => {
    const stage = lazy.path;
    const behavior = join(stage, "behavior"), work = join(stage, "work");
    const layered = await compileLayers(root, s, owner, stage);
    const { project, theoryModules, obligations, examples, modules, variants } = layered;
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
    const simulated = await Promise.all(modules.map(async (module): Promise<SimulatedWiring | null> => {
      if (!isRunnable(module)) return null;
      const ir: unknown = compiledIrOf(module);
      const diagram = projectComposition(ir, module, project), properties = projectProperties(module);
      const participants = projectParticipants(module, diagram, moduleSubject(s, module));
      if (participants.kind === "invalid") {
        return { module, ir, diagram, properties, participants: [], traces: [], simulated: false, falsifiedSafety: [], reachedTargets: new Set(), diagnostics: participants.diagnostics };
      }
      const traces = await simulate(locale, join(behavior, `${module.name}.qnt`), work, module, ir, diagram, properties, participants.participants, params, variants, layered.virtual);
      return { module, ir, diagram, properties, participants: participants.participants, simulated: true, ...traces };
    }));
    for (const item of simulated) {
      if (item === null) continue;
      diagnostics.push(...item.diagnostics);
      compositions.push(item);
    }
    compositions.sort((a, b) => a.module.name.localeCompare(b.module.name));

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
    const explained = resolveExplainedGlossaries(root, locale, allVdmModules, rawGlossaries, quintExplainInputs, rawQuintGlossaries, theoryModules);
    const glossaries = explained.vdmGlossaries;
    const quintGlossaries = explained.quintGlossaries;
    const quoteScope = traceQuoteScope(glossaries);
    const contractNames = new Map<string, string>([...glossaries].map(([k, g]) => [k, g.moduleTitle] as const));
    const contractOps = new Map<string, string>();
    const fieldLabels = new Map<string, string>();
    for (const [mod, g] of glossaries) {
      for (const [op, info] of g.callables) contractOps.set(`${mod}.${op}`, info.title);
      for (const [field, info] of g.fields) if (!fieldLabels.has(field)) fieldLabels.set(field, info.title);
    }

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
      obligations,
      examples,
      vdmGlossaries: glossaries,
      quoteScope,
      wirings: wiringInputs,
      diagnostics,
      explain: {
        itemStatus: explained.itemStatus,
        coverage: explained.coverage,
        authoredGherkin: explained.authoredGherkin,
      },
    });

    const poStatusByModule = new Map<string, PoSummaryStatus>(
      allVdmModules.map((m) => [m.name, poSummaryStatusOf(obligations, m.name)] as const),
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
        const poProvable = c.obligations.filter((o) => o.status === "PROVABLE").length;
        const poMaybe = c.obligations.filter((o) => o.status === "MAYBE").length;
        const poFailed = c.obligations.filter((o) => o.status === "FAILED" || o.status === "EXPLODED").length;
        const modDiags = diagnostics.filter((d) => d.subject.kind === "theory" && d.subject.module === c.module);
        const diagnosticErrorCount = modDiags.filter((d) => d.severity === "error").length;
        const diagnosticWarningCount = modDiags.filter((d) => d.severity === "warning").length;
        const status = poFailed > 0
          ? "violation"
          : diagnosticErrorCount > 0 || diagnosticWarningCount > 0
            ? "warning"
            : poProvable > 0 || poMaybe > 0 || poTotal === 0
              ? "verified"
              : "pending";
        return [[c.module, {
          status,
          hasOwnContract: false,
          contractModule: c.module,
          poTotal,
          poProvable,
          poMaybe,
          poFailed,
          wiringModules: [],
          wiringPassCount: 0,
          wiringViolationCount: 0,
          wiringPendingCount: 0,
          diagnosticErrorCount,
          diagnosticWarningCount,
        } satisfies VerificationBadge] as const];
      }),
    );

    const tables = new Map(contractModules.flatMap((m) => { const t = projectAccess(m); return t === null ? [] : [[m.name, t] as const]; }));
    const links = new Links(s, owner);
    const diagrams: SiteDiagram[] = [];

    for (const view of renderOrder(s.views)) {
      switch (view.type) {
        case "element":
        case "deployment": {
          const diagram = view.type === "element" ? projectC4View(s, view) : projectDeploymentView(s, view);
          const viewDrills = links.drills(diagram, view.id);
          const level = c4LevelOf(s, view);
          const pView = parentView(s, view);
          const viewNodes = diagram.nodes.map((n) => n.id);
          const viewEdges = diagram.edges.map((e) => ({ source: e.source, target: e.target, label: e.label }));
          const hits = computeHitIds(viewNodes, viewEdges);
          const [svg, scene] = await Promise.all([
            c4Svg(diagram, viewDrills, undefined, locale),
            projectC4Scene(locale, diagram, s, viewDrills, hits.nodes, hits.edges, {
              level,
              parentViewId: pView,
              contractFqns,
              wiringCountByFqn,
              diagSeverityByFqn,
              verificationByFqn,
            }),
          ]);
          diagrams.push(c4Entry(s, view, view.type === "element" ? "view" : "deployment", diagram, svg, scene, level));
          break;
        }
        case "dynamic":
          throw new Error(`动态视图 ${view.id} 不应通过检查`);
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
      const [svg, scene] = await Promise.all([
        layersSvg(layers, layerDrills, contractNames, locale),
        projectLayersScene(locale, layers, contractNames, layerDrills, layerHits.nodes, layerHits.edges, poStatusByModule, verificationByModule),
      ]);
      diagrams.push(layersEntry(locale, layers, svg, contractNames, scene));
    }

    for (const m of contractModules) {
      const box = projectBox(m, obligations), types = projectTypes(project, m.name, obligations), table = tables.get(m.name);
      const glossary = glossaries.get(m.name)!;
      const imports = m.imports.map((imp) => ({
        module: imp.module,
        title: contractNames.get(imp.module) ?? imp.module,
        names: imp.items.flatMap((it) => it.name === null ? [] : [it.name]),
        kind: (theoryModules.has(imp.module) ? "theory" : "contract") as "contract" | "theory",
      }));
      const home = links.home(box.element);
      const homeView = home === "layers" ? null : home;
      const elementTitle = s.elements.get(box.element)?.title ?? box.element;
      const example = examples.find((e) => e.name === m.name);
      diagrams.push(contractSummaryEntry(locale, box, glossary, contractSummaryHtml(locale, m, box, glossary, imports, {
        homeView,
        hasExamples: example !== undefined,
        elementTitle,
        gherkin: workbench.contracts[m.name]?.gherkin ?? null,
      })));
      if (example !== undefined) {
        const d = projectExamples(locale, example);
        diagrams.push(examplesEntry(locale, d, glossary, examplesHtml(locale, example, d, glossary, homeView, elementTitle)));
      }
      const drills: BoxDrills = { promises: `promises:${m.name}`, access: table !== undefined ? `access:${m.name}` : null, types: `types:${m.name}`, typeIds: typeIdsByName(types) };
      diagrams.push(boxEntry(links, box, await boxSvg(box, drills)));
      diagrams.push(promisesEntry(box, promisesSvg(box)));
      diagrams.push(typesEntry(types, await typesSvg(types)));
      if (table !== undefined) diagrams.push(accessEntry(table, accessSvg(table)));
    }

    const importedByMap = new Map<string, { readonly module: string; readonly title: string; readonly names: readonly string[]; readonly kind: "contract" | "theory" }[]>();
    for (const m of allVdmModules) {
      const importerKind: "contract" | "theory" = theoryModules.has(m.name) && !owner.has(m.name) ? "theory" : "contract";
      for (const imp of m.imports) {
        const list = importedByMap.get(imp.module) ?? [];
        list.push({
          module: m.name,
          title: contractNames.get(m.name) ?? m.name,
          names: imp.items.flatMap((it) => it.name === null ? [] : [it.name]),
          kind: importerKind,
        });
        importedByMap.set(imp.module, list);
      }
    }

    for (const m of theoryModuleList) {
      const box = projectBox(m, obligations, "theory");
      const types = projectTypes(project, m.name, obligations, "theory");
      const glossary = glossaries.get(m.name)!;
      const imports = m.imports.map((imp) => ({
        module: imp.module,
        title: contractNames.get(imp.module) ?? imp.module,
        names: imp.items.flatMap((it) => it.name === null ? [] : [it.name]),
        kind: (theoryModules.has(imp.module) ? "theory" : "contract") as "contract" | "theory",
      }));
      const importedBy = importedByMap.get(m.name) ?? [];
      const modPOs = obligations.filter((o) => o.module === m.name);
      const example = examples.find((e) => e.name === m.name);
      diagrams.push(theorySummaryEntry(locale, m, box, glossary, theorySummaryHtml(locale, m, box, types, glossary, modPOs, {
        imports,
        importedBy,
        gherkin: workbench.contracts[m.name]?.gherkin ?? null,
        hasExamples: example !== undefined,
      })));
      if (example !== undefined) {
        const d = projectExamples(locale, example, "theory");
        diagrams.push(examplesEntry(locale, d, glossary, examplesHtml(locale, example, d, glossary)));
      }
      diagrams.push(promisesEntry(box, promisesSvg(box), `theory:${m.name}`));
      diagrams.push(typesEntry(types, await typesSvg(types), `theory:${m.name}`));
    }

    if (compositions.length > 0) {
      const boxes = new Set(contractModules.map((m) => m.name));
      const indexItems = compositions.map((c) => {
        const g = quintGlossaries.get(c.module.name)!;
        const summary = projectWiring(c.module, c.diagram, c.properties);
        return {
          module: c.module.name,
          title: g.title,
          concern: g.concern,
          contracts: summary.boxes.map((b) => ({ module: b, title: contractNames.get(b) ?? b })),
          steps: summary.steps,
          safetyCount: Math.max(summary.properties, c.properties.safety ? 1 : 0),
          targetCount: summary.targets,
          simulated: c.simulated,
          hasViolation: c.falsifiedSafety.length > 0,
        };
      });
      diagrams.push(wiringsEntry(locale, indexItems, wiringsIndexHtml(locale, indexItems)));
      for (const item of compositions) {
        const g = quintGlossaries.get(item.module.name)!;
        const localFields = new Map(fieldLabels);
        for (const decl of item.module.decls) {
          if (decl.kind === "var" && decl.varType !== null) {
            const cg = glossaries.get(decl.varType.module);
            if (cg) {
              for (const [f, info] of cg.fields) localFields.set(`${decl.name}.${f}`, info.title);
            }
          }
        }
        diagrams.push(wiringOverviewEntry(
          locale,
          item.module.name,
          g,
          item.diagram,
          item.properties,
          wiringOverviewHtml(locale, item.module, item.diagram, item.properties, item.participants, g, contractNames, contractOps, {
            simulated: item.simulated,
            falsifiedSafety: item.falsifiedSafety,
            reachedTargets: item.reachedTargets,
            gherkin: workbench.wirings[item.module.name]?.gherkin ?? null,
          }),
        ));
        const propFormula = new Map<string, string>();
        if (item.properties.safety) propFormula.set("safety", item.properties.safety.text);
        for (const c of item.properties.conjuncts) propFormula.set(c.name, c.text);
        for (const t of item.properties.targets) propFormula.set(t.name, t.text);
        const varQuotes = stateQuotes(item.module, quoteScope);
        for (const t of item.traces) {
          const formula = t.kind === "violation"
            ? (item.falsifiedSafety.map((n) => propFormula.get(n)).filter(Boolean).join("\n") || propFormula.get("safety") || null)
            : (propFormula.get(t.target) ?? null);
          diagrams.push(traceEntry(locale, t, g, traceHtml(locale, t, g, contractNames, contractOps, localFields, quoteScope, varQuotes, formula)));
        }
        diagrams.push(compositionEntry(item.diagram, await compositionSvg(item.diagram, { properties: `properties:${item.diagram.module}`, boxes })));
        diagrams.push(propertiesEntry(item.properties, propertiesSvg(item.properties)));
      }
    }
    return { kind: "discard", value: { kind: "ok", diagrams, diagnostics, skipReasons: layered.skipReasons, workbench, explainCoverage: explained.coverage } };
  });
}

async function simulate(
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
    runBehavior(file, module.name, callVar, work, SIMULATION, (path) => path, () => global, module.stage, virtual),
    coverWitnesses(file, module, work, { samples: SIMULATION.samples * 10, steps: SIMULATION.steps, seed: SIMULATION.seed, deadlineMs: SIMULATION.deadlineMs, callModules: null, nTraces: 5, virtual }),
  ]);
  const base = { locale, module: module.name, participants, composition, params, variants, callVar, seed: SIMULATION.seed, corpus: [...run.traces, ...cover.traces] };
  const traces: TraceDiagram[] = [];
  const falsifiedSafety: string[] = [];
  const violation = run.violation ?? cover.violation;
  if (violation !== null) {
    const conjuncts = properties.conjuncts;
    const held = conjuncts.length === 0 ? [] : await probeConjuncts(dirname(file), module, violation.states.at(-1)!, conjuncts.map((c) => c.name), virtual?.materialize);
    const falsified = conjuncts.filter((_, i) => held[i] === false);
    const shown = falsified.length > 0 ? falsified : properties.safety === null ? [] : [{ name: "safety", comment: properties.safety.comment }];
    for (const s of shown) falsifiedSafety.push(s.name);
    traces.push(projectTrace({ ...base, target: { kind: "violation", falsified: shown.map((c) => ({ name: c.name, comment: c.comment })) }, columns: columnsOf(shown.map((c) => c.name)), trace: violation }));
  }
  const reachedTargets = new Set<string>();
  for (const target of properties.targets) {
    const reached = cover.reached.get(target.name);
    if (reached !== undefined) {
      reachedTargets.add(target.name);
      traces.push(projectTrace({ ...base, target: { kind: "witness", name: target.name, comment: target.comment }, columns: columnsOf([target.name]), trace: reached.trace }));
    }
  }
  return { traces, falsifiedSafety, reachedTargets, diagnostics: [...run.diagnostics, ...cover.diagnostics] };
}

class Links {
  private readonly moduleOf: ReadonlyMap<string, string>;
  constructor(private readonly s: Structure, owner: ReadonlyMap<string, string>) {
    this.moduleOf = new Map([...owner].map(([module, fqn]) => [fqn, module]));
  }

  drill(fqn: string, here: string): Drill | null {
    const own = this.s.views.find((v) => v.type === "element" && v.viewOf === fqn && v.id !== here);
    if (own) return { kind: "view", diagram: own.id, node: null };
    const module = this.moduleOf.get(fqn);
    return module !== undefined ? { kind: "box", diagram: `contract:${module}`, node: null } : null;
  }

  drills(diagram: C4Diagram, here: string): Map<string, Drill> {
    return new Map(diagram.nodes.flatMap((n) => { const d = n.element === null ? null : this.drill(n.element, here); return d === null ? [] : [[n.id, d] as const]; }));
  }

  home(fqn: string): string {
    const parent = this.s.elements.get(fqn)?.parent ?? null;
    const showing = renderOrder(this.s.views).filter((v) => v.type === "element" && v.viewOf !== fqn && v.nodes.includes(fqn));
    const depth = (v: C4View): number => v.viewOf === null ? 0 : v.viewOf.split(".").length;
    const best = showing.find((v) => v.viewOf === parent) ?? showing.reduce<C4View | null>((a, v) => a === null || depth(v) > depth(a) ? v : a, null);
    return best === null ? "layers" : best.id;
  }
}

function parentView(s: Structure, view: C4View): string | null {
  if (view.id === "index" || view.type !== "element") return null;
  let p = view.viewOf === null ? null : s.elements.get(view.viewOf)?.parent ?? null;
  while (p !== null) {
    const of = s.views.find((v) => v.type === "element" && v.viewOf === p);
    if (of) return of.id;
    p = s.elements.get(p)?.parent ?? null;
  }
  return s.views.some((v) => v.id === "index") ? "index" : null;
}

function c4LevelOf(s: Structure, view: C4View): C4LevelTag {
  if (view.type === "deployment") return "deployment";
  if (view.id === "index" || view.viewOf === null) return "L1";
  const el = s.elements.get(view.viewOf);
  if (el?.kind === "system" || view.viewOf.split(".").length === 1) return "L2";
  return "L3";
}

function poSummaryStatusOf(obligations: readonly ProofObligation[], moduleName: string): PoSummaryStatus {
  const mine = obligations.filter((o) => o.module === moduleName);
  if (mine.some((o) => o.status === "FAILED" || o.status === "EXPLODED")) return "failed";
  if (mine.length > 0 && mine.every((o) => o.status === "PROVABLE")) return "provable";
  if (mine.some((o) => o.status === "PROVABLE" || o.status === "MAYBE")) return "sampled";
  return "defined";
}

function c4Entry(
  s: Structure,
  view: C4View,
  kind: "view" | "deployment",
  diagram: C4Diagram,
  svg: SvgPart,
  scene: SpatialScene,
  c4Level: C4LevelTag,
): SiteDiagram {
  return {
    id: view.id, file: `${view.id}.png`, kind, audience: "both", c4Level, viewOfFqn: view.viewOf, title: diagram.title, description: diagram.description, parent: parentView(s, view),
    content: { kind: "svg", svg },
    scene,
    nodes: diagram.nodes.map((n) => n.id),
    nodeLabels: Object.fromEntries(diagram.nodes.map((n) => [n.id, n.title])),
    edges: diagram.edges.map((e) => ({ source: e.source, target: e.target, label: e.label })),
  };
}

function layersEntry(
  locale: Locale,
  layers: LayersDiagram,
  svg: SvgPart,
  contractNames: ReadonlyMap<string, string>,
  scene: SpatialScene,
): SiteDiagram {
  return {
    id: "layers", file: "layers.png", kind: "layers", audience: "both", c4Level: "layers", viewOfFqn: null, title: SITE_TEXT[locale].layersTitle, description: SITE_TEXT[locale].layersDescription, parent: null,
    content: { kind: "svg", svg },
    scene,
    nodes: layers.modules.map((m) => m.module),
    nodeLabels: Object.fromEntries(layers.modules.map((m) => [m.module, contractNames.get(m.module) ?? m.module])),
    edges: layers.imports.map((i) => ({ source: i.from, target: i.to, label: i.names.join(", ") })),
  };
}

function typeIdsByName(types: TypesDiagram): Map<string, string> {
  const count = new Map<string, number>();
  for (const n of types.nodes) count.set(n.name, (count.get(n.name) ?? 0) + 1);
  return new Map(types.nodes.filter((n) => count.get(n.name) === 1).map((n) => [n.name, n.id]));
}

const boxNodes = (box: BoxDiagram): string[] => [...box.ports.map((p) => p.name), ...(box.state ? [`state:${box.state.name}`] : [])];

function contractSummaryEntry(locale: Locale, box: BoxDiagram, glossary: VdmGlossary, html: HtmlPart): SiteDiagram {
  return {
    id: `contract:${box.module}`, file: `contract-${box.module}.png`, kind: "contract", audience: "both",
    title: SITE_TEXT[locale].contractTitle(glossary.moduleTitle), description: box.element, parent: "layers",
    content: { kind: "html", html },
    nodes: boxNodes(box),
    edges: [],
  };
}

function examplesEntry(locale: Locale, e: ExamplesDiagram, glossary: VdmGlossary, html: HtmlPart): SiteDiagram {
  return {
    id: `examples:${e.module}`, file: `examples-${e.module}.png`, kind: "examples", audience: "both",
    title: SITE_TEXT[locale].examplesTitle(e.kind === "theory", glossary.moduleTitle), description: e.element, parent: `${e.kind}:${e.module}`,
    content: { kind: "html", html },
    nodes: [...e.ports.map((p) => `port:${p.name}`), ...(e.state !== null ? ["state"] : [])],
    edges: [],
  };
}

function boxEntry(links: Links, box: BoxDiagram, svg: SvgPart): SiteDiagram {
  return {
    id: `box:${box.module}`, file: `box-${box.module}.png`, kind: "box", audience: "review", title: `Contract box · ${box.module}`, description: box.element, parent: links.home(box.element),
    content: { kind: "svg", svg },
    nodes: boxNodes(box),
    edges: box.ports.flatMap((port) => [{ source: port.name, target: port.name, label: port.inputs.join(" * ") || "()" }, { source: port.name, target: port.name, label: port.output }]),
  };
}

function theorySummaryEntry(locale: Locale, module: VdmModule, box: BoxDiagram, glossary: VdmGlossary, html: HtmlPart): SiteDiagram {
  const typeNodes = module.definitions.flatMap((d) => (d.category === "type" ? [`type:${d.name}`] : []));
  return {
    id: `theory:${box.module}`, file: `theory-${box.module}.png`, kind: "theory", audience: "both",
    title: SITE_TEXT[locale].theoryTitle(glossary.moduleTitle), description: glossary.moduleSummary || SITE_TEXT[locale].theoryDescription, parent: "layers",
    content: { kind: "html", html },
    nodes: [...typeNodes, ...box.ports.map((p) => p.name)],
    edges: [],
  };
}

function promisesEntry(box: BoxDiagram, svg: SvgPart, parent: string = `box:${box.module}`): SiteDiagram {
  return { id: `promises:${box.module}`, file: `promises-${box.module}.png`, kind: "promises", audience: "review", title: `Promises · ${box.module}`, description: box.element, parent, content: { kind: "svg", svg }, nodes: boxNodes(box), edges: [] };
}

function typesEntry(types: TypesDiagram, svg: SvgPart, parent: string = `box:${types.module}`): SiteDiagram {
  return {
    id: `types:${types.module}`, file: `types-${types.module}.png`, kind: "types", audience: "review", title: `Contract types · ${types.module}`, description: types.element, parent,
    content: { kind: "svg", svg },
    nodes: types.nodes.map((n) => n.id),
    edges: types.edges.map((e) => ({ source: e.source, target: e.target, label: e.fields.length > 0 ? e.fields.join(", ") : null })),
  };
}

function accessEntry(table: AccessTable, svg: SvgPart): SiteDiagram {
  return {
    id: `access:${table.module}`, file: `access-${table.module}.png`, kind: "access", audience: "review", title: `Read / write · ${table.module}`, description: table.element, parent: `box:${table.module}`,
    content: { kind: "svg", svg },
    nodes: [...table.rows.map((r) => r.operation), ...table.fields.map((f) => `field:${f}`)],
    edges: [],
  };
}

function wiringsEntry(locale: Locale, items: readonly { readonly module: string }[], html: HtmlPart): SiteDiagram {
  return {
    id: "wirings", file: "wirings.png", kind: "wirings", audience: "both", title: SITE_TEXT[locale].wiringsTitle, description: SITE_TEXT[locale].wiringsDescription, parent: null,
    content: { kind: "html", html },
    nodes: items.map((w) => w.module),
    edges: [],
  };
}

function wiringOverviewEntry(locale: Locale, module: string, glossary: QuintGlossary, composition: CompositionDiagram, properties: PropertiesDiagram, html: HtmlPart): SiteDiagram {
  return {
    id: `wiring:${module}`, file: `wiring-${module}.png`, kind: "wiring", audience: "both",
    title: SITE_TEXT[locale].wiringTitle(glossary.title), description: glossary.concern.join(" "), parent: "wirings",
    content: { kind: "html", html },
    nodes: [
      ...composition.nodes.flatMap((n) => n.kind === "step" ? [`step:${n.id}`] : []),
      ...properties.conjuncts.map((c) => `property:${c.name}`),
      ...properties.targets.map((t) => `target:${t.name}`),
    ],
    edges: [],
  };
}

function traceEntry(locale: Locale, t: TraceDiagram, glossary: QuintGlossary, html: HtmlPart): SiteDiagram {
  const targetTitle = glossary.properties.get(t.target)?.title ?? t.target;
  return {
    id: `trace:${t.module}:${t.target}`, file: `trace-${t.module}-${t.target}.png`, kind: "trace", audience: "both",
    title: t.kind === "violation" ? SITE_TEXT[locale].violationTitle(glossary.title) : SITE_TEXT[locale].witnessTitle(targetTitle),
    description: t.headline,
    parent: `wiring:${t.module}`,
    content: { kind: "html", html },
    nodes: t.rows.flatMap((r) => r.kind === "initial" ? ["step:0"] : r.kind === "folded" ? [] : [`step:${r.step}`]),
    edges: [],
  };
}

function propertiesEntry(p: PropertiesDiagram, svg: SvgPart): SiteDiagram {
  return {
    id: `properties:${p.module}`, file: `properties-${p.module}.png`, kind: "properties", audience: "review", title: `Properties · ${p.module}`, description: "Safety and coverage targets", parent: `composition:${p.module}`,
    content: { kind: "svg", svg },
    nodes: [...(p.safety ? ["safety"] : []), ...p.conjuncts.map((c) => `property:${c.name}`), ...p.targets.map((t) => `target:${t.name}`)],
    edges: [],
  };
}

function compositionEntry(c: CompositionDiagram, svg: SvgPart): SiteDiagram {
  return {
    id: `composition:${c.module}`, file: `composition-${c.module}.png`, kind: "composition", audience: "review", title: `Composition · ${c.module}`, description: "Steps, wires and the contract calls each step makes", parent: "wirings",
    content: { kind: "svg", svg },
    nodes: c.nodes.flatMap((n) => {
      switch (n.kind) {
        case "step": return [`step:${n.id}`];
        case "wire": return [`wire:${n.id}`];
        case "contract": return [];
        default: return assertNever(n);
      }
    }),
    edges: c.edges.flatMap((e): SiteEdge[] => {
      switch (e.kind) {
        case "take": return [{ source: `wire:${e.wire}`, target: `step:${e.step}`, label: "take" }];
        case "put": return [{ source: `step:${e.step}`, target: `wire:${e.wire}`, label: "put" }];
        case "update": return [{ source: `step:${e.step}`, target: `wire:${e.wire}`, label: "update" }];
        case "call": case "read": return [];
        default: return assertNever(e);
      }
    }),
  };
}
