import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scratchDir } from "../git-scratch";
import { compileBehavior } from "../../cli/src/compile/quint";
import { type VdmDefinition, type VdmModule, type VdmType, compileVdm } from "../../cli/src/compile/vdm";
import { projectAccess } from "../../cli/src/render/access";
import { projectTypes } from "../../cli/src/render/types";
import { format, global } from "../../cli/src/diag";
import { generateContract } from "../../cli/src/gen/contract";
import { bareExpression, projectBox, vdmTypeName, vdmValueText } from "../../cli/src/render/box";
import { projectComposition } from "../../cli/src/render/composition";
import { projectProperties, projectWiring } from "../../cli/src/render/wiring";
import { compileLikeC4 } from "../../cli/src/compile/likec4";
import { elementOfModule } from "../../cli/src/model";
import { projectC4View, projectDeploymentView } from "../../cli/src/render/c4";
import { type LayersDiagram, TIER_ORDER, projectLayers } from "../../cli/src/render/layers";
import { LABEL_CLEAR, type Point, type Rect } from "../../cli/src/render/route";
import { projectC4Scene, projectLayersScene } from "../../cli/src/render/scene";
import type { Drill } from "../../cli/src/render/drill";
import { nodeIcon } from "../../cli/src/render/icon";
import type { C4Diagram, C4DiagramNode } from "../../cli/src/render/c4";
import { type ExampleValue, type ObligationAnswer, type ProofObligation, contractExamples } from "../../cli/src/explore/vdm";
import { projectExamples } from "../../cli/src/render/examples";
import { type TraceContext, itfText, projectTrace, traceFlow } from "../../cli/src/render/trace";
import { extractVdmGlossary, resolveVdmGlossaries } from "../../cli/src/render/labels";
import { extractStateBinderAliases, plainExampleFact, plainVdmClauses, plainVdmType } from "../../cli/src/render/plain";
import { buildSite } from "../../cli/src/site";
import { projectViewer } from "../../cli/src/viewer";
import { sceneDrawing, serializeSceneSvg } from "../../cli/src/viewer/static-scene";
import type { WorkbenchTrace } from "../../cli/src/viewer/types";
import type { ItfState, ItfValue } from "../../cli/src/itf";
import { NOT_EXPLORED, admitted } from "../admission";
import { type Verdict, guarded } from "../verdict";

import { runSsot } from "../cli-exec";

async function verifyExamples(fixture: string): Promise<void> {
  const [module] = await contractExamples((await admitted([join(fixture, "contract", "shop.holds.vdmsl")])).ready);
  assert.ok(module !== undefined && module.skipped === null, `例子枚举失败：${module?.skipped}`);
  const d = projectExamples("zh", module);
  const port = (name: string) => {
    const p = d.ports.find((x) => x.name === name);
    assert.ok(p !== undefined && p.kind === "port", `缺少端口 ${name}`);
    return p;
  };
  const reserve = port("reserve");
  const results = reserve.cases.map((c) => c.results.map((r) => [r.result, r.cells[1]!.text]));
  assert.deepEqual(reserve.cases.map((c) => c.when.split("，")[0]), ["it ∉ released", "it ∈ released"]);
  assert.deepEqual(results, [[["<Rejected>", "∅（不变）"], ["h1", "∅ → {h1 → i1}"]], [["<Rejected>", "∅（不变）"]]], "未释放时接纳与拒绝都应列出，已释放时只有拒绝");
  assert.match(reserve.cases[0]!.note ?? "", /不规定具体选哪个/);
  assert.deepEqual(reserve.refusals, [{ clause: "h not in set dom held", example: "reserve(i1, h1)，held = {h1 → i1}", note: null }]);
  assert.equal(reserve.wrongs[0]!.note, "第 2 条也排除它", "被第二条蕴含的条款应指出第二条也排除同一做法");
  assert.equal(reserve.wrongs[1]!.example, "reserve(i1, h1)，released = ∅，held = ∅：返回 h1 而不是 <Rejected>；或者 held 少了 h1 → i1");
  assert.ok(port("release").cases.some((c) => c.results.some((r) => r.cells[0]!.text === "{i1}（不变）")), "幂等的再次释放应作为单独一类情况出现");
  const mint = port("mint");
  assert.equal(mint.cases[0]!.results[0]!.result, "h1（新生成的值）");
  assert.equal(mint.wrongs[0]!.clause, "h not in set dom held~");
  assert.deepEqual(d.state?.inv, [{ clause: "rng held inter released = {}", example: "released = {i1}，held = {h1 → i1}", note: null }]);
}

function verifyTrace(): void {
  const str = (v: string): ItfValue => ({ t: "str", v });
  const set = (...xs: string[]): ItfValue => ({ t: "set", items: xs.map(str) });
  const state = (action: string | null, box: ItfValue, got: ItfValue, epoch: number): ItfState =>
    ({ action, vars: new Map([["box", box], ["got", got], ["epoch", { t: "int", v: BigInt(epoch) }]]) });
  const states = [
    state(null, set(), set(), 0),
    state("send", set("m1"), set(), 0),
    state("idle", set("m1"), set(), 0),
    state("crash", set("m1"), set(), 1),
    state("peek", set("m1"), set("x"), 1),
    state("idle", set("m1"), set("x"), 1),
    state("accept", set(), set("x", "m1"), 1),
  ];
  const context: TraceContext = {
    locale: "zh",
    module: "toy",
    participants: [
      { id: "sender", name: "发送方", anchor: { kind: "unstated" }, actions: ["send", "idle"], run: "epoch" },
      { id: "receiver", name: "接收方", anchor: { kind: "unstated" }, actions: ["peek", "accept"], run: null },
      { id: "env", name: "崩溃环境", anchor: { kind: "environment" }, actions: ["crash"], run: null },
    ],
    composition: { module: "toy", dispatch: { kind: "dispatch" }, contractTypedVars: [], nodes: [], edges: [
      { kind: "put", step: "send", wire: "box" }, { kind: "take", wire: "box", step: "accept" },
      { kind: "update", wire: "got", step: "accept" }, { kind: "update", wire: "got", step: "peek" }, { kind: "update", wire: "epoch", step: "crash" },
    ] },
    params: new Map(), variants: new Map(), callVar: null, seed: "1",
  };
  const d = projectTrace({
    ...context,
    flow: traceFlow(context, []),
    target: { kind: "witness", name: "witnessLate", comment: [] },
    columns: ["got"],
    trace: { file: "t.itf.json", status: null, states },
  });
  assert.deepEqual(d.rows.map((r) => r.kind === "folded" ? `folded:${r.steps.join(",")}` : r.kind === "initial" ? "initial" : `${r.kind}:${r.step}`),
    ["initial", "step:1", "folded:2", "restart:3", "step:4", "folded:5", "step:6"], "只折叠不改变 got 的步骤；peek 改变 got，不能折叠");
  assert.deepEqual(d.lanes.map((l) => l.id), ["sender", "receiver"]);
  assert.deepEqual(d.messages, [{ from: { lane: "sender", step: 1 }, to: { lane: "receiver", step: 6 }, label: "box m1", stale: "发出该消息的第 0 次运行已退出（当前为第 1 次运行）" }]);
}

const C4_FIXTURE = `specification {
  element actor { notation 'Person' style { shape person } }
  element system { notation 'Software System' }
  element container { notation 'Container' }
  element store { notation 'Container: Data Store' style { shape storage } }
  element component { notation 'Component' }
  tag contract
  tag business
  tag external
  tag untrusted
  deploymentNode host
}
model {
  user = actor 'User'
  pay = system 'Pay' { #external }
  shop = system 'Shop' {
    web = container 'Web' { metadata { group 'Edge' } }
    api = container 'API' {
      #business #contract
      technology 'HTTP'
      metadata { group 'Edge' }
    }
    ledger = store 'Ledger' { #contract }
    web -> api 'forwards'
    api -> ledger 'writes'
    api -> pay 'charges'
  }
  user -> shop.web 'browses'
}
deployment {
  host core 'Core' {
    instanceOf shop.api
    instanceOf shop.ledger
    host edge 'Edge' {
      instanceOf shop.web
    }
  }
  host partner 'Partner' {
    #untrusted
    description 'outside the trust boundary'
    instanceOf pay
  }
}
views {
  view index { include * }
  view shopView of shop { include * }
  deployment view deployed {
    include core.**
    include partner.**
  }
}
`;

async function verifyC4AndLayerProjections(stage: string, fixture: string): Promise<void> {
  mkdirSync(join(stage, "c4", "structure"), { recursive: true });
  writeFileSync(join(stage, "c4", "structure", "model.c4"), C4_FIXTURE);
  const c4 = await compileLikeC4(join(stage, "c4", "structure"));
  assert.equal(c4.kind, "ok", c4.diagnostics.map(format).join("\n"));
  const view = (id: string) => c4.structure.views.find((v) => v.id === id)!;
  const summary = (id: string) => {
    const d = projectC4View(c4.structure, view(id));
    return {
      nodes: Object.fromEntries(d.nodes.map((n) => [n.id, { kind: n.kind, parent: n.parent, group: n.group, boundary: n.boundary }])),
      groups: d.groups,
      edges: d.edges.map((e) => `${e.source} -> ${e.target} ${e.label}`).sort(),
    };
  };
  assert.deepEqual(summary("shopView"), {
    nodes: {
      user: { kind: "person", parent: null, group: null, boundary: false },
      pay: { kind: "external", parent: null, group: null, boundary: false },
      shop: { kind: "system", parent: null, group: null, boundary: true },
      "shop.web": { kind: "container", parent: "shop", group: "group:shop:Edge", boundary: false },
      "shop.api": { kind: "container", parent: "shop", group: "group:shop:Edge", boundary: false },
      "shop.ledger": { kind: "store", parent: "shop", group: null, boundary: false },
    },
    groups: [{ id: "group:shop:Edge", name: "Edge", parent: "shop" }],
    edges: ["shop.api -> pay charges", "shop.api -> shop.ledger writes", "shop.web -> shop.api forwards", "user -> shop.web browses"],
  });
  const index = summary("index");
  assert.deepEqual(Object.keys(index.nodes).sort(), ["pay", "shop", "user"]);
  assert.equal(index.nodes["shop"]!.boundary, false);
  assert.deepEqual(index.groups, []);
  const deployed = projectDeploymentView(c4.structure, view("deployed"));
  assert.deepEqual(Object.fromEntries(deployed.nodes.map((n) => [n.id, { element: n.element, kind: n.kind, technology: n.technology, tags: n.tags, parent: n.parent, boundary: n.boundary }])), {
    core: { element: null, kind: "deploymentNode", technology: "host", tags: [], parent: null, boundary: true },
    "core.api": { element: "shop.api", kind: "container", technology: "HTTP", tags: [], parent: "core", boundary: false },
    "core.ledger": { element: "shop.ledger", kind: "store", technology: null, tags: [], parent: "core", boundary: false },
    "core.edge": { element: null, kind: "deploymentNode", technology: "host", tags: [], parent: "core", boundary: true },
    "core.edge.web": { element: "shop.web", kind: "container", technology: null, tags: [], parent: "core.edge", boundary: false },
    partner: { element: null, kind: "deploymentNode", technology: "host", tags: ["untrusted"], parent: null, boundary: true },
    "partner.pay": { element: "pay", kind: "external", technology: null, tags: [], parent: "partner", boundary: false },
  });
  assert.deepEqual(deployed.edges.map((e) => `${e.source} -> ${e.target} ${e.label}`).sort(), ["core.api -> core.ledger writes", "core.api -> partner.pay charges", "core.edge.web -> core.api forwards"]);
  const deployedDrills = new Map<string, Drill>([["core.api", { kind: "box", diagram: "contract:shop_api", node: null }]]);
  const deployedScene = await projectC4Scene("en", deployed, c4.structure, deployedDrills, {}, [], {
    level: "deployment",
    contractFqns: new Map([["shop.api", { module: "shop_api", poStatus: "defined" }]]),
    wiringCountByFqn: new Map(),
    diagSeverityByFqn: new Map(),
    verificationByFqn: new Map([
      ["shop.api", {
        status: "none",
        hasOwnContract: true,
        contractModule: "shop_api",
        poTotal: 0,
        poProvable: 0,
        poMaybe: 0,
        poFailed: 0,
        wiringModules: [],
        wiringPassCount: 0,
        wiringViolationCount: 0,
        wiringPendingCount: 0,
        diagnosticErrorCount: 0,
        diagnosticWarningCount: 0,
      }],
    ]),
  });
  const drawnDeployed = sceneDrawing({
    id: deployed.view,
    kind: "deployment",
    c4Level: "deployment",
    title: deployed.title,
    description: deployed.description,
    scene: deployedScene,
  }, "en");
  assert.equal(deployedScene.nodes.find((n) => n.id === "core.api")?.primaryOpenId, "contract:shop_api");
  assert.deepEqual(deployedScene.nodes.filter((_, k) => drawnDeployed.cards[k]!.status?.tone === "contract").map((n) => n.id), ["core.api"]);
  const drawn = (id: string): Rect => {
    const found = deployedScene.nodes.find((n) => n.id === id) ?? deployedScene.frames.find((f) => f.id === id);
    assert.ok(found, `图上没有画出 ${id}`);
    return { x: found.x, y: found.y, width: found.width, height: found.height };
  };
  const within = (inner: string, outer: string): void => {
    const a = drawn(inner), b = drawn(outer);
    assert.ok(a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height, `${inner} ${JSON.stringify(a)} 不在 ${outer} ${JSON.stringify(b)} 里`);
  };
  within("core.api", "core");
  within("core.edge", "core");
  within("core.edge.web", "core.edge");
  within("partner.pay", "partner");
  const [core, partner] = [drawn("core"), drawn("partner")];
  assert.ok(core.x + core.width <= partner.x || partner.x + partner.width <= core.x || core.y + core.height <= partner.y || partner.y + partner.height <= core.y, "core 与 partner 两个框重叠");

  const contracts = await compileVdm(["shop.api.vdmsl", "shop.ledger.vdmsl"].map((f) => join(fixture, "..", "base", "contract", f)), () => global);
  assert.equal(contracts.kind, "ok", contracts.diagnostics.map(format).join("\n"));
  assert.deepEqual(projectLayers(c4.structure, contracts.project, elementOfModule(c4.structure)), {
    modules: [
      { module: "shop_api", element: "shop.api", title: "API", tier: "business" },
      { module: "shop_ledger", element: "shop.ledger", title: "Ledger", tier: "store" },
    ],
    imports: [{ from: "shop_api", to: "shop_ledger", names: ["OrderId"] }],
  });
}

export async function verifyLayersTierBands(): Promise<number> {
  const cases: readonly LayersDiagram[] = [
    {
      modules: [
        { module: "inventory", element: "checkout.inventory", title: "Inventory", tier: "architecture" },
        { module: "ledger", element: "checkout.ledger", title: "Ledger", tier: "store" },
        { module: "pricing", element: null, title: "pricing", tier: "theory" },
      ],
      imports: [{ from: "inventory", to: "ledger", names: ["ItemId"] }],
    },
    {
      modules: [
        { module: "web", element: "shop.web", title: "Web", tier: "business" },
        { module: "a1", element: "shop.a1", title: "A1", tier: "architecture" },
        { module: "a2", element: "shop.a2", title: "A2", tier: "architecture" },
        { module: "s1", element: "shop.s1", title: "S1", tier: "store" },
        { module: "t1", element: null, title: "t1", tier: "theory" },
        { module: "t2", element: null, title: "t2", tier: "theory" },
      ],
      imports: [{ from: "a1", to: "a2", names: ["X"] }, { from: "a2", to: "t1", names: ["Y"] }],
    },
  ];
  let checks = 0;
  const verifyBands = (where: string, diagram: LayersDiagram, bands: ReadonlyMap<string, { top: number; bottom: number }>, node: (module: string) => { top: number; bottom: number }): void => {
    const tiers = TIER_ORDER.filter((tier) => diagram.modules.some((m) => m.tier === tier));
    assert.deepEqual([...bands.keys()].sort(), [...tiers].sort(), `${where}：每个有模块的层恰有一条带子`);
    for (const m of diagram.modules) {
      const r = node(m.module), band = bands.get(m.tier)!;
      assert.ok(band.top <= r.top && r.bottom <= band.bottom, `${where}：${m.module}（${m.tier}）y ${r.top}-${r.bottom} 不在自己那一层的带子 ${band.top}-${band.bottom} 里`);
      checks++;
    }
    for (const [upper, lower] of tiers.slice(1).map((tier, i) => [tiers[i]!, tier] as const)) {
      const a = bands.get(upper)!, b = bands.get(lower)!;
      assert.ok(a.bottom <= b.top, `${where}：${upper} 层 ${a.top}-${a.bottom} 应整个在 ${lower} 层 ${b.top}-${b.bottom} 之上`);
      checks++;
    }
  };
  for (const diagram of cases) {
    const drills = new Map<string, Drill>(diagram.modules.map((m) => [m.module, m.tier === "theory" ? { kind: "theory", diagram: `theory:${m.module}`, node: null } : { kind: "box", diagram: `contract:${m.module}`, node: null }]));
    const scene = await projectLayersScene("zh", diagram, new Map(), drills, {}, [], new Map());
    const drawnLayers = sceneDrawing({
      id: "layers",
      kind: "layers",
      c4Level: "layers",
      title: "契约分层",
      description: "谁引用了谁的定义",
      scene,
    }, "zh");
    const svg = serializeSceneSvg({ title: "契约分层", description: "谁引用了谁的定义", scene }, "zh");
    verifyBands(
      "导出 SVG",
      diagram,
      new Map([...svg.matchAll(/<g data-tier="([^"]+)"><rect x="[-.\d]+" y="([-.\d]+)" width="[.\d]+" height="([.\d]+)"/g)]
        .map((m) => [m[1]!, { top: Number(m[2]), bottom: Number(m[2]) + Number(m[3]) }] as const)),
      (module) => {
        const rectMatch = new RegExp(`<g[^>]*data-node="${module}"[^>]*><rect x="[-.\\d]+" y="([-.\\d]+)" width="[.\\d]+" height="([.\\d]+)"`).exec(svg);
        if (rectMatch) return { top: Number(rectMatch[1]), bottom: Number(rectMatch[1]) + Number(rectMatch[2]) };
        const cylMatch = new RegExp(`<g[^>]*data-node="${module}"[^>]*><path d="M [-.\\d]+ ([-.\\d]+) L [-.\\d]+ ([-.\\d]+) A `).exec(svg);
        assert.ok(cylMatch, `图上没有画出 ${module}`);
        return { top: Number(cylMatch[1]) - 11.5, bottom: Number(cylMatch[2]) + 11.5 };
      },
    );
    for (const m of diagram.modules) {
      const node = scene.nodes.find((n) => n.id === m.module);
      assert.equal(node?.primaryOpenId, `${m.tier === "theory" ? "theory" : "contract"}:${m.module}`, `${m.module} 的跳转目标`);
      checks++;
    }
    const legend = drawnLayers.legend.map((item) => item.label);
    assert.equal(legend.includes("打开该模块的共享业务规则"), diagram.modules.some((m) => m.tier === "theory"), "有理论模块时图例说明共享规则按钮");
    assert.equal(legend.includes("打开该元素的业务规则"), diagram.modules.some((m) => m.tier !== "theory"), "有契约模块时图例才说明业务规则按钮");
    checks += 2;
    verifyBands(
      "serve 页面",
      diagram,
      new Map(scene.tierBands.map((b) => [b.tier, { top: b.y, bottom: b.y + b.height }] as const)),
      (module) => {
        const n = scene.nodes.find((x) => x.id === module);
        assert.ok(n, `页面上没有 ${module}`);
        return { top: n.y, bottom: n.y + n.height };
      },
    );
  }
  return checks;
}

function verifyIcons(): void {
  const node = (kind: C4DiagramNode["kind"], technology: string | null, icon: string | null = null): C4DiagramNode =>
    ({ id: "n", element: null, title: "n", kind, external: kind === "external", technology, icon, tags: [], description: "", parent: null, group: null, boundary: false });
  const url = (n: C4DiagramNode) => { const i = nodeIcon(n, "Container"); return `${i.source} ${i.url}`; };
  assert.equal(url(node("container", "Go daemon", "aws:lambda")), "declared aws:lambda");
  assert.equal(url(node("container", "NSH 应用（Rust），macOS 原生与 web")), "technology tech:rust");
  assert.equal(url(node("container", "无头 omp（RPC 模式）与 TypeScript 插件")), "technology tech:typescript-icon");
  assert.equal(url(node("container", "Google Cloud Run")), "kind bootstrap:box-seam");
  assert.equal(url(node("container", "JavaScript SPA")), "technology tech:javascript");
  assert.equal(url(node("container", "GitHub 仓库")), "technology tech:github-icon");
  assert.equal(url(node("container", "Volume")), "technology bootstrap:hdd");
  assert.equal(url(node("store", null)), "kind bootstrap:database");
  assert.equal(url(node("deploymentNode", "stack")), "kind bootstrap:stack");
  assert.equal(url(node("container", "Go daemon", "none")), "technology tech:go");
}

const LEAST_BETWEEN_ENDS = 16;

async function verifyRouting(): Promise<void> {
  const node = (id: string, parent: string | null, boundary = false): C4DiagramNode =>
    ({ id, element: null, title: id, kind: boundary ? "system" : "container", external: false, technology: null, icon: null, tags: [], description: "", parent, group: null, boundary });
  const placed = (nodes: readonly C4DiagramNode[], ends: readonly (readonly [string, string])[]) => {
    const diagram: C4Diagram = { view: "routing", title: "routing", description: "", nodes, groups: [], edges: ends.map(([source, target]) => ({ source, target, label: "calls", relations: [] })) };
    return projectC4Scene("en", diagram, { elements: new Map(), deployments: new Map(), relations: [], views: [], viewBlockRules: [], codeRefEntries: [], spec: { elementKinds: [], relationKinds: [], tags: [] } }, new Map(), {}, [], {
      level: "L2", contractFqns: new Map(), wiringCountByFqn: new Map(), diagSeverityByFqn: new Map(),
    });
  };
  const pair = await placed([node("a", null), node("b", null)], [["a", "b"]]);
  const [upper, lower] = ["a", "b"].map((id) => pair.nodes.find((n) => n.id === id)!);
  const middle = upper!.x + upper!.width / 2;
  assert.deepEqual(pair.edges[0]!.points, [{ x: middle, y: upper!.y + upper!.height }, { x: middle, y: lower!.y }], "上下对齐的两个框应连成正中一条直线");

  const ends = [["a", "b"], ["a", "c"], ["b", "c"], ["a", "o"]] as const;
  const scene = await placed([node("f", null, true), node("a", "f"), node("b", "f"), node("c", null), node("o", "f")], ends);
  const ids = ["a", "b", "c", "o"], rects = ids.map((id): Rect => scene.nodes.find((n) => n.id === id)!), F: Rect = scene.frames[0]!;
  const edges = scene.edges.map((e) => ({ source: ids.indexOf(e.source), target: ids.indexOf(e.target) }));
  const routes = scene.edges.map((e) => e.points);
  assert.equal(routes.length, ends.length, "每条连线都有路径");
  const inside = (r: Rect, p: Point): boolean => p.x > r.x && p.x < r.x + r.width && p.y > r.y && p.y < r.y + r.height;
  const segments = (points: readonly Point[]): [Point, Point][] => points.slice(1).map((b, i) => [points[i]!, b]);
  const crosses = (r: Rect, a: Point, b: Point): boolean =>
    Math.max(a.x, b.x) > r.x && Math.min(a.x, b.x) < r.x + r.width && Math.max(a.y, b.y) > r.y && Math.min(a.y, b.y) < r.y + r.height;
  const apart = (r: Rect, a: Point, b: Point): number =>
    Math.hypot(Math.max(0, r.x - Math.max(a.x, b.x), Math.min(a.x, b.x) - r.x - r.width), Math.max(0, r.y - Math.max(a.y, b.y), Math.min(a.y, b.y) - r.y - r.height));
  const sides = new Map<string, number[]>();
  for (const [k, route] of routes.entries()) {
    const { source, target } = edges[k]!, s = rects[source]!, t = rects[target]!;
    assert.equal(route[0]!.y, s.y + s.height, `第 ${k} 条线应从源框下边出发`);
    assert.equal(route.at(-1)!.y, t.y, `第 ${k} 条线应进入目标框上边`);
    for (const [side, end] of [[`${ids[source]} 下边`, route[0]!], [`${ids[target]} 上边`, route.at(-1)!]] as const) sides.set(side, [...(sides.get(side) ?? []), end.x]);
    for (const [a, b] of segments(route)) {
      assert.ok(a.x === b.x || a.y === b.y, `第 ${k} 条线有斜段`);
      rects.forEach((r, m) => assert.ok(!crosses(r, a, b), `第 ${k} 条线 ${JSON.stringify([a, b])} 穿过了节点 ${ids[m]} ${JSON.stringify(r)}`));
    }
    const label = scene.edges[k]!.labelRect!;
    rects.forEach((r, m) => assert.ok(apart(label, { x: r.x, y: r.y }, { x: r.x + r.width, y: r.y + r.height }) > 0, `第 ${k} 条线的标签 ${JSON.stringify(label)} 压住节点 ${ids[m]} ${JSON.stringify(r)}`));
    for (const [m, other] of routes.entries()) {
      const near = m === k ? Infinity : Math.min(...segments(other).map(([a, b]) => apart(label, a, b)));
      assert.ok(near >= LABEL_CLEAR, `第 ${k} 条线的标签 ${JSON.stringify(label)} 离第 ${m} 条线 ${near}，不足 ${LABEL_CLEAR}`);
    }
  }
  assert.equal(sides.get("a 下边")?.length, 3, "a 的下边有三个线头");
  for (const [side, along] of sides) {
    const sorted = along.toSorted((p, q) => p - q);
    const least = Math.min(...sorted.slice(1).map((v, i) => v - sorted[i]!));
    assert.ok(least >= LEAST_BETWEEN_ENDS, `${side} 的线头最小间距 ${least}，不足 ${LEAST_BETWEEN_ENDS}：${sorted.join(", ")}`);
  }
  const outward = scene.edges.findIndex((e) => e.source === "a" && e.target === "c");
  const flips = segments(routes[outward]!).filter(([a, b]) => inside(F, a) !== inside(F, b)).length;
  assert.equal(flips, 1, "从框里连到框外的线应只穿一次框边");
  const all = routes.flatMap((route, k) => segments(route).map(([a, b]) => ({ k, a, b })));
  for (const p of all) for (const q of all) {
    if (p.k >= q.k) continue;
    const vertical = p.a.x === p.b.x && q.a.x === q.b.x && p.a.x === q.a.x;
    const horizontal = p.a.y === p.b.y && q.a.y === q.b.y && p.a.y === q.a.y;
    const [lo, hi] = vertical ? [Math.max(Math.min(p.a.y, p.b.y), Math.min(q.a.y, q.b.y)), Math.min(Math.max(p.a.y, p.b.y), Math.max(q.a.y, q.b.y))]
      : horizontal ? [Math.max(Math.min(p.a.x, p.b.x), Math.min(q.a.x, q.b.x)), Math.min(Math.max(p.a.x, p.b.x), Math.max(q.a.x, q.b.x))] : [0, 0];
    assert.ok(hi <= lo, `第 ${p.k} 与第 ${q.k} 条线共用了一段`);
  }
}

function verifyVdmViews(): void {
  const at = { file: "a.vdmsl", module: "a", line: 1, col: 1 };
  const ref = (module: string, name: string): VdmType => ({ kind: "ref", module, name });
  const typeDef = (name: string, type: VdmType): VdmDefinition => ({ category: "type", name, location: at, type, inv: null, invSource: null });
  const op = (name: string, ext: { rd: string[]; wr: string[] } | null, reads: string[], writes: string[]): VdmDefinition =>
    ({ category: "operation", kind: "implicit", name, location: at, params: [], result: { name: null, type: { kind: "void" } }, pre: null, post: null, imperative: [], ext, reads, writes });
  const base = { location: at, exports: [{ kind: "all" } as const], references: [], fieldReads: [] };
  const b: VdmModule = { ...base, name: "b", file: "b.vdmsl", imports: [], definitions: [typeDef("T", { kind: "token" }), typeDef("Imported", { kind: "nat" }), typeDef("Unused", { kind: "nat" })] };
  const a: VdmModule = {
    ...base, name: "a", file: "a.vdmsl",
    imports: [{ module: "b", items: [{ kind: "type", name: "T", renamed: null }, { kind: "type", name: "Imported", renamed: null }] }],
    definitions: [
      typeDef("A", { kind: "nat" }),
      typeDef("R", { kind: "record", module: "a", name: "R", fields: [
        { name: "x", type: ref("b", "T") },
        { name: "y", type: { kind: "seq", element: ref("a", "R") } },
        { name: "z", type: { kind: "map", from: ref("a", "A"), to: ref("b", "T") } },
      ] }),
      typeDef("U", { kind: "union", types: [{ kind: "quote", value: "X" }, ref("a", "R")] }),
      { category: "state", name: "S", location: at, fields: [{ name: "n", type: ref("a", "A") }, { name: "m", type: { kind: "nat" } }], inv: null, init: null, invSource: null, invReads: [] },
      op("both", { rd: ["n", "m"], wr: ["m"] }, [], []),
      op("derived", null, ["n"], ["m"]),
    ],
  };
  const types = projectTypes({ modules: [a, b] }, "a", NOT_EXPLORED);
  assert.deepEqual(types.edges, [
    { source: "a`R", target: "b`T", fields: ["x", "z"] },
    { source: "a`R", target: "a`A", fields: ["z"] },
    { source: "a`U", target: "a`R", fields: [] },
    { source: "a`S", target: "a`A", fields: ["n"] },
  ]);
  assert.deepEqual(types.nodes.map((n) => [n.id, n.module, n.category, n.shape.kind]), [
    ["a`A", "a", "type", "alias"], ["a`R", "a", "type", "record"], ["a`U", "a", "type", "union"], ["a`S", "a", "state", "record"],
    ["b`T", "b", "type", "alias"], ["b`Imported", "b", "type", "alias"],
  ]);
  assert.deepEqual(types.nodes.find((n) => n.id === "a`U")!.shape, { kind: "union", alternatives: ["<X>", "R"] });
  assert.throws(() => projectTypes({ modules: [a] }, "a", NOT_EXPLORED), /b`T/);

  const table = projectAccess(a);
  assert.deepEqual(table, {
    module: "a", element: "a", state: "S", fields: ["n", "m"],
    rows: [{ operation: "both", source: "ext", exported: true, cells: ["rd", "wr"] }, { operation: "derived", source: "body", exported: true, cells: ["rd", "wr"] }],
  });
  assert.equal(projectAccess(b), null);

  assert.equal(vdmValueText({ kind: "record", module: "a", name: "S", fields: [{ name: "n", value: { kind: "map", entries: [] } }, { name: "m", value: { kind: "map", entries: [[{ kind: "int", v: "1" }, { kind: "quote", v: "X" }]] } }] }), "mk_S({|->}, {1 |-> <X>})");
  assert.equal(bareExpression("((a) and (b))"), "(a) and (b)");
  assert.equal(bareExpression("(a) and (b)"), "(a) and (b)");
}

const COMMENT_LABELLED_VDM = `-- 仓储库存：按订单项接纳锁库。
module labelled_inventory
exports
  types
    HoldId; struct Rejected
  operations
    reserve : nat * HoldId ==> HoldId | Rejected
definitions
types
  HoldId = token; -- 锁库单号
  Rejected = <Rejected>; -- 拒绝结果：Rejected=已拒绝

state Reservations of
  released : set of nat -- 已关闭锁库窗口
  held     : map HoldId to nat -- 当前有效锁库
inv mk_Reservations(rs, hs) ==
  rng hs inter rs = {}
init s == s = mk_Reservations({}, {|->})
end

operations
  -- 申请锁库：已关闭窗口的订单项一律拒绝。
  reserve(it : nat, h : HoldId) r : HoldId | Rejected
  ext rd released
      wr held
  pre h not in set dom held
  post (it in set released => r = <Rejected>) and
       ((r = h and it not in set released and held = held~ munion {h |-> it}) or
        (r = <Rejected> and held = held~));

end labelled_inventory
`;

async function verifyPlainAndHtml(stage: string, fixture: string): Promise<void> {
  const labelled = join(stage, "labelled.inventory.vdmsl");
  writeFileSync(labelled, COMMENT_LABELLED_VDM);
  const compiled = await compileVdm([labelled], () => global);
  assert.equal(compiled.kind, "ok", compiled.diagnostics.map(format).join("\n"));
  if (compiled.kind !== "ok") throw new Error("labelled VDM compile failed");
  const invMod = compiled.project.modules.find((m) => m.name === "labelled_inventory")!;
  const glossary = extractVdmGlossary(invMod, "Inventory");
  assert.equal(glossary.moduleTitle, "仓储库存");
  assert.equal(glossary.quotes.get("Rejected"), "已拒绝");
  assert.equal(glossary.fields.get("released")?.title, "已关闭锁库窗口");
  assert.equal(glossary.fields.get("held")?.title, "当前有效锁库");
  assert.equal(glossary.callables.get("reserve")?.title, "申请锁库");

  const env = { glossary, aliases: new Map<string, string>(), resultName: "r" };
  const preText = plainVdmClauses("zh", "h not in set dom held", env)[0]!;
  assert.ok(preText.includes("当前有效锁库") && !preText.includes("dom") && !preText.includes("not in set"), preText);
  const postClauses = plainVdmClauses("zh", "released = released~ union {it} and held = held~ :-> {it}", env);
  assert.equal(postClauses.length, 2);
  const releasedClause = postClauses[0]!, heldClause = postClauses[1]!;
  assert.ok(releasedClause.includes("已关闭锁库窗口") && !releasedClause.includes("union"), releasedClause);
  assert.ok(heldClause.includes("清除") && !heldClause.includes(":->"), heldClause);

  const domSub = plainVdmClauses("zh", "held = {h} <-: held~", env)[0]!;
  assert.ok(domSub.includes("移除键为") && !domSub.includes("<-:"), domSub);
  const negFlag = plainVdmClauses("zh", "not alternativesExhausted", env)[0]!;
  assert.equal(negFlag, "alternativesExhausted 不成立");

  const aliases = extractStateBinderAliases("mk_Reservations(rs, hs)", ["released", "held"]);
  const invText = plainVdmClauses("zh", "rng hs inter rs = {}", { glossary, aliases, resultName: null })[0]!;
  assert.ok(invText.includes("没有重叠项") && invText.includes("当前有效锁库") && invText.includes("已关闭锁库窗口"), invText);
  assert.ok(plainExampleFact("zh", "it ∉ released", glossary).includes("不在「已关闭锁库窗口」中"));
  assert.equal(plainVdmType("zh", { kind: "set", element: { kind: "ref", module: "checkout_ledger", name: "ItemId" } }, glossary), "「ItemId」集合");

  const exampleSite = await buildSite(join(fixture, "..", "..", "skills-zh", "ssot", "references", "example", "design", "structure"), "zh");
  assert.equal(exampleSite.kind, "ok", exampleSite.kind === "ok" ? "" : exampleSite.diagnostics.map(format).join("\n"));
  if (exampleSite.kind !== "ok") throw new Error("example site build failed");
  const wbInv = exampleSite.workbench.contracts["checkout_inventory"];
  assert.ok(wbInv !== undefined && wbInv.title === "仓储库存规则", "workbench should build checkout_inventory contract with Chinese overlay");
  const reserveOp = wbInv.operations.find((o) => o.name === "reserve");
  assert.ok(reserveOp !== undefined && reserveOp.examples !== null && reserveOp.examples.skipped === null);
  assert.ok(
    reserveOp.examples.allowedCases.some((c) => c.outcomes.some((o) => o.resultPlain === "已拒绝锁库")),
    "examples should include translated quote 已拒绝锁库",
  );
  assert.ok(
    reserveOp.examples.allowedCases.every((c) => !c.whenPlain.includes("∉")),
    "examples main view condition should not expose raw set symbol ∉",
  );
  const viewerBundle = projectViewer("checkout", exampleSite.diagrams, { kind: "ok", diagnostics: 0 }, exampleSite.workbench, null, (t) => t, "zh");
  assert.ok(viewerBundle.html.trimEnd().endsWith("</html>"));
}

function copyDesign(stage: string, name: string): string {
  const dir = join(stage, name);
  cpSync(join(import.meta.dirname, "..", "base"), dir, { recursive: true });
  return dir;
}

function editModel(dir: string, edit: (source: string) => string): void {
  const file = join(dir, "structure", "model.c4");
  writeFileSync(file, edit(readFileSync(file, "utf8")));
}

async function verifyStructureDiagnostic(stage: string, rule: string, edit: (s: string) => string): Promise<void> {
  const dir = copyDesign(stage, rule);
  editModel(dir, edit);
  const site = await buildSite(join(dir, "structure"), "zh");
  assert.ok(site.kind === "failed" && site.diagnostics.some(d => d.severity === "error" && d.rule === rule),
    `期望 ${rule}，实际 ${site.kind}：${site.diagnostics.map(format).join("\n")}`);
}

const traceCallReturns = (trace: WorkbenchTrace): readonly string[] =>
  trace.rows.flatMap((r) => (r.call && r.call.resultPlain !== null ? [`返回：${r.call.resultPlain}`] : []));

async function verifyIconDiagnostic(stage: string): Promise<void> {
  const dir = copyDesign(stage, "icon-unsupported");
  editModel(dir, s => s.replace("technology 'Job process'", "technology 'Job process'\n      style { icon md:home }"));
  const site = await buildSite(join(dir, "structure"), "zh");
  const found = site.kind === "failed" ? site.diagnostics.filter(d => d.severity === "error" && d.rule === "compile.c4") : [];
  const [first] = found;
  assert.ok(found.length === 1 && first !== undefined && first.message.includes("md:home"),
    `期望 buildSite 以 compile.c4 指名 md:home，实际 ${site.kind}：${site.diagnostics.map(format).join("\n")}`);
  const { code, out } = await runSsot(["render", dir, "--out", join(stage, "icon-png")]);
  assert.equal(code, 1, `不支持的图标使 render 以 1 退出（实为 ${code}）：\n${out}`);
  assert.ok(out.includes(format(first)), `render 打印与 buildSite 相同的诊断：\n${out}`);
  assert.ok(!/^\s+at \S/m.test(out) && !out.includes("Error:"), `render 不泄露调用栈：\n${out}`);
}

async function witnessTrace(dir: string): Promise<WorkbenchTrace> {
  const site = await buildSite(join(dir, "structure"), "zh");
  if (site.kind !== "ok") throw new Error(site.diagnostics.map(format).join("\n"));
  const trace = site.workbench.wirings["flow"]?.traces["witnessDone"];
  if (!trace) throw new Error("缺少 trace:flow:witnessDone");
  return trace;
}

async function verifySingleStep(stage: string): Promise<void> {
  const dir = copyDesign(stage, "single-step");
  editModel(dir, s => s.replace("#business #contract", "#business"));
  rmSync(join(dir, "contract", "shop.api.vdmsl"));
  writeFileSync(join(dir, "contract/shop.ledger.vdmsl"), `module shop_ledger
exports
  operations
    touch : () ==> ()
definitions
operations
  touch()
  post true;
end shop_ledger
`);
  writeFileSync(join(dir, "behavior/flow.qnt"), `module flow {
  import contract.* from "../.gen/contract"
  import shop_ledger as Ledger from "../.gen/contract"
  var lastCall: Call
  var done: bool
  action init = all { lastCall' = NoCall, done' = false }
  action doTouch = all { done' = true, lastCall' = shop_ledger(Ledger::touch) }
  action step = doTouch
  pure val participant_u = Set("doTouch")
  val safety = true
  val witnessDone = done
}
`);
  const trace = await witnessTrace(dir);
  const step1 = trace.rows.find((r) => r.kind === "step" && r.stepNumber === 1);
  assert.deepEqual(
    [step1?.actorName, step1?.call?.contractTitle, step1?.call?.operationTitle],
    ["u", "Ledger", "touch"],
  );
  assert.equal(step1?.actionId, "doTouch", "轨迹步应保留原始步骤动作名");
}

async function verifyStepDispatch(stage: string): Promise<void> {
  const design = (name: string, step: string): string => {
    const dir = copyDesign(stage, name);
    editModel(dir, s => s.replace("#business #contract", "#business"));
    rmSync(join(dir, "contract", "shop.api.vdmsl"));
    writeFileSync(join(dir, "contract/shop.ledger.vdmsl"), "module shop_ledger\nexports\n  operations\n    touch : () ==> ()\ndefinitions\noperations\n  touch()\n  post true;\nend shop_ledger\n");
    writeFileSync(join(dir, "behavior/flow.qnt"), `module flow {
  import contract.* from "../.gen/contract"
  import shop_ledger as Ledger from "../.gen/contract"
  var lastCall: Call
  var done: bool
  action init = all { lastCall' = NoCall, done' = false }
  action doTouch = all { done' = true, lastCall' = shop_ledger(Ledger::touch) }
  action alt = all { done, done' = done, lastCall' = NoCall }
  action setDone = done' = true
  action clearCall = lastCall' = NoCall
  action wrapper = any { doTouch, alt }
  action step = ${step}
  pure val participant_u = Set("doTouch", "alt")
  val safety = true
  val witnessDone = done
}
`);
    return dir;
  };
  const trace = await witnessTrace(design("step-any", "any { all { not(done), doTouch }, alt }"));
  const step1 = trace.rows.find((r) => r.kind === "step" && r.stepNumber === 1);
  assert.deepEqual(
    [step1?.actorName, step1?.call?.contractTitle, step1?.call?.operationTitle],
    ["u", "Ledger", "touch"],
  );
  for (const [name, step] of [["step-all", "all { setDone, clearCall }"], ["step-wrapper", "wrapper"], ["step-if", "if (done) alt else doTouch"], ["step-inline", "all { done' = true, lastCall' = shop_ledger(Ledger::touch) }"]] as const) {
    const site = await buildSite(join(design(name, step), "structure"), "zh");
    assert.ok(site.kind === "ok" && site.diagnostics.some(d => d.severity === "error" && d.rule === "behavior.participant" && d.message.includes("step supports two forms")),
      `${name}：期望 behavior.participant 指出 step 写法，实际 ${site.kind}：${site.diagnostics.map(format).join("\n")}`);
    assert.ok(!site.diagrams.some(d => d.id.startsWith("trace:flow:")), `${name}：step 写法不受支持时不画轨迹图`);
  }
}

function example(kind: "seq" | "set", clause: string, expected: number[], actual: number[]) {
  const value = (ns: number[]): ExampleValue => ({ kind, items: ns.map(n => ({ kind: "other", text: String(n) })) });
  const outcome = (ns: number[]) => ({ result: null, fresh: false, after: [value(ns)] });
  const [port] = projectExamples("zh", {
    name: "m", skipped: null, fields: ["xs"], stateComment: null, inv: [], functions: [],
    operations: [{
      name: "op", skipped: null, location: { file: "m.vdmsl", module: "m", line: 1, col: 1 }, comment: "", params: [], result: null,
      fields: ["xs"], writes: ["xs"], pre: [], post: [clause],
      cases: [], groups: 0, refusals: [], limits: [], loose: null,
      wrongs: [{ conjunct: 0, args: [], before: [value([])], allowed: [outcome(expected)],
        wrong: outcome(actual), alsoFalse: [] }],
    }],
  }).ports;
  if (port?.kind !== "port") throw new Error("missing op");
  return port.wrongs[0]!.example;
}

function verifyCollectionDifferences(): void {
  assert.deepEqual([
    example("seq", "xs = [1, 2]", [1, 2], [2, 1]),
    example("seq", "xs = [1, 1]", [1, 1], [1]),
    example("set", "xs = {1, 2}", [1, 2], [2, 3]),
  ], ["op()，xs = []：xs 是 [2, 1] 而不是 [1, 2]", "op()，xs = []：xs 是 [1] 而不是 [1, 1]", "op()，xs = ∅：xs 多了 3，xs 少了 1"]);
}

async function verifyVariantNames(stage: string): Promise<void> {
  const file = join(stage, "inventory.vdmsl");
  writeFileSync(file, `module inventory
exports all
definitions
types
  HoldId = nat;
  Err = <Not_Found> | <Gone>;
  Reserve_Result = HoldId | Err;
  A = <B_C> | <D>;
  A_B = <C> | <E>;
end inventory
`);
  const vdm = await compileVdm([file], () => global);
  assert.equal(vdm.kind, "ok", vdm.diagnostics.map(format).join("\n"));
  if (vdm.kind !== "ok") throw new Error("variant VDM fixture compilation failed");
  const { variants } = generateContract(vdm.project, new Set(["inventory"]), () => global, (await admitted([file])).initials);
  const unit: ItfValue = { t: "tup", items: [] };
  const payload: ItfValue = { t: "rec", fields: new Map([["id", { t: "str", v: "h1" }]]) };
  assert.equal(itfText({ t: "variant", tag: "Err_Not_Found", value: unit }, variants), "Not_Found");
  assert.equal(itfText({ t: "variant", tag: "Reserve_Result_HoldId", value: payload }, variants), "HoldId({id: h1})");
  assert.equal(itfText({ t: "variant", tag: "Unknown_Tag", value: unit }, variants), "Unknown_Tag");
  assert.equal(itfText({ t: "variant", tag: "A_D", value: unit }, variants), "D");
  assert.equal(itfText({ t: "variant", tag: "A_B_C", value: unit }, variants), "A_B_C");
}

async function verifyTraceQuoteOwner(stage: string): Promise<void> {
  const dir = copyDesign(stage, "same-quote");
  writeFileSync(join(dir, "contract/shop.api.vdmsl"), `-- 接口
module shop_api
exports
  types struct Reply
  operations ping : () ==> Reply
definitions
types
  -- 接口结果：Done=接口已受理
  Reply = <Done>;
operations
  ping() r : Reply
  post r = <Done>;
end shop_api
`);
  writeFileSync(join(dir, "contract/shop.ledger.vdmsl"), `-- 账本
module shop_ledger
exports
  types struct Status
  operations finish : () ==> Status
definitions
types
  -- 账本结果：Done=账本已终结
  Status = <Done>;
operations
  finish() r : Status
  post r = <Done>;
end shop_ledger
`);
  writeFileSync(join(dir, "behavior/flow.qnt"), `module flow {
  import contract.* from "../.gen/contract"
  import shop_api as Api from "../.gen/contract"
  import shop_ledger as Ledger from "../.gen/contract"
  var lastCall: Call
  var finished: bool
  action init = all { lastCall' = NoCall, finished' = false }
  action doFinish = all { not(finished), finished' = true, lastCall' = shop_ledger(Ledger::finish({ result: Ledger::Status_Done })) }
  action idle = all { finished, finished' = finished, lastCall' = NoCall }
  action step = any { doFinish, idle }
  pure val participant_u = Set("doFinish", "idle")
  val safety = true
  val witnessDone = finished
}
`);
  const trace = await witnessTrace(dir);
  assert.deepEqual(traceCallReturns(trace), ["返回：账本已终结"]);
}

async function verifyCompetingImportQuote(stage: string): Promise<void> {
  const dir = copyDesign(stage, "competing-quote");
  editModel(dir, s => s.replace("reports = container 'Reports' {", "reports = container 'Reports' {\n      #contract"));
  writeFileSync(join(dir, "contract/shop.reports.vdmsl"), `module shop_reports
exports types struct Receipt
definitions
types
  -- 报表结果：Done=报表已归档
  Receipt = <Done>;
end shop_reports
`);
  writeFileSync(join(dir, "contract/shop.ledger.vdmsl"), `module shop_ledger
exports types struct Status
definitions
types
  -- 底层状态：Done=底层已完成
  Status = <Done>;
end shop_ledger
`);
  writeFileSync(join(dir, "contract/shop.api.vdmsl"), `module shop_api
imports from shop_reports types Receipt,
        from shop_ledger types Status
exports operations ping : () ==> shop_ledger\`Status
definitions
operations
  ping() r : shop_ledger\`Status
  post r = <Done>;
end shop_api
`);
  writeFileSync(join(dir, "behavior/flow.qnt"), `module flow {
  import contract.* from "../.gen/contract"
  import shop_reports as Report from "../.gen/contract"
  import shop_api as Api from "../.gen/contract"
  import shop_ledger as Ledger from "../.gen/contract"
  var lastCall: Call
  var finished: bool
  action init = all { lastCall' = NoCall, finished' = false }
  action doFinish = all { not(finished), finished' = true, lastCall' = shop_api(Api::ping({ result: Ledger::Status_Done })) }
  action idle = all { finished, finished' = finished, lastCall' = NoCall }
  action step = any { doFinish, idle }
  pure val participant_u = Set("doFinish", "idle")
  val safety = true
  val witnessDone = finished
}
`);
  const site = await buildSite(join(dir, "structure"), "zh");
  if (site.kind !== "ok") throw new Error(site.diagnostics.map(format).join("\n"));
  const trace = site.workbench.wirings["flow"]?.traces["witnessDone"];
  assert.ok(trace !== undefined, "缺少 trace:flow:witnessDone");
  assert.deepEqual(traceCallReturns(trace), ["返回：Done"]);
  assert.ok(!JSON.stringify(site.workbench.contracts["shop_api"]).includes("报表已归档"), "shop_api 的契约摘要不应显示 shop_reports 的含义");
}

async function verifyVariantBoard(stage: string): Promise<void> {
  const dir = copyDesign(stage, "variant-board");
  writeFileSync(join(dir, "contract/shop.api.vdmsl"), `module shop_api
exports operations ping : () ==> bool
definitions
operations
  ping() r : bool
  post r;
end shop_api
`);
  writeFileSync(join(dir, "contract/shop.ledger.vdmsl"), `module shop_ledger
exports
  types struct Lookup
  operations find : () ==> Lookup
definitions
types
  Lookup = <Not_Found> | <Found>;
operations
  find() r : Lookup
  post r = <Not_Found>;
end shop_ledger
`);
  writeFileSync(join(dir, "behavior/flow.qnt"), `module flow {
  import contract.* from "../.gen/contract"
  import shop_ledger as Ledger from "../.gen/contract"
  var lastCall: Call
  var finished: bool
  action init = all { lastCall' = NoCall, finished' = false }
  action doFind = all { not(finished), finished' = true, lastCall' = shop_ledger(Ledger::find({ result: Ledger::Lookup_Not_Found })) }
  action idle = all { finished, finished' = finished, lastCall' = NoCall }
  action step = any { doFind, idle }
  pure val participant_u = Set("doFind", "idle")
  val safety = true
  val witnessDone = finished
}
`);
  const trace = await witnessTrace(dir);
  assert.deepEqual(traceCallReturns(trace), ["返回：Not_Found"]);
}

async function verifyLocalConstructorState(stage: string): Promise<void> {
  const dir = copyDesign(stage, "local-constructor");
  writeFileSync(join(dir, "contract/shop.api.vdmsl"), `module shop_api
exports operations ping : () ==> bool
definitions
operations
  ping() r : bool
  post r;
end shop_api
`);
  writeFileSync(join(dir, "contract/shop.ledger.vdmsl"), `module shop_ledger
exports
  types struct Err
  operations find : () ==> Err
definitions
types
  Err = <Gone> | <Not_Found>;
operations
  find() r : Err
  post r = <Not_Found>;
end shop_ledger
`);
  writeFileSync(join(dir, "behavior/flow.qnt"), `module flow {
  import contract.* from "../.gen/contract"
  import shop_ledger as Ledger from "../.gen/contract"
  type Phase = | Err_Not_Found | Begin
  var phase: Phase
  var verdict: Ledger::Err
  var lastCall: Call
  action init = all { phase' = Begin, verdict' = Ledger::Err_Gone, lastCall' = NoCall }
  action doFind = all { phase == Begin, phase' = Err_Not_Found, verdict' = Ledger::Err_Not_Found, lastCall' = shop_ledger(Ledger::find({ result: Ledger::Err_Not_Found })) }
  action idle = all { phase != Begin, phase' = phase, verdict' = verdict, lastCall' = NoCall }
  action step = any { doFind, idle }
  pure val participant_u = Set("doFind", "idle")
  val safety = true
  val witnessDone = phase == Err_Not_Found and verdict == Ledger::Err_Not_Found
}
`);
  const trace = await witnessTrace(dir);
  const cellPairs = trace.rows.flatMap((r) => r.cells.map((c) => `${c.columnTitle}：${c.valuePlain}${c.changed ? "*" : ""}`));
  assert.deepEqual(cellPairs, [
    "phase：Begin",
    "verdict：Gone",
    "phase：Err_Not_Found*",
    "verdict：Not_Found*",
  ]);
  assert.deepEqual(traceCallReturns(trace), ["返回：Not_Found"]);
}

async function verifyTransitiveQuote(stage: string, local: boolean): Promise<void> {
  const dir = join(stage, local ? "abc-local" : "abc");
  mkdirSync(dir);
  writeFileSync(join(dir, "shop.ledger.vdmsl"), `module shop_ledger
exports types struct Status
definitions
types
  -- 底层状态：Done=底层已完成
  Status = <Done>;
end shop_ledger
`);
  writeFileSync(join(dir, "shop.reports.vdmsl"), `module shop_reports
imports from shop_ledger types Status
exports types struct Receipt
definitions
types
  Receipt = shop_ledger\`Status;
end shop_reports
`);
  writeFileSync(join(dir, "shop.api.vdmsl"), `module shop_api
imports from shop_reports types Receipt
exports operations ping : () ==> shop_reports\`Receipt
definitions
${local ? `types
  -- 本地状态：Done=本地已完成
  LocalStatus = <Done>;
` : ""}operations
  ping() r : shop_reports\`Receipt
  post r = <Done>;
end shop_api
`);
  const compiled = await compileVdm(["shop.api.vdmsl", "shop.reports.vdmsl", "shop.ledger.vdmsl"].map(f => join(dir, f)), () => global);
  if (compiled.kind !== "ok") throw new Error(compiled.diagnostics.map(format).join("\n"));
  const modules = compiled.project.modules;
  const glossaries = resolveVdmGlossaries(modules, new Map(modules.map(m => [m.name, extractVdmGlossary(m, null)])));
  const api = modules.find(m => m.name === "shop_api")!;
  const apiGlossary = glossaries.get(api.name)!;
  const clauses = plainVdmClauses("zh", "r = <Done>", { glossary: apiGlossary, aliases: new Map(), resultName: "r" });
  const promise = `返回「${local ? "本地已完成" : "底层已完成"}」`;
  assert.ok(clauses.some((c) => c.includes(promise)) && (!local || clauses.every((c) => !c.includes("底层已完成"))), `${promise}：${clauses.join(" | ")}`);
  assert.equal(apiGlossary.types.get("Status")?.title, "底层状态");
}

export const verifyRenderLayers = (): Promise<Verdict> =>
  guarded(async (ok) => {
    const stage = scratchDir("ssot-render-layers-");
    try {
      const wiring = copyDesign(stage, "wiring-broken");
      const flow = join(wiring, "behavior", "flow.qnt");
      writeFileSync(flow, readFileSync(flow, "utf8").replace("val safety = ", "val safety = undefinedName and "));
      const site = await buildSite(join(wiring, "structure"), "zh");
      ok(site.kind === "ok", `接线模块编译失败时仍应构建出其余各层：\n${site.diagnostics.map(format).join("\n")}`);
      if (site.kind !== "ok") return;
      const ids = site.diagrams.map((d) => d.id);
      ok(site.diagrams.every((d) => !("content" in d)), "单轨站点条目不应携带旧轨 content 字段");
      ok(["index", "deployed", "layers", "contract:shop_api", "contract:shop_ledger"].every((id) => ids.includes(id)), `结构图、分层图与契约图照常构建：${ids.join(", ")}`);
      ok(!ids.some((id) => id === "wirings" || id.startsWith("wiring:") || id.startsWith("trace:")), `编译失败的接线模块不出图：${ids.join(", ")}`);
      ok(!ids.some((id) => ["box:", "promises:", "types:", "access:", "composition:", "properties:"].some((p) => id.startsWith(p))), `站点不生成 6 类评审专用图：${ids.join(", ")}`);
      ok(site.skipReasons.length > 0 && site.skipReasons.every((d) => d.rule === "compile.quint"), `跳过的原因是接线编译错误：\n${site.skipReasons.map(format).join("\n")}`);
      const pngDir = join(stage, "png");
      const run = await runSsot(["render", wiring, "--out", pngDir]);
      const stdout = run.stdout, stderr = run.stderr;
      ok(run.code === 0, `接线失败时 render 仅编译 LikeC4 并以 0 退出（实为 ${run.code}）：\n${stderr}`);
      ok(
        JSON.stringify(stdout.trim().split("\n").map((line) => line.split("\t")[1])) === JSON.stringify(["index", "shopLayer", "deployed"]),
        `render 仅列出 C4 图：\n${stdout}`,
      );
      ok(!stderr.includes("compile.quint"), `render 不编译接线层：\n${stderr}`);
      for (const file of ["index.png", "shopLayer.png", "deployed.png"]) {
        const buf = readFileSync(join(pngDir, file));
        ok(buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47, `${file} 应为有效 PNG 图像`);
      }

      const contract = copyDesign(stage, "contract-broken");
      writeFileSync(join(contract, "contract", "shop.api.vdmsl"), "module shop_api\nthis is not vdm\nend shop_api\n");
      const upstream = await buildSite(join(contract, "structure"), "zh");
      ok(upstream.kind === "ok", `契约编译失败时仍应构建出结构图：\n${upstream.diagnostics.map(format).join("\n")}`);
      if (upstream.kind !== "ok") return;
      const upstreamIds = upstream.diagrams.map((d) => d.id);
      ok(upstreamIds.includes("index") && upstreamIds.includes("deployed"), `结构图与部署图照常构建：${upstreamIds.join(", ")}`);
      ok(!upstreamIds.some((id) => id === "layers" || id === "wirings" || id.includes(":")), `契约层与接线层不出图：${upstreamIds.join(", ")}`);
      ok(upstream.skipReasons.some((d) => d.rule === "compile.vdm"), `跳过的原因是契约编译错误：\n${upstream.skipReasons.map(format).join("\n")}`);
      const contractRender = await runSsot(["render", contract, "--out", join(stage, "contract-png")]);
      ok(contractRender.code === 0 && !contractRender.stderr.includes("compile.vdm"), `契约失败时 render 仍以 0 导出 C4 图：\n${contractRender.out}`);
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  });

export async function verifyRenderProjections(): Promise<number> {
  const fixture = join(import.meta.dirname, "..", "render");
  const stage = scratchDir("ssot-render-fixture-");
  try {
    const vdm = await compileVdm([join(fixture, "contract", "shop.worker.vdmsl")], () => global);
    assert.equal(vdm.kind, "ok", vdm.diagnostics.map(format).join("\n"));
    if (vdm.kind !== "ok") throw new Error("VDM fixture compilation failed");
    const module = vdm.project.modules[0]!;
    const proved: ObligationAnswer = { kind: "proved", by: "search", qualifier: null };
    const exhausted: ObligationAnswer = { kind: "exhausted", coverage: { total: "3", tried: 3, effective: 2 } };
    const refuted: ObligationAnswer = { kind: "refuted", counterexample: {}, message: null };
    const po = (number: number, name: string, answer: ObligationAnswer, owner = "shop_worker"): ProofObligation =>
      ({ number, kind: "TOTAL_FUNCTION", name, module: owner, answer, location: { file: "f", module: owner, line: 1, col: 1 }, expression: "true", uncovered: [] });
    const { initials } = await admitted([join(fixture, "contract", "shop.worker.vdmsl")]);
    const box = projectBox(module, { ...NOT_EXPLORED, initials, obligations: [po(1, "Store", proved), po(2, "increment; post_increment", exhausted), po(3, "increment", refuted), po(4, "increment", proved, "other")] });
    assert.deepEqual(box, {
      module: "shop_worker", element: "shop.worker",
      ports: [
        { name: "describe", kind: "function", inputs: ["seq of nat", "[bool]"], output: "seq of nat", ext: null, pre: null, post: null, obligations: [] },
        {
          name: "increment", kind: "operation", inputs: ["nat"], output: "nat", ext: { rd: [], wr: ["count"] }, pre: null,
          post: { text: "(count = (count~ + n)) and (result = count)", sample: null },
          obligations: [{ number: 2, kind: "TOTAL_FUNCTION", status: "exhausted" }, { number: 3, kind: "TOTAL_FUNCTION", status: "refuted" }],
        },
      ],
      state: { name: "Store", fields: ["count: nat"], inv: null, init: { clause: "s == s = mk_Store(0)", value: "mk_Store(0)" }, obligations: [{ number: 1, kind: "TOTAL_FUNCTION", status: "proved" }] },
    });
    assert.equal(vdmTypeName({ kind: "map", from: { kind: "ref", module: "shop_worker", name: "Input" }, to: { kind: "optional", type: { kind: "union", types: [{ kind: "quote", value: "Yes" }, { kind: "quote", value: "No" }] } } }), "map Input to [<Yes> | <No>]");
    assert.equal(vdmTypeName({ kind: "seq", element: { kind: "product", types: [{ kind: "nat" }, { kind: "bool" }] } }), "seq of (nat * bool)");
    assert.equal(vdmTypeName({ kind: "function", partial: false, params: [{ kind: "token" }], result: { kind: "set", element: { kind: "char" } } }), "(token +> set of char)");
    assert.equal(projectBox({ ...module, exports: [{ kind: "all" }] }, NOT_EXPLORED).ports.some((port) => port.name === "hidden"), true);
    assert.equal(projectBox({ ...module, definitions: module.definitions.filter((def) => def.category !== "state") }, NOT_EXPLORED).state, null);

    const generated = generateContract(vdm.project, new Set([module.name]), () => global, initials);
    assert.deepEqual(generated.diagnostics, []);
    mkdirSync(join(stage, ".gen"));
    mkdirSync(join(stage, "work"));
    cpSync(join(fixture, "behavior"), join(stage, "behavior"), { recursive: true });
    writeFileSync(join(stage, ".gen", "contract.qnt"), generated.text);
    const quint = await compileBehavior(join(stage, "behavior", "wiring.qnt"), "wiring", new Set(["contract", module.name]), join(stage, "work"), (path) => path, { origins: generated.origins, subjectOf: () => global });
    assert.equal(quint.kind, "ok", quint.diagnostics.map(format).join("\n"));
    if (quint.kind !== "ok") throw new Error("Quint fixture compilation failed");
    const input: unknown = JSON.parse(readFileSync(quint.module.typecheckOut, "utf8"));
    const composition = projectComposition(input, quint.module, vdm.project);
    assert.deepEqual(composition, {
      module: "wiring",
      dispatch: { kind: "dispatch" },
      contractTypedVars: ["payload", "store", "last"],
      nodes: [
        { kind: "step", id: "idle" }, { kind: "step", id: "local" }, { kind: "step", id: "move" }, { kind: "step", id: "sync" },
        { kind: "wire", id: "left", type: "int" },
        { kind: "wire", id: "observer", type: "int" },
        { kind: "wire", id: "payload", type: "Api::Input" },
        { kind: "wire", id: "right", type: "int" },
        { kind: "contract", id: "shop_worker" },
      ],
      edges: [
        { kind: "put", step: "local", wire: "left" },
        { kind: "put", step: "move", wire: "left" },
        { kind: "take", wire: "right", step: "move" },
        { kind: "call", step: "move", contract: "shop_worker", operations: ["increment"] },
        { kind: "update", wire: "left", step: "sync" },
        { kind: "update", wire: "right", step: "sync" },
      ],
    });
    const properties = projectProperties(quint.module);
    assert.deepEqual(properties, {
      module: "wiring",
      safety: { name: "safety", comment: [], text: "val safety = leftNonNegative and rightNonNegative" },
      conjuncts: [
        { name: "rightNonNegative", comment: ["REQ-2：右线不为负。"], text: "val rightNonNegative = right >= 0" },
        { name: "leftNonNegative", comment: ["REQ-1：左线不为负。"], text: "val leftNonNegative = left >= 0" },
      ],
      targets: [
        { name: "witnessMoved", comment: [], text: "val witnessMoved = left > 0", maxSteps: null },
        { name: "witnessSwapped", comment: ["REQ-1：两条线交换过，", "且左线已经前进。"], text: "val witnessSwapped = left > 0 and\n  right > 0", maxSteps: 12 },
      ],
    });
    assert.deepEqual(projectWiring(quint.module, composition, properties), {
      module: "wiring", concern: ["左右两条线交换之后失去同步（REQ-1），", "或者移动时工人计数没有前进。"], boxes: ["shop_worker"], steps: 4, wires: 4, properties: 2, targets: 2,
    });

    writeFileSync(join(stage, "behavior", "peek.qnt"), `module peek {
  import contract.* from "../.gen/contract"
  import shop_worker as Api from "../.gen/contract"
  var flag: bool
  var store: Api::Store
  var last: Call
  def seenCount: int = store.count
  action init = all { flag' = false, store' = Api::initial, last' = NoCall }
  action callAndRead = all {
    seenCount >= 0,
    flag' = flag,
    store' = { ...store, count: store.count + 1 },
    last' = shop_worker(Api::increment({ n: 1, result: 1 })),
  }
  action peekFeedback = all {
    seenCount > 0,
    flag' = true,
    store' = store,
    last' = NoCall,
  }
  action peekCall = all {
    last != NoCall,
    flag' = false,
    store' = store,
    last' = NoCall,
  }
  action step = any { callAndRead, peekFeedback, peekCall }
}
`);
    const peekCompiled = await compileBehavior(join(stage, "behavior", "peek.qnt"), "peek", new Set(["contract", module.name]), join(stage, "work"), (path) => path, { origins: generated.origins, subjectOf: () => global });
    assert.equal(peekCompiled.kind, "ok", peekCompiled.diagnostics.map(format).join("\n"));
    if (peekCompiled.kind !== "ok") throw new Error("peek.qnt compilation failed");
    const peekIr: unknown = JSON.parse(readFileSync(peekCompiled.module.typecheckOut, "utf8"));
    await verifyRouting();
    verifyIcons();
    verifyVdmViews();
    verifyTrace();
    verifyCollectionDifferences();
    const peekDiagram = projectComposition(peekIr, peekCompiled.module, vdm.project);
    assert.deepEqual(peekDiagram, {
      module: "peek",
      dispatch: { kind: "dispatch" },
      contractTypedVars: ["store", "last"],
      nodes: [
        { kind: "step", id: "callAndRead" }, { kind: "step", id: "peekCall" }, { kind: "step", id: "peekFeedback" },
        { kind: "wire", id: "flag", type: "bool" },
        { kind: "wire", id: "last", type: "Call" },
        { kind: "contract", id: "shop_worker" },
      ],
      edges: [
        { kind: "put", step: "callAndRead", wire: "last" },
        { kind: "call", step: "callAndRead", contract: "shop_worker", operations: ["increment"] },
        { kind: "put", step: "peekCall", wire: "flag" },
        { kind: "update", wire: "last", step: "peekCall" },
        { kind: "put", step: "peekFeedback", wire: "flag" },
        { kind: "put", step: "peekFeedback", wire: "last" },
        { kind: "read", contract: "shop_worker", step: "peekFeedback" },
      ],
    });
    await Promise.all([
      verifyC4AndLayerProjections(stage, fixture),
      verifyExamples(fixture),
      verifyPlainAndHtml(stage, fixture),
      verifyStructureDiagnostic(stage, "struct.views", s => s.replace("views {", "views {\n  dynamic view dyn { title 'dyn' user -> shop.api }")),
      verifyStructureDiagnostic(stage, "struct.kinds", s => s.replace("specification {", "specification {\n  element widget").replace("user = actor 'User'", "user = widget 'User'")),
      verifyStructureDiagnostic(stage, "struct.group", s => s.replace("group 'Applications'", "group ['Applications', 'Services']")),
      verifyIconDiagnostic(stage),
      verifySingleStep(stage),
      verifyStepDispatch(stage),
      verifyVariantNames(stage),
      verifyVariantBoard(stage),
      verifyLocalConstructorState(stage),
      verifyTraceQuoteOwner(stage),
      verifyCompetingImportQuote(stage),
      verifyTransitiveQuote(stage, false),
      verifyTransitiveQuote(stage, true),
    ]);
    return 57;
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
