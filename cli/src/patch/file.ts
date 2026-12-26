import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { assertNever } from "../diag";
import type { JsonLike, JsonObject } from "../json";
import type { Locale } from "../locale";
import { variantPath } from "../readings";
import type { DiagramKind } from "../site";
import type { C4LevelTag } from "../viewer/types";
import { PatchDecodeError, decodeTriState, member, object, text, textOrNull, texts } from "./decode";
import type { DiagramMeta } from "./diagram";

export const DIFF_VERSION = 4;

export interface PatchDiagram {
  readonly meta: DiagramMeta;
  readonly removed: readonly string[];
  readonly added: readonly string[];
  readonly changed: readonly string[];
  readonly order: readonly string[];
  readonly before: ReadonlyMap<string, JsonLike>;
}

export interface PatchFile {
  readonly base: string;
  readonly head: string;
  readonly fingerprint: string;
  readonly diagrams: ReadonlyMap<string, PatchDiagram>;
}

export type PatchRead =
  | { readonly kind: "absent" }
  | { readonly kind: "ok"; readonly file: PatchFile }
  | { readonly kind: "invalid"; readonly message: string };

const KINDS: readonly DiagramKind[] = ["view", "deployment", "layers", "contract", "theory", "examples", "wirings", "wiring", "trace"];
const LEVELS: readonly Exclude<C4LevelTag, null>[] = ["L1", "L2", "L3", "deployment", "layers"];

export const DIFF_NAME = "diff.json";

export function diffDir(design: string, locale: Locale): string {
  switch (locale) {
    case "zh":
      return join(resolve(design), "diff");
    case "en":
      return join(resolve(design), "diff", "en");
    default:
      return assertNever(locale);
  }
}

export function diffFilePath(design: string, locale: Locale, precisification: string | null = null): string {
  const dir = diffDir(design, locale);
  return precisification === null ? join(dir, DIFF_NAME) : join(dir, variantPath(DIFF_NAME, precisification));
}

export const isDiffPath = (rel: string): boolean => /^diff\/(?:en\/)?diff(?:@[^/]+)?\.json$/.test(rel);

function decodeMeta(o: JsonObject, at: string): DiagramMeta {
  const level = o["c4Level"];
  return {
    kind: member(o, "kind", at, KINDS),
    title: text(o, "title", at),
    description: text(o, "description", at),
    parent: textOrNull(o, "parent", at),
    c4Level: level === null ? null : member(o, "c4Level", at, LEVELS),
    viewOfFqn: textOrNull(o, "viewOfFqn", at),
  };
}

function decodeDiagram(value: JsonLike | undefined, at: string): PatchDiagram {
  const o = object(value, at);
  const tri = decodeTriState(o, at, false);
  const before = object(o["before"], `${at}.before`);
  for (const id of [...tri.removed, ...tri.changed]) {
    if (before[id] === undefined) throw new PatchDecodeError(`${at}.before is missing prior content for ${id}`);
  }
  const entries: [string, JsonLike][] = [];
  for (const [id, v] of Object.entries(before)) if (v !== undefined) entries.push([id, v]);
  return {
    meta: decodeMeta(object(o["meta"], `${at}.meta`), `${at}.meta`),
    removed: tri.removed,
    added: tri.added,
    changed: tri.changed,
    order: texts(o, "order", at),
    before: new Map(entries),
  };
}

export function parsePatchFile(raw: string): PatchRead {
  let parsed: JsonLike;
  try {
    parsed = JSON.parse(raw);
  } catch (e) {
    return { kind: "invalid", message: `diff snapshot is not valid JSON: ${e instanceof Error ? e.message : String(e)}` };
  }
  try {
    const o = object(parsed, "$");
    if (o["version"] !== DIFF_VERSION) return { kind: "invalid", message: `diff snapshot version is not ${DIFF_VERSION}` };
    const diagrams = object(o["diagrams"], "$.diagrams");
    const out = new Map<string, PatchDiagram>();
    for (const [id, value] of Object.entries(diagrams)) out.set(id, decodeDiagram(value, `$.diagrams.${id}`));
    return { kind: "ok", file: { base: text(o, "base", "$"), head: text(o, "head", "$"), fingerprint: text(o, "fingerprint", "$"), diagrams: out } };
  } catch (e) {
    if (e instanceof PatchDecodeError) return { kind: "invalid", message: `invalid diff snapshot format: ${e.message}` };
    throw e;
  }
}

export function readDiffFile(design: string, locale: Locale, precisification: string | null = null): PatchRead {
  const path = diffFilePath(design, locale, precisification);
  if (!existsSync(path)) return { kind: "absent" };
  return parsePatchFile(readFileSync(path, "utf8"));
}

export function encodePatchFile(file: PatchFile): string {
  const diagrams: Record<string, JsonLike> = {};
  for (const [id, d] of file.diagrams) {
    diagrams[id] = {
      meta: { ...d.meta, c4Level: d.meta.c4Level ?? null },
      removed: d.removed,
      added: d.added,
      changed: d.changed,
      order: d.order,
      before: Object.fromEntries(d.before),
    };
  }
  const body: JsonObject = { version: DIFF_VERSION, base: file.base, head: file.head, fingerprint: file.fingerprint, diagrams };
  return `${JSON.stringify(body, null, 2)}\n`;
}
