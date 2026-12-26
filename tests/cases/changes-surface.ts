import assert from "node:assert/strict";
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { scratchDir } from "../git-scratch";
import { counted, type Verdict, type VerifyCase } from "../verdict";
import { type Entry, type Files, compare, expectKinds, git, put, ssot } from "./changes-rule";

const INC = (body: string): string => `module calc
exports all
definitions
functions
  inc : nat -> nat
  inc(n) == ${body};
end calc
`;

export async function verifyChangesNonAscii(): Promise<Verdict> {
  return counted(async () => { const before: Files = { "theory/calc.vdmsl": INC("n + 1"), "structure/模型.c4": "// 结构\n", "notes/说明 文档.md": "旧说明\n" };
  const after: Files = { "theory/calc.vdmsl": INC("n + 2"), "structure/模型.c4": "// 结构\n", "notes/说明 文档.md": "新说明\n" };
  const { entries, text } = await compare(before, after);
  assert.equal(entries.length, 1, text);
  assert.equal(entries[0]!.kind, "incomparable", text);
  assert.equal(entries[0]!.subject.name, "inc", text);
  return 3; });
}

export async function verifyChangesFileDesign(): Promise<Verdict> {
  return counted(async () => { const repo = scratchDir("ssot-changes-surface-");
  try {
    const design = join(repo, "design");
    git(repo, ["init", "-q"]);
    put(design, { "theory/calc.vdmsl": INC("n + 1") });
    git(repo, ["add", "-A"]);
    git(repo, ["commit", "-qm", "baseline"]);
    const run = await ssot(["changes", join(design, "theory", "calc.vdmsl"), "--base", "HEAD"]);
    assert.equal(run.code, 2, run.out);
    assert.match(run.out, /not a directory.*calc\.vdmsl|calc\.vdmsl.*not a directory/i, run.out);
    assert.ok(!/not in a git repository/i.test(run.out), run.out);
    const jsonRefused = await ssot(["changes", join(design, "theory", "calc.vdmsl"), "--base", "HEAD", "--json"]);
    assert.equal(jsonRefused.code, 2, jsonRefused.out);
    assert.equal((JSON.parse(jsonRefused.out) as { kind: string }).kind, "refused", jsonRefused.out);
    const jsonUsage = await ssot(["changes", design, "--json"]);
    assert.equal(jsonUsage.code, 2, jsonUsage.out);
    assert.equal((JSON.parse(jsonUsage.out) as { kind: string }).kind, "usage-error", jsonUsage.out);
    return 7;
  } finally {
    rmSync(repo, { recursive: true, force: true });
  } });
}

interface FailureJson {
  readonly kind: string;
  readonly precisification: string | null;
  readonly message: string;
  readonly diagnostics: readonly { readonly rule: string; readonly severity: string; readonly message: string; readonly at: { readonly file: string; readonly line: number } | null }[];
}

const BROKEN = `module calc
exports all
definitions
types
  Dist = missing\`Gone;
end calc
`;

export async function verifyChangesJsonFailure(): Promise<Verdict> {
  return counted(async () => { const repo = scratchDir("ssot-changes-surface-");
  try {
    const design = join(repo, "design");
    git(repo, ["init", "-q"]);
    put(design, { "theory/calc.vdmsl": INC("n + 1") });
    git(repo, ["add", "-A"]);
    git(repo, ["commit", "-qm", "baseline"]);
    put(design, { "theory/calc.vdmsl": BROKEN });
    const plain = await ssot(["changes", design, "--base", "HEAD", "--json"]);
    assert.equal(plain.code, 1, plain.out);
    const failure = JSON.parse(plain.out) as FailureJson;
    assert.equal(failure.kind, "compile-error", plain.out);
    assert.equal(failure.precisification, null, plain.out);
    assert.match(failure.message, /cannot compare|compile/i, plain.out);
    assert.ok(failure.diagnostics.some((d) => d.rule === "compile.vdm" && d.severity === "error" && d.message.includes("missing") && d.at !== null && d.at.file.endsWith("calc.vdmsl")), plain.out);
    const text = await ssot(["changes", design, "--base", "HEAD"]);
    assert.equal(text.code, 1, text.out);
    assert.match(text.out, /error \[vdm\/compile\.vdm\]/, text.out);
    assert.match(text.out, /cannot compare|compile/i, text.out);
    assert.ok(!text.out.trimStart().startsWith("{"), text.out);
    return 9;
  } finally {
    rmSync(repo, { recursive: true, force: true });
  } });
}

export async function verifyChangesJsonFailureReading(): Promise<Verdict> {
  return counted(async () => { const repo = scratchDir("ssot-changes-surface-");
  try {
    const design = join(repo, "design");
    git(repo, ["init", "-q"]);
    put(design, { "theory/calc@strict.vdmsl": INC("n + 1"), "theory/calc@loose.vdmsl": INC("n + 1") });
    git(repo, ["add", "-A"]);
    git(repo, ["commit", "-qm", "baseline"]);
    put(design, { "theory/calc@strict.vdmsl": BROKEN });
    const loose = await ssot(["changes", design, "--base", "HEAD", "--precisification", "loose", "--json"]);
    assert.equal(loose.code, 0, loose.out);
    assert.deepEqual(JSON.parse(loose.out), [], loose.out);
    const strict = await ssot(["changes", design, "--base", "HEAD", "--precisification", "strict", "--json"]);
    assert.equal(strict.code, 1, strict.out);
    const failure = JSON.parse(strict.out) as FailureJson;
    assert.equal(failure.kind, "compile-error", strict.out);
    assert.equal(failure.precisification, "strict", strict.out);
    assert.match(failure.message, /strict/, strict.out);
    assert.ok(failure.diagnostics.some((d) => d.message.includes("missing")), strict.out);
    return 7;
  } finally {
    rmSync(repo, { recursive: true, force: true });
  } });
}

const typeModule = (name: string, body: string): string => `module ${name}
exports all
definitions
types
  T = ${body};
end ${name}
`;

export async function verifyChangesGitIgnore(): Promise<Verdict> {
  return counted(async () => { const repo = scratchDir("ssot-changes-surface-");
  try {
    const design = join(repo, "design");
    git(repo, ["init", "-q"]);
    put(repo, { ".gitignore": "design/theory/scratch*.vdmsl\n" });
    put(design, { "theory/calc.vdmsl": INC("n + 1"), "theory/gone.vdmsl": typeModule("gone", "nat") });
    git(repo, ["add", "-A"]);
    git(repo, ["commit", "-qm", "baseline"]);
    put(design, {
      "theory/calc.vdmsl": INC("n + 2"),
      "theory/scratch.vdmsl": typeModule("scratch", "nat"),
      "theory/scratch_broken.vdmsl": "module scratch_broken\nthis is not vdm\n",
      "theory/fresh.vdmsl": typeModule("fresh", "nat"),
    });
    rmSync(join(design, "theory", "gone.vdmsl"));
    const run = await ssot(["changes", design, "--base", "HEAD", "--json"]);
    assert.equal(run.code, 0, run.out);
    const entries = JSON.parse(run.out) as readonly Entry[];
    const summary = entries.map((e) => `${e.kind} ${e.subject.kind} ${e.subject.module}${e.subject.name === undefined ? "" : `\`${e.subject.name}`}`).sort();
    assert.deepEqual(summary, ["added module fresh", "incomparable definition calc`inc", "removed module gone"], run.out);
    return 2;
  } finally {
    rmSync(repo, { recursive: true, force: true });
  } });
}

const TEXTS = (label: string, note: string, after: string): string => `module txt
exports all
definitions
functions
  label : nat -> seq of char
  label(n) == ${label};  -- it's "quoted" -- twice
  note : nat -> seq of char
  note(n) == ${note};
  quote : nat -> char
  quote(n) == if n = 0 then '"' else '-';
  /* block with "quote" and -- dashes */
  after : nat -> seq of char
  after(n) == ${after};  -- it said "hi"
end txt
`;

export async function verifyChangesLexicalStrings(): Promise<Verdict> {
  return counted(async () => { const before = { "theory/txt.vdmsl": TEXTS('"a -- b"', '"/* x */"', '"x -- y"') };
  const after = { "theory/txt.vdmsl": TEXTS('"a -- c"', '"/* x */" ^ ""', '"x -- y" ^ ""') };
  const { entries, text } = await compare(before, after);
  return expectKinds(entries, { label: "incomparable", note: "sampled-equivalent", after: "sampled-equivalent" }, text); });
}

const NAMED = (suffix: string): string => `module named
exports all
definitions
functions
  ref : nat -> seq of char
  ref(n) == "see named\`ref"${suffix};
  decl : nat -> seq of char
  decl(n) == "module named"${suffix};
  fin : nat -> seq of char
  fin(n) == "end named"${suffix};
  imp : nat -> seq of char
  imp(n) == "from named types T"${suffix};
  rec : nat -> seq of char
  rec(n) == "mk_named\`R is_named\`R"${suffix};
end named
`;

const USER = (body: string): string => `module user
imports from named functions ref
exports all
definitions
functions
  use : nat -> nat
  use(n) == len named\`ref(n) + ${body};
end user
`;

export async function verifyChangesLexicalRename(): Promise<Verdict> {
  return counted(async () => { const before = { "theory/named.vdmsl": NAMED(""), "theory/user.vdmsl": USER("0") };
  const after = { "theory/named.vdmsl": NAMED(' ^ ""'), "theory/user.vdmsl": USER("1") };
  const { entries, text } = await compare(before, after);
  return expectKinds(entries, { ref: "sampled-equivalent", decl: "sampled-equivalent", fin: "sampled-equivalent", imp: "sampled-equivalent", rec: "sampled-equivalent", use: "incomparable" }, text); });
}

const MULTI = (f1: string, hidden: string, g3: string): string => `module m1
exports all
definitions
functions
  f1 : nat -> nat
  f1(n) == ${f1};
end m1

module m2
exports functions pub : nat -> nat
definitions
functions
  pub : nat -> nat
  pub(n) == hidden(n);
  hidden : nat -> nat
  hidden(n) == ${hidden};
end m2

module m3
definitions
functions
  g3 : nat -> nat
  g3(n) == ${g3};
end m3
`;

export async function verifyChangesMultiModuleFile(): Promise<Verdict> {
  return counted(async () => { const before = { "theory/multi.vdmsl": MULTI("n + 1", "n + 1", "n * 2") };
  const after = { "theory/multi.vdmsl": MULTI("n + 2", "n + 2", "n * 3") };
  const { entries, text } = await compare(before, after);
  return expectKinds(entries, { f1: "incomparable", hidden: "incomparable", g3: "incomparable" }, text); });
}

const leftovers = (marker: string): string[] =>
  readdirSync("/tmp")
    .filter((name) => name.startsWith("ssot-changes-laws-"))
    .filter((name) => {
      try {
        const root = join("/tmp", name);
        return readdirSync(root, { recursive: true, withFileTypes: true }).some((e) => e.isFile() && readFileSync(join(e.parentPath, e.name), "utf8").includes(marker));
      } catch {
        return false;
      }
    });

export async function verifyChangesLawsCleanup(): Promise<Verdict> {
  return counted(async () => { const marker = `cleanup${Math.random().toString(36).slice(2, 10)}`;
  const theory = (body: string): string => `module ${marker}_t\nexports all\ndefinitions\nfunctions\n  tf : nat -> nat\n  tf(n) == ${body};\nend ${marker}_t\n`;
  const contract = (body: string): string => `module ${marker}_c\nexports all\ndefinitions\nfunctions\n  cf : nat -> nat\n  cf(n) == ${body};\nend ${marker}_c\n`;
  const repo = scratchDir("ssot-changes-surface-");
  try {
    const design = join(repo, "design");
    git(repo, ["init", "-q"]);
    put(design, { "theory/pair.vdmsl": theory("n + 1"), "contract/pair.vdmsl": contract("n + 1") });
    git(repo, ["add", "-A"]);
    git(repo, ["commit", "-qm", "baseline"]);
    put(design, { "theory/pair.vdmsl": theory("n + 2"), "contract/pair.vdmsl": contract("n + 2") });
    const run = await ssot(["changes", design, "--base", "HEAD"]);
    assert.equal(run.code, 1, run.out);
    assert.match(run.out, /synthesized|synthesis/i, run.out);
    assert.deepEqual(leftovers(marker), [], "synthesized temp dir remained in /tmp after failure");
    assert.ok(!run.out.includes("/tmp/ssot-changes-laws-"), run.out);
    assert.ok(run.out.includes("@ HEAD:contract/pair.vdmsl:") && run.out.includes(`@ ${design}/contract/pair.vdmsl:`) && /@ synthesized/i.test(run.out), run.out);
    return 5;
  } finally {
    rmSync(repo, { recursive: true, force: true });
  } });
}

const SLOW = (heavy: string, quick: string, broken: string): string => `module calc
exports all
definitions
functions
  slow : nat -> nat
  slow(n) == card {a mod 2 | a, b in set {1, ..., n} & (a * a + b * b) mod 7 = 0};
  heavy : nat -> nat
  heavy(n) == ${heavy};
  quick : nat -> nat
  quick(n) == ${quick};
  broken : nat -> nat
  broken(n) == ${broken};
end calc
`;

export async function verifyChangesLawTimeout(): Promise<Verdict> {
  return counted(async () => { const before = { "theory/calc.vdmsl": SLOW("slow(20000) + n", "n + 1", "n + 1") };
  const after = { "theory/calc.vdmsl": SLOW("n + slow(20000)", "1 + n", "n + 2") };
  const { entries, text } = await compare(before, after);
  const checks = expectKinds(entries, { heavy: "inconclusive", quick: "sampled-equivalent", broken: "incomparable" }, text);
  const heavy = entries.find((e) => e.subject.name === "heavy")!;
  assert.match(heavy.reason, /timed out|timeout|5\s*s/i, text);
  const timedOut = heavy.laws.filter((l) => l.outcome.kind === "timedOut" || l.outcome.kind === "timed-out");
  assert.equal(timedOut.length, 2, text);
  assert.ok(heavy.laws.some((l) => l.outcome.kind === "held" || l.outcome.kind === "proved" || l.outcome.kind === "sampled"), text);
  const broken = entries.find((e) => e.subject.name === "broken")!;
  assert.ok(broken.laws.some((l) => l.outcome.kind === "refuted" && l.outcome.bindings?.n === "0"), text);
  const quick = entries.find((e) => e.subject.name === "quick")!;
  assert.ok(quick.laws.length > 0 && quick.laws.every((l) => l.outcome.kind === "held" || l.outcome.kind === "proved" || l.outcome.kind === "sampled"), text);
  return checks + 4; });
}

const BASE = join(import.meta.dirname, "..", "base");

const baseFiles = (): Record<string, string> =>
  Object.fromEntries(
    (["structure/model.c4", "contract/shop.api.vdmsl", "contract/shop.ledger.vdmsl", "behavior/flow.qnt"] as const).map((f) => [f, readFileSync(join(BASE, f), "utf8")]),
  );

const IDLE = `// 讲 shop_ledger 与 shop_api 的东西
module idle {
  /* shop_ledger shop_api */
  pure val label = "shop_ledger shop_api"
  var shop_ledger: int
  var shop_api: int

  action init = all {
    shop_ledger' = 0,
    shop_api' = 0,
  }

  action step = all {
    shop_ledger' = shop_ledger + 1,
    shop_api' = shop_api,
  }
}
`;

type Affecting = Entry & { readonly affected: { readonly vdm: readonly string[]; readonly behavior: readonly string[] } | null };

const BROKEN_BEHAVIOR = `// shop_ledger 与 shop_api 只在注释和字符串里出现
module broken {
  /* shop_ledger shop_api */
  pure val label = "shop_ledger shop_api"
  pure val bad: int = "not an int"
}
`;

export async function verifyChangesAffectedBehavior(): Promise<Verdict> {
  return counted(async () => { const files = baseFiles();
  const before: Files = { ...files, "behavior/idle.qnt": IDLE, "behavior/broken.qnt": BROKEN_BEHAVIOR };
  const ledger = files["contract/shop.ledger.vdmsl"]!;
  const redefined = ledger.replace("post entries = entries~ munion {o |-> amount};", "post entries = entries~ munion {o |-> amount + 1};");
  assert.notEqual(redefined, ledger);
  const changed = await compare(before, { ...before, "contract/shop.ledger.vdmsl": redefined });
  const record = (changed.entries as readonly Affecting[]).find((e) => e.subject.name === "record");
  assert.ok(record, changed.text);
  assert.equal(record.kind, "incomparable", changed.text);
  assert.ok(record.affected !== null, changed.text);
  assert.deepEqual(record.affected.behavior, ["flow"], `affected behaviors for shop_ledger\`record: ${JSON.stringify(record.affected)}`);
  assert.deepEqual(record.affected.vdm, ["shop_api"], `affected VDM modules for shop_ledger\`record: ${JSON.stringify(record.affected)}`);
  
  const { "contract/shop.api.vdmsl": _removed, ...rest } = before;
  const deleted = await compare(before, rest);
  const gone = (deleted.entries as readonly Affecting[]).find((e) => e.subject.kind === "module" && e.subject.module === "shop_api");
  assert.ok(gone, deleted.text);
  assert.equal(gone.kind, "removed", deleted.text);
  assert.deepEqual(gone.affected?.behavior, ["flow"], `affected behaviors for removed shop_api: ${JSON.stringify(gone.affected)}`);
  return 8; });
}

export const surfaceCases: readonly VerifyCase[] = [
  { id: "changes-non-ascii", passed: (checks) => `${checks} assertions passed: ssot changes reads base files with non-ASCII filenames and compares them`, run: verifyChangesNonAscii },
  { id: "changes-file-design", passed: (checks) => `${checks} assertions passed: ssot changes refuses a file path as design directory and explains it is not a directory`, run: verifyChangesFileDesign },
  { id: "changes-json-failure", passed: (checks) => `${checks} assertions passed: ssot changes --json outputs diagnostics JSON and exits 1 when one side fails to compile`, run: verifyChangesJsonFailure },
  { id: "changes-json-failure-reading", passed: (checks) => `${checks} assertions passed: ssot changes --json includes precisification name when compilation fails under a precisification`, run: verifyChangesJsonFailureReading },
  { id: "changes-git-ignore", passed: (checks) => `${checks} assertions passed: ssot changes ignores gitignored files, includes untracked unignored files, and marks deleted tracked files as removed`, run: verifyChangesGitIgnore },
  { id: "changes-lexical-strings", passed: (checks) => `${checks} assertions passed: ssot changes does not treat -- or /* */ inside string/char literals as comments when synthesizing comparison modules`, run: verifyChangesLexicalStrings },
  { id: "changes-lexical-rename", passed: (checks) => `${checks} assertions passed: ssot changes renames only real module names and qualified references, leaving string literals intact`, run: verifyChangesLexicalRename },
  { id: "changes-multi-module-file", passed: (checks) => `${checks} assertions passed: ssot changes handles multi-module files and compares private definitions in modules without exports`, run: verifyChangesMultiModuleFile },
  { id: "changes-laws-cleanup", passed: (checks) => `${checks} assertions passed: ssot changes cleans up /tmp/ssot-changes-laws-* on synthesis compile failure and maps diagnostics back to design files`, run: verifyChangesLawsCleanup },
  { id: "changes-law-timeout", passed: (checks) => `${checks} assertions passed: ssot changes marks a timed-out slow law as inconclusive while reporting verdicts for other entries`, run: verifyChangesLawTimeout },
  { id: "changes-affected-behavior", passed: (checks) => `${checks} assertions passed: ssot changes affected behaviors use Quint compiler references, ignoring comments, strings, and same-named vars`, run: verifyChangesAffectedBehavior },
];
