import type { Locale } from "../locale";
import { BUILD_STAGES, type BuildStage } from "../site";
import { esc } from "./shell-html";
import { WORKBENCH_CSS } from "./styles";

interface StartupText {
  readonly htmlLang: string;
  readonly building: string;
  readonly stages: { readonly [S in BuildStage]: string };
  readonly step: (at: number, total: number) => string;
  readonly failed: string;
  readonly failedNote: string;
}

const STARTUP_TEXT: { readonly [L in Locale]: StartupText } = {
  zh: {
    htmlLang: "zh-CN",
    building: "正在构建设计页面",
    stages: {
      structure: "读取系统架构",
      rules: "读取业务规则",
      checks: "核验业务规则与协作流程",
      replays: "推演协作流程",
      pages: "绘制页面",
    },
    step: (at, total) => `第 ${at} 步，共 ${total} 步`,
    failed: "设计页面构建失败",
    failedNote: "修复下方错误并保存后，页面会自动重新构建。",
  },
  en: {
    htmlLang: "en",
    building: "Building the design pages",
    stages: {
      structure: "Reading the architecture",
      rules: "Reading the business rules",
      checks: "Checking business rules and collaboration flows",
      replays: "Replaying collaboration flows",
      pages: "Drawing the pages",
    },
    step: (at, total) => `Step ${at} of ${total}`,
    failed: "The design pages could not be built",
    failedNote: "Fix the errors below and save; the page rebuilds automatically.",
  },
};

const STARTUP_CSS = `
.startup {
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 12px;
  width: min(440px, calc(100% - 48px));
  margin: 0 auto;
}
.startup h1 { margin: 0; font-size: 15px; font-weight: 600; }
.startup-track { height: 4px; border-radius: 99px; overflow: hidden; background: var(--wb-line-card); }
.startup-fill {
  display: block;
  height: 100%;
  background: var(--wb-accent);
  transform: scaleX(var(--to));
  transform-origin: left;
  animation: startup-advance 240ms var(--ease-out);
}
@keyframes startup-advance { from { transform: scaleX(var(--from)); } }
.startup-step { display: flex; justify-content: space-between; gap: 16px; margin: 0; font-size: 13px; color: var(--wb-secondary); }
.startup-step span:last-child { flex: none; color: var(--wb-muted); }
.startup.is-failed { justify-content: flex-start; width: min(880px, calc(100% - 48px)); padding: 48px 0 148px; overflow: auto; }
.startup.is-failed h1 { color: var(--wb-danger-ink); }
.startup-note { margin: 0; font-size: 13px; color: var(--wb-secondary); }
.startup-errors {
  margin: 0;
  padding: 12px 16px;
  border: 1px solid var(--wb-danger-border);
  border-radius: 8px;
  background: var(--wb-danger-soft);
  color: var(--wb-ink);
  font: 12px/1.6 var(--wb-mono);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
@media (prefers-reduced-motion: reduce) {
  .startup-fill { animation: none; }
}
`;

const page = (title: string, locale: Locale, body: string): string => `<!doctype html>
<html lang="${STARTUP_TEXT[locale].htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<title>${esc(title)}</title>
<style>${WORKBENCH_CSS}${STARTUP_CSS}</style>
</head>
<body>
${body}
</body>
</html>
`;

export function renderBuildingHtml(title: string, stage: BuildStage, locale: Locale): string {
  const t = STARTUP_TEXT[locale];
  const total = BUILD_STAGES.length;
  const at = BUILD_STAGES.indexOf(stage);
  const to = (at + 0.5) / total;
  const from = Math.max(0, to - 1 / total);
  return page(title, locale, `<main class="startup">
<h1>${t.building}</h1>
<div class="startup-track" role="progressbar" aria-label="${t.building}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(to * 100)}" aria-valuetext="${t.stages[stage]}"><span class="startup-fill" style="--from:${from};--to:${to}"></span></div>
<p class="startup-step" role="status"><span>${t.stages[stage]}</span><span>${t.step(at + 1, total)}</span></p>
</main>`);
}

export function renderBuildFailedHtml(title: string, errors: readonly string[], locale: Locale): string {
  const t = STARTUP_TEXT[locale];
  return page(title, locale, `<main class="startup is-failed" role="alert">
<h1>${t.failed}</h1>
<p class="startup-note">${t.failedNote}</p>
<pre class="startup-errors">${errors.map(esc).join("\n")}</pre>
</main>`);
}
