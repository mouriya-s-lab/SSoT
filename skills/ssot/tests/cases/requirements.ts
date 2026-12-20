import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { Baseline, FixtureMutation } from "../run";
import type { Edit } from "../mutations";
import type { StatusCase } from "../status";
import { acquireSharedBrowser, loadDiagramTools } from "../../scripts/src/install";
import { reqIdsIn, stripReqPrefix } from "../../scripts/src/reqrefs";
import { startSsotServe } from "../cli-exec";
import { scratchDir } from "../git-scratch";

const example: Baseline = { design: "example", committed: [], removed: [] };
const REQS = "requirements.md";
const LEDGER = "contract/checkout.ledger.vdmsl";
const INVENTORY = "contract/checkout.inventory.vdmsl";
const FLOW = "behavior/cancellation.qnt";
const REQ3 = "- REQ-3 支付扣款统一经外部 `Payment Gateway` 发起，核心内网不保存买家的支付卡密凭据。";
const REQ8 = "- REQ-8 `writeOutcome(it, out)` 为订单项写下不可变的最终结算结局（`Fulfilled` 或 `Cancelled`），每个 `ItemId` 至多成功写下一次。";
const after = (line: string, attributions: string): Edit => ({ file: REQS, find: line, replace: `${line}\n${attributions}` });

export const mutations: readonly FixtureMutation[] = [
  {
    id: "req-unanswered",
    expect: "-",
    description: "没有归属行的 REQ 只报 hint.requirement-unanswered（info），示例设计仍通过",
    baseline: example,
    edits: [],
    regen: false,
    expectPass: true,
    outputIncludes: ["info [requirement/hint.requirement-unanswered]", "REQ-1 没有任何归属行", "REQ-12 没有任何归属行"],
    outputExcludes: ["requirement.answer", "requirement.anchor", "requirement.format"],
  },
  {
    id: "req-unformalized",
    expect: "-",
    description: "标了尚未形式化的片段各报一条 hint.requirement-unformalized；有归属行的 REQ 不再报 unanswered",
    baseline: example,
    edits: [after(REQ3, "  - 「核心内网不保存买家的支付卡密凭据」：尚未形式化\n  - 全部：结构、代码")],
    regen: false,
    expectPass: true,
    outputIncludes: ["info [requirement/hint.requirement-unformalized]", "REQ-3 的片段「核心内网不保存买家的支付卡密凭据」尚未形式化"],
    outputExcludes: ["REQ-3 没有任何归属行", "error [requirement/"],
  },
  {
    id: "req-answered",
    expect: "-",
    description: "契约里带编号注释的 REQ 标了契约、接线里带编号注释的 REQ 标了接线：不报 requirement.answer",
    baseline: example,
    edits: [
      after(REQ8, "  - 全部：契约"),
      after("- REQ-12 `Order Service` 崩溃重启后不恢复半途的内存状态：下一次启动时，对每个尚未写下 `writeCancel` 锚点的订单，若存在尚未写下结局且无进程内履约步骤持有的订单项，或已存在记为 `Cancelled` 的订单项，以 `ServiceLost` 启动取消过程收束到底。", "  - 「崩溃重启后不恢复半途的内存状态」：接线"),
    ],
    regen: false,
    expectPass: true,
    outputExcludes: ["REQ-8 没有任何归属行", "REQ-12 没有任何归属行", "error [requirement/"],
  },
  {
    id: "req-module-anchor",
    expect: "-",
    description: "紧贴 module 行之上的编号注释也算模块兑现该需求",
    baseline: example,
    edits: [
      { file: LEDGER, find: "-- 精度停在“事实只写一次、按序写下”：商品明细、金额与支付凭据保持不透明。\nmodule checkout_ledger", replace: "-- 精度停在“事实只写一次、按序写下”：商品明细、金额与支付凭据保持不透明。\n-- REQ-2\nmodule checkout_ledger" },
      after("- REQ-2 买家直接从 `Ledger` 查询订单、订单项及其结算结局，读取路径不触发任何库存变更或支付调用。", "  - 全部：契约"),
    ],
    regen: false,
    expectPass: true,
    outputExcludes: ["error [requirement/"],
  },
  {
    id: "req-format-line",
    expect: "requirement.format",
    description: "REQ 行没有写成 `- REQ-<编号> <原文>`",
    baseline: example,
    edits: [{ file: REQS, find: "- REQ-2 买家", replace: "- REQ2 买家" }],
    regen: false,
    outputIncludes: ["REQ 行格式不对"],
  },
  {
    id: "req-format-star",
    expect: "requirement.format",
    description: "顶层用 `*` 开头的 REQ 行不能静默丢弃",
    baseline: example,
    edits: [{ file: REQS, find: "- REQ-9 ", replace: "* REQ-20 星号列表项的需求\n- REQ-9 " }],
    regen: false,
    outputIncludes: ["REQ 行格式不对", "* REQ-20 星号列表项的需求"],
  },
  {
    id: "req-format-plus",
    expect: "requirement.format",
    description: "顶层用 `+` 开头的 REQ 行不能静默丢弃",
    baseline: example,
    edits: [{ file: REQS, find: "- REQ-9 ", replace: "+ REQ-21 加号列表项的需求\n- REQ-9 " }],
    regen: false,
    outputIncludes: ["REQ 行格式不对", "+ REQ-21 加号列表项的需求"],
  },
  {
    id: "req-format-prose-bullet",
    expect: "-",
    description: "顶层 `*`、`+`、`-` 列表项以 Req 开头的普通词（Requirements、REQUIRED）不是 REQ 行，不报格式",
    baseline: example,
    edits: [{ file: REQS, find: "- REQ-9 ", replace: "* Requirements 的背景说明\n+ REQUIRED 字段见契约\n- REQUEST 另议\n- REQ-9 " }],
    regen: false,
    expectPass: true,
    outputExcludes: ["requirement.format"],
  },
  {
    id: "req-format-colon",
    expect: "requirement.format",
    description: "归属行用了半角冒号",
    baseline: example,
    edits: [after(REQ8, "  - 全部:契约")],
    regen: false,
    outputIncludes: ["REQ-8 的归属行格式不对"],
  },
  {
    id: "req-format-answerer",
    expect: "requirement.format",
    description: "回答方不在集合里（组件规格已由契约取代）",
    baseline: example,
    edits: [after(REQ8, "  - 全部：组件规格")],
    regen: false,
    outputIncludes: ["REQ-8 的归属行回答方不对：「组件规格」"],
  },
  {
    id: "req-format-fragment",
    expect: "requirement.format",
    description: "片段不是原文的逐字子串",
    baseline: example,
    edits: [after(REQ8, "  - 「每个订单项至多写一次」：契约")],
    regen: false,
    outputIncludes: ["REQ-8 的归属行片段「每个订单项至多写一次」不是该需求原文的逐字片段"],
  },
  {
    id: "req-format-duplicate",
    expect: "requirement.format",
    description: "REQ 编号重复",
    baseline: example,
    edits: [{ file: REQS, find: "- REQ-9 ", replace: "- REQ-8 重复的条目\n- REQ-9 " }],
    regen: false,
    outputIncludes: ["REQ-8 重复"],
  },
  {
    id: "req-answer-missing",
    expect: "requirement.answer",
    description: "REQ 标了理论，但 theory/*.vdmsl 里没有任何定义或模块带它的编号注释",
    baseline: example,
    edits: [after(REQ3, "  - 全部：理论")],
    regen: false,
    outputIncludes: ["REQ-3 标了「理论」，但 theory/*.vdmsl 里没有任何定义或模块带 REQ-3 编号注释"],
  },
  {
    id: "req-answer-unmarked",
    expect: "requirement.answer",
    description: "契约里有定义带 REQ-8 编号注释，REQ-8 有归属行却没有片段标契约",
    baseline: example,
    edits: [after(REQ8, "  - 全部：代码")],
    regen: false,
    outputIncludes: ["checkout_ledger.writeOutcome 带 REQ-8 编号注释", "没有任何片段标「契约」"],
  },
  {
    id: "req-answer-unknown-vdm",
    expect: "requirement.answer",
    description: "VDM 定义的编号注释引用了 requirements.md 里不存在的 REQ",
    baseline: example,
    edits: [{ file: INVENTORY, find: "  HoldId = token; -- 锁库单号", replace: "  -- REQ-99：不存在的需求\n  HoldIdNote = nat;\n  HoldId = token; -- 锁库单号" }],
    regen: false,
    outputIncludes: ["REQ-99：checkout_inventory.HoldIdNote 的编号注释引用了 requirements.md 里不存在的需求"],
  },
  {
    id: "req-answer-unknown-quint",
    expect: "requirement.answer",
    description: "Quint 声明的编号注释引用了 requirements.md 里不存在的 REQ",
    baseline: example,
    edits: [{ file: FLOW, find: "  // 申请取消订单：买家对已提交订单发起取消。", replace: "  // 申请取消订单：REQ-98：买家对已提交订单发起取消。" }],
    regen: false,
    outputIncludes: ["REQ-98：cancellation.requestCancel 的编号注释引用了 requirements.md 里不存在的需求"],
  },
  {
    id: "req-multiline",
    expect: "-",
    description: "REQ 原文跨行：缩进的非列表行是续行，不报归属行格式；片段可取自第二行，也可跨过换行（以一个空格相接）",
    baseline: example,
    edits: [after(REQ3, "  第二行补充：卡密只经网关保管，不落核心库。\n  - 「卡密只经网关保管」：尚未形式化\n  - 「凭据。 第二行补充」：结构\n  - 全部：结构、代码")],
    regen: false,
    expectPass: true,
    outputIncludes: ["REQ-3 的片段「卡密只经网关保管」尚未形式化"],
    outputExcludes: ["requirement.format", "REQ-3 没有任何归属行"],
  },
  {
    id: "req-quint-module-anchor",
    expect: "-",
    description: "紧贴 Quint module 行之上的 `// REQ-n` 注释算接线兑现该需求：REQ-3 标了接线，只有 module 行带 REQ-3 编号注释，不报 requirement.answer",
    baseline: example,
    edits: [
      { file: FLOW, find: "module cancellation {", replace: "// REQ-3：支付扣款经网关发起\nmodule cancellation {" },
      after(REQ3, "  - 全部：接线"),
    ],
    regen: false,
    expectPass: true,
    outputExcludes: ["error [requirement/"],
  },
  {
    id: "req-answer-unknown-quint-module",
    expect: "requirement.answer",
    description: "Quint module 行之上的编号注释引用了 requirements.md 里不存在的 REQ",
    baseline: example,
    edits: [{ file: FLOW, find: "module cancellation {", replace: "// REQ-97：不存在的需求\nmodule cancellation {" }],
    regen: false,
    outputIncludes: ["REQ-97：cancellation 的编号注释引用了 requirements.md 里不存在的需求"],
  },
  {
    id: "req-boundary-prefix",
    expect: "requirement.answer",
    description: "契约里只有 `-- PREREQ-3` 这样的注释：PREREQ-3 不是需求编号，REQ-3 标了契约却没有任何编号注释",
    baseline: example,
    edits: [
      { file: LEDGER, find: "  -- 写入结算结局：REQ-8：", replace: "  -- PREREQ-3：前置条件，不是需求编号\n  -- 写入结算结局：REQ-8：" },
      after(REQ3, "  - 全部：契约"),
    ],
    regen: false,
    outputIncludes: ["REQ-3 标了「契约」，但 contract/*.vdmsl 里没有任何定义或模块带 REQ-3 编号注释"],
  },
  {
    id: "req-boundary-unknown",
    expect: "-",
    description: "`-- XREQ-98` 与 `-- xreq-97` 不是需求编号：不报「引用了 requirements.md 里不存在的需求」，也不当作锚点",
    baseline: example,
    edits: [{ file: LEDGER, find: "  ItemId = token; -- 订单项编号", replace: "  -- XREQ-98：不是需求编号\n  -- xreq-97\n  ItemId = token; -- 订单项编号" }],
    regen: false,
    expectPass: true,
    outputExcludes: ["REQ-98", "REQ-97", "requirement.anchor", "requirement.answer"],
  },
  {
    id: "req-anchor-token",
    expect: "requirement.anchor",
    description: "带编号注释的定义是 `= token` 的类型",
    baseline: example,
    edits: [{ file: LEDGER, find: "  ItemId = token; -- 订单项编号", replace: "  -- REQ-9\n  ItemId = token; -- 订单项编号" }],
    regen: false,
    outputIncludes: ["checkout_ledger.ItemId 带需求编号注释，但它什么也没决定（类型 ItemId = token）"],
  },
  {
    id: "req-anchor-token-inv",
    expect: "-",
    description: "带 inv 的 `= token` 类型决定了东西（inv 限制了取值），带编号注释时不报 requirement.anchor",
    baseline: example,
    edits: [{ file: LEDGER, find: "  ItemId = token; -- 订单项编号", replace: "  -- REQ-9\n  Tok5 = token inv t == t = mk_token(1);\n  ItemId = token; -- 订单项编号" }],
    regen: true,
    expectPass: true,
    outputExcludes: ["requirement.anchor"],
  },
  {
    id: "req-anchor-unspecified-pre-post",
    expect: "-",
    description: "体是 is not yet specified 但带 pre 或 post 的函数仍然决定了东西，带编号注释时不报 requirement.anchor",
    baseline: example,
    edits: [{ file: LEDGER, find: "\noperations\n", replace: "\nfunctions\n  -- REQ-8：结局是否可写\n  writable : Outcome -> bool\n  writable(o) == is not yet specified\n  pre true;\n\n  -- REQ-8：结局是否可撤\n  revocable : Outcome -> bool\n  revocable(o) == is not yet specified\n  post RESULT = true or RESULT = false;\n\noperations\n" }],
    regen: true,
    expectPass: true,
    outputExcludes: ["requirement.anchor"],
  },
  {
    id: "req-anchor-unspecified",
    expect: "requirement.anchor",
    description: "带编号注释的函数体是 is not yet specified",
    baseline: example,
    edits: [{ file: LEDGER, find: "\noperations\n", replace: "\nfunctions\n  -- REQ-8：结局是否可写\n  writable : Outcome -> bool\n  writable(o) == is not yet specified;\n\noperations\n" }],
    regen: false,
    outputIncludes: ["checkout_ledger.writable 带需求编号注释，但它什么也没决定（函数 writable 的体是 is not yet specified）"],
  },
  {
    id: "req-no-file",
    expect: "-",
    description: "设计没有 requirements.md 时需求规则全部不运行，编号注释引用什么都不报",
    edits: [{ file: "contract/shop.ledger.vdmsl", find: "  OrderId = token;", replace: "  -- REQ-99\n  OrderId = token;" }],
    regen: false,
    expectPass: true,
    outputExcludes: ["[requirement/"],
  },
];

export const statusCases: readonly StatusCase[] = [
  {
    id: "status-requirement-first",
    description: "需求 error 先于 LikeC4 error，派给 ssot-requirement，scope 是 REQ 编号",
    regen: false,
    edits: [
      { file: REQS, find: null, replace: "# 需求\n\n- REQ-1 记账每个订单至多一次。\n  - 全部:契约\n" },
      { file: "structure/model.c4", find: "  tag contract\n", replace: "  element database\n  tag contract\n" },
    ],
    expect: { skill: "ssot-requirement", scope: "REQ-1" },
  },
];

const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");
const EXAMPLE = join(import.meta.dir, "..", "..", "references", "example", "design");

async function until(ready: () => boolean, ms: number, what: string): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ready()) return;
    await Bun.sleep(30);
  }
  assert.fail(`${ms} ms 内没有等到：${what}`);
}

interface EmbeddedElements {
  readonly workbench: { readonly elements: Readonly<Record<string, { readonly reqIds: readonly string[] }>> } | null;
}

const BOGUS_REQ_IDS = ["REQ-40", "REQ-41", "REQ-42", "REQ-43", "REQ-44"] as const;
const COMMENT_REAL = "REQ-5";
const DESCRIPTION_REAL = "REQ-4";

function plantReferences(design: string): void {
  const ledger = join(design, "contract", "checkout.ledger.vdmsl");
  const comment = "  -- 写入结算结局：REQ-8：每个订单项的结算结局至多写下一次。";
  const ledgerText = readFileSync(ledger, "utf8");
  assert.ok(ledgerText.includes(comment), "示例设计的账本契约里应有 writeOutcome 的编号注释");
  writeFileSync(ledger, ledgerText.replace(comment, `${comment}PREREQ-40、XREQ-41 与 xreq-42 不是编号，${COMMENT_REAL} 才是。`));
  const structure = join(design, "structure", "checkout.c4");
  const description = "description '订单、订单项与结算结局的唯一权威源头'";
  const structureText = readFileSync(structure, "utf8");
  assert.ok(structureText.includes(description), "示例设计的结构里应有账本元素的 description");
  writeFileSync(structure, structureText.replace(description, `description '订单、订单项与结算结局的唯一权威源头；PREREQ-43、XREQ-44 不是需求编号，${DESCRIPTION_REAL} 是'`));
}

export async function verifyRequirementRefsRender(): Promise<number> {
  const root = scratchDir("ssot-req-render-");
  const project = join(root, "project"), design = join(project, "design");
  mkdirSync(project);
  Bun.spawnSync(["git", "init", "-q", project], { env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" } });
  cpSync(EXAMPLE, design, { recursive: true });
  plantReferences(design);
  const server = startSsotServe([design]);
  const text = (): string => server.output();
  try {
    await until(() => {
      const code = server.exitCode();
      if (code !== null) assert.fail(`ssot serve 以 ${code} 退出：\n${text()}`);
      return text().includes("已重画：");
    }, 180_000, `ssot serve 第一次重画：\n${text()}`);
    const indexPath = join(project, ".artideck", "artifacts", "html", "ssot-design", "index.html");
    const html = readFileSync(indexPath, "utf8");
    const match = /<script type="application\/json" id="ssot-data">([\s\S]*?)<\/script>/.exec(html);
    assert.ok(match !== null, "index.html 应当包含 ssot-data 数据块");
    const site = JSON.parse(match[1]!) as EmbeddedElements;
    assert.ok(site.workbench !== null, "ssot-data 应当包含 workbench 模型");
    const ledger = site.workbench.elements["checkout.ledger"]?.reqIds ?? [];
    const inventory = site.workbench.elements["checkout.inventory"]?.reqIds ?? [];
    let checks = 0;
    for (const id of ["REQ-8", "REQ-11", COMMENT_REAL, DESCRIPTION_REAL]) {
      assert.ok(ledger.includes(id), `账本元素应带 ${id}：${ledger.join(", ")}`);
      checks++;
    }
    for (const id of ["REQ-6", "REQ-7"]) {
      assert.ok(inventory.includes(id), `库存元素应带 ${id}（契约定义上方的编号注释）：${inventory.join(", ")}`);
      checks++;
    }
    const surfaced = BOGUS_REQ_IDS.filter((id) => ledger.includes(id));
    assert.deepEqual(surfaced, [], `PREREQ-40、XREQ-41、xreq-42、PREREQ-43、XREQ-44 不是编号，workbench 元素的 reqIds 不应带 ${surfaced.join(", ")}：${ledger.join(", ")}`);
    checks++;

    const shared = process.env.SSOT_SHARE_BROWSER === "1";
    const browser = shared ? await acquireSharedBrowser() : await (await loadDiagramTools()).chromium.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
      try {
        await page.goto(`${pathToFileURL(indexPath).href}#/checkoutView`, { waitUntil: "domcontentloaded" });
        await page.waitForSelector("#node-checkout-ledger", { timeout: 30_000 });
        await page.click("#node-checkout-ledger");
        await page.waitForSelector("#inspector.open");
        const cells = await page.locator("#inspector-body .insp-meta-cell").evaluateAll((els) => els.map((el) => ({ key: el.querySelector(".insp-meta-k")?.textContent ?? "", chips: [...el.querySelectorAll(".insp-chip")].map((chip) => chip.textContent ?? "") })));
        const chips = cells.find((cell) => cell.key === "关联需求")?.chips ?? [];
        for (const id of ["REQ-8", COMMENT_REAL, DESCRIPTION_REAL]) {
          assert.ok(chips.includes(id), `检视器的关联需求应带 ${id}：${chips.join(", ")}`);
          checks++;
        }
        const shown = BOGUS_REQ_IDS.filter((id) => chips.includes(id));
        assert.deepEqual(shown, [], `检视器的关联需求不应带 ${shown.join(", ")}：${chips.join(", ")}`);
        checks++;
      } finally {
        await page.close();
      }
    } finally {
      if (!shared) await browser.close();
    }
    return checks;
  } finally {
    await server.stop("SIGTERM");
    rmSync(root, { recursive: true, force: true });
  }
}

export function verifyRequirementRecognizer(): number {
  let checks = 0;
  const same = (actual: unknown, expected: unknown, message: string): void => {
    assert.deepEqual(actual, expected, message);
    checks++;
  };
  same(reqIdsIn("PREREQ-3 XREQ-3 xreq-9 _REQ-5 REQ-4abc REQ-"), [], "前面或后面紧挨字母数字下划线的不是编号");
  same(reqIdsIn("REQ-4：a REQ–5、req—6，（REQ-7）需求REQ-8。REQ-4"), ["REQ-4", "REQ-5", "REQ-6", "REQ-7", "REQ-8"], "标点与汉字旁边的编号是编号，破折号三种写法与大小写都认，重复只取一次");
  same(stripReqPrefix("REQ-3、REQ-4：订单写下结局"), "订单写下结局", "编号列表加冒号的前缀被剥掉");
  same(stripReqPrefix("PREREQ-3：订单写下结局"), "PREREQ-3：订单写下结局", "PREREQ-3 不是编号前缀");
  same(stripReqPrefix("订单写下结局 REQ-3：补充"), "订单写下结局 REQ-3：补充", "只剥开头的前缀");
  return checks;
}
