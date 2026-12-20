import { readFileSync } from "node:fs";
import { join } from "node:path";
import { format } from "../../scripts/src/diag";
import type { C4Diagram } from "../../scripts/src/render/c4";
import type { Drill } from "../../scripts/src/render/drill";
import type { Point, Rect } from "../../scripts/src/render/route";
import { c4Svg } from "../../scripts/src/render/svg";
import { buildSite } from "../../scripts/src/site";
import { type Check, type VerifyCase, guarded } from "../verdict";

const NUM = "([-\\d.]+)";
const rectAt = (m: RegExpMatchArray, k: number): Rect => ({ x: Number(m[k]), y: Number(m[k + 1]), width: Number(m[k + 2]), height: Number(m[k + 3]) });

export function nodeRects(svg: string): Map<string, Rect> {
  const out = new Map<string, Rect>();
  for (const m of svg.matchAll(new RegExp(`<g data-node="([^"]+)"><rect x="${NUM}" y="${NUM}" width="${NUM}" height="${NUM}" rx="([\\d.]+)"`, "g"))) {
    const r = rectAt(m, 2);
    out.set(m[1]!, m[6] === "22" ? { ...r, y: r.y - 30, height: r.height + 30 } : r);
  }
  for (const m of svg.matchAll(new RegExp(`<g data-node="([^"]+)"><path d="M${NUM},${NUM} A${NUM},${NUM} 0 0 1 ${NUM},[-\\d.]+ V${NUM}`, "g"))) {
    const x = Number(m[2]), cap = Number(m[5]), top = Number(m[3]) - cap;
    out.set(m[1]!, { x, y: top, width: Number(m[6]) - x, height: Number(m[7]) + 2 * cap - top });
  }
  return out;
}

export const labelRects = (svg: string): Rect[] =>
  [...svg.matchAll(new RegExp(`<g data-edge="\\d+"[^>]*><rect x="${NUM}" y="${NUM}" width="${NUM}" height="${NUM}"`, "g"))].map((m) => rectAt(m, 1));

export const pillRects = (svg: string): Rect[] =>
  [...svg.matchAll(new RegExp(`<g class="drill"[^>]*><title>[^<]*</title><rect x="${NUM}" y="${NUM}" width="${NUM}" height="${NUM}"`, "g"))].map((m) => rectAt(m, 1));

export const edgeEnds = (svg: string): Point[] =>
  [...svg.matchAll(/<g data-edge="\d+"[^>]*><path d="([^"]+)"/g)].map((m) => {
    const pair = /([-\d.]+),([-\d.]+)$/.exec(m[1]!)!;
    return { x: Number(pair[1]), y: Number(pair[2]) };
  });

export const intersects = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

export const holds = (r: Rect, p: Point, pad = 0): boolean =>
  p.x >= r.x - pad && p.x <= r.x + r.width + pad && p.y >= r.y - pad && p.y <= r.y + r.height + pad;

export const legendTexts = (svg: string): string[] => {
  const rule = svg.lastIndexOf("<line x1=\"28\"");
  return [...svg.slice(rule).matchAll(/<text [^>]*font-size="12"[^>]*><tspan[^>]*>([^<]*)<\/tspan><\/text>/g)].map((m) => m[1]!);
};

export interface FigureDefects {
  readonly labelPairs: readonly (readonly [Rect, Rect])[];
  readonly labelNodes: readonly (readonly [Rect, string, Rect])[];
  readonly endsInPills: readonly (readonly [Point, Rect])[];
}

export function figureDefects(svg: string): FigureDefects {
  const labels = labelRects(svg), nodes = [...nodeRects(svg)], pills = pillRects(svg), ends = edgeEnds(svg);
  return {
    labelPairs: labels.flatMap((a, i) => labels.slice(i + 1).filter((b) => intersects(a, b)).map((b) => [a, b] as const)),
    labelNodes: labels.flatMap((a) => nodes.filter(([, r]) => intersects(a, r)).map(([id, r]) => [a, id, r] as const)),
    endsInPills: ends.flatMap((p) => pills.filter((r) => holds(r, p, 4)).map((r) => [p, r] as const)),
  };
}

const FIXTURES = join(import.meta.dir, "..", "fixtures", "figures");
interface C4Fixture { readonly diagram: C4Diagram; readonly drills: readonly { readonly of: string; readonly kind: "view" | "box"; readonly diagram: string }[] }
const c4Fixture = (file: string): { readonly diagram: C4Diagram; readonly drills: ReadonlyMap<string, Drill> } => {
  const f = JSON.parse(readFileSync(join(FIXTURES, file), "utf8")) as C4Fixture;
  return { diagram: f.diagram, drills: new Map(f.drills.map((d) => [d.of, { kind: d.kind, diagram: d.diagram, node: null }])) };
};

function onCanvas(ok: Check, where: string, svg: string, rects: readonly Rect[]): void {
  const size = /<svg [^>]*width="([\d.]+)" height="([\d.]+)"/.exec(svg)!, shift = /<g transform="translate\(([-\d.]+),([-\d.]+)\)">/.exec(svg)!;
  const [w, h, dx, dy] = [size[1], size[2], shift[1], shift[2]].map(Number) as [number, number, number, number];
  for (const r of rects) ok(r.x + dx >= 0 && r.y + dy >= 0 && r.x + dx + r.width <= w && r.y + dy + r.height <= h, `${where}：${JSON.stringify(r)} 平移 (${dx}, ${dy}) 后越出画布 ${w}×${h}`);
}

const edgeRoutes = (svg: string): Map<string, Point[]> =>
  new Map([...svg.matchAll(/<g data-edge="(\d+)"[^>]*><path d="([^"]+)"/g)].map((m) => [m[1]!, [...m[2]!.matchAll(/([-\d.]+),([-\d.]+)/g)].map((q) => ({ x: Number(q[1]), y: Number(q[2]) }))]));

const gap = (r: Rect, pts: readonly Point[]): number =>
  Math.min(...pts.slice(1).map((b, i) => {
    const a = pts[i]!;
    return Math.hypot(Math.max(0, r.x - Math.max(a.x, b.x), Math.min(a.x, b.x) - r.x - r.width), Math.max(0, r.y - Math.max(a.y, b.y), Math.min(a.y, b.y) - r.y - r.height));
  }));

const HUG = 6, CLEAR = 10;

function labelOwnership(ok: Check, where: string, svg: string): void {
  const routes = edgeRoutes(svg);
  const labels = [...svg.matchAll(new RegExp(`<g data-edge="(\\d+)"[^>]*><rect x="${NUM}" y="${NUM}" width="${NUM}" height="${NUM}"[^>]*/><text[^>]*>.*?</text></g>`, "g"))];
  ok(labels.length === routes.size, `${where}：每条连线一个标签（${labels.length} / ${routes.size}）`);
  for (const m of labels) {
    const edge = m[1]!, rect = rectAt(m, 2), own = gap(rect, routes.get(edge)!);
    ok(own <= HUG + 1e-6, `${where}：连线 ${edge} 的标签 ${JSON.stringify(rect)} 离自身连线 ${own.toFixed(1)}，没有贴着自身连线`);
    const close = [...routes].filter(([id]) => id !== edge).map(([id, pts]) => [id, gap(rect, pts)] as const).filter(([, d]) => d < CLEAR);
    ok(close.length === 0, `${where}：连线 ${edge} 的标签 ${JSON.stringify(rect)} 离其他连线不足 ${CLEAR}：${close.map(([id, d]) => `${id}（${d.toFixed(1)}）`).join("、")}`);
  }
}

const framesOf = (svg: string): [string, Rect][] => [
  ...[...svg.matchAll(new RegExp(`<g data-node="([^"]+)" data-frame=""><rect x="${NUM}" y="${NUM}" width="${NUM}" height="${NUM}"`, "g"))].map((m): [string, Rect] => [`边界 ${m[1]!}`, rectAt(m, 2)]),
  ...[...svg.matchAll(new RegExp(`<g data-group="([^"]+)"><rect x="${NUM}" y="${NUM}" width="${NUM}" height="${NUM}"`, "g"))].map((m): [string, Rect] => [`分组 ${m[1]!}`, rectAt(m, 2)]),
];

const cutsRect = (a: Point, b: Point, r: Rect): boolean => {
  if (Math.abs(a.x - b.x) < 0.5) return a.x > r.x && a.x < r.x + r.width && Math.max(a.y, b.y) > r.y && Math.min(a.y, b.y) < r.y + r.height;
  if (Math.abs(a.y - b.y) < 0.5) return a.y > r.y && a.y < r.y + r.height && Math.max(a.x, b.x) > r.x && Math.min(a.x, b.x) < r.x + r.width;
  return false;
};

function labelsOffFrames(ok: Check, where: string, svg: string): void {
  const frames = framesOf(svg);
  ok(frames.length > 0, `${where}：图上有边界框或分组框`);
  for (const m of svg.matchAll(new RegExp(`<g data-edge="(\\d+)"[^>]*><rect x="${NUM}" y="${NUM}" width="${NUM}" height="${NUM}"`, "g"))) {
    const rect = rectAt(m, 2);
    for (const [name, f] of frames) {
      const tl = { x: f.x, y: f.y }, tr = { x: f.x + f.width, y: f.y }, br = { x: f.x + f.width, y: f.y + f.height }, bl = { x: f.x, y: f.y + f.height };
      const cut = [[tl, tr], [tr, br], [br, bl], [bl, tl]].some(([a, b]) => cutsRect(a!, b!, rect));
      ok(!cut, `${where}：连线 ${m[1]!} 的标签 ${JSON.stringify(rect)} 压在${name} ${JSON.stringify(f)} 的框线上`);
    }
  }
}

const ARROW_WIDTH = 9, CROWDED = 8;

function portSpacing(ok: Check, where: string, svg: string): void {
  const sides = new Map<string, number[]>();
  for (const m of svg.matchAll(/<g data-edge="\d+" data-source="([^"]+)" data-target="([^"]+)"><path d="([^"]+)"/g)) {
    const pts = [...m[3]!.matchAll(/([-\d.]+),([-\d.]+)/g)].map((q): Point => ({ x: Number(q[1]), y: Number(q[2]) }));
    for (const [id, at, next] of [[m[1]!, pts[0]!, pts[1]!], [m[2]!, pts[pts.length - 1]!, pts[pts.length - 2]!]] as const) {
      const upright = Math.abs(at.x - next.x) < 0.5, key = `${id}@${upright ? "y" : "x"}=${Math.round(upright ? at.y : at.x)}`;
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

function noDefects(ok: Check, where: string, svg: string, edges: number, pills: number): void {
  const d = figureDefects(svg), labels = labelRects(svg);
  ok(labels.length === edges, `${where}：每条连线一个标签（${labels.length} / ${edges}）`);
  ok(pillRects(svg).length === pills, `${where}：画出全部 ${pills} 个下钻标注`);
  ok(d.labelPairs.length === 0, `${where}：边标签互相重叠 ${JSON.stringify(d.labelPairs)}`);
  ok(d.labelNodes.length === 0, `${where}：边标签压住节点 ${JSON.stringify(d.labelNodes)}`);
  ok(d.endsInPills.length === 0, `${where}：线头落进下钻标注 ${JSON.stringify(d.endsInPills)}`);
  onCanvas(ok, where, svg, [...labels, ...nodeRects(svg).values()]);
}

export const verifications: readonly VerifyCase[] = [
  {
    id: "figures-c4-geometry",
    passed: (checks) => `${checks} 项 C4 逻辑与部署视图（index、utaView、deployed）边标签两两不重叠、不压节点、线头避开下钻标注且不越出画布断言通过`,
    run: () => guarded(async (ok) => {
      for (const file of ["uta-index.json", "uta-view.json", "uta-deployed.json"]) {
        const { diagram, drills } = c4Fixture(file);
        noDefects(ok, file, (await c4Svg(diagram, drills, undefined, "zh")).svg, diagram.edges.length, drills.size);
      }
    }),
  },
  {
    id: "figures-c4-label-ownership",
    passed: (checks) => `${checks} 项 C4 视图（含连线密集的运行时视图）每个边标签贴着自身连线、与其他连线保持间距断言通过`,
    run: () => guarded(async (ok) => {
      for (const file of ["dense-runtime.json", "uta-index.json", "uta-view.json", "uta-deployed.json"]) {
        const { diagram, drills } = c4Fixture(file);
        labelOwnership(ok, file, (await c4Svg(diagram, drills, undefined, "zh")).svg);
      }
    }),
  },
  {
    id: "figures-c4-label-frames",
    passed: (checks) => `${checks} 项 C4 逻辑与部署视图（含 51 条连线的扩展视图）边标签不压边界框与分组框的框线、贴着自身连线且与其他连线保持间距断言通过`,
    run: () => guarded(async (ok) => {
      for (const file of ["omomp-extensions.json", "uta-deployed.json"]) {
        const { diagram, drills } = c4Fixture(file);
        const svg = (await c4Svg(diagram, drills, undefined, "zh")).svg;
        labelsOffFrames(ok, file, svg);
        labelOwnership(ok, file, svg);
      }
    }),
  },
  {
    id: "figures-c4-port-spacing",
    passed: (checks) => `${checks} 项 C4 视图（含 51 条连线的扩展视图与连线密集的运行时视图）同一框边上的线头互不重合、相邻线头间距不小于箭头宽度断言通过`,
    run: () => guarded(async (ok) => {
      for (const file of ["omomp-extensions.json", "dense-runtime.json"]) {
        const { diagram, drills } = c4Fixture(file);
        portSpacing(ok, file, (await c4Svg(diagram, drills, undefined, "zh")).svg);
      }
    }),
  },
  {
    id: "figures-c4-port-spacing-grown",
    passed: (checks) => `${checks} 项 C4 视图（一个调度中枢与并排边界里的 28 个接入器相连，同一框边上的线头多到按原框边放不下）同一框边上的线头互不重合、相邻线头间距不小于箭头宽度断言通过`,
    run: () => guarded(async (ok) => {
      const { diagram, drills } = c4Fixture("port-hub.json");
      portSpacing(ok, "port-hub.json", (await c4Svg(diagram, drills, undefined, "zh")).svg);
    }),
  },
  {
    id: "figures-deploy-legend",
    passed: (checks) => `${checks} 项部署视图图例按种类列出 machine、trustZone 与 externalParty，中文图例不混英文、英文图例保持英文断言通过`,
    run: () => guarded(async (ok) => {
      const { diagram, drills } = c4Fixture("uta-deployed.json");
      const zh = legendTexts((await c4Svg(diagram, drills, undefined, "zh")).svg), en = legendTexts((await c4Svg(diagram, drills, undefined, "en")).svg);
      for (const kind of ["machine", "trustZone", "externalParty"]) {
        ok(zh.includes(`部署节点: ${kind}`), `中文图例缺部署节点 ${kind}：${zh.join(" | ")}`);
        ok(en.includes(`Deployment Node: ${kind}`), `英文图例缺部署节点 ${kind}：${en.join(" | ")}`);
      }
      ok(!zh.some((t) => /Deployment Node|Container|External/.test(t)), `中文图例混入英文记法：${zh.join(" | ")}`);
      ok(!en.some((t) => /[\u4e00-\u9fff]/.test(t)), `英文图例混入中文：${en.join(" | ")}`);
      ok(en.includes("Container") && en.includes("External Software System"), `英文图例的元素记法：${en.join(" | ")}`);
    }),
  },
  {
    id: "figures-wiring-arrow",
    passed: (checks) => `${checks} 项接线总览里契约外跳 ↗ 与前一字以不换行空格相连断言通过`,
    run: () => guarded(async (ok) => {
      const site = await buildSite(join(import.meta.dir, "..", "base", "structure"), "zh");
      ok(site.kind === "ok", site.kind === "ok" ? "" : site.diagnostics.map(format).join("\n"));
      if (site.kind !== "ok") return;
      const content = site.diagrams.find((d) => d.id === "wiring:flow")?.content;
      ok(content?.kind === "html", "wiring:flow 是 HTML 页面");
      if (content?.kind !== "html") return;
      const html = content.html.html, arrows = (html.match(/↗/g) ?? []).length;
      ok(html.includes('class="step-call drill-link"') && arrows > 0, "页面里有契约调用外跳链接");
      ok((html.match(/&nbsp;↗/g) ?? []).length === arrows, `共 ${arrows} 个 ↗，每个都以 &nbsp; 接在前一字后`);
    }),
  },
];
