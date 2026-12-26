import assert from "node:assert/strict";
import { existsSync, mkdirSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA } from "../../scripts/src/install";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";

const BASE = join(import.meta.dirname, "..", "base");

interface EvalProbe {
  readonly code: number;
  readonly payload: Readonly<Record<string, unknown>>;
}

function probeOf(r: { readonly code: number; readonly stdout: string; readonly stderr: string }): EvalProbe {
  assert.equal(r.stderr.trim(), "", `unexpected stderr: ${r.stderr}`);
  return { code: r.code, payload: JSON.parse(r.stdout) as Readonly<Record<string, unknown>> };
}

async function runEvalIn(design: string, args: readonly string[], dataHome?: string): Promise<EvalProbe> {
  return probeOf(await runSsot(["eval", design, ...args], dataHome === undefined ? undefined : {
    env: { XDG_DATA_HOME: dataHome, SSOT_VDM_SOCKET: "", SSOT_NO_CACHE: "1" },
    timeout: 120_000,
  }));
}

function runEval(args: readonly string[]): Promise<EvalProbe> {
  return runEvalIn(BASE, args);
}

function dataHomeWithoutVdm(): string {
  const home = scratchDir("ssot-eval-xdg-");
  mkdirSync(join(home, "ssot"));
  for (const entry of readdirSync(DATA)) {
    if (entry === "vdm") continue;
    symlinkSync(join(DATA, entry), join(home, "ssot", entry));
  }
  return home;
}

const messageOf = (probe: EvalProbe): string => String(probe.payload.message);

export async function verifyEvalCommand(): Promise<number> {
  const [predicateFalse, invariantRejected, badArity, badArgType, syntaxError, unknownModule] = await Promise.all([
    runEval(["shop_ledger", 'pre_record(mk_token("o1"), 5, mk_Ledger({mk_token("o1") |-> 3}, {}))']),
    runEval(["shop_ledger", 'mk_Ledger({|->}, {mk_token("o1")})']),
    runEval(["shop_ledger", "mk_Ledger({|->})"]),
    runEval(["shop_ledger", "pre_record(123, 5, mk_Ledger({|->}, {}))"]),
    runEval(["shop_ledger", "mk_Ledger("]),
    runEval(["no_such_module", "1 + 1"]),
  ]);
  assert.equal(predicateFalse.code, 0);
  assert.equal(predicateFalse.payload.kind, "value");
  assert.equal(predicateFalse.payload.text, "false");

  assert.equal(invariantRejected.code, 1);
  assert.equal(invariantRejected.payload.kind, "error");
  assert.equal(invariantRejected.payload.number, 4079);

  assert.equal(badArity.code, 2);
  assert.equal(badArity.payload.kind, "invalid-expression");
  assert.equal(badArity.payload.number, 3128);

  assert.equal(badArgType.code, 2);
  assert.equal(badArgType.payload.kind, "invalid-expression");
  assert.equal(badArgType.payload.number, 3061);

  assert.equal(syntaxError.code, 2);
  assert.equal(syntaxError.payload.kind, "invalid-expression");

  assert.equal(unknownModule.code, 2);
  assert.equal(unknownModule.payload.kind, "unknown-module");

  const missingHome = scratchDir("ssot-eval-missing-");
  const missingPath = join(missingHome, "gone");
  try {
    const missing = await runEvalIn(missingPath, ["shop_ledger", "1 + 1"]);
    assert.equal(missing.code, 2);
    assert.equal(missing.payload.kind, "usage-error");
    assert.ok(messageOf(missing).includes(missingPath), messageOf(missing));
    assert.equal(existsSync(missingPath), false);
  } finally {
    rmSync(missingHome, { recursive: true, force: true });
  }

  const fileHome = scratchDir("ssot-eval-file-");
  const filePath = join(fileHome, "plain.txt");
  writeFileSync(filePath, "not a design");
  try {
    const file = await runEvalIn(filePath, ["shop_ledger", "1 + 1"]);
    assert.equal(file.code, 2);
    assert.equal(file.payload.kind, "usage-error");
    assert.ok(messageOf(file).includes(filePath), messageOf(file));
    const underFile = join(filePath, "sub");
    const through = await runEvalIn(underFile, ["shop_ledger", "1 + 1"]);
    assert.equal(through.code, 2);
    assert.equal(through.payload.kind, "usage-error");
    assert.ok(messageOf(through).includes(underFile), messageOf(through));
  } finally {
    rmSync(fileHome, { recursive: true, force: true });
  }

  const dataHome = dataHomeWithoutVdm();
  try {
    const noProgram = await runEvalIn(BASE, ["shop_ledger", "1 + 1"], dataHome);
    assert.equal(noProgram.code, 1);
    assert.equal(noProgram.payload.kind, "runtime-error");
    assert.ok(messageOf(noProgram).includes("VDM 检查程序"), messageOf(noProgram));
    assert.ok(messageOf(noProgram).includes(join("references", "setup.md")), messageOf(noProgram));
  } finally {
    rmSync(dataHome, { recursive: true, force: true });
  }

  const brokenHome = scratchDir("ssot-eval-compile-");
  try {
    mkdirSync(join(brokenHome, "structure"), { recursive: true });
    writeFileSync(join(brokenHome, "structure", "model.c4"), "invalid likec4 {");
    const compileFail = await runEvalIn(brokenHome, ["shop_ledger", "1 + 1"]);
    assert.equal(compileFail.code, 1);
    assert.equal(compileFail.payload.kind, "compile-error");
  } finally {
    rmSync(brokenHome, { recursive: true, force: true });
  }

  return 12;
}
