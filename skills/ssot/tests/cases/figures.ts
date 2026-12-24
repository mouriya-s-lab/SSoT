import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Structure } from "../../scripts/src/compile/likec4";
import { format } from "../../scripts/src/diag";
import { acquireRenderPage, acquireSharedBrowser, loadDiagramTools, releaseRenderPage } from "../../scripts/src/install";
import type { Locale } from "../../scripts/src/locale";
import type { C4Diagram } from "../../scripts/src/render/c4";
import type { Drill } from "../../scripts/src/render/drill";
import { type Point, type Rect, portRoom } from "../../scripts/src/render/route";
import { projectC4Scene } from "../../scripts/src/render/scene";
import { type SiteDiagram, buildSite } from "../../scripts/src/site";
import { projectViewer } from "../../scripts/src/viewer";
import { renderStaticScenePage, screenshotSceneOnPage } from "../../scripts/src/viewer/static-scene";
import type { SpatialScene } from "../../scripts/src/viewer/types";
import { scratchDir } from "../git-scratch";
import { type Check, type VerifyCase, guarded } from "../verdict";

export const intersects = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

export const holds = (r: Rect, p: Point, pad = 0): boolean =>
  p.x >= r.x - pad && p.x <= r.x + r.width + pad && p.y >= r.y - pad && p.y <= r.y + r.height + pad;

export const legendTexts = (html: string): string[] =>
  [...html.matchAll(/<span class="static-legend-label">([^<]*)<\/span>/g)].map((m) =>
    m[1]!
      .replaceAll("&amp;", "&")
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&quot;", '"'),
  );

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

const FIXTURES = join(import.meta.dir, "..", "fixtures", "figures");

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
  readonly html: string;
}> {
  const { diagram, drills } = c4Fixture(file);
  return { diagram, drills, ...(await renderDiagram(diagram, drills, locale, file.includes("deployed"))) };
}

async function renderDiagram(diagram: C4Diagram, drills: ReadonlyMap<string, Drill>, locale: Locale, isDeploy: boolean, lowerEdgeIndices: ReadonlySet<number> = new Set()): Promise<{ readonly scene: SpatialScene; readonly html: string }> {
  const scene = await projectC4Scene(locale, diagram, EMPTY_STRUCTURE, drills, {}, [], {
    level: isDeploy ? "deployment" : "L2",
    contractFqns: new Map(),
    wiringCountByFqn: new Map(),
    diagSeverityByFqn: new Map(),
    lowerEdgeIndices,
  });
  const page = renderStaticScenePage(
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
  return { scene, html: page.html };
}

function onCanvas(ok: Check, where: string, scene: SpatialScene, rects: readonly Rect[]): void {
  for (const r of rects) {
    ok(
      r.x >= 0 && r.y >= 0 && r.x + r.width <= scene.width && r.y + r.height <= scene.height,
      `${where}：${JSON.stringify(r)} 越出画布 ${scene.width}×${scene.height}`,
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
  ok(labeled.length === scene.edges.length, `${where}：每条连线一个标签（${labeled.length} / ${scene.edges.length}）`);
  for (const edge of labeled) {
    const rect = edge.labelRect!;
    const own = gap(rect, edge.points);
    ok(own <= HUG + 1e-6, `${where}：连线 ${edge.index} 的标签 ${JSON.stringify(rect)} 离自身连线 ${own.toFixed(1)}，没有贴着自身连线`);
    const close = scene.edges
      .filter((other) => other.index !== edge.index)
      .map((other) => [other.index, gap(rect, other.points)] as const)
      .filter(([, d]) => d < CLEAR);
    ok(
      close.length === 0,
      `${where}：连线 ${edge.index} 的标签 ${JSON.stringify(rect)} 离其他连线不足 ${CLEAR}：${close.map(([id, d]) => `${id}（${d.toFixed(1)}）`).join("、")}`,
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
    ...scene.frames.map((f): [string, Rect] => [`边界 ${f.id}`, { x: f.x, y: f.y, width: f.width, height: f.height }]),
    ...scene.groups.map((g): [string, Rect] => [`分组 ${g.id}`, { x: g.x, y: g.y, width: g.width, height: g.height }]),
  ];
  ok(frames.length > 0, `${where}：图上有边界框或分组框`);
  for (const edge of scene.edges) {
    if (edge.labelRect === null) continue;
    const rect = edge.labelRect;
    for (const [name, f] of frames) {
      const tl = { x: f.x, y: f.y };
      const tr = { x: f.x + f.width, y: f.y };
      const br = { x: f.x + f.width, y: f.y + f.height };
      const bl = { x: f.x, y: f.y + f.height };
      const cut = [[tl, tr], [tr, br], [br, bl], [bl, tl]].some(([a, b]) => cutsRect(a!, b!, rect));
      ok(!cut, `${where}：连线 ${edge.index} 的标签 ${JSON.stringify(rect)} 压在${name} ${JSON.stringify(f)} 的框线上`);
    }
  }
}

const ARROW_WIDTH = 9;
const CROWDED = 8;

function portSpacing(ok: Check, where: string, scene: SpatialScene): void {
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
  ok([...sides.values()].some((v) => v.length >= CROWDED), `${where}：图上有线头不少于 ${CROWDED} 个的框边`);
  for (const [key, along] of sides) {
    const sortedAlong = [...along].sort((a, b) => a - b);
    const least = Math.min(Infinity, ...sortedAlong.slice(1).map((v, i) => v - sortedAlong[i]!));
    ok(least >= ARROW_WIDTH, `${where}：${key} 的 ${along.length} 个线头最小间距 ${least.toFixed(1)}，小于箭头宽度 ${ARROW_WIDTH}`);
  }
}

const startRender = (out: string, env: Readonly<Record<string, string>>) =>
  Bun.spawn(["bun", join(import.meta.dir, "..", "..", "scripts", "ssot.ts"), "render", join(import.meta.dir, "..", "base"), "--out", out], { stdout: "pipe", stderr: "pipe", env: { ...process.env, SSOT_CACHE_DIR: "", SSOT_NO_CACHE: "", ...env } });

async function renderedIndex(out: string, env: Readonly<Record<string, string>>): Promise<string> {
  const proc = startRender(out, env);
  const [, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  if ((await proc.exited) !== 0) throw new Error(err);
  return new Bun.CryptoHasher("sha256").update(readFileSync(join(out, "index.png"))).digest("hex");
}

const layoutsIn = (dir: string): string[] => existsSync(dir) ? readdirSync(dir).filter((name) => name.startsWith("labels-")).sort() : [];

function moveStoredLabels(path: string): void {
  const stored = JSON.parse(readFileSync(path, "utf8")) as { readonly seating: { readonly labels?: readonly (Rect | null)[] } };
  const labels = stored.seating.labels?.map((r) => (r === null ? null : { ...r, y: r.y + 40 }));
  writeFileSync(path, JSON.stringify({ ...stored, seating: { ...stored.seating, labels } }));
}

function noDefects(ok: Check, where: string, scene: SpatialScene, html: string, edges: number, pills: number): void {
  const d = figureDefects(scene);
  const labels = scene.edges.map((e) => e.labelRect).filter((r): r is Rect => r !== null);
  const stageHtml = html.split('<footer class="static-legend">')[0] ?? html;
  const drawnDrills =
    (stageHtml.match(/class="wb-node-drill"/g)?.length ?? 0) +
    (stageHtml.match(/class="wb-node-status is-contract"/g)?.length ?? 0);
  ok(labels.length === edges, `${where}：每条连线一个标签（${labels.length} / ${edges}）`);
  ok(pillRectsOf(scene).length === pills && drawnDrills === pills, `${where}：画出全部 ${pills} 个下钻标注（实得 ${drawnDrills}）`);
  ok(d.labelPairs.length === 0, `${where}：边标签互相重叠 ${JSON.stringify(d.labelPairs)}`);
  ok(d.labelNodes.length === 0, `${where}：边标签压住节点 ${JSON.stringify(d.labelNodes)}`);
  ok(d.endsInPills.length === 0, `${where}：线头落进下钻标注 ${JSON.stringify(d.endsInPills)}`);
  onCanvas(ok, where, scene, [...labels, ...scene.nodes.map(nodeVisualRect)]);
}

export const verifications: readonly VerifyCase[] = [
  {
    id: "figures-c4-geometry",
    passed: (checks) => `${checks} 项 C4 逻辑与部署视图（index、utaView、deployed）边标签两两不重叠、不压节点、线头避开下钻标注且不越出画布断言通过`,
    run: () =>
      guarded(async (ok) => {
        for (const file of ["uta-index.json", "uta-view.json", "uta-deployed.json"]) {
          const { diagram, drills, scene, html } = await renderFixtureScene(file, "zh");
          noDefects(ok, file, scene, html, diagram.edges.length, drills.size);
        }
      }),
  },
  {
    id: "figures-c4-label-ownership",
    passed: (checks) => `${checks} 项 C4 视图（含连线密集的运行时视图）每个边标签贴着自身连线、与其他连线保持间距断言通过`,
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
    passed: (checks) => `${checks} 项 C4 逻辑与部署视图（含 51 条连线的扩展视图）边标签不压边界框与分组框的框线、贴着自身连线且与其他连线保持间距断言通过`,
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
    passed: (checks) => `${checks} 项 C4 视图（含 51 条连线的扩展视图与连线密集的运行时视图）同一框边上的线头互不重合、相邻线头间距不小于箭头宽度断言通过`,
    run: () =>
      guarded(async (ok) => {
        for (const file of ["omomp-extensions.json", "dense-runtime.json"]) {
          const { scene } = await renderFixtureScene(file, "zh");
          portSpacing(ok, file, scene);
        }
      }),
  },
  {
    id: "figures-c4-port-spacing-grown",
    passed: (checks) => `${checks} 项 C4 视图（一个调度中枢与并排边界里的 28 个接入器相连，同一框边上的线头多到按原框边放不下）同一框边上的线头互不重合、相邻线头间距不小于箭头宽度断言通过`,
    run: () =>
      guarded(async (ok) => {
        const { scene } = await renderFixtureScene("port-hub.json", "zh");
        portSpacing(ok, "port-hub.json", scene);
      }),
  },
  {
    id: "figures-c4-placement-unroutable",
    passed: (checks) => `${checks} 项 C4 视图（有的摆法走不通连线）改用走得通的摆法画出全部连线、边标签两两不重叠且不压节点断言通过`,
    run: () =>
      guarded(async (ok) => {
        const { diagram, drills, scene, html } = await renderFixtureScene("omomp-containers.json", "zh");
        noDefects(ok, "omomp-containers.json", scene, html, diagram.edges.length, drills.size);
      }),
  },
  {
    id: "figures-boundary-legend",
    passed: (checks) => `${checks} 项逻辑视图里带标签的边界框在图例中写作边界而非部署节点断言通过`,
    run: () =>
      guarded(async (ok) => {
        const { diagram, drills } = c4Fixture("uta-view.json");
        const tagged: C4Diagram = { ...diagram, nodes: diagram.nodes.map((n) => (n.boundary ? { ...n, tags: ["business"] } : n)) };
        for (const [locale, wanted, wrong] of [["zh", "边界 #business", "部署节点"], ["en", "Boundary #business", "Deployment Node"]] as const) {
          const legend = legendTexts((await renderDiagram(tagged, drills, locale, false)).html);
          ok(legend.includes(wanted), `图例缺「${wanted}」：${legend.join(" | ")}`);
          ok(!legend.some((text) => text.includes(wrong)), `逻辑视图图例出现「${wrong}」：${legend.join(" | ")}`);
        }
      }),
  },
  {
    id: "figures-c4-hub-width",
    passed: (checks) => `${checks} 项 C4 视图（一个系统连 11 个宿主）标签挡住线头时框不加宽、标签仍贴着自身连线且与其他连线保持间距断言通过`,
    run: () =>
      guarded(async (ok) => {
        const { scene } = await renderFixtureScene("context-hub.json", "zh");
        const hub = scene.nodes.find((n) => n.id === "omomp");
        ok(hub?.width === portRoom(11), `omomp 框宽 ${hub?.width}，应等于 11 个线头所需的 ${portRoom(11)}`);
        labelOwnership(ok, "context-hub.json", scene);
        portSpacing(ok, "context-hub.json", scene);
      }),
  },
  {
    id: "figures-label-drawn-size",
    passed: (checks) => `${checks} 项导出图与交互页在浏览器里画出的边标签不超出布局给它的位置、贴着自身连线且与其他连线保持间距（含画布右缘与带「下层」角标的标签，中英文）断言通过`,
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
        const shared = process.env.SSOT_SHARE_BROWSER === "1";
        const browser = shared ? await acquireSharedBrowser() : await (await loadDiagramTools()).chromium.launch();
        try {
          for (const [k, { diagram, locale, lower }] of drawings.entries()) {
            const { scene, html } = await renderDiagram(diagram, drills, locale, false, lower);
            labelOwnership(ok, `context-hub.json 第 ${k + 1} 张`, scene);
            const shown: SiteDiagram = { id: diagram.view, file: "", kind: "view", c4Level: "L2", title: diagram.title, description: diagram.description, parent: null, scene, projection: { kind: "c4", diagram }, nodes: [], edges: [] };
            const viewer = projectViewer(diagram.title, [shown], { kind: "ok", diagnostics: 0 }, null, null, (t) => t, locale);
            for (const [surface, content] of [["导出图", html], ["交互页", viewer.html]] as const) {
              const page = await browser.newPage({ viewport: { width: scene.width, height: scene.height } });
              try {
                await page.setContent(content, { waitUntil: "load" });
                await page.locator(".wb-edge-pill").first().waitFor({ state: "attached" });
                const drawn = await page.locator(".wb-edge-pill").evaluateAll((els) => {
                  const stage = document.querySelector("#stage")!, origin = stage.getBoundingClientRect(), scale = new DOMMatrix(getComputedStyle(stage).transform).a;
                  return els.map((el) => {
                    const box = el.getBoundingClientRect();
                    return { index: Number(el.getAttribute("data-edge")), x: (box.x - origin.x) / scale, y: (box.y - origin.y) / scale, width: box.width / scale, height: box.height / scale, text: el.textContent };
                  });
                });
                ok(drawn.length === scene.edges.length, `${surface}画出全部 ${scene.edges.length} 个标签（实得 ${drawn.length}）`);
                for (const pill of drawn) {
                  const rect = scene.edges[pill.index]!.labelRect!;
                  ok(pill.width <= rect.width + 0.5 && pill.height <= rect.height + 2, `${surface}的标签「${pill.text}」画成 ${pill.width}×${pill.height}，布局给的是 ${rect.width}×${rect.height}`);
                  const own = gap(pill, scene.edges[pill.index]!.points);
                  const other = Math.min(...scene.edges.filter((e) => e.index !== pill.index).map((e) => gap(pill, e.points)));
                  ok(own <= HUG + 0.5, `${surface}的标签「${pill.text}」离自身连线 ${own.toFixed(1)}，没有贴着自身连线`);
                  ok(other >= CLEAR - 0.5, `${surface}的标签「${pill.text}」离其他连线 ${other.toFixed(1)}，不足 ${CLEAR}`);
                }
              } finally {
                await page.close();
              }
            }
          }
        } finally {
          if (!shared) await browser.close();
        }
      }),
  },
  {
    id: "figures-large-export",
    passed: (checks) => `${checks} 项 13568×12000 像素的大图导出后底部图例仍有内容断言通过`,
    run: () =>
      guarded(async (ok) => {
        const { diagram, scene } = await renderFixtureScene("context-hub.json", "zh");
        const width = 6784, height = 6000, tiles = Math.floor(width / 300) * Math.floor(height / 160);
        const nodes = Array.from({ length: tiles }, (_, k) => {
          const column = k % Math.floor(width / 300), row = Math.floor(k / Math.floor(width / 300));
          return { ...scene.nodes[k % scene.nodes.length]!, id: `tile${k}`, x: 20 + column * 300, y: 20 + row * 160 };
        });
        const rendered = renderStaticScenePage({ id: diagram.view, kind: "view", c4Level: "L2", title: diagram.title, description: diagram.description, scene: { ...scene, width, height, nodes, edges: [] } }, "zh");
        const out = scratchDir("ssot-large-export-"), target = join(out, "large.png");
        const page = await acquireRenderPage();
        try {
          await screenshotSceneOnPage(page, rendered, target);
          await page.setContent("<!DOCTYPE html>");
          const dark = await page.evaluate(async (base64) => {
            const blob = await (await fetch(`data:image/png;base64,${base64}`)).blob();
            const full = await createImageBitmap(blob), rows = 100;
            const canvas = new OffscreenCanvas(full.width, rows), draw = canvas.getContext("2d")!;
            draw.drawImage(full, 0, full.height - rows, full.width, rows, 0, 0, full.width, rows);
            const { data } = draw.getImageData(0, 0, full.width, rows);
            let count = 0;
            for (let k = 0; k < data.length; k += 4) if (data[k]! < 120) count++;
            return { count, width: full.width, height: full.height };
          }, readFileSync(target).toString("base64"));
          ok(dark.width === 2 * width && dark.height >= 2 * height, `导出尺寸 ${dark.width}×${dark.height}`);
          ok(dark.count > 0, `最底部 100 行没有任何文字像素，图例没有画出`);
        } finally {
          releaseRenderPage(page);
          rmSync(out, { recursive: true, force: true });
        }
      }),
  },
  {
    id: "figures-layout-cache",
    passed: (checks) => `${checks} 项 ssot render 默认把布局结果写入用户缓存目录、再次渲染直接取用、SSOT_NO_CACHE=1 时不读不写断言通过`,
    run: () =>
      guarded(async (ok) => {
        const home = scratchDir("ssot-layout-cache-"), out = join(home, "png"), dir = join(home, "ssot", "layout");
        try {
          const uncached = await renderedIndex(out, { XDG_CACHE_HOME: home, SSOT_NO_CACHE: "1" });
          ok(!existsSync(dir), "SSOT_NO_CACHE=1 时不写缓存");
          ok((await renderedIndex(out, { XDG_CACHE_HOME: home })) === uncached, "写缓存的一次与不开缓存画出同一张图");
          const stored = layoutsIn(dir);
          ok(stored.length > 0, "默认写入布局结果");
          for (const name of stored) moveStoredLabels(join(dir, name));
          ok((await renderedIndex(out, { XDG_CACHE_HOME: home })) !== uncached, "再次渲染画出的是缓存里的标签位置");
          ok(layoutsIn(dir).join() === stored.join(), "再次渲染没有写出新的布局结果");
          ok((await renderedIndex(out, { XDG_CACHE_HOME: home, SSOT_NO_CACHE: "1" })) === uncached, "SSOT_NO_CACHE=1 时不读缓存");
        } finally {
          rmSync(home, { recursive: true, force: true });
        }
      }),
  },
  {
    id: "figures-render-stream",
    passed: (checks) => `${checks} 项 ssot render 每画完一张就写出并列出该图、不等其余视图断言通过`,
    run: () =>
      guarded(async (ok) => {
        const home = scratchDir("ssot-render-stream-"), out = join(home, "png"), dir = join(home, "ssot", "layout");
        try {
          const proc = startRender(out, { XDG_CACHE_HOME: home });
          const stderr = new Response(proc.stderr).text(), decoder = new TextDecoder();
          let text = "", listed = 0;
          const present: string[][] = [], laidOut: number[] = [];
          for await (const chunk of proc.stdout) {
            text += decoder.decode(chunk, { stream: true });
            const lines = text.split("\n").length - 1;
            if (lines > listed) {
              present.push(readdirSync(out).sort());
              laidOut.push(layoutsIn(dir).length);
            }
            listed = lines;
          }
          ok((await proc.exited) === 0, `render 以 0 退出：${await stderr}`);
          ok(present[0]?.includes("index.png") === true, `列出 index 时 index.png 已写出：${JSON.stringify(present)}`);
          ok(present[0]?.includes("deployed.png") === false, `列出 index 时最后一张 deployed.png 尚未画出：${JSON.stringify(present)}`);
          ok(laidOut[0]! < layoutsIn(dir).length, `列出 index 时其余视图尚未算完布局：${laidOut.join("、")} / ${layoutsIn(dir).length}`);
          ok(text.trim().split("\n").map((line) => line.split("\t")[1]).join(" ") === "index shopLayer deployed", `按视图顺序列出：${text}`);
        } finally {
          rmSync(home, { recursive: true, force: true });
        }
      }),
  },
  {
    id: "figures-deploy-legend",
    passed: (checks) => `${checks} 项部署视图图例按种类列出 machine、trustZone 与 externalParty、带标签的部署节点仍写作部署节点，框头展示部署节点说明，中文图例不混英文、英文图例保持英文断言通过`,
    run: () =>
      guarded(async (ok) => {
        const zhPage = await renderFixtureScene("uta-deployed.json", "zh");
        const enPage = await renderFixtureScene("uta-deployed.json", "en");
        const zh = legendTexts(zhPage.html);
        const en = legendTexts(enPage.html);
        for (const kind of ["machine", "trustZone", "externalParty"]) {
          ok(zh.includes(`部署节点: ${kind}`), `中文图例缺部署节点 ${kind}：${zh.join(" | ")}`);
          ok(en.includes(`Deployment Node: ${kind}`), `英文图例缺部署节点 ${kind}：${en.join(" | ")}`);
        }
        ok(zh.includes("部署节点 #untrusted"), `中文图例缺带标签的部署节点：${zh.join(" | ")}`);
        ok(en.includes("Deployment Node #untrusted"), `英文图例缺带标签的部署节点：${en.join(" | ")}`);
        ok(!zh.some((t) => /Deployment Node|Container|External/.test(t)), `中文图例混入英文记法：${zh.join(" | ")}`);
        ok(!en.some((t) => /[\u4e00-\u9fff]/.test(t)), `英文图例混入中文：${en.join(" | ")}`);
        ok(en.includes("Container") && en.includes("External Software System"), `英文图例的元素记法：${en.join(" | ")}`);
        ok(zhPage.html.includes("运行 UTA 全部本地容器与数据存储的单台主机"), "部署节点框头应展示部署位置说明");
      }),
  },
  {
    id: "figures-wiring-arrow",
    passed: (checks) => `${checks} 项接线总览里契约外跳图标与前一字以不换行空格相连断言通过`,
    run: () =>
      guarded(async (ok) => {
        const site = await buildSite(join(import.meta.dir, "..", "base", "structure"), "zh");
        ok(site.kind === "ok", site.kind === "ok" ? "" : site.diagnostics.map(format).join("\n"));
        if (site.kind !== "ok") return;
        const viewer = projectViewer("base", site.diagrams, { kind: "ok", diagnostics: 0 }, site.workbench, null, (t) => t, "zh");
        const shared = process.env.SSOT_SHARE_BROWSER === "1";
        const browser = shared ? await acquireSharedBrowser() : await (await loadDiagramTools()).chromium.launch();
        try {
          const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
          try {
            await page.setContent(viewer.html, { waitUntil: "domcontentloaded" });
            await page.evaluate(() => {
              location.hash = "#/wiring%3Aflow";
            });
            await page.waitForSelector("#sheet-host .step-call.drill-link");
            const links = await page.locator("#sheet-host .step-call.drill-link, #sheet-host .step-read.drill-link").evaluateAll((els) =>
              els.map((el) => el.innerHTML),
            );
            ok(links.length > 0, "页面里有契约调用外跳链接");
            ok(
              links.every((inner) => /(&nbsp;|\u00a0)<svg\b/.test(inner)),
              `共 ${links.length} 个契约外跳链接，每个图标均以不换行空格紧贴前一字：${JSON.stringify(links)}`,
            );
          } finally {
            await page.close();
          }
        } finally {
          if (!shared) await browser.close();
        }
      }),
  },
];
