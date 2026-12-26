import { cpSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runSsot } from "../cli-exec";
import { fixtureGitNow, scratchDir } from "../git-scratch";
import type { Edit } from "../mutations";
import type { FixtureMutation } from "../run";
import { type Verdict, guarded } from "../verdict";

const BASE = join(import.meta.dirname, "..", "base");
const LOCK_TARGET = "user@host.1234";

const TT = `module tt
exports
  functions
    inc : nat -> nat
definitions
functions
  inc : nat -> nat
  inc(n) == n + 1;
end tt
`;

const DANGLING: readonly string[] = [
  "contract/.#shop.api.vdmsl",
  "theory/.#tt.vdmsl",
  "behavior/.#flow.qnt",
  "structure/.#model.c4",
  "explain/contract/.#shop_api.json",
  "explain/behavior/.#flow.json",
];

const DIRECTORY_LINKS: readonly (readonly [string, string])[] = [
  ["contract/aux.vdmsl", "../theory"],
  ["theory/aux.vdmsl", "../contract"],
  ["behavior/aux.qnt", "../structure"],
  ["explain/contract/aux.json", "../behavior"],
];

interface Ran {
  readonly code: number;
  readonly out: string;
}

async function ssot(args: readonly string[]): Promise<Ran> {
  const r = await runSsot(args);
  return { code: r.code, out: r.out };
}

function git(dir: string, args: readonly string[]): Ran {
  const r = fixtureGitNow(dir, args);
  return { code: r.code, out: r.stdout + r.stderr };
}

function design(prefix: string): string {
  const dir = realpathSync(scratchDir(`ssot-links-${prefix}-`));
  cpSync(BASE, dir, { recursive: true });
  mkdirSync(join(dir, "theory"));
  writeFileSync(join(dir, "theory", "tt.vdmsl"), TT);
  return dir;
}

function addLinks(dir: string): void {
  for (const path of ["explain/contract", "explain/behavior"]) mkdirSync(join(dir, path), { recursive: true });
  for (const path of DANGLING) symlinkSync(LOCK_TARGET, join(dir, path));
  for (const [path, target] of DIRECTORY_LINKS) symlinkSync(target, join(dir, path));
}

function lastLine(out: string): string {
  return out.trim().split("\n").at(-1) ?? "";
}

function renderIds(out: string): string[] {
  return out.split("\n").filter((l) => l.includes("\t")).map((l) => l.split("\t")[1]!).sort();
}

interface Observed {
  readonly gen: Ran;
  readonly check: Ran;
  readonly status: Ran;
  readonly explain: Ran;
  readonly render: Ran;
  readonly eval: Ran;
}

async function observe(dir: string): Promise<Observed> {
  const gen = await ssot(["gen", dir]);
  const out = scratchDir("ssot-links-render-");
  try {
    const [check, status, explain, render, evaluated] = await Promise.all([
      ssot(["check", dir]),
      ssot(["status", dir]),
      ssot(["explain", "check", dir]),
      ssot(["render", dir, "--out", out]),
      ssot(["eval", dir, "tt", "inc(1)"]),
    ]);
    return { gen, check, status, explain, render, eval: evaluated };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

export function verifyDesignLinks(): Promise<Verdict> {
  return guarded(async (ok) => {
    const clean = design("clean");
    const linked = design("linked");
    const tracked = design("changes");
    try {
      addLinks(linked);
      const want = await observe(clean);
      const got = await observe(linked);
      ok(want.gen.code === 0 && want.check.code === 0, `clean design passes gen and check:\n${want.gen.out}\n${want.check.out}`);
      ok(got.gen.code === 0, `dangling lockfile and directory symlinks do not break gen:\n${got.gen.out}`);
      ok(got.check.code === 0 && lastLine(got.check.out) === lastLine(want.check.out), `symlinks do not affect check verdict (${lastLine(want.check.out)}):\n${got.check.out}`);
      ok(!got.check.out.includes("contract.module") && !got.check.out.includes("theory.module") && !got.check.out.includes("Cannot read file"), `lockfile symlinks are not treated as contract, theory, or behavior files:\n${got.check.out}`);
      ok(got.status.code === 0 && got.status.out === want.status.out, `symlinks do not affect status:\n${got.status.out}`);
      ok(got.explain.code === want.explain.code && lastLine(got.explain.out) === lastLine(want.explain.out), `symlinks do not affect explain check (${lastLine(want.explain.out)}):\n${got.explain.out}`);
      ok(got.render.code === 0 && renderIds(got.render.out).join(",") === renderIds(want.render.out).join(","), `symlinks do not affect render outputs:\n${got.render.out}`);
      ok(got.eval.code === 0 && got.eval.out.includes('"text": "2"'), `symlinks do not affect eval:\n${got.eval.out}`);

      await ssot(["gen", tracked]);
      for (const args of [["init", "-q"], ["add", "-f", "."], ["commit", "-qm", "baseline"]]) git(tracked, args);
      addLinks(tracked);
      const changes = await ssot(["changes", tracked, "--base", "HEAD", "--json"]);
      const changesPayload: unknown = JSON.parse(changes.out);
      ok(changes.code === 0 && Array.isArray(changesPayload) && changesPayload.length === 0, `symlinks do not affect changes:\n${changes.out}`);
    } finally {
      for (const dir of [clean, linked, tracked]) rmSync(dir, { recursive: true, force: true });
    }
  });
}

const EXTRA_STRUCTURE = `model {
  extend shop {
    cache = container 'Cache' {
      description '读缓存'
      technology 'Redis'
      metadata {
        group 'Applications'
      }
    }
  }
}
`;

function structureDesign(prefix: string): string {
  const dir = realpathSync(scratchDir(`ssot-structlinks-${prefix}-`));
  cpSync(BASE, dir, { recursive: true });
  return dir;
}

function excerpt(out: string): string {
  const lines = out.trim().split("\n");
  return lines.length <= 12 ? out : [...lines.slice(0, 10), `... (${lines.length} lines total)`, lines.at(-1)].join("\n");
}

function neutral(out: string, dir: string): string {
  return out.replaceAll(dir, "<design>").replace(/\d+ms/g, "<t>ms");
}

interface ObservedStructure {
  readonly gen: Ran;
  readonly structureJson: string;
  readonly check: Ran;
  readonly status: Ran;
  readonly render: Ran;
}

async function observeStructure(dir: string): Promise<ObservedStructure> {
  const gen = await ssot(["gen", dir]);
  const out = scratchDir("ssot-structlinks-render-");
  try {
    const [check, status, render] = await Promise.all([ssot(["check", dir]), ssot(["status", dir]), ssot(["render", dir, "--out", out])]);
    return { gen, structureJson: readFileSync(join(dir, ".gen", "structure.json"), "utf8"), check, status, render };
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

export function verifyStructureLinks(): Promise<Verdict> {
  return guarded(async (ok) => {
    const clean = structureDesign("clean");
    const linked = structureDesign("linked");
    const outside = realpathSync(scratchDir("ssot-structlinks-outside-"));
    try {
      writeFileSync(join(clean, "structure", "extra.c4"), EXTRA_STRUCTURE);
      writeFileSync(join(outside, "extra.c4"), EXTRA_STRUCTURE);
      writeFileSync(join(outside, "dup.c4"), readFileSync(join(BASE, "structure", "model.c4"), "utf8"));
      symlinkSync(join(outside, "extra.c4"), join(linked, "structure", "extra.c4"));
      symlinkSync(".", join(linked, "structure", "loop"));
      symlinkSync(outside, join(linked, "structure", "ext"));
      symlinkSync(join(outside, "missing.c4"), join(linked, "structure", "gone.c4"));
      const want = await observeStructure(clean);
      const got = await observeStructure(linked);
      ok(want.gen.code === 0 && want.check.code === 0 && want.structureJson.includes("shop.cache"), `clean design passes gen and check and reads structure/extra.c4:\n${excerpt(want.gen.out)}\n${excerpt(want.check.out)}`);
      ok(got.gen.code === 0, `directory symlinks (structure/loop -> ., structure/ext -> outside) do not break gen:\n${excerpt(got.gen.out)}`);
      ok(got.structureJson === want.structureJson, "generated structure.json matches clean design (file symlink structure/extra.c4 is read, .c4 inside directory symlinks are ignored)");
      ok(!got.check.out.includes("compile.c4") && got.check.code === 0 && lastLine(got.check.out) === lastLine(want.check.out), `check verdict is ${lastLine(want.check.out)} with no compile.c4 error:\n${excerpt(got.check.out)}`);
      ok(neutral(got.check.out, linked) === neutral(want.check.out, clean), `check output matches clean design verbatim (ignoring paths and timings):\n${excerpt(got.check.out)}\n---\n${excerpt(want.check.out)}`);
      ok(got.status.code === 0 && neutral(got.status.out, linked) === neutral(want.status.out, clean), `status matches clean design:\n${excerpt(got.status.out)}`);
      ok(got.render.code === 0 && renderIds(got.render.out).join(",") === renderIds(want.render.out).join(","), `render outputs match clean design:\n${excerpt(got.render.out)}`);
    } finally {
      for (const dir of [clean, linked, outside]) rmSync(dir, { recursive: true, force: true });
    }
  });
}

const API = readFileSync(join(BASE, "contract", "shop.api.vdmsl"), "utf8");

const LITERAL: readonly string[] = ["notes/a.txt", "notes/a@b.txt", "notes/a@loose.txt", "theory/notes.txt", "theory/notes@draft.txt", "assets/logo.png", "assets/logo@2x.png"];

const seed: readonly Edit[] = LITERAL.map((file) => ({ file, find: null, replace: "one" }));
const touch: readonly Edit[] = LITERAL.map((file) => ({ file, find: "one", replace: "two" }));
const variants: readonly Edit[] = ["strict", "loose"].map((reading) => ({ file: `contract/shop.api@${reading}.vdmsl`, find: null, replace: API }));

const LISTED = LITERAL.map((file) => `guard: out-of-view change since HEAD: ${file} (`);

export const mutations: readonly FixtureMutation[] = [
  {
    id: "base-literal-at-names",
    expect: "-",
    description: "check --guard-base lists non-source @ filenames verbatim as unassigned without inferring precisifications",
    baseline: { design: "base", committed: seed, removed: [] },
    edits: touch,
    args: ["--view", "index", "--guard-base", "HEAD"],
    regen: false,
    expectPass: true,
    outputIncludes: [...LISTED, "-> unassigned"],
    outputExcludes: ["（全部解释）", "（仅解释", "all precisifications"],
  },
  {
    id: "base-literal-at-names-readings",
    expect: "-",
    description: "check --guard-base --precisification lists non-source @ filenames verbatim even when precisifications exist",
    baseline: { design: "base", committed: [...seed, ...variants], removed: [] },
    edits: touch,
    args: ["--view", "index", "--guard-base", "HEAD", "--precisification", "strict"],
    regen: true,
    expectPass: true,
    outputIncludes: [...LISTED, "-> unassigned"],
  },
];
