import { cpSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileLikeC4 } from "../../scripts/src/compile/likec4";
import { format } from "../../scripts/src/diag";
import { deploymentSlice } from "../../scripts/src/slices";
import { runSsot } from "../cli-exec";
import type { Baseline, FixtureMutation } from "../run";
import { scratchDir } from "../git-scratch";
import { repeatedChild, splitShop } from "./structure";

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

const GUARD_PREFIX = (path: string): string => `guard: out-of-view change since HEAD: ${path} (`;
const DELEGATE = (skill: string, target: string): string => `-> delegate to ${skill} (target: ${target})`;
const outOfViewLines = (out: string): readonly string[] => out.split("\n").filter((l) => l.startsWith("guard: out-of-view change since"));
const hasGuard = (
  out: string,
  path: string,
  whatNeedle: string,
  owner: { readonly skill: string; readonly target: string } | null,
  suffix?: string,
): boolean =>
  outOfViewLines(out).some(
    (l) =>
      l.startsWith(GUARD_PREFIX(path)) &&
      l.includes(whatNeedle) &&
      l.includes(owner ? DELEGATE(owner.skill, owner.target) : "-> unassigned") &&
      (suffix === undefined || l.includes(suffix)),
  );
const hasNoOutOfView = (out: string, suffix?: string): boolean =>
  out
    .split("\n")
    .filter((l) => l.startsWith("guard:") && !l.startsWith("guard: out-of-view change since"))
    .some((l) => suffix === undefined || l.includes(suffix));

async function verifyBaseNonAscii(): Promise<Verdict> {
  return verified("check --guard-base non-ASCII filenames", async (ok) => {
    const r = repo("nonascii");
    try {
      renameSync(join(r.design, MODEL), join(r.design, "structure/模型.c4"));
      commit(r);
      replaceIn(join(r.design, "structure/模型.c4"), "technology 'Database'", "technology 'Modified DB'");
      mkdirSync(join(r.design, "notes"));
      writeFileSync(join(r.design, "notes/说明.txt"), "备注\n");
      const out = await ssot(["check", r.design, "--view", "index", "--guard-base", "HEAD", ...FAST]);
      const listed = outOfViewLines(out.out);
      ok(out.code === 0, "non-ASCII filenames do not affect exit code", out.out);
      ok(hasGuard(out.out, "structure/", "shop.ledger", { skill: "ssot-write-level", target: "shopLayer" }), "non-ASCII structure change is detected and routed via structure diff", out.out);
      ok(hasGuard(out.out, "notes/说明.txt", "", null), "untracked non-ASCII file is listed verbatim as unassigned", out.out);
      ok(listed.length === 2, "non-ASCII structure file at <rev> is read without reporting all elements as added", out.out);
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

async function regenerate(design: string): Promise<void> {
  const r = await ssot(["gen", design]);
  if (r.code !== 0) throw new Error(`ssot gen failed:\n${r.out}`);
}

async function verifyBaseReadingStructure(): Promise<Verdict> {
  return verified("check --guard-base compares structure variants per precisification", async (ok) => {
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
      const args = ["check", r.design, "--view", "index", "--guard-base", "HEAD", ...FAST];
      const [all, strict, loose] = await Promise.all([ssot(args), ssot([...args, "--precisification", "strict"]), ssot([...args, "--prec", "loose"])]);
      ok(all.code === 0 && strict.code === 0 && loose.code === 0, "check --guard-base exits 0 with structure variants", `${all.out}\n${strict.out}\n${loose.out}`);
      ok(hasGuard(all.out, "structure/", "shop.ledger", { skill: "ssot-write-level", target: "shopLayer" }, "loose"), "editing model@loose.c4 reports out-of-view change for loose only", all.out);
      ok(!hasGuard(all.out, "structure/", "shop.ledger", { skill: "ssot-write-level", target: "shopLayer" }, "strict"), "strict does not inherit loose structure change", all.out);
      ok(hasNoOutOfView(all.out, "strict"), "strict reports no out-of-view changes", all.out);
      ok(hasGuard(loose.out, "structure/", "shop.ledger", { skill: "ssot-write-level", target: "shopLayer" }) && !loose.out.includes("strict"), "--prec loose reports the change without strict", loose.out);
      ok(hasNoOutOfView(strict.out) && outOfViewLines(strict.out).length === 0, "--precisification strict reports no out-of-view changes", strict.out);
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
  return verified("check --guard-base lists changes per precisification", async (ok) => {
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
      const args = ["check", r.design, "--view", "index", "--guard-base", "HEAD", ...FAST];
      const [all, strict, loose] = await Promise.all([ssot(args), ssot([...args, "--precisification", "strict"]), ssot([...args, "--precisification", "loose"])]);
      ok(all.code === 0 && strict.code === 0 && loose.code === 0, "check --guard-base exits 0 in all modes", `${all.out}\n${strict.out}\n${loose.out}`);
      ok(hasGuard(all.out, "contract/shop.api@loose.vdmsl", "shop.api", { skill: "ssot-write-contract", target: "shop.api" }, "loose"), "loose-only contract variant change is annotated for loose", all.out);
      ok(hasGuard(all.out, "structure/", "shop.ledger", { skill: "ssot-write-level", target: "shopLayer" }, "loose"), "base structure change is visible only to loose", all.out);
      ok(hasGuard(all.out, "structure/", "shop.reports", { skill: "ssot-write-level", target: "shopLayer" }, "strict"), "strict structure variant change is visible only to strict", all.out);
      ok(outOfViewLines(all.out).every((l) => !l.includes("all precisifications") && !l.includes("全部解释")), "no out-of-view change is shared across all precisifications", all.out);
      ok(hasGuard(strict.out, "structure/", "shop.reports", { skill: "ssot-write-level", target: "shopLayer" }) && !strict.out.includes("shop.api@loose") && !strict.out.includes("shop.ledger"), "--precisification strict omits loose-only changes", strict.out);
      ok(hasGuard(loose.out, "contract/shop.api@loose.vdmsl", "shop.api", { skill: "ssot-write-contract", target: "shop.api" }) && hasGuard(loose.out, "structure/", "shop.ledger", { skill: "ssot-write-level", target: "shopLayer" }) && !loose.out.includes("shop.reports"), "--precisification loose lists only loose-visible changes", loose.out);
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

const T_SHOP = `-- Shared theory imported by shop.ledger.
module t_shop
exports
  values MIN_AMT : nat
definitions
values
  MIN_AMT : nat = 1;
end t_shop
`;

async function verifyBaseReadingImporters(): Promise<Verdict> {
  return verified("check --guard-base resolves deleted theory importers per precisification at <rev>", async (ok) => {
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
      const args = ["check", r.design, "--view", "shopLayer", "--guard-base", "HEAD", ...FAST];
      const [all, strict, loose] = await Promise.all([ssot(args), ssot([...args, "--precisification", "strict"]), ssot([...args, "--precisification", "loose"])]);
      ok(all.code === 0 && strict.code === 0 && loose.code === 0, "check --guard-base exits 0 in all modes", `${all.out}\n${strict.out}\n${loose.out}`);
      ok(hasNoOutOfView(strict.out) && outOfViewLines(strict.out).length === 0, "strict imported t_shop at <rev>, so deletion stays inside shopLayer", strict.out);
      ok(hasGuard(loose.out, "theory/t_shop.vdmsl", "t_shop", { skill: "ssot-write-theory", target: "t_shop" }), "loose did not import t_shop at <rev>, so deletion is out-of-view", loose.out);
      ok(hasGuard(all.out, "theory/t_shop.vdmsl", "t_shop", { skill: "ssot-write-theory", target: "t_shop" }, "loose"), "combined output annotates deletion for loose", all.out);
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

async function verifyBaseReadingView(): Promise<Verdict> {
  return verified("check --view --guard-base when view exists in only a subset of precisifications", async (ok) => {
    const r = repo("view");
    try {
      splitVariants(r.design, API);
      commit(r);
      const strictLayer = readFileSync(join(r.design, MODEL), "utf8").replace("  view shopLayer of shop {", "  view strictLayer of shop {");
      writeFileSync(join(r.design, "structure/model@strict.c4"), strictLayer);
      await regenerate(r.design);
      const args = ["check", r.design, "--view", "strictLayer", "--guard-base", "HEAD", ...FAST];
      const [all, onlyStrict, onlyLoose] = await Promise.all([ssot(args), ssot([...args, "--precisification", "strict"]), ssot([...args, "--precisification", "loose"])]);
      ok(all.code === 0, "checking all precisifications exits 0 when view exists in strict", all.out);
      ok(all.out.includes("loose") && all.out.includes("strictLayer"), "output notes that loose lacks strictLayer", all.out);
      ok(hasGuard(all.out, "structure/", "shopLayer", { skill: "ssot-write-level", target: "shopLayer" }, "strict"), "strict guard line is reported with strict annotation", all.out);
      ok(onlyStrict.code === 0 && onlyStrict.out.includes("PASS") && onlyStrict.out.includes("strictLayer"), "--precisification strict checks strictLayer", onlyStrict.out);
      ok(onlyLoose.code === 2 && onlyLoose.out.includes("strictLayer") && onlyLoose.out.includes("loose"), "--precisification loose exits 2 for unknown view strictLayer", onlyLoose.out);
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

type RenameDetection = "true" | "false";

const RENAME_DETECTIONS: readonly RenameDetection[] = ["true", "false"];

async function checkBase(r: Repo, view: string, renames: RenameDetection): Promise<{ readonly code: number; readonly out: string; readonly listed: readonly string[] }> {
  git(r.root, ["config", "diff.renames", renames]);
  const run = await ssot(["check", r.design, "--view", view, "--guard-base", "HEAD", ...FAST]);
  return { ...run, listed: outOfViewLines(run.out) };
}

const LEGACY_API = "contract/legacy.api.vdmsl";

async function verifyBaseRenameContract(): Promise<Verdict> {
  return verified("check --guard-base contract rename", async (ok) => {
    const r = repo("rename-contract");
    try {
      renameSync(join(r.design, API), join(r.design, LEGACY_API));
      commit(r);
      git(r.root, ["mv", `design/${LEGACY_API}`, `design/${API}`]);
      for (const renames of RENAME_DETECTIONS) {
        const run = await checkBase(r, "shopLayer", renames);
        ok(run.code === 0, `diff.renames=${renames}: check --guard-base exits 0`, run.out);
        ok(run.listed.length === 1 && hasGuard(run.out, LEGACY_API, "legacy.api", { skill: "ssot-write-contract", target: "legacy.api" }), `diff.renames=${renames}: renamed source path is listed as out-of-view contract`, run.out);
      }
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

const AUDIT = `-- Audit trail.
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
  return verified("check --guard-base behavior rename into view", async (ok) => {
    const r = repo("rename-behavior");
    try {
      replaceIn(join(r.design, MODEL), "  user = actor 'User'\n", "  user = actor 'User'\n\n  audit = system 'Audit' {\n    #contract\n    description '审计留痕'\n  }\n");
      writeFileSync(join(r.design, "contract/audit.vdmsl"), AUDIT);
      writeFileSync(join(r.design, "behavior/ledger_flow.qnt"), LEDGER_FLOW);
      await regenerate(r.design);
      commit(r);
      git(r.root, ["mv", "design/behavior/ledger_flow.qnt", "design/behavior/audit_flow.qnt"]);
      writeFileSync(join(r.design, "behavior/audit_flow.qnt"), AUDIT_FLOW);
      for (const renames of RENAME_DETECTIONS) {
        const run = await checkBase(r, "index", renames);
        ok(run.code === 0, `diff.renames=${renames}: check --guard-base exits 0`, run.out);
        ok(run.listed.length === 1 && hasGuard(run.out, "behavior/ledger_flow.qnt", "ledger_flow", { skill: "ssot-write-behavior", target: "ledger_flow" }), `diff.renames=${renames}: old behavior path referencing out-of-view contract is listed`, run.out);
      }
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

async function verifyBaseRenameInside(): Promise<Verdict> {
  return verified("check --guard-base rename inside view", async (ok) => {
    const r = repo("rename-inside");
    try {
      commit(r);
      git(r.root, ["mv", "design/behavior/flow.qnt", "design/behavior/flow2.qnt"]);
      replaceIn(join(r.design, "behavior/flow2.qnt"), "module flow {", "module flow2 {");
      for (const renames of RENAME_DETECTIONS) {
        const run = await checkBase(r, "shopLayer", renames);
        ok(run.code === 0, `diff.renames=${renames}: check --guard-base exits 0`, run.out);
        ok(run.listed.length === 0 && hasNoOutOfView(run.out), `diff.renames=${renames}: in-view behavior rename reports no out-of-view changes`, run.out);
      }
    } finally {
      rmSync(r.root, { recursive: true, force: true });
    }
  });
}

async function verifyDeploymentSourceOrder(): Promise<Verdict> {
  return verified("deploymentSlice picks first view in source order drawing an ancestor", async (ok) => {
    const r = repo("source-order");
    try {
      replaceIn(join(r.design, MODEL), "    instanceOf shop.api", "    host subnet\n    instanceOf shop.api");
      replaceIn(join(r.design, MODEL), "  deployment view deployed {\n    include coreNet.**", "  deployment view zFirst { include coreNet }\n  deployment view deployed {\n    include coreNet");
      const c4 = await compileLikeC4(join(r.design, "structure"));
      if (c4.kind !== "ok") throw new Error(c4.diagnostics.map(format).join("\n"));
      for (const views of [c4.structure.views, [...c4.structure.views].reverse()]) {
        const { target } = deploymentSlice({ ...c4.structure, views }, "coreNet.subnet");
        ok(target === "zFirst", `views order ${views.map((v) => v.id).join(", ")} routed coreNet.subnet to ${target}, expected zFirst`);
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

const index = { args: ["--view", "index", "--guard-base", "HEAD"], expect: "-", expectPass: true, regen: false };
const base: Baseline = { design: "base", committed: [], removed: [] };
const example: Baseline = { design: "example", committed: [], removed: [] };
const helper = { file: "behavior/extra.qnt", find: null, replace: 'module extra {\n  import shop_ledger as L from "../.gen/contract"\n  pure def amountOf(l: L::Ledger, o: str): int = l.entries.get(o)\n}\n' };
const extra: Baseline = { design: "base", committed: [helper], removed: ["behavior/extra.qnt"] };
const model = (find: string, replace: string) => ({ file: "structure/model.c4", find, replace });
const checkout = (find: string, replace: string) => ({ file: "structure/checkout.c4", find, replace });
const zone: Baseline = { design: "base", committed: [model("  deploymentNode host\n", "  deploymentNode host\n  deploymentNode zone\n")], removed: [] };
const namedInstance: Baseline = { design: "example", committed: [checkout("    instanceOf checkout.ledger\n", "    db = instanceOf checkout.ledger\n")], removed: [] };
const severalViews: Baseline = { design: "base", committed: [splitShop], removed: [] };
const DEPLOY_TARGET = "-> delegate to ssot-write-deploy (target: deployed)";

export const mutations: readonly FixtureMutation[] = [
  {
    ...index, args: ["--view", "shopAudit", "--guard-base", "HEAD"], baseline: severalViews, id: "base-several-views", description: "element and relation shown only by a sibling view of the same parent route to that sibling view", regen: true,
    edits: [model("technology 'Database'", "technology 'Modified DB'"), model("api -> ledger '记下订单金额'", "api -> ledger '记下金额'"), model("technology 'Job process'", "technology 'Modified Job'")],
    outputIncludes: ["element shop.ledger modified", "relation shop.api -> shop.ledger added or modified", "-> delegate to ssot-write-level (target: shopOrders)"],
    outputExcludes: ["(target: shopAudit)", "element shop.reports modified"],
  },
  {
    ...index, args: ["--view", "shopAudit", "--guard-base", "HEAD"], baseline: { design: "base", committed: [repeatedChild], removed: [] }, id: "base-several-views-drawn", description: "relation whose ends both views show belongs to the sibling view that draws it", regen: true,
    edits: [model("api -> ledger '记下订单金额'", "api -> ledger '记下金额'")],
    outputIncludes: ["relation shop.api -> shop.ledger added or modified", "-> delegate to ssot-write-level (target: shopOrders)"],
  },
  {
    ...index, baseline: base, id: "base-element", description: "out-of-view element technology and icon edits route to container level",
    edits: [model("technology 'Database'", "technology 'Modified DB'"), model("technology 'Job process'", "technology 'Job process'\n      style { icon tech:postgresql }")],
    outputIncludes: ["guard: out-of-view change since HEAD: structure/ (", "shop.ledger", "shop.reports", "-> delegate to ssot-write-level (target: shopLayer)"],
    outputExcludes: ["ssot-write-deploy"],
  },
  {
    ...index, baseline: example, id: "base-view", description: "logical view title and deployment view description route to respective skills",
    edits: [checkout("title 'checkout 容器图'", "title '运行单元'"), checkout("description 'checkout 的容器运行在哪些网络节点上，信任边界在哪里'", "description '网络节点与信任边界'")],
    outputIncludes: ["checkoutView", "-> delegate to ssot-write-level (target: checkoutView)", "deployed", DEPLOY_TARGET],
  },
  {
    ...index, baseline: example, id: "base-deployment", description: "deployment node description, tag removal and instance edit route to ssot-write-deploy",
    edits: [checkout("运行订单服务与账本数据库的核心内网", "核心网络"), checkout("    #untrusted\n", ""), checkout("instanceOf checkout.ledger", "instanceOf checkout.ledger { description '账本副本' }")],
    outputIncludes: ["coreNet", "partnerNet", "coreNet.ledger", DEPLOY_TARGET],
  },
  {
    ...index, baseline: example, id: "base-view-description", description: "editing logical view description routes to ssot-write-level",
    edits: [checkout("description 'checkout 由哪些运行单元组成，它们之间以及与外部怎样调用'", "description '运行单元及其调用'")],
    outputIncludes: ["checkoutView", "-> delegate to ssot-write-level (target: checkoutView)"],
  },
  {
    ...index, baseline: base, id: "base-deployment-title", description: "editing deployment node title routes to ssot-write-deploy",
    edits: [model("host coreNet 'Core network'", "host coreNet 'Core VPC'")],
    outputIncludes: ["coreNet", DEPLOY_TARGET],
  },
  {
    ...index, baseline: base, id: "base-deployment-icon", description: "editing deployment node icon routes to ssot-write-deploy",
    edits: [model("    description '运行 API 与账本数据库的核心内网'\n", "    description '运行 API 与账本数据库的核心内网'\n    style { icon tech:postgresql }\n")],
    outputIncludes: ["coreNet", DEPLOY_TARGET],
  },
  {
    ...index, baseline: zone, id: "base-deployment-kind", description: "editing deployment node kind routes to ssot-write-deploy",
    edits: [model("host coreNet 'Core network'", "zone coreNet 'Core network'")],
    outputIncludes: ["coreNet", DEPLOY_TARGET],
  },
  {
    ...index, baseline: base, id: "base-deployment-instance-tag", description: "adding tag to deployment instance routes to ssot-write-deploy",
    edits: [model("    instanceOf shop.api\n", "    instanceOf shop.api {\n      #external\n    }\n")],
    outputIncludes: ["coreNet.api", DEPLOY_TARGET],
  },
  {
    ...index, baseline: namedInstance, id: "base-deployment-instance-element", description: "repointing named deployment instance routes to ssot-write-deploy",
    edits: [checkout("    db = instanceOf checkout.ledger\n", "    db = instanceOf checkout.service\n")],
    outputIncludes: ["coreNet.db", DEPLOY_TARGET],
  },
  {
    ...index, baseline: base, id: "base-deployment-move", description: "unplaced node/instance falls back to root id and removed instance uses prior view",
    edits: [model("    instanceOf shop.ledger\n", ""), model("deployment {", "deployment {\n  host archive { instanceOf shop.ledger }")],
    outputIncludes: ["archive", "archive.ledger", "-> delegate to ssot-write-deploy (target: archive)", "coreNet.ledger", DEPLOY_TARGET],
  },
  {
    ...index, baseline: base, id: "base-deployment-owner", description: "unshown child node inherits nearest ancestor in source-first view order",
    edits: [model("    instanceOf shop.api", "    host subnet\n    instanceOf shop.api"), model("  deployment view deployed {\n    include coreNet.**", "  deployment view zFirst { include coreNet }\n  deployment view deployed {\n    include coreNet")],
    outputIncludes: ["coreNet.subnet", "-> delegate to ssot-write-deploy (target: zFirst)"],
  },
  {
    ...index, baseline: example, id: "base-in-scope", description: "in-view title and element technology changes stay inside index without triggering deployment guard",
    edits: [checkout("    #external", "    #external\n    technology 'Payment service'"), checkout("title 'checkout 系统上下文'", "title '支付上下文'")],
    outputIncludes: ["guard:"],
    outputExcludes: ["guard: out-of-view change since"],
  },
  {
    ...index, args: ["--view", "shopLayer", "--guard-base", "HEAD"], baseline: extra, id: "base-behavior-deleted-inside", description: "deleted behavior referencing in-view contract at <rev> is in-view",
    edits: [],
    outputIncludes: ["guard:"],
    outputExcludes: ["guard: out-of-view change since"],
  },
  {
    ...index, args: ["--view", "shopLayer", "--guard-base", "HEAD"], baseline: base, id: "base-behavior-typed-inside", description: "added helper behavior referencing shop_ledger in type annotation is in-view",
    edits: [helper],
    outputIncludes: ["guard:"],
    outputExcludes: ["guard: out-of-view change since"],
  },
  {
    ...index, baseline: extra, id: "base-behavior-deleted-outside", description: "deleted behavior referencing out-of-view contract is reported by guard",
    edits: [],
    outputIncludes: ["guard: out-of-view change since HEAD: behavior/extra.qnt (", "-> delegate to ssot-write-behavior (target: extra)"],
  },
];
