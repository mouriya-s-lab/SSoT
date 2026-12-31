import assert from "node:assert/strict";
import { cpSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ExplainItemReport, ExplainReport, ExplainSidecarItem } from "../../cli/src/explain";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";

const BASE = join(import.meta.dirname, "..", "base");

type Entry = Omit<ExplainSidecarItem, "version">;
type Names = Readonly<Record<string, Entry>>;

const LEDGER: Names = {
  "type:Client": { title: "买家" },
  "type:Status": { title: "单据状态", quotes: { Open: "进行中", Done: "已完成" } },
};
const API: Names = {
  "type:Buyer": { title: "买家" },
  "type:Payer": { title: "买家" },
  "type:Phase": { title: "单据状态", quotes: { Open: "进行中", Done: "已完成", Void: "已作废" } },
  "type:VipBuyer": { title: "会员" },
  "type:Patron": { title: "主顾" },
};

const API_TYPES = `types
  -- @same-as: shop_ledger\`Client
  Buyer = token;
  -- @same-as: shop_ledger\`Client
  Payer = token;
  -- @subset-of: shop_api\`Buyer
  VipBuyer = token;
  Patron = Client;
  -- @same-as: shop_ledger\`Status
  Phase = <Open> | <Done> | <Void>;
  Reply =`;

function edit(file: string, ...changes: readonly (readonly [string, string])[]): void {
  let text = readFileSync(file, "utf8");
  for (const [from, to] of changes) {
    assert.ok(text.includes(from), `${file} should contain ${from}`);
    text = text.replace(from, to);
  }
  writeFileSync(file, text);
}

function makeDesign(): string {
  const dir = scratchDir("ssot-explain-names-");
  cpSync(BASE, dir, { recursive: true });
  edit(
    join(dir, "contract", "shop.ledger.vdmsl"),
    ["types struct OrderId;", "types Client; struct Status; struct OrderId;"],
    ["  OrderId = token;", "  OrderId = token;\n  Client = token;\n  Status = <Open> | <Done>;"],
  );
  edit(
    join(dir, "contract", "shop.api.vdmsl"),
    ["types OrderId renamed OrderId", "types OrderId renamed OrderId; Client renamed Client"],
    ["types struct Reply", "types Buyer; Payer; VipBuyer; struct Patron; struct Phase; struct Reply"],
    ["types\n  Reply =", API_TYPES],
  );
  return dir;
}

async function report(dir: string, ...flags: readonly string[]): Promise<{ readonly code: number; readonly report: ExplainReport }> {
  const r = await runSsot(["explain", "check", dir, "--json", ...flags]);
  return { code: r.code, report: JSON.parse(r.stdout) as ExplainReport };
}

async function write(dir: string, layer: string, module: string, names: Names, ...flags: readonly string[]): Promise<void> {
  const { report: before } = await report(dir, "--module", module, ...flags);
  const patch: Record<string, Entry> = {};
  for (const item of before.items) {
    if (item.required) patch[item.key] = { title: `${item.key.replace(/^.*:/, "").replace(/witness/gi, "scenario")} 说明`, description: "业务说明" };
  }
  const r = await runSsot(["explain", "write", dir, layer, module, "--stdin", ...flags], { stdin: JSON.stringify({ ...patch, ...names }) });
  assert.equal(r.code, 0, `explain write must accept ${module}: ${r.stdout}`);
}

const conflicts = (r: ExplainReport): readonly (readonly [string | null, readonly string[]])[] =>
  r.nameConflicts.map((c) => [c.quote, c.names.map((n) => `${n.type}=${n.name}`).sort()] as const);

const known = (item: ExplainItemReport | undefined): readonly string[] =>
  (item?.knownNames ?? []).map((n) => `${n.relation} ${n.module}\`${n.type}=${n.title}`).sort();

const files = (dir: string): readonly string[] => readdirSync(join(dir, "explain"), { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json")).sort();

export async function verifyExplainNames(): Promise<number> {
  let checks = 0;
  const equal = (actual: unknown, expected: unknown, message: string): void => {
    assert.deepEqual(actual, expected, message);
    checks++;
  };
  const dir = makeDesign();
  const family = makeDesign();
  try {
    const zh = ["--lang", "zh"], en = ["--lang", "en"];
    await write(dir, "contract", "shop_ledger", LEDGER, ...zh);
    const pending = await report(dir, "--pending", ...zh);
    const buyer = pending.report.items.find((i) => i.module === "shop_api" && i.key === "type:Buyer");
    equal(known(buyer), ["imported shop_ledger`OrderId=OrderId 说明", "same-concept shop_ledger`Client=买家"], "a pending type lists its same-concept and imported names");
    equal(pending.report.items.find((i) => i.key === "type:Phase")?.knownNames.find((n) => n.type === "Status")?.quotes, { Open: "进行中", Done: "已完成" }, "known names carry enum labels");
    const english = await report(dir, "--pending", ...en);
    equal(english.report.items.flatMap((i) => i.knownNames), [], "Chinese names are not offered for English");
    equal(files(dir), ["contract/shop_ledger.json"], "listing known names writes nothing");

    await write(dir, "contract", "shop_api", API, ...zh);
    await write(dir, "behavior", "flow", {}, ...zh);
    const agreed = await report(dir, ...zh);
    equal([agreed.code, conflicts(agreed.report)], [0, []], "matching names pass, and subset, alias, and one-sided literals are not compared");

    await write(dir, "contract", "shop_api", { ...API, "type:Payer": { title: "客户" } }, ...zh);
    const title = await report(dir, ...zh);
    equal([title.code, conflicts(title.report)], [1, [[null, ["Buyer=买家", "Client=买家", "Payer=客户"]]]], "types linked through a third type must share one title");
    equal(title.report.nameConflicts[0]!.names.map((n) => n.location?.replace(/:\d+$/, "")).sort(), ["contract/shop.api.vdmsl", "contract/shop.api.vdmsl", "contract/shop.ledger.vdmsl"], "each name has its location");
    const repair = await report(dir, "--pending", ...zh);
    equal(repair.report.items.map((i) => i.key).sort(), ["type:Buyer", "type:Client", "type:Payer"], "--pending lists every type in the conflict");
    const other = await report(dir, "--module", "shop_ledger", ...zh);
    equal([other.code, other.report.summary.naming], [1, 1], "--module sees conflicts with other modules");
    const text = await runSsot(["explain", "check", dir, ...zh]);
    equal([text.stdout.includes("[naming]"), text.stdout.includes('shop_api`Payer "客户" @ contract/shop.api.vdmsl:'), text.stdout.includes("1 naming")], [true, true, true], `text output names both sides:\n${text.stdout}`);
    const formal = await runSsot(["check", dir]);
    equal(/客户|knownNames|\[naming\]/.test(formal.stdout), false, "ssot check does not read business names");

    await write(dir, "contract", "shop_api", { ...API, "type:Phase": { title: "单据状态", quotes: { Open: "处理中", Done: "已完成", Void: "已作废" } } }, ...zh);
    const quote = await report(dir, ...zh);
    equal([quote.code, conflicts(quote.report)], [1, [["Open", ["Phase=处理中", "Status=进行中"]]]], "only the shared literal with different labels conflicts");

    await write(dir, "contract", "shop_ledger", { ...LEDGER, "type:Client": { title: "Buyer" }, "type:Status": { title: "Status" } }, ...en);
    await write(dir, "contract", "shop_api", { "type:Buyer": { title: "Buyer" }, "type:Payer": { title: "Customer" }, "type:Phase": { title: "Status" } }, ...en);
    await write(dir, "contract", "shop_api", API, ...zh);
    const [zhAfter, enAfter] = await Promise.all([report(dir, ...zh), report(dir, ...en)]);
    equal([zhAfter.code, conflicts(zhAfter.report)], [0, []], "an English conflict does not affect Chinese");
    equal(conflicts(enAfter.report), [[null, ["Buyer=Buyer", "Client=Buyer", "Payer=Customer"]]], "English is compared on its own");

    const api = join(family, "contract", "shop.api.vdmsl");
    const loose = join(family, "contract", "shop.api@loose.vdmsl");
    cpSync(api, loose);
    renameSync(api, join(family, "contract", "shop.api@strict.vdmsl"));
    edit(loose, ["  -- @same-as: shop_ledger`Client\n  Payer", "  Payer"]);
    for (const prec of ["strict", "loose"]) {
      const flags = [...zh, "--prec", prec];
      await write(family, "contract", "shop_ledger", LEDGER, ...flags);
      await write(family, "contract", "shop_api", { ...API, "type:Payer": { title: "客户" } }, ...flags);
      await write(family, "behavior", "flow", {}, ...flags);
    }
    const [strictReport, looseReport] = await Promise.all([report(family, ...zh, "--prec", "strict"), report(family, ...zh, "--prec", "loose")]);
    equal([strictReport.code, strictReport.report.summary.naming], [1, 1], "the variant that states the relation is checked");
    equal([looseReport.code, looseReport.report.summary.naming], [0, 0], "the variant without the relation is not");
    return checks;
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(family, { recursive: true, force: true });
  }
}
