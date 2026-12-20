import type { Page } from "playwright-core";
import { assertNever } from "../diag";
import type { Locale } from "../locale";
import type { Drill, DrillKind } from "./drill";
import type { C4Diagram, C4DiagramNode, C4NodeKind } from "./c4";
import { type LayerTier, type LayersDiagram, TIER_ORDER } from "./layers";
import type { Point, Rect, RouteBox } from "./route";
import { type C4Geometry, type Hierarchy, bestLayout, c4Graph, hierarchiesOf, layersGraph, placeLabels } from "./layout";
import { type NodeIcon, loadIcons, nodeIcon } from "./icon";

export interface SvgPart { readonly width: number; readonly height: number; readonly svg: string }
const INK = "#171717", MUTED = "#52525b", BEHAVIOR = "#1d5bbf", CONTRACT = "#c2410c";
const SVG_FONT = "'IBM Plex Sans', 'PingFang SC', 'Hiragino Sans GB', 'Noto Sans CJK SC', -apple-system, BlinkMacSystemFont, sans-serif";
const esc = (value: string): string => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const widthOf = (value: string): number => [...value].reduce((width, char) => width + (char.codePointAt(0)! > 255 ? 15 : 8.5), 0);

type WordBreak = "anywhere" | "between-words";
function wrap(value: string, maxWidth: number, words: WordBreak = "anywhere"): string[] {
  const lines: string[] = [];
  let line = "";
  for (const token of value.split(/(\s+)/)) {
    if (line && widthOf(line + token) > maxWidth) { lines.push(line.trimEnd()); line = ""; }
    const next = line ? token : token.trimStart();
    if (words === "between-words") { line += next; continue; }
    for (const char of next) {
      if (line && widthOf(line + char) > maxWidth) { lines.push(line); line = ""; }
      line += char;
    }
  }
  if (line) lines.push(line.trimEnd());
  return lines.length > 0 ? lines : [""];
}
function text(x: number, y: number, lines: readonly string[], anchor: "start" | "middle" | "end" = "start", size = 14, weight = "normal", fill = INK): string {
  const lead = Math.round(size * 1.36);
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-size="${size}" font-weight="${weight}" fill="${fill}">${lines.map((line, index) => `<tspan x="${x}" dy="${index === 0 ? 0 : lead}">${esc(line)}</tspan>`).join("")}</text>`;
}
const sizedWidth = (value: string, size: number): number => widthOf(value) * size / 14;
const sizedWrap = (value: string, maxWidth: number, size: number, words: WordBreak = "anywhere"): string[] => wrap(value, maxWidth * 14 / size, words);
function roundedPath(points: readonly Point[], r = 10): string {
  if (points.length < 2) return "";
  let d = `M${points[0]!.x},${points[0]!.y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1]!, at = points[i]!, next = points[i + 1]!;
    const inLen = Math.hypot(at.x - prev.x, at.y - prev.y), outLen = Math.hypot(next.x - at.x, next.y - at.y);
    const k = Math.min(r, inLen / 2, outLen / 2);
    if (k < 0.5) { d += ` L${at.x},${at.y}`; continue; }
    const a = { x: at.x - ((at.x - prev.x) / inLen) * k, y: at.y - ((at.y - prev.y) / inLen) * k };
    const b = { x: at.x + ((next.x - at.x) / outLen) * k, y: at.y + ((next.y - at.y) / outLen) * k };
    d += ` L${a.x},${a.y} Q${at.x},${at.y} ${b.x},${b.y}`;
  }
  const last = points[points.length - 1]!;
  return `${d} L${last.x},${last.y}`;
}
const LEGEND_ROW = 28, LEGEND_GAP = 34;
const svgOpen = (width: number, height: number): string => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${SVG_FONT}" font-size="14"><defs><marker id="arrow" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto-start-reverse"><path d="M0,0 L9,4.5 L0,9 z" fill="${MUTED}"/></marker></defs>`;
interface LegendEntry { readonly swatch: number; readonly label: string; readonly draw: (x: number, base: number) => string }
function frame(title: string, subtitle: string, width: number, canvasHeight: number, body: string, legend: readonly (readonly LegendEntry[])[]): SvgPart {
  const w = Math.ceil(Math.max(width, 860)), rule = Math.ceil(canvasHeight), groups = legend.filter((g) => g.length > 0);
  const placed: { readonly entry: LegendEntry; readonly x: number; readonly row: number }[] = [];
  let row = -1;
  for (const group of groups) {
    let x = 28;
    row++;
    for (const entry of group) {
      const span = entry.swatch + sizedWidth(entry.label, 12);
      if (x > 28 && x + span > w - 28) { row++; x = 28; }
      placed.push({ entry, x, row });
      x += span + LEGEND_GAP;
    }
  }
  const h = rule + 65 + Math.max(row, 0) * LEGEND_ROW;
  const drawn = placed.map(({ entry, x, row: r }) => entry.draw(x, rule + 33 + r * LEGEND_ROW) + text(x + entry.swatch, rule + 33 + r * LEGEND_ROW, [entry.label], "start", 12)).join("");
  const heading = `${text(28, 34, [title], "start", 21, "bold")}${text(28, 59, [subtitle], "start", 14)}`;
  return {
    width: w, height: h,
    svg: `${svgOpen(w, h)}<rect width="100%" height="100%" fill="#fff"/>${heading}${body}<line x1="28" x2="${w - 28}" y1="${rule}" y2="${rule}" stroke="#dde1e5"/>${drawn}</svg>`,
  };
}

const DRILL_STYLE: Readonly<Record<DrillKind, { readonly label: string; readonly zhLabel: string; readonly fill: string; readonly legend: string; readonly zhLegend: string }>> = {
  view: { label: "Sub-view", zhLabel: "子视图", fill: BEHAVIOR, legend: "opens the element's own view", zhLegend: "打开该元素的子视图" },
  box: { label: "Contract box", zhLabel: "契约", fill: CONTRACT, legend: "opens the element's contract box", zhLegend: "打开该元素的契约规则" },
  theory: { label: "Theory", zhLabel: "理论", fill: CONTRACT, legend: "opens the module's theory algebra", zhLegend: "打开该理论模块的理论代数" },
};
const DRILL_HEIGHT = 20;
const drillLabel = (kind: DrillKind, locale: Locale = "en"): string => locale === "zh" ? DRILL_STYLE[kind].zhLabel : DRILL_STYLE[kind].label;
const drillLegendText = (kind: DrillKind, locale: Locale = "en"): string => locale === "zh" ? DRILL_STYLE[kind].zhLegend : DRILL_STYLE[kind].legend;
const drillWidth = (kind: DrillKind, locale: Locale = "en"): number => Math.round(sizedWidth(drillLabel(kind, locale), 11) + 30);
function drillShape(x: number, y: number, kind: DrillKind, locale: Locale = "en"): string {
  const style = DRILL_STYLE[kind], label = drillLabel(kind, locale), w = drillWidth(kind, locale);
  return `<rect x="${x}" y="${y}" width="${w}" height="${DRILL_HEIGHT}" rx="10" fill="${style.fill}" stroke="#fff" stroke-width="1.5"/>`
    + text(x + 10, y + 14, [label], "start", 11, "bold", "#fff")
    + `<path d="M${x + w - 15},${y + 6} l4,4 l-4,4" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
}
const drillAttrs = (d: Drill, of: string, primary: boolean): string =>
  `class="drill" data-open="${esc(d.diagram)}"${d.node !== null ? ` data-open-node="${esc(d.node)}"` : ""} data-of="${esc(of)}"${primary ? ' data-primary=""' : ""}`;
const pillBox = (right: number, cy: number, kind: DrillKind, locale: Locale): Rect => ({ x: right - drillWidth(kind, locale), y: cy - DRILL_HEIGHT / 2, width: drillWidth(kind, locale), height: DRILL_HEIGHT });
function drillPill(right: number, cy: number, d: Drill, of: string, primary: boolean, locale: Locale = "en"): string {
  return `<g ${drillAttrs(d, of, primary)}><title>${locale === "zh" ? `打开${esc(drillLabel(d.kind, locale))}` : `Open ${esc(drillLabel(d.kind, locale))}`}</title>${drillShape(right - drillWidth(d.kind, locale), cy - DRILL_HEIGHT / 2, d.kind, locale)}</g>`;
}
const drillLegend = (kind: DrillKind, locale: Locale = "en"): LegendEntry => ({ swatch: drillWidth(kind, locale) + 8, label: drillLegendText(kind, locale), draw: (x, base) => drillShape(x, base - 15, kind, locale) });

const C4_STYLE: Readonly<Record<C4NodeKind, { readonly notation: string; readonly zhNotation: string; readonly fill: string; readonly stroke: string; readonly ink: string; readonly sub: string }>> = {
  person: { notation: "Person", zhNotation: "角色", fill: "#182940", stroke: "#0f1c2e", ink: "#ffffff", sub: "#dbeafe" },
  system: { notation: "Software System", zhNotation: "系统", fill: "#1d4ed8", stroke: "#1e40af", ink: "#ffffff", sub: "#dbeafe" },
  external: { notation: "External Software System", zhNotation: "外部系统", fill: "#4b5563", stroke: "#374151", ink: "#ffffff", sub: "#e5e7eb" },
  container: { notation: "Container", zhNotation: "容器", fill: "#1e5fa8", stroke: "#174a85", ink: "#ffffff", sub: "#e0effe" },
  store: { notation: "Container: Data Store", zhNotation: "数据存储", fill: "#1e5fa8", stroke: "#174a85", ink: "#ffffff", sub: "#e0effe" },
  component: { notation: "Component", zhNotation: "组件", fill: "#e8f1fb", stroke: "#1e5fa8", ink: "#171717", sub: "#3b4b5c" },
  deploymentNode: { notation: "Deployment Node", zhNotation: "部署节点", fill: "#f8fafc", stroke: "#52525b", ink: "#171717", sub: MUTED },
};
const c4Notation = (kind: C4NodeKind, locale: Locale): string => locale === "zh" ? C4_STYLE[kind].zhNotation : C4_STYLE[kind].notation;
const TAG_TINTS: readonly { readonly fill: string; readonly stroke: string; readonly ink: string }[] = [
  { fill: "#fdf2ef", stroke: "#b5523b", ink: "#7a2e1d" },
  { fill: "#f4f0fb", stroke: "#6f4fb0", ink: "#45307a" },
  { fill: "#eef7f1", stroke: "#2f7d4f", ink: "#1d5233" },
  { fill: "#fdf8e8", stroke: "#a07a12", ink: "#6a510b" },
];
const C4_NODE_WIDTH = 248, C4_PERSON_HEAD = 30, C4_STORE_CAP = 12;

interface C4NodeText { readonly icon: NodeIcon | null; readonly title: string[]; readonly type: string[]; readonly description: string[]; readonly height: number }
const C4_TYPE_SIZE = 11.5, C4_TYPE_LEAD = 16;
const C4_BADGE = 34, C4_ICON = 24, C4_BADGE_BAND = 44;
const c4Icon = (node: C4DiagramNode, locale: Locale): NodeIcon => nodeIcon(node, c4Notation(node.kind, locale));
function c4NodeText(node: C4DiagramNode, locale: Locale): C4NodeText {
  const found = c4Icon(node, locale), icon = node.kind === "person" && found.source === "kind" ? null : found;
  const title = sizedWrap(node.title, C4_NODE_WIDTH - 28, 15);
  const type = sizedWrap(`[${c4Notation(node.kind, locale)}${node.technology ? `: ${node.technology}` : ""}]`, C4_NODE_WIDTH - 28, C4_TYPE_SIZE);
  const description = node.description ? sizedWrap(node.description, C4_NODE_WIDTH - 28, 13) : [];
  return { icon, title, type, description, height: c4Head(node.kind) + (icon ? C4_BADGE_BAND : 0) + 22 + title.length * 20 + 18 + (type.length - 1) * C4_TYPE_LEAD + (description.length ? 8 + description.length * 18 : 0) + 14 + (node.kind === "store" ? C4_STORE_CAP : 0) };
}

function c4Head(kind: C4NodeKind): number {
  return kind === "person" ? C4_PERSON_HEAD : kind === "store" ? 2 * C4_STORE_CAP : 0;
}

function cylinder(x: number, y: number, width: number, height: number, cap: number, paint: string): string {
  const rx = width / 2;
  return `<path d="M${x},${y + cap} A${rx},${cap} 0 0 1 ${x + width},${y + cap} V${y + height - cap} A${rx},${cap} 0 0 1 ${x},${y + height - cap} Z" ${paint}/><ellipse cx="${x + rx}" cy="${y + cap}" rx="${rx}" ry="${cap}" ${paint}/>`;
}

function c4Shape(node: C4DiagramNode, x: number, y: number, width: number, height: number): string {
  const style = C4_STYLE[node.kind];
  const paint = `fill="${style.fill}" stroke="${style.stroke}" stroke-width="1.5"`;
  switch (node.kind) {
    case "person": {
      const bodyTop = y + C4_PERSON_HEAD;
      return `<rect x="${x}" y="${bodyTop}" width="${width}" height="${height - C4_PERSON_HEAD}" rx="22" ${paint}/><circle cx="${x + width / 2}" cy="${y + 17}" r="17" ${paint}/>`;
    }
    case "system": case "external": case "container":
      return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="8" ${paint}${node.kind === "external" ? ' stroke-dasharray="6 3"' : ""}/>`;
    case "deploymentNode":
      return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="10" ${paint} stroke-dasharray="9 5"/>`;
    case "store":
      return cylinder(x, y, width, height, C4_STORE_CAP, paint);
    case "component":
      return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="4" ${paint}/>`;
    default: return assertNever(node.kind);
  }
}

function c4NodeBody(node: C4DiagramNode, x: number, y: number, width: number, icon: (url: string) => string, locale: Locale): string {
  const style = C4_STYLE[node.kind], content = c4NodeText(node, locale), cx = x + width / 2;
  let top = y + c4Head(node.kind) + (node.kind === "person" ? 4 : 0);
  let out = "";
  if (content.icon) {
    const by = top + 10;
    out += `<rect x="${cx - C4_BADGE / 2}" y="${by}" width="${C4_BADGE}" height="${C4_BADGE}" rx="7" fill="#ffffff" stroke="${style.stroke}" stroke-width="1"/>`;
    out += `<g transform="translate(${cx - C4_ICON / 2},${by + (C4_BADGE - C4_ICON) / 2})" color="${style.stroke}">${icon(content.icon.url)}</g>`;
    top += C4_BADGE_BAND;
  }
  top += 24;
  out += text(cx, top, content.title, "middle", 15, "bold", style.ink);
  top += (content.title.length - 1) * 20 + 19;
  out += text(cx, top, content.type, "middle", C4_TYPE_SIZE, "normal", style.sub);
  if (content.description.length) out += text(cx, top + 24 + (content.type.length - 1) * C4_TYPE_LEAD, content.description, "middle", 13, "normal", style.ink);
  return out;
}

const frameNote = (node: C4DiagramNode): string[] => node.kind === "deploymentNode" && node.description ? sizedWrap(node.description, 420, 12) : [];
const labelSize = (lines: readonly string[]): { width: number; height: number } => ({ width: Math.max(...lines.map((line) => sizedWidth(line, 12))) + 14, height: lines.length * 16 + 8 });

function extent(rects: readonly Rect[], routes: readonly (readonly Point[])[]): Rect {
  const xs = [...rects.flatMap((r) => [r.x, r.x + r.width]), ...routes.flat().map((p) => p.x)];
  const ys = [...rects.flatMap((r) => [r.y, r.y + r.height]), ...routes.flat().map((p) => p.y)];
  if (xs.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

interface FrameHeader { readonly id: string; readonly x: number; readonly y: number; readonly icon: string | null; readonly title: string; readonly titleSize: number; readonly kind: string; readonly kindSize: number; readonly ink: string; readonly backing: string; readonly note: readonly string[]; readonly rect: Rect }
const FRAME_ICON = 18, FRAME_ICON_SPACE = 24;
const boundaryKind = (node: C4DiagramNode, locale: Locale): string => `[${c4Notation(node.kind, locale)}${node.technology ? `: ${node.technology}` : ""}]${node.tags.map((t) => ` #${t}`).join("")}`;
const boundaryHeader = (node: C4DiagramNode, x: number, y: number, ink: string, backing: string, locale: Locale): FrameHeader =>
  frameHeader({ id: node.id, x: x + 16, y: y + 26, icon: c4Icon(node, locale).url, title: node.title, titleSize: 15, kind: boundaryKind(node, locale), kindSize: 12, ink, backing, note: frameNote(node) });
const frameTitleX = (h: Omit<FrameHeader, "rect">): number => h.x + (h.icon ? FRAME_ICON_SPACE : 0);
function frameHeader(spec: Omit<FrameHeader, "rect">): FrameHeader {
  const kindX = frameTitleX(spec) + sizedWidth(spec.title, spec.titleSize) + 10;
  const width = Math.max(kindX - spec.x + sizedWidth(spec.kind, spec.kindSize), ...spec.note.map((line) => sizedWidth(line, 12))) + 12;
  return { ...spec, rect: { x: spec.x - 6, y: spec.y - spec.titleSize - 2, width, height: spec.titleSize + 10 + spec.note.length * 17 } };
}

export async function c4Svg(diagram: C4Diagram, drills: ReadonlyMap<string, Drill>, hierarchies: readonly Hierarchy[] | undefined, locale: Locale): Promise<SvgPart> {
  const byId = new Map(diagram.nodes.map((node) => [node.id, node]));
  const tagKeys = [...new Set(diagram.nodes.filter((n) => n.boundary && n.tags.length > 0).map((n) => n.tags.map((t) => `#${t}`).join(" ")))].sort();
  const tint = (node: C4DiagramNode) => node.tags.length === 0 ? null : TAG_TINTS[tagKeys.indexOf(node.tags.map((t) => `#${t}`).join(" ")) % TAG_TINTS.length]!;
  const depth = (id: string): number => { let d = 0, p = byId.get(id)?.parent ?? null; while (p !== null) { d++; p = byId.get(p)?.parent ?? null; } return d; };
  const boundaries = diagram.nodes.filter((n) => n.boundary).sort((a, b) => depth(a.id) - depth(b.id)), leaves = diagram.nodes.filter((n) => !n.boundary);
  const headersAt = (box: (id: string) => Rect): FrameHeader[] => [
    ...boundaries.map((node) => {
      const { x, y } = box(node.id), paint = tint(node);
      return boundaryHeader(node, x, y, paint?.ink ?? "#171717", paint?.fill ?? "#f8fafc", locale);
    }),
    ...diagram.groups.map((group) => { const { x, y } = box(group.id); return frameHeader({ id: group.id, x: x + 14, y: y + 24, icon: null, title: group.name, titleSize: 13, kind: locale === "zh" ? "[分组]" : "[Group]", kindSize: 11.5, ink: "#3f3f46", backing: group.parent === null ? "#f4f6f9" : "#f1f4f8", note: [] }); }),
  ];
  const ids = [...leaves.map((n) => n.id), ...boundaries.map((n) => n.id), ...diagram.groups.map((g) => g.id)];
  const indexOf = (id: string): number => { const k = ids.indexOf(id); if (k < 0) throw new Error(`视图 ${diagram.view} 的连线引用了图上没有的 ${id}`); return k; };
  const pillsAt = (box: (id: string) => Rect): { readonly node: C4DiagramNode; readonly drill: Drill; readonly right: number; readonly cy: number }[] =>
    [...boundaries, ...leaves].flatMap((node) => {
      const drill = drills.get(node.id);
      if (drill === undefined) return [];
      const { x, y, width } = box(node.id);
      return [{ node, drill, right: x + width - (node.boundary ? 14 : 8), cy: node.kind === "store" ? y + C4_STORE_CAP * 2 + 12 : y + (node.boundary ? 0 : -2) }];
    });
  const leafHeight = Math.max(0, ...leaves.map((node) => c4NodeText(node, locale).height));
  const geometry: C4Geometry = {
    leaf: () => ({ width: C4_NODE_WIDTH, height: leafHeight }),
    boundaryMinWidth: (node) => { const header = boundaryHeader(node, 0, 0, "", "", locale).rect; return header.x + header.width + 16; },
    boundaryTopPad: (node) => 68 + frameNote(node).length * 17,
    groupMinWidth: (group) => { const header = frameHeader({ id: group.id, x: 14, y: 24, icon: null, title: group.name, titleSize: 13, kind: locale === "zh" ? "[分组]" : "[Group]", kindSize: 11.5, ink: "", backing: "", note: [] }).rect; return header.x + header.width + 8; },
    groupTopPad: 56,
  };
  const { box, routes } = await bestLayout((hierarchies ?? hierarchiesOf(diagram)).map((h) => c4Graph(diagram, h, geometry)), (box) => ({
    boxes: ids.map((id, k): RouteBox => ({ kind: k < leaves.length ? "node" : "frame", rect: box(id) })),
    headers: headersAt(box).map((h) => h.rect),
    pills: pillsAt(box).map((p) => pillBox(p.right, p.cy, p.drill.kind, locale)),
    edges: diagram.edges.map((edge) => ({ source: indexOf(edge.source), target: indexOf(edge.target) })),
  }));
  const placedPills = pillsAt(box);
  const frameHeaders = headersAt(box);
  const leafIcons = leaves.flatMap((n) => { const i = c4NodeText(n, locale).icon; return i ? [{ node: n, icon: i }] : []; });
  const frameIcons = boundaries.map((n) => ({ node: n, icon: c4Icon(n, locale) }));
  const drawn = await loadIcons([...leafIcons, ...frameIcons].map(({ icon }) => icon), C4_ICON);
  const icon = (url: string): string => { const markup = drawn.get(url); if (markup === undefined) throw new Error(`图标 ${url} 没有载入`); return markup; };
  const smallIcon = (url: string, x: number, y: number, size: number, color: string): string => `<g transform="translate(${x},${y}) scale(${size / C4_ICON})" color="${color}">${icon(url)}</g>`;
  let frames = "", headers = "", edges = "", nodes = "", labels = "";
  for (const node of boundaries) {
    const { x, y, width, height } = box(node.id), paint = tint(node);
    frames += `<g data-node="${esc(node.id)}" data-frame=""><rect x="${x}" y="${y}" width="${width}" height="${height}" rx="10" fill="${paint?.fill ?? "#f8fafc"}" stroke="${paint?.stroke ?? "#71717a"}" stroke-width="1.5" stroke-dasharray="9 5"/></g>`;
  }
  for (const group of diagram.groups) {
    const { x, y, width, height } = box(group.id);
    frames += `<g data-group="${esc(group.id)}"><rect x="${x}" y="${y}" width="${width}" height="${height}" rx="8" fill="#f1f5f9" fill-opacity="0.72" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="3 4"/></g>`;
  }
  for (const h of frameHeaders) {
    const titleX = frameTitleX(h), kindX = titleX + sizedWidth(h.title, h.titleSize) + 10;
    headers += `<g data-header="${esc(h.id)}"><rect x="${h.rect.x}" y="${h.rect.y}" width="${h.rect.width}" height="${h.rect.height}" rx="4" fill="${h.backing}"/>`
      + (h.icon ? smallIcon(h.icon, h.x, h.y - h.titleSize + 1, FRAME_ICON, h.ink) : "")
      + text(titleX, h.y, [h.title], "start", h.titleSize, "bold", h.ink) + text(kindX, h.y, [h.kind], "start", h.kindSize, "normal", MUTED)
      + (h.note.length ? text(h.x, h.y + 19, h.note, "start", 12, "normal", MUTED) : "") + "</g>";
  }
  const labelLines = diagram.edges.map((edge) => edge.label ? sizedWrap(edge.label, 150, 12) : ["[...]"]);
  const labelBoxes = placeLabels(routes, labelLines.map(labelSize), [...leaves.map((n) => box(n.id)), ...frameHeaders.map((h) => h.rect), ...placedPills.map((p) => pillBox(p.right, p.cy, p.drill.kind, locale))]);
  for (const [index, points] of routes.entries()) {
    const model = diagram.edges[index]!, attrs = `data-edge="${index}" data-source="${esc(model.source)}" data-target="${esc(model.target)}"`;
    const d = roundedPath(points, 12);
    edges += `<g ${attrs}><path d="${d}" fill="none" stroke="transparent" stroke-width="12"/><path d="${d}" fill="none" stroke="#5d6b78" stroke-width="1.6" stroke-dasharray="7 4" marker-end="url(#arrow)"/></g>`;
    const r = labelBoxes[index];
    if (r) {
      labels += `<g ${attrs}><rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="5" fill="#ffffff" stroke="#d4d4d8"/>`;
      labels += text(r.x + r.width / 2, r.y + 16, labelLines[index]!, "middle", 12, "normal", "#27272a") + "</g>";
    }
  }
  for (const node of leaves) {
    const { x, y, width, height } = box(node.id);
    nodes += `<g data-node="${esc(node.id)}">${c4Shape(node, x, y, width, height)}${c4NodeBody(node, x, y, width, icon, locale)}</g>`;
  }
  const pills = placedPills.map((p) => drillPill(p.right, p.cy, p.drill, p.node.id, true, locale)).join("");
  const area = extent([...ids.map(box), ...frameHeaders.map((h) => h.rect), ...labelBoxes.filter((r): r is Rect => r !== null)], routes);

  const items: LegendEntry[] = [];
  const kinds = [...new Set(leaves.map((n) => n.kind))];
  const kindGlyph = new Map(leafIcons.filter(({ icon }) => icon.source === "kind").map(({ node, icon }) => [node.kind, icon.url]));
  for (const kind of kinds) {
    const paint = `fill="${C4_STYLE[kind].fill}" stroke="${C4_STYLE[kind].stroke}"`, glyph = kindGlyph.get(kind);
    items.push({
      swatch: glyph ? 50 : 30, label: c4Notation(kind, locale),
      draw: (x, base) => (kind === "store" ? cylinder(x, base - 15, 22, 20, 4, paint) : `<rect x="${x}" y="${base - 13}" width="22" height="16" rx="3" ${paint}${kind === "external" ? ' stroke-dasharray="4 2"' : ""}/>`)
        + (glyph ? smallIcon(glyph, x + 28, base - 14, 16, C4_STYLE[kind].stroke) : ""),
    });
  }
  const named = [...leafIcons, ...frameIcons].filter(({ node, icon }) => icon.source !== "kind" || node.kind === "deploymentNode");
  for (const { url, label } of [...new Map(named.map(({ icon }) => [`${icon.url}\u0000${icon.label}`, icon])).values()]) {
    items.push({ swatch: 26, label, draw: (x, base) => smallIcon(url, x, base - 14, 18, "#27272a") });
  }
  const frameSwatch = (fill: string, stroke: string) => (x: number, base: number): string => `<rect x="${x}" y="${base - 13}" width="22" height="16" rx="3" fill="${fill}" stroke="${stroke}" stroke-dasharray="4 2"/>`;
  if (boundaries.some((n) => n.kind !== "deploymentNode")) items.push({ swatch: 30, label: locale === "zh" ? "边界 · 本视图展开的元素" : "Boundary · element opened in this view", draw: frameSwatch("#f8fafc", "#71717a") });
  if (boundaries.some((n) => n.kind === "deploymentNode" && n.tags.length === 0)) items.push({ swatch: 30, label: locale === "zh" ? "部署节点" : "Deployment Node", draw: frameSwatch("#f8fafc", "#71717a") });
  tagKeys.forEach((key, i) => items.push({ swatch: 30, label: `${locale === "zh" ? "部署节点" : "Deployment Node"} ${key}`, draw: frameSwatch(TAG_TINTS[i % TAG_TINTS.length]!.fill, TAG_TINTS[i % TAG_TINTS.length]!.stroke) }));
  if (diagram.groups.length) items.push({ swatch: 30, label: locale === "zh" ? "分组" : "Group", draw: (x, base) => `<rect x="${x}" y="${base - 13}" width="22" height="16" rx="3" fill="#f1f5f9" stroke="#94a3b8" stroke-dasharray="2 2"/>` });
  items.push({ swatch: 30, label: locale === "zh" ? "调用 · 发起方 → 被调用方" : "Call · initiator → callee", draw: (x, base) => `<path d="M${x},${base - 5} h22" stroke="#5d6b78" stroke-width="1.6" stroke-dasharray="5 3" marker-end="url(#arrow)"/>` });
  const drillKinds = new Set([...drills.values()].map((d) => d.kind));
  for (const kind of ["view", "box"] as const) if (drillKinds.has(kind)) items.push(drillLegend(kind, locale));
  return frame(diagram.title, diagram.description, area.width + 56, area.height + 140, `<g transform="translate(${28 - area.x},${95 - area.y})">${frames}${edges}${headers}${nodes}${labels}${pills}</g>`, [items]);
}

const TIER_STYLE: Readonly<Record<LayerTier, { readonly band: string; readonly fill: string; readonly stroke: string }>> = {
  business: { band: "#fff7ed", fill: "#ffedd5", stroke: "#c2410c" },
  architecture: { band: "#eff6ff", fill: "#dbeafe", stroke: "#1d5bbf" },
  store: { band: "#f0fdf4", fill: "#dcfce7", stroke: "#15803d" },
  theory: { band: "#f5f3ff", fill: "#ede9fe", stroke: "#6d28d9" },
};

interface LayersText {
  readonly title: string;
  readonly subtitle: (hasTheory: boolean) => string;
  readonly tiers: Readonly<Record<LayerTier, string>>;
  readonly theoryElement: string;
  readonly empty: string;
  readonly dependency: string;
}

const LAYERS_TEXT: { readonly [L in Locale]: LayersText } = {
  zh: {
    title: "契约分层",
    subtitle: (hasTheory) => hasTheory
      ? "谁引用了谁的定义：被依赖的模块在下方，业务在上，架构居中，数据存储与领域理论垫底"
      : "谁引用了谁的定义：被依赖的模块在下方，业务在上，架构居中，数据存储最深",
    tiers: { business: "业务层", architecture: "架构层", store: "数据存储", theory: "领域理论" },
    theoryElement: "领域理论",
    empty: "暂无契约模块",
    dependency: "依赖关系 · 引用方 → 被引用方（线上为引用的类型名）",
  },
  en: {
    title: "Contract layers",
    subtitle: (hasTheory) => hasTheory
      ? "Who uses whose definitions: modules that others depend on sit lower; business on top, architecture in the middle, data stores and domain theory at the bottom"
      : "Who uses whose definitions: modules that others depend on sit lower; business on top, architecture in the middle, data stores at the bottom",
    tiers: { business: "Business layer", architecture: "Architecture layer", store: "Data store", theory: "Domain theory" },
    theoryElement: "Domain theory",
    empty: "No contract modules yet",
    dependency: "Dependency · user → used module (line labels name the imported definitions)",
  },
};

export async function layersSvg(diagram: LayersDiagram, drills: ReadonlyMap<string, Drill>, titles: ReadonlyMap<string, string> | undefined, locale: Locale): Promise<SvgPart> {
  const t = LAYERS_TEXT[locale];
  const width = 268, height = 76, gutter = 144;
  const labelLines = diagram.imports.map((i) => sizedWrap(i.names.join(", "), 170, 12));
  const graph = layersGraph(diagram, () => ({ width, height }));
  const ids = diagram.modules.map((m) => m.module);
  const pillsAt = (box: (id: string) => Rect): Rect[] => ids.flatMap((id) => {
    const d = drills.get(id), r = box(id);
    return d === undefined ? [] : [pillBox(r.x + r.width - 8, r.y - 2, d.kind, locale)];
  });
  const { box, routes: raw } = await bestLayout([graph], (box) => ({
    boxes: ids.map((id): RouteBox => ({ kind: "node", rect: box(id) })),
    headers: [],
    pills: pillsAt(box),
    edges: diagram.imports.map((i) => ({ source: ids.indexOf(i.from), target: ids.indexOf(i.to) })),
  }));
  const at = (module: string): Rect => { const r = box(module); return { ...r, x: r.x + gutter }; };
  const routes = raw.map((points) => points.map((p) => ({ x: p.x + gutter, y: p.y })));
  const labelBoxes = placeLabels(routes, labelLines.map(labelSize), [...ids.map(at), ...pillsAt(at)]);
  const area = extent([...ids.map(at), ...labelBoxes.filter((r): r is Rect => r !== null)], routes);
  const bandWidth = Math.max(area.x + area.width + 24, 804);
  let bands = "", edges = "", nodes = "", labels = "";
  for (const tier of TIER_ORDER) {
    const members = diagram.modules.filter((m) => m.tier === tier).map((m) => at(m.module));
    if (members.length === 0) continue;
    const top = Math.min(...members.map((r) => r.y)) - 18, bottom = Math.max(...members.map((r) => r.y + r.height)) + 18;
    bands += `<rect x="0" y="${top}" width="${bandWidth}" height="${bottom - top}" rx="8" fill="${TIER_STYLE[tier].band}" stroke="${TIER_STYLE[tier].stroke}" stroke-opacity="0.32"/>`;
    bands += text(18, top + 28, [t.tiers[tier]], "start", 13.5, "bold", TIER_STYLE[tier].stroke);
  }
  for (const [index, points] of routes.entries()) {
    const model = diagram.imports[index]!, attrs = `data-edge="${index}" data-source="${esc(model.from)}" data-target="${esc(model.to)}"`;
    const d = roundedPath(points, 12);
    edges += `<g ${attrs}><path d="${d}" fill="none" stroke="transparent" stroke-width="12"/><path d="${d}" fill="none" stroke="#5d6b78" stroke-width="1.6" marker-end="url(#arrow)"/></g>`;
    const r = labelBoxes[index];
    if (r) {
      labels += `<g ${attrs}><rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="5" fill="#ffffff" stroke="#d4d4d8"/>`;
      labels += text(r.x + r.width / 2, r.y + 16, labelLines[index]!, "middle", 12, "normal", "#27272a") + "</g>";
    }
  }
  for (const m of diagram.modules) {
    const r = at(m.module), style = TIER_STYLE[m.tier];
    const primaryTitle = titles?.get(m.module) ?? m.title;
    const subText = primaryTitle !== m.module ? m.module : (m.element ?? t.theoryElement);
    nodes += `<g data-node="${esc(m.module)}"><rect x="${r.x}" y="${r.y}" width="${r.width}" height="${r.height}" rx="8" fill="${style.fill}" stroke="${style.stroke}" stroke-width="1.5"/>`;
    nodes += text(r.x + r.width / 2, r.y + 30, [primaryTitle], "middle", 14, "bold", INK);
    nodes += `<g font-family="'IBM Plex Mono', 'JetBrains Mono', Menlo, monospace">${text(r.x + r.width / 2, r.y + 52, [subText], "middle", 11.5, "normal", MUTED)}</g></g>`;
    const d = drills.get(m.module);
    if (d !== undefined) labels += drillPill(r.x + r.width - 8, r.y - 2, d, m.module, true, locale);
  }
  if (diagram.modules.length === 0) nodes += text(20, 30, [t.empty]);
  const hasTheory = diagram.modules.some((m) => m.tier === "theory");
  const legendTiers = hasTheory ? TIER_ORDER : TIER_ORDER.filter((tier) => tier !== "theory");
  const legend: LegendEntry[] = [
    ...legendTiers.map((tier): LegendEntry => ({ swatch: 30, label: t.tiers[tier], draw: (x, base) => `<rect x="${x}" y="${base - 13}" width="22" height="16" rx="3" fill="${TIER_STYLE[tier].fill}" stroke="${TIER_STYLE[tier].stroke}"/>` })),
    { swatch: 30, label: t.dependency, draw: (x, base) => `<path d="M${x},${base - 5} h22" stroke="#5d6b78" stroke-width="1.6" marker-end="url(#arrow)"/>` },
    ...(["box", "theory"] as const).filter((kind) => [...drills.values()].some((d) => d.kind === kind)).map((kind) => drillLegend(kind, locale)),
  ];
  return frame(t.title, t.subtitle(hasTheory), bandWidth + 56, area.y + area.height + 160, `<g transform="translate(28,95)">${bands}${edges}${nodes}${labels}</g>`, [legend]);
}

export async function screenshotSvgOnPage(page: Page, image: SvgPart, path: string): Promise<void> {
  await page.setViewportSize({ width: image.width, height: image.height });
  await page.setContent(`<html><body style="margin:0">${image.svg}</body></html>`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path, fullPage: true });
}
