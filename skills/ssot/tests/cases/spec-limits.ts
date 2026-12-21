import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "../../scripts/src/site";
import { runSsot } from "../cli-exec";
import type { Mutation } from "../mutations";
import { type Verdict, counted } from "../verdict";
import { scratchDir } from "../git-scratch";

const BASE = join(import.meta.dir, "..", "base");

const WIDE_THEORY = `module wide_alg
exports
  types
    Id
  functions
    combine : Id * Id * Id * Id * Id -> Id
definitions
types
  Id = token
functions
  combine : Id * Id * Id * Id * Id -> Id
  combine(a, -, -, -, -) == a
end wide_alg
`;

const CURRIED_THEORY = `module curried_alg
exports
  functions
    sum5 : nat * nat * nat -> nat * nat -> nat
definitions
functions
  sum5 : nat * nat * nat -> nat * nat -> nat
  sum5(a, b, c)(d, e) == a + b + c + d + e
end curried_alg
`;

const FOUR_PARAM_THEORY = `module four_alg
exports
  functions
    add4 : nat * nat * nat * nat -> nat
definitions
functions
  add4 : nat * nat * nat * nat -> nat
  add4(a, b, c, d) == a + b + c + d
end four_alg
`;

const EMPTY_BINDING_THEORY = `module empty_alg
exports
  types
    Id;
    Impossible
  functions
    keep : Impossible * Id * Id * Id +> Id
definitions
types
  Id = token;
  Impossible = nat inv n == n < 0
functions
  keep(x : Impossible, a : Id, b : Id, c : Id) r : Id
  pre x = x and a = a and b = b and c = c
  post r = a
end empty_alg
`;

const EXPLODED_CONTRACT = `module wide_box
exports
  types
    Key; Val; Tag; Extra; Out
  operations
    combine : Key * Val * Tag * Extra ==> Out
definitions
types
  Key = token;
  Val = token;
  Tag = token;
  Extra = token;
  Out = token
state Box of
  seen : set of Key
init s == s = mk_Box({})
end
operations
  combine(k : Key, v : Val, t : Tag, e : Extra) r : Out
  ext wr seen
  pre k not in set seen and v = v and t = t and e = e
  post seen = seen~ union {k} and r = r;
end wide_box
`;

export const mutations: readonly Mutation[] = [
  {
    id: "spec-arity-contract-op",
    expect: "spec.arity",
    description: "契约操作平铺声明超过 4 个参数时报 spec.arity error",
    regen: false,
    edits: [
      {
        file: "contract/shop.api.vdmsl",
        find: "    place : OrderId * nat ==> Reply",
        replace: "    place : OrderId * nat * nat * nat * nat ==> Reply",
      },
      {
        file: "contract/shop.api.vdmsl",
        find: "  place(o : OrderId, amount : nat) r : Reply",
        replace: "  place(o : OrderId, amount : nat, a : nat, b : nat, c : nat) r : Reply",
      },
    ],
    outputIncludes: ["error [vdm/spec.arity]", "shop_api`place", "5"],
  },
  {
    id: "spec-arity-theory-fn",
    expect: "spec.arity",
    description: "理论函数平铺声明超过 4 个参数时报 spec.arity error",
    regen: false,
    edits: [{ file: "theory/wide_alg.vdmsl", find: null, replace: WIDE_THEORY }],
    outputIncludes: ["error [vdm/spec.arity] theory wide_alg", "wide_alg`combine", "5"],
  },
  {
    id: "spec-arity-curried-fn",
    expect: "spec.arity",
    description: "柯里化函数累计参数超过 4 个时报 spec.arity error",
    regen: false,
    edits: [{ file: "theory/curried_alg.vdmsl", find: null, replace: CURRIED_THEORY }],
    outputIncludes: ["error [vdm/spec.arity] theory curried_alg", "curried_alg`sum5", "5"],
  },
  {
    id: "spec-arity-four-allowed",
    expect: "-",
    description: "参数个数正好为 4 个且 PO 绑定空间不超限时放行",
    regen: true,
    expectPass: true,
    edits: [{ file: "theory/four_alg.vdmsl", find: null, replace: FOUR_PARAM_THEORY }],
    outputExcludes: ["spec.arity", "po.space-exceeded"],
  },
  {
    id: "spec-po-space-contract",
    expect: "po.space-exceeded",
    description: "4 个参数加返回值导致 PO 绑定笛卡尔积超过 1000000 时跳过枚举并报 po.space-exceeded error",
    regen: true,
    edits: [
      {
        file: "structure/model.c4",
        find: "  user = actor 'User'",
        replace: "  user = actor 'User'\n  wide = system 'Wide' {\n    #contract\n  }",
      },
      {
        file: "contract/wide.vdmsl",
        find: null,
        replace: EXPLODED_CONTRACT.replaceAll("wide_box", "wide"),
      },
    ],
    outputIncludes: ["error [vdm/po.space-exceeded] element wide", "EXPLODED", "1280000000 combinations", "EXPLODED="],
    outputExcludes: ["spec.arity"],
  },
  {
    id: "spec-po-space-empty-binding-allowed",
    expect: "-",
    description: "存在空候选集绑定的多参数 PO 笛卡尔积为 0，不报 po.space-exceeded",
    regen: true,
    expectPass: true,
    edits: [{ file: "theory/empty_alg.vdmsl", find: null, replace: EMPTY_BINDING_THEORY }],
    outputExcludes: ["po.space-exceeded", "spec.arity"],
  },
];

export function verifySpecLimitsE2E(): Promise<Verdict> {
  return counted(async () => {
    let checks = 0;
    const root = scratchDir("ssot-spec-limits-");
    try {
      const theoryDir = join(root, "theory-case");
      cpSync(BASE, theoryDir, { recursive: true });
      mkdirSync(join(theoryDir, "theory"), { recursive: true });
      writeFileSync(join(theoryDir, "theory", "wide_alg.vdmsl"), WIDE_THEORY);

      const genWide = await runSsot(["gen", theoryDir]);
      assert.equal(genWide.code, 1, `gen 应因 spec.arity 失败：\n${genWide.out}`);
      assert.ok(genWide.out.includes("error [vdm/spec.arity] theory wide_alg"), genWide.out);
      checks += 2;

      const statusWide = await runSsot(["status", theoryDir]);
      assert.equal(statusWide.code, 0, statusWide.out);
      const wideFrontier = JSON.parse(statusWide.stdout.trim()) as { readonly kind: string; readonly skill: string; readonly target: string; readonly reason: string };
      assert.equal(wideFrontier.kind, "frontier");
      assert.equal(wideFrontier.skill, "ssot-write-theory");
      assert.equal(wideFrontier.target, "wide_alg");
      assert.ok(wideFrontier.reason.startsWith("spec.arity:"), wideFrontier.reason);
      checks += 5;

      const poDir = join(root, "po-case");
      cpSync(BASE, poDir, { recursive: true });
      const modelPath = join(poDir, "structure", "model.c4");
      writeFileSync(
        modelPath,
        readFileSync(modelPath, "utf8").replace(
          "  user = actor 'User'",
          "  user = actor 'User'\n  wide = system 'Wide' {\n    box = container 'Box' {\n      #contract\n    }\n  }",
        ) + "\nviews {\n  view wideLayer of wide {\n    include *\n  }\n}\n",
      );
      writeFileSync(join(poDir, "contract", "wide.box.vdmsl"), EXPLODED_CONTRACT);

      const genPo = await runSsot(["gen", poDir]);
      assert.equal(genPo.code, 0, genPo.out);
      checks += 1;

      const started = performance.now();
      const firstCheck = await runSsot(["check", poDir]);
      const elapsedMs = performance.now() - started;
      assert.equal(firstCheck.code, 1, firstCheck.out);
      assert.ok(elapsedMs < 30_000, `po.space-exceeded should stop before enumeration, took ${Math.round(elapsedMs)}ms`);
      assert.ok(firstCheck.out.includes("error [vdm/po.space-exceeded] element wide.box"), firstCheck.out);
      assert.ok(firstCheck.out.includes("1280000000 combinations"), firstCheck.out);
      assert.ok(!firstCheck.out.includes("spec.arity"), firstCheck.out);
      checks += 5;

      const secondCheck = await runSsot(["check", poDir]);
      assert.equal(secondCheck.code, 1, secondCheck.out);
      assert.ok(secondCheck.out.includes("error [vdm/po.space-exceeded] element wide.box"), secondCheck.out);
      checks += 2;

      const statusPo = await runSsot(["status", poDir]);
      assert.equal(statusPo.code, 0, statusPo.out);
      const poFrontier = JSON.parse(statusPo.stdout.trim()) as { readonly kind: string; readonly skill: string; readonly target: string; readonly reason: string };
      assert.equal(poFrontier.kind, "frontier");
      assert.equal(poFrontier.skill, "ssot-write-contract");
      assert.equal(poFrontier.target, "wide.box");
      assert.ok(poFrontier.reason.startsWith("po.space-exceeded:"), poFrontier.reason);
      checks += 5;

      const built = await buildSite(join(poDir, "structure"), "zh");
      assert.equal(built.kind, "ok", "buildSite 应能构建包含 EXPLODED PO 的站点");
      const wbContract = built.workbench.contracts.wide_box;
      assert.ok(wbContract !== undefined, "workbench 应包含 wide_box 契约");
      assert.ok(wbContract.obligations.some((po) => po.status === "EXPLODED"), "workbench PO 应保留 EXPLODED 状态");
      const wbEl = built.workbench.elements["wide.box"];
      assert.ok(wbEl !== undefined, "workbench 应包含 wide.box 元素");
      assert.equal(wbEl.verification.status, "warning");
      assert.equal(wbEl.verification.poFailed, 0, "EXPLODED 不应混入 poFailed");
      assert.ok((wbEl.verification.poExploded ?? 0) > 0, "EXPLODED 应单独计入 poExploded");
      assert.equal(built.diagrams.some((d) => d.id.startsWith("box:")), false);
      const contractDiag = built.diagrams.find((d) => d.id === "contract:wide_box");
      assert.ok(contractDiag !== undefined && !("content" in contractDiag) && wbContract.rawSummary.includes("1 条搜索超限"), "契约模型应显示 1 条搜索超限");
      checks += 9;

      return checks;
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
