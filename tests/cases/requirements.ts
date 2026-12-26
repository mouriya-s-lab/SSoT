import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import type { Baseline, FixtureMutation } from "../run";
import type { Edit } from "../mutations";
import type { StatusCase } from "../status";
import { testBrowser } from "../browser";
import { reqIdsIn, stripReqPrefix } from "../../cli/src/reqrefs";
import { startSsotServe } from "../cli-exec";
import { fixtureGitNow, scratchDir } from "../git-scratch";

const EXAMPLE = join(import.meta.dirname, "..", "..", "skills", "ssot", "references", "example", "design");
const REQS = "requirements.md";
const UNALLOCATED = readFileSync(join(EXAMPLE, REQS), "utf8").replace(/^(- REQ-[234] .*)\n(?:\s+- .*\n)+/gm, "$1\n");
const example: Baseline = { design: "example", committed: [{ file: REQS, find: null, replace: UNALLOCATED }], removed: [] };
const allocated: Baseline = { design: "example", committed: [], removed: [] };
const LEDGER = "contract/checkout.ledger.vdmsl";
const INVENTORY = "contract/checkout.inventory.vdmsl";
const FLOW = "behavior/cancellation.qnt";
const REQ3 = "- REQ-3 Payment captures are initiated exclusively through the external `Payment Gateway`, and the core private network never stores buyers' payment card credentials.";
const REQ8 = "- REQ-8 `writeOutcome(it, out)` writes an immutable terminal settlement outcome (`Fulfilled` or `Cancelled`) for an order item, succeeding at most once per `ItemId`.";
const after = (line: string, attributions: string): Edit => ({ file: REQS, find: line, replace: `${line}\n${attributions}` });

export const mutations: readonly FixtureMutation[] = [
  {
    id: "req-example-allocated",
    expect: "-",
    description: "shipped example allocates every REQ and passes without requirement or nonlocal-read diagnostics",
    baseline: allocated,
    edits: [],
    regen: false,
    expectPass: true,
    outputExcludes: ["[requirement/", "behavior.nonlocal-read"],
  },
  {
    id: "req-unanswered",
    expect: "-",
    description: "unallocated REQ lines without annotations report only hint.requirement-unallocated (info) and still pass",
    baseline: example,
    edits: [],
    regen: false,
    expectPass: true,
    outputIncludes: ["info [requirement/hint.requirement-unallocated]", "REQ-2 has no allocation lines", "REQ-4 has no allocation lines"],
    outputExcludes: ["requirement.allocation", "requirement.anchor", "requirement.format"],
  },
  {
    id: "req-unallocated-annotated",
    expect: "requirement.allocation",
    description: "annotated REQ without any allocation line fails requirement.allocation instead of the info hint",
    baseline: allocated,
    edits: [{ file: REQS, find: `${REQ8}\n  - all: contract\n`, replace: `${REQ8}\n` }],
    regen: false,
    outputIncludes: ["checkout_ledger.writeOutcome", "requirements.md does not allocate REQ-8 to 'contract'"],
    outputExcludes: ["REQ-8 has no allocation lines"],
  },
  {
    id: "req-unallocated-annotated-quint",
    expect: "requirement.allocation",
    description: "Quint annotation of a REQ without any allocation line fails requirement.allocation",
    baseline: example,
    edits: [{ file: FLOW, find: "module cancellation {", replace: "// REQ-3\nmodule cancellation {" }],
    regen: false,
    outputIncludes: ["requirements.md does not allocate REQ-3 to 'behavior'"],
    outputExcludes: ["REQ-3 has no allocation lines"],
  },
  {
    id: "req-unformalized",
    expect: "-",
    description: "unformalized excerpt reports hint.requirement-unformalized and suppresses hint.requirement-unallocated",
    baseline: example,
    edits: [after(REQ3, '  - "the core private network never stores buyers\' payment card credentials": unformalized\n  - all: structure, code')],
    regen: false,
    expectPass: true,
    outputIncludes: ["info [requirement/hint.requirement-unformalized]", "REQ-3", "the core private network never stores buyers' payment card credentials"],
    outputExcludes: ["REQ-3 has no allocation lines", "error [requirement/"],
  },
  {
    id: "req-module-anchor",
    expect: "-",
    description: "REQ annotation directly above module line satisfies contract allocation",
    baseline: example,
    edits: [
      { file: LEDGER, find: "\nmodule checkout_ledger", replace: "\n-- REQ-2\nmodule checkout_ledger" },
      after("- REQ-2 Buyers query orders, order items, and settlement outcomes directly from `Ledger`, and the read path never triggers inventory mutations or payment calls.", "  - all: contract"),
    ],
    regen: false,
    expectPass: true,
    outputExcludes: ["error [requirement/"],
  },
  {
    id: "req-format-line",
    expect: "requirement.format",
    description: "malformed REQ line without hyphenated number fails requirement.format",
    baseline: example,
    edits: [{ file: REQS, find: "- REQ-2 Buyers", replace: "- REQ2 Buyers" }],
    regen: false,
    outputIncludes: ["REQ-"],
  },
  {
    id: "req-format-star",
    expect: "requirement.format",
    description: "top-level '*' REQ bullet is rejected by requirement.format",
    baseline: example,
    edits: [{ file: REQS, find: "- REQ-9 ", replace: "* REQ-20 starred requirement bullet\n- REQ-9 " }],
    regen: false,
    outputIncludes: ["* REQ-20 starred requirement bullet"],
  },
  {
    id: "req-format-plus",
    expect: "requirement.format",
    description: "top-level '+' REQ bullet is rejected by requirement.format",
    baseline: example,
    edits: [{ file: REQS, find: "- REQ-9 ", replace: "+ REQ-21 plus requirement bullet\n- REQ-9 " }],
    regen: false,
    outputIncludes: ["+ REQ-21 plus requirement bullet"],
  },
  {
    id: "req-format-prose-bullet",
    expect: "-",
    description: "ordinary prose bullets starting with Req words do not trigger requirement.format",
    baseline: example,
    edits: [{ file: REQS, find: "- REQ-9 ", replace: "* Requirements background note\n+ REQUIRED fields see contract\n- REQUEST deferred\n- REQ-9 " }],
    regen: false,
    expectPass: true,
    outputExcludes: ["requirement.format"],
  },
  {
    id: "req-format-colon",
    expect: "requirement.format",
    description: "legacy Chinese full-width allocation line is rejected by requirement.format",
    baseline: example,
    edits: [after(REQ8, "  - 全部：契约")],
    regen: false,
    outputIncludes: ["REQ-8"],
  },
  {
    id: "req-format-legacy-excerpt",
    expect: "requirement.format",
    description: "legacy Chinese bracketed excerpt allocation line is rejected by requirement.format",
    baseline: example,
    edits: [after(REQ8, "  - 「每个 `ItemId` 至多成功写下一次」：契约")],
    regen: false,
    outputIncludes: ["REQ-8"],
  },
  {
    id: "req-format-answerer",
    expect: "requirement.format",
    description: "unknown allocation target is rejected by requirement.format",
    baseline: example,
    edits: [after(REQ8, "  - all: widget")],
    regen: false,
    outputIncludes: ["REQ-8", "widget"],
  },
  {
    id: "req-format-fragment",
    expect: "requirement.format",
    description: "non-verbatim excerpt is rejected by requirement.format",
    baseline: example,
    edits: [after(REQ8, '  - "每个订单项至多写一次": contract')],
    regen: false,
    outputIncludes: ["REQ-8", "每个订单项至多写一次"],
  },
  {
    id: "req-format-duplicate",
    expect: "requirement.format",
    description: "duplicate REQ id is rejected by requirement.format",
    baseline: example,
    edits: [{ file: REQS, find: "- REQ-9 ", replace: "- REQ-8 重复的条目\n- REQ-9 " }],
    regen: false,
    outputIncludes: ["REQ-8"],
  },
  {
    id: "req-answer-missing",
    expect: "requirement.allocation",
    description: "REQ allocated to theory with no matching theory annotation fails requirement.allocation",
    baseline: example,
    edits: [after(REQ3, "  - all: theory")],
    regen: false,
    outputIncludes: ["REQ-3", "theory", "theory/*.vdmsl"],
  },
  {
    id: "req-answer-unmarked",
    expect: "requirement.allocation",
    description: "contract definition annotates REQ-8 when requirements.md does not allocate REQ-8 to contract",
    baseline: example,
    edits: [{ file: REQS, find: `${REQ8}\n  - all: contract\n`, replace: `${REQ8}\n  - all: code\n` }],
    regen: false,
    outputIncludes: ["checkout_ledger.writeOutcome", "REQ-8", "contract"],
  },
  {
    id: "req-answer-unknown-vdm",
    expect: "requirement.allocation",
    description: "VDM definition annotates unknown REQ-99",
    baseline: example,
    edits: [{ file: INVENTORY, find: "  HoldId = token;", replace: "  -- REQ-99：不存在的需求\n  HoldIdNote = nat;\n  HoldId = token;" }],
    regen: false,
    outputIncludes: ["REQ-99", "checkout_inventory.HoldIdNote"],
  },
  {
    id: "req-answer-unknown-quint",
    expect: "requirement.allocation",
    description: "Quint declaration annotates unknown REQ-98",
    baseline: example,
    edits: [{ file: FLOW, find: "  action requestCancel(", replace: "  // REQ-98：不存在的需求\n  action requestCancel(" }],
    regen: false,
    outputIncludes: ["REQ-98", "cancellation.requestCancel"],
  },
  {
    id: "req-multiline",
    expect: "-",
    description: "multiline REQ continuation joins with single space for verbatim excerpt matching",
    baseline: example,
    edits: [after(REQ3, '  Continuation line: card secrets stay solely in the gateway.\n  - "card secrets stay solely in the gateway": unformalized\n  - "credentials. Continuation line": structure\n  - all: structure, code')],
    regen: false,
    expectPass: true,
    outputIncludes: ["info [requirement/hint.requirement-unformalized]", "REQ-3", "card secrets stay solely in the gateway"],
    outputExcludes: ["requirement.format", "REQ-3 has no allocation lines"],
  },
  {
    id: "req-quint-module-anchor",
    expect: "-",
    description: "REQ annotation directly above Quint module satisfies behavior allocation",
    baseline: example,
    edits: [
      { file: FLOW, find: "module cancellation {", replace: "// REQ-3：支付扣款经网关发起\nmodule cancellation {" },
      after(REQ3, "  - all: behavior"),
    ],
    regen: false,
    expectPass: true,
    outputExcludes: ["error [requirement/"],
  },
  {
    id: "req-answer-unknown-quint-module",
    expect: "requirement.allocation",
    description: "Quint module header annotation referencing unknown REQ-97 fails requirement.allocation",
    baseline: example,
    edits: [{ file: FLOW, find: "module cancellation {", replace: "// REQ-97：不存在的需求\nmodule cancellation {" }],
    regen: false,
    outputIncludes: ["REQ-97", "cancellation"],
  },
  {
    id: "req-boundary-prefix",
    expect: "requirement.allocation",
    description: "PREREQ-3 does not count as REQ-3 annotation",
    baseline: example,
    edits: [
      { file: LEDGER, find: "  -- REQ-8: ", replace: "  -- PREREQ-3：前置条件，不是需求编号\n  -- REQ-8: " },
      after(REQ3, "  - all: contract"),
    ],
    regen: false,
    outputIncludes: ["REQ-3", "contract", "contract/*.vdmsl"],
  },
  {
    id: "req-boundary-unknown",
    expect: "-",
    description: "XREQ-98 and xreq-97 are not recognized as REQ annotations",
    baseline: example,
    edits: [{ file: LEDGER, find: "  ItemId = token;", replace: "  -- XREQ-98：不是需求编号\n  -- xreq-97\n  ItemId = token;" }],
    regen: false,
    expectPass: true,
    outputExcludes: ["REQ-98", "REQ-97", "requirement.anchor", "requirement.allocation"],
  },
  {
    id: "req-anchor-token",
    expect: "requirement.anchor",
    description: "vacuous token type carrying REQ annotation fails requirement.anchor",
    baseline: example,
    edits: [{ file: LEDGER, find: "  ItemId = token;", replace: "  -- REQ-9\n  ItemId = token;" }],
    regen: false,
    outputIncludes: ["checkout_ledger.ItemId", "token"],
  },
  {
    id: "req-anchor-token-inv",
    expect: "-",
    description: "constrained token type with inv does not trigger requirement.anchor",
    baseline: example,
    edits: [{ file: LEDGER, find: "  ItemId = token;", replace: "  -- REQ-9\n  Tok5 = token inv t == t = mk_token(1);\n  ItemId = token;" }],
    regen: true,
    expectPass: true,
    outputExcludes: ["requirement.anchor"],
  },
  {
    id: "req-anchor-unspecified-pre-post",
    expect: "-",
    description: "is not yet specified function with pre or post does not trigger requirement.anchor",
    baseline: example,
    edits: [{ file: LEDGER, find: "\noperations\n", replace: "\nfunctions\n  -- REQ-8：结局是否可写\n  writable : Outcome -> bool\n  writable(o) == is not yet specified\n  pre true;\n\n  -- REQ-8：结局是否可撤\n  revocable : Outcome -> bool\n  revocable(o) == is not yet specified\n  post RESULT = true or RESULT = false;\n\noperations\n" }],
    regen: true,
    expectPass: true,
    outputExcludes: ["requirement.anchor"],
  },
  {
    id: "req-anchor-unspecified",
    expect: "requirement.anchor",
    description: "vacuous is not yet specified function carrying REQ annotation fails requirement.anchor",
    baseline: example,
    edits: [{ file: LEDGER, find: "\noperations\n", replace: "\nfunctions\n  -- REQ-8：结局是否可写\n  writable : Outcome -> bool\n  writable(o) == is not yet specified;\n\noperations\n" }],
    regen: false,
    outputIncludes: ["checkout_ledger.writable", "is not yet specified"],
  },
  {
    id: "req-no-file",
    expect: "-",
    description: "requirement rules stay inactive when requirements.md is absent",
    edits: [{ file: "contract/shop.ledger.vdmsl", find: "  OrderId = token;", replace: "  -- REQ-99\n  OrderId = token;" }],
    regen: false,
    expectPass: true,
    outputExcludes: ["[requirement/"],
  },
];

export const statusCases: readonly StatusCase[] = [
  {
    id: "status-requirement-first",
    description: "requirement error takes priority over LikeC4 error and routes to ssot-requirement with target REQ-1",
    regen: false,
    edits: [
      { file: REQS, find: null, replace: "# 需求\n\n- REQ-1 记账每个订单至多一次。\n  - 全部：契约\n" },
      { file: "structure/model.c4", find: "  tag contract\n", replace: "  element database\n  tag contract\n" },
    ],
    expect: { skill: "ssot-requirement", target: "REQ-1" },
  },
];

async function until(ready: () => boolean, ms: number, what: string): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ready()) return;
    await sleep(30);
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
  const comment = "  -- REQ-8: each ItemId records its terminal Outcome at most once.";
  const ledgerText = readFileSync(ledger, "utf8");
  assert.ok(ledgerText.includes(comment), "example ledger contract should have writeOutcome REQ-8 comment");
  writeFileSync(ledger, ledgerText.replace(comment, `${comment} PREREQ-40, XREQ-41, and xreq-42 are not REQ IDs, while ${COMMENT_REAL} is.`));
  const structure = join(design, "structure", "checkout.c4");
  const description = "description 'Single authoritative store for orders, order items, and settlement outcomes'";
  const structureText = readFileSync(structure, "utf8");
  assert.ok(structureText.includes(description), "example structure should have Ledger element description");
  writeFileSync(structure, structureText.replace(description, `description 'Single authoritative store for orders, order items, and settlement outcomes; PREREQ-43 and XREQ-44 are not REQ IDs, ${DESCRIPTION_REAL} is'`));
}

export async function verifyRequirementRefsRender(): Promise<number> {
  const root = scratchDir("ssot-req-render-");
  const project = join(root, "project"), design = join(project, "design");
  mkdirSync(project);
  fixtureGitNow(project, ["init", "-q"]);
  cpSync(EXAMPLE, design, { recursive: true });
  rmSync(join(design, "explain"), { recursive: true, force: true });
  plantReferences(design);
  const server = startSsotServe([design, "--lang", "zh"]);
  const text = (): string => server.output();
  try {
    await until(() => {
      const code = server.exitCode();
      if (code !== null) assert.fail(`ssot serve exited with ${code}:\n${text()}`);
      return text().includes("redrawn:");
    }, 180_000, `ssot serve initial redraw:\n${text()}`);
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

    const page = await (await testBrowser()).newPage({ viewport: { width: 1280, height: 820 } });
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
