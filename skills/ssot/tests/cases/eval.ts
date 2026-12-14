import assert from "node:assert/strict";
import { join } from "node:path";
import { runSsot } from "../cli-exec";

const BASE = join(import.meta.dir, "..", "base");

interface EvalProbe {
  readonly code: number;
  readonly payload: Readonly<Record<string, unknown>>;
}

async function runEval(args: readonly string[]): Promise<EvalProbe> {
  const r = await runSsot(["eval", BASE, ...args]);
  assert.equal(r.stderr.trim(), "", `unexpected stderr: ${r.stderr}`);
  return { code: r.code, payload: JSON.parse(r.stdout) as Readonly<Record<string, unknown>> };
}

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
  assert.equal(badArity.payload.kind, "invalidExpression");
  assert.equal(badArity.payload.number, 3128);

  assert.equal(badArgType.code, 2);
  assert.equal(badArgType.payload.kind, "invalidExpression");
  assert.equal(badArgType.payload.number, 3061);

  assert.equal(syntaxError.code, 2);
  assert.equal(syntaxError.payload.kind, "invalidExpression");

  assert.equal(unknownModule.code, 2);
  assert.equal(unknownModule.payload.kind, "invalidExpression");

  return 6;
}
