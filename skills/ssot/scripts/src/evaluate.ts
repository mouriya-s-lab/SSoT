import { readFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { cacheEnabled, cacheGet, cacheGetAsync, cachePut, recordProfile } from "./cache";
import type { VdmLocation, VdmMessage, VdmValue } from "./compile/vdm";
import { fileSetDigest, healthyFileSets, helper, moduleClosures, normalizeVdmLineComments, vdmClassesDir } from "./compile/vdm-host";

export type InitialStates = ReadonlyMap<string, VdmValue>;

export type InitialResult =
  | { readonly kind: "ok"; readonly states: InitialStates }
  | { readonly kind: "failed"; readonly message: VdmMessage };

interface InitOutput {
  readonly failure?: { readonly cause: number; readonly diagnostic: VdmMessage } | null;
  readonly states?: readonly { readonly module: string; readonly name: string; readonly value: VdmValue }[];
  readonly message?: string;
}

export async function initialStates(files: readonly string[]): Promise<InitialResult> {
  if (files.length === 0) return { kind: "ok", states: new Map() };
  const out = await helper<InitOutput>(["init", ...files]);
  if (out.failure) return { kind: "failed", message: out.failure.diagnostic };
  if (out.states === undefined) throw new Error(`VDM state initialization failed: ${out.message ?? "specification failed typecheck"}`);
  if (cacheEnabled()) {
    const digest = fileSetDigest(files);
    if (digest !== null) healthyFileSets.add(digest);
  }
  return { kind: "ok", states: new Map(out.states.map((s) => [s.module, s.value])) };
}

export interface EvalResult {
  readonly module: string;
  readonly expression: string;
  readonly kind: "value" | "error" | "invalidExpression";
  readonly text?: string;
  readonly value?: { readonly kind: string; readonly value?: unknown };
  readonly message?: string;
  readonly number?: number;
  readonly location?: VdmLocation;
}

/** 一个不透明值：在 module 里求 expr 得到，以 typeModule`typeName 的类型绑定为 name（见 java/Vdm.java 的 Bind）。 */
export interface EvalBind {
  readonly name: string;
  readonly module: string;
  readonly expr: string;
  readonly typeModule: string;
  readonly typeName: string;
}

export interface EvalItem {
  readonly module: string;
  readonly expr: string;
  readonly binds: readonly EvalBind[];
}

export async function evaluate(files: readonly string[], items: readonly EvalItem[]): Promise<readonly EvalResult[]> {
  if (items.length === 0) return [];
  if (cacheEnabled() && items.length > 1) {
    const digest = fileSetDigest(files);
    if (digest !== null && healthyFileSets.has(digest)) {
      const closures = moduleClosures(files);
      if (closures !== null) {
        const classesTag = basename(await vdmClassesDir());
        const fileNorm = new Map<string, string>();
        for (const f of files) fileNorm.set(f, normalizeVdmLineComments(readFileSync(f, "utf8")).canonical);
        const modClosureDigest = new Map<string, string>();
        for (const c of closures) {
          const h = new Bun.CryptoHasher("sha256");
          h.update(`evc-v1\0${classesTag}\0`);
          for (const f of c.files) h.update(`${basename(dirname(f))}/${basename(f)}\0${fileNorm.get(f) ?? ""}\0`);
          modClosureDigest.set(c.module, h.digest("hex"));
        }
        const results: (EvalResult | null)[] = new Array(items.length).fill(null);
        const itemKeys: (string | null)[] = new Array(items.length).fill(null);
        const remoteLookups: Promise<void>[] = [];
        for (let i = 0; i < items.length; i++) {
          const item = items[i]!;
          const mods = new Set<string>([item.module]);
          for (const b of item.binds) {
            mods.add(b.module);
            mods.add(b.typeModule);
          }
          let valid = true;
          const parts: string[] = [];
          for (const m of [...mods].sort()) {
            const d = modClosureDigest.get(m);
            if (d === undefined) { valid = false; break; }
            parts.push(`${m}:${d}`);
          }
          if (!valid) continue;
          const kh = new Bun.CryptoHasher("sha256");
          kh.update(`vev-v1\0${parts.join(",")}\0${item.module}\0${item.expr}\0${JSON.stringify(item.binds)}`);
          const key = `vev-${kh.digest("hex")}`;
          itemKeys[i] = key;
          const hit = cacheGet(key);
          if (hit !== null) {
            try {
              results[i] = JSON.parse(hit) as EvalResult;
              continue;
            } catch {
            }
          }
          const idx = i;
          remoteLookups.push(
            cacheGetAsync(key).then((remote) => {
              if (remote === null) return;
              try {
                results[idx] = JSON.parse(remote) as EvalResult;
              } catch {
              }
            }),
          );
        }
        if (remoteLookups.length > 0) await Promise.all(remoteLookups);
        const missingIdx: number[] = [];
        const missingKeys: (string | null)[] = [];
        for (let i = 0; i < items.length; i++) {
          if (results[i] === null) {
            missingIdx.push(i);
            missingKeys.push(itemKeys[i]!);
          }
        }
        if (missingIdx.length === 0) {
          recordProfile("vdm:eval", true, 0);
          return results as EvalResult[];
        }
        const missingItems = missingIdx.map((i) => items[i]!);
        const rows = missingItems.map((i) => [i.module, i.expr, ...i.binds.flatMap((b) => [b.name, b.module, b.expr, b.typeModule, b.typeName])]);
        const out = await helper<{ ok: boolean; results?: EvalResult[]; message?: string }>(["eval", ...files], JSON.stringify(rows));
        if (!out.ok || !out.results) throw new Error(`VDM evaluation failed to start: ${out.message ?? "specification failed typecheck"}`);
        for (let j = 0; j < missingIdx.length; j++) {
          const res = out.results[j]!;
          results[missingIdx[j]!] = res;
          const key = missingKeys[j];
          if (key !== null && key !== undefined && res.kind === "value") cachePut(key, JSON.stringify(res));
        }
        return results as EvalResult[];
      }
    }
  }
  const rows = items.map((i) => [i.module, i.expr, ...i.binds.flatMap((b) => [b.name, b.module, b.expr, b.typeModule, b.typeName])]);
  const out = await helper<{ ok: boolean; results?: EvalResult[]; message?: string }>(["eval", ...files], JSON.stringify(rows));
  if (!out.ok || !out.results) throw new Error(`VDM evaluation failed to start: ${out.message ?? "specification failed typecheck"}`);
  return out.results;
}
