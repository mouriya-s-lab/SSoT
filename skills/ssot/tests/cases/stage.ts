import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { mutations } from "../mutations";

const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");
const BASE = join(import.meta.dir, "..", "base");
const remove = (dir: string) => rmSync(dir, { recursive: true, force: true });

function childStage(pid: number): string | undefined {
  const ps = Bun.spawnSync(["ps", "-Aww", "-o", "ppid=,args="], { stdout: "pipe", stderr: "pipe" });
  assert.equal(ps.exitCode, 0, ps.stderr.toString());
  for (const row of ps.stdout.toString().split("\n")) {
    const child = /^\s*(\d+)\s+(.*)$/.exec(row);
    if (Number(child?.[1]) !== pid) continue;
    const stage = child?.[2]?.match(/\/tmp\/ssot-check-[\w-]+(?=\/|\s|$)/)?.[0];
    if (stage && existsSync(stage)) return stage;
  }
}

async function run(...args: string[]) {
  const proc = Bun.spawn(["bun", SSOT, ...args], { stdout: "pipe", stderr: "pipe" });
  const result = Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  let stage: string | undefined;
  if (args[0] !== "gen") {
    while (proc.exitCode === null && !stage) {
      stage = childStage(proc.pid);
      if (!stage) await Bun.sleep(100);
    }
  }
  const [stdout, stderr, code] = await result;
  return { code, out: stdout + stderr, stage };
}

async function verifyDiscard(...args: string[]): Promise<void> {
  const { code, out, stage } = await run(...args);
  try {
    assert.equal(code, 0, out);
    assert.ok(stage, `No stage observed for ${args[0]}`);
    const leak = out.split("\n").find(line => line.includes("/tmp/ssot-check-"));
    if (leak) assert.fail(leak);
    assert.ok(!existsSync(stage), `Stage still exists: ${stage}`);
  } finally {
    if (stage) remove(stage);
  }
}

async function verifyRetained(design: string): Promise<void> {
  cpSync(BASE, design, { recursive: true });
  const mutation = mutations.find(m => m.description === "关账不再要求已记账，safety 被违反");
  assert.ok(mutation);
  for (const edit of mutation.edits) {
    const file = join(design, edit.file);
    const text = edit.find === null ? "" : readFileSync(file, "utf8");
    assert.ok(edit.find === null || text.includes(edit.find), `Cannot apply ${mutation.id}: ${edit.file}`);
    writeFileSync(file, edit.find === null ? edit.replace : text.replace(edit.find, edit.replace));
  }
  const gen = await run("gen", design);
  assert.equal(gen.code, 0, gen.out);
  const { code, out, stage } = await run("check", design);
  const retained = out.match(/；轨迹保留在 (\/tmp\/ssot-check-[\w-]+)$/m)?.[1];
  try {
    assert.equal(code, 1, out);
    assert.ok(retained, out);
    assert.ok(statSync(retained).isDirectory(), retained);
    const trace = out.match(/^error \[[^\]]*\/behavior\.run\][^\n]*\n[^\n]*?轨迹 ([^：\s]+)：/m)?.[1];
    assert.ok(trace?.startsWith(`${retained}/`) && statSync(trace).isFile(), `Missing retained trace: ${trace}`);
  } finally {
    if (stage) remove(stage);
    if (retained && retained !== stage) remove(retained);
  }
}

async function verifyCompileErrorDiscard(design: string, replacement: string, files: Readonly<Record<string, string>>, cites: string): Promise<void> {
  cpSync(BASE, design, { recursive: true });
  const flow = join(design, "behavior", "flow.qnt");
  const source = readFileSync(flow, "utf8");
  const original = 'import shop_ledger as L from "../.gen/contract"';
  assert.ok(source.includes(original), `Cannot edit ${flow}`);
  writeFileSync(flow, source.replace(original, replacement));
  for (const [name, text] of Object.entries(files)) writeFileSync(join(design, "behavior", name), text);
  for (const [command, expected] of [["check", 1], ["status", 0]] as const) {
    const { code, out } = await run(command, design);
    const cited = out.match(/\/tmp\/ssot-check-[A-Za-z0-9]+(?=\/)/)?.[0];
    try {
      assert.equal(code, expected, out);
      assert.ok(cited, `${command} did not cite its stage in a compile error:\n${out}`);
      assert.ok(out.includes(`${cited}/${cites}`), `${command} did not cite ${cites} in its stage:\n${out}`);
      assert.ok(!out.includes("轨迹保留在"), out);
      assert.ok(!existsSync(cited), `${command} kept a stage without traces: ${cited}`);
    } finally {
      if (cited) remove(cited);
    }
  }
}

async function verifyBase(design: string): Promise<void> {
  cpSync(BASE, design, { recursive: true });
  const file = join(design, "structure", "model.c4");
  const marker = `// stage-test ${design}`;
  writeFileSync(file, `${readFileSync(file, "utf8")}\n${marker}\n`);
  const git = (...args: string[]) => {
    const r = Bun.spawnSync(["git", "-C", design, ...args], { stdout: "pipe", stderr: "pipe" });
    assert.equal(r.exitCode, 0, r.stderr.toString());
  };
  git("init", "-q");
  git("add", "-f", ".");
  git("-c", "user.name=stage-test", "-c", "user.email=stage@example.invalid", "commit", "--no-gpg-sign", "-qm", "base");
  const model = readFileSync(file, "utf8");
  writeFileSync(file, model.replace("container 'Reports'", "container 'Order Reports'"));

  const ours = () => readdirSync("/tmp").filter(name => name.startsWith("ssot-base-")).filter(name => {
    try {
      return readFileSync(join("/tmp", name, "model.c4"), "utf8").includes(marker);
    } catch (err) {
      if (err instanceof Error && "code" in err && (err.code === "ENOENT" || err.code === "ENOTDIR")) return false;
      throw err;
    }
  });
  const { code, out, stage } = await run("check", design, "--scope", "index", "--base", "HEAD");
  const leaked = ours();
  try {
    assert.equal(code, 0, out);
    assert.ok(out.includes("元素 shop.reports 改动"), out);
    if (leaked.length) assert.fail(`Base stage still exists: ${leaked.map(name => join("/tmp", name)).join(", ")}`);
  } finally {
    if (stage) remove(stage);
    for (const name of leaked) remove(join("/tmp", name));
  }
}

export async function verifyStageCleanup(): Promise<number> {
  const scratch = mkdtempSync("/tmp/ssot-stage-test-");
  try {
    await verifyDiscard("check", BASE, "--samples", "10", "--steps", "12", "--deadline", "60");
    await verifyDiscard("status", BASE);
    await verifyRetained(join(scratch, "mutant"));
    await verifyCompileErrorDiscard(join(scratch, "compile-error"), 'import shop_ledger as L from "../.gen/Contract"', {}, ".gen/contract.qnt");
    await verifyCompileErrorDiscard(
      join(scratch, "itf-named-module"),
      'import A as A1 from "./obj.itf.json"\n  import A as A2 from "./Obj.itf.json"\n  import shop_ledger as L from "../.gen/contract"',
      { "obj.itf.json.qnt": "module A { val x = 1 }\n" },
      "behavior/obj.itf.json.qnt",
    );
    await verifyCompileErrorDiscard(
      join(scratch, "itf-plus-named-module"),
      'import A as A1 from "./obj.itf.json+v"\n  import A as A2 from "./Obj.itf.json+v"\n  import shop_ledger as L from "../.gen/contract"',
      { "obj.itf.json+v.qnt": "module A { val x = 1 }\n" },
      "behavior/obj.itf.json+v.qnt",
    );
    await verifyCompileErrorDiscard(
      join(scratch, "itf-space-named-module"),
      'import A as A1 from "./obj.itf.json (copy)"\n  import A as A2 from "./Obj.itf.json (copy)"\n  import shop_ledger as L from "../.gen/contract"',
      { "obj.itf.json (copy).qnt": "module A { val x = 1 }\n" },
      "behavior/obj.itf.json (copy).qnt",
    );
    await verifyBase(join(scratch, "repo"));
    return 8;
  } finally {
    remove(scratch);
  }
}
