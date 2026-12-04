// 一份设计的全部图：C4 逻辑视图 → 部署视图 → 契约分层图 → 每个契约模块的盒子图、承诺图、类型图、读写表、例子图 → 接线索引 → 每张接线图的组合图、性质图与轨迹图。
// ssot render 把每张图截成 PNG；ssot serve 把同一份结果写成 Artideck 画板。
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { type C4View, type Structure, compileLikeC4 } from "./compile/likec4";
import { type QuintModule, compileBehavior } from "./compile/quint";
import { type ProofObligation, checkObligations, compileVdm, contractExamples } from "./compile/vdm";
import { type Diagnostic, assertNever, element, global } from "./diag";
import { generateContract } from "./gen/contract";
import { elementOfModule } from "./model";
import { importCycleRules, isRunnable } from "./rules/cross";
import { type AccessTable, projectAccess } from "./render/access";
import { type BoxDiagram, projectBox } from "./render/box";
import { type C4Diagram, projectC4View, projectDeploymentView } from "./render/c4";
import { type CompositionDiagram, projectComposition, propertyColumns } from "./render/composition";
import { type LayersDiagram, projectLayers } from "./render/layers";
import type { BoxDrills, Drill } from "./render/drill";
import { type SvgPart, accessSvg, boxSvg, c4Svg, compositionSvg, examplesSvg, layersSvg, promisesSvg, propertiesSvg, traceSvg, typesSvg, wiringsSvg } from "./render/svg";
import { type ExamplesDiagram, projectExamples } from "./render/examples";
import { type TraceDiagram, projectTrace } from "./render/trace";
import { SIMULATION, coverWitnesses, probeConjuncts, runBehavior } from "./behavior";
import { type Participant, projectParticipants } from "./participants";
import { type TypesDiagram, projectTypes } from "./render/types";
import { type PropertiesDiagram, type WiringSummary, projectProperties, projectWiring } from "./render/wiring";

export type DiagramKind = "view" | "deployment" | "layers" | "box" | "promises" | "types" | "access" | "examples" | "wirings" | "composition" | "properties" | "trace";

/** 图上一条箭头（SVG 里 data-edge 的值是它的下标）。 */
export interface SiteEdge {
  readonly source: string;
  readonly target: string;
  readonly label: string | null;
}

export interface SiteDiagram {
  readonly id: string;
  /** render 写出的文件名。 */
  readonly file: string;
  readonly kind: DiagramKind;
  readonly title: string;
  readonly description: string;
  /** 面包屑的上一级图；null：顶层。 */
  readonly parent: string | null;
  readonly svg: SvgPart;
  /** 图上的节点（SVG 里 data-node 的值）。 */
  readonly nodes: readonly string[];
  readonly edges: readonly SiteEdge[];
}

export type SiteBuild =
  | { readonly kind: "ok"; readonly diagrams: readonly SiteDiagram[]; readonly diagnostics: readonly Diagnostic[] }
  | { readonly kind: "failed"; readonly diagnostics: readonly Diagnostic[] };

export function renderOrder(views: readonly C4View[]): C4View[] {
  const rank = (v: C4View): number => v.id === "index" ? 0 : v.type === "deployment" ? 2 : 1;
  return [...views].sort((a, b) => rank(a) - rank(b)
    || (a.viewOf?.split(".").length ?? 0) - (b.viewOf?.split(".").length ?? 0)
    || (a.viewOf ?? a.id).localeCompare(b.viewOf ?? b.id)
    || a.id.localeCompare(b.id));
}

const files = (dir: string, extension: string): string[] => existsSync(dir) ? readdirSync(dir).filter((file) => file.endsWith(extension)).sort().map((file) => join(dir, file)) : [];

/** structure：设计里的 structure/ 目录；contract/ 与 behavior/ 是它的兄弟目录。 */
export async function buildSite(structure: string): Promise<SiteBuild> {
  const compiled = await compileLikeC4(structure);
  if (compiled.kind === "failed") return compiled;
  const s = compiled.structure, root = dirname(resolve(structure));
  const owner = elementOfModule(s);
  const subjectOf = (module: string) => owner.has(module) ? element(owner.get(module)!) : global;
  const vdmFiles = files(join(root, "contract"), ".vdmsl");
  const vdm = await compileVdm(vdmFiles, () => global, null);
  if (vdm.kind === "failed") return { kind: "failed", diagnostics: [...compiled.diagnostics, ...vdm.diagnostics] };
  const cycles = importCycleRules(vdm.project, subjectOf);
  if (cycles.length > 0) return { kind: "failed", diagnostics: [...compiled.diagnostics, ...vdm.diagnostics, ...cycles] };
  const contract = generateContract(vdm.project, new Set(owner.keys()), subjectOf);
  const front = [...compiled.diagnostics, ...vdm.diagnostics, ...contract.diagnostics];
  if (contract.diagnostics.some((d) => d.severity === "error")) return { kind: "failed", diagnostics: front };
  const stage = mkdtempSync("/tmp/ssot-site-");
  try {
    const behavior = join(stage, "behavior"), work = join(stage, "work");
    for (const dir of [behavior, work, join(stage, ".gen")]) mkdirSync(dir);
    writeFileSync(join(stage, ".gen", "contract.qnt"), contract.text);
    const behaviorFiles = files(join(root, "behavior"), ".qnt");
    for (const file of behaviorFiles) copyFileSync(file, join(behavior, basename(file)));
    const generated = new Set(["contract", ...owner.keys(), ...contract.callModules]);
    // 证明义务与契约例子各在自己的进程里跑，与行为编译并行。
    const [modules, checked, examples] = await Promise.all([
      Promise.all(behaviorFiles.map((file) => compileBehavior(join(behavior, basename(file)), basename(file, ".qnt"), generated, work, (path) => path.replace(stage, root), { origins: contract.origins, subjectOf }))),
      checkObligations(vdmFiles, null),
      contractExamples(vdmFiles),
    ]);
    if (checked.kind === "failed") return { kind: "failed", diagnostics: [...front, ...modules.flatMap((m) => m.diagnostics), checked.diagnostic] };
    const obligations: readonly ProofObligation[] = checked.obligations;
    const diagnostics = [...front, ...modules.flatMap((m) => m.diagnostics)];
    if (modules.some((m) => m.kind === "failed")) return { kind: "failed", diagnostics };
    const compositions: { readonly module: QuintModule; readonly diagram: CompositionDiagram; readonly properties: PropertiesDiagram; readonly traces: readonly TraceDiagram[] }[] = [];
    const params = new Map(vdm.project.modules.flatMap((m) => m.definitions.flatMap((d) => d.category === "operation" || d.category === "function" ? [[`${m.name}.${d.name}`, d.params.flatMap((p) => p.name === null ? [] : [p.name])] as const] : [])));
    const simulated = await Promise.all(modules.map(async (m) => {
      if (m.kind !== "ok" || !isRunnable(m.module)) return null;
      const ir: unknown = await Bun.file(m.module.typecheckOut).json();
      const diagram = projectComposition(ir, m.module, vdm.project), properties = projectProperties(m.module);
      const participants = projectParticipants(m.module, diagram);
      if (participants.kind === "invalid") return { module: m.module, diagram, properties, traces: [], diagnostics: participants.diagnostics };
      const traces = await simulate(join(behavior, `${m.module.name}.qnt`), work, m.module, ir, diagram, properties, participants.participants, params);
      return { module: m.module, diagram, properties, ...traces };
    }));
    for (const s of simulated) {
      if (s === null) continue;
      diagnostics.push(...s.diagnostics);
      compositions.push(s);
    }
    compositions.sort((a, b) => a.module.name.localeCompare(b.module.name));
    const contractModules = vdm.project.modules.filter((m) => owner.has(m.name)).sort((a, b) => a.name.localeCompare(b.name));
    const tables = new Map(contractModules.flatMap((m) => { const t = projectAccess(m); return t === null ? [] : [[m.name, t] as const]; }));
    const links = new Links(s, owner);
    const diagrams: SiteDiagram[] = [];
    for (const view of renderOrder(s.views)) {
      switch (view.type) {
        case "element": {
          const diagram = projectC4View(s, view);
          diagrams.push(c4Entry(s, view, "view", diagram, await c4Svg(diagram, links.drills(diagram, view.id))));
          break;
        }
        case "deployment": {
          const diagram = projectDeploymentView(s, view);
          diagrams.push(c4Entry(s, view, "deployment", diagram, await c4Svg(diagram, links.drills(diagram, view.id))));
          break;
        }
        case "dynamic":
          throw new Error(`动态视图 ${view.id} 不应通过检查`);
        default:
          assertNever(view.type);
      }
    }
    if (contractModules.length > 0) {
      const layers = projectLayers(s, vdm.project, owner);
      const toBox = new Map(layers.modules.map((l) => [l.module, { kind: "box", diagram: `box:${l.module}`, node: null } as const]));
      diagrams.push(layersEntry(layers, await layersSvg(layers, toBox)));
    }
    // 每个契约模块：盒子图，和它下面一层的承诺图、类型图、读写表（有状态时）、例子图。
    for (const m of contractModules) {
      const box = projectBox(m, obligations), types = projectTypes(vdm.project, m.name, obligations), table = tables.get(m.name);
      const drills: BoxDrills = { promises: `promises:${m.name}`, access: table !== undefined ? `access:${m.name}` : null, types: `types:${m.name}`, typeIds: typeIdsByName(types) };
      diagrams.push(boxEntry(links, box, await boxSvg(box, drills)));
      diagrams.push(promisesEntry(box, promisesSvg(box)));
      diagrams.push(typesEntry(types, await typesSvg(types)));
      if (table !== undefined) diagrams.push(accessEntry(table, accessSvg(table)));
      const example = examples.find((e) => e.name === m.name);
      if (example !== undefined) { const d = projectExamples(example); diagrams.push(examplesEntry(d, examplesSvg(d))); }
    }
    // 接线这一面：接线索引是入口，每张接线图的组合图在它下面，性质图在组合图下面。
    if (compositions.length > 0) {
      const boxes = new Set(contractModules.map((m) => m.name));
      const wirings = compositions.map((c) => projectWiring(c.module, c.diagram, c.properties));
      diagrams.push(wiringsEntry(wirings, wiringsSvg(wirings, boxes)));
      for (const { diagram, properties, traces } of compositions) {
        diagrams.push(compositionEntry(diagram, await compositionSvg(diagram, { properties: `properties:${diagram.module}`, boxes })));
        diagrams.push(propertiesEntry(properties, propertiesSvg(properties)));
        for (const t of traces) diagrams.push(traceEntry(t, traceSvg(t)));
      }
    }
    return { kind: "ok", diagrams, diagnostics };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

async function simulate(
  file: string,
  work: string,
  module: QuintModule,
  ir: unknown,
  composition: CompositionDiagram,
  properties: PropertiesDiagram,
  participants: readonly Participant[],
  params: ReadonlyMap<string, readonly string[]>,
): Promise<{ readonly traces: readonly TraceDiagram[]; readonly diagnostics: readonly Diagnostic[] }> {
  const callVar = module.decls.find((d) => d.isCallVar)?.name ?? null;
  const runVars = new Set(participants.flatMap((p) => p.run === null ? [] : [p.run]));
  const columnsOf = (names: readonly string[]): string[] => propertyColumns(ir, module.name, names).filter((c) => !runVars.has(c) && c !== callVar && !c.startsWith(`${callVar}.`));
  const [run, cover] = await Promise.all([
    runBehavior(file, module.name, callVar, work, SIMULATION, (path) => path, () => global),
    coverWitnesses(file, module, work, { samples: SIMULATION.samples * 10, steps: SIMULATION.steps, seed: SIMULATION.seed, deadlineMs: SIMULATION.deadlineMs, callModules: null }),
  ]);
  const base = { module: module.name, participants, composition, params, callVar, seed: SIMULATION.seed, corpus: [...run.traces, ...cover.traces] };
  const traces: TraceDiagram[] = [];
  if (run.violation !== null) {
    const conjuncts = properties.conjuncts;
    const held = conjuncts.length === 0 ? [] : await probeConjuncts(dirname(file), module, run.violation.states.at(-1)!, conjuncts.map((c) => c.name));
    const falsified = conjuncts.filter((_, i) => held[i] === false);
    const shown = falsified.length > 0 ? falsified : properties.safety === null ? [] : [{ name: "safety", comment: properties.safety.comment }];
    traces.push(projectTrace({ ...base, target: { kind: "violation", falsified: shown.map((c) => ({ name: c.name, comment: c.comment })) }, columns: columnsOf(shown.map((c) => c.name)), trace: run.violation }));
  }
  for (const target of properties.targets) {
    const reached = cover.reached.get(target.name);
    if (reached !== undefined) traces.push(projectTrace({ ...base, target: { kind: "witness", name: target.name, comment: target.comment }, columns: columnsOf([target.name]), trace: reached.trace }));
  }
  return { traces, diagnostics: [...run.diagnostics, ...cover.diagnostics] };
}

/** 从一个模型元素下钻去的图：它的下钻视图，没有时是它的契约盒子；以及契约盒子图的上一级。 */
class Links {
  private readonly moduleOf: ReadonlyMap<string, string>;
  constructor(private readonly s: Structure, owner: ReadonlyMap<string, string>) {
    this.moduleOf = new Map([...owner].map(([module, fqn]) => [fqn, module]));
  }

  /** 元素的下一层：它自己的视图，没有时是它的契约盒子；都没有时为 null。 */
  drill(fqn: string, here: string): Drill | null {
    const own = this.s.views.find((v) => v.type === "element" && v.viewOf === fqn && v.id !== here);
    if (own) return { kind: "view", diagram: own.id, node: null };
    const module = this.moduleOf.get(fqn);
    return module !== undefined ? { kind: "box", diagram: `box:${module}`, node: null } : null;
  }

  /** 一张 C4 图上每个节点的下钻标注（节点 id → 去处）。 */
  drills(diagram: C4Diagram, here: string): Map<string, Drill> {
    return new Map(diagram.nodes.flatMap((n) => { const d = n.element === null ? null : this.drill(n.element, here); return d === null ? [] : [[n.id, d] as const]; }));
  }

  /**
   * 契约盒子图的上一级：画出这个元素、以它的父元素为对象的视图；没有时是画出它的最深一层视图；都没有时是契约分层图。
   */
  home(fqn: string): string {
    const parent = this.s.elements.get(fqn)?.parent ?? null;
    const showing = renderOrder(this.s.views).filter((v) => v.type === "element" && v.viewOf !== fqn && v.nodes.includes(fqn));
    const depth = (v: C4View): number => v.viewOf === null ? 0 : v.viewOf.split(".").length;
    const best = showing.find((v) => v.viewOf === parent) ?? showing.reduce<C4View | null>((a, v) => a === null || depth(v) > depth(a) ? v : a, null);
    return best === null ? "layers" : best.id;
  }
}

/** 下钻视图的上一级：视图对象最近的、自己也有视图的祖先；都没有时是 index。 */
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

function c4Entry(s: Structure, view: C4View, kind: "view" | "deployment", diagram: C4Diagram, svg: SvgPart): SiteDiagram {
  return {
    id: view.id, file: `${view.id}.png`, kind, title: diagram.title, description: diagram.description, parent: parentView(s, view), svg,
    nodes: diagram.nodes.map((n) => n.id),
    edges: diagram.edges.map((e) => ({ source: e.source, target: e.target, label: e.label })),
  };
}

function layersEntry(layers: LayersDiagram, svg: SvgPart): SiteDiagram {
  return {
    id: "layers", file: "layers.png", kind: "layers", title: "Contract layers", description: "Who imports whose definitions", parent: null, svg,
    nodes: layers.modules.map((m) => m.module),
    edges: layers.imports.map((i) => ({ source: i.from, target: i.to, label: i.names.join(", ") })),
  };
}

/** 类型名 → 类型图节点 id；同名的类型（不同模块）不收，线上的名字分不清指哪一个。 */
function typeIdsByName(types: TypesDiagram): Map<string, string> {
  const count = new Map<string, number>();
  for (const n of types.nodes) count.set(n.name, (count.get(n.name) ?? 0) + 1);
  return new Map(types.nodes.filter((n) => count.get(n.name) === 1).map((n) => [n.name, n.id]));
}

const boxNodes = (box: BoxDiagram): string[] => [...box.ports.map((p) => p.name), ...(box.state ? [`state:${box.state.name}`] : [])];

function boxEntry(links: Links, box: BoxDiagram, svg: SvgPart): SiteDiagram {
  return {
    id: `box:${box.module}`, file: `box-${box.module}.png`, kind: "box", title: `Contract box · ${box.module}`, description: box.element, parent: links.home(box.element), svg,
    nodes: boxNodes(box),
    edges: box.ports.flatMap((port) => [{ source: port.name, target: port.name, label: port.inputs.join(" * ") || "()" }, { source: port.name, target: port.name, label: port.output }]),
  };
}

function promisesEntry(box: BoxDiagram, svg: SvgPart): SiteDiagram {
  return { id: `promises:${box.module}`, file: `promises-${box.module}.png`, kind: "promises", title: `Promises · ${box.module}`, description: box.element, parent: `box:${box.module}`, svg, nodes: boxNodes(box), edges: [] };
}

function typesEntry(types: TypesDiagram, svg: SvgPart): SiteDiagram {
  return {
    id: `types:${types.module}`, file: `types-${types.module}.png`, kind: "types", title: `Contract types · ${types.module}`, description: types.element, parent: `box:${types.module}`, svg,
    nodes: types.nodes.map((n) => n.id),
    edges: types.edges.map((e) => ({ source: e.source, target: e.target, label: e.fields.length > 0 ? e.fields.join(", ") : null })),
  };
}

function accessEntry(table: AccessTable, svg: SvgPart): SiteDiagram {
  return {
    id: `access:${table.module}`, file: `access-${table.module}.png`, kind: "access", title: `Read / write · ${table.module}`, description: table.element, parent: `box:${table.module}`, svg,
    nodes: [...table.rows.map((r) => r.operation), ...table.fields.map((f) => `field:${f}`)], edges: [],
  };
}

function wiringsEntry(wirings: readonly WiringSummary[], svg: SvgPart): SiteDiagram {
  return { id: "wirings", file: "wirings.png", kind: "wirings", title: "Wirings", description: "Each wiring diagram is drawn around one concern", parent: null, svg, nodes: wirings.map((w) => w.module), edges: [] };
}

function examplesEntry(e: ExamplesDiagram, svg: SvgPart): SiteDiagram {
  return {
    id: `examples:${e.module}`, file: `examples-${e.module}.png`, kind: "examples", title: `契约例子 · ${e.module}`, description: e.element, parent: `box:${e.module}`, svg,
    nodes: [...e.ports.map((p) => `port:${p.name}`), ...(e.state !== null ? ["state"] : [])], edges: [],
  };
}

function propertiesEntry(p: PropertiesDiagram, svg: SvgPart): SiteDiagram {
  return {
    id: `properties:${p.module}`, file: `properties-${p.module}.png`, kind: "properties", title: `Properties · ${p.module}`, description: "Safety and coverage targets", parent: `composition:${p.module}`, svg,
    nodes: [...(p.safety ? ["safety"] : []), ...p.conjuncts.map((c) => `property:${c.name}`), ...p.targets.map((t) => `target:${t.name}`)], edges: [],
  };
}

function traceEntry(t: TraceDiagram, svg: SvgPart): SiteDiagram {
  return {
    id: `trace:${t.module}:${t.target}`, file: `trace-${t.module}-${t.target}.png`, kind: "trace",
    title: t.kind === "violation" ? `违例轨迹 · ${t.module}` : `覆盖目标轨迹 · ${t.module} · ${t.target}`, description: t.headline, parent: `composition:${t.module}`, svg,
    nodes: t.rows.flatMap((r) => r.kind === "initial" ? ["step:0"] : r.kind === "folded" ? [] : [`step:${r.step}`]), edges: [],
  };
}

function compositionEntry(c: CompositionDiagram, svg: SvgPart): SiteDiagram {
  return {
    id: `composition:${c.module}`, file: `composition-${c.module}.png`, kind: "composition", title: `Composition · ${c.module}`, description: "Steps, wires and the contract calls each step makes", parent: "wirings", svg,
    nodes: c.nodes.flatMap((n) => {
      switch (n.kind) {
        case "step": return [`step:${n.id}`];
        case "wire": return [`wire:${n.id}`];
        case "contract": return [];
        default: return assertNever(n);
      }
    }),
    // 与 compositionSvg 的 data-edge 下标一致：契约调用与读取不画成箭头。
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
