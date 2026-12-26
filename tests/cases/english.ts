import assert from "node:assert/strict";
import { copyFileSync, cpSync, existsSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { detectLocale } from "../../cli/src/locale";
import { buildSite } from "../../cli/src/site";
import { projectViewer } from "../../cli/src/viewer";
import { sceneDrawing, serializeSceneSvg } from "../../cli/src/viewer/static-scene";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";

const BASE = join(import.meta.dirname, "..", "base");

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
  assert.ok(m !== null, "page must contain ssot-data JSON block");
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
    assert.equal(detectLocale({ LC_ALL: "en_US.UTF-8" }), "en", "LC_ALL=en_US.UTF-8 detects en");
    assert.equal(detectLocale({ LC_ALL: "zh_CN.UTF-8" }), "zh", "LC_ALL=zh_CN.UTF-8 detects zh");
    assert.equal(detectLocale({ LANG: "zh-Hans" }), "zh", "LANG=zh-Hans detects zh");
    assert.equal(detectLocale({ LC_ALL: "en_US.UTF-8", SSOT_LANG: "zh" }), "zh", "SSOT_LANG overrides LC_ALL");
    assert.equal(detectLocale({ LC_ALL: "zh_CN.UTF-8", SSOT_LANG: "en" }), "en", "SSOT_LANG=en overrides LC_ALL=zh_CN.UTF-8");
    assert.equal(detectLocale({}), "en", "empty env defaults to en");
    checks += 6;

    await explainWrite(design, ["--lang", "zh", "contract", "shop_ledger"], { module: { title: "账本中文标题", summary: "账本中文摘要" } });
    await explainWrite(design, ["--lang", "en", "contract", "shop_ledger"], { module: { title: "Ledger English title", summary: "Ledger English summary" } });
    await explainWrite(design, ["--lang", "en", "contract", "shop_api"], { module: { title: "Shop API English title", summary: "Shop API English summary" } });
    const zhFile = join(design, "explain/contract/shop_ledger.json"), enFile = join(design, "explain/en/contract/shop_ledger.json");
    assert.ok(readFileSync(zhFile, "utf8").includes("账本中文标题") && !readFileSync(zhFile, "utf8").includes("Ledger English title"), "Chinese overlay writes under explain/contract/");
    assert.ok(readFileSync(enFile, "utf8").includes("Ledger English title") && !readFileSync(enFile, "utf8").includes("账本中文标题"), "English overlay writes under explain/en/contract/");
    assert.ok(!existsSync(join(design, "explain/contract/shop_api.json")) && existsSync(join(design, "explain/en/contract/shop_api.json")), "writing English overlay does not create Chinese overlay file");
    checks += 3;

    assert.equal(await moduleStatus(design, ["--lang", "en"], "shop_api"), "fresh", "English check reads explain/en/");
    assert.equal(await moduleStatus(design, ["--lang", "zh"], "shop_api"), "missing", "Chinese check does not read explain/en/");
    checks += 2;

    const cleanLocale = { SSOT_LANG: "", LC_ALL: "", LC_MESSAGES: "", LANG: "", LANGUAGE: "" };
    const [defaultEnCheck, defaultZhCheck] = await Promise.all([
      runSsot(["explain", "check", design, "--json"], { env: { ...cleanLocale, LC_ALL: "en_US.UTF-8" } }),
      runSsot(["explain", "check", design, "--json"], { env: { ...cleanLocale, LC_ALL: "zh_CN.UTF-8" } }),
    ]);
    const enDefaultReport = JSON.parse(defaultEnCheck.stdout) as ExplainReport;
    const zhDefaultReport = JSON.parse(defaultZhCheck.stdout) as ExplainReport;
    assert.equal(enDefaultReport.items.find((i) => i.module === "shop_api" && i.key === "module")?.status, "fresh", "LC_ALL=en_US.UTF-8 defaults explain --lang to en");
    assert.equal(zhDefaultReport.items.find((i) => i.module === "shop_api" && i.key === "module")?.status, "missing", "LC_ALL=zh_CN.UTF-8 defaults explain --lang to zh");
    checks += 2;

    const en = await buildSite(join(design, "structure"), "en");
    const zh = await buildSite(join(design, "structure"), "zh");
    assert.ok(en.kind === "ok" && zh.kind === "ok", "both locale sites build successfully");
    const ledgerText = (site: typeof en): string => {
      assert.ok(site.kind === "ok" && site.diagrams.some((x) => x.id === "contract:shop_ledger"), "missing contract:shop_ledger page");
      const wbLedger = site.workbench.contracts["shop_ledger"];
      assert.ok(wbLedger !== undefined, "missing shop_ledger workbench contract");
      return JSON.stringify(wbLedger);
    };
    assert.ok(ledgerText(en).includes("Ledger English title") && !ledgerText(en).includes("账本中文标题"), "English page overlays English annotations without borrowing Chinese");
    assert.ok(ledgerText(zh).includes("账本中文标题") && !ledgerText(zh).includes("Ledger English title"), "Chinese page overlays only Chinese annotations");
    checks += 3;

    const enViewer = projectViewer("SSoT · design", en.diagrams, { kind: "ok", diagnostics: en.diagnostics.length, items: en.diagnostics }, en.workbench, null, (text) => text, "en");
    const zhViewer = projectViewer("SSoT · design", zh.diagrams, { kind: "ok", diagnostics: zh.diagnostics.length, items: zh.diagnostics }, zh.workbench, null, (text) => text, "zh");
    assert.ok(enViewer.html.includes('<html lang="en">') && zhViewer.html.includes('<html lang="zh-CN">'), "HTML lang attribute follows locale");
    assert.deepEqual(enViewer.entries.map((e) => e.diagram), zhViewer.entries.map((e) => e.diagram), "both locales include the same diagram list");
    checks += 2;

    const source = designText(design);
    const pages = [
      ...en.diagrams.map((d) => {
        const rendered =
          d.scene && (d.kind === "view" || d.kind === "deployment" || d.kind === "layers")
            ? `${JSON.stringify(sceneDrawing({ id: d.id, kind: d.kind, c4Level: d.c4Level ?? null, title: d.title, description: d.description, scene: d.scene }, "en"))}\n${serializeSceneSvg({ title: d.title, description: d.description, scene: d.scene }, "en")}`
            : "";
        return { id: d.id, text: `${d.title}\n${d.description ?? ""}\n${rendered}` };
      }),
      { id: "viewer", text: withoutDiagnosticMessages(enViewer.html) },
    ];
    for (const page of pages) {
      const runs = foreignRuns(page.text, source);
      assert.deepEqual(runs, [], `Chinese text in English page ${page.id} must come only from design source: ${runs.slice(0, 20).join(" | ")}`);
      checks++;
    }

    copyFileSync(join(design, "contract/shop.ledger.vdmsl"), join(design, "contract/shop.ledger@alt.vdmsl"));
    await explainWrite(design, ["--lang", "en", "--precisification", "alt", "contract", "shop_ledger"], { module: { title: "Ledger alt English", summary: "Alt reading summary" } });
    assert.ok(existsSync(join(design, "explain/en/contract/shop_ledger@alt.json")), "variant carrier writes English overlay to explain/en/contract/shop_ledger@alt.json");
    assert.ok(!readFileSync(enFile, "utf8").includes("Ledger alt English"), "variant English overlay does not overwrite shared English overlay");
    assert.equal(await moduleStatus(design, ["--lang", "en", "--precisification", "alt"], "shop_ledger"), "fresh", "English check with --precisification reads variant overlay");
    checks += 3;
    return checks;
  } finally {
    rmSync(design, { recursive: true, force: true });
  }
}
