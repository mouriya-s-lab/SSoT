import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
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
}

export interface RawTrace {
  readonly "#meta"?: Readonly<Record<string, unknown>>;
  readonly states: readonly Readonly<Record<string, unknown>>[];
}

type RawState = RawTrace["states"][number];

export interface SpooledTrace {
  readonly stored: string;
  readonly status: "ok" | "violation";
  readonly actions: readonly (string | null)[];
}

export interface StoredTrace extends SpooledTrace {
  readonly file: string;
}

export function parseItf(raw: unknown): ItfValue {
  if (typeof raw === "string") return { t: "str", v: raw };
  if (typeof raw === "boolean") return { t: "bool", v: raw };
  if (Array.isArray(raw)) {
    const items = new Array<ItfValue>(raw.length);
    for (let i = 0; i < raw.length; i++) items[i] = parseItf(raw[i]);
    return { t: "list", items };
  }
  if (raw === null || typeof raw !== "object") throw new Error(`unsupported value in ITF: ${JSON.stringify(raw)}`);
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

function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => sameJson(x, b[i]));
  const x = a as RawState, y = b as RawState;
  const keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => k in y && sameJson(x[k], y[k]));
}

export function spoolTrace(stored: string, status: SpooledTrace["status"], raw: RawTrace): SpooledTrace {
  const states = raw.states.map((s, i): RawState => {
    const previous = raw.states[i - 1];
    return previous === undefined ? s : Object.fromEntries(Object.entries(s).filter(([k, v]) => !sameJson(v, previous[k])));
  });
  writeFileSync(stored, JSON.stringify({ ...raw, states }));
  return {
    stored,
    status,
    actions: raw.states.map((s) => {
      const action = s["mbt::actionTaken"];
      return typeof action === "string" ? action : null;
    }),
  };
}

export function materializeTrace(trace: StoredTrace): void {
  const raw = JSON.parse(readFileSync(trace.stored, "utf8")) as RawTrace;
  let state: RawState = {};
  const states = raw.states.map((changed) => (state = { ...state, ...changed }));
  mkdirSync(dirname(trace.file), { recursive: true });
  writeFileSync(trace.file, JSON.stringify({ ...raw, states }));
}

export function loadTrace(trace: StoredTrace): ItfTrace {
  const raw = JSON.parse(readFileSync(trace.stored, "utf8")) as RawTrace;
  let vars: ReadonlyMap<string, ItfValue> = new Map();
  const states = raw.states.map((changed, i): ItfState => {
    const next = new Map(vars);
    for (const k in changed) {
      if (k !== "#meta" && k !== "mbt::nondetPicks" && k !== "mbt::actionTaken") next.set(k, parseItf(changed[k]));
    }
    vars = next;
    return { vars, action: trace.actions[i]! };
  });
  return { file: trace.file, status: trace.status, states };
}

export function* loadTraces(traces: Iterable<StoredTrace>): Generator<ItfTrace> {
  for (const trace of traces) yield loadTrace(trace);
}
