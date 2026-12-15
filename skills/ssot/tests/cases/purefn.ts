import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PassThrough, Writable } from "node:stream";
import { quintTypecheckText } from "../../scripts/src/compile/quint";
import { QUINT_BUILTIN_OPERATOR_NAMES, QUINT_BUILTIN_TYPE_NAMES, QUINT_RESERVED_WORDS, isQuintValueNameTaken } from "../../scripts/src/gen/quint-names";
import { DATA, loadQuintRuntime, quintCommand } from "../../scripts/src/install";
import { runSsot } from "../cli-exec";
import type { Edit } from "../mutations";
import type { FixtureMutation } from "../run";
import { counted, guarded, type Verdict, type VerifyCase } from "../verdict";
import { aliasDesign } from "./replay";

const BASE = join(import.meta.dir, "..", "base");
const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");

export const GEO = `module geo
exports all
definitions
types
  Pt :: x : int
        y : int;
  Circle :: centre : Pt
            r : nat;
  Square :: corner : Pt
            side : nat;
  Shape = Circle | Square;
  Colour = <Red> | <Green> | <Blue>
functions
  shift : Pt * int -> Pt
  shift(p, d) == mk_Pt(p.x + d, p.y - d);

  area : Shape -> nat
  area(s) ==
    cases s:
      mk_Circle(-, r) -> 3 * r * r,
      mk_Square(-, n) -> n * n
    end;

  unit : nat -> Shape
  unit(n) == if n = 0 then mk_Circle(mk_Pt(0, 0), 1) else mk_Square(mk_Pt(n, n), n)
end geo
`;

export const CALC = `module calc
imports
  from geo
    types Pt; Shape; Colour
    functions shift; area; unit
exports all
definitions
types
  Tally :: hits : nat
           seen : set of nat
values
  LIMIT : nat = 3
functions
  sumTo : nat -> nat
  sumTo(n) == if n = 0 then 0 else n + sumTo(n - 1)
  measure n;

  sumFrom : nat * nat -> nat
  sumFrom(n, k) == if n = k then 0 else n + sumFrom(n - 1, k)
  pre n >= k
  measure n;

  fib : nat -> nat
  fib(n) == if n < 2 then n else fib(n - 1) + fib(n - 2)
  measure n;

  arith : int * int -> int * int * int * int * int
  arith(a, b) == mk_(a div b, a mod b, a rem b, a ** 2 - abs b, -a)
  pre b <> 0;

  logic : bool * bool -> bool
  logic(p, q) == ((p => q) and (p <=> not q)) or (p and not q);

  shade : geo\`Colour -> nat
  shade(c) ==
    cases c:
      <Red> -> 1,
      <Green> -> 2,
      others -> LIMIT
    end;

  warm : geo\`Colour -> bool
  warm(c) == c = <Red> or c in set {<Blue>};

  classify : int -> geo\`Colour
  classify(n) == if n < 0 then <Red> elseif n = 0 then <Green> else <Blue>;

  tally : seq of nat -> Tally
  tally(xs) ==
    let s = elems xs,
        big = {x | x in set s & x > 1}
    in mk_Tally(card big, s union {0});

  bump : Tally -> Tally
  bump(t) == mu(t, hits |-> t.hits + 1);

  older : Tally -> nat
  older(t) == cases t: mk_Tally(h, -) -> h + card t.seen end;

  squares : set of nat -> map nat to nat
  squares(s) == {x |-> x * x | x in set s & x < 10};

  mapOps : (map nat to nat) * (map nat to nat) -> (map nat to nat) * (map nat to nat) * (map nat to nat) * (map nat to nat) * set of nat * set of nat
  mapOps(m, n) == mk_({0} <-: (m ++ n), {1, 2} <: m, ({0} <: m) munion ({1} <: n), (m :> {1}) ++ (m :-> {1}), dom m, rng n);

  seqOps : seq of nat * seq of nat -> seq of nat * nat * nat * seq of nat * set of nat * nat * seq of nat * set of nat
  seqOps(s, t) == mk_(s ^ t, len s, hd (s ^ [9]), tl (s ^ [9]), inds s, (s ^ [5])(1), conc [s, t, [4]], elems reverse t);

  setOps : set of nat * set of nat -> set of nat * set of nat * set of nat * bool * bool * set of nat * set of nat * set of set of nat
  setOps(a, b) == mk_(a union b, a inter b, a \\ b, a subset b, a psubset b, {1, ..., 3}, dunion {a, b}, power {1, 2});

  quant : set of nat -> bool * bool * set of (nat * nat) * map nat to bool
  quant(s) == mk_(forall x in set s & x < 5, exists x, y in set s & x + y = 4, {mk_(x, y) | x in set s, y in set s & x < y}, {x |-> x in set {1} | x in set s});

  shapes : nat -> nat
  shapes(n) == geo\`area(geo\`unit(n)) + geo\`shift(mk_geo\`Pt(n, 0), 2).x;

  wrapIf : nat -> [nat]
  wrapIf(n) == if n > 2 then n else nil;

  isNone : [nat] * [nat] -> bool * bool
  isNone(a, b) == mk_(a = nil, a = b or b = 4);

  even : nat -> bool
  even(n) == if n = 0 then true else odd(n - 1)
  measure n;

  odd : nat -> bool
  odd(n) == if n = 0 then false else even(n - 1)
  measure n;

  halve : seq of nat -> nat
  halve(s) == if s = [] then 0 else 1 + halve(tl s)
  measure len s;

  walk : nat * nat -> nat
  walk(n, acc) == if n = 0 then acc else walk(n - 1, acc + n)
  measure n;

  down : nat1 -> nat
  down(n) == if n = 1 then 1 else n + down(n - 1)
  measure n;

  pick : set of nat -> nat
  pick(s) == let x in set s in x
  pre s <> {};

  pending : nat -> nat
  pending(n) == is not yet specified;

  usesPending : nat -> nat
  usesPending(n) == pending(n) + 1;

  viaWalk : nat -> nat
  viaWalk(n) == walk(n, 0) + 1
end calc
`;

const FLOW_IMPORT = `  import shop_api as A from "../.gen/contract"`;
const FLOW_GUARD = `  action doPlace(o: str, amt: int): bool = all {
    not(o.in(placed)),`;

const BEHAVIOR_EDITS: readonly Edit[] = [
  { file: "theory/geo.vdmsl", find: null, replace: GEO },
  { file: "theory/calc.vdmsl", find: null, replace: CALC },
  { file: "behavior/flow.qnt", find: FLOW_IMPORT, replace: `${FLOW_IMPORT}\n  import calc as Calc from "../.gen/contract"\n  import geo as Geo from "../.gen/contract"` },
  { file: "behavior/flow.qnt", find: FLOW_GUARD, replace: `${FLOW_GUARD}\n    Calc::sumTo(amt) >= amt,\n    Geo::area(Geo::unit(amt)) > 0,` },
];

const NAMES = `module names
exports all
definitions
values
  keys : nat = 3;
  limit : nat = 4
functions
  size : nat -> nat
  size(n) == n + 1;

  viaSize : nat -> nat
  viaSize(n) == size(n);

  viaKeys : nat -> nat
  viaKeys(n) == n + keys;

  as : nat -> nat
  as(n) == n + limit
end names
`;

const UNSUPPORTED: readonly (readonly [string, string])[] = [
  ["even", "互递归：calc`even、calc`odd"],
  ["odd", "互递归：calc`even、calc`odd"],
  ["halve", "measure (len s) 不是单个形参"],
  ["walk", "递归调用 walk 的第 2 个实参不是同名形参"],
  ["down", "measure 形参 n 的类型不是 nat"],
  ["pick", "LetBeSt"],
  ["usesPending", "依赖未指定的函数 calc`pending"],
  ["viaWalk", "依赖的 calc`walk 无法生成：递归调用 walk 的第 2 个实参不是同名形参"],
];

export const mutations: readonly FixtureMutation[] = [
  {
    id: "purefn-behavior-call",
    expect: "gen.function",
    description: "理论模块的显式函数生成为 Quint pure def，行为模块经 import 别名调用它们并通过检查；翻译不了的函数各报 gen.function（info）",
    edits: BEHAVIOR_EDITS,
    regen: true,
    expectPass: true,
    outputIncludes: [
      ...UNSUPPORTED.map(([name, reason]) => `显式函数 ${name} 没有生成 Quint 定义：${reason}`),
      "PASS 全量",
    ],
    outputExcludes: ["显式函数 pending 没有生成", "显式函数 sumTo 没有生成", "显式函数 area 没有生成"],
  },
  {
    id: "purefn-names",
    expect: "gen.function",
    description: "函数名、值名与 Quint 保留字或内建名重名时该函数不生成并报 gen.function 点名冲突的名字，依赖它的函数同样不生成；不在 Quint 保留字表里的名字（as）照常生成",
    edits: [{ file: "theory/names.vdmsl", find: null, replace: NAMES }],
    regen: true,
    expectPass: true,
    outputIncludes: [
      "显式函数 size 没有生成 Quint 定义：函数名 size 是 Quint 的保留字或内建名",
      "显式函数 viaSize 没有生成 Quint 定义：依赖的 names`size 无法生成：函数名 size 是 Quint 的保留字或内建名",
      "值 keys 没有生成 Quint 定义：值名 keys 是 Quint 的保留字或内建名",
      "显式函数 viaKeys 没有生成 Quint 定义：依赖的 names`keys 无法生成：值名 keys 是 Quint 的保留字或内建名",
      "PASS 全量",
    ],
    outputExcludes: ["显式函数 as 没有生成", "值 limit 没有生成"],
  },
];

type Arg =
  | number
  | boolean
  | { readonly set: readonly Arg[] }
  | { readonly seq: readonly Arg[] }
  | { readonly map: readonly (readonly [Arg, Arg])[] }
  | { readonly rec: string; readonly module: string; readonly fields: readonly (readonly [string, Arg])[] }
  | { readonly colour: "Red" | "Green" | "Blue" }
  | { readonly variant: string; readonly module: string; readonly of: Arg }
  | { readonly quote: string; readonly tag: string; readonly module: string }
  | { readonly tuple: readonly Arg[] }
  | { readonly str: string }
  | { readonly some: Arg }
  | "nil";

const alias = (module: string): string => `${module.charAt(0).toUpperCase()}${module.slice(1)}`;

function vdmArg(a: Arg, context: string = "calc"): string {
  const sub = (x: Arg): string => vdmArg(x, context);
  if (typeof a === "number") return a < 0 ? `(${a})` : String(a);
  if (typeof a === "boolean") return String(a);
  if (a === "nil") return "nil";
  if ("some" in a) return sub(a.some);
  if ("set" in a) return `{${a.set.map(sub).join(", ")}}`;
  if ("seq" in a) return `[${a.seq.map(sub).join(", ")}]`;
  if ("map" in a) return a.map.length === 0 ? "{|->}" : `{${a.map.map(([k, v]) => `${sub(k)} |-> ${sub(v)}`).join(", ")}}`;
  if ("rec" in a) return `mk_${a.module === context ? "" : `${a.module}\``}${a.rec}(${a.fields.map(([, v]) => sub(v)).join(", ")})`;
  if ("variant" in a) return sub(a.of);
  if ("quote" in a) return `<${a.quote}>`;
  if ("tuple" in a) return `mk_(${a.tuple.map(sub).join(", ")})`;
  if ("str" in a) return JSON.stringify(a.str);
  return `<${a.colour}>`;
}

function quintArg(a: Arg): string {
  if (typeof a === "number") return a < 0 ? `(${a})` : String(a);
  if (typeof a === "boolean") return String(a);
  if (a === "nil") return "Vdm::Nil";
  if ("some" in a) return `Vdm::Some(${quintArg(a.some)})`;
  if ("set" in a) return `Set(${a.set.map(quintArg).join(", ")})`;
  if ("seq" in a) return `List(${a.seq.map(quintArg).join(", ")})`;
  if ("map" in a) return `Map(${a.map.map(([k, v]) => `${quintArg(k)} -> ${quintArg(v)}`).join(", ")})`;
  if ("rec" in a) return `{ ${a.fields.map(([f, v]) => `${f}: ${quintArg(v)}`).join(", ")} }`;
  if ("variant" in a) return `${alias(a.module)}::${a.variant}(${quintArg(a.of)})`;
  if ("quote" in a) return `${alias(a.module)}::${a.tag}`;
  if ("tuple" in a) return `(${a.tuple.map(quintArg).join(", ")})`;
  if ("str" in a) return JSON.stringify(a.str);
  return `Geo::Colour_${a.colour}`;
}

interface Call {
  readonly module: string;
  readonly fn: string;
  readonly args: readonly Arg[];
}

const set = (...xs: Arg[]): Arg => ({ set: xs });
const seq = (...xs: Arg[]): Arg => ({ seq: xs });
const map = (...xs: (readonly [Arg, Arg])[]): Arg => ({ map: xs });
const tally = (hits: number, seen: Arg): Arg => ({ rec: "Tally", module: "calc", fields: [["hits", hits], ["seen", seen]] });

const CALLS: readonly Call[] = [
  ...[0, 1, 2, 5, 7].map((n): Call => ({ module: "calc", fn: "sumTo", args: [n] })),
  ...([[5, 2], [3, 3], [6, 0], [4, 1]] as const).map(([n, k]): Call => ({ module: "calc", fn: "sumFrom", args: [n, k] })),
  ...[0, 1, 2, 6, 9].map((n): Call => ({ module: "calc", fn: "fib", args: [n] })),
  ...[-7, 7, 0, 5].flatMap((a) => [2, -2, 3, -3].map((b): Call => ({ module: "calc", fn: "arith", args: [a, b] }))),
  ...[true, false].flatMap((p) => [true, false].map((q): Call => ({ module: "calc", fn: "logic", args: [p, q] }))),
  ...(["Red", "Green", "Blue"] as const).flatMap((c): Call[] => [
    { module: "calc", fn: "shade", args: [{ colour: c }] },
    { module: "calc", fn: "warm", args: [{ colour: c }] },
  ]),
  ...[-2, 0, 3].map((n): Call => ({ module: "calc", fn: "classify", args: [n] })),
  ...[seq(), seq(1, 2, 2, 5), seq(3)].map((xs): Call => ({ module: "calc", fn: "tally", args: [xs] })),
  { module: "calc", fn: "bump", args: [tally(2, set(1))] },
  { module: "calc", fn: "older", args: [tally(2, set(1, 4))] },
  ...[set(), set(1, 3, 12)].map((s): Call => ({ module: "calc", fn: "squares", args: [s] })),
  { module: "calc", fn: "mapOps", args: [map([0, 1], [1, 1], [2, 5]), map([1, 7], [3, 1])] },
  { module: "calc", fn: "mapOps", args: [map(), map([0, 2])] },
  { module: "calc", fn: "seqOps", args: [seq(1, 2), seq(3, 3, 4)] },
  { module: "calc", fn: "seqOps", args: [seq(), seq()] },
  { module: "calc", fn: "setOps", args: [set(1, 2), set(2, 3)] },
  { module: "calc", fn: "setOps", args: [set(1), set(1, 2)] },
  ...[set(), set(1, 3), set(0, 2, 4, 9)].map((s): Call => ({ module: "calc", fn: "quant", args: [s] })),
  ...[0, 1, 3].map((n): Call => ({ module: "calc", fn: "shapes", args: [n] })),
  ...[0, 3, 5].map((n): Call => ({ module: "calc", fn: "wrapIf", args: [n] })),
  ...(["nil", { some: 4 }, { some: 1 }] as const).flatMap((a) => (["nil", { some: 4 }] as const).map((b): Call => ({ module: "calc", fn: "isNone", args: [a, b] }))),
  ...[0, 2].map((n): Call => ({ module: "geo", fn: "unit", args: [n] })),
  { module: "geo", fn: "shift", args: [{ rec: "Pt", module: "geo", fields: [["x", 1], ["y", -1]] }, 4] },
];

type Canon = string;

interface VdmJson {
  readonly kind: string;
  readonly value?: unknown;
  readonly decimal?: string;
  readonly items?: readonly VdmJson[];
  readonly entries?: readonly { readonly key: VdmJson; readonly value: VdmJson }[];
  readonly fields?: readonly { readonly name: string; readonly value: VdmJson }[];
}

function canonVdm(v: VdmJson): Canon {
  if (v.decimal !== undefined) return v.decimal;
  if (v.kind === "nil") return "<Nil>";
  if (v.kind === "bool") return String(v.value);
  if (v.kind === "seq" && v.items !== undefined && v.items.length > 0 && v.items.every((c) => c.kind === "char")) return JSON.stringify(v.items.map((c) => String(c.value)).join(""));
  if (v.fields !== undefined) return `{${[...v.fields].sort((a, b) => a.name.localeCompare(b.name)).map((f) => `${f.name}=${canonVdm(f.value)}`).join(",")}}`;
  if (v.entries !== undefined) return `M{${v.entries.map((e) => `${canonVdm(e.key)}:${canonVdm(e.value)}`).sort().join(",")}}`;
  if (v.items !== undefined) {
    const items = v.items.map(canonVdm);
    if (v.kind === "set") return `{${items.sort().join(",")}}`;
    if (v.kind === "tuple") return `(${items.join(",")})`;
    return `[${items.join(",")}]`;
  }
  if (typeof v.value === "string") return `<${v.value}>`;
  throw new Error(`无法比较的 VDM 值 ${JSON.stringify(v)}`);
}

class QuintValue {
  private at = 0;
  constructor(private readonly text: string) {}
  private ws(): void {
    while (this.at < this.text.length && /\s/.test(this.text[this.at]!)) this.at++;
  }
  private eat(token: string): boolean {
    this.ws();
    if (!this.text.startsWith(token, this.at)) return false;
    this.at += token.length;
    return true;
  }
  private expect(token: string): void {
    if (!this.eat(token)) throw new Error(`Quint 值在 ${this.at} 处缺少 ${token}：${this.text}`);
  }
  private list(close: string, item: () => Canon): Canon[] {
    const out: Canon[] = [];
    if (this.eat(close)) return out;
    do out.push(item());
    while (this.eat(","));
    this.expect(close);
    return out;
  }
  parse(): Canon {
    const v = this.value();
    this.ws();
    if (this.at !== this.text.length) throw new Error(`Quint 值多出内容：${this.text.slice(this.at)}`);
    return v;
  }
  parseHead(): { readonly canon: Canon; readonly rest: string } {
    const canon = this.value();
    this.ws();
    return { canon, rest: this.text.slice(this.at) };
  }
  value(): Canon {
    this.ws();
    const rest = this.text.slice(this.at);
    const num = /^-?\d+/.exec(rest);
    if (num) {
      this.at += num[0].length;
      return String(BigInt(num[0]));
    }
    if (this.eat("Set(")) return `{${this.list(")", () => this.value()).sort().join(",")}}`;
    if (this.eat("Map(")) {
      const entries = this.list(")", () => {
        const k = this.value();
        this.expect("->");
        return `${k}:${this.value()}`;
      });
      return `M{${entries.sort().join(",")}}`;
    }
    if (this.eat("[")) return `[${this.list("]", () => this.value()).join(",")}]`;
    if (rest.startsWith('"')) {
      const text = /^"(?:[^"\\]|\\.)*"/.exec(rest);
      if (!text) throw new Error(`无法解析的 Quint 字符串：${rest}`);
      this.at += text[0].length;
      return text[0] === '""' ? "[]" : text[0];
    }
    if (this.eat("(")) return `(${this.list(")", () => this.value()).join(",")})`;
    if (this.eat("{")) {
      const fields = this.list("}", () => {
        this.ws();
        const name = /^[A-Za-z_][A-Za-z0-9_]*/.exec(this.text.slice(this.at))![0];
        this.at += name.length;
        this.expect(":");
        return `${name}=${this.value()}`;
      });
      return `{${fields.sort().join(",")}}`;
    }
    const ident = /^[A-Za-z_][A-Za-z0-9_:]*/.exec(rest);
    if (!ident) throw new Error(`无法解析的 Quint 值：${rest}`);
    this.at += ident[0].length;
    if (ident[0] === "true" || ident[0] === "false") return ident[0];
    if (this.text[this.at] === "(") {
      this.at++;
      const inner = this.value();
      this.expect(")");
      return inner;
    }
    const tag = ident[0].split("::").at(-1)!;
    return `<${tag.slice(tag.indexOf("_") + 1)}>`;
  }
}

async function runQuintReplInProcess(target: string, stdin: string): Promise<{ readonly code: number; readonly out: string; readonly err: string }> {
  const rt = await loadQuintRuntime();
  const m = /^(.*?)(?:|::([a-zA-Z_]\w*))$/.exec(target);
  const preloadFilename = m?.[1];
  const importModule = m?.[2];
  const input = new PassThrough();
  const chunks: string[] = [];
  const output = new Writable({
    write(chunk, _enc, cb) {
      chunks.push(typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8"));
      cb();
    },
  });
  const done = Promise.withResolvers<void>();
  const rl = rt.quintRepl(
    input,
    output,
    { preloadFilename, importModule, verbosity: 0, backend: "typescript" },
    () => done.resolve(),
  );
  input.end(stdin);
  await done.promise;
  rl.close();
  return { code: 0, out: chunks.join(""), err: "" };
}

async function run(cmd: readonly string[], stdin?: string): Promise<{ readonly code: number; readonly out: string; readonly err: string }> {
  if (cmd[0] === "bun" && cmd[1] === SSOT) {
    const r = await runSsot(cmd.slice(2), stdin === undefined ? undefined : { stdin });
    return { code: r.code, out: r.stdout, err: r.stderr };
  }
  if (
    process.env.SSOT_IN_PROCESS === "1" &&
    cmd.length === 5 &&
    cmd[2] === "-q" &&
    cmd[3] === "-r" &&
    stdin !== undefined
  ) {
    return runQuintReplInProcess(cmd[4]!, stdin);
  }
  const proc = Bun.spawn([...cmd], { stdin: stdin === undefined ? "ignore" : new TextEncoder().encode(stdin), stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  return { code, out, err };
}

interface PartialCall extends Call {
  readonly vdm: "value" | "error";
}

interface DiffModule {
  readonly name: string;
  readonly text: string;
  readonly generated: readonly string[];
  readonly calls: readonly Call[];
  readonly partial: readonly PartialCall[];
}

const CONSTRUCTS = `module constructs
exports all
definitions
functions
  doubled : seq of nat -> seq of nat
  doubled(s) == [x * 2 | x in seq s];

  evensBelow : nat -> seq of nat
  evensBelow(n) == [i * 2 | i in set {1, ..., n} & i mod 2 = 0];

  sorted : set of int -> seq of int
  sorted(s) == [i | i in set s];

  firstDigits : seq of nat -> seq of nat
  firstDigits(s) == [x | x in seq s & x < 10];

  oddSlots : seq of nat -> seq of nat
  oddSlots(s) == [s(i) | i in set inds s & i mod 2 = 1];

  setAt : seq of nat * nat * nat -> seq of nat
  setAt(s, i, v) == s ++ {i |-> v};

  setTwo : seq of nat * nat * nat -> seq of nat
  setTwo(s, a, b) == s ++ {1 |-> a, 3 |-> b};

  one : set of nat -> bool
  one(s) == exists1 x in set s & x > 3;

  zeroOnce : seq of nat -> bool
  zeroOnce(s) == exists1 i in set inds s & s(i) = 0;

  allOf : set of set of nat -> set of nat
  allOf(ss) == dinter ss;

  joined : set of map nat to nat -> map nat to nat
  joined(ms) == merge ms
end constructs
`;

const PARTIAL = `module partial
exports all
definitions
types
  Pt :: x : int
        y : int;
  Col = <Red> | <Green> | <Blue>
functions
  partialRec : Pt -> nat
  partialRec(p) == cases p: mk_Pt(0, -) -> 1 end;

  partialQ : Col -> nat
  partialQ(c) == cases c: <Red> -> 1, <Green> -> 2 end;

  munionOf : (map nat to nat) * (map nat to nat) -> map nat to nat
  munionOf(a, b) == a munion b;

  enumMap : nat * nat -> map nat to nat
  enumMap(a, b) == {a |-> 1, b |-> 2};

  compMap : set of nat -> map nat to nat
  compMap(s) == {x mod 2 |-> x | x in set s};

  divide : int * int -> int
  divide(a, b) == a div b
end partial
`;

const RECUR = `module recur
exports all
definitions
functions
  climb : nat * nat -> nat
  climb(base, n) == if n = 0 then base else climb(base, n - 1) + 2
  measure n;

  bits : nat -> nat
  bits(n) == if n < 2 then n else bits(n div 2) + n mod 2
  measure n;

  evenSteps : nat -> nat
  evenSteps(n) == if n = 0 then 0 else evenSteps(n - 2) + 1
  pre n mod 2 = 0
  measure n
end recur
`;

const pt = (x: number, y: number): Arg => ({ rec: "Pt", module: "partial", fields: [["x", x], ["y", y]] });
const col = (name: "Red" | "Green" | "Blue"): Arg => ({ quote: name, tag: `Col_${name}`, module: "partial" });
const total = (module: string, fn: string, ...args: Arg[][]): Call[] => args.map((a): Call => ({ module, fn, args: a }));
const partial = (module: string, fn: string, vdm: "value" | "error", ...args: Arg[][]): PartialCall[] => args.map((a): PartialCall => ({ module, fn, args: a, vdm }));

const DIFF_MODULES: readonly DiffModule[] = [
  {
    name: "constructs",
    text: CONSTRUCTS,
    generated: ["doubled", "evensBelow", "sorted", "firstDigits", "oddSlots", "setAt", "setTwo", "one", "zeroOnce", "allOf", "joined"],
    calls: [
      ...total("constructs", "doubled", [seq()], [seq(1, 2, 3)], [seq(0, 5)]),
      ...total("constructs", "evensBelow", [0], [1], [2], [7], [8]),
      ...total("constructs", "sorted", [set()], [set(5)], [set(3, -1, 2)], [set(10, 0, -4, 7)]),
      ...total("constructs", "firstDigits", [seq()], [seq(12, 3, 40, 9)], [seq(1, 1, 10)], [seq(10, 11)]),
      ...total("constructs", "oddSlots", [seq()], [seq(5)], [seq(5, 6, 7)], [seq(1, 2, 3, 4)]),
      ...total("constructs", "setAt", [seq(1, 2, 3), 1, 9], [seq(1, 2, 3), 3, 9], [seq(7), 1, 0], [seq(1, 2, 3), 2, 2]),
      ...total("constructs", "setTwo", [seq(5, 6, 7), 8, 9], [seq(1, 2, 3, 4), 0, 0]),
      ...total("constructs", "one", [set()], [set(4)], [set(1, 5)], [set(4, 5)], [set(1, 2)]),
      ...total("constructs", "zeroOnce", [seq()], [seq(0)], [seq(0, 1, 0)], [seq(3, 0, 2)]),
      ...total("constructs", "allOf", [set(set(1, 2), set(2, 3))], [set(set(1, 2))], [set(set(1, 2), set(3))], [set(set(), set(1))]),
      ...total("constructs", "joined", [set()], [set(map([1, 2]), map([2, 3]))], [set(map([1, 2]), map([1, 2]))], [set(map(), map([4, 4]))]),
    ],
    partial: [
      ...partial("constructs", "setAt", "error", [seq(1, 2, 3), 4, 9], [seq(), 1, 5], [seq(1, 2, 3), 0, 9]),
      ...partial("constructs", "setTwo", "error", [seq(5, 6), 8, 9]),
      ...partial("constructs", "allOf", "error", [set()]),
      ...partial("constructs", "joined", "error", [set(map([1, 2]), map([1, 3]))]),
    ],
  },
  {
    name: "partial",
    text: PARTIAL,
    generated: ["partialRec", "partialQ", "munionOf", "enumMap", "compMap", "divide"],
    calls: [],
    partial: [
      ...partial("partial", "partialRec", "value", [pt(0, 5)], [pt(0, 0)]),
      ...partial("partial", "partialRec", "error", [pt(3, 5)], [pt(-1, 0)]),
      ...partial("partial", "partialQ", "value", [col("Red")], [col("Green")]),
      ...partial("partial", "partialQ", "error", [col("Blue")]),
      ...partial("partial", "munionOf", "value", [map([1, 2]), map([2, 3])], [map(), map()], [map([1, 2]), map([1, 2])]),
      ...partial("partial", "munionOf", "error", [map([1, 2]), map([1, 3])]),
      ...partial("partial", "enumMap", "value", [1, 2], [0, 5]),
      ...partial("partial", "enumMap", "error", [3, 3]),
      ...partial("partial", "compMap", "value", [set(1, 2)], [set()], [set(2)]),
      ...partial("partial", "compMap", "error", [set(2, 4)]),
      ...partial("partial", "divide", "value", [7, 2], [-7, 2]),
      ...partial("partial", "divide", "error", [7, 0]),
    ],
  },
  {
    name: "recur",
    text: RECUR,
    generated: ["climb", "bits", "evenSteps"],
    calls: [
      ...total("recur", "climb", [3, 0], [3, 4], [0, 5]),
      ...total("recur", "bits", [0], [1], [5], [8], [12]),
      ...total("recur", "evenSteps", [0], [2], [6]),
    ],
    partial: partial("recur", "evenSteps", "error", [5], [3]),
  },
];

type VdmOutcome = { readonly kind: "value"; readonly canon: Canon } | { readonly kind: "error"; readonly number: number };
type QuintOutcome = { readonly kind: "value"; readonly canon: Canon } | { readonly kind: "error" };

async function vdmOutcome(dir: string, module: string, expression: string): Promise<VdmOutcome> {
  const out = await run(["bun", SSOT, "eval", dir, module, expression]);
  const payload: { readonly kind: string; readonly value?: VdmJson; readonly number?: number } = JSON.parse(out.out);
  if (payload.kind === "value" && payload.value !== undefined) return { kind: "value", canon: canonVdm(payload.value) };
  if (payload.kind === "error" && typeof payload.number === "number") return { kind: "error", number: payload.number };
  throw new Error(`${module} 的 ${expression} 得不到 VDMJ 的值或错误：${out.out}${out.err}`);
}

function quintOutcomes(out: string): readonly QuintOutcome[] {
  const results: QuintOutcome[] = [];
  const lines = out.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (line.startsWith("runtime error:")) {
      while (i + 1 < lines.length && lines[i + 1]!.trim() !== "") i++;
      results.push({ kind: "error" });
    } else if (line.trim() !== "") results.push({ kind: "value", canon: new QuintValue(line).parse() });
  }
  return results;
}

export const verifyPureFunctionDifferential = (): Promise<Verdict> =>
  counted(async () => {
    const dir = mkdtempSync("/tmp/ssot-purefn-");
    try {
      return await differential(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

async function differential(dir: string): Promise<number> {
  cpSync(BASE, dir, { recursive: true });
  mkdirSync(join(dir, "theory"), { recursive: true });
  writeFileSync(join(dir, "theory", "geo.vdmsl"), GEO);
  writeFileSync(join(dir, "theory", "calc.vdmsl"), CALC);
  for (const m of DIFF_MODULES) writeFileSync(join(dir, "theory", `${m.name}.vdmsl`), m.text);
  const gen = await run(["bun", SSOT, "gen", dir]);
  assert.equal(gen.code, 0, gen.out);
  const contract = readFileSync(join(dir, ".gen", "contract.qnt"), "utf8");
  for (const name of ["sumTo", "sumFrom", "fib", "arith", "logic", "shade", "warm", "classify", "tally", "bump", "older", "squares", "mapOps", "seqOps", "setOps", "quant", "shapes", "wrapIf", "isNone", "area", "shift", "unit"])
    assert.match(contract, new RegExp(`^  pure def ${name}\\(`, "m"), `.gen/contract.qnt 缺少 pure def ${name}`);
  assert.match(contract, /^ {2}pure val LIMIT: int = 3$/m);
  assert.match(contract, /^ {2}pure def sumTo\(n: int\): int = range\(0, n \+ 1\)\.foldl\(/m, "sumTo 应按 measure 形参制表");
  for (const [name] of UNSUPPORTED) assert.doesNotMatch(contract, new RegExp(`pure def ${name}\\(`), `不应生成 ${name}`);
  assert.doesNotMatch(contract, /pure def pending\(/);
  for (const m of DIFF_MODULES) for (const name of m.generated) assert.match(contract, new RegExp(`^  pure def ${name}\\(`, "m"), `.gen/contract.qnt 缺少 ${m.name} 的 pure def ${name}`);

  const withCalls = DIFF_MODULES.filter((m) => m.calls.length > 0);
  for (const m of withCalls) assert.ok(m.calls.length >= 2, `${m.name} 的整批求值至少要 2 个调用（单元素元组不是 VDM 语法）`);
  const calcVdmCall = (c: Call): string => `${c.module === "calc" ? "" : `${c.module}\``}${c.fn}(${c.args.map((a) => vdmArg(a)).join(", ")})`;
  const modVdmCall = (c: Call): string => `${c.fn}(${c.args.map((a) => vdmArg(a, c.module)).join(", ")})`;
  const quintCall = (c: Call): string => `${alias(c.module)}::${c.fn}(${c.args.map(quintArg).join(", ")})`;
  const imports = DIFF_MODULES.map((m) => `  import ${m.name} as ${alias(m.name)} from "./.gen/contract"`).join("\n");
  const modTuples = withCalls.map((m) => `  pure val results_${m.name} = (${m.calls.map(quintCall).join(",\n    ")})`).join("\n");
  const allParts = ["results_calc", ...withCalls.map((m) => `results_${m.name}`)];
  writeFileSync(
    join(dir, "diff.qnt"),
    `module diff {\n  import Vdm as Vdm from "./.gen/contract"\n  import calc as Calc from "./.gen/contract"\n  import geo as Geo from "./.gen/contract"\n${imports}\n  pure val results_calc = (${CALLS.map(quintCall).join(",\n    ")})\n${modTuples}\n  pure val results = (${allParts.join(", ")})\n}\n`,
  );
  const partials = DIFF_MODULES.flatMap((m) => m.partial);
  const [calcEvaluated, evaluatedPairs, vdm] = await Promise.all([
    run(["bun", SSOT, "eval", dir, "calc", `mk_(${CALLS.map(calcVdmCall).join(", ")})`]),
    Promise.all(withCalls.map(async (m) => {
      const out = await run(["bun", SSOT, "eval", dir, m.name, `mk_(${m.calls.map(modVdmCall).join(", ")})`]);
      assert.equal(out.code, 0, `${m.name} 的整批输入应全部求值成功：${out.out}`);
      const payload: { readonly value: VdmJson } = JSON.parse(out.out);
      return [m.name, (payload.value.items ?? []).map(canonVdm)] as const;
    })),
    inBatches(partials, 6, async (c) => ({ call: c, outcome: await vdmOutcome(dir, c.module, modVdmCall(c)) })),
  ]);
  assert.equal(calcEvaluated.code, 0, calcEvaluated.out);
  const calcVdm = ((JSON.parse(calcEvaluated.out) as { readonly value: VdmJson }).value.items ?? []).map(canonVdm);
  const evaluated = new Map<string, readonly Canon[]>(evaluatedPairs);
  for (const { call, outcome } of vdm) assert.equal(outcome.kind, call.vdm, `${call.module}\`${modVdmCall(call)}：预期 VDMJ ${call.vdm === "value" ? "求值成功" : "求值出错"}，实际 ${outcome.kind === "value" ? `得 ${outcome.canon}` : `报错 ${outcome.number}`}`);
  const compared = vdm.flatMap(({ call, outcome }) => (outcome.kind === "value" ? [{ call, canon: outcome.canon }] : []));
  const replInput = compared.length > 0
    ? `results\n${compared.map(({ call }) => quintCall(call)).join("\n")}\n`
    : "results\n";
  const repl = await run([...quintCommand(), "-q", "-r", `${join(dir, "diff.qnt")}::diff`], replInput);
  assert.equal(repl.code, 0, `${repl.out}${repl.err}`);
  const head = new QuintValue(repl.out).parseHead();
  assert.ok(head.canon.startsWith("(") && head.canon.endsWith(")"), repl.out);
  const allGroups = splitTuple(head.canon);
  assert.equal(allGroups.length, 1 + withCalls.length, `Quint 结果组数 ${allGroups.length}：${repl.out}`);
  const calcItems = splitTuple(allGroups[0]!);
  assert.equal(calcItems.length, CALLS.length, `Quint 结果个数 ${calcItems.length} 与调用个数 ${CALLS.length} 不同`);
  CALLS.forEach((c, i) => assert.equal(calcItems[i], calcVdm[i], `${calcVdmCall(c)}：VDMJ 得 ${calcVdm[i]}，Quint 得 ${calcItems[i]}`));
  let checks = CALLS.length;
  withCalls.forEach((m, mi) => {
    const items = splitTuple(allGroups[mi + 1]!);
    assert.equal(items.length, m.calls.length, `${m.name}：Quint 结果个数 ${items.length} 与调用个数 ${m.calls.length} 不同`);
    m.calls.forEach((c, i) => {
      assert.equal(items[i], evaluated.get(m.name)![i], `${m.name}\`${modVdmCall(c)}：VDMJ 得 ${evaluated.get(m.name)![i]}，Quint 得 ${items[i]}`);
      checks++;
    });
  });
  const outcomes = quintOutcomes(head.rest);
  assert.equal(outcomes.length, compared.length, `Quint 结果个数 ${outcomes.length} 与 VDMJ 求值成功的 ${compared.length} 个输入不同：${repl.out}`);
  compared.forEach(({ call, canon }, i) => {
    const got = outcomes[i]!;
    assert.ok(got.kind === "error" || got.canon === canon, `${call.module}\`${modVdmCall(call)}：VDMJ 得 ${canon}，Quint 得 ${got.kind === "value" ? got.canon : "运行时错误"}`);
    checks++;
  });
  return checks;
}

function splitTuple(canon: Canon): Canon[] {
  const body = canon.slice(1, -1);
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === "(" || c === "[" || c === "{") depth++;
    else if (c === ")" || c === "]" || c === "}") depth--;
    else if (c === "," && depth === 0) {
      out.push(body.slice(start, i));
      start = i + 1;
    }
  }
  out.push(body.slice(start));
  return out;
}

interface FormModule {
  readonly name: string;
  readonly text: string;
  readonly generated: readonly string[];
  readonly refused: readonly (readonly [string, string])[];
  readonly skipped: readonly string[];
  readonly contains: readonly string[];
}

const TREE = `module tree
exports all
definitions
types
  Leaf :: item : nat;
  Pair :: left : nat
          right : nat;
  Node = Leaf | Pair;
  Wrap :: inner : Node
functions
  total : Node -> nat
  total(n) ==
    cases n:
      mk_Leaf(v)    -> v,
      mk_Pair(l, r) -> (l + r) * 2
    end;

  both : Node -> set of nat
  both(n) ==
    cases n:
      mk_Leaf(v)    -> {v},
      mk_Pair(l, r) -> {l} union {r}
    end;

  viaFieldSubject : Wrap -> set of nat
  viaFieldSubject(w) ==
    cases w.inner:
      mk_Leaf(i)    -> {i},
      mk_Pair(l, r) -> {l, r}
    end;

  viaIdentPattern : Node -> set of nat
  viaIdentPattern(n) ==
    cases n:
      mk_Leaf(i) -> {i},
      o          -> ({1} union {2}) union {3}
    end;

  viaCallSubject : Wrap -> nat
  viaCallSubject(w) ==
    cases mk_Wrap(w.inner).inner:
      mk_Leaf(i)    -> i,
      mk_Pair(l, r) -> l + r
    end
end tree
`;

const TALLY = `module tally
exports all
definitions
types
  Tally :: hits : nat
           seen : set of nat
functions
  viaCases : Tally -> set of nat
  viaCases(t) ==
    cases t:
      mk_Tally(h, s) -> ({h} union s) union {1}
    end;

  viaLet : Tally -> set of nat
  viaLet(t) == let s = t.seen in ({1} union s) union {2};

  viaLetAnd : Tally -> bool
  viaLetAnd(t) == let s = t.hits in (s > 0) and (s < 5);

  viaIrrefutable : Tally -> set of nat
  viaIrrefutable(t) ==
    cases t.seen:
      s -> (s union {1}) union {2}
    end;

  viaTupleField : Tally -> set of nat
  viaTupleField(t) ==
    cases t:
      mk_Tally(h, -) -> if h > 0 then ({h} union {1}) union {2} else {}
    end
end tally
`;

const FORMS = `module forms
exports all
definitions
types
  Cell :: v : nat;
  R :: name : seq of char
       n : nat;
  Pt :: x : nat
        y : nat;
  Circ :: r : nat;
  Sh = Pt | Circ;
  Mixed = nat | <Z>;
  Box :: items : seq of Mixed
functions
  unwrap : [nat] -> nat
  unwrap(o) == if o = nil then 0 else o;

  pickDefault : [nat] * nat -> nat
  pickDefault(o, d) == if o = nil then d else o;

  plusOne : nat -> nat
  plusOne(n) == n + 1;

  callWithOpt : [nat] -> nat
  callWithOpt(o) == if o = nil then 0 else plusOne(o);

  cellOf : [nat] -> Cell
  cellOf(o) == if o = nil then mk_Cell(0) else mk_Cell(o);

  letDeclared : [nat] -> nat
  letDeclared(o) == if o = nil then 0 else let x : nat = o in x + 1;

  isFour : [nat] -> bool
  isFour(o) == o = 4;

  sameOpt : [nat] * [nat] -> bool
  sameOpt(a, b) == a = b;

  emptyStr : nat -> seq of char
  emptyStr(n) == [];

  isEmptyStr : seq of char -> bool
  isEmptyStr(s) == s = [];

  nonEmptyStr : seq of char -> bool
  nonEmptyStr(s) == s <> [];

  mkR : nat -> R
  mkR(n) == mk_R([], n);

  clearName : R -> R
  clearName(r) == mu(r, name |-> []);

  joinAll : seq of seq of char -> seq of char
  joinAll(xs) == conc xs;

  addShape : set of Pt * Sh -> set of Sh
  addShape(a, b) == a union {b};

  eqMixed : set of nat * set of Mixed -> bool
  eqMixed(a, b) == a = b;

  unionMixed : set of nat * set of Mixed -> set of Mixed
  unionMixed(a, b) == a union b;

  widen : seq of nat -> seq of Mixed
  widen(s) == s;

  boxOf : seq of nat -> Box
  boxOf(s) == mk_Box(s);

  grow : seq of Mixed -> nat
  grow(s) == len s;

  callGrow : seq of nat -> nat
  callGrow(s) == grow(s);

  widenValues : map nat to nat -> map nat to Mixed
  widenValues(m) == m;

  widenKeys : map nat to nat -> map Mixed to nat
  widenKeys(m) == m;

  widenPair : (nat * nat) -> Mixed * Mixed
  widenPair(p) == p;

  widenOpt : set of nat -> [set of Mixed]
  widenOpt(s) == s;

  lenOpt : [seq of nat] -> nat
  lenOpt(s) == if s = nil then 0 else len s;

  andOpt : bool * [bool] -> bool
  andOpt(a, b) == a and b;

  inOpt : nat * [set of nat] -> bool
  inOpt(n, s) == n in set s;

  unionOpt : [set of nat] * [set of nat] -> set of nat
  unionOpt(a, b) == a union b;

  catOpt : [seq of nat] * [seq of nat] -> seq of nat
  catOpt(a, b) == a ^ b;

  applyOpt : [map nat to nat] * nat -> nat
  applyOpt(m, k) == if m = nil then 0 else if k in set dom m then m(k) else 0;

  fieldOpt : [Pt] -> nat
  fieldOpt(o) == if o = nil then 0 else o.x;

  sumOpt : nat * [nat] -> nat
  sumOpt(a, b) == if b = nil then a else a + b;

  overrideShape : map nat to Pt -> map nat to Sh
  overrideShape(m) == m ++ {1 |-> mk_Circ(2)};

  unionNil : set of nat -> set of [nat]
  unionNil(s) == s union {nil};

  oneBig : seq of nat -> bool
  oneBig(s) == exists1 x in seq s & x > 3
end forms
`;

const LAWS = `module laws
exports all
definitions
functions
  plusOne : nat -> nat
  plusOne(n) == n + 1;

  halfImp(n : nat) r : nat
  post r + r <= n;

  law_plus : nat -> bool
  law_plus(n) == plusOne(n) = n + 1;

  law_halfNotMore : nat * nat -> bool
  law_halfNotMore(n, r) == post_halfImp(n, r) => r <= n
end laws
`;

const OVERLAP = `module overlap
exports all
definitions
types
  C1 = <A> | <B>;
  C2 = <A> | <C>;
  U = C1 | C2
functions
  same : U * U -> bool
  same(u, v) == u = v;

  isA : U -> bool
  isA(u) == u = <A>;

  asU : C2 -> U
  asU(c) == c;

  viaCall : U -> bool
  viaCall(u) == isA(u)
end overlap
`;

const RENAMES = `module renames
exports all
definitions
functions
  shiftBy : nat * nat -> nat
  shiftBy(size, get) == let filter = size + get in filter * 2;

  as : nat -> nat
  as(n) == n + 4;

  viaAs : nat -> nat
  viaAs(n) == as(n) * 2
end renames
`;

const FORM_MODULES: readonly FormModule[] = [
  { name: "tree", text: TREE, generated: ["total", "both", "viaFieldSubject", "viaIdentPattern", "viaCallSubject"], refused: [], skipped: [], contains: [] },
  { name: "tally", text: TALLY, generated: ["viaCases", "viaLet", "viaLetAnd", "viaIrrefutable", "viaTupleField"], refused: [], skipped: [], contains: [] },
  { name: "laws", text: LAWS, generated: ["plusOne"], refused: [], skipped: ["law_plus", "law_halfNotMore"], contains: [] },
  {
    name: "overlap",
    text: OVERLAP,
    generated: ["same"],
    refused: [
      ["isA", "并类型 overlap`U 展开后引号 <A> 出现在多个成员里，同一个值有两种编码"],
      ["asU", "并类型 overlap`U 展开后引号 <A> 出现在多个成员里，同一个值有两种编码"],
      ["viaCall", "依赖的 overlap`isA 无法生成：并类型 overlap`U 展开后引号 <A> 出现在多个成员里，同一个值有两种编码"],
    ],
    skipped: [],
    contains: [],
  },
  {
    name: "renames",
    text: RENAMES,
    generated: ["shiftBy", "as", "viaAs"],
    refused: [],
    skipped: [],
    contains: ["pure def shiftBy(size_1: int, get_1: int): int = { val filter_1 = size_1 + get_1; (filter_1 * 2) }", "pure def as(n: int): int = n + 4"],
  },
  {
    name: "forms",
    text: FORMS,
    generated: ["unwrap", "pickDefault", "plusOne", "callWithOpt", "cellOf", "letDeclared", "isFour", "sameOpt", "emptyStr", "isEmptyStr", "mkR", "clearName", "nonEmptyStr", "addShape", "eqMixed", "unionMixed", "widen", "boxOf", "grow", "callGrow", "widenValues", "widenKeys", "widenPair", "widenOpt", "lenOpt", "andOpt", "inOpt", "unionOpt", "catOpt", "applyOpt", "fieldOpt", "sumOpt", "overrideShape", "unionNil"],
    refused: [["joinAll", "字符串的 conc"], ["oneBig", "exists1 只支持 in set 绑定"]],
    skipped: [],
    contains: [],
  },
];

const mixedSet = (...xs: (number | "Z")[]): Arg =>
  set(...xs.map((x): Arg => (x === "Z" ? { quote: "Z", tag: "Mixed_Z", module: "forms" } : { variant: "Mixed_nat", module: "forms", of: x })));
const leaf = (item: number): Arg => ({ variant: "Node_Leaf", module: "tree", of: { rec: "Leaf", module: "tree", fields: [["item", item]] } });
const pair = (left: number, right: number): Arg => ({ variant: "Node_Pair", module: "tree", of: { rec: "Pair", module: "tree", fields: [["left", left], ["right", right]] } });
const wrap = (inner: Arg): Arg => ({ rec: "Wrap", module: "tree", fields: [["inner", inner]] });
const tallyOf = (hits: number, seen: Arg): Arg => ({ rec: "Tally", module: "tally", fields: [["hits", hits], ["seen", seen]] });

const FORM_CALLS: readonly Call[] = [
  ...[leaf(3), pair(2, 5)].flatMap((n): Call[] => [
    { module: "tree", fn: "total", args: [n] },
    { module: "tree", fn: "both", args: [n] },
    { module: "tree", fn: "viaIdentPattern", args: [n] },
    { module: "tree", fn: "viaFieldSubject", args: [wrap(n)] },
    { module: "tree", fn: "viaCallSubject", args: [wrap(n)] },
  ]),
  ...[tallyOf(2, set(1, 3)), tallyOf(0, set()), tallyOf(7, set(2))].flatMap((t): Call[] =>
    ["viaCases", "viaLet", "viaLetAnd", "viaIrrefutable", "viaTupleField"].map((fn) => ({ module: "tally", fn, args: [t] })),
  ),
  ...(["nil", { some: 4 }, { some: 0 }] as const).flatMap((o): Call[] => [
    { module: "forms", fn: "unwrap", args: [o] },
    { module: "forms", fn: "pickDefault", args: [o, 9] },
    { module: "forms", fn: "callWithOpt", args: [o] },
    { module: "forms", fn: "cellOf", args: [o] },
    { module: "forms", fn: "letDeclared", args: [o] },
    { module: "forms", fn: "isFour", args: [o] },
    { module: "forms", fn: "sameOpt", args: [o, { some: 4 }] },
  ]),
  { module: "forms", fn: "plusOne", args: [6] },
  ...[{ str: "" }, { str: "ab" }].flatMap((str): Call[] => [
    { module: "forms", fn: "isEmptyStr", args: [str] },
    { module: "forms", fn: "nonEmptyStr", args: [str] },
  ]),
  { module: "forms", fn: "emptyStr", args: [3] },
  { module: "forms", fn: "mkR", args: [2] },
  { module: "forms", fn: "clearName", args: [{ rec: "R", module: "forms", fields: [["name", { str: "hi" }], ["n", 3]] }] },
  ...[
    { variant: "Sh_Pt", module: "forms", of: { rec: "Pt", module: "forms", fields: [["x", 1], ["y", 2]] } } as const,
    { variant: "Sh_Circ", module: "forms", of: { rec: "Circ", module: "forms", fields: [["r", 4]] } } as const,
  ].map((b): Call => ({ module: "forms", fn: "addShape", args: [set({ rec: "Pt", module: "forms", fields: [["x", 1], ["y", 2]] }, { rec: "Pt", module: "forms", fields: [["x", 0], ["y", 0]] }), b] })),
  ...[mixedSet(1, "Z"), mixedSet(), mixedSet(2)].flatMap((b): Call[] => [
    { module: "forms", fn: "eqMixed", args: [set(1, 2), b] },
    { module: "forms", fn: "eqMixed", args: [set(1), b] },
    { module: "forms", fn: "unionMixed", args: [set(0, 1), b] },
  ]),
  ...[seq(), seq(3, 1, 3)].flatMap((s): Call[] => [
    { module: "forms", fn: "widen", args: [s] },
    { module: "forms", fn: "boxOf", args: [s] },
    { module: "forms", fn: "callGrow", args: [s] },
  ]),
  { module: "forms", fn: "widenValues", args: [map([1, 2], [3, 3])] },
  { module: "forms", fn: "widenKeys", args: [map([1, 2], [3, 3])] },
  { module: "forms", fn: "widenKeys", args: [map()] },
  { module: "forms", fn: "widenPair", args: [{ tuple: [4, 5] }] },
  { module: "forms", fn: "widenOpt", args: [set(1, 2)] },
  ...(["nil", { some: seq(4, 5) }] as const).map((s): Call => ({ module: "forms", fn: "lenOpt", args: [s] })),
  ...[false, true].map((b): Call => ({ module: "forms", fn: "andOpt", args: [true, { some: b }] })),
  ...[1, 2].map((n): Call => ({ module: "forms", fn: "inOpt", args: [n, { some: set(2, 3) }] })),
  { module: "forms", fn: "unionOpt", args: [{ some: set(1, 2) }, { some: set(2, 3) }] },
  { module: "forms", fn: "catOpt", args: [{ some: seq(1, 2) }, { some: seq(3) }] },
  { module: "forms", fn: "applyOpt", args: [{ some: map([1, 7], [2, 8]) }, 2] },
  ...(["nil", { some: { rec: "Pt", module: "forms", fields: [["x", 6], ["y", 1]] } }] as const).map((o): Call => ({ module: "forms", fn: "fieldOpt", args: [o] })),
  ...(["nil", { some: 3 }] as const).map((b): Call => ({ module: "forms", fn: "sumOpt", args: [4, b] })),
  {
    module: "forms",
    fn: "overrideShape",
    args: [map([1, { rec: "Pt", module: "forms", fields: [["x", 1], ["y", 2]] }], [2, { rec: "Pt", module: "forms", fields: [["x", 3], ["y", 4]] }])],
  },
  { module: "forms", fn: "unionNil", args: [set(1, 2)] },
  { module: "laws", fn: "plusOne", args: [3] },
  { module: "laws", fn: "plusOne", args: [0] },
  ...(
    [
      [{ c: "C1_A", q: "A", u: "U_C1" }, { c: "C1_A", q: "A", u: "U_C1" }],
      [{ c: "C1_A", q: "A", u: "U_C1" }, { c: "C1_B", q: "B", u: "U_C1" }],
      [{ c: "C2_C", q: "C", u: "U_C2" }, { c: "C2_C", q: "C", u: "U_C2" }],
    ] as const
  ).map(
    ([a, b]): Call => ({
      module: "overlap",
      fn: "same",
      args: [a, b].map((x): Arg => ({ variant: x.u, module: "overlap", of: { quote: x.q, tag: x.c, module: "overlap" } })),
    }),
  ),
  { module: "renames", fn: "shiftBy", args: [2, 3] },
  { module: "renames", fn: "shiftBy", args: [0, 0] },
  { module: "renames", fn: "as", args: [1] },
  { module: "renames", fn: "viaAs", args: [3] },
];

function failures(out: string): string {
  const lines = out.split("\n");
  const kept: string[] = [];
  lines.forEach((l, i) => {
    if (l.startsWith("error ")) kept.push(l, lines[i + 1] ?? "");
    else if (/^(PASS|FAIL) /.test(l) || l.startsWith("未生成")) kept.push(l);
  });
  return kept.length > 0 ? kept.join("\n") : out;
}

async function checkForms(): Promise<number> {
  const dir = mkdtempSync("/tmp/ssot-purefn-forms-");
  cpSync(BASE, dir, { recursive: true });
  mkdirSync(join(dir, "theory"), { recursive: true });
  for (const m of FORM_MODULES) writeFileSync(join(dir, "theory", `${m.name}.vdmsl`), m.text);
  const gen = await run(["bun", SSOT, "gen", dir]);
  assert.equal(gen.code, 0, failures(gen.out));
  const contract = readFileSync(join(dir, ".gen", "contract.qnt"), "utf8");
  for (const m of FORM_MODULES) {
    for (const name of m.generated) assert.match(contract, new RegExp(`^  pure def ${name}\\(`, "m"), `.gen/contract.qnt 缺少 ${m.name} 的 pure def ${name}`);
    for (const [name, reason] of m.refused) {
      assert.doesNotMatch(contract, new RegExp(`pure def ${name}\\(`), `${m.name} 的 ${name} 不应生成 pure def`);
      assert.ok(gen.out.includes(`显式函数 ${name} 没有生成 Quint 定义：${reason}`), `gen 输出缺少 ${name} 的 gen.function：${reason}\n${gen.out}`);
    }
    for (const text of m.contains) assert.ok(contract.includes(`  ${text}`), `${m.name} 的 .gen/contract.qnt 缺少 ${text}`);
    for (const name of m.skipped) {
      assert.doesNotMatch(contract, new RegExp(`pure def ${name}\\(`), `${m.name} 的 ${name} 不应生成 pure def`);
      assert.ok(!gen.out.includes(`显式函数 ${name} `), `${m.name} 的 ${name} 不应有 gen.function：\n${gen.out}`);
    }
  }
  const check = await run(["bun", SSOT, "check", dir]);
  assert.equal(check.code, 0, `ssot check 退出 ${check.code}：\n${failures(check.out)}`);
  assert.match(check.out, /PASS 全量/, failures(check.out));

  const vdmCall = (c: Call): string => `${c.fn}(${c.args.map((a) => vdmArg(a, c.module)).join(", ")})`;
  const quintCall = (c: Call): string => `${alias(c.module)}::${c.fn}(${c.args.map(quintArg).join(", ")})`;
  const imports = FORM_MODULES.map((m) => `  import ${m.name} as ${alias(m.name)} from "./.gen/contract"`).join("\n");
  const tuples = FORM_MODULES.map((m) => `  pure val results_${m.name} = (${FORM_CALLS.filter((c) => c.module === m.name).map(quintCall).join(",\n    ")})`).join("\n");
  const everything = `  pure val results = (${FORM_MODULES.map((m) => `results_${m.name}`).join(", ")})`;
  writeFileSync(join(dir, "diff.qnt"), `module diff {\n  import Vdm as Vdm from "./.gen/contract"\n${imports}\n${tuples}\n${everything}\n}\n`);
  const [evaluated, repl] = await Promise.all([
    Promise.all(FORM_MODULES.map(async (m) => {
      const calls = FORM_CALLS.filter((c) => c.module === m.name);
      const out = await run(["bun", SSOT, "eval", dir, m.name, `mk_(${calls.map(vdmCall).join(", ")})`]);
      assert.equal(out.code, 0, out.out);
      const payload: { readonly value: VdmJson } = JSON.parse(out.out);
      return (payload.value.items ?? []).map(canonVdm);
    })),
    run([...quintCommand(), "-q", "-r", `${join(dir, "diff.qnt")}::diff`], "results\n"),
  ]);
  assert.equal(repl.code, 0, `${repl.out}${repl.err}`);
  const perModule = splitTuple(new QuintValue(repl.out.trim()).parse());
  assert.equal(perModule.length, FORM_MODULES.length, `Quint 结果组数 ${perModule.length}：${repl.out}`);
  let checks = 0;
  FORM_MODULES.forEach((m, mi) => {
    const calls = FORM_CALLS.filter((c) => c.module === m.name);
    const items = splitTuple(perModule[mi]!);
    assert.equal(items.length, calls.length, `${m.name}：Quint 结果个数 ${items.length} 与调用个数 ${calls.length} 不同`);
    calls.forEach((c, i) => {
      assert.equal(items[i], evaluated[mi]![i], `${m.name}\`${vdmCall(c)}：VDMJ 得 ${evaluated[mi]![i]}，Quint 得 ${items[i]}`);
      checks++;
    });
  });
  rmSync(dir, { recursive: true, force: true });
  return checks;
}

export const verifyPureFunctionForms = (): Promise<Verdict> => counted(checkForms);

const RESIDUAL = `module residual
exports all
definitions
functions
  keepSome : set of [nat] -> set of nat
  keepSome(s) == {x | x in set s & x <> nil};

  countKept : set of [nat] -> nat
  countKept(s) == card keepSome(s);

  twiceCount : set of [nat] -> nat
  twiceCount(s) == 2 * countKept(s);

  bump : nat -> nat
  bump(n) == n + 1;

  bumpTwice : nat -> nat
  bumpTwice(n) == bump(bump(n))
end residual
`;

async function checkFallback(): Promise<void> {
  const dir = mkdtempSync("/tmp/ssot-purefn-fallback-");
  cpSync(BASE, dir, { recursive: true });
  mkdirSync(join(dir, "theory"), { recursive: true });
  writeFileSync(join(dir, "theory", "residual.vdmsl"), RESIDUAL);
  const gen = await run(["bun", SSOT, "gen", dir]);
  assert.equal(gen.code, 0, failures(gen.out));
  const file = join(dir, ".gen", "contract.qnt");
  const contract = readFileSync(file, "utf8");
  for (const kept of ["bump", "bumpTwice"]) assert.match(contract, new RegExp(`^  pure def ${kept}\\(`, "m"), `.gen/contract.qnt 缺少 pure def ${kept}`);
  for (const dropped of ["keepSome", "countKept", "twiceCount"]) assert.doesNotMatch(contract, new RegExp(`pure def ${dropped}\\(`), `${dropped} 通不过 Quint 类型检查，不应写进 .gen`);
  assert.match(gen.out, /显式函数 keepSome 没有生成 Quint 定义：生成的 Quint 没有通过类型检查：\[QNT000\] Couldn't unify/, gen.out);
  assert.match(gen.out, /显式函数 countKept 没有生成 Quint 定义：依赖的 \S*keepSome 无法生成：生成的 Quint 没有通过类型检查：\[QNT000\]/, gen.out);
  assert.match(gen.out, /显式函数 twiceCount 没有生成 Quint 定义：依赖的 \S*countKept 无法生成：依赖的 \S*keepSome 无法生成/, gen.out);
  assert.equal([...gen.out.matchAll(/^info \[vdm\/gen\.function\] theory residual/gm)].length, 3, gen.out);
  assert.doesNotMatch(gen.out, /gen\.names/, gen.out);
  const typecheckErrors = await quintTypecheckText(file, readFileSync(file, "utf8"));
  assert.equal(typecheckErrors.length, 0, `.gen/contract.qnt 不通过 quint typecheck：${typecheckErrors.map((e) => e.explanation).join("\n")}`);
  const check = await run(["bun", SSOT, "check", dir]);
  assert.equal(check.code, 0, `ssot check 退出 ${check.code}：\n${failures(check.out)}`);
  assert.match(check.out, /PASS 全量/, failures(check.out));
  const again = await run(["bun", SSOT, "gen", dir]);
  assert.equal(again.code, 0, failures(again.out));
  assert.equal(readFileSync(file, "utf8"), contract, "重新 gen 得到的 .gen/contract.qnt 与第一次不同");
  rmSync(dir, { recursive: true, force: true });
}

export const verifyPureFunctionFallback = (): Promise<Verdict> =>
  counted(async () => {
    await checkFallback();
    return 1;
  });

async function checkGenNames(): Promise<void> {
  const dir = mkdtempSync("/tmp/ssot-gen-names-");
  cpSync(BASE, dir, { recursive: true });
  const api = join(dir, "contract", "shop.api.vdmsl");
  const text = readFileSync(api, "utf8");
  const edited = text.replace("  types struct Reply", "  types struct Reply; struct Reply_Accepted").replace("  Reply = <Accepted> | <Rejected>;", "  Reply = <Accepted> | <Rejected>;\n  Reply_Accepted :: n : nat;");
  assert.notEqual(edited, text, "夹具改动没有生效");
  writeFileSync(api, edited);
  const flow = readFileSync(join(dir, "behavior", "flow.qnt"), "utf8");
  for (const name of ["flow2", "flow3"]) writeFileSync(join(dir, "behavior", `${name}.qnt`), flow.replace("module flow {", `module ${name} {`));
  const gen = await run(["bun", SSOT, "gen", dir]);
  assert.equal(gen.code, 0, failures(gen.out));
  const check = await run(["bun", SSOT, "check", dir]);
  assert.notEqual(check.code, 0, check.out);
  const names = check.out.split("\n").filter((l) => l.startsWith("error [vdm/gen.names]"));
  assert.equal(names.length, 2, `冲突的两处定义各报一次 gen.names，三个行为文件下不应重复，实际 ${names.length}：\n${failures(check.out)}`);
  assert.equal(new Set(names).size, 2, `两条 gen.names 的位置应不同：\n${names.join("\n")}`);
  assert.match(check.out, /名字冲突或名字无法解析[^\n]*\n?[^\n]*\[QNT101\] Conflicting definitions found for name 'Reply_Accepted'/, failures(check.out));
  assert.doesNotMatch(check.out, /compile\.quint/, `同一个生成物错误不应再以 compile.quint 重复出现：\n${failures(check.out)}`);
  rmSync(dir, { recursive: true, force: true });
}

export const verifyGenNames = (): Promise<Verdict> =>
  counted(async () => {
    await checkGenNames();
    return 1;
  });

const QUINT_DIST = join(DATA, "node_modules", "@informalsystems", "quint", "dist", "src");

async function quintAccepts(file: string, source: string): Promise<boolean> {
  return (await quintTypecheckText(file, source)).length === 0;
}

async function inBatches<T, R>(items: readonly T[], size: number, f: (item: T) => Promise<R>): Promise<readonly R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(f))));
  return out;
}

export const verifyQuintValueNames = (): Promise<Verdict> =>
  guarded(async (ok) => {
    const dir = mkdtempSync("/tmp/ssot-purefn-names-");
    try {
      const table = readFileSync(join(QUINT_DIST, "names", "base.js"), "utf8");
      const start = table.indexOf("exports.builtinNames = [");
      ok(start >= 0, "读不到 Quint 的内建名表");
      const builtins = [...table.slice(start, table.indexOf("];", start)).matchAll(/'([^']+)'/g)].map((m) => m[1]!).filter((n) => /^[A-Za-z][A-Za-z0-9_]*$/.test(n));
      ok(builtins.length > 0, "Quint 的内建名表为空");
      for (const n of builtins) ok(isQuintValueNameTaken(n), `Quint 内建名 ${n} 不在共用的名字表里`);
      const operators = builtins.filter((n) => !QUINT_RESERVED_WORDS.has(n) && !QUINT_BUILTIN_TYPE_NAMES.has(n)).toSorted();
      ok([...QUINT_BUILTIN_OPERATOR_NAMES].toSorted().join(" ") === operators.join(" "), `QUINT_BUILTIN_OPERATOR_NAMES 与 Quint 内建名里的运算符不一致：${operators.join(" ")}`);
      const names = [...new Set([...QUINT_RESERVED_WORDS, ...QUINT_BUILTIN_TYPE_NAMES, ...QUINT_BUILTIN_OPERATOR_NAMES])].filter((n) => /^[A-Za-z]/.test(n));
      const probes = [...names, "as", "from", "foo", "size_1"];
      const params = await inBatches([...probes.entries()], 8, async ([i, n]) => [n, await quintAccepts(join(dir, `param_${i}.qnt`), `module m {\n  pure def f(${n}: int): int = ${n}\n}\n`)] as const);
      for (const [n, accepted] of params) ok(accepted === !isQuintValueNameTaken(n), `形参名 ${n}：Quint ${accepted ? "接受" : "拒绝"}，共用名字表${isQuintValueNameTaken(n) ? "含" : "不含"}它`);
      const reserved = [...QUINT_RESERVED_WORDS].filter((n) => /^[A-Za-z]/.test(n));
      const defs = await inBatches([...reserved.entries()], 8, async ([i, n]) => [n, await quintAccepts(join(dir, `def_${i}.qnt`), `module m {\n  pure def ${n}(a: int): int = a\n}\n`), await quintAccepts(join(dir, `val_${i}.qnt`), `module m {\n  pure val ${n}: int = 1\n}\n`)] as const);
      for (const [n, asDef, asVal] of defs) ok(!asDef && !asVal, `保留字 ${n} 不能做函数名或值名：Quint 对函数名${asDef ? "接受" : "拒绝"}，对值名${asVal ? "接受" : "拒绝"}`);
      const builtinNames = [...QUINT_BUILTIN_TYPE_NAMES, ...QUINT_BUILTIN_OPERATOR_NAMES];
      const clashes = async (kind: "def" | "val"): Promise<readonly string[]> => {
        const file = join(dir, `${kind}_all.qnt`);
        const source = `module m {\n${builtinNames.map((n) => (kind === "def" ? `  pure def ${n}(a: int): int = a` : `  pure val ${n}: int = 1`)).join("\n")}\n}\n`;
        const errors = await quintTypecheckText(file, source);
        const text = errors.map((e) => e.explanation).join("\n");
        return [...text.matchAll(/Built-in name '([^']+)' is redefined/g)].map((m) => m[1]!);
      };
      for (const kind of ["def", "val"] as const) {
        const rejected = new Set(await clashes(kind));
        for (const n of builtinNames) ok(rejected.has(n), `内建名 ${n} 作${kind === "def" ? "函数名" : "值名"}时 Quint 没有拒绝`);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

const STATE_ORDER_LEDGER = `module shop_ledger
exports
  types struct Ledger; struct Alias
  operations peek : Alias ==> ()
definitions
types
  Alias = Ledger;
state Ledger of
  amount : nat
init s == s = mk_Ledger(0)
end
operations
  peek(x : Alias)
  post true;
end shop_ledger
`;

const stateOrderApi = (element: string): string => `module shop_${element}
imports
  from shop_ledger types Ledger renamed Ledger
exports
  types struct ApiState
  operations inspect : Ledger ==> ()
definitions
state ApiState of
  count : nat
init s == s = mk_ApiState(0)
end
operations
  inspect(x : Ledger)
  post true;
end shop_${element}
`;

function stateOrderModules(qnt: string): ReadonlyMap<string, string> {
  return new Map([...qnt.matchAll(/^module (\w+) \{\n([\s\S]*?)^\}/gm)].map((m) => [m[1]!, m[2]!] as const));
}

async function checkStateOrderDesign(element: "api" | "zapi"): Promise<{ readonly api: string; readonly ledger: string }> {
  const label = `shop.${element}`;
  const dir = mkdtempSync(`/tmp/ssot-state-order-${element}-`);
  try {
    mkdirSync(join(dir, "structure"));
    mkdirSync(join(dir, "contract"));
    writeFileSync(join(dir, "structure", "model.c4"), readFileSync(join(BASE, "structure", "model.c4"), "utf8").replace(/\bapi\b/g, element));
    writeFileSync(join(dir, "contract", "shop.ledger.vdmsl"), STATE_ORDER_LEDGER);
    writeFileSync(join(dir, "contract", `shop.${element}.vdmsl`), stateOrderApi(element));
    const gen = await run(["bun", SSOT, "gen", dir]);
    assert.equal(gen.code, 0, `${label}：ssot gen 退出 ${gen.code}：\n${failures(gen.out)}`);
    const file = join(dir, ".gen", "contract.qnt");
    const typecheck = await run([...quintCommand(), "typecheck", file]);
    assert.equal(typecheck.code, 0, `${label}：.gen/contract.qnt 不通过 quint typecheck：${typecheck.out}${typecheck.err}`);
    const check = await run(["bun", SSOT, "check", dir]);
    assert.equal(check.code, 0, `${label}：ssot check 退出 ${check.code}：\n${failures(check.out)}`);
    assert.match(check.out, /PASS 全量/, `${label}：${failures(check.out)}`);
    const modules = stateOrderModules(readFileSync(file, "utf8"));
    const api = modules.get(`shop_${element}`);
    const ledger = modules.get("shop_ledger");
    assert.ok(api !== undefined && ledger !== undefined, `${label}：.gen/contract.qnt 缺少契约模块 shop_${element} 或 shop_ledger：${[...modules.keys()].join(" ")}`);
    assert.match(ledger, /^\s*type Ledger\s*=\s*\{\s*amount:\s*int\s*\}/m, `${label}：shop_ledger 没有状态类型 Ledger：\n${ledger}`);
    assert.match(api, /\|\s*inspect\(\{\s*x:\s*(?:\w+::)*Ledger\s*\}\)/, `${label}：inspect 的 Call 没有引用 shop_ledger 的状态类型 Ledger：\n${api}`);
    assert.match(ledger, /\|\s*peek\(\{\s*x:\s*(?:\w+::)*(?:Alias|Ledger)\s*\}\)/, `${label}：peek 的 Call 没有引用状态类型 Ledger 或它的同模块别名 Alias：\n${ledger}`);
    return { api: api.replaceAll(`shop_${element}`, "shop_api"), ledger };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const verifyStateOrder = (): Promise<Verdict> =>
  counted(async () => {
    const first = await checkStateOrderDesign("api");
    const last = await checkStateOrderDesign("zapi");
    assert.equal(first.ledger, last.ledger, "shop_ledger 的生成文本随 API 元素排在它之前或之后而不同");
    assert.equal(first.api, last.api, "API 模块的生成文本随它排在 shop_ledger 之前或之后而不同");
    return 2;
  });

async function checkCrossModuleAlias(): Promise<number> {
  const dir = mkdtempSync("/tmp/ssot-purefn-alias-");
  try {
    cpSync(BASE, dir, { recursive: true });
    for (const e of aliasDesign) {
      const path = join(dir, e.file);
      const text = e.find === null ? "" : readFileSync(path, "utf8");
      assert.ok(e.find === null || text.includes(e.find), `改动无法施加：${e.file} 中找不到 ${JSON.stringify(e.find)}`);
      writeFileSync(path, e.find === null ? e.replace : text.replace(e.find, e.replace));
    }
    const gen = await run(["bun", SSOT, "gen", dir]);
    assert.equal(gen.code, 0, `ssot gen 退出 ${gen.code}：\n${failures(gen.out)}`);
    const typecheck = await run([...quintCommand(), "typecheck", join(dir, ".gen", "contract.qnt")]);
    assert.equal(typecheck.code, 0, `.gen/contract.qnt 不通过 quint typecheck：${typecheck.out}${typecheck.err}`);
    const check = await run(["bun", SSOT, "check", dir]);
    assert.doesNotMatch(check.out, /compile\.quint/, `ssot check 报了 compile.quint：\n${failures(check.out)}`);
    assert.equal(check.code, 0, `ssot check 退出 ${check.code}：\n${failures(check.out)}`);
    assert.match(check.out, /PASS 全量/, failures(check.out));
    return 4;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const verifyCrossModuleAlias = (): Promise<Verdict> => counted(checkCrossModuleAlias);

export const verifications: readonly VerifyCase[] = [
  { id: "purefn-quint-names", passed: (checks) => `${checks} 项函数名、值名、形参名的保留字与内建名表与安装的 Quint 逐项一致断言通过`, run: verifyQuintValueNames },
  { id: "purefn-cross-module-alias", passed: (checks) => `${checks} 项：shop_api 经别名引用 shop_ledger 的 struct、不带 struct 导出的 token 与并类型，gen 退出 0，生成的 .gen/contract.qnt 通过 quint typecheck，ssot check 通过且输出没有 compile.quint`, run: verifyCrossModuleAlias },
  { id: "purefn-state-order", passed: (checks) => `${checks} 份仅契约文件次序相反的设计（shop.api 排在 shop.ledger 之前，shop.zapi 之后）里跨模块与同模块的状态类型引用，gen、quint typecheck 与 ssot check 全部通过，两份设计的生成模块文本一致`, run: verifyStateOrder },
];
