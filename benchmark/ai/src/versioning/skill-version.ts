import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative } from "node:path";
import type { SkillVersionDiff, SkillVersionSnapshot } from "../types";

export interface CaptureSkillVersionOptions {
  readonly repoRoot: string;
  readonly installedSkillsDir?: string;
}

function runGit(repoRoot: string, args: readonly string[]): string {
  const proc = Bun.spawnSync(["git", "-C", repoRoot, ...args], {
    stdout: "pipe",
    stderr: "pipe",
  });
  return proc.exitCode === 0 ? proc.stdout.toString().trim() : "unknown";
}

function collectMarkdownFiles(rootDir: string): Map<string, string> {
  const result = new Map<string, string>();
  if (!existsSync(rootDir)) {
    return result;
  }

  const walk = (dir: string): void => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (
        entry.name === "node_modules" ||
        entry.name === "native" ||
        entry.name === "target" ||
        entry.name === ".git" ||
        entry.name === "scripts" ||
        entry.name === "tests"
      ) {
        continue;
      }
      const fullPath = join(dir, entry.name);
      let isDir = entry.isDirectory();
      let isFile = entry.isFile();
      if (entry.isSymbolicLink()) {
        try {
          const st = statSync(fullPath);
          isDir = st.isDirectory();
          isFile = st.isFile();
        } catch {
          continue;
        }
      }
      if (isDir) {
        walk(fullPath);
      } else if (isFile && entry.name.endsWith(".md")) {
        const rel = relative(rootDir, fullPath).split("\\").join("/");
        const hash = createHash("sha256")
          .update(readFileSync(fullPath))
          .digest("hex");
        result.set(rel, hash);
      }
    }
  };

  let topEntries;
  try {
    topEntries = readdirSync(rootDir, { withFileTypes: true });
  } catch {
    return result;
  }
  for (const entry of topEntries) {
    if (!entry.name.startsWith("ssot")) {
      continue;
    }
    const fullPath = join(rootDir, entry.name);
    try {
      if (statSync(fullPath).isDirectory()) {
        walk(fullPath);
      }
    } catch {
      continue;
    }
  }
  return result;
}

function hashFileMap(map: Map<string, string>): string {
  const h = createHash("sha256");
  const keys = [...map.keys()].sort();
  for (const key of keys) {
    h.update(`${key}:${map.get(key) ?? ""}\n`);
  }
  return h.digest("hex");
}

function hashProgram(programPath: string | null): string {
  if (programPath === null) {
    throw new Error("ssot is not on PATH; install it with skills/ssot/scripts/install.sh.");
  }
  const program = readFileSync(programPath);
  if (program.subarray(0, 2).toString("latin1") === "#!") {
    throw new Error(`${programPath} is a script, not the prebuilt ssot program; run skills/ssot/scripts/install.sh.`);
  }
  return createHash("sha256").update(program).digest("hex");
}

export function captureSkillVersion(opts: CaptureSkillVersionOptions): SkillVersionSnapshot {
  const programSha256 = hashProgram(Bun.which("ssot"));
  const repoCommit = runGit(opts.repoRoot, ["rev-parse", "HEAD"]);
  const skillsLastCommit = runGit(opts.repoRoot, ["log", "-n", "1", "--format=%H", "--", "skills"]);
  const repoSkillsTreeSha = runGit(opts.repoRoot, ["rev-parse", "HEAD:skills"]);
  const installedSkillsDir = opts.installedSkillsDir ?? join(homedir(), ".agents", "skills");

  const repoSkillsDir = join(opts.repoRoot, "skills");
  const repoFiles = collectMarkdownFiles(repoSkillsDir);
  const installedFiles = collectMarkdownFiles(installedSkillsDir);

  const activeFiles = installedFiles.size > 0 ? installedFiles : repoFiles;
  const installedMarkdownHash = hashFileMap(activeFiles);

  const allKeys = new Set<string>([...repoFiles.keys(), ...installedFiles.keys()]);
  const driftedFiles: string[] = [];
  for (const key of [...allKeys].sort()) {
    if (repoFiles.get(key) !== installedFiles.get(key)) {
      driftedFiles.push(key);
    }
  }

  const fileHashes: Record<string, string> = {};
  for (const key of [...activeFiles.keys()].sort()) {
    const digest = activeFiles.get(key);
    if (digest !== undefined) {
      fileHashes[key] = digest.slice(0, 16);
    }
  }

  const shortCommit =
    skillsLastCommit !== "unknown" && skillsLastCommit.length >= 7
      ? skillsLastCommit.slice(0, 7)
      : "nogit";
  const shortHash = installedMarkdownHash.slice(0, 8);
  const skillVersionId = `skill-${shortCommit}-${shortHash}-${programSha256.slice(0, 8)}`;

  return {
    skillVersionId,
    capturedAt: new Date().toISOString(),
    repoCommit,
    skillsLastCommit,
    repoSkillsTreeSha,
    installedSkillsDir,
    installedMarkdownHash,
    installedMarkdownCount: activeFiles.size,
    programSha256,
    repoMatchesInstalled: driftedFiles.length === 0,
    driftedFiles,
    fileHashes,
  };
}

export function diffSkillVersions(
  baseline: SkillVersionSnapshot,
  candidate: SkillVersionSnapshot,
): SkillVersionDiff {
  const allKeys = new Set<string>([
    ...Object.keys(baseline.fileHashes),
    ...Object.keys(candidate.fileHashes),
  ]);
  const addedFiles: string[] = [];
  const removedFiles: string[] = [];
  const modifiedFiles: string[] = [];
  let unchangedCount = 0;

  for (const key of [...allKeys].sort()) {
    const baseHash = baseline.fileHashes[key];
    const candHash = candidate.fileHashes[key];
    if (baseHash === undefined && candHash !== undefined) {
      addedFiles.push(key);
    } else if (baseHash !== undefined && candHash === undefined) {
      removedFiles.push(key);
    } else if (baseHash !== candHash) {
      modifiedFiles.push(key);
    } else {
      unchangedCount += 1;
    }
  }

  return {
    baselineId: baseline.skillVersionId,
    candidateId: candidate.skillVersionId,
    addedFiles,
    removedFiles,
    modifiedFiles,
    unchangedCount,
  };
}

export function isoDateOf(timestamp?: string): string {
  if (timestamp && /^\d{4}-\d{2}-\d{2}/.test(timestamp)) {
    return timestamp.slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}
