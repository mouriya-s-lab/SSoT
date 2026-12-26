import assert from "node:assert/strict";
import { cpSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { probeConjuncts } from "../../scripts/src/behavior";
import { compileBehavior, withTraceSpool } from "../../scripts/src/compile/quint";
import { compileVdm } from "../../scripts/src/compile/vdm";
import { format, global } from "../../scripts/src/diag";
import { generateContract } from "../../scripts/src/gen/contract";
import type { ItfState, ItfValue } from "../../scripts/src/itf";
import { admitted } from "../admission";
import { scratchDir } from "../git-scratch";

export async function verifyProbeModuleName(): Promise<number> {
  const base = join(import.meta.dirname, "..", "base");
  const stage = scratchDir("ssot-probe-");
  try {
    const files = ["shop.api.vdmsl", "shop.ledger.vdmsl"].map((name) => join(base, "contract", name));
    const vdm = await compileVdm(files, () => global);
    if (vdm.kind !== "ok") throw new Error(vdm.diagnostics.map(format).join("\n"));
    const modules = vdm.project.modules.map((m) => m.name);
    const generated = generateContract(vdm.project, new Set(modules), () => global, (await admitted(files)).initials);
    assert.deepEqual(generated.diagnostics, []);
    mkdirSync(join(stage, ".gen"));
    writeFileSync(join(stage, ".gen", "contract.qnt"), generated.text);

    const behavior = join(stage, "behavior");
    const work = join(stage, "work");
    cpSync(join(base, "behavior"), behavior, { recursive: true });
    mkdirSync(work);
    const quint = await compileBehavior(join(behavior, "flow.qnt"), "flow", new Set(["contract", ...modules]),
      work, (path) => path, { origins: generated.origins, subjectOf: () => global });
    if (quint.kind !== "ok") throw new Error(quint.diagnostics.map(format).join("\n"));

    const { module } = quint;
    const state: ItfState = {
      vars: new Map<string, ItfValue>([["lastCall", { t: "variant", tag: "NoSuchCtor", value: { t: "tup", items: [] } }]]),
      action: null,
    };
    await assert.rejects(withTraceSpool((spool) => probeConjuncts(spool, behavior, module, state, ["true"])), (err: unknown) =>
      err instanceof Error && err.message.includes(module.name) && err.message.includes("NoSuchCtor") && !err.message.includes("[object Object]"));
    return 2;
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}
