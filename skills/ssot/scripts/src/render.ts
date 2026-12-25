import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { cacheCopyOut, cacheEnabled, cachePutFile, recordProfile, singleFlight } from "./cache";
import { format } from "./diag";
import { drawPng, nativeTag, openFonts } from "./native";
import { buildC4Diagrams } from "./site";
import { type SceneDrawing, sceneDrawing } from "./viewer/static-scene";

function pngCacheKey(tag: string, drawing: SceneDrawing): string {
  return `png-${createHash("sha256").update(`${tag}\0${JSON.stringify(drawing)}`).digest("hex")}`;
}

async function exportPng(tag: string, drawing: SceneDrawing, target: string): Promise<void> {
  const draw = async (): Promise<void> => {
    const t0 = performance.now();
    await drawPng(drawing, target);
    recordProfile("render:png", false, performance.now() - t0);
  };
  if (!cacheEnabled()) return draw();
  const key = pngCacheKey(tag, drawing);
  const copied = (): boolean | null => {
    const t0 = performance.now();
    if (!cacheCopyOut(key, "png", target)) return null;
    recordProfile("render:png", true, performance.now() - t0);
    return true;
  };
  await singleFlight(key, copied, async () => {
    await draw();
    cachePutFile(key, "png", target, true);
    return true;
  });
}

export async function render(structure: string, output: string | null): Promise<number> {
  openFonts();
  const built = await buildC4Diagrams(structure, "zh");
  for (const d of built.diagnostics) console.error(format(d));
  if (built.kind === "failed") return 1;
  const dir = output === null ? mkdtempSync("/tmp/ssot-render-") : resolve(output);
  let exported = 0;
  let failed = 0;
  const cleanupEmptyTemp = (): void => {
    if (output === null && exported === 0) rmSync(dir, { recursive: true, force: true });
  };
  process.once("exit", cleanupEmptyTemp);
  mkdirSync(dir, { recursive: true });
  const tag = nativeTag();
  const outcomes = built.diagrams.map((diagram) => {
    const target = join(dir, diagram.file);
    const failure = diagram.scene.then((scene) => exportPng(tag, sceneDrawing({ ...diagram, scene }, "zh"), target)).then(
      () => null,
      (error: unknown) => (error instanceof Error ? error.message : String(error)),
    );
    return { id: diagram.id, relations: diagram.relations, target, failure };
  });
  try {
    for (const { id, relations, target, failure } of outcomes) {
      const reason = await failure;
      if (reason === null) {
        exported++;
        console.log(`${target}\t${id}\t${relations}`);
      } else {
        failed++;
        console.error(`没有导出 ${id} 的 PNG：${reason}`);
      }
    }
  } finally {
    cleanupEmptyTemp();
    process.off("exit", cleanupEmptyTemp);
  }
  return failed === 0 ? 0 : 1;
}
