import assert from "node:assert/strict";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";
import { counted, type Verdict } from "../verdict";

const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

export type Files = Readonly<Record<string, string>>;

export interface Entry {
  readonly kind: string;
  readonly subject: { readonly kind: string; readonly module: string; readonly name?: string };
  readonly reason: string;
  readonly laws: readonly { readonly claim: string; readonly outcome: { readonly kind: string; readonly bindings?: Readonly<Record<string, string>>; readonly reason?: string } }[];
}

export interface Run {
  readonly code: number;
  readonly out: string;
}

export async function ssot(args: readonly string[]): Promise<Run> {
  const r = await runSsot(args);
  return { code: r.code, out: r.out };
}

export function git(dir: string, args: readonly string[]): void {
  const r = Bun.spawnSync(["git", "-C", dir, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgSign=false", "-c", "gc.auto=0", "-c", "gc.autoDetach=false", "-c", "maintenance.auto=false", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], { env: GIT_ENV });
  assert.equal(r.exitCode, 0, `git ${args.join(" ")}：${r.stderr.toString()}`);
}

async function gitAsync(dir: string, args: readonly string[]): Promise<void> {
  const proc = Bun.spawn(["git", "-C", dir, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgSign=false", "-c", "gc.auto=0", "-c", "gc.autoDetach=false", "-c", "maintenance.auto=false", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], { env: GIT_ENV, stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [stderr, exitCode] = await Promise.all([new Response(proc.stderr).text(), proc.exited]);
  assert.equal(exitCode, 0, `git ${args.join(" ")}：${stderr}`);
}

export function put(root: string, files: Files): void {
  for (const [file, text] of Object.entries(files)) {
    const path = join(root, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
  }
}

let emptyGitTemplate: string | null = null;

function ensureEmptyGitTemplate(): string {
  if (emptyGitTemplate !== null) return emptyGitTemplate;
  const dir = scratchDir("ssot-git-empty-");
  git(dir, ["init", "-q"]);
  emptyGitTemplate = join(dir, ".git");
  process.on("exit", () => {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
    }
  });
  return emptyGitTemplate;
}

export async function compare(before: Files, after: Files, extra: readonly string[] = []): Promise<{ readonly entries: readonly Entry[]; readonly text: string }> {
  const repo = scratchDir("ssot-changes-rule-");
  try {
    const design = join(repo, "design");
    cpSync(ensureEmptyGitTemplate(), join(repo, ".git"), { recursive: true });
    put(design, before);
    await gitAsync(repo, ["add", "-A"]);
    await gitAsync(repo, ["commit", "-qm", "baseline"]);
    for (const file of Object.keys(before)) if (!(file in after)) rmSync(join(design, file));
    put(design, after);
    const json = await ssot(["changes", design, "--base", "HEAD", "--json", ...extra]);
    assert.equal(json.code, 0, json.out);
    return { entries: JSON.parse(json.out) as readonly Entry[], text: json.out };
  } finally {
    await rm(repo, { recursive: true, force: true });
  }
}

export function expectKinds(entries: readonly Entry[], expected: Readonly<Record<string, string>>, raw: string): number {
  for (const [name, kind] of Object.entries(expected)) {
    const found = entries.find((e) => e.subject.name === name);
    assert.ok(found, `没有 ${name} 的条目：${raw}`);
    assert.equal(found.kind, kind, `${name}：${JSON.stringify(found)}`);
  }
  assert.deepEqual(entries.map((e) => e.subject.name).sort(), Object.keys(expected).sort(), raw);
  return Object.keys(expected).length + 1;
}

const UNIFIED_OLD = `module uni
exports all
definitions
functions
  widen_pre : nat -> nat
  widen_pre(n) == n
  pre n < 3;

  narrow_pre : nat -> nat
  narrow_pre(n) == n;

  imp_exact (n : nat) r : nat
  post r = n + 1;

  exp_exact : nat -> nat
  exp_exact(n) == n + 1;

  exp_to_loose : nat -> nat
  exp_to_loose(n) == n;

  loose_to_exp (n : nat) r : nat
  post r >= n;

  exp_diff : nat -> nat
  exp_diff(n) == n;

  both_shift : nat -> nat
  both_shift(n) == n
  pre n < 3;

  extend_total : nat -> nat
  extend_total(n) == n
  pre n < 3;
end uni
`;

const UNIFIED_NEW = `module uni
exports all
definitions
functions
  widen_pre : nat -> nat
  widen_pre(n) == n;

  narrow_pre : nat -> nat
  narrow_pre(n) == n
  pre n < 3;

  imp_exact : nat -> nat
  imp_exact(n) == n + 1;

  exp_exact (n : nat) r : nat
  post r = n + 1;

  exp_to_loose (n : nat) r : nat
  post r >= n;

  loose_to_exp : nat -> nat
  loose_to_exp(n) == n;

  exp_diff : nat -> nat
  exp_diff(n) == n + 1;

  both_shift : nat -> nat
  both_shift(n) == n + 1
  pre n < 5;

  extend_total : nat -> nat
  extend_total(n) == if n < 3 then n else 0;
end uni
`;

export async function verifyChangesUnifiedRule(): Promise<Verdict> {
  return counted(async () => { const { entries, text } = await compare({ "theory/uni.vdmsl": UNIFIED_OLD }, { "theory/uni.vdmsl": UNIFIED_NEW });
  return expectKinds(entries, {
    widen_pre: "精化",
    narrow_pre: "放宽",
    imp_exact: "等价",
    exp_exact: "等价",
    exp_to_loose: "放宽",
    loose_to_exp: "精化",
    exp_diff: "重划",
    both_shift: "重划",
    extend_total: "精化",
  }, text); });
}

const INV_OLD = `module invs
exports all
definitions
types
  Wide = nat inv w == w < 3;
  Pt :: x : nat y : nat
  inv mk_Pt(x, y) == x < 3;
functions
  imp2 (w : Wide) r : nat
  post r = w;

  ptf (p : Pt) r : nat
  post r = p.x;

  sf (s : set of Wide) r : nat
  post r = card s;

  strict_post (w : Wide) r : nat
  post r = w;
end invs
`;

const INV_NEW = `module invs
exports all
definitions
types
  Wide = nat inv w == w < 5;
  Pt :: x : nat y : nat
  inv mk_Pt(x, y) == x < 5;
functions
  imp2 (w : Wide) r : nat
  post r >= w;

  ptf (p : Pt) r : nat
  post r >= p.x;

  sf (s : set of Wide) r : nat
  post r >= card s;

  strict_post (w : Wide) r : nat
  post r > w;
end invs
`;

export async function verifyChangesInvariantPremises(): Promise<Verdict> {
  return counted(async () => { const { entries, text } = await compare({ "theory/invs.vdmsl": INV_OLD }, { "theory/invs.vdmsl": INV_NEW });
  return expectKinds(entries, { Wide: "放宽", Pt: "放宽", imp2: "放宽", ptf: "放宽", sf: "放宽", strict_post: "重划" }, text); });
}

const unsampledDesign = (one: string, two: string, impliesTail: string): Files => ({
  "theory/uns.vdmsl": `module uns
exports all
definitions
types
  R :: a : nat b : bool;
  Hard :: a : nat b : R c : seq of nat;
functions
  f : (nat * R * nat) -> nat
  f(x) == ${one};

  g : (nat * R) -> nat
  g(x) == ${one};

  h : Hard -> nat
  h(x) == ${one};

  k : (R * R * R) -> nat
  k(x) == ${one};

  plain : nat -> nat
  plain(n) == n + ${two};

  imp (n : nat) r : Hard
  post r.a ${impliesTail};
end uns
`,
});

export async function verifyChangesUnsampled(): Promise<Verdict> {
  return counted(async () => { const { entries, text } = await compare(unsampledDesign("1", "0", "= n"), unsampledDesign("2", "0", ">= n"));
  let checks = expectKinds(entries, { f: "重划", g: "重划", h: "重划", k: "重划", imp: "重划" }, text);
  for (const name of ["h", "imp"]) {
    const e = entries.find((x) => x.subject.name === name)!;
    assert.match(e.reason, /无法抽样（QuickCheck 没有为参数/, `${name}：${e.reason}`);
    assert.ok(e.laws.some((l) => l.outcome.kind === "unchecked"), `${name}：${JSON.stringify(e.laws)}`);
    assert.doesNotMatch(e.reason, /（抽样）$/, `${name}：${e.reason}`);
    checks += 3;
  }
  const g = entries.find((x) => x.subject.name === "g")!;
  assert.match(g.reason, /反例 x = /, g.reason);
  return checks + 1; });
}

const boundaryDesign = (p3: string, big: string, floor: string, cap: string, pre: string, wide: string): Files => ({
  "theory/bnd.vdmsl": `module bnd
exports all
definitions
types
  P3 :: id : nat qty : nat inv mk_P3(i, q) == q ${p3};
  Big :: id : nat qty : nat inv mk_Big(i, q) == q ${big};
  Floor :: id : nat qty : nat inv mk_Floor(i, q) == q ${floor};
  Cap = nat inv c == c ${cap};
  Rec :: id : nat qty : nat;
  W :: a : nat b : nat c : nat d : nat e : nat;
functions
  gate : Rec -> nat
  gate(p) == p.id
  pre p.qty ${pre};

  span : W * W -> nat
  span(p, q) == p.a
  pre p.a ${wide} and q.e < 3;
end bnd
`,
});

export async function verifyChangesBoundarySamples(): Promise<Verdict> {
  return counted(async () => { const { entries, text } = await compare(boundaryDesign("< 10", "< 100", "> 50", "< 100", "> 50", "< 100"), boundaryDesign("< 5", "< 110", ">= 52", "< 110", ">= 52", "< 110"));
  let checks = expectKinds(entries, { P3: "精化", Big: "放宽", Floor: "精化", Cap: "放宽", gate: "放宽", span: "精化" }, text);
  const reason = (name: string): string => entries.find((e) => e.subject.name === name)!.reason;
  for (const [name, counterexample] of [
    ["P3", /反例 值 = mk_P3\(0, 5\)/],
    ["Big", /反例 值 = mk_Big\(0, 100\)/],
    ["Floor", /反例 值 = mk_Floor\(0, 51\)/],
    ["Cap", /反例 值 = 100/],
    ["gate", /反例 .*mk_Rec\(0, 51\)/],
    ["span", /反例 .*mk_W\(100, 0, 0, 0, 0\)/],
  ] as const) {
    assert.match(reason(name), counterexample, `${name}：${reason(name)}`);
    checks += 1;
  }
  return checks; });
}

const tokenDesign = (tok: string): Files => ({
  "theory/dep.vdmsl": `module dep
exports all
definitions
types
  ${tok};
  Box :: item : Tok;
functions
  use : Tok -> nat
  use(t) == 1;

  wrap : Box -> nat
  wrap(b) == 1;
end dep
`,
});

const stateDesign = (seed: string): Files => ({
  "theory/vault.vdmsl": `module vault
exports all
definitions
state Store of
  n : nat
init s == s = mk_Store(seed())
end
functions
  seed : () -> nat
  seed() == ${seed};
end vault
`,
});

const markerDesign = (small: string, same: string): Files => ({
  "theory/marks.vdmsl": `module marks
exports all
definitions
types
  P3 :: id : nat qty : nat inv mk_P3(i, q) == q ${small};
  Same = nat inv c == c ${same};
end marks
`,
});

export async function verifyChangesTokenExpansion(): Promise<Verdict> {
  return counted(async () => { const tokens = await compare(tokenDesign("Tok = token"), tokenDesign("Tok :: id : nat"));
  return expectKinds(tokens.entries, { Tok: "精化" }, tokens.text); });
}

export async function verifyChangesStateInitCall(): Promise<Verdict> {
  return counted(async () => { const state = await compare(stateDesign("0"), stateDesign("1"));
  const checks = expectKinds(state.entries, { Store: "重划", seed: "重划" }, state.text);
  assert.match(state.entries.find((e) => e.subject.name === "Store")!.reason, /状态的初值变了/, state.text);
  return checks + 1; });
}

export async function verifyChangesSamplingMarker(): Promise<Verdict> {
  return counted(async () => { const marked = await compare(markerDesign("< 10", "< 5"), markerDesign("< 5", "<= 4"));
  let checks = expectKinds(marked.entries, { P3: "精化", Same: "等价" }, marked.text);
  for (const e of marked.entries) {
    const items = e.reason.split("；");
    assert.ok(items.length >= 2, e.reason);
    for (const item of items) {
      if (/：反例 /.test(item)) assert.doesNotMatch(item, /（抽样）/, `${e.subject.name}：${e.reason}`);
      else assert.match(item, /：未见反例（抽样）$/, `${e.subject.name}：${e.reason}`);
      checks += 1;
    }
  }
  return checks; });
}

const stateInvDesign = (ledger: string, tank: string, gauge: string): Files => ({
  "contract/ledger.vdmsl": `module ledger
exports all
definitions
state Ledger of
  n : nat
  m : nat
inv mk_Ledger(n, m) == n + m ${ledger}
init s == s = mk_Ledger(0, 0)
end
operations
  touch : () ==> ()
  touch() == n := n;
end ledger
`,
  "contract/tank.vdmsl": `module tank
exports all
definitions
state Tank of
  level : nat
inv mk_Tank(level) == level ${tank}
init s == s = mk_Tank(0)
end
operations
  touch : () ==> ()
  touch() == level := level;
end tank
`,
  "contract/gauge.vdmsl": `module gauge
exports all
definitions
state Gauge of
  v : nat
inv mk_Gauge(v) == v ${gauge}
init s == s = mk_Gauge(0)
end
operations
  touch : () ==> ()
  touch() == v := v;
end gauge
`,
});

export async function verifyChangesStateInvariant(): Promise<Verdict> {
  return counted(async () => { const { entries, text } = await compare(stateInvDesign("< 10", "< 100", "< 4"), stateInvDesign("< 5", "< 120", "<= 3"));
  let checks = expectKinds(entries, { Ledger: "精化", Tank: "放宽", Gauge: "等价" }, text);
  for (const e of entries) {
    assert.equal(e.subject.kind, "definition", text);
    assert.equal((e.subject as { readonly category?: string }).category, "state", text);
    checks += 1;
  }
  const reason = (name: string): string => entries.find((e) => e.subject.name === name)!.reason;
  assert.match(reason("Ledger"), /inv_旧 ⇒ inv_新：反例 值 = mk_Ledger\(0, 5\)/, text);
  assert.match(reason("Tank"), /inv_新 ⇒ inv_旧：反例 值 = mk_Tank\(100\)/, text);
  assert.doesNotMatch(reason("Gauge"), /：反例 /, text);
  return checks + 3; });
}
