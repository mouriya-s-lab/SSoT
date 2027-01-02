import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { testBrowser } from "../browser";
import { withTempDir } from "../../cli/src/tempdir";
import { startSsotServe } from "../cli-exec";
import { fixtureGitNow, scratchRoot } from "../git-scratch";

const BASE = join(import.meta.dirname, "..", "base");

async function until(ready: () => boolean, ms: number, what: string): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ready()) return;
    await sleep(20);
  }
  assert.fail(`${ms} ms 内没有等到：${what}`);
}

interface EmbeddedSite {
  readonly state: { readonly kind: "ok" | "failed"; readonly diagnostics: number };
  readonly sections: readonly { readonly id: string }[];
  readonly diagrams: readonly {
    readonly id: string;
    readonly section: string;
    readonly parent: string | null;
    readonly scene: { readonly nodes: readonly { readonly id: string }[]; readonly edges: readonly unknown[] } | null;
  }[];
  readonly workbench: {
    readonly elements: Readonly<Record<string, unknown>>;
    readonly contracts: Readonly<Record<string, unknown>>;
    readonly wirings: Readonly<Record<string, {
      readonly participants: readonly { readonly id: string; readonly name: string; readonly elementFqn: string | null }[];
      readonly tracks: readonly { readonly steps: readonly { readonly id: string; readonly actorElementFqn: string | null; readonly calls: readonly { readonly contract: string }[] }[] }[];
    }>>;
    readonly explain: { readonly fresh: number; readonly stale: number; readonly missing: number; readonly orphaned: number };
  } | null;
}

function readEmbeddedSite(htmlPath: string): EmbeddedSite {
  const html = readFileSync(htmlPath, "utf8");
  const match = /<script type="application\/json" id="ssot-data">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(match !== null, "index.html 应当包含 ssot-data 数据块");
  return JSON.parse(match[1]!) as EmbeddedSite;
}

export function verifyServeViewer(): Promise<number> {
  return withTempDir(join(scratchRoot(), "ssot-serve-test-"), async (root) => ({ kind: "discard", value: await serveViewerIn(root) }));
}

export function verifyServeStartup(): Promise<number> {
  return withTempDir(join(scratchRoot(), "ssot-serve-startup-"), async (root) => ({ kind: "discard", value: await serveStartupIn(root) }));
}

async function serveStartupIn(root: string): Promise<number> {
  const project = join(root, "project"), design = join(project, "design");
  mkdirSync(project);
  fixtureGitNow(project, ["init", "-q"]);
  cpSync(BASE, design, { recursive: true });
  const model = join(design, "structure", "model.c4");
  const valid = readFileSync(model, "utf8");
  const broken = `${valid}\nthis is not likec4\n`;
  const indexPath = join(project, ".artideck", "artifacts", "html", "ssot-design--en", "index.html");
  const page = (): string => existsSync(indexPath) ? readFileSync(indexPath, "utf8") : "";
  const serving = async (body: (output: () => string) => Promise<void>): Promise<void> => {
    const server = startSsotServe([design, "--lang", "en"]);
    try {
      await body(server.output);
    } finally {
      await server.stop();
    }
  };

  writeFileSync(model, broken);
  await serving(async (output) => {
    await until(() => page().includes("startup-errors"), 180_000, `errors of a failed first build:\n${output()}`);
    assert.match(page(), /<pre class="startup-errors">[^<]*model\.c4/, "the failed first build names the broken file");
  });
  assert.ok(!existsSync(indexPath), "stopping before any successful build leaves no startup page behind");

  await serving(async (output) => {
    await until(() => page().includes("startup-errors"), 180_000, `errors of a failed first build:\n${output()}`);
    writeFileSync(model, valid);
    const seen: number[] = [];
    await until(() => {
      const html = page();
      const now = /aria-valuenow="(\d+)"/.exec(html);
      if (now !== null && seen.at(-1) !== Number(now[1])) seen.push(Number(now[1]));
      return html.includes('id="ssot-data"');
    }, 180_000, `workbench after the fix:\n${output()}`);
    assert.ok(seen.length >= 2, `the page shows more than one build stage: ${seen.join(", ")}`);
    assert.deepEqual(seen, seen.toSorted((a, b) => a - b), "progress never moves backwards within a build");
  });
  const rendered = page();
  assert.ok(rendered.includes('id="ssot-data"'), "stopping keeps the rendered workbench");

  writeFileSync(model, broken);
  await serving(async (output) => {
    await until(() => output().includes("build failed;"), 180_000, `failed build over an existing page:\n${output()}`);
    assert.equal(page(), rendered, "an existing workbench page survives a failed restart");
  });
  assert.equal(page(), rendered, "stopping keeps the earlier workbench page");
  return 7;
}

async function serveViewerIn(root: string): Promise<number> {
  const project = join(root, "project"), design = join(project, "design");
  mkdirSync(project);
  fixtureGitNow(project, ["init", "-q"]);
  cpSync(BASE, design, { recursive: true });
  const flowPath = join(design, "behavior", "flow.qnt");
  const flow = readFileSync(flowPath, "utf8")
    .replace("  // 下单客户\n", "  // @element: user\n  // 下单客户\n")
    .replace("  action step = {", `  // 标记待记账：在 API 进程内标记，稍后再记下订单金额。
  action doMark = all { lastCall' = NoCall, ledger' = ledger, placed' = placed }
  // 接口进程
  pure val participant_api = Set("doMark")

  action step = {`)
    .replace("doClose(o) }", "doClose(o), doMark }");
  writeFileSync(flowPath, flow);
  const server = startSsotServe([design, "--lang", "zh"]);
  const text = (): string => server.output();
  const redraws = (): number => {
    const code = server.exitCode();
    if (code !== null) assert.fail(`ssot serve exited with ${code}:\n${text()}`);
    return text().split("redrawn:").length - 1;
  };
  const pageDir = join(project, ".artideck", "artifacts", "html", "ssot-design");
  const indexPath = join(pageDir, "index.html");
  try {
    await until(() => redraws() >= 1, 180_000, `ssot serve initial redraw:\n${text()}`);
    assert.match(text(), /ssot serve: https?:\/\/\S+/, text());
    assert.ok(text().includes("explain check:"), `stdout should print explain check summary:\n${text()}`);
    assert.ok(existsSync(indexPath), `expected ${indexPath}`);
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

    assert.ok(first.workbench !== null, "ssot-data 应当包含 workbench 模型");
    assert.ok(Object.keys(first.workbench.elements).length > 0, "workbench.elements 不应为空");
    assert.ok(Object.keys(first.workbench.contracts).length > 0, "workbench.contracts 不应为空");
    assert.ok(Object.keys(first.workbench.wirings).length > 0, "workbench.wirings 不应为空");
    assert.ok(typeof first.workbench.explain.missing === "number", "workbench.explain 应包含覆盖统计");

    const wiring = first.workbench.wirings.flow!;
    assert.deepEqual(
      Object.fromEntries(wiring.participants.map((p) => [p.id, [p.name, p.elementFqn]])),
      { customer: ["下单客户", "user"], accounting: ["账务", null], api: ["接口进程", null] },
      "参与者链接只来自写明的元素，写明元素不改变参与者名称",
    );
    const steps = new Map(wiring.tracks.flatMap((track) => track.steps).map((step) => [step.id, step]));
    assert.deepEqual([steps.get("doMark")?.actorElementFqn, steps.get("doMark")?.calls], [null, []], "不调用契约的步骤不应显示调用");
    assert.deepEqual([steps.get("doPlace")?.actorElementFqn, steps.get("doPlace")?.calls.map((c) => c.contract)], ["user", ["shop_api"]]);

    const indexDiagram = first.diagrams.find((d) => d.id === "index");
    assert.ok(indexDiagram?.scene !== null && (indexDiagram?.scene?.nodes.length ?? 0) > 0, "C4 视图应携带 SpatialScene");
    assert.ok(first.diagrams.every((d) => !("content" in d)), "ssot-data 全部视图条目均不应再携带旧轨 content 字段");

    {
      const browser = await testBrowser();
      const errors: string[] = [];
      const runDesktopA = async (): Promise<void> => {
        const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
        try {
          page.on("pageerror", (err) => errors.push(err.message));
          await page.goto(pathToFileURL(indexPath).href, { waitUntil: "domcontentloaded" });
          await page.waitForSelector("#node-shop");
          assert.equal(await page.evaluate(() => location.hash), "#/index");

          await page.click("#node-shop");
          await page.waitForSelector("#inspector.open");
          assert.ok(await page.locator("#node-shop").evaluate((el) => el.classList.contains("is-selected")), "单击应激活 1-hop Ego-Focus 选中态");
          assert.equal(await page.evaluate(() => location.hash), "#/index", "单击节点不应直接离开当前 C4 画布");

          await page.locator("#node-shop .wb-node-drill").click();
          await page.waitForFunction(() => location.hash === "#/shopLayer");
          assert.equal(await page.locator("#ssot-route").inputValue(), "shopLayer");

          await page.click("#backBtn");
          await page.waitForFunction(() => location.hash === "#/index");
          await page.waitForSelector("#node-shop");
          await page.focus("#node-shop");
          await page.keyboard.press("Enter");
          await page.waitForFunction(() => location.hash === "#/shopLayer");

          await page.waitForSelector("#node-shop-api");
          const [svgDownload] = await Promise.all([
            page.waitForEvent("download"),
            page.click("#download"),
          ]);
          assert.equal(svgDownload.suggestedFilename(), "shopLayer.svg", "空间画布下载按钮应导出当前视图 SVG");
          const downloadedSvgPath = join(root, "downloaded-shopLayer.svg");
          await svgDownload.saveAs(downloadedSvgPath);
          const downloadedSvg = readFileSync(downloadedSvgPath, "utf8");
          assert.ok(
            downloadedSvg.startsWith("<svg") &&
              downloadedSvg.includes('fill="#f7f7f8"') &&
              downloadedSvg.includes('fill="#ffffff"') &&
              downloadedSvg.includes("API"),
            "下载的 SVG 应由当前 SpatialScene 白卡画布直接生成",
          );
          assert.ok(!/fill="#1[8e][0-9a-f]{4}"/i.test(downloadedSvg), "下载的 SVG 不应包含旧轨实心蓝框配色");

          await page.click("#node-shop-api");
          await page.waitForSelector("#inspector.open");
          assert.equal(await page.evaluate(() => location.hash), "#/shopLayer", "单击契约组件应在画布右侧打开检视器而非立刻跳走");
          await page.click('#inspector-tabs [data-insp-tab="contract"]');
          await page.waitForSelector("#insp-contract");
          assert.ok((await page.locator("#inspector-body .insp-op-item").count()) > 0, "右侧契约标签应内联展示操作规则");

          await page.click('#inspector [data-insp-open="contract:shop_api"]');
          await page.waitForFunction(() => location.hash === "#/contract%3Ashop_api");
          assert.ok((await page.locator("#sheet-host details.formula").count()) > 0, "契约页应有可展开原公式");

          await page.click('#sheet-host [data-deep-tab="types"]');
          await page.waitForFunction(() => (document.getElementById("sheet-host")?.textContent ?? "").includes("数据结构与跨模块引用"));
          await page.click('#sheet-host [data-deep-tab="rules"]');
          await page.waitForSelector("#sheet-host details.formula");
          const rawSummaryText = await page.locator("#sheet-host details.formula > summary").first().textContent();
          assert.ok(rawSummaryText?.includes("查看形式源码与核验明细"), `折叠区应使用概念转译后的标题：${rawSummaryText}`);

          const exTrigger = page.locator('#sheet-host [data-open="examples:shop_api"]');
          assert.ok((await exTrigger.count()) > 0, "契约页应有进入场景举例的触发器");
          await exTrigger.first().click();
          await page.waitForFunction(() => location.hash === "#/examples%3Ashop_api");

          await page.click("#backBtn");
          await page.waitForFunction(() => location.hash === "#/contract%3Ashop_api");
          await page.click("#backBtn");
          await page.waitForFunction(() => location.hash === "#/shopLayer");
          await page.click("#fwdBtn");
          await page.waitForFunction(() => location.hash === "#/contract%3Ashop_api");
          await page.click("#backBtn");
          await page.waitForFunction(() => location.hash === "#/shopLayer");
          await page.click('#crumbs [data-crumb="index"]');
          await page.waitForFunction(() => location.hash === "#/index");
        } finally {
          await page.close();
        }
      };

      const runDesktopB = async (): Promise<void> => {
        const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
        try {
          page.on("pageerror", (err) => errors.push(err.message));
          await page.goto(pathToFileURL(indexPath).href, { waitUntil: "domcontentloaded" });
          await page.waitForSelector("#node-shop");

          await page.click("#status");
      await page.waitForSelector("#diag-drawer.open");
      await page.click('#diag-tabs [data-diag-tab="explain"]');
      await page.waitForFunction(() => (document.getElementById("diag-summary")?.textContent ?? "").includes("覆盖"));
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.getElementById("diag-drawer")?.classList.contains("open"));

      await page.click("#explainStatusBtn");
      await page.waitForSelector("#diag-drawer.open");
      assert.ok(await page.locator('#diag-tabs [data-diag-tab="explain"]').evaluate((el) => el.classList.contains("active")));
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.getElementById("diag-drawer")?.classList.contains("open"));

      await page.click("#flowsBtn");
      await page.waitForSelector("#flows-menu.open");
      await page.locator("#flows-menu [data-flow-pick]").first().click();
      await page.waitForSelector("#flow-player.open");
      await page.waitForFunction(() => location.hash === "#/shopLayer");
      const firstStepTitle = await page.locator("#flow-step-body .flow-step-title").textContent();
      assert.ok(Boolean(firstStepTitle && firstStepTitle.trim().length > 0), "流程步进器应显示当前步骤");
      const flowSelectLayout = await page.evaluate(() => {
        const tr = document.getElementById("flow-trace-select")!.getBoundingClientRect();
        const st = document.getElementById("flow-step-select")!.getBoundingClientRect();
        const overlap = tr.left < st.right && tr.right > st.left && tr.top < st.bottom && tr.bottom > st.top;
        return { traceW: tr.width, stepW: st.width, overlap };
      });
      assert.equal(flowSelectLayout.overlap, false, "流程步进器轨迹选择与步骤选择不应重叠");
      assert.ok(flowSelectLayout.traceW >= 90 && flowSelectLayout.stepW >= 200, "流程步进器下拉框应保持可读宽度");
      await page.click("#node-shop-api");
      await page.waitForSelector("#inspector.open");
      assert.ok(await page.locator("#flow-player").evaluate((el) => el.classList.contains("open")), "流程播放时单击节点检视不应静默关闭流程步进器");
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.getElementById("inspector")?.classList.contains("open"));
      await page.click("#flowsBtn");
      await page.waitForSelector("#flows-menu.open");
      const flowsMenuAbovePlayer = await page.evaluate(() => {
        const menu = document.getElementById("flows-menu");
        const item = menu?.querySelector("[data-flow-pick]");
        if (!menu || !item) return false;
        const r = item.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return hit !== null && menu.contains(hit);
      });
      assert.equal(flowsMenuAbovePlayer, true, "流程播放时打开的流程菜单应浮在流程步进器上方并可点击");
      await page.click("#flowsBtn");
      await page.waitForFunction(() => !document.getElementById("flows-menu")?.classList.contains("open"));
      await page.click("#flow-close");
      await page.waitForFunction(() => !document.getElementById("flow-player")?.classList.contains("open"));

      await page.click("#edgeLabelModeBtn");
      await page.click("#edgeLabelModeBtn");
      await page.waitForFunction(() => {
        const pill = document.querySelector(".wb-edge-pill.is-quiet");
        return pill !== null && getComputedStyle(pill).opacity === "0";
      });
      const quietPillStyle = await page.evaluate(() => {
        const pill = document.querySelector(".wb-edge-pill.is-quiet") as HTMLElement | null;
        if (!pill) return null;
        const cs = getComputedStyle(pill);
        return { opacity: cs.opacity, pointerEvents: cs.pointerEvents };
      });
      assert.ok(quietPillStyle !== null, "仅悬停模式下应存在静默边标签");
      assert.equal(quietPillStyle!.opacity, "0", "静默边标签应完全透明隐藏而非浮空灰点");
      assert.equal(quietPillStyle!.pointerEvents, "none", "静默边标签不应拦截点击");

      await page.click("#node-shop-reports");
      await page.waitForSelector("#inspector.open");
      await page.waitForFunction(() => {
        const pills = [...document.querySelectorAll(".wb-edge-pill.is-quiet.is-ghost")];
        return pills.length > 0 && pills.every((p) => getComputedStyle(p).opacity === "0");
      });
      const quietGhostStyle = await page.evaluate(() => {
        const pill = document.querySelector(".wb-edge-pill.is-quiet.is-ghost") as HTMLElement | null;
        if (!pill) return null;
        const cs = getComputedStyle(pill);
        return { opacity: cs.opacity, pointerEvents: cs.pointerEvents };
      });
      assert.ok(quietGhostStyle !== null, "选中无关节点时静默边标签应同时带 is-ghost 与 is-quiet");
      assert.equal(quietGhostStyle!.opacity, "0", "选中无关节点时静默边标签叠加 is-ghost 仍应保持完全透明");
      assert.equal(quietGhostStyle!.pointerEvents, "none", "选中无关节点时静默边标签叠加 is-ghost 仍不应拦截点击");
      await page.keyboard.press("Escape");
      await page.waitForFunction(() => !document.getElementById("inspector")?.classList.contains("open"));
      await page.click("#edgeLabelModeBtn");

      await page.click("#filterBtn");
      await page.waitForSelector("#filter-strip.open");
      const filterText = (await page.locator("#filter-strip").textContent()) ?? "";
      assert.ok(filterText.includes("含业务规则") && filterText.includes("核心业务") && !filterText.includes("#external"), `筛选栏应显示人类标签并隐藏重复 #external：${filterText}`);
      await page.click('#filter-strip [data-lens-verify="1"]');
      assert.equal(
        await page.locator("#filter-strip").evaluate((el) => el.classList.contains("open") && getComputedStyle(el).display !== "none"),
        true,
        "点击验证覆盖芯片后透镜浮层不应自动关闭",
      );
      await page.click('#filter-strip [data-lens-focus="1"]');
      assert.equal(
        await page.locator("#filter-strip").evaluate((el) => el.classList.contains("open") && getComputedStyle(el).display !== "none"),
        true,
        "点击聚焦芯片后透镜浮层不应自动关闭",
      );
      await page.click('#filter-strip [data-lens-clear="1"]');
      assert.equal(
        await page.locator("#filter-strip").evaluate((el) => el.classList.contains("open") && getComputedStyle(el).display !== "none"),
        true,
        "点击清除后透镜浮层不应自动关闭",
      );
      await page.mouse.click(1200, 700);
      await page.waitForFunction(() => !document.getElementById("filter-strip")?.classList.contains("open"));
        } finally {
          await page.close();
        }
      };

      const runDesktopC = async (): Promise<void> => {
        const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
        try {
          page.on("pageerror", (err) => errors.push(err.message));
          await page.goto(pathToFileURL(indexPath).href, { waitUntil: "domcontentloaded" });
          await page.waitForSelector("#node-shop");

      await page.click("#navToggle");
      await page.waitForFunction(() => !document.getElementById("app")?.classList.contains("nav-closed"));
      const sidebarText = (await page.locator("#sidebar").textContent()) ?? "";
      assert.ok(
        sidebarText.includes("系统架构") &&
          sidebarText.includes("部署拓扑") &&
          sidebarText.includes("业务规则") &&
          sidebarText.includes("协作流程") &&
          sidebarText.includes("规则依赖全景") &&
          sidebarText.includes("多方协作流程"),
        `左侧目录应使用概念转译后的 4 分区与页面标题：${sidebarText}`,
      );
      const desktopNavLensClearance = await page.evaluate(() => {
        const sb = document.getElementById("sidebar")!.getBoundingClientRect();
        const lens = document.getElementById("hud-lens-row")!.getBoundingClientRect();
        return { sbRight: sb.right, lensLeft: lens.left };
      });
      assert.ok(desktopNavLensClearance.lensLeft >= desktopNavLensClearance.sbRight, "桌面端展开目录时透镜栏应右移避开侧边栏");
      await page.fill("#search", "不存在的视图关键字");
      await page.waitForSelector(".tree-empty");
      assert.equal(await page.locator("#search-meta").evaluate((el) => el.classList.contains("visible")), false, "搜索无结果时不应重复显示顶部清空栏");
      await page.click('[data-clear-search="1"]');
      await page.waitForFunction(() => document.querySelectorAll(".tree-empty").length === 0);

      await page.click("#tabModel");
      await page.waitForSelector('#model-tree [data-model-fqn="shop.api"]');
      await page.click("#tabViews");
      await page.waitForSelector('#tree [data-nav="layers"]');

      await page.click('#tree [data-nav="layers"]');
      await page.waitForFunction(() => document.getElementById("app")?.classList.contains("nav-closed"));
      await page.waitForSelector("#node-shop_api");
      await page.click("#flowsBtn");
      await page.waitForSelector("#flows-menu.open");
      await page.locator("#flows-menu [data-flow-pick]").first().click();
      await page.waitForFunction(() => location.hash !== "#/layers");
      await page.click("#flow-close");
      await page.waitForFunction(() => !document.getElementById("flow-player")?.classList.contains("open"));
      await page.click("#navToggle");
      await page.waitForSelector('#tree [data-nav="layers"]');
      await page.click('#tree [data-nav="layers"]');
      await page.waitForSelector("#node-shop_api");
      await page.dblclick("#node-shop_api");
      await page.waitForFunction(() => location.hash === "#/contract%3Ashop_api");

      await page.click("#navToggle");
      await page.waitForSelector('#tree [data-nav="wirings"]');
      await page.click('#tree [data-nav="wirings"]');
      await page.waitForFunction(() => location.hash === "#/wirings");
      await page.locator('#sheet-host [data-open^="wiring:"]').first().click();
      await page.waitForFunction(() => location.hash.startsWith("#/wiring%3A"));

      const traceTrigger = page.locator('#sheet-host [data-open^="trace:"]');
      if ((await traceTrigger.count()) > 0) {
        await traceTrigger.first().click();
        await page.waitForFunction(() => location.hash.startsWith("#/trace%3A"));
        await page.waitForSelector("#dv-step-counter");
        const modeBtn = page.locator("#sheet-host [data-scrubber-mode]");
        assert.equal((await modeBtn.textContent())?.trim(), "全部正常显示");
        await modeBtn.click();
        assert.equal((await modeBtn.textContent())?.trim(), "仅突出当前步");
        await modeBtn.click();
        assert.equal((await modeBtn.textContent())?.trim(), "全部正常显示");
        const beforeStep = await page.locator("#dv-step-counter").textContent();
        await page.keyboard.press("j");
        await page.waitForFunction((prev) => document.getElementById("dv-step-counter")?.textContent !== prev, beforeStep);
      }

      await page.evaluate(() => {
        const input = document.getElementById("ssot-route") as HTMLInputElement;
        input.value = "shopLayer";
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
      await page.waitForFunction(() => location.hash === "#/shopLayer");

      await page.setViewportSize({ width: 1024, height: 768 });
      await page.evaluate(() => document.documentElement.classList.add("in-artideck", "artideck-composer"));
      await page.click("#node-shop-api");
      await page.waitForSelector("#inspector.open");
      const artideckMidClearance = await page.evaluate(() => {
        const insp = document.getElementById("inspector")!.getBoundingClientRect();
        const zoom = document.getElementById("hud-zoom-pill")!.getBoundingClientRect();
        return { inspGap: window.innerHeight - insp.bottom, zoomGap: window.innerHeight - zoom.bottom };
      });
      assert.ok(artideckMidClearance.inspGap >= 100, "Artideck 桌面中窄屏检视器应避开底部栏");
      assert.ok(artideckMidClearance.zoomGap >= 100, "Artideck 桌面中窄屏缩放栏应避开底部栏");
      await page.evaluate(() => document.documentElement.classList.remove("in-artideck", "artideck-composer"));

      await page.emulateMedia({ colorScheme: "dark" });
      await page.click("#flowsBtn");
      await page.waitForSelector("#flows-menu.open");
      await page.locator("#flows-menu [data-flow-pick]").first().click();
      await page.waitForSelector("#flow-player.open");
      const darkTargets: [string, string, string?][] = [
        ["canvas", "#spatial-canvas"],
        ["hudPill", ".hud-pill"],
        ["node", '.wb-node:not([data-kind="store"]):not(.is-flow-active):not(.is-flow-target):not(.is-flow-crash)', ".wb-node"],
        ["inspector", "#inspector"],
        ["flowPlayer", "#flow-player"],
      ];
      await page.waitForFunction((targets) => {
        const brightness = (css: string): number => {
          const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(css);
          return m === null ? Infinity : (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3;
        };
        return targets.every(([, selector, fallback]) => {
          const el = document.querySelector(selector) ?? (fallback === undefined ? null : document.querySelector(fallback));
          return el !== null && brightness(getComputedStyle(el).backgroundColor) < 60;
        });
      }, darkTargets);
      const darkProbe = await page.evaluate((targets) => {
        const brightness = (css: string): number => {
          const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(css);
          if (!m) return -1;
          return (Number(m[1]) + Number(m[2]) + Number(m[3])) / 3;
        };
        const inspectEl = (el: Element | null) => {
          if (!el) return null;
          const cs = getComputedStyle(el);
          return { bg: brightness(cs.backgroundColor), fg: brightness(cs.color) };
        };
        return Object.fromEntries(targets.map(([name, selector, fallback]) => [
          name,
          inspectEl(document.querySelector(selector) ?? (fallback === undefined ? null : document.querySelector(fallback))),
        ]));
      }, darkTargets);
      for (const [name, sample] of Object.entries(darkProbe)) {
        assert.ok(sample !== null, `暗色模式下应可读取 ${name} 的样式`);
        assert.ok(sample!.bg >= 0 && sample!.bg < 60, `暗色模式下 ${name} 背景应为深色 (bg=${sample!.bg})`);
        assert.ok(sample!.fg > 180, `暗色模式下 ${name} 文字应为高对比浅色 (fg=${sample!.fg})`);
      }
      await page.click("#flow-close");
      await page.waitForFunction(() => !document.getElementById("flow-player")?.classList.contains("open"));
      await page.emulateMedia({ colorScheme: "light" });
        } finally {
          await page.close();
        }
      };

      const runMobileA = async (): Promise<void> => {
      const mobilePage = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
      try {
      mobilePage.on("pageerror", (err) => errors.push(err.message));
      await mobilePage.goto(pathToFileURL(indexPath).href, { waitUntil: "domcontentloaded" });
      await mobilePage.waitForSelector("#node-shop");

      const touchActions = await mobilePage.evaluate(() => ({
        canvas: getComputedStyle(document.getElementById("spatial-canvas")!).touchAction,
        stage: getComputedStyle(document.getElementById("stage")!).touchAction,
        node: getComputedStyle(document.getElementById("node-shop")!).touchAction,
      }));
      assert.equal(touchActions.canvas, "none", "空间画布应禁用浏览器默认手势缩放");
      assert.equal(touchActions.stage, "none", "画布舞台应禁用浏览器默认手势缩放");
      assert.equal(touchActions.node, "none", "画布节点应禁用浏览器默认触摸滚动");

      const checkHudLayout = async (width: number, height: number) =>
        mobilePage.evaluate(({ w, h }) => {
          const box = (id: string) => {
            const r = document.getElementById(id)!.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
          };
          const topBar = box("hud-top-bar");
          const lensRow = box("hud-lens-row");
          const zoomPill = box("hud-zoom-pill");
          const overlaps = (a: typeof topBar, b: typeof topBar) =>
            a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          const inside = (r: typeof topBar) =>
            r.left >= 0 && r.top >= 0 && r.right <= w && r.bottom <= h && r.width > 0 && r.height > 0;
          return {
            topBar,
            lensRow,
            zoomPill,
            overlapTopLens: overlaps(topBar, lensRow),
            overlapTopZoom: overlaps(topBar, zoomPill),
            overlapLensZoom: overlaps(lensRow, zoomPill),
            zoomInside: inside(zoomPill),
          };
        }, { w: width, h: height });

      const portraitLayout = await checkHudLayout(390, 844);
      assert.equal(portraitLayout.overlapTopLens, false, "竖屏顶栏与透镜栏不应重叠");
      assert.equal(portraitLayout.overlapTopZoom, false, "竖屏顶栏与缩放栏不应重叠");
      assert.equal(portraitLayout.overlapLensZoom, false, "竖屏透镜栏与缩放栏不应重叠");
      assert.equal(portraitLayout.zoomInside, true, "竖屏缩放栏应完整位于视口内");
      assert.ok(portraitLayout.zoomPill.height > portraitLayout.zoomPill.width, "竖屏缩放栏应为纵向紧凑条");
      assert.ok(portraitLayout.zoomPill.left > 195, "竖屏缩放栏应锚定在右下角");

      await mobilePage.evaluate(() => document.documentElement.classList.add("in-artideck", "artideck-composer"));
      const portraitArtideck = await checkHudLayout(390, 844);
      assert.equal(portraitArtideck.zoomInside, true, "Artideck 竖屏缩放栏应完整位于视口内");
      assert.equal(portraitArtideck.overlapLensZoom, false, "Artideck 竖屏透镜栏与缩放栏不应重叠");
      assert.ok(844 - portraitArtideck.zoomPill.bottom >= 100, "本机 Artideck 竖屏缩放栏应避开底部输入栏");
      await mobilePage.evaluate(() => document.documentElement.classList.remove("artideck-composer"));
      const portraitCloud = await checkHudLayout(390, 844);
      const cloudGap = 844 - portraitCloud.zoomPill.bottom;
      assert.ok(cloudGap <= 16, `Artideck Cloud 竖屏缩放栏应贴底，实际留空 ${cloudGap}px`);
      assert.ok(844 - portraitCloud.lensRow.bottom <= 16, `Artideck Cloud 竖屏透镜栏应贴底，实际留空 ${844 - portraitCloud.lensRow.bottom}px`);
      await mobilePage.setViewportSize({ width: 820, height: 1180 });
      await mobilePage.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const tabletCloud = await checkHudLayout(820, 1180);
      assert.ok(1180 - tabletCloud.zoomPill.bottom <= 16, `Artideck Cloud 平板缩放栏应贴底，实际留空 ${1180 - tabletCloud.zoomPill.bottom}px`);
      await mobilePage.evaluate(() => document.documentElement.classList.add("artideck-composer"));
      const tabletLocal = await checkHudLayout(820, 1180);
      assert.ok(1180 - tabletLocal.zoomPill.bottom >= 100, "本机 Artideck 平板缩放栏应避开底部输入栏");
      await mobilePage.setViewportSize({ width: 390, height: 844 });
      await mobilePage.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await mobilePage.evaluate(() => document.documentElement.classList.remove("in-artideck", "artideck-composer"));

      const mobileBaseline = await mobilePage.evaluate(() => {
        const vp = document.querySelector('meta[name="viewport"]')?.getAttribute("content") ?? "";
        const themeLight = document.querySelector('meta[name="theme-color"][media*="light"]')?.getAttribute("content") ?? "";
        const themeDark = document.querySelector('meta[name="theme-color"][media*="dark"]')?.getAttribute("content") ?? "";
        const hudIds = ["navToggle", "viewMetaBtn", "cmdSearchBtn", "status", "flowsBtn", "filterBtn", "zoomIn", "zoomOut", "fit"];
        const heights: Record<string, number> = {};
        for (const id of hudIds) {
          const el = document.getElementById(id);
          heights[id] = el ? Math.round(el.getBoundingClientRect().height) : 0;
        }
        const metaW = Math.round(document.getElementById("viewMetaBtn")!.getBoundingClientRect().width);
        return { vp, themeLight, themeDark, heights, metaW };
      });
      assert.ok(mobileBaseline.vp.includes("viewport-fit=cover"), "viewport meta 应包含 viewport-fit=cover");
      assert.ok(mobileBaseline.vp.includes("interactive-widget=resizes-content"), "viewport meta 应包含 interactive-widget=resizes-content");
      assert.ok(!mobileBaseline.vp.includes("user-scalable=no") && !mobileBaseline.vp.includes("maximum-scale=1"), "viewport meta 不应禁用缩放");
      assert.ok(mobileBaseline.themeLight.length > 0 && mobileBaseline.themeDark.length > 0, "应同时提供亮/暗双 theme-color meta");
      for (const [id, h] of Object.entries(mobileBaseline.heights)) {
        assert.ok(h >= 36 && h <= 40, `移动端主 HUD 按钮 #${id} 高度应在 36–40px，实际 ${h}px`);
      }
      assert.ok(mobileBaseline.metaW >= 120, `移动端顶栏视图标题按钮宽度应 >= 120px，实际 ${mobileBaseline.metaW}px`);

      await mobilePage.click('#mobileModeToggle [data-mobile-mode="cards"]');
      await mobilePage.waitForFunction(() => !document.getElementById("mobile-card-list")?.classList.contains("hidden"));
      const drillCardBtnH = await mobilePage.locator('#mobile-card-list [data-mcard-drill="shopLayer"]').evaluate((el) => Math.round(el.getBoundingClientRect().height));
      assert.ok(drillCardBtnH >= 44, `卡片列表进入下层按钮高度应 >= 44px，实际 ${drillCardBtnH}px`);
      await mobilePage.click('#mobile-card-list [data-mcard-drill="shopLayer"]');
      await mobilePage.waitForFunction(() => location.hash === "#/shopLayer");
      await mobilePage.waitForSelector('#mobile-card-list [data-mcard-open="contract:shop_api"]');
      await mobilePage.click('#mobile-card-list [data-mcard-open="contract:shop_api"]');
      await mobilePage.waitForFunction(() => location.hash === "#/contract%3Ashop_api");
      const crossOriginMeta = await mobilePage.evaluate(() => {
        const up = document.getElementById("mobileUpBtn");
        const meta = document.getElementById("viewMetaBtn");
        return {
          upVisible: Boolean(up && !up.classList.contains("hidden") && up.getBoundingClientRect().height >= 36),
          metaW: meta ? Math.round(meta.getBoundingClientRect().width) : 0,
        };
      });
      assert.equal(crossOriginMeta.upVisible, true, "跨分区跳转后移动端返回按钮应可见且高度 >= 36px");
      assert.ok(crossOriginMeta.metaW >= 120, `跨分区跳转后视图标题按钮宽度仍应 >= 120px，实际 ${crossOriginMeta.metaW}px`);
      await mobilePage.click("#mobileUpBtn");
      await mobilePage.waitForFunction(() => location.hash === "#/shopLayer");
      await mobilePage.click("#mobileUpBtn");
      await mobilePage.waitForFunction(() => location.hash === "#/index");
      await mobilePage.click('#mobileModeToggle [data-mobile-mode="map"]');
      await mobilePage.waitForFunction(() => !document.getElementById("spatial-canvas")?.classList.contains("hidden"));
      await mobilePage.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

      const dragResult = await mobilePage.evaluate(() => {
        const canvas = document.getElementById("spatial-canvas")!;
        const stage = document.getElementById("stage")!;
        const beforeX = stage.getBoundingClientRect().left;
        const startX = 110;
        const startY = 380;
        const makeTouch = (id: number, target: Element, x: number, y: number) =>
          new Touch({ identifier: id, target, clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y });
        const startTouch = makeTouch(1, canvas, startX, startY);
        canvas.dispatchEvent(new TouchEvent("touchstart", {
          bubbles: true,
          cancelable: true,
          touches: [startTouch],
          targetTouches: [startTouch],
          changedTouches: [startTouch],
        }));
        let allMovePrevented = true;
        for (let step = 1; step <= 10; step++) {
          const x = startX + step * 18;
          const t = makeTouch(1, canvas, x, startY);
          const ev = new TouchEvent("touchmove", {
            bubbles: true,
            cancelable: true,
            touches: [t],
            targetTouches: [t],
            changedTouches: [t],
          });
          canvas.dispatchEvent(ev);
          if (!ev.defaultPrevented) allMovePrevented = false;
        }
        const endTouch = makeTouch(1, canvas, startX + 180, startY);
        canvas.dispatchEvent(new TouchEvent("touchend", {
          bubbles: true,
          cancelable: true,
          touches: [],
          targetTouches: [],
          changedTouches: [endTouch],
        }));
        const afterX = stage.getBoundingClientRect().left;
        return { deltaX: afterX - beforeX, allMovePrevented };
      });
      assert.equal(dragResult.allMovePrevented, true, "单指拖动每一步 touchmove 均应阻止浏览器默认滚动接管");
      assert.ok(dragResult.deltaX >= 150, `单指拖动 180px 应连续平移画布至少 150px，实际 ${dragResult.deltaX}px`);

      await mobilePage.click("#fit");
      await mobilePage.waitForFunction(() => {
        const node = document.getElementById("node-shop");
        if (!node) return false;
        const r = node.getBoundingClientRect();
        return r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight;
      });
      await mobilePage.tap("#node-shop");
      await mobilePage.waitForSelector("#inspector.open");
      assert.ok(await mobilePage.locator("#node-shop").evaluate((el) => el.classList.contains("is-selected")), "移动端单指轻点仍应选中节点");
      await mobilePage.keyboard.press("Escape");
      await mobilePage.waitForFunction(() => !document.getElementById("inspector")?.classList.contains("open"));

      const beforeZoom = Number.parseInt((await mobilePage.locator("#zoomReset").textContent()) ?? "0", 10);
      await mobilePage.evaluate(() => {
        const canvas = document.getElementById("spatial-canvas")!;
        const node = document.getElementById("node-shop")!;
        const nr = node.getBoundingClientRect();
        const cx = Math.max(80, Math.min(window.innerWidth - 80, nr.left + nr.width / 2));
        const cy = Math.max(140, Math.min(window.innerHeight - 140, nr.top + nr.height / 2));
        const makeTouch = (id: number, target: Element, x: number, y: number) =>
          new Touch({ identifier: id, target, clientX: x, clientY: y, pageX: x, pageY: y, screenX: x, screenY: y });
        const t1a = makeTouch(1, node, cx - 30, cy);
        const t2a = makeTouch(2, canvas, cx + 30, cy);
        node.dispatchEvent(new TouchEvent("touchstart", {
          bubbles: true,
          cancelable: true,
          touches: [t1a],
          targetTouches: [t1a],
          changedTouches: [t1a],
        }));
        canvas.dispatchEvent(new TouchEvent("touchstart", {
          bubbles: true,
          cancelable: true,
          touches: [t1a, t2a],
          targetTouches: [t2a],
          changedTouches: [t2a],
        }));
        const t1b = makeTouch(1, node, cx - 75, cy);
        const t2b = makeTouch(2, canvas, cx + 75, cy);
        canvas.dispatchEvent(new TouchEvent("touchmove", {
          bubbles: true,
          cancelable: true,
          touches: [t1b, t2b],
          targetTouches: [t1b, t2b],
          changedTouches: [t1b, t2b],
        }));
        canvas.dispatchEvent(new TouchEvent("touchend", {
          bubbles: true,
          cancelable: true,
          touches: [t2b],
          targetTouches: [t2b],
          changedTouches: [t1b],
        }));
        canvas.dispatchEvent(new TouchEvent("touchend", {
          bubbles: true,
          cancelable: true,
          touches: [],
          targetTouches: [],
          changedTouches: [t2b],
        }));
        node.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX: cx, clientY: cy }));
      });
      const afterZoom = Number.parseInt((await mobilePage.locator("#zoomReset").textContent()) ?? "0", 10);
      assert.ok(afterZoom > beforeZoom, `双指捏合放大应提高画布缩放比例：${beforeZoom}% -> ${afterZoom}%`);
      assert.equal(
        await mobilePage.locator("#inspector").evaluate((el) => el.classList.contains("open")),
        false,
        "双指缩放结束后不应误触发节点选中与检视器打开",
      );
      } finally {
        await mobilePage.close();
      }
      };

      const runMobileB = async (): Promise<void> => {
      const mobilePage = await browser.newPage({ viewport: { width: 390, height: 660 }, hasTouch: true });
      try {
      mobilePage.on("pageerror", (err) => errors.push(err.message));
      await mobilePage.goto(pathToFileURL(indexPath).href, { waitUntil: "domcontentloaded" });
      await mobilePage.waitForSelector("#node-shop");
      const checkHudLayout = async (width: number, height: number) =>
        mobilePage.evaluate(({ w, h }) => {
          const box = (id: string) => {
            const r = document.getElementById(id)!.getBoundingClientRect();
            return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
          };
          const topBar = box("hud-top-bar");
          const lensRow = box("hud-lens-row");
          const zoomPill = box("hud-zoom-pill");
          const overlaps = (a: typeof topBar, b: typeof topBar) =>
            a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          const inside = (r: typeof topBar) =>
            r.left >= 0 && r.top >= 0 && r.right <= w && r.bottom <= h && r.width > 0 && r.height > 0;
          return {
            topBar,
            lensRow,
            zoomPill,
            overlapTopLens: overlaps(topBar, lensRow),
            overlapTopZoom: overlaps(topBar, zoomPill),
            overlapLensZoom: overlaps(lensRow, zoomPill),
            zoomInside: inside(zoomPill),
          };
        }, { w: width, h: height });

      await mobilePage.evaluate(() => document.documentElement.classList.add("in-artideck"));
      await mobilePage.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      await mobilePage.click("#fit");
      await mobilePage.waitForFunction(() => {
        const card = document.getElementById("node-shop");
        if (!card) return false;
        const title = card.querySelector(".wb-node-title");
        return title !== null && parseFloat(getComputedStyle(title).fontSize) >= 22;
      });
      const mobileCardProbe = await mobilePage.evaluate(() => {
        const card = document.getElementById("node-shop")!;
        const title = card.querySelector(".wb-node-title") as HTMLElement;
        const inner = card.querySelector(".wb-node-inner") as HTMLElement;
        const cardRect = card.getBoundingClientRect();
        let minTop = Infinity;
        let maxBottom = -Infinity;
        let visibleChildren = 0;
        for (const child of Array.from(inner.children) as HTMLElement[]) {
          if (getComputedStyle(child).display === "none") continue;
          const r = child.getBoundingClientRect();
          if (r.height <= 0) continue;
          visibleChildren += 1;
          minTop = Math.min(minTop, r.top);
          maxBottom = Math.max(maxBottom, r.bottom);
        }
        const fillRatio = cardRect.height > 0 && maxBottom > minTop ? (maxBottom - minTop) / cardRect.height : 0;
        return {
          titleFontSize: parseFloat(getComputedStyle(title).fontSize),
          visibleChildren,
          fillRatio,
        };
      });
      assert.ok(mobileCardProbe.titleFontSize >= 22, `移动端画布卡片标题字号应 >= 22px，实际 ${mobileCardProbe.titleFontSize}px`);
      assert.ok(mobileCardProbe.visibleChildren >= 2, `移动端画布卡片应展示标题与上下文摘要，实际可见块数 ${mobileCardProbe.visibleChildren}`);
      assert.ok(mobileCardProbe.fillRatio >= 0.6, `移动端画布卡片内容应至少占满 60% 高度以避免大片空黑，实际 ${(mobileCardProbe.fillRatio * 100).toFixed(1)}%`);

      await mobilePage.tap("#node-shop");
      await mobilePage.waitForSelector("#inspector.open");
      await mobilePage.evaluate(async () => {
        await Promise.allSettled(document.getElementById("inspector")!.getAnimations().map((motion) => motion.finished));
        const card = document.getElementById("node-shop")!;
        for (let before = NaN, now = card.getBoundingClientRect().top; now !== before; now = card.getBoundingClientRect().top) {
          before = now;
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        }
      });
      const safariSheetProbe = await mobilePage.evaluate(() => {
        const insp = document.getElementById("inspector")!.getBoundingClientRect();
        const head = document.getElementById("inspector-head")!.getBoundingClientRect();
        const tabs = document.getElementById("inspector-tabs")!.getBoundingClientRect();
        const body = document.getElementById("inspector-body")!.getBoundingClientRect();
        const hudTop = document.getElementById("hud-top-bar")!.getBoundingClientRect();
        const node = document.getElementById("node-shop")!.getBoundingClientRect();
        const visibleBodyH = Math.max(0, Math.min(body.bottom, insp.bottom) - Math.max(body.top, insp.top));
        return {
          chromeH: Math.round(head.height + tabs.height),
          bodyH: Math.round(visibleBodyH),
          nodeTop: Math.round(node.top),
          nodeBottom: Math.round(node.bottom),
          hudBottom: Math.round(hudTop.bottom),
          inspTop: Math.round(insp.top),
        };
      });
      assert.ok(safariSheetProbe.chromeH <= 145, `真实 iPhone Safari (390x660) 检视器顶栏总高应 <= 145px，实际 ${safariSheetProbe.chromeH}px`);
      assert.ok(safariSheetProbe.bodyH >= 180, `真实 iPhone Safari (390x660) Peek 模式检视器正文可见高度应 >= 180px，实际 ${safariSheetProbe.bodyH}px`);
      assert.ok(safariSheetProbe.nodeTop >= safariSheetProbe.hudBottom - 2, `选中卡片不应被顶栏遮挡 (nodeTop=${safariSheetProbe.nodeTop}, hudBottom=${safariSheetProbe.hudBottom})`);
      assert.ok(safariSheetProbe.nodeBottom <= safariSheetProbe.inspTop + 2, `选中卡片应居中在检视器上方不被遮挡 (nodeBottom=${safariSheetProbe.nodeBottom}, inspTop=${safariSheetProbe.inspTop})`);
      await mobilePage.keyboard.press("Escape");
      await mobilePage.waitForFunction(() => !document.getElementById("inspector")?.classList.contains("open"));
      await mobilePage.evaluate(() => document.documentElement.classList.remove("in-artideck"));

      await mobilePage.setViewportSize({ width: 844, height: 390 });
      await mobilePage.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const landscapeLayout = await checkHudLayout(844, 390);
      assert.equal(landscapeLayout.overlapTopLens, false, "横屏顶栏与透镜栏不应重叠");
      assert.equal(landscapeLayout.overlapTopZoom, false, "横屏顶栏与缩放栏不应重叠");
      assert.equal(landscapeLayout.overlapLensZoom, false, "横屏透镜栏与缩放栏不应重叠");
      assert.equal(landscapeLayout.zoomInside, true, "横屏缩放栏应完整位于视口内");
      assert.ok(landscapeLayout.zoomPill.height > landscapeLayout.zoomPill.width, "横屏缩放栏应为纵向紧凑条");
      assert.ok(landscapeLayout.zoomPill.left > 760 && landscapeLayout.zoomPill.bottom > 360, "横屏缩放栏应锚定在右下角");

      await mobilePage.evaluate(() => document.documentElement.classList.add("in-artideck", "artideck-composer"));
      const landscapeArtideck = await checkHudLayout(844, 390);
      assert.equal(landscapeArtideck.zoomInside, true, "Artideck 横屏缩放栏应完整位于视口内");
      assert.equal(landscapeArtideck.overlapLensZoom, false, "Artideck 横屏透镜栏与缩放栏不应重叠");
      const artideckBarOverlap =
        landscapeArtideck.zoomPill.left < 742 &&
        landscapeArtideck.zoomPill.right > 102 &&
        landscapeArtideck.zoomPill.top < 370 &&
        landscapeArtideck.zoomPill.bottom > 292;
      assert.equal(artideckBarOverlap, false, "Artideck 横屏缩放栏不应与底部居中 AI 评论栏 (x=102..742, y=292..370) 重叠");

      await mobilePage.tap("#node-shop");
      await mobilePage.waitForSelector("#inspector.open");
      const landscapeInspGap = await mobilePage.evaluate(() => 390 - document.getElementById("inspector")!.getBoundingClientRect().bottom);
      assert.ok(landscapeInspGap >= 100, `Artideck 横屏检视器应避开底部 100px 评论栏，实际留空 ${landscapeInspGap}px`);
      await mobilePage.keyboard.press("Escape");
      await mobilePage.waitForFunction(() => !document.getElementById("inspector")?.classList.contains("open"));

      await mobilePage.click("#flowsBtn");
      await mobilePage.waitForSelector("#flows-menu.open");
      await mobilePage.locator("#flows-menu [data-flow-pick]").first().click();
      await mobilePage.waitForSelector("#flow-player.open");
      const landscapeFlowGap = await mobilePage.evaluate(() => 390 - document.getElementById("flow-player")!.getBoundingClientRect().bottom);
      assert.ok(landscapeFlowGap >= 100, `Artideck 横屏流程步进器应避开底部 100px 评论栏，实际留空 ${landscapeFlowGap}px`);
      await mobilePage.click("#flow-close");
      await mobilePage.waitForFunction(() => !document.getElementById("flow-player")?.classList.contains("open"));
      } finally {
        await mobilePage.close();
      }
      };

      await Promise.all([runDesktopA(), runDesktopB(), runDesktopC(), runMobileA(), runMobileB()]);
      assert.deepEqual(errors, [], `浏览页面不应产生运行时脚本错误：${errors.join("; ")}`);
    }

    const model = join(design, "structure", "model.c4");
    writeFileSync(model, readFileSync(model, "utf8").replace("description '下单与记账'", "description '下单、退款与记账'"));
    await until(() => redraws() >= 2, 180_000, `改动之后的重画：\n${text()}`);
    assert.ok(readFileSync(indexPath, "utf8").includes("下单、退款与记账"), "改过的描述进了更新后的页面");

    writeFileSync(model, `${readFileSync(model, "utf8")}\nthis is not likec4\n`);
    await until(() => text().includes("build failed;"), 180_000, `broken design file:\n${text()}`);
    await until(() => readEmbeddedSite(indexPath).state.kind === "failed", 30_000, "page status bar indicates build failed");
    const failedSite = readEmbeddedSite(indexPath);
    assert.ok(failedSite.diagrams.some((d) => d.id === "index"), "keeps previous diagrams on build failure");
    assert.ok(failedSite.workbench !== null, "keeps previous workbench model on build failure");
    return 75;
  } finally {
    await server.stop();
  }
}
