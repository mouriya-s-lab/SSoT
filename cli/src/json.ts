import { createHash } from "node:crypto";

export type JsonPrimitive = null | boolean | number | string;
export type JsonLike = JsonPrimitive | readonly JsonLike[] | { readonly [key: string]: JsonLike | undefined };
export type JsonObject = { readonly [key: string]: JsonLike | undefined };

export function canonicalizeJson(value: JsonLike): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalizeJson(item)).join(",")}]`;
  const record = value as JsonObject;
  const keys = Object.keys(record).sort();
  const pairs: string[] = [];
  for (const key of keys) {
    const entry = record[key];
    if (entry === undefined) continue;
    pairs.push(`${JSON.stringify(key)}:${canonicalizeJson(entry)}`);
  }
  return `{${pairs.join(",")}}`;
}

export function sha256Version(payload: JsonLike): string {
  const hasher = createHash("sha256");
  hasher.update(canonicalizeJson(payload));
  return `sha256:${hasher.digest("hex").slice(0, 16)}`;
}

export function toJson(value: unknown, at = "$"): JsonLike {
  if (value === null || typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`${at} is not a finite number`);
    return value;
  }
  if (Array.isArray(value)) return value.map((item, i) => toJson(item, `${at}[${i}]`));
  if (typeof value === "object") {
    const out: Record<string, JsonLike> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (entry === undefined) continue;
      out[key] = toJson(entry, `${at}.${key}`);
    }
    return out;
  }
  throw new Error(`${at} cannot be serialized as JSON`);
}

export const isJsonObject = (value: JsonLike | undefined): value is JsonObject => value !== null && typeof value === "object" && !Array.isArray(value);
