import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { assertNever, format } from "../diag";
import { type JsonLike, isJsonObject } from "../json";
import { DEFAULT_LOCALE, type Locale, localeUsage, parseLocale } from "../locale";
import { readStdinText } from "../io";
import { type Repository, extractRevision, locateDesign, resolveCommit, uncommittedFiles } from "../git";
import { chooseOne, materialize, scanDesign, variantPath } from "../readings";
import { type SiteDiagram, buildSite } from "../site";
import { withTempDir } from "../tempdir";
import { siteUnits } from "./apply";
import { metaOf, siteFingerprint } from "./diagram";
import { type PatchDiagram, encodePatchFile, isPatchPath, patchFilePath } from "./file";
import type { Unit } from "./units";

export type PatchAction =
  | { readonly kind: "write"; readonly base: string; readonly source: { readonly kind: "stdin" } | { readonly kind: "file"; readonly path: string } }
  | { readonly kind: "clear" };

export interface PatchCliOptions {
  readonly design: string;
  readonly locale: Locale;
  readonly action: PatchAction;
}

export type PatchCliParse = { readonly kind: "ok"; readonly options: PatchCliOptions } | { readonly kind: "usage"; readonly message: string };

export function parsePatchArgs(args: readonly string[]): PatchCliParse {
  const [design, ...flags] = args;
  if (design === undefined || design.startsWith("--")) return { kind: "usage", message: "explain patch 需要 <design>" };
  let locale: Locale | null = null;
  let base: string | null = null;
  let source: { readonly kind: "stdin" } | { readonly kind: "file"; readonly path: string } | null = null;
  let clear = false;
  for (let i = 0; i < flags.length; i++) {
    const flag = flags[i]!;
    const value = (): string | null => {
      const v = flags[++i];
      return v === undefined || v.startsWith("--") ? null : v;
    };
    switch (flag) {
      case "--lang": {
        if (locale !== null) return { kind: "usage", message: "--lang 只能给一次" };
        const v = value();
        if (v === null) return { kind: "usage", message: "--lang 需要一个语言" };
        const parsed = parseLocale(v);
        if (parsed === null) return { kind: "usage", message: localeUsage(v) };
        locale = parsed;
        break;
      }
      case "--base": {
        if (base !== null) return { kind: "usage", message: "--base 只能给一次" };
        base = value();
        if (base === null) return { kind: "usage", message: "--base 需要一个 git 提交" };
        break;
      }
      case "--stdin":
        if (source !== null) return { kind: "usage", message: "--stdin 与 --file 只能指定一个" };
        source = { kind: "stdin" };
        break;
      case "--file": {
        if (source !== null) return { kind: "usage", message: "--stdin 与 --file 只能指定一个" };
        const v = value();
        if (v === null) return { kind: "usage", message: "--file 需要一个路径" };
        source = { kind: "file", path: resolve(v) };
        break;
      }
      case "--clear":
        clear = true;
        break;
      default:
        return { kind: "usage", message: `explain patch 不识别参数 ${flag}` };
    }
  }
  const common = { design: resolve(design), locale: locale ?? DEFAULT_LOCALE };
  if (clear) {
    if (base !== null || source !== null) return { kind: "usage", message: "--clear 不与 --base、--stdin、--file 一起使用" };
    return { kind: "ok", options: { ...common, action: { kind: "clear" } } };
  }
  if (base === null) return { kind: "usage", message: "explain patch 需要 --base <提交> 或 --clear" };
  if (source === null) return { kind: "usage", message: "explain patch 需要 --stdin 或 --file <json>" };
  return { kind: "ok", options: { ...common, action: { kind: "write", base, source } } };
}

interface Listed {
  readonly remove: readonly string[];
  readonly add: readonly string[];
}

type Spec = { readonly kind: "ok"; readonly diagrams: ReadonlyMap<string, Listed> } | { readonly kind: "invalid"; readonly message: string };

function unitList(value: JsonLike | undefined, at: string): readonly string[] | string {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every((v): v is string => typeof v === "string")) return `${at} 必须是单元 id 的字符串数组`;
  const seen = new Set<string>();
  for (const id of value) {
    if (seen.has(id)) return `${at} 重复列出 ${id}`;
    seen.add(id);
  }
  return value;
}

function parseSpec(raw: string): Spec {
  let parsed: JsonLike;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return { kind: "invalid", message: `对照补丁清单不是合法 JSON：${e instanceof Error ? e.message : String(e)}` };
  }
  if (!isJsonObject(parsed)) return { kind: "invalid", message: "对照补丁清单顶层必须是 { \"<图 id>\": { \"remove\": [...], \"add\": [...] } }" };
  const out = new Map<string, Listed>();
  for (const [id, entry] of Object.entries(parsed)) {
    if (!isJsonObject(entry)) return { kind: "invalid", message: `图 ${id} 的条目必须是 { "remove": [...], "add": [...] }` };
    const extra = Object.keys(entry).filter((k) => k !== "remove" && k !== "add");
    if (extra.length > 0) return { kind: "invalid", message: `图 ${id} 的条目只接受 remove 与 add，多出 ${extra.join("、")}` };
    const remove = unitList(entry["remove"], `${id}.remove`);
    if (typeof remove === "string") return { kind: "invalid", message: remove };
    const add = unitList(entry["add"], `${id}.add`);
    if (typeof add === "string") return { kind: "invalid", message: add };
    out.set(id, { remove, add });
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

function problemsOf(id: string, before: readonly Unit[] | undefined, after: readonly Unit[] | undefined, listed: Listed): string[] {
  const problems: string[] = [];
  if (before === undefined && after === undefined) return [`图 ${id} 在修改前与修改后都不存在`];
  const old = new Map((before ?? []).map((u) => [u.id, u.fingerprint]));
  const now = new Map((after ?? []).map((u) => [u.id, u.fingerprint]));
  const remove = new Set(listed.remove);
  const add = new Set(listed.add);
  for (const u of listed.remove) if (!old.has(u)) problems.push(`图 ${id}：remove 的单元 ${u} 在修改前不存在`);
  for (const u of listed.add) if (!now.has(u)) problems.push(`图 ${id}：add 的单元 ${u} 在修改后不存在`);
  for (const [u, fp] of old) {
    if (remove.has(u)) continue;
    const later = now.get(u);
    if (later === undefined) problems.push(`图 ${id}：单元 ${u} 已删除，未列入 remove`);
    else if (add.has(u)) problems.push(`图 ${id}：单元 ${u} 列入了 add 而没有列入 remove；替换单元时新旧两边都要整块列出`);
    else if (later !== fp) problems.push(`图 ${id}：单元 ${u} 已改动，需同时列入 remove 与 add`);
  }
  for (const u of now.keys()) {
    if (add.has(u)) continue;
    if (!old.has(u)) problems.push(`图 ${id}：单元 ${u} 是新增的，未列入 add`);
    else if (remove.has(u)) problems.push(`图 ${id}：单元 ${u} 列入了 remove 而修改后仍在；替换单元时需同时列入 add`);
  }
  return problems;
}

const ignoredForPatch = (rel: string): boolean => isPatchPath(rel) || rel.split("/").some((part) => part.startsWith("."));

function targetPath(design: string, locale: Locale, reading: string | null): string {
  const plain = patchFilePath(design, locale);
  return reading === null ? plain : join(dirname(plain), variantPath("patch.json", reading));
}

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

async function writePatch(repository: Repository, options: PatchCliOptions, base: string, source: PatchAction & { readonly kind: "write" }, reading: string | null): Promise<number> {
  const dirty = uncommittedFiles(repository, ignoredForPatch);
  if (dirty.length > 0) {
    console.log(`拒绝写入对照补丁：设计里有未提交的改动，先提交再写补丁：\n${dirty.map((f) => `  ${f}`).join("\n")}`);
    return 2;
  }
  const baseSha = resolveCommit(repository, base);
  if (baseSha === null) {
    console.log(`拒绝写入对照补丁：--base ${base} 不是这个仓库里的提交`);
    return 2;
  }
  const headSha = resolveCommit(repository, "HEAD");
  if (headSha === null) {
    console.log("拒绝写入对照补丁：仓库还没有任何提交");
    return 2;
  }
  const raw = source.source.kind === "file" ? readFileSync(source.source.path, "utf8") : await readStdinText();
  const spec = parseSpec(raw);
  if (spec.kind === "invalid") {
    console.log(`错误：${spec.message}`);
    return 2;
  }
  return withTempDir("/tmp/ssot-patch-", async (dir) => {
    const oldDir = join(dir, "base");
    mkdirSync(oldDir, { recursive: true });
    const extracted = extractRevision(repository, baseSha, oldDir);
    if (extracted !== null) {
      console.log(`错误：取出 ${base} 的设计失败：${extracted}`);
      return { kind: "discard", value: 2 };
    }
    const hadDesign = existsSync(join(oldDir, "structure"));
    const oldRoot = hadDesign ? readingRoot(oldDir, reading, join(dir, "base-reading"), `修改前（${base}）`) : null;
    const newRoot = readingRoot(options.design, reading, join(dir, "head-reading"), "修改后");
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
    const ids = [...new Set([...before.side.units.keys(), ...after.side.units.keys(), ...spec.diagrams.keys()])];
    const problems = ids.flatMap((id) =>
      problemsOf(id, before.side.units.get(id), after.side.units.get(id), spec.diagrams.get(id) ?? { remove: [], add: [] }),
    );
    if (problems.length > 0) {
      console.log(`对照补丁与修改前后的设计不一致，没有写入：\n${problems.map((p) => `- ${p}`).join("\n")}`);
      return { kind: "discard", value: 1 };
    }
    const diagrams = new Map<string, PatchDiagram>();
    for (const [id, listed] of spec.diagrams) {
      if (listed.remove.length === 0 && listed.add.length === 0) continue;
      const old = before.side.units.get(id) ?? [];
      const shown = before.side.diagrams.get(id) ?? after.side.diagrams.get(id);
      if (shown === undefined) continue;
      const removeSet = new Set(listed.remove);
      diagrams.set(id, {
        meta: metaOf(shown),
        remove: listed.remove,
        add: listed.add,
        order: old.map((u) => u.id),
        removed: new Map(old.filter((u) => removeSet.has(u.id)).map((u) => [u.id, u.value])),
      });
    }
    if (diagrams.size === 0) {
      console.log(`修改前（${base}）与当前设计之间没有可见的单元改动，没有写入对照补丁`);
      return { kind: "discard", value: 1 };
    }
    const target = targetPath(options.design, options.locale, reading);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, encodePatchFile({ base: baseSha, head: headSha, fingerprint: siteFingerprint(after.side.units), diagrams }));
    const removed = [...diagrams.values()].reduce((n, d) => n + d.remove.length, 0);
    const added = [...diagrams.values()].reduce((n, d) => n + d.add.length, 0);
    console.log(`已写入对照补丁 → ${target}（${diagrams.size} 张图，修改前 ${removed} 个单元，修改后 ${added} 个单元；修改前取自 ${baseSha.slice(0, 12)}）`);
    return { kind: "discard", value: 0 };
  });
}

export async function runPatchCommand(options: PatchCliOptions, reading: string | null): Promise<number> {
  const located = locateDesign(options.design);
  if (located.kind === "refused") {
    console.log(`拒绝运行：${located.message}`);
    return 2;
  }
  switch (options.action.kind) {
    case "clear": {
      const target = targetPath(options.design, options.locale, reading);
      if (!existsSync(target)) {
        console.log(`没有对照补丁：${target}`);
        return 0;
      }
      rmSync(target);
      console.log(`已移除对照补丁 ${target}`);
      return 0;
    }
    case "write":
      return writePatch(located.repository, options, options.action.base, options.action, reading);
    default:
      return assertNever(options.action);
  }
}
