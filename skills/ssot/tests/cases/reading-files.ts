import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = join(import.meta.dir, "..", "base");
const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");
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
    failures.push(`未捕获的异常：${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  }
  return failures.length === 0 ? { ok: true, line: `${checks} 项${passed}` } : { ok: false, line: failures.join("；") };
}

interface Ran {
  readonly code: number;
  readonly out: string;
}

async function ssot(args: readonly string[]): Promise<Ran> {
  const p = Bun.spawn(["bun", SSOT, ...args], { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { code, out: out + err };
}

function design(prefix: string): string {
  const dir = realpathSync(mkdtempSync(`/tmp/ssot-reading-${prefix}-`));
  cpSync(BASE, dir, { recursive: true });
  return dir;
}

function verdictLine(out: string): string {
  return out.trim().split("\n").at(-1) ?? "";
}

export async function verifyReadingLinks(): Promise<Verdict> {
  return judged("符号链接：悬空链接与目录链接不跟随不崩溃、链接环不重复、指向普通文件的链接按文件读取断言通过", async (check) => {
    const clean = design("links-clean");
    const linked = design("links");
    const outside = realpathSync(mkdtempSync("/tmp/ssot-reading-links-outside-"));
    const strict = realpathSync(mkdtempSync("/tmp/ssot-reading-links-strict-"));
    try {
      const cleanCheck = await ssot(["check", clean]);
      check(cleanCheck.code === 0, `没有链接的设计 check 通过：\n${cleanCheck.out}`);

      symlinkSync("user@host.1234", join(linked, ".#shop.api.vdmsl"));
      symlinkSync(".", join(linked, "self"));
      symlinkSync(".", join(linked, "contract/loop"));
      mkdirSync(join(outside, "nested"));
      writeFileSync(join(outside, "extra@ghost.vdmsl"), "module ghost\ndefinitions\nend ghost\n");
      writeFileSync(join(outside, "nested/more@phantom.vdmsl"), "module phantom\ndefinitions\nend phantom\n");
      symlinkSync(outside, join(linked, "contract/linked"));

      const gen = await ssot(["gen", linked]);
      check(gen.code === 0, `悬空链接、链接环与目录链接不让 gen 崩溃：\n${gen.out}`);
      const result = await ssot(["check", linked]);
      check(result.code === 0 && verdictLine(result.out) === verdictLine(cleanCheck.out), `悬空链接、链接环与目录链接不影响 check 的结论（${verdictLine(cleanCheck.out)}）：\n${result.out}`);
      check(!result.out.includes("解释 "), `目录链接里的变体文件不构成解释：\n${result.out}`);
      const ghost = await ssot(["check", linked, "--reading", "ghost"]);
      check(ghost.code === 2 && ghost.out.includes("设计没有任何解释"), `目录链接里的变体文件名不定义解释：\n${ghost.out}`);

      const api = readFileSync(join(linked, API), "utf8");
      const strictSource = join(strict, "strict-source.vdmsl");
      writeFileSync(strictSource, api.replace("pre amount > 0", "pre amount > 1"));
      symlinkSync(strictSource, join(linked, "contract/shop.api@strict.vdmsl"));
      writeFileSync(join(linked, "contract/shop.api@loose.vdmsl"), api);
      const both = await ssot(["check", linked]);
      check(both.out.includes("\n解释 strict：FAIL 全量：1 个错误，") && both.out.includes("\n解释 loose：PASS 全量：0 个错误，"), `指向普通文件的链接按文件读取并构成变体：\n${both.out}`);
    } finally {
      for (const dir of [clean, linked, outside, strict]) rmSync(dir, { recursive: true, force: true });
    }
  });
}

const ASSETS: readonly string[] = ["logo@2x.png", "structure/icon@2x.png", "contract/diagram@1a.png", "theory/notes@draft.txt", "explain/readme@v1.md", ".gen/notes@v1.txt", "docs/spec@final.vdmsl"];

export async function verifyReadingAssets(): Promise<Verdict> {
  return judged("设计源文件以外的 @ 文件名：原样保留、不定义解释、不报 reading.name、status 路径相对设计目录断言通过", async (check) => {
    const clean = design("assets-clean");
    const assets = design("assets");
    const malformed = design("assets-malformed");
    const explained = design("assets-explain");
    try {
      const cleanCheck = await ssot(["check", clean]);
      const cleanStatus = await ssot(["status", clean]);
      check(cleanCheck.code === 0, `没有 @ 文件的设计 check 通过：\n${cleanCheck.out}`);

      for (const asset of ASSETS) {
        mkdirSync(join(assets, asset, ".."), { recursive: true });
        writeFileSync(join(assets, asset), "asset");
      }
      const gen = await ssot(["gen", assets]);
      check(gen.code === 0, `@ 资源文件不让 gen 失败：\n${gen.out}`);
      check(readFileSync(join(assets, ".gen/notes@v1.txt"), "utf8") === "asset", ".gen 下名字含 @ 的其他文件原样保留");
      const result = await ssot(["check", assets]);
      check(result.code === 0 && verdictLine(result.out) === verdictLine(cleanCheck.out), `@ 资源文件不影响 check（${verdictLine(cleanCheck.out)}）：\n${result.out}`);
      check(!result.out.includes("reading.name") && !result.out.includes("解释 "), `@ 资源文件不报 reading.name、不定义解释：\n${result.out}`);
      const status = await ssot(["status", assets]);
      check(status.code === 0 && status.out === cleanStatus.out, `@ 资源文件不影响 status：\n${status.out}`);

      const api = readFileSync(join(assets, API), "utf8");
      writeFileSync(join(assets, "contract/shop.api@strict.vdmsl"), api.replace("pre amount > 0", "pre amount > 1"));
      writeFileSync(join(assets, "contract/shop.api@loose.vdmsl"), api);
      const readings = await ssot(["check", assets]);
      check(readings.out.includes("\n解释 strict：FAIL 全量：1 个错误，") && readings.out.includes("\n解释 loose：PASS 全量：0 个错误，"), `解释集合只来自设计源文件的变体：\n${readings.out}`);
      check(!readings.out.includes("reading.name"), `有解释时 @ 资源文件同样不报 reading.name：\n${readings.out}`);

      writeFileSync(join(malformed, "contract/x@1a.vdmsl"), "-- 不合格式的变体文件名\n");
      const bad = await ssot(["check", malformed]);
      check(bad.code === 1 && bad.out.includes(`error [reading/reading.name] global @ ${malformed}/contract/x@1a.vdmsl:1:1`), `设计源文件的不合格式文件名仍报 reading.name：\n${bad.out}`);

      writeFileSync(join(explained, "logo@2x.png"), "asset");
      mkdirSync(join(explained, "explain/contract"), { recursive: true });
      writeFileSync(join(explained, "explain/contract/shop_api@1a.json"), "{}");
      const located = await ssot(["status", explained]);
      const frontier = JSON.parse(located.out.split("\n").find((l) => l.startsWith("{")) ?? "null") as { reason: string } | null;
      check(frontier !== null && frontier.reason.startsWith("reading.name: ") && frontier.reason.endsWith(" @ explain/contract/shop_api@1a.json:1"), `status 的 reason 位置相对设计目录：${located.out}`);
    } finally {
      for (const dir of [clean, assets, malformed, explained]) rmSync(dir, { recursive: true, force: true });
    }
  });
}

const FLOW = "behavior/flow.qnt";

export async function verifyReadingNameClash(): Promise<Verdict> {
  return judged("解释名只差大小写或 serve 页面 slug 相同：报 reading.name、check 与 gen 不崩溃断言通过", async (check) => {
    const pairs: readonly { readonly contract: string; readonly behavior: string; readonly why: string }[] = [
      { contract: "A", behavior: "a", why: "只差大小写" },
      { contract: "a_b", behavior: "a__b", why: `写成同一个 slug "a-b"` },
    ];
    for (const pair of pairs) {
      const dir = design(`clash-${pair.contract}`);
      try {
        writeFileSync(join(dir, `contract/shop.api@${pair.contract}.vdmsl`), readFileSync(join(dir, API), "utf8"));
        writeFileSync(join(dir, `behavior/flow@${pair.behavior}.qnt`), readFileSync(join(dir, FLOW), "utf8"));
        const result = await ssot(["check", dir]);
        check(result.code === 1 && result.out.includes("error [reading/reading.name] global @ ") && result.out.includes(pair.why), `${pair.contract} 与 ${pair.behavior}：check 报 reading.name（${pair.why}）并以 1 退出：\n${result.out}`);
        check(!result.out.includes("EEXIST") && !result.out.includes("\n      at "), `${pair.contract} 与 ${pair.behavior}：check 不崩溃：\n${result.out}`);
        const gen = await ssot(["gen", dir]);
        check(gen.code === 1 && gen.out.includes("[reading/reading.name]") && gen.out.includes("未生成"), `${pair.contract} 与 ${pair.behavior}：gen 报 reading.name 并拒绝生成：\n${gen.out}`);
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
  return judged("没有解释的 gen 删除陈旧的 .gen 解释变体、保留无关文件、输出与无陈旧文件时逐字相同断言通过", async (check) => {
    const clean = design("gen-prune-clean");
    const dir = design("gen-prune");
    try {
      const cleanGen = await ssot(["gen", clean]);
      check(cleanGen.code === 0, `没有变体的设计 gen 成功：\n${cleanGen.out}`);

      seedReadings(dir);
      const both = await ssot(["gen", dir]);
      check(both.code === 0 && readdirSync(join(dir, ".gen")).sort().join(",") === "contract@loose.qnt,contract@strict.qnt,structure@loose.json,structure@strict.json", `两个解释各写 .gen 变体：${readdirSync(join(dir, ".gen")).join(",")}`);
      writeFileSync(join(dir, ".gen/notes@v1.txt"), "keep");
      writeFileSync(join(dir, ".gen/contract@1a.qnt"), "keep");
      rmSync(join(dir, STRICT));
      rmSync(join(dir, LOOSE));

      const regen = await ssot(["gen", dir]);
      const left = readdirSync(join(dir, ".gen")).sort().join(",");
      check(regen.code === 0 && left === "contract.qnt,contract@1a.qnt,notes@v1.txt,structure.json", `解释消失后 gen 删除陈旧的 .gen/contract@*.qnt 与 .gen/structure@*.json，保留其他文件：${left}\n${regen.out}`);
      check(regen.out.replaceAll(dir, "D") === cleanGen.out.replaceAll(clean, "D"), `gen 的输出与没有陈旧文件时逐字相同：\n${regen.out}\n---\n${cleanGen.out}`);
      const result = await ssot(["check", dir]);
      check(result.code === 0 && !result.out.includes("gen.fresh"), `清理后 check 通过：\n${result.out}`);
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
    return await ssot(["explain", "write", dir, "--reading", reading, "vdm", module, "--file", file]);
  } finally {
    rmSync(file);
  }
}

export async function verifyReadingExplainPrune(): Promise<Verdict> {
  return judged("explain prune --reading 只清理本解释读到的文件、共享讲解在其他解释有载体时保留断言通过", async (check) => {
    const dir = design("explain-prune");
    try {
      seedReadings(dir);
      mkdirSync(join(dir, "theory"), { recursive: true });
      writeFileSync(join(dir, "theory/extra.vdmsl"), EXTRA);
      writeFileSync(join(dir, "theory/helper.vdmsl"), helper("inc"));
      const wroteExtra = await writeExplain(dir, "loose", "extra", { module: { title: "额外", summary: "额外函数" } });
      const wroteHelper = await writeExplain(dir, "loose", "helper", { "fn:inc": { title: "加一", description: "加一说明" } });
      check(wroteExtra.code === 0 && wroteHelper.code === 0, `载体是共享文件的模块写成共享讲解：\n${wroteExtra.out}\n${wroteHelper.out}`);
      check(existsSync(join(dir, "explain/theory/extra.json")) && existsSync(join(dir, "explain/theory/helper.json")), "共享讲解文件已写出");

      renameSync(join(dir, "theory/extra.vdmsl"), join(dir, "theory/extra@loose.vdmsl"));
      writeFileSync(join(dir, "theory/helper@strict.vdmsl"), helper("inc2"));

      const prune = await ssot(["explain", "prune", dir, "--reading", "strict"]);
      check(prune.code === 0, `prune --reading strict 成功：\n${prune.out}`);
      check(existsSync(join(dir, "explain/theory/extra.json")), `只在 loose 有载体的模块，strict 的 prune 不删除共享的 extra.json：\n${prune.out}`);
      check(existsSync(join(dir, "explain/theory/helper.json")), `strict 把 inc 改名后，strict 的 prune 不删除 loose 仍在用的 helper.json：\n${prune.out}`);
      const loose = await ssot(["explain", "check", dir, "--reading", "loose", "--json"]);
      const report = JSON.parse(loose.out) as ExplainReport;
      check(report.items.some((i) => i.module === "extra" && i.key === "module" && i.status === "fresh"), `loose 下 extra 的讲解仍然 fresh：\n${loose.out.slice(0, 600)}`);
      check(report.items.some((i) => i.module === "helper" && i.key === "fn:inc" && i.status === "fresh"), `loose 下 helper 的 fn:inc 讲解仍然 fresh：\n${loose.out.slice(0, 600)}`);

      writeFileSync(join(dir, "explain/theory/ghost.json"), readFileSync(join(dir, "explain/theory/extra.json"), "utf8").replace(/extra/g, "ghost"));
      const ghost = await ssot(["explain", "prune", dir, "--reading", "strict"]);
      check(ghost.code === 0 && !existsSync(join(dir, "explain/theory/ghost.json")) && existsSync(join(dir, "explain/theory/extra.json")), `没有任何解释有载体的共享讲解文件才被删除：\n${ghost.out}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

export async function verifyReadingExplainWrite(): Promise<Verdict> {
  return judged("explain write --reading 在 @R.json 已存在时写回它、不覆盖共享讲解、不删除任何讲解文件断言通过", async (check) => {
    const dir = design("explain-write");
    try {
      seedReadings(dir);
      mkdirSync(join(dir, "theory"), { recursive: true });
      writeFileSync(join(dir, "theory/helper.vdmsl"), helper("inc"));
      writeFileSync(join(dir, "theory/helper@loose.vdmsl"), helper("inc"));
      const looseOnly = await writeExplain(dir, "loose", "helper", { module: { title: "LOOSE-ONLY", summary: "只在 loose" } });
      check(looseOnly.code === 0 && existsSync(join(dir, "explain/theory/helper@loose.json")), `载体来自变体时写 helper@loose.json：\n${looseOnly.out}`);
      rmSync(join(dir, "theory/helper@loose.vdmsl"));

      const shared = await writeExplain(dir, "strict", "helper", { module: { title: "SHARED", summary: "共享" } });
      check(shared.code === 0 && existsSync(join(dir, "explain/theory/helper.json")), `载体共享、没有 @strict.json 时写共享的 helper.json：\n${shared.out}`);
      const sharedText = readFileSync(join(dir, "explain/theory/helper.json"), "utf8");
      const looseText = readFileSync(join(dir, "explain/theory/helper@loose.json"), "utf8");

      const again = await writeExplain(dir, "loose", "helper", { "fn:dec": { title: "减", description: "减说明" } });
      check(again.code === 0 && again.out.includes(`${dir}/explain/theory/helper@loose.json`), `@loose.json 已存在（loose 读到的就是它）时写回它：\n${again.out}`);
      check(existsSync(join(dir, "explain/theory/helper@loose.json")), "写入不删除 helper@loose.json");
      const mergedLoose = readFileSync(join(dir, "explain/theory/helper@loose.json"), "utf8");
      check(mergedLoose.includes("LOOSE-ONLY") && mergedLoose.includes("fn:dec") && mergedLoose !== looseText, `@loose.json 保留原有的 LOOSE-ONLY 并加入新讲解：\n${mergedLoose}`);
      check(readFileSync(join(dir, "explain/theory/helper.json"), "utf8") === sharedText, "loose 的写入不改动共享的 helper.json");
      check(!sharedText.includes("LOOSE-ONLY"), "共享的 helper.json 里没有 loose 专属内容");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
