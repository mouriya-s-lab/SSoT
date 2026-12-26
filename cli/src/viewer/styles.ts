export const WORKBENCH_CSS = `
:root {
  color-scheme: light dark;
  --wb-canvas: #f7f7f8;
  --wb-surface: #ffffff;
  --wb-subtle: #f1f2f4;
  --wb-inset: #f6f6f8;
  --wb-external: #eaecef;
  --wb-frame: rgba(239, 241, 244, 0.78);
  --wb-untrusted-bg: #fdf2ef;
  --wb-untrusted-border: #b5523b;
  --wb-untrusted-pill-bg: rgba(181, 82, 59, 0.12);
  --wb-ink: #171717;
  --wb-secondary: #4a4a52;
  --wb-muted: #5c5c66;
  --wb-line: rgba(23, 23, 23, 0.10);
  --wb-line-card: rgba(23, 23, 23, 0.14);
  --wb-line-strong: rgba(23, 23, 23, 0.20);
  --wb-accent: #1d5bbf;
  --wb-accent-ink: #1e40af;
  --wb-accent-soft: #eff6ff;
  --wb-accent-border: rgba(29, 91, 191, 0.28);
  --wb-accent-hover: rgba(29, 91, 191, 0.14);
  --wb-accent-hover-strong: rgba(29, 91, 191, 0.18);
  --wb-accent-primary-bg: #1d5bbf;
  --wb-accent-primary-hover: #174999;
  --wb-accent-primary-ink: #ffffff;
  --wb-contract: #c2410c;
  --wb-contract-ink: #9a3412;
  --wb-contract-soft: #fff7ed;
  --wb-contract-border: rgba(194, 65, 12, 0.28);
  --wb-theory: #6d28d9;
  --wb-theory-ink: #5b21b6;
  --wb-theory-soft: #f5f3ff;
  --wb-theory-border: rgba(109, 40, 217, 0.28);
  --wb-ok: #15803d;
  --wb-ok-ink: #166534;
  --wb-ok-soft: #f0fdf4;
  --wb-ok-border: rgba(21, 128, 61, 0.28);
  --wb-warn: #b45309;
  --wb-warn-ink: #92400e;
  --wb-warn-soft: #fffbeb;
  --wb-warn-border: rgba(180, 83, 9, 0.28);
  --wb-danger: #b91c1c;
  --wb-danger-ink: #991b1b;
  --wb-danger-soft: #fef2f2;
  --wb-danger-border: rgba(185, 28, 28, 0.30);
  --wb-pending: #52525b;
  --wb-pending-soft: #f4f4f5;
  --wb-incoming: #3f3f46;
  --wb-change-bg: #fef3c7;
  --wb-change-ink: #92400e;
  --wb-before: #a21caf;
  --wb-before-soft: #fdf4ff;
  --wb-before-border: rgba(162, 28, 175, 0.42);
  --wb-after: #0e7490;
  --wb-after-soft: #ecfeff;
  --wb-after-border: rgba(14, 116, 144, 0.42);
  --wb-selection: rgba(29, 91, 191, 0.16);
  --wb-scrollbar: rgba(23, 23, 23, 0.18);
  --wb-scrim: rgba(247, 247, 248, 0.94);
  --wb-hover-strong: rgba(23, 23, 23, 0.12);
  --wb-note-bg: rgba(23, 23, 23, 0.04);
  --wb-frame-hover: rgba(23, 23, 23, 0.06);
  --wb-backdrop: rgba(23, 23, 23, 0.22);
  --wb-dot-grid: rgba(23, 23, 23, 0.11);
  --wb-tier-bg: rgba(239, 241, 244, 0.56);
  --wb-tier-border: rgba(23, 23, 23, 0.12);
  --wb-frame-border: rgba(23, 23, 23, 0.12);
  --wb-group-bg: rgba(23, 23, 23, 0.024);
  --wb-group-border: rgba(23, 23, 23, 0.14);
  --wb-group-label-bg: rgba(255, 255, 255, 0.88);
  --wb-edge-default: #64748b;
  --wb-edge-pill-bg: rgba(255, 255, 255, 0.96);
  --wb-store-body: #ffffff;
  --wb-store-top: #f4f5f7;
  --wb-store-stroke: rgba(23, 23, 23, 0.18);
  --wb-store-selected-cap: #eff6ff;
  --wb-store-ok-fill: #f0fdf4;
  --wb-store-ok-cap: #dcfce7;
  --wb-store-danger-fill: #fef2f2;
  --wb-store-danger-cap: #fee2e2;
  --wb-store-warn-fill: #fffbeb;
  --wb-store-warn-cap: #fef3c7;
  --wb-store-pending-fill: #f4f4f5;
  --wb-store-pending-cap: #e4e4e7;
  --wb-store-accent-fill: #eff6ff;
  --wb-store-accent-cap: #dbeafe;
  --wb-store-contract-fill: #fff7ed;
  --wb-store-contract-cap: #ffedd5;
  --wb-badge-ink: #ffffff;
  --wb-tip-bg: rgba(23, 23, 23, 0.92);
  --wb-tip-ink: #ffffff;
  --wb-node-hover-border: rgba(29, 91, 191, 0.56);
  --wb-node-hover-shadow: 0 4px 12px rgba(29, 91, 191, 0.10);
  --wb-node-selected-shadow: 0 0 0 1px var(--wb-accent), 0 0 0 4px rgba(29, 91, 191, 0.14), 0 6px 18px rgba(29, 91, 191, 0.12);
  --wb-node-flash-shadow: 0 0 0 3px var(--wb-contract), 0 0 0 7px rgba(194, 65, 12, 0.16);
  --wb-flow-active-shadow: 0 0 0 1px var(--wb-accent), 0 0 0 4px rgba(29, 91, 191, 0.16);
  --wb-flow-target-shadow: 0 0 0 1px var(--wb-contract), 0 0 0 4px rgba(194, 65, 12, 0.14);
  --wb-flow-crash-shadow: 0 0 0 1px var(--wb-danger), 0 0 0 4px rgba(185, 28, 28, 0.16);
  --wb-actor-shadow: 0 2px 6px rgba(0, 0, 0, 0.06);
  --wb-cyl-shadow: drop-shadow(0 2px 4px rgba(0, 0, 0, 0.04));
  --wb-cyl-accent-glow: drop-shadow(0 0 5px rgba(29, 91, 191, 0.34));
  --wb-cyl-contract-glow: drop-shadow(0 0 5px rgba(194, 65, 12, 0.36));
  --wb-cyl-danger-glow: drop-shadow(0 0 5px rgba(185, 28, 28, 0.36));
  --wb-pill-shadow: 0 1px 4px rgba(0, 0, 0, 0.05);
  --wb-tab-shadow: 0 1px 2px rgba(0, 0, 0, 0.06);
  --wb-step-badge-shadow: 0 2px 6px rgba(194, 65, 12, 0.30);
  --wb-step-badge-danger-shadow: 0 2px 6px rgba(185, 28, 28, 0.30);
  --wb-ease: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-out: cubic-bezier(0.23, 1, 0.32, 1);
  --ease-drawer: cubic-bezier(0.32, 0.72, 0, 1);
  --wb-safe-top: env(safe-area-inset-top, 0px);
  --wb-safe-right: env(safe-area-inset-right, 0px);
  --wb-safe-bottom: env(safe-area-inset-bottom, 0px);
  --wb-safe-left: env(safe-area-inset-left, 0px);
  --wb-host-bottom: 0px;
  --wb-bottom-obstruction: calc(var(--wb-safe-bottom) + var(--wb-host-bottom));
  --wb-font: "IBM Plex Sans", "PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", -apple-system, BlinkMacSystemFont, sans-serif;
  --wb-mono: "IBM Plex Mono", "JetBrains Mono", "SF Mono", "Menlo", "Consolas", monospace;
  --wb-shadow-hud: 0 4px 16px rgba(0, 0, 0, 0.06), 0 1px 2px rgba(0, 0, 0, 0.04);
  --wb-shadow-card: 0 2px 6px rgba(0, 0, 0, 0.04);
  --wb-shadow-float: 0 12px 32px rgba(0, 0, 0, 0.10), 0 2px 6px rgba(0, 0, 0, 0.05);
}

*, *::before, *::after {
  box-sizing: border-box;
}

::selection {
  background: var(--wb-selection);
  color: var(--wb-ink);
}

input, textarea, select {
  caret-color: var(--wb-accent);
}

html {
  -webkit-tap-highlight-color: transparent;
  -webkit-text-size-adjust: 100%;
  overscroll-behavior: none;
}

html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--wb-canvas);
  color: var(--wb-ink);
  font-family: var(--wb-font);
  font-size: 14px;
  line-height: 1.5;
  font-variant-numeric: tabular-nums;
  -webkit-font-smoothing: antialiased;
  overscroll-behavior: none;
}

html.artideck-composer {
  --wb-host-bottom: 104px;
}

button,
a,
[role="button"],
[role="tab"],
.hud-btn,
.hud-icon-btn,
.chip,
.tab,
.filter-chip,
.diag-filter-pill,
.mobile-mode-btn,
.wb-node-drill-cue {
  touch-action: manipulation;
}

button,
[role="button"],
[role="tab"],
.hud-btn,
.hud-icon-btn,
.chip,
.tab,
.filter-chip,
.diag-filter-pill,
.mobile-mode-btn,
.wb-node-drill-cue {
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}

#sheet-scroll,
#inspector-body,
#tree,
#model-tree,
#diag-list,
#flows-menu,
#filter-strip,
#flow-step-body,
#mobile-card-list {
  touch-action: pan-y;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}

#tree,
#model-tree,
#inspector-body,
#sheet-scroll,
#diag-list,
#flows-menu,
#filter-strip,
#flow-step-body,
#mobile-card-list {
  scrollbar-width: thin;
  scrollbar-color: var(--wb-scrollbar) transparent;
}

#tree::-webkit-scrollbar,
#model-tree::-webkit-scrollbar,
#inspector-body::-webkit-scrollbar,
#sheet-scroll::-webkit-scrollbar,
#diag-list::-webkit-scrollbar,
#flows-menu::-webkit-scrollbar,
#filter-strip::-webkit-scrollbar,
#flow-step-body::-webkit-scrollbar,
#mobile-card-list::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

#tree::-webkit-scrollbar-thumb,
#model-tree::-webkit-scrollbar-thumb,
#inspector-body::-webkit-scrollbar-thumb,
#sheet-scroll::-webkit-scrollbar-thumb,
#diag-list::-webkit-scrollbar-thumb,
#flows-menu::-webkit-scrollbar-thumb,
#filter-strip::-webkit-scrollbar-thumb,
#flow-step-body::-webkit-scrollbar-thumb,
#mobile-card-list::-webkit-scrollbar-thumb {
  background: var(--wb-scrollbar);
  border-radius: 99px;
}

button:focus-visible,
a:focus-visible,
input:focus-visible,
select:focus-visible,
summary:focus-visible,
[tabindex]:focus-visible {
  outline: 2px solid var(--wb-accent);
  outline-offset: 2px;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
  border: 0;
  pointer-events: none;
}

.hidden {
  display: none !important;
}

#app {
  position: relative;
  width: 100%;
  height: 100vh;
  height: 100dvh;
  overflow: hidden;
  background: var(--wb-canvas);
}

#viewport {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: var(--wb-canvas);
}

.hud-pill,
#hud-top-bar,
#hud-lens-row,
#hud-zoom-pill,
#flow-player {
  touch-action: manipulation;
}

.hud-pill {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 4px 6px;
  border-radius: 10px;
  background: var(--wb-surface);
  border: 1px solid var(--wb-line-card);
  box-shadow: var(--wb-shadow-hud);
}

.hud-sep {
  width: 1px;
  height: 16px;
  margin: 0 4px;
  background: var(--wb-line);
  flex: 0 0 auto;
}

.hud-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--wb-secondary);
  cursor: pointer;
  flex: 0 0 auto;
  transition: background-color 0.14s var(--ease-out), color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.hud-icon-btn:active:not(:disabled) {
  transform: scale(0.97);
}

.hud-icon-btn:disabled {
  opacity: 0.34;
  cursor: default;
}

.mobile-only-up {
  display: none;
}

.hud-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 28px;
  padding: 0 9px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--wb-secondary);
  font: 500 12px/1 var(--wb-font);
  white-space: nowrap;
  cursor: pointer;
  flex: 0 0 auto;
  transition: background-color 0.14s var(--ease-out), color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.hud-btn:active:not(:disabled) {
  transform: scale(0.97);
}

.hud-btn:disabled {
  opacity: 0.36;
  cursor: default;
}

.hud-btn.active {
  background: var(--wb-accent-soft);
  color: var(--wb-accent-ink);
}

.hud-btn.pill-surface {
  background: var(--wb-surface);
  border: 1px solid var(--wb-line-card);
  box-shadow: var(--wb-shadow-hud);
  border-radius: 9px;
  height: 32px;
  padding: 0 10px;
}

.hud-btn.pill-surface.active {
  background: var(--wb-accent-soft);
  border-color: var(--wb-accent-border);
  color: var(--wb-accent-ink);
}

.mobile-mode-toggle {
  display: none;
  align-items: center;
  gap: 2px;
  padding: 3px;
  border-radius: 11px;
  background: var(--wb-surface);
  border: 1px solid var(--wb-line-card);
  box-shadow: var(--wb-shadow-hud);
  flex: 0 0 auto;
}

.mobile-mode-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 38px;
  padding: 0 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--wb-secondary);
  font: 600 13px/1 var(--wb-font);
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out), color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.mobile-mode-btn:active {
  transform: scale(0.97);
}

.mobile-mode-btn.active {
  background: var(--wb-accent-soft);
  color: var(--wb-accent-ink);
}

.hud-icon-btn svg,
.hud-btn svg {
  display: block;
  flex: 0 0 auto;
}

#sheet-top-scrim {
  display: none;
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 56px;
  z-index: 30;
  background: var(--wb-scrim);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border-bottom: 1px solid var(--wb-line);
  pointer-events: none;
}

#app.sheet-open #sheet-top-scrim {
  display: block;
}

#hud-top-bar {
  position: fixed;
  top: 12px;
  left: 12px;
  right: 12px;
  z-index: 32;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  pointer-events: none;
}

#hud-nav-pill {
  pointer-events: auto;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 100%;
}

#crumbs {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  white-space: nowrap;
}

.crumb-level-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--wb-accent);
  flex: 0 0 auto;
}

.crumb-title-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--wb-ink);
  font: 600 13px/1 var(--wb-font);
  cursor: pointer;
  min-width: 0;
  max-width: 260px;
  transition: background-color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.crumb-title-btn:active {
  transform: scale(0.97);
}

.crumb-title-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.crumb-origin {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 8px;
  border: 0;
  border-radius: 6px;
  background: var(--wb-accent-soft);
  color: var(--wb-accent-ink);
  font: 500 12px/1 var(--wb-font);
  cursor: pointer;
  max-width: 156px;
  min-width: 0;
  flex: 0 1 auto;
  transition: background-color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.crumb-origin:active {
  transform: scale(0.97);
}

.crumb-origin-arrow {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
}

.crumb-origin-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.crumb {
  border: 0;
  background: transparent;
  padding: 4px 6px;
  border-radius: 6px;
  color: var(--wb-muted);
  font: 500 12.5px/1.2 var(--wb-font);
  cursor: pointer;
  max-width: 150px;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: background-color 0.14s var(--ease-out), color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.crumb:active {
  transform: scale(0.97);
}

.crumb-sep {
  display: inline-flex;
  align-items: center;
  color: var(--wb-muted);
  opacity: 0.6;
  flex: 0 0 auto;
}

#view-meta-popover {
  position: fixed;
  top: 56px;
  left: 12px;
  z-index: 40;
  width: min(360px, calc(100vw - 24px));
  display: none;
  flex-direction: column;
  gap: 10px;
  padding: 14px 16px;
  border-radius: 11px;
  background: var(--wb-surface);
  border: 1px solid var(--wb-line-strong);
  box-shadow: var(--wb-shadow-float);
  font-size: 13px;
  color: var(--wb-secondary);
}

#view-meta-popover.open {
  display: flex;
}

.view-meta-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.view-meta-title {
  margin: 0;
  font-size: 14.5px;
  font-weight: 600;
  color: var(--wb-ink);
}

.view-meta-desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.55;
  color: var(--wb-secondary);
}

.view-meta-parent {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--wb-inset);
  font-size: 12.5px;
}

#patch-bar {
  position: fixed;
  top: 56px;
  right: 12px;
  z-index: 33;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: min(560px, calc(100vw - 24px));
  padding: 4px 4px 4px 12px;
  font: 500 12.5px/1.3 var(--wb-font);
  color: var(--wb-secondary);
}

#patch-bar.hidden {
  display: none;
}

#patch-bar-note {
  min-width: 0;
}

.patch-modes {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 8px;
  background: var(--wb-subtle);
}

.patch-modes.hidden {
  display: none;
}

.patch-mode-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--wb-secondary);
  font: 600 12.5px/1 var(--wb-font);
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out), color 0.14s var(--ease-out);
}

.patch-mode-btn.active {
  background: var(--wb-surface);
  color: var(--wb-ink);
  box-shadow: var(--wb-tab-shadow);
}

.patch-swatch {
  width: 10px;
  height: 10px;
  border-radius: 3px;
}

.patch-swatch.is-before {
  background: var(--wb-before);
}

.patch-swatch.is-after {
  background: var(--wb-after);
}

.tree-patch-dot {
  flex: 0 0 auto;
  width: 8px;
  height: 8px;
  margin-left: auto;
  border-radius: 50%;
  background: linear-gradient(90deg, var(--wb-before) 50%, var(--wb-after) 50%);
}

#sheet-host [data-patch="removed"],
#sheet-host [data-patch="added"] {
  position: relative;
  outline-offset: 3px;
  border-radius: 8px;
}

#sheet-host [data-patch="removed"] {
  outline: 2px solid var(--wb-before);
  background-color: var(--wb-before-soft);
}

#sheet-host [data-patch="added"] {
  outline: 2px solid var(--wb-after);
  background-color: var(--wb-after-soft);
}

#sheet-host [data-patch-label]::before {
  content: attr(data-patch-label);
  position: absolute;
  top: -12px;
  right: 10px;
  z-index: 2;
  padding: 1px 8px;
  border-radius: 99px;
  font: 600 11px/18px var(--wb-font);
  color: var(--wb-badge-ink);
  pointer-events: none;
}

#sheet-host [data-patch="removed"][data-patch-label]::before {
  background: var(--wb-before);
}

#sheet-host [data-patch="added"][data-patch-label]::before {
  background: var(--wb-after);
}

.patch-old-sheet {
  display: block;
  margin: 18px auto 28px;
  opacity: 0.92;
}

#hud-lens-row {
  position: fixed;
  top: 56px;
  left: 12px;
  z-index: 32;
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: nowrap;
  max-width: calc(100vw - 24px);
}

.lens-dropdown-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
}

.hud-count-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 99px;
  background: var(--wb-subtle);
  color: var(--wb-secondary);
  font: 600 12px/1 var(--wb-mono);
}

.hud-btn.active .hud-count-pill {
  background: var(--wb-accent-hover);
  color: var(--wb-accent-ink);
}

#flows-menu {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 42;
  width: min(320px, calc(100vw - 24px));
  max-height: 360px;
  overflow: auto;
  display: none;
  flex-direction: column;
  gap: 4px;
  padding: 8px;
  border-radius: 11px;
  background: var(--wb-surface);
  border: 1px solid var(--wb-line-strong);
  box-shadow: var(--wb-shadow-float);
}

#flows-menu.open {
  display: flex;
}

.flow-menu-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 100%;
  padding: 8px 10px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  color: var(--wb-ink);
  font: 500 13px/1.35 var(--wb-font);
  transition: background-color 0.12s var(--ease-out), transform 0.12s var(--ease-out);
}

.flow-menu-item:active {
  transform: scale(0.98);
}

.flow-menu-item.active {
  background: var(--wb-accent-soft);
  color: var(--wb-accent-ink);
}

.flow-menu-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  color: var(--wb-muted);
}

#filter-strip {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 42;
  width: min(340px, calc(100vw - 24px));
  max-height: min(420px, calc(100dvh - 140px));
  overflow-y: auto;
  display: none;
  flex-direction: column;
  gap: 10px;
  padding: 12px 12px 0;
  border-radius: 11px;
  background: var(--wb-surface);
  border: 1px solid var(--wb-line-strong);
  box-shadow: var(--wb-shadow-float);
}

#filter-strip.open {
  display: flex;
}

.sheet-mobile-head {
  display: none;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--wb-line);
}

.sheet-mobile-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--wb-ink);
}

.mobile-edge-label-group {
  display: none;
}

.filter-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.filter-group-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--wb-muted);
}

.filter-group-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.filter-footer {
  position: sticky;
  bottom: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin: 2px -12px 0;
  padding: 8px 12px;
  border-top: 1px solid var(--wb-line);
  background: var(--wb-surface);
}

.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: var(--wb-inset);
  color: var(--wb-secondary);
  font: 500 12px/1 var(--wb-font);
  white-space: nowrap;
  flex: 0 0 auto;
  cursor: pointer;
  transition: background-color 0.12s var(--ease-out), color 0.12s var(--ease-out), border-color 0.12s var(--ease-out), transform 0.12s var(--ease-out);
}

.filter-chip:active:not(:disabled) {
  transform: scale(0.97);
}

.filter-chip:disabled {
  opacity: 0.42;
  cursor: default;
}

.filter-chip.active {
  background: var(--wb-accent-soft);
  border-color: var(--wb-accent-border);
  color: var(--wb-accent-ink);
}

.filter-swatch {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: 0 0 auto;
}

#flow-player {
  position: fixed;
  top: 98px;
  left: 12px;
  z-index: 29;
  width: 336px;
  max-width: calc(100vw - 24px);
  display: none;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: 12px;
  background: var(--wb-surface);
  border: 1px solid var(--wb-line-strong);
  box-shadow: var(--wb-shadow-float);
  overflow: hidden;
}

#flow-player.open {
  display: flex;
}

.flow-player-top {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.flow-player-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--wb-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  flex: 1 1 0;
}

.flow-player-top.has-traces .flow-player-title {
  flex: 0 1 auto;
  max-width: 40%;
}

.flow-player-top #flow-trace-select {
  flex: 1 1 120px;
  min-width: 100px;
  width: 0;
}

.flow-static-badge {
  display: inline-flex;
  align-items: center;
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  background: var(--wb-subtle);
  color: var(--wb-muted);
  font: 500 12px/1 var(--wb-font);
  white-space: nowrap;
  flex: 0 0 auto;
}

.flow-player-step-row {
  display: flex;
  min-width: 0;
}

.flow-player-step-row #flow-step-select {
  width: 100%;
  min-width: 0;
}

.flow-select {
  height: 28px;
  padding: 0 8px;
  border: 1px solid var(--wb-line-card);
  border-radius: 7px;
  background: var(--wb-inset);
  color: var(--wb-ink);
  font: 500 12px/1 var(--wb-font);
  min-width: 0;
  cursor: pointer;
}

.flow-player-actions {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  flex: 0 0 auto;
}

.flow-player-controls {
  display: flex;
  align-items: center;
  gap: 6px;
}

.flow-ctrl-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  height: 30px;
  padding: 0 10px;
  border: 0;
  border-radius: 7px;
  background: var(--wb-subtle);
  color: var(--wb-ink);
  font: 500 12px/1 var(--wb-font);
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.flow-ctrl-btn:active:not(:disabled) {
  transform: scale(0.97);
}

.flow-ctrl-btn:disabled {
  opacity: 0.36;
  cursor: default;
}

.flow-ctrl-btn.primary {
  flex: 1 1 auto;
  background: var(--wb-accent-primary-bg);
  color: var(--wb-accent-primary-ink);
}

#flow-step-body {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--wb-inset);
  font-size: 12.5px;
  line-height: 1.5;
  color: var(--wb-secondary);
  flex: 0 1 auto;
  min-height: 0;
  max-height: 220px;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.flow-step-note {
  font-size: 12px;
  color: var(--wb-muted);
  background: var(--wb-note-bg);
  padding: 5px 8px;
  border-radius: 6px;
}

.flow-step-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--wb-ink);
}

.flow-step-route {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 12px;
}

.flow-step-diff {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
}

#hud-status-pill {
  pointer-events: auto;
  flex: 0 0 auto;
}

.kbd-hint {
  padding: 2px 5px;
  border-radius: 4px;
  background: var(--wb-subtle);
  color: var(--wb-muted);
  font: 500 12px/1.1 var(--wb-mono);
}

#explainStatusBtn.has-stale {
  background: var(--wb-warn-soft);
  color: var(--wb-warn-ink);
}

#explainStatusBtn.all-fresh {
  color: var(--wb-ok-ink);
}

#status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--wb-secondary);
  font: 500 12px/1 var(--wb-font);
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out), color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

#status:active {
  transform: scale(0.97);
}

#status .dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--wb-ok);
  flex: 0 0 auto;
}

#status.has-warn .dot {
  background: var(--wb-warn);
}

#status.has-info .dot {
  background: var(--wb-accent);
}

#status.failed {
  background: var(--wb-danger-soft);
  border-color: var(--wb-danger-border);
  color: var(--wb-danger);
}

#status.failed .dot {
  background: var(--wb-danger);
}

#hud-zoom-pill {
  position: fixed;
  left: 12px;
  bottom: 12px;
  z-index: 26;
}

.zoom-pct-btn {
  min-width: 48px;
  font-family: var(--wb-mono);
  font-size: 12px;
  font-weight: 500;
  color: var(--wb-secondary);
}

#rescue-toast {
  position: fixed;
  right: 16px;
  bottom: 16px;
  z-index: 27;
  display: none;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-radius: 10px;
  background: var(--wb-surface);
  border: 1px solid var(--wb-line-strong);
  box-shadow: var(--wb-shadow-float);
  font-size: 12.5px;
  color: var(--wb-secondary);
}

#rescue-toast.visible {
  display: inline-flex;
}

.rescue-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: var(--wb-accent-soft);
  color: var(--wb-accent-ink);
  font: 600 12px/1 var(--wb-font);
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.rescue-btn:active {
  transform: scale(0.97);
}

#nav-backdrop {
  display: none;
  position: fixed;
  inset: 0;
  background: var(--wb-backdrop);
  z-index: 45;
}

#popover-backdrop {
  display: none;
  position: fixed;
  inset: 0;
  background: var(--wb-backdrop);
  z-index: 44;
}

#sidebar {
  position: fixed;
  top: 56px;
  left: 12px;
  bottom: 64px;
  width: 288px;
  max-width: calc(100vw - 24px);
  z-index: 35;
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-radius: 12px;
  background: var(--wb-surface);
  border: 1px solid var(--wb-line-strong);
  box-shadow: var(--wb-shadow-float);
  overflow: hidden;
}

#app.nav-closed #sidebar {
  display: none;
}

.sidebar-top-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 10px 10px 4px;
}

#sidebarClose {
  display: none;
}

.sidebar-tabs {
  flex: 1 1 auto;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3px;
  margin: 0;
  padding: 3px;
  border-radius: 8px;
  background: var(--wb-subtle);
}

.sidebar-tab {
  height: 28px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--wb-secondary);
  font: 500 12.5px/1 var(--wb-font);
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out), color 0.14s var(--ease-out), box-shadow 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.sidebar-tab:active {
  transform: scale(0.97);
}

.sidebar-tab.active {
  background: var(--wb-surface);
  color: var(--wb-ink);
  font-weight: 600;
  box-shadow: var(--wb-tab-shadow);
}

.sidebar-search {
  position: relative;
  padding: 6px 10px 6px;
}

.search-icon {
  position: absolute;
  left: 19px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--wb-muted);
  pointer-events: none;
  display: flex;
}

#search {
  width: 100%;
  height: 32px;
  padding: 0 32px 0 30px;
  border: 1px solid var(--wb-line-card);
  border-radius: 8px;
  background: var(--wb-inset);
  color: var(--wb-ink);
  font: 400 13px/1 var(--wb-font);
  outline: none;
  transition: border-color 0.14s var(--wb-ease), background-color 0.14s var(--wb-ease);
}

#search::placeholder {
  color: var(--wb-muted);
}

#search:focus {
  background: var(--wb-surface);
  border-color: var(--wb-accent);
}

.search-kbd {
  position: absolute;
  right: 17px;
  top: 50%;
  transform: translateY(-50%);
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--wb-surface);
  color: var(--wb-muted);
  font: 500 12px/1.2 var(--wb-mono);
  pointer-events: none;
}

.sidebar-search.has-query .search-kbd {
  display: none;
}

#search-meta {
  display: none;
  align-items: center;
  justify-content: space-between;
  padding: 2px 12px 6px;
  font-size: 12px;
  color: var(--wb-muted);
}

#search-meta.visible {
  display: flex;
}

.clear-search-btn {
  border: 0;
  background: transparent;
  color: var(--wb-accent-ink);
  font: 500 12px/1.3 var(--wb-font);
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 5px;
  transition: background-color 0.12s var(--ease-out), transform 0.12s var(--ease-out);
}

.clear-search-btn:active {
  transform: scale(0.97);
}

#tree,
#model-tree {
  flex: 1 1 auto;
  overflow: auto;
  padding: 2px 0 24px;
}

.tree-empty {
  padding: 28px 16px;
  text-align: center;
  color: var(--wb-muted);
  font-size: 13px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.sec-head {
  padding: 14px 14px 4px;
  font-size: 12px;
  font-weight: 600;
  color: var(--wb-muted);
}

.sec-head:first-child {
  padding-top: 6px;
}

.tree-row {
  display: flex;
  align-items: center;
  padding: 1px 8px;
  gap: 2px;
}

.tree-fold {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 26px;
  padding: 0;
  border: 0;
  flex: 0 0 20px;
  background: transparent;
  color: var(--wb-muted);
  border-radius: 5px;
  cursor: pointer;
  transition: transform 0.14s var(--ease-out), background-color 0.12s var(--ease-out), color 0.12s var(--ease-out);
}

.tree-fold:active {
  transform: scale(0.97);
}

.tree-fold.folded svg {
  transform: rotate(-90deg);
}

.tree-fold-spacer {
  display: inline-block;
  width: 20px;
  height: 26px;
  flex: 0 0 20px;
}

.tree-item {
  display: flex;
  align-items: center;
  gap: 7px;
  flex: 1 1 auto;
  min-width: 0;
  height: 30px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  padding: 0 8px 0 6px;
  text-align: left;
  color: var(--wb-secondary);
  font: 400 13px/1 var(--wb-font);
  cursor: pointer;
  transition: background-color 0.12s var(--ease-out), color 0.12s var(--ease-out), transform 0.12s var(--ease-out);
}

.tree-item:active {
  transform: scale(0.98);
}

.tree-item.active {
  background: var(--wb-accent-soft);
  color: var(--wb-accent-ink);
  font-weight: 600;
}

.tree-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 15px;
  height: 15px;
  flex: 0 0 15px;
  color: var(--wb-muted);
}

.tree-item.active .tree-icon {
  color: var(--wb-accent);
}

.tree-icon.kind-contract,
.tree-icon.kind-examples,
.tree-icon.kind-layers {
  color: var(--wb-contract);
}

.tree-icon.kind-theory {
  color: var(--wb-theory);
}

.tree-title {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tree-badge {
  font-size: 12px;
  font-family: var(--wb-mono);
  color: var(--wb-muted);
  flex: 0 0 auto;
}

#route-notice {
  position: fixed;
  top: 62px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 38;
  display: none;
  align-items: center;
  gap: 10px;
  padding: 7px 12px;
  border-radius: 9px;
  background: var(--wb-surface);
  border: 1px solid var(--wb-line-strong);
  box-shadow: var(--wb-shadow-float);
  font-size: 12.5px;
  color: var(--wb-ink);
  max-width: calc(100vw - 32px);
}

#route-notice.visible {
  display: inline-flex;
}

#spatial-canvas {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background-color: var(--wb-canvas);
  background-image: radial-gradient(var(--wb-dot-grid) 1px, transparent 1px);
  background-size: 20px 20px;
  cursor: grab;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  overscroll-behavior: none;
}

#spatial-canvas,
#spatial-canvas * {
  touch-action: none;
}

#spatial-canvas.panning {
  cursor: grabbing;
}

#stage {
  position: absolute;
  left: 0;
  top: 0;
  transform-origin: 0 0;
  will-change: transform;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
  overscroll-behavior: none;
}

#layer-tiers,
#layer-frames,
#layer-edges,
#layer-nodes,
#layer-labels {
  position: absolute;
  inset: 0;
}

#layer-tiers {
  z-index: 1;
  pointer-events: none;
}

#layer-frames {
  z-index: 2;
  pointer-events: none;
}

#layer-edges {
  z-index: 3;
  pointer-events: none;
}

#layer-nodes {
  z-index: 4;
  pointer-events: none;
}

#layer-labels {
  z-index: 5;
  pointer-events: none;
}

.wb-tier {
  position: absolute;
  border-radius: 14px;
  background: var(--wb-tier-bg);
  border: 1px dashed var(--wb-tier-border);
}

.wb-tier-label {
  position: absolute;
  top: 10px;
  left: 14px;
  font-size: 12px;
  font-weight: 600;
  color: var(--wb-muted);
}

.wb-frame {
  position: absolute;
  border-radius: 14px;
  background: var(--wb-frame);
  border: 1.5px solid var(--wb-frame-border);
  pointer-events: none;
  transition: opacity 0.16s var(--wb-ease), border-color 0.16s var(--wb-ease);
}

.wb-frame:where([data-external]:not(.is-untrusted):not([data-patch="removed"]):not([data-patch="added"])) {
  background: var(--wb-external);
}

.wb-frame:where([data-tint="0"]:not(.is-untrusted):not([data-patch="removed"]):not([data-patch="added"])) {
  background: rgba(244, 240, 251, 0.72);
  border: 1.5px dashed #6f4fb0;
}

.wb-frame:where([data-tint="1"]:not(.is-untrusted):not([data-patch="removed"]):not([data-patch="added"])) {
  background: rgba(238, 247, 241, 0.72);
  border: 1.5px dashed #2f7d4f;
}

.wb-frame:where([data-tint="2"]:not(.is-untrusted):not([data-patch="removed"]):not([data-patch="added"])) {
  background: rgba(253, 248, 232, 0.72);
  border: 1.5px dashed #a07a12;
}

.wb-frame:where([data-tint="3"]:not(.is-untrusted):not([data-patch="removed"]):not([data-patch="added"])) {
  background: rgba(239, 246, 255, 0.72);
  border: 1.5px dashed #1d5bbf;
}

.wb-frame.is-untrusted {
  background: var(--wb-untrusted-bg);
  border: 1.5px dashed var(--wb-untrusted-border);
}

.wb-frame.is-selected {
  border-color: var(--wb-accent);
}

.wb-frame-head {
  position: absolute;
  top: 8px;
  left: 10px;
  max-width: calc((100% - 20px) / var(--inv-zoom, 1));
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  pointer-events: auto;
  transform-origin: 0 0;
  transform: scale(var(--inv-zoom, 1));
}

.wb-frame-up {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border: 1px solid var(--wb-line-card);
  border-radius: 6px;
  background: var(--wb-surface);
  color: var(--wb-secondary);
  font: 500 12px/1 var(--wb-font);
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out), color 0.14s var(--ease-out), border-color 0.14s var(--ease-out);
}

.wb-frame-title-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 24px;
  padding: 0 6px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--wb-ink);
  font: 600 13px/1 var(--wb-font);
  cursor: pointer;
}

.wb-frame-meta {
  font-size: 12px;
  color: var(--wb-muted);
}

.wb-untrusted-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 8px;
  border-radius: 99px;
  background: var(--wb-untrusted-pill-bg);
  color: var(--wb-danger-ink);
  font-size: 12px;
  font-weight: 600;
}

.wb-frame-tag {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 8px;
  border-radius: 99px;
  background: var(--wb-subtle);
  border: 1px solid var(--wb-line-card);
  color: var(--wb-secondary);
  font-size: 12px;
  font-weight: 600;
}

.wb-frame-desc {
  flex: 1 0 100%;
  max-width: 400px;
  font-size: 12px;
  line-height: 17px;
  color: var(--wb-muted);
}

.wb-group {
  position: absolute;
  border-radius: 12px;
  background: var(--wb-group-bg);
  border: 1px dashed var(--wb-group-border);
  pointer-events: none;
}

.wb-group-label {
  position: absolute;
  top: 7px;
  left: 11px;
  font-size: 12px;
  font-weight: 600;
  color: var(--wb-secondary);
  background: var(--wb-group-label-bg);
  border: 1px solid var(--wb-line);
  padding: 2px 8px;
  border-radius: 5px;
  transform-origin: 0 0;
  transform: scale(var(--inv-zoom, 1));
}

.wb-edges {
  display: block;
  overflow: visible;
  pointer-events: none;
}

.wb-edge-hit {
  fill: none;
  stroke: transparent;
  stroke-width: 14;
  pointer-events: stroke;
  cursor: pointer;
}

.wb-edge-vis {
  fill: none;
  stroke: var(--wb-edge-default);
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
  pointer-events: none;
  transition: stroke 0.16s var(--wb-ease), stroke-width 0.16s var(--wb-ease), opacity 0.16s var(--wb-ease);
}

.wb-edge.is-dashed .wb-edge-vis {
  stroke-dasharray: 5 4;
}

.wb-node[data-patch="removed"],
.wb-frame[data-patch="removed"] {
  border: 2px solid var(--wb-before);
  background: var(--wb-before-soft);
}

.wb-node[data-patch="added"],
.wb-frame[data-patch="added"] {
  border: 2px solid var(--wb-after);
  background: var(--wb-after-soft);
}

.wb-node[data-patch="before"],
.wb-node[data-patch="after"],
.wb-frame[data-patch="before"],
.wb-frame[data-patch="after"],
.wb-group[data-patch="before"],
.wb-group[data-patch="after"] {
  border-style: dashed;
}

.wb-node[data-patch="removed"],
.wb-node[data-patch="before"] {
  pointer-events: none;
}

.wb-patch-tag {
  position: absolute;
  top: -11px;
  right: 10px;
  z-index: 2;
  padding: 1px 8px;
  border-radius: 99px;
  font: 600 11px/18px var(--wb-font);
  color: var(--wb-badge-ink);
  pointer-events: none;
}

.wb-frame-head .wb-patch-tag {
  position: static;
}

.wb-patch-tag.is-removed {
  background: var(--wb-before);
}

.wb-patch-tag.is-added {
  background: var(--wb-after);
}

.wb-edge[data-patch="removed"] .wb-edge-vis {
  stroke: var(--wb-before);
  stroke-width: 2.2;
}

.wb-edge[data-patch="added"] .wb-edge-vis {
  stroke: var(--wb-after);
  stroke-width: 2.2;
}

.wb-edge-pill[data-patch="removed"] {
  border-color: var(--wb-before-border);
  color: var(--wb-before);
}

.wb-edge-pill[data-patch="added"] {
  border-color: var(--wb-after-border);
  color: var(--wb-after);
}

#stage[data-patch-mode="before"] [data-patch="added"],
#stage[data-patch-mode="before"] [data-patch="after"],
#stage[data-patch-mode="after"] [data-patch="removed"],
#stage[data-patch-mode="after"] [data-patch="before"] {
  display: none;
}

#stage.dense-quiet .wb-edge:not(.is-out):not(.is-in):not(.is-selected):not(.is-hover):not(.is-flow-active):not(.is-flow-crash):not(.is-flow-step) .wb-edge-vis {
  opacity: 0.32;
}

.wb-edge.is-out .wb-edge-vis {
  stroke: var(--wb-accent);
  stroke-width: 2.2;
  opacity: 1;
}

.wb-edge.is-in .wb-edge-vis {
  stroke: var(--wb-incoming);
  stroke-width: 2;
  opacity: 1;
}

.wb-edge.is-selected .wb-edge-vis,
.wb-edge.is-hover .wb-edge-vis {
  stroke: var(--wb-accent);
  stroke-width: 2.4;
  opacity: 1;
}

.wb-edge.is-flow-active .wb-edge-vis {
  stroke: var(--wb-accent);
  stroke-width: 2.6;
  opacity: 1;
}

.wb-edge.is-flow-crash .wb-edge-vis {
  stroke: var(--wb-danger);
  stroke-width: 2.6;
  opacity: 1;
}

.wb-edge.is-flow-step .wb-edge-vis {
  stroke: var(--wb-secondary);
  stroke-width: 1.85;
  opacity: 0.88;
}

.wb-edge.is-flow-caller .wb-edge-vis {
  stroke: var(--wb-contract);
  stroke-width: 1.9;
  stroke-dasharray: 4 3;
  opacity: 0.72;
}

.wb-edge.is-ghost .wb-edge-vis {
  opacity: 0.16;
}

.wb-edge.is-flow-ghost .wb-edge-vis {
  opacity: 0.18;
}

.wb-edge.is-lens-dim .wb-edge-vis {
  opacity: 0.16;
}

.wb-node {
  position: absolute;
  pointer-events: auto;
  border-radius: 10px;
  background: var(--wb-surface);
  border: 1.5px solid var(--wb-line-card);
  box-shadow: var(--wb-shadow-card);
  padding: 10px 12px 9px;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  gap: 4px;
  cursor: pointer;
  color: var(--wb-ink);
  transition: opacity 0.16s var(--wb-ease), border-color 0.16s var(--wb-ease), box-shadow 0.16s var(--wb-ease), background-color 0.16s var(--wb-ease);
}

.wb-node[data-external] {
  background: var(--wb-external);
}

.wb-node[data-kind="person"] {
  padding-top: 19px;
}

.wb-actor-cap {
  position: absolute;
  top: -19px;
  left: 50%;
  transform: translateX(-50%);
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: var(--wb-surface);
  border: 1.5px solid var(--wb-line-card);
  box-shadow: var(--wb-actor-shadow);
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--wb-secondary);
  pointer-events: none;
  transition: border-color 0.16s var(--wb-ease), background-color 0.16s var(--wb-ease);
}

.wb-node[data-kind="person"].is-selected .wb-actor-cap {
  border-color: var(--wb-accent);
  color: var(--wb-accent);
}

.wb-node[data-kind="person"].is-flow-active .wb-actor-cap {
  border-color: var(--wb-accent);
  background: var(--wb-accent-soft);
  color: var(--wb-accent);
}

.wb-node[data-kind="person"].is-flow-target .wb-actor-cap {
  border-color: var(--wb-contract);
  background: var(--wb-contract-soft);
  color: var(--wb-contract);
}

.wb-node[data-kind="person"].is-flow-crash .wb-actor-cap {
  border-color: var(--wb-danger);
  background: var(--wb-danger-soft);
  color: var(--wb-danger);
}

.wb-node[data-kind="store"] {
  --cyl-fill: var(--wb-store-body);
  --cyl-cap: var(--wb-store-top);
  --cyl-stroke: var(--wb-store-stroke);
  --cyl-sw: 1.5;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  padding: 26px 16px 15px;
}

.wb-node[data-kind="store"][data-external] {
  --cyl-fill: var(--wb-external);
  background: transparent;
}

.wb-node[data-kind="store"].is-selected {
  --cyl-stroke: var(--wb-accent);
  --cyl-sw: 2.2;
  --cyl-cap: var(--wb-store-selected-cap);
  border: 0;
  background: transparent;
  box-shadow: none;
}

.wb-node[data-kind="store"].is-selected .wb-cylinder-bg {
  filter: var(--wb-cyl-accent-glow);
}

.wb-node[data-kind="store"].lens-verified {
  --cyl-fill: var(--wb-store-ok-fill);
  --cyl-cap: var(--wb-store-ok-cap);
  --cyl-stroke: var(--wb-ok);
}

.wb-node[data-kind="store"].lens-violation {
  --cyl-fill: var(--wb-store-danger-fill);
  --cyl-cap: var(--wb-store-danger-cap);
  --cyl-stroke: var(--wb-danger);
}

.wb-node[data-kind="store"].lens-warning {
  --cyl-fill: var(--wb-store-warn-fill);
  --cyl-cap: var(--wb-store-warn-cap);
  --cyl-stroke: var(--wb-warn);
}

.wb-node[data-kind="store"].lens-pending {
  --cyl-fill: var(--wb-store-pending-fill);
  --cyl-cap: var(--wb-store-pending-cap);
  --cyl-stroke: var(--wb-pending);
}

.wb-node[data-kind="store"].lens-tag-hit {
  --cyl-stroke: var(--lens-color, var(--wb-accent));
  --cyl-fill: var(--lens-bg, var(--wb-store-accent-fill));
  --cyl-sw: 2;
}

.wb-node[data-kind="store"].is-flow-active {
  --cyl-fill: var(--wb-store-accent-fill);
  --cyl-cap: var(--wb-store-accent-cap);
  --cyl-stroke: var(--wb-accent);
  --cyl-sw: 2.2;
  border: 0;
  background: transparent;
  box-shadow: none;
}

.wb-node[data-kind="store"].is-flow-active .wb-cylinder-bg {
  filter: var(--wb-cyl-accent-glow);
}

.wb-node[data-kind="store"].is-flow-target {
  --cyl-fill: var(--wb-store-contract-fill);
  --cyl-cap: var(--wb-store-contract-cap);
  --cyl-stroke: var(--wb-contract);
  --cyl-sw: 2.2;
  border: 0;
  background: transparent;
  box-shadow: none;
}

.wb-node[data-kind="store"].is-flow-target .wb-cylinder-bg {
  filter: var(--wb-cyl-contract-glow);
}

.wb-node[data-kind="store"].is-flow-crash {
  --cyl-fill: var(--wb-store-danger-fill);
  --cyl-cap: var(--wb-store-danger-cap);
  --cyl-stroke: var(--wb-danger);
  --cyl-sw: 2.2;
  border: 0;
  background: transparent;
  box-shadow: none;
}

.wb-node[data-kind="store"].is-flow-crash .wb-cylinder-bg {
  filter: var(--wb-cyl-danger-glow);
}

.wb-node-step-badge {
  position: absolute;
  top: -10px;
  right: 10px;
  z-index: 8;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 22px;
  padding: 0 7px;
  border-radius: 99px;
  background: var(--wb-contract);
  color: var(--wb-badge-ink);
  font: 600 12px/1 var(--wb-mono);
  box-shadow: var(--wb-step-badge-shadow);
  pointer-events: none;
}

.wb-node.is-flow-crash .wb-node-step-badge {
  background: var(--wb-danger);
  box-shadow: var(--wb-step-badge-danger-shadow);
}

.wb-cylinder-bg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 0;
  filter: var(--wb-cyl-shadow);
}

.wb-node-inner {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
  gap: 5px;
  height: 100%;
  min-height: 0;
}

.wb-node-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-height: 20px;
}

.wb-node-drill {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 20px;
  padding: 0 7px;
  border: 0;
  border-radius: 5px;
  background: var(--wb-accent-soft);
  color: var(--wb-accent-ink);
  font: 600 12px/1 var(--wb-font);
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out);
}

.wb-node-drill-cue {
  display: none;
  align-items: center;
  gap: 3px;
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  background: var(--wb-accent-soft);
  color: var(--wb-accent-ink);
  font: 600 13px/1 var(--wb-font);
  pointer-events: none;
}

.wb-node-status {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-left: auto;
  height: 20px;
  padding: 0 6px;
  border-radius: 5px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
}

.wb-node-status.is-verified {
  background: var(--wb-ok-soft);
  color: var(--wb-ok-ink);
}

.wb-node-status.is-contract {
  background: var(--wb-contract-soft);
  color: var(--wb-contract-ink);
}

.wb-node-status.is-theory {
  background: var(--wb-theory-soft);
  color: var(--wb-theory-ink);
}

.wb-node-status.is-violation {
  background: var(--wb-danger-soft);
  color: var(--wb-danger);
}

.wb-node-status.is-warning {
  background: var(--wb-warn-soft);
  color: var(--wb-warn-ink);
}

.wb-node-status.is-pending {
  background: var(--wb-pending-soft);
  color: var(--wb-pending);
}

.wb-node-head {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}

.wb-node-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  flex: 0 0 20px;
  color: var(--wb-secondary);
}

.wb-node-icon svg {
  width: 18px;
  height: 18px;
  display: block;
}

.wb-node-title {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--wb-ink);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wb-node-desc {
  font-size: 12px;
  line-height: 1.36;
  color: var(--wb-secondary);
  overflow: hidden;
  overflow-wrap: anywhere;
}

.wb-node-kind {
  margin-top: auto;
  font-size: 12px;
  line-height: 1.25;
  color: var(--wb-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wb-node.is-selected {
  z-index: 6;
}

.wb-node.is-selected:not([data-kind="store"]) {
  border-color: var(--wb-accent);
  box-shadow: var(--wb-node-selected-shadow);
}

.wb-node.is-anchor-flash {
  box-shadow: var(--wb-node-flash-shadow);
}

.wb-node.is-ghost {
  opacity: 0.16;
}

.wb-node.is-flow-ghost {
  opacity: 0.18;
}

.wb-node.is-lens-dim {
  opacity: 0.20;
}

.wb-node.is-flow-active {
  z-index: 7;
}

.wb-node.is-flow-active:not([data-kind="store"]) {
  border-color: var(--wb-accent);
  background: var(--wb-accent-soft);
  box-shadow: var(--wb-flow-active-shadow);
}

.wb-node.is-flow-target {
  z-index: 6;
}

.wb-node.is-flow-target:not([data-kind="store"]) {
  border-color: var(--wb-contract);
  background: var(--wb-contract-soft);
  box-shadow: var(--wb-flow-target-shadow);
}

.wb-node.is-flow-crash {
  z-index: 7;
}

.wb-node.is-flow-crash:not([data-kind="store"]) {
  border-color: var(--wb-danger);
  background: var(--wb-danger-soft);
  box-shadow: var(--wb-flow-crash-shadow);
}

.wb-node.lens-verified:not([data-kind="store"]) {
  border-color: var(--wb-ok);
  background: var(--wb-ok-soft);
  box-shadow: 0 0 0 0.5px var(--wb-ok);
}

.wb-node.lens-violation:not([data-kind="store"]) {
  border-color: var(--wb-danger);
  background: var(--wb-danger-soft);
  box-shadow: 0 0 0 0.5px var(--wb-danger);
}

.wb-node.lens-warning:not([data-kind="store"]) {
  border-color: var(--wb-warn);
  background: var(--wb-warn-soft);
  box-shadow: 0 0 0 0.5px var(--wb-warn);
}

.wb-node.lens-pending:not([data-kind="store"]) {
  border-color: var(--wb-pending);
  background: var(--wb-pending-soft);
  box-shadow: 0 0 0 0.5px var(--wb-pending);
}

.wb-node.lens-tag-hit:not([data-kind="store"]) {
  border-color: var(--lens-color, var(--wb-accent));
  background: var(--lens-bg, var(--wb-accent-soft));
  box-shadow: 0 0 0 0.5px var(--lens-color, var(--wb-accent));
}

.wb-edge-pill {
  position: absolute;
  transform: translate(-50%, -50%);
  pointer-events: auto;
  cursor: pointer;
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0 5px;
  box-sizing: border-box;
  width: max-content;
  max-width: 220px;
  padding: 3px 7px;
  border-radius: 12px;
  background: var(--wb-edge-pill-bg);
  border: 1px solid var(--wb-line-card);
  box-shadow: var(--wb-pill-shadow);
  font: 500 12px/1.3 var(--wb-font);
  color: var(--wb-secondary);
  transition: opacity 0.16s var(--wb-ease), border-color 0.16s var(--wb-ease), background-color 0.16s var(--wb-ease);
}

.wb-edge-pill-text {
  overflow-wrap: anywhere;
  text-align: center;
}

.wb-edge-pill-num {
  display: none;
  font-family: var(--wb-mono);
  font-weight: 600;
  color: var(--wb-ink);
}

.wb-edge-lower {
  font-size: 12px;
  font-style: italic;
  color: var(--wb-muted);
  flex: 0 0 auto;
}

.wb-edge-pill.is-empty:not(.is-selected):not(.is-hover):not(.is-flow-active):not(.is-flow-crash):not(.is-flow-num) {
  opacity: 0;
  pointer-events: none;
}

.wb-edge-pill.is-out,
.wb-edge-pill.is-selected,
.wb-edge-pill.is-hover {
  background: linear-gradient(var(--wb-accent-soft), var(--wb-accent-soft)), var(--wb-surface);
  border-color: var(--wb-accent);
  color: var(--wb-accent-ink);
  z-index: 7;
}

.wb-edge-pill.is-in {
  background: var(--wb-surface);
  border-color: var(--wb-incoming);
  color: var(--wb-ink);
  z-index: 6;
}

.wb-edge-pill.is-flow-active {
  background: linear-gradient(var(--wb-accent-soft), var(--wb-accent-soft)), var(--wb-surface);
  border: 1.5px solid var(--wb-accent);
  color: var(--wb-accent-ink);
  z-index: 9;
}

.wb-edge-pill.is-flow-crash {
  background: linear-gradient(var(--wb-danger-soft), var(--wb-danger-soft)), var(--wb-surface);
  border: 1.5px solid var(--wb-danger);
  color: var(--wb-danger);
  z-index: 9;
}

.wb-edge-pill.is-flow-num {
  padding: 2px 8px;
  background: var(--wb-surface);
  border: 1.5px solid var(--wb-line-strong);
  z-index: 6;
}

.wb-edge-pill.is-flow-num .wb-edge-pill-num {
  display: inline;
}

.wb-edge-pill.is-flow-num .wb-edge-pill-text,
.wb-edge-pill.is-flow-num .wb-edge-lower,
.wb-edge-pill.is-flow-active .wb-edge-lower,
.wb-edge-pill.is-flow-crash .wb-edge-lower {
  display: none;
}

.wb-edge-pill.is-ghost:not(.is-quiet) {
  opacity: 0.16;
}

.wb-edge-pill.is-flow-ghost:not(.is-quiet) {
  opacity: 0.18;
}

.wb-edge-pill.is-lens-dim:not(.is-quiet) {
  opacity: 0.16;
}

.wb-edge-pill.is-quiet {
  opacity: 0;
  pointer-events: none;
}

.wb-edge-pill.is-anchor-flash {
  box-shadow: var(--wb-node-flash-shadow);
}

#inspector {
  position: fixed;
  top: 56px;
  right: 12px;
  bottom: 16px;
  width: 368px;
  max-width: calc(100vw - 24px);
  z-index: 32;
  display: none;
  flex-direction: column;
  border-radius: 12px;
  background: var(--wb-surface);
  border: 1px solid var(--wb-line-strong);
  box-shadow: var(--wb-shadow-float);
  overflow: hidden;
}

#inspector.open {
  display: flex;
}

#sheet-scroll {
  position: absolute;
  top: 56px;
  left: 0;
  right: 0;
  bottom: 0;
  overflow: auto;
  background: var(--wb-canvas);
  padding-top: 0;
}

#sheet-host {
  max-width: 1080px;
  margin: 0 auto;
  padding-bottom: 148px;
}

#sheet-host .node-flash {
  outline: 2px solid var(--wb-contract);
  outline-offset: 3px;
  border-radius: 10px;
}

details.formula > summary > svg {
  transition: transform 150ms var(--wb-ease);
  flex: 0 0 auto;
}

details.formula[open] > summary > svg {
  transform: rotate(90deg);
}

#empty {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--wb-muted);
  font-size: 14px;
}

#drill-tip {
  position: fixed;
  z-index: 50;
  pointer-events: none;
  display: none;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 7px;
  background: var(--wb-tip-bg);
  color: var(--wb-tip-ink);
  font-size: 12px;
  font-weight: 500;
  box-shadow: var(--wb-shadow-float);
  white-space: nowrap;
}

#help-popover {
  position: fixed;
  top: 56px;
  right: 12px;
  z-index: 48;
  width: 300px;
  max-width: calc(100vw - 24px);
  display: none;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border-radius: 12px;
  background: var(--wb-surface);
  border: 1px solid var(--wb-line-strong);
  box-shadow: var(--wb-shadow-float);
  font-size: 12.5px;
  color: var(--wb-secondary);
}

#help-popover.open {
  display: flex;
}

.help-title {
  margin: 0 0 4px;
  font-size: 13.5px;
  font-weight: 600;
  color: var(--wb-ink);
}

.help-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.help-kbd {
  font-family: var(--wb-mono);
  font-size: 12px;
  padding: 2px 7px;
  border-radius: 5px;
  background: var(--wb-subtle);
  color: var(--wb-ink);
}

#drawer-backdrop {
  display: none;
  position: fixed;
  inset: 0;
  background: var(--wb-backdrop);
  z-index: 44;
}

#drawer-backdrop.open {
  display: block;
}

#diag-drawer {
  position: fixed;
  top: 56px;
  right: 12px;
  bottom: 16px;
  width: min(372px, calc(100vw - 24px));
  z-index: 46;
  display: none;
  flex-direction: column;
  border-radius: 12px;
  background: var(--wb-surface);
  border: 1px solid var(--wb-line-strong);
  box-shadow: var(--wb-shadow-float);
  overflow: hidden;
}

#diag-drawer.open {
  display: flex;
}

.diag-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--wb-line);
}

.diag-head h2 {
  margin: 0;
  font-size: 14.5px;
  font-weight: 600;
  color: var(--wb-ink);
}

#diag-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3px;
  margin: 10px 16px 0;
  padding: 3px;
  border-radius: 8px;
  background: var(--wb-subtle);
}

.diag-tab {
  height: 28px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--wb-secondary);
  font: 500 12.5px/1 var(--wb-font);
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out), color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.diag-tab:active {
  transform: scale(0.97);
}

.diag-tab.active {
  background: var(--wb-surface);
  color: var(--wb-ink);
  font-weight: 600;
  box-shadow: var(--wb-tab-shadow);
}

#diag-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--wb-line);
}

#diag-fail-note {
  margin: 12px 16px 0;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--wb-danger-soft);
  color: var(--wb-danger);
  font-size: 12.5px;
  line-height: 1.5;
}

#diag-list {
  flex: 1 1 auto;
  overflow: auto;
  padding: 12px 16px 32px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.diag-item {
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--wb-inset);
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12.5px;
}

.diag-item.sev-error {
  background: var(--wb-danger-soft);
}

.diag-item.sev-warning {
  background: var(--wb-warn-soft);
}

.diag-filter-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  width: 100%;
  margin-top: 2px;
}

.diag-filter-pill {
  border: 1px solid var(--wb-line-card);
  background: var(--wb-inset);
  color: var(--wb-secondary);
  font: 500 12px/1 var(--wb-font);
  height: 24px;
  padding: 0 9px;
  border-radius: 99px;
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out), color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.diag-filter-pill:active {
  transform: scale(0.97);
}

.diag-filter-pill.active {
  background: var(--wb-accent-soft);
  border-color: var(--wb-accent-border);
  color: var(--wb-accent-ink);
  font-weight: 600;
}

.diag-item-top {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: start;
  gap: 8px;
}

.diag-rule {
  font-family: var(--wb-mono);
  font-size: 12px;
  font-weight: 600;
  color: var(--wb-ink);
  word-break: break-word;
}

.diag-sev-error {
  color: var(--wb-danger);
  font-weight: 600;
  white-space: nowrap;
}

.diag-sev-warning {
  color: var(--wb-warn-ink);
  font-weight: 600;
  white-space: nowrap;
}

.diag-sev-info {
  color: var(--wb-accent-ink);
  font-weight: 600;
  white-space: nowrap;
}

.diag-sev-muted {
  color: var(--wb-muted);
  font-weight: 500;
  white-space: nowrap;
}

.diag-sev-ok {
  color: var(--wb-ok-ink);
  font-weight: 600;
  white-space: nowrap;
}

.diag-msg {
  color: var(--wb-ink);
  line-height: 1.5;
  overflow-wrap: break-word;
}

.diag-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 12px;
  color: var(--wb-muted);
}

.diag-jump {
  border: 0;
  background: var(--wb-surface);
  color: var(--wb-accent-ink);
  font: 500 12px/1.3 var(--wb-font);
  padding: 4px 8px;
  border-radius: 5px;
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.diag-jump:active {
  transform: scale(0.97);
}

.banner-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 6px;
  background: var(--wb-subtle);
  color: var(--wb-ink);
  font: 500 12px/1.3 var(--wb-font);
  padding: 4px 8px;
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.banner-btn:active {
  transform: scale(0.97);
}

#mobile-card-list {
  position: absolute;
  inset: 0;
  overflow-y: auto;
  overflow-x: hidden;
  background: var(--wb-canvas);
  padding: calc(var(--wb-safe-top) + 66px) calc(var(--wb-safe-right) + 12px) calc(var(--wb-bottom-obstruction) + 74px) calc(var(--wb-safe-left) + 12px);
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.m-card-filter-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  overflow-x: auto;
  padding: 2px 0 4px;
  scrollbar-width: none;
  flex: 0 0 auto;
}

.m-card-filter-bar::-webkit-scrollbar {
  display: none;
}

.m-card-filter-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 40px;
  padding: 0 14px;
  border: 1px solid var(--wb-line-card);
  border-radius: 99px;
  background: var(--wb-surface);
  color: var(--wb-secondary);
  font: 600 13px/1 var(--wb-font);
  white-space: nowrap;
  flex: 0 0 auto;
  cursor: pointer;
  transition: background-color 0.14s var(--ease-out), color 0.14s var(--ease-out), border-color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.m-card-filter-pill:active {
  transform: scale(0.97);
}

.m-card-filter-pill.active {
  background: var(--wb-accent-soft);
  border-color: var(--wb-accent-border);
  color: var(--wb-accent-ink);
}

.m-card-group {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.m-card-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 2px;
  font-size: 13px;
  font-weight: 600;
  color: var(--wb-muted);
}

.m-node-card {
  width: 100%;
  border-radius: 14px;
  padding: 14px 16px;
  background: var(--wb-surface);
  border: 1px solid var(--wb-line-card);
  box-shadow: var(--wb-shadow-card);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.m-node-card.is-external {
  background: var(--wb-external);
}

.m-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px;
  min-height: 28px;
}

.m-card-title-row {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  min-width: 0;
  flex: 1 1 auto;
}

.m-card-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex: 0 0 24px;
  margin-top: 1px;
  color: var(--wb-secondary);
}

.m-card-icon svg {
  width: 20px;
  height: 20px;
  display: block;
}

.m-card-title {
  margin: 0;
  font-size: 16px;
  font-weight: 600;
  line-height: 1.3;
  color: var(--wb-ink);
  overflow-wrap: anywhere;
}

.m-card-badges {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  flex: 0 0 auto;
}

.m-card-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  font: 600 12.5px/1 var(--wb-font);
  background: var(--wb-subtle);
  color: var(--wb-secondary);
  white-space: nowrap;
}

.m-card-badge.is-verified {
  background: var(--wb-ok-soft);
  color: var(--wb-ok-ink);
}

.m-card-badge.is-contract {
  background: var(--wb-contract-soft);
  color: var(--wb-contract-ink);
}

.m-card-badge.is-theory {
  background: var(--wb-theory-soft);
  color: var(--wb-theory-ink);
}

.m-card-badge.is-violation {
  background: var(--wb-danger-soft);
  color: var(--wb-danger);
}

.m-card-badge.is-warning {
  background: var(--wb-warn-soft);
  color: var(--wb-warn-ink);
}

.m-card-sub {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
  color: var(--wb-muted);
}

.m-card-desc {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.55;
  color: var(--wb-secondary);
  overflow-wrap: anywhere;
}

.m-card-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 2px;
}

.m-card-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 44px;
  padding: 0 14px;
  border: 1px solid var(--wb-line-card);
  border-radius: 10px;
  background: var(--wb-inset);
  color: var(--wb-ink);
  font: 600 14px/1 var(--wb-font);
  cursor: pointer;
  flex: 1 1 auto;
  transition: background-color 0.14s var(--ease-out), border-color 0.14s var(--ease-out), transform 0.12s var(--ease-out);
}

.m-card-btn:active {
  transform: scale(0.97);
}

.m-card-btn.primary {
  background: var(--wb-accent-soft);
  border-color: var(--wb-accent-border);
  color: var(--wb-accent-ink);
}

.m-card-btn.contract {
  background: var(--wb-contract-soft);
  border-color: var(--wb-contract-border);
  color: var(--wb-contract-ink);
}

.m-card-empty {
  padding: 36px 16px;
  text-align: center;
  color: var(--wb-muted);
  font-size: 14px;
}

html.in-artideck #inspector,
html.in-artideck #diag-drawer,
html.in-artideck #sidebar {
  bottom: var(--wb-bottom-obstruction);
}

@media (hover: hover) and (pointer: fine) {
  .hud-icon-btn:hover:not(:disabled) {
    background: var(--wb-subtle);
    color: var(--wb-ink);
  }
  .hud-btn:hover:not(:disabled) {
    background: var(--wb-subtle);
    color: var(--wb-ink);
  }
  .hud-btn.pill-surface:hover:not(:disabled) {
    background: var(--wb-subtle);
  }
  .crumb-title-btn:hover {
    background: var(--wb-subtle);
  }
  .crumb-origin:hover {
    background: var(--wb-accent-hover);
  }
  .crumb:hover {
    background: var(--wb-subtle);
    color: var(--wb-ink);
  }
  .flow-menu-item:hover {
    background: var(--wb-inset);
  }
  .filter-chip:hover:not(:disabled) {
    background: var(--wb-subtle);
    color: var(--wb-ink);
  }
  .flow-ctrl-btn:hover:not(:disabled) {
    background: var(--wb-hover-strong);
  }
  .flow-ctrl-btn.primary:hover:not(:disabled) {
    background: var(--wb-accent-primary-hover);
  }
  #status:hover {
    background: var(--wb-subtle);
    color: var(--wb-ink);
  }
  .rescue-btn:hover {
    background: var(--wb-accent-hover-strong);
  }
  .sidebar-tab:hover {
    color: var(--wb-ink);
  }
  .clear-search-btn:hover {
    background: var(--wb-accent-soft);
  }
  .tree-fold:hover {
    background: var(--wb-subtle);
    color: var(--wb-ink);
  }
  .tree-item:hover {
    background: var(--wb-inset);
    color: var(--wb-ink);
  }
  .wb-frame-up:hover {
    background: var(--wb-accent-soft);
    border-color: var(--wb-accent-border);
    color: var(--wb-accent-ink);
  }
  .wb-frame-title-btn:hover {
    background: var(--wb-frame-hover);
  }
  .wb-node:hover {
    border-color: var(--wb-node-hover-border);
    box-shadow: var(--wb-node-hover-shadow);
  }
  .wb-node[data-kind="person"]:hover .wb-actor-cap {
    border-color: var(--wb-accent);
    color: var(--wb-accent);
  }
  .wb-node[data-kind="store"]:hover {
    --cyl-stroke: var(--wb-accent);
    box-shadow: none;
  }
  .wb-node-drill:hover {
    background: var(--wb-accent-hover-strong);
  }
  .wb-edge-pill:hover {
    border-color: var(--wb-accent);
    color: var(--wb-accent-ink);
    z-index: 8;
  }
  .diag-filter-pill:hover {
    background: var(--wb-subtle);
    color: var(--wb-ink);
  }
  .diag-jump:hover {
    background: var(--wb-accent-soft);
  }
  .banner-btn:hover {
    background: var(--wb-hover-strong);
  }
  .mobile-mode-btn:hover {
    background: var(--wb-subtle);
    color: var(--wb-ink);
  }
  .m-card-btn:hover {
    background: var(--wb-subtle);
  }
}

@media (pointer: coarse) {
  input,
  textarea,
  select,
  #search,
  .flow-select {
    font-size: 16px;
  }
  #helpBtn,
  .hud-help-sep,
  .kbd-hint,
  .search-kbd {
    display: none !important;
  }
}

@media (max-width: 768px), (pointer: coarse) {
  .wb-node-drill,
  .wb-frame-up {
    display: none !important;
  }
  .wb-node-drill-cue {
    display: inline-flex;
    height: 22px;
    padding: 0 7px;
    border-radius: 6px;
    font-size: 13px;
    font-weight: 700;
  }
  .wb-node {
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 6px;
    padding: 14px 16px;
  }
  .wb-node[data-kind="person"] {
    padding: 22px 16px 12px;
  }
  .wb-node[data-kind="store"] {
    padding: 26px 16px 16px;
  }
  .wb-node-inner {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 3px;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }
  .wb-node-top {
    flex: 0 0 auto;
    min-height: 22px;
    gap: 6px;
  }
  .wb-node-head {
    flex: 0 1 auto;
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    min-height: 0;
  }
  .wb-node-icon {
    width: 28px;
    height: 28px;
    flex: 0 0 28px;
  }
  .wb-node-icon svg {
    width: 26px;
    height: 26px;
  }
  .wb-node-title {
    font-size: 24px;
    font-weight: 700;
    line-height: 1.18;
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .wb-node-desc {
    flex: 0 0 auto;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    font-size: 14.5px;
    line-height: 1.3;
    color: var(--wb-secondary);
  }
  .wb-node-top ~ .wb-node-desc {
    -webkit-line-clamp: 1;
  }
  .wb-node-kind {
    flex: 0 0 auto;
    display: block;
    margin-top: 0;
    font-size: 14.5px;
    line-height: 1.3;
    color: var(--wb-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .wb-node-desc + .wb-node-kind {
    display: none;
  }
  .wb-node-status {
    height: 22px;
    padding: 0 7px;
    font-size: 13px;
    font-weight: 700;
    border-radius: 6px;
  }
  .wb-frame-title-btn {
    font-size: 15px;
    pointer-events: none;
  }
}

@media (min-width: 861px) {
  #app:not(.nav-closed) #hud-lens-row,
  #app:not(.nav-closed) #flow-player {
    left: 312px;
    max-width: calc(100vw - 324px);
  }
  #app.inspector-open #hud-lens-row {
    max-width: calc(100vw - 404px);
  }
  #app:not(.nav-closed).inspector-open #hud-lens-row {
    max-width: calc(100vw - 704px);
  }
  #app.inspector-open #rescue-toast {
    right: 392px;
  }
}

@media (max-width: 1200px) {
  html.in-artideck #hud-zoom-pill,
  html.in-artideck #rescue-toast {
    bottom: calc(var(--wb-bottom-obstruction) + 12px);
  }
}

@media (max-width: 1120px) {
  #explainStatusBtn .hud-btn-label {
    display: none;
  }
}

@media (max-width: 860px) {
  #sheet-top-scrim {
    height: calc(var(--wb-safe-top) + 56px);
  }
  #sheet-scroll {
    top: calc(var(--wb-safe-top) + 56px);
  }
  #sheet-host {
    padding-bottom: calc(var(--wb-bottom-obstruction) + 48px);
  }
  #hud-top-bar {
    top: calc(var(--wb-safe-top) + 10px);
    left: calc(var(--wb-safe-left) + 10px);
    right: calc(var(--wb-safe-right) + 10px);
    gap: 6px;
  }
  #hud-lens-row {
    top: calc(var(--wb-safe-top) + 54px);
    left: calc(var(--wb-safe-left) + 10px);
    max-width: calc(100vw - var(--wb-safe-left) - var(--wb-safe-right) - 20px);
  }
  #filter-strip {
    width: min(340px, calc(100vw - 20px));
  }
  #flow-player {
    left: calc(var(--wb-safe-left) + 10px);
    max-width: calc(100vw - var(--wb-safe-left) - var(--wb-safe-right) - 20px);
  }
  #cmdSearchBtn .kbd-hint,
  #navToggle .hud-btn-label,
  #statusText {
    display: none;
  }
  #hud-zoom-pill {
    left: calc(var(--wb-safe-left) + 10px);
    bottom: calc(var(--wb-bottom-obstruction) + 12px);
  }
  #rescue-toast {
    right: calc(var(--wb-safe-right) + 10px);
    bottom: calc(var(--wb-bottom-obstruction) + 12px);
  }
  #sidebar {
    top: calc(var(--wb-safe-top) + 54px);
    left: calc(var(--wb-safe-left) + 10px);
    bottom: calc(var(--wb-bottom-obstruction) + 10px);
    width: min(300px, calc(100vw - 20px));
    z-index: 46;
  }
  #sidebarClose {
    display: inline-flex;
  }
  #nav-backdrop {
    z-index: 45;
  }
  #diag-drawer {
    top: calc(var(--wb-safe-top) + 54px);
    right: calc(var(--wb-safe-right) + 10px);
    bottom: calc(var(--wb-bottom-obstruction) + 10px);
    width: min(372px, calc(100vw - 20px));
  }
  #app:not(.nav-closed) #nav-backdrop {
    display: block;
  }
  #inspector {
    top: auto;
    left: calc(var(--wb-safe-left) + 10px);
    right: calc(var(--wb-safe-right) + 10px);
    bottom: calc(var(--wb-bottom-obstruction) + 10px);
    width: auto;
    max-height: min(52dvh, 420px);
    max-width: none;
  }
  #app.inspector-open #rescue-toast {
    right: calc(var(--wb-safe-right) + 10px);
    bottom: calc(min(48dvh, 380px) + var(--wb-bottom-obstruction) + 14px);
  }
  .sheet {
    padding: 16px max(16px, var(--wb-safe-right)) calc(var(--wb-bottom-obstruction) + 32px) max(16px, var(--wb-safe-left));
  }
}

@media (max-width: 768px) {
  #sheet-top-scrim {
    height: calc(max(6px, var(--wb-safe-top)) + 54px);
  }
  #sheet-scroll {
    top: calc(max(6px, var(--wb-safe-top)) + 54px);
  }
  #hud-top-bar {
    top: max(6px, var(--wb-safe-top));
    left: max(8px, var(--wb-safe-left));
    right: max(8px, var(--wb-safe-right));
    gap: 6px;
  }
  #hud-nav-pill {
    flex: 1 1 auto;
    min-width: 0;
    padding: 2px 4px;
    gap: 2px;
    border-radius: 12px;
  }
  #hud-status-pill {
    flex: 0 0 auto;
    padding: 2px 4px;
    gap: 2px;
    border-radius: 12px;
  }
  #hud-nav-pill .hud-sep,
  #hud-status-pill .hud-sep,
  #homeBtn,
  #backBtn,
  #fwdBtn,
  #explainStatusBtn,
  #helpBtn,
  .hud-help-sep,
  .crumb,
  .crumb-sep,
  .crumb-origin,
  #navToggle svg:last-child {
    display: none;
  }
  .mobile-only-up {
    display: inline-flex;
  }
  #navToggle,
  #mobileUpBtn,
  #cmdSearchBtn,
  #status {
    width: 36px;
    height: 36px;
    padding: 0;
    border-radius: 8px;
    justify-content: center;
  }
  #status .dot {
    width: 9px;
    height: 9px;
  }
  #crumbs {
    flex: 1 1 auto;
    min-width: 0;
  }
  .crumb-title-btn {
    width: 100%;
    max-width: none;
    min-height: 36px;
    height: 36px;
    padding: 0 8px;
    font-size: 14px;
    justify-content: flex-start;
    flex: 1 1 auto;
    min-width: 0;
  }
  .crumb-title-text {
    flex: 1 1 auto;
    min-width: 0;
    text-align: left;
  }

  #hud-lens-row {
    top: auto;
    bottom: calc(var(--wb-bottom-obstruction) + 10px);
    left: calc(var(--wb-safe-left) + 8px);
    right: calc(var(--wb-safe-right) + 56px);
    max-width: none;
    gap: 6px;
    overflow-x: auto;
    scrollbar-width: none;
    padding: 1px 0;
  }
  #hud-lens-row::-webkit-scrollbar {
    display: none;
  }
  #app.mobile-cards-open #hud-lens-row {
    right: calc(var(--wb-safe-right) + 8px);
  }
  #app.flow-open #hud-lens-row {
    display: none;
  }
  #app.lens-sheet-open #hud-lens-row {
    z-index: 46;
    overflow: visible;
  }
  .mobile-mode-toggle {
    display: inline-flex;
    padding: 2px;
    border-radius: 10px;
  }
  .mobile-mode-btn {
    height: 30px;
    padding: 0 9px;
    border-radius: 7px;
  }
  #hud-lens-row .hud-btn.pill-surface {
    min-height: 36px;
    height: 36px;
    padding: 0 10px;
    border-radius: 10px;
    font-size: 13px;
  }
  #hud-lens-row .lens-dropdown-wrap > .hud-btn svg:last-child,
  #filterBtn .filter-btn-extra,
  #edgeLabelModeBtn {
    display: none;
  }
  .mobile-edge-label-group {
    display: flex;
  }

  #hud-zoom-pill,
  html.in-artideck #hud-zoom-pill {
    left: auto;
    right: calc(var(--wb-safe-right) + 8px);
    bottom: calc(var(--wb-bottom-obstruction) + 10px);
    flex-direction: column;
    padding: 2px;
    gap: 2px;
    border-radius: 10px;
  }
  #hud-zoom-pill .hud-sep,
  #hud-zoom-pill #zoomReset,
  #hud-zoom-pill #download,
  #hud-zoom-pill #fit span {
    display: none;
  }
  #hud-zoom-pill #zoomIn,
  #hud-zoom-pill #zoomOut,
  #hud-zoom-pill #fit {
    width: 36px;
    height: 36px;
    padding: 0;
    border-radius: 8px;
  }
  #hud-zoom-pill #zoomIn {
    order: 1;
  }
  #hud-zoom-pill #zoomOut {
    order: 2;
  }
  #hud-zoom-pill #fit {
    order: 3;
  }

  #rescue-toast,
  html.in-artideck #rescue-toast {
    left: calc(var(--wb-safe-left) + 8px);
    right: auto;
    bottom: calc(var(--wb-bottom-obstruction) + 56px);
    max-width: calc(100vw - 68px);
  }
  .rescue-btn {
    min-height: 40px;
    padding: 0 12px;
    font-size: 13px;
  }

  #inspector,
  html.in-artideck #inspector {
    top: auto;
    left: 0;
    right: 0;
    bottom: var(--wb-bottom-obstruction);
    width: 100%;
    max-width: none;
    height: auto;
    max-height: min(60dvh, calc(100dvh - 150px - var(--wb-bottom-obstruction)));
    border-radius: 18px 18px 0 0;
    border-left: 0;
    border-right: 0;
    border-bottom: 0;
    z-index: 36;
    display: flex;
    visibility: hidden;
    pointer-events: none;
    transform: translateY(calc(100% + var(--wb-bottom-obstruction) + 24px));
    transition: transform 200ms var(--ease-drawer), max-height 200ms var(--ease-drawer), visibility 0s linear 200ms;
    will-change: transform;
  }
  #popover-backdrop.open {
    display: block;
  }
  #inspector.open,
  html.in-artideck #inspector.open {
    visibility: visible;
    pointer-events: auto;
    transform: translateY(0);
    transition: transform 280ms var(--ease-drawer), max-height 260ms var(--ease-drawer), visibility 0s linear 0s;
  }
  #inspector.is-expanded,
  html.in-artideck #inspector.is-expanded {
    max-height: min(88dvh, calc(100dvh - 56px - var(--wb-bottom-obstruction)));
  }

  #flow-player,
  html.in-artideck #flow-player {
    top: auto !important;
    left: calc(var(--wb-safe-left) + 8px);
    right: calc(var(--wb-safe-right) + 8px);
    bottom: calc(var(--wb-bottom-obstruction) + 8px);
    width: auto;
    max-width: none;
    max-height: min(46dvh, calc(100dvh - 76px - var(--wb-safe-top) - var(--wb-bottom-obstruction)));
    z-index: 34;
    border-radius: 14px;
    padding: 12px;
    gap: 8px;
  }
  #flow-player .flow-player-actions {
    gap: 6px;
  }
  #flow-open-sheet,
  #flow-close,
  #flow-restart {
    width: 44px;
    height: 44px;
    border-radius: 9px;
  }
  #flow-trace-select,
  #flow-step-select {
    height: 44px;
    font-size: 16px;
    padding: 0 10px;
    border-radius: 9px;
  }
  #flow-prev,
  #flow-next {
    height: 44px;
    padding: 0 14px;
    font-size: 14px;
    font-weight: 600;
    border-radius: 9px;
  }
  #flow-step-body {
    max-height: 112px;
    font-size: 13.5px;
  }

  .sheet-mobile-head {
    display: flex;
  }
  .sheet-mobile-head .hud-icon-btn {
    width: 44px;
    height: 44px;
  }
  #flows-menu,
  #filter-strip,
  #view-meta-popover {
    position: fixed;
    top: auto;
    left: 0 !important;
    right: 0;
    bottom: var(--wb-bottom-obstruction);
    width: 100%;
    max-width: none;
    max-height: min(70dvh, calc(100dvh - 64px - var(--wb-safe-top) - var(--wb-bottom-obstruction)));
    border-radius: 18px 18px 0 0;
    border-left: 0;
    border-right: 0;
    border-bottom: 0;
    padding: 14px 16px 18px;
    z-index: 46;
    display: flex;
    visibility: hidden;
    pointer-events: none;
    transform: translateY(calc(100% + var(--wb-bottom-obstruction) + 24px));
    transition: transform 200ms var(--ease-drawer), visibility 0s linear 200ms;
    will-change: transform;
  }
  #flows-menu.open,
  #filter-strip.open,
  #view-meta-popover.open {
    visibility: visible;
    pointer-events: auto;
    transform: translateY(0);
    transition: transform 280ms var(--ease-drawer), visibility 0s linear 0s;
  }
  #filter-strip {
    padding-bottom: 0;
  }
  .filter-footer {
    margin: 4px -16px 0;
    padding: 10px 16px 14px;
  }
  .flow-menu-item {
    min-height: 52px;
    padding: 12px 14px;
    font-size: 15px;
  }
  .filter-group-chips {
    gap: 8px;
  }
  .filter-chip {
    min-height: 44px;
    height: auto;
    padding: 8px 14px;
    font-size: 13.5px;
    border-radius: 9px;
  }
  .banner-btn {
    min-height: 44px;
    padding: 0 14px;
    font-size: 13.5px;
    border-radius: 9px;
  }

  #sidebar,
  html.in-artideck #sidebar {
    top: auto;
    left: 0;
    right: 0;
    bottom: var(--wb-bottom-obstruction);
    width: 100%;
    max-width: none;
    height: min(78dvh, calc(100dvh - 60px - var(--wb-safe-top) - var(--wb-bottom-obstruction)));
    border-radius: 18px 18px 0 0;
    border-left: 0;
    border-right: 0;
    border-bottom: 0;
    z-index: 46;
  }
  #sidebarClose {
    display: inline-flex;
    width: 44px;
    height: 44px;
    border-radius: 10px;
  }
  .sidebar-tab {
    height: 44px;
    font-size: 14px;
  }
  #search {
    height: 44px;
    font-size: 16px;
    padding: 0 14px 0 36px;
  }
  .search-icon {
    left: 22px;
  }
  .tree-fold {
    width: 44px;
    height: 44px;
    flex: 0 0 44px;
  }
  .tree-fold-spacer {
    width: 20px;
    height: 44px;
    flex: 0 0 20px;
  }
  .tree-item {
    min-height: 44px;
    height: auto;
    padding: 8px 10px;
    font-size: 14.5px;
    line-height: 1.35;
  }
  .tree-title {
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
    word-break: break-word;
  }
  .clear-search-btn {
    min-height: 40px;
    padding: 0 12px;
    font-size: 13.5px;
  }

  #diag-drawer,
  html.in-artideck #diag-drawer {
    top: auto;
    left: 0;
    right: 0;
    bottom: var(--wb-bottom-obstruction);
    width: 100%;
    max-width: none;
    height: min(76dvh, calc(100dvh - 60px - var(--wb-safe-top) - var(--wb-bottom-obstruction)));
    border-radius: 18px 18px 0 0;
    border-left: 0;
    border-right: 0;
    border-bottom: 0;
    z-index: 46;
  }
  #diagClose {
    width: 44px;
    height: 44px;
  }
  .diag-tab {
    height: 44px;
    font-size: 14px;
  }
  .diag-filter-pill {
    min-height: 40px;
    height: auto;
    padding: 8px 14px;
    font-size: 13px;
  }
  .diag-jump {
    min-height: 40px;
    padding: 8px 14px;
    font-size: 13.5px;
    border-radius: 8px;
  }
}

@media (max-height: 540px) {
  #sheet-top-scrim {
    height: calc(var(--wb-safe-top) + 52px);
  }
  #hud-top-bar {
    top: calc(var(--wb-safe-top) + 6px);
    left: calc(var(--wb-safe-left) + 8px);
    right: calc(var(--wb-safe-right) + 8px);
    gap: 6px;
  }
  #hud-top-bar .hud-pill {
    padding: 2px 4px;
    min-height: 44px;
  }
  #hud-top-bar .hud-icon-btn,
  #hud-top-bar .hud-btn,
  #hud-top-bar .crumb-title-btn,
  #hud-top-bar #status {
    min-height: 40px;
    height: 40px;
  }
  #hud-lens-row {
    top: calc(var(--wb-safe-top) + 54px);
    bottom: auto;
    left: calc(var(--wb-safe-left) + 8px);
    right: auto;
    max-width: calc(100vw - var(--wb-safe-left) - var(--wb-safe-right) - 72px);
  }
  #hud-lens-row .hud-btn.pill-surface {
    min-height: 40px;
    height: 40px;
    padding: 0 10px;
  }
  #hud-zoom-pill,
  html.in-artideck #hud-zoom-pill {
    left: auto;
    right: calc(var(--wb-safe-right) + 8px);
    bottom: calc(var(--wb-safe-bottom) + 10px);
    flex-direction: column;
    padding: 3px;
    height: auto;
    gap: 2px;
    border-radius: 11px;
  }
  #hud-zoom-pill .hud-sep,
  #hud-zoom-pill #zoomReset,
  #hud-zoom-pill #download,
  #hud-zoom-pill #fit span {
    display: none;
  }
  #hud-zoom-pill #zoomIn,
  #hud-zoom-pill #zoomOut,
  #hud-zoom-pill #fit {
    width: 40px;
    height: 40px;
    padding: 0;
  }
  #hud-zoom-pill #zoomIn {
    order: 1;
  }
  #hud-zoom-pill #zoomOut {
    order: 2;
  }
  #hud-zoom-pill #fit {
    order: 3;
  }
  #rescue-toast,
  html.in-artideck #rescue-toast,
  #app.inspector-open #rescue-toast,
  html.in-artideck #app.inspector-open #rescue-toast {
    left: calc(var(--wb-safe-left) + 8px);
    right: auto;
    bottom: calc(var(--wb-bottom-obstruction) + 8px);
  }
  #inspector,
  html.in-artideck #inspector {
    top: calc(var(--wb-safe-top) + 52px);
    left: auto;
    right: calc(var(--wb-safe-right) + 8px);
    bottom: calc(var(--wb-bottom-obstruction) + 6px);
    width: min(350px, 46vw);
    height: auto;
    max-height: calc(100dvh - 58px - var(--wb-safe-top) - var(--wb-bottom-obstruction));
    border-radius: 12px;
    border: 1px solid var(--wb-line-strong);
    display: none;
    visibility: visible;
    pointer-events: auto;
    transform: none;
    transition: none;
  }
  #inspector.open,
  html.in-artideck #inspector.open {
    display: flex;
  }
  #diag-drawer,
  html.in-artideck #diag-drawer {
    top: calc(var(--wb-safe-top) + 52px);
    left: auto;
    right: calc(var(--wb-safe-right) + 8px);
    bottom: calc(var(--wb-bottom-obstruction) + 6px);
    width: min(360px, calc(100vw - 20px));
    height: auto;
    max-height: calc(100dvh - 58px - var(--wb-safe-top) - var(--wb-bottom-obstruction));
    border-radius: 12px;
    border: 1px solid var(--wb-line-strong);
  }
  #sidebar,
  html.in-artideck #sidebar {
    top: calc(var(--wb-safe-top) + 52px);
    left: calc(var(--wb-safe-left) + 8px);
    right: auto;
    bottom: calc(var(--wb-bottom-obstruction) + 6px);
    width: min(300px, calc(100vw - 20px));
    height: auto;
    max-height: calc(100dvh - 58px - var(--wb-safe-top) - var(--wb-bottom-obstruction));
    border-radius: 12px;
    border: 1px solid var(--wb-line-strong);
  }
  #sidebarClose {
    display: inline-flex;
    width: 40px;
    height: 40px;
  }
  #flow-player,
  html.in-artideck #flow-player {
    top: auto !important;
    left: calc(var(--wb-safe-left) + 8px);
    right: calc(var(--wb-safe-right) + 60px);
    bottom: calc(var(--wb-bottom-obstruction) + 6px);
    width: auto;
    max-width: none;
    max-height: 112px;
    padding: 6px 10px;
    gap: 5px;
    border-radius: 12px;
    z-index: 34;
    flex-direction: row;
    flex-wrap: wrap;
    align-items: center;
  }
  #flow-player .flow-player-top {
    flex: 1 1 220px;
    min-width: 0;
  }
  #flow-player .flow-player-step-row {
    flex: 1 1 180px;
    min-width: 140px;
  }
  #flow-player .flow-player-controls {
    flex: 0 0 auto;
    gap: 4px;
  }
  #flow-player .flow-select {
    height: 40px;
    font-size: 16px;
  }
  #flow-player .flow-ctrl-btn {
    height: 40px;
    padding: 0 10px;
    font-size: 13px;
  }
  #flow-player .flow-ctrl-btn.primary {
    flex: 0 0 auto;
  }
  #flow-open-sheet,
  #flow-close,
  #flow-restart {
    width: 40px;
    height: 40px;
  }
  #flow-step-body {
    flex: 1 0 100%;
    max-height: 34px;
    padding: 4px 8px;
    flex-direction: row;
    align-items: center;
    gap: 8px;
    overflow-x: auto;
    overflow-y: hidden;
    white-space: nowrap;
  }
  #view-meta-popover,
  #help-popover {
    top: calc(var(--wb-safe-top) + 52px);
    bottom: auto;
    max-height: calc(100dvh - 58px - var(--wb-safe-top) - var(--wb-bottom-obstruction));
    overflow: auto;
  }
  #flows-menu,
  #filter-strip {
    max-height: calc(100dvh - 104px - var(--wb-safe-top) - var(--wb-bottom-obstruction));
  }
  #sheet-scroll {
    top: calc(var(--wb-safe-top) + 52px);
    padding-top: 0;
  }
  #sheet-host {
    padding-bottom: calc(var(--wb-bottom-obstruction) + 32px);
  }
  .sheet {
    padding: 14px max(16px, var(--wb-safe-right)) calc(var(--wb-bottom-obstruction) + 28px) max(16px, var(--wb-safe-left));
  }
}

@media (prefers-color-scheme: dark) {
  :root {
    color-scheme: dark;
    --wb-canvas: #121316;
    --wb-surface: #1b1d22;
    --wb-subtle: #23262d;
    --wb-inset: #16181d;
    --wb-external: #20232a;
    --wb-frame: rgba(32, 36, 44, 0.72);
    --wb-untrusted-bg: rgba(181, 82, 59, 0.16);
    --wb-untrusted-border: #e07a5f;
    --wb-untrusted-pill-bg: rgba(224, 122, 95, 0.22);
    --wb-ink: #eef0f4;
    --wb-secondary: #b4b9c4;
    --wb-muted: #8b92a1;
    --wb-line: rgba(255, 255, 255, 0.10);
    --wb-line-card: rgba(255, 255, 255, 0.14);
    --wb-line-strong: rgba(255, 255, 255, 0.24);
    --wb-accent: #60a5fa;
    --wb-accent-ink: #93c5fd;
    --wb-accent-soft: rgba(59, 130, 246, 0.18);
    --wb-accent-border: rgba(96, 165, 250, 0.36);
    --wb-accent-hover: rgba(96, 165, 250, 0.24);
    --wb-accent-hover-strong: rgba(96, 165, 250, 0.30);
    --wb-accent-primary-bg: #2563eb;
    --wb-accent-primary-hover: #3b82f6;
    --wb-accent-primary-ink: #ffffff;
    --wb-contract: #fb923c;
    --wb-contract-ink: #fdba74;
    --wb-contract-soft: rgba(249, 115, 22, 0.18);
    --wb-contract-border: rgba(251, 146, 60, 0.38);
    --wb-theory: #a78bfa;
    --wb-theory-ink: #ddd6fe;
    --wb-theory-soft: rgba(139, 92, 246, 0.18);
    --wb-theory-border: rgba(167, 139, 250, 0.38);
    --wb-ok: #4ade80;
    --wb-ok-ink: #86efac;
    --wb-ok-soft: rgba(34, 197, 94, 0.16);
    --wb-ok-border: rgba(74, 222, 128, 0.34);
    --wb-warn: #fbbf24;
    --wb-warn-ink: #fde68a;
    --wb-warn-soft: rgba(245, 158, 11, 0.18);
    --wb-warn-border: rgba(251, 191, 36, 0.36);
    --wb-danger: #f87171;
    --wb-danger-ink: #fca5a5;
    --wb-danger-soft: rgba(239, 68, 68, 0.18);
    --wb-danger-border: rgba(248, 113, 113, 0.38);
    --wb-pending: #9ca3af;
    --wb-pending-soft: rgba(156, 163, 175, 0.14);
    --wb-incoming: #a1a1aa;
    --wb-change-bg: rgba(245, 158, 11, 0.22);
    --wb-change-ink: #fde68a;
    --wb-before: #e879f9;
    --wb-before-soft: rgba(217, 70, 239, 0.16);
    --wb-before-border: rgba(232, 121, 249, 0.46);
    --wb-after: #22d3ee;
    --wb-after-soft: rgba(6, 182, 212, 0.16);
    --wb-after-border: rgba(34, 211, 238, 0.46);
    --wb-selection: rgba(96, 165, 250, 0.28);
    --wb-scrollbar: rgba(255, 255, 255, 0.22);
    --wb-scrim: rgba(18, 19, 22, 0.92);
    --wb-hover-strong: rgba(255, 255, 255, 0.14);
    --wb-note-bg: rgba(255, 255, 255, 0.05);
    --wb-frame-hover: rgba(255, 255, 255, 0.08);
    --wb-backdrop: rgba(0, 0, 0, 0.54);
    --wb-dot-grid: rgba(255, 255, 255, 0.09);
    --wb-tier-bg: rgba(32, 36, 44, 0.56);
    --wb-tier-border: rgba(255, 255, 255, 0.12);
    --wb-frame-border: rgba(255, 255, 255, 0.14);
    --wb-group-bg: rgba(255, 255, 255, 0.03);
    --wb-group-border: rgba(255, 255, 255, 0.16);
    --wb-group-label-bg: rgba(27, 29, 34, 0.92);
    --wb-edge-default: #8b95a7;
    --wb-edge-pill-bg: rgba(27, 29, 34, 0.94);
    --wb-store-body: #1b1d22;
    --wb-store-top: #252830;
    --wb-store-stroke: rgba(255, 255, 255, 0.18);
    --wb-store-selected-cap: #1f314d;
    --wb-store-ok-fill: #172a21;
    --wb-store-ok-cap: #1f3a2c;
    --wb-store-danger-fill: #2d1b1e;
    --wb-store-danger-cap: #3e2327;
    --wb-store-warn-fill: #2b2416;
    --wb-store-warn-cap: #3b301c;
    --wb-store-pending-fill: #22252b;
    --wb-store-pending-cap: #2c3038;
    --wb-store-accent-fill: #182438;
    --wb-store-accent-cap: #1f314d;
    --wb-store-contract-fill: #2e2118;
    --wb-store-contract-cap: #3f2c1f;
    --wb-badge-ink: #121316;
    --wb-tip-bg: #2a2e37;
    --wb-tip-ink: #eef0f4;
    --wb-node-hover-border: rgba(96, 165, 250, 0.64);
    --wb-node-hover-shadow: 0 6px 18px rgba(0, 0, 0, 0.42);
    --wb-node-selected-shadow: 0 0 0 1px var(--wb-accent), 0 0 0 4px rgba(96, 165, 250, 0.22), 0 8px 24px rgba(0, 0, 0, 0.48);
    --wb-node-flash-shadow: 0 0 0 3px var(--wb-contract), 0 0 0 7px rgba(251, 146, 60, 0.24);
    --wb-flow-active-shadow: 0 0 0 1px var(--wb-accent), 0 0 0 4px rgba(96, 165, 250, 0.24);
    --wb-flow-target-shadow: 0 0 0 1px var(--wb-contract), 0 0 0 4px rgba(251, 146, 60, 0.22);
    --wb-flow-crash-shadow: 0 0 0 1px var(--wb-danger), 0 0 0 4px rgba(248, 113, 113, 0.24);
    --wb-actor-shadow: 0 2px 8px rgba(0, 0, 0, 0.42);
    --wb-cyl-shadow: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.36));
    --wb-cyl-accent-glow: drop-shadow(0 0 6px rgba(96, 165, 250, 0.46));
    --wb-cyl-contract-glow: drop-shadow(0 0 6px rgba(251, 146, 60, 0.46));
    --wb-cyl-danger-glow: drop-shadow(0 0 6px rgba(248, 113, 113, 0.46));
    --wb-pill-shadow: 0 2px 6px rgba(0, 0, 0, 0.34);
    --wb-tab-shadow: 0 1px 3px rgba(0, 0, 0, 0.36);
    --wb-step-badge-shadow: 0 2px 8px rgba(0, 0, 0, 0.42);
    --wb-step-badge-danger-shadow: 0 2px 8px rgba(0, 0, 0, 0.42);
    --wb-shadow-hud: 0 4px 18px rgba(0, 0, 0, 0.42), 0 1px 3px rgba(0, 0, 0, 0.32);
    --wb-shadow-card: 0 2px 8px rgba(0, 0, 0, 0.34);
    --wb-shadow-float: 0 14px 36px rgba(0, 0, 0, 0.52), 0 2px 8px rgba(0, 0, 0, 0.36);

    --bg-page: #121316;
    --bg-surface: #1b1d22;
    --bg-subtle: #23262d;
    --bg-inset: #16181d;
    --ink-primary: #eef0f4;
    --ink-secondary: #b4b9c4;
    --ink-muted: #8b92a1;
    --border-hairline: rgba(255, 255, 255, 0.10);
    --border-strong: rgba(255, 255, 255, 0.22);
    --contract-accent: #fb923c;
    --contract-ink: #fdba74;
    --contract-soft: rgba(249, 115, 22, 0.18);
    --contract-border: rgba(251, 146, 60, 0.38);
    --behavior-accent: #60a5fa;
    --behavior-ink: #93c5fd;
    --behavior-soft: rgba(59, 130, 246, 0.18);
    --behavior-border: rgba(96, 165, 250, 0.36);
    --ok-accent: #4ade80;
    --ok-ink: #86efac;
    --ok-soft: rgba(34, 197, 94, 0.16);
    --ok-border: rgba(74, 222, 128, 0.34);
    --danger-accent: #f87171;
    --danger-soft: rgba(239, 68, 68, 0.18);
    --danger-border: rgba(248, 113, 113, 0.38);
    --change-bg: rgba(245, 158, 11, 0.22);
    --change-ink: #fde68a;
    --shadow-card: 0 2px 8px rgba(0, 0, 0, 0.34);
  }

  select,
  option,
  input,
  textarea {
    color-scheme: dark;
  }

  select option {
    background: var(--wb-surface);
    color: var(--wb-ink);
  }

  .sheet ::selection {
    background: rgba(96, 165, 250, 0.28);
    color: var(--ink-primary);
  }

  .sheet pre,
  .sheet code {
    color: var(--ink-primary);
  }

  .info-callout code {
    background: rgba(96, 165, 250, 0.18);
    color: var(--behavior-ink);
  }

  .action-bar.crash {
    background: #2d1b1e;
    color: var(--danger-accent);
  }

  .action-to.net {
    background: rgba(168, 85, 247, 0.22);
    color: #d8b4fe;
  }

  @media (hover: hover) and (pointer: fine) {
    details.formula summary:hover {
      background: rgba(255, 255, 255, 0.10);
      color: var(--ink-primary);
    }
    .drill-card:hover {
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.42);
    }
  }

  table.spec-table th,
  table.spec-table td {
    border-bottom-color: var(--border-hairline);
  }

  table.spec-table th {
    background: var(--bg-subtle);
    color: var(--ink-secondary);
  }

  table.spec-table td {
    color: var(--ink-primary);
  }

  .sheet .card {
    background: var(--bg-surface);
    border-color: var(--border-hairline);
    box-shadow: var(--shadow-card);
  }

  .sheet .pill,
  .sheet .witness-pill,
  .sheet .role-chip {
    background: var(--bg-subtle);
    color: var(--ink-primary);
  }

  #drill-tip {
    border: 1px solid var(--wb-line-card);
  }
}

@media (prefers-reduced-motion: reduce) {
  .hud-icon-btn,
  .hud-btn,
  .crumb-title-btn,
  .crumb-origin,
  .crumb,
  .tree-fold,
  .tree-item,
  .wb-frame,
  .wb-edge-vis,
  .wb-node,
  .wb-actor-cap,
  .wb-edge-pill,
  .filter-chip,
  .flow-menu-item,
  .flow-ctrl-btn,
  .diag-tab,
  .diag-filter-pill,
  .diag-jump,
  .banner-btn,
  .mobile-mode-btn,
  .m-card-btn,
  .m-card-filter-pill,
  #inspector,
  #flows-menu,
  #filter-strip,
  #view-meta-popover,
  details.formula > summary > svg {
    transition: none;
  }
}
`;
