import { mkdirSync, readFileSync } from "node:fs";
import { replaceFile } from "./files";
import { dirname } from "node:path";

export type ItfValue =
  | { readonly t: "int"; readonly v: bigint }
  | { readonly t: "str"; readonly v: string }
  | { readonly t: "bool"; readonly v: boolean }
  | { readonly t: "tup"; readonly items: readonly ItfValue[] }
  | { readonly t: "set"; readonly items: readonly ItfValue[] }
  | { readonly t: "list"; readonly items: readonly ItfValue[] }
  | { readonly t: "map"; readonly entries: readonly (readonly [ItfValue, ItfValue])[] }
  | { readonly t: "rec"; readonly fields: ReadonlyMap<string, ItfValue> }
  | { readonly t: "variant"; readonly tag: string; readonly value: ItfValue };

export interface ItfState {
  readonly vars: ReadonlyMap<string, ItfValue>;
  readonly action: string | null;
}

export interface ItfTrace {
  readonly file: string;
  readonly status: string | null;
  readonly states: readonly ItfState[];
  readonly raw?: Record<string, unknown>;
}

export function parseItf(raw: unknown): ItfValue {
  if (typeof raw === "string") return { t: "str", v: raw };
  if (typeof raw === "boolean") return { t: "bool", v: raw };
  if (Array.isArray(raw)) {
    const items = new Array<ItfValue>(raw.length);
    for (let i = 0; i < raw.length; i++) items[i] = parseItf(raw[i]);
    return { t: "list", items };
  }
  if (raw === null || typeof raw !== "object") throw new Error(`ITF 中出现了不支持的值 ${JSON.stringify(raw)}`);
  const o = raw as Record<string, unknown>;
  const bi = o["#bigint"];
  if (bi !== undefined) return { t: "int", v: BigInt(bi as string) };
  const tup = o["#tup"];
  if (tup !== undefined) {
    const arr = tup as unknown[];
    const items = new Array<ItfValue>(arr.length);
    for (let i = 0; i < arr.length; i++) items[i] = parseItf(arr[i]);
    return { t: "tup", items };
  }
  const set = o["#set"];
  if (set !== undefined) {
    const arr = set as unknown[];
    const items = new Array<ItfValue>(arr.length);
    for (let i = 0; i < arr.length; i++) items[i] = parseItf(arr[i]);
    return { t: "set", items };
  }
  const map = o["#map"];
  if (map !== undefined) {
    const arr = map as [unknown, unknown][];
    const entries = new Array<readonly [ItfValue, ItfValue]>(arr.length);
    for (let i = 0; i < arr.length; i++) {
      const pair = arr[i]!;
      entries[i] = [parseItf(pair[0]), parseItf(pair[1])] as const;
    }
    return { t: "map", entries };
  }
  const keys = Object.keys(o);
  if (keys.length === 2 && typeof o.tag === "string" && "value" in o) return { t: "variant", tag: o.tag, value: parseItf(o.value) };
  const fields = new Map<string, ItfValue>();
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i]!;
    fields.set(k, parseItf(o[k]));
  }
  return { t: "rec", fields };
}

export function traceFromRaw(file: string, raw: { "#meta"?: Record<string, unknown>; states: Record<string, unknown>[] }, statusOverride?: string | null): ItfTrace {
  const status = statusOverride !== undefined ? statusOverride : (typeof raw["#meta"]?.status === "string" ? raw["#meta"].status : null);
  const annotated = status !== null ? { ...raw, "#meta": { ...(raw["#meta"] ?? {}), status } } : raw;
  const rawStates = raw.states;
  const states = new Array<ItfState>(rawStates.length);
  for (let i = 0; i < rawStates.length; i++) {
    const s = rawStates[i]!;
    const vars = new Map<string, ItfValue>();
    let action: string | null = null;
    for (const k in s) {
      if (k === "#meta" || k === "mbt::nondetPicks") continue;
      const v = s[k];
      if (k === "mbt::actionTaken") action = typeof v === "string" ? v : null;
      else vars.set(k, parseItf(v));
    }
    states[i] = { vars, action };
  }
  return {
    file,
    status,
    raw: annotated,
    states,
  };
}

export function materializeTrace(trace: ItfTrace): void {
  if (trace.raw === undefined) return;
  mkdirSync(dirname(trace.file), { recursive: true });
  replaceFile(trace.file, JSON.stringify(trace.raw));
}

export async function readTrace(file: string): Promise<ItfTrace> {
  const raw = JSON.parse(readFileSync(file, "utf8")) as { "#meta"?: Record<string, unknown>; states: Record<string, unknown>[] };
  return traceFromRaw(file, raw);
}
