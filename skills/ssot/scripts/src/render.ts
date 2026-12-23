import { mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Page } from "playwright-core";
import { cacheCopyOut, cacheEnabled, cachePutFile, recordProfile, singleFlight } from "./cache";
import { format } from "./diag";
import { RASTER_ARGS, acquireRenderPage, loadPlaywright, releaseRenderPage } from "./install";
import { buildC4Diagrams } from "./site";
import { type StaticScenePage, renderStaticScenePage, screenshotSceneOnPage } from "./viewer/static-scene";

interface OpenPage {
  readonly page: Page;
  readonly close: () => Promise<void>;
}

interface Camera {
  readonly page: () => Promise<Page>;
  readonly close: () => Promise<void>;
}

function openCamera(): Camera {
  let opened: OpenPage | null = null;
  const open = async (): Promise<OpenPage> => {
    if (process.env.SSOT_SHARE_BROWSER === "1") {
      const page = await acquireRenderPage();
      return { page, close: async () => releaseRenderPage(page) };
    }
    const browser = await (await loadPlaywright()).launch({ args: RASTER_ARGS, handleSIGINT: false, handleSIGTERM: false });
    try {
      const page = await (await browser.newContext({ deviceScaleFactor: 2 })).newPage();
      return { page, close: () => browser.close() };
    } catch (error) {
      await browser.close();
      throw error;
    }
  };
  return {
    page: async () => (opened ??= await open()).page,
    close: async () => { await opened?.close(); },
  };
}

function pngCacheKey(page: StaticScenePage): string {
  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(`png-scene-v1\0${page.width}\0${page.minHeight}\0${page.html}`);
  return `png-${hasher.digest("hex")}`;
}

async function shoot(camera: Camera, rendered: StaticScenePage, target: string): Promise<void> {
  const capture = async (): Promise<void> => {
    const t0 = performance.now();
    await screenshotSceneOnPage(await camera.page(), rendered, target);
    recordProfile("render:png", false, performance.now() - t0);
  };
  if (!cacheEnabled()) return capture();
  const key = pngCacheKey(rendered);
  const copied = (): boolean | null => {
    const t0 = performance.now();
    if (!cacheCopyOut(key, "png", target)) return null;
    recordProfile("render:png", true, performance.now() - t0);
    return true;
  };
  if (copied()) return;
  await singleFlight(key, copied, async () => {
    await capture();
    cachePutFile(key, "png", target, true);
    return true;
  });
}

export async function render(structure: string, output: string | null): Promise<number> {
  const built = await buildC4Diagrams(structure, "zh");
  for (const d of built.diagnostics) console.error(format(d));
  if (built.kind === "failed") return 1;
  const dir = output === null ? mkdtempSync("/tmp/ssot-render-") : resolve(output);
  let exported = 0;
  const cleanupEmptyTemp = (): void => {
    if (output === null && exported === 0) rmSync(dir, { recursive: true, force: true });
  };
  process.once("exit", cleanupEmptyTemp);
  const camera = openCamera();
  try {
    mkdirSync(dir, { recursive: true });
    for await (const diagram of built.diagrams) {
      const target = join(dir, diagram.file);
      await shoot(camera, renderStaticScenePage(diagram, "zh"), target);
      if ((statSync(target, { throwIfNoEntry: false })?.size ?? 0) === 0) {
        console.error(`没有导出 ${diagram.id} 的 PNG：${target}`);
        return 1;
      }
      exported++;
      console.log(`${target}\t${diagram.id}`);
    }
    return 0;
  } finally {
    await camera.close();
    cleanupEmptyTemp();
    process.off("exit", cleanupEmptyTemp);
  }
}
