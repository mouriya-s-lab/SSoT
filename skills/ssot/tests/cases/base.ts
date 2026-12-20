import { cpSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileLikeC4 } from "../../scripts/src/compile/likec4";
import { format } from "../../scripts/src/diag";
import { deploymentSlice } from "../../scripts/src/slices";
import { runSsot } from "../cli-exec";
import type { Baseline, FixtureMutation } from "../run";
import { scratchDir } from "../git-scratch";

const BASE_DESIGN = join(import.meta.dir, "..", "base");
const FAST = ["--samples", "5", "--steps", "12"] as const;
const MODEL = "structure/model.c4";
const GIT_ENV = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };

interface Verdict {
  readonly ok: boolean;
  readonly line: string;
}

export interface Verification {
  readonly id: string;
  readonly run: () => Promise<Verdict>;
}

type Expect = (cond: unknown, message: string, output?: string) => void;

async function verified(what: string, body: (ok: Expect) => Promise<void>): Promise<Verdict> {
  let checks = 0;
  const failures: string[] = [];
  const outputs = new Set<string>();
  const ok: Expect = (cond, message, output) => {
    if (cond) checks++;
    else {
      failures.push(message);
      if (output !== undefined) outputs.add(output);
    }
  };
  try {
    await body(ok);
  } catch (error) {
    failures.push(`异常：${error instanceof Error ? error.message : String(error)}`);
  }
  if (failures.length === 0) return { ok: true, line: `${checks} 项${what}断言通过` };
  return { ok: false, line: [...failures, ...[...outputs].map((o) => `--- 输出 ---\n${o}`)].join("\n") };
}

async function ssot(args: readonly string[]): Promise<{ readonly code: number; readonly out: string }> {
  const r = await runSsot(args);
  return { code: r.code, out: r.out };
}

function git(dir: string, args: readonly string[]): void {
  const r = Bun.spawnSync(["git", "-C", dir, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgSign=false", "-c", "gc.auto=0", "-c", "gc.autoDetach=false", "-c", "maintenance.auto=false", "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", ...args], { env: GIT_ENV });
  if (r.exitCode !== 0) throw new Error(`git ${args.join(" ")}：${r.stderr.toString()}`);
}

interface Repo {
  readonly root: string;
  readonly design: string;
}

function repo(prefix: string): Repo {
  const root = realpathSync(scratchDir(`ssot-basefix-${prefix}-`));
  const design = join(root, "design");
  cpSync(BASE_DESIGN, design, { recursive: true });
  git(root, ["init", "-q"]);
  git(root, ["config", "core.quotePath", "true"]);
  return { root, design };
}

function commit(r: Repo): void {
  git(r.root, ["add", "-f", "."]);
  git(r.root, ["commit", "-qm", "baseline"]);
}

function replaceIn(file: string, find: string, replace: string): void {
  const text = readFileSync(file, "utf8");
  if (!text.includes(find)) throw new Error(`${file} 里找不到 ${JSON.stringify(find)}`);
  writeFileSync(file, text.replace(find, replace));
}

const BASE_LINE = (scope: string, rest: string): string => `base 作用域 ${scope} 之外的改动：${rest}`;

async function verifyBaseNonAscii(): Promise<Verdict> {
  return verified("check --base 非 ASCII 文件名", async (ok) => {
    const r = repo("nonascii");
    try {
      renameSync(join(r.design, MODEL), join(r.design, "structure/模型.c4"));
      commit(r);
      replaceIn(join(r.design, "structure/模型.c4"), "technology 'Database'", "technology 'Modified DB'");
      mkdirSync(join(r.design, "notes"));
      writeFileSync(join(r.design, "notes/说明.txt"), "备注\n");
      const out = await ssot(["check", r.design, "--scope", "index", "--base", "HEAD", ...FAST]);
      const listed = out.out.split("\n").filter((l) => l.startsWith("base "));
      ok(out.code === 0, "非 ASCII 文件名不影响退出码", out.out);
      ok(out.out.includes(BASE_LINE("index", "structure/：元素 shop.ledger 改动 → 交给 ssot-write-level（scope shopLayer）")), "非 ASCII 的结构文件改动被识别并按结构比较归属", out.out);
      ok(out.out.includes(BASE_LINE("index", "notes/说明.txt：不是三种载体的文件 → 不属于任何切片")), "未跟踪的非 ASCII 文件按原文件名列出", out.out);
      ok(listed.length === 2, "<rev> 时的非 ASCII 结构文件也被读到，没有把全部元素报成新增", out.out);
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

const LEDGER_CHANGE = "structure/：元素 shop.ledger 改动 → 交给 ssot-write-level（scope shopLayer）";
const NO_CHANGE = "base HEAD 之后没有落在作用域 index 之外的改动";

async function regenerate(design: string): Promise<void> {
  const r = await ssot(["gen", design]);
  if (r.code !== 0) throw new Error(`ssot gen 失败：\n${r.out}`);
}

async function verifyBaseReadingStructure(): Promise<Verdict> {
  return verified("check --base 结构变体按解释比较", async (ok) => {
    const r = repo("structure");
    try {
      const strictFile = join(r.design, "structure/model@strict.c4");
      const looseFile = join(r.design, "structure/model@loose.c4");
      const original = readFileSync(join(r.design, MODEL), "utf8");
      renameSync(join(r.design, MODEL), strictFile);
      writeFileSync(looseFile, original);
      await regenerate(r.design);
      commit(r);
      replaceIn(looseFile, "technology 'Database'", "technology 'Modified DB'");
      await regenerate(r.design);
      const args = ["check", r.design, "--scope", "index", "--base", "HEAD", ...FAST];
      const [all, strict, loose] = await Promise.all([ssot(args), ssot([...args, "--reading", "strict"]), ssot([...args, "--reading", "loose"])]);
      ok(all.code === 0 && strict.code === 0 && loose.code === 0, "结构变体下 check --base 与没有变体时一样以 0 退出", `${all.out}\n${strict.out}\n${loose.out}`);
      ok(!all.out.includes("无法与 HEAD 比较结构"), "两个结构变体同在 <rev> 时按解释分别物化，不把变体混在一起编译", all.out);
      ok(all.out.includes(`${BASE_LINE("index", LEDGER_CHANGE)}（仅解释 loose）`), "只改 model@loose.c4：越界元素与归属的叶子照常报出，并标注仅解释 loose", all.out);
      ok(all.out.includes(`${NO_CHANGE}（仅解释 strict）`), "strict 的结构没有改动", all.out);
      ok(loose.out.includes(BASE_LINE("index", LEDGER_CHANGE)) && !loose.out.includes("（仅解释"), "--reading loose 报出同一处改动", loose.out);
      ok(strict.out.includes(NO_CHANGE) && !strict.out.includes("元素 shop.ledger 改动"), "--reading strict 比较 strict 的两侧，没有改动", strict.out);
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

const API = "contract/shop.api.vdmsl";
const LEDGER = "contract/shop.ledger.vdmsl";

function splitVariants(design: string, file: string): void {
  const text = readFileSync(join(design, file), "utf8");
  const dot = file.lastIndexOf(".");
  renameSync(join(design, file), join(design, `${file.slice(0, dot)}@strict${file.slice(dot)}`));
  writeFileSync(join(design, `${file.slice(0, dot)}@loose${file.slice(dot)}`), text);
}

async function verifyBaseReadingList(): Promise<Verdict> {
  return verified("check --base 清单按解释列出", async (ok) => {
    const r = repo("list");
    try {
      splitVariants(r.design, API);
      writeFileSync(join(r.design, "structure/model@strict.c4"), readFileSync(join(r.design, MODEL), "utf8"));
      await regenerate(r.design);
      commit(r);
      replaceIn(join(r.design, "contract/shop.api@loose.vdmsl"), "post true;", "post r = <Accepted>;");
      replaceIn(join(r.design, MODEL), "technology 'Database'", "technology 'Modified DB'");
      replaceIn(join(r.design, "structure/model@strict.c4"), "technology 'Job process'", "technology 'Modified Job'");
      await regenerate(r.design);
      const args = ["check", r.design, "--scope", "index", "--base", "HEAD", ...FAST];
      const [all, strict, loose] = await Promise.all([ssot(args), ssot([...args, "--reading", "strict"]), ssot([...args, "--reading", "loose"])]);
      const contract = BASE_LINE("index", "contract/shop.api@loose.vdmsl：契约模块 shop.api → 交给 ssot-write-contract（scope shop.api）");
      const ledger = BASE_LINE("index", "structure/：元素 shop.ledger 改动 → 交给 ssot-write-level（scope shopLayer）");
      const reports = BASE_LINE("index", "structure/：元素 shop.reports 改动 → 交给 ssot-write-level（scope shopLayer）");
      ok(all.code === 0 && strict.code === 0 && loose.code === 0, "check --base 只提示，三种调用都以 0 退出", `${all.out}\n${strict.out}\n${loose.out}`);
      ok(all.out.includes(`${contract}（仅解释 loose）`), "只存在于 loose 的契约变体改动标注仅解释 loose，而不是全部解释", all.out);
      ok(all.out.includes(`${ledger}（仅解释 loose）`), "基础结构文件的改动只对没有结构变体的 loose 可见", all.out);
      ok(all.out.includes(`${reports}（仅解释 strict）`), "结构变体的改动只对 strict 可见", all.out);
      ok(all.out.split("\n").filter((l) => l.startsWith("base ")).every((l) => !l.includes("（全部解释）")), "没有哪条越界改动在全部解释下可见", all.out);
      ok(strict.out.includes(reports) && !strict.out.includes("shop.api@loose") && !strict.out.includes("shop.ledger 改动"), "--reading strict 不列出只在 loose 可见的改动", strict.out);
      ok(loose.out.includes(contract) && loose.out.includes(ledger) && !loose.out.includes("shop.reports 改动"), "--reading loose 只列出 loose 下可见的改动", loose.out);
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

const T_SHOP = `-- 供 shop.ledger 使用的共享理论。
module t_shop
exports
  values MIN_AMT : nat
definitions
values
  MIN_AMT : nat = 1;
end t_shop
`;

async function verifyBaseReadingImporters(): Promise<Verdict> {
  return verified("check --base 删除模块的导入者按解释取 <rev> 时的变体", async (ok) => {
    const r = repo("importers");
    try {
      splitVariants(r.design, LEDGER);
      const strictLedger = join(r.design, "contract/shop.ledger@strict.vdmsl");
      const original = readFileSync(strictLedger, "utf8");
      mkdirSync(join(r.design, "theory"));
      writeFileSync(join(r.design, "theory/t_shop.vdmsl"), T_SHOP);
      replaceIn(strictLedger, "module shop_ledger\nexports", "module shop_ledger\nimports\n  from t_shop values MIN_AMT : nat renamed MIN_AMT\nexports");
      replaceIn(strictLedger, "pre o not in set dom entries and o not in set closed", "pre o not in set dom entries and o not in set closed and amount >= MIN_AMT");
      await regenerate(r.design);
      commit(r);
      rmSync(join(r.design, "theory/t_shop.vdmsl"));
      writeFileSync(strictLedger, original);
      await regenerate(r.design);
      const args = ["check", r.design, "--scope", "shopLayer", "--base", "HEAD", ...FAST];
      const [all, strict, loose] = await Promise.all([ssot(args), ssot([...args, "--reading", "strict"]), ssot([...args, "--reading", "loose"])]);
      const theory = BASE_LINE("shopLayer", "theory/t_shop.vdmsl：理论模块 t_shop → 交给 ssot-write-theory（scope t_shop）");
      ok(all.code === 0 && strict.code === 0 && loose.code === 0, "check --base 只提示，三种调用都以 0 退出", `${all.out}\n${strict.out}\n${loose.out}`);
      ok(strict.out.includes("base HEAD 之后没有落在作用域 shopLayer 之外的改动"), "strict 在 <rev> 时由 shop.ledger 导入 t_shop，删除它属于当前切片", strict.out);
      ok(loose.out.includes(theory), "loose 在 <rev> 时没有任何模块导入 t_shop，删除它越界；不能取 strict 变体的导入", loose.out);
      ok(all.out.includes(`${theory}（仅解释 loose）`), "两个解释的结论不同，标注仅解释 loose", all.out);
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

async function verifyBaseReadingView(): Promise<Verdict> {
  return verified("check --scope --base 视图只在部分解释存在", async (ok) => {
    const r = repo("view");
    try {
      splitVariants(r.design, API);
      commit(r);
      const strictLayer = readFileSync(join(r.design, MODEL), "utf8").replace("  view shopLayer of shop {", "  view strictLayer of shop {");
      writeFileSync(join(r.design, "structure/model@strict.c4"), strictLayer);
      await regenerate(r.design);
      const args = ["check", r.design, "--scope", "strictLayer", "--base", "HEAD", ...FAST];
      const [all, onlyStrict, onlyLoose] = await Promise.all([ssot(args), ssot([...args, "--reading", "strict"]), ssot([...args, "--reading", "loose"])]);
      ok(all.code === 0, "视图只在 strict 存在时，全部解释的检查不以 2 退出", all.out);
      ok(all.out.includes("info 解释 loose 没有 id 为 strictLayer 的元素视图，该解释未检查"), "说明 loose 没有这个视图而未检查", all.out);
      ok(all.out.includes("（已检查解释 strict；未检查 loose）"), "结论行写明已检查与未检查的解释", all.out);
      ok(all.out.includes(`${BASE_LINE("strictLayer", "structure/：视图 shopLayer → 交给 ssot-write-level（scope shopLayer）")}（仅解释 strict）`), "strict 的 base 清单照常给出，标注仅解释 strict", all.out);
      ok(onlyStrict.code === 0 && onlyStrict.out.includes("PASS 作用域 strictLayer（"), "--reading strict 检查这个视图", onlyStrict.out);
      ok(onlyLoose.code === 2 && onlyLoose.out.includes("没有 id 为 strictLayer 的元素视图（解释 loose）"), "指定的解释里没有这个视图仍是用法错误", onlyLoose.out);
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

type RenameDetection = "true" | "false";

const RENAME_DETECTIONS: readonly RenameDetection[] = ["true", "false"];

async function checkBase(r: Repo, scope: string, renames: RenameDetection): Promise<{ readonly code: number; readonly out: string; readonly listed: readonly string[] }> {
  git(r.root, ["config", "diff.renames", renames]);
  const run = await ssot(["check", r.design, "--scope", scope, "--base", "HEAD", ...FAST]);
  return { ...run, listed: run.out.split("\n").filter((l) => l.startsWith("base ")) };
}

const LEGACY_API = "contract/legacy.api.vdmsl";

async function verifyBaseRenameContract(): Promise<Verdict> {
  return verified("check --base 契约文件改名", async (ok) => {
    const r = repo("rename-contract");
    try {
      renameSync(join(r.design, API), join(r.design, LEGACY_API));
      commit(r);
      git(r.root, ["mv", `design/${LEGACY_API}`, `design/${API}`]);
      const legacy = BASE_LINE("shopLayer", `${LEGACY_API}：契约模块 legacy.api → 交给 ssot-write-contract（scope legacy.api）`);
      for (const renames of RENAME_DETECTIONS) {
        const run = await checkBase(r, "shopLayer", renames);
        ok(run.code === 0, `diff.renames=${renames}：check --base 只提示，以 0 退出`, run.out);
        ok(run.listed.length === 1 && run.listed[0] === legacy, `diff.renames=${renames}：改名的源路径按 <rev> 时的契约模块归属列为越界，视图内的目的路径不列出`, run.out);
      }
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

const AUDIT = `-- 审计留痕。
module audit
exports
  types struct Mark
definitions
types
  Mark = <Done>;
end audit
`;

const LEDGER_FLOW = `module ledger_flow {
  import shop_ledger as L from "../.gen/contract"
  pure def amountOf(l: L::Ledger, o: str): int = l.entries.get(o)
}
`;

const AUDIT_FLOW = `module audit_flow {
  import shop_ledger as L from "../.gen/contract"
  import audit as U from "../.gen/contract"
  pure def amountOf(l: L::Ledger, o: str): int = l.entries.get(o)
  pure def marked(m: U::Mark): bool = true
}
`;

async function verifyBaseRenameBehavior(): Promise<Verdict> {
  return verified("check --base 行为文件改名移入视图", async (ok) => {
    const r = repo("rename-behavior");
    try {
      replaceIn(join(r.design, MODEL), "  user = actor 'User'\n", "  user = actor 'User'\n\n  audit = system 'Audit' {\n    #contract\n    description '审计留痕'\n  }\n");
      writeFileSync(join(r.design, "contract/audit.vdmsl"), AUDIT);
      writeFileSync(join(r.design, "behavior/ledger_flow.qnt"), LEDGER_FLOW);
      await regenerate(r.design);
      commit(r);
      git(r.root, ["mv", "design/behavior/ledger_flow.qnt", "design/behavior/audit_flow.qnt"]);
      writeFileSync(join(r.design, "behavior/audit_flow.qnt"), AUDIT_FLOW);
      const ledgerFlow = BASE_LINE("index", "behavior/ledger_flow.qnt：行为模块 ledger_flow → 交给 ssot-write-behavior（scope ledger_flow）");
      for (const renames of RENAME_DETECTIONS) {
        const run = await checkBase(r, "index", renames);
        ok(run.code === 0, `diff.renames=${renames}：check --base 只提示，以 0 退出`, run.out);
        ok(run.listed.length === 1 && run.listed[0] === ledgerFlow, `diff.renames=${renames}：改名的源路径按 <rev> 时引用的视图外契约归属列为越界，引用视图内 audit 的目的路径不列出`, run.out);
      }
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

async function verifyBaseRenameInside(): Promise<Verdict> {
  return verified("check --base 视图内的改名", async (ok) => {
    const r = repo("rename-inside");
    try {
      commit(r);
      git(r.root, ["mv", "design/behavior/flow.qnt", "design/behavior/flow2.qnt"]);
      replaceIn(join(r.design, "behavior/flow2.qnt"), "module flow {", "module flow2 {");
      for (const renames of RENAME_DETECTIONS) {
        const run = await checkBase(r, "shopLayer", renames);
        ok(run.code === 0, `diff.renames=${renames}：check --base 只提示，以 0 退出`, run.out);
        ok(run.listed.length === 1 && run.listed[0] === "base HEAD 之后没有落在作用域 shopLayer 之外的改动", `diff.renames=${renames}：源路径与目的路径都按引用的视图内契约归属，没有越界改动`, run.out);
      }
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

async function verifyDeploymentSourceOrder(): Promise<Verdict> {
  return verified("部署节点归属取源码中第一个画出祖先的视图", async (ok) => {
    const r = repo("source-order");
    try {
      replaceIn(join(r.design, MODEL), "    instanceOf shop.api", "    host subnet\n    instanceOf shop.api");
      replaceIn(join(r.design, MODEL), "  deployment view deployed {\n    include coreNet.**", "  deployment view zFirst { include coreNet }\n  deployment view deployed {\n    include coreNet");
      const c4 = await compileLikeC4(join(r.design, "structure"));
      if (c4.kind !== "ok") throw new Error(c4.diagnostics.map(format).join("\n"));
      for (const views of [c4.structure.views, [...c4.structure.views].reverse()]) {
        const { scope } = deploymentSlice({ ...c4.structure, views }, "coreNet.subnet");
        ok(scope === "zFirst", `视图列表次序为 ${views.map((v) => v.id).join(", ")} 时 coreNet.subnet 归属 ${scope}，应为源码中第一个画出 coreNet 的 zFirst`);
      }
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

export const verifications: readonly Verification[] = [
  { id: "base-deployment-source-order", run: verifyDeploymentSourceOrder },
  { id: "base-non-ascii", run: verifyBaseNonAscii },
  { id: "base-reading-structure", run: verifyBaseReadingStructure },
  { id: "base-reading-list", run: verifyBaseReadingList },
  { id: "base-reading-importers", run: verifyBaseReadingImporters },
  { id: "base-reading-view", run: verifyBaseReadingView },
  { id: "base-rename-contract", run: verifyBaseRenameContract },
  { id: "base-rename-behavior", run: verifyBaseRenameBehavior },
  { id: "base-rename-inside", run: verifyBaseRenameInside },
];

const index = { args: ["--scope", "index", "--base", "HEAD"], expect: "-", expectPass: true, regen: false };
const base: Baseline = { design: "base", committed: [], removed: [] };
const example: Baseline = { design: "example", committed: [], removed: [] };
const helper = { file: "behavior/extra.qnt", find: null, replace: 'module extra {\n  import shop_ledger as L from "../.gen/contract"\n  pure def amountOf(l: L::Ledger, o: str): int = l.entries.get(o)\n}\n' };
const extra: Baseline = { design: "base", committed: [helper], removed: ["behavior/extra.qnt"] };
const model = (find: string, replace: string) => ({ file: "structure/model.c4", find, replace });
const checkout = (find: string, replace: string) => ({ file: "structure/checkout.c4", find, replace });
const zone: Baseline = { design: "base", committed: [model("  deploymentNode host\n", "  deploymentNode host\n  deploymentNode zone\n")], removed: [] };
const namedInstance: Baseline = { design: "example", committed: [checkout("    instanceOf checkout.ledger\n", "    db = instanceOf checkout.ledger\n")], removed: [] };
const CORE_NET_CHANGED = "部署节点 coreNet 改动 → 交给 ssot-write-deploy（scope deployed）";

export const mutations: readonly FixtureMutation[] = [
  {
    ...index, baseline: base, id: "base-element", description: "越界元素的技术与图标分别归属容器层",
    edits: [model("technology 'Database'", "technology 'Modified DB'"), model("technology 'Job process'", "technology 'Job process'\n      style { icon tech:postgresql }")],
    outputIncludes: ["元素 shop.ledger 改动 → 交给 ssot-write-level（scope shopLayer）", "元素 shop.reports 改动 → 交给 ssot-write-level（scope shopLayer）"],
    outputExcludes: ["部署实例"],
  },
  {
    ...index, baseline: example, id: "base-view", description: "逻辑视图标题和部署视图描述分别提示其归属",
    edits: [checkout("title 'checkout 容器图'", "title '运行单元'"), checkout("description 'checkout 的容器运行在哪些网络节点上，信任边界在哪里'", "description '网络节点与信任边界'")],
    outputIncludes: ["视图 checkoutView → 交给 ssot-write-level（scope checkoutView）", "视图 deployed → 交给 ssot-write-deploy（scope deployed）"],
  },
  {
    ...index, baseline: example, id: "base-deployment", description: "部署节点描述、标签删除与实例修改均归属部署视图",
    edits: [checkout("运行订单服务与账本数据库的核心内网", "核心网络"), checkout("    #untrusted\n", ""), checkout("instanceOf checkout.ledger", "instanceOf checkout.ledger { description '账本副本' }")],
    outputIncludes: ["部署节点 coreNet 改动 → 交给 ssot-write-deploy（scope deployed）", "部署节点 partnerNet 改动 → 交给 ssot-write-deploy（scope deployed）", "部署实例 coreNet.ledger 改动 → 交给 ssot-write-deploy（scope deployed）"],
  },
  {
    ...index, baseline: example, id: "base-view-description", description: "只改逻辑视图描述也提示视图归属",
    edits: [checkout("description 'checkout 由哪些运行单元组成，它们之间以及与外部怎样调用'", "description '运行单元及其调用'")],
    outputIncludes: ["视图 checkoutView → 交给 ssot-write-level（scope checkoutView）"],
  },
  {
    ...index, baseline: base, id: "base-deployment-title", description: "只改部署节点标题也提示部署视图归属",
    edits: [model("host coreNet 'Core network'", "host coreNet 'Core VPC'")],
    outputIncludes: [CORE_NET_CHANGED],
  },
  {
    ...index, baseline: base, id: "base-deployment-icon", description: "只改部署节点图标也提示部署视图归属",
    edits: [model("    description '运行 API 与账本数据库的核心内网'\n", "    description '运行 API 与账本数据库的核心内网'\n    style { icon tech:postgresql }\n")],
    outputIncludes: [CORE_NET_CHANGED],
  },
  {
    ...index, baseline: zone, id: "base-deployment-kind", description: "只改部署节点种类也提示部署视图归属",
    edits: [model("host coreNet 'Core network'", "zone coreNet 'Core network'")],
    outputIncludes: [CORE_NET_CHANGED],
  },
  {
    ...index, baseline: base, id: "base-deployment-instance-tag", description: "只给部署实例加标签也提示部署视图归属",
    edits: [model("    instanceOf shop.api\n", "    instanceOf shop.api {\n      #external\n    }\n")],
    outputIncludes: ["部署实例 coreNet.api 改动 → 交给 ssot-write-deploy（scope deployed）"],
  },
  {
    ...index, baseline: namedInstance, id: "base-deployment-instance-element", description: "显式命名的部署实例只换所指元素也提示部署视图归属",
    edits: [checkout("    db = instanceOf checkout.ledger\n", "    db = instanceOf checkout.service\n")],
    outputIncludes: ["部署实例 coreNet.db 改动 → 交给 ssot-write-deploy（scope deployed）"],
  },
  {
    ...index, baseline: base, id: "base-deployment-move", description: "未显示的节点与实例用部署根路径兜底，删除的实例用旧视图定位",
    edits: [model("    instanceOf shop.ledger\n", ""), model("deployment {", "deployment {\n  host archive { instanceOf shop.ledger }")],
    outputIncludes: ["部署节点 archive 新增 → 交给 ssot-write-deploy（scope archive）", "部署实例 archive.ledger 新增 → 交给 ssot-write-deploy（scope archive）", "部署实例 coreNet.ledger 删除 → 交给 ssot-write-deploy（scope deployed）"],
  },
  {
    ...index, baseline: base, id: "base-deployment-owner", description: "未画出的子节点归属最近祖先；多个视图画出祖先时取源码中第一个",
    edits: [model("    instanceOf shop.api", "    host subnet\n    instanceOf shop.api"), model("  deployment view deployed {\n    include coreNet.**", "  deployment view zFirst { include coreNet }\n  deployment view deployed {\n    include coreNet")],
    outputIncludes: ["部署节点 coreNet.subnet 新增 → 交给 ssot-write-deploy（scope zFirst）"],
  },
  {
    ...index, baseline: example, id: "base-in-scope", description: "当前视图的标题、节点技术均不越界，不重复报告继承该技术的部署实例",
    edits: [checkout("    #external", "    #external\n    technology 'Payment service'"), checkout("title 'checkout 系统上下文'", "title '支付上下文'")],
    outputIncludes: ["base HEAD 之后没有落在作用域 index 之外的改动"],
  },
  {
    ...index, args: ["--scope", "shopLayer", "--base", "HEAD"], baseline: extra, id: "base-behavior-deleted-inside", description: "删除的行为文件按 <rev> 时引用的契约模块归属，属于当前切片时不越界",
    edits: [],
    outputIncludes: ["base HEAD 之后没有落在作用域 shopLayer 之外的改动"],
  },
  {
    ...index, args: ["--scope", "shopLayer", "--base", "HEAD"], baseline: base, id: "base-behavior-typed-inside", description: "新增的辅助行为文件只在类型标注里引用 shop_ledger，编译后按它归属，属于当前切片时不越界",
    edits: [helper],
    outputIncludes: ["base HEAD 之后没有落在作用域 shopLayer 之外的改动"],
  },
  {
    ...index, baseline: extra, id: "base-behavior-deleted-outside", description: "删除的行为文件引用的契约模块不在当前切片时仍列出",
    edits: [],
    outputIncludes: ["base 作用域 index 之外的改动：behavior/extra.qnt：行为模块 extra → 交给 ssot-write-behavior（scope extra）"],
  },
];
