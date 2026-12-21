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
