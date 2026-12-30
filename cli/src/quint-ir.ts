export type Json = null | boolean | number | string | readonly Json[] | JsonObject;
export type JsonObject = { readonly [key: string]: Json };

export function isArray(x: Json | undefined): x is readonly Json[] { return Array.isArray(x); }
export function object(x: Json | undefined): JsonObject | null { return x !== null && typeof x === "object" && !isArray(x) ? x : null; }
export function array(x: Json | undefined): readonly Json[] | null { return isArray(x) ? x : null; }
export function id(x: Json | undefined): number | null {
  const n = object(x)?.id;
  return typeof n === "number" ? n : null;
}
