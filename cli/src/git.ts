import { copyFileSync, existsSync, mkdirSync, realpathSync, statSync } from "node:fs";
import { replaceFile } from "./files";
import { dirname, join, relative } from "node:path";
import { runSync } from "./proc";

export interface GitRun {
  readonly ok: boolean;
  readonly out: Uint8Array;
  readonly err: string;
}

export function git(cwd: string, args: readonly string[], input?: Uint8Array): GitRun {
  const r = runSync(["git", "-C", cwd, ...args], { input });
  return { ok: r.code === 0, out: r.stdout, err: r.stderr.toString().trim() };
}

export const gitText = (run: GitRun): string => new TextDecoder().decode(run.out);

const nulSeparated = (out: Uint8Array): string[] => new TextDecoder().decode(out).split("\0").filter((l) => l.length > 0);

export interface Repository {
  readonly toplevel: string;
  readonly rel: string;
}

export type Located = { readonly kind: "ok"; readonly repository: Repository } | { readonly kind: "refused"; readonly message: string };

const UNPROTECTED = "ssot iteratively modifies the design and requires git protection; explain this to the user and obtain authorization to initialize a git repository and commit the design before running ssot";

export function locateDesign(design: string): Located {
  if (!existsSync(design)) return { kind: "refused", message: `design directory does not exist: ${design}` };
  if (!statSync(design).isDirectory()) return { kind: "refused", message: `design path is not a directory: ${design}` };
  const real = realpathSync(design);
  const top = git(real, ["rev-parse", "--show-toplevel"]);
  if (!top.ok) return { kind: "refused", message: `design directory is not in a git repository: ${real}. ${UNPROTECTED}` };
  const toplevel = gitText(top).replace(/\n$/, "");
  const rel = relative(toplevel, real);
  if (rel !== "" && git(toplevel, ["check-ignore", "-q", "--", rel]).ok) return { kind: "refused", message: `design directory is git-ignored: ${real}. ${UNPROTECTED}` };
  return { kind: "ok", repository: { toplevel, rel } };
}

export function resolveCommit(repository: Repository, rev: string): string | null {
  const r = git(repository.toplevel, ["rev-parse", "--verify", "--quiet", `${rev}^{commit}`]);
  return r.ok ? gitText(r).trim() : null;
}

export function uncommittedFiles(repository: Repository, ignored: (path: string) => boolean): readonly string[] {
  const r = git(repository.toplevel, ["status", "--porcelain=v1", "-z", "--untracked-files=all", "--", repository.rel === "" ? "." : `:(literal)${repository.rel}`]);
  if (!r.ok) return [r.err];
  const entries = nulSeparated(r.out);
  const out: string[] = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    const status = entry.slice(0, 2);
    const path = entry.slice(3);
    if (status[0] === "R" || status[0] === "C") i++;
    const inDesign = repository.rel === "" ? path : relative(repository.rel, path);
    if (!ignored(inDesign)) out.push(inDesign);
  }
  return out;
}

export function extractRevision(repository: Repository, rev: string, dest: string): string | null {
  const { toplevel, rel } = repository;
  const listed = git(toplevel, ["ls-tree", "-r", "-z", "--name-only", rev, "--", rel || "."]);
  if (!listed.ok) return listed.err;
  const files = nulSeparated(listed.out);
  if (files.length === 0) return null;
  const createdDirs = new Set<string>();
  const ensureDir = (dir: string): void => {
    if (createdDirs.has(dir)) return;
    mkdirSync(dir, { recursive: true });
    createdDirs.add(dir);
  };
  if (files.some((f) => f.includes("\n"))) {
    for (const file of files) {
      const shown = git(toplevel, ["show", `${rev}:${file}`]);
      if (!shown.ok) return shown.err;
      const target = join(dest, relative(rel, file));
      ensureDir(dirname(target));
      replaceFile(target, shown.out);
    }
    return null;
  }
  const r = git(toplevel, ["cat-file", "--batch"], new TextEncoder().encode(`${files.map((f) => `${rev}:${f}`).join("\n")}\n`));
  if (!r.ok) return r.err;
  const buf = r.out;
  const decoder = new TextDecoder();
  let offset = 0;
  for (const file of files) {
    let nl = offset;
    while (nl < buf.length && buf[nl] !== 10) nl++;
    if (nl >= buf.length) return `git cat-file output truncated: ${file}`;
    const header = decoder.decode(buf.subarray(offset, nl));
    offset = nl + 1;
    const parts = header.split(" ");
    if (parts[1] === "missing" || parts.length < 3) return `git cat-file missing object: ${rev}:${file}`;
    const size = Number(parts[2]);
    if (!Number.isInteger(size) || size < 0 || offset + size > buf.length) return `git cat-file invalid size: ${file}`;
    const target = join(dest, relative(rel, file));
    ensureDir(dirname(target));
    replaceFile(target, buf.subarray(offset, offset + size));
    offset += size + 1;
  }
  return null;
}

export function extractWorktree(repository: Repository, dest: string): string | null {
  const { toplevel, rel } = repository;
  const listed = git(toplevel, ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", rel === "" ? "." : `:(literal)${rel}`]);
  if (!listed.ok) return listed.err;
  const createdDirs = new Set<string>();
  for (const file of nulSeparated(listed.out)) {
    const source = join(toplevel, file);
    if (statSync(source, { throwIfNoEntry: false })?.isFile() !== true) continue;
    const target = join(dest, relative(rel, file));
    const dir = dirname(target);
    if (!createdDirs.has(dir)) {
      mkdirSync(dir, { recursive: true });
      createdDirs.add(dir);
    }
    copyFileSync(source, target);
  }
  return null;
}
