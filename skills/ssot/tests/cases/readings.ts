import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runSsot, startSsotServe } from "../cli-exec";
import { type Check, type Verdict, guarded } from "../verdict";

const BASE = join(import.meta.dir, "..", "base");
const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");
const API = "contract/shop.api.vdmsl";
const STRICT = "contract/shop.api@strict.vdmsl";
const LOOSE = "contract/shop.api@loose.vdmsl";
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

interface Ran {
  readonly code: number;
  readonly out: string;
  readonly stdout: string;
}

async function ssot(args: readonly string[], cwd?: string, options?: { readonly forceSubprocess?: boolean; readonly noCache?: boolean }): Promise<Ran> {
  const r = await runSsot(args, {
    cwd,
    forceSubprocess: options?.forceSubprocess,
    env: options?.noCache ? { SSOT_NO_CACHE: "1", SSOT_CACHE_DIR: "" } : undefined,
  });
  return { code: r.code, out: r.out, stdout: r.stdout };
}

function git(dir: string, args: readonly string[]): void {
  const r = Bun.spawnSync(["git", "-C", dir, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgSign=false", "-c", "gc.auto=0", "-c", "gc.autoDetach=false", "-c", "maintenance.auto=false", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], { env: GIT_ENV });
  assert.equal(r.exitCode, 0, `git ${args.join(" ")}：${r.stderr.toString()}`);
}

function seedReadings(dir: string): string {
  cpSync(BASE, dir, { recursive: true });
  const api = readFileSync(join(dir, API), "utf8");
  assert.ok(api.includes("pre amount > 0"));
  writeFileSync(join(dir, STRICT), api.replace("pre amount > 0", "pre amount > 1"));
  writeFileSync(join(dir, LOOSE), api);
  return dir;
}

function twoReadings(prefix: string): string {
  return seedReadings(realpathSync(mkdtempSync(`/tmp/ssot-reading-${prefix}-`)));
}

interface EvalOutput {
  readonly kind: string;
  readonly text?: string;
  readonly message?: string;
}

function line(out: string, needle: string): string {
  const found = out.split("\n").find((l) => l.includes(needle));
  assert.ok(found !== undefined, `输出里没有含 ${JSON.stringify(needle)} 的行：\n${out}`);
  return found;
}

export const verifyReadingCheck = (): Promise<Verdict> => guarded(readingCheck);

async function readingCheck(ok: Check): Promise<void> {
  const dir = twoReadings("check");
  try {
    const all = await ssot(["check", dir]);
    ok(all.code === 1, `任一解释有 error 时 check 以 1 退出：\n${all.out}`);
    const pre = line(all.out, "[quint/replay.pre]");
    ok(pre.includes(`${dir}/${STRICT}:13:3`) && pre.endsWith("（仅解释 strict）"), `只在 strict 报的 replay.pre 指向变体源文件并标注（仅解释 strict）：${pre}`);
    ok(!all.out.includes("/strict/design/") && !all.out.includes("/loose/design/"), `诊断里不留物化目录路径：\n${all.out}`);
    const shared = line(all.out, "shop_ledger`OrderId 只被业务模块 shop_api 引用");
    const sharedHeader = all.out.split("\n")[all.out.split("\n").indexOf(shared) - 1]!;
    ok(sharedHeader.includes(`${dir}/contract/shop.ledger.vdmsl`) && sharedHeader.endsWith("（全部解释）"), `两个解释共享的文件上的同一条诊断合并为一条并标注（全部解释）：${sharedHeader}`);
    ok(all.out.split("\n").filter((l) => l.includes("[vdm/hint.single-business]")).length === 1, "相同诊断只出现一次");
    const noExt = line(all.out.split("\n").slice(all.out.split("\n").findIndex((l) => l.includes("[vdm/hint.no-ext]"))).join("\n"), "[vdm/hint.no-ext]");
    ok(noExt.endsWith("（全部解释）") && noExt.includes(`${dir}/${LOOSE}:13:3`) && noExt.includes(`${dir}/${STRICT}:13:3`), `两个变体里位置相同的同一条诊断合并为一条（全部解释），位置列出各解释自己的源文件：${noExt}`);
    ok(all.out.split("\n").filter((l) => l.includes("[vdm/hint.no-ext]")).length === 1, "变体文件上相同的诊断只出现一次");
    ok(all.out.includes("\n解释 loose：PASS 全量：0 个错误，"), `每个解释一行结论（loose）：\n${all.out}`);
    ok(all.out.includes("\n解释 strict：FAIL 全量：1 个错误，"), `每个解释一行结论（strict）：\n${all.out}`);
    ok(/\nFAIL 全量（全部解释 loose、strict）：1 个错误，\d+ 个警告/.test(all.out), `汇总结论行：\n${all.out}`);

    const loose = await ssot(["check", dir, "--reading", "loose"]);
    ok(loose.code === 0, `--reading loose 只检查 loose：\n${loose.out}`);
    ok(/\nPASS 全量（解释 loose）：0 个错误/.test(loose.out) && !loose.out.includes("（仅解释") && !loose.out.includes("strict"), `--reading 只跑一个解释，不出现其他解释：\n${loose.out}`);

    const unknown = await ssot(["check", dir, "--reading", "nope"]);
    ok(unknown.code === 2 && unknown.out.includes("用法错误：") && unknown.out.includes("loose、strict"), `不存在的解释是用法错误并列出解释名：\n${unknown.out}`);
    const plain = await ssot(["check", BASE, "--reading", "loose"]);
    ok(plain.code === 2 && plain.out.includes("设计没有任何解释"), `没有解释的设计传 --reading 是用法错误：\n${plain.out}`);
    const empty = await ssot(["check", dir, "--reading"]);
    ok(empty.code === 2 && empty.out.includes("--reading 需要一个解释名"), `--reading 缺值是用法错误：\n${empty.out}`);

    const status = await ssot(["status", dir]);
    ok(status.code === 0, `status 以 0 报出事实：\n${status.out}`);
    const fact = status.out.split("\n").find((l) => l.startsWith("{"));
    ok(fact !== undefined, `status 输出事实 JSON：\n${status.out}`);
    const parsed = JSON.parse(fact!) as { skill: string; scope: string; reason: string; reading: string[] };
    ok(JSON.stringify(parsed.reading) === '["strict"]' && parsed.skill === "ssot-write-behavior" && parsed.reason.startsWith("replay.pre") && parsed.reason.includes(`@ ${STRICT}:13`), `status 的事实带解释名且指向变体源文件：${fact}`);
    ok(status.out.includes("没有前沿：可派生的事实里没有待办（不说明需求已经兑现，也不说明结构已经展开到足够深）（仅解释 loose）"), `没有前沿的解释用与无解释时相同的文字并带解释名：\n${status.out}`);
    ok(status.out.trim().split("\n").length === 2 && status.out.startsWith("{"), `前沿的 JSON 行排在没有前沿的行之前：\n${status.out}`);
    const statusOne = await ssot(["status", dir, "--reading", "loose"]);
    ok(statusOne.code === 0 && !statusOne.out.includes("strict"), `status --reading 只报一个解释：\n${statusOne.out}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  const bad = realpathSync(mkdtempSync("/tmp/ssot-reading-name-"));
  try {
    cpSync(BASE, bad, { recursive: true });
    writeFileSync(join(bad, "requirements.md"), "- REQ-1 下单\n");
    writeFileSync(join(bad, "requirements@draft.md"), "- REQ-1 下单草稿\n");
    writeFileSync(join(bad, "contract/shop.api@1x.vdmsl"), readFileSync(join(bad, API), "utf8"));
    const r = await ssot(["check", bad]);
    ok(r.code === 1, `reading.name 是 error：\n${r.out}`);
    ok(r.out.includes(`error [reading/reading.name] global @ ${bad}/requirements@draft.md:1:1`), `requirements.md 的变体报 reading.name：\n${r.out}`);
    ok(r.out.includes(`error [reading/reading.name] global @ ${bad}/contract/shop.api@1x.vdmsl:1:1`), `不合格式的 @ 文件名报 reading.name：\n${r.out}`);
    const usage = await ssot(["check", bad, "--reading", "draft"]);
    ok(usage.code === 2, `requirements 的变体与不合格式的文件名不构成解释：\n${usage.out}`);
    const s = await ssot(["status", bad]);
    const f = JSON.parse(s.out.split("\n").find((l) => l.startsWith("{"))!) as { skill: string; scope: string; reason: string };
    ok(f.reason.startsWith("reading.name"), `status 把 reading.name 报为前沿：${s.out}`);
    ok(f.skill === "ssot-requirement" && f.scope === "requirements", `requirements.md 的变体由 ssot-requirement 接手，先于其他 reading.name：${s.out}`);
  } finally {
    rmSync(bad, { recursive: true, force: true });
  }

  const root = realpathSync(mkdtempSync("/tmp/ssot-reading-base-"));
  try {
    const design = join(root, "design");
    cpSync(BASE, design, { recursive: true });
    git(root, ["init", "-q"]);
    git(root, ["add", "-f", "."]);
    git(root, ["commit", "-qm", "baseline"]);
    const api = readFileSync(join(design, API), "utf8");
    writeFileSync(join(design, STRICT), api.replace("pre amount > 0", "pre amount > 1"));
    writeFileSync(join(design, "behavior/flow@strict.qnt"), readFileSync(join(design, "behavior/flow.qnt"), "utf8"));
    const r = await ssot(["check", design, "--scope", "index", "--base", "HEAD", "--reading", "strict"]);
    ok(r.out.includes(`base 作用域 index 之外的改动：${STRICT}：契约模块 shop.api → 交给 ssot-write-contract（scope shop.api）`), `变体契约文件归属到 stem 的契约模块：\n${r.out}`);
    ok(r.out.includes("base 作用域 index 之外的改动：behavior/flow@strict.qnt：行为模块 flow → 交给 ssot-write-behavior（scope flow）"), `变体行为文件归属到 stem 的行为模块：\n${r.out}`);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

export const verifyReadingRequirements = (): Promise<Verdict> => guarded(readingRequirements);

async function readingRequirements(ok: Check): Promise<void> {
  const dir = twoReadings("req");
  try {
    writeFileSync(join(dir, "requirements.md"), "# 需求\n\n- REQ-1 下单金额必须大于一。\n  - 全部：契约\n- REQ-2 账本记下每个订单。\n");
    const api = readFileSync(join(dir, API), "utf8");
    assert.ok(api.includes("\n  place(o : OrderId"));
    writeFileSync(join(dir, STRICT), api.replace("\n  place(o : OrderId", "\n  -- REQ-1\n  place(o : OrderId"));
    const r = await ssot(["check", dir]);
    ok(r.code === 1, `loose 里 REQ-1 没有落点，check 以 1 退出：\n${r.out}`);
    const answer = r.out.split("\n").filter((l) => l.includes("[requirement/requirement.answer]"));
    ok(answer.length === 1 && answer[0]!.endsWith("（仅解释 loose）"), `编号注释按每个解释的物化视图检查：只有 loose 缺落点：\n${r.out}`);
    ok(answer[0]!.includes(`global @ ${dir}/requirements.md:4:1`), `requirement.answer 指向源设计 requirements.md 的归属行：${answer[0]}`);
    const unanswered = line(r.out, "[requirement/hint.requirement-unanswered]");
    ok(unanswered.includes(`${dir}/requirements.md`) && unanswered.endsWith("（全部解释）"), `共享的 requirements.md 上的诊断指向源文件并合并为（全部解释）：${unanswered}`);
    ok(!r.out.includes("/strict/design/") && !r.out.includes("/loose/design/"), `诊断里不留物化目录路径：\n${r.out}`);
    ok(r.out.includes("\n解释 strict：PASS 全量：0 个错误，"), `strict 的编号注释兑现了 REQ-1：\n${r.out}`);

    const s = await ssot(["status", dir]);
    const facts = s.out.split("\n").filter((l) => l.startsWith("{")).map((l) => JSON.parse(l) as { skill: string; scope: string; reading: string | string[] });
    ok(facts.some((f) => f.skill === "ssot-requirement" && f.scope === "REQ-1" && JSON.stringify(f.reading) === '["loose"]'), `status 把 loose 的需求 error 派给 ssot-requirement 并带解释名：\n${s.out}`);
    ok(!facts.some((f) => JSON.stringify(f.reading).includes("strict")), `strict 没有需求 error：\n${s.out}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const verifyReadingCommands = (): Promise<Verdict> => guarded(readingCommands);

async function readingCommands(ok: Check): Promise<void> {
  const dir = twoReadings("cmd");
  try {
    const genWithFlag = await ssot(["gen", dir, "--reading", "strict"]);
    ok(genWithFlag.code === 2 && genWithFlag.out.includes("用法错误："), `gen 不接受 --reading：\n${genWithFlag.out}`);
    const gen = await ssot(["gen", dir]);
    ok(gen.code === 0, `gen 为每个解释生成：\n${gen.out}`);
    const genFiles = readdirSync(join(dir, ".gen")).sort();
    ok(JSON.stringify(genFiles) === JSON.stringify(["contract@loose.qnt", "contract@strict.qnt", "structure@loose.json", "structure@strict.json"]), `gen 写解释变体并删除无后缀的两份：${genFiles.join(", ")}`);
    const fresh = await ssot(["check", dir, "--reading", "loose"]);
    ok(fresh.code === 0 && !fresh.out.includes("gen.fresh"), `物化后的 .gen 照常通过新鲜度检查：\n${fresh.out}`);
    writeFileSync(join(dir, ".gen/contract@strict.qnt"), `${readFileSync(join(dir, ".gen/contract@strict.qnt"), "utf8")}\n`);
    const stale = await ssot(["check", dir, "--reading", "strict"]);
    ok(stale.out.includes(`[gen/gen.fresh] global @ ${dir}/.gen/contract@strict.qnt:1:1`), `解释的 .gen 变体落后时报在变体文件上：\n${stale.out}`);
    renameSync(join(dir, LOOSE), join(dir, API));
    const regen = await ssot(["gen", dir]);
    const regenFiles = readdirSync(join(dir, ".gen")).sort();
    ok(regen.code === 0 && JSON.stringify(regenFiles) === JSON.stringify(["contract@strict.qnt", "structure@strict.json"]), `已不存在的解释的 .gen 变体被删除：${regenFiles.join(", ")}`);
    writeFileSync(join(dir, LOOSE), readFileSync(join(dir, API), "utf8"));
    ok((await ssot(["gen", dir])).code === 0, "重新生成两个解释");

    const strictEval = await ssot(["eval", dir, "shop_api", 'pre_place(mk_token("o"), 1)', "--reading", "strict"]);
    const looseEval = await ssot(["eval", dir, "shop_api", 'pre_place(mk_token("o"), 1)', "--reading", "loose"]);
    const strictValue: EvalOutput = JSON.parse(strictEval.stdout);
    const looseValue: EvalOutput = JSON.parse(looseEval.stdout);
    ok(strictEval.code === 0 && strictValue.text === "false", `eval 在 strict 的物化视图上求值：\n${strictEval.out}`);
    ok(looseEval.code === 0 && looseValue.text === "true", `eval 在 loose 的物化视图上求值：\n${looseEval.out}`);
    const evalUsage = await ssot(["eval", dir, "shop_api", "1"]);
    const usageValue: EvalOutput = JSON.parse(evalUsage.stdout);
    ok(evalUsage.code === 2 && usageValue.kind === "usageError" && evalUsage.out.includes("loose、strict"), `有解释时 eval 必须 --reading：\n${evalUsage.out}`);

    const gherkin = await ssot(["gherkin", dir, "--reading", "strict", "--json"]);
    const exported = JSON.parse(gherkin.stdout) as { ok: boolean; designDir: string };
    ok(gherkin.code === 0 && exported.ok && exported.designDir === dir, `gherkin 在物化视图上运行并报告源设计目录：\n${gherkin.out.slice(0, 400)}`);
    const gherkinUsage = await ssot(["gherkin", dir]);
    ok(gherkinUsage.code === 2 && gherkinUsage.out.includes("loose、strict"), `有解释时 gherkin 必须 --reading：\n${gherkinUsage.out}`);

    const patch = join(dir, "..", `${dir.split("/").at(-1)}-patch.json`);
    writeFileSync(patch, JSON.stringify({ module: { title: "严格下单", summary: "严格解释下的下单" } }));
    const writeVariant = await ssot(["explain", "write", dir, "--reading", "strict", "vdm", "shop_api", "--file", patch]);
    ok(writeVariant.code === 0 && writeVariant.out.includes(`${dir}/explain/contract/shop_api@strict.json`), `载体来自变体的模块写回 <module>@R.json：\n${writeVariant.out}`);
    const writeShared = await ssot(["explain", "write", dir, "vdm", "shop_ledger", "--file", patch, "--reading", "strict"]);
    ok(writeShared.code === 0 && existsSync(join(dir, "explain/contract/shop_ledger.json")) && !existsSync(join(dir, "explain/contract/shop_ledger@strict.json")), `载体不来自变体的模块写回 <module>.json：\n${writeShared.out}`);
    rmSync(patch);
    const looseCheck = await ssot(["explain", "check", dir, "--reading", "loose", "--json"]);
    const report = JSON.parse(looseCheck.stdout) as { items: { module: string; key: string; status: string }[] };
    ok(report.items.some((i) => i.module === "shop_ledger" && i.key === "module" && i.status === "fresh"), "共享的讲解在其他解释里可见");
    ok(report.items.some((i) => i.module === "shop_api" && i.key === "module" && i.status === "missing"), "strict 的讲解变体不出现在 loose 里");
    writeFileSync(join(dir, "explain/contract/ghost.json"), readFileSync(join(dir, "explain/contract/shop_ledger.json"), "utf8").replace(/shop_ledger/g, "ghost"));
    const prune = await ssot(["explain", "prune", dir, "--reading", "strict"]);
    ok(prune.code === 0 && !existsSync(join(dir, "explain/contract/ghost.json")) && existsSync(join(dir, "explain/contract/shop_api@strict.json")), `prune 把清理写回源设计：\n${prune.out}`);
    const explainUsage = await ssot(["explain", "check", dir]);
    ok(explainUsage.code === 2 && explainUsage.out.includes("loose、strict"), `有解释时 explain 必须 --reading：\n${explainUsage.out}`);

    const renderUsage = await ssot(["render", dir]);
    ok(renderUsage.code === 2 && renderUsage.out.includes("loose、strict"), `有解释时 render 必须 --reading：\n${renderUsage.out}`);
    const out = mkdtempSync("/tmp/ssot-reading-render-");
    const strictC4 = join(dir, "structure/model@strict.c4");
    try {
      const render = await ssot(["render", dir, "--reading", "strict", "--out", out]);
      ok(
        render.code === 0 &&
          render.out.includes(`${out}/index.png\tindex`) &&
          render.out.includes(`${out}/deployed.png\tdeployed`) &&
          !render.out.includes("contract:"),
        `render 在物化视图上仅导出 C4 图：\n${render.out}`,
      );
      const baseC4 = readFileSync(join(dir, "structure/model.c4"), "utf8");
      writeFileSync(strictC4, baseC4.replace("views {", "views {\n  dynamic view dyn { title 'dyn' user -> shop.api }"));
      const badRender = await ssot(["render", dir, "--reading", "strict", "--out", out]);
      ok(
        badRender.code === 1 && badRender.out.includes(strictC4) && !badRender.out.includes("/design/structure/"),
        `render 的结构诊断路径还原为源变体文件：\n${badRender.out}`,
      );
    } finally {
      rmSync(strictC4, { force: true });
      rmSync(out, { recursive: true, force: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const pricing = (spare: string): string => `-- 价格理论：取整的两种解释。
module pricing
exports
  functions
    cents : nat +> nat;
    pick : nat +> nat;
    spare : nat -> nat;
    idle : nat -> nat;
    first : set of nat -> nat
definitions
functions
  cents(n : nat) r : nat
  post r >= n and r <= n + 1;

  pick(n : nat) r : nat
  pre n < 3
  post r = n or r = n + 1;

  spare : nat -> nat
  spare(n) == ${spare};

  idle : nat -> nat
  idle(n) == 0;

  first : set of nat -> nat
  first(s) == let x in set s in x
  pre s <> {};
end pricing
`;

export const verifyReadingMerge = (): Promise<Verdict> => guarded(readingMerge);

async function readingMerge(ok: Check): Promise<void> {
  const dir = realpathSync(mkdtempSync("/tmp/ssot-reading-merge-"));
  try {
    cpSync(BASE, dir, { recursive: true });
    mkdirSync(join(dir, "theory"));
    writeFileSync(join(dir, "theory/pricing@ceil.vdmsl"), pricing("n + 1"));
    writeFileSync(join(dir, "theory/pricing@floor.vdmsl"), pricing("5"));
    const gen = await ssot(["gen", dir]);
    ok(gen.code === 0, `gen：\n${gen.out}`);
    const r = await ssot(["check", dir]);
    ok(r.code === 0, `两个解释都没有 error：\n${r.out}`);
    const ceil = `${dir}/theory/pricing@ceil.vdmsl`;
    const floor = `${dir}/theory/pricing@floor.vdmsl`;
    const headers = r.out.split("\n").filter((l) => /^(error|warning|info) \[/.test(l));
    const both = (header: string): boolean => {
      const placed = new RegExp(`${ceil}:(\\d+):(\\d+)、${floor}:(\\d+):(\\d+)（全部解释）$`).exec(header);
      return placed !== null && placed[1] === placed[3] && placed[2] === placed[4];
    };
    for (const [rule, count] of [["spec.loose", 2], ["po.unknown", 3], ["hint.export", 5], ["gen.function", 1]] as const) {
      const found = headers.filter((l) => l.includes(`[vdm/${rule}] theory pricing`));
      ok(found.length === count && found.every(both), `${rule}：两个变体都报的 ${count} 条各合并为一条（全部解释），位置列出 ceil 与 floor 各自的源文件：\n${found.join("\n")}`);
    }
    const idle = headers.filter((l) => l.includes("[vdm/compile.vdm] theory pricing") && l.includes(`${ceil}:`));
    ok(idle.length === 1 && both(idle[0]!), `compile.vdm 的警告在两个变体里同一位置，合并为一条（全部解释）：\n${idle.join("\n")}`);
    const only = headers.filter((l) => l.includes(`${floor}:`) && !l.includes(ceil));
    ok(only.length === 1 && only[0]!.startsWith("warning [vdm/compile.vdm] theory pricing @ ") && only[0]!.endsWith("（仅解释 floor）"), `只在 floor 里出现的警告仍标（仅解释 floor）：\n${only.join("\n")}`);
    ok(!headers.some((l) => l.endsWith("（仅解释 ceil）")), `ceil 没有只属于它的诊断：\n${headers.join("\n")}`);
    ok(r.out.includes("\n解释 ceil：PASS 全量：0 个错误，3 个警告\n") && r.out.includes("\n解释 floor：PASS 全量：0 个错误，4 个警告\n"), `各解释的结论行：\n${r.out}`);
    ok(r.out.includes("\nPASS 全量（全部解释 ceil、floor）：0 个错误，4 个警告"), `汇总的警告数不重复计合并项：\n${r.out}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const verifyReadingDurations = (): Promise<Verdict> => guarded(readingDurations);

async function readingDurations(ok: Check): Promise<void> {
  const dir = twoReadings("durations");
  try {
    const r = await ssot(["check", dir]);
    const simulated = r.out.split("\n").filter((l) => l.startsWith("info 行为 flow：模拟 "));
    const covered = r.out.split("\n").filter((l) => l.startsWith("info 行为 flow：覆盖目标 "));
    ok(simulated.length === 1 && simulated[0]!.endsWith("（全部解释）") && /（\d+ms）（全部解释）$/.test(simulated[0]!), `只差耗时的模拟 info 行合并为一条（全部解释）：\n${r.out}`);
    ok(covered.length === 1 && covered[0]!.endsWith("（全部解释）") && /，\d+ms）（全部解释）$/.test(covered[0]!), `只差耗时的覆盖目标 info 行合并为一条（全部解释）：\n${r.out}`);
    const { mergeAcross, mergedLine, withoutDurations } = await import("../../scripts/src/readings");
    const merged = mergeAcross(
      [
        { reading: "a", items: ["行为 flow：覆盖目标 w1（定向模拟，7 个状态，120ms），w2（定向模拟，9 个状态，40ms）"] },
        { reading: "b", items: ["行为 flow：覆盖目标 w1（定向模拟，7 个状态，87ms），w2（定向模拟，9 个状态，310ms）"] },
        { reading: "c", items: ["行为 flow：覆盖目标 w1（定向模拟，8 个状态，87ms）"] },
      ],
      withoutDurations,
    );
    ok(merged.length === 2 && merged[0]!.readings.join(",") === "a,b", `只差耗时的行合并，状态数不同的行不合并：${JSON.stringify(merged)}`);
    ok(mergedLine(merged[0]!) === "行为 flow：覆盖目标 w1（定向模拟，7 个状态，120ms），w2（定向模拟，9 个状态，310ms）", `合并行逐位取各解释里最慢的耗时：${mergedLine(merged[0]!)}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const verifyReadingStatus = (): Promise<Verdict> => guarded(readingStatus);

interface Frontier {
  readonly skill: string;
  readonly scope: string;
  readonly reason: string;
  readonly reading: string | string[];
}

async function readingStatus(ok: Check): Promise<void> {
  const shared = twoReadings("status-shared");
  const equal = twoReadings("status-equal");
  try {
    const ledger = join(shared, "contract/shop.ledger.vdmsl");
    const text = readFileSync(ledger, "utf8");
    assert.ok(text.includes("post entries = entries~ munion {o |-> amount};"));
    writeFileSync(ledger, text.replace("post entries = entries~ munion {o |-> amount};", "post entries = entries~ munion {o |-> amountX};"));
    const all = await ssot(["status", shared]);
    const lines = all.out.trim().split("\n");
    ok(all.code === 0 && lines.length === 1, `共享契约里的 VDMJ 错误在两个解释下是同一个前沿，只输出一行：\n${all.out}`);
    const frontier = JSON.parse(lines[0]!) as Frontier;
    ok(frontier.skill === "ssot-write-contract" && frontier.scope === "shop.ledger" && frontier.reading === "全部" && frontier.reason.includes("@ contract/shop.ledger.vdmsl:"), `合并后的前沿 reading 为「全部」：${lines[0]}`);
    const one = await ssot(["status", shared, "--reading", "loose"]);
    const single = JSON.parse(one.out.trim()) as Frontier;
    ok(one.out.trim().split("\n").length === 1 && JSON.stringify(single.reading) === '["loose"]' && single.reason === frontier.reason, `--reading 只给出该解释，reading 是解释名列表：\n${one.out}`);

    writeFileSync(join(equal, STRICT), readFileSync(join(equal, LOOSE), "utf8"));
    const none = await ssot(["status", equal]);
    ok(none.code === 0 && none.out.trim() === "没有前沿：可派生的事实里没有待办（不说明需求已经兑现，也不说明结构已经展开到足够深）（全部解释）", `各解释都没有前沿时合并为无解释时的那一行并标注（全部解释）：\n${none.out}`);
  } finally {
    rmSync(shared, { recursive: true, force: true });
    rmSync(equal, { recursive: true, force: true });
  }
}

export const verifyReadingDeadline = (): Promise<Verdict> => guarded(readingDeadline);

async function readingDeadline(ok: Check): Promise<void> {
  const dir = realpathSync(mkdtempSync("/tmp/ssot-reading-deadline-"));
  try {
    cpSync(BASE, dir, { recursive: true });
    rmSync(join(dir, ".gen"), { recursive: true, force: true });
    for (const file of ["structure/model.c4", "contract/shop.api.vdmsl", "contract/shop.ledger.vdmsl", "behavior/flow.qnt"]) {
      renameSync(join(dir, file), join(dir, file.replace(/(\.[^./]+)$/, "@full$1")));
    }
    writeFileSync(join(dir, "structure/model@min.c4"), "specification {\n  element actor { notation 'Person' style { shape person } }\n  element system { notation 'Software System' }\n}\n\nmodel {\n  user = actor 'User'\n  shop = system 'Shop'\n  user -> shop '下单'\n}\n\nviews {\n  view index {\n    include *\n  }\n}\n");
    const gen = await ssot(["gen", dir]);
    ok(gen.code === 0, `gen 为两个解释各生成 .gen：\n${gen.out}`);

    const all = await ssot(["check", dir, "--deadline", "0.001"]);
    ok(all.code === 3, `任一解释超过 --deadline 时 check 以 3 退出，实际 ${all.code}：\n${all.out}`);
    ok(all.out.includes("\n解释 full：INCOMPLETE 全量："), `超时的解释一行 INCOMPLETE：\n${all.out}`);
    ok(all.out.includes("\n解释 min：PASS 全量："), `没有超时的解释照常 PASS：\n${all.out}`);
    ok(/\nINCOMPLETE 全量（全部解释 full、min）：0 个错误，\d+ 个警告/.test(all.out), `汇总行是 INCOMPLETE 并标出全部解释：\n${all.out}`);
    const deadlines = all.out.split("\n").filter((l) => l.includes("[quint/resource.deadline]"));
    ok(deadlines.length > 0 && deadlines.every((l) => l.endsWith("（仅解释 full）")), `resource.deadline 只属于超时的解释：\n${deadlines.join("\n")}`);
    ok(!/^error /m.test(all.out), `没有 error 级诊断：\n${all.out}`);

    const [full, min] = await Promise.all([
      ssot(["check", dir, "--deadline", "0.001", "--reading", "full"]),
      ssot(["check", dir, "--deadline", "0.001", "--reading", "min"]),
    ]);
    ok(full.code === 3 && /\nINCOMPLETE 全量（解释 full）：/.test(full.out), `--reading full 同样以 3 退出：\n${full.out}`);
    ok(min.code === 0 && /\nPASS 全量（解释 min）：/.test(min.out), `--reading min 不受 full 超时影响：\n${min.out}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const verifyReadingEquals = (): Promise<Verdict> => guarded(readingEquals);

const untimed = (text: string): string => text.replace(/\d+ms/g, "0ms").replace(/"ms": [0-9.]+/g, '"ms": 0');

async function readingEquals(ok: Check): Promise<void> {
  const dir = twoReadings("equals");
  const root = realpathSync(mkdtempSync("/tmp/ssot-reading-equals-repo-"));
  const out = mkdtempSync("/tmp/ssot-reading-equals-out-");
  try {
    const repo = join(root, "design");
    seedReadings(repo);
    git(root, ["init", "-q"]);
    git(root, ["add", "-f", "."]);
    git(root, ["commit", "-qm", "baseline"]);
    const commands: readonly (readonly [string, (reading: readonly string[], suffix?: string) => readonly string[]])[] = [
      ["check", (r) => ["check", dir, ...r]],
      ["status", (r) => ["status", dir, ...r]],
      ["render", (r, s = "def") => ["render", dir, "--out", join(out, s), ...r]],
      ["serve", (r) => ["serve", dir, ...r]],
      ["eval", (r) => ["eval", dir, "shop_api", 'pre_place(mk_token("o"), 1)', ...r]],
      ["gherkin", (r) => ["gherkin", dir, "--json", ...r]],
      ["explain check", (r) => ["explain", "check", dir, "--json", ...r]],
      ["changes", (r) => ["changes", repo, "--base", "HEAD", ...r]],
    ];
    await Promise.all([
      ...commands.map(async ([name, build]) => {
        const [unknown, missing] = await Promise.all([
          ssot(build(["--reading=nope"], "nope")),
          ssot(build(["--reading="], "empty")),
        ]);
        ok(unknown.code === 2 && unknown.out.includes("--reading nope：") && unknown.out.includes("loose、strict"), `${name} --reading=nope 与 --reading nope 一样是用法错误并列出解释名：\n${unknown.out}`);
        ok(missing.code === 2 && missing.out.includes("loose、strict"), `${name} --reading= 是用法错误并列出解释名：\n${missing.out}`);
      }),
      ...commands.filter(([name]) => name !== "serve").map(async ([name, build]) => {
        const [spaced, inline] = await Promise.all([
          ssot(build(["--reading", "loose"], "spaced")),
          ssot(build(["--reading=loose"], "inline")),
        ]);
        ok(spaced.code === inline.code && untimed(spaced.stdout.replaceAll(join(out, "spaced"), out)) === untimed(inline.stdout.replaceAll(join(out, "inline"), out)), `${name} --reading=loose 与 --reading loose 等价：\n${spaced.out}\n----\n${inline.out}`);
        ok(!inline.out.includes("strict") || name === "changes", `${name} --reading=loose 只作用于 loose：\n${inline.out}`);
      }),
      (async () => {
        const twice = await ssot(["check", dir, "--reading=loose", "--reading", "strict"]);
        ok(twice.code === 2 && twice.out.includes("--reading 只能给一次"), `两种写法混着给两次是用法错误：\n${twice.out}`);
      })(),
    ]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(root, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
  }
}

export const verifyReadingPaths = (): Promise<Verdict> => guarded(readingPaths);

interface ExplainItem {
  readonly module: string;
  readonly key: string;
  readonly location: string | null;
}

async function readingPaths(ok: Check): Promise<void> {
  const dir = twoReadings("paths");
  try {
    writeFileSync(join(dir, "contract/orphan@loose.vdmsl"), "-- 孤儿契约。\nmodule orphan\nexports all\ndefinitions\nend orphan\n");
    writeFileSync(join(dir, "requirements.md"), "# 需求\n\n- REQ-1 下单金额必须大于一。\n  - 全部：结构\n");
    const api = readFileSync(join(dir, STRICT), "utf8");
    assert.ok(api.includes("\n  place(o : OrderId"));
    writeFileSync(join(dir, STRICT), api.replace("\n  place(o : OrderId", "\n  -- REQ-1\n  place(o : OrderId"));
    const all = await ssot(["check", dir]);
    const orphan = all.out.split("\n").find((l) => l.includes("没有对应的 #contract 元素")) ?? "";
    ok(orphan.includes("contract/orphan@loose.vdmsl 没有对应的 #contract 元素") && !all.out.includes("contract/orphan.vdmsl"), `消息里的相对路径还原为变体文件名：${orphan}`);
    const req = line(all.out, "带 REQ-1 编号注释，但 requirements.md");
    ok(req.includes("REQ-1：contract/shop.api@strict.vdmsl 的 shop_api.place") && !all.out.includes("contract/shop.api.vdmsl"), `requirement.answer 的消息指向变体文件：${req}`);

    rmSync(join(dir, "contract/orphan@loose.vdmsl"));
    const gen = await ssot(["gen", dir]);
    ok(gen.code === 0, `gen：\n${gen.out}`);
    const stale = join(dir, ".gen/contract@strict.qnt");
    writeFileSync(stale, `${readFileSync(stale, "utf8")}\n`);
    const fresh = await ssot(["check", dir, "--reading", "strict"]);
    ok(fresh.out.includes(".gen/contract@strict.qnt 与重新生成的结果不一致") && !fresh.out.includes(".gen/contract.qnt"), `gen.fresh 的消息指向变体文件：\n${fresh.out}`);

    const text = await ssot(["explain", "check", dir, "--reading", "strict"]);
    ok(text.out.includes("@ contract/shop.api@strict.vdmsl:") && !text.out.includes("contract/shop.api.vdmsl"), `explain check 的位置还原为变体文件：\n${text.out.slice(0, 600)}`);
    const json = JSON.parse((await ssot(["explain", "check", dir, "--reading", "strict", "--json"])).stdout) as { items: ExplainItem[] };
    const located = json.items.find((i) => i.module === "shop_api" && i.key === "module");
    ok(located?.location?.startsWith("contract/shop.api@strict.vdmsl:") === true, `explain check --json 的位置还原为变体文件：${JSON.stringify(located)}`);
    ok(!JSON.stringify(json).includes("contract/shop.api.vdmsl"), "explain check --json 没有留下物化视图里的路径");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function until(ready: () => boolean, ms: number, what: () => string): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ready()) return;
    await Bun.sleep(30);
  }
  assert.fail(`${ms} ms 内没有等到：${what()}`);
}

function collectStrings(value: unknown, into: string[]): void {
  if (typeof value === "string") into.push(value);
  else if (Array.isArray(value)) for (const item of value) collectStrings(item, into);
  else if (typeof value === "object" && value !== null) for (const item of Object.values(value)) collectStrings(item, into);
}

function pagePayload(html: string): string {
  const match = /<script type="application\/json" id="ssot-data">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(match !== null, "页面里没有 ssot-data 数据块");
  const strings: string[] = [];
  collectStrings(JSON.parse(match[1]!) as unknown, strings);
  return strings.join("\n");
}

export const verifyReadingServe = (): Promise<Verdict> => guarded(readingServe);

async function readingServe(ok: Check): Promise<void> {
  const root = realpathSync(mkdtempSync("/tmp/ssot-reading-serve-"));
  const project = join(root, "project");
  const design = join(project, "design");
  mkdirSync(design, { recursive: true });
  git(project, ["init", "-q"]);
  seedReadings(design);
  const server = startSsotServe([design, "--reading", "strict"]);
  const text = (): string => server.output();
  const redraws = (): number => {
    const exit = server.exitCode();
    if (exit !== null) assert.fail(`ssot serve 以 ${exit} 退出：\n${text()}`);
    return text().split("已重画：").length - 1;
  };
  let code: number | null = null;
  try {
    const usage = await ssot(["serve", design]);
    ok(usage.code === 2 && usage.out.includes("loose、strict"), `有解释时 serve 必须 --reading：\n${usage.out}`);
    await until(() => redraws() >= 1, 180_000, text);
    ok(text().includes("页面 html/ssot-design--strict，") && text().includes(`监视 ${design}`), `serve 的页面名带解释名并监视源设计：\n${text()}`);
    const page = join(project, ".artideck", "artifacts", "html", "ssot-design--strict", "index.html");
    ok(existsSync(page), `应当写出 ${page}`);
    ok(!existsSync(join(project, ".artideck", "artifacts", "html", "ssot-design")), "不写无解释的页面");
    const html = readFileSync(page, "utf8");
    const shown = pagePayload(html);
    ok(/amount\s*>\s*1\b/.test(shown) && !/amount\s*>\s*0\b/.test(shown), "页面数据里的契约是 strict 解释的 pre amount > 1，不含 loose 的 amount > 0");
    ok(html.includes("<title>SSoT · design @ strict</title>"), `页面标题是 SSoT · <名称> @ <解释>：${/<title>[^<]*<\/title>/.exec(html)?.[0] ?? "没有 <title>"}`);
    ok(html.includes("contract/shop.api@strict.vdmsl:") && !html.includes("contract/shop.api.vdmsl"), "页面里的诊断与讲解位置还原为 strict 变体源文件，不留物化视图里的路径");
    const before = redraws();
    writeFileSync(join(design, STRICT), readFileSync(join(design, STRICT), "utf8").replace("pre amount > 1", "pre amount > 2"));
    await until(() => redraws() > before, 120_000, text);
    ok(/amount\s*>\s*2\b/.test(pagePayload(readFileSync(page, "utf8"))), "源变体文件改动后重新物化并重画，页面数据里的契约变成 amount > 2");
  } finally {
    code = await server.stop("SIGINT");
    rmSync(root, { recursive: true, force: true });
  }
  ok(code === 0, `serve 收到 SIGINT 以 0 退出：\n${text()}`);
}
