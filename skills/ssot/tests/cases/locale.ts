import assert from "node:assert/strict";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scratchDir } from "../git-scratch";

const HOLDS = join(import.meta.dir, "..", "render", "contract", "shop.holds.vdmsl");
const VDM = join(import.meta.dir, "..", "..", "scripts", "src", "explore", "vdm.ts");
const SITE = join(import.meta.dir, "..", "..", "scripts", "src", "site.ts");
const ADMISSION = join(import.meta.dir, "..", "admission.ts");

const DESIGN_C4 = `specification {
  element system { notation 'Software System' }
  element container { notation 'Container' }
  tag contract
}

model {
  shop = system 'Shop' {
    holds = container 'Holds' {
      #contract
      description '锁库'
    }
  }
}

views {
  view index {
    include *
  }
  view shopLayer of shop {
    include *
  }
}
`;

const PROBE = `import { join } from "node:path";

const { contractExamples } = await import(process.env.PROBE_VDM!);
const { admitted } = await import(process.env.PROBE_ADMISSION!);
const modules = await contractExamples((await admitted([process.env.PROBE_FILE!])).ready);
const { buildSite } = await import(process.env.PROBE_SITE!);
const site = await buildSite(join(process.env.PROBE_DESIGN!, "structure"), "zh");
if (site.kind !== "ok") throw new Error(JSON.stringify(site.diagnostics));
const diagram = site.diagrams.find((d) => d.id === "examples:shop_holds");
const wbHolds = site.workbench.contracts["shop_holds"];
if (!diagram || !wbHolds) throw new Error(\`缺少 examples:shop_holds 或 workbench.contracts.shop_holds：\${site.diagrams.map((d) => d.id).join(", ")}\`);
process.stdout.write(\`\${JSON.stringify(modules)}\n\${JSON.stringify(wbHolds)}\n\`);
process.exit(0);
`;

interface ProbeResult {
  readonly json: string;
  readonly html: string;
}

async function probe(script: string, design: string, locale: string): Promise<ProbeResult> {
  const { LANG: _lang, LANGUAGE: _language, JAVA_TOOL_OPTIONS: _javaToolOptions, _JAVA_OPTIONS: _javaOptions, SSOT_VDM_SOCKET: _vdmSocket, ...rest } = process.env;
  const env = { ...rest, SSOT_NO_CACHE: "1", LC_ALL: locale, PROBE_FILE: HOLDS, PROBE_DESIGN: design, PROBE_VDM: VDM, PROBE_SITE: SITE, PROBE_ADMISSION: ADMISSION };
  const proc = Bun.spawn(["bun", script], { stdout: "pipe", stderr: "pipe", env });
  const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  assert.equal(code, 0, `子进程以 ${code} 退出（LC_ALL=${locale}）：${stderr.trim()}`);
  const [json, html] = stdout.trimEnd().split("\n");
  assert.ok(json !== undefined && html !== undefined, `子进程应输出例子 JSON 与页面 HTML 两行（LC_ALL=${locale}）：${stdout.slice(0, 200)}`);
  return { json, html };
}

export async function verifyLocaleUtf8(): Promise<number> {
  const stage = scratchDir("ssot-locale-utf8-");
  try {
    const design = join(stage, "design");
    mkdirSync(join(design, "structure"), { recursive: true });
    mkdirSync(join(design, "contract"));
    cpSync(HOLDS, join(design, "contract", "shop.holds.vdmsl"));
    writeFileSync(join(design, "structure", "model.c4"), DESIGN_C4);
    const script = join(stage, "probe.ts");
    writeFileSync(script, PROBE);
    const [c, u] = await Promise.all([probe(script, design, "C"), probe(script, design, "en_US.UTF-8")]);
    assert.ok(c.json === u.json && c.html === u.html, "例子 JSON 与 examples 页面 HTML 在 LC_ALL=C 与 en_US.UTF-8 下应逐字节相同");
    assert.ok(u.json.includes("∉") && u.json.includes("∈"), `例子 JSON 应保留集合符号 ∉/∈：${u.json.slice(0, 200)}`);
    assert.ok(u.json.includes("已关闭锁库窗口"), "例子 JSON 应保留中文注释原文");
    assert.ok(!u.json.includes("?"), `例子 JSON 不应出现 ? 替换字符：${u.json.slice(0, 200)}`);
    assert.ok(u.html.includes("已释放") && u.html.includes("不在") && u.html.includes("→"), "examples 页面 HTML 应保留中文与 →");
    assert.ok(!u.html.includes("?"), `examples 页面 HTML 不应出现 ? 替换字符：${u.html.slice(0, 200)}`);
    return 10;
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
