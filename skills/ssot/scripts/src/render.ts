import { existsSync, mkdirSync, mkdtempSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { cacheCopyOut, cacheEnabled, cachePutFile, recordProfile, singleFlight } from "./cache";
import { assertNever, format } from "./diag";
import { acquireRenderPage, loadPlaywright, releaseRenderPage } from "./install";
import { screenshotHtmlOnPage, screenshotSvgOnPage } from "./render/svg";
import { type SiteDiagram, buildSite } from "./site";

const SCREENSHOT_CONCURRENCY = 6;

function pngCacheKey(diagram: SiteDiagram): string {
  const hasher = new Bun.CryptoHasher("sha256");
  switch (diagram.content.kind) {
    case "svg":
      hasher.update(`png-svg-v1\0${diagram.content.svg.width}\0${diagram.content.svg.height}\0${diagram.content.svg.svg}`);
      break;
    case "html":
      hasher.update(`png-html-v1\0${diagram.content.html.width}\0${diagram.content.html.html}`);
      break;
    default:
      assertNever(diagram.content);
  }
  return `png-${hasher.digest("hex")}`;
}

export async function render(structure: string, output: string | null): Promise<number> {
  const site = await buildSite(structure, "zh");
  for (const d of site.diagnostics) console.error(format(d));
  if (site.kind === "failed") return 1;
  const dir = output === null ? mkdtempSync("/tmp/ssot-render-") : resolve(output);
  mkdirSync(dir, { recursive: true });
  const useCache = cacheEnabled();
  const pending: { readonly diagram: SiteDiagram; readonly target: string; readonly key: string | null }[] = [];
  for (const diagram of site.diagrams) {
    const target = join(dir, diagram.file);
    if (useCache) {
      const key = pngCacheKey(diagram);
      const t0 = performance.now();
      if (cacheCopyOut(key, "png", target)) {
        recordProfile("render:png", true, performance.now() - t0);
        continue;
      }
      pending.push({ diagram, target, key });
    } else {
      pending.push({ diagram, target, key: null });
    }
  }
  if (pending.length > 0) {
    const shared = process.env.SSOT_SHARE_BROWSER === "1";
    const browser = shared ? null : await (await loadPlaywright()).launch();
    const context = browser !== null ? await browser.newContext({ deviceScaleFactor: 2 }) : null;
    try {
      let cursor = 0;
      const concurrency = shared ? 3 : SCREENSHOT_CONCURRENCY;
      const worker = async (): Promise<void> => {
        const holder: { page: Awaited<ReturnType<typeof acquireRenderPage>> | null } = { page: null };
        try {
          for (;;) {
            const index = cursor++;
            if (index >= pending.length) return;
            const item = pending[index]!;
            const { diagram, target, key } = item;
            const tryCopy = (): boolean | null => {
              if (key === null) return null;
              const t0 = performance.now();
              if (!cacheCopyOut(key, "png", target)) return null;
              recordProfile("render:png", true, performance.now() - t0);
              return true;
            };
            const renderOne = async (): Promise<boolean> => {
              const t0 = performance.now();
              const activePage = holder.page ?? (shared ? await acquireRenderPage() : await context!.newPage());
              holder.page = activePage;
              switch (diagram.content.kind) {
                case "svg":
                  await screenshotSvgOnPage(activePage, diagram.content.svg, target);
                  break;
                case "html":
                  await screenshotHtmlOnPage(activePage, diagram.content.html.width, diagram.content.html.html, target);
                  break;
                default:
                  assertNever(diagram.content);
              }
              recordProfile("render:png", false, performance.now() - t0);
              if (key !== null) cachePutFile(key, "png", target, true);
              return true;
            };
            if (key !== null) await singleFlight(key, tryCopy, renderOne);
            else await renderOne();
          }
        } finally {
          if (holder.page !== null) {
            if (shared) releaseRenderPage(holder.page);
            else await holder.page.close();
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, worker));
    } finally {
      if (context !== null) await context.close();
      if (browser !== null) await browser.close();
    }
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
