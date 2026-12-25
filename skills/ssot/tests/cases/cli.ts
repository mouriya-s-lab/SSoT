import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { HELP_TOPICS } from "../../scripts/src/help";
import { DATA } from "../../scripts/src/install";
import { runSsot } from "../cli-exec";
import { ISOLATED_GIT_ENV, scratchDir } from "../git-scratch";

const BASE = join(import.meta.dir, "..", "base");
const bind = "a=shop_ledger:1:shop_ledger:Amount";
const FAST = ["--samples", "5", "--steps", "12"] as const;

const usageCases: readonly [readonly string[], string][] = [
  [["check", BASE, "--samples", "abc"], "--samples"],
  [["check", BASE, "--samples", "0"], "--samples"],
  [["check", BASE, "--samples", "1.5"], "--samples"],
  [["check", BASE, "--steps", "-3"], "--steps"],
  [["check", BASE, "--deadline", "0"], "--deadline"],
  [["check", BASE, "--deadline", "abc"], "--deadline"],
  [["check", BASE, "--view"], "--view"],
  [["check", BASE, "--view", "--samples", "5"], "--view"],
  [["check", BASE, "--view", "index", "--guard-base"], "--guard-base"],
  [["check", BASE, "--seed"], "--seed"],
  [["status", BASE, "--deadline", "0"], "--deadline"],
  [["render", BASE, "--out"], "--out"],
  [["check", BASE, "--guard-base", "HEAD"], "--guard-base"],
  [["check", BASE, "--scope", "index"], "--scope"],
  [["check", BASE, "--base", "HEAD"], "--base"],
  [["check", BASE, "--reading", "strict"], "--reading"],
  [["check", BASE, "--precisification", "a", "--prec", "b"], "--prec"],
  [["check", BASE, "--precisification"], "--precisification"],
  [["check", BASE, "--prec"], "--prec"],
  [["check", BASE, "--seed", "abc"], "--seed"],
  [["check", BASE, "--seed", "-1"], "--seed"],
  [["check", BASE, "--seed", ""], "--seed"],
  [["check", BASE, "--seed", "18446744073709551616"], "--seed"],
  [["check", BASE, "--nope", "x"], "--nope"],
  [["gen", BASE, "--view", "zzz"], "--view"],
  [["gen", BASE, "--precisification", "strict"], "--precisification"],
  [["gen", BASE, "--prec", "strict"], "--prec"],
  [["status", BASE, "--view", "v"], "--view"],
  [["status", BASE, "--seed", "1"], "--seed"],
  [["render", BASE, "--view", "v"], "--view"],
  [["serve", BASE, "--view", "v"], "--view"],
  [["check", BASE, "extra"], "extra"],
  [["setup", "foo"], "foo"],
];

const evalCases = [
  [],
  ["shop_ledger"],
  ["shop_ledger", "1", "--bind", "bad"],
  ["shop_ledger", "1", "--nope", "x"],
  ["shop_ledger", "1", "--bind", bind, "--bind", bind],
  ["shop_ledger", "1", "--reading", "strict"],
  ["shop_ledger", "1", "--precisification", "a", "--prec", "b"],
];

const globalHelpCases = [["--help"], ["-h"], ["help"]];

const topicHelpCases = [
  ...HELP_TOPICS.flatMap((topic) => [[topic, "--help"], [topic, "-h"], ["help", topic]].map((args) => ({ topic, args }))),
  ...["check", "write", "prune"].map((sub) => ({ topic: "explain", args: ["explain", sub, "--help"] })),
];

const unknownHelpCases: readonly [readonly string[], string][] = [
  [["help", "nope"], "nope"],
  [["help", "check", "extra"], "extra"],
];

interface JdkEnv {
  readonly PATH: string;
  readonly XDG_DATA_HOME?: string;
}

async function invoke(args: readonly string[], forceSubprocess = false) {
  const r = await runSsot(args, forceSubprocess ? { forceSubprocess: true } : undefined);
  const name = ["ssot", ...args].join(" ");
  return { name, stdout: r.stdout, stderr: r.stderr, code: r.code };
}

async function invokeWithJdkPath(args: readonly string[], env: JdkEnv) {
  const r = await runSsot(args, { env: { ...env, SSOT_VDM_SOCKET: "", SSOT_NO_CACHE: "1" }, timeout: 120_000 });
  const name = ["ssot", ...args].join(" ");
  return { name, stdout: r.stdout, stderr: r.stderr, code: r.code };
}

function realJava(): string {
  const home = execFileSync("/usr/libexec/java_home", [], { encoding: "utf8" }).trim();
  return join(home, "bin", "java");
}

function coldDataHome(): string {
  const home = scratchDir("ssot-cli-xdg-");
  mkdirSync(join(home, "ssot"));
  for (const entry of readdirSync(DATA)) {
    if (entry === "vdm-classes") continue;
    symlinkSync(join(DATA, entry), join(home, "ssot", entry));
  }
  return home;
}

function assertOneUsageStderrLine(run: { name: string; stderr: string }, marker: string): void {
  const lines = run.stderr.split("\n").filter((l) => l.trim() !== "");
  assert.equal(lines.length, 1, `${run.name}: expected one non-empty stderr line, got ${JSON.stringify(run.stderr)}`);
  assert.ok(lines[0]!.includes(marker), `${run.name}: stderr should name ${marker}: ${lines[0]}`);
  assert.ok(lines[0]!.includes(join("references", "setup.md")), `${run.name}: stderr should point to setup.md: ${lines[0]}`);
  assert.ok(!lines[0]!.includes("    at "), `${run.name}: stderr should carry no stack frames: ${lines[0]}`);
}

async function verifyViewNone(): Promise<number> {
  const run = await invoke(["check", BASE, "--view", "none"]);
  assert.equal(run.code, 2, `${run.name}: expected exit 2, got ${run.code}\nstdout: ${run.stdout}`);
  assert.ok(run.stdout.includes("none"), `${run.name}: missing unknown-view message:\n${run.stdout}`);
  return 2;
}

async function verifyDesignValidation(): Promise<number> {
  const home = scratchDir("ssot-cli-design-");
  try {
    const file = join(home, "plain.txt");
    writeFileSync(file, "not a design");
    const missing = join(home, "gone");
    let checks = 0;
    for (const cmd of ["gen", "check", "status", "render", "serve"] as const) {
      const absent = await invoke([cmd, missing]);
      assert.equal(absent.code, 2, `${absent.name}: expected exit 2, got ${absent.code}\nstdout: ${absent.stdout}\nstderr: ${absent.stderr}`);
      assert.ok(absent.stdout.includes(missing), `${absent.name}: message should name ${missing}:\n${absent.stdout}`);
      assert.equal(existsSync(missing), false, `${absent.name}: ${missing} must still not exist`);
      checks += 3;
      const before = readdirSync(home).sort().join(",");
      const plain = await invoke([cmd, file]);
      assert.equal(plain.code, 2, `${plain.name}: expected exit 2, got ${plain.code}\nstdout: ${plain.stdout}\nstderr: ${plain.stderr}`);
      assert.ok(plain.stdout.includes(file), `${plain.name}: message should name ${file}:\n${plain.stdout}`);
      checks += 2;
      assert.equal(readdirSync(home).sort().join(","), before, `${plain.name}: nothing new beside ${file}`);
      checks += 1;
      const underFile = join(file, "sub");
      const through = await invoke([cmd, underFile]);
      assert.equal(through.code, 2, `${through.name}: expected exit 2, got ${through.code}\nstdout: ${through.stdout}\nstderr: ${through.stderr}`);
      assert.ok(through.stdout.includes(underFile), `${through.name}: missing path ${underFile}:\n${through.stdout}`);
      assert.ok(!through.stderr.includes("ENOTDIR"), `${through.name}: should not surface ENOTDIR:\n${through.stderr}`);
      checks += 3;
    }
    return checks;
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

async function verifyMissingJava(): Promise<number> {
  const bin = scratchDir("ssot-cli-bin-");
  const home = scratchDir("ssot-cli-nojava-");
  try {
    symlinkSync(process.execPath, join(bin, "bun"));
    for (const tool of ["adeck", "git", "node"]) {
      const found = Bun.which(tool);
      if (found !== null) symlinkSync(found, join(bin, tool));
    }
    const design = join(home, "design");
    cpSync(BASE, design, { recursive: true });
    const env = { PATH: [bin, delimiter].join("") };
    const outNoJava = join(home, "render-nojava");
    let checks = 0;
    for (const cmd of ["gen", "check", "status", "serve"] as const) {
      const run = await invokeWithJdkPath([cmd, design], env);
      assert.equal(run.code, 2, `${run.name}: expected exit 2, got ${run.code}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`);
      assertOneUsageStderrLine(run, "PATH 上没有 java：");
      checks += 5;
    }
    const rendered = await invokeWithJdkPath(["render", design, "--out", outNoJava], env);
    assert.equal(rendered.code, 0, `${rendered.name}: render without java expected exit 0, got ${rendered.code}\nstdout: ${rendered.stdout}\nstderr: ${rendered.stderr}`);
    assert.ok(/\tindex\t\d+\n/.test(rendered.stdout) && /\tdeployed\t\d+\n/.test(rendered.stdout), `${rendered.name}: expected C4 outputs:\n${rendered.stdout}`);
    checks += 5;
    return checks;
  } finally {
    rmSync(bin, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  }
}

async function verifyColdCacheNoJavac(): Promise<number> {
  const dataHome = coldDataHome();
  const bin = scratchDir("ssot-cli-jdk-");
  try {
    symlinkSync(process.execPath, join(bin, "bun"));
    symlinkSync(realJava(), join(bin, "java"));
    symlinkSync(Bun.which("git")!, join(bin, "git"));
    const env = { PATH: [bin, delimiter].join(""), XDG_DATA_HOME: dataHome };
    const outNoJavac = scratchDir("ssot-cli-render-nojavac-");
    let checks = 0;
    try {
      for (const cmd of ["check"] as const) {
        const run = await invokeWithJdkPath([cmd, BASE], env);
        assert.equal(run.code, 2, `${run.name}: expected exit 2, got ${run.code}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`);
        assertOneUsageStderrLine(run, "PATH 上没有 javac：");
        checks += 5;
      }
      const rendered = await invokeWithJdkPath(["render", BASE, "--out", outNoJavac], env);
      assert.equal(rendered.code, 0, `${rendered.name}: render without javac expected exit 0, got ${rendered.code}\nstdout: ${rendered.stdout}\nstderr: ${rendered.stderr}`);
      assert.ok(/\tindex\t\d+\n/.test(rendered.stdout), `${rendered.name}: expected index output:\n${rendered.stdout}`);
      checks += 5;
    } finally {
      rmSync(outNoJavac, { recursive: true, force: true });
    }
    assert.equal(existsSync(join(dataHome, "ssot", "vdm-classes")), false, "cold cache must not create vdm-classes");
    checks += 1;
    return checks;
  } finally {
    rmSync(dataHome, { recursive: true, force: true });
    rmSync(bin, { recursive: true, force: true });
  }
}

async function verifyHelp(): Promise<number> {
  const [globals, topics, unknown] = await Promise.all([
    Promise.all(globalHelpCases.map((args) => invoke(args))),
    Promise.all(topicHelpCases.map(async ({ topic, args }) => ({ ...await invoke(args), topic }))),
    Promise.all(unknownHelpCases.map(async ([args, reason]) => ({ ...await invoke(args), reason }))),
  ]);
  let extraChecks = 0;
  for (const { name, stdout, code } of globals) {
    assert.equal(code, 0, `${name}: expected exit 0, got ${code}`);
    for (const topic of HELP_TOPICS) assert.match(stdout, new RegExp(`^  ${topic} `, "m"), `${name}: missing command ${topic}`);
    assert.ok(stdout.includes("130") && stdout.includes("143"), `${name}: missing signal exit codes`);
    assert.ok(stdout.includes("skills/ssot/references/setup.md"), `${name}: global help must point to setup.md`);
    assert.ok(stdout.includes("--precisification") && stdout.includes("--prec"), `${name}: global help must document --precisification/--prec`);
    assert.equal(stdout.includes("--reading"), false, `${name}: global help must not mention removed --reading`);
    assert.equal(stdout.includes("gen、check、status、render、serve"), false, `${name}: global help must not list render in java requirement`);
    extraChecks += 4;
  }
  for (const { name, stdout, code, topic } of topics) {
    assert.equal(code, 0, `${name}: expected exit 0, got ${code}`);
    assert.match(stdout, new RegExp(`^  ssot ${topic}\\b`, "m"), `${name}: missing usage of ${topic}`);
    assert.equal(stdout.includes("--reading"), false, `${name}: ${topic} help must not mention removed --reading`);
    if (topic === "gen") {
      assert.ok(stdout.includes("FnGraph_"), `${name}: gen help must document FnGraph_`);
      assert.equal(stdout.includes("Model_"), false, `${name}: gen help must not mention removed Model_`);
      extraChecks += 2;
    }
    if (topic === "check") {
      assert.ok(stdout.includes("--view") && stdout.includes("--guard-base") && stdout.includes("--precisification"), `${name}: check help must document --view, --guard-base, --precisification`);
      assert.equal(stdout.includes("--scope"), false, `${name}: check help must not mention removed --scope`);
      extraChecks += 2;
    }
    if (topic === "status") {
      assert.ok(stdout.includes("--json") && stdout.includes("frontier"), `${name}: status help must document --json and frontier`);
      extraChecks += 1;
    }
    if (topic === "render") {
      for (const removed of ["box:", "promises:", "types:", "access:", "composition:", "properties:"]) {
        assert.equal(stdout.includes(removed), false, `${name}: render help must not mention deleted review diagram ${removed}`);
      }
      extraChecks += 6;
    }
    if (topic === "serve") {
      assert.equal(stdout.includes("评审仍以 render 导出的 PNG 为准"), false, `${name}: serve help must not contain removed screenshot-review claim`);
      extraChecks += 1;
    }
    if (topic === "explain") {
      assert.ok(stdout.includes("<theory|contract|behavior>") && stdout.includes("--pending"), `${name}: explain help must document <theory|contract|behavior> and --pending`);
      assert.equal(stdout.includes("explain patch"), false, `${name}: explain help must not mention removed explain patch`);
      extraChecks += 2;
    }
    if (topic === "diff") {
      assert.ok(stdout.includes("--plan") && stdout.includes("--base") && stdout.includes("--clear"), `${name}: diff help must document --plan, --base, and --clear`);
      extraChecks += 1;
    }
  }
  for (const { name, stdout, code, reason } of unknown) {
    assert.equal(code, 2, `${name}: expected exit 2, got ${code}`);
    assert.ok(stdout.includes(reason), `${name}: expected usage error naming ${reason}:\n${stdout}`);
    assert.match(stdout, /^(?:用法：|usage: )ssot setup/im, `${name}: missing usage`);
  }
  return globals.length + topics.length + unknown.length + extraChecks;
}

async function verifyPreservedChecks(): Promise<number> {
  const home = scratchDir("ssot-cli-keep-");
  try {
    const copy = join(home, "design");
    cpSync(BASE, copy, { recursive: true });
    let checks = 0;
    for (const seed of ["20261103", "0", "18446744073709551615"] as const) {
      const seeded = await invoke(["check", copy, "--seed", seed, ...FAST]);
      assert.equal(seeded.code, 0, `${seeded.name}: expected exit 0, got ${seeded.code}\nstdout: ${seeded.stdout}\nstderr: ${seeded.stderr}`);
      checks += 1;
    }
    for (const view of ["index", "shopLayer"] as const) {
      const scoped = await invoke(["check", copy, "--view", view, ...FAST]);
      assert.equal(scoped.code, 0, `${scoped.name}: expected exit 0, got ${scoped.code}\nstdout: ${scoped.stdout}\nstderr: ${scoped.stderr}`);
      assert.ok(scoped.stdout.includes("PASS") && scoped.stdout.includes(view), `${scoped.name}: expected PASS for ${view}:\n${scoped.stdout}`);
      checks += 2;
    }
    const statusText = await invoke(["status", copy]);
    assert.equal(statusText.code, 0, `${statusText.name}: expected exit 0, got ${statusText.code}\nstdout: ${statusText.stdout}`);
    assert.ok(statusText.stdout.trim().startsWith("frontier: none"), `${statusText.name}: expected frontier: none:\n${statusText.stdout}`);
    const statusJson = await invoke(["status", copy, "--json"]);
    assert.equal(statusJson.code, 0, `${statusJson.name}: expected exit 0, got ${statusJson.code}\nstdout: ${statusJson.stdout}`);
    const payload = JSON.parse(statusJson.stdout) as { kind: string; frontier: unknown; note?: string };
    assert.equal(payload.kind, "none", `${statusJson.name}: expected kind none:\n${statusJson.stdout}`);
    assert.equal(payload.frontier, null, `${statusJson.name}: expected frontier null:\n${statusJson.stdout}`);
    checks += 5;
    return checks;
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

async function verifyGitRefusal(): Promise<number> {
  const plain = mkdtempSync("/tmp/ssot-cli-nogit-");
  try {
    const design = join(plain, "design");
    cpSync(BASE, design, { recursive: true });
    rmSync(join(design, ".gen"), { recursive: true, force: true });
    const commands: readonly (readonly string[])[] = [
      ["gen", design],
      ["check", design],
      ["status", design],
      ["render", design, "--out", join(plain, "out")],
      ["serve", design],
      ["explain", "check", design],
      ["diff", design, "--base", "HEAD", "--plan"],
      ["gherkin", design],
      ["changes", design, "--base", "HEAD"],
    ];
    const runs = await Promise.all(commands.map((args) => invoke(args)));
    let checks = 0;
    for (const run of runs) {
      assert.equal(run.code, 2, `${run.name}: expected exit 2, got ${run.code}\nstdout: ${run.stdout}\nstderr: ${run.stderr}`);
      assert.ok(run.stdout.toLowerCase().includes("git") || run.stdout.includes("拒绝运行"), `${run.name}: missing git refusal:\n${run.stdout}`);
      checks += 2;
    }
    const evaluation = await invoke(["eval", design, "shop_ledger", "1"]);
    assert.equal(evaluation.code, 2, `${evaluation.name}: expected exit 2, got ${evaluation.code}\nstdout: ${evaluation.stdout}`);
    const payload = JSON.parse(evaluation.stdout) as Readonly<Record<string, unknown>>;
    assert.equal(payload.kind, "refused", `${evaluation.name}: expected kind refused:\n${evaluation.stdout}`);
    assert.ok(String(payload.message).toLowerCase().includes("git"), `${evaluation.name}: missing git refusal message:\n${evaluation.stdout}`);
    checks += 3;

    const repo = scratchDir("ssot-cli-ignored-");
    try {
      const init = Bun.spawnSync(["git", "-C", repo, "init", "-q"], { env: ISOLATED_GIT_ENV });
      assert.equal(init.exitCode, 0, `git init ${repo} failed`);
      writeFileSync(join(repo, ".gitignore"), "design/\n");
      cpSync(BASE, join(repo, "design"), { recursive: true });
      const ignored = await invoke(["check", join(repo, "design")]);
      assert.equal(ignored.code, 2, `${ignored.name}: expected exit 2, got ${ignored.code}\nstdout: ${ignored.stdout}\nstderr: ${ignored.stderr}`);
      assert.ok(ignored.stdout.toLowerCase().includes("git") || ignored.stdout.includes("拒绝运行"), `${ignored.name}: missing git-ignored refusal:\n${ignored.stdout}`);
      checks += 3;
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }

    assert.equal(existsSync(join(design, ".gen")), false, `${design}: a refused command must not compile`);
    checks += 1;
    return checks;
  } finally {
    rmSync(plain, { recursive: true, force: true });
  }
}

export async function verifyCliUsage(): Promise<number> {
  const [usage, bare, evaluations, viewNone, design, java, cold, preserved, help, gitRefusal] = await Promise.all([
    Promise.all(usageCases.map(async ([args, reason]) => ({ ...await invoke(args), reason }))),
    invoke([], true),
    Promise.all(evalCases.map(args => invoke(["eval", BASE, ...args]))),
    verifyViewNone(),
    verifyDesignValidation(),
    verifyMissingJava(),
    verifyColdCacheNoJavac(),
    verifyPreservedChecks(),
    verifyHelp(),
    verifyGitRefusal(),
  ]);

  for (const { name, stdout, code, reason } of usage) {
    assert.equal(code, 2, `${name}: expected exit 2, got ${code}`);
    const error = stdout.split("\n").find((line) => line.startsWith("用法错误：") || line.toLowerCase().startsWith("usage error:"));
    assert.ok(error?.includes(reason), `${name}: expected usage error naming ${reason}, got:\n${stdout}`);
    assert.match(stdout, /^(?:用法：|usage: )ssot setup/im, `${name}: missing usage`);
    assert.doesNotMatch(stdout, /^(error|warning|info) \[/m, `${name}: unexpected diagnostic`);
    assert.ok(!stdout.includes("/tmp/ssot-check-"), `${name}: unexpected check directory`);
  }

  assert.equal(bare.code, 2, `${bare.name}: expected exit 2, got ${bare.code}`);
  assert.ok(bare.stdout.includes("status <design>") && bare.stdout.includes("--json"), `${bare.name}: missing status syntax:\n${bare.stdout}`);

  for (const { name, stdout, code } of evaluations) {
    assert.equal(code, 2, `${name}: expected exit 2, got ${code}`);
    let payload: unknown;
    try {
      payload = JSON.parse(stdout);
    } catch {
      assert.fail(`${name}: invalid JSON on stdout: ${stdout}`);
    }
    assert.ok(payload !== null && typeof payload === "object" && "kind" in payload, `${name}: missing JSON kind`);
    assert.equal(payload.kind, "usage-error", `${name}: expected JSON kind usage-error`);
  }
  return usage.length + 1 + evaluations.length + viewNone + design + java + cold + preserved + help + gitRefusal;
}
