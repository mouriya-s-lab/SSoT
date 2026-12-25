import { type FSWatcher, readdirSync, statSync, watch } from "node:fs";
import { join, relative, sep } from "node:path";

const isDirectory = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false;

export function watchTree(root: string, changed: (file: string) => void): { readonly close: () => void } {
  const watchers = new Map<string, FSWatcher>();

  const drop = (dir: string): void => {
    for (const [path, watcher] of [...watchers]) {
      if (path !== dir && !path.startsWith(`${dir}${sep}`)) continue;
      watchers.delete(path);
      watcher.close();
    }
  };

  const add = (dir: string): void => {
    const watcher = watch(dir, (_event, name) => {
      if (name === null || name.startsWith(".")) return;
      const path = join(dir, name);
      drop(path);
      if (isDirectory(path)) add(path);
      changed(relative(root, path));
    });
    watcher.on("error", () => drop(dir));
    watchers.set(dir, watcher);
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory() && !entry.name.startsWith(".")) add(join(dir, entry.name));
    }
  };

  add(root);
  return { close: () => drop(root) };
}
