import { type FSWatcher, type Stats, lstatSync, readdirSync, realpathSync, watch } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { VIEW_SIZE_WAIVER } from "./files";

interface Seen {
  readonly ino: number;
  readonly size: number;
  readonly mtimeMs: number;
  readonly directory: boolean;
  readonly watcher: FSWatcher | null;
}

const lookup = (path: string): Stats | undefined => lstatSync(path, { throwIfNoEntry: false });
const vanished = (error: unknown): boolean => error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR");

function unlessGone<T>(read: () => T): T | null {
  try {
    return read();
  } catch (error) {
    if (vanished(error)) return null;
    throw error;
  }
}

export function watchTree(design: string, changed: (file: string) => void): { readonly close: () => void } {
  const root = realpathSync(design);
  const seen = new Map<string, Seen>();

  const forget = (gone: string): void => {
    for (const [path, { watcher }] of [...seen]) {
      if (path !== gone && !path.startsWith(`${gone}${sep}`)) continue;
      seen.delete(path);
      watcher?.close();
    }
  };

  const observe = (path: string, directory: string): FSWatcher | null => {
    const watcher = unlessGone(() => watch(path, () => {
      if (seen.has(directory)) compare(directory, true);
    }));
    watcher?.on("error", () => forget(path));
    return watcher;
  };

  const compare = (path: string, report: boolean): void => {
    const now = lookup(path), before = seen.get(path);
    if (now === undefined) {
      if (before === undefined) return;
      forget(path);
      if (report) changed(relative(root, path));
      return;
    }
    const directory = now.isDirectory(), kept = before !== undefined && before.ino === now.ino && before.directory === directory;
    if (!kept) forget(path);
    const watcher = kept ? before.watcher : directory || now.isFile() ? observe(path, directory ? path : dirname(path)) : null;
    seen.set(path, { ino: now.ino, size: now.size, mtimeMs: now.mtimeMs, directory, watcher });
    if (report && (!kept || (!directory && (before.size !== now.size || before.mtimeMs !== now.mtimeMs)))) changed(relative(root, path));
    if (!directory) return;
    const children = new Set((unlessGone(() => readdirSync(path)) ?? []).filter((name) => !name.startsWith(".") || (path === root && name === VIEW_SIZE_WAIVER)).map((name) => join(path, name)));
    for (const known of seen.keys()) if (known !== path && dirname(known) === path) children.add(known);
    for (const child of children) compare(child, report);
  };

  compare(root, false);
  return { close: () => forget(root) };
}
