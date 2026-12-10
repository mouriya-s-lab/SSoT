// Pure VDM-SL 理论层（design/theory/*.vdmsl）测试：
// 1. theory.module 校验；2. 三层 contract.layering / contract.imports；
// 3. 按需 Quint 降级与回放（含不透明构造入口）；4. Vdm.java 崩溃修复（多态 pre/post、递归例子、直接自递归记录）；
// 5. law_* QuickCheck PO 与 hints.ts（structReads、single-business、私有辅助不撞名）；
// 6. --scope、--base、status 四级优先级与 ssot eval。
import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileVdm, contractExamples } from "../../scripts/src/compile/vdm";
import { global } from "../../scripts/src/diag";
import type { Edit } from "../mutations";
import type { Baseline, FixtureMutation } from "../run";
import type { StatusCase } from "../status";

const HERE = import.meta.dir;
const BASE_DIR = join(HERE, "..", "base");
const SSOT = join(HERE, "..", "..", "scripts", "ssot.ts");

const C4 = "structure/model.c4";
const LEDGER = "contract/shop.ledger.vdmsl";
const API = "contract/shop.api.vdmsl";
const FLOW = "behavior/flow.qnt";

const FAST = ["--samples", "5", "--steps", "12"] as const;

const create = (file: string, replace: string): Edit => ({ file, find: null, replace });

// 共享的理论夹具：同时导出被契约盒子使用的有限 DAG/记录类型与仅供 VDM 内部的递归 AST + 高阶/多态辅助函数。
const CALC_ALG_VDM = `-- 带 DAG 折叠、递归语法糖、高阶与多态辅助函数的纯理论。
module calc_alg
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

// 1-6. 覆盖所有理论层规则的夹具突变。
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

export const mutations: readonly FixtureMutation[] = [
  // ---- 1. theory.module 校验 ----
  {
    id: "theory-module-valid",
    expect: "-",
    expectPass: true,
    description: "合法纯理论模块（仅有 types/values/functions，无 state/operations）通过 check",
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
    description: "theory/ 下含点号的文件名被 theory.module 拒绝",
    regen: false,
    edits: [create("theory/bad.name.vdmsl", "module bad_name\ndefinitions\nvalues\n  X : nat = 1;\nend bad_name\n")],
    outputIncludes: ["文件名不合法"],
  },
  {
    id: "theory-module-reserved-contract",
    expect: "theory.module",
    description: "theory/contract.vdmsl 命中保留模块名被拒绝",
    regen: false,
    edits: [create("theory/contract.vdmsl", "module contract\ndefinitions\nvalues\n  X : nat = 1;\nend contract\n")],
    outputIncludes: ["保留模块名"],
  },
  {
    id: "theory-module-reserved-vdm",
    expect: "theory.module",
    description: "theory/Vdm.vdmsl 命中保留模块名被拒绝",
    regen: false,
    edits: [create("theory/Vdm.vdmsl", "module Vdm\ndefinitions\nvalues\n  X : nat = 1;\nend Vdm\n")],
    outputIncludes: ["保留模块名"],
  },
  {
    id: "theory-module-collide-contract",
    expect: "theory.module",
    description: "理论模块名与 #contract 元素的契约模块名冲突被拒绝",
    regen: false,
    edits: [create("theory/shop_ledger.vdmsl", "module shop_ledger\ndefinitions\nvalues\n  X : nat = 1;\nend shop_ledger\n")],
    outputIncludes: ["与 #contract 元素 shop.ledger 的契约模块重名"],
  },
  {
    id: "theory-module-name-mismatch",
    expect: "theory.module",
    description: "理论文件内的模块名与文件名不一致被拒绝",
    regen: false,
    edits: [create("theory/arith.vdmsl", "module wrong_name\ndefinitions\nvalues\n  X : nat = 1;\nend wrong_name\n")],
    outputIncludes: ["理论模块名应与文件名一致（arith），实际 wrong_name"],
  },
  {
    id: "theory-module-state",
    expect: "theory.module",
    description: "理论模块不得声明 state",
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
    outputIncludes: ["不得声明 state S"],
  },
  {
    id: "theory-module-operations",
    expect: "theory.module",
    description: "理论模块不得声明 operations",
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
    outputIncludes: ["不得声明操作 ping"],
  },

  // ---- 2. 三层 contract.layering & contract.imports ----
  {
    id: "theory-layering-ok",
    expect: "-",
    expectPass: true,
    description: "Theory -> Theory 无环且 Contract Box -> Theory 通过分层与循环检查",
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
    outputExcludes: ["/contract.layering]", "/contract.imports]"],
  },
  {
    id: "theory-layering-import-box",
    expect: "contract.layering",
    description: "理论模块 import 契约盒子被 contract.layering 拒绝",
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
    outputIncludes: ["理论模块 bad_theory 不得 import 契约盒子 shop.ledger（shop_ledger）"],
  },
  {
    id: "theory-imports-cycle",
    expect: "contract.imports",
    description: "理论模块之间互相 import 成环被 contract.imports 拒绝",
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
    outputIncludes: ["error [vdm/contract.imports] theory cyc_a", "error [vdm/contract.imports] theory cyc_b", "{cyc_a, cyc_b}"],
  },

  // ---- 3. 按需 Quint 降级与回放 ----
  {
    id: "theory-ondemand-replay-ok",
    expect: "-",
    expectPass: true,
    description: "理论模块同时含有限 DAG 与 VDM-only 递归 AST + 高阶/多态函数：仅可达 DAG 降级进 contract.qnt 并通过模拟与回放",
    regen: true,
    args: FAST,
    edits: [
      create("theory/calc_alg.vdmsl", CALC_ALG_VDM),
      create(LEDGER, CALC_LEDGER_VDM),
      create(FLOW, calcFlowQnt(5)),
    ],
    outputIncludes: ["shop_ledger`recordCalc×"],
  },
  {
    id: "theory-ondemand-replay-post-fail",
    expect: "replay.post",
    description: "Quint 步违反理论模块折叠函数 evalGraph 的 post 时被 replay.post 捕获",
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
    description: "契约盒子直接把无不透明构造入口的递归理论类型暴露在操作签名里，被 gen.unmappable 拒绝",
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
    outputIncludes: ["递归类型，Quint 不能表示"],
  },
  {
    id: "theory-opaque-ctor-replay",
    expect: "-",
    expectPass: true,
    description: "带非递归显式构造入口的不透明递归理论类型经 opaqueEncoding 进入 Quint 并通过回放，且构造入口豁免 hint.export",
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
    outputIncludes: ["shop_ledger`recordExpr×"],
    outputExcludes: ["opaque_expr`mkLit 导出没有其他模块 import"],
  },

  // ---- 4. Vdm.java 崩溃修复（check 级覆盖） ----
  {
    id: "theory-poly-pre-post",
    expect: "-",
    expectPass: true,
    description: "带 pre/post 的多态函数 [@A] 不触发 Vdm.java 采样崩溃并正常通过 check",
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
    description: "无中间命名并类型的直接自递归记录不导致 Vdm.java Facts 栈溢出",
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

  // ---- 5. law_* QuickCheck PO & hints.ts ----
  {
    id: "theory-law-pass",
    expect: "-",
    expectPass: true,
    description: "导出的纯理论定律 law_*（post RESULT）通过 QuickCheck 且不报 hint.export 或 hint.sampled",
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
    outputExcludes: ["laws`law_addComm 导出没有其他模块 import", "post_law_addComm 的采样结果", "info [vdm/hint.sampled] theory laws"],
  },
  {
    id: "theory-law-fail",
    expect: "contract.po",
    description: "故意写错的理论定律 law_* 被 QuickCheck 以 error [vdm/contract.po] 与反例拦下",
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
    outputIncludes: ["error [vdm/contract.po]", "theory broken_law", "counterexample:"],
  },
  {
    id: "theory-struct-reads-suppressed",
    expect: "-",
    expectPass: true,
    description: "跨模块 mk_T / cases / 字段读均计入 structReads，消除对导入理论 struct 类型的误报 hint.struct-unread",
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
      "shapes`Boxed 为 struct 导出",
      "shapes`Tag 为 struct 导出",
      "shapes`Pair 为 struct 导出",
    ],
  },
  {
    id: "theory-single-business-hint",
    expect: "hint.single-business",
    expectPass: true,
    description: "仅被单一 #business 元素引用的理论定义触发 info hint.single-business",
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
    outputIncludes: ["info [vdm/hint.single-business]", "theory biz_only", "biz_only`BIZ_CAP 只被业务模块 shop_api 引用"],
  },
  {
    id: "theory-private-names-no-clash",
    expect: "-",
    expectPass: true,
    description: "理论模块的私有定义名（如 step、visit、container）不触发误报 behavior.names 或 vocab.slots",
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
    outputExcludes: ["/behavior.names]", "/vocab.slots]"],
  },

  // ---- 6. --scope 与 --base ----
  {
    id: "theory-scope-transitive-po",
    expect: "contract.po",
    description: "--scope 包含切片内盒子经理论依赖链传递引用到的理论 PO",
    regen: false,
    args: ["--scope", "shopLayer"],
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
    outputIncludes: ["error [vdm/contract.po]", "theory t_core", "law_core_bad"],
  },
  {
    id: "theory-scope-unattached-theory-module-err",
    expect: "theory.module",
    description: "未被任何盒子导入的坏理论（theory.module 错误）在 --scope 下依然暴露",
    regen: false,
    args: ["--scope", "index"],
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
    description: "未被任何盒子导入的坏理论（compile.vdm 语法/类型错误）在 --scope 下依然暴露",
    regen: false,
    args: ["--scope", "index"],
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
    id: "theory-base-modified-outside",
    expect: "-",
    expectPass: true,
    description: "--scope index --base HEAD 把越界修改的 theory/*.vdmsl 归属给 ssot-write-theory",
    regen: false,
    args: ["--scope", "index", "--base", "HEAD"],
    baseline: baselineWithTShop,
    edits: [{ file: "theory/t_shop.vdmsl", find: "MIN_AMT : nat = 1;", replace: "MIN_AMT : nat = 2;" }],
    outputIncludes: ["base 作用域 index 之外的改动：theory/t_shop.vdmsl：理论模块 t_shop → 交给 ssot-write-theory（scope t_shop）"],
  },
  {
    id: "theory-base-deleted-outside",
    expect: "-",
    expectPass: true,
    description: "--scope index --base HEAD 把越界删除的 theory/*.vdmsl（按 HEAD 时导入方归属）归属给 ssot-write-theory",
    regen: false,
    args: ["--scope", "index", "--base", "HEAD"],
    baseline: baselineWithDeletedTShop,
    edits: LEDGER_REMOVE_T_SHOP_EDITS,
    outputIncludes: ["theory/t_shop.vdmsl：理论模块 t_shop → 交给 ssot-write-theory（scope t_shop）"],
  },
  {
    id: "theory-base-deleted-inside",
    expect: "-",
    expectPass: true,
    description: "--scope shopLayer --base HEAD 下删除原被 shop.ledger 导入的 theory/*.vdmsl 属于当前切片，不报越界",
    regen: false,
    args: ["--scope", "shopLayer", "--base", "HEAD"],
    baseline: baselineWithDeletedTShop,
    edits: LEDGER_REMOVE_T_SHOP_EDITS,
    outputIncludes: ["base HEAD 之后没有落在作用域 shopLayer 之外的改动"],
  },
  {
    id: "theory-base-added-unattached",
    expect: "-",
    expectPass: true,
    description: "--scope index --base HEAD 新增未被切片内盒子导入的 theory/*.vdmsl 归属给 ssot-write-theory",
    regen: false,
    args: ["--scope", "index", "--base", "HEAD"],
    baseline: baseBaseline,
    edits: [create("theory/fresh.vdmsl", "module fresh\ndefinitions\nvalues\n  K : nat = 1;\nend fresh\n")],
    outputIncludes: ["theory/fresh.vdmsl：理论模块 fresh → 交给 ssot-write-theory（scope fresh）"],
  },
];

// 6. ssot status 四级优先级：LikeC4 (0) → Theory VDM (1) → Contract Box VDM (2) → Quint (3)
export const statusCases: readonly StatusCase[] = [
  {
    id: "status-theory-before-contract-and-quint",
    description: "理论 VDM 编译 error（tier 1）先于契约盒子 VDM 编译 error（tier 2）和 Quint error（tier 3）",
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
    expect: { skill: "ssot-write-theory", scope: "bad_theory" },
  },
  {
    id: "status-theory-module-before-contract-po",
    description: "理论 theory.module error（tier 1）先于契约盒子 contract.po error（tier 2）和 Quint error（tier 3）",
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
    expect: { skill: "ssot-write-theory", scope: "bad_state" },
  },
  {
    id: "status-likec4-before-theory",
    description: "LikeC4 error（tier 0）先于理论 VDM error（tier 1）和契约盒子 VDM error（tier 2）",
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
    expect: { skill: "ssot-write-level", scope: "index" },
  },
  {
    id: "status-theory-po-before-quint",
    description: "理论定律 law_* 的 PO 失败（tier 1）先于 Quint error（tier 3）",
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
    expect: { skill: "ssot-write-theory", scope: "bad_law" },
  },
];

async function runCli(args: readonly string[]): Promise<{ readonly code: number; readonly stdout: string; readonly stderr: string }> {
  const proc = Bun.spawn(["bun", SSOT, ...args], { stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  return { code, stdout, stderr };
}

/**
 * 编程式断言：
 * - Vdm.java Crash #1（多态函数 pre/post + typeParams 投影）、Crash #2（contractExamples 递归类型不 StackOverflowError）、直接自递归记录 Facts；
 * - 按需生成 .gen/contract.qnt 内容（含可达 DAG、不含未达递归 AST / 高阶 / 多态）；
 * - ssot eval 直接求值递归与多态理论函数。
 */
export async function verifyTheoryRuntime(): Promise<number> {
  let checks = 0;
  const dir = mkdtempSync("/tmp/ssot-theory-runtime-");
  try {
    // 1. Vdm.java Crash #1（多态 pre/post + typeParams 投影）与直接自递归记录 Facts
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
    const compiled = await compileVdm([polyFile], () => global, null);
    assert.equal(compiled.kind, "ok", `compileVdm failed: ${JSON.stringify(compiled)}`);
    checks++;
    const polyMod = compiled.project.modules.find((m) => m.name === "poly_check");
    assert.ok(polyMod, "missing poly_check module");
    const polyIdDef = polyMod.definitions.find((d) => d.category === "function" && d.name === "polyId");
    assert.ok(polyIdDef && polyIdDef.category === "function");
    assert.deepEqual(polyIdDef.typeParams, ["A"]);
    assert.equal(polyIdDef.preSample, null);
    assert.equal(polyIdDef.postSample, null);
    checks += 3;
    const polyPairDef = polyMod.definitions.find((d) => d.category === "function" && d.name === "polyPair");
    assert.ok(polyPairDef && polyPairDef.category === "function");
    assert.deepEqual(polyPairDef.typeParams, ["A", "B"]);
    checks++;

    // 2. Vdm.java Crash #2：契约盒子 state / 操作引用递归理论类型，contractExamples 干净跳过而不 StackOverflowError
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
    const examples = await contractExamples([recTheory, recBoxState, recBoxOp]);
    const stateEx = examples.find((m) => m.name === "rec_state_box");
    assert.ok(stateEx && stateEx.skipped !== null && stateEx.skipped.includes("递归类型不能枚举例子"), `expected skipped recursive state box, got ${JSON.stringify(stateEx)}`);
    checks++;
    const opBoxEx = examples.find((m) => m.name === "rec_op_box");
    assert.ok(opBoxEx && opBoxEx.skipped === null, `expected opBoxEx not module-skipped, got ${JSON.stringify(opBoxEx)}`);
    const inspectEx = opBoxEx.operations.find((op) => op.name === "inspect");
    assert.ok(inspectEx && inspectEx.skipped !== null && inspectEx.skipped.includes("递归类型不能枚举例子"), `expected skipped recursive op, got ${JSON.stringify(inspectEx)}`);
    checks++;

    // 3. 按需生成 .gen/contract.qnt 检查 + ssot eval 直接求值递归与多态理论函数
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

    // 4. ssot eval 求值递归函数（SyntaxSugar 深度）与多态函数（polyId[nat]）及 DAG 折叠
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
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return checks;
}
