import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  bumpFor,
  bumpVersion,
  executeRelease,
  parseChangelog,
  readPackageVersion,
  validateExplicitVersion,
} from "../../scripts/release";
import { mergeReleaseSections } from "../../scripts/release-notes";
import { fixtureGitNow } from "../git-scratch";
import { counted, type Verdict } from "../verdict";

function runGit(cwd: string, args: readonly string[]): string {
  const r = fixtureGitNow(cwd, args);
  assert.equal(r.code, 0, `git ${args.join(" ")} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function setupRepoPair(root: string, initialVersion: string, changelog: string): { readonly remote: string; readonly work: string } {
  const remote = join(root, "remote.git");
  const work = join(root, "work");
  mkdirSync(remote, { recursive: true });
  mkdirSync(work, { recursive: true });

  runGit(remote, ["init", "--bare", "-q"]);
  runGit(work, ["init", "-q", "-b", "main"]);
  runGit(work, ["config", "user.name", "Test User"]);
  runGit(work, ["config", "user.email", "test@example.com"]);
  writeFileSync(join(work, "package.json"), JSON.stringify({ name: "ssot", version: initialVersion }, null, 2) + "\n");
  writeFileSync(join(work, "CHANGELOG.md"), changelog);
  runGit(work, ["add", "."]);
  runGit(work, ["commit", "-qm", "init"]);
  runGit(work, ["remote", "add", "origin", remote]);
  runGit(work, ["push", "-qu", "origin", "main"]);
  return { remote, work };
}

export async function verifyRelease(): Promise<Verdict> {
  return counted(async () => {
    let checks = 0;

    assert.equal(validateExplicitVersion("1.0.0"), "1.0.0");
    assert.equal(validateExplicitVersion("v1.0.0"), "1.0.0");
    assert.equal(validateExplicitVersion("1.0.0-rc.1"), null);
    assert.equal(validateExplicitVersion("01.0.0"), null);
    assert.deepEqual(bumpVersion([0, 3, 2], "major"), [0, 4, 0]);
    assert.deepEqual(bumpVersion([1, 2, 3], "major"), [2, 0, 0]);
    assert.deepEqual(bumpVersion([1, 2, 3], "minor"), [1, 3, 0]);
    assert.deepEqual(bumpVersion([1, 2, 3], "patch"), [1, 2, 4]);
    checks += 8;

    assert.equal(bumpFor(["### Fixed", "", "- Fixed crash"]), "patch");
    assert.equal(bumpFor(["### Fixed", "", "- Fixed crash", "", "### Added", "", "- Added command"]), "minor");
    assert.equal(bumpFor(["### Added", "", "- Added feature", "", "### Breaking Changes", "", "- Dropped flag"]), "major");
    assert.equal(bumpFor(["### Fixed", "", ""]), undefined);
    checks += 4;

    const merged = mergeReleaseSections(
      [
        "# Changelog",
        "",
        "## [Unreleased]",
        "",
        "## [1.2.0] - 2027-01-03",
        "",
        "### Added",
        "",
        "- New command",
        "",
        "### Fixed",
        "",
        "- Fixed bug A",
        "",
        "## [1.1.0] - 2027-01-02",
        "",
        "### Fixed",
        "",
        "- Fixed bug A",
        "- Fixed bug B",
        "",
        "## [1.0.0] - 2027-01-01",
        "",
        "### Added",
        "",
        "- Initial release",
      ].join("\n"),
      "1.0.0",
      "1.2.0",
    );
    assert.equal(merged.includes("- Fixed bug A"), true);
    assert.equal(merged.match(/- Fixed bug A/g)?.length, 1);
    assert.equal(merged.includes("- Fixed bug B"), true);
    assert.equal(merged.includes("- New command"), true);
    assert.equal(merged.includes("- Initial release"), false);
    assert.ok(merged.indexOf("### Added") < merged.indexOf("### Fixed"));
    checks += 6;

    const root = mkdtempSync("/tmp/ssot-release-test-");
    try {
      const { remote, work } = setupRepoPair(
        root,
        "0.0.0",
        "# Changelog\n\n## [Unreleased]\n\n### Added\n\n- Initial 1.0.0 release\n",
      );

      const dry = executeRelease({
        cwd: work,
        changelog: "CHANGELOG.md",
        packageJson: "package.json",
        remote: "origin",
        mode: { kind: "explicit", version: "1.0.0" },
        dryRun: true,
        push: true,
      });
      assert.equal(dry.kind, "dry-run");
      assert.equal(readPackageVersion(join(work, "package.json")), "0.0.0");
      checks += 2;

      const rel1 = executeRelease({
        cwd: work,
        changelog: "CHANGELOG.md",
        packageJson: "package.json",
        remote: "origin",
        mode: { kind: "explicit", version: "1.0.0" },
        dryRun: false,
        push: true,
      });
      assert.equal(rel1.kind, "released");
      if (rel1.kind === "released") assert.equal(rel1.tag, "v1.0.0");
      assert.equal(readPackageVersion(join(work, "package.json")), "1.0.0");
      assert.notEqual(runGit(remote, ["rev-parse", "refs/tags/v1.0.0"]), "");
      const parsedAfter1 = parseChangelog("CHANGELOG.md", readFileSync(join(work, "CHANGELOG.md"), "utf8").split("\n"));
      assert.equal(bumpFor(parsedAfter1.lines.slice(parsedAfter1.unreleasedStart + 1, parsedAfter1.unreleasedEnd)), undefined);
      checks += 5;

      const noop = executeRelease({
        cwd: work,
        changelog: "CHANGELOG.md",
        packageJson: "package.json",
        remote: "origin",
        mode: "auto",
        dryRun: false,
        push: true,
      });
      assert.equal(noop.kind, "nothing-to-release");
      checks += 1;

      const brokenChangelog = readFileSync(join(work, "CHANGELOG.md"), "utf8").replace(
        "- Initial 1.0.0 release",
        "- Initial 1.0.0 release\n- Sneaky post-tag entry",
      );
      writeFileSync(join(work, "CHANGELOG.md"), brokenChangelog);
      runGit(work, ["add", "CHANGELOG.md"]);
      runGit(work, ["commit", "-qm", "chore: accidental edit to 1.0.0 section"]);
      runGit(work, ["push", "-q", "origin", "main"]);

      const rel2 = executeRelease({
        cwd: work,
        changelog: "CHANGELOG.md",
        packageJson: "package.json",
        remote: "origin",
        mode: "auto",
        dryRun: false,
        push: true,
      });
      assert.equal(rel2.kind, "released");
      if (rel2.kind === "released") {
        assert.equal(rel2.version, "1.1.0");
        assert.equal(rel2.tag, "v1.1.0");
      }
      assert.equal(readPackageVersion(join(work, "package.json")), "1.1.0");
      const finalChangelog = readFileSync(join(work, "CHANGELOG.md"), "utf8");
      assert.ok(finalChangelog.includes("## [1.1.0] - "));
      assert.ok(finalChangelog.includes("- Sneaky post-tag entry"));
      checks += 6;

      writeFileSync(
        join(work, "CHANGELOG.md"),
        finalChangelog.replace("## [Unreleased]\n", "## [Unreleased]\n\n### Fixed\n\n- Fixed patch bug\n"),
      );
      runGit(work, ["add", "CHANGELOG.md"]);
      runGit(work, ["commit", "-qm", "fix: patch entry"]);
      runGit(work, ["push", "-q", "origin", "main"]);

      const rel3 = executeRelease({
        cwd: work,
        changelog: "CHANGELOG.md",
        packageJson: "package.json",
        remote: "origin",
        mode: "auto",
        dryRun: false,
        push: true,
      });
      assert.equal(rel3.kind, "released");
      if (rel3.kind === "released") {
        assert.equal(rel3.version, "1.1.1");
        assert.equal(rel3.tag, "v1.1.1");
      }
      assert.equal(readPackageVersion(join(work, "package.json")), "1.1.1");
      checks += 4;
    } finally {
      rmSync(root, { recursive: true, force: true });
    }

    return checks;
  });
}
