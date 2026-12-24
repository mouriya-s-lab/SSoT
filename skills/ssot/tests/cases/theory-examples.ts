import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { type ExampleOperation, type ExampleValue, contractExamples } from "../../scripts/src/explore/vdm";
import { format } from "../../scripts/src/diag";
import { acquireSharedBrowser, loadDiagramTools } from "../../scripts/src/install";
import { projectExamples } from "../../scripts/src/render/examples";
import { buildSite } from "../../scripts/src/site";
import { projectViewer } from "../../scripts/src/viewer";
import type { WorkbenchContract, WorkbenchContractOp, WorkbenchExamplePreview } from "../../scripts/src/viewer/types";
import { runSsot, startSsotServe } from "../cli-exec";
import { admitted } from "../admission";
import { scratchDir } from "../git-scratch";
import { type Verdict, type VerifyCase, counted, guarded } from "../verdict";

const BASE = join(import.meta.dir, "..", "base");
const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

const FN_THEORY = `module fn_theory
exports
  types Id
  functions
    double : nat -> nat;
    pick : set of Id +> Id;
    halve : nat +> nat;
    pending : nat -> nat;
    applyTwice : (nat -> nat) * nat -> nat;
    law_double : nat +> bool
definitions
types
  Id = token
functions
  double : nat -> nat
  double(n) == n + n;

  pick(s : set of Id) r : Id
  pre s <> {}
  post r in set s;

  halve(n : nat) r : nat
  pre n mod 2 = 0
  post r + r = n;

  pending : nat -> nat
  pending(n) == is not yet specified;

  applyTwice : (nat -> nat) * nat -> nat
  applyTwice(f, n) == f(f(n));

  law_double : nat +> bool
  law_double(n) == double(n) = n * 2
  post RESULT
end fn_theory
`;

interface EmbeddedDiagram {
  readonly id: string;
  readonly parent: string | null;
}

async function until(ready: () => boolean, ms: number, what: string): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ready()) return;
    await Bun.sleep(30);
  }
  assert.fail(`${ms} ms 内没有等到：${what}`);
}

async function collect(stream: ReadableStream<Uint8Array>, into: string[]): Promise<void> {
  const decoder = new TextDecoder();
  for await (const chunk of stream) into.push(decoder.decode(chunk, { stream: true }));
}

export const verifyTheoryExamples = (): Promise<Verdict> => counted(theoryBoardChecks);

async function theoryBoardChecks(): Promise<number> {
  let checks = 0;
  const root = scratchDir("ssot-theory-examples-");
  const project = join(root, "project"), design = join(project, "design"), out = join(root, "render");
  mkdirSync(project);
  Bun.spawnSync(["git", "init", "-q", project], { env: GIT_ENV });
  cpSync(BASE, design, { recursive: true });
  mkdirSync(join(design, "theory"));
  writeFileSync(join(design, "theory", "fn_theory.vdmsl"), FN_THEORY);
  try {
    const gen = await runSsot(["gen", design]);
    assert.equal(gen.code, 0, gen.out);
    const server = startSsotServe([design]);
    const text = (): string => server.output();
    const indexPath = join(project, ".artideck", "artifacts", "html", "ssot-design", "index.html");
    try {
      const [render] = await Promise.all([
        runSsot(["render", design, "--out", out]),
        until(() => {
          const code = server.exitCode();
          if (code !== null) assert.fail(`ssot serve 以 ${code} 退出：\n${text()}`);
          return text().includes("已重画：");
        }, 180_000, `ssot serve 第一次重画：\n${text()}`),
      ]);
      const listing = render.stdout;
      assert.equal(render.code, 0, render.out);
      const ids = listing.trim().split("\n").map((line) => line.split("\t")[1]);
      assert.deepEqual(ids, ["index", "shopLayer", "deployed"], `render 只导出 C4 视图：${ids.join(", ")}`);
      const png = join(out, "index.png");
      assert.ok(existsSync(png) && statSync(png).size > 0, "导出 index.png");
      assert.equal(existsSync(join(out, "examples-fn_theory.png")), false, "render 不导出下层 examples PNG");
      checks += 3;
      const servedSite = embeddedSite(indexPath);
      const board = servedSite.diagrams.find((d) => d.id === "examples:fn_theory");
      assert.ok(board !== undefined && board.parent === "theory:fn_theory", "函数举例页挂在理论代数页之下");
      assert.ok(servedSite.diagrams.some((d) => d.id === "theory:fn_theory"), "包含通用规则页入口");
      const doubleEx = previewOf(servedSite, "fn_theory", "double");
      assert.ok(doubleEx.mode === "explicit" && callsOf(doubleEx).includes("double(1)") && resultsOf(doubleEx, "double(1)").includes("2"), "固定计算规则给出计算结果");
      const pickEx = previewOf(servedSite, "fn_theory", "pick");
      assert.ok(
        callsOf(pickEx).some((call) => call.includes("i1") && call.includes("i2")) &&
          pickEx.allowedCases.some((c) => (c.note ?? "").includes("规则允许以上 2 种结果任选其一，不规定具体选哪个")),
        "隐式计算规则列出全部允许结果并注明不规定具体选哪个",
      );
      const halveEx = previewOf(servedSite, "fn_theory", "halve");
      assert.ok(halveEx.refusals.some((r) => (r.counterexample ?? "").includes("执行 halve(1)")), "pre 配它拒绝的最小输入");
      assert.ok(halveEx.wrongs.some((w) => (w.counterexample ?? "").includes("执行 halve(0)")), "隐式计算规则 post 配它排除的最近错误结果");
      assert.equal(operationOf(servedSite, "fn_theory", "pending").examples?.skipped, "具体计算过程尚未约定，暂无可计算的示例结果");
      assert.match(operationOf(servedSite, "fn_theory", "applyTwice").examples?.skipped ?? "", /数据类型 .*暂不支持自动生成示例/);
      assert.equal(operationOf(servedSite, "fn_theory", "law_double").isLaw, true);
      assert.equal(operationOf(servedSite, "fn_theory", "law_double").examples, null);
      checks += 10;

      const shared = process.env.SSOT_SHARE_BROWSER === "1";
      const browser = shared ? await acquireSharedBrowser() : await (await loadDiagramTools()).chromium.launch();
      try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
        try {
          const errors: string[] = [];
          page.on("pageerror", (err) => errors.push(err.message));
          await page.goto(`${pathToFileURL(indexPath).href}#/theory%3Afn_theory`, { waitUntil: "domcontentloaded" });
          const drill = page.locator('#sheet-host .drill-card[data-open="examples:fn_theory"]');
          await drill.first().waitFor();
          await drill.first().click();
          await page.waitForFunction(() => location.hash === "#/examples%3Afn_theory");
          await page.waitForFunction(() => (document.getElementById("sheet-host")?.textContent ?? "").includes("不规定具体选哪个"));
          const sheet = await page.locator("#sheet-host").innerText();
          assert.ok(sheet.includes("计算示例") && sheet.includes("固定计算规则：结果由输入唯一确定") && sheet.includes("未生成示例：具体计算过程尚未约定"), sheet);
          assert.ok(!sheet.includes("law_double"), "交互页的计算示例不含 law_*");
          await page.locator('#sheet-host [data-open="theory:fn_theory"]').first().click();
          await page.waitForFunction(() => location.hash === "#/theory%3Afn_theory");
          await page.goto(`${pathToFileURL(indexPath).href}#/examples%3Afn_theory`, { waitUntil: "domcontentloaded" });
          await page.waitForFunction(() => (document.getElementById("sheet-host")?.textContent ?? "").includes("不规定具体选哪个"));
          assert.deepEqual(errors, [], `浏览页面不应产生运行时脚本错误：${errors.join("; ")}`);
          checks += 4;
        } finally {
          await page.close();
        }
      } finally {
        if (!shared) await browser.close();
      }
    } finally {
      await server.stop();
    }
    return checks;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

interface EmbeddedSite {
  readonly diagrams: readonly EmbeddedDiagram[];
  readonly workbench: { readonly contracts: Readonly<Record<string, WorkbenchContract>> };
}

interface Served {
  readonly indexPath: string;
  readonly site: EmbeddedSite;
}

function embeddedSite(indexPath: string): EmbeddedSite {
  const match = /<script type="application\/json" id="ssot-data">([\s\S]*?)<\/script>/.exec(readFileSync(indexPath, "utf8"));
  assert.ok(match !== null, "index.html 应当包含 ssot-data 数据块");
  return JSON.parse(match[1]!) as EmbeddedSite;
}

async function withServed<T>(label: string, theory: Readonly<Record<string, string>>, body: (served: Served) => Promise<T>, arrange: (design: string) => void = () => {}): Promise<T> {
  const root = scratchDir(`ssot-${label}-`);
  const project = join(root, "project"), design = join(project, "design");
  mkdirSync(project);
  cpSync(BASE, design, { recursive: true });
  mkdirSync(join(design, "theory"));
  for (const [file, text] of Object.entries(theory)) writeFileSync(join(design, "theory", file), text);
  arrange(design);
  try {
    const gen = await runSsot(["gen", design]);
    assert.equal(gen.code, 0, gen.out);
    return await body(await servedSite(project, design));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

async function servedSite(project: string, design: string): Promise<Served> {
  const built = await buildSite(join(design, "structure"), "zh");
  assert.equal(built.kind, "ok", built.diagnostics.map(format).join("\n"));
  if (built.kind !== "ok") throw new Error("buildSite failed");
  const bundle = projectViewer("SSoT · design", built.diagrams, { kind: "ok", diagnostics: built.diagnostics.length, items: built.diagnostics }, built.workbench, null, (text) => text, "zh");
  const indexPath = join(project, "index.html");
  writeFileSync(indexPath, bundle.html);
  return { indexPath, site: embeddedSite(indexPath) };
}

interface Viewed {
  readonly sheet: string;
  readonly cells: readonly string[];
  readonly cards: Readonly<Record<string, string>>;
}

async function viewExamples(indexPath: string, module: string, ready: string, ports: readonly string[]): Promise<Viewed> {
  const shared = process.env.SSOT_SHARE_BROWSER === "1";
  const browser = shared ? await acquireSharedBrowser() : await (await loadDiagramTools()).chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
    try {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      await page.goto(`${pathToFileURL(indexPath).href}#/examples%3A${module}`, { waitUntil: "domcontentloaded" });
      try {
        await page.waitForFunction((needle) => (document.getElementById("sheet-host")?.textContent ?? "").includes(needle), ready, { timeout: 30_000 });
      } catch {
        assert.fail(`交互页 #/examples:${module} 30 秒内没有出现「${ready}」；页面文字：${JSON.stringify(await page.locator("#sheet-host").innerText())}`);
      }
      const sheet = await page.locator("#sheet-host").innerText();
      const cells = await page.locator("#sheet-host td").evaluateAll((els) => els.map((el) => (el.textContent ?? "").trim()));
      const cards: Record<string, string> = {};
      for (const port of ports) cards[port] = await page.locator(`#sheet-host [data-node="port:${port}"]`).first().innerText();
      assert.deepEqual(errors, [], `浏览页面不应产生运行时脚本错误：${errors.join("; ")}`);
      return { sheet, cells, cards };
    } finally {
      await page.close();
    }
  } finally {
    if (!shared) await browser.close();
  }
}

function operationOf(site: EmbeddedSite, module: string, name: string): WorkbenchContractOp {
  const op = site.workbench.contracts[module]?.operations.find((o) => o.name === name);
  assert.ok(op !== undefined, `workbench 里没有 ${module}\`${name}`);
  return op;
}

function previewOf(site: EmbeddedSite, module: string, name: string): WorkbenchExamplePreview {
  const preview = operationOf(site, module, name).examples;
  assert.ok(preview !== null && preview.skipped === null, `${module}\`${name} 应当有举例`);
  return preview;
}

const callsOf = (preview: WorkbenchExamplePreview): readonly string[] => preview.allowedCases.map((c) => c.callPlain);

const resultsOf = (preview: WorkbenchExamplePreview, call: string): readonly (string | null)[] =>
  preview.allowedCases.find((c) => c.callPlain === call)?.outcomes.map((o) => o.resultPlain) ?? [];

const INV_THEORY = `module board_inv
exports
  types struct Even; struct Pos; struct R
  functions
    evx : nat -> Even;
    posd : Pos -> nat;
    mkr : nat * nat -> R;
    evr : nat +> Even
definitions
types
  Even = nat inv e == e mod 2 = 0;
  Pos = nat inv p == p > 0;
  R :: a : nat b : nat inv mk_R(a, b) == a < b;
functions
  evx : nat -> Even
  evx(n) == n + 1;

  posd : Pos -> nat
  posd(p) == p;

  mkr : nat * nat -> R
  mkr(a, b) == mk_R(a, b);

  evr(n : nat) r : Even
  post r > n and r <= n + 2;
end board_inv
`;

export function verifyTheoryInvariants(): Promise<Verdict> {
  return guarded(async (ok) => {
    await withServed("theory-inv", { "board_inv.vdmsl": INV_THEORY }, async ({ indexPath, site }) => {
      const evx = previewOf(site, "board_inv", "evx");
      ok(!callsOf(evx).includes("evx(0)"), `evx(0) 的结果 1 违反 Even 的 inv，不能当例子：${callsOf(evx).join(", ")}`);
      ok(callsOf(evx).includes("evx(1)") && resultsOf(evx, "evx(1)").join() === "2", `evx(1) 的结果 2 满足 inv，照常给出：${JSON.stringify(evx.allowedCases)}`);
      ok(evx.allowedCases.every((c) => c.outcomes.every((o) => Number(o.resultPlain) % 2 === 0)), "evx 列出的每个结果都是偶数");

      const posd = previewOf(site, "board_inv", "posd");
      ok(!callsOf(posd).includes("posd(0)"), `posd(0) 的输入 0 违反 Pos 的 inv，不能当例子：${callsOf(posd).join(", ")}`);
      ok(callsOf(posd).includes("posd(1)"), `posd(1) 满足 inv，照常给出：${callsOf(posd).join(", ")}`);

      const mkr = previewOf(site, "board_inv", "mkr");
      ok(!callsOf(mkr).includes("mkr(1, 0)"), `mkr(1, 0) 构造出违反 R 的 inv 的记录，不能当例子：${callsOf(mkr).join(", ")}`);
      ok(callsOf(mkr).includes("mkr(0, 1)"), `mkr(0, 1) 满足 inv，照常给出：${callsOf(mkr).join(", ")}`);

      const evr = previewOf(site, "board_inv", "evr");
      ok(resultsOf(evr, "evr(0)").join() === "2", `evr(0) 允许的结果只有 2：奇数 1 不是 Even：${JSON.stringify(evr.allowedCases)}`);
      ok(evr.wrongs.every((w) => !(w.counterexample ?? "").includes("「1」")), `post 的错误结果不拿违反 Even 的 1 当对照：${JSON.stringify(evr.wrongs)}`);

      const board = site.diagrams.find((d) => d.id === "examples:board_inv");
      ok(board !== undefined && !("content" in board), "有 examples:board_inv 单轨页");
      const viewed = await viewExamples(indexPath, "board_inv", "规则允许的结果", ["evx", "posd", "mkr", "evr"]);
      ok(!viewed.cells.includes("evx(0)") && !viewed.cells.includes("posd(0)") && !viewed.cells.includes("mkr(1, 0)"), "交互页的例子表不含违反 inv 的输入");
      ok(viewed.cells.includes("evx(1)") && viewed.cells.includes("mkr(0, 1)"), "交互页的例子表含满足 inv 的输入");
    });
  });
}

const ERR_THEORY = `module board_err
exports
  functions
    dv : nat * nat -> nat;
    boom : nat -> nat;
    chk : nat * nat -> nat;
    quo : nat * nat +> nat;
    safe : nat -> nat
definitions
functions
  dv : nat * nat -> nat
  dv(a, b) == a div b;

  boom : nat -> nat
  boom(n) == n div (n - n);

  chk : nat * nat -> nat
  chk(a, b) == a div b
  pre a < 2;

  quo(a : nat, b : nat) r : nat
  post r = a div b;

  safe : nat -> nat
  safe(n) == n + 1;
end board_err
`;

export function verifyTheoryErrored(): Promise<Verdict> {
  return guarded(async (ok) => {
    await withServed("theory-err", { "board_err.vdmsl": ERR_THEORY }, async ({ indexPath, site }) => {
      const covered = (name: string) => previewOf(site, "board_err", name).coverage;
      ok(covered("dv")?.errored === "示例范围内有 3 个输入求值出错，例如 dv(0, 0)", `dv(a, 0) 求值出错：3 个输入，最小的是 dv(0, 0)：${JSON.stringify(covered("dv"))}`);
      ok(covered("boom")?.errored === "示例范围内有 3 个输入求值出错，例如 boom(0)", `boom 的每个输入都求值出错：${JSON.stringify(covered("boom"))}`);
      ok(covered("chk")?.errored === "示例范围内有 2 个输入求值出错，例如 chk(0, 0)", `满足 pre 的输入里 b = 0 的 2 个求值出错：${JSON.stringify(covered("chk"))}`);
      ok(covered("quo")?.errored === "示例范围内有 3 个输入求值出错，例如 quo(0, 0)", `隐式函数的 post 在 b = 0 时对每个候选结果都求值出错：${JSON.stringify(covered("quo"))}`);
      ok(covered("safe")?.errored === null && covered("safe")?.unrestricted === "无调用前提限制：任何输入均可调用。", `没有出错输入的函数照常写无调用前提限制：${JSON.stringify(covered("safe"))}`);
      ok(callsOf(previewOf(site, "board_err", "boom")).length === 0, "boom 没有任何能求出值的输入，不列示例");

      const board = site.diagrams.find((d) => d.id === "examples:board_err");
      ok(board !== undefined && !("content" in board), "有 examples:board_err 单轨页");

      const viewed = await viewExamples(indexPath, "board_err", "求值出错", ["boom", "dv", "chk", "safe"]);
      ok(viewed.cards.boom!.includes("无调用前提限制，但示例范围内有 3 个输入求值出错，例如 boom(0)") && !viewed.cards.boom!.includes("任何输入均可调用"), `交互页 boom 卡片：${viewed.cards.boom}`);
      ok(viewed.cards.dv!.includes("示例范围内有 3 个输入求值出错，例如 dv(0, 0)"), `交互页 dv 卡片：${viewed.cards.dv}`);
      ok(viewed.cards.chk!.includes("示例范围内有 2 个输入求值出错，例如 chk(0, 0)"), `交互页 chk 卡片：${viewed.cards.chk}`);
      ok(viewed.cards.safe!.includes("无调用前提限制：任何输入均可调用。"), `交互页 safe 卡片：${viewed.cards.safe}`);
    });
  });
}

const CAP_THEORY = `module board_cap
exports
  types
    struct Pair3
  functions
    many6 : Pair3 * Pair3 -> nat;
    tri : nat +> nat * nat * nat;
    small : nat -> nat
definitions
types
  Pair3 :: a : nat
           b : nat
           c : nat
functions
  many6 : Pair3 * Pair3 -> nat
  many6(mk_Pair3(a, b, c), mk_Pair3(d, e, f)) == a + b + c + d + e + f;

  tri(n : nat) r : nat * nat * nat
  post let mk_(a, b, c) = r in a + b + c = n;

  small : nat -> nat
  small(n) == n + n;
end board_cap
`;

export function verifyTheoryIncomplete(): Promise<Verdict> {
  return guarded(async (ok) => {
    await withServed("theory-cap", { "board_cap.vdmsl": CAP_THEORY }, async ({ indexPath, site }) => {
      const covered = (name: string) => previewOf(site, "board_cap", name).coverage;
      ok(covered("many6")?.incomplete?.includes("示例不完整") === true, `many6 有 729 个输入超过 512 的上限：${JSON.stringify(covered("many6"))}`);
      ok(covered("tri")?.incomplete?.includes("示例不完整") === true, `tri 的结果有 27 个超过 24 的上限：${JSON.stringify(covered("tri"))}`);
      ok(covered("small")?.incomplete === null, `small 枚举完整，不加说明：${JSON.stringify(covered("small"))}`);

      const board = site.diagrams.find((d) => d.id === "examples:board_cap");
      ok(board !== undefined && !("content" in board), "有 examples:board_cap 单轨页");

      const viewed = await viewExamples(indexPath, "board_cap", "示例不完整", ["many6", "tri", "small"]);
      ok(viewed.cards.many6!.includes("示例不完整") && viewed.cards.tri!.includes("示例不完整"), `交互页的 many6、tri 卡片写「示例不完整」：${viewed.cards.many6}`);
      ok(!viewed.cards.small!.includes("示例不完整"), "交互页的 small 卡片没有「示例不完整」");
    });
  });
}

const NONE_THEORY = `module board_none
exports
  types struct Id
definitions
types
  Id = token
end board_none
`;

const LAW_THEORY = `module board_law
exports
  functions
    law_even : nat +> bool
definitions
functions
  law_even : nat +> bool
  law_even(n) == n mod 2 = 0 or n mod 2 = 1
  post RESULT
end board_law
`;

export function verifyTheoryNoFunctions(): Promise<Verdict> {
  return guarded(async (ok) => {
    await withServed("theory-none", { "board_none.vdmsl": NONE_THEORY, "board_law.vdmsl": LAW_THEORY }, async ({ indexPath, site }) => {
      const sentence = "本模块没有对外提供的计算规则。";
      for (const module of ["board_none", "board_law"]) {
        const board = site.diagrams.find((d) => d.id === `examples:${module}`);
        ok(board !== undefined && !("content" in board), `有 examples:${module} 单轨页`);
        const viewed = await viewExamples(indexPath, module, sentence, []);
        ok(viewed.sheet.includes(sentence), `交互页 #/examples:${module} 给出说明文字，不是空白页：${viewed.sheet}`);
      }
    });
  });
}

const WORDS_THEORY = `module board_words
exports
  functions
    half : nat -> nat;
    maybe : nat +> [nat];
    pick : nat +> set of nat;
    either : nat +> bool;
    upto : nat +> nat * nat * nat
definitions
functions
  half : nat -> nat
  half(n) == n div 2
  pre n mod 2 = 0;

  maybe(n : nat) r : [nat]
  post (n = 0 => r = nil) and (n > 0 => r = n);

  pick(n : nat) r : set of nat
  post r subset {0} and card r <= n;

  either(n : nat) r : bool
  post true;

  upto(n : nat) r : nat * nat * nat
  post let mk_(a, b, c) = r in a + b + c <= n;
end board_words
`;

export function verifyTheoryWording(): Promise<Verdict> {
  return guarded(async (ok) => {
    await withServed("theory-words", { "board_words.vdmsl": WORDS_THEORY }, async ({ indexPath, site }) => {
      const notes = (name: string): readonly string[] => previewOf(site, "board_words", name).allowedCases.flatMap((c) => c.note === null ? [] : [c.note]);
      ok(notes("upto").includes("在示例范围内，规则允许以上 6 种结果任选其一，另有 4 种没有列出，不规定具体选哪个") && !notes("upto").some((n) => n.includes("以上 10 种")), `upto 的 n = 2 有 10 种结果，只列出 6 种：说列出的 6 种、另有 4 种，且 nat 只在示例范围内枚举：${JSON.stringify(notes("upto"))}`);
      ok(JSON.stringify(notes("either")) === JSON.stringify(["规则允许以上 2 种结果任选其一，不规定具体选哪个"]), `either 的结果类型 bool 枚举完整，2 种全部列出，不加「在示例范围内」：${JSON.stringify(notes("either"))}`);
      ok(notes("pick").some((n) => n.startsWith("在示例范围内，规则允许以上 2 种结果任选其一")), `pick 的结果类型 set of nat 只在示例范围内枚举：${JSON.stringify(notes("pick"))}`);

      const refusal = previewOf(site, "board_words", "half").refusals[0];
      ok(refusal?.plainClause === "n 能被 2 整除", `pre n mod 2 = 0 译成中文规则：${JSON.stringify(refusal)}`);

      const results = (name: string, call: string): readonly (string | null)[] => resultsOf(previewOf(site, "board_words", name), call);
      ok(JSON.stringify(results("maybe", "maybe(0)")) === JSON.stringify(["空（未设置）"]), `nil 显示为「空（未设置）」：${JSON.stringify(results("maybe", "maybe(0)"))}`);
      ok(JSON.stringify(results("pick", "pick(0)")) === JSON.stringify(["空"]), `空集合显示为「空」：${JSON.stringify(results("pick", "pick(0)"))}`);

      const board = site.diagrams.find((d) => d.id === "examples:board_words");
      ok(board !== undefined && !("content" in board), "有 examples:board_words 单轨页");

      const viewed = await viewExamples(indexPath, "board_words", "规则允许的结果", ["upto", "either", "half", "maybe", "pick"]);
      ok(!viewed.sheet.includes("契约允许") && !viewed.sheet.includes("改写后"), `交互页计算示例不沿用模块操作措辞：${viewed.sheet.slice(0, 200)}`);
      ok(viewed.cards.upto!.includes("在示例范围内，规则允许以上 6 种结果任选其一，另有 4 种没有列出"), `交互页 upto 卡片：${viewed.cards.upto}`);
      ok(!viewed.cards.either!.includes("在示例范围内") && viewed.cards.either!.includes("规则允许以上 2 种结果任选其一"), `交互页 either 卡片：${viewed.cards.either}`);
      ok(viewed.cards.half!.includes("n 能被 2 整除"), `交互页 half 卡片：${viewed.cards.half}`);
      ok(viewed.cards.maybe!.includes("空（未设置）") && !viewed.cards.pick!.includes("空（未设置）"), `交互页 maybe/pick 卡片：${viewed.cards.maybe}`);
    });
  });
}

const CASES_THEORY = `module board_cases
exports
  types Mode; Id
  functions
    double : nat -> nat;
    gate : Mode * nat -> nat;
    bump : Mode * nat -> nat;
    choose : set of Id +> Id
definitions
types
  Mode = <Fast> | <Slow>;
  Id = token
functions
  double : nat -> nat
  double(n) == n + n;

  gate : Mode * nat -> nat
  gate(m, n) == if m = <Fast> then 0 else n;

  bump : Mode * nat -> nat
  bump(m, n) == if m = <Fast> then n + 1 else 0;

  choose(s : set of Id) r : Id
  pre s <> {}
  post r in set s
end board_cases
`;

export function verifyTheoryCaseLabels(): Promise<Verdict> {
  return guarded(async (ok) => {
    const sorted = (xs: readonly string[]): string => JSON.stringify([...xs].sort());
    const expected: Readonly<Record<string, readonly string[]>> = {
      double: ["结果等于 n", "结果为正数"],
      gate: ["m = Fast", "结果等于 n"],
      bump: ["m = Fast", "m = Slow，结果为 0", "m = Slow，结果等于 n"],
      choose: ["结果不包含新生成的值", "结果不包含新生成的值（2 种）"],
    };
    const plain = (label: string): string => label.replace(/^m = /, "m 为 ");
    const stage = scratchDir("ssot-thex-cases-");
    try {
      const file = join(stage, "board_cases.vdmsl");
      writeFileSync(file, CASES_THEORY);
      const [module] = await contractExamples((await admitted([file])).ready);
      assert.ok(module !== undefined, "board_cases 应有例子");
      const d = projectExamples("zh", module, "theory");
      for (const [name, labels] of Object.entries(expected)) {
        const p = d.ports.find((x) => x.name === name);
        const got = p?.kind === "port" ? p.cases.map((c) => c.when) : [];
        ok(sorted(got) === sorted(labels), `导出图 ${name} 的情况一栏应为 ${JSON.stringify(labels)}：${JSON.stringify(got)}`);
      }
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
    await withServed("thex-cases", { "board_cases.vdmsl": CASES_THEORY }, async ({ indexPath, site }) => {
      const board = site.diagrams.find((x) => x.id === "examples:board_cases");
      ok(board !== undefined && !("content" in board), "有 examples:board_cases 单轨页");
      const viewed = await viewExamples(indexPath, "board_cases", "规则允许的结果", Object.keys(expected));
      for (const [name, labels] of Object.entries(expected)) {
        const want = labels.map(plain);
        const got = previewOf(site, "board_cases", name).allowedCases.map((c) => c.whenPlain);
        ok(sorted(got) === sorted(want), `workbench ${name} 的情况一栏应为 ${JSON.stringify(want)}：${JSON.stringify(got)}`);
        const shown = viewed.cards[name]!;
        ok(want.every((l) => shown.includes(l)) && !shown.includes("其余情况"), `交互页 ${name} 卡片的情况一栏：${shown}`);
      }
    });
  });
}

interface QuoteSwap {
  readonly op: string;
  readonly type: string;
  readonly quote: string;
  readonly translation: string | null;
}

const quoteSwapContract = (module: string, swaps: readonly QuoteSwap[]): string => `-- 换序。
module ${module}
exports
  operations
${swaps.map((s) => `    ${s.op} : () ==> ()`).join(";\n")}
definitions
types
${swaps.map((s) => `  ${s.type} = <${s.quote}>;${s.translation === null ? "" : ` -- 色调：${s.quote}=${s.translation}`}`).join("\n")}
  Item = token | ${swaps.map((s) => s.type).join(" | ")};
state S of
  ys : seq of Item
init s == s = mk_S([])
end
operations
${swaps.map((s) => `  ${s.op}()
  ext wr ys
  pre ys = [<${s.quote}>, mk_token("k1")]
  post ys = [mk_token("k1"), <${s.quote}>];`).join("\n\n")}
end ${module}
`;

const QUOTE_LEDGER = quoteSwapContract("shop_ledger", [{ op: "reorder", type: "Hue", quote: "k1", translation: null }]);
const QUOTE_API = quoteSwapContract("shop_api", [
  { op: "reorder", type: "Hue", quote: "Blue", translation: null },
  { op: "retone", type: "Tone", quote: "Red", translation: "红色" },
]);

function arrangeQuoteDesign(design: string): void {
  rmSync(join(design, "behavior"), { recursive: true, force: true });
  writeFileSync(join(design, "contract", "shop.ledger.vdmsl"), QUOTE_LEDGER);
  writeFileSync(join(design, "contract", "shop.api.vdmsl"), QUOTE_API);
}

export function verifyExampleQuoteTokens(): Promise<Verdict> {
  return guarded(async (ok) => {
    const root = scratchDir("ssot-examples-quote-");
    try {
      const design = join(root, "design");
      cpSync(BASE, design, { recursive: true });
      arrangeQuoteDesign(design);
      const ledgerFile = join(design, "contract", "shop.ledger.vdmsl"), apiFile = join(design, "contract", "shop.api.vdmsl");

      const [ledger, api] = await contractExamples((await admitted([ledgerFile, apiFile])).ready);
      const portOf = (module: typeof ledger, name: string) => {
        const p = projectExamples("zh", module!).ports.find((x) => x.name === name);
        assert.ok(p !== undefined && p.kind === "port", `导出图缺少 ${name}`);
        return p;
      };
      const reorder = portOf(ledger, "reorder");
      ok(JSON.stringify(reorder.cases.map((c) => c.results.map((r) => r.cells[0]))) === JSON.stringify([[{ text: "[<k1>, k1] → [k1, <k1>]", changed: true }]]), `导出图把 quote 与 token 分开：${JSON.stringify(reorder.cases)}`);
      ok(reorder.wrongs[0]?.example === "reorder()，ys = [<k1>, k1]：ys 是 [<k1>, k1] 而不是 [k1, <k1>]", `导出图的错误做法写完整：${JSON.stringify(reorder.wrongs)}`);

      const site = await buildSite(join(design, "structure"), "zh");
      assert.ok(site.kind === "ok", site.kind === "failed" ? site.diagnostics.map((d) => d.message).join("\n") : "");
      ok(site.diagrams.some((x) => x.id === "examples:shop_ledger" && !("content" in x)), "单轨包含 examples:shop_ledger");
      ok(site.diagrams.some((x) => x.id === "examples:shop_api" && !("content" in x)), "单轨包含 examples:shop_api");

      const preview = (module: string, name: string): WorkbenchExamplePreview => {
        const p = site.workbench.contracts[module]?.operations.find((o) => o.name === name)?.examples;
        assert.ok(p !== null && p !== undefined && p.skipped === null, `workbench 缺少 ${module}\`${name} 的举例`);
        return p;
      };
      const swapped = preview("shop_ledger", "reorder");
      ok(JSON.stringify(swapped.allowedCases.flatMap((c) => c.outcomes.flatMap((o) => o.diffs))) === JSON.stringify([{ field: "ys", before: "[<k1>、k1]", after: "[k1、<k1>]", changed: true }]), `workbench 的字段差异按结构判等：${JSON.stringify(swapped.allowedCases)}`);
      ok(swapped.wrongs[0]?.counterexample === "当 ys 为「[<k1>、k1]」时，执行 reorder()，却「ys」变成 [<k1>、k1] 而非 [k1、<k1>]", `workbench 的错误做法写完整：${JSON.stringify(swapped.wrongs)}`);
      ok(preview("shop_api", "reorder").allowedCases[0]!.outcomes[0]!.diffs[0]!.after === "[k1、<Blue>]", "workbench 无译名的 Blue 显示为 <Blue>");
      ok(preview("shop_api", "retone").allowedCases[0]!.outcomes[0]!.diffs[0]!.before === "[红色、k1]", "workbench 的有译名 quote 仍显示译名");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
    await withServed("examples-quote", {}, async ({ indexPath }) => {
      const card = (await viewExamples(indexPath, "shop_ledger", "业务规则允许的结果", ["reorder"])).cards.reorder!;
      ok(card.includes("[<k1>、k1]") && card.includes("[k1、<k1>]") && !card.includes("（不变）"), `交互页换序显示为 [<k1>、k1] → [k1、<k1>]，不是「（不变）」：${card}`);
      ok(card.includes("当 ys 为「[<k1>、k1]」时，执行 reorder()，却「ys」变成 [<k1>、k1] 而非 [k1、<k1>]"), `交互页的错误做法写完整：${card}`);
      const retone = (await viewExamples(indexPath, "shop_api", "业务规则允许的结果", ["retone"])).cards.retone!;
      ok(retone.includes("[红色、k1]") && retone.includes("[k1、红色]") && !retone.includes("（不变）"), `交互页有译名的 quote 仍显示译名：${retone}`);
    }, arrangeQuoteDesign);
  });
}

const QUOTE_UNION_CONTRACT = `module quote_marks
exports
  types struct Id; struct Mark
  operations
    markLate : Id ==> ();
    seeLate : () ==> ();
    logKept : () ==> ()
definitions
types
  Id = token;
  Late = <Late>;
  Mark = <Absent> | <Early> | <Found> | <Kept> | Late;
state Board of
  owner : map Id to Id
  hold  : set of Id
  marks : map Id to Mark
  seen  : set of Mark
  log   : seq of Mark
init s == s = mk_Board({|->}, {}, {|->}, {}, [])
end
operations
  markLate(a : Id)
  ext rd owner
      wr marks
  pre a in set dom owner and a not in set dom marks
  post marks = marks~ munion {a |-> <Late>};

  seeLate()
  ext wr seen
  pre <Late> not in set seen
  post seen = seen~ union {<Late>};

  logKept()
  ext wr log
  post log = log~ ^ [<Kept>];
end quote_marks
`;

export function verifyExampleQuoteUnions(): Promise<Verdict> {
  return guarded(async (ok) => {
    const stage = scratchDir("ssot-examples-quote-union-");
    try {
      const file = join(stage, "quote_marks.vdmsl");
      writeFileSync(file, QUOTE_UNION_CONTRACT);
      const [module] = await contractExamples((await admitted([file])).ready);
      assert.ok(module !== undefined && module.skipped === null, `quote_marks 应有例子：${JSON.stringify(module)}`);
      const operations: readonly ExampleOperation[] = module.operations;
      const late = { kind: "quote", text: "Late" }, kept = { kind: "quote", text: "Kept" };
      const expected: Readonly<Record<string, (after: ExampleValue, args: readonly ExampleValue[]) => boolean>> = {
        markLate: (after, args) => after.kind === "map" && after.entries.some(([k, v]) => JSON.stringify([k, v]) === JSON.stringify([args[0], late])),
        seeLate: (after) => after.kind === "set" && after.items.some((v) => JSON.stringify(v) === JSON.stringify(late)),
        logKept: (after) => after.kind === "seq" && JSON.stringify(after.items.at(-1)) === JSON.stringify(kept),
      };
      for (const [name, wrote] of Object.entries(expected)) {
        const op = operations.find((o) => o.name === name);
        assert.ok(op !== undefined && op.skipped === null, `缺少 ${name} 的例子：${JSON.stringify(op)}`);
        const first = op.cases[0];
        ok(first !== undefined && first.outcomes.length > 0 && first.outcomes.every((o) => wrote(o.after[0]!, first.args)), `${name} 的允许结果写入第 4、5 个引号：${JSON.stringify(op.cases)}`);
        ok(op.wrongs.length > 0 && op.wrongs.every((w) => w.args !== null), `${name} 有 post 排除的错误做法：${JSON.stringify(op.wrongs)}`);
      }
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  });
}

const SKIP_LEDGER = `module shop_ledger
exports
  functions
    doubled : nat -> nat
  operations
    add : nat ==> ();
    graft : Tree ==> ()
definitions
types
  Tree :: kids : set of Tree;
state Ledger of
  total : nat
init s == s = mk_Ledger(0)
end
functions
  doubled : nat -> nat
  doubled(n) == n * 2;
operations
  add(n : nat)
  ext wr total
  post total = total~ + n;

  graft(t : Tree)
  ext wr total
  post total = total~ + card t.kids;
end shop_ledger
`;

const SKIP_API = `module shop_api
exports
  functions
    tripled : nat -> nat
  operations
    clear : () ==> ()
definitions
types
  Tree :: kids : set of Tree;
state Forest of
  root : [Tree]
init s == s = mk_Forest(nil)
end
functions
  tripled : nat -> nat
  tripled(n) == n * 3;
operations
  clear()
  ext wr root
  post root = nil;
end shop_api
`;

export function verifyContractExampleSkips(): Promise<Verdict> {
  return guarded(async (ok) => {
    const root = scratchDir("ssot-examples-skip-");
    try {
      const project = join(root, "project"), design = join(project, "design");
      mkdirSync(project);
      cpSync(BASE, design, { recursive: true });
      rmSync(join(design, "behavior"), { recursive: true, force: true });
      writeFileSync(join(design, "contract", "shop.ledger.vdmsl"), SKIP_LEDGER);
      writeFileSync(join(design, "contract", "shop.api.vdmsl"), SKIP_API);
      const { indexPath, site } = await servedSite(project, design);
      const reason = "递归数据类型暂不支持自动生成示例";
      ok(previewOf(site, "shop_ledger", "add").allowedCases.length > 0, "可枚举的操作仍有示例");
      ok(operationOf(site, "shop_ledger", "graft").examples?.skipped === reason, `单个操作跳过时保留原因：${JSON.stringify(operationOf(site, "shop_ledger", "graft").examples)}`);
      ok(operationOf(site, "shop_api", "clear").examples?.skipped === reason, `整个模块跳过时保留原因：${JSON.stringify(operationOf(site, "shop_api", "clear").examples)}`);
      ok(operationOf(site, "shop_ledger", "doubled").examples === null, "契约内函数没有示例");
      const ledger = await viewExamples(indexPath, "shop_ledger", reason, ["add", "graft"]);
      ok(ledger.cards.graft!.includes(reason), `交互页写出操作跳过的原因：${ledger.cards.graft}`);
      ok(!ledger.sheet.includes("doubled"), `交互页的操作示例不列契约内函数：${ledger.sheet}`);
      const api = await viewExamples(indexPath, "shop_api", reason, ["clear"]);
      ok(api.cards.clear!.includes(reason) && !api.sheet.includes("tripled"), `交互页写出模块跳过的原因且不列函数：${api.sheet}`);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}

export const verifications: readonly VerifyCase[] = [
  { id: "examples-skip-reason", passed: (checks) => `${checks} 项契约操作示例页：操作或整个模块无法枚举时写出原因，契约内函数不列空卡片`, run: verifyContractExampleSkips },
  { id: "thex-wording", passed: (checks) => `${checks} 项理论函数举例板的措辞：规格允许的结果、结果个数与列出的一致、n mod 2 = 0 的中文规则、nil 与空集合分开显示`, run: verifyTheoryWording },
  { id: "thex-no-functions", passed: (checks) => `${checks} 项没有导出非定律函数的理论模块：静态页与交互页的函数举例页给出同样的说明文字`, run: verifyTheoryNoFunctions },
  { id: "thex-incomplete", passed: (checks) => `${checks} 项枚举达到输入或结果上限时卡片注明「例子不完整」：workbench、静态页与交互页；枚举完整的函数不加说明`, run: verifyTheoryIncomplete },
  { id: "thex-errored", passed: (checks) => `${checks} 项求值出错的输入不被悄悄跳过：workbench、静态页与交互页的卡片注明个数与一个例子，不再声称任何输入均可调用`, run: verifyTheoryErrored },
  { id: "thex-invariants", passed: (checks) => `${checks} 项理论函数举例的输入、结果与 post 对照都满足类型、记录与字段的 inv：evx、posd、mkr、evr`, run: verifyTheoryInvariants },
  { id: "thex-case-labels", passed: (checks) => `${checks} 项函数举例的情况一栏：没有只属于一组的条件时写这一组结果的形状，条件相同的几组加上各自的形状，形状相同的几种结果注明种数；导出图、workbench、静态页与交互页一致`, run: verifyTheoryCaseLabels },
  { id: "examples-quote-token", passed: (checks) => `${checks} 项契约举例板按结构判等：无译名 quote 显示为 <Name>、token 显示为裸文本、换序高亮为变化、错误做法写完整、有译名 quote 仍显示译名；导出图、静态页、workbench 与交互页一致`, run: verifyExampleQuoteTokens },
  { id: "examples-quote-union", passed: (checks) => `${checks} 项契约举例枚举保留超过 3 个引号的有限引号并集：映射值域、集合与序列元素写入第 4、5 个引号的操作有允许结果与 post 错误做法，状态超出上限时仍保留最小状态`, run: verifyExampleQuoteUnions },
];
