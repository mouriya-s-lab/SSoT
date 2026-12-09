import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadDiagramTools } from "../../scripts/src/install";

const BASE = join(import.meta.dir, "..", "base");
const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");

async function until(ready: () => boolean, ms: number, what: string): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ready()) return;
    await Bun.sleep(200);
  }
  assert.fail(`${ms} ms 内没有等到：${what}`);
}

async function collect(stream: ReadableStream<Uint8Array>, into: string[]): Promise<void> {
  const decoder = new TextDecoder();
  for await (const chunk of stream) into.push(decoder.decode(chunk, { stream: true }));
}

interface EmbeddedSite {
  readonly state: { readonly kind: "ok" | "failed"; readonly diagnostics: number };
  readonly sections: readonly { readonly id: string }[];
  readonly diagrams: readonly {
    readonly id: string;
    readonly section: string;
    readonly parent: string | null;
    readonly content: { readonly kind: "svg" | "html" };
  }[];
}

function readEmbeddedSite(htmlPath: string): EmbeddedSite {
  const html = readFileSync(htmlPath, "utf8");
  const match = /<script type="application\/json" id="ssot-data">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(match !== null, "index.html 应当包含 ssot-data 数据块");
  return JSON.parse(match[1]!) as EmbeddedSite;
}

export async function verifyServeViewer(): Promise<number> {
  const root = mkdtempSync("/tmp/ssot-serve-test-");
  const project = join(root, "project"), design = join(project, "design");
  mkdirSync(project);
  Bun.spawnSync(["git", "init", "-q", project]);
  cpSync(BASE, design, { recursive: true });
  const output: string[] = [];
  const server = Bun.spawn(["bun", SSOT, "serve", design], { stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  void collect(server.stdout, output);
  void collect(server.stderr, output);
  const text = (): string => output.join("");
  const redraws = (): number => {
    if (server.exitCode !== null) assert.fail(`ssot serve 以 ${server.exitCode} 退出：\n${text()}`);
    return text().split("已重画：").length - 1;
  };
  const pageDir = join(project, ".artideck", "artifacts", "html", "ssot-design");
  const indexPath = join(pageDir, "index.html");
  try {
    await until(() => redraws() >= 1, 180_000, `ssot serve 第一次重画：\n${text()}`);
    assert.match(text(), /ssot serve：https?:\/\/\S+/, text());
    assert.ok(existsSync(indexPath), `应当生成 ${indexPath}`);
    const firstHtml = readFileSync(indexPath, "utf8");
    assert.ok(firstHtml.trimEnd().endsWith("</html>"));

    const first = readEmbeddedSite(indexPath);
    assert.equal(first.state.kind, "ok");
    assert.deepEqual(first.sections.map((s) => s.id), ["c4", "deployment", "contract", "wiring"]);
    const ids = first.diagrams.map((d) => d.id);
    assert.ok(ids.includes("index") && ids.includes("shopLayer"), `应当包含 index 与 shopLayer：${ids.join(", ")}`);
    assert.ok(ids.some((id) => id.startsWith("contract:")), `应当包含中文契约规则页：${ids.join(", ")}`);
    assert.ok(!ids.some((id) => /^(box|promises|types|access|composition|properties):/.test(id)), `不应塞入评审用底层图：${ids.join(", ")}`);
    assert.ok(ids.includes("wirings") && ids.some((id) => id.startsWith("wiring:")), `应当包含接线页：${ids.join(", ")}`);

    const { chromium } = await loadDiagramTools();
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      await page.goto(pathToFileURL(indexPath).href);
      await page.waitForSelector("#node-shop");
      assert.equal(await page.evaluate(() => location.hash), "#/index");

      await page.focus("#node-shop");
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => location.hash === "#/shopLayer");
      assert.equal(await page.locator("#ssot-route").inputValue(), "shopLayer");

      await page.waitForSelector("#node-shop-api");
      await page.click("#node-shop-api");
      await page.waitForFunction(() => location.hash === "#/contract%3Ashop_api");
      assert.ok((await page.locator("#sheet-host details.formula").count()) > 0, "契约页应有可展开原公式");

      await page.click("#status");
      await page.waitForSelector("#diag-drawer.open");
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.getElementById("diag-drawer")?.classList.contains("open"));

      await page.fill("#search", "不存在的视图关键字");
      await page.waitForSelector(".tree-empty");
      await page.click('[data-clear-search="1"]');
      await page.waitForFunction(() => document.querySelectorAll(".tree-empty").length === 0);

      const exTrigger = page.locator('#sheet-host [data-open="examples:shop_api"]');
      assert.ok((await exTrigger.count()) > 0, "契约页应有进入场景举例的触发器");
      await exTrigger.first().focus();
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => location.hash === "#/examples%3Ashop_api");

      await page.click("#backBtn");
      await page.waitForFunction(() => location.hash === "#/contract%3Ashop_api");
      await page.click("#backBtn");
      await page.waitForFunction(() => location.hash === "#/shopLayer");
      await page.click('#crumbs [data-crumb="index"]');
      await page.waitForFunction(() => location.hash === "#/index");

      await page.click('#tree [data-nav="layers"]');
      await page.waitForSelector("#node-shop_api");
      await page.click("#node-shop_api");
      await page.waitForFunction(() => location.hash === "#/contract%3Ashop_api");

      await page.click('#tree [data-nav="wirings"]');
      await page.waitForFunction(() => location.hash === "#/wirings");
      await page.locator('#sheet-host [data-open^="wiring:"]').first().click();
      await page.waitForFunction(() => location.hash.startsWith("#/wiring%3A"));

      const traceTrigger = page.locator('#sheet-host [data-open^="trace:"]');
      if ((await traceTrigger.count()) > 0) {
        await traceTrigger.first().click();
        await page.waitForFunction(() => location.hash.startsWith("#/trace%3A"));
      }

      await page.evaluate(() => {
        const input = document.getElementById("ssot-route") as HTMLInputElement;
        input.value = "shopLayer";
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await page.waitForFunction(() => location.hash === "#/shopLayer");
      assert.deepEqual(errors, [], `浏览页面不应产生运行时脚本错误：${errors.join("; ")}`);
    } finally {
      await browser.close();
    }

    const model = join(design, "structure", "model.c4");
    writeFileSync(model, readFileSync(model, "utf8").replace("description '下单与记账'", "description '下单、退款与记账'"));
    await until(() => redraws() >= 2, 180_000, `改动之后的重画：\n${text()}`);
    assert.ok(readFileSync(indexPath, "utf8").includes("下单、退款与记账"), "改过的描述进了更新后的页面");

    writeFileSync(model, `${readFileSync(model, "utf8")}\nthis is not likec4\n`);
    await until(() => text().includes("构建失败"), 180_000, `坏掉的设计文件：\n${text()}`);
    await until(() => readEmbeddedSite(indexPath).state.kind === "failed", 30_000, "页面状态栏写明构建失败");
    assert.ok(readEmbeddedSite(indexPath).diagrams.some((d) => d.id === "index"), "构建失败时保留上一版的图");
    return 23;
  } finally {
    server.kill();
    await server.exited;
    rmSync(root, { recursive: true, force: true });
  }
}
