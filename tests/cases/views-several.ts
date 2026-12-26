import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { format } from "../../cli/src/diag";
import type { Locale } from "../../cli/src/locale";
import { type SiteDiagram, buildSite } from "../../cli/src/site";
import { projectViewer } from "../../cli/src/viewer";
import { sceneDrawing } from "../../cli/src/viewer/static-scene";
import type { SceneFrame, SceneNode, SpatialScene } from "../../cli/src/viewer/types";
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
  user = actor 'User' { description 'Person placing orders' }
  shop = system 'Shop' {
    description 'Ordering and accounting'
    a = container 'Intake' { technology 'Service process' description 'Accepts orders' }
    b = store 'Orders DB' { technology 'Database' description 'Stores orders' }
    c = container 'Settlement' {
      technology 'Service process'
      description 'Settles orders'
      p = component 'Pricing' { description 'Computes amounts' }
      q = component 'Reconciliation' { description 'Reconciles entries' }
    }
    d = store 'Ledger' { technology 'Database' description 'Stores ledger entries' }
  }
  host = system 'Host' {
    #external
    description 'External process running plugins'
    main = container 'Host Process' {
      technology 'External process'
      description 'Drives plugins'
      core = component 'Scheduler' { description 'Advances turns' }
      plugin = component 'Settlement Plugin' {
        #owned #contract
        description 'Triggers settlement inside the host'
      }
    }
    cfg = store 'Host Config' { technology 'Local file' description 'Stores configuration' }
  }

  user -> shop 'Places order'
  shop -> host 'Reads config'
  user -> shop.a 'Submits order'
  shop.a -> shop.b 'Saves order'
  shop.c -> shop.d 'Records entry'
  shop.c -> host.cfg 'Reads rates'
  host.main -> host.cfg 'Reads settings'
  shop.c.p -> shop.d 'Records amount'
  shop.c.q -> host.cfg 'Reads rates'
  host.main.core -> host.main.plugin 'Triggers settlement'
  host.main.core -> host.cfg 'Reads settings'
}
views {
  view index { title 'System Context' include * }
  view shopOne of shop { title 'Intake View' include * exclude shop.c, shop.d }
  view shopTwo of shop { title 'Settlement View' include *, host.cfg exclude shop.a, shop.b }
  view cAlpha of shop.c { title 'Pricing View' include * exclude shop.c.q }
  view cBeta of shop.c { title 'Reconciliation View' include *, host.cfg exclude shop.c.p }
  view hostView of host { title 'Host Containers' include *, shop.c }
  view mainView of host.main { title 'Host Process Components' include * }
}
`;

const CONTRACT = "module host_main_plugin\nexports all\ndefinitions\ntypes\n  Hook = token;\nend host_main_plugin\n";

const EXPECTED_PARENTS = {
  index: null, shopOne: "index", shopTwo: "index", hostView: "index", cAlpha: "shopTwo", cBeta: "shopTwo", mainView: "hostView",
};

const sceneOf = (diagrams: readonly SiteDiagram[], id: string): SpatialScene => {
  const scene = diagrams.find((d) => d.id === id)?.scene;
  if (!scene) throw new Error(`${id} should have a scene`);
  return scene;
};
const cardOf = (diagrams: readonly SiteDiagram[], id: string, fqn: string): SceneNode => {
  const node = sceneOf(diagrams, id).nodes.find((n) => n.elementFqn === fqn);
  if (!node) throw new Error(`${id} should contain card ${fqn}: ${sceneOf(diagrams, id).nodes.map((n) => n.id).join(", ")}`);
  return node;
};
const frameOf = (diagrams: readonly SiteDiagram[], id: string, fqn: string): SceneFrame => {
  const frame = sceneOf(diagrams, id).frames.find((f) => f.elementFqn === fqn);
  if (!frame) throw new Error(`${id} should contain frame ${fqn}: ${sceneOf(diagrams, id).frames.map((f) => f.id).join(", ")}`);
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
    ok(JSON.stringify(actions) === JSON.stringify([["shopOne", "Intake View"], ["shopTwo", "Settlement View"]]), `inspector should list each view of an element by title: ${JSON.stringify(actions)}`);
    await page.click('#inspector-head .insp-cta-row [data-insp-open="shopTwo"]');
    await page.waitForSelector("#node-shop-c");
    await page.locator("#node-shop-c .wb-node-drill").click();
    await page.waitForSelector("#node-shop-c-p");
    ok((await page.locator('#crumbs [data-crumb="shopTwo"]').count()) === 1 && (await page.locator('#crumbs [data-crumb="shopOne"]').count()) === 0, "breadcrumbs should point back to the parent view that draws this element");

    await page.click('[data-frame-select="shop.c"]');
    await page.waitForSelector("#inspector.open");
    const siblings = await page.locator("#inspector-head .insp-cta-row [data-insp-open]").evaluateAll((els) => els.map((el) => el.getAttribute("data-insp-open")));
    ok(siblings.join() === "cBeta", `inside an element's own view, list only sibling views: ${siblings.join()}`);

    await page.dblclick("#node-shop-d");
    await page.waitForFunction(() => location.hash.startsWith("#/shopTwo"));
    ok(await page.locator("#node-shop-d").evaluate((el) => el.classList.contains("is-selected")), "opening an external-to-view element should navigate to its home view and select it");
    await page.click('#crumbs [data-crumb="index"]');
    await page.waitForFunction(() => location.hash === "#/index");

    await page.evaluate(() => { location.hash = "#/cBeta"; });
    await page.waitForSelector("#node-host");
    await page.click('[data-frame-select="host"]');
    await page.waitForSelector("#inspector.open");
    const hostActions = await page.locator("#inspector-head .insp-cta-row [data-insp-open]").evaluateAll((els) => els.map((el) => [el.getAttribute("data-insp-open"), el.getAttribute("data-insp-open-node"), el.classList.contains("insp-cta-primary")]));
    ok(JSON.stringify(hostActions) === JSON.stringify([["index", "host", true], ["hostView", null, false]]), `frame for an out-of-view system should open its home view first, then list its own views: ${JSON.stringify(hostActions)}`);

    await page.click("#navToggle");
    await page.waitForSelector('#tree [data-nav="cBeta"]');
    const tree = await page.locator("#tree [data-nav]").evaluateAll((els) => els.map((el) => el.getAttribute("data-nav")));
    ok([...tree.slice(tree.indexOf("shopTwo"), tree.indexOf("shopTwo") + 3)].join() === "shopTwo,cAlpha,cBeta", `navigation tree should nest child views under the parent view that draws the element: ${tree.join()}`);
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
    ok(overflow <= 0, `mobile inspector header must not overflow horizontally: ${overflow}px`);
    await phone.keyboard.press("Escape");
    await phone.waitForFunction(() => !document.getElementById("inspector")?.classList.contains("open"));
    await phone.click('#mobileModeToggle [data-mobile-mode="cards"]');
    const cards = await phone.locator('#mobile-card-list [data-mcard-node="shop.c"] [data-mcard-drill]').evaluateAll((els) => els.map((el) => el.getAttribute("data-mcard-drill")));
    ok(cards.join() === "cAlpha,cBeta", `mobile card should list each view of an element: ${cards.join()}`);
    const home = await phone.locator('#mobile-card-list [data-mcard-node="host.cfg"] [data-mcard-drill]').evaluateAll((els) => els.map((el) => el.getAttribute("data-mcard-drill")));
    ok(home.join() === "hostView", `out-of-view element in mobile card list should open its home view: ${home.join()}`);
    await phone.click('[data-mcard-filter="drill"]');
    const drillListed = await phone.locator('#mobile-card-list [data-mcard-node="shop.c"]').count();
    ok(drillListed === 1, `filtering by drillable cards should keep reference cards that have view buttons: ${drillListed}`);
    await phone.click('[data-mcard-filter="all"]');
  } finally {
    await phone.close();
  }
  ok(errors.length === 0, `page should have no runtime errors: ${errors.join("; ")}`);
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
      ok(Object.entries(EXPECTED_PARENTS).every(([id, parent]) => parents[id] === parent), `parent view should be the view that draws the element: ${JSON.stringify(parents)}`);
      ok(cardOf(all, "index", "shop").drillViewId === "shopOne", "opening an element should go to its first view");
      ok(cardOf(all, "shopTwo", "shop.c").drillViewId === "cAlpha", "child element should drill into its first view");
      for (const id of ["cAlpha", "cBeta"]) {
        const frame = frameOf(all, id, "shop.c");
        ok(frame.drillViewId === null && frame.stepUpViewId === "shopTwo", `frame in ${id} should not drill into sibling views and should step up to shopTwo: ${frame.drillViewId} / ${frame.stepUpViewId}`);
      }

      const elements = site.workbench.elements;
      ok(elements["shop.c"]?.homeViewId === "shopTwo" && elements["shop.a"]?.homeViewId === "shopOne" && elements["shop"]?.homeViewId === "index", "homeViewId should be the parent view that draws the element");
      ok(JSON.stringify(elements["shop.c"]?.ownViews) === JSON.stringify([{ id: "cAlpha", title: "Pricing View" }, { id: "cBeta", title: "Reconciliation View" }]), `element ownViews list: ${JSON.stringify(elements["shop.c"]?.ownViews)}`);

      for (const [view, fqn, home, origin] of [
        ["cAlpha", "shop.d", "shopTwo", "Shop"],
        ["mainView", "host.cfg", "hostView", "Host"],
      ] as const) {
        const node = cardOf(all, view, fqn);
        ok(node.drillViewId === null && node.primaryOpenId === home, `out-of-view element ${fqn} in ${view} should open ${home}: ${node.primaryOpenId}`);
        ok(node.kindLabel.endsWith(` · 来自 ${origin}`), `${fqn} in ${view} should show zh origin suffix for ${origin}: ${node.kindLabel}`);
      }
      const framed = cardOf(all, "cBeta", "host.cfg");
      ok(framed.primaryOpenId === "hostView" && framed.kindLabel === "外部数据存储", `omit origin suffix when already inside a system frame: ${framed.kindLabel}`);
      ok(frameOf(all, "cBeta", "host").drillViewId === null, "frame for out-of-view system should not drill into its own view");
      ok(cardOf(all, "shopOne", "user").primaryOpenId === "index" && cardOf(all, "shopOne", "user").kindLabel === "角色", "top-level out-of-view element opens index without origin suffix");
      ok(cardOf((await built("en")).diagrams, "cAlpha", "shop.d").kindLabel === "Data store · from Shop", "English origin suffix");

      const main = sceneOf(all, "mainView");
      const drawing = sceneDrawing({ id: "mainView", kind: "view", c4Level: "L3", title: "", description: "", scene: main }, "zh");
      const looks = Object.fromEntries(main.nodes.map((n, k) => [n.id, drawing.cards[k]!.external]));
      const plugin = cardOf(all, "mainView", "host.main.plugin");
      ok(!plugin.external && plugin.kindLabel === "组件" && looks["host.main.plugin"] === false && looks["host.main.core"] === true, `owned part inside host should render with native design styling: ${plugin.kindLabel} ${JSON.stringify(looks)}`);
      ok(plugin.contractModule === "host_main_plugin" && plugin.primaryOpenId === "contract:host_main_plugin", `owned part should link to its contract page: ${plugin.primaryOpenId}`);
      ok(frameOf(all, "mainView", "host.main").external && elements["host.main.plugin"]?.kindLabel === "组件", "host boundary remains external while owned part keeps native kind label");
      ok(main.legend.some((l) => l.id === "tag:owned" && !l.label.startsWith("#")), `owned tag legend entry should use human-readable label: ${main.legend.map((l) => l.label).join(" | ")}`);

      const out = join(root, "png");
      const rendered = await runSsot(["render", design, "--out", out]);
      const counts = Object.fromEntries(rendered.stdout.trim().split("\n").map((line) => { const [, id, relations] = line.split("\t"); return [id, Number(relations)]; }));
      ok(rendered.code === 0 && all.filter((d) => d.kind === "view").every((d) => counts[d.id] === d.edges.length), `third column of render output should equal edge count per view:\n${rendered.out}`);

      await browse(ok, projectViewer("several", all, { kind: "ok", diagnostics: 0 }, site.workbench, null, (t) => t, "zh").html);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
