import { existsSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

let written = 0;

export function replaceFile(path: string, data: string | Uint8Array): void {
  const target = existsSync(path) ? realpathSync(path) : path;
  const partial = join(dirname(target), `.${basename(target)}.${process.pid}.${written++}`);
  writeFileSync(partial, data);
  renameSync(partial, target);
}
