import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { format } from "../../scripts/src/diag";
import type { Locale } from "../../scripts/src/locale";
import { type SiteDiagram, buildSite } from "../../scripts/src/site";
import { projectViewer } from "../../scripts/src/viewer";
import { sceneDrawing } from "../../scripts/src/viewer/static-scene";
import type { SceneFrame, SceneNode, SpatialScene } from "../../scripts/src/viewer/types";
import { testBrowser } from "../browser";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";
import { type Check, type Verdict, guarded } from "../verdict";

const C4 = `specification {
  element actor
  element system
  element container
  element store
  element component
  tag external
  tag contract
  tag owned
}
model {
  user = actor '用户' { description '下单的人' }
  shop = system '商店' {
    description '下单与记账'
    a = container '受理' { technology '服务进程' description '受理订单' }
    b = store '订单库' { technology '数据库' description '保存订单' }
    c = container '结算' {
      technology '服务进程'
      description '结算订单'
      p = component '计价' { description '计算金额' }
      q = component '对账' { description '核对账目' }
    }
    d = store '账本' { technology '数据库' description '保存账目' }
  }
  host = system '宿主' {
    #external
    description '运行插件的外部进程'
    main = container '宿主进程' {
      technology '外部进程'
      description '驱动插件'
      core = component '调度' { description '推进回合' }
      plugin = component '结算插件' {
        #owned #contract
        description '在宿主内触发结算'
      }
    }
    cfg = store '宿主配置' { technology '本机文件' description '保存配置' }
  }

  user -> shop '下单'
  shop -> host '读取配置'
  user -> shop.a '提交订单'
  shop.a -> shop.b '保存订单'
  shop.c -> shop.d '登记账目'
  shop.c -> host.cfg '读取费率'
  host.main -> host.cfg '读取设置'
  shop.c.p -> shop.d '登记金额'
  shop.c.q -> host.cfg '读取费率'
  host.main.core -> host.main.plugin '触发结算'
  host.main.core -> host.cfg '读取设置'
}
views {
  view index { title '系统上下文' include * }
  view shopOne of shop { title '受理主题' include * exclude shop.c, shop.d }
  view shopTwo of shop { title '结算主题' include *, host.cfg exclude shop.a, shop.b }
  view cAlpha of shop.c { title '计价主题' include * exclude shop.c.q }
  view cBeta of shop.c { title '对账主题' include *, host.cfg exclude shop.c.p }
  view hostView of host { title '宿主容器图' include *, shop.c }
  view mainView of host.main { title '宿主进程组件图' include * }
}
`;

const CONTRACT = "module host_main_plugin\nexports all\ndefinitions\ntypes\n  Hook = token;\nend host_main_plugin\n";

const EXPECTED_PARENTS = {
  index: null, shopOne: "index", shopTwo: "index", hostView: "index", cAlpha: "shopTwo", cBeta: "shopTwo", mainView: "hostView",
};

const sceneOf = (diagrams: readonly SiteDiagram[], id: string): SpatialScene => {
  const scene = diagrams.find((d) => d.id === id)?.scene;
  if (!scene) throw new Error(`${id} 应有图`);
  return scene;
};
const cardOf = (diagrams: readonly SiteDiagram[], id: string, fqn: string): SceneNode => {
  const node = sceneOf(diagrams, id).nodes.find((n) => n.elementFqn === fqn);
  if (!node) throw new Error(`${id} 里应有卡片 ${fqn}：${sceneOf(diagrams, id).nodes.map((n) => n.id).join(", ")}`);
  return node;
};
const frameOf = (diagrams: readonly SiteDiagram[], id: string, fqn: string): SceneFrame => {
  const frame = sceneOf(diagrams, id).frames.find((f) => f.elementFqn === fqn);
  if (!frame) throw new Error(`${id} 里应有边界框 ${fqn}：${sceneOf(diagrams, id).frames.map((f) => f.id).join(", ")}`);
  return frame;
};

async function browse(ok: Check, html: string): Promise<void> {
  const browser = await testBrowser();
  const errors: string[] = [];
  const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
  try {
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setContent(html, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("#node-shop");
    await page.click("#node-shop");
    await page.waitForSelector("#inspector.open");
    const actions = await page.locator("#inspector-head .insp-cta-row [data-insp-open]").evaluateAll((els) => els.map((el) => [el.getAttribute("data-insp-open"), el.querySelector(".insp-cta-lbl-desktop")?.textContent]));
    ok(JSON.stringify(actions) === JSON.stringify([["shopOne", "受理主题"], ["shopTwo", "结算主题"]]), `检查器应按标题列出元素的每张视图：${JSON.stringify(actions)}`);
    await page.click('#inspector-head .insp-cta-row [data-insp-open="shopTwo"]');
    await page.waitForSelector("#node-shop-c");
    await page.locator("#node-shop-c .wb-node-drill").click();
    await page.waitForSelector("#node-shop-c-p");
    ok((await page.locator('#crumbs [data-crumb="shopTwo"]').count()) === 1 && (await page.locator('#crumbs [data-crumb="shopOne"]').count()) === 0, "面包屑应回到画出该元素的那张父视图");

    await page.click('[data-frame-select="shop.c"]');
    await page.waitForSelector("#inspector.open");
    const siblings = await page.locator("#inspector-head .insp-cta-row [data-insp-open]").evaluateAll((els) => els.map((el) => el.getAttribute("data-insp-open")));
    ok(siblings.join() === "cBeta", `在元素自己的视图里只列出其余视图：${siblings.join()}`);

    await page.dblclick("#node-shop-d");
    await page.waitForFunction(() => location.hash.startsWith("#/shopTwo"));
    ok(await page.locator("#node-shop-d").evaluate((el) => el.classList.contains("is-selected")), "打开图外元素应来到它的所在视图并选中它");
    await page.click('#crumbs [data-crumb="index"]');
    await page.waitForFunction(() => location.hash === "#/index");

    await page.evaluate(() => { location.hash = "#/cBeta"; });
    await page.waitForSelector("#node-host");
    await page.click('[data-frame-select="host"]');
    await page.waitForSelector("#inspector.open");
    const hostActions = await page.locator("#inspector-head .insp-cta-row [data-insp-open]").evaluateAll((els) => els.map((el) => [el.getAttribute("data-insp-open"), el.getAttribute("data-insp-open-node"), el.classList.contains("insp-cta-primary")]));
    ok(JSON.stringify(hostActions) === JSON.stringify([["index", "host", true], ["hostView", null, false]]), `图外系统的边界框先打开所在视图，再列出它自己的视图：${JSON.stringify(hostActions)}`);

    await page.click("#navToggle");
    await page.waitForSelector('#tree [data-nav="cBeta"]');
    const tree = await page.locator("#tree [data-nav]").evaluateAll((els) => els.map((el) => el.getAttribute("data-nav")));
    ok([...tree.slice(tree.indexOf("shopTwo"), tree.indexOf("shopTwo") + 3)].join() === "shopTwo,cAlpha,cBeta", `目录应把下层视图列在画出该元素的父视图之下：${tree.join()}`);
  } finally {
    await page.close();
  }

  const phone = await browser.newPage({ viewport: { width: 390, height: 660 }, hasTouch: true });
  try {
    phone.on("pageerror", (e) => errors.push(e.message));
    await phone.setContent(html, { waitUntil: "domcontentloaded" });
    await phone.waitForSelector("#node-shop");
    await phone.evaluate(() => { location.hash = "#/shopTwo"; });
    await phone.waitForSelector("#node-shop-c");
    await phone.evaluate(() => document.getElementById("fit")?.click());
    await phone.locator("#node-shop-c").tap();
    await phone.waitForSelector("#inspector.open");
    const overflow = await phone.evaluate(() => {
      const head = document.getElementById("inspector-head")!;
      return head.scrollWidth - head.clientWidth;
    });
    ok(overflow <= 0, `手机检查器顶栏不应横向溢出：${overflow}px`);
    await phone.keyboard.press("Escape");
    await phone.waitForFunction(() => !document.getElementById("inspector")?.classList.contains("open"));
    await phone.click('#mobileModeToggle [data-mobile-mode="cards"]');
    const cards = await phone.locator('#mobile-card-list [data-mcard-node="shop.c"] [data-mcard-drill]').evaluateAll((els) => els.map((el) => el.getAttribute("data-mcard-drill")));
    ok(cards.join() === "cAlpha,cBeta", `手机卡片应列出元素的每张视图：${cards.join()}`);
    const home = await phone.locator('#mobile-card-list [data-mcard-node="host.cfg"] [data-mcard-drill]').evaluateAll((els) => els.map((el) => el.getAttribute("data-mcard-drill")));
    ok(home.join() === "hostView", `手机卡片里的图外元素应打开所在视图：${home.join()}`);
    await phone.click('[data-mcard-filter="drill"]');
    const drillListed = await phone.locator('#mobile-card-list [data-mcard-node="shop.c"]').count();
    ok(drillListed === 1, `筛选“有下钻”后，只有视图按钮的参照卡片仍应列出：${drillListed}`);
    await phone.click('[data-mcard-filter="all"]');
  } finally {
    await phone.close();
  }
  ok(errors.length === 0, `页面不应报错：${errors.join("; ")}`);
}

export function verifySeveralViews(): Promise<Verdict> {
  return guarded(async (ok) => {
    const root = scratchDir("ssot-views-several-");
    const design = join(root, "design");
    try {
      mkdirSync(join(design, "structure"), { recursive: true });
      mkdirSync(join(design, "contract"));
      writeFileSync(join(design, "structure", "model.c4"), C4);
      writeFileSync(join(design, "contract", "host.main.plugin.vdmsl"), CONTRACT);
      const built = async (locale: Locale) => {
        const site = await buildSite(join(design, "structure"), locale);
        if (site.kind !== "ok") throw new Error(site.diagnostics.map(format).join("\n"));
        return site;
      };
      const site = await built("zh");
      const all = site.diagrams;

      const parents = Object.fromEntries(all.filter((d) => d.kind === "view").map((d) => [d.id, d.parent]));
      ok(Object.entries(EXPECTED_PARENTS).every(([id, parent]) => parents[id] === parent), `父视图应是画出该元素的那张：${JSON.stringify(parents)}`);
      ok(cardOf(all, "index", "shop").drillViewId === "shopOne", "打开元素应到它的第一张视图");
      ok(cardOf(all, "shopTwo", "shop.c").drillViewId === "cAlpha", "子元素应到自己的第一张视图");
      for (const id of ["cAlpha", "cBeta"]) {
        const frame = frameOf(all, id, "shop.c");
        ok(frame.drillViewId === null && frame.stepUpViewId === "shopTwo", `${id} 的边界框不通向兄弟视图，上一级是 shopTwo：${frame.drillViewId} / ${frame.stepUpViewId}`);
      }

      const elements = site.workbench.elements;
      ok(elements["shop.c"]?.homeViewId === "shopTwo" && elements["shop.a"]?.homeViewId === "shopOne" && elements["shop"]?.homeViewId === "index", "所在视图应是父元素画出它的那张");
      ok(JSON.stringify(elements["shop.c"]?.ownViews) === JSON.stringify([{ id: "cAlpha", title: "计价主题" }, { id: "cBeta", title: "对账主题" }]), `元素的视图清单：${JSON.stringify(elements["shop.c"]?.ownViews)}`);

      for (const [view, fqn, home, origin] of [
        ["cAlpha", "shop.d", "shopTwo", "商店"],
        ["mainView", "host.cfg", "hostView", "宿主"],
      ] as const) {
        const node = cardOf(all, view, fqn);
        ok(node.drillViewId === null && node.primaryOpenId === home, `${view} 里的图外元素 ${fqn} 应打开 ${home}：${node.primaryOpenId}`);
        ok(node.kindLabel.endsWith(` · 来自 ${origin}`), `${view} 里的 ${fqn} 应注明来自哪个系统：${node.kindLabel}`);
      }
      const framed = cardOf(all, "cBeta", "host.cfg");
      ok(framed.primaryOpenId === "hostView" && framed.kindLabel === "外部数据存储", `已有系统边界框时不再注明来源：${framed.kindLabel}`);
      ok(frameOf(all, "cBeta", "host").drillViewId === null, "图外系统的边界框不通向它自己的视图");
      ok(cardOf(all, "shopOne", "user").primaryOpenId === "index" && cardOf(all, "shopOne", "user").kindLabel === "角色", "顶层图外元素打开 index 且不注明来源");
      ok(cardOf((await built("en")).diagrams, "cAlpha", "shop.d").kindLabel === "Data store · from 商店", "英文页面的来源说明");

      const main = sceneOf(all, "mainView");
      const drawing = sceneDrawing({ id: "mainView", kind: "view", c4Level: "L3", title: "", description: "", scene: main }, "zh");
      const looks = Object.fromEntries(main.nodes.map((n, k) => [n.id, drawing.cards[k]!.external]));
      const plugin = cardOf(all, "mainView", "host.main.plugin");
      ok(!plugin.external && plugin.kindLabel === "组件" && looks["host.main.plugin"] === false && looks["host.main.core"] === true, `宿主内的自有部件按本设计元素绘制：${plugin.kindLabel} ${JSON.stringify(looks)}`);
      ok(plugin.contractModule === "host_main_plugin" && plugin.primaryOpenId === "contract:host_main_plugin", `自有部件应连到它的契约页：${plugin.primaryOpenId}`);
      ok(frameOf(all, "mainView", "host.main").external && elements["host.main.plugin"]?.kindLabel === "组件", "宿主边界仍是外部，页面上自有部件不带外部字样");
      ok(main.legend.some((l) => l.id === "tag:owned" && !l.label.startsWith("#")), `自有部件的标签应有业务用语：${main.legend.map((l) => l.label).join(" | ")}`);

      const out = join(root, "png");
      const rendered = await runSsot(["render", design, "--out", out]);
      const counts = Object.fromEntries(rendered.stdout.trim().split("\n").map((line) => { const [, id, relations] = line.split("\t"); return [id, Number(relations)]; }));
      ok(rendered.code === 0 && all.filter((d) => d.kind === "view").every((d) => counts[d.id] === d.edges.length), `render 第三列应是每张图画出的关系数：\n${rendered.out}`);

      await browse(ok, projectViewer("several", all, { kind: "ok", diagnostics: 0 }, site.workbench, null, (t) => t, "zh").html);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
