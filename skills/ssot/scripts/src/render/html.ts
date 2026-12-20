import type { ExampleFunction, ExampleModule, ExampleOperation, ExampleValue, ProofObligation, VdmModule } from "../compile/vdm";
import type { QuintModule } from "../compile/quint";
import { assertNever } from "../diag";
import type { Participant } from "../participants";
import { type BoxDiagram, type BoxObligation, formatTypeParams, vdmTypeName } from "./box";
import type { CompositionDiagram } from "./composition";
import type { Locale } from "../locale";
import { type ExamplesDiagram, caseLabels, coverageOf, exampleSkipText, sameExampleValue, theoryAllowedNote } from "./examples";
import type { QuintGlossary, QuoteScope, VdmGlossary } from "./glossary";
import { extractStateBinderAliases, plainExampleFact, plainExampleSituation, plainExampleValue, plainVdmClauses, plainVdmExpr, plainVdmType, plainWrongOutcome } from "./plain";
import { type TraceDiagram, columnVariable, traceCellText, traceCrashText, traceValueText } from "./trace";
import type { TypesDiagram } from "./types";
import type { PropertiesDiagram } from "./wiring";
import type { GherkinScenarioKind, WorkbenchGherkinFeature, WorkbenchGherkinScenario } from "../viewer/types";

export interface HtmlPart {
  readonly width: number;
  readonly height: number;
  readonly html: string;
  readonly body: string;
}

const esc = (value: string): string =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

const safeId = (value: string): string => value.replace(/[^A-Za-z0-9_-]/g, "-");

const CHEV_RIGHT_SVG = `<svg class="summary-chev" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.75L10.25 8 6 12.25"/></svg>`;
const DIFF_ARROW_SVG = `<svg class="diff-arrow" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h10M9.5 4.5L13 8l-3.5 3.5"/></svg>`;
const STEP_ARROW_SVG = `<svg class="step-flow-arrow" width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8h9M9 4.5L12.5 8 9 11.5"/></svg>`;

function titleWithId(title: string, id: string): string {
  const same = title.trim() === id.trim();
  return same ? esc(title) : `${esc(title)} <span class="code-id">${esc(id)}</span>`;
}

function splitCamelWbr(value: string): string {
  return esc(value)
    .replace(/([a-z0-9])([A-Z])/g, "$1<wbr>$2")
    .replace(/_/g, "_<wbr>");
}

export const HTML_SHEET_CSS = `
:root {
  --bg-page: #f7f7f8;
  --bg-surface: #ffffff;
  --bg-subtle: #f1f2f4;
  --bg-inset: #f6f6f8;
  --ink-primary: #171717;
  --ink-secondary: #4a4a52;
  --ink-muted: #5c5c66;
  --border-hairline: rgba(23, 23, 23, 0.09);
  --border-strong: rgba(23, 23, 23, 0.18);
  --contract-accent: #c2410c;
  --contract-ink: #9a3412;
  --contract-soft: #fff7ed;
  --contract-border: rgba(194, 65, 12, 0.22);
  --theory-accent: #6d28d9;
  --theory-ink: #5b21b6;
  --theory-soft: #f5f3ff;
  --theory-border: rgba(109, 40, 217, 0.22);
  --behavior-accent: #1d5bbf;
  --behavior-ink: #1e40af;
  --behavior-soft: #eff6ff;
  --behavior-border: rgba(29, 91, 191, 0.22);
  --ok-accent: #15803d;
  --ok-ink: #166534;
  --ok-soft: #f0fdf4;
  --ok-border: rgba(21, 128, 61, 0.22);
  --danger-accent: #b91c1c;
  --danger-soft: #fef2f2;
  --danger-border: rgba(185, 28, 28, 0.24);
  --change-bg: #fef3c7;
  --change-ink: #92400e;
  --font-sans: "IBM Plex Sans", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", -apple-system, BlinkMacSystemFont, sans-serif;
  --font-mono: "IBM Plex Mono", "SF Mono", "Menlo", "Consolas", monospace;
  --radius-sm: 6px;
  --radius-md: 8px;
  --radius-lg: 10px;
  --shadow-card: 0 1px 2px rgba(0, 0, 0, 0.04);
}
.sheet ::selection { background: rgba(29, 91, 191, 0.16); color: var(--ink-primary); }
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
.header { display: flex; flex-direction: column; gap: 10px; padding-bottom: 18px; border-bottom: 1px solid var(--border-hairline); }
.meta-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12.5px; font-weight: 500; color: var(--ink-muted); }
.badge { display: inline-flex; align-items: center; gap: 5px; padding: 2px 9px; border-radius: var(--radius-sm); font-size: 12px; font-weight: 500; line-height: 1.5; white-space: nowrap; }
.badge-contract { background: var(--contract-soft); color: var(--contract-ink); }
.badge-theory { background: var(--theory-soft); color: var(--theory-ink); }
.badge-behavior { background: var(--behavior-soft); color: var(--behavior-ink); }
.badge-ok { background: var(--ok-soft); color: var(--ok-ink); }
.badge-danger { background: var(--danger-soft); color: var(--danger-accent); }
.badge-neutral { background: var(--bg-subtle); color: var(--ink-secondary); }
.title { margin: 0; font-size: 24px; font-weight: 600; letter-spacing: -0.018em; line-height: 1.25; color: var(--ink-primary); display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.code-id { font-family: var(--font-mono); font-size: 12px; font-weight: 400; color: var(--ink-muted); }
.lead { margin: 0; font-size: 14px; color: var(--ink-secondary); max-width: 44em; text-wrap: pretty; }
.card { background: var(--bg-surface); border: 1px solid var(--border-hairline); border-radius: var(--radius-lg); box-shadow: var(--shadow-card); padding: 20px 24px; display: flex; flex-direction: column; gap: 16px; }
.card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.card-title { margin: 0; font-size: 15.5px; font-weight: 600; color: var(--ink-primary); display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.card-desc { margin: 4px 0 0; font-size: 13px; color: var(--ink-secondary); max-width: 48em; text-wrap: pretty; }
.section-label { font-size: 12px; font-weight: 600; color: var(--ink-muted); margin: 0 0 8px; }
.invariant-callout { background: var(--contract-soft); border-radius: var(--radius-md); padding: 12px 16px; font-size: 13px; color: var(--ink-primary); display: flex; flex-direction: column; gap: 6px; }
.invariant-callout strong { color: var(--contract-ink); font-weight: 600; }
.invariant-callout ul { margin: 2px 0 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; color: var(--ink-primary); }
.rule-callout { background: var(--danger-soft); border-radius: var(--radius-md); padding: 12px 16px; font-size: 13px; color: var(--ink-primary); }
.rule-callout strong { color: var(--danger-accent); font-weight: 600; }
.info-callout { background: var(--behavior-soft); border-radius: var(--radius-md); padding: 12px 16px; font-size: 13px; color: var(--ink-primary); line-height: 1.6; }
.info-callout strong { color: var(--behavior-ink); font-weight: 600; }
.info-callout code { font-family: var(--font-mono); font-size: 12px; background: rgba(29, 91, 191, 0.08); color: var(--behavior-ink); padding: 1px 5px; border-radius: 4px; }
.ok-callout { background: var(--ok-soft); border-radius: var(--radius-md); padding: 12px 16px; font-size: 13px; color: var(--ink-primary); }
.ok-callout strong { color: var(--ok-ink); font-weight: 600; }
.two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.mini-box { background: var(--bg-inset); border-radius: var(--radius-md); padding: 14px 16px; }
.mini-box h3 { margin: 0 0 6px; font-size: 13px; font-weight: 600; color: var(--ink-primary); display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.mini-box ul { margin: 0; padding-left: 18px; color: var(--ink-secondary); font-size: 13px; }
.mini-box li { margin-bottom: 6px; }
.mini-box li:last-child { margin-bottom: 0; }
.tag-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.muted { color: var(--ink-muted); }
.changed { display: inline-block; background: var(--change-bg); color: var(--change-ink); font-weight: 600; padding: 1px 6px; border-radius: 4px; }
.diff-cell { display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap; }
.diff-before { color: var(--ink-muted); }
.diff-arrow { color: var(--ink-muted); flex: 0 0 auto; }
.table-wrap { width: 100%; overflow-x: auto; border-radius: var(--radius-md); }
table.spec-table { width: 100%; border-collapse: separate; border-spacing: 0; font-size: 13px; }
table.spec-table th { text-align: left; background: var(--bg-subtle); color: var(--ink-secondary); font-weight: 600; font-size: 12px; padding: 9px 12px; border-bottom: 1px solid var(--border-hairline); white-space: nowrap; }
table.spec-table th:first-child { border-top-left-radius: var(--radius-md); }
table.spec-table th:last-child { border-top-right-radius: var(--radius-md); }
table.spec-table td { padding: 10px 12px; border-bottom: 1px solid var(--border-hairline); vertical-align: top; }
table.spec-table tbody tr:last-child td { border-bottom: none; }
details.formula { border-top: 1px solid var(--border-hairline); padding-top: 12px; margin-top: 4px; }
details.formula summary { cursor: pointer; list-style: none; display: inline-flex; align-items: center; gap: 6px; padding: 5px 10px; border-radius: var(--radius-sm); background: var(--bg-subtle); font-size: 12px; font-weight: 500; color: var(--ink-secondary); user-select: none; transition: background-color .14s ease, color .14s ease; }
details.formula summary::-webkit-details-marker { display: none; }
details.formula summary:hover { background: rgba(23, 23, 23, 0.08); color: var(--ink-primary); }
details.formula summary:focus-visible { outline: 2px solid var(--behavior-accent); outline-offset: 2px; }
.summary-chev { transition: transform .16s cubic-bezier(0.22, 1, 0.36, 1); flex: 0 0 auto; }
details[open] > summary .summary-chev { transform: rotate(90deg); }
.formula-box { margin-top: 10px; background: var(--bg-subtle); border-radius: var(--radius-md); padding: 12px 14px; font-family: var(--font-mono); font-size: 12px; line-height: 1.65; color: var(--ink-secondary); white-space: pre-wrap; word-break: break-word; }
.op-row { display: grid; grid-template-columns: 248px minmax(0, 1fr); gap: 20px; padding: 16px 0; border-top: 1px solid var(--border-hairline); }
@media (max-width: 720px) { .op-row { grid-template-columns: 1fr; gap: 10px; } }
.op-row:first-of-type { border-top: none; padding-top: 4px; }
.op-meta { display: flex; flex-direction: column; gap: 6px; }
.op-name { font-size: 14px; font-weight: 600; color: var(--ink-primary); }
.rule-list { margin: 0; padding-left: 18px; color: var(--ink-secondary); font-size: 13px; display: flex; flex-direction: column; gap: 6px; }
.rule-list strong { color: var(--ink-primary); font-weight: 600; }
.companion-note { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; background: var(--bg-surface); border: 1px solid var(--border-hairline); border-radius: var(--radius-lg); padding: 14px 20px; font-size: 13px; color: var(--ink-secondary); box-shadow: var(--shadow-card); }
.flow-wrap { display: flex; flex-direction: column; gap: 14px; }
.role-bar { display: flex; flex-wrap: wrap; gap: 8px; }
.role-chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: var(--radius-sm); font-size: 12px; font-weight: 500; background: var(--bg-subtle); color: var(--ink-primary); }
.role-dot { width: 7px; height: 7px; border-radius: 50%; flex: 0 0 auto; }
.lane-flow { display: flex; flex-direction: column; gap: 12px; }
.track { background: var(--bg-inset); border-radius: var(--radius-md); padding: 14px 16px; }
.track-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.track-title { font-size: 13px; font-weight: 600; color: var(--ink-primary); }
.step-chain { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 10px; }
.step-node { background: var(--bg-surface); border-radius: var(--radius-sm); padding: 11px 13px; display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.step-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.step-top-left { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
.step-index { font-family: var(--font-mono); font-size: 12px; font-weight: 600; color: var(--ink-muted); }
.step-flow-arrow { color: var(--ink-muted); opacity: 0.7; }
.step-actor { font-size: 12px; font-weight: 600; color: var(--behavior-ink); }
.step-contract-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--contract-accent); flex: 0 0 auto; }
.step-name { font-size: 13px; font-weight: 600; color: var(--ink-primary); overflow-wrap: break-word; line-height: 1.4; }
.step-name.is-id { font-family: var(--font-mono); font-size: 12.5px; font-weight: 500; }
.step-call { font-size: 12px; font-weight: 500; color: var(--contract-ink); overflow-wrap: break-word; }
.step-read { font-size: 12px; color: var(--ink-muted); overflow-wrap: break-word; }
.crash-strip { background: var(--danger-soft); border-radius: var(--radius-md); padding: 12px 16px; font-size: 13px; color: var(--ink-primary); display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.safety-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; }
.safety-card { background: var(--bg-inset); border-radius: var(--radius-md); padding: 14px 16px; display: flex; flex-direction: column; gap: 8px; }
.safety-card.passed { background: var(--ok-soft); }
.safety-card.failed { background: var(--danger-soft); }
.safety-card.pending { background: var(--bg-subtle); }
.safety-title { font-size: 13.5px; font-weight: 600; color: var(--ink-primary); display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.safety-desc { font-size: 13px; color: var(--ink-secondary); }
.witness-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-start; }
.witness-pill { background: var(--bg-subtle); border-radius: var(--radius-md); padding: 6px 12px; font-size: 12.5px; color: var(--ink-primary); display: inline-flex; align-items: center; gap: 8px; }
.target-detail { background: var(--bg-inset); border-radius: var(--radius-md); padding: 6px 12px; font-size: 12.5px; color: var(--ink-primary); max-width: 100%; }
.target-detail summary { cursor: pointer; list-style: none; display: inline-flex; align-items: center; gap: 8px; user-select: none; }
.target-detail summary::-webkit-details-marker { display: none; }
.target-detail summary:focus-visible { outline: 2px solid var(--behavior-accent); outline-offset: 2px; border-radius: 4px; }
.target-detail .formula-box { margin-top: 8px; background: var(--bg-surface); }
.dot-ok { width: 7px; height: 7px; border-radius: 50%; background: var(--ok-accent); display: inline-block; flex: 0 0 auto; }
.dot-miss { width: 7px; height: 7px; border-radius: 50%; background: var(--danger-accent); display: inline-block; flex: 0 0 auto; }
.dot-pending { width: 7px; height: 7px; border-radius: 50%; background: var(--ink-muted); display: inline-block; flex: 0 0 auto; }
.story-card { background: var(--bg-surface); border: 1px solid var(--border-hairline); border-radius: var(--radius-lg); overflow-x: auto; box-shadow: var(--shadow-card); }
.swim-head { background: var(--bg-subtle); border-bottom: 1px solid var(--border-hairline); font-size: 12px; font-weight: 600; color: var(--ink-secondary); display: grid; }
.swim-head > div { padding: 10px 12px; border-right: 1px solid var(--border-hairline); display: flex; flex-direction: column; justify-content: center; }
.swim-head > div:last-child { border-right: none; }
.lane-title { font-size: 13px; color: var(--ink-primary); font-weight: 600; }
.lane-title.contract { color: var(--contract-ink); }
.lane-sub { font-size: 12px; color: var(--ink-muted); font-weight: 400; margin-top: 2px; }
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
.action-bar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; background: var(--bg-inset); border-radius: var(--radius-md); padding: 8px 12px; font-size: 13px; }
.action-bar.call { background: var(--contract-soft); }
.action-bar.msg { background: var(--behavior-soft); }
.action-bar.crash { background: #ffffff; color: var(--danger-accent); font-weight: 600; }
.action-from { font-size: 12px; font-weight: 600; padding: 2px 7px; border-radius: 4px; background: var(--bg-surface); color: var(--behavior-ink); white-space: nowrap; }
.action-to { font-size: 12px; font-weight: 600; padding: 2px 7px; border-radius: 4px; background: var(--bg-surface); color: var(--contract-ink); white-space: nowrap; }
.action-to.net { background: #f3e8ff; color: #6b21a8; }
.action-text { color: var(--ink-primary); font-weight: 500; }
.action-sub { margin-left: auto; font-size: 12px; color: var(--ink-muted); white-space: nowrap; }
.cell-state { padding: 10px 14px; font-size: 12.5px; color: var(--ink-secondary); display: flex; flex-direction: column; justify-content: center; gap: 4px; }
.state-kv { display: flex; align-items: baseline; gap: 6px; flex-wrap: wrap; }
.state-k { color: var(--ink-muted); font-size: 12px; }
.stale-banner { background: var(--danger-soft); border-radius: var(--radius-sm); padding: 7px 10px; font-size: 12.5px; color: var(--danger-accent); font-weight: 500; }
.inflight-banner { background: var(--behavior-soft); border-radius: var(--radius-sm); padding: 7px 10px; font-size: 12.5px; color: var(--behavior-ink); font-weight: 500; }
.noise-note { padding: 8px 16px; font-size: 12px; color: var(--ink-muted); background: var(--bg-inset); border-bottom: 1px solid var(--border-hairline); }
.case-or { font-size: 12px; color: var(--ink-muted); margin-top: 4px; }
.drill-link { cursor: pointer; transition: background-color .14s cubic-bezier(0.22, 1, 0.36, 1), color .14s cubic-bezier(0.22, 1, 0.36, 1); }
.drill-link:hover { text-decoration: underline; text-underline-offset: 2px; }
.drill-card { cursor: pointer; transition: border-color .15s cubic-bezier(0.22, 1, 0.36, 1), box-shadow .15s cubic-bezier(0.22, 1, 0.36, 1), background-color .15s cubic-bezier(0.22, 1, 0.36, 1); }
.drill-card:hover { border-color: var(--border-strong); box-shadow: 0 4px 14px rgba(0, 0, 0, 0.06); }
.drill-card:has(.drill-link:hover) { border-color: var(--border-hairline); box-shadow: var(--shadow-card); }
.drill-pill { cursor: pointer; transition: background-color .14s cubic-bezier(0.22, 1, 0.36, 1), color .14s cubic-bezier(0.22, 1, 0.36, 1); }
.drill-pill:hover { background: var(--behavior-soft); }
.drill-link:focus-visible, .drill-card:focus-visible, .drill-pill:focus-visible { outline: 2px solid var(--behavior-accent); outline-offset: 2px; }
.drill-cue { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 600; color: var(--behavior-ink); white-space: nowrap; }
.drill-cue.contract { color: var(--contract-ink); }
.drill-cue.danger { color: var(--danger-accent); }
.gh-feature-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.gh-bg { background: var(--bg-inset); border-radius: var(--radius-md); padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }
.gh-rule { border-top: 1px solid var(--border-hairline); padding-top: 16px; display: flex; flex-direction: column; gap: 10px; }
.gh-rule:first-of-type { border-top: none; padding-top: 0; }
.gh-rule-head { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.gh-rule-title { margin: 0; font-size: 14px; font-weight: 600; color: var(--ink-primary); display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
.gh-rule-label { font-family: var(--font-mono); font-size: 11.5px; font-weight: 600; color: var(--behavior-ink); background: var(--behavior-soft); padding: 1px 6px; border-radius: 4px; letter-spacing: 0.01em; }
.gh-rule-desc { margin: 0; font-size: 13px; color: var(--ink-secondary); max-width: 52em; text-wrap: pretty; }
.gh-scenarios { display: flex; flex-direction: column; gap: 8px; }
.gh-scenario { background: var(--bg-inset); border-radius: var(--radius-md); padding: 12px 14px; display: flex; flex-direction: column; gap: 8px; }
.gh-sc-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.gh-sc-title { font-size: 13.5px; font-weight: 600; color: var(--ink-primary); display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.gh-steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; }
.gh-step { display: grid; grid-template-columns: 56px minmax(0, 1fr); gap: 10px; align-items: baseline; font-size: 13px; line-height: 1.55; color: var(--ink-primary); }
.gh-kw { font-family: var(--font-mono); font-size: 11.5px; font-weight: 600; text-align: right; padding: 1px 6px; border-radius: 4px; justify-self: end; white-space: nowrap; }
.gh-kw-given { background: var(--bg-subtle); color: var(--ink-secondary); }
.gh-kw-when { background: var(--behavior-soft); color: var(--behavior-ink); }
.gh-kw-then { background: var(--ok-soft); color: var(--ok-ink); }
.gh-kw-and, .gh-kw-but { background: transparent; color: var(--ink-muted); padding-right: 4px; }
.gh-step-text { min-width: 0; overflow-wrap: anywhere; word-break: break-word; }
.gh-source-chip { font-family: var(--font-mono); font-size: 11px; color: var(--ink-muted); background: var(--bg-subtle); padding: 1px 6px; border-radius: 4px; }
@media (max-width: 640px) { .gh-step { grid-template-columns: 48px minmax(0, 1fr); gap: 8px; } }
@media (prefers-reduced-motion: reduce) {
  .summary-chev, .drill-link, .drill-card, .drill-pill, details.formula summary { transition: none; }
}
`;

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

interface HtmlText {
  readonly htmlLang: string;
  readonly listJoin: string;
  readonly clauseJoin: string;
  readonly period: string;
  readonly poFailed: string;
  readonly poExploded: string;
  readonly poDefined: string;
  readonly poProven: string;
  readonly poSampled: string;
  readonly poNone: string;
  readonly poFailedCount: (n: number) => string;
  readonly poExplodedCount: (n: number) => string;
  readonly poProvableCount: (n: number) => string;
  readonly poMaybeCount: (n: number) => string;
  readonly poRestCount: (n: number) => string;
  readonly scenarioKind: { readonly [K in GherkinScenarioKind]: string };
  readonly viewStoryboard: string;
  readonly gherkinStale: string;
  readonly gherkinAuthored: string;
  readonly gherkinDerived: string;
  readonly gherkinBackground: string;
  readonly gherkinTitle: (rules: number, scenarios: number) => string;
  readonly gherkinSource: string;
  readonly component: (label: string) => string;
  readonly dependsOnContracts: string;
  readonly stateInvDefault: string;
  readonly labelled: (label: string) => string;
  readonly showStatePredicates: (n: number) => string;
  readonly stateInvAll: string;
  readonly stateInvOne: string;
  readonly stateHeading: string;
  readonly noParams: string;
  readonly reads: (field: string) => string;
  readonly writes: (field: string) => string;
  readonly businessNote: string;
  readonly precondition: string;
  readonly noPrecondition: string;
  readonly guarantee: string;
  readonly noGuarantee: string;
  readonly contractCompanion: string;
  readonly contractCompanionCue: string;
  readonly contractBadge: string;
  readonly exported: (n: number, functions: boolean) => string;
  readonly noExports: string;
  readonly viewFullVdm: string;
  readonly contractDocTitle: (title: string) => string;
  readonly dependsOnTheories: string;
  readonly usedBy: string;
  readonly poCounterexamples: (n: number) => string;
  readonly counterexampleJoin: string;
  readonly counterexample: (code: string) => string;
  readonly exportPublic: string;
  readonly exportStruct: string;
  readonly exportOpaque: string;
  readonly exportInternal: string;
  readonly typeInvariant: string;
  readonly typesHeading: (n: number) => string;
  readonly typesDesc: string;
  readonly meaning: string;
  readonly theoryPre: string;
  readonly theoryPost: string;
  readonly reduction: string;
  readonly explicitReduction: string;
  readonly fnGuarantee: string;
  readonly fnSignatureOnly: string;
  readonly appliesWhen: string;
  readonly viewLaw: string;
  readonly lawsHeading: (n: number) => string;
  readonly lawsDesc: string;
  readonly constantsHeading: (n: number) => string;
  readonly fnsHeading: (n: number) => string;
  readonly noFns: string;
  readonly viewFullTheory: string;
  readonly theoryCompanion: string;
  readonly theoryCompanionCue: string;
  readonly theoryBadge: string;
  readonly theoryDocTitle: (title: string) => string;
  readonly unchanged: string;
  readonly functionExamples: string;
  readonly scenarioExamples: string;
  readonly backToTheory: string;
  readonly backToContract: string;
  readonly moduleNoExamples: string;
  readonly noExamples: string;
  readonly anySituation: string;
  readonly contractAllowsAny: (n: number) => string;
  readonly freshNote: string;
  readonly noAllowedResult: string;
  readonly option: (n: number) => string;
  readonly freshId: string;
  readonly alwaysSatisfied: string;
  readonly refusalExample: (situation: string) => string;
  readonly noSeparateCounterexample: string;
  readonly wrongExample: (situation: string, wrong: string) => string;
  readonly allowedResults: (theory: boolean) => string;
  readonly situationHead: string;
  readonly callHead: string;
  readonly resultHead: string;
  readonly hiddenCases: (n: number) => string;
  readonly refusalsHeading: string;
  readonly noPreconditionDefault: string;
  readonly wrongsHeading: string;
  readonly explicitFunction: string;
  readonly noPostLimit: string;
  readonly viewRawPrePost: string;
  readonly noViolatingState: string;
  readonly illegalState: (fields: string) => string;
  readonly stateCounterexamplesHeading: string;
  readonly viewRawInv: string;
  readonly examplesLead: (theory: boolean) => string;
  readonly highlightNote: string;
  readonly mapsTo: string;
  readonly noTheoryFns: string;
  readonly businessSteps: string;
  readonly mayCrash: string;
  readonly contractChip: (title: string) => string;
  readonly calls: (contract: string, ops: string) => string;
  readonly readsContract: (contract: string) => string;
  readonly callsPersistent: string;
  readonly path: (n: number, title: string) => string;
  readonly steps: (n: number) => string;
  readonly faults: string;
  readonly processCrash: string;
  readonly guardrail: (n: number, name: string) => string;
  readonly mustHold: string;
  readonly notSimulated: string;
  readonly violationFound: string;
  readonly passed: string;
  readonly viewQuintFormula: string;
  readonly notSimulatedCondition: string;
  readonly notReachedCondition: string;
  readonly notSimulatedYet: string;
  readonly violationStoryboard: string;
  readonly allPassed: string;
  readonly setupNotice: (module: string) => string;
  readonly coreConcern: string;
  readonly backToWirings: string;
  readonly contractsInvolved: string;
  readonly flowHeading: string;
  readonly flowDesc: string;
  readonly guardrailsHeading: (n: number) => string;
  readonly guardrailsSimulated: string;
  readonly guardrailsPending: string;
  readonly noGuardrails: string;
  readonly coverageHeading: (simulated: boolean) => string;
  readonly wiringDocTitle: (title: string) => string;
  readonly stepHead: string;
  readonly persistentContract: string;
  readonly crashLane: string;
  readonly participantLane: string;
  readonly keyStateChanges: string;
  readonly highlightStep: string;
  readonly folded: (count: number, first: number, last: number | null, names: string) => string;
  readonly stateKey: (label: string) => string;
  readonly initialState: string;
  readonly restart: (lane: string, from: string, to: string) => string;
  readonly crashEffect: (note: string) => string;
  readonly processRestart: (action: string) => string;
  readonly returns: (value: string) => string;
  readonly received: (lane: string, label: string, stale: string | null) => string;
  readonly inFlight: (from: string, to: string, label: string, stale: string | null) => string;
  readonly focus: (names: string) => string;
  readonly autoFolded: (n: number) => string;
  readonly backToWiring: string;
  readonly violationBadge: string;
  readonly witnessBadge: string;
  readonly viewSimulationSource: (source: string) => string;
  readonly targetFormula: (formula: string) => string;
  readonly keySteps: (steps: string) => string;
  readonly traceDocTitle: (violation: boolean, title: string) => string;
  readonly participantsMissing: string;
  readonly indexViolation: string;
  readonly indexAllPassed: string;
  readonly stepCount: (n: number) => string;
  readonly guardrailCount: (n: number) => string;
  readonly scenarioCount: (n: number) => string;
  readonly openFlow: string;
  readonly indexHeading: string;
  readonly indexLead: string;
  readonly indexBadge: string;
  readonly wiringTotal: (n: number) => string;
  readonly indexDocTitle: string;
}

const TEXT: { readonly [L in Locale]: HtmlText } = {
  zh: {
    htmlLang: "zh-CN",
    listJoin: "、",
    clauseJoin: "；",
    period: "。",
    poFailed: "发现证明反例",
    poExploded: "组合空间超限",
    poDefined: "已定义",
    poProven: "全部已证明",
    poSampled: "已通过采样校验",
    poNone: "无证明义务",
    poFailedCount: (n) => `${n} 条反例`,
    poExplodedCount: (n) => `${n} 条超限`,
    poProvableCount: (n) => `${n} 条已证`,
    poMaybeCount: (n) => `${n} 条采样无反例`,
    poRestCount: (n) => `${n} 条待证`,
    scenarioKind: { behavior: "正常行为", refusal: "拒绝调用", forbidden: "禁止错误", invariant: "铁律底线", law: "代数定律", witness: "关键场景", violation: "安全违例" },
    viewStoryboard: "查看故事板 →",
    gherkinStale: "Gherkin 待更新",
    gherkinAuthored: "定制 Gherkin · 最新",
    gherkinDerived: "自动派生 Gherkin",
    gherkinBackground: "Background · 共同前提",
    gherkinTitle: (rules, scenarios) => `行为规约 · Gherkin（${rules} 条规则 / ${scenarios} 个场景）`,
    gherkinSource: "查看标准 .feature 源码",
    component: (label) => `所属组件：${label}`,
    dependsOnContracts: "依赖契约：",
    stateInvDefault: "状态铁律",
    labelled: (label) => `${label}：`,
    showStatePredicates: (n) => `查看逐条状态谓词展开（${n} 条）`,
    stateInvAll: "状态铁律（每一步状态必须同时满足）：",
    stateInvOne: "状态铁律：",
    stateHeading: "管辖状态与铁律",
    noParams: "无参数",
    reads: (field) => `读 ${field}`,
    writes: (field) => `写 ${field}`,
    businessNote: "业务说明：",
    precondition: "调用前提：",
    noPrecondition: "无特殊限制，满足状态铁律时均可调用。",
    guarantee: "业务承诺：",
    noGuarantee: "仅声明接口签名与边界，未在此处限制内部结果。",
    contractCompanion: "具体输入输出例子、拒绝调用反例与错误实现反例",
    contractCompanionCue: "进入场景举例 →",
    contractBadge: "契约规则",
    exported: (n, functions) => `对外提供的 ${n} 个${functions ? "函数" : "操作"}`,
    noExports: "本模块未导出操作或函数。",
    viewFullVdm: "查看完整 VDM-SL 原文与证明义务",
    contractDocTitle: (title) => `契约规则 · ${title}`,
    dependsOnTheories: "依赖理论：",
    usedBy: "引用方：",
    poCounterexamples: (n) => `发现 ${n} 条证明义务反例：`,
    counterexampleJoin: "，",
    counterexample: (code) => `（反例：${code}）`,
    exportPublic: "公开",
    exportStruct: "公开结构",
    exportOpaque: "不透明",
    exportInternal: "内部",
    typeInvariant: "类型不变式：",
    typesHeading: (n) => `代数类型与不变量（${n}）`,
    typesDesc: "定义跨契约共享的值空间、记录结构与类型级不变量（无运行时可变状态）。",
    meaning: "语义说明：",
    theoryPre: "前置条件：",
    theoryPost: "后置性质：",
    reduction: "归约形式：",
    explicitReduction: "显式纯函数定义（确定性求值）。",
    fnGuarantee: "函数承诺：",
    fnSignatureOnly: "仅声明纯函数签名与类型边界。",
    appliesWhen: "适用前提：",
    viewLaw: "查看定律签名与条件",
    lawsHeading: (n) => `代数定律（${n} 条）`,
    lawsDesc: "以布尔函数加 <code>post RESULT</code> 声明的代数不变量，由 VDMJ QuickCheck 自动抽样证伪。",
    constantsHeading: (n) => `常量定义（${n}）`,
    fnsHeading: (n) => `纯函数与归约（${n}）`,
    noFns: "本理论模块未导出额外归约函数。",
    viewFullTheory: "查看完整 VDM-SL 理论原文与证明义务",
    theoryCompanion: "函数的具体输入与结果、拒绝输入反例与错误结果反例",
    theoryCompanionCue: "进入函数举例 →",
    theoryBadge: "领域理论 · VDM-SL",
    theoryDocTitle: (title) => `理论代数 · ${title}`,
    unchanged: "（不变）",
    functionExamples: "函数举例",
    scenarioExamples: "场景举例",
    backToTheory: "← 返回理论代数",
    backToContract: "← 返回契约规则",
    moduleNoExamples: "本模块暂未生成最小例子：",
    noExamples: "未生成例子：",
    anySituation: "满足调用前提的任意情况",
    contractAllowsAny: (n) => `契约允许以上 ${n} 种结果任选其一，不规定具体选哪种`,
    freshNote: "「新标识」表示调用前不存在的新身份",
    noAllowedResult: "在最小例子范围内未找到允许结果",
    option: (n) => `方案${n}：`,
    freshId: "（新标识）",
    alwaysSatisfied: "在最小例子范围内总能满足",
    refusalExample: (situation) => `反例：${situation}`,
    noSeparateCounterexample: "在最小例子范围内无单独反例",
    wrongExample: (situation, wrong) => `被排除的错误做法：${situation}，却${wrong}`,
    allowedResults: (theory) => `${theory ? "规格允许" : "契约允许"}的结果（每类情况的最小具体例子）`,
    situationHead: "当前情况",
    callHead: "发起调用",
    resultHead: "返回结果",
    hiddenCases: (n) => `另有 ${n} 类细微情况未展开`,
    refusalsHeading: "什么时候不允许调用（拒绝反例）",
    noPreconditionDefault: "无前置限制：满足状态铁律时均可调用。",
    wrongsHeading: "绝不允许的错误做法（后置底线）",
    explicitFunction: "显式函数：结果由函数体唯一确定。",
    noPostLimit: "未额外限制后置结果。",
    viewRawPrePost: "查看原始 pre / post 条件表达式",
    noViolatingState: "在最小例子范围内未找到违反状态",
    illegalState: (fields) => `非法状态反例：${fields}`,
    stateCounterexamplesHeading: "状态铁律反例（绝不允许出现的数据组合）",
    viewRawInv: "查看原始状态不变式",
    examplesLead: (theory) => theory ? "用最小具体输入展示每个函数的计算结果或规格允许的全部结果、拒绝条件与错误反例。" : "用最小具体场景展示每个操作的允许结果、拒绝条件与错误反例，帮助无需 VDM 语法也能核对业务边界。",
    highlightNote: "黄色高亮表示本次调用改写后的新值；",
    mapsTo: " 表示键值映射",
    noTheoryFns: "本理论模块没有导出的非定律函数。",
    businessSteps: "业务步骤",
    mayCrash: "（会崩溃重启）",
    contractChip: (title) => `契约：${title}`,
    calls: (contract, ops) => `调用 ${contract}·${ops}`,
    readsContract: (contract) => `读取 ${contract}`,
    callsPersistent: "调用持久契约",
    path: (n, title) => `路径 ${n} · ${title}`,
    steps: (n) => `${n} 步`,
    faults: "故障扰动（随时可能发生）：",
    processCrash: "进程中断",
    guardrail: (n, name) => `底线 ${n}：${name}`,
    mustHold: "必须在模拟的每一步状态中持续成立。",
    notSimulated: "待模拟",
    violationFound: "发现违例 →",
    passed: "已通过",
    viewQuintFormula: "查看 Quint 原公式",
    notSimulatedCondition: "待模拟 · 查看条件",
    notReachedCondition: "未到达 · 查看条件",
    notSimulatedYet: "尚未模拟",
    violationStoryboard: "存在违例 · 查看故事板 →",
    allPassed: "全部通过模拟检查",
    setupNotice: (module) => `<strong>如何启用自动模拟与故事板：</strong>在 <code>${module}.qnt</code> 中为每个参与角色补充 <code>pure val participant_&lt;角色名&gt; = Set("动作1", ...)</code> 声明并覆盖全部业务动作；保存后 <code>ssot serve</code> 将自动运行随机模拟并生成故事板。`,
    coreConcern: "核心担心：",
    backToWirings: "← 接线总览",
    contractsInvolved: "涉及契约：",
    flowHeading: "参与角色与业务流程地图",
    flowDesc: "按业务路径拆解每一步由谁执行、调用哪个契约；点击任意契约标注进入契约详情。",
    guardrailsHeading: (n) => `系统绝对不能打破的底线（${n} 条）`,
    guardrailsSimulated: "由 Quint 随机模拟在每一步状态持续检查。",
    guardrailsPending: "以下底线已在模型中声明，补充参与者声明后将自动执行模拟校验。",
    noGuardrails: "本模块未声明安全底线。",
    coverageHeading: (simulated) => `关键业务场景覆盖（${simulated ? "点击已到达的场景进入极简故事板" : "点击展开各场景的目标条件"}）`,
    wiringDocTitle: (title) => `流程与底线 · ${title}`,
    stepHead: "步",
    persistentContract: "持久化契约",
    crashLane: "会崩溃重启",
    participantLane: "参与角色",
    keyStateChanges: "关键状态变化",
    highlightStep: "黄色高亮为本步变更",
    folded: (count, first, last, names) => `已折叠 ${count} 步无关步骤（原第 ${first}${last !== null ? `–${last}` : ""} 步：${names}）`,
    stateKey: (label) => `${label}：`,
    initialState: "初始状态",
    restart: (lane, from, to) => `${lane} 崩溃重启：运行 #${from} → #${to}`,
    crashEffect: (note) => `（${note}）`,
    processRestart: (action) => `${action}（进程重启）`,
    returns: (value) => `返回：${value}`,
    received: (lane, label, stale) => `收到来自「${lane}」的消息：${label}${stale !== null ? `（${stale}）` : ""}`,
    inFlight: (from, to, label, stale) => `仍在网络中尚未送达：${from} → ${to}（${label}）${stale !== null ? ` · ${stale}` : ""}`,
    focus: (names) => `聚焦对象：${names}`,
    autoFolded: (n) => `已自动折叠 ${n} 步无关步骤`,
    backToWiring: "← 返回流程与底线",
    violationBadge: "违例故事板 · 安全底线被打破",
    witnessBadge: "场景故事板 · 已验证可到达",
    viewSimulationSource: (source) => `查看原始模拟来源与底层步序（${source}）`,
    targetFormula: (formula) => `目标公式：${formula}`,
    keySteps: (steps) => `关键步序：${steps}`,
    traceDocTitle: (violation, title) => `${violation ? "违例" : "场景"} · ${title}`,
    participantsMissing: "待补充参与者声明",
    indexViolation: "发现违例",
    indexAllPassed: "底线全部通过",
    stepCount: (n) => `${n} 个步骤`,
    guardrailCount: (n) => `${n} 条底线`,
    scenarioCount: (n) => `${n} 个关键场景`,
    openFlow: "进入流程与底线 →",
    indexHeading: "并发与跨组件协作清单",
    indexLead: "每张接线图围绕一个具体并发或崩溃担心展开，点击任意卡片进入对应的角色流程地图、安全底线与场景故事板。",
    indexBadge: "接线总览 · Quint",
    wiringTotal: (n) => `共 ${n} 张接线图`,
    indexDocTitle: "接线总览",
  },
  en: {
    htmlLang: "en",
    listJoin: ", ",
    clauseJoin: "; ",
    period: ".",
    poFailed: "Proof counterexample found",
    poExploded: "Search space exceeded",
    poDefined: "Defined",
    poProven: "All proven",
    poSampled: "Passed sampling checks",
    poNone: "No proof obligations",
    poFailedCount: (n) => count(n, "counterexample", "counterexamples"),
    poExplodedCount: (n) => `${n} over the search limit`,
    poProvableCount: (n) => `${n} proven`,
    poMaybeCount: (n) => `${n} with no counterexample in sampling`,
    poRestCount: (n) => `${n} pending`,
    scenarioKind: { behavior: "Normal behavior", refusal: "Refused call", forbidden: "Forbidden mistake", invariant: "Invariant", law: "Algebraic law", witness: "Key scenario", violation: "Safety violation" },
    viewStoryboard: "View storyboard →",
    gherkinStale: "Gherkin out of date",
    gherkinAuthored: "Custom Gherkin · up to date",
    gherkinDerived: "Auto-derived Gherkin",
    gherkinBackground: "Background · shared preconditions",
    gherkinTitle: (rules, scenarios) => `Behavior specification · Gherkin (${count(rules, "rule", "rules")} / ${count(scenarios, "scenario", "scenarios")})`,
    gherkinSource: "View the standard .feature source",
    component: (label) => `Component: ${label}`,
    dependsOnContracts: "Depends on contracts:",
    stateInvDefault: "State invariant",
    labelled: (label) => `${label}: `,
    showStatePredicates: (n) => `Show each state predicate (${n})`,
    stateInvAll: "State invariants (every state must satisfy all of them): ",
    stateInvOne: "State invariant: ",
    stateHeading: "Governed state and invariants",
    noParams: "no parameters",
    reads: (field) => `reads ${field}`,
    writes: (field) => `writes ${field}`,
    businessNote: "Business note: ",
    precondition: "Precondition: ",
    noPrecondition: "No special restriction; callable whenever the state invariant holds.",
    guarantee: "Guarantee: ",
    noGuarantee: "Declares only the interface signature and boundaries; the result is not constrained here.",
    contractCompanion: "Concrete input/output examples, refused-call counterexamples and wrong-implementation counterexamples",
    contractCompanionCue: "Open scenario examples →",
    contractBadge: "Contract rules",
    exported: (n, functions) => `${n} exported ${functions ? (n === 1 ? "function" : "functions") : (n === 1 ? "operation" : "operations")}`,
    noExports: "This module exports no operations or functions.",
    viewFullVdm: "View the full VDM-SL source and proof obligations",
    contractDocTitle: (title) => `Contract rules · ${title}`,
    dependsOnTheories: "Depends on theories:",
    usedBy: "Used by:",
    poCounterexamples: (n) => `Found ${count(n, "proof obligation counterexample", "proof obligation counterexamples")}: `,
    counterexampleJoin: ", ",
    counterexample: (code) => ` (counterexample: ${code})`,
    exportPublic: "Public",
    exportStruct: "Public structure",
    exportOpaque: "Opaque",
    exportInternal: "Internal",
    typeInvariant: "Type invariant: ",
    typesHeading: (n) => `Algebraic types and invariants (${n})`,
    typesDesc: "Defines the value spaces, record structures and type-level invariants shared across contracts (no mutable runtime state).",
    meaning: "Meaning: ",
    theoryPre: "Precondition: ",
    theoryPost: "Postcondition: ",
    reduction: "Reduction: ",
    explicitReduction: "Explicit pure function definition (deterministic evaluation).",
    fnGuarantee: "Function guarantee: ",
    fnSignatureOnly: "Declares only the pure function signature and type boundaries.",
    appliesWhen: "Applies when: ",
    viewLaw: "View the law signature and conditions",
    lawsHeading: (n) => `Algebraic laws (${n})`,
    lawsDesc: "Algebraic invariants declared as boolean functions with <code>post RESULT</code>; VDMJ QuickCheck tries to falsify them by automatic sampling.",
    constantsHeading: (n) => `Constants (${n})`,
    fnsHeading: (n) => `Pure functions and reductions (${n})`,
    noFns: "This theory module exports no further reduction functions.",
    viewFullTheory: "View the full VDM-SL theory source and proof obligations",
    theoryCompanion: "Concrete function inputs and results, refused-input counterexamples and wrong-result counterexamples",
    theoryCompanionCue: "Open function examples →",
    theoryBadge: "Domain theory · VDM-SL",
    theoryDocTitle: (title) => `Theory algebra · ${title}`,
    unchanged: " (unchanged)",
    functionExamples: "Function examples",
    scenarioExamples: "Scenario examples",
    backToTheory: "← Back to theory algebra",
    backToContract: "← Back to contract rules",
    moduleNoExamples: "No minimal examples were generated for this module yet: ",
    noExamples: "No examples generated: ",
    anySituation: "Any situation that satisfies the precondition",
    contractAllowsAny: (n) => `The contract allows any one of the ${n} results above, without saying which`,
    freshNote: "“new id” marks an identity that did not exist before the call",
    noAllowedResult: "No allowed result found within the minimal example range",
    option: (n) => `Option ${n}: `,
    freshId: " (new id)",
    alwaysSatisfied: "Always satisfied within the minimal example range",
    refusalExample: (situation) => `Counterexample: ${situation}`,
    noSeparateCounterexample: "No separate counterexample within the minimal example range",
    wrongExample: (situation, wrong) => `Excluded wrong behavior: ${situation}, but ${wrong}`,
    allowedResults: (theory) => `Results the ${theory ? "specification" : "contract"} allows (the smallest concrete example of each kind of situation)`,
    situationHead: "Situation",
    callHead: "Call",
    resultHead: "Result",
    hiddenCases: (n) => `${count(n, "more subtle case", "more subtle cases")} not expanded`,
    refusalsHeading: "When the call is refused (refusal counterexamples)",
    noPreconditionDefault: "No precondition: callable whenever the state invariant holds.",
    wrongsHeading: "Wrong behavior that is never allowed (postcondition guardrails)",
    explicitFunction: "Explicit function: the body determines the result uniquely.",
    noPostLimit: "No further constraint on the result.",
    viewRawPrePost: "View the raw pre / post condition expressions",
    noViolatingState: "No violating state found within the minimal example range",
    illegalState: (fields) => `Illegal state counterexample: ${fields}`,
    stateCounterexamplesHeading: "State invariant counterexamples (data combinations that must never occur)",
    viewRawInv: "View the raw state invariant",
    examplesLead: (theory) => theory ? "Shows, with the smallest concrete inputs, each function's computed result or every result the specification allows, its refusal conditions and wrong-result counterexamples." : "Shows, with the smallest concrete scenarios, each operation's allowed results, refusal conditions and wrong-behavior counterexamples, so business boundaries can be checked without reading VDM.",
    highlightNote: "Yellow highlights mark values this call rewrote; ",
    mapsTo: " maps a key to a value",
    noTheoryFns: "This theory module exports no functions other than laws.",
    businessSteps: "Business steps",
    mayCrash: " (may crash and restart)",
    contractChip: (title) => `Contract: ${title}`,
    calls: (contract, ops) => `Calls ${contract} · ${ops}`,
    readsContract: (contract) => `Reads ${contract}`,
    callsPersistent: "Calls a persistent contract",
    path: (n, title) => `Path ${n} · ${title}`,
    steps: (n) => count(n, "step", "steps"),
    faults: "Faults (may happen at any time): ",
    processCrash: "Process crash",
    guardrail: (n, name) => `Guardrail ${n}: ${name}`,
    mustHold: "Must hold in every state of the simulation.",
    notSimulated: "Not simulated",
    violationFound: "Violation found →",
    passed: "Passed",
    viewQuintFormula: "View the Quint formula",
    notSimulatedCondition: "Not simulated · view condition",
    notReachedCondition: "Not reached · view condition",
    notSimulatedYet: "Not simulated yet",
    violationStoryboard: "Violation found · view storyboard →",
    allPassed: "All simulation checks passed",
    setupNotice: (module) => `<strong>How to enable automatic simulation and storyboards: </strong>in <code>${module}.qnt</code>, add a <code>pure val participant_&lt;role&gt; = Set("action1", ...)</code> declaration for each participant so that together they cover every business action; after you save, <code>ssot serve</code> runs a random simulation and builds the storyboards.`,
    coreConcern: "Core concern: ",
    backToWirings: "← Wirings overview",
    contractsInvolved: "Contracts involved:",
    flowHeading: "Participants and business flow map",
    flowDesc: "Breaks each business path into steps, showing who performs each one and which contract it calls; click any contract tag to open its details.",
    guardrailsHeading: (n) => `Guardrails the system must never break (${n})`,
    guardrailsSimulated: "Checked in every state by Quint random simulation.",
    guardrailsPending: "These guardrails are declared in the model; simulation checks run automatically once participant declarations are added.",
    noGuardrails: "This module declares no safety guardrails.",
    coverageHeading: (simulated) => `Key business scenario coverage (${simulated ? "click a reached scenario to open its minimal storyboard" : "click a scenario to expand its target condition"})`,
    wiringDocTitle: (title) => `Flow and guardrails · ${title}`,
    stepHead: "Step",
    persistentContract: "Persistent contract",
    crashLane: "May crash and restart",
    participantLane: "Participant",
    keyStateChanges: "Key state changes",
    highlightStep: "Yellow marks this step's changes",
    folded: (n, first, last, names) => `Folded ${count(n, "unrelated step", "unrelated steps")} (original ${last !== null ? `steps ${first}–${last}` : `step ${first}`}: ${names})`,
    stateKey: (label) => `${label}:`,
    initialState: "Initial state",
    restart: (lane, from, to) => `${lane} crashed and restarted: run #${from} → #${to}`,
    crashEffect: (note) => ` (${note})`,
    processRestart: (action) => `${action} (process restart)`,
    returns: (value) => `Returns: ${value}`,
    received: (lane, label, stale) => `Received a message from “${lane}”: ${label}${stale !== null ? ` (${stale})` : ""}`,
    inFlight: (from, to, label, stale) => `Still in the network, not yet delivered: ${from} → ${to} (${label})${stale !== null ? ` · ${stale}` : ""}`,
    focus: (names) => `Focus: ${names}`,
    autoFolded: (n) => `Auto-folded ${count(n, "unrelated step", "unrelated steps")}`,
    backToWiring: "← Back to flow and guardrails",
    violationBadge: "Violation storyboard · a safety guardrail was broken",
    witnessBadge: "Scenario storyboard · verified reachable",
    viewSimulationSource: (source) => `View the raw simulation source and step sequence (${source})`,
    targetFormula: (formula) => `Target formula: ${formula}`,
    keySteps: (steps) => `Key steps: ${steps}`,
    traceDocTitle: (violation, title) => `${violation ? "Violation" : "Scenario"} · ${title}`,
    participantsMissing: "Participant declarations missing",
    indexViolation: "Violation found",
    indexAllPassed: "All guardrails passed",
    stepCount: (n) => count(n, "step", "steps"),
    guardrailCount: (n) => count(n, "guardrail", "guardrails"),
    scenarioCount: (n) => count(n, "key scenario", "key scenarios"),
    openFlow: "Open flow and guardrails →",
    indexHeading: "Concurrency and cross-component collaboration",
    indexLead: "Each wiring centers on one concrete concurrency or crash concern; click a card to open its participant flow map, safety guardrails and scenario storyboards.",
    indexBadge: "Wirings overview · Quint",
    wiringTotal: (n) => `${count(n, "wiring", "wirings")} in total`,
    indexDocTitle: "Wirings overview",
  },
};

function wrapDocument(t: HtmlText, title: string, width: number, estimatedHeight: number, body: string): HtmlPart {
  const html = `<!doctype html>
<html lang="${t.htmlLang}">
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

function poBadge(t: HtmlText, obligations: readonly BoxObligation[]): { readonly text: string; readonly cls: string } {
  if (obligations.some((o) => o.status === "FAILED")) return { text: t.poFailed, cls: "badge-danger" };
  if (obligations.some((o) => o.status === "EXPLODED")) return { text: t.poExploded, cls: "badge-danger" };
  if (obligations.length === 0) return { text: t.poDefined, cls: "badge-neutral" };
  if (obligations.every((o) => o.status === "PROVABLE")) return { text: t.poProven, cls: "badge-ok" };
  return { text: t.poSampled, cls: "badge-ok" };
}

function poTextSummary(t: HtmlText, obligations: readonly BoxObligation[]): string {
  if (obligations.length === 0) return t.poNone;
  const failed = obligations.filter((o) => o.status === "FAILED").length;
  const exploded = obligations.filter((o) => o.status === "EXPLODED").length;
  const provable = obligations.filter((o) => o.status === "PROVABLE").length;
  const maybe = obligations.filter((o) => o.status === "MAYBE").length;
  const rest = obligations.length - failed - exploded - provable - maybe;
  return [
    failed > 0 ? t.poFailedCount(failed) : "",
    exploded > 0 ? t.poExplodedCount(exploded) : "",
    provable > 0 ? t.poProvableCount(provable) : "",
    maybe > 0 ? t.poMaybeCount(maybe) : "",
    rest > 0 ? t.poRestCount(rest) : "",
  ].filter(Boolean).join(" · ");
}

function gherkinKindMeta(t: HtmlText, kind: GherkinScenarioKind): { readonly label: string; readonly cls: string } {
  switch (kind) {
    case "behavior": return { label: t.scenarioKind.behavior, cls: "badge-ok" };
    case "refusal": return { label: t.scenarioKind.refusal, cls: "badge-contract" };
    case "forbidden": return { label: t.scenarioKind.forbidden, cls: "badge-danger" };
    case "invariant": return { label: t.scenarioKind.invariant, cls: "badge-contract" };
    case "law": return { label: t.scenarioKind.law, cls: "badge-theory" };
    case "witness": return { label: t.scenarioKind.witness, cls: "badge-behavior" };
    case "violation": return { label: t.scenarioKind.violation, cls: "badge-danger" };
    default: return assertNever(kind);
  }
}

function gherkinScenarioHtml(t: HtmlText, sc: WorkbenchGherkinScenario): string {
  const meta = gherkinKindMeta(t, sc.kind);
  const stepsHtml = sc.steps.map((st) => {
    const kwCls = `gh-kw-${st.keyword.toLowerCase()}`;
    return `<li class="gh-step"><span class="gh-kw ${kwCls}">${esc(st.keyword)}</span><span class="gh-step-text">${esc(st.text)}</span></li>`;
  }).join("");
  const traceBtn = sc.traceDiagramId !== null
    ? `<span class="badge badge-behavior drill-link" role="button" tabindex="0" data-open="${esc(sc.traceDiagramId)}">${t.viewStoryboard}</span>`
    : "";
  return `<div class="gh-scenario">
    <div class="gh-sc-head">
      <div class="gh-sc-title"><span class="badge ${meta.cls}">${meta.label}</span><span>${esc(sc.title)}</span></div>
      ${traceBtn}
    </div>
    <ul class="gh-steps">${stepsHtml}</ul>
  </div>`;
}

function gherkinCardHtml(t: HtmlText, gherkin: WorkbenchGherkinFeature | null | undefined): string {
  if (!gherkin || gherkin.rules.length === 0) return "";
  const scenarioTotal = gherkin.rules.reduce((sum, r) => sum + r.scenarios.length, 0);
  const sourceBadge = gherkin.source === "authored"
    ? gherkin.status === "stale"
      ? `<span class="badge badge-danger">${t.gherkinStale}</span>`
      : `<span class="badge badge-ok">${t.gherkinAuthored}</span>`
    : `<span class="badge badge-neutral">${t.gherkinDerived}</span>`;
  const bgHtml = gherkin.background.length > 0
    ? `<div class="gh-bg"><div class="section-label" style="margin:0">${t.gherkinBackground}</div><ul class="gh-steps">${gherkin.background.map((st) =>
        `<li class="gh-step"><span class="gh-kw gh-kw-${st.keyword.toLowerCase()}">${esc(st.keyword)}</span><span class="gh-step-text">${esc(st.text)}</span></li>`,
      ).join("")}</ul></div>`
    : "";
  const rulesHtml = gherkin.rules.map((r) => {
    const srcChips = r.sourceKeys.map((k) => `<span class="gh-source-chip">${esc(k)}</span>`).join("");
    return `<div class="gh-rule">
      <div class="gh-rule-head">
        <h3 class="gh-rule-title"><span class="gh-rule-label">Rule</span><span>${esc(r.title)}</span></h3>
        ${srcChips ? `<div class="tag-row">${srcChips}</div>` : ""}
      </div>
      ${r.description ? `<p class="gh-rule-desc">${esc(r.description)}</p>` : ""}
      <div class="gh-scenarios">${r.scenarios.map((sc) => gherkinScenarioHtml(t, sc)).join("")}</div>
    </div>`;
  }).join("");
  return `<section class="card" id="node-gherkin" data-node="gherkin">
    <div class="card-head">
      <div>
        <h2 class="card-title">${t.gherkinTitle(gherkin.rules.length, scenarioTotal)}</h2>
        ${gherkin.narrative ? `<p class="card-desc">${esc(gherkin.narrative)}</p>` : ""}
      </div>
      ${sourceBadge}
    </div>
    ${bgHtml}
    ${rulesHtml}
    <details class="formula">
      <summary>${CHEV_RIGHT_SVG}<span>${t.gherkinSource}</span></summary>
      <div class="formula-box">${esc(gherkin.text.trimEnd())}</div>
    </details>
  </section>`;
}

export interface ContractImportRef {
  readonly module: string;
  readonly title: string;
  readonly names: readonly string[];
  readonly kind?: "contract" | "theory";
}

export interface ContractHtmlOptions {
  readonly homeView?: string | null;
  readonly hasExamples?: boolean;
  readonly elementTitle?: string | null;
  readonly gherkin?: WorkbenchGherkinFeature | null;
}

export function contractSummaryHtml(
  locale: Locale,
  module: VdmModule,
  box: BoxDiagram,
  glossary: VdmGlossary,
  imports: readonly ContractImportRef[],
  options: ContractHtmlOptions = {},
): HtmlPart {
  const t = TEXT[locale];
  const width = 960;
  const stateDef = module.definitions.find((d) => d.category === "state");
  const callableMap = new Map(
    module.definitions.flatMap((d) => (d.category === "operation" || d.category === "function") ? [[d.name, d] as const] : []),
  );

  const compLabel = options.elementTitle || box.element;
  const componentBadge = options.homeView
    ? `<span class="badge badge-neutral drill-link" role="button" tabindex="0" data-open="${esc(options.homeView)}" data-open-node="${esc(box.element)}" title="${esc(box.element)}">${t.component(esc(compLabel))} ↗</span>`
    : `<span class="badge badge-neutral" title="${esc(box.element)}">${t.component(esc(compLabel))}</span>`;

  const depText = imports.length > 0
    ? `<span>·</span><span>${t.dependsOnContracts}</span>${imports.map((i) => {
        const isTheory = i.kind === "theory";
        const cls = isTheory ? "badge-theory" : "badge-contract";
        const dest = isTheory ? `theory:${i.module}` : `contract:${i.module}`;
        return `<span class="badge ${cls} drill-link" role="button" tabindex="0" data-open="${esc(dest)}">${esc(i.title)} ↗</span>`;
      }).join("")}`
    : "";

  let stateSection = "";
  if (box.state !== null && stateDef?.category === "state") {
    const stateBadge = poBadge(t, box.state.obligations);
    const aliases = stateDef.inv !== null ? extractStateBinderAliases(stateDef.inv.pattern, stateDef.fields.map((f) => f.name)) : new Map<string, string>();
    const fieldCards = stateDef.fields.map((f) => {
      const label = glossary.fields.get(f.name);
      const title = label?.title ?? f.name;
      const showId = title.trim() !== f.name.trim();
      const desc = label?.description ? `<div class="muted" style="font-size:12.5px;margin-top:4px">${esc(label.description)}</div>` : "";
      return `<div class="mini-box">
        <h3><span>${esc(title)}</span>${showId ? `<span class="code-id">${esc(f.name)}</span>` : ""}</h3>
        <div class="muted" style="font-size:13px">${esc(plainVdmType(locale, f.type, glossary))}</div>
        ${desc}
      </div>`;
    }).join("");
    let invHtml = "";
    if (stateDef.inv !== null) {
      const clauses = plainVdmClauses(locale, stateDef.inv.expression, { glossary, aliases, resultName: null });
      if (glossary.stateInv && glossary.stateInv.description) {
        const invTitle = glossary.stateInv.title || t.stateInvDefault;
        invHtml = `<div class="invariant-callout">
          <strong>${t.labelled(esc(invTitle))}</strong>
          <div>${esc(glossary.stateInv.description)}</div>
          <details class="formula" style="border-top:none;padding-top:4px;margin-top:2px">
            <summary>${CHEV_RIGHT_SVG}<span>${t.showStatePredicates(clauses.length)}</span></summary>
            <ul>${clauses.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
          </details>
        </div>`;
      } else {
        invHtml = clauses.length > 1
          ? `<div class="invariant-callout"><strong>${t.stateInvAll}</strong><ul>${clauses.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></div>`
          : `<div class="invariant-callout"><div><strong>${t.stateInvOne}</strong>${esc(clauses.join(t.clauseJoin))}${t.period}</div></div>`;
      }
    }
    const stateDesc = glossary.stateDescription
      ? `<p class="card-desc">${esc(glossary.stateDescription)}</p>`
      : "";
    stateSection = `<section class="card" id="node-state-${safeId(box.state.name)}" data-node="state:${esc(box.state.name)}">
      <div class="card-head">
        <div>
          <h2 class="card-title">${t.stateHeading} <span class="code-id">${esc(box.state.name)}</span></h2>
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
          const typeText = plainVdmType(locale, p.type, glossary);
          return p.name !== null ? `${typeText} ${p.name}` : typeText;
        }).join(t.listJoin)
      : port.inputs.join(t.listJoin);
    const retText = def ? plainVdmType(locale, def.result.type, glossary) : port.output;
    const tpSuffix = formatTypeParams(port.typeParams);
    const sigPlain = `${port.name}${tpSuffix}(${paramText || t.noParams})${def?.result.type.kind === "void" ? "" : ` → ${retText}`}`;
    const env = { glossary, aliases: new Map<string, string>(), resultName: def?.result.name ?? null };
    const preSentences = port.pre !== null ? plainVdmClauses(locale, port.pre.text, env) : [];
    const postSentences = port.post !== null ? plainVdmClauses(locale, port.post.text, env) : [];
    const readTags = (port.ext?.rd ?? []).map((f) => `<span class="badge badge-neutral">${t.reads(esc(glossary.fields.get(f)?.title ?? f))}</span>`).join("");
    const writeTags = (port.ext?.wr ?? []).map((f) => `<span class="badge badge-contract">${t.writes(esc(glossary.fields.get(f)?.title ?? f))}</span>`).join("");

    const bullets: string[] = [];
    if (info?.description) bullets.push(`<li><strong>${t.businessNote}</strong>${esc(info.description)}</li>`);
    if (preSentences.length > 0) bullets.push(`<li><strong>${t.precondition}</strong>${esc(preSentences.join(t.clauseJoin))}${t.period}</li>`);
    else bullets.push(`<li><strong>${t.precondition}</strong>${t.noPrecondition}</li>`);
    if (postSentences.length > 0) bullets.push(`<li><strong>${t.guarantee}</strong>${esc(postSentences.join(t.clauseJoin))}${t.period}</li>`);
    else bullets.push(`<li><strong>${t.guarantee}</strong>${t.noGuarantee}</li>`);

    return `<div class="op-row" id="node-${safeId(port.name)}" data-node="${esc(port.name)}">
      <div class="op-meta">
        <div class="op-name">${titleWithId(opTitle, port.name)}</div>
        <div class="code-id">${esc(sigPlain)}</div>
        ${readTags || writeTags ? `<div class="tag-row">${readTags}${writeTags}</div>` : ""}
      </div>
      <ul class="rule-list">${bullets.join("")}</ul>
    </div>`;
  }).join("");

  const rawLines: string[] = [];
  if (box.state !== null) {
    rawLines.push(`state ${box.state.name} (${poTextSummary(t, box.state.obligations)}):`);
    for (const f of box.state.fields) rawLines.push(`  ${f}`);
    if (box.state.inv) rawLines.push(`  inv ${box.state.inv.text}`);
    if (box.state.init) rawLines.push(`  init ${box.state.init.value ?? box.state.init.clause}`);
  }
  for (const p of box.ports) {
    rawLines.push("");
    rawLines.push(`${p.name}${formatTypeParams(p.typeParams)}: ${p.inputs.join(" * ") || "()"} ${p.kind === "operation" ? "==>" : "->"} ${p.output} (${poTextSummary(t, p.obligations)})`);
    if (p.ext) rawLines.push(`  ext rd ${p.ext.rd.join(", ") || "—"} | wr ${p.ext.wr.join(", ") || "—"}`);
    if (p.pre) rawLines.push(`  pre ${p.pre.text}`);
    if (p.post) rawLines.push(`  post ${p.post.text}`);
  }

  const companionHtml = options.hasExamples !== false
    ? `<div class="companion-note drill-card" role="button" tabindex="0" data-open="examples:${esc(box.module)}">
      <span>${t.contractCompanion}</span>
      <span class="drill-cue contract">${t.contractCompanionCue}</span>
    </div>`
    : "";

  const gherkinSection = options.gherkin?.source === "authored" ? gherkinCardHtml(t, options.gherkin) : "";
  const body = `
    <header class="header">
      <h1 class="title">${titleWithId(glossary.moduleTitle, box.module)}</h1>
      ${glossary.moduleSummary ? `<p class="lead">${esc(glossary.moduleSummary)}</p>` : ""}
      <div class="meta-bar">
        <span class="badge badge-contract">${t.contractBadge}</span>
        ${componentBadge}
        ${depText}
      </div>
    </header>
    ${gherkinSection}
    ${stateSection}
    <section class="card">
      <h2 class="card-title">${t.exported(box.ports.length, box.ports.every((p) => p.kind === "function"))}</h2>
      ${opRows || `<p class="muted">${t.noExports}</p>`}
      <details class="formula">
        <summary>${CHEV_RIGHT_SVG}<span>${t.viewFullVdm}</span></summary>
        <div class="formula-box">${esc(rawLines.join("\n").trim())}</div>
      </details>
    </section>
    ${companionHtml}
  `;

  const estHeight = 260 + (box.state ? 210 + Math.ceil(box.state.fields.length / 2) * 72 : 0) + Math.max(1, box.ports.length) * 145;
  return wrapDocument(t, t.contractDocTitle(glossary.moduleTitle), width, estHeight, body);
}

export interface TheoryHtmlOptions {
  readonly imports?: readonly ContractImportRef[];
  readonly importedBy?: readonly ContractImportRef[];
  readonly gherkin?: WorkbenchGherkinFeature | null;
  readonly hasExamples?: boolean;
}

export function theorySummaryHtml(
  locale: Locale,
  module: VdmModule,
  box: BoxDiagram,
  types: TypesDiagram,
  glossary: VdmGlossary,
  obligations: readonly ProofObligation[],
  options: TheoryHtmlOptions = {},
): HtmlPart {
  const t = TEXT[locale];
  const width = 960;
  const imports = options.imports ?? [];
  const importedBy = options.importedBy ?? [];
  const callableMap = new Map(
    module.definitions.flatMap((d) => (d.category === "function" ? [[d.name, d] as const] : [])),
  );
  const typeDefMap = new Map(
    module.definitions.flatMap((d) => (d.category === "type" ? [[d.name, d] as const] : [])),
  );
  const valueDefs = module.definitions.filter((d) => d.category === "value");
  const exportsAll = module.exports.some((e) => e.kind === "all");
  const exportedTypes = new Map<string, boolean>(
    module.exports.flatMap((e) => (e.kind === "type" ? [[e.name, e.struct] as const] : [])),
  );

  const moduleBoxPOs: BoxObligation[] = obligations.map((o) => ({ number: o.number, kind: o.kind, status: o.status }));
  const overallPO = poBadge(t, moduleBoxPOs);
  const failedPOs = obligations.filter((o) => o.status === "FAILED" || o.status === "EXPLODED");

  const depText = imports.length > 0
    ? `<span>·</span><span>${t.dependsOnTheories}</span>${imports.map((i) => `<span class="badge badge-theory drill-link" role="button" tabindex="0" data-open="theory:${esc(i.module)}">${esc(i.title)} ↗</span>`).join("")}`
    : "";
  const usedByText = importedBy.length > 0
    ? `<span>·</span><span>${t.usedBy}</span>${importedBy.map((i) => {
        const isTheory = i.kind === "theory";
        const cls = isTheory ? "badge-theory" : "badge-contract";
        const dest = isTheory ? `theory:${i.module}` : `contract:${i.module}`;
        return `<span class="badge ${cls} drill-link" role="button" tabindex="0" data-open="${esc(dest)}">${esc(i.title)} ↗</span>`;
      }).join("")}`
    : "";

  const failedCard = failedPOs.length > 0
    ? `<section class="card"><div class="rule-callout"><strong>${t.poCounterexamples(failedPOs.length)}</strong><ul>${failedPOs.map((po) => {
        const ce = Object.entries(po.counterexample).map(([k, v]) => `${k} = ${v}`).join(t.counterexampleJoin);
        return `<li>#${po.number} ${esc(po.kind)} · ${esc(po.name)}${po.message ? ` — ${esc(po.message)}` : ""}${ce ? t.counterexample(`<code>${esc(ce)}</code>`) : ""}</li>`;
      }).join("")}</ul></div></section>`
    : "";

  const ownTypeNodes = types.nodes.filter((n) => n.module === module.name && n.category === "type");
  const typeCardsHtml = ownTypeNodes.map((n) => {
    const def = typeDefMap.get(n.name);
    const label = glossary.types.get(n.name);
    const title = label?.title ?? n.name;
    const expLabel = exportsAll
      ? t.exportPublic
      : exportedTypes.has(n.name)
        ? exportedTypes.get(n.name) ? t.exportStruct : t.exportOpaque
        : t.exportInternal;
    let shapeHtml = "";
    if (n.shape.kind === "record") {
      shapeHtml = `<div style="display:flex;flex-direction:column;gap:4px;margin-top:6px">${n.shape.fields.map((f) =>
        `<div style="display:flex;justify-content:space-between;gap:8px;font-size:12.5px"><strong>${esc(f.name)}</strong><span class="code-id">${esc(f.type)}</span></div>`,
      ).join("")}</div>`;
    } else if (n.shape.kind === "union") {
      shapeHtml = `<div class="tag-row" style="margin-top:6px">${n.shape.alternatives.map((a) =>
        `<span class="badge badge-neutral"><span class="code-id" style="color:inherit">${esc(a)}</span></span>`,
      ).join("")}</div>`;
    } else if (n.shape.kind === "quote") {
      shapeHtml = `<div style="margin-top:6px"><span class="badge badge-theory">${esc(n.shape.value)}</span></div>`;
    } else {
      const plain = def ? plainVdmType(locale, def.type, glossary) : n.shape.type;
      shapeHtml = `<div class="muted" style="font-size:13px">${esc(plain)}</div><div class="code-id" style="margin-top:2px">= ${esc(n.shape.type)}</div>`;
    }
    let invHtml = "";
    if (def?.inv) {
      const env = { glossary, aliases: new Map<string, string>(), resultName: null };
      const clauses = plainVdmClauses(locale, def.inv.expression, env);
      invHtml = `<div class="invariant-callout" style="margin-top:8px;padding:8px 10px;font-size:12.5px"><div><strong>${t.typeInvariant}</strong>${esc(clauses.join(t.clauseJoin))}</div></div>`;
    }
    const descHtml = label?.description ? `<div class="muted" style="font-size:12.5px;margin-top:6px">${esc(label.description)}</div>` : "";
    return `<div class="mini-box" id="node-type-${safeId(n.name)}" data-node="type:${esc(n.name)}">
      <h3><span>${titleWithId(title, n.name)}</span><span class="badge badge-neutral">${expLabel}</span></h3>
      ${shapeHtml}
      ${descHtml}
      ${invHtml}
    </div>`;
  }).join("");

  const typesSection = ownTypeNodes.length > 0
    ? `<section class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">${t.typesHeading(ownTypeNodes.length)}</h2>
            <p class="card-desc">${t.typesDesc}</p>
          </div>
        </div>
        <div class="two-col">${typeCardsHtml}</div>
      </section>`
    : "";

  const isLawPort = (port: BoxDiagram["ports"][number]): boolean => {
    const def = callableMap.get(port.name);
    return port.kind === "function" && port.name.startsWith("law_") && def?.result.type.kind === "bool" && port.post !== null;
  };
  const lawPorts = box.ports.filter(isLawPort);
  const fnPorts = box.ports.filter((p) => !isLawPort(p));

  const fnRows = fnPorts.map((port) => {
    const def = callableMap.get(port.name);
    const info = glossary.callables.get(port.name);
    const fnTitle = info?.title ?? port.name;
    const tpSuffix = formatTypeParams(port.typeParams);
    const paramText = def
      ? def.params.map((p) => {
          const typeText = plainVdmType(locale, p.type, glossary);
          return p.name !== null ? `${typeText} ${p.name}` : typeText;
        }).join(t.listJoin)
      : port.inputs.join(t.listJoin);
    const retText = def ? plainVdmType(locale, def.result.type, glossary) : port.output;
    const sigPlain = `${port.name}${tpSuffix}(${paramText || t.noParams})${def?.result.type.kind === "void" ? "" : ` → ${retText}`}`;
    const env = { glossary, aliases: new Map<string, string>(), resultName: def?.result.name ?? null };
    const preSentences = port.pre !== null ? plainVdmClauses(locale, port.pre.text, env) : [];
    const postSentences = port.post !== null ? plainVdmClauses(locale, port.post.text, env) : [];
    const fnPO = poBadge(t, port.obligations);

    const bullets: string[] = [];
    if (info?.description) bullets.push(`<li><strong>${t.meaning}</strong>${esc(info.description)}</li>`);
    if (preSentences.length > 0) bullets.push(`<li><strong>${t.theoryPre}</strong>${esc(preSentences.join(t.clauseJoin))}${t.period}</li>`);
    if (postSentences.length > 0) bullets.push(`<li><strong>${t.theoryPost}</strong>${esc(postSentences.join(t.clauseJoin))}${t.period}</li>`);
    else if (def?.kind === "explicit") bullets.push(`<li><strong>${t.reduction}</strong>${t.explicitReduction}</li>`);
    else bullets.push(`<li><strong>${t.fnGuarantee}</strong>${t.fnSignatureOnly}</li>`);

    return `<div class="op-row" id="node-${safeId(port.name)}" data-node="${esc(port.name)}">
      <div class="op-meta">
        <div class="op-name">${titleWithId(fnTitle, `${port.name}${tpSuffix}`)}</div>
        <div class="code-id">${esc(sigPlain)}</div>
        ${port.obligations.length > 0 ? `<div class="tag-row"><span class="badge ${fnPO.cls}">${esc(fnPO.text)}</span></div>` : ""}
      </div>
      <ul class="rule-list">${bullets.join("")}</ul>
    </div>`;
  }).join("");

  const lawsHtml = lawPorts.map((law) => {
    const def = callableMap.get(law.name);
    const info = glossary.callables.get(law.name);
    const lawTitle = info?.title ?? law.name;
    const tpSuffix = formatTypeParams(law.typeParams);
    const hasFailed = law.obligations.some((o) => o.status === "FAILED" || o.status === "EXPLODED");
    const hasChecked = law.obligations.some((o) => o.status === "PROVABLE" || o.status === "MAYBE");
    const cardCls = hasFailed ? " failed" : hasChecked ? " passed" : " pending";
    const badge = poBadge(t, law.obligations);
    const env = { glossary, aliases: new Map<string, string>(), resultName: def?.result.name ?? null };
    const preSentences = law.pre !== null ? plainVdmClauses(locale, law.pre.text, env) : [];
    const rawFormula = [
      `${law.name}${tpSuffix}: ${law.inputs.join(" * ") || "()"} -> ${law.output}`,
      ...(law.pre ? [`pre ${law.pre.text}`] : []),
      ...(law.post ? [`post ${law.post.text}`] : []),
    ].join("\n");
    return `<div class="safety-card${cardCls}" id="node-${safeId(law.name)}" data-node="${esc(law.name)}">
      <div class="safety-title">
        <span>${titleWithId(lawTitle, law.name)}</span>
        <span class="badge ${badge.cls}">${esc(badge.text)}</span>
      </div>
      ${info?.description ? `<div class="safety-desc">${esc(info.description)}</div>` : ""}
      ${preSentences.length > 0 ? `<div class="safety-desc"><strong>${t.appliesWhen}</strong>${esc(preSentences.join(t.clauseJoin))}${t.period}</div>` : ""}
      <details class="formula">
        <summary>${CHEV_RIGHT_SVG}<span>${t.viewLaw}</span></summary>
        <div class="formula-box">${esc(rawFormula)}</div>
      </details>
    </div>`;
  }).join("");

  const lawsSection = lawPorts.length > 0
    ? `<section class="card">
        <div class="card-head">
          <div>
            <h2 class="card-title">${t.lawsHeading(lawPorts.length)}</h2>
            <p class="card-desc">${t.lawsDesc}</p>
          </div>
        </div>
        <div class="safety-grid">${lawsHtml}</div>
      </section>`
    : "";

  const valuesSection = valueDefs.length > 0
    ? `<section class="card">
        <h2 class="card-title">${t.constantsHeading(valueDefs.reduce((acc, v) => acc + v.names.length, 0))}</h2>
        <div class="tag-row">${valueDefs.flatMap((v) =>
          v.names.map((name) => `<span class="badge badge-neutral"><span class="code-id" style="color:inherit">${esc(name)} : ${esc(vdmTypeName(v.type))}</span></span>`),
        ).join("")}</div>
      </section>`
    : "";

  const rawLines: string[] = [];
  if (ownTypeNodes.length > 0) {
    rawLines.push("types");
    for (const n of ownTypeNodes) {
      if (n.shape.kind === "record") {
        rawLines.push(`  ${n.name} :: ${n.shape.fields.map((f) => `${f.name} : ${f.type}`).join(" ")}`);
      } else if (n.shape.kind === "union") {
        rawLines.push(`  ${n.name} = ${n.shape.alternatives.join(" | ")}`);
      } else if (n.shape.kind === "quote") {
        rawLines.push(`  ${n.name} = ${n.shape.value}`);
      } else {
        rawLines.push(`  ${n.name} = ${n.shape.type}`);
      }
      if (n.inv) rawLines.push(`    inv ${n.inv.text}`);
    }
  }
  if (valueDefs.length > 0) {
    if (rawLines.length > 0) rawLines.push("");
    rawLines.push("values");
    for (const v of valueDefs) {
      for (const name of v.names) rawLines.push(`  ${name} : ${vdmTypeName(v.type)}`);
    }
  }
  for (const p of box.ports) {
    rawLines.push("");
    rawLines.push(`${p.name}${formatTypeParams(p.typeParams)}: ${p.inputs.join(" * ") || "()"} -> ${p.output} (${poTextSummary(t, p.obligations)})`);
    if (p.pre) rawLines.push(`  pre ${p.pre.text}`);
    if (p.post) rawLines.push(`  post ${p.post.text}`);
  }

  const fnsCard = `<section class="card">
    <h2 class="card-title">${t.fnsHeading(fnPorts.length)}</h2>
    ${fnRows || `<p class="muted">${t.noFns}</p>`}
    <details class="formula">
      <summary>${CHEV_RIGHT_SVG}<span>${t.viewFullTheory}</span></summary>
      <div class="formula-box">${esc(rawLines.join("\n").trim())}</div>
    </details>
  </section>`;

  const theoryGherkinSection = options.gherkin?.source === "authored" ? gherkinCardHtml(t, options.gherkin) : "";
  const examplesCard = options.hasExamples === true
    ? `<div class="companion-note drill-card" role="button" tabindex="0" data-open="examples:${esc(module.name)}">
      <span>${t.theoryCompanion}</span>
      <span class="drill-cue contract">${t.theoryCompanionCue}</span>
    </div>`
    : "";
  const body = `
    <header class="header">
      <h1 class="title">${titleWithId(glossary.moduleTitle, module.name)}</h1>
      ${glossary.moduleSummary ? `<p class="lead">${esc(glossary.moduleSummary)}</p>` : ""}
      <div class="meta-bar">
        <span class="badge badge-theory">${t.theoryBadge}</span>
        <span class="badge ${overallPO.cls}">${esc(overallPO.text)}</span>
        ${depText}
        ${usedByText}
      </div>
    </header>
    ${failedCard}
    ${theoryGherkinSection}
    ${typesSection}
    ${fnsCard}
    ${examplesCard}
    ${lawsSection}
    ${valuesSection}
  `;

  const estHeight = 260 + Math.ceil(ownTypeNodes.length / 2) * 120 + Math.max(1, fnPorts.length) * 130 + Math.ceil(lawPorts.length / 2) * 160;
  return wrapDocument(t, t.theoryDocTitle(glossary.moduleTitle), width, estHeight, body);
}

function diffCellHtml(locale: Locale, before: ExampleValue, after: ExampleValue | null, glossary: VdmGlossary): string {
  const bText = plainExampleValue(locale, before, glossary);
  if (after === null) return esc(bText);
  if (sameExampleValue(before, after)) return `${esc(bText)}<span class="muted">${TEXT[locale].unchanged}</span>`;
  return `<span class="diff-cell"><span class="diff-before">${esc(bText)}</span>${DIFF_ARROW_SVG}<span class="changed">${esc(plainExampleValue(locale, after, glossary))}</span></span>`;
}

export function examplesHtml(
  locale: Locale,
  raw: ExampleModule,
  diagram: ExamplesDiagram,
  glossary: VdmGlossary,
  homeView: string | null = null,
  elementTitle: string | null = null,
): HtmlPart {
  const t = TEXT[locale];
  const width = 1040;
  const theory = diagram.kind === "theory";
  const pageTitle = theory ? t.functionExamples : t.scenarioExamples;
  const compLabel = elementTitle || diagram.element;
  const backBadge = theory
    ? `<span class="badge badge-theory drill-link" role="button" tabindex="0" data-open="theory:${esc(diagram.module)}">${t.backToTheory}</span>`
    : `<span class="badge badge-contract drill-link" role="button" tabindex="0" data-open="contract:${esc(diagram.module)}">${t.backToContract}</span>`;
  const compBadge = theory
    ? ""
    : homeView
      ? `<span class="badge badge-neutral drill-link" role="button" tabindex="0" data-open="${esc(homeView)}" data-open-node="${esc(diagram.element)}" title="${esc(diagram.element)}">${t.component(esc(compLabel))} ↗</span>`
      : `<span class="badge badge-neutral" title="${esc(diagram.element)}">${t.component(esc(compLabel))}</span>`;
  if (!theory && (raw.skipped !== null || diagram.skipped !== null)) {
    const body = `
      <header class="header">
        <h1 class="title">${titleWithId(`${glossary.moduleTitle} · ${pageTitle}`, diagram.module)}</h1>
        <div class="meta-bar">${backBadge}${compBadge}</div>
      </header>
      <section class="card"><p class="muted">${t.moduleNoExamples}${esc(raw.skipped !== null ? exampleSkipText(locale, raw.skipped) : diagram.skipped ?? "")}</p></section>
    `;
    return wrapDocument(t, `${pageTitle} · ${glossary.moduleTitle}`, width, 260, body);
  }

  let estimated = 220;
  const items: readonly (ExampleOperation | ExampleFunction)[] = theory ? raw.functions : raw.skipped === null ? raw.operations : [];
  const portCards = items.map((op) => {
    const info = glossary.callables.get(op.name);
    const opTitle = info?.title ?? op.name;
    if (op.skipped !== null) {
      estimated += 120;
      return `<section class="card" id="node-port-${safeId(op.name)}" data-node="port:${esc(op.name)}">
        <h2 class="card-title">${titleWithId(opTitle, op.name)}</h2>
        <p class="muted">${t.noExamples}${esc(exampleSkipText(locale, op.skipped))}</p>
      </section>`;
    }

    const writes = new Set(op.writes);
    const reads = op.fields.filter((f) => !writes.has(f));
    const accessTags = [
      ...reads.map((f) => `<span class="badge badge-neutral">${t.reads(esc(glossary.fields.get(f)?.title ?? f))}</span>`),
      ...op.writes.map((f) => `<span class="badge badge-contract">${t.writes(esc(glossary.fields.get(f)?.title ?? f))}</span>`),
    ].join("");

    const hasResult = op.cases.some((c) => c.outcomes.some((o) => o.result !== null));
    const fieldHeaders = op.fields.map((f) => `<th>${esc(glossary.fields.get(f)?.title ?? f)}</th>`).join("");
    const whens = caseLabels(locale, op, {
      fact: (fact) => plainExampleFact(locale, fact, glossary),
      value: (v) => plainExampleValue(locale, v, glossary),
      field: (f) => glossary.fields.get(f)?.title ?? f,
      any: t.anySituation,
    });
    const caseRows = op.cases.map((c, ci) => {
      const whenPlain = whens[ci]!;
      const callPlain = `${opTitle}(${c.args.map((a) => plainExampleValue(locale, a, glossary)).join(", ")})`;
      const noteParts = [
        c.outcomes.length + c.more > 1 ? (theory ? theoryAllowedNote(locale, c.outcomes.length, c.more, "resultExhaustive" in op ? op.resultExhaustive : true) : t.contractAllowsAny(c.outcomes.length + c.more)) : "",
        c.outcomes.some((o) => o.fresh) ? t.freshNote : "",
      ].filter(Boolean);
      const multiNote = noteParts.length > 0 ? `<div class="case-or">${esc(noteParts.join(t.clauseJoin))}</div>` : "";

      if (c.outcomes.length === 0) {
        return `<tr><td><strong>${esc(whenPlain)}</strong></td><td>${esc(callPlain)}</td><td colspan="${op.fields.length + (hasResult ? 1 : 0)}" class="muted">${t.noAllowedResult}</td></tr>`;
      }

      const fieldCols = op.fields.map((f, idx) => {
        const w = op.writes.indexOf(f);
        const lines = c.outcomes.map((o, oi) => {
          const cell = diffCellHtml(locale, c.before[idx]!, w < 0 ? null : o.after[w]!, glossary);
          const prefix = c.outcomes.length > 1 ? `<span class="muted">${t.option(oi + 1)}</span>` : "";
          return `<div>${prefix}${cell}</div>`;
        }).join("");
        return `<td>${lines}</td>`;
      }).join("");

      const resCol = hasResult
        ? `<td>${c.outcomes.map((o, oi) => {
            const val = o.result === null ? "—" : `${plainExampleValue(locale, o.result, glossary)}${o.fresh && o.result.kind === "token" ? t.freshId : ""}`;
            const prefix = c.outcomes.length > 1 ? `<span class="muted">${t.option(oi + 1)}</span>` : "";
            return `<div>${prefix}<strong>${esc(val)}</strong></div>`;
          }).join("")}${multiNote}</td>`
        : "";

      return `<tr><td><strong>${esc(whenPlain)}</strong>${!hasResult ? multiNote : ""}</td><td>${esc(callPlain)}</td>${fieldCols}${resCol}</tr>`;
    }).join("");

    const env = { glossary, aliases: new Map<string, string>(), resultName: op.result };
    const coverage = theory && "kind" in op
      ? coverageOf(locale, op.limits.length === 0, op.errored === null ? null : { count: op.errored.count, call: `${opTitle}(${op.errored.args.map((a) => plainExampleValue(locale, a, glossary)).join(", ")})` })
      : null;
    const refusalItems = op.refusals.map((r) => {
      const clause = op.pre[r.conjunct]!;
      const plainClause = plainVdmExpr(locale, clause, env);
      const ex = r.args === null
        ? t.alwaysSatisfied
        : t.refusalExample(plainExampleSituation(locale, opTitle, r.args, op.fields, r.before, glossary));
      return `<li><strong>${esc(plainClause)}</strong><br><span class="muted">${esc(ex)}</span></li>`;
    }).join("");

    const wrongItems = op.wrongs.map((w) => {
      const clause = op.post[w.conjunct]!;
      const plainClause = plainVdmExpr(locale, clause, env);
      const ex = w.args === null
        ? t.noSeparateCounterexample
        : t.wrongExample(plainExampleSituation(locale, opTitle, w.args, op.fields, w.before, glossary), plainWrongOutcome(locale, op.writes, w.allowed, w.wrong, glossary));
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
          <h2 class="card-title">${titleWithId(opTitle, op.name)}</h2>
          ${(info?.description || op.comment) ? `<p class="card-desc">${esc(info?.description || op.comment)}</p>` : ""}
        </div>
        <div class="tag-row">${accessTags}</div>
      </div>
      <div>
        <p class="section-label">${t.allowedResults(theory)}</p>
        <div class="table-wrap">
          <table class="spec-table">
            <thead>
              <tr>
                <th style="width:24%">${t.situationHead}</th>
                <th style="width:20%">${t.callHead}</th>
                ${fieldHeaders}
                ${hasResult ? `<th style="width:18%">${t.resultHead}</th>` : ""}
              </tr>
            </thead>
            <tbody>
              ${caseRows}
              ${op.groups > op.cases.length ? `<tr><td colspan="${2 + op.fields.length + (hasResult ? 1 : 0)}" class="muted">${t.hiddenCases(op.groups - op.cases.length)}</td></tr>` : ""}
            </tbody>
          </table>
        </div>${coverage?.incomplete ? `<p class="muted" style="font-size:13px">${esc(coverage.incomplete)}${t.period}</p>` : ""}
      </div>
      <div class="two-col">
        <div class="mini-box">
          <h3>${t.refusalsHeading}</h3>
          ${refusalItems
            ? `<ul>${refusalItems}</ul>${coverage?.errored ? `<div class="muted" style="font-size:13px">${esc(coverage.errored)}${t.period}</div>` : ""}`
            : `<div class="muted" style="font-size:13px">${esc(coverage?.unrestricted ?? t.noPreconditionDefault)}</div>`}
        </div>
        <div class="mini-box">
          <h3>${t.wrongsHeading}</h3>
          ${wrongItems ? `<ul>${wrongItems}</ul>` : `<div class="muted" style="font-size:13px">${"kind" in op && op.kind === "explicit" ? t.explicitFunction : t.noPostLimit}</div>`}
        </div>
      </div>
      ${rawClauses ? `<details class="formula"><summary>${CHEV_RIGHT_SVG}<span>${t.viewRawPrePost}</span></summary><div class="formula-box">${esc(rawClauses)}</div></details>` : ""}
    </section>`;
  }).join("");

  let stateCard = "";
  if (!theory && raw.skipped === null && raw.inv.length > 0) {
    estimated += 210 + raw.inv.length * 52;
    const env = { glossary, aliases: new Map<string, string>(), resultName: null };
    const invItems = raw.inv.map((c) => {
      const plainClause = plainVdmExpr(locale, c.text, env);
      const ex = c.state === null
        ? t.noViolatingState
        : t.illegalState(raw.fields.map((f, i) => `${glossary.fields.get(f)?.title ?? f} = ${plainExampleValue(locale, c.state![i]!, glossary)}`).join(t.counterexampleJoin));
      return `<li><strong>${esc(plainClause)}</strong><br><span class="muted">${esc(ex)}</span></li>`;
    }).join("");
    stateCard = `<section class="card" id="node-state" data-node="state">
      <h2 class="card-title">${t.stateCounterexamplesHeading}</h2>
      ${raw.stateComment ? `<p class="card-desc">${esc(raw.stateComment)}</p>` : ""}
      <div class="mini-box"><ul>${invItems}</ul></div>
      <details class="formula"><summary>${CHEV_RIGHT_SVG}<span>${t.viewRawInv}</span></summary><div class="formula-box">${esc(raw.inv.map((c) => c.text).join("\n"))}</div></details>
    </section>`;
  }

  const body = `
    <header class="header">
      <h1 class="title">${titleWithId(`${glossary.moduleTitle} · ${pageTitle}`, diagram.module)}</h1>
      <p class="lead">${t.examplesLead(theory)}</p>
      <div class="meta-bar">
        ${backBadge}
        ${compBadge}
        <span>·</span>
        <span>${theory ? "" : t.highlightNote}<code>↦</code>${t.mapsTo}</span>
      </div>
    </header>
    ${portCards || (theory ? `<section class="card"><p class="muted">${t.noTheoryFns}</p></section>` : "")}
    ${stateCard}
  `;

  return wrapDocument(t, `${pageTitle} · ${glossary.moduleTitle}`, width, estimated, body);
}

export interface WiringOverviewStatus {
  readonly simulated: boolean;
  readonly falsifiedSafety: readonly string[];
  readonly reachedTargets: ReadonlySet<string>;
  readonly gherkin?: WorkbenchGherkinFeature | null;
}

const ROLE_COLORS = ["#1d4ed8", "#0f766e", "#7c3aed", "#b45309", "#0369a1", "#4f46e5"] as const;

export function wiringOverviewHtml(
  locale: Locale,
  module: QuintModule,
  composition: CompositionDiagram,
  properties: PropertiesDiagram,
  participants: readonly Participant[],
  glossary: QuintGlossary,
  contractNames: ReadonlyMap<string, string>,
  contractOps: ReadonlyMap<string, string>,
  status: WiringOverviewStatus,
): HtmlPart {
  const t = TEXT[locale];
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
    const groupName = meta?.section ?? actorByStep.get(s)?.name ?? t.businessSteps;
    tracks.set(groupName, [...(tracks.get(groupName) ?? []), s]);
  }

  const usedContracts = composition.nodes.flatMap((n) => n.kind === "contract" ? [n.id] : []);
  const roleChips = [
    ...participants
      .filter((p) => !p.actions.every((a) => crashSteps.has(a)))
      .map((p, i) => `<span class="role-chip"><span class="role-dot" style="background:${ROLE_COLORS[i % ROLE_COLORS.length]}"></span>${esc(p.name)}${p.run !== null ? t.mayCrash : ""}</span>`),
    ...(usedContracts.length > 0
      ? usedContracts.map((c) => `<span class="role-chip drill-link" role="button" tabindex="0" data-open="contract:${esc(c)}"><span class="role-dot" style="background:var(--contract-accent)"></span>${t.contractChip(esc(contractNames.get(c) ?? c))}&nbsp;↗</span>`)
      : []),
  ].join("");

  const trackBlocks = [...tracks.entries()].map(([trackTitle, steps], idx) => {
    const nodes = steps.map((step, i) => {
      const actor = actorByStep.get(step);
      const meta = glossary.actions.get(step);
      const label = meta?.title ?? step;
      const isRawId = label.trim() === step.trim();
      const calls = callsByStep.get(step) ?? [];
      const hasWriteCall = calls.some((c) => c.kind === "call");
      const callHtml = calls.map((c) => {
        const cTitle = contractNames.get(c.contract) ?? c.contract;
        if (c.kind === "call") {
          const opsText = c.ops.map((o) => contractOps.get(`${c.contract}.${o}`) ?? o).join(t.listJoin);
          const nodeAttr = c.ops.length === 1 ? ` data-open-node="${esc(c.ops[0]!)}"` : "";
          return `<span class="step-call drill-link" role="button" tabindex="0" data-open="contract:${esc(c.contract)}"${nodeAttr}>${t.calls(esc(cTitle), esc(opsText))}&nbsp;↗</span>`;
        }
        return `<span class="step-read drill-link" role="button" tabindex="0" data-open="contract:${esc(c.contract)}">${t.readsContract(esc(cTitle))}&nbsp;↗</span>`;
      }).join("");
      const seq = String(i + 1).padStart(2, "0");
      const flowCue = i < steps.length - 1 ? STEP_ARROW_SVG : "";
      return `<div class="step-node" id="node-step-${safeId(step)}" data-node="step:${esc(step)}">
        <div class="step-top">
          <span class="step-top-left">
            <span class="step-index">${seq}</span>
            ${actor ? `<span class="step-actor">${esc(actor.name)}</span>` : ""}
            ${hasWriteCall ? `<span class="step-contract-dot" title="${t.callsPersistent}"></span>` : ""}
          </span>
          ${flowCue}
        </div>
        <span class="step-name${isRawId ? " is-id" : ""}">${isRawId ? splitCamelWbr(step) : esc(label)}</span>
        ${!isRawId ? `<span class="code-id">${splitCamelWbr(step)}</span>` : ""}
        ${callHtml}
      </div>`;
    }).join("");
    return `<div class="track">
      <div class="track-head">
        <span class="track-title">${t.path(idx + 1, esc(trackTitle))}</span>
        <span class="badge badge-neutral">${t.steps(steps.length)}</span>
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
          <strong style="color:var(--danger-accent)">${t.faults}</strong>
          ${esc(crashNames.join(t.clauseJoin))}
        </div>
        <span class="badge badge-danger">${t.processCrash}</span>
      </div>`
    : "";

  const falsified = new Set(status.falsifiedSafety);
  const safetyCards = (properties.conjuncts.length > 0 ? properties.conjuncts : properties.safety !== null ? [properties.safety] : []).map((c, idx) => {
    const info = glossary.properties.get(c.name);
    const title = info?.title && info.title !== c.name ? info.title : t.guardrail(idx + 1, c.name);
    const desc = info?.description || c.comment.join(" ") || t.mustHold;
    const bad = status.simulated && (falsified.has(c.name) || falsified.has("safety"));
    const cardStateCls = !status.simulated ? " pending" : bad ? " failed drill-card" : " passed";
    const badgeCls = !status.simulated ? "badge-neutral" : bad ? "badge-danger" : "badge-ok";
    const badgeText = !status.simulated ? t.notSimulated : bad ? t.violationFound : t.passed;
    const drillAttr = bad ? ` role="button" tabindex="0" data-open="trace:${esc(module.name)}:violation"` : "";
    return `<div class="safety-card${cardStateCls}" id="node-property-${safeId(c.name)}" data-node="property:${esc(c.name)}"${drillAttr}>
      <div class="safety-title">
        <span>${esc(title)}</span>
        <span class="badge ${badgeCls}">${badgeText}</span>
      </div>
      <div class="safety-desc">${esc(desc)}</div>
      <details class="formula">
        <summary>${CHEV_RIGHT_SVG}<span>${t.viewQuintFormula}</span></summary>
        <div class="formula-box">${esc(c.text)}</div>
      </details>
    </div>`;
  }).join("");

  const targetPills = properties.targets.map((target) => {
    const info = glossary.properties.get(target.name);
    const label = info?.title && info.title !== target.name ? info.title : target.comment[0] ?? target.name;
    const reached = status.simulated && status.reachedTargets.has(target.name);
    if (reached) {
      return `<span class="witness-pill drill-pill" role="button" tabindex="0" id="node-target-${safeId(target.name)}" data-node="target:${esc(target.name)}" data-open="trace:${esc(module.name)}:${esc(target.name)}">
        <span class="dot-ok"></span>
        <span>${esc(label)}</span>
        <span class="drill-cue">${t.viewStoryboard}</span>
      </span>`;
    }
    const dotCls = !status.simulated ? "dot-pending" : "dot-miss";
    const stateLabel = !status.simulated ? t.notSimulatedCondition : t.notReachedCondition;
    return `<details class="target-detail" id="node-target-${safeId(target.name)}" data-node="target:${esc(target.name)}">
      <summary>
        <span class="${dotCls}"></span>
        <span>${esc(label)}</span>
        <span class="code-id">${stateLabel}</span>
        ${CHEV_RIGHT_SVG}
      </summary>
      <div class="formula-box">${esc(target.text)}</div>
    </details>`;
  }).join("");

  const anyFailed = status.simulated && status.falsifiedSafety.length > 0;
  const overallBadgeCls = !status.simulated ? "badge-neutral" : anyFailed ? "badge-danger drill-link" : "badge-ok";
  const overallBadgeText = !status.simulated ? t.notSimulatedYet : anyFailed ? t.violationStoryboard : t.allPassed;
  const overallDrillAttr = anyFailed ? ` role="button" tabindex="0" data-open="trace:${esc(module.name)}:violation"` : "";
  const setupNotice = !status.simulated
    ? `<div class="info-callout">${t.setupNotice(esc(module.name))}</div>`
    : "";

  const body = `
    <header class="header">
      <h1 class="title">${titleWithId(glossary.title, module.name)}</h1>
      ${glossary.concern.length > 0 ? `<p class="lead"><strong>${t.coreConcern}</strong>${esc(glossary.concern.join(" "))}</p>` : ""}
      <div class="meta-bar">
        <span class="badge badge-behavior drill-link" role="button" tabindex="0" data-open="wirings">${t.backToWirings}</span>
        ${usedContracts.length > 0 ? `<span>${t.contractsInvolved}</span>${usedContracts.map((c) => `<span class="badge badge-contract drill-link" role="button" tabindex="0" data-open="contract:${esc(c)}">${esc(contractNames.get(c) ?? c)}&nbsp;↗</span>`).join("")}` : ""}
      </div>
    </header>
    ${setupNotice}
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">${t.flowHeading}</h2>
          <p class="card-desc">${t.flowDesc}</p>
        </div>
      </div>
      <div class="flow-wrap">
        ${roleChips ? `<div class="role-bar">${roleChips}</div>` : ""}
        <div class="lane-flow">${trackBlocks}${crashStrip}</div>
      </div>
    </section>
    <section class="card">
      <div class="card-head">
        <div>
          <h2 class="card-title">${t.guardrailsHeading(Math.max(properties.conjuncts.length, properties.safety ? 1 : 0))}</h2>
          <p class="card-desc">${status.simulated ? t.guardrailsSimulated : t.guardrailsPending}</p>
        </div>
        <span class="badge ${overallBadgeCls}"${overallDrillAttr}>${overallBadgeText}</span>
      </div>
      ${safetyCards ? `<div class="safety-grid">${safetyCards}</div>` : `<p class="muted">${t.noGuardrails}</p>`}
      ${properties.targets.length > 0 ? `<div><p class="section-label">${t.coverageHeading(status.simulated)}</p><div class="witness-row">${targetPills}</div></div>` : ""}
    </section>
    ${status.gherkin?.source === "authored" ? gherkinCardHtml(t, status.gherkin) : ""}
  `;

  const estHeight = 360 + tracks.size * 155 + (crashSteps.size > 0 ? 70 : 0) + Math.ceil(Math.max(1, properties.conjuncts.length) / 2) * 140 + (properties.targets.length > 0 ? 85 : 0);
  return wrapDocument(t, t.wiringDocTitle(glossary.title), width, estHeight, body);
}

function laneSpanStyle(fromIdx: number, toIdx: number, laneCount: number): string {
  if (laneCount <= 1 || fromIdx < 0) return "";
  const endIdx = toIdx >= 0 ? toIdx : fromIdx;
  const lo = Math.min(fromIdx, endIdx);
  const hi = Math.max(fromIdx, endIdx);
  const colW = 100 / laneCount;
  let left = lo * colW;
  let span = (hi - lo + 1) * colW;
  const minW = Math.min(100, Math.max(46, colW * 1.4));
  if (span < minW) {
    const extra = minW - span;
    left = Math.max(0, Math.min(100 - minW, left - extra / 2));
    span = minW;
  }
  return `margin-left:${left.toFixed(1)}%;width:${span.toFixed(1)}%`;
}

export function traceHtml(
  locale: Locale,
  diagram: TraceDiagram,
  glossary: QuintGlossary,
  contractNames: ReadonlyMap<string, string>,
  contractOps: ReadonlyMap<string, string>,
  fieldLabels: ReadonlyMap<string, string>,
  quoteScope: QuoteScope,
  stateQuotes: ReadonlyMap<string, ReadonlyMap<string, string>>,
  rawFormula: string | null,
): HtmlPart {
  const t = TEXT[locale];
  const { shared: quotes } = quoteScope;
  const columnQuotes = diagram.columns.map((c) => stateQuotes.get(columnVariable(c)) ?? quotes);
  const hasColumns = diagram.columns.length > 0;
  const laneCount = Math.max(1, diagram.lanes.length);
  const laneTrack = diagram.lanes.map(() => "minmax(125px, 1fr)").join(" ");
  const gridCols = hasColumns ? `44px ${laneTrack} 260px` : `44px ${laneTrack}`;
  const width = Math.max(960, 44 + laneCount * 155 + (hasColumns ? 260 : 0) + 64);

  const laneById = new Map(diagram.lanes.map((l) => [l.id, l] as const));
  const laneIndex = new Map(diagram.lanes.map((l, i) => [l.id, i] as const));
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
    if (space < 0) return traceCellText(locale, label, quotes);
    const ch = label.slice(0, space), payload = label.slice(space + 1);
    const chName = colLabel(ch);
    return `${chName} ${traceCellText(locale, payload, quotes)}`;
  };
  const sentAt = new Map<number, (typeof diagram.messages)[number][]>();
  const recvAt = new Map<number, (typeof diagram.messages)[number][]>();
  const inFlight = diagram.messages.filter((m) => m.to.step === null);
  for (const m of diagram.messages) {
    sentAt.set(m.from.step, [...(sentAt.get(m.from.step) ?? []), m]);
    if (m.to.step !== null) recvAt.set(m.to.step, [...(recvAt.get(m.to.step) ?? []), m]);
  }

  const headHtml = `<div class="swim-head" style="grid-template-columns:${gridCols}">
    <div style="text-align:center">${t.stepHead}</div>
    ${diagram.lanes.map((l) => `<div${l.kind === "contract" ? ` class="drill-link" role="button" tabindex="0" data-open="contract:${esc(l.id)}"` : ""}>
      <span class="lane-title${l.kind === "contract" ? " contract" : ""}">${esc(laneName(l.id))}${l.kind === "contract" ? " ↗" : ""}</span>
      <span class="lane-sub">${esc(l.kind === "contract" ? t.persistentContract : diagram.runs.some((r) => r.lane === l.id) ? t.crashLane : t.participantLane)}</span>
    </div>`).join("")}
    ${hasColumns ? `<div><span class="lane-title">${t.keyStateChanges}</span><span class="lane-sub">${t.highlightStep}</span></div>` : ""}
  </div>`;

  const guides = `<div class="lane-guides" style="grid-template-columns:repeat(${laneCount}, 1fr)">${diagram.lanes.map(() => "<span></span>").join("")}</div>`;
  const foldedTotal = diagram.rows.reduce((sum, r) => sum + (r.kind === "folded" ? r.steps.length : 0), 0);

  let stepSeq = 0;
  let estimated = 260;
  const rowsHtml = diagram.rows.map((row) => {
    switch (row.kind) {
      case "folded": {
        estimated += 38;
        const names = [...new Set(row.actions.map(actionLabel))].join(t.listJoin);
        return `<div class="noise-note">${t.folded(row.steps.length, row.steps[0]!, row.steps.length > 1 ? row.steps.at(-1)! : null, esc(names))}</div>`;
      }
      case "initial": {
        estimated += 52;
        const stateCells = hasColumns
          ? `<div class="cell-state">${diagram.columns.map((c, i) => `<div class="state-kv"><span class="state-k">${t.stateKey(esc(colLabel(c)))}</span><span>${esc(traceCellText(locale, row.cells[i]!.text, columnQuotes[i]!))}</span></div>`).join("")}</div>`
          : "";
        return `<div class="swim-row" style="grid-template-columns:${gridCols}" id="node-step-0" data-node="step:0">
          <div class="cell-step">0</div>
          <div class="lane-stage${hasColumns ? "" : " no-state"}" style="grid-column:2 / ${2 + laneCount}">${guides}<div class="lane-action"><span class="muted" style="font-size:12.5px">${t.initialState}</span></div></div>
          ${stateCells}
        </div>`;
      }
      case "restart": {
        stepSeq++;
        estimated += 68;
        const note = traceCrashText(locale, row.crash, colLabel);
        const who = (row.restarts.map((r) => t.restart(laneName(r.lane), r.from, r.to)).join(t.clauseJoin) || t.processRestart(actionLabel(row.action))) + (note === "" ? "" : t.crashEffect(note));
        const stateCells = hasColumns
          ? `<div class="cell-state">${diagram.columns.map((c, i) => {
              const cell = row.cells[i]!;
              const text = traceCellText(locale, cell.text, columnQuotes[i]!);
              return `<div class="state-kv"><span class="state-k">${t.stateKey(esc(colLabel(c)))}</span>${cell.changed ? `<span class="changed">${esc(text)}</span>` : `<span>${esc(text)}</span>`}</div>`;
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
        const fromIdx = laneIndex.get(row.lane) ?? -1;
        const sent = sentAt.get(row.step) ?? [];
        const recv = recvAt.get(row.step) ?? [];
        let barHtml = "";
        if (row.call !== null) {
          const cName = contractNames.get(row.call.contract) ?? row.call.contract;
          const opName = row.call.operation ? (contractOps.get(`${row.call.contract}.${row.call.operation}`) ?? row.call.operation) : row.call.label;
          const callQuotes = quoteScope.modules.get(row.call.contract);
          if (callQuotes === undefined) throw new Error(`轨迹调用的 ${row.call.contract} 不是契约模块`);
          const argsText = row.call.args && row.call.args.length > 0 ? `(${row.call.args.map((a) => traceValueText(locale, a, callQuotes)).join(", ")})` : "";
          const retText = row.call.result !== null ? t.returns(traceCellText(locale, row.call.result, callQuotes)) : "";
          const toIdx = laneIndex.get(row.call.contract) ?? -1;
          const spanStyle = laneSpanStyle(fromIdx, toIdx, laneCount);
          barHtml = `<div class="action-bar call"${spanStyle ? ` style="${spanStyle}"` : ""}>
            <span class="action-from">${esc(actor)}</span>
            <span class="muted">→</span>
            <span class="drill-link" role="button" tabindex="0" data-open="contract:${esc(row.call.contract)}"${row.call.operation ? ` data-open-node="${esc(row.call.operation)}"` : ""}><span class="action-to">${esc(cName)}</span></span>
            <span class="action-text">${esc(opName)}${esc(argsText)}</span>
            ${retText ? `<span class="action-sub">${esc(retText)}</span>` : ""}
          </div>`;
        } else if (sent.length > 0) {
          const target = laneName(sent[0]!.to.lane);
          const toIdx = laneIndex.get(sent[0]!.to.lane) ?? -1;
          const spanStyle = laneSpanStyle(fromIdx, toIdx, laneCount);
          const msgSummary = sent.map((m) => msgLabel(m.label)).join(t.clauseJoin);
          barHtml = `<div class="action-bar msg"${spanStyle ? ` style="${spanStyle}"` : ""}>
            <span class="action-from">${esc(actor)}</span>
            <span class="muted">→</span>
            <span class="action-to net">${esc(target)}</span>
            <span class="action-text">${esc(actionLabel(row.action))}</span>
            <span class="action-sub">${esc(msgSummary)}</span>
          </div>`;
        } else {
          const spanStyle = laneSpanStyle(fromIdx, fromIdx, laneCount);
          barHtml = `<div class="action-bar msg"${spanStyle ? ` style="${spanStyle}"` : ""}>
            <span class="action-from">${esc(actor)}</span>
            <span class="action-text">${esc(actionLabel(row.action))}</span>
          </div>`;
        }

        const recvNotes = recv.map((m) => {
          const cls = m.stale !== null ? "stale-banner" : "inflight-banner";
          return `<div class="${cls}">${t.received(esc(laneName(m.from.lane)), esc(msgLabel(m.label)), m.stale !== null ? esc(m.stale) : null)}</div>`;
        }).join("");

        const tailNotes = row.final
          ? inFlight.map((m) => {
              const cls = m.stale !== null ? "stale-banner" : "inflight-banner";
              return `<div class="${cls}">${t.inFlight(esc(laneName(m.from.lane)), esc(laneName(m.to.lane)), esc(msgLabel(m.label)), m.stale !== null ? esc(m.stale) : null)}</div>`;
            }).join("")
          : "";

        const stateCells = hasColumns
          ? `<div class="cell-state">${diagram.columns.map((c, i) => {
              const cell = row.cells[i]!;
              const text = traceCellText(locale, cell.text, columnQuotes[i]!);
              return `<div class="state-kv"><span class="state-k">${t.stateKey(esc(colLabel(c)))}</span>${cell.changed ? `<span class="changed">${esc(text)}</span>` : `<span>${esc(text)}</span>`}</div>`;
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
      <h1 class="title">${titleWithId(pageTitle, diagram.target)}</h1>
      ${leadDetail || diagram.question !== null
        ? `<p class="lead">${esc(leadDetail)}${diagram.question !== null ? ` <strong>${esc(diagram.question)}</strong>` : ""}</p>`
        : ""}
      <div class="meta-bar">
        <span class="badge badge-behavior drill-link" role="button" tabindex="0" data-open="wiring:${esc(diagram.module)}">${t.backToWiring}</span>
        <span class="badge ${diagram.kind === "violation" ? "badge-danger" : "badge-ok"}">${diagram.kind === "violation" ? t.violationBadge : t.witnessBadge}</span>
        ${diagram.focus.length > 0 ? `<span>${t.focus(esc(diagram.focus.join(t.listJoin)))}</span>` : ""}
        ${foldedTotal > 0 ? `<span>·</span><span>${t.autoFolded(foldedTotal)}</span>` : ""}
      </div>
    </header>
    <section class="story-card">
      ${headHtml}
      ${rowsHtml}
    </section>
    <details class="formula" style="border-top:none;padding-top:0">
      <summary>${CHEV_RIGHT_SVG}<span>${t.viewSimulationSource(esc(diagram.source))}</span></summary>
      <div class="formula-box">${esc([rawFormula ? t.targetFormula(rawFormula) : "", t.keySteps(rawSteps)].filter(Boolean).join("\n"))}</div>
    </details>
  `;

  return wrapDocument(t, t.traceDocTitle(diagram.kind === "violation", pageTitle), width, estimated, body);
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

export function wiringsIndexHtml(locale: Locale, items: readonly WiringIndexItem[]): HtmlPart {
  const t = TEXT[locale];
  const width = 820;
  const cards = items.map((item) => {
    const badgeCls = !item.simulated ? "badge-neutral" : item.hasViolation ? "badge-danger" : "badge-ok";
    const badgeText = !item.simulated ? t.participantsMissing : item.hasViolation ? t.indexViolation : t.indexAllPassed;
    return `<section class="card drill-card" role="button" tabindex="0" id="node-${safeId(item.module)}" data-node="${esc(item.module)}" data-open="wiring:${esc(item.module)}">
    <div class="card-head">
      <div>
        <h2 class="card-title">${titleWithId(item.title, item.module)}</h2>
        ${item.concern.length > 0 ? `<p class="card-desc">${esc(item.concern.join(" "))}</p>` : ""}
      </div>
      <span class="badge ${badgeCls}">${badgeText}</span>
    </div>
    <div class="tag-row">
      ${item.contracts.map((c) => `<span class="badge badge-contract drill-link" role="button" tabindex="0" data-open="contract:${esc(c.module)}">${t.contractChip(esc(c.title))} ↗</span>`).join("")}
      <span class="badge badge-neutral">${t.stepCount(item.steps)}</span>
      <span class="badge badge-neutral">${t.guardrailCount(item.safetyCount)}</span>
      <span class="badge badge-neutral">${t.scenarioCount(item.targetCount)}</span>
      <span class="drill-cue" style="margin-left:auto">${t.openFlow}</span>
    </div>
  </section>`;
  }).join("");

  const body = `
    <header class="header">
      <h1 class="title">${t.indexHeading}</h1>
      <p class="lead">${t.indexLead}</p>
      <div class="meta-bar">
        <span class="badge badge-behavior">${t.indexBadge}</span>
        <span>${t.wiringTotal(items.length)}</span>
      </div>
    </header>
    ${cards}
  `;
  return wrapDocument(t, t.indexDocTitle, width, 200 + items.length * 165, body);
}
