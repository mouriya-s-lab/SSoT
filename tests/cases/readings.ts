import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { runSsot, startSsotServe } from "../cli-exec";
import { fixtureGitNow, scratchDir } from "../git-scratch";
import { type Check, type Verdict, guarded } from "../verdict";

const BASE = join(import.meta.dirname, "..", "base");
const API = "contract/shop.api.vdmsl";
const STRICT = "contract/shop.api@strict.vdmsl";
const LOOSE = "contract/shop.api@loose.vdmsl";

interface Ran {
  readonly code: number;
  readonly out: string;
  readonly stdout: string;
}

async function ssot(args: readonly string[], cwd?: string, options?: { readonly forceSubprocess?: boolean; readonly noCache?: boolean }): Promise<Ran> {
  const r = await runSsot(args, {
    cwd,
    forceSubprocess: options?.forceSubprocess,
    env: options?.noCache ? { SSOT_NO_CACHE: "1", SSOT_CACHE_DIR: "" } : undefined,
  });
  return { code: r.code, out: r.out, stdout: r.stdout };
}

function git(dir: string, args: readonly string[]): void {
  const r = fixtureGitNow(dir, args);
  assert.equal(r.code, 0, `git ${args.join(" ")}: ${r.stderr}`);
}

function seedReadings(dir: string): string {
  cpSync(BASE, dir, { recursive: true });
  const api = readFileSync(join(dir, API), "utf8");
  assert.ok(api.includes("pre amount > 0"));
  writeFileSync(join(dir, STRICT), api.replace("pre amount > 0", "pre amount > 1"));
  writeFileSync(join(dir, LOOSE), api);
  return dir;
}

function twoReadings(prefix: string): string {
  return seedReadings(realpathSync(scratchDir(`ssot-reading-${prefix}-`)));
}

interface EvalOutput {
  readonly kind: string;
  readonly text?: string;
  readonly message?: string;
}

function line(out: string, needle: string): string {
  const found = out.split("\n").find((l) => l.includes(needle));
  assert.ok(found !== undefined, `output has no line containing ${JSON.stringify(needle)}:\n${out}`);
  return found;
}

export const verifyReadingCheck = (): Promise<Verdict> => guarded(readingCheck);

async function readingCheck(ok: Check): Promise<void> {
  const dir = twoReadings("check");
  try {
    const all = await ssot(["check", dir]);
    ok(all.code === 1, `check exits 1 when any precisification has errors:\n${all.out}`);
    const pre = line(all.out, "[quint/replay.pre]");
    ok(pre.includes(`${dir}/${STRICT}:13:3`) && pre.includes("strict") && !pre.includes("loose"), `replay.pre points to strict variant source file:\n${pre}`);
    ok(!all.out.includes("/strict/design/") && !all.out.includes("/loose/design/"), `diagnostics contain no materialized temp paths:\n${all.out}`);
    const sharedHeader = line(all.out, "[vdm/hint.single-business]");
    ok(sharedHeader.includes(`${dir}/contract/shop.ledger.vdmsl`) && !sharedHeader.includes("strict") && !sharedHeader.includes("loose"), `shared diagnostic merges across all precisifications:\n${sharedHeader}`);
    ok(all.out.split("\n").filter((l) => l.includes("[vdm/hint.single-business]")).length === 1, "merged shared diagnostic appears once");
    const noExt = line(all.out, "[vdm/hint.no-ext]");
    ok(noExt.includes(`${dir}/${LOOSE}:13:3, ${dir}/${STRICT}:13:3`), `identical variant diagnostics merge with ', ' location separator:\n${noExt}`);
    ok(all.out.split("\n").filter((l) => l.includes("[vdm/hint.no-ext]")).length === 1, "merged variant diagnostic appears once");
    const outLines = all.out.trimEnd().split("\n");
    ok(outLines.some((l) => l.includes("loose") && l.includes("PASS")), `per-precisification PASS line for loose:\n${all.out}`);
    ok(outLines.some((l) => l.includes("strict") && l.includes("FAIL")), `per-precisification FAIL line for strict:\n${all.out}`);
    ok(outLines.at(-1)?.includes("FAIL") === true && outLines.at(-1)?.includes("loose") === true && outLines.at(-1)?.includes("strict") === true, `aggregate FAIL verdict line lists loose and strict:\n${all.out}`);

    const loose = await ssot(["check", dir, "--precisification", "loose"]);
    ok(loose.code === 0, `--precisification loose checks only loose:\n${loose.out}`);
    ok(loose.out.includes("PASS") && loose.out.includes("loose") && !loose.out.includes("strict"), `--precisification loose excludes strict:\n${loose.out}`);

    const precShort = await ssot(["check", dir, "--prec", "loose"]);
    ok(precShort.code === 0 && precShort.out.includes("PASS") && !precShort.out.includes("strict"), `--prec loose matches --precisification loose:\n${precShort.out}`);

    const legacyFlag = await ssot(["check", dir, "--reading", "loose"]);
    ok(legacyFlag.code === 2, `removed --reading flag exits 2:\n${legacyFlag.out}`);
    const conflictFlags = await ssot(["check", dir, "--precisification", "loose", "--prec", "loose"]);
    ok(conflictFlags.code === 2, `passing both --precisification and --prec exits 2:\n${conflictFlags.out}`);

    const unknown = await ssot(["check", dir, "--precisification", "nope"]);
    ok(unknown.code === 2 && unknown.out.includes("loose") && unknown.out.includes("strict"), `unknown precisification exits 2 and lists available precisifications:\n${unknown.out}`);
    const plain = await ssot(["check", BASE, "--precisification", "loose"]);
    ok(plain.code === 2, `--precisification on design without precisifications exits 2:\n${plain.out}`);
    const empty = await ssot(["check", dir, "--precisification"]);
    ok(empty.code === 2 && empty.out.includes("--precisification"), `missing --precisification value exits 2:\n${empty.out}`);
    const emptyShort = await ssot(["check", dir, "--prec"]);
    ok(emptyShort.code === 2 && emptyShort.out.includes("--prec"), `missing --prec value exits 2:\n${emptyShort.out}`);

    const status = await ssot(["status", dir]);
    ok(status.code === 0, `status exits 0:\n${status.out}`);
    const fact = status.out.split("\n").find((l) => l.startsWith("{"));
    ok(fact !== undefined, `status prints frontier JSON:\n${status.out}`);
    const parsed = JSON.parse(fact!) as { kind: string; skill: string; target: string; reason: string; precisifications: string[] };
    ok(parsed.kind === "frontier" && JSON.stringify(parsed.precisifications) === '["strict"]' && parsed.skill === "ssot-write-behavior" && parsed.reason.startsWith("replay.pre") && parsed.reason.includes(`@ ${STRICT}:13`), `status frontier carries precisifications and variant source path: ${fact}`);
    ok(status.out.includes("frontier: none") && status.out.includes("loose"), `status reports frontier: none for loose:\n${status.out}`);
    ok(status.out.trim().split("\n").length === 2 && status.out.startsWith("{"), `frontier JSON precedes frontier: none line:\n${status.out}`);
    const statusOne = await ssot(["status", dir, "--precisification", "loose"]);
    ok(statusOne.code === 0 && statusOne.out.includes("frontier: none") && !statusOne.out.includes("strict"), `status --precisification reports only selected precisification:\n${statusOne.out}`);
    const statusJson = await ssot(["status", dir, "--prec", "loose", "--json"]);
    const statusPayload = JSON.parse(statusJson.stdout) as { kind: string; frontier: unknown };
    ok(statusJson.code === 0 && statusPayload.kind === "none" && statusPayload.frontier === null, `status --prec --json returns kind none JSON:\n${statusJson.out}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const bad = realpathSync(scratchDir("ssot-reading-name-"));
  try {
    cpSync(BASE, bad, { recursive: true });
    writeFileSync(join(bad, "requirements.md"), "- REQ-1 Place order\n");
    writeFileSync(join(bad, "requirements@draft.md"), "- REQ-1 Place order draft\n");
    writeFileSync(join(bad, "contract/shop.api@1x.vdmsl"), readFileSync(join(bad, API), "utf8"));
    const r = await ssot(["check", bad]);
    ok(r.code === 1, `precisification.name is an error:\n${r.out}`);
    ok(r.out.includes(`error [precisification/precisification.name] global @ ${bad}/requirements@draft.md:1:1`), `requirements.md variant reports precisification.name:\n${r.out}`);
    ok(r.out.includes(`error [precisification/precisification.name] global @ ${bad}/contract/shop.api@1x.vdmsl:1:1`), `malformed @ filename reports precisification.name:\n${r.out}`);
    const usage = await ssot(["check", bad, "--precisification", "draft"]);
    ok(usage.code === 2, `invalid @ variants do not define a selectable precisification:\n${usage.out}`);
    const s = await ssot(["status", bad]);
    const f = JSON.parse(s.out.split("\n").find((l) => l.startsWith("{"))!) as { kind: string; skill: string; target: string; reason: string };
    ok(f.kind === "frontier" && f.reason.startsWith("precisification.name"), `status reports precisification.name as frontier: ${s.out}`);
    ok(f.skill === "ssot-requirement" && f.target === "requirements", `requirements@draft.md routes to ssot-requirement (target: requirements): ${s.out}`);
  } finally {
    rmSync(bad, { recursive: true, force: true });
  }

  const root = realpathSync(scratchDir("ssot-reading-base-"));
  try {
    const design = join(root, "design");
    cpSync(BASE, design, { recursive: true });
    git(root, ["init", "-q"]);
    git(root, ["add", "-f", "."]);
    git(root, ["commit", "-qm", "baseline"]);
    const api = readFileSync(join(design, API), "utf8");
    writeFileSync(join(design, STRICT), api.replace("pre amount > 0", "pre amount > 1"));
    writeFileSync(join(design, "behavior/flow@strict.qnt"), readFileSync(join(design, "behavior/flow.qnt"), "utf8"));
    const r = await ssot(["check", design, "--view", "index", "--guard-base", "HEAD", "--precisification", "strict"]);
    ok(r.out.includes(`guard: out-of-view change since HEAD: ${STRICT} (`) && r.out.includes("-> delegate to ssot-write-contract (target: shop.api)"), `variant contract routes to stem contract target:\n${r.out}`);
    ok(r.out.includes("guard: out-of-view change since HEAD: behavior/flow@strict.qnt (") && r.out.includes("-> delegate to ssot-write-behavior (target: flow)"), `variant behavior routes to stem behavior target:\n${r.out}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export const verifyReadingRequirements = (): Promise<Verdict> => guarded(readingRequirements);

async function readingRequirements(ok: Check): Promise<void> {
  const dir = twoReadings("req");
  try {
    writeFileSync(join(dir, "requirements.md"), "# Requirements\n\n- REQ-1 Order amount must be greater than 1.\n  - all: contract\n- REQ-2 Ledger records each order.\n");
    const api = readFileSync(join(dir, API), "utf8");
    assert.ok(api.includes("\n  place(o : OrderId"));
    writeFileSync(join(dir, STRICT), api.replace("\n  place(o : OrderId", "\n  -- REQ-1\n  place(o : OrderId"));
    const r = await ssot(["check", dir]);
    ok(r.code === 1, `loose lacks REQ-1 annotation so check exits 1:\n${r.out}`);
    const answer = r.out.split("\n").filter((l) => l.includes("[requirement/requirement.allocation]"));
    ok(answer.length === 1 && answer[0]!.includes("loose") && !answer[0]!.includes("strict"), `requirement.allocation is reported only for loose:\n${r.out}`);
    ok(answer[0]!.includes(`global @ ${dir}/requirements.md:4:1`), `requirement.allocation points to requirements.md allocation line: ${answer[0]}`);
    const unallocated = line(r.out, "[requirement/hint.requirement-unallocated]");
    ok(unallocated.includes(`${dir}/requirements.md`), `shared requirements.md hint points to source file: ${unallocated}`);
    ok(!r.out.includes("/strict/design/") && !r.out.includes("/loose/design/"), `diagnostics contain no materialized temp paths:\n${r.out}`);
    ok(r.out.split("\n").some((l) => l.includes("strict") && l.includes("PASS")), `strict satisfies REQ-1 and passes:\n${r.out}`);

    const s = await ssot(["status", dir]);
    const facts = s.out.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l) as { kind: string; skill: string; target: string; precisifications: string | string[] });
    ok(facts.some((f) => f.kind === "frontier" && f.skill === "ssot-requirement" && f.target === "REQ-1" && JSON.stringify(f.precisifications) === '["loose"]'), `status routes loose REQ-1 error to ssot-requirement:\n${s.out}`);
    ok(!facts.some((f) => JSON.stringify(f.precisifications).includes("strict")), `strict has no requirement error:\n${s.out}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const verifyReadingCommands = (): Promise<Verdict> => guarded(readingCommands);

async function readingCommands(ok: Check): Promise<void> {
  const dir = twoReadings("cmd");
  try {
    const genWithFlag = await ssot(["gen", dir, "--precisification", "strict"]);
    ok(genWithFlag.code === 2, `gen rejects --precisification:\n${genWithFlag.out}`);
    const genWithShort = await ssot(["gen", dir, "--prec", "strict"]);
    ok(genWithShort.code === 2, `gen rejects --prec:\n${genWithShort.out}`);
    const gen = await ssot(["gen", dir]);
    ok(gen.code === 0, `gen generates files for each precisification:\n${gen.out}`);
    const genFiles = readdirSync(join(dir, ".gen")).sort();
    ok(JSON.stringify(genFiles) === JSON.stringify(["contract@loose.qnt", "contract@strict.qnt", "structure@loose.json", "structure@strict.json"]), `gen writes precisification outputs and drops plain pair: ${genFiles.join(", ")}`);
    const fresh = await ssot(["check", dir, "--precisification", "loose"]);
    ok(fresh.code === 0 && !fresh.out.includes("gen.stale"), `fresh .gen passes staleness check:\n${fresh.out}`);
    writeFileSync(join(dir, ".gen/contract@strict.qnt"), `${readFileSync(join(dir, ".gen/contract@strict.qnt"), "utf8")}\n`);
    const stale = await ssot(["check", dir, "--precisification", "strict"]);
    ok(stale.out.includes(`[gen/gen.stale] global @ ${dir}/.gen/contract@strict.qnt:1:1`), `stale .gen variant reports gen.stale on variant file:\n${stale.out}`);
    renameSync(join(dir, LOOSE), join(dir, API));
    const regen = await ssot(["gen", dir]);
    const regenFiles = readdirSync(join(dir, ".gen")).sort();
    ok(regen.code === 0 && JSON.stringify(regenFiles) === JSON.stringify(["contract@strict.qnt", "structure@strict.json"]), `stale precisification .gen files are pruned: ${regenFiles.join(", ")}`);
    writeFileSync(join(dir, LOOSE), readFileSync(join(dir, API), "utf8"));
    ok((await ssot(["gen", dir])).code === 0, "regenerate both precisifications");

    const strictEval = await ssot(["eval", dir, "shop_api", 'pre_place(mk_token("o"), 1)', "--precisification", "strict"]);
    const looseEval = await ssot(["eval", dir, "shop_api", 'pre_place(mk_token("o"), 1)', "--prec", "loose"]);
    const strictValue: EvalOutput = JSON.parse(strictEval.stdout);
    const looseValue: EvalOutput = JSON.parse(looseEval.stdout);
    ok(strictEval.code === 0 && strictValue.text === "false", `eval evaluates under strict:\n${strictEval.out}`);
    ok(looseEval.code === 0 && looseValue.text === "true", `eval evaluates under loose via --prec:\n${looseEval.out}`);
    const evalUsage = await ssot(["eval", dir, "shop_api", "1"]);
    const usageValue: EvalOutput = JSON.parse(evalUsage.stdout);
    ok(evalUsage.code === 2 && usageValue.kind === "usage-error" && evalUsage.out.includes("loose") && evalUsage.out.includes("strict"), `eval requires --precisification when precisifications exist:\n${evalUsage.out}`);

    const gherkin = await ssot(["gherkin", dir, "--precisification", "strict", "--json"]);
    const exported = JSON.parse(gherkin.stdout) as { ok: boolean; designDir: string };
    ok(gherkin.code === 0 && exported.ok && exported.designDir === dir, `gherkin runs on materialized view and reports source dir:\n${gherkin.out.slice(0, 400)}`);
    const gherkinUsage = await ssot(["gherkin", dir]);
    ok(gherkinUsage.code === 2 && gherkinUsage.out.includes("loose") && gherkinUsage.out.includes("strict"), `gherkin requires --precisification when precisifications exist:\n${gherkinUsage.out}`);

    const patch = join(dir, "..", `${dir.split("/").at(-1)}-patch.json`);
    writeFileSync(patch, JSON.stringify({ module: { title: "Strict ordering", summary: "Ordering under the strict option" } }));
    const writeVariant = await ssot(["explain", "write", dir, "--lang", "zh", "--precisification", "strict", "contract", "shop_api", "--file", patch]);
    ok(writeVariant.code === 0 && writeVariant.out.includes(`${dir}/explain/contract/shop_api@strict.json`), `variant carrier writes <module>@R.json:\n${writeVariant.out}`);
    const writeShared = await ssot(["explain", "write", dir, "--lang", "zh", "contract", "shop_ledger", "--file", patch, "--prec", "strict"]);
    ok(writeShared.code === 0 && existsSync(join(dir, "explain/contract/shop_ledger.json")) && !existsSync(join(dir, "explain/contract/shop_ledger@strict.json")), `shared carrier writes <module>.json:\n${writeShared.out}`);
    rmSync(patch);
    const looseCheck = await ssot(["explain", "check", dir, "--lang", "zh", "--precisification", "loose", "--json"]);
    const report = JSON.parse(looseCheck.stdout) as { items: { module: string; key: string; status: string }[] };
    ok(report.items.some((i) => i.module === "shop_ledger" && i.key === "module" && i.status === "fresh"), "shared annotation is visible in loose");
    ok(report.items.some((i) => i.module === "shop_api" && i.key === "module" && i.status === "missing"), "strict variant annotation does not appear in loose");
    writeFileSync(join(dir, "explain/contract/ghost.json"), readFileSync(join(dir, "explain/contract/shop_ledger.json"), "utf8").replace(/shop_ledger/g, "ghost"));
    const prune = await ssot(["explain", "prune", dir, "--lang", "zh", "--precisification", "strict"]);
    ok(prune.code === 0 && !existsSync(join(dir, "explain/contract/ghost.json")) && existsSync(join(dir, "explain/contract/shop_api@strict.json")), `prune writes back to source design:\n${prune.out}`);
    const explainUsage = await ssot(["explain", "check", dir]);
    ok(explainUsage.code === 2 && explainUsage.out.includes("loose") && explainUsage.out.includes("strict"), `explain requires --precisification when precisifications exist:\n${explainUsage.out}`);

    const renderUsage = await ssot(["render", dir]);
    ok(renderUsage.code === 2 && renderUsage.out.includes("loose") && renderUsage.out.includes("strict"), `render requires --precisification when precisifications exist:\n${renderUsage.out}`);
    const out = scratchDir("ssot-reading-render-");
    const strictC4 = join(dir, "structure/model@strict.c4");
    try {
      const render = await ssot(["render", dir, "--precisification", "strict", "--out", out]);
      ok(
        render.code === 0 &&
          render.out.includes(`${out}/index.png\tindex`) &&
          render.out.includes(`${out}/deployed.png\tdeployed`) &&
          !render.out.includes("contract:"),
        `render exports only C4 views on materialized view:\n${render.out}`,
      );
      const baseC4 = readFileSync(join(dir, "structure/model.c4"), "utf8");
      writeFileSync(strictC4, baseC4.replace("views {", "views {\n  dynamic view dyn { title 'dyn' user -> shop.api }"));
      const badRender = await ssot(["render", dir, "--precisification", "strict", "--out", out]);
      ok(
        badRender.code === 1 && badRender.out.includes(strictC4) && !badRender.out.includes("/design/structure/"),
        `render structure diagnostics restore variant source path:\n${badRender.out}`,
      );
    } finally {
      rmSync(strictC4, { force: true });
      rmSync(out, { recursive: true, force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const pricing = (spare: string): string => `-- Pricing theory: two rounding interpretations.
module pricing
exports
  functions
    cents : nat +> nat;
    pick : nat +> nat;
    spare : nat -> nat;
    idle : nat -> nat;
    first : set of nat -> nat
definitions
functions
  cents(n : nat) r : nat
  post r >= n and r <= n + 1;

  pick(n : nat) r : nat
  pre n < 3
  post r = n or r = n + 1;

  spare : nat -> nat
  spare(n) == ${spare};

  idle : nat -> nat
  idle(n) == 0;

  first : set of nat -> nat
  first(s) == let x in set s in x
  pre s <> {};
end pricing
`;

export const verifyReadingMerge = (): Promise<Verdict> => guarded(readingMerge);

async function readingMerge(ok: Check): Promise<void> {
  const dir = realpathSync(scratchDir("ssot-reading-merge-"));
  try {
    cpSync(BASE, dir, { recursive: true });
    mkdirSync(join(dir, "theory"));
    writeFileSync(join(dir, "theory/pricing@ceil.vdmsl"), pricing("n + 1"));
    writeFileSync(join(dir, "theory/pricing@floor.vdmsl"), pricing("5"));
    const gen = await ssot(["gen", dir]);
    ok(gen.code === 0, `gen:\n${gen.out}`);
    const r = await ssot(["check", dir]);
    ok(r.code === 0, `both precisifications should have no errors:\n${r.out}`);
    const ceil = `${dir}/theory/pricing@ceil.vdmsl`;
    const floor = `${dir}/theory/pricing@floor.vdmsl`;
    const headers = r.out.split("\n").filter((l) => /^(error|warning|info) \[/.test(l));
    const both = (header: string): boolean => {
      const placed = new RegExp(`${ceil}:(\\d+):(\\d+), ${floor}:(\\d+):(\\d+)`).exec(header);
      return placed !== null && placed[1] === placed[3] && placed[2] === placed[4];
    };
    for (const [rule, count] of [["spec.loose", 2], ["po.inconclusive", 3], ["hint.export", 5], ["gen.function", 1]] as const) {
      const found = headers.filter((l) => l.includes(`[vdm/${rule}] theory pricing`));
      ok(found.length === count && found.every(both), `${rule}: ${count} identical diagnostics merge with ', ' location separator:\n${found.join("\n")}`);
    }
    const idle = headers.filter((l) => l.includes("[vdm/compile.vdm] theory pricing") && l.includes(`${ceil}:`));
    ok(idle.length === 1 && both(idle[0]!), `shared compile.vdm warning merges across both precisifications:\n${idle.join("\n")}`);
    const only = headers.filter((l) => l.includes(`${floor}:`) && !l.includes(ceil));
    ok(only.length === 1 && only[0]!.startsWith("warning [vdm/compile.vdm] theory pricing @ ") && only[0]!.includes("floor") && !only[0]!.includes("ceil"), `floor-only warning stays annotated for floor only:\n${only.join("\n")}`);
    ok(!headers.some((l) => l.includes(`${ceil}:`) && !l.includes(`${floor}:`)), `ceil has no ceil-only diagnostics:\n${headers.join("\n")}`);
    const lines = r.out.trimEnd().split("\n");
    ok(lines.some((l) => l.includes("ceil") && l.includes("PASS") && l.includes("3")), `ceil verdict reports 3 warnings:\n${r.out}`);
    ok(lines.some((l) => l.includes("floor") && l.includes("PASS") && l.includes("4")), `floor verdict reports 4 warnings:\n${r.out}`);
    ok(lines.at(-1)?.includes("PASS") === true && lines.at(-1)?.includes("4") === true, `aggregate verdict deduplicates merged warning count to 4:\n${r.out}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const verifyReadingDurations = (): Promise<Verdict> => guarded(readingDurations);

async function readingDurations(ok: Check): Promise<void> {
  const dir = twoReadings("durations");
  try {
    const r = await ssot(["check", dir]);
    const infoLines = r.out.split("\n").filter((l) => l.startsWith("info ") && l.includes("flow"));
    const withMs = infoLines.filter((l) => /\d+ms/.test(l));
    ok(withMs.length === 2 && withMs.every((l) => !l.includes("strict") && !l.includes("loose")), `simulation and witness info lines differing only in durations merge across precisifications:\n${r.out}`);
    const { mergeAcross, mergedLine, withoutDurations } = await import("../../cli/src/readings");
    const merged = mergeAcross(
      [
        { reading: "a", items: ["behavior flow: witnesses w1 (directed, 7 states, 120ms), w2 (directed, 9 states, 40ms)"] },
        { reading: "b", items: ["behavior flow: witnesses w1 (directed, 7 states, 87ms), w2 (directed, 9 states, 310ms)"] },
        { reading: "c", items: ["behavior flow: witnesses w1 (directed, 8 states, 87ms)"] },
      ],
      withoutDurations,
    );
    ok(merged.length === 2 && merged[0]!.readings.join(",") === "a,b", `lines differing only in durations merge while different state counts stay separate: ${JSON.stringify(merged)}`);
    ok(mergedLine(merged[0]!) === "behavior flow: witnesses w1 (directed, 7 states, 120ms), w2 (directed, 9 states, 310ms)", `mergedLine keeps slowest duration per slot: ${mergedLine(merged[0]!)}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const verifyReadingStatus = (): Promise<Verdict> => guarded(readingStatus);

interface Frontier {
  readonly kind: string;
  readonly skill: string;
  readonly target: string;
  readonly reason: string;
  readonly precisifications: string | string[];
}

async function readingStatus(ok: Check): Promise<void> {
  const shared = twoReadings("status-shared");
  const equal = twoReadings("status-equal");
  try {
    const ledger = join(shared, "contract/shop.ledger.vdmsl");
    const text = readFileSync(ledger, "utf8");
    assert.ok(text.includes("post entries = entries~ munion {o |-> amount};"));
    writeFileSync(ledger, text.replace("post entries = entries~ munion {o |-> amount};", "post entries = entries~ munion {o |-> amountX};"));
    const all = await ssot(["status", shared]);
    const lines = all.out.trim().split("\n");
    ok(all.code === 0 && lines.length === 1, `shared VDM error merges into a single frontier line:\n${all.out}`);
    const frontier = JSON.parse(lines[0]!) as Frontier;
    ok(frontier.kind === "frontier" && frontier.skill === "ssot-write-contract" && frontier.target === "shop.ledger" && frontier.precisifications === "all" && frontier.reason.includes("@ contract/shop.ledger.vdmsl:"), `merged frontier has precisifications="all": ${lines[0]}`);
    const one = await ssot(["status", shared, "--precisification", "loose"]);
    const single = JSON.parse(one.out.trim()) as Frontier;
    ok(one.out.trim().split("\n").length === 1 && single.kind === "frontier" && JSON.stringify(single.precisifications) === '["loose"]' && single.reason === frontier.reason, `--precisification loose returns ["loose"]:\n${one.out}`);

    writeFileSync(join(equal, STRICT), readFileSync(join(equal, LOOSE), "utf8"));
    const none = await ssot(["status", equal]);
    ok(none.code === 0 && none.out.trim().startsWith("frontier: none"), `clean precisifications merge into frontier: none:\n${none.out}`);
    const noneJson = await ssot(["status", equal, "--json"]);
    const nonePayload = JSON.parse(noneJson.stdout) as { kind: string; frontier: unknown };
    ok(noneJson.code === 0 && nonePayload.kind === "none" && nonePayload.frontier === null, `status --json on clean precisifications returns kind none:\n${noneJson.out}`);
  } finally {
    rmSync(shared, { recursive: true, force: true });
    rmSync(equal, { recursive: true, force: true });
  }
}

export const verifyReadingDeadline = (): Promise<Verdict> => guarded(readingDeadline);

async function readingDeadline(ok: Check): Promise<void> {
  const dir = realpathSync(scratchDir("ssot-reading-deadline-"));
  try {
    cpSync(BASE, dir, { recursive: true });
    rmSync(join(dir, ".gen"), { recursive: true, force: true });
    for (const file of ["structure/model.c4", "contract/shop.api.vdmsl", "contract/shop.ledger.vdmsl", "behavior/flow.qnt"]) {
      renameSync(join(dir, file), join(dir, file.replace(/(\.[^./]+)$/, "@full$1")));
    }
    writeFileSync(join(dir, "structure/model@min.c4"), "specification {\n  element actor { notation 'Person' style { shape person } }\n  element system { notation 'Software System' }\n}\n\nmodel {\n  user = actor 'User'\n  shop = system 'Shop'\n  user -> shop 'Places order'\n}\n\nviews {\n  view index {\n    include *\n  }\n}\n");
    const gen = await ssot(["gen", dir]);
    ok(gen.code === 0, `gen generates .gen for both precisifications:\n${gen.out}`);

    const all = await ssot(["check", dir, "--deadline", "0.001"]);
    ok(all.code === 3, `check exits 3 when any precisification exceeds --deadline, got ${all.code}:\n${all.out}`);
    const lines = all.out.trimEnd().split("\n");
    ok(lines.some((l) => l.includes("full") && l.includes("INCOMPLETE")), `full reports INCOMPLETE:\n${all.out}`);
    ok(lines.some((l) => l.includes("min") && l.includes("PASS")), `min reports PASS:\n${all.out}`);
    ok(lines.at(-1)?.includes("INCOMPLETE") === true && lines.at(-1)?.includes("full") === true && lines.at(-1)?.includes("min") === true, `aggregate verdict is INCOMPLETE:\n${all.out}`);
    const deadlines = all.out.split("\n").filter((l) => l.includes("[runtime/resource.deadline]"));
    ok(deadlines.length > 0 && deadlines.every((l) => l.includes("full") && !l.includes("min")), `resource.deadline uses runtime carrier and belongs only to full:\n${deadlines.join("\n")}`);
    ok(!/^error /m.test(all.out), `no error diagnostics:\n${all.out}`);

    const [full, min, statusBlocked, statusBlockedJson] = await Promise.all([
      ssot(["check", dir, "--deadline", "0.001", "--precisification", "full"]),
      ssot(["check", dir, "--deadline", "0.001", "--prec", "min"]),
      ssot(["status", dir, "--deadline", "0.001", "--precisification", "full"]),
      ssot(["status", dir, "--deadline", "0.001", "--precisification", "full", "--json"]),
    ]);
    ok(full.code === 3 && full.out.includes("INCOMPLETE") && full.out.includes("full"), `--precisification full exits 3 with INCOMPLETE:\n${full.out}`);
    ok(min.code === 0 && min.out.includes("PASS") && min.out.includes("min"), `--prec min exits 0 with PASS:\n${min.out}`);
    ok(statusBlocked.code === 3 && statusBlocked.out.trim().startsWith("frontier: blocked"), `status --deadline prints frontier: blocked:\n${statusBlocked.out}`);
    const blockedPayload = JSON.parse(statusBlockedJson.stdout) as { kind: string; frontier: unknown; reason?: string };
    ok(statusBlockedJson.code === 3 && blockedPayload.kind === "incomplete" && blockedPayload.frontier === null, `status --deadline --json returns kind incomplete:\n${statusBlockedJson.out}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const verifyReadingEquals = (): Promise<Verdict> => guarded(readingEquals);

const untimed = (text: string): string => text.replace(/\d+ms/g, "0ms").replace(/"ms": [0-9.]+/g, '"ms": 0');

async function readingEquals(ok: Check): Promise<void> {
  const dir = twoReadings("equals");
  const root = realpathSync(scratchDir("ssot-reading-equals-repo-"));
  const out = scratchDir("ssot-reading-equals-out-");
  try {
    const repo = join(root, "design");
    seedReadings(repo);
    git(root, ["init", "-q"]);
    git(root, ["add", "-f", "."]);
    git(root, ["commit", "-qm", "baseline"]);
    const commands: readonly (readonly [string, (reading: readonly string[], suffix?: string) => readonly string[]])[] = [
      ["check", (r) => ["check", dir, ...r]],
      ["status", (r) => ["status", dir, ...r]],
      ["render", (r, s = "def") => ["render", dir, "--out", join(out, s), ...r]],
      ["serve", (r) => ["serve", dir, ...r]],
      ["eval", (r) => ["eval", dir, "shop_api", 'pre_place(mk_token("o"), 1)', ...r]],
      ["gherkin", (r) => ["gherkin", dir, "--json", ...r]],
      ["explain check", (r) => ["explain", "check", dir, "--json", ...r]],
      ["diff", (r) => ["diff", repo, "--base", "HEAD", "--plan", "--json", ...r]],
      ["changes", (r) => ["changes", repo, "--base", "HEAD", ...r]],
    ];
    await Promise.all([
      ...commands.map(async ([name, build]) => {
        const [unknownLong, missingLong, unknownShort, missingShort, legacy] = await Promise.all([
          ssot(build(["--precisification=nope"], "nope")),
          ssot(build(["--precisification="], "empty")),
          ssot(build(["--prec=nope"], "nope-short")),
          ssot(build(["--prec="], "empty-short")),
          ssot(build(["--reading=loose"], "legacy")),
        ]);
        ok(unknownLong.code === 2 && unknownLong.out.includes("loose") && unknownLong.out.includes("strict"), `${name} --precisification=nope exits 2 and lists precisifications:\n${unknownLong.out}`);
        ok(missingLong.code === 2, `${name} --precisification= exits 2:\n${missingLong.out}`);
        ok(unknownShort.code === 2 && unknownShort.out.includes("loose") && unknownShort.out.includes("strict"), `${name} --prec=nope exits 2 and lists precisifications:\n${unknownShort.out}`);
        ok(missingShort.code === 2, `${name} --prec= exits 2:\n${missingShort.out}`);
        ok(legacy.code === 2, `${name} --reading=loose exits 2:\n${legacy.out}`);
      }),
      ...commands.filter(([name]) => name !== "serve").map(async ([name, build]) => {
        const [spaced, inline, shortSpaced, shortInline] = await Promise.all([
          ssot(build(["--precisification", "loose"], "spaced")),
          ssot(build(["--precisification=loose"], "inline")),
          ssot(build(["--prec", "loose"], "short-spaced")),
          ssot(build(["--prec=loose"], "short-inline")),
        ]);
        const norm = (text: string, suffix: string): string => untimed(text.replaceAll(join(out, suffix), out));
        const baseOut = norm(spaced.stdout, "spaced");
        ok(spaced.code === inline.code && baseOut === norm(inline.stdout, "inline"), `${name} --precisification=loose equals --precisification loose:\n${spaced.out}\n----\n${inline.out}`);
        ok(spaced.code === shortSpaced.code && baseOut === norm(shortSpaced.stdout, "short-spaced"), `${name} --prec loose equals --precisification loose:\n${spaced.out}\n----\n${shortSpaced.out}`);
        ok(spaced.code === shortInline.code && baseOut === norm(shortInline.stdout, "short-inline"), `${name} --prec=loose equals --precisification loose:\n${spaced.out}\n----\n${shortInline.out}`);
        ok(!inline.out.includes("strict") || name === "changes", `${name} --precisification=loose scopes to loose:\n${inline.out}`);
      }),
      (async () => {
        const [twice, mixed] = await Promise.all([
          ssot(["check", dir, "--precisification=loose", "--precisification", "strict"]),
          ssot(["check", dir, "--precisification=loose", "--prec", "strict"]),
        ]);
        ok(twice.code === 2, `passing --precisification twice exits 2:\n${twice.out}`);
        ok(mixed.code === 2, `mixing --precisification and --prec exits 2:\n${mixed.out}`);
      })(),
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
  }
}

export const verifyReadingPaths = (): Promise<Verdict> => guarded(readingPaths);

interface ExplainItem {
  readonly module: string;
  readonly key: string;
  readonly location: string | null;
}

async function readingPaths(ok: Check): Promise<void> {
  const dir = twoReadings("paths");
  try {
    writeFileSync(join(dir, "contract/orphan@loose.vdmsl"), "-- orphan contract.\nmodule orphan\nexports all\ndefinitions\nend orphan\n");
    writeFileSync(join(dir, "requirements.md"), "# Requirements\n\n- REQ-1 Order amount must be greater than 1.\n  - all: structure\n");
    const api = readFileSync(join(dir, STRICT), "utf8");
    assert.ok(api.includes("\n  place(o : OrderId"));
    writeFileSync(join(dir, STRICT), api.replace("\n  place(o : OrderId", "\n  -- REQ-1\n  place(o : OrderId"));
    const all = await ssot(["check", dir]);
    ok(all.out.includes("contract/orphan@loose.vdmsl") && !all.out.includes("contract/orphan.vdmsl"), `orphan contract path restores to variant filename:\n${all.out}`);
    const reqIdx = all.out.split("\n").findIndex((l) => l.includes("[requirement/requirement.allocation]"));
    const reqBlock = all.out.split("\n").slice(reqIdx, reqIdx + 2).join("\n");
    ok(reqIdx >= 0 && reqBlock.includes("contract/shop.api@strict.vdmsl") && !all.out.includes("contract/shop.api.vdmsl"), `requirement.allocation message points to variant file:\n${reqBlock}`);

    rmSync(join(dir, "contract/orphan@loose.vdmsl"));
    const gen = await ssot(["gen", dir]);
    ok(gen.code === 0, `gen:\n${gen.out}`);
    const stale = join(dir, ".gen/contract@strict.qnt");
    writeFileSync(stale, `${readFileSync(stale, "utf8")}\n`);
    const fresh = await ssot(["check", dir, "--precisification", "strict"]);
    ok(fresh.out.includes("[gen/gen.stale]") && fresh.out.includes(".gen/contract@strict.qnt") && !fresh.out.includes(".gen/contract.qnt"), `gen.stale message points to variant file:\n${fresh.out}`);

    const text = await ssot(["explain", "check", dir, "--precisification", "strict"]);
    ok(text.out.includes("@ contract/shop.api@strict.vdmsl:") && !text.out.includes("contract/shop.api.vdmsl"), `explain check restores variant file location:\n${text.out.slice(0, 600)}`);
    const json = JSON.parse((await ssot(["explain", "check", dir, "--precisification", "strict", "--json"])).stdout) as { items: ExplainItem[] };
    const located = json.items.find((i) => i.module === "shop_api" && i.key === "module");
    ok(located?.location?.startsWith("contract/shop.api@strict.vdmsl:") === true, `explain check --json restores variant file location: ${JSON.stringify(located)}`);
    ok(!JSON.stringify(json).includes("contract/shop.api.vdmsl"), "explain check --json leaves no materialized paths");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function until(ready: () => boolean, ms: number, what: () => string): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ready()) return;
    await sleep(30);
  }
  assert.fail(`${ms} ms timeout waiting for: ${what()}`);
}

function collectStrings(value: unknown, into: string[]): void {
  if (typeof value === "string") into.push(value);
  else if (Array.isArray(value)) for (const item of value) collectStrings(item, into);
  else if (typeof value === "object" && value !== null) for (const item of Object.values(value)) collectStrings(item, into);
}

function pagePayload(html: string): string {
  const match = /<script type="application\/json" id="ssot-data">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(match !== null, "missing ssot-data script block");
  const strings: string[] = [];
  collectStrings(JSON.parse(match[1]!) as unknown, strings);
  return strings.join("\n");
}

export const verifyReadingServe = (): Promise<Verdict> => guarded(readingServe);

async function readingServe(ok: Check): Promise<void> {
  const root = realpathSync(scratchDir("ssot-reading-serve-"));
  const project = join(root, "project");
  const design = join(project, "design");
  mkdirSync(design, { recursive: true });
  git(project, ["init", "-q"]);
  seedReadings(design);
  const server = startSsotServe([design, "--lang", "zh", "--precisification", "strict"]);
  const text = (): string => server.output();
  const redraws = (): number => {
    const exit = server.exitCode();
    if (exit !== null) assert.fail(`ssot serve exited with ${exit}:\n${text()}`);
    return text().split("redrawn:").length - 1;
  };
  let code: number | null = null;
  try {
    const usage = await ssot(["serve", design]);
    ok(usage.code === 2 && usage.out.includes("loose") && usage.out.includes("strict"), `serve requires --precisification when precisifications exist:\n${usage.out}`);
    await until(() => redraws() >= 1, 180_000, text);
    ok(text().includes("html/ssot-design--strict") && text().includes(design), `serve page slug includes precisification and watches source design:\n${text()}`);
    const page = join(project, ".artideck", "artifacts", "html", "ssot-design--strict", "index.html");
    ok(existsSync(page), `expected ${page}`);
    ok(!existsSync(join(project, ".artideck", "artifacts", "html", "ssot-design")), "must not write plain page");
    const html = readFileSync(page, "utf8");
    const shown = pagePayload(html);
    ok(/amount\s*>\s*1\b/.test(shown) && !/amount\s*>\s*0\b/.test(shown), "page data contains strict pre amount > 1 without loose amount > 0");
    ok(html.includes("<title>SSoT · design @ strict</title>"), `page title includes design @ strict: ${/<title>[^<]*<\/title>/.exec(html)?.[0] ?? "missing <title>"}`);
    ok(html.includes("contract/shop.api@strict.vdmsl:") && !html.includes("contract/shop.api.vdmsl"), "page diagnostics and annotations restore strict variant path");
    const before = redraws();
    writeFileSync(join(design, STRICT), readFileSync(join(design, STRICT), "utf8").replace("pre amount > 1", "pre amount > 2"));
    await until(() => redraws() > before, 120_000, text);
    ok(/amount\s*>\s*2\b/.test(pagePayload(readFileSync(page, "utf8"))), "source variant edit triggers rematerialization and redraw with amount > 2");
  } finally {
    code = await server.stop("SIGINT");
    rmSync(root, { recursive: true, force: true });
  }
  ok(code === 0, `serve exits 0 on SIGINT:\n${text()}`);
}
