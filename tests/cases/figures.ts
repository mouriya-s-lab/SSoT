import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Structure } from "../../cli/src/compile/likec4";
import { format } from "../../cli/src/diag";
import type { Locale } from "../../cli/src/locale";
import { drawPng } from "../../cli/src/native";
import type { C4Diagram } from "../../cli/src/render/c4";
import type { Drill } from "../../cli/src/render/drill";
import { LINE_APART, SEEN_RUN, bestLayout } from "../../cli/src/render/layout";
import { type Point, type Rect, portRoom } from "../../cli/src/render/route";
import { projectC4Scene } from "../../cli/src/render/scene";
import { type SiteDiagram, buildSite } from "../../cli/src/site";
import { projectViewer } from "../../cli/src/viewer";
import { type SceneDrawing, sceneDrawing } from "../../cli/src/viewer/static-scene";
import type { SceneEdge, SceneFrame, SceneNode, ScenePatch, SpatialScene } from "../../cli/src/viewer/types";
import { testBrowser } from "../browser";
import { ssotCommand } from "../cli-exec";
import { scratchDir } from "../git-scratch";
import { readPng } from "../png";
import { launch, text as textOf } from "../process";
import { type Check, type VerifyCase, guarded } from "../verdict";

export const intersects = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

export const holds = (r: Rect, p: Point, pad = 0): boolean =>
  p.x >= r.x - pad && p.x <= r.x + r.width + pad && p.y >= r.y - pad && p.y <= r.y + r.height + pad;

const legendTexts = (drawing: SceneDrawing): string[] => drawing.legend.map((item) => item.label);

export interface FigureDefects {
  readonly labelPairs: readonly (readonly [Rect, Rect])[];
  readonly labelNodes: readonly (readonly [Rect, string, Rect])[];
  readonly endsInPills: readonly (readonly [Point, Rect])[];
}

function nodeVisualRect(node: SpatialScene["nodes"][number]): Rect {
  return node.kind === "person"
    ? { x: node.x, y: node.y - 19, width: node.width, height: node.height + 19 }
    : { x: node.x, y: node.y, width: node.width, height: node.height };
}

function pillRectsOf(scene: SpatialScene): Rect[] {
  const out: Rect[] = [];
  for (const n of scene.nodes) {
    const padX = n.kind === "store" ? 16 : 12;
    const topY = n.y + (n.kind === "store" ? 26 : n.kind === "person" ? 19 : 10);
    if (n.drillViewId !== null) {
      out.push({ x: n.x + padX, y: topY, width: 58, height: 20 });
    }
    const hasContract =
      n.verification.hasOwnContract ||
      n.contractModule !== null ||
      (n.primaryOpenId !== null && (n.primaryOpenId.startsWith("contract:") || n.primaryOpenId.startsWith("box:")));
    if (hasContract) {
      out.push({ x: n.x + n.width - padX - 44, y: topY, width: 44, height: 20 });
    }
  }
  for (const f of scene.frames) {
    if (f.drillViewId !== null) {
      out.push({ x: f.headerRect.x, y: f.headerRect.y, width: 58, height: 20 });
    }
  }
  return out;
}

export function figureDefects(scene: SpatialScene): FigureDefects {
  const labels = scene.edges.map((e) => e.labelRect).filter((r): r is Rect => r !== null);
  const nodes = scene.nodes.map((n) => [n.id, { x: n.x, y: n.y, width: n.width, height: n.height }] as const);
  const pills = pillRectsOf(scene);
  const ends = scene.edges.flatMap((e) => (e.points.length > 0 ? [e.points[e.points.length - 1]!] : []));
  return {
    labelPairs: labels.flatMap((a, i) => labels.slice(i + 1).filter((b) => intersects(a, b)).map((b) => [a, b] as const)),
    labelNodes: labels.flatMap((a) => nodes.filter(([, r]) => intersects(a, r)).map(([id, r]) => [a, id, r] as const)),
    endsInPills: ends.flatMap((p) => pills.filter((r) => holds(r, p, 2)).map((r) => [p, r] as const)),
  };
}

const EMPTY_STRUCTURE: Structure = {
  elements: new Map(),
  deployments: new Map(),
  relations: [],
  views: [],
  viewBlockRules: [],
  codeRefEntries: [],
  spec: { elementKinds: [], relationKinds: [], tags: [] },
};

const FIXTURES = join(import.meta.dirname, "..", "fixtures", "figures");

interface C4Fixture {
  readonly diagram: C4Diagram;
  readonly drills: readonly { readonly of: string; readonly kind: "view" | "box"; readonly diagram: string }[];
}

const c4Fixture = (file: string): { readonly diagram: C4Diagram; readonly drills: ReadonlyMap<string, Drill> } => {
  const f = JSON.parse(readFileSync(join(FIXTURES, file), "utf8")) as C4Fixture;
  return {
    diagram: f.diagram,
    drills: new Map(f.drills.map((d) => [d.of, { kind: d.kind, diagram: d.diagram, node: null }])),
  };
};

async function renderFixtureScene(file: string, locale: Locale): Promise<{
  readonly diagram: C4Diagram;
  readonly drills: ReadonlyMap<string, Drill>;
  readonly scene: SpatialScene;
  readonly drawing: SceneDrawing;
}> {
  const { diagram, drills } = c4Fixture(file);
  return { diagram, drills, ...(await renderDiagram(diagram, drills, locale, file.includes("deployed"))) };
}

async function renderDiagram(diagram: C4Diagram, drills: ReadonlyMap<string, Drill>, locale: Locale, isDeploy: boolean, lowerEdgeIndices: ReadonlySet<number> = new Set()): Promise<{ readonly scene: SpatialScene; readonly drawing: SceneDrawing }> {
  const scene = await projectC4Scene(locale, diagram, EMPTY_STRUCTURE, drills, {}, [], {
    level: isDeploy ? "deployment" : "L2",
    contractFqns: new Map(),
    wiringCountByFqn: new Map(),
    diagSeverityByFqn: new Map(),
    lowerEdgeIndices,
  });
  const drawing = sceneDrawing(
    {
      id: diagram.view,
      kind: isDeploy ? "deployment" : "view",
      c4Level: isDeploy ? "deployment" : "L2",
      title: diagram.title,
      description: diagram.description,
      scene,
    },
    locale,
  );
  return { scene, drawing };
}

function onCanvas(ok: Check, where: string, scene: SpatialScene, rects: readonly Rect[]): void {
  for (const r of rects) {
    ok(
      r.x >= 0 && r.y >= 0 && r.x + r.width <= scene.width && r.y + r.height <= scene.height,
      `${where}: ${JSON.stringify(r)} exceeds canvas ${scene.width}x${scene.height}`,
    );
  }
}

const gap = (r: Rect, pts: readonly Point[]): number =>
  Math.min(
    ...pts.slice(1).map((b, i) => {
      const a = pts[i]!;
      return Math.hypot(
        Math.max(0, r.x - Math.max(a.x, b.x), Math.min(a.x, b.x) - r.x - r.width),
        Math.max(0, r.y - Math.max(a.y, b.y), Math.min(a.y, b.y) - r.y - r.height),
      );
    }),
  );

const HUG = 6;
const CLEAR = 10;

function labelOwnership(ok: Check, where: string, scene: SpatialScene): void {
  const labeled = scene.edges.filter((e) => e.labelRect !== null);
  ok(labeled.length === scene.edges.length, `${where}: one label per edge (${labeled.length} / ${scene.edges.length})`);
  for (const edge of labeled) {
    const rect = edge.labelRect!;
    const own = gap(rect, edge.points);
    ok(own <= HUG + 1e-6, `${where}: edge ${edge.index} label ${JSON.stringify(rect)} is ${own.toFixed(1)} away from its own edge`);
    const close = scene.edges
      .filter((other) => other.index !== edge.index)
      .map((other) => [other.index, gap(rect, other.points)] as const)
      .filter(([, d]) => d < CLEAR);
    ok(
      close.length === 0,
      `${where}: edge ${edge.index} label ${JSON.stringify(rect)} is within ${CLEAR} of other edges: ${close.map(([id, d]) => `${id} (${d.toFixed(1)})`).join(", ")}`,
    );
  }
}

const cutsRect = (a: Point, b: Point, r: Rect): boolean => {
  if (Math.abs(a.x - b.x) < 0.5) return a.x > r.x && a.x < r.x + r.width && Math.max(a.y, b.y) > r.y && Math.min(a.y, b.y) < r.y + r.height;
  if (Math.abs(a.y - b.y) < 0.5) return a.y > r.y && a.y < r.y + r.height && Math.max(a.x, b.x) > r.x && Math.min(a.x, b.x) < r.x + r.width;
  return false;
};

function labelsOffFrames(ok: Check, where: string, scene: SpatialScene): void {
  const frames: readonly [string, Rect][] = [
    ...scene.frames.map((f): [string, Rect] => [`frame ${f.id}`, { x: f.x, y: f.y, width: f.width, height: f.height }]),
    ...scene.groups.map((g): [string, Rect] => [`group ${g.id}`, { x: g.x, y: g.y, width: g.width, height: g.height }]),
  ];
  ok(frames.length > 0, `${where}: diagram has boundary or group frames`);
  for (const edge of scene.edges) {
    if (edge.labelRect === null) continue;
    const rect = edge.labelRect;
    for (const [name, f] of frames) {
      const tl = { x: f.x, y: f.y };
      const tr = { x: f.x + f.width, y: f.y };
      const br = { x: f.x + f.width, y: f.y + f.height };
      const bl = { x: f.x, y: f.y + f.height };
      const cut = [[tl, tr], [tr, br], [br, bl], [bl, tl]].some(([a, b]) => cutsRect(a!, b!, rect));
      ok(!cut, `${where}: edge ${edge.index} label ${JSON.stringify(rect)} crosses ${name} border ${JSON.stringify(f)}`);
    }
  }
}

const ARROW_WIDTH = 9;
const CROWDED = 8;

function lineEnds(scene: SpatialScene): ReadonlyMap<string, readonly number[]> {
  const sides = new Map<string, number[]>();
  for (const edge of scene.edges) {
    const pts = edge.points;
    for (const [id, at, next] of [
      [edge.source, pts[0]!, pts[1]!],
      [edge.target, pts[pts.length - 1]!, pts[pts.length - 2]!],
    ] as const) {
      const upright = Math.abs(at.x - next.x) < 0.5;
      const key = `${id}@${upright ? "y" : "x"}=${Math.round(upright ? at.y : at.x)}`;
      sides.set(key, [...(sides.get(key) ?? []), upright ? at.x : at.y]);
    }
  }
  return sides;
}

function portSpacing(ok: Check, where: string, scene: SpatialScene): void {
  for (const [key, along] of lineEnds(scene)) {
    const sortedAlong = [...along].sort((a, b) => a - b);
    const least = Math.min(Infinity, ...sortedAlong.slice(1).map((v, i) => v - sortedAlong[i]!));
    ok(least >= ARROW_WIDTH, `${where}: ${key} minimum spacing across ${along.length} ports is ${least.toFixed(1)} (< arrow width ${ARROW_WIDTH})`);
  }
}

function linesApart(ok: Check, where: string, scene: SpatialScene): void {
  const segments = scene.edges.flatMap((edge) => edge.points.slice(1).map((b, k) => {
    const a = edge.points[k]!, upright = Math.abs(a.x - b.x) < 0.5;
    const [at, from, to] = upright ? [a.x, a.y, b.y] : [a.y, a.x, b.x];
    return { edge: edge.index, upright, at, lo: Math.min(from, to), hi: Math.max(from, to) };
  }));
  const touching = segments.flatMap((p, k) => segments.slice(k + 1)
    .filter((q) => q.edge !== p.edge && q.upright === p.upright && Math.abs(q.at - p.at) < LINE_APART && Math.min(p.hi, q.hi) - Math.max(p.lo, q.lo) >= SEEN_RUN)
    .map((q) => `${p.edge} and ${q.edge} apart by ${Math.abs(q.at - p.at)} along ${Math.min(p.hi, q.hi) - Math.max(p.lo, q.lo)}`));
  ok(touching.length === 0, `${where}: ${touching.length} parallel edge pairs too close: ${touching.join("; ")}`);
}

const crowdedSide = (ok: Check, where: string, scene: SpatialScene): void =>
  ok([...lineEnds(scene).values()].some((ends) => ends.length >= CROWDED), `${where}: diagram has a side with at least ${CROWDED} ports`);

function noDefects(ok: Check, where: string, scene: SpatialScene, drawing: SceneDrawing, edges: number, pills: number): void {
  const d = figureDefects(scene);
  const labels = scene.edges.map((e) => e.labelRect).filter((r): r is Rect => r !== null);
  const drawnDrills =
    [...drawing.cards, ...drawing.frames].filter((box) => box.drill !== null).length +
    drawing.cards.filter((card) => card.status?.tone === "contract").length;
  ok(labels.length === edges, `${where}: one label per edge (${labels.length} / ${edges})`);
  ok(pillRectsOf(scene).length === pills && drawnDrills === pills, `${where}: draws all ${pills} drill badges (got ${drawnDrills})`);
  ok(d.labelPairs.length === 0, `${where}: overlapping edge labels ${JSON.stringify(d.labelPairs)}`);
  ok(d.labelNodes.length === 0, `${where}: edge labels overlapping nodes ${JSON.stringify(d.labelNodes)}`);
  ok(d.endsInPills.length === 0, `${where}: edge endpoints landing inside drill badges ${JSON.stringify(d.endsInPills)}`);
  onCanvas(ok, where, scene, [...labels, ...scene.nodes.map(nodeVisualRect)]);
}

const near = (row: Uint8Array, at: number, [r, g, b]: readonly [number, number, number], reach: number): boolean =>
  Math.abs(row[at]! - r) <= reach && Math.abs(row[at + 1]! - g) <= reach && Math.abs(row[at + 2]! - b) <= reach;

const PATCH_COLOURS = { removed: { strong: [162, 28, 175], soft: [253, 244, 255] }, added: { strong: [14, 116, 144], soft: [236, 254, 255] } } as const;
const PATCH_SIDES = ["removed", "added"] as const;
const PATCHED_PARTS = ["frame", "card", "store", "line", "pill"] as const;

function patchedScene(part: (typeof PATCHED_PARTS)[number], patch: ScenePatch | null): SpatialScene {
  const node = (id: string, kind: "container" | "store", x: number, own: ScenePatch | null): SceneNode => ({
    id, hitId: id, elementFqn: id, contractModule: null, title: id, kind, kindLabel: kind, external: false, technology: null, description: "", tags: [], groupName: null, iconSvg: null,
    x, y: 100, width: 240, height: 120, drillViewId: null, primaryOpenId: null, childCount: 0, patch: own,
    verification: { status: "none", hasOwnContract: false, contractModule: null, poTotal: 0, poProvable: 0, poMaybe: 0, poFailed: 0, wiringModules: [], wiringPassCount: 0, wiringViolationCount: 0, wiringPendingCount: 0, diagnosticErrorCount: 0, diagnosticWarningCount: 0 },
  });
  const frame: SceneFrame = {
    id: "frame", hitId: "frame", elementFqn: "frame", title: "frame", kind: "system", kindLabel: "system", external: false, technology: null, tags: [], description: "", iconSvg: null, untrusted: false, tintIndex: 0,
    x: 20, y: 20, width: 840, height: 240, headerRect: { x: 30, y: 30, width: 200, height: 24 }, stepUpViewId: null, drillViewId: null, patch: part === "frame" ? patch : null,
  };
  const label = { x: 390, y: 140, width: 100, height: 26 };
  const edge: SceneEdge = {
    index: 0, hitId: "edge", source: "card", target: "store", label: part === "pill" ? "下单与记账" : null, relationIds: [], isLowerRefinement: false, dashed: false,
    points: part === "pill" ? [] : [{ x: 300, y: 160 }, { x: 580, y: 160 }], pathD: "", labelRect: label, labelPin: { x: 440, y: 153, shareX: 0.5, shareY: 0.5 },
    patch: part === "line" || part === "pill" ? patch : null,
  };
  return {
    width: 880, height: 280, denseEdges: false, tierBands: [], groups: [], legend: [], frames: [frame], edges: [edge],
    nodes: [node("card", "container", 60, part === "card" ? patch : null), node("store", "store", 580, part === "store" ? patch : null)],
  };
}

export const verifications: readonly VerifyCase[] = [
  {
    id: "figures-c4-geometry",
    passed: (checks) => `${checks} assertions passed: C4 logical and deployment views have non-overlapping labels, no node overlaps, ports clear of badges, all on canvas`,
    run: () =>
      guarded(async (ok) => {
        for (const file of ["uta-index.json", "uta-view.json", "uta-deployed.json"]) {
          const { diagram, drills, scene, drawing } = await renderFixtureScene(file, "zh");
          noDefects(ok, file, scene, drawing, diagram.edges.length, drills.size);
        }
      }),
  },
  {
    id: "figures-c4-label-ownership",
    passed: (checks) => `${checks} assertions passed: C4 edge labels hug their own edge and stay clear of other edges`,
    run: () =>
      guarded(async (ok) => {
        for (const file of ["dense-runtime.json", "uta-index.json", "uta-view.json", "uta-deployed.json"]) {
          const { scene } = await renderFixtureScene(file, "zh");
          labelOwnership(ok, file, scene);
        }
      }),
  },
  {
    id: "figures-c4-label-frames",
    passed: (checks) => `${checks} assertions passed: C4 edge labels stay clear of boundary and group frame borders while hugging their own edge`,
    run: () =>
      guarded(async (ok) => {
        for (const file of ["omomp-extensions.json", "uta-deployed.json"]) {
          const { scene } = await renderFixtureScene(file, "zh");
          labelsOffFrames(ok, file, scene);
          labelOwnership(ok, file, scene);
        }
      }),
  },
  {
    id: "figures-c4-port-spacing",
    passed: (checks) => `${checks} assertions passed: dense C4 views keep ports on the same side spaced by at least arrow width`,
    run: () =>
      guarded(async (ok) => {
        for (const file of ["omomp-extensions.json", "dense-runtime.json"]) {
          const { scene } = await renderFixtureScene(file, "zh");
          crowdedSide(ok, file, scene);
          portSpacing(ok, file, scene);
        }
      }),
  },
  {
    id: "figures-c4-line-spacing",
    passed: (checks) => `${checks} assertions passed: dense C4 views keep parallel edge segments at least ${LINE_APART}px apart`,
    run: () =>
      guarded(async (ok) => {
        for (const file of ["omomp-extensions.json", "dense-runtime.json", "omomp-containers.json"]) linesApart(ok, file, (await renderFixtureScene(file, "zh")).scene);
      }),
  },
  {
    id: "figures-c4-port-spacing-grown",
    passed: (checks) => `${checks} assertions passed: C4 hub with 28 ports grows side so ports remain separated by at least arrow width`,
    run: () =>
      guarded(async (ok) => {
        const { scene } = await renderFixtureScene("port-hub.json", "zh");
        crowdedSide(ok, "port-hub.json", scene);
        portSpacing(ok, "port-hub.json", scene);
      }),
  },
  {
    id: "figures-c4-placement-unroutable",
    passed: (checks) => `${checks} assertions passed: C4 layout picks routable placement with non-overlapping labels and nodes`,
    run: () =>
      guarded(async (ok) => {
        const { diagram, drills, scene, drawing } = await renderFixtureScene("omomp-containers.json", "zh");
        noDefects(ok, "omomp-containers.json", scene, drawing, diagram.edges.length, drills.size);
      }),
  },
  {
    id: "figures-boundary-legend",
    passed: (checks) => `${checks} assertions passed: tagged boundary frames in logical views appear as Boundary (not Deployment Node) in legend`,
    run: () =>
      guarded(async (ok) => {
        const { diagram, drills } = c4Fixture("uta-view.json");
        const tagged: C4Diagram = { ...diagram, nodes: diagram.nodes.map((n) => (n.boundary ? { ...n, tags: ["business"] } : n)) };
        for (const [locale, wanted, wrong] of [["zh", "边界 #business", "部署节点"], ["en", "Boundary #business", "Deployment Node"]] as const) {
          const legend = legendTexts((await renderDiagram(tagged, drills, locale, false)).drawing);
          ok(legend.includes(wanted), `legend missing '${wanted}': ${legend.join(" | ")}`);
          ok(!legend.some((text) => text.includes(wrong)), `logical view legend must not contain '${wrong}': ${legend.join(" | ")}`);
        }
      }),
  },
  {
    id: "figures-c4-hub-width",
    passed: (checks) => `${checks} assertions passed: 11-port hub keeps exact portRoom width while preserving label ownership and port spacing`,
    run: () =>
      guarded(async (ok) => {
        const { scene } = await renderFixtureScene("context-hub.json", "zh");
        const hub = scene.nodes.find((n) => n.id === "omomp");
        ok(hub?.width === portRoom(11), `omomp width ${hub?.width}, expected ${portRoom(11)} for 11 ports`);
        labelOwnership(ok, "context-hub.json", scene);
        portSpacing(ok, "context-hub.json", scene);
      }),
  },
  {
    id: "figures-label-drawn-size",
    passed: (checks) => `${checks} assertions passed: exported PNG and interactive page draw edge labels within layout rects and maintain edge clearance (zh and en)`,
    run: () =>
      guarded(async (ok) => {
        const { diagram, drills } = c4Fixture("context-hub.json");
        const lower = new Set(diagram.edges.map((_, index) => index));
        const relabelled = (label: string): C4Diagram => ({ ...diagram, edges: diagram.edges.map((edge, index) => (index % 2 === 0 ? { ...edge, label } : edge)) });
        const drawings: readonly { readonly diagram: C4Diagram; readonly locale: Locale; readonly lower: ReadonlySet<number> }[] = [
          { diagram, locale: "zh", lower: new Set() },
          { diagram: relabelled("查看面板并重启全部 subagents"), locale: "zh", lower },
          { diagram: relabelled("Synchronizes configuration"), locale: "en", lower },
          { diagram: relabelled("[...]"), locale: "zh", lower },
        ];
        const out = scratchDir("ssot-label-size-"), browser = await testBrowser();
        try {
          for (const [k, { diagram, locale, lower }] of drawings.entries()) {
            const { scene, drawing } = await renderDiagram(diagram, drills, locale, false, lower);
            labelOwnership(ok, `context-hub.json #${k + 1}`, scene);
            const fits = (surface: string, drawn: readonly (Rect & { readonly edge: number })[]): void => {
              ok(drawn.length === scene.edges.length, `${surface} drew all ${scene.edges.length} labels (got ${drawn.length})`);
              for (const pill of drawn) {
                const edge = scene.edges[pill.edge]!, rect = edge.labelRect!;
                ok(pill.width <= rect.width + 0.5 && pill.height <= rect.height + 2, `${surface} label '${edge.label}' drawn as ${pill.width}x${pill.height}, layout gave ${rect.width}x${rect.height}`);
                const own = gap(pill, edge.points);
                const other = Math.min(...scene.edges.filter((e) => e.index !== pill.edge).map((e) => gap(pill, e.points)));
                ok(own <= HUG + 0.5, `${surface} label '${edge.label}' is ${own.toFixed(1)} away from own edge`);
                ok(other >= CLEAR - 0.5, `${surface} label '${edge.label}' is ${other.toFixed(1)} from another edge (< ${CLEAR})`);
              }
            };
            fits("PNG", (await drawPng(drawing, join(out, `${k}.png`))).pills);
            const shown: SiteDiagram = { id: diagram.view, file: "", kind: "view", c4Level: "L2", title: diagram.title, description: diagram.description, parent: null, scene, projection: { kind: "c4", diagram }, nodes: [], edges: [] };
            const viewer = projectViewer(diagram.title, [shown], { kind: "ok", diagnostics: 0 }, null, null, (t) => t, locale);
            const page = await browser.newPage({ viewport: { width: scene.width, height: scene.height } });
            try {
              await page.setContent(viewer.html, { waitUntil: "load" });
              await page.locator(".wb-edge-pill").first().waitFor({ state: "attached" });
              fits("interactive", await page.locator(".wb-edge-pill").evaluateAll((els) => {
                const stage = document.querySelector("#stage")!, origin = stage.getBoundingClientRect(), scale = new DOMMatrix(getComputedStyle(stage).transform).a;
                return els.map((el) => {
                  const box = el.getBoundingClientRect();
                  return { edge: Number(el.getAttribute("data-edge")), x: (box.x - origin.x) / scale, y: (box.y - origin.y) / scale, width: box.width / scale, height: box.height / scale };
                });
              }));
            } finally {
              await page.close();
            }
          }
        } finally {
          rmSync(out, { recursive: true, force: true });
        }
      }),
  },
  {
    id: "figures-large-export",
    passed: (checks) => `${checks} assertions passed: 13568x12000 large PNG export renders bottom legend pixels`,
    run: () =>
      guarded(async (ok) => {
        const { diagram, scene } = await renderFixtureScene("context-hub.json", "zh");
        const width = 6784, height = 6000, tiles = Math.floor(width / 300) * Math.floor(height / 160);
        const nodes = Array.from({ length: tiles }, (_, k) => {
          const column = k % Math.floor(width / 300), row = Math.floor(k / Math.floor(width / 300));
          return { ...scene.nodes[k % scene.nodes.length]!, id: `tile${k}`, x: 20 + column * 300, y: 20 + row * 160 };
        });
        const drawing = sceneDrawing({ id: diagram.view, kind: "view", c4Level: "L2", title: diagram.title, description: diagram.description, scene: { ...scene, width, height, nodes, edges: [] } }, "zh");
        const out = scratchDir("ssot-large-export-"), target = join(out, "large.png");
        try {
          const drawn = await drawPng(drawing, target);
          let dark = 0;
          const size = await readPng(target, (y, row, channels) => {
            if (y >= drawn.height - 100) for (let at = 0; at < row.length; at += channels) if (row[at]! < 120) dark++;
          });
          ok(size.width === 2 * width && size.height >= 2 * height, `exported dimensions ${size.width}x${size.height}`);
          ok(size.width === drawn.width && size.height === drawn.height, `file size ${size.width}x${size.height} matches reported ${drawn.width}x${drawn.height}`);
          ok(dark > 0, "bottom 100 rows have no dark text pixels; legend was not drawn");
        } finally {
          rmSync(out, { recursive: true, force: true });
        }
      }),
  },
  {
    id: "figures-patch-colours",
    passed: (checks) => `${checks} assertions passed: exported PNG renders removed/added patch colors on frames, cards, stores, edges, and labels and omits them when unpatched`,
    run: () =>
      guarded(async (ok) => {
        const out = scratchDir("ssot-patch-colours-");
        try {
          await Promise.all(PATCHED_PARTS.flatMap((part) => [...PATCH_SIDES, null].map(async (patch) => {
            const target = join(out, `${part}-${patch ?? "plain"}.png`);
            await drawPng(sceneDrawing({ id: "patched", kind: "view", c4Level: "L2", title: "patched", description: "", scene: patchedScene(part, patch) }, "zh"), target);
            const strong = { removed: 0, added: 0 }, soft = { removed: 0, added: 0 };
            await readPng(target, (_, row, channels) => {
              for (let at = 0; at < row.length; at += channels) {
                for (const side of PATCH_SIDES) {
                  if (near(row, at, PATCH_COLOURS[side].strong, 24)) strong[side]++;
                  if (near(row, at, PATCH_COLOURS[side].soft, 0)) soft[side]++;
                }
              }
            });
            for (const side of PATCH_SIDES) {
              ok(strong[side] > 0 === (patch === side), `${part} marked ${patch}: ${side} stroke/text pixel count is ${strong[side]}`);
              if (part === "frame" || part === "card") ok(soft[side] > 0 === (patch === side), `${part} marked ${patch}: ${side} fill pixel count is ${soft[side]}`);
            }
          })));
        } finally {
          rmSync(out, { recursive: true, force: true });
        }
      }),
  },
  {
    id: "figures-too-large",
    passed: (checks) => `${checks} assertions passed: unplaceable edge label reports diagram too large, names the edge, and includes remedy`,
    run: () =>
      guarded(async (ok) => {
        const boxes = ["shop", "bank"].map((id) => ({ kind: "node", id, layout: id, shift: [0, 0], size: [200, 100] }) as const);
        const root = {
          id: "root",
          layoutOptions: { "elk.algorithm": "layered", "elk.direction": "DOWN" },
          children: boxes.map(({ id }) => ({ id, width: 200, height: 100, layoutOptions: {} })),
          edges: [{ id: "edge0", sources: ["shop"], targets: ["bank"] }],
        };
        const failure = await bestLayout(() => [root], () => ({ boxes, headers: [], edges: [[0, 1]] }), [{ width: 100_000, height: 26 }], { edge: () => "shop -> bank", remedy: "Edit .c4" }).then(
          () => null,
          (error: unknown) => (error instanceof Error ? error.message : String(error)),
        );
        ok(failure === "diagram too large: label for edge shop -> bank does not fit. Edit .c4", `got error: ${failure}`);
      }),
  },
  {
    id: "figures-render-stream",
    passed: (checks) => `${checks} assertions passed: ssot render streams each view line only after PNG IEND is flushed, in view order`,
    run: () =>
      guarded(async (ok) => {
        const out = scratchDir("ssot-render-stream-");
        try {
          const proc = launch(ssotCommand(["render", join(import.meta.dirname, "..", "base"), "--out", out]), { env: { ...process.env, SSOT_NO_CACHE: "1" } });
          const stderr = textOf(proc.stderr);
          let text = "", listed = 0;
          proc.stdout.setEncoding("utf8");
          for await (const chunk of proc.stdout) {
            text += chunk;
            const lines = text.split("\n").slice(0, -1);
            for (const line of lines.slice(listed)) {
              const png = readFileSync(line.split("\t")[0]!);
              ok(png.toString("latin1", png.length - 8, png.length - 4) === "IEND", `file incomplete when '${line}' was printed`);
            }
            listed = lines.length;
          }
          ok((await proc.exited) === 0, `render exits 0: ${await stderr}`);
          ok(text.trim().split("\n").map((line) => line.split("\t")[1]).join(" ") === "index shopLayer deployed", `listed in view order: ${text}`);
        } finally {
          rmSync(out, { recursive: true, force: true });
        }
      }),
  },
  {
    id: "figures-deploy-legend",
    passed: (checks) => `${checks} assertions passed: deployment legend lists machine, trustZone, externalParty, and tagged nodes cleanly in zh and en without language mixing`,
    run: () =>
      guarded(async (ok) => {
        const zhPage = await renderFixtureScene("uta-deployed.json", "zh");
        const enPage = await renderFixtureScene("uta-deployed.json", "en");
        const zh = legendTexts(zhPage.drawing);
        const en = legendTexts(enPage.drawing);
        for (const kind of ["machine", "trustZone", "externalParty"]) {
          ok(zh.includes(`部署节点: ${kind}`), `zh legend missing deployment node ${kind}: ${zh.join(" | ")}`);
          ok(en.includes(`Deployment Node: ${kind}`), `en legend missing deployment node ${kind}: ${en.join(" | ")}`);
        }
        ok(zh.includes("部署节点 #untrusted"), `zh legend missing tagged deployment node: ${zh.join(" | ")}`);
        ok(en.includes("Deployment Node #untrusted"), `en legend missing tagged deployment node: ${en.join(" | ")}`);
        ok(!zh.some((t) => /Deployment Node|Container|External/.test(t)), `zh legend mixes English notation: ${zh.join(" | ")}`);
        ok(!en.some((t) => /[\u4e00-\u9fff]/.test(t)), `en legend mixes Chinese: ${en.join(" | ")}`);
        ok(en.includes("Container") && en.includes("External Software System"), `en legend element notation: ${en.join(" | ")}`);
        ok(zhPage.drawing.frames.some((f) => f.note?.includes("运行 UTA 全部本地容器与数据存储的单台主机") === true), "deployment frame header should display node description");
      }),
  },
  {
    id: "figures-wiring-arrow",
    passed: (checks) => `${checks} assertions passed: wiring contract jump icons bind to the preceding character with a non-breaking space`,
    run: () =>
      guarded(async (ok) => {
        const site = await buildSite(join(import.meta.dirname, "..", "base", "structure"), "zh");
        ok(site.kind === "ok", site.kind === "ok" ? "" : site.diagnostics.map(format).join("\n"));
        if (site.kind !== "ok") return;
        const viewer = projectViewer("base", site.diagrams, { kind: "ok", diagnostics: 0 }, site.workbench, null, (t) => t, "zh");
        const page = await (await testBrowser()).newPage({ viewport: { width: 1280, height: 820 } });
        try {
          await page.setContent(viewer.html, { waitUntil: "domcontentloaded" });
          await page.evaluate(() => {
            location.hash = "#/wiring%3Aflow";
          });
          await page.waitForSelector("#sheet-host .step-call.drill-link");
          const links = await page.locator("#sheet-host .step-call.drill-link, #sheet-host .step-read.drill-link").evaluateAll((els) =>
            els.map((el) => el.innerHTML),
          );
          ok(links.length > 0, "page contains contract jump links");
          ok(
            links.every((inner) => /(&nbsp;|\u00a0)<svg\b/.test(inner)),
            `all ${links.length} contract jump links bind icon with nbsp: ${JSON.stringify(links)}`,
          );
        } finally {
          await page.close();
        }
      }),
  },
];
