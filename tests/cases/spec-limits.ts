import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type ObligationAnswer, type ProofObligation, checkObligations, obligationStatus } from "../../cli/src/explore/vdm";
import { buildSite } from "../../cli/src/site";
import { admitted } from "../admission";
import { runSsot } from "../cli-exec";
import type { Mutation } from "../mutations";
import { type Verdict, counted } from "../verdict";
import { scratchDir } from "../git-scratch";

const BASE = join(import.meta.dirname, "..", "base");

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

const OVER_BUDGET_CONTRACT = `module wide_box
exports
  types
    Key; Val; Tag; Extra; Out
  operations
    combine : Key * Val * Tag * Extra ==> Out
definitions
types
  Key = token;
  Val = seq of nat;
  Tag = seq of nat;
  Extra = seq of nat;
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

const ANSWERS_THEORY = `module answers
exports all
definitions
functions
  spin : nat -> bool
  spin(n) == forall a, b, c in set {1, ..., 300} & a + b + c + n > 0;
  whole : nat * nat -> bool
  whole(a, b) == a + b = b + a
  post RESULT;
  never : nat -> bool
  never(n) == n >= 0
  pre n < 0
  post RESULT;
  some : nat -> bool
  some(n) == n >= 0
  pre n < 3
  post RESULT;
  slow : nat -> bool
  slow(n) == n < 2 or spin(n)
  post RESULT;
  stuck : nat -> bool
  stuck(n) == spin(n)
  post RESULT;
  wrong : nat -> bool
  wrong(n) == n < 2
  post RESULT;
end answers
`;

const DESK_CONTRACT = `module desk
exports all
definitions
types
  Id = token;
  Item :: owner : Id phase : <Open> | <Shut>;
state Desk of
  items : map Id to Item
  log : set of Id
inv mk_Desk(i, l) == l subset dom i
init s == s = mk_Desk({|->}, {})
end
operations
  read(i : Id) r : Item
  ext rd items
  pre i in set dom items
  post r = items(i);
  shut(i : Id)
  ext wr items rd log
  pre i in set dom items and items(i).phase = <Open>
  post items = items~ ++ {i |-> mk_Item(items~(i).owner, <Shut>)};
  lose(i : Id) r : Item
  ext wr items rd log
  pre i in set dom items
  post r = items(i);
end desk
`;

const VACUOUS_THEORY = `module vacuous_alg
exports
  functions
    never : nat +> bool
definitions
functions
  never(n : nat) r : bool
  pre n < 0
  post r = r
end vacuous_alg
`;

export function verifyExplorationAnswers(): Promise<Verdict> {
  return counted(async () => {
    const dir = scratchDir("ssot-answers-");
    try {
      const file = join(dir, "answers.vdmsl");
      writeFileSync(file, ANSWERS_THEORY);
      const { ready } = await admitted([file]);
      const result = await checkObligations(ready, null, { invariants: "enforced", samples: null, timeoutMs: 1_500 });
      assert.ok(result.kind === "ok", JSON.stringify(result));
      const answerOf = (fn: string): ObligationAnswer => {
        const found = result.obligations.filter((o) => o.kind === "FUNC_POST_CONDITION" && o.name.startsWith(`${fn};`));
        assert.equal(found.length, 1, `${fn} should have 1 postcondition obligation: ${JSON.stringify(found)}`);
        return found[0]!.answer;
      };
      assert.deepEqual(answerOf("whole"), { kind: "exhausted", coverage: { total: "400", tried: 400, effective: 400 } });
      assert.deepEqual(answerOf("some"), { kind: "exhausted", coverage: { total: "20", tried: 20, effective: 3 } });
      assert.deepEqual(answerOf("never"), { kind: "exhausted", coverage: { total: "20", tried: 20, effective: 0 } });
      assert.equal(obligationStatus(answerOf("some")), "exhausted");
      assert.equal(obligationStatus(answerOf("never")), "vacuous");
      const slow = answerOf("slow");
      assert.ok(slow.kind === "partial" && slow.cause.kind === "time" && slow.coverage.tried === 2, `on timeout, count only completed inputs: ${JSON.stringify(slow)}`);
      assert.deepEqual(answerOf("stuck"), { kind: "notRun", reason: { kind: "time" } });
      assert.equal(answerOf("wrong").kind, "refuted");

      const deskFile = join(dir, "desk.vdmsl");
      writeFileSync(deskFile, DESK_CONTRACT);
      const { ready: deskReady } = await admitted([deskFile]);
      const explore = async (): Promise<readonly ProofObligation[]> => {
        const explored = await checkObligations(deskReady, null, { invariants: "enforced", samples: null, timeoutMs: 60_000 });
        assert.ok(explored.kind === "ok", JSON.stringify(explored));
        return explored.obligations;
      };
      const desk = await explore();
      const ofOperation = (name: string): readonly ProofObligation[] => desk.filter((o) => (o.kind === "TOTAL_FUNCTION" && o.name === `${name}; post_${name}`) || (o.kind === "OP_SATISFIABILITY" && o.name === name));
      for (const name of ["read", "shut"]) {
        const found = ofOperation(name);
        assert.equal(found.length, 2, `${name} should have 2 obligations: ${JSON.stringify(desk.map((o) => [o.kind, o.name]))}`);
        for (const o of found) assert.ok((o.answer.kind === "exhausted" || o.answer.kind === "partial") && o.answer.coverage.effective > 0, `${name} pre must have satisfying candidates and rd fields stay equal without refutation: ${o.kind} ${JSON.stringify(o.answer)}`);
      }
      assert.ok(ofOperation("lose").some((o) => o.answer.kind === "refuted"), `wr field may omit key after op so post is undefined: ${JSON.stringify(ofOperation("lose"))}`);
      assert.deepEqual(await explore(), desk, "two exploration runs on the same spec must agree");
      return 14;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

export const mutations: readonly Mutation[] = [
  {
    id: "spec-arity-contract-op",
    expect: "spec.arity",
    description: "contract operation declaring >4 flat parameters reports spec.arity error",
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
    description: "theory function declaring >4 flat parameters reports spec.arity error",
    regen: false,
    edits: [{ file: "theory/wide_alg.vdmsl", find: null, replace: WIDE_THEORY }],
    outputIncludes: ["error [vdm/spec.arity] theory wide_alg", "wide_alg`combine", "5"],
  },
  {
    id: "spec-arity-curried-fn",
    expect: "spec.arity",
    description: "curried function with >4 cumulative parameters reports spec.arity error",
    regen: false,
    edits: [{ file: "theory/curried_alg.vdmsl", find: null, replace: CURRIED_THEORY }],
    outputIncludes: ["error [vdm/spec.arity] theory curried_alg", "curried_alg`sum5", "5"],
  },
  {
    id: "spec-arity-four-allowed",
    expect: "-",
    description: "exactly 4 parameters is allowed",
    regen: true,
    expectPass: true,
    edits: [{ file: "theory/four_alg.vdmsl", find: null, replace: FOUR_PARAM_THEORY }],
    outputExcludes: ["spec.arity"],
  },
  {
    id: "spec-po-space-contract",
    expect: "po.inconclusive",
    description: "candidate space exceeding budget runs partial search, reports total and tried counts, and does not fail",
    regen: true,
    expectPass: true,
    edits: [
      {
        file: "structure/model.c4",
        find: "  user = actor 'User'",
        replace: "  user = actor 'User'\n  wide = system 'Wide' {\n    #contract\n  }",
      },
      {
        file: "contract/wide.vdmsl",
        find: null,
        replace: OVER_BUDGET_CONTRACT.replaceAll("wide_box", "wide"),
      },
    ],
    outputIncludes: ["info [vdm/po.inconclusive] element wide", "candidate inputs tried", "the candidate space exceeds the search budget", "partial=1"],
    outputExcludes: ["spec.arity", "[vdm/po.failed]"],
  },
  {
    id: "spec-po-space-empty-binding-allowed",
    expect: "-",
    description: "multi-param PO with empty candidate binding reports notRun without failing",
    regen: true,
    expectPass: true,
    edits: [{ file: "theory/empty_alg.vdmsl", find: null, replace: EMPTY_BINDING_THEORY }],
    outputIncludes: ["no candidate value could be generated for"],
    outputExcludes: ["[vdm/po.failed]", "spec.arity"],
  },
  {
    id: "spec-po-vacuous",
    expect: "po.inconclusive",
    description: "all candidates failing precondition reports vacuous check",
    regen: true,
    expectPass: true,
    edits: [{ file: "theory/vacuous_alg.vdmsl", find: null, replace: VACUOUS_THEORY }],
    outputIncludes: ["exhausted but vacuous: ", "so nothing was checked"],
    outputExcludes: ["[vdm/po.failed]"],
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
      assert.equal(genWide.code, 1, `gen should fail with spec.arity:\n${genWide.out}`);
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

      const blockedDir = join(root, "blocked-case");
      cpSync(BASE, blockedDir, { recursive: true });
      mkdirSync(join(blockedDir, "theory"), { recursive: true });
      writeFileSync(join(blockedDir, "theory", "four_alg.vdmsl"), FOUR_PARAM_THEORY);
      const ledgerPath = join(blockedDir, "contract", "shop.ledger.vdmsl");
      writeFileSync(ledgerPath, readFileSync(ledgerPath, "utf8").replace(
        "end shop_ledger",
        "functions\n  wide : nat * nat * nat * nat * nat -> nat\n  wide(a, b, c, d, e) == a + b + c + d + e;\nend shop_ledger",
      ));
      const blockedCheck = await runSsot(["check", blockedDir]);
      assert.equal(blockedCheck.code, 1, blockedCheck.out);
      assert.ok(blockedCheck.out.includes("error [vdm/spec.arity] element shop.ledger"), blockedCheck.out);
      assert.ok(blockedCheck.out.includes("warning [vdm/po.blocked] element shop.ledger") && blockedCheck.out.includes("because of its own model error: spec.arity"), blockedCheck.out);
      assert.ok(blockedCheck.out.includes("warning [vdm/po.blocked] element shop.api") && blockedCheck.out.includes("a model error in shop_ledger (shop_api -> shop_ledger): spec.arity"), blockedCheck.out);
      assert.ok(!/^info \[vdm\/(po\.inconclusive|spec\.loose|hint\.sampled)\] element shop\./m.test(blockedCheck.out), `blocked module must not emit exploration conclusions:\n${blockedCheck.out}`);
      assert.ok(!blockedCheck.out.includes("po.blocked] theory four_alg"), blockedCheck.out);
      const blockedSite = await buildSite(join(blockedDir, "structure"), "zh");
      assert.equal(blockedSite.kind, "ok", "site should still build with model errors");
      const { shop_ledger: ledgerPage, shop_api: apiPage, four_alg: freePage } = blockedSite.workbench.contracts;
      assert.ok(ledgerPage !== undefined && apiPage !== undefined, "blocked modules should still have pages");
      assert.ok(ledgerPage.blocked?.includes("本模块的模型检查没有通过") && ledgerPage.blocked.includes("spec.arity"), `page should state root cause: ${ledgerPage.blocked}`);
      assert.ok(apiPage.blocked?.includes("shop_api → shop_ledger"), `page should state import chain: ${apiPage.blocked}`);
      assert.ok(ledgerPage.obligations.length > 0 && ledgerPage.obligations.every((o) => o.status === "notRun"), JSON.stringify(ledgerPage.obligations));
      assert.ok(ledgerPage.operations.length > 0 && ledgerPage.operations.every((o) => o.examples === null), "blocked module must not have operation examples");
      assert.ok(freePage !== undefined && freePage.blocked === null && freePage.obligations.every((o) => o.status !== "notRun"), "unrelated module should explore normally");
      checks += 13;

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
      writeFileSync(join(poDir, "contract", "wide.box.vdmsl"), OVER_BUDGET_CONTRACT);

      const genPo = await runSsot(["gen", poDir]);
      assert.equal(genPo.code, 0, genPo.out);
      checks += 1;

      const started = performance.now();
      const firstCheck = await runSsot(["check", poDir]);
      const elapsedMs = performance.now() - started;
      assert.equal(firstCheck.code, 0, firstCheck.out);
      assert.ok(elapsedMs < 30_000, `over-budget obligation should stop at budget, took ${Math.round(elapsedMs)}ms`);
      assert.ok(firstCheck.out.includes("info [vdm/po.inconclusive] element wide.box"), firstCheck.out);
      assert.ok(firstCheck.out.includes("the candidate space exceeds the search budget"), firstCheck.out);
      assert.ok(!firstCheck.out.includes("spec.arity"), firstCheck.out);
      checks += 5;

      const secondCheck = await runSsot(["check", poDir]);
      assert.equal(secondCheck.code, 0, secondCheck.out);
      assert.ok(secondCheck.out.includes("the candidate space exceeds the search budget"), secondCheck.out);
      checks += 2;

      const statusPo = await runSsot(["status", poDir]);
      assert.equal(statusPo.code, 0, statusPo.out);
      assert.ok(statusPo.stdout.startsWith("frontier: none"), `partial obligation should not create frontier: ${statusPo.stdout}`);
      checks += 2;

      const built = await buildSite(join(poDir, "structure"), "zh");
      assert.equal(built.kind, "ok", "buildSite should build site with over-budget obligation");
      const wbContract = built.workbench.contracts.wide_box;
      assert.ok(wbContract !== undefined, "workbench should contain wide_box contract");
      assert.ok(wbContract.obligations.some((po) => po.status === "partial"), "workbench should mark partial obligation");
      const wbEl = built.workbench.elements["wide.box"];
      assert.ok(wbEl !== undefined, "workbench should contain wide.box element");
      assert.equal(wbEl.verification.status, "warning");
      assert.equal(wbEl.verification.poFailed, 0, "partial obligation must not count toward poFailed");
      assert.ok((wbEl.verification.poPartial ?? 0) > 0, "partial obligation must count toward poPartial");
      assert.equal(built.diagrams.some((d) => d.id.startsWith("box:")), false);
      const contractDiag = built.diagrams.find((d) => d.id === "contract:wide_box");
      assert.ok(contractDiag !== undefined && !("content" in contractDiag) && wbContract.rawSummary.includes("1 条只试了一部分"), "contract model should display 1 partial obligation");
      checks += 9;

      return checks;
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
