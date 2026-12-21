import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

const OLD: Readonly<Record<string, string>> = {
  "theory/alg.vdmsl": `module alg
exports all
definitions
types
  Tok = token;
  Small = nat inv s == s < 5;
  Wide = nat inv w == w < 3;
  Same = nat inv x == x < 4;
  Cross = nat inv c == c < 3;
  Shape = set of nat;
  Gone = nat;
  Pair :: a : nat
          b : nat
  inv mk_Pair(a, b) == a <= b;
  Box :: v : nat;
  Item = Box | <None>;
values
  LIMIT : nat = 3;
  EQ_VAL : nat = 1 + 1;
functions
  dbl : nat -> nat
  dbl(n) == n + n;
  inc : nat -> nat
  inc(n) == n + 1;
  pick (s : set of nat) r : nat
  pre s <> {}
  post r in set s;
  some (n : nat) r : nat
  post r >= n;
  eqv (n : nat) r : nat
  post r = n + 1;
  odd (n : nat) r : nat
  post r > n;
  half (n : nat) r : nat
  pre n mod 2 = 0
  post r + r = n;
  bigger (n : nat) r : nat
  post r > n;
  succ : nat -> nat
  succ(n) == n + 1;
  pred : nat -> nat
  pred(n) == n;
  sig : nat -> nat
  sig(n) == n;
  unbox : Box -> nat
  unbox(b) == b.v;
  total : set of Item * [Box] * map nat to Box -> nat
  total(items, extra, m) == card items + (if extra = nil then 0 else extra.v) + card dom m;
  pairs : seq of Box * (Box * nat) -> nat
  pairs(s, t) == len s + t.#2;
end alg
`,
  "theory/geo.vdmsl": `module geo
imports from alg types Small
exports all
definitions
types
  Dist = alg\`Small;
end geo
`,
  "theory/legacy.vdmsl": `module legacy
exports all
definitions
types
  Old = token;
end legacy
`,
  "contract/shop.counter.vdmsl": `module shop_counter
imports from geo types Dist
exports all
definitions
state Counter of
  n : nat
init s == s = mk_Counter(0)
end
operations
  bump (k : nat) r : nat
  ext wr n
  pre k < 3
  post n = n~ + k and r = n;
  reset ()
  ext wr n
  post n = 0;
  peek (d : geo\`Dist) r : nat
  ext rd n
  post r = n;
end shop_counter
`,
  "contract/shop.store.vdmsl": `module shop_store
exports all
definitions
state Store of
  items : set of nat
init s == s = mk_Store({})
end
operations
  add (x : nat)
  ext wr items
  post items = items~ union {x};
end shop_store
`,
  "behavior/flow.qnt": `module flow {
  import shop_counter as C from "../.gen/contract"
}
`,
  "behavior/audit.qnt": `module audit {
  import shop_store as S from "../.gen/contract"
}
`,
};

const NEW: Readonly<Record<string, string | null>> = {
  "theory/alg.vdmsl": `module alg
exports all
definitions
types
  Tok :: id : nat;
  Small = nat inv s == s < 3;
  Wide = nat inv w == w < 5;
  Same = nat inv x == not (x >= 4);
  Cross = nat inv c == c > 0 and c < 5;
  Shape = seq of nat;
  Pair :: a : nat
          b : nat
  inv mk_Pair(a, b) == a < b;
  Box :: v : nat;
  Item = Box | <None>;
values
  LIMIT : nat = 4;
  EQ_VAL : nat = 2;
functions
  dbl : nat -> nat
  dbl(n) == 2 * n;
  inc : nat -> nat
  inc(n) == n + 2;
  pick (s : set of nat) r : nat
  pre s <> {}
  post r in set s and forall x in set s & r <= x;
  some (n : nat) r : nat
  post r >= n or r = 0;
  eqv (n : nat) r : nat
  post r - 1 = n;
  odd (n : nat) r : nat
  post r < n;
  half : nat -> nat
  half(n) == n div 2
  pre n mod 2 = 0;
  bigger : nat -> nat
  bigger(n) == n;
  succ (n : nat) r : nat
  post r > n;
  pred (n : nat) r : nat
  post r > n;
  sig : nat * nat -> nat
  sig(n, m) == n + m;
  unbox : Box -> nat
  unbox(b) == let mk_Box(x) = b in x;
  total : set of Item * [Box] * map nat to Box -> nat
  total(items, extra, m) == (if extra = nil then 0 else extra.v) + card items + card dom m;
  pairs : seq of Box * (Box * nat) -> nat
  pairs(s, t) == t.#2 + len s;
  fresh : nat -> nat
  fresh(n) == n;
end alg
`,
  "theory/legacy.vdmsl": null,
  "theory/extra.vdmsl": `module extra
exports all
definitions
types
  New = token;
end extra
`,
  "contract/shop.counter.vdmsl": OLD["contract/shop.counter.vdmsl"]!.replace("pre k < 3", "pre k < 5").replace("post n = 0;", "post n <= 1;"),
  "contract/shop.store.vdmsl": `module shop_store
exports all
definitions
state Store of
  items : seq of nat
init s == s = mk_Store([])
end
operations
  add (x : nat)
  ext wr items
  post items = items~ ^ [x];
end shop_store
`,
};

interface Run {
  readonly code: number;
  readonly out: string;
}

async function ssot(args: readonly string[]): Promise<Run> {
  const r = await runSsot(args);
  return { code: r.code, out: r.out };
}

function git(dir: string, args: readonly string[]): void {
  const r = Bun.spawnSync(["git", "-C", dir, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgSign=false", "-c", "gc.auto=0", "-c", "gc.autoDetach=false", "-c", "maintenance.auto=false", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], { env: GIT_ENV });
  assert.equal(r.exitCode, 0, `git ${args.join(" ")}: ${r.stderr.toString()}`);
}

function put(root: string, files: Readonly<Record<string, string | null>>): void {
  for (const [file, text] of Object.entries(files)) {
    const path = join(root, file);
    if (text === null) rmSync(path);
    else {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, text);
    }
  }
}

interface JsonEntry {
  readonly kind: string;
  readonly subject: { readonly kind: string; readonly module: string; readonly name?: string };
  readonly reason: string;
  readonly laws: readonly { readonly claim: string; readonly outcome: { readonly kind: string; readonly bindings?: Readonly<Record<string, string>> } }[];
  readonly affected: { readonly vdm: readonly string[]; readonly behavior: readonly string[] } | null;
}

export async function verifyChangesCommand(): Promise<number> {
  const repo = scratchDir("ssot-changes-fixture-");
  try {
    const design = join(repo, "design");
    git(repo, ["init", "-q"]);
    put(design, OLD);
    git(repo, ["add", "-A"]);
    git(repo, ["commit", "-qm", "baseline"]);
    put(design, NEW);
    let checks = 0;

    const json = await ssot(["changes", design, "--base", "HEAD", "--json"]);
    assert.equal(json.code, 0, json.out);
    const entries = JSON.parse(json.out) as readonly JsonEntry[];
    const of = (module: string, name: string | null): JsonEntry => {
      const e = entries.find((x) => x.subject.module === module && (name === null ? x.subject.kind === "module" : x.subject.name === name));
      assert.ok(e, `没有 ${module}\`${name} 的条目：${json.out}`);
      return e;
    };
    const expected: readonly (readonly [string, string | null, string])[] = [
      ["alg", "Tok", "refinement"],
      ["alg", "Small", "refinement"],
      ["alg", "Wide", "weakening"],
      ["alg", "Same", "sampled-equivalent"],
      ["alg", "Cross", "incomparable"],
      ["alg", "Shape", "breaking"],
      ["alg", "Gone", "removed"],
      ["alg", "Pair", "refinement"],
      ["alg", "LIMIT", "incomparable"],
      ["alg", "EQ_VAL", "equivalent"],
      ["alg", "dbl", "sampled-equivalent"],
      ["alg", "inc", "incomparable"],
      ["alg", "pick", "refinement"],
      ["alg", "some", "weakening"],
      ["alg", "eqv", "sampled-equivalent"],
      ["alg", "odd", "incomparable"],
      ["alg", "half", "sampled-equivalent"],
      ["alg", "bigger", "incomparable"],
      ["alg", "succ", "weakening"],
      ["alg", "pred", "incomparable"],
      ["alg", "sig", "breaking"],
      ["alg", "unbox", "sampled-equivalent"],
      ["alg", "total", "sampled-equivalent"],
      ["alg", "pairs", "sampled-equivalent"],
      ["alg", "fresh", "added"],
      ["legacy", null, "removed"],
      ["extra", null, "added"],
      ["shop_counter", "bump", "refinement"],
      ["shop_counter", "reset", "weakening"],
      ["shop_store", "Store", "breaking"],
      ["shop_store", "add", "breaking"],
    ];
    for (const [module, name, kind] of expected) {
      assert.equal(of(module, name).kind, kind, `${module}\`${name}: ${JSON.stringify(of(module, name))}`);
      checks++;
    }
    for (const unchanged of ["Box", "Item", "peek", "Dist", "Counter"]) {
      assert.ok(!entries.some((e) => e.subject.name === unchanged), `unchanged ${unchanged} should not appear`);
      checks++;
    }
    assert.equal(entries.length, expected.length, json.out);
    checks++;

    const inc = of("alg", "inc");
    assert.ok(inc.laws.some((l) => l.outcome.kind === "refuted" && Object.keys(l.outcome.bindings ?? {}).length > 0), JSON.stringify(inc));
    assert.match(inc.reason, /counterexample.*n = \d+/i);
    assert.match(of("alg", "pick").reason, /sampled/i);
    assert.match(of("alg", "half").reason, /implicit function\s*(?:->|→)\s*explicit function/i);
    assert.match(of("alg", "succ").reason, /explicit function\s*(?:->|→)\s*implicit function/i);
    assert.match(of("alg", "sig").reason, /signature/i);
    assert.match(of("shop_store", "add").reason, /state/i);
    checks += 7;

    assert.deepEqual(of("alg", "Cross").affected, { vdm: ["geo", "shop_counter"], behavior: ["flow"] });
    assert.deepEqual(of("alg", "Gone").affected, { vdm: ["geo", "shop_counter"], behavior: ["flow"] });
    assert.deepEqual(of("shop_counter", "reset").affected, { vdm: [], behavior: ["flow"] });
    assert.deepEqual(of("shop_store", "add").affected, { vdm: [], behavior: ["audit"] });
    assert.equal(of("alg", "Small").affected, null);
    assert.equal(of("alg", "dbl").affected, null);
    assert.equal(of("alg", "EQ_VAL").affected, null);
    checks += 7;

    const text = await ssot(["changes", design, "--base", "HEAD"]);
    assert.equal(text.code, 0, text.out);
    const lines = text.out.trim().split("\n");
    assert.equal(lines.length, expected.length, text.out);
    assert.ok(lines.some((l) => l.startsWith("removed module legacy") && /affected:\s*none/i.test(l)), text.out);
    assert.ok(lines.some((l) => l.startsWith("incomparable type alg`Cross") && l.includes("geo") && l.includes("shop_counter") && l.includes("flow")), text.out);
    assert.ok(lines.some((l) => l.startsWith("refinement operation shop_counter`bump") && l.includes("pre_new => pre_old") && /k = \d+/.test(l)), text.out);
    checks += 4;

    put(design, { "theory/geo.vdmsl": "module geo\nexports all\ndefinitions\ntypes\n  Dist = alg`Missing;\nend geo\n" });
    const broken = await ssot(["changes", design, "--base", "HEAD"]);
    assert.equal(broken.code, 1, broken.out);
    assert.match(broken.out, /error \[vdm\/compile\.vdm\]/);
    assert.match(broken.out, /cannot compare|compile/i);
    checks += 3;

    for (const args of [
      ["changes", design],
      ["changes", design, "--base", "HEAD", "--precisification", "strict"],
      ["changes", design, "--base", "HEAD", "--reading", "strict"],
      ["changes", design, "--base", "HEAD", "--bogus"],
      ["changes", design, "--base", "no-such-rev"],
    ]) {
      const usage = await ssot(args);
      assert.equal(usage.code, 2, `${args.join(" ")}: ${usage.out}`);
      assert.match(usage.out, /^(?:usage error|error):/im);
      checks++;
    }
    return checks;
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

const calc = (f: string, g: string): string => `module calc
exports all
definitions
functions
  f (n : nat) res : nat
  post ${f};
  g : nat -> nat
  g(n) == ${g};
end calc
`;

interface PrecisificationEntry {
  readonly kind: string;
  readonly subject: { readonly kind: string; readonly precisification?: string; readonly module?: string; readonly name?: string };
  readonly precisification?: string;
}

export async function verifyChangesReadings(): Promise<number> {
  const repo = scratchDir("ssot-changes-readings-");
  try {
    const design = join(repo, "design");
    git(repo, ["init", "-q"]);
    put(design, {
      "theory/calc.vdmsl": calc("res >= n", "n"),
      "theory/calc@old.vdmsl": calc("res >= n", "n + 1"),
      "theory/calc@keep.vdmsl": calc("res >= n", "n"),
    });
    git(repo, ["add", "-A"]);
    git(repo, ["commit", "-qm", "baseline"]);
    put(design, {
      "theory/calc@old.vdmsl": null,
      "theory/calc@keep.vdmsl": calc("res = n", "n"),
      "theory/calc@fresh.vdmsl": calc("res >= n + 1", "n"),
    });
    let checks = 0;

    const json = await ssot(["changes", design, "--base", "HEAD", "--json"]);
    assert.equal(json.code, 0, json.out);
    const entries = JSON.parse(json.out) as readonly PrecisificationEntry[];
    const brief = entries.map((e) => `${e.precisification ?? "-"} ${e.kind} ${e.subject.kind === "precisification" ? `precisification ${e.subject.precisification}` : `${e.subject.module}\`${e.subject.name}`}`);
    assert.deepEqual(
      brief,
      [
        "- precisification-added precisification fresh",
        "- precisification-resolved precisification old",
        "fresh refinement calc`f",
        "keep refinement calc`f",
        "old incomparable calc`g",
      ],
      json.out,
    );
    checks += 5;

    const text = await ssot(["changes", design, "--base", "HEAD"]);
    assert.equal(text.code, 0, text.out);
    const lines = text.out.trim().split("\n");
    assert.ok(lines.some((l) => l.startsWith("precisification-resolved precisification old")), text.out);
    assert.ok(lines.some((l) => l.startsWith("precisification-added precisification fresh")), text.out);
    assert.ok(lines.some((l) => l.includes("keep") && l.includes("refinement") && l.includes("calc`f")), text.out);
    assert.ok(lines.some((l) => l.includes("old") && l.includes("incomparable") && l.includes("calc`g")), text.out);
    checks += 4;

    const keep = await ssot(["changes", design, "--base", "HEAD", "--precisification", "keep", "--json"]);
    assert.equal(keep.code, 0, keep.out);
    const kept = JSON.parse(keep.out) as readonly PrecisificationEntry[];
    assert.deepEqual(kept.map((e) => `${e.precisification} ${e.kind} ${e.subject.name}`), ["keep refinement f"], keep.out);
    checks++;

    const keepShort = await ssot(["changes", design, "--base", "HEAD", "--prec", "keep", "--json"]);
    assert.equal(keepShort.code, 0, keepShort.out);
    const keptShort = JSON.parse(keepShort.out) as readonly PrecisificationEntry[];
    assert.deepEqual(keptShort.map((e) => `${e.precisification} ${e.kind} ${e.subject.name}`), ["keep refinement f"], keepShort.out);
    checks++;

    const old = await ssot(["changes", design, "--base", "HEAD", "--precisification", "old"]);
    assert.equal(old.code, 0, old.out);
    const oldLines = old.out.trim().split("\n");
    assert.equal(oldLines.length, 2, old.out);
    assert.ok(oldLines[0]!.startsWith("precisification-resolved precisification old"), old.out);
    assert.ok(oldLines[1]!.includes("old") && oldLines[1]!.includes("incomparable") && oldLines[1]!.includes("calc`g"), old.out);
    checks += 3;

    const unknown = await ssot(["changes", design, "--base", "HEAD", "--precisification", "nope"]);
    assert.equal(unknown.code, 2, unknown.out);
    assert.match(unknown.out, /fresh.*keep.*old/);
    checks += 2;
    return checks;
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}
