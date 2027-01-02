import assert from "node:assert/strict";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import assets from "../../cli/generated/assets.json" with { type: "json" };
import { executable, runSync, which } from "../../cli/src/proc";
import { PLATFORM, programPath } from "../../cli/src/programs";
import { fixtureGitNow } from "../git-scratch";
import { run } from "../process";
import { counted, type Verdict } from "../verdict";

const REPO_ROOT = resolve(import.meta.dirname, "..", "..");
const INSTALL_MJS = join(REPO_ROOT, "install.mjs");
const INSTALL_SH = join(REPO_ROOT, "install.sh");
const SSOT_TS = join(REPO_ROOT, "cli", "ssot.ts");
const SKILLS_DIR = join(REPO_ROOT, "skills");
const SKILLS_ZH_DIR = join(REPO_ROOT, "skills-zh");
const FORBIDDEN_SKILL_SUBDIRS = ["scripts", "native", "tests", "node_modules"] as const;
const EN_SKILL_MD = readFileSync(join(SKILLS_DIR, "ssot", "SKILL.md"), "utf8");
const ZH_SKILL_MD = readFileSync(join(SKILLS_ZH_DIR, "ssot", "SKILL.md"), "utf8");

function cleanLocaleEnv(overrides: Readonly<Record<string, string>>): Record<string, string> {
  return {
    SSOT_LANG: "",
    LC_ALL: "",
    LC_MESSAGES: "",
    LANG: "",
    LANGUAGE: "",
    ...overrides,
  };
}

function repoSkillNames(): readonly string[] {
  return readdirSync(SKILLS_DIR)
    .filter((name) => name.startsWith("ssot") && existsSync(join(SKILLS_DIR, name, "SKILL.md")))
    .sort();
}

function controlledPath(prefixDirs: readonly string[], excludeAdeck: boolean): string {
  const dirs: string[] = [...prefixDirs];
  const seen = new Set<string>(dirs);
  const addTool = (tool: string): void => {
    const found = which(tool);
    if (found === null) return;
    const dir = dirname(found);
    if (excludeAdeck && executable(join(dir, "adeck"))) return;
    if (!seen.has(dir)) {
      seen.add(dir);
      dirs.push(dir);
    }
  };
  for (const dir of [dirname(process.execPath), "/usr/bin", "/bin", "/usr/sbin", "/sbin"]) {
    if (excludeAdeck && executable(join(dir, "adeck"))) continue;
    if (!seen.has(dir)) {
      seen.add(dir);
      dirs.push(dir);
    }
  }
  for (const tool of ["node", "npx", "git", "curl", "tar", "sh"]) addTool(tool);
  return dirs.join(delimiter);
}

interface LocalFixtures {
  readonly releasesUrl: string;
  readonly latestUrl: string;
  readonly archiveUrl: string;
  readonly quintHome: string;
}

function buildLocalFixtures(root: string): LocalFixtures {
  const releasesDir = join(root, "releases");
  const nativeSrc = programPath("native", assets.nativeTag);
  const vdmSrc = programPath("vdm", assets.vdmTag);
  assert.ok(existsSync(nativeSrc), `missing local native program at ${nativeSrc}`);
  assert.ok(existsSync(vdmSrc), `missing local vdm program at ${vdmSrc}`);

  const nativeDstDir = join(releasesDir, assets.nativeTag);
  const vdmDstDir = join(releasesDir, assets.vdmTag);
  mkdirSync(nativeDstDir, { recursive: true });
  mkdirSync(vdmDstDir, { recursive: true });
  symlinkSync(nativeSrc, join(nativeDstDir, `ssot-native-${PLATFORM}`));
  symlinkSync(vdmSrc, join(vdmDstDir, `ssot-vdm-${PLATFORM}`));

  const latestDir = join(root, "latest");
  mkdirSync(latestDir, { recursive: true });
  const launcher = join(latestDir, `ssot-${PLATFORM}`);
  writeFileSync(launcher, `#!/bin/sh\nexec "${process.execPath}" "${SSOT_TS}" "$@"\n`, { mode: 0o755 });

  const archiveStage = join(root, "archive-stage", "SSoT-main");
  mkdirSync(archiveStage, { recursive: true });
  cpSync(SKILLS_DIR, join(archiveStage, "skills"), { recursive: true });
  cpSync(SKILLS_ZH_DIR, join(archiveStage, "skills-zh"), { recursive: true });
  const archivePath = join(root, "ssot-main.tar.gz");
  const packed = runSync(["tar", "-czf", archivePath, "-C", join(root, "archive-stage"), "SSoT-main"]);
  assert.equal(packed.code, 0, `failed to pack local archive: ${packed.stderr.toString()}`);

  const quintHome = process.env.QUINT_HOME?.trim() || join(homedir(), ".quint");
  return {
    releasesUrl: pathToFileURL(releasesDir).href,
    latestUrl: pathToFileURL(latestDir).href,
    archiveUrl: pathToFileURL(archivePath).href,
    quintHome,
  };
}

function assertCanonicalAndLinks(home: string, expectedSkills: readonly string[], agentSkillDirs: readonly string[]): number {
  let checks = 0;
  const canonical = join(home, ".agents", "skills");
  const installedSkills = readdirSync(canonical).filter((name) => name.startsWith("ssot")).sort();
  assert.deepEqual(installedSkills, expectedSkills, `canonical skills mismatch in ${canonical}`);
  checks++;

  for (const name of expectedSkills) {
    assert.ok(existsSync(join(canonical, name, "SKILL.md")), `missing SKILL.md in ${join(canonical, name)}`);
    checks++;
  }

  for (const forbidden of FORBIDDEN_SKILL_SUBDIRS) {
    assert.equal(existsSync(join(canonical, "ssot", forbidden)), false, `forbidden directory ${forbidden} remains in ${join(canonical, "ssot")}`);
    checks++;
  }

  for (const agentDir of agentSkillDirs) {
    for (const name of expectedSkills) {
      const linkPath = join(agentDir, name);
      assert.ok(lstatSync(linkPath).isSymbolicLink(), `${linkPath} must be a symlink`);
      assert.equal(realpathSync(linkPath), realpathSync(join(canonical, name)), `${linkPath} target mismatch: ${readlinkSync(linkPath)}`);
      checks += 2;
    }
  }
  return checks;
}

function verifyPackageJsonContract(): number {
  const pkg = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8")) as Record<string, unknown>;
  assert.equal(typeof pkg.version === "string" && /^\d+\.\d+\.\d+$/.test(pkg.version), true, "root package.json must declare a semver version");
  assert.equal(pkg.name, "ssot", "root package.json name must be ssot");
  assert.equal(pkg.license, "AGPL-3.0-or-later", "root package.json license must be AGPL-3.0-or-later");
  assert.equal(pkg.type, "module", "root package.json type must be module");
  const bin = pkg.bin as Record<string, string>;
  assert.deepEqual(Object.entries(bin), [["ssot-install", "./install.mjs"]], "root package.json must expose single bin ./install.mjs");
  const files = pkg.files as readonly string[];
  assert.ok(Array.isArray(files) && files.includes("skills") && files.includes("skills-zh") && files.includes("CHANGELOG.md"), `root package.json files must include skills, skills-zh, and CHANGELOG.md, got ${JSON.stringify(files)}`);
  assert.deepEqual((pkg.omp as { readonly skills: readonly string[] }).skills, ["./skills"], "omp.skills must point to ./skills");
  assert.deepEqual((pkg.pi as { readonly skills: readonly string[] }).skills, ["./skills"], "pi.skills must point to ./skills");
  return 8;
}

function verifyDocsUpdated(): number {
  const files = [
    "README.md",
    "README.zh-CN.md",
    "skills/ssot/references/setup.md",
    "skills/ssot/references/cli-reference.md",
    "skills-zh/ssot/references/setup.md",
    "skills-zh/ssot/references/cli-reference.md",
  ];
  let checks = 0;
  for (const rel of files) {
    const text = readFileSync(join(REPO_ROOT, rel), "utf8");
    assert.ok(text.includes("npx github:mouriya-s-lab/SSoT"), `${rel} must document zero-arg npx github:mouriya-s-lab/SSoT`);
    assert.equal(text.includes("npx skills add"), false, `${rel} must not contain legacy npx skills add`);
    assert.equal(text.includes("--skill "), false, `${rel} must not contain legacy --skill list`);
    checks += 3;
  }
  return checks;
}

async function verifyNpxZeroArgInstall(root: string, fixtures: LocalFixtures, expectedSkills: readonly string[]): Promise<number> {
  const pkgRepo = join(root, "pkg-repo");
  mkdirSync(pkgRepo, { recursive: true });
  for (const file of ["package.json", "install.mjs", "install.sh"]) cpSync(join(REPO_ROOT, file), join(pkgRepo, file));
  cpSync(SKILLS_DIR, join(pkgRepo, "skills"), { recursive: true });
  cpSync(SKILLS_ZH_DIR, join(pkgRepo, "skills-zh"), { recursive: true });
  for (const args of [["init", "-q"], ["add", "."], ["commit", "-qm", "pkg"]]) {
    const r = fixtureGitNow(pkgRepo, args);
    assert.equal(r.code, 0, `git ${args.join(" ")} failed: ${r.stderr}`);
  }

  const home = join(root, "home-npx");
  const claudeDir = join(home, ".claude");
  const antigravitySkills = join(home, ".gemini", "config", "skills");
  mkdirSync(claudeDir, { recursive: true });
  mkdirSync(antigravitySkills, { recursive: true });
  const npmCache = join(root, "npm-cache");
  mkdirSync(npmCache, { recursive: true });

  const localBin = join(home, ".local", "bin");
  const xdgData = join(home, ".local", "share");
  const res = await run(["npx", "--yes", `git+file://${pkgRepo}`], {
    cwd: root,
    env: {
      ...cleanLocaleEnv({ LC_ALL: "en_US.UTF-8" }),
      HOME: home,
      XDG_DATA_HOME: xdgData,
      QUINT_HOME: fixtures.quintHome,
      PATH: controlledPath([localBin], true),
      SSOT_RELEASE_BASE_URL: fixtures.latestUrl,
      SSOT_RELEASES_URL: fixtures.releasesUrl,
      npm_config_cache: npmCache,
      npm_config_update_notifier: "false",
    },
    timeoutMs: 120_000,
  });
  assert.equal(res.code, 0, `npx zero-arg install failed (${res.code}):\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);

  let checks = 1;
  checks += assertCanonicalAndLinks(home, expectedSkills, [join(claudeDir, "skills"), antigravitySkills]);
  assert.equal(readFileSync(join(home, ".agents", "skills", "ssot", "SKILL.md"), "utf8"), EN_SKILL_MD, "en_US.UTF-8 npx install must install English skills/");
  assert.ok(executable(join(localBin, "ssot")), "installed ~/.local/bin/ssot must be executable");
  assert.ok(executable(join(xdgData, "ssot", "native", assets.nativeTag, `ssot-native-${PLATFORM}`)), "native program must be installed");
  assert.ok(executable(join(xdgData, "ssot", "vdm", assets.vdmTag, `ssot-vdm-${PLATFORM}`)), "vdm program must be installed");
  assert.ok(res.stdout.includes("VDM checker (VDMJ"), `setup stdout should report VDMJ version:\n${res.stdout}`);
  assert.ok(res.stdout.includes("Quint evaluator ->"), `setup stdout should report Quint evaluator:\n${res.stdout}`);
  assert.ok(res.stderr.includes("https://artideck.dev"), `setup stderr should print non-blocking adeck hint:\n${res.stderr}`);

  const homeZh = join(root, "home-local-zh");
  mkdirSync(homeZh, { recursive: true });
  const localBinZh = join(homeZh, ".local", "bin");
  const xdgDataZh = join(homeZh, ".local", "share");
  const zhRes = await run(["sh", join(pkgRepo, "install.sh")], {
    cwd: root,
    env: {
      ...cleanLocaleEnv({ LC_ALL: "zh_CN.UTF-8" }),
      HOME: homeZh,
      XDG_DATA_HOME: xdgDataZh,
      QUINT_HOME: fixtures.quintHome,
      PATH: controlledPath([localBinZh], true),
      SSOT_RELEASE_BASE_URL: fixtures.latestUrl,
      SSOT_RELEASES_URL: fixtures.releasesUrl,
    },
    timeoutMs: 120_000,
  });
  assert.equal(zhRes.code, 0, `local zh_CN.UTF-8 install.sh failed (${zhRes.code}):\nstdout:\n${zhRes.stdout}\nstderr:\n${zhRes.stderr}`);
  assert.equal(readFileSync(join(homeZh, ".agents", "skills", "ssot", "SKILL.md"), "utf8"), ZH_SKILL_MD, "zh_CN.UTF-8 local install.sh must install Chinese skills-zh/");

  const overrideEnRes = await run(["sh", join(pkgRepo, "install.sh")], {
    cwd: root,
    env: {
      ...cleanLocaleEnv({ LC_ALL: "zh_CN.UTF-8", SSOT_LANG: "en" }),
      HOME: homeZh,
      XDG_DATA_HOME: xdgDataZh,
      QUINT_HOME: fixtures.quintHome,
      PATH: controlledPath([localBinZh], true),
      SSOT_RELEASE_BASE_URL: fixtures.latestUrl,
      SSOT_RELEASES_URL: fixtures.releasesUrl,
    },
    timeoutMs: 120_000,
  });
  assert.equal(overrideEnRes.code, 0, `SSOT_LANG=en override failed (${overrideEnRes.code}):\nstdout:\n${overrideEnRes.stdout}\nstderr:\n${overrideEnRes.stderr}`);
  assert.equal(readFileSync(join(homeZh, ".agents", "skills", "ssot", "SKILL.md"), "utf8"), EN_SKILL_MD, "SSOT_LANG=en must override LC_ALL=zh_CN.UTF-8");

  return checks + 11;
}

async function verifyPipedAndStandaloneSetup(root: string, fixtures: LocalFixtures, expectedSkills: readonly string[]): Promise<number> {
  const home = join(root, "home-pipe");
  const emptyCwd = join(root, "empty-cwd");
  mkdirSync(emptyCwd, { recursive: true });
  mkdirSync(join(home, ".gemini", "antigravity"), { recursive: true });

  const legacyRoot = join(home, ".agents", "skills", "ssot");
  mkdirSync(join(legacyRoot, "scripts"), { recursive: true });
  mkdirSync(join(legacyRoot, "native"), { recursive: true });
  mkdirSync(join(legacyRoot, "tests"), { recursive: true });
  mkdirSync(join(legacyRoot, "node_modules", "pkg"), { recursive: true });
  writeFileSync(join(legacyRoot, "scripts", "old.ts"), "export const old = 1;\n");
  writeFileSync(join(legacyRoot, "native", "Cargo.toml"), "[package]\nname = \"old\"\n");
  writeFileSync(join(legacyRoot, "tests", "old.ts"), "export const t = 1;\n");
  writeFileSync(join(legacyRoot, "node_modules", "pkg", "index.js"), "module.exports = 1;\n");

  const localBin = join(home, ".local", "bin");
  const xdgData = join(home, ".local", "share");
  const baseEnv = {
    ...cleanLocaleEnv({ LC_ALL: "en_US.UTF-8" }),
    HOME: home,
    XDG_DATA_HOME: xdgData,
    QUINT_HOME: fixtures.quintHome,
    PATH: controlledPath([localBin], true),
    SSOT_ARCHIVE_URL: fixtures.archiveUrl,
    SSOT_RELEASE_BASE_URL: fixtures.latestUrl,
    SSOT_RELEASES_URL: fixtures.releasesUrl,
  };

  const piped = await run(["sh"], {
    cwd: emptyCwd,
    input: readFileSync(INSTALL_SH, "utf8"),
    env: baseEnv,
    timeoutMs: 120_000,
  });
  assert.equal(piped.code, 0, `piped install.sh failed (${piped.code}):\nstdout:\n${piped.stdout}\nstderr:\n${piped.stderr}`);

  let checks = 1;
  checks += assertCanonicalAndLinks(home, expectedSkills, [join(home, ".gemini", "config", "skills")]);
  assert.equal(readFileSync(join(home, ".agents", "skills", "ssot", "SKILL.md"), "utf8"), EN_SKILL_MD, "piped install.sh under en_US.UTF-8 must install English skills/");
  checks++;

  mkdirSync(join(legacyRoot, "scripts"), { recursive: true });
  mkdirSync(join(legacyRoot, "native"), { recursive: true });
  mkdirSync(join(legacyRoot, "tests"), { recursive: true });
  writeFileSync(join(legacyRoot, "scripts", "old2.ts"), "export const old2 = 1;\n");
  writeFileSync(join(legacyRoot, "native", "Cargo.toml"), "[package]\nname = \"old2\"\n");
  writeFileSync(join(legacyRoot, "tests", "old2.ts"), "export const t2 = 1;\n");

  mkdirSync(join(home, ".hermes"), { recursive: true });
  mkdirSync(join(home, ".continue"), { recursive: true });
  mkdirSync(join(home, ".openclaw"), { recursive: true });
  mkdirSync(join(home, ".snowflake", "cortex"), { recursive: true });
  mkdirSync(join(home, ".astrbot"), { recursive: true });

  const standaloneZh = await run([join(localBin, "ssot"), "setup"], {
    cwd: emptyCwd,
    env: { ...baseEnv, ...cleanLocaleEnv({ LC_ALL: "zh_CN.UTF-8" }) },
    timeoutMs: 120_000,
  });
  assert.equal(standaloneZh.code, 0, `standalone ssot setup (zh) failed (${standaloneZh.code}):\nstdout:\n${standaloneZh.stdout}\nstderr:\n${standaloneZh.stderr}`);
  assert.equal(readFileSync(join(home, ".agents", "skills", "ssot", "SKILL.md"), "utf8"), ZH_SKILL_MD, "standalone ssot setup under zh_CN.UTF-8 must install Chinese skills-zh/");
  checks += 2;

  const standaloneOverride = await run([join(localBin, "ssot"), "setup"], {
    cwd: emptyCwd,
    env: { ...baseEnv, ...cleanLocaleEnv({ LC_ALL: "en_US.UTF-8", SSOT_LANG: "zh" }) },
    timeoutMs: 120_000,
  });
  assert.equal(standaloneOverride.code, 0, `standalone ssot setup (SSOT_LANG=zh) failed (${standaloneOverride.code}):\nstdout:\n${standaloneOverride.stdout}\nstderr:\n${standaloneOverride.stderr}`);
  assert.equal(readFileSync(join(home, ".agents", "skills", "ssot", "SKILL.md"), "utf8"), ZH_SKILL_MD, "SSOT_LANG=zh must override LC_ALL=en_US.UTF-8 in ssot setup");
  checks += 2;

  checks += assertCanonicalAndLinks(home, expectedSkills, [
    join(home, ".gemini", "config", "skills"),
    join(home, ".hermes", "skills"),
    join(home, ".continue", "skills"),
    join(home, ".openclaw", "skills"),
    join(home, ".snowflake", "cortex", "skills"),
    join(home, ".astrbot", "data", "skills"),
  ]);
  return checks;
}

async function verifyArgumentRejection(root: string): Promise<number> {
  const cases: readonly { readonly label: string; readonly cmd: readonly string[]; readonly stream: "stdout" | "stderr" }[] = [
    { label: "install.mjs", cmd: ["node", INSTALL_MJS, "foo"], stream: "stderr" },
    { label: "install.sh", cmd: ["sh", INSTALL_SH, "--skill", "ssot"], stream: "stderr" },
    { label: "ssot setup", cmd: [process.execPath, SSOT_TS, "setup", "extra"], stream: "stdout" },
  ];
  let checks = 0;
  for (const tc of cases) {
    const home = join(root, `home-reject-${checks}`);
    mkdirSync(home, { recursive: true });
    const res = await run(tc.cmd, {
      cwd: root,
      env: { HOME: home, PATH: controlledPath([], false) },
      timeoutMs: 30_000,
    });
    assert.equal(res.code, 2, `${tc.label} with extra args expected exit 2, got ${res.code}\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    const out = tc.stream === "stderr" ? res.stderr : res.stdout;
    assert.ok(out.toLowerCase().includes("usage error:"), `${tc.label} expected usage error in ${tc.stream}, got:\n${out}`);
    assert.equal(existsSync(join(home, ".agents")), false, `${tc.label} must not create ~/.agents on exit 2`);
    assert.equal(existsSync(join(home, ".local")), false, `${tc.label} must not create ~/.local on exit 2`);
    assert.deepEqual(
      readdirSync(home).filter((entry) => entry !== "Library"),
      [],
      `${tc.label} must not write anything into HOME on exit 2`,
    );
    checks += 5;
  }
  return checks;
}

async function verifyPathShadowing(root: string, fixtures: LocalFixtures): Promise<number> {
  const home = join(root, "home-shadow");
  const localBin = join(home, ".local", "bin");
  const shadowBin = join(root, "shadow-bin");
  mkdirSync(localBin, { recursive: true });
  mkdirSync(shadowBin, { recursive: true });
  writeFileSync(join(localBin, "ssot"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  writeFileSync(join(shadowBin, "ssot"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });

  const res = await run([process.execPath, SSOT_TS, "setup"], {
    cwd: root,
    env: {
      HOME: home,
      XDG_DATA_HOME: join(home, ".local", "share"),
      QUINT_HOME: fixtures.quintHome,
      PATH: controlledPath([shadowBin, localBin], true),
      SSOT_SKILLS_SOURCE: SKILLS_DIR,
      SSOT_RELEASES_URL: fixtures.releasesUrl,
    },
    timeoutMs: 120_000,
  });
  assert.equal(res.code, 1, `PATH shadowing expected exit 1, got ${res.code}\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
  assert.ok(res.stderr.includes(join(shadowBin, "ssot")), `stderr should name shadowing binary:\n${res.stderr}`);
  assert.ok(res.stderr.includes(join(localBin, "ssot")), `stderr should name expected installed binary:\n${res.stderr}`);
  return 3;
}

export async function verifyInstaller(): Promise<Verdict> {
  return counted(async () => {
    const expectedSkills = repoSkillNames();
    assert.equal(expectedSkills.length, 20, `expected 20 skills under skills/, found ${expectedSkills.length}`);
    const root = mkdtempSync("/tmp/ssot-installer-test-");
    try {
      const fixtures = buildLocalFixtures(root);
      let checks = 1;
      checks += verifyPackageJsonContract();
      checks += verifyDocsUpdated();
      checks += await verifyNpxZeroArgInstall(root, fixtures, expectedSkills);
      checks += await verifyPipedAndStandaloneSetup(root, fixtures, expectedSkills);
      checks += await verifyArgumentRejection(root);
      checks += await verifyPathShadowing(root, fixtures);
      return checks;
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
