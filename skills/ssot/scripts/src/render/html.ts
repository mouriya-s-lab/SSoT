import type { ExampleFunction, ExampleModule, ExampleOperation, ExampleValue, ProofObligation, VdmModule } from "../compile/vdm";
import type { QuintModule } from "../compile/quint";
import { assertNever } from "../diag";
import type { Participant } from "../participants";
import { type BoxDiagram, type BoxObligation, formatTypeParams, vdmTypeName } from "./box";
import type { CompositionDiagram } from "./composition";
import type { Locale } from "../locale";
import { type ExamplesDiagram, caseLabels, coverageOf, exampleSkipText, sameExampleValue, theoryAllowedNote } from "./examples";
import type { QuintGlossary, QuoteScope, VdmGlossary } from "./labels";
import { extractStateBinderAliases, plainExampleFact, plainExampleSituation, plainExampleValue, plainVdmClauses, plainVdmExpr, plainVdmType, plainWrongOutcome } from "./plain";
import { type TraceDiagram, columnVariable, traceCellText, traceCrashText, traceValueText } from "./trace";
import type { TypesDiagram } from "./types";
import type { PropertiesDiagram } from "./wiring";
import type { GherkinScenarioKind, WorkbenchGherkinFeature, WorkbenchGherkinScenario } from "../viewer/types";
import { humanGherkinStep, humanPoKind, pageTitles, summarizePoVerification, uiTerms } from "../viewer/ui-terms";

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
.badge-warn { background: var(--change-bg); color: var(--change-ink); }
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
.safety-card.warning { background: var(--change-bg); }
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
  readonly gherkinRuleBadge: string;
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
  readonly poExplodedNotice: (n: number) => string;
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
  readonly actorWithRun: (name: string, run: string | null) => string;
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
    poFailed: uiTerms("zh").verification.failed.label,
    poExploded: uiTerms("zh").verification.exploded.label,
    poDefined: uiTerms("zh").verification.none.label,
    poProven: uiTerms("zh").verification.provable.label,
    poSampled: uiTerms("zh").verification.sampled.label,
    poNone: uiTerms("zh").verification.none.label,
    poFailedCount: (n) => `${n} 条冲突反例`,
    poExplodedCount: (n) => `${n} 条搜索超限`,
    poProvableCount: (n) => `${n} 条逻辑证毕`,
    poMaybeCount: (n) => `${n} 条抽样通过`,
    poRestCount: (n) => `${n} 条待核验`,
    scenarioKind: { behavior: "正常行为", refusal: "拒绝调用", forbidden: "禁止错误", invariant: "数据一致性", law: "通用恒等规则", witness: "关键场景", violation: "红线冲突" },
    viewStoryboard: "查看流程回放 →",
    gherkinStale: "验收场景待更新",
    gherkinAuthored: "定制验收场景 · 已同步",
    gherkinDerived: "自动生成验收场景",
    gherkinBackground: "共同前提",
    gherkinRuleBadge: "规则",
    gherkinTitle: (rules, scenarios) => `业务验收场景（${rules} 条规则 / ${scenarios} 个场景）`,
    gherkinSource: "查看标准验收脚本（.feature）",
    component: (label) => `所属组件：${label}`,
    dependsOnContracts: "引用规则：",
    stateInvDefault: uiTerms("zh").common.dataConsistencyRules,
    labelled: (label) => `${label}：`,
    showStatePredicates: (n) => `查看逐条规则明细（${n} 条）`,
    stateInvAll: "数据一致性规则（每一步数据必须同时满足）：",
    stateInvOne: "数据一致性规则：",
    stateHeading: "模块数据与一致性规则",
    noParams: "无参数",
    reads: (field) => `读 ${field}`,
    writes: (field) => `写 ${field}`,
    businessNote: "业务说明：",
    precondition: "调用前提：",
    noPrecondition: "无额外调用前提，数据合法时均可调用。",
    guarantee: "结果承诺：",
    noGuarantee: "仅声明接口输入输出边界，未在此处限制内部实现细节。",
    contractCompanion: "具体输入输出示例、拒绝调用示例与禁止错误示例",
    contractCompanionCue: "查看操作示例 →",
    contractBadge: uiTerms("zh").modelTree.moduleRules,
    exported: (n, functions) => `对外提供的 ${n} 个${functions ? "计算规则" : "业务操作"}`,
    noExports: "本模块未对外提供操作或计算规则。",
    viewFullVdm: uiTerms("zh").common.rawDetailsSummary,
    contractDocTitle: (title) => pageTitles("zh").contract(title),
    dependsOnTheories: "引用共享规则：",
    usedBy: "被以下模块引用：",
    poCounterexamples: (n) => `自动核验发现 ${n} 处规则冲突：`,
    poExplodedNotice: (n) => `自动核验有 ${n} 项搜索范围超限（未发现冲突）：`,
    counterexampleJoin: "，",
    counterexample: (code) => `（反例：${code}）`,
    exportPublic: "公开",
    exportStruct: "公开字段",
    exportOpaque: "仅暴露类型",
    exportInternal: "内部使用",
    typeInvariant: "取值规则：",
    typesHeading: (n) => `数据类型与取值规则（${n}）`,
    typesDesc: "定义跨模块共用的数据结构与取值规则（不含可变模块数据）。",
    meaning: "业务说明：",
    theoryPre: "调用前提：",
    theoryPost: "结果承诺：",
    reduction: "计算方式：",
    explicitReduction: "固定计算规则（相同输入始终得出相同结果）。",
    fnGuarantee: "规则承诺：",
    fnSignatureOnly: "仅声明计算规则的输入输出边界。",
    appliesWhen: "适用前提：",
    viewLaw: uiTerms("zh").common.rawDetailsSummary,
    lawsHeading: (n) => `通用恒等规则（${n} 条）`,
    lawsDesc: "对任意合法输入始终成立的通用业务规则，由自动核验引擎持续抽样检查。",
    constantsHeading: (n) => `固定配置与常量（${n}）`,
    fnsHeading: (n) => `计算规则（${n}）`,
    noFns: "本模块未对外提供额外计算规则。",
    viewFullTheory: uiTerms("zh").common.rawDetailsSummary,
    theoryCompanion: "计算规则的具体输入与结果、拒绝输入示例与错误结果示例",
    theoryCompanionCue: "查看计算示例 →",
    theoryBadge: uiTerms("zh").modelTree.sharedRules,
    theoryDocTitle: (title) => pageTitles("zh").theory(title),
    unchanged: "（不变）",
    functionExamples: "计算示例",
    scenarioExamples: "操作示例",
    backToTheory: "← 返回共享业务规则",
    backToContract: "← 返回模块业务规则",
    moduleNoExamples: "本模块暂未生成具体示例：",
    noExamples: "未生成示例：",
    anySituation: "满足调用前提的任意情况",
    contractAllowsAny: (n) => `业务规则允许以上 ${n} 种结果任选其一，不限定具体选哪种`,
    freshNote: `「${uiTerms("zh").common.freshValue}」表示调用前不存在的新值`,
    noAllowedResult: "在有限示例范围内未找到允许的结果",
    option: (n) => uiTerms("zh").common.allowedOutcome(n),
    freshId: `（${uiTerms("zh").common.freshValue}）`,
    alwaysSatisfied: "在有限示例范围内总能满足",
    refusalExample: (situation) => `拒绝示例：${situation}`,
    noSeparateCounterexample: "在有限示例范围内无单独反例",
    wrongExample: (situation, wrong) => `被禁止的错误结果：${situation}，却${wrong}`,
    allowedResults: () => "规则允许的结果（每类情况的具体示例）",
    situationHead: "当前情况",
    callHead: "发起调用",
    resultHead: "返回结果",
    hiddenCases: (n) => `另有 ${n} 类细微情况未展开`,
    refusalsHeading: "什么时候不允许调用（调用前提）",
    noPreconditionDefault: "无额外调用前提：数据合法时均可调用。",
    wrongsHeading: "绝不允许的错误结果（结果承诺）",
    explicitFunction: "固定计算规则：结果由输入唯一确定。",
    noPostLimit: "未对输出做额外限制。",
    viewRawPrePost: uiTerms("zh").common.rawDetailsSummary,
    noViolatingState: "在有限示例范围内未找到违反规则的数据组合",
    illegalState: (fields) => `非法数据示例：${fields}`,
    stateCounterexamplesHeading: "数据一致性反例（绝不允许出现的数据组合）",
    viewRawInv: uiTerms("zh").common.rawDetailsSummary,
    examplesLead: (theory) => theory ? "用具体输入展示每条计算规则的预期结果、拒绝输入条件与错误结果示例。" : "用具体场景展示每个业务操作的允许结果、拒绝条件与错误结果示例，无需了解技术语法即可核对业务边界。",
    highlightNote: "黄色高亮表示本次操作改写后的新值；",
    mapsTo: " 表示对照关系",
    noTheoryFns: "本模块没有对外提供的计算规则。",
    businessSteps: "业务步骤",
    mayCrash: "（会崩溃重启）",
    contractChip: (title) => `业务模块：${title}`,
    calls: (contract, ops) => `调用 ${contract}·${ops}`,
    readsContract: (contract) => `读取 ${contract}`,
    callsPersistent: "调用业务规则模块",
    path: (n, title) => `路径 ${n} · ${title}`,
    steps: (n) => `${n} 步`,
    faults: "异常与崩溃（随时可能发生）：",
    processCrash: "进程崩溃重启",
    guardrail: (n, name) => `${uiTerms("zh").common.businessRedLine} ${n}：${name}`,
    mustHold: "必须在协作流程的每一步中持续成立。",
    notSimulated: "待推演",
    violationFound: "触发红线冲突 →",
    passed: "推演未发现冲突",
    viewQuintFormula: uiTerms("zh").common.rawDetailsSummary,
    notSimulatedCondition: "待推演 · 查看条件",
    notReachedCondition: "推演未复现 · 查看条件",
    notSimulatedYet: "尚未推演",
    violationStoryboard: "触发业务红线冲突 · 查看违规回放 →",
    allPassed: "全部红线规则通过推演",
    setupNotice: () => "<strong>如何启用自动推演与流程回放：</strong>补充本流程各参与者的动作归属配置后，保存设计即可自动运行推演并生成流程回放。",
    coreConcern: "核心关注风险：",
    backToWirings: "← 返回多方协作流程",
    contractsInvolved: "涉及业务模块：",
    flowHeading: "参与者与协作步骤",
    flowDesc: "按业务路径拆解每一步由谁执行、调用哪个业务规则模块；点击任意模块标签可查看其详细规则。",
    guardrailsHeading: (n) => `${uiTerms("zh").common.businessRedLine}（${n} 条）`,
    guardrailsSimulated: "已由自动推演引擎在每一步持续检查。",
    guardrailsPending: "以下业务红线规则已记录，补充参与者配置后将自动执行推演核验。",
    noGuardrails: "本流程未声明业务红线规则。",
    coverageHeading: (simulated) => `关键业务场景（${simulated ? "点击已复现的场景进入流程回放" : "点击展开各场景的目标条件"}）`,
    wiringDocTitle: (title) => pageTitles("zh").wiring(title),
    stepHead: "步",
    persistentContract: uiTerms("zh").common.businessModule,
    crashLane: "会崩溃重启",
    participantLane: "参与者",
    keyStateChanges: "关键数据变化",
    highlightStep: "黄色高亮为本步变更",
    folded: (count, first, last, names) => `已折叠 ${count} 步无关步骤（原第 ${first}${last !== null ? `–${last}` : ""} 步：${names}）`,
    stateKey: (label) => `${label}：`,
    initialState: "初始状态",
    restart: (lane, from, to) => `${lane} 崩溃重启（${uiTerms("zh").common.runNumber(from)} → ${uiTerms("zh").common.runNumber(to)}）`,
    actorWithRun: (name, run) => (run ? `${name}（${uiTerms("zh").common.runNumber(run)}）` : name),
    crashEffect: (note) => `（${note}）`,
    processRestart: (action) => `${action}（进程重启）`,
    returns: (value) => `返回：${value}`,
    received: (lane, label, stale) => `收到来自「${lane}」的消息：${label}${stale !== null ? `（${stale}）` : ""}`,
    inFlight: (from, to, label, stale) => `仍在网络中尚未送达：${from} → ${to}（${label}）${stale !== null ? ` · ${stale}` : ""}`,
    focus: (names) => `聚焦对象：${names}`,
    autoFolded: (n) => `已自动折叠 ${n} 步无关步骤`,
    backToWiring: "← 返回协作流程",
    violationBadge: "违规回放 · 触发业务红线冲突",
    witnessBadge: "场景回放 · 已复现",
    viewSimulationSource: () => uiTerms("zh").common.rawDetailsSummary,
    targetFormula: (formula) => `目标条件：${formula}`,
    keySteps: (steps) => `关键步序：${steps}`,
    traceDocTitle: (violation, title) => violation ? pageTitles("zh").violationTrace(title) : pageTitles("zh").witnessTrace(title),
    participantsMissing: "待补充参与者配置",
    indexViolation: "触发红线冲突",
    indexAllPassed: "红线规则全部通过",
    stepCount: (n) => `${n} 个步骤`,
    guardrailCount: (n) => `${n} 条红线规则`,
    scenarioCount: (n) => `${n} 个关键场景`,
    openFlow: "查看协作流程 →",
    indexHeading: pageTitles("zh").wirings,
    indexLead: "每条协作流程围绕一个具体的并发或故障风险展开，点击任意卡片进入参与者步骤、业务红线规则与流程回放。",
    indexBadge: pageTitles("zh").wirings,
    wiringTotal: (n) => `共 ${n} 条协作流程`,
    indexDocTitle: pageTitles("zh").wirings,
  },
  en: {
    htmlLang: "en",
    listJoin: ", ",
    clauseJoin: "; ",
    period: ".",
    poFailed: uiTerms("en").verification.failed.label,
    poExploded: uiTerms("en").verification.exploded.label,
    poDefined: uiTerms("en").verification.none.label,
    poProven: uiTerms("en").verification.provable.label,
    poSampled: uiTerms("en").verification.sampled.label,
    poNone: uiTerms("en").verification.none.label,
    poFailedCount: (n) => count(n, "conflict counterexample", "conflict counterexamples"),
    poExplodedCount: (n) => `${n} over the search limit`,
    poProvableCount: (n) => `${n} fully verified`,
    poMaybeCount: (n) => `${n} passed sampled checks`,
    poRestCount: (n) => `${n} pending`,
    scenarioKind: { behavior: "Normal behavior", refusal: "Refused call", forbidden: "Forbidden mistake", invariant: "Data consistency", law: "Always-true rule", witness: "Key scenario", violation: "Red-line conflict" },
    viewStoryboard: "View replay →",
    gherkinStale: "Scenarios need update",
    gherkinAuthored: "Custom scenarios · synced",
    gherkinDerived: "Auto-derived scenarios",
    gherkinBackground: "Shared prerequisites",
    gherkinRuleBadge: "Rule",
    gherkinTitle: (rules, scenarios) => `Acceptance scenarios (${count(rules, "rule", "rules")} / ${count(scenarios, "scenario", "scenarios")})`,
    gherkinSource: "View standard .feature script",
    component: (label) => `Component: ${label}`,
    dependsOnContracts: "References rules:",
    stateInvDefault: uiTerms("en").common.dataConsistencyRules,
    labelled: (label) => `${label}: `,
    showStatePredicates: (n) => `Show individual rule details (${n})`,
    stateInvAll: "Data consistency rules (stored data must satisfy all of them): ",
    stateInvOne: "Data consistency rules: ",
    stateHeading: "Stored data and consistency rules",
    noParams: "no parameters",
    reads: (field) => `reads ${field}`,
    writes: (field) => `writes ${field}`,
    businessNote: "Business note: ",
    precondition: "Call prerequisites: ",
    noPrecondition: "No extra call prerequisites; callable whenever stored data is valid.",
    guarantee: "Guaranteed outcome: ",
    noGuarantee: "Declares only the interface signature and boundaries; internal details are not constrained here.",
    contractCompanion: "Concrete input/output examples, refused-call examples and forbidden-error examples",
    contractCompanionCue: "View operation examples →",
    contractBadge: uiTerms("en").modelTree.moduleRules,
    exported: (n, functions) => `${n} exported ${functions ? (n === 1 ? "calculation rule" : "calculation rules") : (n === 1 ? "business operation" : "business operations")}`,
    noExports: "This module exports no operations or calculation rules.",
    viewFullVdm: uiTerms("en").common.rawDetailsSummary,
    contractDocTitle: (title) => pageTitles("en").contract(title),
    dependsOnTheories: "References shared rules:",
    usedBy: "Referenced by:",
    poCounterexamples: (n) => `Automated checks found ${count(n, "rule conflict", "rule conflicts")}: `,
    poExplodedNotice: (n) => `Automated checks hit the search limit on ${count(n, "item", "items")} (no conflict found): `,
    counterexampleJoin: ", ",
    counterexample: (code) => ` (counterexample: ${code})`,
    exportPublic: "Public",
    exportStruct: "Public fields",
    exportOpaque: "Type only",
    exportInternal: "Internal",
    typeInvariant: "Value rules: ",
    typesHeading: (n) => `Data types and value rules (${n})`,
    typesDesc: "Defines the shared data structures and value rules used across modules (no mutable stored data).",
    meaning: "Business note: ",
    theoryPre: "Call prerequisites: ",
    theoryPost: "Guaranteed outcome: ",
    reduction: "Calculation mode: ",
    explicitReduction: "Fixed calculation rule (same inputs always produce the same output).",
    fnGuarantee: "Rule guarantee: ",
    fnSignatureOnly: "Declares only the input and output boundaries.",
    appliesWhen: "Applies when: ",
    viewLaw: uiTerms("en").common.rawDetailsSummary,
    lawsHeading: (n) => `Always-true rules (${n})`,
    lawsDesc: "General business rules that must hold for all valid inputs, continuously checked by automated sampling.",
    constantsHeading: (n) => `Constants (${n})`,
    fnsHeading: (n) => `Calculation rules (${n})`,
    noFns: "This module exports no additional calculation rules.",
    viewFullTheory: uiTerms("en").common.rawDetailsSummary,
    theoryCompanion: "Concrete calculation inputs and results, refused-input examples and forbidden-result examples",
    theoryCompanionCue: "View calculation examples →",
    theoryBadge: uiTerms("en").modelTree.sharedRules,
    theoryDocTitle: (title) => pageTitles("en").theory(title),
    unchanged: " (unchanged)",
    functionExamples: "Calculation examples",
    scenarioExamples: "Operation examples",
    backToTheory: "← Back to shared rules",
    backToContract: "← Back to module rules",
    moduleNoExamples: "No concrete examples were generated for this module yet: ",
    noExamples: "No examples generated: ",
    anySituation: "Any situation that satisfies the call prerequisites",
    contractAllowsAny: (n) => `The business rules allow any one of the ${n} outcomes above without fixing which`,
    freshNote: `“${uiTerms("en").common.freshValue}” marks a value that did not exist before the call`,
    noAllowedResult: "No allowed outcome found within the example range",
    option: (n) => uiTerms("en").common.allowedOutcome(n),
    freshId: ` (${uiTerms("en").common.freshValue})`,
    alwaysSatisfied: "Always satisfied within the example range",
    refusalExample: (situation) => `Refusal example: ${situation}`,
    noSeparateCounterexample: "No separate counterexample within the example range",
    wrongExample: (situation, wrong) => `Forbidden wrong outcome: ${situation}, but ${wrong}`,
    allowedResults: () => "Allowed outcomes (smallest concrete example for each case)",
    situationHead: "Situation",
    callHead: "Call",
    resultHead: "Result",
    hiddenCases: (n) => `${count(n, "more subtle case", "more subtle cases")} not expanded`,
    refusalsHeading: "When the call is refused (call prerequisites)",
    noPreconditionDefault: "No extra call prerequisites: callable whenever stored data is valid.",
    wrongsHeading: "Forbidden wrong outcomes (guaranteed outcome)",
    explicitFunction: "Fixed calculation rule: the result is uniquely determined by the inputs.",
    noPostLimit: "No further constraint on the output.",
    viewRawPrePost: uiTerms("en").common.rawDetailsSummary,
    noViolatingState: "No violating data combination found within the example range",
    illegalState: (fields) => `Invalid data example: ${fields}`,
    stateCounterexamplesHeading: "Data consistency counterexamples (combinations that must never occur)",
    viewRawInv: uiTerms("en").common.rawDetailsSummary,
    examplesLead: (theory) => theory ? "Shows, with concrete inputs, each calculation rule's expected output, refusal conditions and forbidden-result examples." : "Shows, with concrete scenarios, each business operation's allowed outcomes, refusal conditions and forbidden-error examples without needing technical syntax.",
    highlightNote: "Yellow highlights mark values rewritten by this operation; ",
    mapsTo: " maps a key to a value",
    noTheoryFns: "This module exports no calculation rules.",
    businessSteps: "Business steps",
    mayCrash: " (may crash and restart)",
    contractChip: (title) => `Module: ${title}`,
    calls: (contract, ops) => `Calls ${contract} · ${ops}`,
    readsContract: (contract) => `Reads ${contract}`,
    callsPersistent: "Calls module business rules",
    path: (n, title) => `Path ${n} · ${title}`,
    steps: (n) => count(n, "step", "steps"),
    faults: "Faults and crashes (may happen at any time): ",
    processCrash: "Process crash & restart",
    guardrail: (n, name) => `${uiTerms("en").common.businessRedLine} ${n}: ${name}`,
    mustHold: "Must hold at every step of the flow.",
    notSimulated: "Not simulated",
    violationFound: "Red-line conflict →",
    passed: "No conflict found",
    viewQuintFormula: uiTerms("en").common.rawDetailsSummary,
    notSimulatedCondition: "Not simulated · view condition",
    notReachedCondition: "Not reproduced · view condition",
    notSimulatedYet: "Not simulated yet",
    violationStoryboard: "Red-line conflict · view violation replay →",
    allPassed: "All red-line rules passed",
    setupNotice: () => "<strong>How to enable automatic simulation and replays:</strong> assign participant ownership for the flow's actions and save the design to generate automatic replays.",
    coreConcern: "Core risk: ",
    backToWirings: "← Collaboration flows",
    contractsInvolved: "Modules involved:",
    flowHeading: "Participants and collaboration steps",
    flowDesc: "Breaks each business path into steps showing who acts and which rule module is called; click a module tag to open its details.",
    guardrailsHeading: (n) => `${uiTerms("en").common.businessRedLine}s (${n})`,
    guardrailsSimulated: "Continuously checked at every step by the simulation engine.",
    guardrailsPending: "These red-line rules are recorded; automatic simulation runs once participant assignments are configured.",
    noGuardrails: "This flow declares no red-line rules.",
    coverageHeading: (simulated) => `Key business scenarios (${simulated ? "click a reproduced scenario to open its replay" : "click a scenario to view its target condition"})`,
    wiringDocTitle: (title) => pageTitles("en").wiring(title),
    stepHead: "Step",
    persistentContract: uiTerms("en").common.businessModule,
    crashLane: "May crash and restart",
    participantLane: "Participant",
    keyStateChanges: "Key data changes",
    highlightStep: "Yellow marks this step's changes",
    folded: (n, first, last, names) => `Folded ${count(n, "unrelated step", "unrelated steps")} (original ${last !== null ? `steps ${first}–${last}` : `step ${first}`}: ${names})`,
    stateKey: (label) => `${label}:`,
    initialState: "Initial state",
    restart: (lane, from, to) => `${lane} crashed and restarted (${uiTerms("en").common.runNumber(from)} → ${uiTerms("en").common.runNumber(to)})`,
    actorWithRun: (name, run) => (run ? `${name} (${uiTerms("en").common.runNumber(run)})` : name),
    crashEffect: (note) => ` (${note})`,
    processRestart: (action) => `${action} (process restart)`,
    returns: (value) => `Returns: ${value}`,
    received: (lane, label, stale) => `Received a message from “${lane}”: ${label}${stale !== null ? ` (${stale})` : ""}`,
    inFlight: (from, to, label, stale) => `Still in the network, not yet delivered: ${from} → ${to} (${label})${stale !== null ? ` · ${stale}` : ""}`,
    focus: (names) => `Focus: ${names}`,
    autoFolded: (n) => `Auto-folded ${count(n, "unrelated step", "unrelated steps")}`,
    backToWiring: "← Back to collaboration flow",
    violationBadge: "Violation replay · red-line conflict triggered",
    witnessBadge: "Scenario replay · reproduced",
    viewSimulationSource: () => uiTerms("en").common.rawDetailsSummary,
    targetFormula: (formula) => `Target condition: ${formula}`,
    keySteps: (steps) => `Key steps: ${steps}`,
    traceDocTitle: (violation, title) => violation ? pageTitles("en").violationTrace(title) : pageTitles("en").witnessTrace(title),
    participantsMissing: "Participant config missing",
    indexViolation: "Red-line conflict",
    indexAllPassed: "All red-line rules passed",
    stepCount: (n) => count(n, "step", "steps"),
    guardrailCount: (n) => count(n, "red-line rule", "red-line rules"),
    scenarioCount: (n) => count(n, "key scenario", "key scenarios"),
    openFlow: "Open collaboration flow →",
    indexHeading: pageTitles("en").wirings,
    indexLead: "Each collaboration flow centers on one concrete concurrency or crash risk; click a card to inspect participant steps, red-line rules and flow replays.",
    indexBadge: pageTitles("en").wirings,
    wiringTotal: (n) => `${count(n, "collaboration flow", "collaboration flows")} in total`,
    indexDocTitle: pageTitles("en").wirings,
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

function poBadge(locale: Locale, obligations: readonly BoxObligation[]): { readonly text: string; readonly cls: string } {
  const display = summarizePoVerification(locale, obligations);
  const cls =
    display.tone === "red"
      ? "badge-danger"
      : display.tone === "amber"
        ? "badge-warn"
        : display.tone === "green"
          ? "badge-ok"
          : "badge-neutral";
  return { text: display.label, cls };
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

function gherkinScenarioHtml(locale: Locale, t: HtmlText, sc: WorkbenchGherkinScenario): string {
  const meta = gherkinKindMeta(t, sc.kind);
  const stepsHtml = sc.steps.map((st) => {
    const kwCls = `gh-kw-${st.keyword.toLowerCase()}`;
    return `<li class="gh-step"><span class="gh-kw ${kwCls}">${esc(humanGherkinStep(locale, st.keyword))}</span><span class="gh-step-text">${esc(st.text)}</span></li>`;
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

function gherkinCardHtml(locale: Locale, t: HtmlText, gherkin: WorkbenchGherkinFeature | null | undefined): string {
  if (!gherkin || gherkin.rules.length === 0) return "";
  const scenarioTotal = gherkin.rules.reduce((sum, r) => sum + r.scenarios.length, 0);
  const sourceBadge = gherkin.source === "authored"
    ? gherkin.status === "stale"
      ? `<span class="badge badge-danger">${t.gherkinStale}</span>`
      : `<span class="badge badge-ok">${t.gherkinAuthored}</span>`
    : `<span class="badge badge-neutral">${t.gherkinDerived}</span>`;
  const bgHtml = gherkin.background.length > 0
    ? `<div class="gh-bg"><div class="section-label" style="margin:0">${t.gherkinBackground}</div><ul class="gh-steps">${gherkin.background.map((st) =>
        `<li class="gh-step"><span class="gh-kw gh-kw-${st.keyword.toLowerCase()}">${esc(humanGherkinStep(locale, st.keyword))}</span><span class="gh-step-text">${esc(st.text)}</span></li>`,
      ).join("")}</ul></div>`
    : "";
  const rulesHtml = gherkin.rules.map((r) => {
    return `<div class="gh-rule">
      <div class="gh-rule-head">
        <h3 class="gh-rule-title"><span class="gh-rule-label">${esc(t.gherkinRuleBadge)}</span><span>${esc(r.title)}</span></h3>
      </div>
      ${r.description ? `<p class="gh-rule-desc">${esc(r.description)}</p>` : ""}
      <div class="gh-scenarios">${r.scenarios.map((sc) => gherkinScenarioHtml(locale, t, sc)).join("")}</div>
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
    const stateBadge = poBadge(locale, box.state.obligations);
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

  const gherkinSection = options.gherkin?.source === "authored" ? gherkinCardHtml(locale, t, options.gherkin) : "";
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
  const overallPO = poBadge(locale, moduleBoxPOs);
  const failedPOs = obligations.filter((o) => o.status === "FAILED");
  const explodedPOs = obligations.filter((o) => o.status === "EXPLODED" || o.status === "TIMEOUT");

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

  const failedCard = failedPOs.length > 0 || explodedPOs.length > 0
    ? `<section class="card">${failedPOs.length > 0 ? `<div class="rule-callout"><strong>${t.poCounterexamples(failedPOs.length)}</strong><ul>${failedPOs.map((po) => {
        const ce = Object.entries(po.counterexample).map(([k, v]) => `${k} = ${v}`).join(t.counterexampleJoin);
        return `<li>${esc(humanPoKind(locale, po.kind))} · ${esc(po.name)}${po.message ? ` — ${esc(po.message)}` : ""}${ce ? t.counterexample(`<code>${esc(ce)}</code>`) : ""}</li>`;
      }).join("")}</ul></div>` : ""}${explodedPOs.length > 0 ? `<div class="invariant-callout"><strong>${t.poExplodedNotice(explodedPOs.length)}</strong><ul>${explodedPOs.map((po) => `<li>${esc(humanPoKind(locale, po.kind))} · ${esc(po.name)}${po.message ? ` — ${esc(po.message)}` : ""}</li>`).join("")}</ul></div>` : ""}</section>`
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
    const fnPO = poBadge(locale, port.obligations);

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
    const hasFailed = law.obligations.some((o) => o.status === "FAILED");
    const hasExploded = law.obligations.some((o) => o.status === "EXPLODED" || o.status === "TIMEOUT");
    const hasChecked = law.obligations.some((o) => o.status === "PROVABLE" || o.status === "MAYBE");
    const cardCls = hasFailed ? " failed" : hasExploded ? " warning" : hasChecked ? " passed" : " pending";
    const badge = poBadge(locale, law.obligations);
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
          v.names.map((name) => {
            const label = glossary.values.get(name)?.title;
            const display = label && label !== name ? `${esc(label)} <span class="code-id">${esc(name)}</span>` : `<span class="code-id" style="color:inherit">${esc(name)}</span>`;
            return `<span class="badge badge-neutral">${display} : ${esc(plainVdmType(locale, v.type, glossary))}</span>`;
          }),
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

  const theoryGherkinSection = options.gherkin?.source === "authored" ? gherkinCardHtml(locale, t, options.gherkin) : "";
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
        <span>${theory ? "" : t.highlightNote}<code>→</code>${t.mapsTo}</span>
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
  const participantTitleOf = (p: Participant): string => glossary.participants.get(p.id)?.title ?? p.name;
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
    const groupName = meta?.section ?? (actorByStep.get(s) ? participantTitleOf(actorByStep.get(s)!) : t.businessSteps);
    tracks.set(groupName, [...(tracks.get(groupName) ?? []), s]);
  }

  const usedContracts = composition.nodes.flatMap((n) => n.kind === "contract" ? [n.id] : []);
  const roleChips = [
    ...participants
      .filter((p) => !p.actions.every((a) => crashSteps.has(a)))
      .map((p, i) => `<span class="role-chip"><span class="role-dot" style="background:${ROLE_COLORS[i % ROLE_COLORS.length]}"></span>${esc(participantTitleOf(p))}${p.run !== null ? t.mayCrash : ""}</span>`),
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
            ${actor ? `<span class="step-actor">${esc(participantTitleOf(actor))}</span>` : ""}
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
    ${status.gherkin?.source === "authored" ? gherkinCardHtml(locale, t, status.gherkin) : ""}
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
    return lane.kind === "contract"
      ? (contractNames.get(lane.id) ?? lane.title)
      : (glossary.participants.get(lane.id)?.title ?? lane.title);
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
        const actor = t.actorWithRun(laneName(row.lane), row.run ?? null);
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
