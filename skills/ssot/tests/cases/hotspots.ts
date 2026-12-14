import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { HotspotReport } from "../../scripts/src/hotspots";

const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");

function gitExec(cwd: string, args: readonly string[], date?: string): string {
  const r = Bun.spawnSync(["git", "-C", cwd, ...args], {
    stdout: "pipe",
    stderr: "pipe",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.com",
      ...(date === undefined ? {} : { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }),
    },
  });
  assert.equal(r.exitCode, 0, `git ${args.join(" ")} failed: ${r.stderr.toString()}`);
  return r.stdout.toString().trim();
}

async function runHotspots(args: readonly string[]): Promise<{ readonly code: number; readonly report: HotspotReport }> {
  const proc = Bun.spawn(["bun", SSOT, "hotspots", ...args], {
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, SSOT_GH_DISABLED: "1" },
  });
  const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  assert.equal(stderr.trim(), "", `unexpected stderr: ${stderr}`);
  return { code, report: JSON.parse(stdout) as HotspotReport };
}

function failureMessage(report: HotspotReport): string {
  switch (report.kind) {
    case "failed": return report.message;
    case "ok": return "";
    default: return assertNeverReport(report);
  }
}

function assertNeverReport(value: never): never {
  throw new Error(`Unexpected report: ${JSON.stringify(value)}`);
}

function stallingGitDir(root: string): string {
  const realGit = Bun.which("git");
  assert.ok(realGit, "git is not on PATH");
  const bin = join(root, "bin");
  mkdirSync(bin);
  const wrapper = join(bin, "git");
  writeFileSync(
    wrapper,
    [
      "#!/bin/sh",
      "for arg in \"$@\"; do",
      `  if [ "$arg" = log ]; then exec perl -e 'sleep 60; exec @ARGV' "${realGit}" "$@"; fi`,
      "done",
      `exec "${realGit}" "$@"`,
      "",
    ].join("\n"),
  );
  chmodSync(wrapper, 0o755);
  return bin;
}

function findGitLog(repo: string): number | null {
  const ps = Bun.spawnSync(["ps", "-Ao", "pid=,command="], { stdout: "pipe", stderr: "pipe" });
  for (const line of ps.stdout.toString().split("\n")) {
    const m = /^\s*(\d+)\s+(.*)$/.exec(line);
    if (m && m[2]!.includes(repo) && m[2]!.includes(" log ") && m[2]!.includes("perl")) return Number(m[1]);
  }
  return null;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    if (e instanceof Error && "code" in e && e.code === "ESRCH") return false;
    throw e;
  }
}

async function until<T>(deadlineMs: number, probe: () => T | null): Promise<T | null> {
  const end = performance.now() + deadlineMs;
  while (performance.now() < end) {
    const found = probe();
    if (found !== null) return found;
    await Bun.sleep(50);
  }
  return probe();
}

async function interruptDuringLog(repo: string, bin: string, signal: "SIGINT" | "SIGTERM", expected: number): Promise<void> {
  const proc = Bun.spawn(["bun", SSOT, "hotspots", repo], {
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, SSOT_GH_DISABLED: "1", PATH: `${bin}:${process.env.PATH ?? ""}` },
  });
  const stdout = new Response(proc.stdout).text();
  const gitPid = await until(15_000, () => findGitLog(repo));
  try {
    assert.ok(gitPid !== null, `git log never started before ${signal}`);
    process.kill(proc.pid, signal);
    const exited = await Promise.race([proc.exited.then((code) => ({ kind: "exited" as const, code })), Bun.sleep(5_000).then(() => ({ kind: "hung" as const }))]);
    assert.equal(exited.kind, "exited", `hotspots kept running 5 s after ${signal} while git log was running`);
    if (exited.kind === "exited") assert.equal(exited.code, expected, `${signal} during git log must exit with ${expected}`);
    assert.equal((await stdout).trim(), "", `${signal} during git log must not print a report`);
    assert.ok(await until(2_000, () => (isAlive(gitPid) ? null : true)), `git log child survived ${signal}`);
  } finally {
    if (isAlive(proc.pid)) proc.kill("SIGKILL");
    if (gitPid !== null && isAlive(gitPid)) process.kill(gitPid, "SIGKILL");
  }
}

function createMergeSubjectHistory(repo: string): void {
  const commit = (subject: string) => {
    gitExec(repo, ["add", "-A"]);
    gitExec(repo, ["commit", "-m", subject]);
  };
  gitExec(repo, ["init", "-b", "main"]);
  writeFileSync(join(repo, "base.ts"), "base\n");
  commit("chore: base");
  const merges: readonly (readonly [string, string, string, string])[] = [
    ["dev", "page.ts", "Merge branch 'dev' into fix/layout", ""],
    ["remote-dev", "widget.ts", "Merge remote-tracking branch 'origin/dev' into fix/layout", ""],
    ["pulled-dev", "banner.ts", "Merge branch 'dev' of https://github.com/org/repo into fix/layout", ""],
    ["release", "badge.ts", "Merge tag 'v1.0' into fix/layout", ""],
    ["fix/layout", "header.ts", "Merge branch 'fix/layout' into dev", ""],
    ["pr-12", "footer.ts", "Merge pull request #12 from org/fix-crash", ""],
    ["tail", "toast.ts", "Merge branch 'tail' into main: fix crash", ""],
    ["docs", "notes.ts", "Merge branch 'docs' into fix/layout", "Fixes the stale notes cache"],
  ];
  for (const [branch, file, subject, body] of merges) {
    gitExec(repo, ["checkout", "-b", branch, "main"]);
    writeFileSync(join(repo, file), `${file}\n`);
    commit(`Add ${file.replace(".ts", "")} module`);
    gitExec(repo, ["checkout", "main"]);
    gitExec(repo, ["merge", "--no-ff", branch, "-m", subject, ...(body === "" ? [] : ["-m", body])]);
  }
}

const finalPath = "src/core/final.ts";
const patchPath = "src/patch.ts";

function createRenameHistory(repo: string): string {
  const commit = (subject: string) => {
    gitExec(repo, ["add", "-A"]);
    gitExec(repo, ["commit", "-m", subject]);
  };
  const lines = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`);
  const writeLines = (file: string) => writeFileSync(join(repo, file), `${lines.join("\n")}\n`);
  gitExec(repo, ["init", "-b", "main"]);
  mkdirSync(join(repo, "src"));
  writeLines("src/old.ts");
  commit("feat: add old");
  for (let n = 1; n <= 3; n++) {
    lines[n - 1] = `fixed ${n}`;
    writeLines("src/old.ts");
    commit(`fix(core): race condition attempt ${n} (#50)`);
  }
  gitExec(repo, ["mv", "src/old.ts", "src/renamed.ts"]);
  commit("refactor: rename old");
  mkdirSync(join(repo, "src/core"));
  gitExec(repo, ["mv", "src/renamed.ts", finalPath]);
  lines[9] = "line 10 moved";
  writeLines(finalPath);
  commit("refactor: move to core");

  gitExec(repo, ["checkout", "-b", "bugfix"]);
  lines[8] = "line 9 wip";
  writeLines(finalPath);
  writeFileSync(join(repo, patchPath), "patch 1\npatch 2\n");
  commit("wip");
  gitExec(repo, ["checkout", "main"]);
  writeFileSync(join(repo, "README.md"), "readme\n");
  commit("docs: add readme");
  gitExec(repo, ["merge", "--no-ff", "bugfix", "-m", "fix(core): prevent crash on restart (#77)"]);
  return gitExec(repo, ["rev-parse", "--short=7", "HEAD"]);
}

function createParallelRenameHistory(repo: string): void {
  const commit = (subject: string) => {
    gitExec(repo, ["add", "-A"]);
    gitExec(repo, ["commit", "-m", subject]);
  };
  const write = (file: string, lines: readonly string[]) => writeFileSync(join(repo, file), `${lines.join("\n")}\n`);
  gitExec(repo, ["init", "-b", "main"]);
  write("a.ts", ["1", "2", "3", "4", "5"]);
  commit("feat: add a (#57)");
  write("a.ts", ["1", "2", "3", "4", "5", "6"]);
  commit("fix: a (#58)");
  gitExec(repo, ["checkout", "-b", "side"]);
  write("a.ts", ["0", "1", "2", "3", "4", "5", "6"]);
  commit("fix: side first (#60)");
  write("a.ts", ["0", "1", "2", "3", "4", "5", "6", "7"]);
  commit("fix: side second (#60)");
  gitExec(repo, ["checkout", "main"]);
  gitExec(repo, ["mv", "a.ts", "b.ts"]);
  commit("refactor: rename (#59)");
  gitExec(repo, ["merge", "--no-ff", "side", "-m", "fix: merge side (#61)"]);
}

function createScopedGapHistory(repo: string): void {
  const commit = (subject: string) => {
    gitExec(repo, ["add", "-A"]);
    gitExec(repo, ["commit", "-m", subject]);
  };
  gitExec(repo, ["init", "-b", "main"]);
  mkdirSync(join(repo, "src"));
  writeFileSync(join(repo, "src", "a.ts"), "1\n2\n3\n4\n");
  commit("feat: add a (#1)");
  writeFileSync(join(repo, "src", "a.ts"), "1\n2\n3\n4\n5\n");
  commit("fix: a (#2)");
  writeFileSync(join(repo, "README.md"), "readme\n");
  commit("docs: readme");
  gitExec(repo, ["mv", "src/a.ts", "src/b.ts"]);
  commit("refactor: move (#3)");
}

function createScopedMergeHistory(repo: string): void {
  const commit = (subject: string) => {
    gitExec(repo, ["add", "-A"]);
    gitExec(repo, ["commit", "-m", subject]);
  };
  const lines = Array.from({ length: 20 }, (_, i) => String(i + 1));
  gitExec(repo, ["init", "-b", "main"]);
  mkdirSync(join(repo, "lib"));
  writeFileSync(join(repo, "lib", "a.ts"), `${lines.join("\n")}\n`);
  commit("chore: base");
  gitExec(repo, ["checkout", "-b", "side"]);
  writeFileSync(join(repo, "lib", "a.ts"), `${[...lines, "21"].join("\n")}\n`);
  commit("fix: side (#2)");
  gitExec(repo, ["checkout", "main"]);
  mkdirSync(join(repo, "src"));
  gitExec(repo, ["mv", "lib/a.ts", "src/a.ts"]);
  commit("refactor: move (#5)");
  gitExec(repo, ["merge", "--no-ff", "side", "-m", "fix: merge side (#6)"]);
}

function createDeadRouteHistory(repo: string): void {
  const commit = (subject: string) => {
    gitExec(repo, ["add", "-A"]);
    gitExec(repo, ["commit", "-m", subject]);
  };
  const lines = Array.from({ length: 100 }, (_, i) => String(i + 1));
  gitExec(repo, ["init", "-b", "main"]);
  writeFileSync(join(repo, "a.ts"), `${lines.join("\n")}\n`);
  commit("feat: add a (#1)");
  lines[5] = "v6";
  writeFileSync(join(repo, "a.ts"), `${lines.join("\n")}\n`);
  commit("fix: trunk (#2)");
  const fork = gitExec(repo, ["rev-parse", "HEAD"]);
  for (const route of [1, 2]) {
    gitExec(repo, ["checkout", "-b", `dead${route}`, fork]);
    gitExec(repo, ["mv", "a.ts", `lost${route}.ts`]);
    commit(`refactor: rename to lost${route} (#${route * 10})`);
    gitExec(repo, ["rm", "-q", `lost${route}.ts`]);
    commit(`chore: retire lost${route} (#${route * 10 + 1})`);
  }
  gitExec(repo, ["checkout", "main"]);
  gitExec(repo, ["mv", "a.ts", "b.ts"]);
  commit("refactor: rename to b (#3)");
  gitExec(repo, ["merge", "--no-ff", "-s", "ours", "dead1", "dead2", "-m", "chore: merge discarded routes (#4)"]);
}

function createHiddenMergeHistory(repo: string): void {
  const lines = Array.from({ length: 20 }, (_, i) => String(i + 1));
  gitExec(repo, ["init", "-b", "main"]);
  mkdirSync(join(repo, "src"));
  writeFileSync(join(repo, "src", "a.ts"), `${lines.join("\n")}\n`);
  gitExec(repo, ["add", "-A"]);
  gitExec(repo, ["commit", "-m", "chore: initial tree"], "2020-01-01T12:00:00Z");
  gitExec(repo, ["checkout", "-b", "side"]);
  writeFileSync(join(repo, "src", "a.ts"), `${[...lines, "21"].join("\n")}\n`);
  gitExec(repo, ["add", "-A"]);
  gitExec(repo, ["commit", "-m", "wip: change a"], "2020-01-02T12:00:00Z");
  gitExec(repo, ["checkout", "main"]);
  gitExec(repo, ["merge", "--no-ff", "side", "-m", "fix: x (#9)"], "2020-01-04T12:00:00Z");
}

function createEvilMergeHistory(repo: string): void {
  const commit = (subject: string) => {
    gitExec(repo, ["add", "-A"]);
    gitExec(repo, ["commit", "-m", subject]);
  };
  gitExec(repo, ["init", "-b", "main"]);
  writeFileSync(join(repo, "doc"), "base\n");
  commit("chore: base");
  gitExec(repo, ["checkout", "-b", "side"]);
  mkdirSync(join(repo, "src", "mod"), { recursive: true });
  writeFileSync(join(repo, "src", "mod", "a.ts"), "a\n");
  writeFileSync(join(repo, "src", "mod", "b.ts"), "b\n");
  commit("feat: side creates both (#2)");
  gitExec(repo, ["checkout", "main"]);
  writeFileSync(join(repo, "doc"), "base\nmain\n");
  commit("docs: main outside scope (#3)");
  gitExec(repo, ["merge", "--no-ff", "--no-commit", "side"]);
  writeFileSync(join(repo, "src", "mod", "a.ts"), "a\nmerge\n");
  commit("fix: merge (#6)");
}

export async function verifyHotspotsCommand(): Promise<number> {
  const repo = mkdtempSync("/tmp/ssot-hotspots-test-");
  try {
    gitExec(repo, ["init"]);
    mkdirSync(join(repo, "src", "checkout"), { recursive: true });
    mkdirSync(join(repo, "src", "catalog"), { recursive: true });

    // Commit 1: initial baseline + lockfile + legacy file that will later be deleted
    writeFileSync(join(repo, "src", "checkout", "fulfillment.ts"), "export const fulfill = () => 1;\n");
    writeFileSync(join(repo, "src", "checkout", "inventory.ts"), "export const reserve = () => 1;\n");
    writeFileSync(join(repo, "src", "catalog", "products.ts"), "export const list = () => [];\n");
    writeFileSync(join(repo, "src", "checkout", "legacy.ts"), "export const old = 1;\n");
    writeFileSync(join(repo, "package-lock.json"), "{}\n");
    gitExec(repo, ["add", "."]);
    gitExec(repo, ["commit", "-m", "feat: initial checkout and catalog"]);

    // Commit 2: fix #42 touching both fulfillment.ts and inventory.ts
    writeFileSync(join(repo, "src", "checkout", "fulfillment.ts"), "export const fulfill = () => 2;\nexport const release = () => true;\n");
    writeFileSync(join(repo, "src", "checkout", "inventory.ts"), "export const reserve = () => 2;\nexport const rejectReleased = true;\n");
    writeFileSync(join(repo, "package-lock.json"), "{\"lockfileVersion\":3}\n");
    gitExec(repo, ["add", "."]);
    gitExec(repo, ["commit", "-m", "fix(checkout): reject late reserve after release (#42)\n\nLate in-flight reserve locked released item."]);

    // Commit 3: fix #108 touching fulfillment.ts and inventory.ts again
    writeFileSync(join(repo, "src", "checkout", "fulfillment.ts"), "export const fulfill = () => 3;\nexport const recoverCrash = () => true;\n");
    writeFileSync(join(repo, "src", "checkout", "inventory.ts"), "export const reserve = () => 3;\n");
    gitExec(repo, ["add", "."]);
    gitExec(repo, ["commit", "-m", "fix(checkout): handle crash before cancel anchor (Fixes #108)"]);

    // Commit 4: another fix on fulfillment.ts for #42 + remove legacy.ts
    writeFileSync(join(repo, "src", "checkout", "fulfillment.ts"), "export const fulfill = () => 4;\nexport const writeOnce = () => true;\n");
    rmSync(join(repo, "src", "checkout", "legacy.ts"));
    gitExec(repo, ["add", "-A"]);
    gitExec(repo, ["commit", "-m", "fix(checkout): prevent duplicate outcome write (#42)"]);

    writeFileSync(join(repo, "src", "catalog", "products.ts"), "export const list = (cat?: string) => (cat ? [cat] : []);\n");
    gitExec(repo, ["add", "."]);
    gitExec(repo, ["commit", "-m", "feat(catalog): add category filter (Closes #200)\n\nResolves #200 by resolving category path and closing drawer."]);

    // 1. 全仓热点分析：文件榜单、模块榜单、协同改动、热点 commit、反推 issue
    const full = await runHotspots([repo, "--top", "5"]);
    assert.equal(full.code, 0);
    assert.equal(full.report.kind, "ok");
    assert.equal(full.report.totalCommits, 5);
    assert.equal(full.report.totalFixCommits, 3);

    // 锁文件与已删除文件不进入当前热点
    assert.equal(full.report.files.some((f) => f.file === "package-lock.json"), false);
    assert.equal(full.report.files.some((f) => f.file.endsWith("legacy.ts")), false);

    // 改动最多的前两名是 fulfillment.ts（4 次提交，3 次修复）与 inventory.ts（3 次提交，2 次修复）
    assert.equal(full.report.files[0]?.file, "src/checkout/fulfillment.ts");
    assert.equal(full.report.files[0]?.commits, 4);
    assert.equal(full.report.files[0]?.fixCommits, 3);
    assert.deepEqual(full.report.files[0]?.issueRefs, [42, 108]);

    assert.equal(full.report.files[1]?.file, "src/checkout/inventory.ts");
    assert.equal(full.report.files[1]?.commits, 3);
    assert.equal(full.report.files[1]?.fixCommits, 2);
    assert.deepEqual(full.report.files[1]?.issueRefs, [42, 108]);

    // 模块热点第一名是 src/checkout
    assert.equal(full.report.modules[0]?.module, "src/checkout");
    assert.equal(full.report.modules[0]?.fixCommits, 3);

    // 协同改动热点识别出 fulfillment.ts 与 inventory.ts 共改 3 次（其中修复 2 次）
    const pair = full.report.coChanges.find(
      (p) => p.fileA === "src/checkout/fulfillment.ts" && p.fileB === "src/checkout/inventory.ts",
    );
    assert.notEqual(pair, undefined);
    assert.equal(pair?.sharedCommits, 3);
    assert.equal(pair?.sharedFixCommits, 2);

    // 反推到 issue：#42 与 #108
    const issue42 = full.report.issues.find((i) => i.number === 42);
    assert.notEqual(issue42, undefined);
    assert.equal(issue42?.commits.length, 2);
    assert.deepEqual(issue42?.hotspotFiles, ["src/checkout/fulfillment.ts", "src/checkout/inventory.ts"]);

    const issue108 = full.report.issues.find((i) => i.number === 108);
    assert.notEqual(issue108, undefined);
    assert.equal(issue108?.commits.length, 1);

    // 2. 子目录 scope 过滤：只看 src/catalog（带 Closes/Resolves 的普通 feat 不算修复提交，但仍关联 issue）
    const scoped = await runHotspots([join(repo, "src", "catalog")]);
    assert.equal(scoped.code, 0);
    assert.equal(scoped.report.kind, "ok");
    assert.equal(scoped.report.scope, "src/catalog");
    assert.equal(scoped.report.totalCommits, 2);
    assert.equal(scoped.report.totalFixCommits, 0);
    assert.deepEqual(scoped.report.files.map((f) => f.file), ["src/catalog/products.ts"]);
    assert.equal(scoped.report.files[0]?.fixCommits, 0);
    assert.deepEqual(scoped.report.files[0]?.issueRefs, [200]);

    // 3. 非法参数与不存在路径
    const badOpt = await runHotspots([repo, "--top", "0"]);
    assert.equal(badOpt.code, 2);
    assert.equal(badOpt.report.kind, "failed");

    for (const flag of ["--top", "--since"]) {
      const missing = await runHotspots([repo, flag]);
      assert.equal(missing.code, 2, `${flag} without a value must exit with code 2`);
      assert.equal(missing.report.kind, "failed", `${flag} without a value must return a failed JSON report`);
      const message = failureMessage(missing.report);
      assert.ok(message.includes(flag) && message.includes("值") && !message.includes("未知"), `${flag} without a value must say the option needs a value: ${message}`);
    }

    const absent = await runHotspots([join(repo, "no-such-path")]);
    assert.equal(absent.code, 2, "a nonexistent path must exit with code 2");
    assert.equal(absent.report.kind, "failed", "a nonexistent path must return a failed JSON report");
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
  const history = mkdtempSync("/tmp/ssot-hotspots-test-");
  try {
    const mergeHash = createRenameHistory(history);
    const full = await runHotspots([history]);
    assert.equal(full.code, 0, "whole-repo rename analysis failed");
    assert.equal(full.report.kind, "ok", "whole-repo rename analysis did not return an ok report");
    const final = full.report.files.find((f) => f.file === finalPath);
    const patch = full.report.files.find((f) => f.file === patchPath);
    assert.ok(final, "whole-repo report omitted src/core/final.ts");
    assert.ok(patch, "whole-repo report omitted src/patch.ts");
    assert.equal(final.commits, 7, "final.ts did not inherit all seven non-merge commits across both renames");
    assert.ok(!full.report.files.some((f) => ["src/old.ts", "src/renamed.ts"].includes(f.file)), "obsolete rename paths appeared in files");
    const issue50 = full.report.issues.find((i) => i.number === 50);
    assert.deepEqual(issue50?.hotspotFiles, [finalPath], "issue 50 did not follow the rename chain");
    assert.equal(issue50?.commits.length, 3, "issue 50 lost its three pre-rename fix commits");

    assert.equal(full.report.totalFixCommits, 4, "whole-repo fix count must include the merge fix");
    assert.equal(final.fixCommits, 4, "final.ts must include three historical fixes and the merge fix");
    assert.deepEqual(final.issueRefs, [50, 77], "final.ts must reference both the historical and merge issues");
    assert.equal(patch.fixCommits, 1, "patch.ts did not receive the merge fix");
    assert.deepEqual(patch.issueRefs, [77], "patch.ts did not receive the merge issue");
    const issue77 = full.report.issues.find((i) => i.number === 77);
    assert.deepEqual(issue77?.commits, [mergeHash], "issue 77 must identify the merge commit itself");
    assert.deepEqual(issue77?.hotspotFiles.slice().sort(), [finalPath, patchPath], "issue 77 must identify both files in the first-parent diff");

    assert.equal(full.report.totalCommits, 8, "whole-repo commit count must include each non-merge commit once");
    assert.deepEqual([final.added, final.deleted, final.churn], [15, 5, 20], "final.ts line totals must exclude pure rename and merge churn");
    assert.deepEqual([patch.commits, patch.added, patch.deleted, patch.churn], [1, 2, 0, 2], "patch.ts commits and churn must count the branch change only once");

    const scoped = await runHotspots([join(history, "src")]);
    assert.equal(scoped.code, 0, "src-scoped rename analysis failed");
    assert.equal(scoped.report.kind, "ok", "src-scoped rename analysis did not return an ok report");
    assert.equal(scoped.report.totalCommits, 7, "src scope must exclude the docs-only commit and the merge");
    const scopedFiles = scoped.report.files;
    for (const expected of [final, patch]) {
      const file = scopedFiles.find((f) => f.file === expected.file);
      assert.ok(file, `src scope omitted ${expected.file}`);
      for (const key of ["commits", "fixCommits", "added", "deleted", "churn", "issueRefs"] as const) {
        assert.deepEqual(file[key], expected[key], `src scope changed ${expected.file} ${key}`);
      }
    }

    const invalid = await runHotspots([history, "--since", "not-a-date"]);
    assert.equal(invalid.code, 2, "invalid --since must exit with code 2");
    assert.equal(invalid.report.kind, "failed", "invalid --since must return a failed JSON report");

    for (const date of ["2 weeks ago", "2000-01-01"]) {
      const since = await runHotspots([history, "--since", date]);
      assert.equal(since.code, 0, `valid --since '${date}' was rejected`);
      assert.equal(since.report.kind, "ok", `valid --since '${date}' did not return an ok report`);
      assert.equal(since.report.totalCommits, full.report.totalCommits, `--since '${date}' dropped fixture commits`);
    }
  } finally {
    rmSync(history, { recursive: true, force: true });
  }
  const parallel = mkdtempSync("/tmp/ssot-hotspots-test-");
  try {
    createParallelRenameHistory(parallel);
    const result = await runHotspots([parallel]);
    assert.equal(result.code, 0, "parallel rename analysis failed");
    assert.equal(result.report.kind, "ok", "parallel rename analysis did not return an ok report");
    assert.equal(result.report.totalCommits, 5, "side-branch commits on the pre-rename path must count");
    const renamed = result.report.files.find((f) => f.file === "b.ts");
    assert.ok(renamed, "parallel rename report omitted b.ts");
    assert.deepEqual([renamed.commits, renamed.fixCommits, renamed.issueRefs], [5, 4, [57, 58, 59, 60, 61]], "b.ts must inherit the side branch edits made to a.ts");
    assert.ok(!result.report.files.some((f) => f.file === "a.ts"), "the pre-rename path must not appear");
    assert.deepEqual(result.report.issues.find((i) => i.number === 60)?.hotspotFiles, ["b.ts"], "issue 60 must point at the renamed file");
  } finally {
    rmSync(parallel, { recursive: true, force: true });
  }
  const gap = mkdtempSync("/tmp/ssot-hotspots-test-");
  try {
    createScopedGapHistory(gap);
    const result = await runHotspots([join(gap, "src")]);
    assert.equal(result.code, 0, "scoped rename analysis failed");
    assert.equal(result.report.kind, "ok", "scoped rename analysis did not return an ok report");
    assert.equal(result.report.totalCommits, 3, "scoped history must keep commits made before an out-of-scope commit");
    const moved = result.report.files.find((f) => f.file === "src/b.ts");
    assert.ok(moved, "scoped report omitted src/b.ts");
    assert.deepEqual([moved.commits, moved.fixCommits, moved.issueRefs], [3, 1, [1, 2, 3]], "src/b.ts must inherit history across an out-of-scope commit");
  } finally {
    rmSync(gap, { recursive: true, force: true });
  }
  const scopedMerge = mkdtempSync("/tmp/ssot-hotspots-test-");
  try {
    createScopedMergeHistory(scopedMerge);
    for (const args of [[join(scopedMerge, "src")], [join(scopedMerge, "src"), "--since", "2000-01-01"]]) {
      const result = await runHotspots(args);
      assert.equal(result.code, 0, `scoped merge analysis failed for ${args.join(" ")}`);
      assert.equal(result.report.kind, "ok", `scoped merge analysis did not return an ok report for ${args.join(" ")}`);
      assert.deepEqual([result.report.totalCommits, result.report.totalFixCommits], [1, 1], `a scoped merge must count as a fix only, not as a commit (${args.join(" ")})`);
      const file = result.report.files.find((f) => f.file === "src/a.ts");
      assert.ok(file, "scoped merge report omitted src/a.ts");
      assert.deepEqual([file.commits, file.fixCommits, file.churn, file.issueRefs], [1, 1, 20, [5, 6]], `a scoped merge must not add commits or churn (${args.join(" ")})`);
    }
  } finally {
    rmSync(scopedMerge, { recursive: true, force: true });
  }
  const deadRoutes = mkdtempSync("/tmp/ssot-hotspots-test-");
  try {
    createDeadRouteHistory(deadRoutes);
    const result = await runHotspots([deadRoutes]);
    assert.equal(result.code, 0, "dead route analysis failed");
    assert.equal(result.report.kind, "ok", "dead route analysis did not return an ok report");
    assert.equal(result.report.totalCommits, 3, "commits before a fork must follow the route that reaches HEAD");
    const file = result.report.files.find((f) => f.file === "b.ts");
    assert.ok(file, "dead route report omitted b.ts");
    assert.deepEqual([file.commits, file.fixCommits, file.churn, file.issueRefs], [3, 1, 102, [1, 2, 3]], "b.ts must inherit history when earlier routes end in deleted files");
  } finally {
    rmSync(deadRoutes, { recursive: true, force: true });
  }
  const hiddenMerge = mkdtempSync("/tmp/ssot-hotspots-test-");
  try {
    createHiddenMergeHistory(hiddenMerge);
    const args = [join(hiddenMerge, "src"), "--since", "2020-01-02T00:00:00Z"];
    const result = await runHotspots(args);
    assert.equal(result.code, 0, "hidden merge analysis failed");
    assert.equal(result.report.kind, "ok", "hidden merge analysis did not return an ok report");
    assert.deepEqual([result.report.totalCommits, result.report.totalFixCommits], [1, 1], "a merge identical to its side parent inside the scope must stay in a --since window");
    const file = result.report.files.find((f) => f.file === "src/a.ts");
    assert.ok(file, "hidden merge report omitted src/a.ts");
    assert.deepEqual([file.commits, file.fixCommits, file.churn, file.issueRefs], [1, 1, 1, [9]], `src/a.ts must keep the merge fix and #9 (${args.join(" ")})`);
  } finally {
    rmSync(hiddenMerge, { recursive: true, force: true });
  }
  const evilMerge = mkdtempSync("/tmp/ssot-hotspots-test-");
  try {
    createEvilMergeHistory(evilMerge);
    const result = await runHotspots([join(evilMerge, "src")]);
    assert.equal(result.code, 0, "evil merge analysis failed");
    assert.equal(result.report.kind, "ok", "evil merge analysis did not return an ok report");
    assert.deepEqual([result.report.totalCommits, result.report.totalFixCommits], [1, 1], "a scoped merge must count as a fix only, not as a commit");
    const byFile = Object.fromEntries(result.report.files.map((f) => [f.file, [f.commits, f.fixCommits, f.churn, f.issueRefs]]));
    assert.deepEqual(byFile, { "src/mod/a.ts": [1, 1, 1, [2, 6]], "src/mod/b.ts": [1, 1, 1, [2, 6]] }, "every file a merge brings in against its first parent must get the merge fix and #6");
  } finally {
    rmSync(evilMerge, { recursive: true, force: true });
  }
  const mergeSubjects = mkdtempSync("/tmp/ssot-hotspots-test-");
  try {
    createMergeSubjectHistory(mergeSubjects);
    const result = await runHotspots([mergeSubjects, "--top", "20"]);
    assert.equal(result.code, 0, "merge subject analysis failed");
    assert.equal(result.report.kind, "ok", "merge subject analysis did not return an ok report");
    const isFix = Object.fromEntries(result.report.commits.map((c) => [c.subject, c.isFix]));
    assert.deepEqual(
      isFix,
      {
        "Merge branch 'dev' into fix/layout": false,
        "Merge remote-tracking branch 'origin/dev' into fix/layout": false,
        "Merge branch 'dev' of https://github.com/org/repo into fix/layout": false,
        "Merge tag 'v1.0' into fix/layout": false,
        "Merge branch 'fix/layout' into dev": true,
        "Merge pull request #12 from org/fix-crash": true,
        "Merge branch 'tail' into main: fix crash": true,
        "Merge branch 'docs' into fix/layout": true,
        "Add page module": false,
        "Add widget module": false,
        "Add banner module": false,
        "Add badge module": false,
        "Add header module": false,
        "Add footer module": false,
        "Add toast module": false,
        "Add notes module": false,
        "chore: base": false,
      },
      "only the source branch, not the target after into, may mark an automatic merge as a fix",
    );
    assert.equal(result.report.totalFixCommits, 4, "merges into a fix-named target must not add fix commits");
    const fixes = Object.fromEntries(result.report.files.map((f) => [f.file, f.fixCommits]));
    assert.deepEqual(fixes, { "base.ts": 0, "page.ts": 0, "widget.ts": 0, "banner.ts": 0, "badge.ts": 0, "header.ts": 1, "footer.ts": 1, "toast.ts": 1, "notes.ts": 1 }, "files merged into a fix-named target must keep fixCommits 0");
  } finally {
    rmSync(mergeSubjects, { recursive: true, force: true });
  }
  const interrupted = mkdtempSync("/tmp/ssot-hotspots-test-");
  try {
    const repo = join(interrupted, "repo");
    mkdirSync(repo);
    writeFileSync(join(repo, "a.ts"), "a\n");
    gitExec(repo, ["init", "-b", "main"]);
    gitExec(repo, ["add", "-A"]);
    gitExec(repo, ["commit", "-m", "feat: a"]);
    const bin = stallingGitDir(interrupted);
    await interruptDuringLog(repo, bin, "SIGINT", 130);
    await interruptDuringLog(repo, bin, "SIGTERM", 143);
  } finally {
    rmSync(interrupted, { recursive: true, force: true });
  }
  return 21;
}
