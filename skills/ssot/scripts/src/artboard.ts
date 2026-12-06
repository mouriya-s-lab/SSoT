import { assertNever } from "./diag";
import type { DiagramContent, DiagramKind, SiteDiagram } from "./site";

type Section = "c4" | "deployment" | "contract" | "wiring";

const SECTIONS: readonly Section[] = ["c4", "deployment", "contract", "wiring"];

function sectionName(section: Section): string {
  switch (section) {
    case "c4": return "C4 视图";
    case "deployment": return "部署";
    case "contract": return "契约";
    case "wiring": return "接线";
    default: return assertNever(section);
  }
}

function sectionOf(kind: DiagramKind): Section {
  switch (kind) {
    case "view": return "c4";
    case "deployment": return "deployment";
    case "layers": case "contract": case "box": case "promises": case "types": case "access": case "examples": return "contract";
    case "wirings": case "wiring": case "composition": case "properties": case "trace": return "wiring";
    default: return assertNever(kind);
  }
}

export interface CanvasPage { readonly id: Section; readonly name: string }

export interface CanvasBoard {
  readonly file: string;
  readonly page: Section;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly title: string;
  readonly fit?: false;
  readonly interactive?: true;
}

export interface CanvasEdge { readonly from: string; readonly to: string }

export interface CanvasNote {
  readonly kind: "title";
  readonly page: Section;
  readonly x: number;
  readonly y: number;
  readonly text: string;
  readonly description: string;
}

export interface Canvas {
  readonly version: 1;
  readonly title: string;
  readonly activePage: Section;
  readonly pages: readonly CanvasPage[];
  readonly boards: Readonly<Record<string, CanvasBoard>>;
  readonly edges: Readonly<Record<string, CanvasEdge>>;
  readonly notes: Readonly<Record<string, CanvasNote>>;
}

export interface BoardEntry {
  readonly board: string;
  readonly diagram: string;
  readonly page: Section;
  readonly title: string;
}

export interface Artboard {
  readonly canvas: Canvas;
  readonly files: ReadonlyMap<string, string>;
  readonly entries: readonly BoardEntry[];
}

export type BuildState =
  | { readonly kind: "ok"; readonly diagnostics: number }
  | { readonly kind: "failed"; readonly diagnostics: number };

export const BOARD_DIR = "pages";
const COLUMN_GAP = 320;
const ROW_GAP = 160;
const TITLE_Y = -480;

const esc = (value: string): string => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

function boardIds(diagrams: readonly SiteDiagram[]): Map<string, string> {
  const taken = new Set<string>(), out = new Map<string, string>();
  for (const d of diagrams) {
    const base = d.id.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "diagram";
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    out.set(d.id, id);
  }
  return out;
}

function hitIds(d: SiteDiagram): { readonly nodes: Readonly<Record<string, string>>; readonly edges: readonly string[] } {
  const taken = new Set<string>();
  const claim = (base: string): string => {
    let id = base;
    for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
    taken.add(id);
    return id;
  };
  const safe = (value: string): string => value.replace(/[^A-Za-z0-9_-]/g, "-");
  const nodes = Object.fromEntries(d.nodes.map((id) => [id, claim(`node-${safe(id)}`)]));
  const seen = new Map<string, number>();
  const edges = d.edges.map((e) => {
    const pair = `edge-${safe(e.source)}--${safe(e.target)}`, n = (seen.get(pair) ?? 0) + 1;
    seen.set(pair, n);
    return claim(n === 1 ? pair : `${pair}--${n}`);
  });
  return { nodes, edges };
}

function contentSize(content: DiagramContent): { readonly w: number; readonly h: number } {
  switch (content.kind) {
    case "svg": return { w: content.svg.width, h: content.svg.height };
    case "html": return { w: content.html.width, h: content.html.height };
    default: return assertNever(content);
  }
}

function boardHtml(d: SiteDiagram): string {
  switch (d.content.kind) {
    case "html":
      return d.content.html.html;
    case "svg": {
      const svg = d.content.svg;
      const json = JSON.stringify(hitIds(d)).replaceAll("<", "\\u003c");
      return `<!doctype html>
<html lang="zh">
<head>
<meta charset="utf-8">
<title>${esc(d.title)}</title>
<style>
html, body { margin: 0; background: #fff; }
body { width: ${svg.width}px; height: ${svg.height}px; overflow: hidden; }
#diagram { position: relative; width: ${svg.width}px; height: ${svg.height}px; }
#diagram > svg { display: block; }
#hits { position: absolute; inset: 0; }
#hits > div { position: absolute; }
</style>
</head>
<body>
<div id="diagram">${svg.svg}<div id="hits"></div></div>
<script type="application/json" id="ssot-hits">${json}</script>
<script>
const ids = JSON.parse(document.getElementById("ssot-hits").textContent);
const stage = document.getElementById("diagram"), svg = stage.querySelector("svg"), hits = document.getElementById("hits");
function hit(id, elements) {
  const origin = stage.getBoundingClientRect();
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const el of elements) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) continue;
    left = Math.min(left, r.left); top = Math.min(top, r.top); right = Math.max(right, r.right); bottom = Math.max(bottom, r.bottom);
  }
  if (left === Infinity) return;
  const div = document.createElement("div");
  div.id = id;
  Object.assign(div.style, { left: left - origin.left + "px", top: top - origin.top + "px", width: right - left + "px", height: bottom - top + "px" });
  hits.appendChild(div);
}
ids.edges.forEach((id, index) => hit(id, [...svg.querySelectorAll('[data-edge="' + index + '"]')].filter((g) => g.firstElementChild?.tagName === "rect")));
const groups = new Map();
for (const el of svg.querySelectorAll("[data-header], [data-node]:not([data-frame])")) {
  const node = el.dataset.header ?? el.dataset.node;
  if (ids.nodes[node]) groups.set(node, [...(groups.get(node) ?? []), el]);
}
for (const [node, elements] of groups) hit(ids.nodes[node], elements);
</script>
</body>
</html>
`;
    }
    default:
      return assertNever(d.content);
  }
}

function rootOf(d: SiteDiagram, byId: ReadonlyMap<string, SiteDiagram>): SiteDiagram {
  let at = d;
  for (let parent = at.parent; parent !== null; parent = at.parent) {
    const next = byId.get(parent);
    if (next === undefined) break;
    at = next;
  }
  return at;
}

function stateText(count: number, state: BuildState): string {
  switch (state.kind) {
    case "ok": return `${count} 张图，${state.diagnostics} 条诊断。点图上的节点或卡片留评论，可展开底部原公式核对；图随设计文件自动重画。`;
    case "failed": return `最近一次构建失败（${state.diagnostics} 条诊断，见 ssot serve 的终端），这里仍是上一次成功的 ${count} 张图。`;
    default: return assertNever(state);
  }
}

export function projectArtboard(title: string, allDiagrams: readonly SiteDiagram[], state: BuildState): Artboard {
  const diagrams = allDiagrams.filter((d) => d.audience !== "review");
  const byId = new Map(diagrams.map((d) => [d.id, d]));
  const ids = boardIds(diagrams);
  const pageOf = new Map(diagrams.map((d) => [d.id, sectionOf(rootOf(d, byId).kind)]));
  const sizes = new Map(diagrams.map((d) => [d.id, contentSize(d.content)]));

  const boards: Record<string, CanvasBoard> = {}, edges: Record<string, CanvasEdge> = {}, notes: Record<string, CanvasNote> = {};
  const files = new Map<string, string>(), entries: BoardEntry[] = [];
  const pages: CanvasPage[] = [];
  for (const section of SECTIONS) {
    const members = diagrams.filter((d) => pageOf.get(d.id) === section);
    if (members.length === 0) continue;
    pages.push({ id: section, name: sectionName(section) });
    const inPage = new Set(members.map((d) => d.id));
    const children = new Map<string, SiteDiagram[]>();
    const roots: SiteDiagram[] = [];
    for (const d of members) {
      if (d.parent !== null && inPage.has(d.parent)) children.set(d.parent, [...(children.get(d.parent) ?? []), d]);
      else roots.push(d);
    }
    const depth = new Map<string, number>();
    const measure = (d: SiteDiagram, level: number): void => {
      depth.set(d.id, level);
      for (const c of children.get(d.id) ?? []) measure(c, level + 1);
    };
    for (const r of roots) measure(r, 0);
    const widths: number[] = [];
    for (const d of members) { const level = depth.get(d.id)!; widths[level] = Math.max(widths[level] ?? 0, sizes.get(d.id)!.w); }
    const columnX: number[] = [0];
    for (let level = 1; level < widths.length; level++) columnX[level] = columnX[level - 1]! + widths[level - 1]! + COLUMN_GAP;
    const place = (d: SiteDiagram, top: number): number => {
      const { w, h } = sizes.get(d.id)!, board = ids.get(d.id)!, level = depth.get(d.id)!;
      const file = `${BOARD_DIR}/${board}.html`;
      boards[board] = d.content.kind === "html"
        ? { file, page: section, x: columnX[level]!, y: top, w, h, title: d.title, interactive: true }
        : { file, page: section, x: columnX[level]!, y: top, w, h, title: d.title, fit: false };
      files.set(file, boardHtml(d));
      entries.push({ board, diagram: d.id, page: section, title: d.title });
      let bottom = top + h, next = top;
      for (const c of children.get(d.id) ?? []) {
        edges[`drill-${ids.get(c.id)!}`] = { from: board, to: ids.get(c.id)! };
        const end = place(c, next);
        bottom = Math.max(bottom, end);
        next = end + ROW_GAP;
      }
      return bottom;
    };
    let top = 0;
    for (const r of roots) top = place(r, top) + ROW_GAP;
    notes[`ssot-title-${section}`] = { kind: "title", page: section, x: 0, y: TITLE_Y, text: `${title} · ${sectionName(section)}`, description: stateText(diagrams.length, state) };
  }
  return {
    canvas: { version: 1, title, activePage: pages[0]?.id ?? "c4", pages, boards, edges, notes },
    files,
    entries,
  };
}

const asRecord = (value: unknown): Readonly<Record<string, unknown>> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;

const BOARD_FIELDS = ["file", "page", "w", "h", "title", "fit", "interactive"] as const;
const NOTE_FIELDS = ["kind", "page", "text", "description"] as const;

export function canvasPatch(current: unknown, desired: Canvas): Readonly<Record<string, unknown>> | null {
  const now = asRecord(current) ?? {};
  const nowBoards = asRecord(now.boards) ?? {}, nowEdges = asRecord(now.edges) ?? {}, nowNotes = asRecord(now.notes) ?? {};
  const patch: Record<string, unknown> = {};
  if (now.title !== desired.title) patch.title = desired.title;
  if (JSON.stringify(now.pages) !== JSON.stringify(desired.pages)) patch.pages = desired.pages;

  const relayout = new Set<string>();
  for (const [id, board] of Object.entries(desired.boards)) {
    const was = asRecord(nowBoards[id]);
    if (was === null || was.page !== board.page || was.w !== board.w || was.h !== board.h) relayout.add(board.page);
  }
  for (const [id, value] of Object.entries(nowBoards)) {
    if (desired.boards[id] === undefined) {
      const page = asRecord(value)?.page;
      if (typeof page === "string") relayout.add(page);
    }
  }

  const boards: Record<string, unknown> = {};
  for (const [id, board] of Object.entries(desired.boards)) {
    const was = asRecord(nowBoards[id]);
    const change: Record<string, unknown> = {};
    for (const field of BOARD_FIELDS) if (was?.[field] !== board[field]) change[field] = board[field] ?? null;
    if (relayout.has(board.page) && (was?.x !== board.x || was?.y !== board.y)) { change.x = board.x; change.y = board.y; }
    if (Object.keys(change).length > 0) boards[id] = change;
  }
  for (const id of Object.keys(nowBoards)) if (desired.boards[id] === undefined) boards[id] = null;
  if (Object.keys(boards).length > 0) patch.boards = boards;

  const edges: Record<string, unknown> = {};
  for (const [id, edge] of Object.entries(desired.edges)) {
    const was = asRecord(nowEdges[id]);
    if (was?.from !== edge.from || was?.to !== edge.to) edges[id] = edge;
  }
  for (const id of Object.keys(nowEdges)) if (desired.edges[id] === undefined) edges[id] = null;
  if (Object.keys(edges).length > 0) patch.edges = edges;

  const notes: Record<string, unknown> = {};
  for (const [id, note] of Object.entries(desired.notes)) {
    const was = asRecord(nowNotes[id]);
    if (was === null) { notes[id] = note; continue; }
    const change: Record<string, unknown> = {};
    for (const field of NOTE_FIELDS) if (was[field] !== note[field]) change[field] = note[field];
    if (Object.keys(change).length > 0) notes[id] = change;
  }
  for (const id of Object.keys(nowNotes)) if (id.startsWith("ssot-") && desired.notes[id] === undefined) notes[id] = null;
  if (Object.keys(notes).length > 0) patch.notes = notes;

  return Object.keys(patch).length > 0 ? patch : null;
}
