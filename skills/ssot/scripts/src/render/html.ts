import type { ExampleModule, ExampleValue, VdmModule } from "../compile/vdm";
import type { QuintModule } from "../compile/quint";
import { assertNever } from "../diag";
import type { Participant } from "../participants";
import type { BoxDiagram, BoxObligation } from "./box";
import type { CompositionDiagram } from "./composition";
import type { ExamplesDiagram } from "./examples";
import type { QuintGlossary, QuoteScope, VdmGlossary } from "./glossary";
import { extractStateBinderAliases, plainExampleFact, plainExampleValue, plainVdmClauses, plainVdmExpr, plainVdmType } from "./plain";
import type { TraceDiagram } from "./trace";
import type { PropertiesDiagram } from "./wiring";

export interface HtmlPart {
  readonly width: number;
  readonly height: number;
  readonly html: string;
  readonly body: string;
}

const esc = (value: string): string =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

const safeId = (value: string): string => value.replace(/[^A-Za-z0-9_-]/g, "-");

export const HTML_SHEET_CSS = `
:root {
  --bg-page: #fafafa;
  --bg-surface: #ffffff;
  --bg-subtle: #f4f4f5;
  --bg-inset: #fafafa;
  --ink-primary: #171717;
  --ink-secondary: #525252;
  --ink-muted: #737373;
  --border-hairline: rgba(23, 23, 23, 0.08);
  --border-strong: rgba(23, 23, 23, 0.16);
  --contract-accent: #c2410c;
  --contract-soft: #fff7ed;
  --contract-border: rgba(194, 65, 12, 0.20);
  --behavior-accent: #2563eb;
  --behavior-soft: #eff6ff;
  --behavior-border: rgba(37, 99, 235, 0.20);
  --ok-accent: #15803d;
  --ok-soft: #f0fdf4;
  --ok-border: rgba(21, 128, 61, 0.20);
  --danger-accent: #dc2626;
  --danger-soft: #fef2f2;
  --danger-border: rgba(220, 38, 38, 0.20);
  --change-bg: #fef3c7;
  --change-ink: #92400e;
  --font-sans: "Inter", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono: "JetBrains Mono", "Geist Mono", "SF Mono", "Menlo", "Consolas", monospace;
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 12px;
  --shadow-card: 0 1px 2px rgba(0, 0, 0, 0.04);
}
.sheet, .sheet *, .sheet *::before, .sheet *::after { box-sizing: border-box; }
.sheet {
  padding: 28px 32px 32px;
  display: flex;
  flex-direction: column;
  gap: 20px;
  color: var(--ink-primary);
  font-family: var(--font-sans);
  font-size: 14px;
  line-height: 1.55;
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
}
.header { display: flex; flex-direction: column; gap: 8px; padding-bottom: 18px; border-bottom: 1px solid var(--border-hairline); }
.eyebrow { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; font-weight: 500; color: var(--ink-muted); }
.badge { display: inline-flex; align-items: center; gap: 4px; padding: 2px 8px; border-radius: var(--radius-sm); font-size: 12px; font-weight: 500; line-height: 1.45; white-space: nowrap; }
.badge-contract { background: var(--contract-soft); color: var(--contract-accent); border: 1px solid var(--contract-border); }
.badge-behavior { background: var(--behavior-soft); color: var(--behavior-accent); border: 1px solid var(--behavior-border); }
.badge-ok { background: var(--ok-soft); color: var(--ok-accent); border: 1px solid var(--ok-border); }
.badge-danger { background: var(--danger-soft); color: var(--danger-accent); border: 1px solid var(--danger-border); }
.badge-neutral { background: var(--bg-subtle); color: var(--ink-secondary); border: 1px solid var(--border-hairline); }
.title { margin: 0; font-size: 24px; font-weight: 600; letter-spacing: -0.015em; line-height: 1.25; color: var(--ink-primary); display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.code-id { font-family: var(--font-mono); font-size: 12px; font-weight: 400; color: var(--ink-muted); }
.lead { margin: 0; font-size: 14px; color: var(--ink-secondary); max-width: 78ch; }
.card { background: var(--bg-surface); border: 1px solid var(--border-hairline); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); padding: 20px 24px; display: flex; flex-direction: column; gap: 16px; }
.card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.card-title { margin: 0; font-size: 15px; font-weight: 600; color: var(--ink-primary); display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.card-desc { margin: 4px 0 0; font-size: 13px; color: var(--ink-secondary); }
.section-label { font-size: 12px; font-weight: 500; color: var(--ink-muted); margin: 0 0 8px; }
.rule-callout { background: var(--danger-soft); border: 1px solid var(--danger-border); border-left: 3px solid var(--danger-accent); border-radius: var(--radius-md); padding: 10px 14px; font-size: 13px; color: var(--ink-primary); }
.rule-callout strong { color: var(--danger-accent); font-weight: 600; }
.info-callout { background: var(--behavior-soft); border: 1px solid var(--behavior-border); border-left: 3px solid var(--behavior-accent); border-radius: var(--radius-md); padding: 10px 14px; font-size: 13px; color: var(--ink-primary); }
.info-callout strong { color: var(--behavior-accent); font-weight: 600; }
.ok-callout { background: var(--ok-soft); border: 1px solid var(--ok-border); border-left: 3px solid var(--ok-accent); border-radius: var(--radius-md); padding: 10px 14px; font-size: 13px; color: var(--ink-primary); }
.ok-callout strong { color: var(--ok-accent); font-weight: 600; }
.two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.mini-box { background: var(--bg-inset); border: 1px solid var(--border-hairline); border-radius: var(--radius-md); padding: 12px 16px; }
.mini-box h4 { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: var(--ink-primary); display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.mini-box ul { margin: 0; padding-left: 18px; color: var(--ink-secondary); font-size: 13px; }
.mini-box li { margin-bottom: 4px; }
.mini-box li:last-child { margin-bottom: 0; }
.tag-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.muted { color: var(--ink-muted); }
.changed { display: inline-block; background: var(--change-bg); color: var(--change-ink); font-weight: 600; padding: 1px 6px; border-radius: 4px; }
table.spec-table { width: 100%; border-collapse: collapse; font-size: 13px; border: 1px solid var(--border-hairline); border-radius: var(--radius-md); overflow: hidden; }
table.spec-table th { text-align: left; background: var(--bg-subtle); color: var(--ink-secondary); font-weight: 500; font-size: 12px; padding: 8px 12px; border-bottom: 1px solid var(--border-hairline); }
table.spec-table td { padding: 10px 12px; border-bottom: 1px solid var(--border-hairline); vertical-align: top; }
table.spec-table tr:last-child td { border-bottom: none; }
details.formula { border-top: 1px solid var(--border-hairline); padding-top: 12px; margin-top: 4px; }
details.formula summary { cursor: pointer; list-style: none; display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: var(--radius-sm); background: var(--bg-subtle); font-size: 12px; font-weight: 500; color: var(--ink-secondary); user-select: none; transition: background-color .14s ease, color .14s ease; }
details.formula summary::-webkit-details-marker { display: none; }
details.formula summary:hover { background: rgba(23, 23, 23, 0.08); color: var(--ink-primary); }
.formula-box { margin-top: 10px; background: var(--bg-subtle); border: 1px solid var(--border-hairline); border-radius: var(--radius-md); padding: 12px 14px; font-family: var(--font-mono); font-size: 12px; line-height: 1.65; color: var(--ink-secondary); white-space: pre-wrap; word-break: break-word; }
.op-row { display: grid; grid-template-columns: 240px minmax(0, 1fr); gap: 20px; padding: 16px 0; border-top: 1px solid var(--border-hairline); }
@media (max-width: 720px) { .op-row { grid-template-columns: 1fr; gap: 10px; } }
.op-row:first-of-type { border-top: none; padding-top: 4px; }
.op-meta { display: flex; flex-direction: column; gap: 6px; }
.op-name { font-size: 14px; font-weight: 600; color: var(--ink-primary); }
.rule-list { margin: 0; padding-left: 18px; color: var(--ink-secondary); font-size: 13px; display: flex; flex-direction: column; gap: 6px; }
.rule-list strong { color: var(--ink-primary); font-weight: 600; }
.companion-note { display: flex; align-items: center; justify-content: space-between; gap: 12px; background: var(--bg-surface); border: 1px solid var(--border-hairline); border-radius: var(--radius-lg); padding: 14px 20px; font-size: 13px; color: var(--ink-secondary); box-shadow: var(--shadow-card); }
.flow-wrap { background: var(--bg-inset); border: 1px solid var(--border-hairline); border-radius: var(--radius-md); padding: 16px; display: flex; flex-direction: column; gap: 14px; }
.role-bar { display: flex; flex-wrap: wrap; gap: 8px; }
.role-chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: var(--radius-sm); font-size: 12px; font-weight: 500; background: var(--bg-surface); border: 1px solid var(--border-hairline); color: var(--ink-primary); }
.role-dot { width: 7px; height: 7px; border-radius: 50%; flex: 0 0 auto; }
.lane-flow { display: flex; flex-direction: column; gap: 12px; }
.track { background: var(--bg-surface); border: 1px solid var(--border-hairline); border-radius: var(--radius-md); padding: 14px 16px; }
.track-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.track-title { font-size: 13px; font-weight: 600; color: var(--ink-primary); }
.step-chain { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; }
.step-node { background: var(--bg-inset); border: 1px solid var(--border-hairline); border-radius: var(--radius-md); padding: 10px 12px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.step-node.contract-hit { border-top: 2px solid var(--contract-accent); }
.step-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.step-index { font-family: var(--font-mono); font-size: 11px; color: var(--ink-muted); }
.step-actor { font-size: 11px; font-weight: 600; color: var(--behavior-accent); }
.step-name { font-size: 13px; font-weight: 600; color: var(--ink-primary); overflow-wrap: break-word; }
.step-call { font-size: 11.5px; color: var(--contract-accent); overflow-wrap: break-word; }
.crash-strip { background: var(--danger-soft); border: 1px solid var(--danger-border); border-left: 3px solid var(--danger-accent); border-radius: var(--radius-md); padding: 10px 14px; font-size: 13px; color: var(--ink-primary); display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.safety-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; }
.safety-card { background: var(--bg-inset); border: 1px solid var(--ok-border); border-left: 3px solid var(--ok-accent); border-radius: var(--radius-md); padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; }
.safety-card.failed { border-color: var(--danger-border); border-left-color: var(--danger-accent); background: var(--danger-soft); }
.safety-title { font-size: 13px; font-weight: 600; color: var(--ink-primary); display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.safety-desc { font-size: 13px; color: var(--ink-secondary); }
.witness-row { display: flex; flex-wrap: wrap; gap: 8px; }
.witness-pill { background: var(--bg-surface); border: 1px solid var(--border-hairline); border-radius: var(--radius-md); padding: 6px 12px; font-size: 12.5px; color: var(--ink-primary); display: inline-flex; align-items: center; gap: 8px; }
.dot-ok { width: 7px; height: 7px; border-radius: 50%; background: var(--ok-accent); display: inline-block; }
.dot-miss { width: 7px; height: 7px; border-radius: 50%; background: var(--danger-accent); display: inline-block; }
.story-card { background: var(--bg-surface); border: 1px solid var(--border-hairline); border-radius: var(--radius-lg); overflow: hidden; box-shadow: var(--shadow-card); }
.swim-head { background: var(--bg-subtle); border-bottom: 1px solid var(--border-hairline); font-size: 12px; font-weight: 600; color: var(--ink-secondary); display: grid; }
.swim-head > div { padding: 10px 12px; border-right: 1px solid var(--border-hairline); display: flex; flex-direction: column; justify-content: center; }
.swim-head > div:last-child { border-right: none; }
.lane-title { font-size: 13px; color: var(--ink-primary); font-weight: 600; }
.lane-title.contract { color: var(--contract-accent); }
.lane-sub { font-size: 11px; color: var(--ink-muted); font-weight: 400; margin-top: 2px; }
.swim-row { border-bottom: 1px solid var(--border-hairline); display: grid; position: relative; }
.swim-row:last-child { border-bottom: none; }
.swim-row.final-ok { background: var(--ok-soft); }
.swim-row.final-bad { background: var(--danger-soft); }
.swim-row.crash-row { background: var(--danger-soft); }
.cell-step { padding: 12px 8px; text-align: center; font-family: var(--font-mono); font-weight: 600; font-size: 12px; color: var(--ink-muted); border-right: 1px solid var(--border-hairline); display: flex; align-items: center; justify-content: center; }
.lane-stage { position: relative; padding: 12px 14px; border-right: 1px solid var(--border-hairline); display: flex; flex-direction: column; justify-content: center; gap: 6px; min-height: 58px; }
.lane-stage.no-state { border-right: none; }
.lane-guides { position: absolute; inset: 0; display: grid; pointer-events: none; }
.lane-guides > span { position: relative; }
.lane-guides > span::after { content: ""; position: absolute; top: 0; bottom: 0; left: 50%; width: 1px; background: var(--border-hairline); }
.lane-action { position: relative; z-index: 1; width: 100%; display: flex; flex-direction: column; gap: 6px; }
.action-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; background: var(--bg-surface); border: 1px solid var(--border-hairline); border-radius: var(--radius-md); padding: 7px 11px; font-size: 13px; box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03); }
.action-bar.call { border-left: 3px solid var(--contract-accent); }
.action-bar.msg { border-left: 3px solid var(--behavior-accent); }
.action-bar.crash { border: 1px solid var(--danger-border); border-left: 3px solid var(--danger-accent); background: #ffffff; color: var(--danger-accent); font-weight: 600; }
.action-from { font-size: 11px; font-weight: 600; padding: 2px 6px; border-radius: 4px; background: var(--behavior-soft); color: var(--behavior-accent); white-space: nowrap; }
.action-to { font-size: 11px; font-weight: 600; padding: 2px 6px; border-radius: 4px; background: var(--contract-soft); color: var(--contract-accent); white-space: nowrap; }
.action-to.net { background: #f3e8ff; color: #6b21a8; }
.action-text { color: var(--ink-primary); font-weight: 500; }
.action-sub { margin-left: auto; font-size: 12px; color: var(--ink-muted); white-space: nowrap; }
.cell-state { padding: 10px 14px; font-size: 12.5px; color: var(--ink-secondary); display: flex; flex-direction: column; justify-content: center; gap: 4px; }
.state-kv { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
.state-k { color: var(--ink-muted); font-size: 11.5px; }
.stale-banner { background: var(--danger-soft); border: 1px solid var(--danger-border); border-radius: var(--radius-sm); padding: 7px 10px; font-size: 12.5px; color: var(--danger-accent); font-weight: 500; }
.inflight-banner { background: var(--behavior-soft); border: 1px solid var(--behavior-border); border-radius: var(--radius-sm); padding: 7px 10px; font-size: 12.5px; color: var(--behavior-accent); font-weight: 500; }
.noise-note { padding: 8px 16px; font-size: 12px; color: var(--ink-muted); background: var(--bg-inset); border-bottom: 1px solid var(--border-hairline); }
.case-or { font-size: 12px; color: var(--ink-muted); margin-top: 4px; }
.drill-link { cursor: pointer; transition: background-color .14s cubic-bezier(0.22, 1, 0.36, 1), border-color .14s cubic-bezier(0.22, 1, 0.36, 1), color .14s cubic-bezier(0.22, 1, 0.36, 1); }
.drill-link:hover { border-color: var(--border-strong); text-decoration: underline; text-underline-offset: 2px; }
.drill-card { cursor: pointer; transition: border-color .15s cubic-bezier(0.22, 1, 0.36, 1), box-shadow .15s cubic-bezier(0.22, 1, 0.36, 1), background-color .15s cubic-bezier(0.22, 1, 0.36, 1); }
.drill-card:hover { border-color: var(--border-strong); box-shadow: 0 4px 14px rgba(0, 0, 0, 0.06); }
.drill-pill { cursor: pointer; transition: border-color .14s cubic-bezier(0.22, 1, 0.36, 1), background-color .14s cubic-bezier(0.22, 1, 0.36, 1); }
.drill-pill:hover { border-color: var(--behavior-accent); background: var(--behavior-soft); }
.drill-cue { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 500; color: var(--behavior-accent); white-space: nowrap; }
.drill-cue.contract { color: var(--contract-accent); }
.drill-cue.danger { color: var(--danger-accent); }
`;

function wrapDocument(title: string, width: number, estimatedHeight: number, body: string): HtmlPart {
  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<style>${HTML_SHEET_CSS}
html, body { margin: 0; padding: 0; background: var(--bg-page); }
body { width: ${width}px; }
</style>
</head>
<body>
<div class="sheet">${body}</div>
</body>
</html>
`;
  return { width, height: estimatedHeight, html, body };
}

function poBadge(obligations: readonly BoxObligation[]): { readonly text: string; readonly cls: string } {
  if (obligations.some((o) => o.status === "FAILED")) return { text: "发现证明反例", cls: "badge-danger" };
  if (obligations.length === 0) return { text: "已定义", cls: "badge-neutral" };
  if (obligations.every((o) => o.status === "PROVABLE")) return { text: "全部已证明", cls: "badge-ok" };
  return { text: "已通过采样校验", cls: "badge-ok" };
}

function poTextSummary(obligations: readonly BoxObligation[]): string {
  if (obligations.length === 0) return "无证明义务";
  const failed = obligations.filter((o) => o.status === "FAILED").length;
  const provable = obligations.filter((o) => o.status === "PROVABLE").length;
  const maybe = obligations.filter((o) => o.status === "MAYBE").length;
  const rest = obligations.length - failed - provable - maybe;
  return [
    failed > 0 ? `${failed} 条反例` : "",
    provable > 0 ? `${provable} 条已证` : "",
    maybe > 0 ? `${maybe} 条采样无反例` : "",
    rest > 0 ? `${rest} 条待证` : "",
  ].filter(Boolean).join(" · ");
}

export interface ContractImportRef {
  readonly module: string;
  readonly title: string;
  readonly names: readonly string[];
}

export interface ContractHtmlOptions {
  readonly homeView?: string | null;
  readonly hasExamples?: boolean;
}

export function contractSummaryHtml(
  module: VdmModule,
  box: BoxDiagram,
  glossary: VdmGlossary,
  imports: readonly ContractImportRef[],
  options: ContractHtmlOptions = {},
): HtmlPart {
  const width = 960;
  const stateDef = module.definitions.find((d) => d.category === "state");
  const callableMap = new Map(
    module.definitions.flatMap((d) => (d.category === "operation" || d.category === "function") ? [[d.name, d] as const] : []),
  );

  const componentBadge = options.homeView
    ? `<span class="badge badge-neutral drill-link" data-open="${esc(options.homeView)}" data-open-node="${esc(box.element)}">组件：${esc(box.element)} ↗</span>`
    : `<span>组件：${esc(box.element)}</span>`;

  const depText = imports.length > 0
    ? `<span>·</span><span>依赖：</span>${imports.map((i) => `<span class="badge badge-contract drill-link" data-open="contract:${esc(i.module)}">${esc(i.title)} ↗</span>`).join("")}`
    : "";

  let stateSection = "";
  if (box.state !== null && stateDef?.category === "state") {
    const stateBadge = poBadge(box.state.obligations);
    const aliases = stateDef.inv !== null ? extractStateBinderAliases(stateDef.inv.pattern, stateDef.fields.map((f) => f.name)) : new Map<string, string>();
    const fieldCards = stateDef.fields.map((f) => {
      const label = glossary.fields.get(f.name);
      const title = label?.title ?? f.name;
      const desc = label?.description ? `<div class="muted" style="font-size:12px;margin-top:3px">${esc(label.description)}</div>` : "";
      return `<div class="mini-box">
        <h4><span>${esc(title)}</span><span class="code-id">${esc(f.name)}</span></h4>
        <div class="muted" style="font-size:13px">${esc(plainVdmType(f.type, glossary))}</div>
        ${desc}
      </div>`;
    }).join("");
    const invHtml = stateDef.inv !== null
      ? `<div class="rule-callout"><strong>状态铁律：</strong>${esc(plainVdmClauses(stateDef.inv.expression, { glossary, aliases, resultName: null }).join("；"))}。</div>`
      : "";
    const stateDesc = glossary.stateDescription
      ? `<p class="card-desc">${esc(glossary.stateDescription)}</p>`
      : "";
    stateSection = `<section class="card" id="node-state-${safeId(box.state.name)}" data-node="state:${esc(box.state.name)}">
      <div class="card-head">
        <div>
          <h2 class="card-title">管辖状态与铁律 <span class="code-id">${esc(box.state.name)}</span></h2>
          ${stateDesc}
        </div>
        <span class="badge ${stateBadge.cls}">${esc(stateBadge.text)}</span>
      </div>
      <div class="two-col">${fieldCards}</div>
      ${invHtml}
    </section>`;
  }

  const opRows = box.ports.map((port) => {
    const def = callableMap.get(port.name);
    const info = glossary.callables.get(port.name);
    const opTitle = info?.title ?? port.name;
    const paramText = def
      ? def.params.map((p) => {
          const t = plainVdmType(p.type, glossary);
          return p.name !== null ? `${t} ${p.name}` : t;
        }).join("、")
      : port.inputs.join("、");
    const retText = def ? plainVdmType(def.result.type, glossary) : port.output;
    const sigPlain = `${port.name}(${paramText || "无参数"})${retText === "无返回值" ? "" : ` → ${retText}`}`;
    const env = { glossary, aliases: new Map<string, string>(), resultName: def?.result.name ?? null };
    const preSentences = port.pre !== null ? plainVdmClauses(port.pre.text, env) : [];
    const postSentences = port.post !== null ? plainVdmClauses(port.post.text, env) : [];
    const readTags = (port.ext?.rd ?? []).map((f) => `<span class="badge badge-neutral">读 ${esc(glossary.fields.get(f)?.title ?? f)}</span>`).join("");
    const writeTags = (port.ext?.wr ?? []).map((f) => `<span class="badge badge-contract">写 ${esc(glossary.fields.get(f)?.title ?? f)}</span>`).join("");

    const bullets: string[] = [];
    if (info?.description) bullets.push(`<li><strong>业务说明：</strong>${esc(info.description)}</li>`);
    if (preSentences.length > 0) bullets.push(`<li><strong>调用前提：</strong>${esc(preSentences.join("；"))}。</li>`);
    else bullets.push(`<li><strong>调用前提：</strong>无特殊限制，满足状态铁律时均可调用。</li>`);
    if (postSentences.length > 0) bullets.push(`<li><strong>业务承诺：</strong>${esc(postSentences.join("；"))}。</li>`);
    else bullets.push(`<li><strong>业务承诺：</strong>仅声明接口签名与边界，未在此处限制内部结果。</li>`);

    return `<div class="op-row" id="node-${safeId(port.name)}" data-node="${esc(port.name)}">
      <div class="op-meta">
        <div class="op-name">${esc(opTitle)}${opTitle !== port.name ? ` <span class="code-id">${esc(port.name)}</span>` : ""}</div>
        <div class="code-id">${esc(sigPlain)}</div>
        ${readTags || writeTags ? `<div class="tag-row">${readTags}${writeTags}</div>` : ""}
      </div>
      <ul class="rule-list">${bullets.join("")}</ul>
    </div>`;
  }).join("");

  const rawLines: string[] = [];
  if (box.state !== null) {
    rawLines.push(`state ${box.state.name} (${poTextSummary(box.state.obligations)}):`);
    for (const f of box.state.fields) rawLines.push(`  ${f}`);
    if (box.state.inv) rawLines.push(`  inv ${box.state.inv.text}`);
    if (box.state.init) rawLines.push(`  init ${box.state.init.value ?? box.state.init.clause}`);
  }
  for (const p of box.ports) {
    rawLines.push("");
    rawLines.push(`${p.name}: ${p.inputs.join(" * ") || "()"} ${p.kind === "operation" ? "==>" : "->"} ${p.output} (${poTextSummary(p.obligations)})`);
    if (p.ext) rawLines.push(`  ext rd ${p.ext.rd.join(", ") || "—"} | wr ${p.ext.wr.join(", ") || "—"}`);
    if (p.pre) rawLines.push(`  pre ${p.pre.text}`);
    if (p.post) rawLines.push(`  post ${p.post.text}`);
  }

  const companionHtml = options.hasExamples !== false
    ? `<div class="companion-note drill-card" data-open="examples:${esc(box.module)}">
      <span>具体输入输出例子、拒绝调用反例与错误实现反例</span>
      <span class="drill-cue contract">进入场景举例 →</span>
    </div>`
    : "";

  const body = `
    <header class="header">
      <div class="eyebrow">
        <span class="badge badge-contract">契约总览 · 规则板</span>
        ${componentBadge}
        ${depText}
      </div>
      <h1 class="title">
        ${esc(glossary.moduleTitle)}
        <span class="code-id">${esc(box.module)}</span>
      </h1>
      ${glossary.moduleSummary ? `<p class="lead">${esc(glossary.moduleSummary)}</p>` : ""}
    </header>
    ${stateSection}
    <section class="card">
      <h2 class="card-title">对外提供的 ${box.ports.length} 个${box.ports.every((p) => p.kind === "function") ? "函数" : "操作"}</h2>
      ${opRows || `<p class="muted">本模块未导出操作或函数。</p>`}
      <details class="formula">
        <summary>查看本模块完整 VDM-SL 原文与证明义务 ▸</summary>
        <div class="formula-box">${esc(rawLines.join("\n").trim())}</div>
      </details>
    </section>
    ${companionHtml}
  `;

  const estHeight = 260 + (box.state ? 210 + Math.ceil(box.state.fields.length / 2) * 72 : 0) + Math.max(1, box.ports.length) * 145;
  return wrapDocument(`契约规则 · ${glossary.moduleTitle}`, width, estHeight, body);
}

function diffCellText(before: ExampleValue, after: ExampleValue | null, glossary: VdmGlossary): { readonly text: string; readonly changed: boolean } {
  const bText = plainExampleValue(before, glossary);
  if (after === null) return { text: bText, changed: false };
  const aText = plainExampleValue(after, glossary);
  if (aText === bText) return { text: `${bText}（不变）`, changed: false };
  return { text: `${bText} → ${aText}`, changed: true };
}

function formatSituation(opTitle: string, args: readonly ExampleValue[], fields: readonly string[], before: readonly ExampleValue[], glossary: VdmGlossary): string {
  const argsText = args.map((a) => plainExampleValue(a, glossary)).join(", ");
  const nonEmpty = fields.flatMap((f, i) => {
    const val = plainExampleValue(before[i]!, glossary);
    return val === "空" ? [] : [`${glossary.fields.get(f)?.title ?? f}为「${val}」`];
  });
  const stateNote = nonEmpty.length > 0 ? `，当${nonEmpty.join("、")}时` : fields.length > 0 ? "，当状态为空时" : "";
  return `调用 ${opTitle}(${argsText})${stateNote}`;
}

function formatWrongOutcome(
  writes: readonly string[],
  allowed: readonly { readonly result: ExampleValue | null; readonly after: readonly ExampleValue[]; readonly fresh: boolean }[],
  wrong: { readonly result: ExampleValue | null; readonly after: readonly ExampleValue[] },
  glossary: VdmGlossary,
): string {
  return allowed.map((a) => {
    const parts: string[] = [];
    if (a.result !== null && wrong.result !== null) {
      const aRes = plainExampleValue(a.result, glossary), wRes = plainExampleValue(wrong.result, glossary);
      if (aRes !== wRes) parts.push(`错误返回「${wRes}」而非「${aRes}」${a.fresh && a.result.kind === "token" ? "（新标识）" : ""}`);
    }
    writes.forEach((f, i) => {
      const label = glossary.fields.get(f)?.title ?? f;
      const aVal = plainExampleValue(a.after[i]!, glossary), wVal = plainExampleValue(wrong.after[i]!, glossary);
      if (aVal !== wVal) parts.push(`「${label}」变成 ${wVal} 而非 ${aVal}`);
    });
    return parts.join("，");
  }).filter(Boolean).join("；或者 ");
}

export function examplesHtml(raw: ExampleModule, diagram: ExamplesDiagram, glossary: VdmGlossary, homeView: string | null = null): HtmlPart {
  const width = 1040;
  const backBadge = `<span class="badge badge-contract drill-link" data-open="contract:${esc(diagram.module)}">← 返回契约规则</span>`;
  const compBadge = homeView
    ? `<span class="badge badge-neutral drill-link" data-open="${esc(homeView)}" data-open-node="${esc(diagram.element)}">组件：${esc(diagram.element)} ↗</span>`
    : `<span>组件：${esc(diagram.element)}</span>`;
  if (raw.skipped !== null || diagram.skipped !== null) {
    const body = `
      <header class="header">
        <div class="eyebrow">${backBadge}${compBadge}</div>
        <h1 class="title">${esc(glossary.moduleTitle)} · 场景举例 <span class="code-id">${esc(diagram.module)}</span></h1>
      </header>
      <section class="card"><p class="muted">本模块暂未生成最小例子：${esc(raw.skipped ?? diagram.skipped ?? "")}</p></section>
    `;
    return wrapDocument(`场景举例 · ${glossary.moduleTitle}`, width, 260, body);
  }

  let estimated = 220;
  const portCards = raw.operations.map((op) => {
    const info = glossary.callables.get(op.name);
    const opTitle = info?.title ?? op.name;
    if (op.skipped !== null) {
      estimated += 120;
      return `<section class="card" id="node-port-${safeId(op.name)}" data-node="port:${esc(op.name)}">
        <h2 class="card-title">${esc(opTitle)} <span class="code-id">${esc(op.name)}</span></h2>
        <p class="muted">未生成例子：${esc(op.skipped)}</p>
      </section>`;
    }

    const writes = new Set(op.writes);
    const reads = op.fields.filter((f) => !writes.has(f));
    const accessTags = [
      ...reads.map((f) => `<span class="badge badge-neutral">读 ${esc(glossary.fields.get(f)?.title ?? f)}</span>`),
      ...op.writes.map((f) => `<span class="badge badge-contract">写 ${esc(glossary.fields.get(f)?.title ?? f)}</span>`),
    ].join("");

    const hasResult = op.cases.some((c) => c.outcomes.some((o) => o.result !== null));
    const fieldHeaders = op.fields.map((f) => `<th>${esc(glossary.fields.get(f)?.title ?? f)}</th>`).join("");
    const caseRows = op.cases.map((c) => {
      const whenPlain = c.facts.length > 0
        ? c.facts.map((fact) => plainExampleFact(fact, glossary)).join("，")
        : op.cases.length > 1 ? "其余情况" : "满足调用前提的任意情况";
      const callPlain = `${opTitle}(${c.args.map((a) => plainExampleValue(a, glossary)).join(", ")})`;
      const noteParts = [
        c.outcomes.length + c.more > 1 ? `契约允许以上 ${c.outcomes.length + c.more} 种结果任选其一，不规定具体选哪种` : "",
        c.outcomes.some((o) => o.fresh) ? "「新标识」表示调用前不存在的新身份" : "",
      ].filter(Boolean);
      const multiNote = noteParts.length > 0 ? `<div class="case-or">${esc(noteParts.join("；"))}</div>` : "";

      if (c.outcomes.length === 0) {
        return `<tr><td><strong>${esc(whenPlain)}</strong></td><td>${esc(callPlain)}</td><td colspan="${op.fields.length + (hasResult ? 1 : 0)}" class="muted">在最小例子范围内未找到允许结果</td></tr>`;
      }

      const fieldCols = op.fields.map((f, idx) => {
        const w = op.writes.indexOf(f);
        const lines = c.outcomes.map((o, oi) => {
          const d = diffCellText(c.before[idx]!, w < 0 ? null : o.after[w]!, glossary);
          const prefix = c.outcomes.length > 1 ? `<span class="muted">方案${oi + 1}：</span>` : "";
          return `<div>${prefix}${d.changed ? `<span class="changed">${esc(d.text)}</span>` : esc(d.text)}</div>`;
        }).join("");
        return `<td>${lines}</td>`;
      }).join("");

      const resCol = hasResult
        ? `<td>${c.outcomes.map((o, oi) => {
            const val = o.result === null ? "—" : `${plainExampleValue(o.result, glossary)}${o.fresh && o.result.kind === "token" ? "（新标识）" : ""}`;
            const prefix = c.outcomes.length > 1 ? `<span class="muted">方案${oi + 1}：</span>` : "";
            return `<div>${prefix}<strong>${esc(val)}</strong></div>`;
          }).join("")}${multiNote}</td>`
        : "";

      return `<tr><td><strong>${esc(whenPlain)}</strong>${!hasResult ? multiNote : ""}</td><td>${esc(callPlain)}</td>${fieldCols}${resCol}</tr>`;
    }).join("");

    const env = { glossary, aliases: new Map<string, string>(), resultName: op.result };
    const refusalItems = op.refusals.map((r) => {
      const clause = op.pre[r.conjunct]!;
      const plainClause = plainVdmExpr(clause, env);
      const ex = r.args === null
        ? "在最小例子范围内总能满足"
        : `反例：${formatSituation(opTitle, r.args, op.fields, r.before, glossary)}`;
      return `<li><strong>${esc(plainClause)}</strong><br><span class="muted">${esc(ex)}</span></li>`;
    }).join("");

    const wrongItems = op.wrongs.map((w) => {
      const clause = op.post[w.conjunct]!;
      const plainClause = plainVdmExpr(clause, env);
      const ex = w.args === null
        ? "在最小例子范围内无单独反例"
        : `被排除的错误做法：${formatSituation(opTitle, w.args, op.fields, w.before, glossary)}，却${formatWrongOutcome(op.writes, w.allowed, w.wrong, glossary)}`;
      return `<li><strong>${esc(plainClause)}</strong><br><span class="muted">${esc(ex)}</span></li>`;
    }).join("");

    const rawClauses = [
      ...op.pre.map((c, i) => `pre #${i + 1}: ${c}`),
      ...op.post.map((c, i) => `post #${i + 1}: ${c}`),
    ].join("\n");

    estimated += 300 + op.cases.length * 64 + Math.max(op.refusals.length, op.wrongs.length) * 52;
    return `<section class="card" id="node-port-${safeId(op.name)}" data-node="port:${esc(op.name)}">
      <div class="card-head">
        <div>
          <h2 class="card-title">${esc(opTitle)} <span class="code-id">${esc(op.name)}</span></h2>
          ${(info?.description || op.comment) ? `<p class="card-desc">${esc(info?.description || op.comment)}</p>` : ""}
        </div>
        <div class="tag-row">${accessTags}</div>
      </div>
      <div>
        <p class="section-label">契约允许的结果（每类情况的最小具体例子）</p>
        <table class="spec-table">
          <thead>
            <tr>
              <th style="width:24%">当前情况</th>
              <th style="width:20%">发起调用</th>
              ${fieldHeaders}
              ${hasResult ? `<th style="width:18%">返回结果</th>` : ""}
            </tr>
          </thead>
          <tbody>
            ${caseRows}
            ${op.groups > op.cases.length ? `<tr><td colspan="${2 + op.fields.length + (hasResult ? 1 : 0)}" class="muted">另有 ${op.groups - op.cases.length} 类细微情况未展开</td></tr>` : ""}
          </tbody>
        </table>
      </div>
      <div class="two-col">
        <div class="mini-box">
          <h4>什么时候不允许调用（拒绝反例）</h4>
          ${refusalItems ? `<ul>${refusalItems}</ul>` : `<div class="muted" style="font-size:13px">无前置限制：满足状态铁律时均可调用。</div>`}
        </div>
        <div class="mini-box">
          <h4>绝不允许的错误做法（后置底线）</h4>
          ${wrongItems ? `<ul>${wrongItems}</ul>` : `<div class="muted" style="font-size:13px">未额外限制后置结果。</div>`}
        </div>
      </div>
      ${rawClauses ? `<details class="formula"><summary>查看本操作原始 pre / post 条件表达式 ▸</summary><div class="formula-box">${esc(rawClauses)}</div></details>` : ""}
    </section>`;
  }).join("");

  let stateCard = "";
  if (raw.inv.length > 0) {
    estimated += 210 + raw.inv.length * 52;
    const env = { glossary, aliases: new Map<string, string>(), resultName: null };
    const invItems = raw.inv.map((c) => {
      const plainClause = plainVdmExpr(c.text, env);
      const ex = c.state === null
        ? "在最小例子范围内未找到违反状态"
        : `非法状态反例：${raw.fields.map((f, i) => `${glossary.fields.get(f)?.title ?? f} = ${plainExampleValue(c.state![i]!, glossary)}`).join("，")}`;
      return `<li><strong>${esc(plainClause)}</strong><br><span class="muted">${esc(ex)}</span></li>`;
    }).join("");
    stateCard = `<section class="card" id="node-state" data-node="state">
      <h2 class="card-title">状态铁律反例（绝不允许出现的数据组合）</h2>
      ${raw.stateComment ? `<p class="card-desc">${esc(raw.stateComment)}</p>` : ""}
      <div class="mini-box"><ul>${invItems}</ul></div>
      <details class="formula"><summary>查看原始状态不变式 ▸</summary><div class="formula-box">${esc(raw.inv.map((c) => c.text).join("\n"))}</div></details>
    </section>`;
  }

  const body = `
    <header class="header">
      <div class="eyebrow">
        ${backBadge}
        ${compBadge}
        <span>·</span>
        <span>黄色底纹表示本次调用改写的数据</span>
      </div>
      <h1 class="title">
        ${esc(glossary.moduleTitle)} · 场景举例
        <span class="code-id">${esc(diagram.module)}</span>
      </h1>
      <p class="lead">用最小具体场景展示每个操作的允许结果、拒绝条件与错误反例，帮助无需 VDM 语法也能核对业务边界。</p>
    </header>
    ${portCards}
    ${stateCard}
  `;

  return wrapDocument(`场景举例 · ${glossary.moduleTitle}`, width, estimated, body);
}

export interface WiringOverviewStatus {
  readonly simulated: boolean;
  readonly falsifiedSafety: readonly string[];
  readonly reachedTargets: ReadonlySet<string>;
}

const ROLE_COLORS = ["#1d4ed8", "#0f766e", "#7c3aed", "#b45309", "#0369a1", "#4f46e5"] as const;

export function wiringOverviewHtml(
  module: QuintModule,
  composition: CompositionDiagram,
  properties: PropertiesDiagram,
  participants: readonly Participant[],
  glossary: QuintGlossary,
  contractNames: ReadonlyMap<string, string>,
  contractOps: ReadonlyMap<string, string>,
  status: WiringOverviewStatus,
): HtmlPart {
  const width = 980;
  const actorByStep = new Map<string, Participant>();
  for (const p of participants) for (const a of p.actions) actorByStep.set(a, p);
  const runVars = new Set(participants.flatMap((p) => p.run === null ? [] : [p.run]));
  const crashSteps = new Set(
    composition.edges.flatMap((e) => (e.kind === "put" || e.kind === "update") && runVars.has(e.wire) ? [e.step] : []),
  );

  const callsByStep = new Map<string, { readonly contract: string; readonly ops: readonly string[]; readonly kind: "call" | "read" }[]>();
  const addCall = (step: string, entry: { readonly contract: string; readonly ops: readonly string[]; readonly kind: "call" | "read" }): void => {
    callsByStep.set(step, [...(callsByStep.get(step) ?? []), entry]);
  };
  for (const e of composition.edges) {
    if (e.kind === "call") addCall(e.step, { contract: e.contract, ops: e.operations, kind: "call" });
    else if (e.kind === "read") addCall(e.step, { contract: e.contract, ops: [], kind: "read" });
  }

  const lineOf = new Map(module.decls.filter((d) => d.kind === "action").map((d) => [d.name, d.at?.line ?? 0] as const));
  const allSteps = composition.nodes
    .flatMap((n) => n.kind === "step" ? [n.id] : [])
    .sort((a, b) => (lineOf.get(a) ?? 0) - (lineOf.get(b) ?? 0) || a.localeCompare(b));

  const normalSteps = allSteps.filter((s) => !crashSteps.has(s));
  const tracks = new Map<string, string[]>();
  for (const s of normalSteps) {
    const meta = glossary.actions.get(s);
    const groupName = meta?.section ?? actorByStep.get(s)?.name ?? "业务步骤";
    tracks.set(groupName, [...(tracks.get(groupName) ?? []), s]);
  }

  const usedContracts = composition.nodes.flatMap((n) => n.kind === "contract" ? [n.id] : []);
  const roleChips = [
    ...participants
      .filter((p) => !p.actions.every((a) => crashSteps.has(a)))
      .map((p, i) => `<span class="role-chip"><span class="role-dot" style="background:${ROLE_COLORS[i % ROLE_COLORS.length]}"></span>${esc(p.name)}${p.run !== null ? "（会崩溃重启）" : ""}</span>`),
    ...(usedContracts.length > 0
      ? usedContracts.map((c) => `<span class="role-chip drill-link" data-open="contract:${esc(c)}"><span class="role-dot" style="background:var(--contract-accent)"></span>契约：${esc(contractNames.get(c) ?? c)} ↗</span>`)
      : []),
  ].join("");

  const trackBlocks = [...tracks.entries()].map(([trackTitle, steps], idx) => {
    const nodes = steps.map((step, i) => {
      const actor = actorByStep.get(step);
      const meta = glossary.actions.get(step);
      const label = meta?.title ?? step;
      const calls = callsByStep.get(step) ?? [];
      const callHtml = calls.map((c) => {
        const cTitle = contractNames.get(c.contract) ?? c.contract;
        if (c.kind === "call") {
          const opsText = c.ops.map((o) => contractOps.get(`${c.contract}.${o}`) ?? o).join("、");
          const nodeAttr = c.ops.length === 1 ? ` data-open-node="${esc(c.ops[0]!)}"` : "";
          return `<span class="step-call drill-link" data-open="contract:${esc(c.contract)}"${nodeAttr}>调用 ${esc(cTitle)}·${esc(opsText)} ↗</span>`;
        }
        return `<span class="muted drill-link" style="font-size:11px" data-open="contract:${esc(c.contract)}">读取 ${esc(cTitle)} ↗</span>`;
      }).join("");
      const seq = String(i + 1).padStart(2, "0");
      return `<div class="step-node${calls.some((c) => c.kind === "call") ? " contract-hit" : ""}" id="node-step-${safeId(step)}" data-node="step:${esc(step)}">
        <div class="step-top">
          <span class="step-actor">${esc(actor?.name ?? "系统")}</span>
          <span class="step-index">${seq}</span>
        </div>
        <span class="step-name">${esc(label)}</span>
        ${label !== step ? `<span class="code-id">${esc(step)}</span>` : ""}
        ${callHtml}
      </div>`;
    }).join("");
    return `<div class="track">
      <div class="track-head">
        <span class="track-title">路径 ${idx + 1} · ${esc(trackTitle)}</span>
        <span class="badge badge-neutral">${steps.length} 步</span>
      </div>
      <div class="step-chain">${nodes}</div>
    </div>`;
  }).join("");

  const crashNames = [...crashSteps].map((s) => {
    const meta = glossary.actions.get(s);
    return meta?.description || meta?.title || s;
  });
  const crashStrip = crashSteps.size > 0
    ? `<div class="crash-strip" id="node-step-${safeId([...crashSteps][0]!)}" data-node="step:${esc([...crashSteps][0]!)}">
        <div>
          <strong style="color:var(--danger-accent)">故障扰动（随时可能发生）：</strong>
          ${esc(crashNames.join("；"))}
        </div>
        <span class="badge badge-danger">进程中断</span>
      </div>`
    : "";

  const falsified = new Set(status.falsifiedSafety);
  const safetyCards = (properties.conjuncts.length > 0 ? properties.conjuncts : properties.safety !== null ? [properties.safety] : []).map((c, idx) => {
    const info = glossary.properties.get(c.name);
    const title = info?.title && info.title !== c.name ? info.title : `底线 ${idx + 1}：${c.name}`;
    const desc = info?.description || c.comment.join(" ") || "必须在模拟的每一步状态中持续成立。";
    const bad = status.simulated && (falsified.has(c.name) || falsified.has("safety"));
    const badgeCls = !status.simulated ? "badge-neutral" : bad ? "badge-danger" : "badge-ok";
    const badgeText = !status.simulated ? "待模拟" : bad ? "发现违例 →" : "通过";
    const drillAttr = bad ? ` data-open="trace:${esc(module.name)}:violation"` : "";
    return `<div class="safety-card${bad ? " failed drill-card" : ""}" id="node-property-${safeId(c.name)}" data-node="property:${esc(c.name)}"${drillAttr}>
      <div class="safety-title">
        <span>${esc(title)}</span>
        <span class="badge ${badgeCls}">${badgeText}</span>
      </div>
      <div class="safety-desc">${esc(desc)}</div>
      <details class="formula">
        <summary>查看 Quint 原公式（${esc(c.name)}） ▸</summary>
        <div class="formula-box">${esc(c.text)}</div>
      </details>
    </div>`;
  }).join("");

  const targetPills = properties.targets.map((t) => {
    const info = glossary.properties.get(t.name);
    const label = info?.title && info.title !== t.name ? info.title : t.comment[0] ?? t.name;
    const reached = status.simulated && status.reachedTargets.has(t.name);
    const dot = !status.simulated ? `<span class="role-dot" style="background:var(--ink-muted)"></span>` : `<span class="${reached ? "dot-ok" : "dot-miss"}"></span>`;
    const stateLabel = !status.simulated ? "待模拟" : reached ? "查看故事板 →" : "未到达";
    const drillAttr = reached ? ` data-open="trace:${esc(module.name)}:${esc(t.name)}"` : "";
    return `<span class="witness-pill${reached ? " drill-pill" : ""}" id="node-target-${safeId(t.name)}" data-node="target:${esc(t.name)}"${drillAttr}>
      ${dot}
      <span>${esc(label)}</span>
      <span class="${reached ? "drill-cue" : "code-id"}">${stateLabel}</span>
    </span>`;
  }).join("");

  const anyFailed = status.simulated && status.falsifiedSafety.length > 0;
  const overallBadgeCls = !status.simulated ? "badge-neutral" : anyFailed ? "badge-danger drill-link" : "badge-ok";
  const overallBadgeText = !status.simulated ? "尚未模拟（缺少参与者声明）" : anyFailed ? "存在违例 · 查看违例故事板 →" : "全部通过模拟检查";
  const overallDrillAttr = anyFailed ? ` data-open="trace:${esc(module.name)}:violation"` : "";
  const body = `
    <header class="header">
      <div class="eyebrow">
        <span class="badge badge-behavior drill-link" data-open="wirings">← 接线总览</span>
        ${usedContracts.length > 0 ? `<span>涉及契约：</span>${usedContracts.map((c) => `<span class="badge badge-contract drill-link" data-open="contract:${esc(c)}">${esc(contractNames.get(c) ?? c)} ↗</span>`).join("")}` : ""}
      </div>
      <h1 class="title">
        ${esc(glossary.title)}
        <span class="code-id">${esc(module.name)}</span>
      </h1>
      ${glossary.concern.length > 0 ? `<p class="lead"><strong>核心担心：</strong>${esc(glossary.concern.join(" "))}</p>` : ""}
    </header>
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">参与角色与业务流程地图</h2>
          <p class="card-desc">按业务路径拆解每一步由谁执行、调用哪个契约；点击任意契约标注进入契约详情。</p>
        </div>
      </div>
      <div class="flow-wrap">
        <div class="role-bar">${roleChips}</div>
        <div class="lane-flow">${trackBlocks}${crashStrip}</div>
      </div>
    </section>
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">系统绝对不能打破的底线（${Math.max(properties.conjuncts.length, properties.safety ? 1 : 0)} 条）</h2>
          <p class="card-desc">由 Quint 随机模拟在每一步状态持续检查。</p>
        </div>
        <span class="badge ${overallBadgeCls}"${overallDrillAttr}>${overallBadgeText}</span>
      </div>
      ${safetyCards ? `<div class="safety-grid">${safetyCards}</div>` : `<p class="muted">本模块未声明安全底线。</p>`}
      ${properties.targets.length > 0 ? `<div><p class="section-label">关键业务场景覆盖（点击已到达的场景进入极简故事板）</p><div class="witness-row">${targetPills}</div></div>` : ""}
    </section>
  `;

  const estHeight = 360 + tracks.size * 155 + (crashSteps.size > 0 ? 70 : 0) + Math.ceil(Math.max(1, properties.conjuncts.length) / 2) * 140 + (properties.targets.length > 0 ? 85 : 0);
  return wrapDocument(`流程与底线 · ${glossary.title}`, width, estHeight, body);
}

function readableCellText(text: string, quotes: ReadonlyMap<string, string>): string {
  if (text === "∅" || text === "—") return "空";
  let out = text.replaceAll("∅", "空").replaceAll("→", " → ");
  if (out.startsWith("{") && out.endsWith("}")) out = out.slice(1, -1);
  for (const [k, v] of quotes) {
    out = out.replace(new RegExp(`\\b${k}\\b`, "g"), v);
  }
  return out;
}

export function traceHtml(
  diagram: TraceDiagram,
  glossary: QuintGlossary,
  contractNames: ReadonlyMap<string, string>,
  contractOps: ReadonlyMap<string, string>,
  fieldLabels: ReadonlyMap<string, string>,
  quoteScope: QuoteScope,
  rawFormula: string | null,
): HtmlPart {
  const { shared: quotes } = quoteScope;
  const hasColumns = diagram.columns.length > 0;
  const laneCount = Math.max(1, diagram.lanes.length);
  const laneTrack = diagram.lanes.map(() => "minmax(125px, 1fr)").join(" ");
  const gridCols = hasColumns ? `44px ${laneTrack} 260px` : `44px ${laneTrack}`;
  const width = Math.max(960, 44 + laneCount * 155 + (hasColumns ? 260 : 0) + 64);

  const laneById = new Map(diagram.lanes.map((l) => [l.id, l] as const));
  const laneName = (id: string): string => {
    const lane = laneById.get(id);
    if (!lane) return id;
    return lane.kind === "contract" ? (contractNames.get(lane.id) ?? lane.title) : lane.title;
  };
  const actionLabel = (action: string): string => glossary.actions.get(action)?.title ?? action;
  const colLabel = (col: string): string => {
    const direct = fieldLabels.get(col) ?? glossary.vars.get(col)?.title;
    if (direct) return direct;
    const dot = col.indexOf(".");
    if (dot >= 0) {
      const f = col.slice(dot + 1);
      return fieldLabels.get(f) ?? col;
    }
    return col;
  };

  const msgLabel = (label: string): string => {
    const space = label.indexOf(" ");
    if (space < 0) return readableCellText(label, quotes);
    const ch = label.slice(0, space), payload = label.slice(space + 1);
    const chName = colLabel(ch);
    return `${chName} ${readableCellText(payload, quotes)}`;
  };
  const sentAt = new Map<number, (typeof diagram.messages)[number][]>();
  const recvAt = new Map<number, (typeof diagram.messages)[number][]>();
  const inFlight = diagram.messages.filter((m) => m.to.step === null);
  for (const m of diagram.messages) {
    sentAt.set(m.from.step, [...(sentAt.get(m.from.step) ?? []), m]);
    if (m.to.step !== null) recvAt.set(m.to.step, [...(recvAt.get(m.to.step) ?? []), m]);
  }

  const headHtml = `<div class="swim-head" style="grid-template-columns:${gridCols}">
    <div style="text-align:center">步</div>
    ${diagram.lanes.map((l) => `<div${l.kind === "contract" ? ` class="drill-link" data-open="contract:${esc(l.id)}"` : ""}>
      <span class="lane-title${l.kind === "contract" ? " contract" : ""}">${esc(laneName(l.id))}${l.kind === "contract" ? " ↗" : ""}</span>
      <span class="lane-sub">${esc(l.kind === "contract" ? "持久化契约" : l.sub.includes("崩溃") ? "会崩溃重启" : "参与角色")}</span>
    </div>`).join("")}
    ${hasColumns ? `<div><span class="lane-title">关键状态变化</span><span class="lane-sub">黄色底纹为本步变更</span></div>` : ""}
  </div>`;

  const guides = `<div class="lane-guides" style="grid-template-columns:repeat(${laneCount}, 1fr)">${diagram.lanes.map(() => "<span></span>").join("")}</div>`;
  const foldedTotal = diagram.rows.reduce((sum, r) => sum + (r.kind === "folded" ? r.steps.length : 0), 0);

  let stepSeq = 0;
  let estimated = 260;
  const rowsHtml = diagram.rows.map((row) => {
    switch (row.kind) {
      case "folded": {
        estimated += 38;
        const names = [...new Set(row.actions.map(actionLabel))].join("、");
        return `<div class="noise-note">已折叠 ${row.steps.length} 步无关步骤（原第 ${row.steps[0]}${row.steps.length > 1 ? `–${row.steps.at(-1)}` : ""} 步：${esc(names)}）</div>`;
      }
      case "initial": {
        estimated += 52;
        const stateCells = hasColumns
          ? `<div class="cell-state">${diagram.columns.map((c, i) => `<div class="state-kv"><span class="state-k">${esc(colLabel(c))}：</span><span>${esc(readableCellText(row.cells[i]!.text, quotes))}</span></div>`).join("")}</div>`
          : "";
        return `<div class="swim-row" style="grid-template-columns:${gridCols}" id="node-step-0" data-node="step:0">
          <div class="cell-step">0</div>
          <div class="lane-stage${hasColumns ? "" : " no-state"}" style="grid-column:2 / ${2 + laneCount}">${guides}<div class="lane-action"><span class="muted" style="font-size:12.5px">初始状态</span></div></div>
          ${stateCells}
        </div>`;
      }
      case "restart": {
        stepSeq++;
        estimated += 68;
        const who = row.restarts.map((r) => `${laneName(r.lane)} 崩溃重启：运行 #${r.from} → #${r.to}（进程内进度丢失，持久契约与在途消息保留）`).join("；") || `${actionLabel(row.action)}（进程重启）`;
        const stateCells = hasColumns
          ? `<div class="cell-state">${diagram.columns.map((c, i) => {
              const cell = row.cells[i]!;
              const text = readableCellText(cell.text, quotes);
              return `<div class="state-kv"><span class="state-k">${esc(colLabel(c))}：</span>${cell.changed ? `<span class="changed">${esc(text)}</span>` : `<span>${esc(text)}</span>`}</div>`;
            }).join("")}</div>`
          : "";
        return `<div class="swim-row crash-row" style="grid-template-columns:${gridCols}" id="node-step-${row.step}" data-node="step:${row.step}">
          <div class="cell-step" style="color:var(--danger-accent)">${stepSeq}</div>
          <div class="lane-stage${hasColumns ? "" : " no-state"}" style="grid-column:2 / ${2 + laneCount}">${guides}<div class="lane-action"><div class="action-bar crash"><span>× ${esc(who)}</span></div></div></div>
          ${stateCells}
        </div>`;
      }
      case "step": {
        stepSeq++;
        estimated += 76 + (row.final ? inFlight.length * 44 : 0);
        const actor = `${laneName(row.lane)}${row.run ? ` #${row.run}` : ""}`;
        const sent = sentAt.get(row.step) ?? [];
        const recv = recvAt.get(row.step) ?? [];
        let barHtml = "";
        if (row.call !== null) {
          const cName = contractNames.get(row.call.contract) ?? row.call.contract;
          const opName = row.call.operation ? (contractOps.get(`${row.call.contract}.${row.call.operation}`) ?? row.call.operation) : row.call.label;
          const callQuotes = quoteScope.modules.get(row.call.contract);
          if (callQuotes === undefined) throw new Error(`轨迹调用的 ${row.call.contract} 不是契约模块`);
          const argsText = row.call.args && row.call.args.length > 0 ? `(${row.call.args.map((a) => readableCellText(a, callQuotes)).join(", ")})` : "";
          const retText = row.call.result !== null ? `返回：${readableCellText(row.call.result, callQuotes)}` : "";
          barHtml = `<div class="action-bar call">
            <span class="action-from">${esc(actor)}</span>
            <span class="muted">→</span>
            <span class="drill-link" data-open="contract:${esc(row.call.contract)}"${row.call.operation ? ` data-open-node="${esc(row.call.operation)}"` : ""}><span class="action-to">${esc(cName)}</span></span>
            <span class="action-text">${esc(opName)}${esc(argsText)}</span>
            ${retText ? `<span class="action-sub">${esc(retText)}</span>` : ""}
          </div>`;
        } else if (sent.length > 0) {
          const target = laneName(sent[0]!.to.lane);
          const msgSummary = sent.map((m) => msgLabel(m.label)).join("；");
          barHtml = `<div class="action-bar msg">
            <span class="action-from">${esc(actor)}</span>
            <span class="muted">→</span>
            <span class="action-to net">${esc(target)}</span>
            <span class="action-text">${esc(actionLabel(row.action))}</span>
            <span class="action-sub">${esc(msgSummary)}</span>
          </div>`;
        } else {
          barHtml = `<div class="action-bar msg">
            <span class="action-from">${esc(actor)}</span>
            <span class="action-text">${esc(actionLabel(row.action))}</span>
          </div>`;
        }

        const recvNotes = recv.map((m) => {
          const cls = m.stale !== null ? "stale-banner" : "inflight-banner";
          return `<div class="${cls}">收到来自「${esc(laneName(m.from.lane))}」的消息：${esc(msgLabel(m.label))}${m.stale !== null ? `（${esc(m.stale)}）` : ""}</div>`;
        }).join("");

        const tailNotes = row.final
          ? inFlight.map((m) => {
              const cls = m.stale !== null ? "stale-banner" : "inflight-banner";
              return `<div class="${cls}">仍在网络中尚未送达：${esc(laneName(m.from.lane))} → ${esc(laneName(m.to.lane))}（${esc(msgLabel(m.label))}）${m.stale !== null ? ` · ${esc(m.stale)}` : ""}</div>`;
            }).join("")
          : "";

        const stateCells = hasColumns
          ? `<div class="cell-state">${diagram.columns.map((c, i) => {
              const cell = row.cells[i]!;
              const text = readableCellText(cell.text, quotes);
              return `<div class="state-kv"><span class="state-k">${esc(colLabel(c))}：</span>${cell.changed ? `<span class="changed">${esc(text)}</span>` : `<span>${esc(text)}</span>`}</div>`;
            }).join("")}</div>`
          : "";

        const finalCls = row.final ? (diagram.kind === "violation" ? " final-bad" : " final-ok") : "";
        const numColor = row.final ? (diagram.kind === "violation" ? "var(--danger-accent)" : "var(--ok-accent)") : "var(--ink-muted)";
        return `<div class="swim-row${finalCls}" style="grid-template-columns:${gridCols}" id="node-step-${row.step}" data-node="step:${row.step}">
          <div class="cell-step" style="color:${numColor}">${stepSeq}</div>
          <div class="lane-stage${hasColumns ? "" : " no-state"}" style="grid-column:2 / ${2 + laneCount}">${guides}<div class="lane-action">${barHtml}${recvNotes}${tailNotes}</div></div>
          ${stateCells}
        </div>`;
      }
      default:
        return assertNever(row);
    }
  }).join("");

  const targetMeta = glossary.properties.get(diagram.target);
  const pageTitle = diagram.kind === "violation"
    ? diagram.headline
    : (targetMeta?.title && targetMeta.title !== diagram.target ? targetMeta.title : diagram.headline);
  const leadDetail = diagram.kind === "witness" && targetMeta?.description
    ? targetMeta.description
    : diagram.detail.join(" ");
  const rawSteps = diagram.rows
    .flatMap((r) => r.kind === "step" ? [`step ${r.step}: ${r.action}${r.call ? ` [${r.call.label}]` : ""}`] : r.kind === "restart" ? [`step ${r.step}: ${r.action} (restart)`] : [])
    .join(" → ");

  const body = `
    <header class="header">
      <div class="eyebrow">
        <span class="badge badge-behavior drill-link" data-open="wiring:${esc(diagram.module)}">← 返回流程与底线</span>
        <span class="badge ${diagram.kind === "violation" ? "badge-danger" : "badge-ok"}">${diagram.kind === "violation" ? "违例故事板 · 安全底线被打破" : "场景故事板 · 已验证可到达"}</span>
        ${diagram.focus.length > 0 ? `<span>聚焦对象：${esc(diagram.focus.join("、"))}</span>` : ""}
        ${foldedTotal > 0 ? `<span>·</span><span>已自动折叠 ${foldedTotal} 步无关步骤</span>` : ""}
      </div>
      <h1 class="title">
        ${esc(pageTitle)}
        <span class="code-id">${esc(diagram.target)}</span>
      </h1>
      ${leadDetail || diagram.question !== null
        ? `<p class="lead">${esc(leadDetail)}${diagram.question !== null ? ` <strong>${esc(diagram.question)}</strong>` : ""}</p>`
        : ""}
    </header>
    <section class="story-card">
      ${headHtml}
      ${rowsHtml}
    </section>
    <details class="formula" style="border-top:none;padding-top:0">
      <summary>查看原始模拟来源与底层步序（${esc(diagram.source)}） ▸</summary>
      <div class="formula-box">${esc([rawFormula ? `目标公式：${rawFormula}` : "", `关键步序：${rawSteps}`].filter(Boolean).join("\n"))}</div>
    </details>
  `;

  return wrapDocument(`${diagram.kind === "violation" ? "违例" : "场景"} · ${pageTitle}`, width, estimated, body);
}

export interface WiringIndexContract {
  readonly module: string;
  readonly title: string;
}

export interface WiringIndexItem {
  readonly module: string;
  readonly title: string;
  readonly concern: readonly string[];
  readonly contracts: readonly WiringIndexContract[];
  readonly steps: number;
  readonly safetyCount: number;
  readonly targetCount: number;
  readonly simulated: boolean;
  readonly hasViolation: boolean;
}

export function wiringsIndexHtml(items: readonly WiringIndexItem[]): HtmlPart {
  const width = 820;
  const cards = items.map((item) => {
    const badgeCls = !item.simulated ? "badge-neutral" : item.hasViolation ? "badge-danger" : "badge-ok";
    const badgeText = !item.simulated ? "待补充参与者声明" : item.hasViolation ? "发现违例" : "底线全部通过";
    return `<section class="card drill-card" id="node-${safeId(item.module)}" data-node="${esc(item.module)}" data-open="wiring:${esc(item.module)}">
    <div class="card-head">
      <div>
        <h2 class="card-title">${esc(item.title)} <span class="code-id">${esc(item.module)}</span></h2>
        ${item.concern.length > 0 ? `<p class="card-desc">${esc(item.concern.join(" "))}</p>` : ""}
      </div>
      <span class="badge ${badgeCls}">${badgeText}</span>
    </div>
    <div class="tag-row">
      ${item.contracts.map((c) => `<span class="badge badge-contract drill-link" data-open="contract:${esc(c.module)}">契约：${esc(c.title)} ↗</span>`).join("")}
      <span class="badge badge-neutral">${item.steps} 个步骤</span>
      <span class="badge badge-neutral">${item.safetyCount} 条底线</span>
      <span class="badge badge-neutral">${item.targetCount} 个关键场景</span>
      <span class="drill-cue" style="margin-left:auto">进入流程与底线 →</span>
    </div>
  </section>`;
  }).join("");

  const body = `
    <header class="header">
      <div class="eyebrow"><span class="badge badge-behavior">接线总览 · Quint</span></div>
      <h1 class="title">并发与跨组件协作清单</h1>
      <p class="lead">每张接线图围绕一个具体并发或崩溃担心展开，点击任意卡片进入对应的角色流程地图、安全底线与场景故事板。</p>
    </header>
    ${cards}
  `;
  return wrapDocument("接线总览", width, 200 + items.length * 165, body);
}
