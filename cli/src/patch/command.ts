import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { replaceFile } from "../files";
import { dirname, join, resolve } from "node:path";
import { assertNever, format } from "../diag";
import { type JsonLike, isJsonObject } from "../json";
import { DEFAULT_LOCALE, type Locale, localeUsage, parseLocale } from "../locale";
import { readStdinText } from "../io";
import { type Repository, extractRevision, locateDesign, resolveCommit, uncommittedFiles } from "../git";
import { chooseOne, materialize, scanDesign } from "../readings";
import { type SiteDiagram, buildSite } from "../site";
import { withTempDir } from "../tempdir";
import { siteUnits } from "./apply";
import { PatchDecodeError, type TriStateUnits, decodeTriState } from "./decode";
import { diffDiagramUnits, metaOf, siteFingerprint } from "./diagram";
import { type PatchDiagram, diffFilePath, encodePatchFile, isDiffPath } from "./file";
import type { Unit } from "./units";

export type DiffAction =
  | { readonly kind: "plan"; readonly base: string; readonly json: boolean }
  | { readonly kind: "write"; readonly base: string; readonly source: { readonly kind: "stdin" } | { readonly kind: "file"; readonly path: string } }
  | { readonly kind: "clear" };

export interface DiffCliOptions {
  readonly design: string;
  readonly locale: Locale;
  readonly precisification: string | null;
  readonly action: DiffAction;
}

export type DiffCliParse =
  | { readonly kind: "ok"; readonly options: DiffCliOptions }
  | { readonly kind: "usage"; readonly message: string };

export interface DiffPlan {
  readonly base: string;
  readonly head: string;
  readonly diagrams: Readonly<Record<string, TriStateUnits>>;
}

export function parseDiffArgs(args: readonly string[]): DiffCliParse {
  const [design, ...flags] = args;
  if (design === undefined || design.startsWith("--")) return { kind: "usage", message: "diff requires <design>" };
  let locale: Locale | null = null;
  let base: string | null = null;
  let precisification: string | null = null;
  let source: { readonly kind: "stdin" } | { readonly kind: "file"; readonly path: string } | null = null;
  let plan = false;
  let json = false;
  let clear = false;
  for (let i = 0; i < flags.length; i++) {
    const flag = flags[i]!;
    const value = (): string | null => {
      const v = flags[++i];
      return v === undefined || v.startsWith("--") ? null : v;
    };
    if (flag.startsWith("--precisification=") || flag.startsWith("--prec=")) {
      if (precisification !== null) return { kind: "usage", message: "--precisification / --prec may only be specified once" };
      const v = flag.slice(flag.indexOf("=") + 1);
      if (v === "") return { kind: "usage", message: "--precisification requires a precisification name" };
      precisification = v;
      continue;
    }
    switch (flag) {
      case "--lang": {
        if (locale !== null) return { kind: "usage", message: "--lang may only be specified once" };
        const v = value();
        if (v === null) return { kind: "usage", message: "--lang requires a locale (zh or en)" };
        const parsed = parseLocale(v);
        if (parsed === null) return { kind: "usage", message: localeUsage(v) };
        locale = parsed;
        break;
      }
      case "--base": {
        if (base !== null) return { kind: "usage", message: "--base may only be specified once" };
        base = value();
        if (base === null) return { kind: "usage", message: "--base requires a git revision" };
        break;
      }
      case "--precisification":
      case "--prec": {
        if (precisification !== null) return { kind: "usage", message: "--precisification / --prec may only be specified once" };
        const v = value();
        if (v === null) return { kind: "usage", message: `${flag} requires a precisification name` };
        precisification = v;
        break;
      }
      case "--stdin":
        if (source !== null) return { kind: "usage", message: "--stdin and --file are mutually exclusive" };
        source = { kind: "stdin" };
        break;
      case "--file": {
        if (source !== null) return { kind: "usage", message: "--stdin and --file are mutually exclusive" };
        const v = value();
        if (v === null) return { kind: "usage", message: "--file requires a path" };
        source = { kind: "file", path: resolve(v) };
        break;
      }
      case "--plan":
        plan = true;
        break;
      case "--json":
        json = true;
        break;
      case "--clear":
        clear = true;
        break;
      default:
        return { kind: "usage", message: `diff does not accept option ${flag}` };
    }
  }
  const common = { design: resolve(design), locale: locale ?? DEFAULT_LOCALE, precisification };
  if (clear) {
    if (base !== null || source !== null || plan || json) {
      return { kind: "usage", message: "--clear cannot be combined with --base, --stdin, --file, --plan, or --json" };
    }
    return { kind: "ok", options: { ...common, action: { kind: "clear" } } };
  }
  if (plan) {
    if (source !== null) return { kind: "usage", message: "--plan cannot be combined with --stdin or --file" };
    if (base === null) return { kind: "usage", message: "diff --plan requires --base <rev>" };
    return { kind: "ok", options: { ...common, action: { kind: "plan", base, json } } };
  }
  if (json) return { kind: "usage", message: "--json is only valid with --plan" };
  if (base === null) return { kind: "usage", message: "diff requires --base <rev> or --clear" };
  if (source === null) return { kind: "usage", message: "diff requires --stdin, --file <json>, or --plan" };
  return { kind: "ok", options: { ...common, action: { kind: "write", base, source } } };
}

type Spec =
  | { readonly kind: "ok"; readonly diagrams: ReadonlyMap<string, TriStateUnits> }
  | { readonly kind: "invalid"; readonly message: string };

const ALLOWED_SPEC_KEYS: ReadonlySet<string> = new Set(["removed", "added", "changed"]);

function parseSpec(raw: string): Spec {
  let parsed: JsonLike;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return { kind: "invalid", message: `差异清单不是合法 JSON：${e instanceof Error ? e.message : String(e)}` };
  }
  if (!isJsonObject(parsed)) {
    return { kind: "invalid", message: '差异清单顶层必须是 { "<图 id>": { "removed": [...], "added": [...], "changed": [...] } }' };
  }
  const out = new Map<string, TriStateUnits>();
  for (const [id, entry] of Object.entries(parsed)) {
    if (!isJsonObject(entry)) {
      return { kind: "invalid", message: `图 ${id} 的条目必须是 { "removed": [...], "added": [...], "changed": [...] }` };
    }
    const extra = Object.keys(entry).filter((k) => !ALLOWED_SPEC_KEYS.has(k));
    if (extra.length > 0) {
      return { kind: "invalid", message: `图 ${id} 的条目只接受 removed、added 与 changed，多出 ${extra.join("、")}` };
    }
    try {
      out.set(id, decodeTriState(entry, id, true));
    } catch (e) {
      if (e instanceof PatchDecodeError) return { kind: "invalid", message: e.message };
      throw e;
    }
  }
  return { kind: "ok", diagrams: out };
}

interface Side {
  readonly diagrams: ReadonlyMap<string, SiteDiagram>;
  readonly units: ReadonlyMap<string, readonly Unit[]>;
}

type Built = { readonly kind: "ok"; readonly side: Side } | { readonly kind: "failed"; readonly message: string };

async function buildSide(root: string | null, locale: Locale, label: string): Promise<Built> {
  if (root === null) return { kind: "ok", side: { diagrams: new Map(), units: new Map() } };
  const site = await buildSite(join(root, "structure"), locale);
  if (site.kind === "failed") return { kind: "failed", message: `${label}的设计编译失败：\n${site.diagnostics.map(format).join("\n")}` };
  return { kind: "ok", side: { diagrams: new Map(site.diagrams.map((d) => [d.id, d])), units: siteUnits(site.diagrams, site.workbench) } };
}

function problemsOf(
  id: string,
  before: readonly Unit[] | undefined,
  after: readonly Unit[] | undefined,
  listed: TriStateUnits,
): string[] {
  const problems: string[] = [];
  if (before === undefined && after === undefined) return [`图 ${id} 在修改前与修改后都不存在`];
  const old = new Map((before ?? []).map((u) => [u.id, u.fingerprint]));
  const now = new Map((after ?? []).map((u) => [u.id, u.fingerprint]));
  const actual = diffDiagramUnits(before, after);
  const actualChanged = new Set(actual.changed);
  const listedRemoved = new Set(listed.removed);
  const listedAdded = new Set(listed.added);
  const listedChanged = new Set(listed.changed);

  for (const u of listed.removed) {
    if (!old.has(u)) problems.push(`图 ${id}：removed 的单元 ${u} 在修改前不存在`);
    else if (now.has(u)) {
      if (actualChanged.has(u)) problems.push(`图 ${id}：单元 ${u} 已改动而非删除，应列入 changed 而不是 removed`);
      else problems.push(`图 ${id}：单元 ${u} 未改动，不应列入 removed`);
    }
  }
  for (const u of listed.added) {
    if (!now.has(u)) problems.push(`图 ${id}：added 的单元 ${u} 在修改后不存在`);
    else if (old.has(u)) {
      if (actualChanged.has(u)) problems.push(`图 ${id}：单元 ${u} 已改动而非新增，应列入 changed 而不是 added`);
      else problems.push(`图 ${id}：单元 ${u} 未改动，不应列入 added`);
    }
  }
  for (const u of listed.changed) {
    if (!old.has(u) && !now.has(u)) problems.push(`图 ${id}：changed 的单元 ${u} 在修改前与修改后都不存在`);
    else if (!old.has(u)) problems.push(`图 ${id}：单元 ${u} 是新增的，应列入 added 而不是 changed`);
    else if (!now.has(u)) problems.push(`图 ${id}：单元 ${u} 已删除，应列入 removed 而不是 changed`);
    else if (!actualChanged.has(u)) problems.push(`图 ${id}：单元 ${u} 未改动，不应列入 changed`);
  }

  for (const u of actual.removed) {
    if (!listedRemoved.has(u) && !listedChanged.has(u)) problems.push(`图 ${id}：单元 ${u} 已删除，未列入 removed`);
  }
  for (const u of actual.added) {
    if (!listedAdded.has(u) && !listedChanged.has(u)) problems.push(`图 ${id}：单元 ${u} 是新增的，未列入 added`);
  }
  for (const u of actual.changed) {
    if (!listedChanged.has(u) && !listedRemoved.has(u) && !listedAdded.has(u)) problems.push(`图 ${id}：单元 ${u} 已改动，未列入 changed`);
  }
  return problems;
}

const ignoredForDiff = (rel: string): boolean => isDiffPath(rel) || rel.split("/").some((part) => part.startsWith("."));

function readingRoot(root: string, reading: string | null, dest: string, label: string): string | { readonly error: string } {
  const files = scanDesign(root);
  const choice = chooseOne(files, reading);
  switch (choice.kind) {
    case "usage":
      return { error: `${label}：${choice.message}` };
    case "plain":
      return root;
    case "one":
      return materialize(files, choice.reading, dest).root;
    default:
      return assertNever(choice);
  }
}

function buildPlanDiagrams(before: Side, after: Side): Record<string, TriStateUnits> {
  const ids = [...new Set([...before.units.keys(), ...after.units.keys()])].sort();
  const diagrams: Record<string, TriStateUnits> = {};
  for (const id of ids) {
    const diff = diffDiagramUnits(before.units.get(id), after.units.get(id));
    if (diff.removed.length > 0 || diff.added.length > 0 || diff.changed.length > 0) {
      diagrams[id] = diff;
    }
  }
  return diagrams;
}

function formatPlanHuman(plan: DiffPlan): string {
  const entries = Object.entries(plan.diagrams);
  if (entries.length === 0) {
    return `差异探测（${plan.base.slice(0, 12)} -> ${plan.head.slice(0, 12)}）：没有可见的单元改动`;
  }
  const lines = [`差异探测（${plan.base.slice(0, 12)} -> ${plan.head.slice(0, 12)}，${entries.length} 张图有改动）：`];
  for (const [id, d] of entries) {
    const parts: string[] = [];
    if (d.removed.length > 0) parts.push(`removed=[${d.removed.join(", ")}]`);
    if (d.added.length > 0) parts.push(`added=[${d.added.join(", ")}]`);
    if (d.changed.length > 0) parts.push(`changed=[${d.changed.join(", ")}]`);
    lines.push(`- ${id}: ${parts.join("; ")}`);
  }
  return lines.join("\n");
}

async function planDiff(
  repository: Repository,
  options: DiffCliOptions,
  base: string,
  json: boolean,
  precisification: string | null,
): Promise<number> {
  const baseSha = resolveCommit(repository, base);
  if (baseSha === null) {
    console.log(`拒绝探测差异：--base ${base} 不是这个仓库里的提交`);
    return 2;
  }
  const headSha = resolveCommit(repository, "HEAD");
  if (headSha === null) {
    console.log("拒绝探测差异：仓库还没有任何提交");
    return 2;
  }
  return withTempDir("/tmp/ssot-diff-plan-", async (dir) => {
    const oldDir = join(dir, "base");
    mkdirSync(oldDir, { recursive: true });
    const extractedBase = extractRevision(repository, baseSha, oldDir);
    if (extractedBase !== null) {
      console.log(`错误：取出 ${base} 的设计失败：${extractedBase}`);
      return { kind: "discard", value: 2 };
    }
    const dirty = uncommittedFiles(repository, ignoredForDiff);
    let headSourceDir = options.design;
    if (dirty.length > 0) {
      const headDir = join(dir, "head");
      mkdirSync(headDir, { recursive: true });
      const extractedHead = extractRevision(repository, headSha, headDir);
      if (extractedHead !== null) {
        console.log(`错误：取出 HEAD 的设计失败：${extractedHead}`);
        return { kind: "discard", value: 2 };
      }
      headSourceDir = headDir;
    }
    const hadBase = existsSync(join(oldDir, "structure"));
    const hadHead = existsSync(join(headSourceDir, "structure"));
    const oldRoot = hadBase ? readingRoot(oldDir, precisification, join(dir, "base-reading"), `修改前（${base}）`) : null;
    const newRoot = hadHead ? readingRoot(headSourceDir, precisification, join(dir, "head-reading"), "修改后（HEAD）") : null;
    for (const root of [oldRoot, newRoot]) {
      if (root !== null && typeof root !== "string") {
        console.log(`错误：${root.error}`);
        return { kind: "discard", value: 2 };
      }
    }
    const [before, after] = await Promise.all([
      buildSide(typeof oldRoot === "string" ? oldRoot : null, options.locale, `修改前（${base}）`),
      buildSide(typeof newRoot === "string" ? newRoot : null, options.locale, "修改后（HEAD）"),
    ]);
    if (before.kind === "failed" || after.kind === "failed") {
      for (const built of [before, after]) if (built.kind === "failed") console.log(built.message);
      return { kind: "discard", value: 2 };
    }
    const plan: DiffPlan = {
      base: baseSha,
      head: headSha,
      diagrams: buildPlanDiagrams(before.side, after.side),
    };
    if (json) console.log(JSON.stringify(plan, null, 2));
    else console.log(formatPlanHuman(plan));
    return { kind: "discard", value: 0 };
  });
}

async function writeDiff(
  repository: Repository,
  options: DiffCliOptions,
  base: string,
  source: DiffAction & { readonly kind: "write" },
  precisification: string | null,
): Promise<number> {
  const dirty = uncommittedFiles(repository, ignoredForDiff);
  if (dirty.length > 0) {
    console.log(`拒绝写入差异快照：设计里有未提交的改动，先提交再写入：\n${dirty.map((f) => `  ${f}`).join("\n")}`);
    return 2;
  }
  const baseSha = resolveCommit(repository, base);
  if (baseSha === null) {
    console.log(`拒绝写入差异快照：--base ${base} 不是这个仓库里的提交`);
    return 2;
  }
  const headSha = resolveCommit(repository, "HEAD");
  if (headSha === null) {
    console.log("拒绝写入差异快照：仓库还没有任何提交");
    return 2;
  }
  const raw = source.source.kind === "file" ? readFileSync(source.source.path, "utf8") : await readStdinText();
  const spec = parseSpec(raw);
  if (spec.kind === "invalid") {
    console.log(`错误：${spec.message}`);
    return 2;
  }
  return withTempDir("/tmp/ssot-diff-", async (dir) => {
    const oldDir = join(dir, "base");
    mkdirSync(oldDir, { recursive: true });
    const extracted = extractRevision(repository, baseSha, oldDir);
    if (extracted !== null) {
      console.log(`错误：取出 ${base} 的设计失败：${extracted}`);
      return { kind: "discard", value: 2 };
    }
    const hadDesign = existsSync(join(oldDir, "structure"));
    const oldRoot = hadDesign ? readingRoot(oldDir, precisification, join(dir, "base-reading"), `修改前（${base}）`) : null;
    const newRoot = readingRoot(options.design, precisification, join(dir, "head-reading"), "修改后");
    for (const root of [oldRoot, newRoot]) {
      if (root !== null && typeof root !== "string") {
        console.log(`错误：${root.error}`);
        return { kind: "discard", value: 2 };
      }
    }
    const [before, after] = await Promise.all([
      buildSide(typeof oldRoot === "string" ? oldRoot : null, options.locale, `修改前（${base}）`),
      buildSide(typeof newRoot === "string" ? newRoot : null, options.locale, "修改后"),
    ]);
    if (before.kind === "failed" || after.kind === "failed") {
      for (const built of [before, after]) if (built.kind === "failed") console.log(built.message);
      return { kind: "discard", value: 2 };
    }
    const emptyTri: TriStateUnits = { removed: [], added: [], changed: [] };
    const ids = [...new Set([...before.side.units.keys(), ...after.side.units.keys(), ...spec.diagrams.keys()])];
    const problems = ids.flatMap((id) =>
      problemsOf(id, before.side.units.get(id), after.side.units.get(id), spec.diagrams.get(id) ?? emptyTri),
    );
    if (problems.length > 0) {
      console.log(`差异清单与修改前后的设计不一致，没有写入：\n${problems.map((p) => `- ${p}`).join("\n")}`);
      return { kind: "discard", value: 1 };
    }
    const diagrams = new Map<string, PatchDiagram>();
    for (const [id, listed] of spec.diagrams) {
      if (listed.removed.length === 0 && listed.added.length === 0 && listed.changed.length === 0) continue;
      const old = before.side.units.get(id) ?? [];
      const shown = before.side.diagrams.get(id) ?? after.side.diagrams.get(id);
      if (shown === undefined) continue;
      const beforeKeys = new Set([...listed.removed, ...listed.changed]);
      diagrams.set(id, {
        meta: metaOf(shown),
        removed: listed.removed,
        added: listed.added,
        changed: listed.changed,
        order: old.map((u) => u.id),
        before: new Map(old.filter((u) => beforeKeys.has(u.id)).map((u) => [u.id, u.value])),
      });
    }
    if (diagrams.size === 0) {
      console.log(`修改前（${base}）与当前设计之间没有可见的单元改动，没有写入差异快照`);
      return { kind: "discard", value: 1 };
    }
    const target = diffFilePath(options.design, options.locale, precisification);
    mkdirSync(dirname(target), { recursive: true });
    replaceFile(target, encodePatchFile({ base: baseSha, head: headSha, fingerprint: siteFingerprint(after.side.units), diagrams }));
    const removed = [...diagrams.values()].reduce((n, d) => n + d.removed.length, 0);
    const added = [...diagrams.values()].reduce((n, d) => n + d.added.length, 0);
    const changed = [...diagrams.values()].reduce((n, d) => n + d.changed.length, 0);
    console.log(`已写入差异快照 → ${target}（${diagrams.size} 张图，删除 ${removed}、新增 ${added}、改动 ${changed} 个单元；修改前取自 ${baseSha.slice(0, 12)}）`);
    return { kind: "discard", value: 0 };
  });
}

export async function runDiffCommand(options: DiffCliOptions, precisification: string | null = null): Promise<number> {
  if (precisification !== null && options.precisification !== null) {
    console.log("usage error: --precisification / --prec may only be specified once");
    return 2;
  }
  const effectivePrec = precisification ?? options.precisification;
  const located = locateDesign(options.design);
  if (located.kind === "refused") {
    console.log(`refused: ${located.message}`);
    return 2;
  }
  switch (options.action.kind) {
    case "clear": {
      const choice = chooseOne(scanDesign(options.design), effectivePrec);
      if (choice.kind === "usage") {
        console.log(`usage error: ${choice.message}`);
        return 2;
      }
      const selected = choice.kind === "one" ? choice.reading : null;
      const target = diffFilePath(options.design, options.locale, selected);
      if (!existsSync(target)) {
        console.log(`没有差异快照：${target}`);
        return 0;
      }
      rmSync(target);
      console.log(`已移除差异快照 ${target}`);
      return 0;
    }
    case "plan":
      return planDiff(located.repository, options, options.action.base, options.action.json, effectivePrec);
    case "write":
      return writeDiff(located.repository, options, options.action.base, options.action, effectivePrec);
    default:
      return assertNever(options.action);
  }
}
