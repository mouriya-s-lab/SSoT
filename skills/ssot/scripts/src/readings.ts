import { type Dirent, type Stats, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";
import { type Diagnostic, type Position, assertNever, diag, formatAt, global } from "./diag";
import { moduleNameOf } from "./model";
import { type CommentPrefix, reqIdsIn } from "./reqrefs";

const PRECISIFICATION = /^[A-Za-z][A-Za-z0-9_]*$/;
const GEN_OUTPUTS: readonly string[] = [".gen/contract.qnt", ".gen/structure.json"];

type FileName =
  | { readonly kind: "plain" }
  | { readonly kind: "variant"; readonly base: string; readonly reading: string }
  | { readonly kind: "invalid"; readonly reason: string };

function parseFileName(name: string): FileName {
  if (!name.includes("@")) return { kind: "plain" };
  const last = extname(name);
  const ext = last.includes("@") ? "" : last;
  const stemAndReading = name.slice(0, name.length - ext.length);
  const parts = stemAndReading.split("@");
  if (parts.length !== 2) return { kind: "invalid", reason: "filename may contain at most one '@'" };
  const [stem, reading] = parts as [string, string];
  if (stem.length === 0) return { kind: "invalid", reason: "missing base filename before '@'" };
  if (!PRECISIFICATION.test(reading)) return { kind: "invalid", reason: `precisification name ${JSON.stringify(reading)} does not match ^[A-Za-z][A-Za-z0-9_]*$` };
  return { kind: "variant", base: `${stem}${ext}`, reading };
}

type FileRole = "source" | "explain" | "generated" | "requirements" | "plain";

function sourceExtension(dir: string): string | null {
  switch (dir) {
    case "structure":
      return ".c4";
    case "theory":
    case "contract":
      return ".vdmsl";
    case "behavior":
      return ".qnt";
    case "explain":
      return ".json";
    default:
      return null;
  }
}

function roleOf(rel: string): FileRole {
  const [top, ...deeper] = rel.split("/") as [string, ...string[]];
  const ext = extname(rel);
  if (deeper.length === 0) return top.startsWith("requirements@") && ext === ".md" ? "requirements" : "plain";
  if (top === ".gen") return deeper.length === 1 ? "generated" : "plain";
  if (sourceExtension(top) !== ext) return "plain";
  return top === "explain" ? "explain" : "source";
}

function classify(rel: string): { readonly role: FileRole; readonly name: FileName } {
  const role = roleOf(rel);
  const parsed = parseFileName(basename(rel));
  switch (role) {
    case "plain":
      return { role, name: { kind: "plain" } };
    case "generated":
      return { role, name: parsed.kind === "variant" && GEN_OUTPUTS.includes(`.gen/${parsed.base}`) ? parsed : { kind: "plain" } };
    case "source":
    case "explain":
    case "requirements":
      return { role, name: parsed };
    default:
      return assertNever(role);
  }
}

export function groupPathOf(rel: string): string {
  const { name } = classify(rel);
  switch (name.kind) {
    case "variant": {
      const dir = dirname(rel);
      return dir === "." ? name.base : `${dir}/${name.base}`;
    }
    case "plain":
    case "invalid":
      return rel;
    default:
      return assertNever(name);
  }
}

export interface FileGroup {
  readonly path: string;
  readonly plain: boolean;
  readonly variants: ReadonlyMap<string, string>;
}

export interface DesignFiles {
  readonly root: string;
  readonly readings: readonly string[];
  readonly diagnostics: readonly Diagnostic[];
  readonly groups: ReadonlyMap<string, FileGroup>;
}

const UNREADABLE_LINK: ReadonlySet<string> = new Set(["ENOENT", "ELOOP", "ENOTDIR", "EACCES"]);

function statReadable(full: string): Stats | null {
  try {
    return statSync(full);
  } catch (error) {
    if (error instanceof Error && "code" in error && typeof error.code === "string" && UNREADABLE_LINK.has(error.code)) return null;
    throw error;
  }
}

function isDesignFile(entry: Dirent, full: string): boolean {
  return entry.isFile() || (entry.isSymbolicLink() && statReadable(full)?.isFile() === true);
}

export function filesIn(dir: string, ext: string): string[] {
  if (statReadable(dir)?.isDirectory() !== true) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.name.endsWith(ext) && isDesignFile(entry, join(dir, entry.name)))
    .map((entry) => entry.name)
    .sort()
    .map((name) => join(dir, name));
}

export function filesUnder(dir: string, accepts: (name: string) => boolean, skipsDirectory: (name: string) => boolean): string[] {
  const out: string[] = [];
  const visit = (current: string): void => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        if (!skipsDirectory(entry.name)) visit(full);
      } else if (accepts(entry.name) && isDesignFile(entry, full)) out.push(full);
    }
  };
  if (statReadable(dir)?.isDirectory() === true) visit(dir);
  return out.sort();
}

function walk(root: string, rel: string, out: string[]): void {
  for (const entry of readdirSync(join(root, rel), { withFileTypes: true })) {
    if (entry.name === ".git") continue;
    const path = rel === "" ? entry.name : `${rel}/${entry.name}`;
    if (entry.isDirectory()) walk(root, path, out);
    else if (isDesignFile(entry, join(root, path))) out.push(path);
  }
}

export function pageSlug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function distinctReadings(root: string, found: ReadonlyMap<string, string>, diagnostics: Diagnostic[]): string[] {
  const kept: string[] = [];
  const holders = new Map<string, string>();
  for (const reading of [...found.keys()].sort()) {
    const slug = pageSlug(reading);
    const holder = holders.get(slug);
    if (holder === undefined) {
      holders.set(slug, reading);
      kept.push(reading);
      continue;
    }
    diagnostics.push(
      diag(
        "precisification.name",
        global,
        { file: join(root, found.get(reading)!), line: 1, col: 1 },
        `precisification '${reading}' collides with '${holder}' (case-insensitive or same serve slug '${slug}')`,
      ),
    );
  }
  return kept;
}

function substance(root: string, path: string): string {
  const comment: CommentPrefix = extname(path) === ".vdmsl" ? "--" : "//";
  return readFileSync(join(root, path), "utf8")
    .split("\n")
    .map((line) => line.trim())
    .flatMap((line) => line === "" ? [] : line.startsWith(comment) ? reqIdsIn(line) : [line])
    .join("\n");
}

interface VariantGroup {
  readonly stem: string;
  readonly plain: string | null;
  readonly variants: readonly { readonly path: string; readonly reading: string; readonly content: string }[];
  readonly effective: readonly (string | null)[];
}

function variantGroups(root: string, readings: readonly string[], groups: Iterable<FileGroup>): VariantGroup[] {
  return [...groups].flatMap((g) => {
    if (roleOf(g.path) !== "source") return [];
    const variants = readings.flatMap((reading) => {
      const path = g.variants.get(reading);
      return path === undefined ? [] : [{ path, reading, content: substance(root, path) }];
    });
    if (variants.length === 0) return [];
    const plain = g.plain ? substance(root, g.path) : null;
    const own = new Map(variants.map((v) => [v.reading, v.content]));
    return [{
      stem: g.path.slice(0, g.path.length - extname(g.path).length),
      plain,
      variants,
      effective: readings.map((reading) => own.get(reading) ?? plain),
    }];
  });
}

const startOf = (root: string, path: string): Position => ({ file: join(root, path), line: 1, col: 1 });

function duplicateVariants(root: string, g: VariantGroup): Diagnostic[] {
  return [...Map.groupBy(g.variants, (v) => v.content)].flatMap(([content, same]) => {
    const paths = same.map((v) => v.path).join(", ");
    const at = startOf(root, same[0]!.path);
    if (content === g.plain)
      return [diag("precisification.duplicate-variant", global, at, `duplicate content: ${paths} = shared file of ${g.stem}; delete the variant and use the shared file`, "warning")];
    if (same.length < 2) return [];
    return [diag("precisification.duplicate-variant", global, at, `duplicate content: ${paths}; keep one copy as the shared file of ${g.stem} or drop the redundant precisification`, "warning")];
  });
}

function partialCoverage(root: string, readings: readonly string[], g: VariantGroup): Diagnostic[] {
  const missing = readings.filter((_, i) => g.effective[i] === null);
  if (missing.length === 0) return [];
  return [diag(
    "precisification.partial-coverage",
    global,
    startOf(root, g.variants[0]!.path),
    `${g.stem} has no shared file and no variant for precisification ${missing.join(", ")}; the file is absent from those materialized designs. Add a shared file or the missing variants`,
    "warning",
  )];
}

type Blocks = readonly number[];

interface Dimension {
  readonly groups: readonly VariantGroup[];
  readonly blocks: Blocks;
}

function dimensionsOf(groups: readonly VariantGroup[]): Dimension[] {
  const varying = groups.flatMap((g) => {
    const order = [...new Set(g.effective)];
    if (order.length < 2) return [];
    return [{ g, blocks: g.effective.map((content) => order.indexOf(content)) }];
  });
  return [...Map.groupBy(varying, (v) => v.blocks.join(","))].map(([, same]) => ({ groups: same.map((v) => v.g), blocks: same[0]!.blocks }));
}

function joint(a: Blocks, b: Blocks): Blocks {
  const ids = new Map<number, number>();
  return a.map((block, i) => {
    const pair = block * b.length + b[i]!;
    const id = ids.get(pair) ?? ids.size;
    ids.set(pair, id);
    return id;
  });
}

const jointOf = (dimensions: readonly Dimension[]): Blocks => dimensions.map((d) => d.blocks).reduce(joint);

const outcomes = (blocks: Blocks): number => new Set(blocks).size;

function splitChoices(dimensions: readonly Dimension[]): readonly [Dimension[], Dimension[]] | null {
  const total = outcomes(jointOf(dimensions));
  const visited = new Set<string>();
  const search = (left: Blocks, right: Blocks): readonly [Blocks, Blocks] | null => {
    const state = `${left.join(",")}|${right.join(",")}`;
    if (visited.has(state)) return null;
    visited.add(state);
    const combined = outcomes(joint(left, right));
    if (combined !== outcomes(left) * outcomes(right)) return null;
    if (combined === total) return [left, right];
    for (const { blocks } of dimensions) {
      const found = search(joint(left, blocks), right) ?? search(left, joint(right, blocks));
      if (found !== null) return found;
    }
    return null;
  };
  const decidedBy = (choice: Blocks): Dimension[] => dimensions.filter((d) => outcomes(joint(choice, d.blocks)) === outcomes(choice));
  for (const [i, a] of dimensions.entries()) {
    for (const b of dimensions.slice(i + 1)) {
      const found = search(a.blocks, b.blocks);
      if (found !== null) return [decidedBy(found[0]), decidedBy(found[1])];
    }
  }
  return null;
}

function choicesOf(dimensions: readonly Dimension[]): (readonly Dimension[])[] {
  return splitChoices(dimensions)?.flatMap(choicesOf) ?? [dimensions];
}

function cartesianProducts(root: string, readings: readonly string[], groups: readonly VariantGroup[]): Diagnostic[] {
  const dimensions = dimensionsOf(groups);
  if (dimensions.length < 2) return [];
  const members = (ds: readonly Dimension[]): VariantGroup[] => groups.filter((g) => ds.some((d) => d.groups.includes(g)));
  const choices = choicesOf(dimensions)
    .map((ds) => ({ groups: members(ds), blocks: jointOf(ds) }))
    .sort((a, b) => groups.indexOf(a.groups[0]!) - groups.indexOf(b.groups[0]!));
  if (choices.length < 2) return [];
  const shown = choices.map((c) => {
    const values = [...new Set(c.blocks)].map((block) => readings.filter((_, i) => c.blocks[i] === block).join(", "));
    return `${c.groups.map((g) => g.stem).join(" + ")} {${values.join(" | ")}}`;
  });
  const spanning = members(dimensions).filter((g) => !choices.some((c) => c.groups.includes(g))).map((g) => g.stem);
  const across = spanning.length === 0 ? "" : `; more than one of these choices changes ${spanning.join(", ")}`;
  return [diag(
    "precisification.cartesian-product",
    global,
    startOf(root, choices[0]!.groups[0]!.variants[0]!.path),
    `${shown.join(" x ")} vary independently, so the precisifications are the Cartesian product of ${choices.length} choices${across}; resolve one choice first or split the choices into separate designs`,
    "warning",
  )];
}

function familyDiagnostics(root: string, readings: readonly string[], files: Iterable<FileGroup>): Diagnostic[] {
  const groups = variantGroups(root, readings, files);
  return [
    ...groups.flatMap((g) => [...duplicateVariants(root, g), ...partialCoverage(root, readings, g)]),
    ...cartesianProducts(root, readings, groups),
  ];
}

export function scanDesign(designRoot: string): DesignFiles {
  if (!existsSync(designRoot)) return { root: designRoot, readings: [], diagnostics: [], groups: new Map() };
  const root = realpathSync(designRoot);
  const files: string[] = [];
  walk(root, "", files);
  files.sort();
  const diagnostics: Diagnostic[] = [];
  const groups = new Map<string, { plain: boolean; variants: Map<string, string> }>();
  const group = (path: string) => {
    const existing = groups.get(path);
    if (existing) return existing;
    const created = { plain: false, variants: new Map<string, string>() };
    groups.set(path, created);
    return created;
  };
  const found = new Map<string, string>();
  for (const rel of files) {
    const { role, name: parsed } = classify(rel);
    const at = { file: join(root, rel), line: 1, col: 1 };
    switch (parsed.kind) {
      case "plain":
        group(rel).plain = true;
        break;
      case "invalid":
        diagnostics.push(diag("precisification.name", global, at, `filename '${rel}' contains '@' but does not match <base>@<precisification><ext>: ${parsed.reason}`));
        break;
      case "variant": {
        const path = groupPathOf(rel);
        if (path === "requirements.md") {
          diagnostics.push(diag("precisification.name", global, at, `${rel}: requirements.md cannot have precisification variants; requirements are shared across all precisifications`));
          break;
        }
        group(path).variants.set(parsed.reading, rel);
        if (role === "source" && !found.has(parsed.reading)) found.set(parsed.reading, rel);
        break;
      }
      default:
        assertNever(parsed);
    }
  }
  const readings = distinctReadings(root, found, diagnostics);
  const collected = new Map([...groups].map(([path, g]) => [path, { path, plain: g.plain, variants: g.variants }]));
  return {
    root,
    readings,
    diagnostics: [...diagnostics, ...familyDiagnostics(root, readings, collected.values())],
    groups: collected,
  };
}

export function sourceIn(d: DesignFiles, path: string, reading: string): string | null {
  const g = d.groups.get(path);
  if (!g) return null;
  return g.variants.get(reading) ?? (g.plain ? path : null);
}

export function fromVariant(d: DesignFiles, path: string, reading: string): boolean {
  return d.groups.get(path)?.variants.has(reading) ?? false;
}

export function variantPath(path: string, reading: string): string {
  const name = basename(path);
  const ext = extname(name);
  const variant = `${name.slice(0, name.length - ext.length)}@${reading}${ext}`;
  const dir = dirname(path);
  return dir === "." ? variant : `${dir}/${variant}`;
}

export interface ReadingView {
  readonly design: DesignFiles;
  readonly reading: string;
  readonly root: string;
  readonly origin: ReadonlyMap<string, string>;
  readonly restoreText: (text: string) => string;
  readonly groupText: (text: string) => string;
}

function aliases(path: string): readonly string[] {
  const real = realpathSync(path);
  const plain = real.startsWith("/private/") ? real.slice("/private".length) : real;
  return [...new Set([path, real, plain])];
}

const BEFORE_PATH = "(?<![\\w./@-])";
const AFTER_PATH = "(?![\\w@-]|\\.\\w)";

const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const longestFirst = (keys: Iterable<string>): string[] => [...keys].sort((a, b) => b.length - a.length).map(escaped);

function restorer(viewRoot: string, sourceRoot: string, mapping: ReadonlyMap<string, string>): (text: string) => string {
  const absolute = new Map<string, string>();
  const relative = new Map<string, string>();
  for (const from of aliases(viewRoot)) {
    absolute.set(from, sourceRoot);
    for (const [viewRel, sourceRel] of mapping) absolute.set(`${from}/${viewRel}`, `${sourceRoot}/${sourceRel}`);
  }
  for (const [viewRel, sourceRel] of mapping) if (viewRel !== sourceRel) relative.set(viewRel, sourceRel);
  const alternatives = [...longestFirst(absolute.keys())];
  if (relative.size > 0) alternatives.push(`${BEFORE_PATH}(?:${longestFirst(relative.keys()).join("|")})${AFTER_PATH}`);
  const pattern = new RegExp(alternatives.join("|"), "g");
  return (text) => text.replace(pattern, (m) => absolute.get(m) ?? relative.get(m) ?? m);
}

function copyInto(d: DesignFiles, reading: string, target: string): Map<string, string> {
  const origin = new Map<string, string>();
  for (const g of d.groups.values()) {
    const source = sourceIn(d, g.path, reading);
    if (source === null) continue;
    const to = join(target, g.path);
    mkdirSync(dirname(to), { recursive: true });
    copyFileSync(join(d.root, source), to);
    origin.set(g.path, source);
  }
  return origin;
}

function explainPaths(d: DesignFiles, reading: string): string[] {
  const out: string[] = [];
  for (const g of d.groups.values()) {
    if (sourceIn(d, g.path, reading) === null) continue;
    const [dir, name, ...deeper] = g.path.split("/");
    if (name === undefined || deeper.length > 0) continue;
    const sidecar = dir === "theory" && name.endsWith(".vdmsl")
      ? `theory/${basename(name, ".vdmsl")}.json`
      : dir === "contract" && name.endsWith(".vdmsl")
        ? `contract/${moduleNameOf(basename(name, ".vdmsl"))}.json`
        : dir === "behavior" && name.endsWith(".qnt")
          ? `behavior/${basename(name, ".qnt")}.json`
          : null;
    if (sidecar !== null) out.push(`explain/${sidecar}`, `explain/en/${sidecar}`);
  }
  return out;
}

export function materialize(d: DesignFiles, reading: string, target: string): ReadingView {
  mkdirSync(target, { recursive: true });
  const origin = copyInto(d, reading, target);
  const root = realpathSync(target);
  const mapping = new Map(origin);
  for (const path of GEN_OUTPUTS) if (!mapping.has(path)) mapping.set(path, variantPath(path, reading));
  const partial = { design: d, reading, root, origin };
  for (const path of explainPaths(d, reading)) mapping.set(path, explainTarget(partial, path));
  return { ...partial, restoreText: restorer(root, d.root, mapping), groupText: restorer(root, d.root, new Map()) };
}

export function rematerialize(view: ReadingView): ReadingView {
  for (const entry of readdirSync(view.root)) rmSync(join(view.root, entry), { recursive: true, force: true });
  return materialize(scanDesign(view.design.root), view.reading, view.root);
}

export interface ReadingDiagnostic {
  readonly source: Diagnostic;
  readonly group: Diagnostic;
}

const mapped = (d: Diagnostic, restore: (text: string) => string): Diagnostic => ({
  ...d,
  message: restore(d.message),
  at: d.at ? { ...d.at, file: restore(d.at.file) } : null,
});

export const readingDiagnostic = (view: ReadingView, d: Diagnostic): ReadingDiagnostic => ({
  source: mapped(d, view.restoreText),
  group: mapped(d, view.groupText),
});

export function annotation(readings: readonly string[], all: readonly string[]): string {
  return readings.length === all.length ? " [all precisifications]" : ` [precisifications: ${readings.join(", ")}]`;
}

export interface Merged<T> {
  readonly item: T;
  readonly readings: readonly string[];
  readonly entries: readonly { readonly reading: string; readonly item: T }[];
}

export function mergeAcross<T>(runs: readonly { readonly reading: string; readonly items: readonly T[] }[], key: (item: T) => string): Merged<T>[] {
  const order: string[] = [];
  const found = new Map<string, { item: T; readings: string[]; entries: { reading: string; item: T }[] }>();
  for (const run of runs) {
    for (const item of run.items) {
      const k = key(item);
      const hit = found.get(k);
      if (hit === undefined) {
        order.push(k);
        found.set(k, { item, readings: [run.reading], entries: [{ reading: run.reading, item }] });
      } else if (!hit.readings.includes(run.reading)) {
        hit.readings.push(run.reading);
        hit.entries.push({ reading: run.reading, item });
      }
    }
  }
  return order.map((k) => found.get(k)!);
}

const DURATION = /\d+ms/g;

export const withoutDurations = (text: string): string => text.replace(DURATION, "ms");

function slowest(texts: readonly string[]): string {
  const durations = texts.map((text) => [...text.matchAll(DURATION)].map((m) => Number.parseInt(m[0], 10)));
  let at = 0;
  return texts[0]!.replace(DURATION, () => {
    const i = at++;
    return `${Math.max(...durations.map((ds) => ds[i]!))}ms`;
  });
}

export const mergedLine = (m: Merged<string>): string => slowest(m.entries.map((e) => e.item));

export const diagnosticKey = ({ group: g }: ReadingDiagnostic): string => JSON.stringify([g.rule, g.severity, g.subject, g.at, withoutDurations(g.message)]);

export function formatMerged(m: Merged<ReadingDiagnostic>, note: string): string {
  const sources = m.entries.map((e) => e.item.source);
  const first = sources[0]!;
  const shared = sources.every((d) => withoutDurations(d.message) === withoutDurations(first.message));
  const message = slowest(shared ? sources.map((d) => d.message) : m.entries.map((e) => e.item.group.message));
  const places: Position[] = [];
  for (const d of sources) {
    const at = d.at;
    if (at !== null && !places.some((p) => p.file === at.file && p.line === at.line && p.col === at.col)) places.push(at);
  }
  const text = formatAt({ ...first, message }, places);
  const cut = text.indexOf("\n");
  return cut < 0 ? `${text}${note}` : `${text.slice(0, cut)}${note}${text.slice(cut)}`;
}

export type SingleChoice = { readonly kind: "plain" } | { readonly kind: "one"; readonly reading: string };

export type ReadingChoice = SingleChoice | { readonly kind: "all"; readonly readings: readonly string[] };

export type ReadingUsage = { readonly kind: "usage"; readonly message: string };

function requestedReading(d: DesignFiles, requested: string): SingleChoice | ReadingUsage {
  if (d.readings.length === 0) return { kind: "usage", message: `--precisification ${requested}: design has no precisifications (no <base>@<precisification><ext> variant files)` };
  if (!d.readings.includes(requested)) return { kind: "usage", message: `--precisification ${requested}: unknown precisification; available: ${d.readings.join(", ")}` };
  return { kind: "one", reading: requested };
}

export function chooseOne(d: DesignFiles, requested: string | null): SingleChoice | ReadingUsage {
  if (requested !== null) return requestedReading(d, requested);
  if (d.readings.length === 0) return { kind: "plain" };
  return { kind: "usage", message: `design has precisifications ${d.readings.join(", ")}; specify one with --precisification <name> or --prec <name>` };
}

export function chooseAny(d: DesignFiles, requested: string | null): ReadingChoice | ReadingUsage {
  if (requested !== null) return requestedReading(d, requested);
  return d.readings.length === 0 ? { kind: "plain" } : { kind: "all", readings: d.readings };
}

export type ExplainKind = "theory" | "contract" | "behavior";

function parseExplainPath(path: string): { readonly kind: ExplainKind; readonly module: string } | null {
  const m = /^explain\/(?:en\/)?(theory|contract|behavior)\/([^/]+)\.json$/.exec(path);
  if (!m) return null;
  const kind = m[1] as ExplainKind;
  return { kind, module: m[2]! };
}

function carrierPath(d: DesignFiles, kind: ExplainKind, module: string): string | null {
  switch (kind) {
    case "theory":
      return `theory/${module}.vdmsl`;
    case "behavior":
      return `behavior/${module}.qnt`;
    case "contract":
      return [...d.groups.keys()].find((p) => p.startsWith("contract/") && p.endsWith(".vdmsl") && !p.slice("contract/".length).includes("/") && moduleNameOf(basename(p, ".vdmsl")) === module) ?? null;
    default:
      return assertNever(kind);
  }
}

function explainTarget(view: Omit<ReadingView, "restoreText" | "groupText">, path: string): string {
  const parsed = parseExplainPath(path);
  if (parsed === null) return view.origin.get(path) ?? path;
  const carrier = carrierPath(view.design, parsed.kind, parsed.module);
  const carriedByVariant = carrier !== null && fromVariant(view.design, carrier, view.reading);
  return carriedByVariant || fromVariant(view.design, path, view.reading) ? variantPath(path, view.reading) : path;
}

function carriedByAnyReading(d: DesignFiles, path: string): boolean {
  const parsed = parseExplainPath(path);
  if (parsed === null) return false;
  const carrier = carrierPath(d, parsed.kind, parsed.module);
  return carrier !== null && d.readings.some((reading) => sourceIn(d, carrier, reading) !== null);
}

function listUnder(root: string, rel: string): string[] {
  if (!existsSync(join(root, rel))) return [];
  const out: string[] = [];
  walk(root, rel, out);
  return out.sort();
}

export interface ExplainSnapshot {
  readonly files: ReadonlyMap<string, string>;
}

export function snapshotExplain(view: ReadingView): ExplainSnapshot {
  return { files: new Map(listUnder(view.root, "explain").map((p) => [p, readFileSync(join(view.root, p), "utf8")])) };
}

export function writeBackExplain(view: ReadingView, before: ExplainSnapshot): void {
  const after = new Map(listUnder(view.root, "explain").map((p) => [p, readFileSync(join(view.root, p), "utf8")]));
  for (const [path, text] of after) {
    if (before.files.get(path) === text) continue;
    const target = explainTarget(view, path);
    const to = join(view.design.root, target);
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, text);
  }
  for (const path of before.files.keys()) {
    if (after.has(path)) continue;
    const source = view.origin.get(path);
    if (source === undefined || !existsSync(join(view.design.root, source))) continue;
    if (fromVariant(view.design, path, view.reading) || !carriedByAnyReading(view.design, path)) rmSync(join(view.design.root, source));
  }
}

export function relativeToDesign(root: string, file: string): string {
  const base = [root, realpathSync(root)].find((candidate) => file === candidate || file.startsWith(`${candidate}/`)) ?? root;
  return relative(base, file);
}

export function relativeSource(view: ReadingView, file: string): string {
  return relative(view.design.root, view.restoreText(file));
}
