import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Collected } from "../scripts/src/proc";
import { type Ended, type Env, run, runNow } from "./process";

export const ISOLATED_GIT_ENV: Env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

const FIXTURE_GIT: readonly string[] = [
  "-c", "core.hooksPath=/dev/null",
  "-c", "commit.gpgSign=false",
  "-c", "gc.auto=0",
  "-c", "gc.autoDetach=false",
  "-c", "maintenance.auto=false",
  "-c", "user.name=Fixture",
  "-c", "user.email=fixture@example.invalid",
];

const fixtureCommand = (dir: string, args: readonly string[]): readonly string[] => ["git", "-C", dir, ...FIXTURE_GIT, ...args];

export const fixtureGitNow = (dir: string, args: readonly string[]): Ended => runNow(fixtureCommand(dir, args), ISOLATED_GIT_ENV);

export const fixtureGit = (dir: string, args: readonly string[]): Promise<Collected> => run(fixtureCommand(dir, args), { env: ISOLATED_GIT_ENV });

let root: string | null = null;

export function scratchRoot(): string {
  if (root !== null) return root;
  const made = mkdtempSync("/tmp/ssot-git-");
  const init = fixtureGitNow(made, ["init", "-q"]);
  if (init.code !== 0) {
    rmSync(made, { recursive: true, force: true });
    throw new Error(`git init ${made}：${init.stderr}`);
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
