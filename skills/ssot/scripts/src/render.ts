import { existsSync, mkdirSync, mkdtempSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { assertNever, format } from "./diag";
import { loadDiagramTools } from "./install";
import { screenshotHtml, screenshotSvg } from "./render/svg";
import { buildSite } from "./site";

export async function render(structure: string, output: string | null): Promise<number> {
  const site = await buildSite(structure);
  for (const d of site.diagnostics) console.error(format(d));
  if (site.kind === "failed") return 1;
  const dir = output === null ? mkdtempSync("/tmp/ssot-render-") : resolve(output);
  mkdirSync(dir, { recursive: true });
  const { chromium } = await loadDiagramTools();
  const browser = await chromium.launch();
  try {
    for (const diagram of site.diagrams) {
      const target = join(dir, diagram.file);
      switch (diagram.content.kind) {
        case "svg":
          await screenshotSvg(browser, diagram.content.svg, target);
          break;
        case "html":
          await screenshotHtml(browser, diagram.content.html.width, diagram.content.html.html, target);
          break;
        default:
          assertNever(diagram.content);
      }
    }
  } finally {
    await browser.close();
  }
  for (const diagram of site.diagrams) {
    const file = join(dir, diagram.file);
    if (!existsSync(file) || statSync(file).size === 0) {
      console.error(`没有导出 ${diagram.id} 的 PNG：${file}`);
      return 1;
    }
  }
  for (const diagram of site.diagrams) console.log(`${join(dir, diagram.file)}\t${diagram.id}`);
  return site.skipReasons.length > 0 ? 1 : 0;
}
