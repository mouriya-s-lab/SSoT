import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileLikeC4 } from "../../cli/src/compile/likec4";
import { compileVdm } from "../../cli/src/compile/vdm";
import { contractExamples, predicateKey, samplePredicates } from "../../cli/src/explore/vdm";
import { diag, global, theory } from "../../cli/src/diag";
import {
  type ExplainReport,
  type ExplainSidecarItem,
  checkExplain,
  pruneExplain,
  readExplainSidecar,
  writeExplain,
} from "../../cli/src/explain";
import { elementOfModule } from "../../cli/src/model";
import { projectLayers } from "../../cli/src/render/layers";
import { projectLayersScene } from "../../cli/src/render/scene";
import { buildSite } from "../../cli/src/site";
import { sceneDrawing, serializeSceneSvg } from "../../cli/src/viewer/static-scene";
import { admitted } from "../admission";
import { scratchDir } from "../git-scratch";
import { projectViewer } from "../../cli/src/viewer";
import type { Edit } from "../mutations";
import type { Baseline, FixtureMutation } from "../run";
import type { StatusCase } from "../status";
import { runSsot } from "../cli-exec";

const HERE = import.meta.dirname;
const BASE_DIR = join(HERE, "..", "base");

const C4 = "structure/model.c4";
const LEDGER = "contract/shop.ledger.vdmsl";
const API = "contract/shop.api.vdmsl";
const FLOW = "behavior/flow.qnt";

const FAST = ["--samples", "5", "--steps", "12"] as const;

const create = (file: string, replace: string): Edit => ({ file, find: null, replace });

const CALC_ALG_VDM = `module calc_alg
exports
  types
    struct ExprId;
    struct LitNode;
    struct AddNode;
    struct CalcNode;
    struct CalcGraph;
    struct LitSugar;
    struct AddSugar;
    struct SyntaxSugar
  functions
    evalGraph : CalcGraph * ExprId -> nat;
    sugarDepth : SyntaxSugar -> nat;
    applyTwice : (nat -> nat) * nat -> nat;
    polyId[@A] : @A -> @A
definitions
types
  ExprId = nat;
  LitNode :: num : nat;
  AddNode :: left : ExprId right : ExprId;
  CalcNode = LitNode | AddNode;
  CalcGraph = map ExprId to CalcNode
  inv g ==
    forall id in set dom g &
      cases g(id):
        mk_AddNode(l, r) -> l in set dom g and r in set dom g and l < id and r < id,
        others -> true
      end;

  LitSugar :: val : nat;
  AddSugar :: left : SyntaxSugar right : SyntaxSugar;
  SyntaxSugar = LitSugar | AddSugar;
functions
  evalGraph : CalcGraph * ExprId -> nat
  evalGraph(g, id) ==
    cases g(id):
      mk_LitNode(v) -> v,
      mk_AddNode(l, r) -> evalGraph(g, l) + evalGraph(g, r)
    end
  pre id in set dom g
  measure id;

  sugarDepth : SyntaxSugar -> nat
  sugarDepth(s) ==
    cases s:
      mk_LitSugar(-) -> 0,
      mk_AddSugar(l, r) -> 1 + if sugarDepth(l) >= sugarDepth(r) then sugarDepth(l) else sugarDepth(r)
    end;

  applyTwice : (nat -> nat) * nat -> nat
  applyTwice(f, x) == f(f(x));

  polyId[@A] : @A -> @A
  polyId(x) == x;
end calc_alg
`;

const CALC_LEDGER_VDM = `-- 记账事实：通过理论模块 calc_alg 计算要记账的金额。
module shop_ledger
imports
  from calc_alg
    types
      ExprId renamed ExprId;
      CalcGraph renamed CalcGraph
    functions
      evalGraph : CalcGraph * ExprId -> nat renamed evalGraph
exports
  types struct OrderId; struct Closed
  operations
    record : OrderId * nat ==> ();
    recordCalc : OrderId * CalcGraph * ExprId ==> ();
    close : OrderId ==> Closed
definitions
types
  OrderId = token;
  Closed = <Closed>;
state Ledger of
  entries : map OrderId to nat
  closed  : set of OrderId
inv mk_Ledger(es, cs) == cs subset dom es
init s == s = mk_Ledger({|->}, {})
end
operations
  record(o : OrderId, amount : nat)
  ext wr entries
      rd closed
  pre o not in set dom entries and o not in set closed
  post entries = entries~ munion {o |-> amount};

  recordCalc(o : OrderId, g : CalcGraph, root : ExprId)
  ext wr entries
      rd closed
  pre o not in set dom entries and o not in set closed and root in set dom g
  post entries = entries~ munion {o |-> evalGraph(g, root)};

  close(o : OrderId) r : Closed
  ext rd entries
      wr closed
  pre o in set dom entries
  post closed = closed~ union {o} and r = <Closed>;
end shop_ledger
`;

function calcFlowQnt(recordedAmount: number): string {
  return `// 用生成的 calc_alg::CalcGraph 构造 2+3=5 的有限 DAG 并回放 recordCalc。
module flow {
  import contract.* from "../.gen/contract"
  import calc_alg as C from "../.gen/contract"
  import shop_ledger as L from "../.gen/contract"
  import shop_api as A from "../.gen/contract"

  pure val ORDERS = Set("o1", "o2")
  pure val SAMPLE_GRAPH: C::CalcGraph = Map(
    0 -> C::CalcNode_LitNode({ num: 2 }),
    1 -> C::CalcNode_LitNode({ num: 3 }),
    2 -> C::CalcNode_AddNode({ left: 0, right: 1 }),
  )

  var lastCall: Call
  var ledger: L::Ledger
  var placed: Set[str]

  action init = all {
    lastCall' = NoCall,
    ledger' = L::initial,
    placed' = Set(),
  }

  action doPlace(o: str, amt: int): bool = all {
    not(o.in(placed)),
    lastCall' = shop_api(A::place({ o: o, amount: amt, result: A::Reply_Accepted })),
    ledger' = ledger,
    placed' = placed.union(Set(o)),
  }

  action doRecordCalc(o: str): bool = all {
    o.in(placed),
    not(o.in(ledger.entries.keys())),
    lastCall' = shop_ledger(L::recordCalc({ o: o, g: SAMPLE_GRAPH, root: 2 })),
    ledger' = { ...ledger, entries: ledger.entries.put(o, ${recordedAmount}) },
    placed' = placed,
  }

  action doClose(o: str): bool = all {
    o.in(ledger.entries.keys()),
    not(o.in(ledger.closed)),
    lastCall' = shop_ledger(L::close({ o: o, result: L::Closed_Closed })),
    ledger' = { ...ledger, closed: ledger.closed.union(Set(o)) },
    placed' = placed,
  }

  pure val participant_customer = Set("doPlace")
  pure val participant_accounting = Set("doRecordCalc", "doClose")

  action step = {
    nondet o = ORDERS.oneOf()
    nondet amt = 1.to(2).oneOf()
    any { doPlace(o, amt), doRecordCalc(o), doClose(o) }
  }

  val safety = ledger.closed.subseteq(ledger.entries.keys())
  val witnessBothClosed = ledger.closed.size() == 2
}
`;
}

const baseBaseline: Baseline = { design: "base", committed: [], removed: [] };

const T_SHOP_VDM = `-- 供 shop.ledger 使用的共享理论。
module t_shop
exports
  values MIN_AMT : nat
definitions
values
  MIN_AMT : nat = 1;
end t_shop
`;

const LEDGER_IMPORTING_T_SHOP: Edit = {
  file: LEDGER,
  find: "module shop_ledger\nexports",
  replace: "module shop_ledger\nimports\n  from t_shop values MIN_AMT : nat renamed MIN_AMT\nexports",
};

const LEDGER_USING_T_SHOP: Edit = {
  file: LEDGER,
  find: "pre o not in set dom entries and o not in set closed",
  replace: "pre o not in set dom entries and o not in set closed and amount >= MIN_AMT",
};

const baselineWithTShop: Baseline = {
  design: "base",
  committed: [create("theory/t_shop.vdmsl", T_SHOP_VDM), LEDGER_IMPORTING_T_SHOP, LEDGER_USING_T_SHOP],
  removed: [],
};

const baselineWithDeletedTShop: Baseline = {
  design: "base",
  committed: [create("theory/t_shop.vdmsl", T_SHOP_VDM), LEDGER_IMPORTING_T_SHOP, LEDGER_USING_T_SHOP],
  removed: ["theory/t_shop.vdmsl"],
};

const LEDGER_REMOVE_T_SHOP_EDITS: readonly Edit[] = [
  { file: LEDGER, find: "imports\n  from t_shop values MIN_AMT : nat renamed MIN_AMT\n", replace: "" },
  { file: LEDGER, find: " and amount >= MIN_AMT", replace: "" },
];

const CALC_HELPER_QNT = `// 仅 import 降级后的理论模块 calc_alg 的 Quint 辅助模块。
module calc_helper {
  import calc_alg as C from "../.gen/contract"

  pure def mkLeaf(n: int): C::CalcGraph = Map(
    0 -> C::CalcNode_LitNode({ num: n }),
  )
}
`;

const baselineWithCalcHelper: Baseline = {
  design: "base",
  committed: [
    create("theory/calc_alg.vdmsl", CALC_ALG_VDM),
    create(LEDGER, CALC_LEDGER_VDM),
    create(FLOW, calcFlowQnt(5)),
    create("behavior/calc_helper.qnt", CALC_HELPER_QNT),
  ],
  removed: [],
};

const baselineWithDeletedCalcHelper: Baseline = {
  design: "base",
  committed: baselineWithCalcHelper.committed,
  removed: ["behavior/calc_helper.qnt", "theory/calc_alg.vdmsl"],
};

const BASE_LEDGER_TEXT = readFileSync(join(BASE_DIR, LEDGER), "utf8");
const BASE_FLOW_TEXT = readFileSync(join(BASE_DIR, FLOW), "utf8");

const GRAPH_ALIAS_VDM = `-- 导出多个 map 结构别名，供测试 coerceStructRead 覆盖 mk_S / call / value / fn return。
module graph_alias
exports
  types
    struct GraphA;
    struct GraphB;
    struct GraphC;
    struct GraphD
  functions
    takeGraphB : GraphB -> nat
definitions
types
  GraphA = map nat to nat;
  GraphB = map nat to nat;
  GraphC = map nat to nat;
  GraphD = map nat to nat;
functions
  takeGraphB : GraphB -> nat
  takeGraphB(g) == card dom g;
end graph_alias
`;

const POLY_REF_VDM = `-- 导出类型仅作为多态函数类型实参出现，供测试 caseFuncInstantiationExpression 填充 references。
module poly_ref
exports
  types Item
  functions emptySet[@A] : () -> set of @A
definitions
types
  Item = nat;
functions
  emptySet[@A] : () -> set of @A
  emptySet() == {};
end poly_ref
`;

export const mutations: readonly FixtureMutation[] = [
  {
    id: "theory-module-valid",
    expect: "-",
    expectPass: true,
    description: "valid pure theory module (types/values/functions only, no state/operations) passes check",
    regen: true,
    args: FAST,
    edits: [
      create(
        "theory/arith.vdmsl",
        `module arith
exports
  values ZERO : nat
  functions inc : nat -> nat
definitions
values
  ZERO : nat = 0;
functions
  inc : nat -> nat
  inc(n) == n + 1;
end arith
`,
      ),
    ],
    outputExcludes: ["/theory.module]"],
  },
  {
    id: "theory-module-dot-filename",
    expect: "theory.module",
    description: "dotted filename under theory/ is rejected by theory.module",
    regen: false,
    edits: [create("theory/bad.name.vdmsl", "module bad_name\ndefinitions\nvalues\n  X : nat = 1;\nend bad_name\n")],
    outputIncludes: ["bad.name.vdmsl"],
  },
  {
    id: "theory-module-reserved-contract",
    expect: "theory.module",
    description: "theory/contract.vdmsl hits reserved module name and is rejected",
    regen: false,
    edits: [create("theory/contract.vdmsl", "module contract\ndefinitions\nvalues\n  X : nat = 1;\nend contract\n")],
    outputIncludes: ["contract", "reserved"],
  },
  {
    id: "theory-module-reserved-vdm",
    expect: "theory.module",
    description: "theory/Vdm.vdmsl hits reserved module name and is rejected",
    regen: false,
    edits: [create("theory/Vdm.vdmsl", "module Vdm\ndefinitions\nvalues\n  X : nat = 1;\nend Vdm\n")],
    outputIncludes: ["Vdm", "reserved"],
  },
  {
    id: "theory-module-collide-contract",
    expect: "theory.module",
    description: "theory module name colliding with #contract element contract module is rejected",
    regen: false,
    edits: [create("theory/shop_ledger.vdmsl", "module shop_ledger\ndefinitions\nvalues\n  X : nat = 1;\nend shop_ledger\n")],
    outputIncludes: ["shop.ledger", "shop_ledger"],
  },
  {
    id: "theory-module-name-mismatch",
    expect: "theory.module",
    description: "theory module name mismatching filename is rejected",
    regen: false,
    edits: [create("theory/arith.vdmsl", "module wrong_name\ndefinitions\nvalues\n  X : nat = 1;\nend wrong_name\n")],
    outputIncludes: ["arith", "wrong_name"],
  },
  {
    id: "theory-module-state",
    expect: "theory.module",
    description: "theory module must not declare state",
    regen: false,
    edits: [
      create(
        "theory/stateful.vdmsl",
        `module stateful
definitions
state S of
  n : nat
init s == s = mk_S(0)
end
end stateful
`,
      ),
    ],
    outputIncludes: ["state", "S"],
  },
  {
    id: "theory-module-operations",
    expect: "theory.module",
    description: "theory module must not declare operations",
    regen: false,
    edits: [
      create(
        "theory/ops.vdmsl",
        `module ops
exports
  operations ping : () ==> nat
definitions
operations
  ping() r : nat
  post r = 1;
end ops
`,
      ),
    ],
    outputIncludes: ["operation", "ping"],
  },
  {
    id: "theory-layering-ok",
    expect: "-",
    expectPass: true,
    description: "acyclic Theory -> Theory and Contract -> Theory pass layering and cycle checks",
    regen: true,
    args: FAST,
    edits: [
      create(
        "theory/base_math.vdmsl",
        `module base_math
exports
  values BASE_MIN : nat
definitions
values
  BASE_MIN : nat = 1;
end base_math
`,
      ),
      create(
        "theory/pricing.vdmsl",
        `module pricing
imports
  from base_math values BASE_MIN : nat renamed BASE_MIN
exports
  functions validAmt : nat -> bool
definitions
functions
  validAmt : nat -> bool
  validAmt(a) == a >= BASE_MIN;
end pricing
`,
      ),
      {
        file: LEDGER,
        find: "module shop_ledger\nexports",
        replace: "module shop_ledger\nimports\n  from pricing functions validAmt : nat -> bool renamed validAmt\nexports",
      },
      {
        file: LEDGER,
        find: "pre o not in set dom entries and o not in set closed",
        replace: "pre o not in set dom entries and o not in set closed and validAmt(amount)",
      },
      {
        file: API,
        find: "from shop_ledger types OrderId renamed OrderId",
        replace: "from shop_ledger types OrderId renamed OrderId,\n  from base_math values BASE_MIN : nat renamed BASE_MIN",
      },
      {
        file: API,
        find: "pre amount > 0",
        replace: "pre amount >= BASE_MIN",
      },
    ],
    outputExcludes: ["/contract.layering]", "/vdm.import-cycle]"],
  },
  {
    id: "theory-layering-import-box",
    expect: "contract.layering",
    description: "theory module importing contract module is rejected by contract.layering",
    regen: false,
    edits: [
      create(
        "theory/bad_theory.vdmsl",
        `module bad_theory
imports
  from shop_ledger types OrderId renamed OrderId
exports
  functions sameId : OrderId * OrderId -> bool
definitions
functions
  sameId : OrderId * OrderId -> bool
  sameId(a, b) == a = b;
end bad_theory
`,
      ),
    ],
    outputIncludes: ["bad_theory", "shop.ledger"],
  },
  {
    id: "theory-imports-cycle",
    expect: "vdm.import-cycle",
    description: "cyclic imports between theory modules are rejected by vdm.import-cycle",
    regen: false,
    edits: [
      create(
        "theory/cyc_a.vdmsl",
        `module cyc_a
imports
  from cyc_b types TB
exports
  types struct TA
definitions
types
  TA = nat;
end cyc_a
`,
      ),
      create(
        "theory/cyc_b.vdmsl",
        `module cyc_b
imports
  from cyc_a types TA
exports
  types struct TB
definitions
types
  TB = nat;
end cyc_b
`,
      ),
    ],
    outputIncludes: ["error [vdm/vdm.import-cycle] theory cyc_a", "error [vdm/vdm.import-cycle] theory cyc_b", "{cyc_a, cyc_b}"],
  },
  {
    id: "theory-ondemand-replay-ok",
    expect: "-",
    expectPass: true,
    description: "theory module with finite DAG plus VDM-only recursive AST and higher-order/polymorphic functions lowers only reachable DAG to contract.qnt and passes simulation and replay",
    regen: true,
    args: FAST,
    edits: [
      create("theory/calc_alg.vdmsl", CALC_ALG_VDM),
      create(LEDGER, CALC_LEDGER_VDM),
      create(FLOW, calcFlowQnt(5)),
    ],
    outputIncludes: ["shop_ledger`recordCalc"],
  },
  {
    id: "theory-ondemand-replay-post-fail",
    expect: "replay.post",
    description: "Quint step violating theory fold function evalGraph postcondition is caught by replay.post",
    regen: true,
    args: FAST,
    edits: [
      create("theory/calc_alg.vdmsl", CALC_ALG_VDM),
      create(LEDGER, CALC_LEDGER_VDM),
      create(FLOW, calcFlowQnt(999)),
    ],
    outputIncludes: ["error [quint/replay.post]", "shop_ledger`recordCalc"],
  },
  {
    id: "theory-unmappable-recursive",
    expect: "gen.unmappable",
    description: "contract module exposing recursive theory type without opaque constructor in operation signature is rejected by gen.unmappable",
    regen: false,
    edits: [
      create(
        "theory/ast.vdmsl",
        `module ast
exports
  types struct Lit; struct Add; struct SyntaxSugar
definitions
types
  Lit :: v : nat;
  Add :: l : SyntaxSugar r : SyntaxSugar;
  SyntaxSugar = Lit | Add;
end ast
`,
      ),
      {
        file: API,
        find: "from shop_ledger types OrderId renamed OrderId",
        replace: "from shop_ledger types OrderId renamed OrderId,\n  from ast types SyntaxSugar renamed SyntaxSugar",
      },
      {
        file: API,
        find: "place : OrderId * nat ==> Reply",
        replace: "place : OrderId * nat ==> Reply;\n    parse : SyntaxSugar ==> Reply",
      },
      {
        file: API,
        find: "  post true;\nend shop_api",
        replace: "  post true;\n\n  parse(s : SyntaxSugar) r : Reply\n  post r = <Accepted>;\nend shop_api",
      },
    ],
    outputIncludes: ["recursive"],
  },
  {
    id: "theory-opaque-ctor-replay",
    expect: "-",
    expectPass: true,
    description: "opaque recursive theory type with non-recursive explicit constructor lowers via opaqueEncoding and passes replay; constructor exempt from hint.export",
    regen: true,
    args: FAST,
    edits: [
      create(
        "theory/opaque_expr.vdmsl",
        `module opaque_expr
exports
  types TokenExpr
  functions
    mkLit : nat -> TokenExpr;
    evalToken : TokenExpr -> nat
definitions
types
  LitExpr :: val : nat;
  AddExpr :: left : TokenExpr right : TokenExpr;
  TokenExpr = LitExpr | AddExpr;
functions
  mkLit : nat -> TokenExpr
  mkLit(n) == mk_LitExpr(n);

  evalToken : TokenExpr -> nat
  evalToken(e) ==
    cases e:
      mk_LitExpr(v) -> v,
      mk_AddExpr(l, r) -> evalToken(l) + evalToken(r)
    end;
end opaque_expr
`,
      ),
      {
        file: LEDGER,
        find: "module shop_ledger\nexports",
        replace:
          "module shop_ledger\nimports\n  from opaque_expr types TokenExpr renamed TokenExpr functions evalToken : TokenExpr -> nat renamed evalToken\nexports",
      },
      {
        file: LEDGER,
        find: "    record : OrderId * nat ==> ();",
        replace: "    record : OrderId * nat ==> ();\n    recordExpr : OrderId * TokenExpr ==> ();",
      },
      {
        file: LEDGER,
        find: "  post entries = entries~ munion {o |-> amount};",
        replace:
          "  post entries = entries~ munion {o |-> amount};\n\n  recordExpr(o : OrderId, e : TokenExpr)\n  ext wr entries\n      rd closed\n  pre o not in set dom entries and o not in set closed\n  post entries = entries~ munion {o |-> evalToken(e)};",
      },
      {
        file: FLOW,
        find: "  action doRecord(o: str, amt: int): bool = all {\n    o.in(placed),\n    not(o.in(ledger.entries.keys())),\n    lastCall' = shop_ledger(L::record({ o: o, amount: amt })),\n    ledger' = { ...ledger, entries: ledger.entries.put(o, amt) },\n    placed' = placed,\n  }",
        replace:
          "  action doRecord(o: str, amt: int): bool = all {\n    o.in(placed),\n    not(o.in(ledger.entries.keys())),\n    lastCall' = shop_ledger(L::recordExpr({ o: o, e: { n: amt } })),\n    ledger' = { ...ledger, entries: ledger.entries.put(o, amt) },\n    placed' = placed,\n  }",
      },
    ],
    outputIncludes: ["shop_ledger`recordExpr"],
    outputExcludes: ["unused export opaque_expr`mkLit"],
  },
  {
    id: "theory-poly-pre-post",
    expect: "-",
    expectPass: true,
    description: "polymorphic function [@A] with pre/post does not crash Vdm.java sampling and passes check",
    regen: true,
    args: FAST,
    edits: [
      create(
        "theory/poly.vdmsl",
        `module poly
exports
  functions
    polyId[@A] : @A -> @A;
    polyHead[@A] : seq1 of @A -> @A
definitions
functions
  polyId[@A] : @A -> @A
  polyId(x) == x
  pre x = x
  post RESULT = x;

  polyHead[@A] : seq1 of @A -> @A
  polyHead(xs) == hd xs
  pre len xs > 0
  post RESULT = xs(1);
end poly
`,
      ),
    ],
  },
  {
    id: "theory-direct-self-rec-record",
    expect: "-",
    expectPass: true,
    description: "direct self-recursive record without intermediate named union does not overflow Vdm.java Facts stack",
    regen: true,
    args: FAST,
    edits: [
      create(
        "theory/selfrec.vdmsl",
        `module selfrec
exports
  types struct Tree
  functions childCount : Tree -> nat
definitions
types
  Tree :: children : seq of Tree;
functions
  childCount : Tree -> nat
  childCount(t) == len t.children;
end selfrec
`,
      ),
    ],
  },
  {
    id: "theory-law-pass",
    expect: "-",
    expectPass: true,
    description: "exported pure theory law law_* (post RESULT) passes QuickCheck without hint.export or hint.sampled",
    regen: true,
    args: FAST,
    edits: [
      create(
        "theory/laws.vdmsl",
        `module laws
exports
  functions
    law_addComm : nat * nat +> bool
definitions
functions
  law_addComm : nat * nat +> bool
  law_addComm(a, b) == a + b = b + a
  post RESULT;
end laws
`,
      ),
    ],
    outputExcludes: ["unused export laws`law_addComm", "post_law_addComm evaluated to constant true", "info [vdm/hint.sampled] theory laws"],
  },
  {
    id: "theory-law-fail",
    expect: "po.failed",
    description: "broken theory law law_* is caught by QuickCheck with error [vdm/po.failed] and counterexample",
    regen: false,
    edits: [
      create(
        "theory/broken_law.vdmsl",
        `module broken_law
exports
  functions
    law_alwaysSmall : nat +> bool
definitions
functions
  law_alwaysSmall : nat +> bool
  law_alwaysSmall(x) == x < 2
  post RESULT;
end broken_law
`,
      ),
    ],
    outputIncludes: ["error [vdm/po.failed]", "theory broken_law", "counterexample:"],
  },
  {
    id: "theory-struct-reads-suppressed",
    expect: "-",
    expectPass: true,
    description: "cross-module mk_T, cases, and field reads count toward structReads, suppressing false hint.struct-unread on imported theory struct types",
    regen: true,
    args: FAST,
    edits: [
      create(
        "theory/shapes.vdmsl",
        `module shapes
exports
  types
    struct Boxed;
    struct Tag;
    struct Pair
definitions
types
  Boxed :: v : nat;
  Tag = <A> | <B>;
  Pair :: x : nat y : nat;
end shapes
`,
      ),
      {
        file: LEDGER,
        find: "module shop_ledger\nexports",
        replace:
          "module shop_ledger\nimports\n  from shapes types Boxed renamed Boxed; Tag renamed Tag; Pair renamed Pair\nexports",
      },
      {
        file: LEDGER,
        find: "state Ledger of",
        replace:
          "functions\n  useBox : nat -> Boxed\n  useBox(n) == mk_Boxed(n);\n  useTag : Tag -> nat\n  useTag(t) == cases t: <A> -> 1, <B> -> 2 end;\n  usePair : Pair -> nat\n  usePair(p) == p.x;\nstate Ledger of",
      },
    ],
    outputExcludes: [
      "shapes`Boxed is exported 'struct'",
      "shapes`Tag is exported 'struct'",
      "shapes`Pair is exported 'struct'",
    ],
  },
  {
    id: "theory-coerce-struct-reads-suppressed",
    expect: "-",
    expectPass: true,
    description: "struct alias map passed as {|->} to mk_S, call, value, or function return suppresses false hint.struct-unread via coerceStructRead",
    regen: true,
    args: FAST,
    edits: [
      create("theory/graph_alias.vdmsl", GRAPH_ALIAS_VDM),
      {
        file: LEDGER,
        find: "module shop_ledger\nexports",
        replace:
          "module shop_ledger\nimports\n  from graph_alias\n    types\n      GraphA renamed GraphA;\n      GraphB renamed GraphB;\n      GraphC renamed GraphC;\n      GraphD renamed GraphD\n    functions\n      takeGraphB : GraphB -> nat renamed takeGraphB\nexports",
      },
      {
        file: LEDGER,
        find: "state Ledger of",
        replace:
          "  Wrap :: g : GraphA;\nvalues\n  EMPTY_C : GraphC = {|->};\nfunctions\n  mkWrapped : () -> Wrap\n  mkWrapped() == mk_Wrap({|->});\n  callEmptyB : () -> nat\n  callEmptyB() == takeGraphB({|->});\n  emptyD : () -> GraphD\n  emptyD() == {|->};\nstate Ledger of",
      },
    ],
    outputExcludes: [
      "graph_alias`GraphA is exported 'struct'",
      "graph_alias`GraphB is exported 'struct'",
      "graph_alias`GraphC is exported 'struct'",
      "graph_alias`GraphD is exported 'struct'",
    ],
  },
  {
    id: "theory-func-instantiation-single-business",
    expect: "hint.single-business",
    expectPass: true,
    description: "theory type used only as polymorphic type argument (emptySet[Item]()) records reference via caseFuncInstantiationExpression and triggers hint.single-business",
    regen: true,
    args: FAST,
    edits: [
      create("theory/poly_ref.vdmsl", POLY_REF_VDM),
      {
        file: API,
        find: "from shop_ledger types OrderId renamed OrderId",
        replace:
          "from shop_ledger types OrderId renamed OrderId,\n  from poly_ref types Item renamed Item functions emptySet[@A] : () -> set of @A renamed emptySet",
      },
      {
        file: API,
        find: "pre amount > 0",
        replace: "pre amount > 0 and card emptySet[Item]() = 0",
      },
    ],
    outputIncludes: [
      "info [vdm/hint.single-business] theory poly_ref",
      "poly_ref`Item",
      "shop_api",
    ],
  },
  {
    id: "theory-single-business-hint",
    expect: "hint.single-business",
    expectPass: true,
    description: "theory definition referenced by a single #business element triggers info hint.single-business",
    regen: true,
    args: FAST,
    edits: [
      create(
        "theory/biz_only.vdmsl",
        `module biz_only
exports
  values BIZ_CAP : nat
definitions
values
  BIZ_CAP : nat = 100;
end biz_only
`,
      ),
      {
        file: API,
        find: "from shop_ledger types OrderId renamed OrderId",
        replace: "from shop_ledger types OrderId renamed OrderId,\n  from biz_only values BIZ_CAP : nat renamed BIZ_CAP",
      },
      {
        file: API,
        find: "pre amount > 0",
        replace: "pre amount > 0 and amount <= BIZ_CAP",
      },
    ],
    outputIncludes: ["info [vdm/hint.single-business]", "theory biz_only", "biz_only`BIZ_CAP", "shop_api"],
  },
  {
    id: "theory-private-names-no-clash",
    expect: "-",
    expectPass: true,
    description: "private theory definitions (step, visit, container) do not trigger false behavior.names or struct.vocab-leak",
    regen: true,
    args: FAST,
    edits: [
      create(
        "theory/priv_helpers.vdmsl",
        `module priv_helpers
exports
  functions calc : nat -> nat
definitions
types
  container = nat;
functions
  step : container -> nat
  step(x) == x + 1;

  visit : nat -> nat
  visit(x) == x;

  calc : nat -> nat
  calc(x) == visit(step(x));
end priv_helpers
`,
      ),
      {
        file: C4,
        find: "        group 'Applications'",
        replace: "        group 'Applications'\n        note 'visit'",
      },
      {
        file: FLOW,
        find: "  pure val ORDERS =",
        replace: "  pure def visit(n: int): int = n\n  pure val ORDERS =",
      },
    ],
    outputExcludes: ["/behavior.names]", "/struct.vocab-leak]"],
  },
  {
    id: "theory-scope-transitive-po",
    expect: "po.failed",
    description: "--view includes theory POs transitively imported by in-view contracts",
    regen: false,
    args: ["--view", "shopLayer"],
    edits: [
      create(
        "theory/t_core.vdmsl",
        `module t_core
exports
  values CORE_ONE : nat
  functions law_core_bad : nat +> bool
definitions
values
  CORE_ONE : nat = 1;
functions
  law_core_bad : nat +> bool
  law_core_bad(x) == x < 1
  post RESULT;
end t_core
`,
      ),
      create(
        "theory/t_mid.vdmsl",
        `module t_mid
imports
  from t_core values CORE_ONE : nat renamed CORE_ONE
exports
  values MID_ONE : nat
definitions
values
  MID_ONE : nat = CORE_ONE;
end t_mid
`,
      ),
      {
        file: LEDGER,
        find: "module shop_ledger\nexports",
        replace: "module shop_ledger\nimports\n  from t_mid values MID_ONE : nat renamed MID_ONE\nexports",
      },
      {
        file: LEDGER,
        find: "pre o not in set dom entries and o not in set closed",
        replace: "pre o not in set dom entries and o not in set closed and amount >= MID_ONE",
      },
    ],
    outputIncludes: ["error [vdm/po.failed]", "theory t_core", "law_core_bad"],
  },
  {
    id: "theory-scope-unattached-theory-module-err",
    expect: "theory.module",
    description: "unattached broken theory (theory.module error) remains visible under --view",
    regen: false,
    args: ["--view", "index"],
    edits: [
      create(
        "theory/orphan_bad.vdmsl",
        `module orphan_bad
definitions
state S of
  x : nat
init s == s = mk_S(0)
end
end orphan_bad
`,
      ),
    ],
    outputIncludes: ["error [vdm/theory.module]", "theory orphan_bad"],
  },
  {
    id: "theory-scope-unattached-compile-err",
    expect: "compile.vdm",
    description: "unattached broken theory (compile.vdm error) remains visible under --view",
    regen: false,
    args: ["--view", "index"],
    edits: [
      create(
        "theory/orphan_syntax.vdmsl",
        `module orphan_syntax
definitions
values
  BAD : nat = true;
end orphan_syntax
`,
      ),
    ],
    outputIncludes: ["error [vdm/compile.vdm]", "theory orphan_syntax"],
  },
  {
    id: "theory-scope-unattached-imports-cycle",
    expect: "vdm.import-cycle",
    description: "unattached cyclic theory imports (vdm.import-cycle error) remain visible under --view index and exit 1",
    regen: false,
    args: ["--view", "index"],
    edits: [
      create(
        "theory/cyc_a.vdmsl",
        `module cyc_a
imports
  from cyc_b types TB
exports
  types struct TA
definitions
types
  TA = nat;
end cyc_a
`,
      ),
      create(
        "theory/cyc_b.vdmsl",
        `module cyc_b
imports
  from cyc_a types TA
exports
  types struct TB
definitions
types
  TB = nat;
end cyc_b
`,
      ),
    ],
    outputIncludes: ["error [vdm/vdm.import-cycle] theory cyc_a", "error [vdm/vdm.import-cycle] theory cyc_b"],
  },
  {
    id: "theory-scope-unattached-layering-err",
    expect: "contract.layering",
    description: "unattached theory violating layering (contract.layering error) remains visible under --view index and exits 1",
    regen: false,
    args: ["--view", "index"],
    edits: [
      create(
        "theory/bad_theory.vdmsl",
        `module bad_theory
imports
  from shop_ledger types OrderId renamed OrderId
exports
  functions sameId : OrderId * OrderId -> bool
definitions
functions
  sameId : OrderId * OrderId -> bool
  sameId(a, b) == a = b;
end bad_theory
`,
      ),
    ],
    outputIncludes: [
      "error [vdm/contract.layering] theory bad_theory",
      "bad_theory",
      "shop.ledger",
    ],
  },
  {
    id: "theory-scope-unattached-hint-hidden",
    expect: "-",
    expectPass: true,
    description: "info hint.* from unattached theory stays hidden under --view index",
    regen: false,
    args: ["--view", "index"],
    edits: [
      create(
        "theory/orphan_hint.vdmsl",
        `module orphan_hint
exports
  types Label
  values UNUSED_VAL : nat
definitions
types
  Label = seq of char;
values
  UNUSED_VAL : nat = 1;
end orphan_hint
`,
      ),
    ],
    outputIncludes: ["out-of-view omitted"],
    outputExcludes: ["orphan_hint", "hint.export", "hint.string"],
  },
  {
    id: "theory-helper-qnt-scope-assume",
    expect: "behavior.assume",
    description: "Quint helper importing only a lowered theory module maps to theory importers under --view shopLayer and surfaces behavior.assume",
    regen: true,
    args: ["--view", "shopLayer"],
    edits: [
      create("theory/calc_alg.vdmsl", CALC_ALG_VDM),
      create(LEDGER, CALC_LEDGER_VDM),
      create(FLOW, calcFlowQnt(5)),
      create(
        "behavior/calc_helper.qnt",
        `module calc_helper {
  import calc_alg as C from "../.gen/contract"

  pure def mkLeaf(n: int): C::CalcGraph = Map(
    0 -> C::CalcNode_LitNode({ num: n }),
  )

  assume badAssume = true
}
`,
      ),
    ],
    outputIncludes: ["error [quint/behavior.assume] behavior calc_helper", "assume badAssume"],
  },
  {
    id: "theory-helper-qnt-scope-names",
    expect: "behavior.names",
    description: "Quint helper importing only a lowered theory module with colliding export name maps to elements shop.ledger under --view shopLayer and surfaces behavior.names",
    regen: true,
    args: ["--view", "shopLayer"],
    edits: [
      create("theory/calc_alg.vdmsl", CALC_ALG_VDM),
      create(LEDGER, CALC_LEDGER_VDM),
      create(FLOW, calcFlowQnt(5)),
      create(
        "behavior/calc_helper.qnt",
        `module calc_helper {
  import calc_alg as C from "../.gen/contract"

  pure def mkLeaf(n: int): C::CalcGraph = Map(
    0 -> C::CalcNode_LitNode({ num: n }),
  )

  pure def evalGraph(x: int): int = x
}
`,
      ),
    ],
    outputIncludes: ["error [quint/behavior.names] elements shop.ledger", "evalGraph", "calc_alg"],
  },
  {
    id: "theory-helper-qnt-scope-names-hidden",
    expect: "-",
    expectPass: true,
    description: "behavior.names on Quint helper importing only a lowered theory module belongs to elements shop.ledger (not global) and hides under --view index",
    regen: true,
    args: ["--view", "index"],
    edits: [
      create("theory/calc_alg.vdmsl", CALC_ALG_VDM),
      create(LEDGER, CALC_LEDGER_VDM),
      create(FLOW, calcFlowQnt(5)),
      create(
        "behavior/calc_helper.qnt",
        `module calc_helper {
  import calc_alg as C from "../.gen/contract"

  pure def mkLeaf(n: int): C::CalcGraph = Map(
    0 -> C::CalcNode_LitNode({ num: n }),
  )

  pure def evalGraph(x: int): int = x
}
`,
      ),
    ],
    outputIncludes: ["out-of-view omitted"],
    outputExcludes: ["behavior.names", "evalGraph"],
  },
  {
    id: "theory-helper-qnt-base-modified-inside",
    expect: "-",
    expectPass: true,
    description: "modifying Quint helper importing only lowered theory under --view shopLayer --guard-base HEAD is in-view",
    regen: true,
    args: ["--view", "shopLayer", "--guard-base", "HEAD", ...FAST],
    baseline: baselineWithCalcHelper,
    edits: [{ file: "behavior/calc_helper.qnt", find: "num: n", replace: "num: n + 1" }],
    outputIncludes: ["HEAD", "shopLayer"],
    outputExcludes: ["out-of-view change since"],
  },
  {
    id: "theory-helper-qnt-base-modified-outside",
    expect: "-",
    expectPass: true,
    description: "modifying Quint helper importing only lowered theory under --view index --guard-base HEAD reports out-of-view assigned to ssot-write-behavior",
    regen: true,
    args: ["--view", "index", "--guard-base", "HEAD"],
    baseline: baselineWithCalcHelper,
    edits: [{ file: "behavior/calc_helper.qnt", find: "num: n", replace: "num: n + 1" }],
    outputIncludes: ["guard: out-of-view change since HEAD: behavior/calc_helper.qnt", "delegate to ssot-write-behavior (target: calc_helper)"],
  },
  {
    id: "theory-helper-qnt-base-deleted-inside",
    expect: "-",
    expectPass: true,
    description: "deleting Quint helper importing only lowered theory (with theory removed) under --view shopLayer --guard-base HEAD stays in-view via importersAtRev",
    regen: true,
    args: ["--view", "shopLayer", "--guard-base", "HEAD", ...FAST],
    baseline: baselineWithDeletedCalcHelper,
    edits: [create(LEDGER, BASE_LEDGER_TEXT), create(FLOW, BASE_FLOW_TEXT)],
    outputIncludes: ["HEAD", "shopLayer"],
    outputExcludes: ["out-of-view change since"],
  },
  {
    id: "theory-helper-qnt-base-deleted-outside",
    expect: "-",
    expectPass: true,
    description: "deleting Quint helper importing only lowered theory (with theory removed) under --view index --guard-base HEAD reports out-of-view assigned to ssot-write-behavior",
    regen: true,
    args: ["--view", "index", "--guard-base", "HEAD"],
    baseline: baselineWithDeletedCalcHelper,
    edits: [create(LEDGER, BASE_LEDGER_TEXT), create(FLOW, BASE_FLOW_TEXT)],
    outputIncludes: ["behavior/calc_helper.qnt", "delegate to ssot-write-behavior (target: calc_helper)"],
  },
  {
    id: "theory-base-modified-outside",
    expect: "-",
    expectPass: true,
    description: "--view index --guard-base HEAD assigns out-of-view modified theory/*.vdmsl to ssot-write-theory",
    regen: false,
    args: ["--view", "index", "--guard-base", "HEAD"],
    baseline: baselineWithTShop,
    edits: [{ file: "theory/t_shop.vdmsl", find: "MIN_AMT : nat = 1;", replace: "MIN_AMT : nat = 2;" }],
    outputIncludes: ["guard: out-of-view change since HEAD: theory/t_shop.vdmsl", "delegate to ssot-write-theory (target: t_shop)"],
  },
  {
    id: "theory-base-deleted-outside",
    expect: "-",
    expectPass: true,
    description: "--view index --guard-base HEAD assigns out-of-view deleted theory/*.vdmsl (by HEAD importers) to ssot-write-theory",
    regen: false,
    args: ["--view", "index", "--guard-base", "HEAD"],
    baseline: baselineWithDeletedTShop,
    edits: LEDGER_REMOVE_T_SHOP_EDITS,
    outputIncludes: ["theory/t_shop.vdmsl", "delegate to ssot-write-theory (target: t_shop)"],
  },
  {
    id: "theory-base-deleted-inside",
    expect: "-",
    expectPass: true,
    description: "deleting theory/*.vdmsl previously imported by shop.ledger under --view shopLayer --guard-base HEAD stays in-view",
    regen: false,
    args: ["--view", "shopLayer", "--guard-base", "HEAD"],
    baseline: baselineWithDeletedTShop,
    edits: LEDGER_REMOVE_T_SHOP_EDITS,
    outputIncludes: ["HEAD", "shopLayer"],
    outputExcludes: ["out-of-view change since"],
  },
  {
    id: "theory-base-added-unattached",
    expect: "-",
    expectPass: true,
    description: "--view index --guard-base HEAD assigns newly added unattached theory/*.vdmsl to ssot-write-theory",
    regen: false,
    args: ["--view", "index", "--guard-base", "HEAD"],
    baseline: baseBaseline,
    edits: [create("theory/fresh.vdmsl", "module fresh\ndefinitions\nvalues\n  K : nat = 1;\nend fresh\n")],
    outputIncludes: ["theory/fresh.vdmsl", "delegate to ssot-write-theory (target: fresh)"],
  },
];

export const statusCases: readonly StatusCase[] = [
  {
    id: "status-theory-before-contract-and-quint",
    description: "theory VDM compile error (tier 1) precedes contract VDM compile error (tier 2) and Quint error (tier 3)",
    regen: false,
    edits: [
      create(
        "theory/bad_theory.vdmsl",
        `module bad_theory
definitions
values
  BAD : nat = true;
end bad_theory
`,
      ),
      { file: LEDGER, find: "post entries = entries~ munion {o |-> amount};", replace: "post entries = entries~ munion {o |-> amountX};" },
      { file: FLOW, find: "  val safety =", replace: "  val invalid: int = false\n  val safety =" },
    ],
    expect: { skill: "ssot-write-theory", target: "bad_theory" },
  },
  {
    id: "status-theory-module-before-contract-po",
    description: "theory.module error (tier 1) precedes contract po.failed error (tier 2) and Quint error (tier 3)",
    regen: false,
    edits: [
      create(
        "theory/bad_state.vdmsl",
        `module bad_state
definitions
state S of
  n : nat
init s == s = mk_S(0)
end
end bad_state
`,
      ),
      {
        file: LEDGER,
        find: "  close(o : OrderId) r : Closed\n  ext rd entries\n      wr closed\n  pre o in set dom entries\n  post closed = closed~ union {o} and r = <Closed>;",
        replace:
          "  close(o : OrderId) r : Closed\n  ext rd entries\n      wr closed\n  pre o in set dom entries\n  post closed = closed~ union {o} and r = <Closed> and false;",
      },
      { file: FLOW, find: "  val safety =", replace: "  val invalid: int = false\n  val safety =" },
    ],
    expect: { skill: "ssot-write-theory", target: "bad_state" },
  },
  {
    id: "status-likec4-before-theory",
    description: "LikeC4 error (tier 0) precedes theory VDM error (tier 1) and contract VDM error (tier 2)",
    regen: false,
    edits: [
      { file: C4, find: "  tag contract\n", replace: "  element database\n  tag contract\n" },
      create(
        "theory/bad_theory.vdmsl",
        `module bad_theory
definitions
values
  BAD : nat = true;
end bad_theory
`,
      ),
      { file: LEDGER, find: "post entries = entries~ munion {o |-> amount};", replace: "post entries = entries~ munion {o |-> amountX};" },
    ],
    expect: { skill: "ssot-write-level", target: "index" },
  },
  {
    id: "status-theory-po-before-quint",
    description: "theory law_* PO failure (tier 1) precedes Quint error (tier 3)",
    regen: false,
    edits: [
      create(
        "theory/bad_law.vdmsl",
        `module bad_law
exports
  functions law_broken : nat +> bool
definitions
functions
  law_broken : nat +> bool
  law_broken(x) == x < 1
  post RESULT;
end bad_law
`,
      ),
      { file: FLOW, find: "  val safety =", replace: "  val invalid: int = false\n  val safety =" },
    ],
    expect: { skill: "ssot-write-theory", target: "bad_law" },
  },
];

async function runCli(args: readonly string[]): Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }> {
  const r = await runSsot(args);
  return { code: r.code, stdout: r.stdout, stderr: r.stderr };
}

export async function verifyTheoryRuntime(): Promise<number> {
  let checks = 0;
  const dir = scratchDir("ssot-theory-runtime-");
  try {
    const polyFile = join(dir, "poly_check.vdmsl");
    writeFileSync(
      polyFile,
      `module poly_check
exports
  types struct Tree
  functions
    polyId[@A] : @A -> @A;
    polyPair[@A, @B] : @A * @B -> @A;
    childCount : Tree -> nat
definitions
types
  Tree :: children : seq of Tree;
functions
  polyId[@A] : @A -> @A
  polyId(x) == x
  pre x = x
  post RESULT = x;

  polyPair[@A, @B] : @A * @B -> @A
  polyPair(a, -) == a
  post RESULT = a;

  childCount : Tree -> nat
  childCount(t) == len t.children;
end poly_check
`,
    );
    const compiled = await compileVdm([polyFile], () => global);
    assert.equal(compiled.kind, "ok", `compileVdm failed: ${JSON.stringify(compiled)}`);
    checks++;
    const polyMod = compiled.project.modules.find((m) => m.name === "poly_check");
    assert.ok(polyMod, "missing poly_check module");
    const polyIdDef = polyMod.definitions.find((d) => d.category === "function" && d.name === "polyId");
    assert.ok(polyIdDef && polyIdDef.category === "function");
    assert.deepEqual(polyIdDef.typeParams, ["A"]);
    const polySamples = await samplePredicates((await admitted([polyFile])).ready, null);
    assert.equal(polySamples.has(predicateKey("poly_check", "pre_polyId")), false);
    assert.equal(polySamples.has(predicateKey("poly_check", "post_polyId")), false);
    checks += 3;
    const polyPairDef = polyMod.definitions.find((d) => d.category === "function" && d.name === "polyPair");
    assert.ok(polyPairDef && polyPairDef.category === "function");
    assert.deepEqual(polyPairDef.typeParams, ["A", "B"]);
    checks++;

    const recTheory = join(dir, "rec_theory.vdmsl");
    const recBoxState = join(dir, "rec_state_box.vdmsl");
    const recBoxOp = join(dir, "rec_op_box.vdmsl");
    writeFileSync(
      recTheory,
      `module rec_theory
exports
  types struct Leaf; struct Branch; struct Ast
definitions
types
  Leaf :: n : nat;
  Branch :: left : Ast right : Ast;
  Ast = Leaf | Branch;
end rec_theory
`,
    );
    writeFileSync(
      recBoxState,
      `module rec_state_box
imports
  from rec_theory types Ast renamed Ast; Leaf renamed Leaf
exports
  operations setAst : Ast ==> ()
definitions
state Hold of
  cur : Ast
init s == s = mk_Hold(mk_Leaf(0))
end
operations
  setAst(a : Ast)
  ext wr cur
  post cur = a;
end rec_state_box
`,
    );
    writeFileSync(
      recBoxOp,
      `module rec_op_box
imports
  from rec_theory types Ast renamed Ast
exports
  operations inspect : Ast ==> nat
definitions
operations
  inspect(a : Ast) r : nat
  post r = 1;
end rec_op_box
`,
    );
    const examples = await contractExamples((await admitted([recTheory, recBoxState, recBoxOp])).ready);
    const stateEx = examples.find((m) => m.name === "rec_state_box");
    assert.ok(stateEx && stateEx.skipped !== null && stateEx.skipped.kind === "recursiveType", `expected skipped recursive state box, got ${JSON.stringify(stateEx)}`);
    checks++;
    const opBoxEx = examples.find((m) => m.name === "rec_op_box");
    assert.ok(opBoxEx && opBoxEx.skipped === null, `expected opBoxEx not module-skipped, got ${JSON.stringify(opBoxEx)}`);
    const inspectEx = opBoxEx.operations.find((op) => op.name === "inspect");
    assert.ok(inspectEx && inspectEx.skipped !== null && inspectEx.skipped.kind === "recursiveType", `expected skipped recursive op, got ${JSON.stringify(inspectEx)}`);
    checks++;

    const design = join(dir, "design");
    cpSync(BASE_DIR, design, { recursive: true });
    mkdirSync(join(design, "theory"), { recursive: true });
    writeFileSync(join(design, "theory", "calc_alg.vdmsl"), CALC_ALG_VDM);
    writeFileSync(join(design, LEDGER), CALC_LEDGER_VDM);
    writeFileSync(join(design, FLOW), calcFlowQnt(5));

    const gen = await runCli(["gen", design]);
    assert.equal(gen.code, 0, `ssot gen failed: ${gen.stdout}\n${gen.stderr}`);
    const generatedQnt = readFileSync(join(design, ".gen", "contract.qnt"), "utf8");
    assert.ok(generatedQnt.includes("module calc_alg"), "expected on-demand module calc_alg in .gen/contract.qnt");
    assert.ok(generatedQnt.includes("type CalcGraph"), "expected reached CalcGraph in .gen/contract.qnt");
    assert.ok(generatedQnt.includes("type CalcNode"), "expected reached CalcNode in .gen/contract.qnt");
    assert.ok(!generatedQnt.includes("SyntaxSugar"), "unreached recursive SyntaxSugar must not be lowered into .gen/contract.qnt");
    assert.ok(!generatedQnt.includes("applyTwice"), "higher-order helper must not be lowered into .gen/contract.qnt");
    assert.ok(!generatedQnt.includes("polyId"), "polymorphic helper must not be lowered into .gen/contract.qnt");
    checks += 6;

    const evalRec = await runCli(["eval", design, "calc_alg", "sugarDepth(mk_AddSugar(mk_LitSugar(1), mk_AddSugar(mk_LitSugar(2), mk_LitSugar(3))))"]);
    assert.equal(evalRec.code, 0, `evalRec failed: ${evalRec.stdout} ${evalRec.stderr}`);
    assert.equal(evalRec.stderr.trim(), "");
    const recPayload = JSON.parse(evalRec.stdout) as { kind: string; text?: string };
    assert.equal(recPayload.kind, "value");
    assert.equal(recPayload.text, "2");
    checks += 2;

    const evalPoly = await runCli(["eval", design, "calc_alg", "polyId[nat](42)"]);
    assert.equal(evalPoly.code, 0, `evalPoly failed: ${evalPoly.stdout} ${evalPoly.stderr}`);
    assert.equal(evalPoly.stderr.trim(), "");
    const polyPayload = JSON.parse(evalPoly.stdout) as { kind: string; text?: string };
    assert.equal(polyPayload.kind, "value");
    assert.equal(polyPayload.text, "42");
    checks += 2;

    const evalHigherOrder = await runCli(["eval", design, "calc_alg", "applyTwice(lambda x : nat & x + 3, 10)"]);
    assert.equal(evalHigherOrder.code, 0, `evalHigherOrder failed: ${evalHigherOrder.stdout} ${evalHigherOrder.stderr}`);
    const hoPayload = JSON.parse(evalHigherOrder.stdout) as { kind: string; text?: string };
    assert.equal(hoPayload.kind, "value");
    assert.equal(hoPayload.text, "16");
    checks += 2;

    const factsDir = join(dir, "facts");
    mkdirSync(factsDir, { recursive: true });
    const aliasFile = join(factsDir, "graph_alias.vdmsl");
    const polyRefFile = join(factsDir, "poly_ref.vdmsl");
    const consumerFile = join(factsDir, "facts_consumer.vdmsl");
    writeFileSync(aliasFile, GRAPH_ALIAS_VDM);
    writeFileSync(polyRefFile, POLY_REF_VDM);
    writeFileSync(
      consumerFile,
      `module facts_consumer
imports
  from graph_alias
    types
      GraphA renamed GraphA;
      GraphB renamed GraphB;
      GraphC renamed GraphC;
      GraphD renamed GraphD
    functions
      takeGraphB : GraphB -> nat renamed takeGraphB,
  from poly_ref
    types
      Item renamed Item
    functions
      emptySet[@A] : () -> set of @A renamed emptySet
definitions
types
  Wrap :: g : GraphA;
values
  EMPTY_C : GraphC = {|->};
functions
  mkWrapped : () -> Wrap
  mkWrapped() == mk_Wrap({|->});
  callEmptyB : () -> nat
  callEmptyB() == takeGraphB({|->});
  emptyD : () -> GraphD
  emptyD() == {|->};
  usePolyItem : () -> nat
  usePolyItem() == card emptySet[Item]();
end facts_consumer
`,
    );
    const factsCompiled = await compileVdm([aliasFile, polyRefFile, consumerFile], () => global);
    assert.equal(factsCompiled.kind, "ok", `facts compileVdm failed: ${JSON.stringify(factsCompiled)}`);
    const consumerMod = factsCompiled.project.modules.find((m) => m.name === "facts_consumer");
    assert.ok(consumerMod, "missing facts_consumer module");
    for (const aliasName of ["GraphA", "GraphB", "GraphC", "GraphD"]) {
      assert.ok(
        consumerMod.structReads?.includes(`graph_alias\`${aliasName}`),
        `expected structReads to include graph_alias\`${aliasName}, got ${JSON.stringify(consumerMod.structReads)}`,
      );
      checks++;
    }
    assert.ok(
      consumerMod.references.includes("poly_ref`Item"),
      `expected references to include poly_ref\`Item via FuncInstantiation, got ${JSON.stringify(consumerMod.references)}`,
    );
    checks++;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return checks;
}

export async function verifyTheoryExplain(): Promise<number> {
  let checks = 0;
  const dir = scratchDir("ssot-theory-explain-");
  try {
    cpSync(BASE_DIR, dir, { recursive: true });
    mkdirSync(join(dir, "theory"), { recursive: true });
    const theoryPath = join(dir, "theory", "calc_alg.vdmsl");
    writeFileSync(theoryPath, CALC_ALG_VDM);
    writeFileSync(join(dir, LEDGER), CALC_LEDGER_VDM);
    writeFileSync(join(dir, FLOW), calcFlowQnt(5));

    const initial = await checkExplain(dir, "zh", { module: "calc_alg" });
    assert.equal(initial.error, null, `checkExplain failed: ${initial.error}`);
    assert.equal(initial.ok, false, "expected missing explain items initially");
    const calcItems = initial.items.filter((i) => i.carrier === "vdm" && i.module === "calc_alg");
    assert.ok(calcItems.length >= 4, `expected multiple calc_alg items, got ${calcItems.length}`);
    assert.ok(
      calcItems.every((i) => i.diagramId === "theory:calc_alg"),
      `every calc_alg explain item must have diagramId=theory:calc_alg, got ${JSON.stringify(calcItems.map((i) => i.diagramId))}`,
    );
    const polyBefore = calcItems.find((i) => i.key === "fn:polyId");
    assert.ok(polyBefore && polyBefore.currentVersion !== null, "missing fn:polyId formal item");
    assert.ok(calcItems.some((i) => i.key === "fn:evalGraph"), "missing fn:evalGraph formal item");
    assert.ok(calcItems.some((i) => i.key === "type:CalcGraph"), "missing type:CalcGraph formal item");
    checks += 6;

    const patch: Record<string, Omit<ExplainSidecarItem, "version">> = {};
    for (const item of calcItems) {
      if (!item.required) continue;
      if (item.key === "module") {
        patch[item.key] = { title: "计算规则汇总", summary: "有限有向图与通用计算规则" };
      } else {
        const clean = item.key.replace(/^[^:]+:/, "");
        patch[item.key] = { title: `${clean} 标题`, description: `${clean} 说明` };
      }
    }
    const written = await writeExplain(dir, "zh", "theory", "calc_alg", patch);
    const expectedSidecarPath = join(dir, "explain", "theory", "calc_alg.json");
    const wrongContractPath = join(dir, "explain", "contract", "calc_alg.json");
    assert.equal(written.file, expectedSidecarPath, `expected write to ${expectedSidecarPath}, got ${written.file}`);
    assert.ok(existsSync(expectedSidecarPath), "explain/theory/calc_alg.json must exist");
    assert.ok(!existsSync(wrongContractPath), "explain/contract/calc_alg.json must not be created for theory");
    const loaded = readExplainSidecar(dir, "zh", "vdm", "calc_alg", true);
    assert.ok(loaded !== null && loaded.module === "calc_alg" && loaded.items["fn:polyId"] !== undefined, "readExplainSidecar must read theory sidecar");
    const afterWrite = await checkExplain(dir, "zh", { module: "calc_alg" });
    assert.equal(afterWrite.ok, true, `expected calc_alg explain fresh, got ${JSON.stringify(afterWrite.summary)}`);
    assert.equal(afterWrite.summary.missing, 0);
    assert.equal(afterWrite.summary.stale, 0);
    checks += 7;

    const renamedPolyVdm = CALC_ALG_VDM.replace("polyId[@A] : @A -> @A", "polyId[@T] : @T -> @T").replace(
      "  polyId[@A] : @A -> @A\n",
      "  polyId[@T] : @T -> @T\n",
    );
    assert.notEqual(renamedPolyVdm, CALC_ALG_VDM, "typeParams rename edit must change source");
    writeFileSync(theoryPath, renamedPolyVdm);
    const afterTypeParamChange = await checkExplain(dir, "zh", { module: "calc_alg" });
    assert.equal(afterTypeParamChange.ok, false, "changing typeParams must invalidate fn:polyId");
    const polyAfter = afterTypeParamChange.items.find((i) => i.key === "fn:polyId");
    const evalAfter = afterTypeParamChange.items.find((i) => i.key === "fn:evalGraph");
    assert.ok(polyAfter && polyAfter.status === "stale", `expected fn:polyId stale, got ${JSON.stringify(polyAfter)}`);
    assert.notEqual(polyAfter.currentVersion, polyBefore.currentVersion, "typeParams change must change fn:polyId version hash");
    assert.ok(evalAfter && evalAfter.status === "fresh", `expected fn:evalGraph to stay fresh, got ${JSON.stringify(evalAfter)}`);
    checks += 4;

    writeFileSync(theoryPath, CALC_ALG_VDM);

    const rawSidecar = JSON.parse(readFileSync(expectedSidecarPath, "utf8")) as {
      schema: 1;
      carrier: "vdm";
      module: string;
      items: Record<string, ExplainSidecarItem>;
    };
    rawSidecar.items["fn:deletedTheoryFn"] = { version: "sha256:0000000000000000", title: "已删函数" };
    writeFileSync(expectedSidecarPath, `${JSON.stringify(rawSidecar, null, 2)}\n`);

    const orphanTheoryFile = join(dir, "explain", "theory", "deleted_theory.json");
    writeFileSync(
      orphanTheoryFile,
      `${JSON.stringify({
        schema: 1,
        carrier: "vdm",
        module: "deleted_theory",
        items: { module: { version: "sha256:1111111111111111", title: "已删理论" } },
      }, null, 2)}\n`,
    );

    mkdirSync(join(dir, "explain", "contract"), { recursive: true });
    writeFileSync(
      wrongContractPath,
      `${JSON.stringify({
        schema: 1,
        carrier: "vdm",
        module: "calc_alg",
        items: { module: { version: "sha256:2222222222222222", title: "误放契约目录的理论" } },
      }, null, 2)}\n`,
    );

    const cliCheck = await runCli(["explain", "check", dir, "--lang", "zh", "--json"]);
    assert.equal(cliCheck.code, 1, `expected explain check exit 1 with orphans, got ${cliCheck.code}`);
    const checkReport = JSON.parse(cliCheck.stdout) as ExplainReport;
    assert.ok(
      checkReport.items.some((i) => i.module === "calc_alg" && i.key === "fn:deletedTheoryFn" && i.status === "orphaned" && i.diagramId === "theory:calc_alg"),
      "must flag orphaned item inside explain/theory/calc_alg.json with diagramId=theory:calc_alg",
    );
    assert.ok(
      checkReport.items.some((i) => i.module === "deleted_theory" && i.status === "orphaned"),
      "must flag orphaned file explain/theory/deleted_theory.json",
    );
    assert.ok(
      checkReport.items.some((i) => i.module === "calc_alg" && i.key === "module" && i.status === "orphaned"),
      "must flag misplaced explain/contract/calc_alg.json as orphaned",
    );
    checks += 4;

    const cliPrune = await runCli(["explain", "prune", dir, "--lang", "zh", "--json"]);
    assert.equal(cliPrune.code, 0, `expected explain prune exit 0, got ${cliPrune.code}: ${cliPrune.stderr}`);
    const pruned = JSON.parse(cliPrune.stdout) as { prunedItems: number; removedFiles: number };
    assert.equal(pruned.prunedItems, 3, `expected 3 pruned items, got ${JSON.stringify(pruned)}`);
    assert.equal(pruned.removedFiles, 2, `expected 2 removed files, got ${JSON.stringify(pruned)}`);
    assert.ok(!existsSync(orphanTheoryFile), "deleted_theory.json must be removed by prune");
    assert.ok(!existsSync(wrongContractPath), "misplaced explain/contract/calc_alg.json must be removed by prune");
    assert.ok(existsSync(expectedSidecarPath), "valid explain/theory/calc_alg.json must remain");
    const afterPruneSidecar = readExplainSidecar(dir, "zh", "vdm", "calc_alg", true);
    assert.ok(afterPruneSidecar !== null && afterPruneSidecar.items["fn:deletedTheoryFn"] === undefined && afterPruneSidecar.items["fn:polyId"] !== undefined);
    const pruneAgain = await pruneExplain(dir, "zh");
    assert.equal(pruneAgain.prunedItems, 0);
    assert.equal(pruneAgain.removedFiles, 0);
    checks += 8;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return checks;
}

const RENDER_THEORY_VDM = `${CALC_ALG_VDM.replace(
  "  functions\n",
  "  values\n    DEFAULT_LIT : nat\n  functions\n",
).replace(
  "    polyId[@A] : @A -> @A\n",
  "    polyId[@A] : @A -> @A;\n    law_litEval : nat +> bool\n",
).replace(
  "\nfunctions\n",
  "\nvalues\n  DEFAULT_LIT : nat = 0;\nfunctions\n",
).replace(
  "end calc_alg",
  "  law_litEval : nat +> bool\n  law_litEval(n) == evalGraph({0 |-> mk_LitNode(n)}, 0) = n\n  post RESULT;\nend calc_alg",
)}`;

export async function verifyTheoryRender(): Promise<number> {
  let checks = 0;
  const dir = scratchDir("ssot-theory-render-");
  try {
    const withTheory = join(dir, "with-theory");
    cpSync(BASE_DIR, withTheory, { recursive: true });
    mkdirSync(join(withTheory, "theory"), { recursive: true });
    writeFileSync(join(withTheory, "theory", "calc_alg.vdmsl"), RENDER_THEORY_VDM);
    writeFileSync(join(withTheory, LEDGER), CALC_LEDGER_VDM);
    writeFileSync(join(withTheory, FLOW), calcFlowQnt(5));

    const [c4T, vdmT] = await Promise.all([
      compileLikeC4(join(withTheory, "structure")),
      compileVdm(
        [join(withTheory, "theory", "calc_alg.vdmsl"), join(withTheory, LEDGER), join(withTheory, API)],
        () => global,
      ),
    ]);
    assert.equal(c4T.kind, "ok");
    assert.equal(vdmT.kind, "ok");
    const ownerT = elementOfModule(c4T.structure);
    const layersT = projectLayers(c4T.structure, vdmT.project, ownerT, new Set(["calc_alg"]));
    const theoryLayerMod = layersT.modules.find((m) => m.module === "calc_alg");
    assert.ok(theoryLayerMod !== undefined && theoryLayerMod.tier === "theory" && theoryLayerMod.element === null);
    assert.ok(layersT.imports.some((i) => i.from === "shop_ledger" && i.to === "calc_alg"));
    const directSceneT = await projectLayersScene("zh", layersT, new Map(), new Map([["calc_alg", { kind: "theory", diagram: "theory:calc_alg", node: null }]]), {}, [], new Map());
    const drawnLayersT = sceneDrawing({ id: "layers", kind: "layers", c4Level: "layers", title: "规则依赖全景", description: "谁引用了谁的定义", scene: directSceneT }, "zh");
    const exportedLayersSvgT = serializeSceneSvg({ title: "规则依赖全景", description: "谁引用了谁的定义", scene: directSceneT }, "zh");
    const theoryCard = drawnLayersT.cards[directSceneT.nodes.findIndex((n) => n.id === "calc_alg")];
    assert.ok(drawnLayersT.tiers.some((t) => t.label === "共享业务规则") && exportedLayersSvgT.includes("共享业务规则"), "layers drawing and SVG with theory must include the 共享业务规则 tier");
    assert.ok(drawnLayersT.legend.some((item) => item.label === "打开该模块的共享业务规则"), "layers legend with theory must explain theory pill");
    assert.ok(theoryCard?.status?.tone === "theory" && exportedLayersSvgT.includes('data-node="calc_alg"'), "layers scene must render calc_alg node with the theory status");
    checks += 5;

    const siteT = await buildSite(join(withTheory, "structure"), "zh");
    assert.equal(siteT.kind, "ok", `buildSite(withTheory) failed: ${siteT.kind === "failed" ? JSON.stringify(siteT.diagnostics) : ""}`);
    const byIdT = new Map(siteT.diagrams.map((d) => [d.id, d]));

    const theorySummary = byIdT.get("theory:calc_alg");
    assert.ok(theorySummary !== undefined && theorySummary.kind === "theory" && theorySummary.parent === "layers");
    assert.equal("content" in theorySummary, false);
    assert.ok(siteT.workbench.contracts["calc_alg"]?.operations.some((op) => op.signaturePlain.includes("[@A]")), "workbench theory must render polymorphic typeParams [@A]");
    assert.ok(siteT.workbench.contracts["calc_alg"]?.rawSummary.includes("polyId[@A]"), "workbench theory rawSummary must render polyId[@A]");
    const theoryExamples = byIdT.get("examples:calc_alg");
    assert.ok(theoryExamples !== undefined && theoryExamples.kind === "examples" && theoryExamples.parent === "theory:calc_alg", "theory module must export its function examples board");
    for (const prefix of ["box:", "promises:", "types:", "access:", "composition:", "properties:"]) {
      assert.equal(siteT.diagrams.some((d) => d.id.startsWith(prefix)), false, `buildSite must not produce ${prefix} review diagram`);
    }
    checks += 11;

    const siteLayersT = byIdT.get("layers");
    assert.ok(siteLayersT !== undefined && !("content" in siteLayersT) && siteLayersT.scene != null);
    assert.ok(serializeSceneSvg({ title: siteLayersT.title, description: siteLayersT.description, scene: siteLayersT.scene }, "zh").includes("共享业务规则"));
    const sceneT = siteLayersT.scene;
    assert.ok(sceneT !== undefined && sceneT !== null);
    const theoryNodeT = sceneT.nodes.find((n) => n.id === "calc_alg");
    assert.ok(
      theoryNodeT !== undefined &&
        theoryNodeT.kind === "theory" &&
        theoryNodeT.elementFqn === null &&
        theoryNodeT.primaryOpenId === "theory:calc_alg",
    );
    assert.ok(
      sceneT.tierBands.some((b) => b.tier === "theory" && b.label === "共享业务规则"),
      "layers scene must include theory tierBand with label 共享业务规则",
    );
    assert.ok(sceneT.legend.some((l) => l.id === "kind:theory" && l.label === "共享业务规则"), "layers scene legend must include kind:theory");
    checks += 5;

    const wbCalc = siteT.workbench.contracts["calc_alg"];
    assert.ok(wbCalc !== undefined, "workbench must include calc_alg");
    assert.equal(wbCalc.kind, "theory");
    assert.equal(wbCalc.tier, "theory");
    assert.equal(wbCalc.elementFqn, null);
    assert.equal(wbCalc.elementTitle, "共享业务规则");
    assert.equal(wbCalc.homeViewId, null);
    assert.equal(wbCalc.access, null);
    assert.equal(wbCalc.state, null);
    const wbPoly = wbCalc.operations.find((op) => op.name === "polyId");
    assert.ok(wbPoly !== undefined);
    assert.deepEqual(wbPoly.typeParams, ["A"]);
    assert.ok(wbPoly.signaturePlain.includes("polyId[@A]"), `signaturePlain missing [@A]: ${wbPoly.signaturePlain}`);
    assert.ok(wbPoly.signatureRaw.includes("polyId[@A]"), `signatureRaw missing [@A]: ${wbPoly.signatureRaw}`);
    const wbLaw = wbCalc.operations.find((op) => op.name === "law_litEval");
    assert.ok(wbLaw !== undefined && wbLaw.isLaw === true, "workbench must mark law_litEval with isLaw=true");
    assert.ok(wbCalc.values?.some((v) => v.name === "DEFAULT_LIT"), "workbench must expose theory values");
    assert.ok(wbCalc.importedBy.some((imp) => imp.module === "shop_ledger" && imp.kind === "contract"));
    const wbLedger = siteT.workbench.contracts["shop_ledger"];
    assert.ok(wbLedger !== undefined && wbLedger.imports.some((imp) => imp.module === "calc_alg" && imp.kind === "theory"));
    checks += 15;

    const syntheticDiag = diag("hint.export", theory("calc_alg", ["shop.ledger"]), null, "测试理论诊断", "info");
    const viewerT = projectViewer("Shop With Theory", siteT.diagrams, { kind: "ok", diagnostics: 1, items: [syntheticDiag] }, siteT.workbench, null, (text) => text, "zh");
    assert.ok(
      viewerT.entries.some((e) => e.diagram === "theory:calc_alg" && e.section === "contract" && e.parent === "layers"),
      "viewer entries must expose theory:calc_alg under contract section with parent layers",
    );
    assert.ok(!viewerT.entries.some((e) => e.diagram === "box:calc_alg" || e.diagram === "access:calc_alg"));
    assert.ok(viewerT.entries.some((e) => e.diagram === "examples:calc_alg" && e.parent === "theory:calc_alg"));
    assert.ok(viewerT.html.includes("theory:calc_alg"), "viewer HTML must embed theory:calc_alg");
    assert.ok(viewerT.html.includes("polyId[@A]"), "viewer HTML must include [@A] rendering");
    const dataMatchT = /<script type="application\/json" id="ssot-data">([\s\S]*?)<\/script>/.exec(viewerT.html);
    assert.ok(dataMatchT !== null, "viewer HTML missing ssot-data script");
    const payloadT = JSON.parse(dataMatchT[1]!) as {
      diagnostics: { rule: string; diagramId: string | null; elementFqn: string | null }[];
    };
    assert.ok(
      payloadT.diagnostics.some((d) => d.rule === "hint.export" && d.diagramId === "theory:calc_alg" && d.elementFqn === "shop.ledger"),
      `theory diagnostic must resolve to diagramId=theory:calc_alg, got ${JSON.stringify(payloadT.diagnostics)}`,
    );
    checks += 5;

    const noTheory = join(dir, "no-theory");
    cpSync(BASE_DIR, noTheory, { recursive: true });
    const [c4Plain, vdmPlain] = await Promise.all([
      compileLikeC4(join(noTheory, "structure")),
      compileVdm([join(noTheory, LEDGER), join(noTheory, API)], () => global),
    ]);
    assert.equal(c4Plain.kind, "ok");
    assert.equal(vdmPlain.kind, "ok");
    const layersPlain = projectLayers(c4Plain.structure, vdmPlain.project, elementOfModule(c4Plain.structure));
    assert.ok(layersPlain.modules.every((m) => m.tier !== "theory"), "non-theory projectLayers must have no theory tier");
    const directScenePlain = await projectLayersScene("zh", layersPlain, new Map(), new Map(), {}, [], new Map());
    const drawnLayersPlain = sceneDrawing({ id: "layers", kind: "layers", c4Level: "layers", title: "规则依赖全景", description: "谁引用了谁的定义", scene: directScenePlain }, "zh");
    const exportedLayersSvgPlain = serializeSceneSvg({ title: "规则依赖全景", description: "谁引用了谁的定义", scene: directScenePlain }, "zh");
    assert.ok(!JSON.stringify(drawnLayersPlain).includes("共享业务规则") && !exportedLayersSvgPlain.includes("共享业务规则"), "non-theory layers drawing and SVG must omit 共享业务规则");
    checks += 2;

    const sitePlain = await buildSite(join(noTheory, "structure"), "zh");
    assert.equal(sitePlain.kind, "ok");
    assert.ok(sitePlain.diagrams.every((d) => d.kind !== "theory" && !d.id.startsWith("theory:")), "non-theory site must have no theory diagrams");
    const siteLayersPlain = sitePlain.diagrams.find((d) => d.id === "layers");
    assert.ok(siteLayersPlain !== undefined && !("content" in siteLayersPlain) && siteLayersPlain.scene != null);
    assert.ok(!serializeSceneSvg({ title: siteLayersPlain.title, description: siteLayersPlain.description, scene: siteLayersPlain.scene }, "zh").includes("共享业务规则"), "non-theory site layers SVG must omit 共享业务规则");
    const scenePlain = siteLayersPlain.scene;
    assert.ok(scenePlain !== undefined && scenePlain !== null);
    assert.ok(scenePlain.nodes.every((n) => n.kind !== "theory"), "non-theory layers scene must have no theory nodes");
    assert.ok(
      scenePlain.tierBands.every((b) => b.tier !== "theory" && b.label !== "共享业务规则"),
      "non-theory layers scene must omit theory tierBand",
    );
    assert.ok(scenePlain.legend.every((l) => l.id !== "kind:theory"), "non-theory layers scene must omit kind:theory legend");
    assert.ok(
      Object.values(sitePlain.workbench.contracts).every((c) => c.kind === "contract"),
      "non-theory workbench must contain only contract modules",
    );
    const viewerPlain = projectViewer("Shop Plain", sitePlain.diagrams, { kind: "ok", diagnostics: 0, items: [] }, sitePlain.workbench, null, (text) => text, "zh");
    assert.ok(viewerPlain.entries.every((e) => !e.diagram.startsWith("theory:")), "non-theory viewer entries must have no theory diagrams");
    checks += 8;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return checks;
}
