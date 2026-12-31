import assert from "node:assert/strict";
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { checkExplain, readExplainSidecar, writeExplain } from "../../cli/src/explain";
import { testBrowser } from "../browser";
import { plainExampleValue, plainVdmClauses, plainVdmExpr, plainVdmType } from "../../cli/src/render/plain";
import { buildSite } from "../../cli/src/site";
import { projectViewer } from "../../cli/src/viewer";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";

const BASE = join(import.meta.dirname, "..", "base");

async function runCli(
  args: readonly string[],
  stdinText?: string,
): Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }> {
  const r = await runSsot(args, stdinText === undefined ? undefined : { stdin: stdinText });
  return { code: r.code, stdout: r.stdout, stderr: r.stderr };
}

function verifyPlainParserImprovements(): number {
  let count = 0;
  const check = (cond: unknown, msg: string): void => {
    assert.ok(cond, msg);
    count++;
  };

  const env = {
    glossary: {
      moduleTitle: "写边界",
      moduleSummary: "",
      types: new Map(),
      quotes: new Map([["Normal", "正常写"], ["Admitted", "准入通过"], ["LaneBlocked", "泳道占用受阻"]]),
      values: new Map(),
      stateTitle: "Boundary",
      stateDescription: "",
      fields: new Map([
        ["laneOf", { title: "所属泳道表", description: "" }],
        ["roleOf", { title: "角色表", description: "" }],
        ["outcomes", { title: "终态表", description: "" }],
      ]),
      callables: new Map(),
    },
    aliases: new Map([["lo", "laneOf"], ["ro", "roleOf"], ["outs", "outcomes"]]),
    resultName: "r",
  };

  const setCompText = plainVdmExpr(
    "zh",
    "forall l in set rng lo & card {a | a in set dom lo & lo(a) = l and ro(a) = <Normal> and a not in set dom outs} <= 1",
    env,
  );
  check(!setCompText.includes("card {"), `set comprehension must not fall back to raw VDM: ${setCompText}`);
  check(setCompText.includes("不超过 1") && setCompText.includes("「正常写」"), `set comprehension renders Chinese: ${setCompText}`);

  const letText = plainVdmExpr(
    "zh",
    "let clear = forall x in set dom laneOf~ & x in set dom outcomes in (clear => r = <Admitted>) and (not clear => r = <LaneBlocked>)",
    env,
  );
  check(letText.includes("先记 clear 为") && letText.includes("调用前的「所属泳道表」") && letText.includes("返回「准入通过」"), `let expression renders Chinese: ${letText}`);

  const orText = plainVdmExpr("zh", "a = 1 or b = 2 or c = 3", env);
  check(orText.includes("①") && orText.includes("②") && orText.includes("③"), `flat or renders 3 numbered branches: ${orText}`);
  check(orText.split("以下任一情况").length === 2, `flat or must not nest 以下任一情况: ${orText}`);

  const multiBinder = plainVdmClauses("zh", "forall m1, m2 in set dom lo & lo(m1) = lo(m2) => m1 = m2", env);
  check(multiBinder[0]!.includes("m1、m2") && multiBinder[0]!.includes("若 ") && multiBinder[0]!.includes("，则 m1 等于 m2") && !multiBinder[0]!.includes("必须"), `multi-binder forall renders cleanly without forced modal verb: ${multiBinder[0]}`);

  const rngAndCount = plainVdmExpr("zh", "card (dom lo) > 0 and rng lo <> {}", env);
  check(rngAndCount.includes("「所属泳道表」的记录数大于 0") && rngAndCount.includes("「所属泳道表」中的全部值不为空"), `card(dom m), rng and <> {} render cleanly: ${rngAndCount}`);

  const mapDiff = plainVdmClauses("zh", "laneOf = laneOf~ munion {a |-> l} and roleOf = roleOf~ ++ {a |-> <Normal>}", env);
  check(mapDiff[0]!.includes("新增记录") && mapDiff[0]!.includes("a → l"), `munion renders 新增记录 with →: ${mapDiff[0]}`);
  check(mapDiff[1]!.includes("新增或更新") && mapDiff[1]!.includes("a → 「正常写」"), `++ renders 新增或更新 with →: ${mapDiff[1]}`);

  check(plainVdmType("zh", { kind: "token" }, env.glossary) === "未限定格式的值", "token renders 未限定格式的值");
  check(plainVdmType("zh", { kind: "bool" }, env.glossary) === "是/否", "bool renders 是/否");
  check(plainVdmType("zh", { kind: "set1", element: { kind: "nat" } }, env.glossary) === "至少一项「非负整数」", "set1 renders 至少一项");
  check(plainVdmType("zh", { kind: "map", from: { kind: "nat" }, to: { kind: "bool" } }, env.glossary) === "「非负整数」到「是/否」的对照表", "map renders 对照表");
  check(plainVdmType("zh", { kind: "inmap", from: { kind: "nat" }, to: { kind: "bool" } }, env.glossary) === "「非负整数」与「是/否」的一对一对照表", "inmap renders 一对一对照表");
  check(plainExampleValue("zh", { kind: "nil", text: "nil" }, env.glossary) === "空（未设置）", "nil renders 空（未设置）");
  check(plainExampleValue("zh", { kind: "bool", text: "true" }, env.glossary) === "是" && plainExampleValue("zh", { kind: "bool", text: "false" }, env.glossary) === "否", "bool example values localize to 是/否");

  const enImplies = plainVdmExpr("en", "it in set dom lo => r = <Admitted>", env);
  check(enImplies.includes("if ") && enImplies.includes("returns “准入通过”") && !enImplies.includes("must hold") && !enImplies.includes("必须it"), `en implies renders grammatically: ${enImplies}`);

  return count;
}

export async function verifyGherkinLayer(): Promise<number> {
  let count = verifyPlainParserImprovements();
  const check = (cond: unknown, msg: string): void => {
    assert.ok(cond, msg);
    count++;
  };

  const copy = scratchDir("ssot-gherkin-test-");
  const outDir = join(copy, "exported-features");
  try {
    cpSync(BASE, copy, { recursive: true });

    const [derivedJsonRes, derivedEnRes, badUsageRes, missingLangRes, badLangRes, dupLangRes] = await Promise.all([
      runCli(["gherkin", copy, "--json", "--lang", "zh"]),
      runCli(["gherkin", copy, "--json", "--lang", "en"]),
      runCli(["gherkin", copy, "--nope"]),
      runCli(["gherkin", copy, "--lang"]),
      runCli(["gherkin", copy, "--lang", "fr"]),
      runCli(["gherkin", copy, "--lang", "en", "--lang", "zh"]),
    ]);
    check(badUsageRes.code === 2 && badUsageRes.stdout.includes("usage error:"), `bad flag exits 2: ${badUsageRes.stdout}`);
    check(missingLangRes.code === 2 && missingLangRes.stdout.includes("--lang"), `missing --lang value exits 2: ${missingLangRes.stdout}`);
    check(badLangRes.code === 2 && badLangRes.stdout.includes("fr"), `invalid --lang exits 2: ${badLangRes.stdout}`);
    check(dupLangRes.code === 2 && dupLangRes.stdout.includes("--lang"), `duplicate --lang exits 2: ${dupLangRes.stdout}`);
    check(derivedJsonRes.code === 0, `derived ssot gherkin --json exits 0, got ${derivedJsonRes.code}: ${derivedJsonRes.stdout}`);
    check(derivedEnRes.code === 0, `derived ssot gherkin --lang en exits 0, got ${derivedEnRes.code}: ${derivedEnRes.stdout}`);
    const derivedEn = JSON.parse(derivedEnRes.stdout) as {
      ok: boolean;
      features: { module: string; gherkin: { text: string } }[];
    };
    const derivedEnLedger = derivedEn.features.find((f) => f.module === "shop_ledger")?.gherkin.text ?? "";
    check(
      derivedEn.ok === true &&
        derivedEnLedger.includes("@business-rules") &&
        derivedEnLedger.includes("Rule: Data consistency rules") &&
        derivedEnLedger.includes("Refused call:") &&
        !derivedEnLedger.includes("数据一致性规则"),
      `--lang en derives English Gherkin rules and steps: ${derivedEnLedger}`,
    );

    const derived = JSON.parse(derivedJsonRes.stdout) as {
      ok: boolean;
      count: number;
      features: {
        carrier: string;
        kind: string;
        module: string;
        source: string;
        status: string;
        rulesCount: number;
        scenariosCount: number;
        gherkin: { text: string; rules: { scenarios: { kind: string; traceDiagramId: string | null }[] }[] };
      }[];
    };
    check(derived.ok === true && derived.count === 3, `expected 3 modules in base, got ${derived.count}`);
    const derivedLedger = derived.features.find((f) => f.module === "shop_ledger");
    const derivedFlow = derived.features.find((f) => f.module === "flow");
    check(derivedLedger?.source === "derived" && derivedLedger.rulesCount >= 2, "shop_ledger has derived Gherkin rules");
    check(derivedLedger?.gherkin.text.includes("Feature:") && derivedLedger.gherkin.text.includes("Rule:") && derivedLedger.gherkin.text.includes("Scenario:"), "derived .feature has valid Gherkin structure");
    check(derivedFlow?.source === "derived" && derivedFlow.gherkin.rules.some((r) => r.scenarios.some((s) => s.kind === "witness" && s.traceDiagramId === "trace:flow:witnessBothClosed")), "derived flow Gherkin links witness trace storyboard");

    const initReport = await checkExplain(copy, "zh");
    check(initReport.items.some((i) => i.carrier === "vdm" && i.module === "shop_ledger" && i.key === "gherkin" && i.required === false), "explain enumerates optional gherkin item for VDM");
    check(initReport.items.some((i) => i.carrier === "quint" && i.module === "flow" && i.key === "gherkin" && i.required === false), "explain enumerates optional gherkin item for Quint");

    const badRef = await runCli(
      ["explain", "write", copy, "--lang", "zh", "contract", "shop_ledger", "--stdin"],
      JSON.stringify({
        gherkin: {
          feature: "账本",
          rules: [{ title: "规则", sourceKeys: ["op:doesNotExist"], scenarios: [{ title: "场景", kind: "behavior", steps: [{ keyword: "Given", text: "初始" }] }] }],
        },
      }),
    );
    check(badRef.code === 2 && badRef.stdout.includes("op:doesNotExist"), `rejects nonexistent sourceKey: ${badRef.stdout}`);

    const badTrace = await runCli(
      ["explain", "write", copy, "--lang", "zh", "behavior", "flow", "--stdin"],
      JSON.stringify({
        gherkin: {
          feature: "流程",
          rules: [{ title: "规则", scenarios: [{ title: "场景", kind: "witness", traceTarget: "noSuchWitness", steps: [{ keyword: "Given", text: "初始" }] }] }],
        },
      }),
    );
    check(badTrace.code === 2 && badTrace.stdout.includes("noSuchWitness"), `rejects nonexistent traceTarget: ${badTrace.stdout}`);

    const ledgerGherkin = {
      feature: "账本事实源头（shop_ledger）",
      narrative: "记账后不可重复入账，关账后禁止再入账。",
      background: [{ keyword: "Given" as const, text: "账本维护已入账订单表与已关账订单集合" }],
      rules: [
        {
          id: "single-record",
          title: "每笔订单至多入账一次且关账后不可再入账",
          description: "保证订单金额一经记录不可覆盖，关账后永久封闭。",
          sourceKeys: ["inv:state", "op:record", "op:close"],
          scenarios: [
            {
              id: "record-ok",
              title: "新订单首次入账成功",
              kind: "behavior" as const,
              tags: ["正常路径"],
              sourceKeys: ["op:record"],
              steps: [
                { keyword: "Given" as const, text: "订单 o1 尚未入账且未关账" },
                { keyword: "When" as const, text: "账本记录订单 o1 的金额 10" },
                { keyword: "Then" as const, text: "o1 写入已入账订单表，金额为 10" },
              ],
            },
            {
              id: "record-after-close",
              title: "已关账订单再次入账被拒绝",
              kind: "refusal" as const,
              tags: ["边界拦截"],
              sourceKeys: ["op:record"],
              steps: [
                { keyword: "Given" as const, text: "订单 o1 已标记关账" },
                { keyword: "When" as const, text: "尝试再次对 o1 入账" },
                { keyword: "Then" as const, text: "契约拒绝该调用，账本状态不变" },
              ],
            },
          ],
        },
      ],
    };

    await writeExplain(copy, "zh", "contract", "shop_ledger", {
      "inv:state": {
        title: "关账必已入账规则",
        summary: "任何已关账订单都必须先在账本中有入账记录。",
        description: "账本禁止凭空关账：所有出现在已关账集合中的订单必然已经记录在入账表中。",
      },
      gherkin: { gherkin: ledgerGherkin },
    });

    await writeExplain(copy, "zh", "behavior", "flow", {
      "action:doClose": { title: "故障后中止并关账", summary: "上游故障时中止等待并关账。", description: "上游故障时，记账方中止等待并为已入账订单关账。" },
      gherkin: {
        gherkin: {
          feature: "下单入账与关账协作（flow）",
          narrative: "验证下单、入账与关账在跨组件并发下守住关账前提。",
          rules: [
            {
              id: "close-requires-record",
              title: "两笔订单最终都能经入账安全关账",
              sourceKeys: ["property:safety", "target:witnessBothClosed"],
              scenarios: [
                {
                  id: "both-closed",
                  title: "两笔订单依次完成下单、入账与关账",
                  kind: "witness" as const,
                  traceTarget: "witnessBothClosed",
                  sourceKeys: ["target:witnessBothClosed"],
                  steps: [
                    { keyword: "Given" as const, text: "账本与下单流程均处于初始空状态" },
                    { keyword: "When" as const, text: "买家分别下单并经入账与关账步骤推进" },
                    { keyword: "Then" as const, text: "两笔订单均进入已关账集合且未打破业务红线" },
                  ],
                },
              ],
            },
          ],
        },
      },
    });

    const sidecar = readExplainSidecar(copy, "zh", "vdm", "shop_ledger");
    check(sidecar?.items.gherkin?.gherkin?.feature === ledgerGherkin.feature, "authored gherkin persisted in explain sidecar");

    const vdmPath = join(copy, "contract", "shop.ledger.vdmsl");
    const origVdm = readFileSync(vdmPath, "utf8");
    writeFileSync(vdmPath, `-- 仅注释改动\n${origVdm}`);
    const afterComment = await checkExplain(copy, "zh", { module: "shop_ledger" });
    check(afterComment.items.find((i) => i.key === "gherkin")?.status === "fresh", "comment edit keeps authored gherkin fresh");

    const exportRes = await runCli(["gherkin", copy, "--out", outDir, "--json", "--lang", "zh"]);
    check(exportRes.code === 0, `ssot gherkin --out exits 0: ${exportRes.stdout}`);
    check(existsSync(join(outDir, "contract", "shop_ledger.feature")), "writes contract/shop_ledger.feature");
    check(existsSync(join(outDir, "behavior", "flow.feature")), "writes behavior/flow.feature");
    const exportedText = readFileSync(join(outDir, "contract", "shop_ledger.feature"), "utf8");
    check(
      exportedText.includes("@shop_ledger") &&
        !exportedText.includes("@authored") &&
        !exportedText.includes("@contract") &&
        exportedText.includes("Rule: 每笔订单至多入账一次且关账后不可再入账"),
      `exported .feature reflects authored Gherkin with deduplicated single-language tags: ${exportedText}`,
    );

    const enOverlayText = await runCli(["gherkin", copy, "--module", "shop_ledger", "--lang", "en"]);
    check(
      enOverlayText.code === 0 && !enOverlayText.stdout.includes("每笔订单至多入账一次"),
      `--lang en ignores Chinese authored overlay and derives English Gherkin: ${enOverlayText.stdout}`,
    );
    await writeExplain(copy, "en", "contract", "shop_ledger", {
      gherkin: {
        gherkin: {
          feature: "Authoritative Order Ledger",
          rules: [
            {
              id: "single-entry",
              title: "Record each order at most once",
              sourceKeys: ["op:record"],
              scenarios: [
                {
                  id: "record-first",
                  title: "Accept first entry",
                  kind: "behavior",
                  sourceKeys: ["op:record"],
                  steps: [
                    { keyword: "Given", text: "order o1 is absent from the ledger" },
                    { keyword: "When", text: "record is called for o1" },
                    { keyword: "Then", text: "o1 is recorded with its amount" },
                  ],
                },
              ],
            },
          ],
        },
      },
    });
    const enAuthoredRes = await runCli(["gherkin", copy, "--module", "shop_ledger", "--lang", "en"]);
    check(
      enAuthoredRes.code === 0 &&
        enAuthoredRes.stdout.includes("Feature: Authoritative Order Ledger") &&
        enAuthoredRes.stdout.includes("Rule: Record each order at most once"),
      `--lang en reads authored Gherkin from explain/en/: ${enAuthoredRes.stdout}`,
    );

    const built = await buildSite(join(copy, "structure"), "zh");
    assert.equal(built.kind, "ok");
    const ledgerModel = built.workbench.contracts.shop_ledger!;
    check(ledgerModel.state?.invTitle === "关账必已入账规则", "inv:state title flows into WorkbenchContract");
    check(ledgerModel.gherkin.source === "authored" && ledgerModel.gherkin.status === "fresh", "authored gherkin flows into WorkbenchContract");
    const flowModel = built.workbench.wirings.flow!;
    check(flowModel.gherkin.rules[0]!.scenarios[0]!.traceDiagramId === "trace:flow:witnessBothClosed", "authored Quint gherkin resolves traceDiagramId");
    check(
      flowModel.crashSteps.length === 0 && flowModel.tracks.some((track) => track.steps.some((s) => s.id === "doClose" && s.title === "故障后中止并关账")),
      `a step is a crash only when it advances a declared epoch, whatever its title says: ${flowModel.crashSteps.map((s) => s.id).join(", ")}`,
    );

    const htmlPath = join(copy, "viewer.html");
    const bundle = projectViewer("Gherkin Test", built.diagrams, { kind: "ok", diagnostics: built.diagnostics.length, items: built.diagnostics }, built.workbench, null, (text) => text, "zh");
    writeFileSync(htmlPath, bundle.html, "utf8");
    const page = await (await testBrowser()).newPage({ viewport: { width: 1280, height: 820 } });
    try {
      const errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(`${pathToFileURL(htmlPath).href}#/contract%3Ashop_ledger`);
      await page.waitForSelector("#node-gherkin");
      const contractText = await page.locator("#sheet-host").textContent();
      check(contractText?.includes("每笔订单至多入账一次且关账后不可再入账"), "authored Gherkin leads on contract view");
      check(contractText?.includes("关账必已入账规则"), "curated inv:state title renders on contract view");

      await page.click('#sheet-host [data-deep-tab="gherkin"]');
      await page.waitForSelector('#sheet-host [data-copy-gherkin]');
      check(await page.locator("#sheet-host .gh-step").count() >= 6, "Gherkin tab renders structured Given/When/Then steps");
      const kwLabels = await page.locator("#sheet-host .gh-kw").allTextContents();
      check(kwLabels.includes("前提") && kwLabels.includes("当") && kwLabels.includes("结果"), `Gherkin UI step badges localize to 前提/当/结果: ${kwLabels.join(", ")}`);

      await page.goto(`${pathToFileURL(htmlPath).href}#/wiring%3Aflow`);
      await page.waitForSelector('#sheet-host [data-wiring-tab="gherkin"]');
      await page.click('#sheet-host [data-wiring-tab="gherkin"]');
      await page.waitForSelector('#sheet-host [data-open="trace:flow:witnessBothClosed"]');
      await page.click('#sheet-host [data-open="trace:flow:witnessBothClosed"]');
      await page.waitForSelector("#node-trace-gherkin");
      check(await page.locator("#node-trace-gherkin .gh-step").count() >= 3, "trace storyboard renders Gherkin scenario script");
      check(errors.length === 0, `no browser runtime errors, got: ${errors.join("; ")}`);
    } finally {
      await page.close();
    }

    writeFileSync(
      vdmPath,
      origVdm.replace(
        "post closed = closed~ union {o} and r = <Closed>;",
        "post closed = closed~ union {o} and o in set dom entries and r = <Closed>;",
      ),
    );
    const afterSemanticEdit = await checkExplain(copy, "zh", { module: "shop_ledger" });
    check(afterSemanticEdit.items.find((i) => i.key === "gherkin")?.status === "stale", "semantic VDM edit flips authored gherkin to stale");
    check(afterSemanticEdit.ok === false, "stale authored gherkin causes checkExplain ok=false");
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }

  return count;
}
