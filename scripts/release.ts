#!/usr/bin/env bun
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, normalize } from "node:path";

export type Bump = "major" | "minor" | "patch";
export type Version = readonly [number, number, number];
export type ReleaseMode = "auto" | Bump | { readonly kind: "explicit"; readonly version: string };

export interface ReleaseOptions {
  readonly cwd: string;
  readonly changelog: string;
  readonly packageJson: string;
  readonly remote: string;
  readonly mode: ReleaseMode;
  readonly dryRun: boolean;
  readonly push: boolean;
}

export type ReleaseOutcome =
  | { readonly kind: "released"; readonly version: string; readonly tag: string; readonly sha: string }
  | { readonly kind: "dry-run"; readonly version: string; readonly tag: string; readonly section: string }
  | { readonly kind: "nothing-to-release" }
  | { readonly kind: "failed"; readonly reason: string };

export class ReleaseFailure extends Error {}

function fail(reason: string): never {
  throw new ReleaseFailure(reason);
}

const BOT_NAME = "github-actions[bot]";
const BOT_EMAIL = "41898282+github-actions[bot]@users.noreply.github.com";
const UNRELEASED = "## [Unreleased]";
const TOP_LEVEL_ITEM = /^(?:[-*+]|\d+[.)])\s/;
const VERSION_HEADING = /^## \[(\d+\.\d+\.\d+)\](?: |$)/;

export function validateExplicitVersion(raw: string): string | null {
  const match = /^v?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/.exec(raw.trim());
  return match ? match[1]! : null;
}

export function parseVersion(text: string, where = "version"): Version {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(text.trim());
  if (!match) fail(`${where}: version ${JSON.stringify(text)} is not X.Y.Z`);
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareVersions(a: string, b: string): number {
  const pa = parseVersion(a, "compareVersions(a)");
  const pb = parseVersion(b, "compareVersions(b)");
  for (let i = 0; i < 3; i++) {
    const diff = pa[i]! - pb[i]!;
    if (diff !== 0) return diff;
  }
  return 0;
}

export function bumpVersion([major, minor, patch]: Version, bump: Bump): Version {
  switch (bump) {
    case "major":
      return major >= 1 ? [major + 1, 0, 0] : [0, minor + 1, 0];
    case "minor":
      return [major, minor + 1, 0];
    case "patch":
      return [major, minor, patch + 1];
    default: {
      const never: never = bump;
      return never;
    }
  }
}

export function parseArgs(argv: readonly string[]): ReleaseOptions {
  let cwd = process.cwd();
  let changelog = "CHANGELOG.md";
  let packageJson = "package.json";
  let remote = "origin";
  let mode: ReleaseMode = "auto";
  let modeSet = false;
  let dryRun = false;
  let push = true;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    switch (arg) {
      case "--dry-run":
        dryRun = true;
        break;
      case "--no-push":
        push = false;
        break;
      case "--push":
        push = true;
        break;
      case "--cwd":
      case "--changelog":
      case "--package-json":
      case "--remote": {
        const value = argv[i + 1];
        if (value === undefined) fail(`missing value for ${arg}`);
        i++;
        if (arg === "--cwd") cwd = value;
        else if (arg === "--changelog") changelog = value;
        else if (arg === "--package-json") packageJson = value;
        else remote = value;
        break;
      }
      default: {
        if (arg.startsWith("--")) fail(`unknown option ${arg}`);
        if (modeSet) fail(`unexpected positional argument ${arg}`);
        modeSet = true;
        if (arg === "auto" || arg === "major" || arg === "minor" || arg === "patch") {
          mode = arg;
        } else {
          const explicit = validateExplicitVersion(arg);
          if (explicit === null) fail(`invalid release target ${JSON.stringify(arg)}: expected auto, major, minor, patch, or X.Y.Z`);
          mode = { kind: "explicit", version: explicit };
        }
        break;
      }
    }
  }

  return { cwd, changelog, packageJson, remote, mode, dryRun, push };
}

function run(cwd: string, cmd: readonly string[], input?: string): { ok: boolean; stdout: string; stderr: string } {
  const proc = Bun.spawnSync([...cmd], {
    cwd,
    stdin: input === undefined ? "ignore" : Buffer.from(input),
    stdout: "pipe",
    stderr: "pipe",
  });
  return { ok: proc.exitCode === 0, stdout: proc.stdout.toString(), stderr: proc.stderr.toString() };
}

function git(cwd: string, ...args: string[]): string {
  const result = run(cwd, ["git", "-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false", "-c", "fetch.pruneTags=false", ...args]);
  if (!result.ok) fail(`git ${args.join(" ")}: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

function remoteRef(cwd: string, remote: string, ref: string): string | undefined {
  const line = git(cwd, "ls-remote", remote, ref);
  return line === "" ? undefined : line.split(/\s+/)[0];
}

function remoteVersionTags(cwd: string, remote: string): Map<string, string> {
  const tags = new Map<string, string>();
  for (const line of git(cwd, "ls-remote", "--tags", remote, "refs/tags/v*").split("\n")) {
    const [sha, ref] = line.split(/\s+/);
    if (sha === undefined || ref === undefined) continue;
    tags.set(ref.slice("refs/tags/".length).replace(/\^\{\}$/, ""), sha);
  }
  return tags;
}

function jsonStringSpans(text: string, paths: readonly (readonly string[])[]): { path: readonly string[]; start: number; end: number }[] {
  const wanted = new Set(paths.map((p) => JSON.stringify(p)));
  const spans: { path: readonly string[]; start: number; end: number }[] = [];
  const stack: { kind: "object" | "array"; key: string | undefined }[] = [];
  let i = 0;
  let expectKey = false;
  const readString = (): { value: string; start: number; end: number } => {
    const start = i;
    i++;
    while (text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
    i++;
    return { value: JSON.parse(text.slice(start, i)) as string, start, end: i };
  };
  while (i < text.length) {
    const ch = text[i];
    if (ch === "{" || ch === "[") {
      stack.push({ kind: ch === "{" ? "object" : "array", key: undefined });
      expectKey = ch === "{";
      i++;
    } else if (ch === "}" || ch === "]") {
      stack.pop();
      i++;
    } else if (ch === ",") {
      expectKey = stack.at(-1)?.kind === "object";
      i++;
    } else if (ch === '"') {
      const str = readString();
      const top = stack.at(-1);
      if (expectKey && top) {
        top.key = str.value;
        expectKey = false;
      } else if (top?.kind === "object" && top.key !== undefined) {
        const keyPath = stack.map((frame) => (frame.kind === "array" ? "[]" : (frame.key ?? "")));
        if (wanted.has(JSON.stringify(keyPath))) spans.push({ path: keyPath, start: str.start, end: str.end });
      }
    } else i++;
  }
  return spans;
}

export function readPackageVersion(file: string): string {
  if (!existsSync(file)) fail(`${file} does not exist`);
  const text = readFileSync(file, "utf8");
  try {
    JSON.parse(text);
  } catch (error) {
    fail(`${file} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  const spans = jsonStringSpans(text, [["version"]]);
  if (spans.length !== 1) fail(`${file}: missing top-level string "version"`);
  return JSON.parse(text.slice(spans[0]!.start, spans[0]!.end)) as string;
}

export function writePackageVersion(file: string, version: string): void {
  const text = readFileSync(file, "utf8");
  const spans = jsonStringSpans(text, [["version"]]).sort((a, b) => b.start - a.start);
  if (spans.length !== 1) fail(`${file}: missing top-level string "version"`);
  const { start, end } = spans[0]!;
  writeFileSync(file, text.slice(0, start) + JSON.stringify(version) + text.slice(end));
}

export interface Changelog {
  readonly lines: readonly string[];
  readonly unreleasedStart: number;
  readonly unreleasedEnd: number;
}

export function parseChangelog(path: string, lines: readonly string[]): Changelog {
  const first = lines.findIndex((line) => line.startsWith("## "));
  if (first === -1 || lines[first]?.trimEnd() !== UNRELEASED) {
    fail(`${path}: the first ## heading is ${first === -1 ? "missing" : JSON.stringify(lines[first])}, not "${UNRELEASED}"`);
  }
  const next = lines.findIndex((line, index) => index > first && line.startsWith("## "));
  return { lines, unreleasedStart: first, unreleasedEnd: next === -1 ? lines.length : next };
}

export function trimBlank(lines: readonly string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start]?.trim() === "") start++;
  while (end > start && lines[end - 1]?.trim() === "") end--;
  return lines.slice(start, end);
}

export function bumpFor(body: readonly string[]): Bump | undefined {
  let category = "";
  const categories = new Set<string>();
  for (const line of body) {
    if (line.startsWith("### ")) category = line.slice(4).trim();
    else if (TOP_LEVEL_ITEM.test(line)) categories.add(category);
  }
  if (categories.size === 0) return undefined;
  if (categories.has("Breaking Changes")) return "major";
  if (categories.has("Added")) return "minor";
  return "patch";
}

interface Span {
  readonly start: number;
  readonly end: number;
}

function findSection(lines: readonly string[], version: string): Span | undefined {
  const start = lines.findIndex((line) => line === `## [${version}]` || line.startsWith(`## [${version}] `));
  if (start === -1) return undefined;
  const next = lines.findIndex((line, index) => index > start && line.startsWith("## "));
  let end = next === -1 ? lines.length : next;
  while (end > start + 1 && lines[end - 1]?.trim() === "") end--;
  return { start, end };
}

function fileAt(cwd: string, sha: string, relPath: string): string[] | undefined {
  if (git(cwd, "ls-tree", "--name-only", sha, "--", relPath) === "") return undefined;
  const shown = run(cwd, ["git", "show", `${sha}:${relPath}`]);
  if (!shown.ok) fail(`git show ${sha}:${relPath}: ${shown.stderr.trim()}`);
  return shown.stdout.split("\n");
}

function diffLines(tag: readonly string[], current: readonly string[]): { removed: string[]; added: number[] } {
  const common: number[][] = Array.from({ length: tag.length + 1 }, () => new Array<number>(current.length + 1).fill(0));
  const at = (i: number, j: number): number => common[i]?.[j] ?? 0;
  for (let i = tag.length - 1; i >= 0; i--) {
    for (let j = current.length - 1; j >= 0; j--) {
      const row = common[i];
      if (row !== undefined) row[j] = tag[i] === current[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    }
  }
  const removed: string[] = [];
  const added: number[] = [];
  let i = 0;
  let j = 0;
  while (i < tag.length || j < current.length) {
    if (i < tag.length && j < current.length && tag[i] === current[j]) {
      i++;
      j++;
    } else if (j >= current.length || (i < tag.length && at(i + 1, j) >= at(i, j + 1))) {
      removed.push(tag[i] ?? "");
      i++;
    } else {
      added.push(j);
      j++;
    }
  }
  return { removed, added };
}

function afterLastContent(body: readonly string[], from: number, to: number): number {
  let end = to;
  while (end > from && body[end - 1]?.trim() === "") end--;
  return end;
}

function addItem(body: string[], heading: string, item: string): void {
  const headings = body.flatMap((line, index) => (line.startsWith("### ") ? [index] : []));
  if (heading === "") {
    const first = headings[0] ?? body.length;
    const end = afterLastContent(body, 0, first);
    if (end > 0) body.splice(end, 0, item);
    else body.splice(0, 0, item, ...(first < body.length ? [""] : []));
    return;
  }
  const index = headings.find((h) => body[h]?.trimEnd() === heading);
  if (index === undefined) {
    body.push(...(body.length === 0 ? [] : [""]), heading, "", item);
    return;
  }
  const next = headings.find((h) => h > index) ?? body.length;
  const end = afterLastContent(body, index + 1, next);
  if (end > index + 1) body.splice(end, 0, item);
  else body.splice(index + 1, 0, "", item);
}

export function restorePublishedSections(cwd: string, remote: string, changelogRelPath: string, changelog: Changelog): Changelog {
  const tags = remoteVersionTags(cwd, remote);
  const relPath = normalize(changelogRelPath);
  const lines = [...changelog.lines];
  const moved: { heading: string; item: string }[] = [];
  const restores: { span: Span; tagText: string[] }[] = [];
  const versions = new Set(lines.flatMap((line) => VERSION_HEADING.exec(line)?.slice(1, 2) ?? []));
  for (const version of versions) {
    const tag = `v${version}`;
    const sha = tags.get(tag);
    const span = findSection(lines, version);
    if (sha === undefined || span === undefined) continue;
    const tagLines = fileAt(cwd, sha, relPath);
    const tagSpan = tagLines === undefined ? undefined : findSection(tagLines, version);
    if (tagLines === undefined || tagSpan === undefined) continue;
    const tagText = tagLines.slice(tagSpan.start, tagSpan.end);
    const current = lines.slice(span.start, span.end);
    const { removed, added } = diffLines(tagText, current);
    if (removed.length === 0 && added.length === 0) continue;
    const foreign = added.flatMap((index) => (TOP_LEVEL_ITEM.test(current[index] ?? "") ? [] : [current[index] ?? ""]));
    if (removed.length > 0 || foreign.length > 0) {
      const quoted = (texts: readonly string[]): string => texts.map((t) => JSON.stringify(t)).join(", ");
      const parts = [
        removed.length > 0 ? `lines of the tag changed or removed: ${quoted(removed)}` : "",
        added.length > 0 ? `lines added: ${quoted(added.map((index) => current[index] ?? ""))}` : "",
        foreign.length > 0 ? `not top-level items: ${quoted(foreign)}` : "",
      ].filter((part) => part !== "");
      fail(`${changelogRelPath}: section "## [${version}]" differs from its tag ${tag}: ${parts.join("; ")}`);
    }
    for (const index of added) {
      const heading = current.slice(0, index).findLast((line) => line.startsWith("### "))?.trimEnd() ?? "";
      moved.push({ heading, item: current[index] ?? "" });
    }
    console.log(`ssot-release: moved ${added.length} top-level item(s) of "## [${version}]" not in ${tag} back to "${UNRELEASED}"`);
    restores.push({ span, tagText });
  }
  if (restores.length === 0) return changelog;
  for (const { span, tagText } of restores.reverse()) lines.splice(span.start, span.end - span.start, ...tagText);
  const body = trimBlank(lines.slice(changelog.unreleasedStart + 1, changelog.unreleasedEnd));
  for (const { heading, item } of moved) addItem(body, heading, item);
  lines.splice(changelog.unreleasedStart + 1, changelog.unreleasedEnd - changelog.unreleasedStart - 1, "", ...body, "");
  return parseChangelog(changelogRelPath, lines);
}

export const gmt9Date = (nowMs = Date.now()): string => new Date(nowMs + 9 * 3600_000).toISOString().slice(0, 10);

function checkGitPreconditions(cwd: string, remote: string): void {
  const branch = git(cwd, "branch", "--show-current");
  if (branch !== "main") fail(`must be on main branch (currently on ${JSON.stringify(branch)})`);
  const dirty = git(cwd, "status", "--porcelain");
  if (dirty !== "") fail(`working tree has uncommitted changes:\n${dirty}`);
  git(cwd, "fetch", "--quiet", remote, "main");
  const ancestor = run(cwd, ["git", "merge-base", "--is-ancestor", `${remote}/main`, "HEAD"]);
  if (!ancestor.ok) fail(`HEAD (${git(cwd, "rev-parse", "--short", "HEAD")}) is behind or diverged from ${remote}/main`);
}

function commitIdentityArgs(cwd: string): string[] {
  if (process.env.GITHUB_ACTIONS === "true") {
    return ["-c", `user.name=${BOT_NAME}`, "-c", `user.email=${BOT_EMAIL}`];
  }
  const hasName = run(cwd, ["git", "config", "user.name"]).ok;
  const hasEmail = run(cwd, ["git", "config", "user.email"]).ok;
  if (hasName && hasEmail) return [];
  return ["-c", `user.name=${BOT_NAME}`, "-c", `user.email=${BOT_EMAIL}`];
}

export function executeRelease(options: ReleaseOptions): ReleaseOutcome {
  const pkgAbs = join(options.cwd, options.packageJson);
  const changelogAbs = join(options.cwd, options.changelog);
  if (!existsSync(changelogAbs)) fail(`${options.changelog} does not exist`);

  const current = readPackageVersion(pkgAbs);
  const currentVersion = parseVersion(current, options.packageJson);

  if (!options.dryRun) checkGitPreconditions(options.cwd, options.remote);

  const rawChangelog = readFileSync(changelogAbs, "utf8").split("\n");
  const parsed = parseChangelog(options.changelog, rawChangelog);
  const hasRemote = run(options.cwd, ["git", "remote", "get-url", options.remote]).ok;
  const changelog = hasRemote ? restorePublishedSections(options.cwd, options.remote, options.changelog, parsed) : parsed;

  const body = trimBlank(changelog.lines.slice(changelog.unreleasedStart + 1, changelog.unreleasedEnd));
  const autoBump = bumpFor(body);

  let version: string;
  if (options.mode === "auto") {
    if (autoBump === undefined) return { kind: "nothing-to-release" };
    version = bumpVersion(currentVersion, autoBump).join(".");
  } else if (typeof options.mode === "string") {
    if (body.length === 0) fail(`${options.changelog}: no entries under ${UNRELEASED}`);
    version = bumpVersion(currentVersion, options.mode).join(".");
  } else {
    if (body.length === 0) fail(`${options.changelog}: no entries under ${UNRELEASED}`);
    version = options.mode.version;
    if (compareVersions(version, current) <= 0) {
      fail(`target version ${version} must be greater than current ${options.packageJson} version ${current}`);
    }
  }

  const tag = `v${version}`;
  if (hasRemote) {
    const existingRemote = remoteVersionTags(options.cwd, options.remote);
    const highest = [...existingRemote.keys()]
      .map((t) => t.slice(1))
      .filter((v) => /^\d+\.\d+\.\d+$/.test(v))
      .sort((a, b) => compareVersions(b, a))[0];
    if (highest !== undefined && compareVersions(version, highest) <= 0) {
      fail(`target version ${version} must be greater than latest remote tag v${highest}`);
    }
    if (remoteRef(options.cwd, options.remote, `refs/tags/${tag}`) !== undefined) {
      fail(`tag ${tag} already exists on ${options.remote}`);
    }
  }

  const section = [UNRELEASED, "", `## [${version}] - ${gmt9Date()}`, "", ...body, ""];
  const nextLines = [
    ...changelog.lines.slice(0, changelog.unreleasedStart),
    ...section,
    ...changelog.lines.slice(changelog.unreleasedEnd),
  ];

  if (options.dryRun) {
    return { kind: "dry-run", version, tag, section: section.join("\n") };
  }

  writeFileSync(changelogAbs, nextLines.join("\n"));
  writePackageVersion(pkgAbs, version);
  git(options.cwd, "add", "--", options.changelog, options.packageJson);
  git(options.cwd, ...commitIdentityArgs(options.cwd), "commit", "--quiet", "-m", `chore: release ${version}`);
  const sha = git(options.cwd, "rev-parse", "HEAD");
  git(options.cwd, "tag", tag);

  if (options.push) {
    const push = run(options.cwd, [
      "git",
      "push",
      "--atomic",
      options.remote,
      "HEAD:refs/heads/main",
      `${sha}:refs/tags/${tag}`,
    ]);
    if (!push.ok) {
      run(options.cwd, ["git", "tag", "-d", tag]);
      fail(`push rejected (main and ${tag} were not pushed): ${push.stderr.trim()}`);
    }
  }

  return { kind: "released", version, tag, sha };
}

function writeGithubOutput(lines: readonly string[]): void {
  const output = process.env.GITHUB_OUTPUT;
  if (!output) return;
  writeFileSync(output, `${lines.join("\n")}\n`, { flag: "a" });
}

function main(): number {
  let outcome: ReleaseOutcome;
  try {
    outcome = executeRelease(parseArgs(Bun.argv.slice(2)));
  } catch (error) {
    if (!(error instanceof ReleaseFailure)) throw error;
    outcome = { kind: "failed", reason: error.message };
  }

  switch (outcome.kind) {
    case "released":
      console.log(`ssot-release: released ${outcome.tag} (${outcome.sha.slice(0, 12)})`);
      writeGithubOutput([
        "result=released",
        "should_release=true",
        `version=${outcome.version}`,
        `tag=${outcome.tag}`,
        `sha=${outcome.sha}`,
      ]);
      return 0;
    case "dry-run":
      console.log(`ssot-release: dry-run ${outcome.tag}`);
      console.log(outcome.section);
      writeGithubOutput(["result=dry-run", "should_release=false"]);
      return 0;
    case "nothing-to-release":
      console.log("ssot-release: nothing-to-release");
      writeGithubOutput(["result=nothing-to-release", "should_release=false"]);
      return 0;
    case "failed":
      console.error(`ssot-release: failed: ${outcome.reason}`);
      writeGithubOutput(["result=failed", "should_release=false"]);
      return 1;
    default: {
      const never: never = outcome;
      return never;
    }
  }
}

if (import.meta.main) {
  process.exit(main());
}
