import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { compileLikeC4 } from "../../scripts/src/compile/likec4";
import { compileBehavior } from "../../scripts/src/compile/quint";
import { compileVdm } from "../../scripts/src/compile/vdm";
import { element, global } from "../../scripts/src/diag";
import {
  type ExplainReport,
  type ExplainSidecarFile,
  type ExplainSidecarItem,
  checkExplain,
  explainItemStatusKey,
  pruneExplain,
  readExplainSidecar,
  resolveExplainedGlossaries,
  writeExplain,
} from "../../scripts/src/explain";
import { generateContract } from "../../scripts/src/gen/contract";
import { elementOfModule } from "../../scripts/src/model";
import { projectParticipants } from "../../scripts/src/participants";
import { projectComposition } from "../../scripts/src/render/composition";
import {
  type QuintGlossary,
  type VdmGlossary,
  extractQuintGlossary,
  extractVdmGlossary,
} from "../../scripts/src/render/glossary";
import { projectProperties } from "../../scripts/src/render/wiring";
import { isRunnable, moduleSubject } from "../../scripts/src/rules/cross";

const BASE = join(import.meta.dir, "..", "base");
const EXAMPLE = join(import.meta.dir, "..", "..", "references", "example", "design");
const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");

async function runCli(
  args: readonly string[],
  stdinText?: string,
): Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }> {
  const proc = Bun.spawn(["bun", SSOT, ...args], {
    stdin: stdinText === undefined ? "ignore" : new TextEncoder().encode(stdinText),
    stdout: "pipe",
    stderr: "pipe",
  });
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  return { code, stdout, stderr };
}

function buildPatchForModule(
  report: ExplainReport,
  carrier: "vdm" | "quint",
  moduleName: string,
): Record<string, Omit<ExplainSidecarItem, "version">> {
  const patch: Record<string, Omit<ExplainSidecarItem, "version">> = {};
  for (const item of report.items) {
    if (item.carrier !== carrier || item.module !== moduleName || !item.required) continue;
    if (item.key === "module") {
      if (carrier === "vdm") {
        patch[item.key] = { title: `${moduleName} 契约标题`, summary: `${moduleName} 独立讲解摘要` };
      } else {
        patch[item.key] = { title: `${moduleName} 接线标题`, concern: [`${moduleName} 核心担心`] };
      }
    } else if (item.key.startsWith("type:")) {
      const name = item.key.slice("type:".length);
      patch[item.key] = {
        title: `${name} 类型`,
        description: `${name} 独立说明`,
        ...(name === "Closed" ? { quotes: { Closed: "已关账独立译名" } } : {}),
        ...(name === "Rejected" ? { quotes: { Rejected: "已拒绝独立译名" } } : {}),
      };
    } else if (item.key.startsWith("action:")) {
      const name = item.key.slice("action:".length);
      patch[item.key] = { title: `${name} 步骤`, description: `${name} 独立业务说明`, section: "独立分组" };
    } else {
      patch[item.key] = { title: `${item.key} 标题`, description: `${item.key} 独立说明` };
    }
  }
  return patch;
}

async function loadGlossaryInputs(designDir: string) {
  const vdmFiles = [
    join(designDir, "contract", "shop.api.vdmsl"),
    join(designDir, "contract", "shop.ledger.vdmsl"),
  ];
  const [c4, vdm] = await Promise.all([
    compileLikeC4(join(designDir, "structure")),
    compileVdm(vdmFiles, () => global, new Set()),
  ]);
  assert.equal(c4.kind, "ok");
  assert.equal(vdm.kind, "ok");
  const owner = elementOfModule(c4.structure);
  const subjectOf = (m: string) => (owner.has(m) ? element(owner.get(m)!) : global);
  const contract = generateContract(vdm.project, new Set(owner.keys()), subjectOf);
  const stage = mkdtempSync("/tmp/ssot-explain-test-stage-");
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
    const ir: unknown = await Bun.file(compiled.module.typecheckOut).json();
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
    return { vdmModules, rawVdmGlossaries, quintModules, rawQuintGlossaries };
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
  const baseCopy = mkdtempSync("/tmp/ssot-explain-base-");
  try {
    cpSync(BASE, baseCopy, { recursive: true });

    const [initialReport, cliMissing] = await Promise.all([
      checkExplain(baseCopy),
      runCli(["explain", "check", baseCopy, "--json"]),
    ]);
    check(initialReport.error === null, "initial checkExplain has no compile error");
    check(initialReport.ok === false, "initial checkExplain is not ok when sidecars are missing");
    check(initialReport.summary.missing > 0, "initial checkExplain reports missing required items");
    check(initialReport.summary.fresh === 0, "initial checkExplain reports 0 fresh items");
    check(initialReport.items.some((i) => i.carrier === "vdm" && i.module === "shop_ledger" && i.key === "op:record"), "enumerates VDM op:record");
    check(initialReport.items.some((i) => i.carrier === "vdm" && i.module === "shop_ledger" && i.key === "op:close"), "enumerates VDM op:close");
    check(initialReport.items.some((i) => i.carrier === "vdm" && i.module === "shop_ledger" && i.key === "inv:state"), "enumerates VDM inv:state");
    check(initialReport.items.some((i) => i.carrier === "quint" && i.module === "flow" && i.key === "action:doClose"), "enumerates Quint action:doClose");
    check(initialReport.items.some((i) => i.carrier === "quint" && i.module === "flow" && i.key === "participant:accounting"), "enumerates Quint participant:accounting");
    check(initialReport.items.some((i) => i.carrier === "quint" && i.module === "flow" && i.key === "target:witnessBothClosed"), "enumerates Quint target:witnessBothClosed");
    check(!initialReport.items.some((i) => i.carrier === "quint" && i.key === "var:lastCall"), "excludes Quint isCallVar lastCall");
    check(cliMissing.code === 1, `expected exit 1 on missing items, got ${cliMissing.code}`);
    const parsedMissing = JSON.parse(cliMissing.stdout) as ExplainReport;
    check(parsedMissing.summary.missing === initialReport.summary.missing, "CLI --json summary matches API");

    const ledgerPatch = buildPatchForModule(initialReport, "vdm", "shop_ledger");
    const apiPatch = buildPatchForModule(initialReport, "vdm", "shop_api");
    const flowPatch = buildPatchForModule(initialReport, "quint", "flow");

    const patchFile = join(baseCopy, "tmp-ledger-patch.json");
    writeFileSync(patchFile, JSON.stringify(ledgerPatch, null, 2));
    const [cliWriteFile, cliWriteStdin, apiWriteRes] = await Promise.all([
      runCli(["explain", "write", baseCopy, "vdm", "shop_ledger", "--file", patchFile]),
      runCli(["explain", "write", baseCopy, "quint", "flow", "--stdin"], JSON.stringify(flowPatch)),
      writeExplain(baseCopy, "vdm", "shop_api", apiPatch),
    ]);
    rmSync(patchFile);
    check(cliWriteFile.code === 0, `expected exit 0 on explain write --file, got ${cliWriteFile.code}: ${cliWriteFile.stdout}`);
    check(cliWriteStdin.code === 0, `expected exit 0 on explain write --stdin, got ${cliWriteStdin.code}: ${cliWriteStdin.stdout}`);
    check(apiWriteRes.written === Object.keys(apiPatch).length, "writeExplain returns written count");
    check(existsSync(apiWriteRes.file), "writeExplain creates sidecar file");

    const ledgerSidecar = readExplainSidecar(baseCopy, "vdm", "shop_ledger") as ExplainSidecarFile;
    const expectedRecordVer = initialReport.items.find((i) => i.module === "shop_ledger" && i.key === "op:record")!.currentVersion;
    check(ledgerSidecar.schema === 1, "sidecar schema is 1");
    check(ledgerSidecar.items["op:record"]?.version === expectedRecordVer, "writeExplain stamps exact computed currentVersion");

    const cliFresh = await runCli(["explain", "check", baseCopy]);
    check(cliFresh.code === 0, `expected exit 0 when all required items fresh, got ${cliFresh.code}: ${cliFresh.stdout}`);
    check(cliFresh.stdout.includes("讲解检查："), "human output prints summary line");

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

    const afterComments = await checkExplain(baseCopy);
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
      checkExplain(baseCopy),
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
    writeFileSync(ledgerJsonPath, `${JSON.stringify(ledgerJson, null, 2)}\n`);

    const resolved = resolveExplainedGlossaries(
      baseCopy,
      glossInputs.vdmModules,
      glossInputs.rawVdmGlossaries,
      glossInputs.quintModules,
      glossInputs.rawQuintGlossaries,
    );
    const ledgerG = resolved.vdmGlossaries.get("shop_ledger")!;
    const apiG = resolved.vdmGlossaries.get("shop_api")!;
    const flowG = resolved.quintGlossaries.get("flow")!;

    check(resolved.itemStatus.get(explainItemStatusKey("vdm", "shop_ledger", "module")) === "fresh", "shop_ledger module status is fresh");
    check(ledgerG.moduleTitle === "shop_ledger 契约标题", "fresh sidecar overrides moduleTitle");
    check(resolved.itemStatus.get(explainItemStatusKey("vdm", "shop_ledger", "op:close")) === "stale", "shop_ledger op:close status is stale");
    check(ledgerG.callables.get("close")?.title === "op:close 标题", "stale sidecar still takes precedence over legacy fallback");
    check(resolved.itemStatus.get(explainItemStatusKey("vdm", "shop_ledger", "op:record")) === "missing", "shop_ledger op:record status is missing");
    check(ledgerG.callables.get("record")?.title === "record", "missing sidecar falls back to legacy raw glossary");
    check(ledgerG.quotes.get("Closed") === "已关账独立译名", "sidecar quotes map applied on owning module");
    check(apiG.quotes.get("Closed") === "已关账独立译名", "sidecar quotes map propagates to importing VDM module");
    check(resolved.itemStatus.get(explainItemStatusKey("quint", "flow", "action:doClose")) === "fresh", "flow action:doClose status is fresh");
    check(flowG.actions.get("doClose")?.section === "独立分组", "Quint action section loaded from sidecar");
    check(resolved.itemStatus.get(explainItemStatusKey("quint", "flow", "action:doPlace")) === "stale", "flow action:doPlace status is stale");
    check(flowG.actions.get("doPlace")?.title === "doPlace 步骤", "stale Quint sidecar takes precedence over legacy fallback");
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

    const withOrphans = await checkExplain(baseCopy);
    check(withOrphans.summary.orphaned === 2, `expected 2 orphaned items, got ${withOrphans.summary.orphaned}`);
    check(withOrphans.items.some((i) => i.module === "shop_ledger" && i.key === "op:deletedOp" && i.status === "orphaned"), "flags deleted op as orphaned");
    check(withOrphans.items.some((i) => i.module === "deleted_mod" && i.status === "orphaned"), "flags deleted module file as orphaned");

    const cliPrune = await runCli(["explain", "prune", baseCopy, "--json"]);
    check(cliPrune.code === 0, `expected exit 0 on explain prune, got ${cliPrune.code}`);
    const pruned = JSON.parse(cliPrune.stdout) as { prunedItems: number; removedFiles: number };
    check(pruned.prunedItems === 2 && pruned.removedFiles === 1, `expected prunedItems=2 removedFiles=1, got ${JSON.stringify(pruned)}`);
    check(!existsSync(orphanFile), "pruneExplain removes orphaned module file");
    const pruneAgain = await pruneExplain(baseCopy);
    check(pruneAgain.prunedItems === 0 && pruneAgain.removedFiles === 0, "pruneExplain is idempotent");

    const [badUsage, badModule, badKeyWrite] = await Promise.all([
      runCli(["explain", "badcmd", baseCopy]),
      runCli(["explain", "check", baseCopy, "--module", "no_such_module"]),
      runCli(["explain", "write", baseCopy, "vdm", "shop_ledger", "--stdin"], JSON.stringify({ "op:doesNotExist": { title: "nope" } })),
    ]);
    check(badUsage.code === 2, `expected exit 2 on invalid subcommand, got ${badUsage.code}`);
    check(badModule.code === 2, `expected exit 2 on unknown module, got ${badModule.code}`);
    check(badKeyWrite.code === 2, `expected exit 2 on unknown item key, got ${badKeyWrite.code}`);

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
  const exampleCopy = mkdtempSync("/tmp/ssot-explain-example-");
  try {
    cpSync(EXAMPLE, exampleCopy, { recursive: true });
    const exampleInit = await checkExplain(exampleCopy, { module: "cancellation" });
    check(exampleInit.error === null, "example design compiles for checkExplain");
    const cancelPatch = buildPatchForModule(exampleInit, "quint", "cancellation");
    await writeExplain(exampleCopy, "quint", "cancellation", cancelPatch);
    const cancelBefore = await checkExplain(exampleCopy, { module: "cancellation" });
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
    const cancelAfter = await checkExplain(exampleCopy, { module: "cancellation" });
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
  const brokenCopy = mkdtempSync("/tmp/ssot-explain-broken-");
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
  const gitCopy = mkdtempSync("/tmp/ssot-explain-git-");
  try {
    cpSync(BASE, gitCopy, { recursive: true });
    for (const gitArgs of [
      ["init", "-q"],
      ["add", "-f", "."],
      ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "baseline"],
    ]) {
      const g = Bun.spawnSync(["git", "-C", gitCopy, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgSign=false", ...gitArgs]);
      assert.equal(g.exitCode, 0, `git ${gitArgs.join(" ")} failed`);
    }
    await writeExplain(gitCopy, "vdm", "shop_ledger", { module: { title: "账本", summary: "账本摘要" } });
    const baseCheck = await runCli(["check", gitCopy, "--scope", "index", "--base", "HEAD"]);
    assert.equal(baseCheck.code, 0, `expected ssot check --base HEAD exit 0 with explain/, got ${baseCheck.code}: ${baseCheck.stdout}`);
    assert.ok(
      baseCheck.stdout.includes("base HEAD 之后没有落在作用域 index 之外的改动"),
      `base.ts should ignore explain/, got: ${baseCheck.stdout}`,
    );
    assert.ok(!baseCheck.stdout.includes(basename(join("explain", "contract", "shop_ledger.json"))), "base.ts output must not mention explain file");
    return 3;
  } finally {
    rmSync(gitCopy, { recursive: true, force: true });
  }
}

async function verifyMissingParticipantsDegradesCleanly(): Promise<number> {
  const copy = mkdtempSync("/tmp/ssot-explain-nopart-");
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
      parsed.items.some((it) => it.carrier === "quint" && it.module === "flow" && it.key === "action:doPlace"),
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
    verifyExampleHelperPropagation(),
    verifyBrokenCompileExitCode(),
    verifyBaseIgnoresExplainDir(),
    verifyMissingParticipantsDegradesCleanly(),
  ]);
  return counts.reduce((sum, n) => sum + n, 0);
}
