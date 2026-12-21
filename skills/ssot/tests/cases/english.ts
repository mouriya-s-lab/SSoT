import assert from "node:assert/strict";
import { copyFileSync, cpSync, existsSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "../../scripts/src/site";
import { projectViewer } from "../../scripts/src/viewer";
import { renderStaticScenePage, serializeSceneSvg } from "../../scripts/src/viewer/static-scene";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";

const BASE = join(import.meta.dir, "..", "base");

interface ExplainReport {
  readonly items: readonly { readonly module: string; readonly key: string; readonly status: string }[];
}

async function explainWrite(design: string, args: readonly string[], patch: unknown): Promise<string> {
  const file = `${design}-patch.json`;
  writeFileSync(file, JSON.stringify(patch));
  try {
    const r = await runSsot(["explain", "write", design, ...args, "--file", file]);
    assert.equal(r.code, 0, r.out);
    return r.out;
  } finally {
    rmSync(file, { force: true });
  }
}

async function moduleStatus(design: string, args: readonly string[], module: string): Promise<string | undefined> {
  const r = await runSsot(["explain", "check", design, "--json", ...args]);
  const report = JSON.parse(r.out) as ExplainReport;
  return report.items.find((i) => i.module === module && i.key === "module")?.status;
}

function designText(dir: string): string {
  let text = "";
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) text += designText(path);
    else if (/\.(c4|vdmsl|qnt|json|md)$/.test(entry)) text += readFileSync(path, "utf8");
  }
  return text;
}

function withoutDiagnosticMessages(html: string): string {
  const re = /(<script type="application\/json" id="ssot-data">)([\s\S]*?)(<\/script>)/;
  const m = re.exec(html);
  assert.ok(m !== null, "页面应当包含 ssot-data 数据块");
  const site = JSON.parse(m[2]!) as { diagnostics: { message: string }[] };
  for (const d of site.diagnostics) d.message = "";
  return html.replace(re, () => `${m[1]}${JSON.stringify(site)}${m[3]}`);
}

function foreignRuns(text: string, source: string): string[] {
  return [...new Set([...text.matchAll(/[\p{Script=Han}\u3000-\u303f\uff01-\uff5e]+/gu)].map((m) => m[0]))]
    .filter((run) => /\p{Script=Han}/u.test(run) && !source.includes(run));
}

export async function verifyEnglishPage(): Promise<number> {
  let checks = 0;
  const design = realpathSync(scratchDir("ssot-english-"));
  cpSync(BASE, design, { recursive: true });
  try {
    await explainWrite(design, ["contract", "shop_ledger"], { module: { title: "账本中文标题", summary: "账本中文摘要" } });
    await explainWrite(design, ["--lang", "en", "contract", "shop_ledger"], { module: { title: "Ledger English title", summary: "Ledger English summary" } });
    await explainWrite(design, ["--lang", "en", "contract", "shop_api"], { module: { title: "Shop API English title", summary: "Shop API English summary" } });
    const zhFile = join(design, "explain/contract/shop_ledger.json"), enFile = join(design, "explain/en/contract/shop_ledger.json");
    assert.ok(readFileSync(zhFile, "utf8").includes("账本中文标题") && !readFileSync(zhFile, "utf8").includes("Ledger English title"), "中文讲解写在 explain/contract/");
    assert.ok(readFileSync(enFile, "utf8").includes("Ledger English title") && !readFileSync(enFile, "utf8").includes("账本中文标题"), "英文讲解写在 explain/en/contract/");
    assert.ok(!existsSync(join(design, "explain/contract/shop_api.json")) && existsSync(join(design, "explain/en/contract/shop_api.json")), "只写英文讲解时不产生中文讲解文件");
    checks += 3;

    assert.equal(await moduleStatus(design, ["--lang", "en"], "shop_api"), "fresh", "英文核查读 explain/en/");
    assert.equal(await moduleStatus(design, [], "shop_api"), "missing", "中文核查不读 explain/en/");
    checks += 2;

    const en = await buildSite(join(design, "structure"), "en");
    const zh = await buildSite(join(design, "structure"), "zh");
    assert.ok(en.kind === "ok" && zh.kind === "ok", "两种语言的站点都构建成功");
    const ledgerText = (site: typeof en): string => {
      assert.ok(site.kind === "ok" && site.diagrams.some((x) => x.id === "contract:shop_ledger"), "缺少 contract:shop_ledger 页面");
      const wbLedger = site.workbench.contracts["shop_ledger"];
      assert.ok(wbLedger !== undefined, "缺少 shop_ledger workbench 契约");
      return JSON.stringify(wbLedger);
    };
    assert.ok(ledgerText(en).includes("Ledger English title") && !ledgerText(en).includes("账本中文标题"), "英文页面叠加英文讲解，不借用中文讲解");
    assert.ok(ledgerText(zh).includes("账本中文标题") && !ledgerText(zh).includes("Ledger English title"), "中文页面只叠加中文讲解");
    checks += 3;

    const enViewer = projectViewer("SSoT · design", en.diagrams, { kind: "ok", diagnostics: en.diagnostics.length, items: en.diagnostics }, en.workbench, null, (text) => text, "en");
    const zhViewer = projectViewer("SSoT · design", zh.diagrams, { kind: "ok", diagnostics: zh.diagnostics.length, items: zh.diagnostics }, zh.workbench, null, (text) => text, "zh");
    assert.ok(enViewer.html.includes('<html lang="en">') && zhViewer.html.includes('<html lang="zh-CN">'), "页面语言标记随 locale");
    assert.deepEqual(enViewer.entries.map((e) => e.diagram), zhViewer.entries.map((e) => e.diagram), "两种语言的页面包含同一组图");
    checks += 2;

    const source = designText(design);
    const pages = [
      ...en.diagrams.map((d) => {
        const rendered =
          d.scene && (d.kind === "view" || d.kind === "deployment" || d.kind === "layers")
            ? `${renderStaticScenePage({ id: d.id, kind: d.kind, c4Level: d.c4Level ?? null, title: d.title, description: d.description, scene: d.scene }, "en").html}\n${serializeSceneSvg({ title: d.title, description: d.description, scene: d.scene }, "en")}`
            : "";
        return { id: d.id, text: `${d.title}\n${d.description ?? ""}\n${rendered}` };
      }),
      { id: "viewer", text: withoutDiagnosticMessages(enViewer.html) },
    ];
    for (const page of pages) {
      const runs = foreignRuns(page.text, source);
      assert.deepEqual(runs, [], `英文页面 ${page.id} 里的中文应当都来自设计原文：${runs.slice(0, 20).join(" | ")}`);
      checks++;
    }

    copyFileSync(join(design, "contract/shop.ledger.vdmsl"), join(design, "contract/shop.ledger@alt.vdmsl"));
    await explainWrite(design, ["--lang", "en", "--precisification", "alt", "contract", "shop_ledger"], { module: { title: "Ledger alt English", summary: "Alt reading summary" } });
    assert.ok(existsSync(join(design, "explain/en/contract/shop_ledger@alt.json")), "载体来自变体时英文讲解写成 explain/en/contract/shop_ledger@alt.json");
    assert.ok(!readFileSync(enFile, "utf8").includes("Ledger alt English"), "变体英文讲解不改共用英文讲解");
    assert.equal(await moduleStatus(design, ["--lang", "en", "--precisification", "alt"], "shop_ledger"), "fresh", "带解释名的英文核查读到变体英文讲解");
    checks += 3;
    return checks;
  } finally {
    rmSync(design, { recursive: true, force: true });
  }
}
