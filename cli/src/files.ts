import { existsSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

let written = 0;

export const VIEW_SIZE_WAIVER = ".view-size-waiver";

export function viewSizeWaiver(design: string): ReadonlySet<string> {
  const file = join(design, VIEW_SIZE_WAIVER);
  if (!existsSync(file)) return new Set();
  return new Set(readFileSync(file, "utf8").split("\n").map((line) => line.trim()).filter((line) => line !== ""));
}

export function replaceFile(path: string, data: string | Uint8Array): void {
  const target = existsSync(path) ? realpathSync(path) : path;
  const partial = join(dirname(target), `.${basename(target)}.${process.pid}.${written++}`);
  writeFileSync(partial, data);
  renameSync(partial, target);
}
