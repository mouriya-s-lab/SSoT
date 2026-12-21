import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { cacheCopyOut, cacheEnabled, cachePutFile, recordProfile, singleFlight } from "./cache";
import { format } from "./diag";
import { acquireRenderPage, loadPlaywright, releaseRenderPage } from "./install";
import { type RenderedC4Diagram, buildC4Diagrams } from "./site";
import { type StaticScenePage, renderStaticScenePage, screenshotSceneOnPage } from "./viewer/static-scene";

const SCREENSHOT_CONCURRENCY = 6;

function pngCacheKey(page: StaticScenePage): string {
  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(`png-scene-v1\0${page.width}\0${page.minHeight}\0${page.html}`);
  return `png-${hasher.digest("hex")}`;
}

export async function render(structure: string, output: string | null): Promise<number> {
  const built = await buildC4Diagrams(structure, "zh");
  for (const d of built.diagnostics) console.error(format(d));
  if (built.kind === "failed") return 1;
  const dir = output === null ? mkdtempSync("/tmp/ssot-render-") : resolve(output);
  let completed = false;
  const cleanupTemp = (): void => {
    if (output === null && !completed) rmSync(dir, { recursive: true, force: true });
  };
  process.once("exit", cleanupTemp);
  try {
    mkdirSync(dir, { recursive: true });
    const useCache = cacheEnabled();
    const pending: { readonly diagram: RenderedC4Diagram; readonly rendered: StaticScenePage; readonly target: string; readonly key: string | null }[] = [];
    for (const diagram of built.diagrams) {
      const target = join(dir, diagram.file);
      const rendered = renderStaticScenePage(diagram, "zh");
      if (useCache) {
        const key = pngCacheKey(rendered);
        const t0 = performance.now();
        if (cacheCopyOut(key, "png", target)) {
          recordProfile("render:png", true, performance.now() - t0);
          continue;
        }
        pending.push({ diagram, rendered, target, key });
      } else {
        pending.push({ diagram, rendered, target, key: null });
      }
    }
    if (pending.length > 0) {
      const shared = process.env.SSOT_SHARE_BROWSER === "1";
      const browser = shared ? null : await (await loadPlaywright()).launch({ handleSIGINT: false, handleSIGTERM: false });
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
              const { rendered, target, key } = item;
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
                await screenshotSceneOnPage(activePage, rendered, target);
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
    for (const diagram of built.diagrams) {
      const file = join(dir, diagram.file);
      if (!existsSync(file) || statSync(file).size === 0) {
        console.error(`没有导出 ${diagram.id} 的 PNG：${file}`);
        return 1;
      }
    }
    completed = true;
    for (const diagram of built.diagrams) console.log(`${join(dir, diagram.file)}\t${diagram.id}`);
    return 0;
  } finally {
    cleanupTemp();
    process.off("exit", cleanupTemp);
  }
}
