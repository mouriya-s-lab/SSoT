import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";

const BASE = join(import.meta.dirname, "..", "base");
const API = "contract/shop.api.vdmsl";

export interface Verdict {
  readonly ok: boolean;
  readonly line: string;
}

type Check = (condition: unknown, message: string) => void;

async function judged(passed: string, body: (check: Check) => Promise<void>): Promise<Verdict> {
  const failures: string[] = [];
  let checks = 0;
  const check: Check = (condition, message) => {
    if (condition) checks++;
    else failures.push(message);
  };
  try {
    await body(check);
  } catch (error) {
    failures.push(`uncaught exception: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  }
  return failures.length === 0 ? { ok: true, line: `${checks} assertions passed: ${passed}` } : { ok: false, line: failures.join("; ") };
}

interface Ran {
  readonly code: number;
  readonly out: string;
}

async function ssot(args: readonly string[]): Promise<Ran> {
  const r = await runSsot(args);
  return { code: r.code, out: r.out };
}

function design(prefix: string): string {
  const dir = realpathSync(scratchDir(`ssot-reading-${prefix}-`));
  cpSync(BASE, dir, { recursive: true });
  return dir;
}

function verdictLine(out: string): string {
  return out.trim().split("\n").at(-1) ?? "";
}

export async function verifyReadingLinks(): Promise<Verdict> {
  return judged("symlinks: dangling and directory symlinks are not followed and do not crash, loops do not duplicate, and file symlinks are read as regular files", async (check) => {
    const clean = design("links-clean");
    const linked = design("links");
    const outside = realpathSync(scratchDir("ssot-reading-links-outside-"));
    const strict = realpathSync(scratchDir("ssot-reading-links-strict-"));
    try {
      const cleanCheck = await ssot(["check", clean]);
      check(cleanCheck.code === 0, `check passes on clean design without symlinks:\n${cleanCheck.out}`);

      symlinkSync("user@host.1234", join(linked, ".#shop.api.vdmsl"));
      symlinkSync(".", join(linked, "self"));
      symlinkSync(".", join(linked, "contract/loop"));
      mkdirSync(join(outside, "nested"));
      writeFileSync(join(outside, "extra@ghost.vdmsl"), "module ghost\ndefinitions\nend ghost\n");
      writeFileSync(join(outside, "nested/more@phantom.vdmsl"), "module phantom\ndefinitions\nend phantom\n");
      symlinkSync(outside, join(linked, "contract/linked"));

      const gen = await ssot(["gen", linked]);
      check(gen.code === 0, `dangling, loop, and directory symlinks do not crash gen:\n${gen.out}`);
      const result = await ssot(["check", linked]);
      check(result.code === 0 && verdictLine(result.out) === verdictLine(cleanCheck.out), `dangling/loop/dir symlinks do not affect check verdict (${verdictLine(cleanCheck.out)}):\n${result.out}`);
      check(!result.out.includes("ghost") && !result.out.includes("phantom"), `variants inside symlinked directory do not define precisifications:\n${result.out}`);
      const ghost = await ssot(["check", linked, "--precisification", "ghost"]);
      check(ghost.code === 2, `variants inside symlinked directory cannot be selected with --precisification:\n${ghost.out}`);

      const api = readFileSync(join(linked, API), "utf8");
      const strictSource = join(strict, "strict-source.vdmsl");
      writeFileSync(strictSource, api.replace("pre amount > 0", "pre amount > 1"));
      symlinkSync(strictSource, join(linked, "contract/shop.api@strict.vdmsl"));
      writeFileSync(join(linked, "contract/shop.api@loose.vdmsl"), api);
      const both = await ssot(["check", linked]);
      const lines = both.out.split("\n");
      check(
        lines.some((l) => l.includes("strict") && l.includes("FAIL")) &&
          lines.some((l) => l.includes("loose") && l.includes("PASS")),
        `file symlink is read as precisification variant:\n${both.out}`,
      );
    } finally {
      for (const dir of [clean, linked, outside, strict]) rmSync(dir, { recursive: true, force: true });
    }
  });
}

const ASSETS: readonly string[] = ["logo@2x.png", "structure/icon@2x.png", "contract/diagram@1a.png", "theory/notes@draft.txt", "explain/readme@v1.md", ".gen/notes@v1.txt", "docs/spec@final.vdmsl"];

export async function verifyReadingAssets(): Promise<Verdict> {
  return judged("non-source @ filenames are preserved verbatim, do not define precisifications or report precisification.name, and status paths stay relative", async (check) => {
    const clean = design("assets-clean");
    const assets = design("assets");
    const malformed = design("assets-malformed");
    const explained = design("assets-explain");
    try {
      const cleanCheck = await ssot(["check", clean]);
      const cleanStatus = await ssot(["status", clean]);
      check(cleanCheck.code === 0, `check passes on design without @ files:\n${cleanCheck.out}`);

      for (const asset of ASSETS) {
        mkdirSync(join(assets, asset, ".."), { recursive: true });
        writeFileSync(join(assets, asset), "asset");
      }
      const gen = await ssot(["gen", assets]);
      check(gen.code === 0, `@ asset files do not break gen:\n${gen.out}`);
      check(readFileSync(join(assets, ".gen/notes@v1.txt"), "utf8") === "asset", "other @ files under .gen are preserved verbatim");
      const result = await ssot(["check", assets]);
      check(result.code === 0 && verdictLine(result.out) === verdictLine(cleanCheck.out), `@ asset files do not affect check (${verdictLine(cleanCheck.out)}):\n${result.out}`);
      check(!result.out.includes("precisification.name") && !result.out.includes("2x") && !result.out.includes("draft"), `@ asset files do not report precisification.name or define precisifications:\n${result.out}`);
      const status = await ssot(["status", assets]);
      check(status.code === 0 && status.out === cleanStatus.out, `@ asset files do not affect status:\n${status.out}`);

      const api = readFileSync(join(assets, API), "utf8");
      writeFileSync(join(assets, "contract/shop.api@strict.vdmsl"), api.replace("pre amount > 0", "pre amount > 1"));
      writeFileSync(join(assets, "contract/shop.api@loose.vdmsl"), api);
      const readings = await ssot(["check", assets]);
      const readingLines = readings.out.split("\n");
      check(
        readingLines.some((l) => l.includes("strict") && l.includes("FAIL")) &&
          readingLines.some((l) => l.includes("loose") && l.includes("PASS")),
        `precisification set comes only from design source variants:\n${readings.out}`,
      );
      check(!readings.out.includes("precisification.name"), `@ asset files do not report precisification.name when precisifications exist:\n${readings.out}`);

      writeFileSync(join(malformed, "contract/x@1a.vdmsl"), "-- malformed variant filename\n");
      const bad = await ssot(["check", malformed]);
      check(bad.code === 1 && bad.out.includes(`error [precisification/precisification.name] global @ ${malformed}/contract/x@1a.vdmsl:1:1`), `malformed design source filename reports precisification.name:\n${bad.out}`);

      writeFileSync(join(explained, "logo@2x.png"), "asset");
      mkdirSync(join(explained, "explain/contract"), { recursive: true });
      writeFileSync(join(explained, "explain/contract/shop_api@1a.json"), "{}");
      const located = await ssot(["status", explained]);
      const frontier = JSON.parse(located.out.split("\n").find((l) => l.startsWith("{")) ?? "null") as { kind: string; reason: string } | null;
      check(frontier !== null && frontier.kind === "frontier" && frontier.reason.startsWith("precisification.name: ") && frontier.reason.endsWith(" @ explain/contract/shop_api@1a.json:1"), `status reason path is relative to design dir: ${located.out}`);
    } finally {
      for (const dir of [clean, assets, malformed, explained]) rmSync(dir, { recursive: true, force: true });
    }
  });
}

const FLOW = "behavior/flow.qnt";

export async function verifyReadingNameClash(): Promise<Verdict> {
  return judged("case-insensitive or slug-colliding precisification names report precisification.name without crashing", async (check) => {
    const pairs: readonly { readonly contract: string; readonly behavior: string; readonly why: string }[] = [
      { contract: "A", behavior: "a", why: "A" },
      { contract: "a_b", behavior: "a__b", why: "a-b" },
    ];
    for (const pair of pairs) {
      const dir = design(`clash-${pair.contract}`);
      try {
        writeFileSync(join(dir, `contract/shop.api@${pair.contract}.vdmsl`), readFileSync(join(dir, API), "utf8"));
        writeFileSync(join(dir, `behavior/flow@${pair.behavior}.qnt`), readFileSync(join(dir, FLOW), "utf8"));
        const result = await ssot(["check", dir]);
        check(result.code === 1 && result.out.includes("error [precisification/precisification.name] global @ ") && result.out.includes(pair.why), `${pair.contract} vs ${pair.behavior}: check reports precisification.name (${pair.why}) and exits 1:\n${result.out}`);
        check(!result.out.includes("EEXIST") && !result.out.includes("\n      at "), `${pair.contract} vs ${pair.behavior}: check does not crash:\n${result.out}`);
        const gen = await ssot(["gen", dir]);
        check(gen.code === 1 && gen.out.includes("[precisification/precisification.name]"), `${pair.contract} vs ${pair.behavior}: gen reports precisification.name and refuses to generate:\n${gen.out}`);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });
}

const STRICT = "contract/shop.api@strict.vdmsl";
const LOOSE = "contract/shop.api@loose.vdmsl";

function seedReadings(dir: string): void {
  const api = readFileSync(join(dir, API), "utf8");
  writeFileSync(join(dir, STRICT), api.replace("pre amount > 0", "pre amount > 1"));
  writeFileSync(join(dir, LOOSE), api);
}

export async function verifyReadingGenPrune(): Promise<Verdict> {
  return judged("gen without precisifications prunes stale .gen precisification variants, preserves unrelated files, and matches clean gen output verbatim", async (check) => {
    const clean = design("gen-prune-clean");
    const dir = design("gen-prune");
    try {
      const cleanGen = await ssot(["gen", clean]);
      check(cleanGen.code === 0, `gen succeeds on design without variants:\n${cleanGen.out}`);

      seedReadings(dir);
      const both = await ssot(["gen", dir]);
      check(both.code === 0 && readdirSync(join(dir, ".gen")).sort().join(",") === "contract@loose.qnt,contract@strict.qnt,structure@loose.json,structure@strict.json", `both precisifications write .gen variants: ${readdirSync(join(dir, ".gen")).join(",")}`);
      writeFileSync(join(dir, ".gen/notes@v1.txt"), "keep");
      writeFileSync(join(dir, ".gen/contract@1a.qnt"), "keep");
      rmSync(join(dir, STRICT));
      rmSync(join(dir, LOOSE));

      const regen = await ssot(["gen", dir]);
      const left = readdirSync(join(dir, ".gen")).sort().join(",");
      check(regen.code === 0 && left === "contract.qnt,contract@1a.qnt,notes@v1.txt,structure.json", `gen deletes stale .gen/contract@*.qnt and .gen/structure@*.json while keeping other files: ${left}\n${regen.out}`);
      check(regen.out.replaceAll(dir, "D") === cleanGen.out.replaceAll(clean, "D"), `gen output matches clean run verbatim:\n${regen.out}\n---\n${cleanGen.out}`);
      const result = await ssot(["check", dir]);
      check(result.code === 0 && !result.out.includes("gen.stale"), `check passes after gen prunes stale precisification files:\n${result.out}`);
    } finally {
      for (const path of [clean, dir]) rmSync(path, { recursive: true, force: true });
    }
  });
}

const EXTRA = `module extra
exports
  functions
    dbl : nat -> nat
definitions
functions
  dbl : nat -> nat
  dbl(n) == n + n;
end extra
`;

function helper(inc: string): string {
  return `module helper
exports
  functions
    ${inc} : nat -> nat;
    dec : nat -> nat
definitions
functions
  ${inc} : nat -> nat
  ${inc}(n) == n + 1;
  dec : nat -> nat
  dec(n) == n;
end helper
`;
}

interface ExplainReport {
  readonly items: readonly { readonly module: string; readonly key: string; readonly status: string }[];
}

async function writeExplain(dir: string, reading: string, module: string, patch: Readonly<Record<string, unknown>>): Promise<Ran> {
  const file = join(dir, "..", `${dir.split("/").at(-1)}-${module}-patch.json`);
  writeFileSync(file, JSON.stringify(patch));
  try {
    return await ssot(["explain", "write", dir, "--lang", "zh", "--precisification", reading, "theory", module, "--file", file]);
  } finally {
    rmSync(file);
  }
}

export async function verifyReadingExplainPrune(): Promise<Verdict> {
  return judged("explain prune --precisification cleans only files read by that precisification and preserves shared annotations used elsewhere", async (check) => {
    const dir = design("explain-prune");
    try {
      seedReadings(dir);
      mkdirSync(join(dir, "theory"), { recursive: true });
      writeFileSync(join(dir, "theory/extra.vdmsl"), EXTRA);
      writeFileSync(join(dir, "theory/helper.vdmsl"), helper("inc"));
      const wroteExtra = await writeExplain(dir, "loose", "extra", { module: { title: "额外", summary: "额外函数" } });
      const wroteHelper = await writeExplain(dir, "loose", "helper", { "fn:inc": { title: "加一", description: "加一说明" } });
      check(wroteExtra.code === 0 && wroteHelper.code === 0, `shared carrier writes shared explain file:\n${wroteExtra.out}\n${wroteHelper.out}`);
      check(existsSync(join(dir, "explain/theory/extra.json")) && existsSync(join(dir, "explain/theory/helper.json")), "shared explain files written");

      renameSync(join(dir, "theory/extra.vdmsl"), join(dir, "theory/extra@loose.vdmsl"));
      writeFileSync(join(dir, "theory/helper@strict.vdmsl"), helper("inc2"));

      const prune = await ssot(["explain", "prune", dir, "--lang", "zh", "--precisification", "strict"]);
      check(prune.code === 0, `prune --precisification strict succeeds:\n${prune.out}`);
      check(existsSync(join(dir, "explain/theory/extra.json")), `strict prune preserves shared extra.json used by loose:\n${prune.out}`);
      check(existsSync(join(dir, "explain/theory/helper.json")), `strict prune preserves shared helper.json used by loose:\n${prune.out}`);
      const loose = await ssot(["explain", "check", dir, "--lang", "zh", "--precisification", "loose", "--json"]);
      const report = JSON.parse(loose.out) as ExplainReport;
      check(report.items.some((i) => i.module === "extra" && i.key === "module" && i.status === "fresh"), `extra stays fresh under loose:\n${loose.out.slice(0, 600)}`);
      check(report.items.some((i) => i.module === "helper" && i.key === "fn:inc" && i.status === "fresh"), `helper fn:inc stays fresh under loose:\n${loose.out.slice(0, 600)}`);

      writeFileSync(join(dir, "explain/theory/ghost.json"), readFileSync(join(dir, "explain/theory/extra.json"), "utf8").replace(/extra/g, "ghost"));
      const ghost = await ssot(["explain", "prune", dir, "--lang", "zh", "--precisification", "strict"]);
      check(ghost.code === 0 && !existsSync(join(dir, "explain/theory/ghost.json")) && existsSync(join(dir, "explain/theory/extra.json")), `prune deletes shared explain file with no carrier in any precisification:\n${ghost.out}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

export async function verifyReadingExplainWrite(): Promise<Verdict> {
  return judged("explain write --precisification updates existing @R.json without overwriting shared annotations or deleting files", async (check) => {
    const dir = design("explain-write");
    try {
      seedReadings(dir);
      mkdirSync(join(dir, "theory"), { recursive: true });
      writeFileSync(join(dir, "theory/helper.vdmsl"), helper("inc"));
      writeFileSync(join(dir, "theory/helper@loose.vdmsl"), helper("inc"));
      const looseOnly = await writeExplain(dir, "loose", "helper", { module: { title: "LOOSE-ONLY", summary: "只在 loose" } });
      check(looseOnly.code === 0 && existsSync(join(dir, "explain/theory/helper@loose.json")), `variant carrier writes helper@loose.json:\n${looseOnly.out}`);
      rmSync(join(dir, "theory/helper@loose.vdmsl"));

      const shared = await writeExplain(dir, "strict", "helper", { module: { title: "SHARED", summary: "共享" } });
      check(shared.code === 0 && existsSync(join(dir, "explain/theory/helper.json")), `shared carrier without @strict.json writes shared helper.json:\n${shared.out}`);
      const sharedText = readFileSync(join(dir, "explain/theory/helper.json"), "utf8");
      const looseText = readFileSync(join(dir, "explain/theory/helper@loose.json"), "utf8");

      const again = await writeExplain(dir, "loose", "helper", { "fn:dec": { title: "减", description: "减说明" } });
      check(again.code === 0 && again.out.includes(`${dir}/explain/theory/helper@loose.json`), `existing @loose.json is updated in place:\n${again.out}`);
      check(existsSync(join(dir, "explain/theory/helper@loose.json")), "write does not delete helper@loose.json");
      const mergedLoose = readFileSync(join(dir, "explain/theory/helper@loose.json"), "utf8");
      check(mergedLoose.includes("LOOSE-ONLY") && mergedLoose.includes("fn:dec") && mergedLoose !== looseText, `@loose.json preserves LOOSE-ONLY and merges new entry:\n${mergedLoose}`);
      check(readFileSync(join(dir, "explain/theory/helper.json"), "utf8") === sharedText, "loose write does not modify shared helper.json");
      check(!sharedText.includes("LOOSE-ONLY"), "shared helper.json does not contain loose-only content");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
