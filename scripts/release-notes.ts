#!/usr/bin/env bun
import { readFileSync, writeFileSync } from "node:fs";
import { compareVersions } from "./release";

const CATEGORY_ORDER = ["Breaking Changes", "Added", "Changed", "Deprecated", "Removed", "Fixed", "Security"] as const;

export interface ChangelogVersionSpan {
  readonly version: string;
  readonly start: number;
  readonly end: number;
}

export function enumerateChangelogVersions(content: string): ChangelogVersionSpan[] {
  const lines = content.split("\n");
  const headingIdx: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.startsWith("## [")) headingIdx.push(i);
  }
  const spans: ChangelogVersionSpan[] = [];
  for (const idx of headingIdx) {
    const match = /^## \[(\d+\.\d+\.\d+)\]/.exec(lines[idx]!);
    if (!match) continue;
    const nextIdx = headingIdx.find((j) => j > idx) ?? lines.length;
    spans.push({ version: match[1]!, start: idx, end: nextIdx });
  }
  return spans;
}

export function mergeReleaseSections(content: string, floorExclusive: string | null, targetInclusive: string): string {
  const spans = enumerateChangelogVersions(content)
    .filter((v) => {
      if (compareVersions(v.version, targetInclusive) > 0) return false;
      if (floorExclusive === null) return compareVersions(v.version, targetInclusive) === 0;
      return compareVersions(v.version, floorExclusive) > 0;
    })
    .sort((a, b) => compareVersions(b.version, a.version));
  if (spans.length === 0) return "";

  const lines = content.split("\n");
  const seenCategories: string[] = [];
  const buckets = new Map<string, string[]>();
  const seenLines = new Set<string>();

  for (const span of spans) {
    let currentCat: string | null = null;
    let buf: string[] = [];
    const flushCurrent = (): void => {
      if (currentCat === null || buf.length === 0) return;
      let bucket = buckets.get(currentCat);
      if (!bucket) {
        bucket = [];
        buckets.set(currentCat, bucket);
        seenCategories.push(currentCat);
      }
      for (const line of buf) {
        const key = line.trim();
        if (key.length === 0 || seenLines.has(key)) continue;
        seenLines.add(key);
        bucket.push(line);
      }
    };
    for (let i = span.start + 1; i < span.end; i++) {
      const line = lines[i]!;
      const catMatch = /^### (.+?)\s*$/.exec(line);
      if (catMatch) {
        flushCurrent();
        currentCat = catMatch[1]!;
        buf = [];
        continue;
      }
      if (currentCat === null) continue;
      buf.push(line);
    }
    flushCurrent();
  }

  if (seenCategories.length === 0) return "";

  seenCategories.sort((a, b) => {
    const ai = CATEGORY_ORDER.indexOf(a as (typeof CATEGORY_ORDER)[number]);
    const bi = CATEGORY_ORDER.indexOf(b as (typeof CATEGORY_ORDER)[number]);
    if (ai !== -1 && bi !== -1) return ai - bi;
    if (ai !== -1) return -1;
    if (bi !== -1) return 1;
    return a.localeCompare(b);
  });

  const out: string[] = [];
  for (const cat of seenCategories) {
    const bucket = buckets.get(cat) ?? [];
    const collapsed: string[] = [];
    let prevBlank = false;
    for (const line of bucket) {
      const blank = line.trim().length === 0;
      if (blank && prevBlank) continue;
      collapsed.push(line);
      prevBlank = blank;
    }
    while (collapsed.length > 0 && collapsed[collapsed.length - 1]!.trim().length === 0) {
      collapsed.pop();
    }
    if (collapsed.length === 0) continue;
    out.push(`### ${cat}`, "", ...collapsed, "");
  }
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out.join("\n");
}

function resolvePublishedFloorTag(repo: string, targetVersion: string): string | null {
  const override = process.env.SSOT_RELEASE_NOTES_FLOOR;
  if (override !== undefined) {
    const stripped = override.replace(/^v/, "").trim();
    return stripped.length === 0 ? null : stripped;
  }
  const res = Bun.spawnSync(
    ["gh", "release", "list", "--repo", repo, "--limit", "200", "--exclude-drafts", "--exclude-pre-releases", "--json", "tagName,isDraft,isPrerelease"],
    { stdout: "pipe", stderr: "pipe" },
  );
  if (res.exitCode !== 0) {
    throw new Error(`gh release list failed (${res.exitCode}): ${res.stderr.toString().trim()}`);
  }
  const raw = JSON.parse(res.stdout.toString()) as unknown;
  if (!Array.isArray(raw)) {
    throw new Error(`gh release list returned non-array payload: ${typeof raw}`);
  }
  const candidates = (raw as { tagName?: unknown; isDraft?: unknown; isPrerelease?: unknown }[])
    .filter((t) => t.isDraft !== true && t.isPrerelease !== true)
    .map((t) => (typeof t.tagName === "string" ? t.tagName : ""))
    .filter((tag) => /^v\d+\.\d+\.\d+$/.test(tag))
    .filter((tag) => compareVersions(tag, targetVersion) < 0)
    .sort((a, b) => compareVersions(b, a));
  return candidates[0]?.replace(/^v/, "") ?? null;
}

function main(): number {
  const args = Bun.argv.slice(2);
  let changelogPath = "CHANGELOG.md";
  const positional: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === "--changelog") {
      const val = args[i + 1];
      if (!val) throw new Error("--changelog requires a path");
      changelogPath = val;
      i++;
    } else {
      positional.push(arg);
    }
  }

  const tagInput = positional[0] ?? process.env.GITHUB_REF_NAME ?? "";
  if (!tagInput) {
    console.error("usage: bun scripts/release-notes.ts <tag-or-version> [output-path] [--changelog path]");
    return 1;
  }
  const version = tagInput.replace(/^v/, "").trim();
  const outputPath = positional[1] ?? "release-notes.md";
  const repo = process.env.SSOT_REPO ?? process.env.GITHUB_REPOSITORY ?? "mouriya-s-lab/SSoT";
  const floor = resolvePublishedFloorTag(repo, version);
  const content = readFileSync(changelogPath, "utf8");
  const notes = mergeReleaseSections(content, floor, version);
  const footer =
    "Prebuilt `ssot` CLI installed by `install.sh`, distributed under the GNU Affero General Public License v3.0 or later (with bundled elkjs combined under the GPL-3.0-or-later branch of its dual license pursuant to Section 13 of GPLv3 / AGPLv3). Supports macOS arm64, Linux x64, and Linux arm64.";
  const body = notes ? `${notes}\n\n---\n\n${footer}\n` : `${footer}\n`;
  writeFileSync(outputPath, body);
  console.log(`Wrote release notes for v${version}${floor ? ` (floor v${floor})` : ""} -> ${outputPath}`);
  return 0;
}

if (import.meta.main) {
  process.exit(main());
}
