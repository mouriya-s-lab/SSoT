import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { HotspotReport } from "../../scripts/src/hotspots";
import { runSsot, SSOT } from "../cli-exec";

async function gitExec(cwd: string, args: readonly string[], date?: string): Promise<string> {
  const proc = Bun.spawn(["git", "-C", cwd, ...args], {
    stdout: "pipe",
    stderr: "pipe",
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.com",
      ...(date === undefined ? {} : { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }),
    },
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  assert.equal(code, 0, `git ${args.join(" ")} failed: ${stderr}`);
  return stdout.trim();
}

type HotspotsOutput =
  | Extract<HotspotReport, { readonly kind: "ok" }>
  | { readonly kind: "usage-error"; readonly message: string }
  | { readonly kind: "runtime-error"; readonly message: string };

async function runHotspots(args: readonly string[]): Promise<{ readonly code: number; readonly report: HotspotsOutput }> {
  const r = await runSsot(
    ["hotspots", ...args],
    process.env.SSOT_GH_DISABLED === "1" ? undefined : { env: { SSOT_GH_DISABLED: "1" } },
  );
  assert.equal(r.stderr.trim(), "", `unexpected stderr: ${r.stderr}`);
  return { code: r.code, report: JSON.parse(r.stdout) as HotspotsOutput };
}

function failureMessage(report: HotspotsOutput): string {
  switch (report.kind) {
    case "usage-error":
    case "runtime-error":
      return report.message;
    case "ok":
      return "";
    default:
      return assertNeverReport(report);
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

async function createMergeSubjectHistory(repo: string): Promise<void> {
  const commit = async (subject: string) => {
    await gitExec(repo, ["add", "-A"]);
    await gitExec(repo, ["commit", "-m", subject]);
  };
  await gitExec(repo, ["init", "-b", "main"]);
  writeFileSync(join(repo, "base.ts"), "base\n");
  await commit("chore: base");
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
    await gitExec(repo, ["checkout", "-b", branch, "main"]);
    writeFileSync(join(repo, file), `${file}\n`);
    await commit(`Add ${file.replace(".ts", "")} module`);
    await gitExec(repo, ["checkout", "main"]);
    await gitExec(repo, ["merge", "--no-ff", branch, "-m", subject, ...(body === "" ? [] : ["-m", body])]);
  }
}

const finalPath = "src/core/final.ts";
const patchPath = "src/patch.ts";

async function createRenameHistory(repo: string): Promise<string> {
  const commit = async (subject: string) => {
    await gitExec(repo, ["add", "-A"]);
    await gitExec(repo, ["commit", "-m", subject]);
  };
  const lines = Array.from({ length: 10 }, (_, i) => `line ${i + 1}`);
  const writeLines = (file: string) => writeFileSync(join(repo, file), `${lines.join("\n")}\n`);
  await gitExec(repo, ["init", "-b", "main"]);
  mkdirSync(join(repo, "src"));
  writeLines("src/old.ts");
  await commit("feat: add old");
  for (let n = 1; n <= 3; n++) {
    lines[n - 1] = `fixed ${n}`;
    writeLines("src/old.ts");
    await commit(`fix(core): race condition attempt ${n} (#50)`);
  }
  await gitExec(repo, ["mv", "src/old.ts", "src/renamed.ts"]);
  await commit("refactor: rename old");
  mkdirSync(join(repo, "src/core"));
  await gitExec(repo, ["mv", "src/renamed.ts", finalPath]);
  lines[9] = "line 10 moved";
  writeLines(finalPath);
  await commit("refactor: move to core");

  await gitExec(repo, ["checkout", "-b", "bugfix"]);
  lines[8] = "line 9 wip";
  writeLines(finalPath);
  writeFileSync(join(repo, patchPath), "patch 1\npatch 2\n");
  await commit("wip");
  await gitExec(repo, ["checkout", "main"]);
  writeFileSync(join(repo, "README.md"), "readme\n");
  await commit("docs: add readme");
  await gitExec(repo, ["merge", "--no-ff", "bugfix", "-m", "fix(core): prevent crash on restart (#77)"]);
  return gitExec(repo, ["rev-parse", "--short=7", "HEAD"]);
}

async function createParallelRenameHistory(repo: string): Promise<void> {
  const commit = async (subject: string) => {
    await gitExec(repo, ["add", "-A"]);
    await gitExec(repo, ["commit", "-m", subject]);
  };
  const write = (file: string, lines: readonly string[]) => writeFileSync(join(repo, file), `${lines.join("\n")}\n`);
  await gitExec(repo, ["init", "-b", "main"]);
  write("a.ts", ["1", "2", "3", "4", "5"]);
  await commit("feat: add a (#57)");
  write("a.ts", ["1", "2", "3", "4", "5", "6"]);
  await commit("fix: a (#58)");
  await gitExec(repo, ["checkout", "-b", "side"]);
  write("a.ts", ["0", "1", "2", "3", "4", "5", "6"]);
  await commit("fix: side first (#60)");
  write("a.ts", ["0", "1", "2", "3", "4", "5", "6", "7"]);
  await commit("fix: side second (#60)");
  await gitExec(repo, ["checkout", "main"]);
  await gitExec(repo, ["mv", "a.ts", "b.ts"]);
  await commit("refactor: rename (#59)");
  await gitExec(repo, ["merge", "--no-ff", "side", "-m", "fix: merge side (#61)"]);
}

async function createScopedGapHistory(repo: string): Promise<void> {
  const commit = async (subject: string) => {
    await gitExec(repo, ["add", "-A"]);
    await gitExec(repo, ["commit", "-m", subject]);
  };
  await gitExec(repo, ["init", "-b", "main"]);
  mkdirSync(join(repo, "src"));
  writeFileSync(join(repo, "src", "a.ts"), "1\n2\n3\n4\n");
  await commit("feat: add a (#1)");
  writeFileSync(join(repo, "src", "a.ts"), "1\n2\n3\n4\n5\n");
  await commit("fix: a (#2)");
  writeFileSync(join(repo, "README.md"), "readme\n");
  await commit("docs: readme");
  await gitExec(repo, ["mv", "src/a.ts", "src/b.ts"]);
  await commit("refactor: move (#3)");
}

async function createScopedMergeHistory(repo: string): Promise<void> {
  const commit = async (subject: string) => {
    await gitExec(repo, ["add", "-A"]);
    await gitExec(repo, ["commit", "-m", subject]);
  };
  const lines = Array.from({ length: 20 }, (_, i) => String(i + 1));
  await gitExec(repo, ["init", "-b", "main"]);
  mkdirSync(join(repo, "lib"));
  writeFileSync(join(repo, "lib", "a.ts"), `${lines.join("\n")}\n`);
  await commit("chore: base");
  await gitExec(repo, ["checkout", "-b", "side"]);
  writeFileSync(join(repo, "lib", "a.ts"), `${[...lines, "21"].join("\n")}\n`);
  await commit("fix: side (#2)");
  await gitExec(repo, ["checkout", "main"]);
  mkdirSync(join(repo, "src"));
  await gitExec(repo, ["mv", "lib/a.ts", "src/a.ts"]);
  await commit("refactor: move (#5)");
  await gitExec(repo, ["merge", "--no-ff", "side", "-m", "fix: merge side (#6)"]);
}

async function createDeadRouteHistory(repo: string): Promise<void> {
  const commit = async (subject: string) => {
    await gitExec(repo, ["add", "-A"]);
    await gitExec(repo, ["commit", "-m", subject]);
  };
  const lines = Array.from({ length: 100 }, (_, i) => String(i + 1));
  await gitExec(repo, ["init", "-b", "main"]);
  writeFileSync(join(repo, "a.ts"), `${lines.join("\n")}\n`);
  await commit("feat: add a (#1)");
  lines[5] = "v6";
  writeFileSync(join(repo, "a.ts"), `${lines.join("\n")}\n`);
  await commit("fix: trunk (#2)");
  const fork = await gitExec(repo, ["rev-parse", "HEAD"]);
  for (const route of [1, 2]) {
    await gitExec(repo, ["checkout", "-b", `dead${route}`, fork]);
    await gitExec(repo, ["mv", "a.ts", `lost${route}.ts`]);
    await commit(`refactor: rename to lost${route} (#${route * 10})`);
    await gitExec(repo, ["rm", "-q", `lost${route}.ts`]);
    await commit(`chore: retire lost${route} (#${route * 10 + 1})`);
  }
  await gitExec(repo, ["checkout", "main"]);
  await gitExec(repo, ["mv", "a.ts", "b.ts"]);
  await commit("refactor: rename to b (#3)");
  await gitExec(repo, ["merge", "--no-ff", "-s", "ours", "dead1", "dead2", "-m", "chore: merge discarded routes (#4)"]);
}

async function createHiddenMergeHistory(repo: string): Promise<void> {
  const lines = Array.from({ length: 20 }, (_, i) => String(i + 1));
  await gitExec(repo, ["init", "-b", "main"]);
  mkdirSync(join(repo, "src"));
  writeFileSync(join(repo, "src", "a.ts"), `${lines.join("\n")}\n`);
  await gitExec(repo, ["add", "-A"]);
  await gitExec(repo, ["commit", "-m", "chore: initial tree"], "2020-01-01T12:00:00Z");
  await gitExec(repo, ["checkout", "-b", "side"]);
  writeFileSync(join(repo, "src", "a.ts"), `${[...lines, "21"].join("\n")}\n`);
  await gitExec(repo, ["add", "-A"]);
  await gitExec(repo, ["commit", "-m", "wip: change a"], "2020-01-02T12:00:00Z");
  await gitExec(repo, ["checkout", "main"]);
  await gitExec(repo, ["merge", "--no-ff", "side", "-m", "fix: x (#9)"], "2020-01-04T12:00:00Z");
}

async function createEvilMergeHistory(repo: string): Promise<void> {
  const commit = async (subject: string) => {
    await gitExec(repo, ["add", "-A"]);
    await gitExec(repo, ["commit", "-m", subject]);
  };
  await gitExec(repo, ["init", "-b", "main"]);
  writeFileSync(join(repo, "doc"), "base\n");
  await commit("chore: base");
  await gitExec(repo, ["checkout", "-b", "side"]);
  mkdirSync(join(repo, "src", "mod"), { recursive: true });
  writeFileSync(join(repo, "src", "mod", "a.ts"), "a\n");
  writeFileSync(join(repo, "src", "mod", "b.ts"), "b\n");
  await commit("feat: side creates both (#2)");
  await gitExec(repo, ["checkout", "main"]);
  writeFileSync(join(repo, "doc"), "base\nmain\n");
  await commit("docs: main outside scope (#3)");
  await gitExec(repo, ["merge", "--no-ff", "--no-commit", "side"]);
  writeFileSync(join(repo, "src", "mod", "a.ts"), "a\nmerge\n");
  await commit("fix: merge (#6)");
}

export async function verifyHotspotsCommand(): Promise<number> {
  const runBasic = async (): Promise<void> => {
    const repo = mkdtempSync("/tmp/ssot-hotspots-test-");
    try {
      await gitExec(repo, ["init"]);
      mkdirSync(join(repo, "src", "checkout"), { recursive: true });
      mkdirSync(join(repo, "src", "catalog"), { recursive: true });

      writeFileSync(join(repo, "src", "checkout", "fulfillment.ts"), "export const fulfill = () => 1;\n");
      writeFileSync(join(repo, "src", "checkout", "inventory.ts"), "export const reserve = () => 1;\n");
      writeFileSync(join(repo, "src", "catalog", "products.ts"), "export const list = () => [];\n");
      writeFileSync(join(repo, "src", "checkout", "legacy.ts"), "export const old = 1;\n");
      writeFileSync(join(repo, "package-lock.json"), "{}\n");
      await gitExec(repo, ["add", "."]);
      await gitExec(repo, ["commit", "-m", "feat: initial checkout and catalog"]);

      writeFileSync(join(repo, "src", "checkout", "fulfillment.ts"), "export const fulfill = () => 2;\nexport const release = () => true;\n");
      writeFileSync(join(repo, "src", "checkout", "inventory.ts"), "export const reserve = () => 2;\nexport const rejectReleased = true;\n");
      writeFileSync(join(repo, "package-lock.json"), "{\"lockfileVersion\":3}\n");
      await gitExec(repo, ["add", "."]);
      await gitExec(repo, ["commit", "-m", "fix(checkout): reject late reserve after release (#42)\n\nLate in-flight reserve locked released item."]);

      writeFileSync(join(repo, "src", "checkout", "fulfillment.ts"), "export const fulfill = () => 3;\nexport const recoverCrash = () => true;\n");
      writeFileSync(join(repo, "src", "checkout", "inventory.ts"), "export const reserve = () => 3;\n");
      await gitExec(repo, ["add", "."]);
      await gitExec(repo, ["commit", "-m", "fix(checkout): handle crash before cancel anchor (Fixes #108)"]);

      writeFileSync(join(repo, "src", "checkout", "fulfillment.ts"), "export const fulfill = () => 4;\nexport const writeOnce = () => true;\n");
      rmSync(join(repo, "src", "checkout", "legacy.ts"));
      await gitExec(repo, ["add", "-A"]);
      await gitExec(repo, ["commit", "-m", "fix(checkout): prevent duplicate outcome write (#42)"]);

      writeFileSync(join(repo, "src", "catalog", "products.ts"), "export const list = (cat?: string) => (cat ? [cat] : []);\n");
      await gitExec(repo, ["add", "."]);
      await gitExec(repo, ["commit", "-m", "feat(catalog): add category filter (Closes #200)\n\nResolves #200 by resolving category path and closing drawer."]);

      const [full, scoped, badOpt, missingTop, missingSince, absent] = await Promise.all([
        runHotspots([repo, "--top", "5"]),
        runHotspots([join(repo, "src", "catalog")]),
        runHotspots([repo, "--top", "0"]),
        runHotspots([repo, "--top"]),
        runHotspots([repo, "--since"]),
        runHotspots([join(repo, "no-such-path")]),
      ]);
      assert.equal(full.code, 0);
      assert.equal(full.report.kind, "ok");
      assert.equal(full.report.totalCommits, 5);
      assert.equal(full.report.totalFixCommits, 3);
      assert.equal(full.report.files.some((f) => f.file === "package-lock.json"), false);
      assert.equal(full.report.files.some((f) => f.file.endsWith("legacy.ts")), false);
      assert.equal(full.report.files[0]?.file, "src/checkout/fulfillment.ts");
      assert.equal(full.report.files[0]?.commits, 4);
      assert.equal(full.report.files[0]?.fixCommits, 3);
      assert.deepEqual(full.report.files[0]?.issueRefs, [42, 108]);
      assert.equal(full.report.files[1]?.file, "src/checkout/inventory.ts");
      assert.equal(full.report.files[1]?.commits, 3);
      assert.equal(full.report.files[1]?.fixCommits, 2);
      assert.deepEqual(full.report.files[1]?.issueRefs, [42, 108]);
      assert.equal(full.report.modules[0]?.module, "src/checkout");
      assert.equal(full.report.modules[0]?.fixCommits, 3);
      const pair = full.report.coChanges.find(
        (p) => p.fileA === "src/checkout/fulfillment.ts" && p.fileB === "src/checkout/inventory.ts",
      );
      assert.notEqual(pair, undefined);
      assert.equal(pair?.sharedCommits, 3);
      assert.equal(pair?.sharedFixCommits, 2);
      const issue42 = full.report.issues.find((i) => i.number === 42);
      assert.notEqual(issue42, undefined);
      assert.equal(issue42?.commits.length, 2);
      assert.deepEqual(issue42?.hotspotFiles, ["src/checkout/fulfillment.ts", "src/checkout/inventory.ts"]);
      const issue108 = full.report.issues.find((i) => i.number === 108);
      assert.notEqual(issue108, undefined);
      assert.equal(issue108?.commits.length, 1);

      assert.equal(scoped.code, 0);
      assert.equal(scoped.report.kind, "ok");
      assert.equal(scoped.report.scope, "src/catalog");
      assert.equal(scoped.report.totalCommits, 2);
      assert.equal(scoped.report.totalFixCommits, 0);
      assert.deepEqual(scoped.report.files.map((f) => f.file), ["src/catalog/products.ts"]);
      assert.equal(scoped.report.files[0]?.fixCommits, 0);
      assert.deepEqual(scoped.report.files[0]?.issueRefs, [200]);

      assert.equal(badOpt.code, 2);
      assert.equal(badOpt.report.kind, "usage-error");

      for (const [flag, missing] of [["--top", missingTop], ["--since", missingSince]] as const) {
        assert.equal(missing.code, 2, `${flag} without a value must exit with code 2`);
        assert.equal(missing.report.kind, "usage-error", `${flag} without a value must return a usage-error JSON report`);
        const message = failureMessage(missing.report);
        assert.ok(message.includes(flag) && !message.includes("unknown") && !message.includes("未知"), `${flag} without a value must say the option needs a value: ${message}`);
      }

      assert.equal(absent.code, 2, "a nonexistent path must exit with code 2");
      assert.equal(absent.report.kind, "usage-error", "a nonexistent path must return a usage-error JSON report");

      const nogit = mkdtempSync("/tmp/ssot-hotspots-nogit-");
      try {
        const outside = await runHotspots([nogit]);
        assert.equal(outside.code, 1, "a non-git directory must exit with code 1");
        assert.equal(outside.report.kind, "runtime-error", "a non-git directory must return a runtime-error JSON report");
      } finally {
        rmSync(nogit, { recursive: true, force: true });
      }
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  };

  const runRename = async (): Promise<void> => {
    const history = mkdtempSync("/tmp/ssot-hotspots-test-");
    try {
      const mergeHash = await createRenameHistory(history);
      const [full, scoped, invalid, since1, since2] = await Promise.all([
        runHotspots([history]),
        runHotspots([join(history, "src")]),
        runHotspots([history, "--since", "not-a-date"]),
        runHotspots([history, "--since", "2 weeks ago"]),
        runHotspots([history, "--since", "2000-01-01"]),
      ]);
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
      assert.equal(invalid.code, 2, "invalid --since must exit with code 2");
      assert.equal(invalid.report.kind, "usage-error", "invalid --since must return a usage-error JSON report");
      for (const [date, since] of [["2 weeks ago", since1], ["2000-01-01", since2]] as const) {
        assert.equal(since.code, 0, `valid --since '${date}' was rejected`);
        assert.equal(since.report.kind, "ok", `valid --since '${date}' did not return an ok report`);
        assert.equal(since.report.totalCommits, full.report.totalCommits, `--since '${date}' dropped fixture commits`);
      }
    } finally {
      rmSync(history, { recursive: true, force: true });
    }
  };

  const runParallel = async (): Promise<void> => {
    const parallel = mkdtempSync("/tmp/ssot-hotspots-test-");
    try {
      await createParallelRenameHistory(parallel);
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
  };

  const runGap = async (): Promise<void> => {
    const gap = mkdtempSync("/tmp/ssot-hotspots-test-");
    try {
      await createScopedGapHistory(gap);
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
  };

  const runScopedMerge = async (): Promise<void> => {
    const scopedMerge = mkdtempSync("/tmp/ssot-hotspots-test-");
    try {
      await createScopedMergeHistory(scopedMerge);
      const runs = await Promise.all([
        runHotspots([join(scopedMerge, "src")]),
        runHotspots([join(scopedMerge, "src"), "--since", "2000-01-01"]),
      ]);
      for (const [result, label] of [[runs[0]!, "default"], [runs[1]!, "--since 2000-01-01"]] as const) {
        assert.equal(result.code, 0, `scoped merge analysis failed for ${label}`);
        assert.equal(result.report.kind, "ok", `scoped merge analysis did not return an ok report for ${label}`);
        assert.deepEqual([result.report.totalCommits, result.report.totalFixCommits], [1, 1], `a scoped merge must count as a fix only, not as a commit (${label})`);
        const file = result.report.files.find((f) => f.file === "src/a.ts");
        assert.ok(file, "scoped merge report omitted src/a.ts");
        assert.deepEqual([file.commits, file.fixCommits, file.churn, file.issueRefs], [1, 1, 20, [5, 6]], `a scoped merge must not add commits or churn (${label})`);
      }
    } finally {
      rmSync(scopedMerge, { recursive: true, force: true });
    }
  };

  const runDeadRoutes = async (): Promise<void> => {
    const deadRoutes = mkdtempSync("/tmp/ssot-hotspots-test-");
    try {
      await createDeadRouteHistory(deadRoutes);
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
  };

  const runHiddenMerge = async (): Promise<void> => {
    const hiddenMerge = mkdtempSync("/tmp/ssot-hotspots-test-");
    try {
      await createHiddenMergeHistory(hiddenMerge);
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
  };

  const runEvilMerge = async (): Promise<void> => {
    const evilMerge = mkdtempSync("/tmp/ssot-hotspots-test-");
    try {
      await createEvilMergeHistory(evilMerge);
      const result = await runHotspots([join(evilMerge, "src")]);
      assert.equal(result.code, 0, "evil merge analysis failed");
      assert.equal(result.report.kind, "ok", "evil merge analysis did not return an ok report");
      assert.deepEqual([result.report.totalCommits, result.report.totalFixCommits], [1, 1], "a scoped merge must count as a fix only, not as a commit");
      const byFile = Object.fromEntries(result.report.files.map((f) => [f.file, [f.commits, f.fixCommits, f.churn, f.issueRefs]]));
      assert.deepEqual(byFile, { "src/mod/a.ts": [1, 1, 1, [2, 6]], "src/mod/b.ts": [1, 1, 1, [2, 6]] }, "every file a merge brings in against its first parent must get the merge fix and #6");
    } finally {
      rmSync(evilMerge, { recursive: true, force: true });
    }
  };

  const runMergeSubjects = async (): Promise<void> => {
    const mergeSubjects = mkdtempSync("/tmp/ssot-hotspots-test-");
    try {
      await createMergeSubjectHistory(mergeSubjects);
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
  };

  const runInterrupted = async (): Promise<void> => {
    const interrupted = mkdtempSync("/tmp/ssot-hotspots-test-");
    try {
      const repo = join(interrupted, "repo");
      mkdirSync(repo);
      writeFileSync(join(repo, "a.ts"), "a\n");
      await gitExec(repo, ["init", "-b", "main"]);
      await gitExec(repo, ["add", "-A"]);
      await gitExec(repo, ["commit", "-m", "feat: a"]);
      const bin = stallingGitDir(interrupted);
      await interruptDuringLog(repo, bin, "SIGINT", 130);
      await interruptDuringLog(repo, bin, "SIGTERM", 143);
    } finally {
      rmSync(interrupted, { recursive: true, force: true });
    }
  };

  const runPromisorPartialClone = async (): Promise<void> => {
    const root = mkdtempSync("/tmp/ssot-hotspots-test-");
    try {
      const origin = join(root, "origin");
      const partial = join(root, "partial");
      mkdirSync(join(origin, "src", "kernel"), { recursive: true });
      await gitExec(origin, ["init", "-b", "main"]);
      await gitExec(origin, ["config", "uploadpack.allowFilter", "true"]);

      writeFileSync(join(origin, "src", "kernel", "tx.ts"), "export const tx = 1;\n");
      writeFileSync(join(origin, "src", "kernel", "wal.ts"), "export const wal = 1;\n");
      writeFileSync(join(origin, "src", "obsolete.ts"), "export const legacy = 1;\n");
      await gitExec(origin, ["add", "-A"]);
      await gitExec(origin, ["commit", "-m", "feat: initial kernel"]);

      writeFileSync(join(origin, "src", "kernel", "tx.ts"), "export const tx = 2;\n");
      writeFileSync(join(origin, "src", "kernel", "wal.ts"), "export const wal = 2;\n");
      await gitExec(origin, ["add", "-A"]);
      await gitExec(origin, ["commit", "-m", "fix(kernel): prevent wal replay race (#42)"]);

      writeFileSync(join(origin, "src", "kernel", "tx.ts"), "export const tx = 3;\n");
      rmSync(join(origin, "src", "obsolete.ts"));
      await gitExec(origin, ["add", "-A"]);
      await gitExec(origin, ["commit", "-m", "fix(kernel): guard checkpoint rollback (#88)"]);

      writeFileSync(join(origin, "src", "kernel", "tx.ts"), "export const tx = 4;\n");
      writeFileSync(join(origin, "src", "kernel", "wal.ts"), "export const wal = 4;\n");
      await gitExec(origin, ["add", "-A"]);
      await gitExec(origin, ["commit", "-m", "feat(kernel): add attach catalog (#99)"]);

      await gitExec(root, ["clone", "--filter=blob:none", `file://${origin}`, partial]);
      rmSync(origin, { recursive: true, force: true });

      const [full, scoped] = await Promise.all([
        runHotspots([partial, "--top", "5"]),
        runHotspots([join(partial, "src", "kernel")]),
      ]);

      assert.equal(full.code, 0, "promisor partial clone hotspots failed without origin");
      assert.equal(full.report.kind, "ok", "promisor partial clone must return ok report");
      assert.equal(full.report.totalCommits, 4);
      assert.equal(full.report.totalFixCommits, 2);
      assert.equal(full.report.files.some((f) => f.file.endsWith("obsolete.ts")), false);
      assert.equal(full.report.files[0]?.file, "src/kernel/tx.ts");
      assert.deepEqual(
        [full.report.files[0]?.commits, full.report.files[0]?.fixCommits, full.report.files[0]?.churn, full.report.files[0]?.score],
        [4, 2, 0, 10],
      );
      assert.deepEqual(full.report.files[0]?.issueRefs, [42, 88, 99]);
      assert.equal(full.report.files[1]?.file, "src/kernel/wal.ts");
      assert.deepEqual(
        [full.report.files[1]?.commits, full.report.files[1]?.fixCommits, full.report.files[1]?.churn, full.report.files[1]?.score],
        [3, 1, 0, 6],
      );
      assert.deepEqual(full.report.files[1]?.issueRefs, [42, 99]);
      const pair = full.report.coChanges.find((p) => p.fileA === "src/kernel/tx.ts" && p.fileB === "src/kernel/wal.ts");
      assert.ok(pair, "promisor partial clone omitted tx/wal co-change");
      assert.equal(pair.sharedCommits, 3);
      assert.equal(pair.sharedFixCommits, 1);
      assert.deepEqual(full.report.issues.map((i) => i.number).sort((a, b) => a - b), [42, 88, 99]);

      assert.equal(scoped.code, 0, "scoped promisor partial clone hotspots failed");
      assert.equal(scoped.report.kind, "ok");
      assert.equal(scoped.report.scope, "src/kernel");
      assert.equal(scoped.report.totalCommits, 4);
      assert.equal(scoped.report.totalFixCommits, 2);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };

  await Promise.all([
    runBasic(),
    runRename(),
    runParallel(),
    runGap(),
    runScopedMerge(),
    runDeadRoutes(),
    runHiddenMerge(),
    runEvilMerge(),
    runMergeSubjects(),
    runInterrupted(),
    runPromisorPartialClone(),
  ]);
  return 23;
}
