import { readFileSync } from "node:fs";
import { join } from "node:path";
import { format } from "../../scripts/src/diag";
import type { C4Diagram } from "../../scripts/src/render/c4";
import type { CompositionDiagram } from "../../scripts/src/render/composition";
import type { Drill } from "../../scripts/src/render/drill";
import type { Point, Rect } from "../../scripts/src/render/route";
import { c4Svg, compositionSvg, propertiesSvg, typesSvg } from "../../scripts/src/render/svg";
import type { TypesDiagram } from "../../scripts/src/render/types";
import type { PropertiesDiagram } from "../../scripts/src/render/wiring";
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

function noDefects(ok: Check, where: string, svg: string, edges: number, pills: number): void {
  const d = figureDefects(svg), labels = labelRects(svg);
  ok(labels.length === edges, `${where}：每条连线一个标签（${labels.length} / ${edges}）`);
  ok(pillRects(svg).length === pills, `${where}：画出全部 ${pills} 个下钻标注`);
  ok(d.labelPairs.length === 0, `${where}：边标签互相重叠 ${JSON.stringify(d.labelPairs)}`);
  ok(d.labelNodes.length === 0, `${where}：边标签压住节点 ${JSON.stringify(d.labelNodes)}`);
  ok(d.endsInPills.length === 0, `${where}：线头落进下钻标注 ${JSON.stringify(d.endsInPills)}`);
  onCanvas(ok, where, svg, [...labels, ...nodeRects(svg).values()]);
}

const glyphWidth = (value: string, size: number): number => [...value].reduce((w, c) => w + (c.codePointAt(0)! > 255 ? 15 : 8.5), 0) * size / 14;
const textBoxes = (svg: string, size: number): { readonly text: string; readonly rect: Rect }[] =>
  [...svg.matchAll(new RegExp(`<text x="${NUM}" y="${NUM}" text-anchor="(start|end)" font-size="${size}"[^>]*>((?:<tspan[^>]*>(?:[^<]|<tspan[^>]*>[^<]*</tspan>)*</tspan>)+)</text>`, "g"))].flatMap((m) => {
    const x = Number(m[1]), y = Number(m[2]), lead = Math.round(size * 1.36);
    return [...m[4]!.matchAll(/<tspan x="[^"]*" dy="[^"]*">((?:[^<]|<tspan[^>]*>[^<]*<\/tspan>)*)<\/tspan>/g)].map((t, i) => {
      const text = t[1]!.replace(/<[^>]+>/g, ""), width = glyphWidth(text, size);
      return { text, rect: { x: m[3] === "end" ? x - width : x, y: y + i * lead - size, width, height: size } };
    });
  });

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
    id: "figures-types-geometry",
    passed: (checks) => `${checks} 项类型图多行字段标签不压住节点（含底部证明义务行）、标签互不重叠且不越出画布断言通过`,
    run: () => guarded(async (ok) => {
      const diagram = JSON.parse(readFileSync(join(FIXTURES, "approval-gate-types.json"), "utf8")) as TypesDiagram;
      noDefects(ok, "types:uta_hub_approvalGate", (await typesSvg(diagram)).svg, diagram.edges.filter((e) => e.fields.length > 0).length, 0);
    }),
  },
  {
    id: "figures-composition-ports",
    passed: (checks) => `${checks} 项组合图步骤里的长端口名不在标识符中间折行、端口名保持承诺图下钻链接断言通过`,
    run: () => guarded(async (ok) => {
      const contract = "uta_hub_subscriptionDispatcher";
      const diagram: CompositionDiagram = {
        module: "gap", dispatch: { kind: "dispatch" }, contractTypedVars: [],
        nodes: [{ kind: "step", id: "hubDispatchObs" }, { kind: "contract", id: contract }],
        edges: [{ kind: "call", step: "hubDispatchObs", contract, operations: ["deliverOrGap"] }],
      };
      const svg = (await compositionSvg(diagram, { properties: "properties:gap", boxes: new Set([contract]) })).svg;
      const step = /<g data-node="step:hubDispatchObs">([\s\S]*?)<\/g>/.exec(svg)?.[1] ?? "";
      const lines = [...step.matchAll(/<text [^>]*font-size="12"[^>]*>([\s\S]*?)<\/text>/g)].map((m) => m[1]!.replace(/<[^>]+>/g, ""));
      ok(JSON.stringify(lines) === JSON.stringify(["calls", `${contract}.deliverOrGap`]), `调用行按词折行：${JSON.stringify(lines)}`);
      ok(step.includes(`<tspan class="drill" data-open="promises:${contract}" data-open-node="deliverOrGap" data-of="step:hubDispatchObs"`), "端口名 deliverOrGap 打开承诺图里的该端口");
      ok(step.includes(`<tspan class="drill" data-open="box:${contract}" data-of="step:hubDispatchObs"`), "契约模块名打开盒子图");
      const rect = /<rect x="([-\d.]+)" y="[-\d.]+" width="([\d.]+)"/.exec(step)!;
      const right = Math.max(...textBoxes(step, 12).map(({ rect: r }) => r.x + r.width));
      ok(right <= Number(rect[1]) + Number(rect[2]), `调用行 ${right} 不越出步骤框右边 ${Number(rect[1]) + Number(rect[2])}`);
    }),
  },
  {
    id: "figures-properties-title",
    passed: (checks) => `${checks} 项性质图长覆盖目标标题与右侧 max steps 标注不重叠断言通过`,
    run: () => guarded(async (ok) => {
      const name = "witnessEmbeddedDerivativeRejectedWhenMissingFieldAndAcceptedWhenComplete";
      const diagram: PropertiesDiagram = { module: "wb", safety: null, conjuncts: [], targets: [{ name, comment: [], text: "done", maxSteps: 65 }, { name: "witnessShort", comment: [], text: "done", maxSteps: 7 }] };
      const svg = propertiesSvg(diagram).svg;
      for (const [id, steps] of [[name, 65], ["witnessShort", 7]] as const) {
        const card = new RegExp(`<g data-node="target:${id}">([\\s\\S]*?)</g>`).exec(svg)?.[1] ?? "";
        const titles = textBoxes(card, 14).map((t) => t.rect), note = textBoxes(card, 12).find((t) => t.text === `max steps ${steps}`)?.rect;
        ok(note !== undefined, `${id} 卡片写出 max steps ${steps}`);
        ok(titles.length > 0 && titles.every((t) => note === undefined || !intersects(t, note)), `${id} 标题 ${JSON.stringify(titles)} 与 max steps ${JSON.stringify(note)} 重叠`);
        ok(titles.every((t) => t.x + t.width <= 760 - 16), `${id} 标题不越出卡片`);
      }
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
