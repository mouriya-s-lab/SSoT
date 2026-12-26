import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { homeDir } from "./install";
import { type Locale, defaultLocale } from "./locale";
import { runSync } from "./proc";
import { withTempDir } from "./tempdir";

const DEFAULT_ARCHIVE_URL = "https://codeload.github.com/mouriya-s-lab/SSoT/tar.gz/refs/heads/main";

export function skillsDirName(locale: Locale = defaultLocale()): "skills" | "skills-zh" {
  return locale === "zh" ? "skills-zh" : "skills";
}

const DOT_HOME_AGENTS: readonly string[] = [
  ".continue",
  ".trae",
  ".trae-cn",
  ".codebuddy",
  ".lingma",
  ".ona",
  ".aider-desk",
  ".bob",
  ".codeartsdoer",
  ".codemaker",
  ".inferencesh",
  ".kode",
  ".moxby",
  ".neovate",
  ".terramind",
  ".tinycloud",
  ".adal",
];

export interface SkillsInstallResult {
  readonly canonical: string;
  readonly count: number;
  readonly linkedDirs: readonly string[];
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function safeRealpath(path: string): string | null {
  try {
    return realpathSync(path);
  } catch {
    return null;
  }
}

function detectAgentSkillDirs(home: string): readonly string[] {
  const dirs: string[] = [];
  const seen = new Set<string>();
  const add = (target: string): void => {
    if (seen.has(target)) return;
    seen.add(target);
    dirs.push(target);
  };

  const claudeDir = process.env.CLAUDE_CONFIG_DIR || join(home, ".claude");
  if (isDirectory(claudeDir)) add(join(claudeDir, "skills"));

  if (
    isDirectory(join(home, ".gemini", "antigravity")) ||
    isDirectory(join(home, ".gemini", "antigravity-ide")) ||
    isDirectory(join(home, ".gemini", "config", "skills")) ||
    existsSync(join(home, ".gemini", "config", "config.json"))
  ) {
    add(join(home, ".gemini", "config", "skills"));
  }

  const openclawState = process.env.OPENCLAW_STATE_DIR || "";
  if (openclawState !== "" && isDirectory(openclawState)) {
    add(join(openclawState, "skills"));
  } else {
    for (const dir of [process.env.OPENCLAW_HOME || join(home, ".openclaw"), join(home, ".clawdbot"), join(home, ".moltbot")]) {
      if (isDirectory(dir)) add(join(dir, "skills"));
    }
  }

  const hermesDir = process.env.HERMES_HOME || join(home, ".hermes");
  if (isDirectory(hermesDir)) add(join(hermesDir, "skills"));

  if (isDirectory(join(home, ".snowflake", "cortex"))) add(join(home, ".snowflake", "cortex", "skills"));

  if (isDirectory(join(home, ".astrbot"))) add(join(home, ".astrbot", "data", "skills"));

  for (const dot of DOT_HOME_AGENTS) {
    if (isDirectory(join(home, dot))) add(join(home, dot, "skills"));
  }

  return dirs;
}

function listSkills(skillsSource: string): readonly string[] {
  if (!existsSync(join(skillsSource, "ssot", "SKILL.md"))) {
    throw new Error(`ssot skills source ${skillsSource} is missing ssot/SKILL.md`);
  }
  const names = readdirSync(skillsSource)
    .filter((name) => name.startsWith("ssot") && isDirectory(join(skillsSource, name)) && existsSync(join(skillsSource, name, "SKILL.md")))
    .sort();
  if (names.length === 0) throw new Error(`no ssot* skill directories found in ${skillsSource}`);
  return names;
}

function syncFromSource(skillsSource: string): SkillsInstallResult {
  const home = homeDir();
  const names = listSkills(skillsSource);
  const canonical = join(home, ".agents", "skills");
  mkdirSync(canonical, { recursive: true });
  const canonicalReal = realpathSync(canonical);

  for (const name of names) {
    const src = join(skillsSource, name);
    const dst = join(canonical, name);
    const srcReal = realpathSync(src);
    const sameDir = existsSync(dst) && !lstatSync(dst).isSymbolicLink() && safeRealpath(dst) === srcReal;
    if (!sameDir) {
      rmSync(dst, { recursive: true, force: true });
      cpSync(src, dst, { recursive: true });
    }
  }

  const linkedDirs: string[] = [];
  for (const targetDir of detectAgentSkillDirs(home)) {
    mkdirSync(targetDir, { recursive: true });
    if (realpathSync(targetDir) === canonicalReal) continue;
    for (const name of names) {
      const linkPath = join(targetDir, name);
      rmSync(linkPath, { recursive: true, force: true });
      symlinkSync(join(canonical, name), linkPath);
    }
    linkedDirs.push(targetDir);
  }

  return { canonical, count: names.length, linkedDirs };
}

async function readArchive(url: string): Promise<Uint8Array> {
  if (url.startsWith("file://")) return new Uint8Array(readFileSync(fileURLToPath(url)));
  const response = await fetch(url);
  if (!response.ok) throw new Error(`failed to download ${url}: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

function locateSkillsDir(extractDir: string, dirName: "skills" | "skills-zh"): string {
  const direct = join(extractDir, dirName);
  if (existsSync(join(direct, "ssot", "SKILL.md"))) return direct;
  for (const entry of readdirSync(extractDir)) {
    const nested = join(extractDir, entry, dirName);
    if (existsSync(join(nested, "ssot", "SKILL.md"))) return nested;
  }
  throw new Error(`ssot archive is missing ${dirName}/ssot/SKILL.md`);
}

export async function installGlobalSkills(): Promise<SkillsInstallResult> {
  const localSource = process.env.SSOT_SKILLS_SOURCE?.trim() || "";
  if (localSource !== "") return syncFromSource(localSource);
  const dirName = skillsDirName(defaultLocale());
  const archiveUrl = process.env.SSOT_ARCHIVE_URL?.trim() || DEFAULT_ARCHIVE_URL;
  return withTempDir("/tmp/ssot-skills-", async (dir) => {
    const archive = join(dir, "archive.tar.gz");
    const extract = join(dir, "extract");
    mkdirSync(extract, { recursive: true });
    writeFileSync(archive, await readArchive(archiveUrl));
    const unpacked = runSync(["tar", "-xzf", archive, "-C", extract]);
    if (unpacked.code !== 0) throw new Error(`failed to extract ${archiveUrl}: ${unpacked.stderr.toString().trim()}`);
    return { kind: "discard", value: syncFromSource(locateSkillsDir(extract, dirName)) };
  });
}
