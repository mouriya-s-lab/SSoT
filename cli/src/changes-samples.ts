import type { VdmDefinition, VdmField, VdmType } from "./compile/vdm";
import { assertNever } from "./diag";

export type SampleSide = "old" | "new";

type Named = Extract<VdmDefinition, { readonly category: "type" | "state" }>;

export interface SampleEnv {
  readonly lookup: (side: SampleSide, module: string, name: string) => Named | undefined;
  readonly module: (side: SampleSide, module: string) => string;
}

interface Built {
  readonly text: string;
  readonly size: number;
  readonly base: string;
}

type NumericKind = "nat" | "nat1" | "int" | "rat" | "real";

const LEAF_LIMIT = 64;
const GRID_LIMITS = [3, 2];
const GRID_MAX = 81;
const FILLER_END = 19n;
const SIGNED_FILLER_START = -10n;

function numericValues(kind: NumericKind, literals: readonly bigint[], limit: number): bigint[] {
  const signed = kind === "int" || kind === "rat" || kind === "real";
  const floor = kind === "nat" ? 0n : kind === "nat1" ? 1n : null;
  const seeds = kind === "nat" ? [0n, 1n] : kind === "nat1" ? [1n, 2n] : [0n, 1n, -1n];
  const boundary = literals.flatMap((l) => (signed ? [l, l - 1n, l + 1n, -l, -l - 1n, -l + 1n] : [l, l - 1n, l + 1n]));
  const filler: bigint[] = [];
  for (let v = signed ? SIGNED_FILLER_START : floor ?? 0n; v <= FILLER_END; v++) filler.push(v);
  const picked: bigint[] = [];
  const seen = new Set<bigint>();
  for (const v of [...seeds, ...boundary, ...filler]) {
    if ((floor !== null && v < floor) || seen.has(v)) continue;
    seen.add(v);
    picked.push(v);
    if (picked.length === limit) break;
  }
  return picked.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export class Sampler {
  private fresh = 0;

  constructor(private readonly env: SampleEnv) {}

  set(t: VdmType, side: SampleSide, literals: readonly bigint[], budget: number): string | null {
    let last: Built | null = null;
    for (let limit = LEAF_LIMIT; limit >= 1; limit--) {
      const built = this.build(t, side, literals, limit, new Set());
      if (built === null) return null;
      last = built;
      if (built.size <= budget) break;
    }
    return last === null ? null : last.text;
  }

  private var(): string {
    this.fresh += 1;
    return `s${this.fresh}`;
  }

  private combine(parts: readonly Built[], grid: readonly Built[], make: (values: readonly string[]) => string): Built {
    const base = make(parts.map((p) => p.base));
    const varied = parts.map((p, i) => {
      const v = this.var();
      return `{${make(parts.map((q, j) => (i === j ? v : q.base)))} | ${v} in set ${p.text}}`;
    });
    const names = grid.map(() => this.var());
    const crossed = grid.length === 0 ? [] : [`{${make(names)} | ${names.map((n, i) => `${n} in set ${grid[i]!.text}`).join(", ")}}`];
    return {
      text: `({${base}} union ${[...varied, ...crossed].join(" union ")})`,
      size: 1 + parts.reduce((n, p) => n + p.size, 0) + (grid.length === 0 ? 0 : grid.reduce((n, g) => Math.min(n * g.size, 1e9), 1)),
      base,
    };
  }

  private compound(types: readonly VdmType[], side: SampleSide, literals: readonly bigint[], limit: number, seen: ReadonlySet<string>, make: (values: readonly string[]) => string): Built | null {
    const parts: Built[] = [];
    for (const t of types) {
      const full = this.build(t, side, literals, limit, seen);
      if (full === null) return null;
      parts.push(full);
    }
    let grid: Built[] = [];
    for (const small of GRID_LIMITS) {
      const candidate: Built[] = [];
      for (const t of types) {
        const b = this.build(t, side, literals, Math.min(limit, small), seen);
        if (b !== null) candidate.push(b);
      }
      if (candidate.length === types.length && candidate.reduce((n, g) => Math.min(n * g.size, 1e9), 1) <= GRID_MAX) {
        grid = candidate;
        break;
      }
    }
    return this.combine(parts, grid, make);
  }

  private record(module: string, name: string, fs: readonly VdmField[], side: SampleSide, literals: readonly bigint[], limit: number, seen: ReadonlySet<string>): Built | null {
    const key = `${module}\`${name}`;
    if (seen.has(key)) return null;
    const constructor = `mk_${this.env.module(side, module)}\`${name}`;
    if (fs.length === 0) return { text: `{${constructor}()}`, size: 1, base: `${constructor}()` };
    return this.compound(fs.map((f) => f.type), side, literals, limit, new Set(seen).add(key), (vs) => `${constructor}(${vs.join(", ")})`);
  }

  private build(t: VdmType, side: SampleSide, literals: readonly bigint[], limit: number, seen: ReadonlySet<string>): Built | null {
    switch (t.kind) {
      case "nat":
      case "nat1":
      case "int":
      case "rat":
      case "real": {
        const values = numericValues(t.kind, literals, limit);
        return { text: `{${values.join(", ")}}`, size: values.length, base: `${values[0]}` };
      }
      case "bool":
        return { text: "{true, false}", size: 2, base: "true" };
      case "char":
        return { text: "{'a', 'b'}", size: 2, base: "'a'" };
      case "token":
        return { text: "{mk_token(0), mk_token(1), mk_token(2)}", size: 3, base: "mk_token(0)" };
      case "quote":
        return { text: `{<${t.value}>}`, size: 1, base: `<${t.value}>` };
      case "ref": {
        const d = this.env.lookup(side, t.module, t.name);
        if (d === undefined) return null;
        if (d.category === "state") return this.record(t.module, t.name, d.fields, side, literals, limit, seen);
        if (d.type.kind === "record" && d.type.module === t.module && d.type.name === t.name) return this.record(t.module, t.name, d.type.fields, side, literals, limit, seen);
        const key = `${t.module}\`${t.name}`;
        return seen.has(key) ? null : this.build(d.type, side, literals, limit, new Set(seen).add(key));
      }
      case "record":
        return this.record(t.module, t.name, t.fields, side, literals, limit, seen);
      case "optional": {
        const inner = this.build(t.type, side, literals, limit, seen);
        return inner === null ? null : { text: `({nil} union ${inner.text})`, size: inner.size + 1, base: "nil" };
      }
      case "product":
        return this.compound(t.types, side, literals, limit, seen, (vs) => `mk_(${vs.join(", ")})`);
      case "union": {
        const arms: Built[] = [];
        for (const x of t.types) {
          const b = this.build(x, side, literals, limit, seen);
          if (b === null) return null;
          arms.push(b);
        }
        return arms.length === 0 ? null : { text: `(${arms.map((a) => a.text).join(" union ")})`, size: arms.reduce((n, a) => n + a.size, 0), base: arms[0]!.base };
      }
      case "seq":
      case "seq1":
      case "set":
      case "set1":
      case "map":
      case "inmap":
      case "void":
      case "unknown":
      case "parameter":
      case "function":
      case "operation":
        return null;
      default:
        return assertNever(t);
    }
  }
}
