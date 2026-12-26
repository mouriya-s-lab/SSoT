import { type JsonLike, type JsonObject, isJsonObject } from "../json";
import type { C4DiagramNode, C4NodeKind } from "../render/c4";
import type { LayerImport, LayerModule, LayerTier } from "../render/layers";
import type { SceneEdgeDecor, SceneFrameDecor, SceneNodeDecor, VerificationBadge, VerificationPosture } from "../viewer/types";

export class PatchDecodeError extends Error {}

export interface TriStateUnits {
  readonly removed: readonly string[];
  readonly added: readonly string[];
  readonly changed: readonly string[];
}

export function uniqueTexts(value: JsonLike | undefined, at: string, optional = false): readonly string[] {
  if (value === undefined && optional) return [];
  if (!Array.isArray(value) || !value.every((item): item is string => typeof item === "string")) {
    throw new PatchDecodeError(`${at} must be an array of unit ID strings`);
  }
  const seen = new Set<string>();
  for (const id of value) {
    if (seen.has(id)) throw new PatchDecodeError(`${at} lists duplicate unit ${id}`);
    seen.add(id);
  }
  return value;
}

export function assertDisjointTriState(tri: TriStateUnits, at: string): void {
  const removed = new Set(tri.removed);
  const added = new Set(tri.added);
  for (const id of tri.added) {
    if (removed.has(id)) {
      throw new PatchDecodeError(`${at}: unit ${id} appears in both removed and added; modified units must be listed only under changed`);
    }
  }
  for (const id of tri.changed) {
    if (removed.has(id)) {
      throw new PatchDecodeError(`${at}: unit ${id} appears in both removed and changed; tri-state lists must be disjoint`);
    }
    if (added.has(id)) {
      throw new PatchDecodeError(`${at}: unit ${id} appears in both added and changed; tri-state lists must be disjoint`);
    }
  }
}

export function decodeTriState(o: JsonObject, at: string, optional = false): TriStateUnits {
  const tri: TriStateUnits = {
    removed: uniqueTexts(o["removed"], `${at}.removed`, optional),
    added: uniqueTexts(o["added"], `${at}.added`, optional),
    changed: uniqueTexts(o["changed"], `${at}.changed`, optional),
  };
  assertDisjointTriState(tri, at);
  return tri;
}

const C4_KINDS: readonly C4NodeKind[] = ["person", "system", "external", "container", "store", "component", "deploymentNode"];
const TIERS: readonly LayerTier[] = ["business", "architecture", "store", "theory"];
const POSTURES: readonly VerificationPosture[] = ["verified", "violation", "warning", "pending", "none"];

export function object(value: JsonLike | undefined, at: string): JsonObject {
  if (!isJsonObject(value)) throw new PatchDecodeError(`${at} must be a JSON object`);
  return value;
}

export function text(o: JsonObject, key: string, at: string): string {
  const v = o[key];
  if (typeof v !== "string") throw new PatchDecodeError(`${at}.${key} must be a string`);
  return v;
}

export function textOrNull(o: JsonObject, key: string, at: string): string | null {
  const v = o[key];
  if (v === null) return null;
  if (typeof v !== "string") throw new PatchDecodeError(`${at}.${key} must be a string or null`);
  return v;
}

function count(o: JsonObject, key: string, at: string): number {
  const v = o[key];
  if (typeof v !== "number") throw new PatchDecodeError(`${at}.${key} must be a number`);
  return v;
}

function countOrNull(o: JsonObject, key: string, at: string): number | null {
  const v = o[key];
  if (v === null) return null;
  if (typeof v !== "number") throw new PatchDecodeError(`${at}.${key} must be a number or null`);
  return v;
}

function flag(o: JsonObject, key: string, at: string): boolean {
  const v = o[key];
  if (typeof v !== "boolean") throw new PatchDecodeError(`${at}.${key} must be a boolean`);
  return v;
}

export function texts(o: JsonObject, key: string, at: string): readonly string[] {
  const v = o[key];
  if (!Array.isArray(v) || !v.every((item): item is string => typeof item === "string")) {
    throw new PatchDecodeError(`${at}.${key} must be an array of strings`);
  }
  return v;
}

export function member<T extends string>(o: JsonObject, key: string, at: string, values: readonly T[]): T {
  const v = text(o, key, at);
  const found = values.find((x) => x === v);
  if (found === undefined) throw new PatchDecodeError(`${at}.${key} has unknown value ${v}`);
  return found;
}

const nodeKind = (o: JsonObject, at: string): C4NodeKind | LayerTier =>
  member<C4NodeKind | LayerTier>(o, "kind", at, [...C4_KINDS, ...TIERS]);

function badge(value: JsonLike | undefined, at: string): VerificationBadge {
  const o = object(value, at);
  return {
    status: member(o, "status", at, POSTURES),
    hasOwnContract: flag(o, "hasOwnContract", at),
    contractModule: textOrNull(o, "contractModule", at),
    poTotal: count(o, "poTotal", at),
    poProvable: count(o, "poProvable", at),
    poMaybe: count(o, "poMaybe", at),
    poFailed: count(o, "poFailed", at),
    ...(o["poPartial"] !== undefined ? { poPartial: count(o, "poPartial", at) } : {}),
    wiringModules: texts(o, "wiringModules", at),
    wiringPassCount: count(o, "wiringPassCount", at),
    wiringViolationCount: count(o, "wiringViolationCount", at),
    wiringPendingCount: count(o, "wiringPendingCount", at),
    diagnosticErrorCount: count(o, "diagnosticErrorCount", at),
    diagnosticWarningCount: count(o, "diagnosticWarningCount", at),
  };
}

export function c4Node(value: JsonLike | undefined, at: string): C4DiagramNode {
  const o = object(value, at);
  return {
    id: text(o, "id", at),
    element: textOrNull(o, "element", at),
    title: text(o, "title", at),
    kind: member(o, "kind", at, C4_KINDS),
    external: flag(o, "external", at),
    technology: textOrNull(o, "technology", at),
    icon: textOrNull(o, "icon", at),
    tags: texts(o, "tags", at),
    description: text(o, "description", at),
    parent: textOrNull(o, "parent", at),
    group: textOrNull(o, "group", at),
    boundary: flag(o, "boundary", at),
  };
}

export function nodeDecor(value: JsonLike | undefined, at: string): SceneNodeDecor {
  const o = object(value, at);
  return {
    id: text(o, "id", at),
    hitId: text(o, "hitId", at),
    elementFqn: textOrNull(o, "elementFqn", at),
    contractModule: textOrNull(o, "contractModule", at),
    title: text(o, "title", at),
    kind: nodeKind(o, at),
    kindLabel: text(o, "kindLabel", at),
    external: flag(o, "external", at),
    technology: textOrNull(o, "technology", at),
    description: text(o, "description", at),
    tags: texts(o, "tags", at),
    groupName: textOrNull(o, "groupName", at),
    iconSvg: textOrNull(o, "iconSvg", at),
    drillViewId: textOrNull(o, "drillViewId", at),
    primaryOpenId: textOrNull(o, "primaryOpenId", at),
    childCount: count(o, "childCount", at),
    verification: badge(o["verification"], `${at}.verification`),
  };
}

export function frameDecor(value: JsonLike | undefined, at: string): SceneFrameDecor {
  const o = object(value, at);
  return {
    id: text(o, "id", at),
    hitId: text(o, "hitId", at),
    elementFqn: textOrNull(o, "elementFqn", at),
    title: text(o, "title", at),
    kind: member(o, "kind", at, C4_KINDS),
    kindLabel: text(o, "kindLabel", at),
    external: flag(o, "external", at),
    technology: textOrNull(o, "technology", at),
    tags: texts(o, "tags", at),
    description: text(o, "description", at),
    iconSvg: textOrNull(o, "iconSvg", at),
    untrusted: flag(o, "untrusted", at),
    tintIndex: countOrNull(o, "tintIndex", at),
    stepUpViewId: textOrNull(o, "stepUpViewId", at),
    drillViewId: textOrNull(o, "drillViewId", at),
  };
}

export function edgeDecor(value: JsonLike | undefined, at: string): SceneEdgeDecor {
  const o = object(value, at);
  return {
    hitId: text(o, "hitId", at),
    source: text(o, "source", at),
    target: text(o, "target", at),
    label: textOrNull(o, "label", at),
    relationIds: texts(o, "relationIds", at),
    isLowerRefinement: flag(o, "isLowerRefinement", at),
    dashed: flag(o, "dashed", at),
  };
}

export function layerModule(value: JsonLike | undefined, at: string): LayerModule {
  const o = object(value, at);
  return {
    module: text(o, "module", at),
    element: textOrNull(o, "element", at),
    title: text(o, "title", at),
    tier: member(o, "tier", at, TIERS),
  };
}

export function layerImport(value: JsonLike | undefined, at: string): LayerImport {
  const o = object(value, at);
  return { from: text(o, "from", at), to: text(o, "to", at), names: texts(o, "names", at) };
}
