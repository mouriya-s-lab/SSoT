import assert from "node:assert/strict";
import { cpSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import { scratchDir } from "../git-scratch";
import { runSsot } from "../cli-exec";
import { mutations } from "../mutations";

const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");
const BASE = join(import.meta.dir, "..", "base");
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
const remove = (dir: string) => rm(dir, { recursive: true, force: true });

let stagePsSnap: { readonly at: number; readonly lines: readonly string[] } | null = null;
let stagePsInflight: Promise<readonly string[]> | null = null;

async function psLines(): Promise<readonly string[]> {
  if (stagePsSnap !== null && performance.now() - stagePsSnap.at < 10) return stagePsSnap.lines;
  if (stagePsInflight !== null) return stagePsInflight;
  const run = (async (): Promise<readonly string[]> => {
    const psProc = Bun.spawn(["ps", "-xww", "-o", "pid=,ppid=,args="], { stdout: "pipe", stderr: "pipe", stdin: "ignore" });
    const [psOut, psErr, psCode] = await Promise.all([new Response(psProc.stdout).text(), new Response(psProc.stderr).text(), psProc.exited]);
    assert.equal(psCode, 0, psErr);
    const lines = psOut.split("\n");
    stagePsSnap = { at: performance.now(), lines };
    return lines;
  })();
  stagePsInflight = run;
  try {
    return await run;
  } finally {
    if (stagePsInflight === run) stagePsInflight = null;
  }
}

async function childStage(pid: number): Promise<string | undefined> {
  const quintPids: string[] = [];
  for (const row of await psLines()) {
    const child = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(row);
    if (Number(child?.[2]) !== pid) continue;
    const args = child?.[3] ?? "";
    const stage = args.match(/\/tmp\/ssot-check-[\w-]+(?=\/|\s|$)/)?.[0];
    if (stage && existsSync(stage)) return stage;
    if (args.includes("quint")) quintPids.push(child![1]!);
  }
  if (quintPids.length === 0) return undefined;
  const lsofProc = Bun.spawn(["lsof", "-nP", "-a", "-d", "cwd", "-Fn", "-p", quintPids.join(",")], { stdout: "pipe", stderr: "ignore", stdin: "ignore" });
  const [lsofOut] = await Promise.all([new Response(lsofProc.stdout).text(), lsofProc.exited]);
  for (const match of lsofOut.matchAll(/\/tmp\/ssot-check-[\w-]+/g)) {
    if (existsSync(match[0])) return match[0];
  }
  return undefined;
}

async function runSubprocess(...args: string[]) {
  const proc = Bun.spawn(["bun", SSOT, ...args], { stdout: "pipe", stderr: "pipe" });
  const result = Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  let stage: string | undefined;
  while (proc.exitCode === null && !stage) {
    stage = await childStage(proc.pid);
    if (!stage) await Bun.sleep(10);
  }
  const [stdout, stderr, code] = await result;
  return { code, out: stdout + stderr, stage };
}

async function verifyDiscard(design: string, ...args: string[]): Promise<void> {
  const { code, out, stage } = await runSubprocess(args[0]!, design, ...args.slice(1));
  try {
    assert.equal(code, 0, out);
    assert.ok(stage, `No stage observed for ${args[0]}`);
    const leak = out.split("\n").find(line => line.includes("/tmp/ssot-check-"));
    if (leak) assert.fail(leak);
    assert.ok(!existsSync(stage), `Stage still exists: ${stage}`);
  } finally {
    if (stage) await remove(stage);
  }
}

async function verifyRetained(design: string): Promise<void> {
  cpSync(BASE, design, { recursive: true });
  const mutation = mutations.find(m => m.id === "behavior-run");
  assert.ok(mutation);
  for (const edit of mutation.edits) {
    const file = join(design, edit.file);
    const text = edit.find === null ? "" : readFileSync(file, "utf8");
    assert.ok(edit.find === null || text.includes(edit.find), `Cannot apply ${mutation.id}: ${edit.file}`);
    writeFileSync(file, edit.find === null ? edit.replace : text.replace(edit.find, edit.replace));
  }
  const gen = await runSsot(["gen", design]);
  assert.equal(gen.code, 0, gen.out);
  const { code, out } = await runSsot(["check", design]);
  const retained = out.match(/^(?:PASS|FAIL|INCOMPLETE)\b.*(\/tmp\/ssot-check-[\w-]+)$/m)?.[1];
  try {
    assert.equal(code, 1, out);
    assert.ok(retained, out);
    assert.ok(statSync(retained).isDirectory(), retained);
    const trace = out.match(/^error \[[^\]]*\/behavior\.run\][^\n]*\n[^\n]*?trace:\s*(\S+?\.itf\.json)/m)?.[1];
    assert.ok(trace?.startsWith(`${retained}/`) && statSync(trace).isFile(), `Missing retained trace: ${trace}`);
  } finally {
    if (retained) await remove(retained);
  }
}

async function verifyWitnessRetained(design: string): Promise<void> {
  cpSync(BASE, design, { recursive: true });
  const flow = join(design, "behavior", "flow.qnt");
  const source = readFileSync(flow, "utf8");
  const original = "entries: ledger.entries.put(o, amt) }";
  const witness = "val witnessBothClosed = ledger.closed.size() == 2\n";
  assert.ok(source.includes(original) && source.includes(witness), `Cannot edit ${flow}`);
  writeFileSync(flow, source.replace(original, "entries: ledger.entries.put(o, amt + 1) }").replace(witness, `${witness}  pure val maxSteps_witnessBothClosed = 6\n`));
  const { code, out } = await runSsot(["check", design, "--steps", "1"]);
  const retained = out.match(/^(?:PASS|FAIL|INCOMPLETE)\b.*(\/tmp\/ssot-check-[\w-]+)$/m)?.[1];
  try {
    assert.equal(code, 1, out);
    const trace = out.match(/^error \[[^\]]*\/replay\.post\][^\n]*\n[^\n]*?(\S+?\.itf\.json)#/m)?.[1];
    assert.ok(trace?.includes("/work/flow.cover."), `replay.post should cite a witness trace:\n${out}`);
    assert.ok(trace !== undefined && retained !== undefined && trace.startsWith(`${retained}/`) && statSync(trace).isFile(), `Missing retained witness trace ${trace}:\n${out}`);
  } finally {
    if (retained) await remove(retained);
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
    const { code, out } = await runSsot([command, design]);
    const cited = out.match(/\/tmp\/ssot-check-[A-Za-z0-9]+(?=\/)/)?.[0];
    try {
      assert.equal(code, expected, out);
      assert.ok(cited, `${command} did not cite its stage in a compile error:\n${out}`);
      assert.ok(out.includes(`${cited}/${cites}`), `${command} did not cite ${cites} in its stage:\n${out}`);
      assert.ok(!/traces? (?:retained|kept)/i.test(out), out);
      assert.ok(!existsSync(cited), `${command} kept a stage without traces: ${cited}`);
    } finally {
      if (cited) await remove(cited);
    }
  }
}

async function verifyBase(design: string): Promise<void> {
  cpSync(BASE, design, { recursive: true });
  const file = join(design, "structure", "model.c4");
  const marker = `// stage-test ${design}`;
  writeFileSync(file, `${readFileSync(file, "utf8")}\n${marker}\n`);
  const git = async (...args: string[]) => {
    const p = Bun.spawn(["git", "-C", design, "-c", "gc.auto=0", "-c", "gc.autoDetach=false", "-c", "maintenance.auto=false", ...args], { stdout: "pipe", stderr: "pipe", stdin: "ignore", env: GIT_ENV });
    const [err, code] = await Promise.all([new Response(p.stderr).text(), p.exited]);
    assert.equal(code, 0, err);
  };
  await git("init", "-q");
  await git("add", "-f", ".");
  await git("-c", "user.name=stage-test", "-c", "user.email=stage@example.invalid", "commit", "--no-gpg-sign", "-qm", "base");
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
  const { code, out } = await runSsot(["check", design, "--view", "index", "--guard-base", "HEAD"]);
  const leaked = ours();
  try {
    assert.equal(code, 0, out);
    assert.ok(out.includes("guard: out-of-view change since HEAD:") && out.includes("shop.reports"), out);
    if (leaked.length) assert.fail(`Base stage still exists: ${leaked.map(name => join("/tmp", name)).join(", ")}`);
  } finally {
    for (const name of leaked) await remove(join("/tmp", name));
  }
}

export async function verifyStageCleanup(): Promise<number> {
  const scratch = scratchDir("ssot-stage-test-");
  try {
    const mkObservable = (tag: string, work: number): string => {
      const dir = join(scratch, `observable-${tag}`);
      cpSync(BASE, dir, { recursive: true });
      const flow = join(dir, "behavior", "flow.qnt");
      writeFileSync(
        flow,
        readFileSync(flow, "utf8").replace(
          "val witnessBothClosed = ledger.closed.size() == 2",
          `val witnessBothClosed = range(0, 1000).foldl(0, (a, x) => range(0, ${work}).foldl(a, (b, y) => b + x + y)) >= 0 and ledger.closed.size() == 2`,
        ),
      );
      return dir;
    };
    const obsCheck = mkObservable("check", 5000);
    const obsStatus = mkObservable("status", 5001);
    await Promise.all([
      verifyDiscard(obsCheck, "check", "--samples", "2", "--steps", "6", "--deadline", "60"),
      verifyDiscard(obsStatus, "status", "--deadline", "60"),
      verifyRetained(join(scratch, "mutant")),
      verifyWitnessRetained(join(scratch, "witness")),
      verifyCompileErrorDiscard(join(scratch, "compile-error"), 'import shop_ledger as L from "../.gen/Contract"', {}, ".gen/contract.qnt"),
      verifyCompileErrorDiscard(
        join(scratch, "itf-named-module"),
        'import A as A1 from "./obj.itf.json"\n  import A as A2 from "./Obj.itf.json"\n  import shop_ledger as L from "../.gen/contract"',
        { "obj.itf.json.qnt": "module A { val x = 1 }\n" },
        "behavior/obj.itf.json.qnt",
      ),
      verifyCompileErrorDiscard(
        join(scratch, "itf-plus-named-module"),
        'import A as A1 from "./obj.itf.json+v"\n  import A as A2 from "./Obj.itf.json+v"\n  import shop_ledger as L from "../.gen/contract"',
        { "obj.itf.json+v.qnt": "module A { val x = 1 }\n" },
        "behavior/obj.itf.json+v.qnt",
      ),
      verifyCompileErrorDiscard(
        join(scratch, "itf-space-named-module"),
        'import A as A1 from "./obj.itf.json (copy)"\n  import A as A2 from "./Obj.itf.json (copy)"\n  import shop_ledger as L from "../.gen/contract"',
        { "obj.itf.json (copy).qnt": "module A { val x = 1 }\n" },
        "behavior/obj.itf.json (copy).qnt",
      ),
      verifyBase(join(scratch, "repo")),
    ]);
    return 9;
  } finally {
    await remove(scratch);
  }
}
