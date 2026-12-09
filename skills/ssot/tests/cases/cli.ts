import assert from "node:assert/strict";
import { join } from "node:path";

const BASE = join(import.meta.dir, "..", "base");
const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");
const bind = "a=shop_ledger:1:shop_ledger:Amount";

const usageCases: readonly [readonly string[], string][] = [
  [["check", BASE, "--samples", "abc"], "--samples"],
  [["check", BASE, "--samples", "0"], "--samples"],
  [["check", BASE, "--samples", "1.5"], "--samples"],
  [["check", BASE, "--steps", "-3"], "--steps"],
  [["check", BASE, "--deadline", "0"], "--deadline"],
  [["check", BASE, "--deadline", "abc"], "--deadline"],
  [["check", BASE, "--scope"], "--scope"],
  [["check", BASE, "--scope", "--samples", "5"], "--scope"],
  [["check", BASE, "--scope", "index", "--base"], "--base"],
  [["check", BASE, "--seed"], "--seed"],
  [["status", BASE, "--deadline", "0"], "--deadline"],
  [["status", BASE, "--samples", "x"], "--samples"],
  [["render", BASE, "--out"], "--out"],
  [["check", BASE, "--base", "HEAD"], "--base 需要与 --scope 一起使用"],
];

const evalCases = [
  [],
  ["shop_ledger"],
  ["shop_ledger", "1", "--bind", "bad"],
  ["shop_ledger", "1", "--nope", "x"],
  ["shop_ledger", "1", "--bind", bind, "--bind", bind],
];

async function invoke(args: readonly string[]) {
  const proc = Bun.spawn(["bun", SSOT, ...args], { stdout: "pipe", stderr: "ignore" });
  const [stdout, code] = await Promise.all([new Response(proc.stdout).text(), proc.exited]);
  const name = ["ssot", ...args].join(" ");
  return { name, stdout, code };
}

export async function verifyCliUsage(): Promise<number> {
  const [usage, bare, evaluations] = await Promise.all([
    Promise.all(usageCases.map(async ([args, reason]) => ({ ...await invoke(args), reason }))),
    invoke([]),
    Promise.all(evalCases.map(args => invoke(["eval", BASE, ...args]))),
  ]);

  for (const { name, stdout, code, reason } of usage) {
    assert.equal(code, 2, `${name}: expected exit 2, got ${code}`);
    const error = stdout.split("\n").find(line => line.startsWith("用法错误："));
    assert.ok(error?.includes(reason), `${name}: expected 用法错误： naming ${reason}`);
    assert.match(stdout, /^用法：ssot setup/m, `${name}: missing usage`);
    assert.doesNotMatch(stdout, /^(error|warning|info) \[/m, `${name}: unexpected diagnostic`);
    assert.ok(!stdout.includes("/tmp/ssot-check-"), `${name}: unexpected check directory`);
  }

  assert.equal(bare.code, 2, `${bare.name}: expected exit 2, got ${bare.code}`);
  assert.ok(bare.stdout.includes("status <design> [--deadline 秒]"), `${bare.name}: missing status syntax`);

  for (const { name, stdout, code } of evaluations) {
    assert.equal(code, 2, `${name}: expected exit 2, got ${code}`);
    let payload: unknown;
    try {
      payload = JSON.parse(stdout);
    } catch {
      assert.fail(`${name}: invalid JSON on stdout: ${stdout}`);
    }
    assert.ok(payload !== null && typeof payload === "object" && "kind" in payload, `${name}: missing JSON kind`);
    assert.equal(payload.kind, "usageError", `${name}: expected JSON kind usageError`);
  }
  return usage.length + 1 + evaluations.length;
}
