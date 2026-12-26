import { access, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import type {
  LockedRepoEntry,
  LockedTargetSnapshot,
  TargetId,
  TargetRepoSpec,
  TargetsConfig,
  TargetsLockFile,
  TargetSpec,
} from "../types";

export interface PrepareTargetsOptions {
  readonly targetsConfigPath: string;
  readonly cacheDir: string;
  readonly lockPath: string;
  readonly targetIds?: readonly TargetId[];
  readonly refresh?: boolean;
}

export interface MaterializeWorkspaceOptions {
  readonly target: TargetSpec;
  readonly lock: LockedTargetSnapshot;
  readonly cacheDir: string;
  readonly destDir: string;
}

export interface MaterializedWorkspace {
  readonly workspaceDir: string;
  readonly reposDir: string;
  readonly designDir: string;
}

interface CommandResult {
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
}

async function pathExists(targetPath: string): Promise<boolean> {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function runCmd(cmd: readonly string[], cwd?: string): Promise<CommandResult> {
  const proc = Bun.spawn([...cmd], {
    cwd,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { exitCode, stdout, stderr };
}

async function runCmdStrict(cmd: readonly string[], cwd?: string): Promise<string> {
  const res = await runCmd(cmd, cwd);
  if (res.exitCode !== 0) {
    throw new Error(
      `Command failed (exit=${res.exitCode}): ${cmd.join(" ")}\n${res.stderr.trim() || res.stdout.trim()}`,
    );
  }
  return res.stdout;
}

async function readExistingLock(lockPath: string): Promise<TargetsLockFile | null> {
  if (!(await pathExists(lockPath))) {
    return null;
  }
  try {
    const raw = await readFile(lockPath, "utf8");
    const parsed = JSON.parse(raw) as TargetsLockFile;
    if (parsed && parsed.schemaVersion === 1 && typeof parsed.snapshots === "object") {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

async function resolveGitBranch(repoDir: string, fallbackBranch?: string): Promise<string> {
  const sym = await runCmd(["git", "-C", repoDir, "symbolic-ref", "--short", "HEAD"]);
  if (sym.exitCode === 0 && sym.stdout.trim().length > 0) {
    return sym.stdout.trim();
  }
  if (fallbackBranch && fallbackBranch.length > 0) {
    return fallbackBranch;
  }
  const abbrev = await runCmd(["git", "-C", repoDir, "rev-parse", "--abbrev-ref", "HEAD"]);
  return abbrev.exitCode === 0 && abbrev.stdout.trim().length > 0
    ? abbrev.stdout.trim()
    : "HEAD";
}

async function prepareRepo(opts: {
  readonly repo: TargetRepoSpec;
  readonly repoCacheDir: string;
  readonly existingEntry: LockedRepoEntry | undefined;
  readonly refresh: boolean;
}): Promise<LockedRepoEntry> {
  const { repo, repoCacheDir, existingEntry, refresh } = opts;
  const gitDirExists = await pathExists(join(repoCacheDir, ".git"));
  let mutated = false;

  if (!gitDirExists) {
    await rm(repoCacheDir, { recursive: true, force: true });
    await mkdir(dirname(repoCacheDir), { recursive: true });
    const cloneArgs: string[] = ["git", "clone"];
    if (repo.filterBlobNone) {
      cloneArgs.push("--filter=blob:none");
    }
    if (repo.depth > 0) {
      cloneArgs.push("--depth", String(repo.depth));
    }
    cloneArgs.push(repo.url, repoCacheDir);
    await runCmdStrict(cloneArgs);
    mutated = true;
  } else if (refresh) {
    const fetchArgs: string[] = ["git", "-C", repoCacheDir, "fetch"];
    if (repo.depth > 0) {
      fetchArgs.push("--depth", String(repo.depth));
    }
    fetchArgs.push("origin");
    await runCmdStrict(fetchArgs);
    await runCmdStrict(["git", "-C", repoCacheDir, "checkout", "--force", "FETCH_HEAD"]);
    mutated = true;
  } else if (existingEntry) {
    const currentHead = (
      await runCmdStrict(["git", "-C", repoCacheDir, "rev-parse", "HEAD"])
    ).trim();
    if (currentHead !== existingEntry.commit) {
      const checkout = await runCmd([
        "git",
        "-C",
        repoCacheDir,
        "checkout",
        "--force",
        existingEntry.commit,
      ]);
      if (checkout.exitCode !== 0) {
        await runCmdStrict([
          "git",
          "-C",
          repoCacheDir,
          "fetch",
          "--depth",
          "1",
          "origin",
          existingEntry.commit,
        ]);
        await runCmdStrict([
          "git",
          "-C",
          repoCacheDir,
          "checkout",
          "--force",
          existingEntry.commit,
        ]);
      }
    }
  }

  const commit = (
    await runCmdStrict(["git", "-C", repoCacheDir, "rev-parse", "HEAD"])
  ).trim();
  const branch = await resolveGitBranch(repoCacheDir, existingEntry?.branch);
  const clonedAt =
    !mutated && existingEntry && existingEntry.commit === commit
      ? existingEntry.clonedAt
      : new Date().toISOString();

  return {
    name: repo.name,
    url: repo.url,
    commit,
    branch,
    clonedAt,
  };
}

async function copyDirectoryPreservingGit(srcDir: string, destDir: string): Promise<void> {
  if (process.platform === "darwin") {
    const cloneCopy = await runCmd(["cp", "-cR", srcDir, destDir]);
    if (cloneCopy.exitCode === 0) {
      return;
    }
    await rm(destDir, { recursive: true, force: true });
  }
  await runCmdStrict(["cp", "-R", srcDir, destDir]);
}

export async function prepareTargets(
  opts: PrepareTargetsOptions,
): Promise<TargetsLockFile> {
  const rawConfig = await readFile(opts.targetsConfigPath, "utf8");
  const config = JSON.parse(rawConfig) as TargetsConfig;
  const existingLock = await readExistingLock(opts.lockPath);
  const refresh = opts.refresh === true;

  const selectedIds = opts.targetIds ? new Set<TargetId>(opts.targetIds) : null;
  const selectedTargets = selectedIds
    ? config.targets.filter((t) => selectedIds.has(t.id))
    : config.targets;

  const snapshotsMap: Partial<Record<TargetId, LockedTargetSnapshot>> = existingLock
    ? { ...existingLock.snapshots }
    : {};

  await mkdir(opts.cacheDir, { recursive: true });

  for (const target of selectedTargets) {
    const existingTargetLock = existingLock?.snapshots[target.id];
    const lockedRepos: LockedRepoEntry[] = [];

    for (const repo of target.repos) {
      const existingEntry = existingTargetLock?.repos.find((r) => r.name === repo.name);
      const repoCacheDir = join(opts.cacheDir, target.id, repo.name);
      const entry = await prepareRepo({
        repo,
        repoCacheDir,
        existingEntry,
        refresh,
      });
      lockedRepos.push(entry);
    }

    snapshotsMap[target.id] = {
      targetId: target.id,
      lockedAt: new Date().toISOString(),
      repos: lockedRepos,
    };
  }

  const lockFile: TargetsLockFile = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    snapshots: snapshotsMap as Record<TargetId, LockedTargetSnapshot>,
  };

  await mkdir(dirname(opts.lockPath), { recursive: true });
  await writeFile(opts.lockPath, `${JSON.stringify(lockFile, null, 2)}\n`, "utf8");
  return lockFile;
}

export async function materializeWorkspace(
  opts: MaterializeWorkspaceOptions,
): Promise<MaterializedWorkspace> {
  const workspaceDir = opts.destDir;
  const reposDir = join(workspaceDir, "repos");
  const designDir = join(workspaceDir, "design");

  await rm(workspaceDir, { recursive: true, force: true });
  await mkdir(reposDir, { recursive: true });
  await mkdir(designDir, { recursive: true });

  for (const repo of opts.target.repos) {
    const locked = opts.lock.repos.find((r) => r.name === repo.name);
    if (!locked) {
      throw new Error(
        `Missing locked snapshot entry for target=${opts.target.id} repo=${repo.name}`,
      );
    }

    const srcRepoDir = join(opts.cacheDir, opts.target.id, repo.name);
    if (!(await pathExists(join(srcRepoDir, ".git")))) {
      throw new Error(`Cached target repo not found: ${srcRepoDir}. Run prepareTargets first.`);
    }

    const destRepoDir = join(reposDir, repo.name);
    await copyDirectoryPreservingGit(srcRepoDir, destRepoDir);

    const head = (await runCmdStrict(["git", "-C", destRepoDir, "rev-parse", "HEAD"])).trim();
    if (head !== locked.commit) {
      await runCmdStrict(["git", "-C", destRepoDir, "checkout", "--force", locked.commit]);
    }
  }

  const initRes = await runCmd(["git", "-C", designDir, "init", "-b", "main"]);
  if (initRes.exitCode !== 0) {
    await runCmdStrict(["git", "-C", designDir, "init"]);
  }
  await runCmdStrict(["git", "-C", designDir, "config", "user.name", "SSoT Benchmark"]);
  await runCmdStrict([
    "git",
    "-C",
    designDir,
    "config",
    "user.email",
    "benchmark@ssot.local",
  ]);
  await writeFile(join(designDir, ".gitkeep"), "", "utf8");
  await runCmdStrict(["git", "-C", designDir, "add", ".gitkeep"]);
  await runCmdStrict([
    "git",
    "-C",
    designDir,
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-m",
    "chore: initialize benchmark design workspace",
  ]);

  return {
    workspaceDir,
    reposDir,
    designDir,
  };
}
