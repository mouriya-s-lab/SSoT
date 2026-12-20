import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";

export const ISOLATED_GIT_ENV: Record<string, string | undefined> = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

let root: string | null = null;

export function scratchRoot(): string {
  if (root !== null) return root;
  const made = mkdtempSync("/tmp/ssot-git-");
  const init = Bun.spawnSync(["git", "-C", made, "init", "-q"], { env: ISOLATED_GIT_ENV, stdout: "ignore", stderr: "pipe" });
  if (init.exitCode !== 0) {
    rmSync(made, { recursive: true, force: true });
    throw new Error(`git init ${made}：${init.stderr.toString()}`);
  }
  process.on("exit", () => {
    try {
      rmSync(made, { recursive: true, force: true });
    } catch {
    }
  });
  root = made;
  return made;
}

export function scratchDir(prefix: string): string {
  return mkdtempSync(join(scratchRoot(), prefix));
}
