import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { compileLikeC4 } from "../../cli/src/compile/likec4";
import { compileBehavior } from "../../cli/src/compile/quint";
import { compileVdm } from "../../cli/src/compile/vdm";
import { element, global } from "../../cli/src/diag";
import {
  type ExplainLayer,
  type ExplainReport,
  type ExplainSidecarFile,
  type ExplainSidecarItem,
  checkExplain,
  explainItemStatusKey,
  pruneExplain,
  readExplainSidecar,
  resolveExplainedGlossaries,
  writeExplain,
} from "../../cli/src/explain";
import { generateContract } from "../../cli/src/gen/contract";
import { type JargonViolation, scanExplainJargon } from "../../cli/src/jargon-firewall";
import { elementOfModule } from "../../cli/src/model";
import { projectParticipants } from "../../cli/src/participants";
import { projectComposition } from "../../cli/src/render/composition";
import {
  type QuintGlossary,
  type VdmGlossary,
  extractQuintGlossary,
  extractVdmGlossary,
} from "../../cli/src/render/labels";
import { projectProperties } from "../../cli/src/render/wiring";
import { isRunnable, moduleSubject } from "../../cli/src/rules/cross";
import { runSsot } from "../cli-exec";
import { admitted } from "../admission";
import { fixtureGitNow, scratchDir } from "../git-scratch";

const BASE = join(import.meta.dirname, "..", "base");
const EXAMPLE = join(import.meta.dirname, "..", "..", "skills", "ssot", "references", "example", "design");

async function runCli(
  args: readonly string[],
  stdinText?: string,
): Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }> {
  const r = await runSsot(args, stdinText === undefined ? undefined : { stdin: stdinText });
  return { code: r.code, stdout: r.stdout, stderr: r.stderr };
}

function cleanNameOfKey(key: string): string {
  const idx = key.indexOf(":");
  const raw = idx >= 0 ? key.slice(idx + 1) : key;
  return raw.replace(/witness/gi, "scenario");
}

function buildPatchForModule(
  report: ExplainReport,
  layer: ExplainLayer,
  moduleName: string,
): Record<string, Omit<ExplainSidecarItem, "version">> {
  const patch: Record<string, Omit<ExplainSidecarItem, "version">> = {};
  for (const item of report.items) {
    if (item.layer !== layer || item.module !== moduleName || !item.required) continue;
    const clean = cleanNameOfKey(item.key);
    if (item.key === "module") {
      if (layer === "behavior") {
        patch[item.key] = { title: `${moduleName} 协作流程`, concern: [`${moduleName} 核心业务风险`] };
      } else {
        patch[item.key] = { title: `${moduleName} 业务规则`, summary: `${moduleName} 独立业务摘要` };
      }
    } else if (item.key.startsWith("type:")) {
      patch[item.key] = {
        title: `${clean} 数据类型`,
        description: `${clean} 业务说明`,
        ...(clean === "Closed" ? { quotes: { Closed: "已关账独立译名" } } : {}),
        ...(clean === "Rejected" ? { quotes: { Rejected: "已拒绝独立译名" } } : {}),
      };
    } else if (item.key.startsWith("action:")) {
      patch[item.key] = { title: `${clean} 业务步骤`, description: `${clean} 独立业务说明`, section: "独立分组" };
    } else if (item.key.startsWith("participant:")) {
      patch[item.key] = { title: `${clean} 参与方标题`, description: `${clean} 参与方职责说明` };
    } else {
      patch[item.key] = { title: `${clean} 业务标题`, description: `${clean} 独立业务说明` };
    }
  }
  return patch;
}

async function loadGlossaryInputs(designDir: string) {
  const vdmFiles = [
    join(designDir, "contract", "shop.api.vdmsl"),
    join(designDir, "contract", "shop.ledger.vdmsl"),
  ];
  const [c4, vdm, { initials }] = await Promise.all([
    compileLikeC4(join(designDir, "structure")),
    compileVdm(vdmFiles, () => global),
    admitted(vdmFiles),
  ]);
  assert.equal(c4.kind, "ok");
  assert.equal(vdm.kind, "ok");
  const owner = elementOfModule(c4.structure);
  const subjectOf = (m: string) => (owner.has(m) ? element(owner.get(m)!) : global);
  const contract = generateContract(vdm.project, new Set(owner.keys()), subjectOf, initials);
  const stage = scratchDir("ssot-explain-test-stage-");
  try {
    mkdirSync(join(stage, "behavior"));
    mkdirSync(join(stage, ".gen"));
    mkdirSync(join(stage, "work"));
    writeFileSync(join(stage, ".gen", "contract.qnt"), contract.text);
    const qFile = join(designDir, "behavior", "flow.qnt");
    cpSync(qFile, join(stage, "behavior", "flow.qnt"));
    const generated = new Set(["contract", ...owner.keys(), ...contract.callModules]);
    const compiled = await compileBehavior(
      join(stage, "behavior", "flow.qnt"),
      "flow",
      generated,
      join(stage, "work"),
      (p) => p.replace(stage, designDir),
      { origins: contract.origins, subjectOf },
    );
    assert.equal(compiled.kind, "ok");
    assert.ok(isRunnable(compiled.module));
    const ir: unknown = JSON.parse(readFileSync(compiled.module.typecheckOut, "utf8"));
    const composition = projectComposition(ir, compiled.module, vdm.project);
    const properties = projectProperties(compiled.module);
    const participants = projectParticipants(compiled.module, composition, moduleSubject(c4.structure, compiled.module));
    assert.equal(participants.kind, "ok");

    const vdmModules = vdm.project.modules.filter((m) => owner.has(m.name)).sort((a, b) => a.name.localeCompare(b.name));
    const rawVdmGlossaries = new Map<string, VdmGlossary>(
      vdmModules.map((m) => {
        const fqn = owner.get(m.name);
        const title = fqn ? (c4.structure.elements.get(fqn)?.title ?? null) : null;
        return [m.name, extractVdmGlossary(m, title)] as const;
      }),
    );
    const quintModules = [{
      module: compiled.module,
      ir,
      composition,
      properties,
      participants: participants.participants,
    }];
    const rawQuintGlossaries = new Map<string, QuintGlossary>([
      [compiled.module.name, extractQuintGlossary(compiled.module)],
    ]);
    return { vdmModules, rawVdmGlossaries, quintModules, rawQuintGlossaries, initials };
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

async function verifyBaseLifecycle(): Promise<number> {
  let count = 0;
  const check = (cond: unknown, message: string): void => {
    assert.ok(cond, message);
    count++;
  };
  const baseCopy = scratchDir("ssot-explain-base-");
  try {
    cpSync(BASE, baseCopy, { recursive: true });

    const [initialReport, cliMissing, cliPending] = await Promise.all([
      checkExplain(baseCopy, "zh"),
      runCli(["explain", "check", baseCopy, "--lang", "zh", "--json"]),
      runCli(["explain", "check", baseCopy, "--lang", "zh", "--pending", "--json"]),
    ]);
    check(initialReport.error === null, "initial checkExplain has no compile error");
    check(initialReport.ok === false, "initial checkExplain is not ok when sidecars are missing");
    check(initialReport.summary.missing > 0, "initial checkExplain reports missing required items");
    check(initialReport.summary.fresh === 0, "initial checkExplain reports 0 fresh items");
    check(initialReport.summary.jargon === 0 && initialReport.jargonViolations.length === 0, "initial checkExplain has zero jargon violations");
    check(initialReport.items.some((i) => i.layer === "contract" && i.module === "shop_ledger" && i.key === "op:record"), "enumerates contract shop_ledger op:record with layer=contract");
    check(initialReport.items.some((i) => i.layer === "contract" && i.module === "shop_ledger" && i.key === "op:close"), "enumerates contract shop_ledger op:close");
    check(initialReport.items.some((i) => i.layer === "contract" && i.module === "shop_ledger" && i.key === "inv:state"), "enumerates contract shop_ledger inv:state");
    check(initialReport.items.some((i) => i.layer === "behavior" && i.module === "flow" && i.key === "action:doClose"), "enumerates behavior flow action:doClose with layer=behavior");
    check(initialReport.items.some((i) => i.layer === "behavior" && i.module === "flow" && i.key === "participant:accounting"), "enumerates behavior flow participant:accounting");
    check(initialReport.items.some((i) => i.layer === "behavior" && i.module === "flow" && i.key === "target:witnessBothClosed"), "enumerates behavior flow target:witnessBothClosed");
    check(!initialReport.items.some((i) => i.carrier === "quint" && i.key === "var:lastCall"), "excludes Quint isCallVar lastCall");
    check(cliMissing.code === 1, `expected exit 1 on missing items, got ${cliMissing.code}`);
    const parsedMissing = JSON.parse(cliMissing.stdout) as ExplainReport;
    check(parsedMissing.summary.missing === initialReport.summary.missing, "CLI --json summary matches API");
    check(cliPending.code === 1, `expected exit 1 on --pending with missing items, got ${cliPending.code}`);
    const parsedPending = JSON.parse(cliPending.stdout) as ExplainReport;
    check(parsedPending.items.every((i) => i.required && i.status === "missing"), "--pending filters out optional missing items");
    check(parsedPending.items.length === initialReport.summary.missing, "--pending returns exact count of required missing items");

    const ledgerPatch = buildPatchForModule(initialReport, "contract", "shop_ledger");
    const apiPatch = buildPatchForModule(initialReport, "contract", "shop_api");
    const flowPatch = buildPatchForModule(initialReport, "behavior", "flow");

    const patchFile = join(baseCopy, "tmp-ledger-patch.json");
    writeFileSync(patchFile, JSON.stringify(ledgerPatch, null, 2));
    const [cliWriteFile, cliWriteStdin, cliWriteSubprocessStdin, apiWriteRes, legacyVdmReject, legacyQuintReject, wrongLayerReject, wrapperReject, itemsOnlyWrapperReject, scalarItemReject] = await Promise.all([
      runCli(["explain", "write", baseCopy, "--lang", "zh", "contract", "shop_ledger", "--file", patchFile]),
      runCli(["explain", "write", baseCopy, "--lang", "zh", "behavior", "flow", "--stdin"], JSON.stringify(flowPatch)),
      runSsot(["explain", "write", baseCopy, "--lang", "zh", "behavior", "flow", "--stdin"], {
        stdin: JSON.stringify(flowPatch),
        forceSubprocess: true,
        timeout: 30_000,
      }),
      writeExplain(baseCopy, "zh", "contract", "shop_api", apiPatch),
      runCli(["explain", "write", baseCopy, "--lang", "zh", "vdm", "shop_ledger", "--stdin"], JSON.stringify({ module: { title: "账本" } })),
      runCli(["explain", "write", baseCopy, "--lang", "zh", "quint", "flow", "--stdin"], JSON.stringify({ module: { title: "流程" } })),
      runCli(["explain", "write", baseCopy, "--lang", "zh", "theory", "shop_ledger", "--stdin"], JSON.stringify({ module: { title: "账本" } })),
      runCli(
        ["explain", "write", baseCopy, "--lang", "zh", "contract", "shop_ledger", "--stdin"],
        JSON.stringify({ schema: 1, carrier: "vdm", module: "shop_ledger", items: { module: { title: "账本" } } }),
      ),
      runCli(
        ["explain", "write", baseCopy, "--lang", "zh", "contract", "shop_ledger", "--stdin"],
        JSON.stringify({ items: { module: { title: "账本" } } }),
      ),
      runCli(
        ["explain", "write", baseCopy, "--lang", "zh", "contract", "shop_ledger", "--stdin"],
        JSON.stringify({ "op:record": "记账" }),
      ),
    ]);
    rmSync(patchFile);
    check(cliWriteFile.code === 0, `expected exit 0 on explain write --file, got ${cliWriteFile.code}: ${cliWriteFile.stdout}`);
    check(cliWriteStdin.code === 0, `expected exit 0 on explain write --stdin, got ${cliWriteStdin.code}: ${cliWriteStdin.stdout}`);
    check(
      cliWriteSubprocessStdin.code === 0 && cliWriteSubprocessStdin.stdout.includes("wrote "),
      `expected exit 0 on subprocess explain write --stdin, got ${cliWriteSubprocessStdin.code}: ${cliWriteSubprocessStdin.stdout}`,
    );
    check(apiWriteRes.written === Object.keys(apiPatch).length, "writeExplain returns written count");
    check(existsSync(apiWriteRes.file), "writeExplain creates sidecar file");
    check(legacyVdmReject.code === 2, `legacy carrier 'vdm' must be rejected with exit 2, got ${legacyVdmReject.code}`);
    check(legacyQuintReject.code === 2, `legacy carrier 'quint' must be rejected with exit 2, got ${legacyQuintReject.code}`);
    check(wrongLayerReject.code === 2, `mismatched layer 'theory' for contract module must be rejected with exit 2, got ${wrongLayerReject.code}`);
    check(
      wrapperReject.code === 2 && wrapperReject.stdout.includes("bare item map") && wrapperReject.stdout.includes("wrapper"),
      `wrapped sidecar JSON must explain bare item map shape: ${wrapperReject.stdout}`,
    );
    check(
      itemsOnlyWrapperReject.code === 2 && itemsOnlyWrapperReject.stdout.includes("bare item map") && itemsOnlyWrapperReject.stdout.includes("wrapper"),
      `items-only wrapped JSON must explain bare item map shape: ${itemsOnlyWrapperReject.stdout}`,
    );
    check(
      scalarItemReject.code === 2 && scalarItemReject.stdout.includes('overlay item "op:record" must be a JSON object'),
      `non-object overlay entry must name item key cleanly: ${scalarItemReject.stdout}`,
    );

    const ledgerSidecar = readExplainSidecar(baseCopy, "zh", "vdm", "shop_ledger") as ExplainSidecarFile;
    const expectedRecordVer = initialReport.items.find((i) => i.module === "shop_ledger" && i.key === "op:record")!.currentVersion;
    check(ledgerSidecar.schema === 1, "sidecar schema is 1");
    check(ledgerSidecar.items["op:record"]?.version === expectedRecordVer, "writeExplain stamps exact computed currentVersion");

    const [cliFresh, cliFreshPending] = await Promise.all([
      runCli(["explain", "check", baseCopy, "--lang", "zh"]),
      runCli(["explain", "check", baseCopy, "--lang", "zh", "--pending", "--json"]),
    ]);
    check(cliFresh.code === 0, `expected exit 0 when all required items fresh, got ${cliFresh.code}: ${cliFresh.stdout}`);
    check(cliFresh.stdout.includes("explain check:"), "human output prints summary line");
    check(cliFreshPending.code === 0, `expected exit 0 on --pending when all fresh, got ${cliFreshPending.code}`);
    const parsedFreshPending = JSON.parse(cliFreshPending.stdout) as ExplainReport;
    check(parsedFreshPending.items.length === 0 && parsedFreshPending.summary.fresh > 0, "--pending returns empty items when all fresh");

    const vdmPath = join(baseCopy, "contract", "shop.ledger.vdmsl");
    const qntPath = join(baseCopy, "behavior", "flow.qnt");
    const origVdm = readFileSync(vdmPath, "utf8");
    const origQnt = readFileSync(qntPath, "utf8");
    const qComment = ["", "", ""].join("/");

    const commentedVdm = `-- 顶层新增注释\n\n${origVdm.replace(
      "pre o not in set dom entries and o not in set closed",
      "  -- 行内前注释\n  pre   o   not in set   dom   entries   and   o   not in set   closed  -- 行尾注释",
    )}`;
    const commentedQnt = `${qComment} 新增多行顶部注释\n${qComment} 另一行注释\n\n${origQnt.replace(
      "action doClose(o: str): bool = all {",
      `  ${qComment} 动作前注释\n  action doClose(o: str): bool =   all   {`,
    )}`;
    writeFileSync(vdmPath, commentedVdm);
    writeFileSync(qntPath, commentedQnt);

    const afterComments = await checkExplain(baseCopy, "zh");
    check(afterComments.ok === true, "comment and whitespace edits keep checkExplain ok");
    check(afterComments.summary.stale === 0, `comment and whitespace edits cause ZERO staleness, got ${afterComments.summary.stale}`);
    check(afterComments.summary.missing === 0, "comment and whitespace edits cause ZERO missing");

    const editedVdm = commentedVdm.replace(
      "post closed = closed~ union {o} and r = <Closed>;",
      "post closed = closed~ union {o} and o in set dom entries and r = <Closed>;",
    );
    const editedQnt = commentedQnt.replace(
      "placed' = placed.union(Set(o)),",
      "placed' = placed.union(Set(o)).union(Set(o)),",
    );
    writeFileSync(vdmPath, editedVdm);
    writeFileSync(qntPath, editedQnt);

    const [afterEdits, glossInputs] = await Promise.all([
      checkExplain(baseCopy, "zh"),
      loadGlossaryInputs(baseCopy),
    ]);
    const staleLedgerKeys = afterEdits.items.filter((i) => i.module === "shop_ledger" && i.status === "stale").map((i) => i.key);
    check(staleLedgerKeys.length === 1 && staleLedgerKeys[0] === "op:close", `editing op:close marks ONLY op:close stale, got ${JSON.stringify(staleLedgerKeys)}`);
    check(afterEdits.items.find((i) => i.module === "shop_ledger" && i.key === "op:record")?.status === "fresh", "sibling op:record stays fresh");
    check(afterEdits.items.find((i) => i.module === "shop_ledger" && i.key === "module")?.status === "fresh", "module stays fresh when only op post changes");
    check(afterEdits.items.find((i) => i.module === "shop_ledger" && i.key === "inv:state")?.status === "fresh", "inv:state stays fresh when only op post changes");

    const staleFlowKeys = afterEdits.items.filter((i) => i.module === "flow" && i.status === "stale").map((i) => i.key);
    check(staleFlowKeys.length === 1 && staleFlowKeys[0] === "action:doPlace", `editing action:doPlace marks ONLY action:doPlace stale, got ${JSON.stringify(staleFlowKeys)}`);
    check(afterEdits.items.find((i) => i.module === "flow" && i.key === "action:doRecord")?.status === "fresh", "sibling action:doRecord stays fresh");
    check(afterEdits.items.find((i) => i.module === "flow" && i.key === "action:doClose")?.status === "fresh", "sibling action:doClose stays fresh");

    const ledgerJsonPath = join(baseCopy, "explain", "contract", "shop_ledger.json");
    const ledgerJson = JSON.parse(readFileSync(ledgerJsonPath, "utf8")) as {
      schema: 1;
      carrier: "vdm";
      module: string;
      items: Record<string, ExplainSidecarItem>;
    };
    delete ledgerJson.items["op:record"];
    ledgerJson.items["inv:state"] = { version: ledgerJson.items["inv:state"]!.version, description: "关账订单必须先有入账记录" };
    writeFileSync(ledgerJsonPath, `${JSON.stringify(ledgerJson, null, 2)}\n`);

    const resolved = resolveExplainedGlossaries(
      baseCopy,
      "zh",
      glossInputs.vdmModules,
      glossInputs.rawVdmGlossaries,
      glossInputs.quintModules,
      glossInputs.rawQuintGlossaries,
      glossInputs.initials,
    );
    const ledgerG = resolved.vdmGlossaries.get("shop_ledger")!;
    const apiG = resolved.vdmGlossaries.get("shop_api")!;
    const flowG = resolved.quintGlossaries.get("flow")!;

    check(resolved.itemStatus.get(explainItemStatusKey("vdm", "shop_ledger", "module")) === "fresh", "shop_ledger module status is fresh");
    check(ledgerG.moduleTitle === "shop_ledger 业务规则", "fresh sidecar overrides moduleTitle");
    check(ledgerG.stateInv?.title === "数据一致性规则", `STATE_INV_TITLE default is 数据一致性规则, got ${ledgerG.stateInv?.title}`);
    check(resolved.itemStatus.get(explainItemStatusKey("vdm", "shop_ledger", "op:close")) === "stale", "shop_ledger op:close status is stale");
    check(ledgerG.callables.get("close")?.title === "close 业务标题", "stale sidecar still takes precedence over legacy fallback");
    check(resolved.itemStatus.get(explainItemStatusKey("vdm", "shop_ledger", "op:record")) === "missing", "shop_ledger op:record status is missing");
    check(ledgerG.callables.get("record")?.title === "record", "missing sidecar falls back to legacy raw glossary");
    check(ledgerG.quotes.get("Closed") === "已关账独立译名", "sidecar quotes map applied on owning module");
    check(apiG.quotes.get("Closed") === "已关账独立译名", "sidecar quotes map propagates to importing VDM module");
    check(flowG.participants.get("accounting")?.title === "accounting 参与方标题", "overlayQuintGlossary applies participant:<id> title");
    check(flowG.participants.get("accounting")?.description === "accounting 参与方职责说明", "overlayQuintGlossary applies participant:<id> description");
    check(resolved.itemStatus.get(explainItemStatusKey("quint", "flow", "action:doClose")) === "fresh", "flow action:doClose status is fresh");
    check(flowG.actions.get("doClose")?.section === "独立分组", "Quint action section loaded from sidecar");
    check(resolved.itemStatus.get(explainItemStatusKey("quint", "flow", "action:doPlace")) === "stale", "flow action:doPlace status is stale");
    check(flowG.actions.get("doPlace")?.title === "doPlace 业务步骤", "stale Quint sidecar takes precedence over legacy fallback");
    check(resolved.coverage.fresh > 0 && resolved.coverage.stale >= 2 && resolved.coverage.missing >= 1, "ExplainCoverageSummary counts fresh/stale/missing");

    ledgerJson.items["op:deletedOp"] = { version: "sha256:0000000000000000", title: "已删操作" };
    writeFileSync(ledgerJsonPath, `${JSON.stringify(ledgerJson, null, 2)}\n`);
    const orphanFile = join(baseCopy, "explain", "contract", "deleted_mod.json");
    writeFileSync(
      orphanFile,
      `${JSON.stringify({
        schema: 1,
        carrier: "vdm",
        module: "deleted_mod",
        items: { module: { version: "sha256:1111111111111111", title: "已删模块" } },
      }, null, 2)}\n`,
    );

    const withOrphans = await checkExplain(baseCopy, "zh");
    check(withOrphans.summary.orphaned === 2, `expected 2 orphaned items, got ${withOrphans.summary.orphaned}`);
    check(withOrphans.items.some((i) => i.module === "shop_ledger" && i.key === "op:deletedOp" && i.status === "orphaned"), "flags deleted op as orphaned");
    check(withOrphans.items.some((i) => i.module === "deleted_mod" && i.status === "orphaned"), "flags deleted module file as orphaned");

    const cliPrune = await runCli(["explain", "prune", baseCopy, "--lang", "zh", "--json"]);
    check(cliPrune.code === 0, `expected exit 0 on explain prune, got ${cliPrune.code}`);
    const pruned = JSON.parse(cliPrune.stdout) as { prunedItems: number; removedFiles: number };
    check(pruned.prunedItems === 2 && pruned.removedFiles === 1, `expected prunedItems=2 removedFiles=1, got ${JSON.stringify(pruned)}`);
    check(!existsSync(orphanFile), "pruneExplain removes orphaned module file");
    const pruneAgain = await pruneExplain(baseCopy, "zh");
    check(pruneAgain.prunedItems === 0 && pruneAgain.removedFiles === 0, "pruneExplain is idempotent");

    const [badUsage, badModule, badKeyWrite] = await Promise.all([
      runCli(["explain", "badcmd", baseCopy]),
      runCli(["explain", "check", baseCopy, "--lang", "zh", "--module", "no_such_module"]),
      runCli(["explain", "write", baseCopy, "--lang", "zh", "contract", "shop_ledger", "--stdin"], JSON.stringify({ "op:doesNotExist": { title: "不存在的操作" } })),
    ]);
    check(badUsage.code === 2, `expected exit 2 on invalid subcommand, got ${badUsage.code}`);
    check(badModule.code === 2, `expected exit 2 on unknown module, got ${badModule.code}`);
    check(badKeyWrite.code === 2, `expected exit 2 on unknown item key, got ${badKeyWrite.code}`);

    return count;
  } finally {
    rmSync(baseCopy, { recursive: true, force: true });
  }
}

async function verifyTheoryAndValueOverlay(): Promise<number> {
  let count = 0;
  const check = (cond: unknown, message: string): void => {
    assert.ok(cond, message);
    count++;
  };
  const copy = scratchDir("ssot-explain-theory-value-");
  try {
    cpSync(BASE, copy, { recursive: true });
    mkdirSync(join(copy, "theory"), { recursive: true });
    const ratesFile = join(copy, "theory", "rates.vdmsl");
    writeFileSync(
      ratesFile,
      [
        "module rates",
        "exports",
        "  values",
        "    MAX_DISCOUNT : nat;",
        "  functions",
        "    cap : nat -> nat",
        "definitions",
        "values",
        "  MAX_DISCOUNT : nat = 50;",
        "functions",
        "  cap : nat -> nat",
        "  cap(x) == if x > MAX_DISCOUNT then MAX_DISCOUNT else x;",
        "end rates",
        "",
      ].join("\n"),
    );

    const report = await checkExplain(copy, "zh", { module: "rates" });
    check(report.error === null, "theory module compiles for checkExplain");
    check(report.items.every((i) => i.layer === "theory"), "all items of theory module report layer=theory");
    check(report.items.some((i) => i.key === "value:MAX_DISCOUNT"), "VDM constant uses value:<name> key");
    check(!report.items.some((i) => i.key.startsWith("val:")), "legacy val:<name> key does not appear");

    const wrongLayer = await runCli(
      ["explain", "write", copy, "--lang", "zh", "contract", "rates", "--stdin"],
      JSON.stringify({ module: { title: "折扣上限规则" } }),
    );
    check(wrongLayer.code === 2, `rejects contract layer for theory module, got ${wrongLayer.code}`);

    const wrote = await writeExplain(copy, "zh", "theory", "rates", {
      module: { title: "折扣上限规则", summary: "限制单笔订单折扣上限" },
      "fn:cap": { title: "按上限截断", description: "超过最大折扣时取上限值" },
      "value:MAX_DISCOUNT": { title: "最大折扣上限", description: "单笔订单允许的最高折扣额度" },
    });
    check(wrote.written === 3 && wrote.file.endsWith(join("explain", "theory", "rates.json")), "writes theory overlay under explain/theory/");

    const vdm = await compileVdm([ratesFile], () => global);
    assert.equal(vdm.kind, "ok");
    const rawMap = new Map<string, VdmGlossary>([[vdm.project.modules[0]!.name, extractVdmGlossary(vdm.project.modules[0]!, null)]]);
    const resolved = resolveExplainedGlossaries(copy, "zh", vdm.project.modules, rawMap, [], new Map(), new Map(), new Set(["rates"]));
    const ratesG = resolved.vdmGlossaries.get("rates")!;
    check(ratesG.values.get("MAX_DISCOUNT")?.title === "最大折扣上限", "overlayVdmGlossary populates values map title");
    check(ratesG.values.get("MAX_DISCOUNT")?.description === "单笔订单允许的最高折扣额度", "overlayVdmGlossary populates values map description");
    return count;
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

async function verifyJargonFirewall(): Promise<number> {
  let count = 0;
  const check = (cond: unknown, message: string): void => {
    assert.ok(cond, message);
    count++;
  };

  const sampleItems = {
    module: {
      title: "VDM-SL 与 Quint 验证规则",
      summary: "包含 QuickCheck、LikeC4、ITF、AST、IR、Span(Graph) 与 String Diagram",
      description: "检查 PO、Proof Obligation、invariant、precondition、postcondition、ext rd、ext wr、post RESULT、stuttering、precisification、supervaluation、underspecification、refinement、vacuity、frame condition、uninterpreted function、function graph、dead action、causal slice、predicate、conjunct、pre_record 与 `safety`",
      concern: ["契约盒子与反馈线的接线故事板去噪后仍保留状态铁律、铁律底线、安全底线、安全违例、理论代数、归约、纯值、组合空间超限与担心"],
    },
    "type:Status": {
      title: "不透明标识 token 与 `quote` 及 quote",
      description: "包含 union variant、tagged union、inmap、munion、bool、布尔值、nil、witness、<-:、:->、++、↦、∅",
      quotes: { PO: "采购单", Closed: "VDMJ 已关闭" },
    },
    "action:doClose": {
      title: "调用 op:close 与 #contract",
      description: "引用 fn:calc、value:LIMIT、participant:buyer 与 #business",
      section: "处理 #untrusted 与 #external",
    },
    gherkin: {
      gherkin: {
        feature: "证明义务与不变量特征",
        narrative: "说明前置条件与后置条件",
        background: [{ keyword: "Given", text: "初始状态满足谓词与合取项" }],
        rules: [
          {
            title: "规则含 `pre` 与 `post`",
            description: "描述含 `inv`",
            sourceKeys: ["op:record"],
            scenarios: [
              {
                title: "场景含因果切片",
                kind: "behavior",
                tags: ["#contract"],
                sourceKeys: ["op:record"],
                traceTarget: "witnessBothClosed",
                steps: [{ keyword: "Then", text: "满足 post_close 检查" }],
              },
            ],
          },
        ],
      },
    },
  };

  const violations = scanExplainJargon("shop_ledger", sampleItems);
  const categories = new Set(violations.map((v) => v.category));
  check(categories.has("tool-engine"), "detects tool-engine category");
  check(categories.has("formal-verification"), "detects formal-verification category");
  check(categories.has("type-operator"), "detects type-operator category");
  check(
    violations.filter((v) => v.key === "type:Status" && v.field === "title" && v.category === "type-operator").length >= 3,
    "detects token, backticked quote, and CJK-adjacent bare quote",
  );
  check(categories.has("banned-metaphor"), "detects banned-metaphor category");
  check(categories.has("internal-key"), "detects internal-key category");
  check(violations.some((v) => v.field === "quotes.Closed" && v.match === "VDMJ"), "scans quotes values");
  check(!violations.some((v) => v.field === "quotes.PO"), "exempts quotes keys such as PO");
  check(violations.some((v) => v.field === "concern[0]"), "scans concern[] entries");
  check(violations.some((v) => v.field === "section"), "scans section field");
  check(violations.some((v) => v.field === "gherkin.feature"), "scans gherkin.feature");
  check(violations.some((v) => v.field === "gherkin.narrative"), "scans gherkin.narrative");
  check(violations.some((v) => v.field === "gherkin.background[0].text"), "scans gherkin.background[].text");
  check(violations.some((v) => v.field === "gherkin.rules[0].title"), "scans gherkin.rules[].title");
  check(violations.some((v) => v.field === "gherkin.rules[0].description"), "scans gherkin.rules[].description");
  check(violations.some((v) => v.field === "gherkin.rules[0].scenarios[0].title"), "scans gherkin.rules[].scenarios[].title");
  check(violations.some((v) => v.field === "gherkin.rules[0].scenarios[0].steps[0].text"), "scans gherkin.rules[].scenarios[].steps[].text");

  const cleanEnglish = scanExplainJargon("shop_ledger", {
    module: {
      title: "Order ledger rules for REQ-12",
      summary: "We post an order after a pre-approved safety check and issue a price quote.",
      description: "Satisfies REQ-108 without exposing internals.",
      quotes: { PO: "Purchase order", Closed: "Closed order" },
    },
    gherkin: {
      gherkin: {
        feature: "Order checkout for REQ-12",
        narrative: "Customers post orders with a valid price quote.",
        rules: [
          {
            title: "Standard checkout",
            sourceKeys: ["op:record"],
            scenarios: [
              {
                title: "Post an order safely",
                kind: "behavior",
                tags: ["#contract", "#business"],
                sourceKeys: ["op:record"],
                traceTarget: "witnessBothClosed",
                steps: [{ keyword: "When", text: "The customer posts a pre-checked order quote" }],
              },
            ],
          },
        ],
      },
    },
  });
  check(cleanEnglish.length === 0, `normal English business prose and REQ-* must have zero violations, got ${JSON.stringify(cleanEnglish)}`);

  const baseCopy = scratchDir("ssot-explain-jargon-");
  try {
    cpSync(BASE, baseCopy, { recursive: true });
    const blocked = await runCli(
      ["explain", "write", baseCopy, "--lang", "zh", "contract", "shop_ledger", "--stdin", "--json"],
      JSON.stringify({
        module: { title: "VDM-SL 契约盒子", summary: "校验 invariant 与 post RESULT" },
      }),
    );
    check(blocked.code === 2, `explain write rejects jargon with exit 2, got ${blocked.code}`);
    const parsedBlocked = JSON.parse(blocked.stdout) as { ok: boolean; kind: string; violations: readonly JargonViolation[] };
    check(parsedBlocked.ok === false && parsedBlocked.kind === "jargon-violation", "explain write --json returns structured jargon-violation");
    check(parsedBlocked.violations.length >= 4, `expected >= 4 violations, got ${parsedBlocked.violations.length}`);
    check(!existsSync(join(baseCopy, "explain", "contract", "shop_ledger.json")), "rejected explain write does not write file to disk");

    const initReport = await checkExplain(baseCopy, "zh");
    const ledgerPatch = buildPatchForModule(initReport, "contract", "shop_ledger");
    await writeExplain(baseCopy, "zh", "contract", "shop_ledger", ledgerPatch);
    const ledgerFile = join(baseCopy, "explain", "contract", "shop_ledger.json");
    const rawSidecar = JSON.parse(readFileSync(ledgerFile, "utf8")) as {
      schema: 1;
      carrier: "vdm";
      module: string;
      items: Record<string, ExplainSidecarItem>;
    };
    rawSidecar.items["op:record"] = {
      ...rawSidecar.items["op:record"]!,
      description: "依赖 QuickCheck 验证 post_record 谓词",
    };
    writeFileSync(ledgerFile, `${JSON.stringify(rawSidecar, null, 2)}\n`);

    const [cliCheck, cliCheckPending] = await Promise.all([
      runCli(["explain", "check", baseCopy, "--lang", "zh", "--module", "shop_ledger", "--json"]),
      runCli(["explain", "check", baseCopy, "--lang", "zh", "--module", "shop_ledger", "--pending", "--json"]),
    ]);
    check(cliCheck.code === 1, `explain check exits 1 when jargon > 0, got ${cliCheck.code}`);
    const parsedCheck = JSON.parse(cliCheck.stdout) as ExplainReport;
    check(parsedCheck.ok === false && parsedCheck.summary.jargon >= 3, `expected ok=false and jargon>=3, got ${JSON.stringify(parsedCheck.summary)}`);
    check(parsedCheck.jargonViolations.length === parsedCheck.summary.jargon, "jargonViolations length matches summary.jargon");
    const parsedPending = JSON.parse(cliCheckPending.stdout) as ExplainReport;
    check(parsedPending.items.some((i) => i.key === "op:record"), "--pending surfaces fresh item that has jargon violation");
    check(parsedPending.items.length === 1, `--pending excludes clean fresh items, got ${parsedPending.items.length}`);
    return count;
  } finally {
    rmSync(baseCopy, { recursive: true, force: true });
  }
}

async function verifyExampleHelperPropagation(): Promise<number> {
  let count = 0;
  const check = (cond: unknown, message: string): void => {
    assert.ok(cond, message);
    count++;
  };
  const exampleCopy = scratchDir("ssot-explain-example-");
  try {
    cpSync(EXAMPLE, exampleCopy, { recursive: true });
    const exampleInit = await checkExplain(exampleCopy, "zh", { module: "cancellation" });
    check(exampleInit.error === null, "example design compiles for checkExplain");
    const crashParticipant = exampleInit.items.find((i) => i.key.startsWith("participant:") && i.formalSnippet?.includes("epoch_"));
    check(crashParticipant !== undefined, "participant formalSnippet uses val epoch_<id> instead of val run_<id>");
    check(!exampleInit.items.some((i) => i.formalSnippet?.includes("val run_")), "no participant formalSnippet uses legacy val run_<id>");
    const cancelPatch = buildPatchForModule(exampleInit, "behavior", "cancellation");
    await writeExplain(exampleCopy, "zh", "behavior", "cancellation", cancelPatch);
    const cancelBefore = await checkExplain(exampleCopy, "zh", { module: "cancellation" });
    check(cancelBefore.ok === true, "cancellation is fresh after writeExplain");

    const cancelPath = join(exampleCopy, "behavior", "cancellation.qnt");
    const origCancel = readFileSync(cancelPath, "utf8");
    writeFileSync(
      cancelPath,
      origCancel.replace(
        "def active(it: Ledger::ItemId): bool = not(isCancelling(orderOf(it)))",
        "def active(it: Ledger::ItemId): bool = not(isCancelling(orderOf(it))) and true",
      ),
    );
    const cancelAfter = await checkExplain(exampleCopy, "zh", { module: "cancellation" });
    const staleCancel = new Set(cancelAfter.items.filter((i) => i.status === "stale").map((i) => i.key));
    check(staleCancel.has("action:sendReserve"), "editing local helper def active marks caller action:sendReserve stale");
    check(staleCancel.has("action:fulfillCommit"), "editing local helper def active marks caller action:fulfillCommit stale");
    check(staleCancel.has("action:fulfillSettle"), "editing local helper def active marks caller action:fulfillSettle stale");
    check(!staleCancel.has("action:placeOrder"), "non-caller action:placeOrder stays fresh when active changes");
    check(!staleCancel.has("action:crash"), "non-caller action:crash stays fresh when active changes");
    return count;
  } finally {
    rmSync(exampleCopy, { recursive: true, force: true });
  }
}

async function verifyBrokenCompileExitCode(): Promise<number> {
  const brokenCopy = scratchDir("ssot-explain-broken-");
  try {
    cpSync(BASE, brokenCopy, { recursive: true });
    writeFileSync(join(brokenCopy, "contract", "shop.ledger.vdmsl"), "module broken ???\n");
    const cliBroken = await runCli(["explain", "check", brokenCopy]);
    assert.equal(cliBroken.code, 2, `expected exit 2 on compile error, got ${cliBroken.code}`);
    return 1;
  } finally {
    rmSync(brokenCopy, { recursive: true, force: true });
  }
}

async function verifyBaseIgnoresExplainDir(): Promise<number> {
  const gitCopy = scratchDir("ssot-explain-git-");
  try {
    cpSync(BASE, gitCopy, { recursive: true });
    for (const gitArgs of [
      ["init", "-q"],
      ["add", "-f", "."],
      ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "baseline"],
    ]) {
      const g = fixtureGitNow(gitCopy, gitArgs);
      assert.equal(g.code, 0, `git ${gitArgs.join(" ")} failed`);
    }
    await writeExplain(gitCopy, "zh", "contract", "shop_ledger", { module: { title: "账本", summary: "账本业务摘要" } });
    mkdirSync(join(gitCopy, "diff"), { recursive: true });
    writeFileSync(join(gitCopy, "diff", "diff.json"), "{}\n");
    const baseCheck = await runCli(["check", gitCopy, "--view", "index", "--guard-base", "HEAD"]);
    assert.equal(baseCheck.code, 0, `expected ssot check --guard-base HEAD exit 0 with explain/ and diff/, got ${baseCheck.code}: ${baseCheck.stdout}`);
    assert.ok(
      baseCheck.stdout.includes("guard: no out-of-view changes since HEAD for view index"),
      `base.ts should ignore explain/ and diff/, got: ${baseCheck.stdout}`,
    );
    assert.ok(!baseCheck.stdout.includes(basename(join("explain", "contract", "shop_ledger.json"))), "base.ts output must not mention explain file");
    assert.ok(!baseCheck.stdout.includes("diff.json"), "base.ts output must not mention diff file");
    return 4;
  } finally {
    rmSync(gitCopy, { recursive: true, force: true });
  }
}

async function verifyMissingParticipantsDegradesCleanly(): Promise<number> {
  const copy = scratchDir("ssot-explain-nopart-");
  try {
    cpSync(BASE, copy, { recursive: true });
    const flowPath = join(copy, "behavior", "flow.qnt");
    const stripped = readFileSync(flowPath, "utf8")
      .split("\n")
      .filter((line) => !line.includes("participant_"))
      .join("\n");
    writeFileSync(flowPath, stripped);
    const cli = await runCli(["explain", "check", copy, "--json"]);
    assert.equal(cli.code, 1, `expected exit 1 with missing participants, got ${cli.code}: ${cli.stdout}`);
    const parsed = JSON.parse(cli.stdout) as ExplainReport;
    assert.equal(parsed.error, null, "missing participants must not abort explain check");
    assert.ok(parsed.summary.missing > 0, "should still enumerate missing explain items");
    assert.ok(
      parsed.items.some((it) => it.layer === "behavior" && it.module === "flow" && it.key === "action:doPlace"),
      "should still enumerate Quint actions when participants are missing",
    );
    for (const it of parsed.items) {
      if (it.location !== null) {
        assert.ok(!it.location.startsWith("/"), `location must be design-relative, got ${it.location}`);
      }
    }
    return 5;
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}

export async function verifyExplainLayer(): Promise<number> {
  const counts = await Promise.all([
    verifyBaseLifecycle(),
    verifyTheoryAndValueOverlay(),
    verifyJargonFirewall(),
    verifyExampleHelperPropagation(),
    verifyBrokenCompileExitCode(),
    verifyBaseIgnoresExplainDir(),
    verifyMissingParticipantsDegradesCleanly(),
  ]);
  return counts.reduce((sum, n) => sum + n, 0);
}
