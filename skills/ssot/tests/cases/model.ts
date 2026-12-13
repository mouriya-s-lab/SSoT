import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { compileBehavior } from "../../scripts/src/compile/quint";
import { compileVdm } from "../../scripts/src/compile/vdm";
import { format, global } from "../../scripts/src/diag";
import { generateContract } from "../../scripts/src/gen/contract";
import { QUINT_BUILTIN_TYPE_NAMES, QUINT_RESERVED_WORDS } from "../../scripts/src/gen/quint-names";
import { DATA, quintCommand } from "../../scripts/src/install";
import { projectComposition } from "../../scripts/src/render/composition";
import type { Edit } from "../mutations";
import type { FixtureMutation } from "../run";
import { guarded, type Verdict } from "../verdict";

const BASE = join(import.meta.dir, "..", "base");
const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");
const FLOW = "behavior/flow.qnt";
const CALC = "theory/calc.vdmsl";
const API = "contract/shop.api.vdmsl";
const LEDGER = "contract/shop.ledger.vdmsl";
const FAST = ["--samples", "5", "--steps", "12"] as const;

const create = (file: string, replace: string): Edit => ({ file, find: null, replace });

const MODEL_CALC = `-- 模型表夹具的纯理论。
module calc
exports
  types
    struct Pt
  functions
    pick : nat +> nat;
    double : nat -> nat;
    guess : nat -> nat;
    pair : nat * nat -> nat;
    shift : Pt -> Pt
definitions
types
  Pt :: x : nat y : nat;
functions
  pick(n : nat) r : nat
  pre n < 3
  post r >= n;

  double : nat -> nat
  double(n) == n + n;

  guess : nat -> nat
  guess(n) == is not yet specified
  pre n < 3;

  pair : nat * nat -> nat
  pair(a, b) == a + b;

  shift : Pt -> Pt
  shift(p) == mk_Pt(p.y, p.x);
end calc
`;

interface Tables {
  readonly pick: string;
  readonly double: string;
  readonly guess: string;
  readonly pair: string;
  readonly shift: string;
  readonly recordStep: string;
}

const PASSING: Tables = {
  pick: "setOfMaps(Set(0, 1, 2), Set(2, 3))",
  double: "Set(Map(0 -> 0, 1 -> 2, 2 -> 4))",
  guess: "setOfMaps(Set(0, 1, 2), Set(7, 8))",
  pair: "Set(Map((0, 1) -> 1, (2, 2) -> 4))",
  shift: "Set(Map({ x: 1, y: 2 } -> { x: 2, y: 1 }))",
  recordStep: "guessModel' = guessModel,",
};

const MODELS = ["pick", "double", "guess", "pair", "shift"] as const;
const KEEP = MODELS.map((m) => `    ${m}Model' = ${m}Model,`).join("\n");

const flow = (t: Tables): string => `// 下单、记账、关账的次序；下单金额由 calc 的模型表 pick 决定。
module flow {
  import contract.* from "../.gen/contract"
  import shop_ledger as L from "../.gen/contract"
  import shop_api as A from "../.gen/contract"
  import calc as C from "../.gen/contract"

  pure val ORDERS = Set("o1", "o2")

  var lastCall: Call
  var ledger: L::Ledger
  var placed: Set[str]
${MODELS.map((m) => `  var ${m}Model: C::Model_${m}`).join("\n")}

  action init = all {
    lastCall' = NoCall,
    ledger' = L::initial,
    placed' = Set(),
${MODELS.map((m) => `    nondet ${m}Table = ${t[m]}.oneOf()\n    ${m}Model' = ${m}Table,`).join("\n")}
  }

  action doPlace(o: str, amt: int): bool = all {
    not(o.in(placed)),
    lastCall' = shop_api(A::place({ o: o, amount: pickModel.get(amt - 1) + 1, result: A::Reply_Accepted })),
    ledger' = ledger,
    placed' = placed.union(Set(o)),
${KEEP}
  }

  action doRecord(o: str, amt: int): bool = all {
    o.in(placed),
    not(o.in(ledger.entries.keys())),
    lastCall' = shop_ledger(L::record({ o: o, amount: amt })),
    ledger' = { ...ledger, entries: ledger.entries.put(o, amt) },
    placed' = placed,
${KEEP.split("\n").filter((l) => !l.includes("guessModel'")).join("\n")}
    ${t.recordStep}
  }

  action doClose(o: str): bool = all {
    o.in(ledger.entries.keys()),
    not(o.in(ledger.closed)),
    lastCall' = shop_ledger(L::close({ o: o, result: L::Closed_Closed })),
    ledger' = { ...ledger, closed: ledger.closed.union(Set(o)) },
    placed' = placed,
${KEEP}
  }

  // 下单客户
  pure val participant_customer = Set("doPlace")
  // 账务
  pure val participant_accounting = Set("doRecord", "doClose")

  action step = {
    nondet o = ORDERS.oneOf()
    nondet amt = 1.to(3).oneOf()
    any { doPlace(o, amt), doRecord(o, amt), doClose(o) }
  }

  val safety = ledger.closed.subseteq(ledger.entries.keys())

  // 覆盖目标：两张订单都关账。
  val witnessBothClosed = ledger.closed.size() == 2
}
`;

const modelDesign = (t: Partial<Tables>): readonly Edit[] => [create(CALC, MODEL_CALC), create(FLOW, flow({ ...PASSING, ...t }))];

const NO_CALL_LEDGER = `-- 账本只有类型，没有操作。
module shop_ledger
exports
  types struct OrderId
definitions
types
  OrderId = token;
end shop_ledger
`;

const NO_CALL_API = `-- 回复只有类型，没有操作。
module shop_api
imports
  from shop_ledger types OrderId renamed OrderId
exports
  types struct Reply
definitions
types
  Reply = <Accepted> | <Rejected>;
end shop_api
`;

const noCallFlow = (table: string): string => `// 契约没有任何操作，行为里没有 Call 变量，只有计数器和 calc 的模型表。
module flow {
  import contract.* from "../.gen/contract"
  import calc as C from "../.gen/contract"

  var n: int
  var pickModel: C::Model_pick

  action init = all {
    n' = 0,
    nondet pickTable = ${table}.oneOf()
    pickModel' = pickTable,
  }

  action step = all {
    n' = n + 1,
    pickModel' = pickModel,
  }

  val safety = n >= 0

  val witnessTwo = n == 2
}
`;

const noCallDesign = (table: string): readonly Edit[] => [create(API, NO_CALL_API), create(LEDGER, NO_CALL_LEDGER), create(CALC, MODEL_CALC), create(FLOW, noCallFlow(table))];

const IMPLICIT_CALC = `-- 隐式函数被直接应用的纯理论。
module calc
exports
  types
    struct Box
  functions
    pick : nat +> nat;
    guess : nat -> nat;
    twice : nat -> nat;
    law_pick : nat -> bool
definitions
types
  Box :: v : nat
  inv b == b.v <> pick(0);
functions
  pick(n : nat) r : nat
  pre n < 3
  post r >= n;

  guess : nat -> nat
  guess(n) == is not yet specified;

  twice : nat -> nat
  twice(n) == pick(n) + 1
  pre pick(n) < 10
  post RESULT >= pick(n);

  law_pick : nat -> bool
  law_pick(n) == pick(n) >= n
  pre n < 3
  post RESULT;
end calc
`;

const IMPLICIT_OK_CALC = `-- 只经 pre_/post_ 谈论隐式函数、直接应用未定函数的纯理论。
module calc
exports
  functions
    pick : nat +> nat;
    guess : nat -> nat;
    twice : nat -> nat
definitions
functions
  pick(n : nat) r : nat
  pre n < 3
  post r >= n;

  guess : nat -> nat
  guess(n) == is not yet specified;

  twice : nat -> nat
  twice(n) == if n < 3 then guess(n) else n
  pre pre_pick(n)
  post post_pick(n, RESULT) or RESULT = n;
end calc
`;

const IMPLICIT_API = `-- 下单的请求与回复；金额下限经隐式函数 pick 给出。
module shop_api
imports
  from shop_ledger types OrderId renamed OrderId,
  from calc functions pick renamed pick
exports
  types struct Reply
  operations
    place : OrderId * nat ==> Reply
definitions
types
  Reply = <Accepted> | <Rejected>;
operations
  place(o : OrderId, amount : nat) r : Reply
  pre amount > 0 and amount >= pick(0)
  post true;
end shop_api
`;

const PICK_CALC = `-- 隐式函数 pick 的纯理论。
module calc
exports
  functions
    pick : nat +> nat
definitions
functions
  pick(n : nat) r : nat
  pre n < 3
  post r >= n;
end calc
`;

const apiWithOperation = (operation: string): string => `-- 下单的请求与回复；契约操作的写法由用例给出。
module shop_api
imports
  from shop_ledger types OrderId renamed OrderId,
  from calc functions pick renamed pick
exports
  types struct Reply
  operations
    place : OrderId * nat ==> Reply
definitions
types
  Reply = <Accepted> | <Rejected>;
operations
${operation}
end shop_api
`;

const CASES_BOTH_API = apiWithOperation(`  place : OrderId * nat ==> Reply
  place(o, amount) ==
    cases amount:
      0 -> if pick(0) > 0 then return <Accepted> else return <Rejected>,
      others -> if pick(amount) > 0 then return <Accepted> else return <Rejected>
    end
  pre amount > 0;`);

const CASES_OTHERS_API = apiWithOperation(`  place : OrderId * nat ==> Reply
  place(o, amount) ==
    cases amount:
      0 -> return <Rejected>,
      others -> if pick(amount) > 0 then return <Accepted> else return <Rejected>
    end
  pre amount > 0;`);

const ERRS_API = apiWithOperation(`  place(o : OrderId, amount : nat) r : Reply
  pre amount > 0
  post true
  errs TooSmall : amount > pick(amount) -> r = <Rejected>
       Busy : amount > 9 -> r = <Rejected> and pick(0) >= 0;`);

const RENAMED_API = apiWithOperation(`  place(o : OrderId, amount : nat) r : Reply
  pre amount > pick2(0)
  post true;`).replace("pick renamed pick\n", "pick renamed pick2\n");

const SAME_MODULE_CALC = `-- 隐式函数在本模块里被直接应用的纯理论。
module calc
exports
  functions
    pick : nat +> nat;
    twice : nat -> nat
definitions
functions
  pick(n : nat) r : nat
  pre n < 3
  post r >= n;

  twice : nat -> nat
  twice(n) == pick(n) + 1;
end calc
`;

const ADVICE_CALC = PICK_CALC.replace("    pick : nat +> nat\n", "    pick : nat +> nat;\n    post_pick : nat * nat +> bool\n");

const ADVICE_API = apiWithOperation(`  place(o : OrderId, amount : nat) r : Reply
  pre amount > 0 and post_pick(0, 1)
  post true;`).replace("pick renamed pick\n", "post_pick renamed post_pick\n");

const CROSS_MODULE_HINT = "post_pick 要先在 calc 里导出（exports functions post_pick），再在 shop_api 里导入（from calc functions post_pick）";

const VALUE_INIT_CALC = `-- 理论的值定义在初始化时应用了隐式函数 pick。
module calc
exports
  functions
    pick : nat +> nat
  values
    V : nat
definitions
functions
  pick(n : nat) r : nat
  pre n < 3
  post r >= n;
values
  V : nat = pick(2);
end calc
`;

const ledgerImportingPick = (find: string, replace: string): string => {
  const text = readFileSync(join(BASE, LEDGER), "utf8");
  assert.ok(text.includes(find) && text.includes("module shop_ledger\nexports"), `账本夹具里找不到 ${find}`);
  return text
    .replace("module shop_ledger\nexports", "module shop_ledger\nimports\n  from calc functions pick renamed pick\nexports")
    .replace(find, replace);
};

const STATE_INIT_LEDGER = ledgerImportingPick("init s == s = mk_Ledger({|->}, {})", "init s == s = mk_Ledger(if pick(1) >= 0 then {|->} else {|->}, {})");
const STATE_INV_LEDGER = ledgerImportingPick("inv mk_Ledger(es, cs) == cs subset dom es", "inv mk_Ledger(es, cs) == cs subset dom es and pick(0) >= 0");

const VALUE_INIT_EDITS: readonly Edit[] = [create(CALC, VALUE_INIT_CALC)];
const STATE_INIT_EDITS: readonly Edit[] = [create(CALC, PICK_CALC), create(LEDGER, STATE_INIT_LEDGER)];
const STATE_INV_EDITS: readonly Edit[] = [create(CALC, PICK_CALC), create(LEDGER, STATE_INV_LEDGER)];

const INIT_CASCADE: readonly string[] = [
  "error [vdm/compile.vdm]",
  "Cannot initialize contract state",
  "[vdm/gen.unmappable]",
  "[gen/gen.fresh]",
  "[quint/compile.quint]",
];
const KEYWORD_FIELDS = ["const", "var", "assume", "val", "type", "action", "run", "temporal", "nondet", "str", "any", "iff", "implies", "leadsTo", "match", "import", "export"] as const;

const LOWERCASE_TYPE = `-- 小写类型名：Quint 不接受，签名里碰到它的函数不生成模型表类型，类型也不降级。
module lowtype
exports
  types
    struct pt
  functions
    f : pt +> nat;
    ok : nat +> nat
definitions
types
  pt :: x : nat;
functions
  f(p : pt) r : nat
  post r = p.x;

  ok(n : nat) r : nat
  post r >= n;
end lowtype
`;

const builtinType = (): string => {
  const names = [...QUINT_BUILTIN_TYPE_NAMES];
  return `-- 与 Quint 内建名同名的类型：Quint 不接受，签名里碰到它们的函数不生成模型表类型，类型也不降级。
module builtin
exports
  types
${names.map((n) => `    struct ${n}`).join(";\n")}
  functions
${[...names.map((n) => `    use_${n} : ${n} +> nat`), "    ok : nat +> nat"].join(";\n")}
definitions
types
${names.map((n) => `  ${n} :: x : nat;`).join("\n")}
functions
${names.map((n) => `  use_${n}(p : ${n}) r : nat\n  post r = p.x;\n`).join("\n")}
  ok(n : nat) r : nat
  post r >= n;
end builtin
`;
};

const KEYWORD_RECORD = `-- 字段名是 Quint 保留字的记录：Quint 不接受，签名里碰到它的函数不生成模型表类型，类型也不降级。
module kwfield
exports
  types
    struct Item
  functions
    f : Item +> nat;
    ok : nat +> nat
definitions
types
  Item :: ${KEYWORD_FIELDS.map((k) => `${k} : nat`).join(" ")};
functions
  f(i : Item) r : nat
  post r >= 0;

  ok(n : nat) r : nat
  post r >= n;
end kwfield
`;

const OPTIONAL_UNION = `-- 命名类型是 optional 套匿名并类型：模型表类型照常生成。
module optm
exports
  types
    struct Mb
  functions
    pickMb : Mb +> nat
definitions
types
  Mb = [<A> | <B>];
functions
  pickMb(m : Mb) r : nat
  post (m = nil => r = 0) and (m <> nil => r > 0);
end optm
`;

const MAP_KEYS = `-- 单个形参是映射类型：模型表类型的键要加括号。
module mapk
exports
  types
    struct Tbl
  functions
    f : (map nat to nat) +> nat;
    g : Tbl +> nat
definitions
types
  Tbl = map (map nat to nat) to nat;
functions
  f(m : map nat to nat) r : nat
  post r = card dom m;

  g(t : Tbl) r : nat
  post r = card dom t;
end mapk
`;

const COLLISION_FUNCTION = `-- 用户函数 Model_g 与 g 的模型表类型同名：g 不生成模型表类型。
module collfn
exports
  functions
    g : nat +> nat;
    Model_g : nat -> nat
definitions
functions
  g(n : nat) r : nat
  post r >= n;

  Model_g : nat -> nat
  Model_g(n) == n + 1;
end collfn
`;

const COLLISION_TYPE = `-- 用户类型 Model_h 与 h 的模型表类型同名：h 不生成模型表类型。
module colltype
exports
  types
    struct Model_h
  functions
    h : nat +> nat;
    k : Model_h +> nat
definitions
types
  Model_h :: x : nat;
functions
  h(n : nat) r : nat
  post r >= n;

  k(p : Model_h) r : nat
  post r = p.x;
end colltype
`;

const DIAMOND_DEPTH = 32;

const diamond = (): string => `-- 菱形类型图：每层两个字段指向同一个下层类型，深度 ${DIAMOND_DEPTH}。
module dia
exports all
definitions
types
${Array.from({ length: DIAMOND_DEPTH }, (_, i) => `  T${i} :: a : T${i + 1} b : T${i + 1};`).join("\n")}
  T${DIAMOND_DEPTH} :: v : nat;
functions
  f(t : T0) r : nat
  post r >= 0;
end dia
`;

interface ModelVar {
  readonly name: string;
  readonly type: string;
  readonly table: string;
}

const modelFlow = (imports: readonly string[], vars: readonly ModelVar[], placeGuard: string | null = null): string => {
  const keep = vars.map((v) => `    ${v.name}' = ${v.name},`).join("\n");
  return `// 下单、记账、关账的次序；另带若干模型变量，初态选定后不再改变。
module flow {
  import contract.* from "../.gen/contract"
  import shop_ledger as L from "../.gen/contract"
  import shop_api as A from "../.gen/contract"
${imports.map((i) => `  ${i}`).join("\n")}

  pure val ORDERS = Set("o1", "o2")

  var lastCall: Call
  var ledger: L::Ledger
  var placed: Set[str]
${vars.map((v) => `  var ${v.name}: ${v.type}`).join("\n")}

  action init = all {
    lastCall' = NoCall,
    ledger' = L::initial,
    placed' = Set(),
${vars.map((v) => `    nondet ${v.name}Table = ${v.table}.oneOf()\n    ${v.name}' = ${v.name}Table,`).join("\n")}
  }

  action doPlace(o: str, amt: int): bool = all {
    not(o.in(placed)),${placeGuard === null ? "" : `\n    ${placeGuard},`}
    lastCall' = shop_api(A::place({ o: o, amount: amt, result: A::Reply_Accepted })),
    ledger' = ledger,
    placed' = placed.union(Set(o)),
${keep}
  }

  action doRecord(o: str, amt: int): bool = all {
    o.in(placed),
    not(o.in(ledger.entries.keys())),
    lastCall' = shop_ledger(L::record({ o: o, amount: amt })),
    ledger' = { ...ledger, entries: ledger.entries.put(o, amt) },
    placed' = placed,
${keep}
  }

  action doClose(o: str): bool = all {
    o.in(ledger.entries.keys()),
    not(o.in(ledger.closed)),
    lastCall' = shop_ledger(L::close({ o: o, result: L::Closed_Closed })),
    ledger' = { ...ledger, closed: ledger.closed.union(Set(o)) },
    placed' = placed,
${keep}
  }

  // 下单客户
  pure val participant_customer = Set("doPlace")
  // 账务
  pure val participant_accounting = Set("doRecord", "doClose")

  action step = {
    nondet o = ORDERS.oneOf()
    nondet amt = 1.to(3).oneOf()
    any { doPlace(o, amt), doRecord(o, amt), doClose(o) }
  }

  val safety = ledger.closed.subseteq(ledger.entries.keys())

  // 覆盖目标：两张订单都关账。
  val witnessBothClosed = ledger.closed.size() == 2
}
`;
};

const OPTIONAL_IMPORTS = ['import optm as O from "../.gen/contract"', 'import Vdm as Vdm from "../.gen/contract"'] as const;
const optionalFlow = (table: string): string => modelFlow(OPTIONAL_IMPORTS, [{ name: "pickModel", type: "O::Model_pickMb", table }]);
const MAP_IMPORTS = ['import mapk as M from "../.gen/contract"'] as const;
const mapFlow = (f: string, g: string): string =>
  modelFlow(MAP_IMPORTS, [
    { name: "fModel", type: "M::Model_f", table: f },
    { name: "gModel", type: "M::Model_g", table: g },
  ]);

const OPTIONAL_TABLE = "Set(Map(Vdm::Nil -> 0, Vdm::Some(O::Mb_A) -> 1, Vdm::Some(O::Mb_B) -> 2))";
const MAP_F_TABLE = "Set(Map(Map(0 -> 5) -> 1, Map(0 -> 5, 1 -> 6) -> 2))";
const MAP_G_TABLE = "Set(Map(Map(Map(0 -> 1) -> 7) -> 1, Map(Map(0 -> 1) -> 7, Map(1 -> 2) -> 8) -> 2))";

const SILENT: readonly string[] = ["gen.names", "gen.unmappable", "compile.quint"];

const at = (text: string, file: string, needle: string): string => {
  const line = text.split("\n").findIndex((l) => l.includes(needle));
  if (line < 0) throw new Error(`夹具里找不到 ${needle}`);
  return `${file}:${line + 1}:`;
};

const COLLISION_TYPE_IMPORTS = ['import colltype as C from "../.gen/contract"'] as const;
const collisionTypeFlow = (): string =>
  modelFlow(COLLISION_TYPE_IMPORTS, [
    { name: "kModel", type: "C::Model_k", table: "Set(Map({ x: 0 } -> 0, { x: 1 } -> 1))" },
    { name: "owned", type: "C::Model_h", table: "Set({ x: 0 })" },
  ]);

const EVAL_CALC = `-- 参数类型 nat 与 nat1 的显式函数；模型表在两种类型外的输入上求值出错。
module calc
exports
  functions
    pair : nat * nat1 -> nat
definitions
functions
  pair : nat * nat1 -> nat
  pair(a, b) == a + b;
end calc
`;

const evalDesign = (table: string): readonly Edit[] => [
  create(CALC, EVAL_CALC),
  create(FLOW, modelFlow(['import calc as C from "../.gen/contract"'], [{ name: "pairModel", type: "C::Model_pair", table }])),
];

const ONCE_TABLE = "Set(Map(0 -> 2, 1 -> 3, 5 -> 9))";
const CALC_IMPORT = 'import calc as C from "../.gen/contract"';
const onceDesign: readonly Edit[] = [
  create(CALC, MODEL_CALC),
  create(FLOW, modelFlow([CALC_IMPORT], [
    { name: "pickModel", type: "C::Model_pick", table: ONCE_TABLE },
    { name: "pickAgain", type: "C::Model_pick", table: ONCE_TABLE },
  ])),
];

const FEE_EDITS: readonly Edit[] = [
  { file: LEDGER, find: "types struct OrderId; struct Closed\n", replace: "types struct OrderId; struct Closed\n  functions\n    fee : nat -> nat\n" },
  { file: LEDGER, find: "operations\n  record(", replace: "functions\n  fee : nat -> nat\n  fee(n) == n div 10;\noperations\n  record(" },
];
const COEXIST_TABLE = "Set(Map(0 -> 0, 1 -> 5, 10 -> 1))";
const coexistFlow = (table: string): string => modelFlow([], [{ name: "feeModel", type: "L::Model_fee", table }], "feeModel.keys().size() >= 0");
const coexistDesign = (table: string): readonly Edit[] => [...FEE_EDITS, create(FLOW, coexistFlow(table))];

export const mutations: readonly FixtureMutation[] = [
  {
    id: "model-pass",
    expect: "-",
    description: "行为用 calc 的模型表（隐式、显式、未定、元组键、记录键）在初态选定并读取，表都符合规格：通过",
    edits: modelDesign({}),
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: ["replay.model", "replay.eval", "replay.incomplete", "calc`pick 导出", "calc`double 导出", "calc`guess 导出", "calc`pair 导出", "calc`shift 导出", "calc`Pt 导出"],
  },
  {
    id: "model-pre",
    expect: "replay.model",
    description: "隐式函数 pick 的模型表在 pre 不成立的输入 5 上给了结果",
    edits: modelDesign({ pick: "Set(Map(0 -> 2, 1 -> 2, 2 -> 3, 5 -> 9))" }),
    regen: true,
    args: FAST,
    outputIncludes: ["calc`pick 的模型表 pickModel：模型表在前置条件不成立的输入上给了结果：pre_pick 为 false", "首例 参数 (5) ↦ 结果 9", "t_0.itf.json"],
  },
  {
    id: "model-post",
    expect: "replay.model",
    description: "隐式函数 pick 的模型表在 1 上给出 0，post_pick 不成立",
    edits: modelDesign({ pick: "Set(Map(0 -> 2, 1 -> 0, 2 -> 3))" }),
    regen: true,
    args: FAST,
    outputIncludes: ["post_pick 为 false：模型表给出的结果不是规格允许的结果", "首例 参数 (1) ↦ 结果 0"],
  },
  {
    id: "model-explicit",
    expect: "replay.model",
    description: "显式函数 double 的模型表在 1 上给出 3，不等于 double(1)",
    edits: modelDesign({ double: "Set(Map(0 -> 0, 1 -> 3, 2 -> 4))" }),
    regen: true,
    args: FAST,
    outputIncludes: ["接线 flow：calc`double 的模型表 doubleModel：double(参数) 不等于模型表给出的结果", "首例 参数 (1) ↦ 结果 3"],
  },
  {
    id: "model-tuple",
    expect: "replay.model",
    description: "多参数显式函数 pair 的模型表以元组为键，(2, 2) 上给出 5",
    edits: modelDesign({ pair: "Set(Map((0, 1) -> 1, (2, 2) -> 5))" }),
    regen: true,
    args: FAST,
    outputIncludes: ["calc`pair 的模型表 pairModel：pair(参数) 不等于模型表给出的结果", "首例 参数 (2, 2) ↦ 结果 5"],
  },
  {
    id: "model-record",
    expect: "replay.model",
    description: "记录参数的显式函数 shift 的模型表给出没有交换字段的结果",
    edits: modelDesign({ shift: "Set(Map({ x: 1, y: 2 } -> { x: 1, y: 2 }))" }),
    regen: true,
    args: FAST,
    outputIncludes: ["calc`shift 的模型表 shiftModel：shift(参数) 不等于模型表给出的结果", "首例 参数 (mk_calc`Pt(1, 2)) ↦ 结果 mk_calc`Pt(1, 2)"],
  },
  {
    id: "model-unspecified-pre",
    expect: "replay.model",
    description: "未定函数 guess 的模型表任意结果都允许，但在 pre 不成立的输入 4 上给了结果",
    edits: modelDesign({ guess: "Set(Map(0 -> 7, 4 -> 7))" }),
    regen: true,
    args: FAST,
    outputIncludes: ["calc`guess 的模型表 guessModel：模型表在前置条件不成立的输入上给了结果：pre_guess 为 false", "首例 参数 (4) ↦ 结果 7"],
    outputExcludes: ["guess(参数) 不等于"],
  },
  {
    id: "model-no-call",
    expect: "replay.model",
    description: "契约没有操作、行为没有 Call 变量时模型表照样检查：pick 的表在 pre 不成立的输入 5 与 post 不成立的输入 1 上给了结果",
    edits: noCallDesign("Set(Map(0 -> 2, 1 -> 0, 5 -> 9))"),
    regen: true,
    args: FAST,
    outputIncludes: [
      "calc`pick 的模型表 pickModel：模型表在前置条件不成立的输入上给了结果：pre_pick 为 false（1 项）；首例 参数 (5) ↦ 结果 9",
      "calc`pick 的模型表 pickModel：post_pick 为 false：模型表给出的结果不是规格允许的结果（1 项）；首例 参数 (1) ↦ 结果 0",
    ],
    outputExcludes: ["behavior.call", "replay.initial"],
  },
  {
    id: "model-eval-dedup",
    expect: "replay.eval",
    description: "模型表里有两个输入不是 nat、三个输入不是 nat1：同一原因的求值错误（具体值不同）在一张表里只报一条并给出项数，不同原因各报一条",
    edits: evalDesign("Set(Map((0, 1) -> 1, (-1, 1) -> 0, (-2, 3) -> 1, (1, 0) -> 1, (2, 0) -> 2, (3, 0) -> 3))"),
    regen: true,
    args: FAST,
    outputIncludes: ["calc`pair 的模型表 pairModel：pair 求值出错：VDMJ 4065: Value ", " is not a nat（2 项）；首例 参数 (", "VDMJ 4064: Value 0 is not a nat1（3 项）；首例 参数 ("],
    outputExcludes: ["（1 项）"],
  },
  {
    id: "model-table-once",
    expect: "replay.model",
    description: "两个变量持有同一个表值、每条轨迹又重复读到它：同一模块、同一函数、同一个表值只检查一次，错项只数一次",
    edits: onceDesign,
    regen: true,
    args: FAST,
    outputIncludes: ["calc`pick 的模型表 pickModel：模型表在前置条件不成立的输入上给了结果：pre_pick 为 false（1 项）；首例 参数 (5) ↦ 结果 9"],
    outputExcludes: ["pickAgain"],
  },
  {
    id: "model-coexist",
    expect: "replay.model",
    description: "与契约状态变量 ledger 同属 shop_ledger 的模型变量 feeModel、lastCall 并存：模型表照样检查，调用、结局与覆盖目标照常回放，状态变量与 Call 变量没有被认错",
    edits: coexistDesign(COEXIST_TABLE),
    regen: true,
    args: FAST,
    outputIncludes: [
      "shop_ledger`fee 的模型表 feeModel：fee(参数) 不等于模型表给出的结果（1 项）；首例 参数 (1) ↦ 结果 5",
      "行为 flow：回放 shop_api`place×",
      "shop_ledger`record×",
      "shop_ledger`close×",
      "行为 flow：结局 shop_api`place：Reply_Accepted×",
      "行为 flow：覆盖目标 witnessBothClosed（定向模拟",
    ],
    outputExcludes: ["replay.incomplete", "behavior.call", "replay.initial", "replay.frame"],
  },
  {
    id: "model-drift",
    expect: "replay.model",
    description: "模型变量 guessModel 在 doRecord 一步里被改写",
    edits: modelDesign({ recordStep: "guessModel' = guessModel.put(0, 9)," }),
    regen: true,
    args: FAST,
    outputIncludes: ["模型变量 guessModel（calc::Model_guess）在轨迹中途变了", "（doRecord）"],
  },
  {
    id: "implicit-apply",
    expect: "spec.implicit",
    description: "隐式函数 pick 在类型 inv、显式体、pre、post、law_ 与契约 pre 里被直接应用",
    edits: [create(CALC, IMPLICIT_CALC), create(API, IMPLICIT_API)],
    regen: true,
    args: FAST,
    outputIncludes: [
      at(IMPLICIT_CALC, CALC, "inv b =="),
      at(IMPLICIT_CALC, CALC, "twice(n) =="),
      at(IMPLICIT_CALC, CALC, "pre pick(n)"),
      at(IMPLICIT_CALC, CALC, "post RESULT >= pick(n)"),
      at(IMPLICIT_CALC, CALC, "law_pick(n) =="),
      at(IMPLICIT_API, API, "amount >= pick(0)"),
      "error [vdm/spec.implicit] element shop.api",
      "calc 直接应用了隐式函数 calc`pick",
      "改用 post_pick(参数, 结果) 描述结果",
    ],
  },
  {
    id: "implicit-pre-post-ok",
    expect: "-",
    description: "只应用 pre_pick/post_pick 与未定函数 guess：不报 spec.implicit",
    edits: [create(CALC, IMPLICIT_OK_CALC)],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: ["spec.implicit"],
  },
  {
    id: "implicit-cases-both",
    expect: "spec.implicit",
    description: "显式操作的语句 cases 的普通分支与 others 分支各应用了隐式函数 pick：两处都报",
    edits: [create(CALC, PICK_CALC), create(API, CASES_BOTH_API)],
    regen: true,
    outputIncludes: [at(CASES_BOTH_API, API, "0 -> if pick(0)"), at(CASES_BOTH_API, API, "others -> if pick(amount)")],
  },
  {
    id: "implicit-cases-others",
    expect: "spec.implicit",
    description: "语句 cases 只有 others 分支应用了隐式函数 pick：也要报",
    edits: [create(CALC, PICK_CALC), create(API, CASES_OTHERS_API)],
    regen: true,
    outputIncludes: [at(CASES_OTHERS_API, API, "others -> if pick(amount)")],
  },
  {
    id: "implicit-errs-clause",
    expect: "spec.implicit",
    description: "隐式操作 errs 子句的条件（left）与结果（right）里应用隐式函数 pick：两处都报",
    edits: [create(CALC, PICK_CALC), create(API, ERRS_API)],
    regen: true,
    outputIncludes: [at(ERRS_API, API, "errs TooSmall"), at(ERRS_API, API, "Busy :")],
  },
  {
    id: "implicit-hint-cross-module",
    expect: "spec.implicit",
    description: "隐式函数在别的模块、经改名 import（pick renamed pick2）被应用：消息还说明 post_pick 要先导出再导入",
    edits: [create(CALC, PICK_CALC), create(API, RENAMED_API)],
    regen: true,
    outputIncludes: [at(RENAMED_API, API, "pre amount > pick2(0)"), "shop_api 直接应用了隐式函数 calc`pick：", CROSS_MODULE_HINT],
  },
  {
    id: "implicit-hint-same-module",
    expect: "spec.implicit",
    description: "隐式函数在本模块里被应用：消息保持只给 post_pick 的改法，不提导出与导入",
    edits: [create(CALC, SAME_MODULE_CALC)],
    regen: true,
    outputIncludes: ["calc 直接应用了隐式函数 calc`pick：它只有 pre/post、没有体，VDMJ 无法求值（4051）；改用 post_pick(参数, 结果) 描述结果\n"],
    outputExcludes: ["要先在 calc 里导出", "exports functions post_pick"],
  },
  {
    id: "implicit-hint-advice",
    expect: "-",
    description: "消息建议的做法可行：calc 导出 post_pick、shop_api 导入并应用它，不报 spec.implicit",
    edits: [create(CALC, ADVICE_CALC), create(API, ADVICE_API)],
    regen: true,
    expectPass: true,
    outputExcludes: ["spec.implicit"],
  },
  {
    id: "implicit-values-init",
    expect: "spec.implicit",
    description: "values 定义在初始化时应用隐式函数 pick：只报 spec.implicit，不再并报同位置的 VDMJ 4051 及生成、编译连带诊断",
    edits: VALUE_INIT_EDITS,
    regen: true,
    outputIncludes: [at(VALUE_INIT_CALC, CALC, "V : nat = pick(2)"), "改用 post_pick(参数, 结果) 描述结果"],
    outputExcludes: INIT_CASCADE,
  },
  {
    id: "implicit-state-init",
    expect: "spec.implicit",
    description: "状态 init 应用隐式函数 pick：只报 spec.implicit，不再并报 VDMJ 4051、gen.unmappable、gen.fresh 与 compile.quint",
    edits: STATE_INIT_EDITS,
    regen: true,
    outputIncludes: [at(STATE_INIT_LEDGER, LEDGER, "init s == s = mk_Ledger(if pick(1)")],
    outputExcludes: INIT_CASCADE,
  },
  {
    id: "implicit-state-inv",
    expect: "spec.implicit",
    description: "状态 inv 应用隐式函数 pick（初始化时求值）：只报 spec.implicit，不再并报 VDMJ 4051 及连带诊断",
    edits: STATE_INV_EDITS,
    regen: true,
    outputIncludes: [at(STATE_INV_LEDGER, LEDGER, "inv mk_Ledger(es, cs)")],
    outputExcludes: INIT_CASCADE,
  },
  {
    id: "model-elig-lowercase",
    expect: "-",
    description: "签名里有小写类型名的函数不生成模型表类型、类型不降级，设计照常通过，没有 gen.names 与 compile.quint",
    edits: [create("theory/lowtype.vdmsl", LOWERCASE_TYPE)],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: SILENT,
  },
  {
    id: "model-elig-builtin",
    expect: "-",
    description: "签名里有与 Quint 内建名（Rec、Set、List、Map、Nat、Int、Bool、Tup）同名类型的函数不生成模型表类型，设计照常通过",
    edits: [create("theory/builtin.vdmsl", builtinType())],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: SILENT,
  },
  {
    id: "model-elig-keyword",
    expect: "-",
    description: "签名里的记录有 Quint 保留字字段的函数不生成模型表类型，设计照常通过",
    edits: [create("theory/kwfield.vdmsl", KEYWORD_RECORD)],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: SILENT,
  },
  {
    id: "model-collision-function",
    expect: "-",
    description: "模块里有用户函数 Model_g 时，函数 g 不生成模型表类型，设计照常通过",
    edits: [create("theory/collfn.vdmsl", COLLISION_FUNCTION)],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: SILENT,
  },
  {
    id: "model-collision-type",
    expect: "-",
    description: "模块里有用户类型 Model_h 时，函数 h 不生成模型表类型，k 的模型表照常生成并可用于行为，设计照常通过",
    edits: [create("theory/colltype.vdmsl", COLLISION_TYPE), create(FLOW, collisionTypeFlow())],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: SILENT,
  },
  {
    id: "model-optional-union",
    expect: "-",
    description: "命名类型 Mb = [<A>|<B>] 生成合法 Quint，函数 pickMb 生成模型表类型，行为里的模型表符合规格：通过",
    edits: [create("theory/optm.vdmsl", OPTIONAL_UNION), create(FLOW, optionalFlow(OPTIONAL_TABLE))],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: [...SILENT, "replay.model", "replay.eval", "replay.incomplete"],
  },
  {
    id: "model-optional-union-wrong",
    expect: "replay.model",
    description: "optional 套并类型的键 Some(A) 上，模型表给出 0，post_pickMb 不成立",
    edits: [create("theory/optm.vdmsl", OPTIONAL_UNION), create(FLOW, optionalFlow("Set(Map(Vdm::Nil -> 0, Vdm::Some(O::Mb_A) -> 0, Vdm::Some(O::Mb_B) -> 2))"))],
    regen: true,
    args: FAST,
    outputIncludes: ["optm`pickMb 的模型表 pickModel：post_pickMb 为 false：模型表给出的结果不是规格允许的结果", "首例 参数 (<A>) ↦ 结果 0"],
    outputExcludes: SILENT,
  },
  {
    id: "model-map-key",
    expect: "-",
    description: "形参是映射类型（直接写出，或经别名类型）的函数，模型表类型的键加括号，合法写出的模型表通过类型检查与回放",
    edits: [create("theory/mapk.vdmsl", MAP_KEYS), create(FLOW, mapFlow(MAP_F_TABLE, MAP_G_TABLE))],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: [...SILENT, "replay.model", "replay.eval", "replay.incomplete"],
  },
  {
    id: "model-map-key-wrong",
    expect: "replay.model",
    description: "映射键 {0 |-> 5} 上，模型表给出 2，post_f 要求 card dom m = 1",
    edits: [create("theory/mapk.vdmsl", MAP_KEYS), create(FLOW, mapFlow("Set(Map(Map(0 -> 5) -> 2, Map(0 -> 5, 1 -> 6) -> 2))", MAP_G_TABLE))],
    regen: true,
    args: FAST,
    outputIncludes: ["mapk`f 的模型表 fModel：post_f 为 false：模型表给出的结果不是规格允许的结果", "首例 参数 ({0 |-> 5}) ↦ 结果 2"],
    outputExcludes: SILENT,
  },
];

const GEN_CALC = `-- 模型类型生成夹具：哪些导出函数生成 Model_ 类型。
module calc
exports
  types
    struct Pt;
    struct Secret
  functions
    pick : nat +> nat;
    pair : nat * nat -> nat;
    shift : Pt -> Pt;
    guess : nat -> nat;
    ratio : nat -> real;
    zero : () -> nat;
    poly[@A] : @A -> @A;
    law_secret : Secret -> bool
definitions
types
  Pt :: x : nat y : nat;
  Secret :: v : nat;
functions
  pick(n : nat) r : nat
  pre n < 3
  post r >= n;

  pair : nat * nat -> nat
  pair(a, b) == a + b;

  shift : Pt -> Pt
  shift(p) == mk_Pt(p.y, p.x);

  guess : nat -> nat
  guess(n) == is not yet specified;

  ratio : nat -> real
  ratio(n) == n / 2;

  zero : () -> nat
  zero() == 0;

  poly[@A] : @A -> @A
  poly(x) == x;

  hidden : nat -> nat
  hidden(n) == n;

  law_secret : Secret -> bool
  law_secret(s) == s.v >= 0
  post RESULT;
end calc
`;

const GEN_SEED = `-- 只有不生成模型类型的函数的纯理论。
module seed
exports
  functions
    start : () -> nat
definitions
functions
  start : () -> nat
  start() == 1;
end seed
`;

interface InitFrontier {
  readonly name: string;
  readonly edits: readonly Edit[];
  readonly skill: string;
  readonly scope: string;
  readonly module: string;
}

const INIT_FRONTIERS: readonly InitFrontier[] = [
  { name: "values", edits: VALUE_INIT_EDITS, skill: "ssot-write-theory", scope: "calc", module: "calc" },
  { name: "state-init", edits: STATE_INIT_EDITS, skill: "ssot-write-contract", scope: "shop.ledger", module: "shop_ledger" },
];

interface Ran {
  readonly code: number;
  readonly out: string;
  readonly killed: boolean;
}

async function ssot(args: readonly string[], limitMs: number): Promise<Ran> {
  const proc = Bun.spawn(["bun", SSOT, ...args], { stdout: "pipe", stderr: "pipe", timeout: limitMs, killSignal: "SIGKILL" });
  const [out, err, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  return { code, out: out + err, killed: proc.signalCode !== null };
}

async function inDesign<T>(prefix: string, files: Readonly<Record<string, string>>, use: (dir: string) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(`/tmp/ssot-fixture-${prefix}-`);
  try {
    cpSync(BASE, dir, { recursive: true });
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), text);
    }
    return await use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const moduleLines = (text: string, name: string): readonly string[] => {
  const body = new RegExp(`module ${name} \\{\\n([\\s\\S]*?)\\n\\}`).exec(text)?.[1];
  return body === undefined ? [] : body.split("\n").map((l) => l.trim());
};

const GEN_LIMIT_MS = 90_000;

interface InitFrontierStatus {
  readonly skill: string;
  readonly scope: string;
  readonly reason: string;
}

export const verifyImplicitInitStatus = (): Promise<Verdict> =>
  guarded(async (ok) => {
    for (const frontier of INIT_FRONTIERS) {
      const files = Object.fromEntries(frontier.edits.map((edit) => [edit.file, edit.replace]));
      await inDesign(`implicit-status-${frontier.name}`, files, async (dir) => {
        const r = await ssot(["status", dir], GEN_LIMIT_MS);
        const json = r.out.split("\n").find((l) => l.startsWith("{"));
        const found = json === undefined ? null : (JSON.parse(json) as InitFrontierStatus);
        if (r.code !== 0 || found === null) throw new Error(`${frontier.name}：status 没有给出前沿（退出 ${r.code}）：${r.out}`);
        ok(found.skill === frontier.skill && found.scope === frontier.scope, `${frontier.name}：前沿是 ${found.skill} ${found.scope}，应为 ${frontier.skill} ${frontier.scope}`);
        ok(found.reason.startsWith("spec.implicit:") && found.reason.includes("post_pick(参数, 结果)"), `${frontier.name}：前沿原因应是带 post_ 改法的 spec.implicit：${found.reason}`);
        ok(!found.reason.includes("Cannot initialize contract state"), `${frontier.name}：前沿原因不应是 VDMJ 的初始化失败：${found.reason}`);
      });
    }
  });

interface InitView {
  readonly name: string;
  readonly args: (dir: string, frontier: InitFrontier) => readonly string[];
}

const INIT_VIEWS: readonly InitView[] = [
  { name: "render", args: (dir) => ["render", dir] },
  { name: "explain check", args: (dir) => ["explain", "check", dir] },
  { name: "gherkin", args: (dir) => ["gherkin", dir] },
  { name: "eval", args: (dir, frontier) => ["eval", dir, frontier.module, "1"] },
];

const INIT_VIEW_LEAKS: readonly string[] = ["Cannot initialize contract state", "gen.unmappable", "error [vdm/compile.vdm]", "compile.vdm: VDMJ 0:"];

const SERVE_LIMIT_MS = 120_000;

async function serveFirstBuild(design: string): Promise<Pick<Ran, "code" | "out">> {
  const project = mkdtempSync("/tmp/ssot-fixture-implicit-serve-");
  try {
    cpSync(design, join(project, "design"), { recursive: true });
    const git = Bun.spawnSync(["git", "-C", project, "init", "-q"]);
    if (git.exitCode !== 0) throw new Error(`git init：${git.stderr.toString()}`);
    const server = Bun.spawn(["bun", SSOT, "serve", join(project, "design")], { stdin: "ignore", stdout: "pipe", stderr: "pipe" });
    const output: string[] = [];
    const decoder = new TextDecoder();
    const collect = async (stream: ReadableStream<Uint8Array>): Promise<void> => {
      for await (const chunk of stream) output.push(decoder.decode(chunk, { stream: true }));
    };
    const collected = Promise.all([collect(server.stdout), collect(server.stderr)]);
    const end = Date.now() + SERVE_LIMIT_MS;
    while (!output.join("").includes("所在的层没有画图") && server.exitCode === null && Date.now() < end) await Bun.sleep(200);
    server.kill("SIGINT");
    const code = await server.exited;
    await collected;
    return { code, out: output.join("") };
  } finally {
    rmSync(project, { recursive: true, force: true });
  }
}

export const verifyImplicitInitViews = (): Promise<Verdict> =>
  guarded(async (ok) => {
    for (const frontier of INIT_FRONTIERS) {
      const files = Object.fromEntries(frontier.edits.map((edit) => [edit.file, edit.replace]));
      await inDesign(`implicit-views-${frontier.name}`, files, async (dir) => {
        const [serve, ...views] = await Promise.all([serveFirstBuild(dir), ...INIT_VIEWS.map((view) => ssot(view.args(dir, frontier), GEN_LIMIT_MS))]);
        const seen: readonly (readonly [string, string])[] = [["serve", serve.out], ...INIT_VIEWS.map((view, i): readonly [string, string] => [view.name, views[i]!.out])];
        ok(serve.code === 0, `${frontier.name} serve：首次构建跳过契约层后收到 SIGINT 以 0 退出（实为 ${serve.code}）：\n${serve.out}`);
        ok(views.every((r) => !r.killed), `${frontier.name}：入口超时`);
        ok(views[0]!.code === 1, `${frontier.name} render：契约层被跳过时退出 1（实为 ${views[0]!.code}）：\n${views[0]!.out}`);
        for (const [view, out] of seen) {
          ok(out.includes("spec.implicit") && out.includes("改用 post_pick(参数, 结果) 描述结果"), `${frontier.name} ${view}：应报带 post_ 改法的 spec.implicit：\n${out}`);
          for (const leak of INIT_VIEW_LEAKS) ok(!out.includes(leak), `${frontier.name} ${view}：不应出现 ${JSON.stringify(leak)}：\n${out}`);
        }
      });
    }
  });

export const verifyModelGeneration = (): Promise<Verdict> =>
  guarded(async (ok) => {
    await inDesign("model-gen", { [CALC]: GEN_CALC, "theory/seed.vdmsl": GEN_SEED }, async (dir) => {
      const gen = await ssot(["gen", dir], GEN_LIMIT_MS);
      ok(gen.code === 0, gen.out);
      const text = readFileSync(join(dir, ".gen", "contract.qnt"), "utf8");
      const calc = moduleLines(text, "calc");
      ok(calc.length > 0, text);
      for (const line of [
        "type Model_pick = int -> int",
        "type Model_pair = (int, int) -> int",
        "type Pt = { x: int, y: int }",
        "type Model_shift = Pt -> Pt",
        "type Model_guess = int -> int",
      ])
        ok(calc.includes(line), `缺少 ${line}：\n${calc.join("\n")}`);
      for (const name of ["Model_ratio", "Model_zero", "Model_poly", "Model_hidden", "Model_law_secret"])
        ok(!calc.some((l) => l.startsWith(`type ${name} `)), `不应生成 ${name}：\n${calc.join("\n")}`);
      ok(!moduleLines(text, "seed").some((l) => l.includes("type Model_")), `没有参数的函数不生成模型表类型：\n${text}`);
    });
  });

interface GenShape {
  readonly id: string;
  readonly module: string;
  readonly files: Readonly<Record<string, string>>;
  readonly present: readonly string[];
  readonly absent: readonly string[];
}

const OK_MODEL = "type Model_ok = int -> int";

const GEN_SHAPES: readonly GenShape[] = [
  {
    id: "lowercase",
    module: "lowtype",
    files: { "theory/lowtype.vdmsl": LOWERCASE_TYPE },
    present: [OK_MODEL],
    absent: ["type pt ", "type Model_f "],
  },
  {
    id: "builtin",
    module: "builtin",
    files: { "theory/builtin.vdmsl": builtinType() },
    present: [OK_MODEL],
    absent: [...QUINT_BUILTIN_TYPE_NAMES].flatMap((n) => [`type ${n} `, `type Model_use_${n} `]),
  },
  {
    id: "keyword",
    module: "kwfield",
    files: { "theory/kwfield.vdmsl": KEYWORD_RECORD },
    present: [OK_MODEL],
    absent: ["type Item ", "type Model_f "],
  },
  {
    id: "collision-function",
    module: "collfn",
    files: { "theory/collfn.vdmsl": COLLISION_FUNCTION },
    present: ["type Model_Model_g = int -> int"],
    absent: ["type Model_g "],
  },
  {
    id: "collision-type",
    module: "colltype",
    files: { "theory/colltype.vdmsl": COLLISION_TYPE },
    present: ["type Model_h = { x: int }", "type Model_k = Model_h -> int"],
    absent: ["type Model_h = int"],
  },
  {
    id: "optional-union",
    module: "optm",
    files: { "theory/optm.vdmsl": OPTIONAL_UNION },
    present: ["type Mb = Vdm::Opt[Mb_Some]", "type Mb_Some = | Mb_A | Mb_B", "type Model_pickMb = Mb -> int"],
    absent: [],
  },
  {
    id: "map-key",
    module: "mapk",
    files: { "theory/mapk.vdmsl": MAP_KEYS },
    present: ["type Model_f = (int -> int) -> int", "type Tbl = (int -> int) -> int", "type Model_g = Tbl -> int"],
    absent: [],
  },
];

const DIAMOND_SHAPES: readonly GenShape[] = [
  {
    id: "diamond",
    module: "dia",
    files: { "theory/dia.vdmsl": diamond() },
    present: [
      "type Model_f = T0 -> int",
      "type T0 = { a: T1, b: T1 }",
      `type T${DIAMOND_DEPTH - 1} = { a: T${DIAMOND_DEPTH}, b: T${DIAMOND_DEPTH} }`,
      `type T${DIAMOND_DEPTH} = { v: int }`,
    ],
    absent: [],
  },
];

const checkShapes = (shapes: readonly GenShape[]): Promise<Verdict> =>
  guarded(async (ok) => {
    for (const shape of shapes)
      await inDesign(`model-gen-${shape.id}`, shape.files, async (dir) => {
        const gen = await ssot(["gen", dir], GEN_LIMIT_MS);
        ok(!gen.killed, `${shape.id}：gen 没有在 ${GEN_LIMIT_MS / 1000} 秒内完成`);
        ok(gen.code === 0 && !/^error \[/m.test(gen.out), `${shape.id}：gen 不应报错：\n${gen.out}`);
        const lines = moduleLines(readFileSync(join(dir, ".gen", "contract.qnt"), "utf8"), shape.module);
        ok(lines.length > 0, `${shape.id}：生成里没有模块 ${shape.module}`);
        for (const line of shape.present) ok(lines.includes(line), `${shape.id}：缺少 ${line}：\n${lines.join("\n")}`);
        for (const prefix of shape.absent) ok(!lines.some((l) => l.startsWith(prefix)), `${shape.id}：不应出现 ${prefix}：\n${lines.join("\n")}`);
      });
  });

export const verifyModelEligibility = (): Promise<Verdict> => checkShapes(GEN_SHAPES);

export const verifyModelDiamond = (): Promise<Verdict> => checkShapes(DIAMOND_SHAPES);

const QUINT_DIST = join(DATA, "node_modules", "@informalsystems", "quint", "dist", "src");

const bracketBody = (text: string, opener: string): string => {
  const start = text.indexOf(opener);
  if (start < 0) throw new Error(`Quint 安装里找不到 ${opener}`);
  return text.slice(start + opener.length, text.indexOf("];", start));
};

async function quintAccepts(file: string, source: string): Promise<boolean> {
  writeFileSync(file, source);
  const proc = Bun.spawn([...quintCommand(), "typecheck", file], { stdout: "pipe", stderr: "pipe" });
  await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  return (await proc.exited) === 0;
}

async function inBatches<T, R>(items: readonly T[], size: number, f: (item: T) => Promise<R>): Promise<readonly R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(f))));
  return out;
}

export const verifyQuintNames = (): Promise<Verdict> =>
  guarded(async (ok) => {
    const dir = mkdtempSync("/tmp/ssot-fixture-quint-names-");
    try {
      const lexer = readFileSync(join(QUINT_DIST, "generated", "QuintLexer.js"), "utf8");
      const words = [...new Set([...bracketBody(lexer, "QuintLexer._LITERAL_NAMES = [").matchAll(/"'([A-Za-z]+)'"/g)].map((m) => m[1]!).concat(["true", "false"]))];
      ok(words.includes("type") && words.includes("match"), `读不到 Quint 词法表：${words.join(" ")}`);
      const fields = await inBatches([...[...words, "_"].entries()], 8, async ([i, w]) => [w, await quintAccepts(join(dir, `field_${i}.qnt`), `module m {\n  type T = { ${w}: int }\n}\n`)] as const);
      for (const [w, accepted] of fields) ok(accepted === !QUINT_RESERVED_WORDS.has(w), `字段名 ${w}：Quint ${accepted ? "接受" : "拒绝"}，QUINT_RESERVED_WORDS ${QUINT_RESERVED_WORDS.has(w) ? "含" : "不含"}它`);
      const modules = await inBatches([...words.entries()], 8, async ([i, w]) => [w, await quintAccepts(join(dir, `module_${i}.qnt`), `module ${w} {\n  type T = int\n}\n`)] as const);
      for (const [w, accepted] of modules) ok(accepted === !QUINT_RESERVED_WORDS.has(w), `模块名 ${w}：Quint ${accepted ? "接受" : "拒绝"}，QUINT_RESERVED_WORDS ${QUINT_RESERVED_WORDS.has(w) ? "含" : "不含"}它`);
      const builtins = [...bracketBody(readFileSync(join(QUINT_DIST, "names", "base.js"), "utf8"), "exports.builtinNames = [").matchAll(/'([^']+)'/g)].map((m) => m[1]!).filter((n) => /^[A-Z]/.test(n));
      ok(builtins.length > 0, "读不到 Quint 的内建名表");
      ok([...QUINT_BUILTIN_TYPE_NAMES].toSorted().join(" ") === builtins.toSorted().join(" "), `QUINT_BUILTIN_TYPE_NAMES 与 Quint 内建名里大写开头的不一致：${builtins.join(" ")}`);
      const types = await inBatches([...[...builtins, "Foo", "Foo_bar", "foo"].entries()], 8, async ([i, n]) => [n, await quintAccepts(join(dir, `type_${i}.qnt`), `module m {\n  type ${n} = int\n}\n`)] as const);
      for (const [n, accepted] of types) ok(accepted === (n === "Foo" || n === "Foo_bar"), `类型名 ${n}：Quint ${accepted ? "接受" : "拒绝"}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

const filesOf = (edits: readonly Edit[]): Readonly<Record<string, string>> => {
  const files = new Map<string, string>();
  for (const e of edits) files.set(e.file, e.find === null ? e.replace : (files.get(e.file) ?? readFileSync(join(BASE, e.file), "utf8")).replace(e.find, e.replace));
  return Object.fromEntries(files);
};

export const verifyModelComposition = (): Promise<Verdict> =>
  guarded(async (ok) => {
    await inDesign("model-composition", filesOf(coexistDesign(COEXIST_TABLE)), async (dir) => {
      const vdm = await compileVdm(["shop.api.vdmsl", "shop.ledger.vdmsl"].map((name) => join(dir, "contract", name)), () => global, new Set());
      if (vdm.kind !== "ok") throw new Error(vdm.diagnostics.map(format).join("\n"));
      const modules = vdm.project.modules.map((m) => m.name);
      const generated = generateContract(vdm.project, new Set(modules), () => global);
      ok(generated.diagnostics.length === 0, generated.diagnostics.map(format).join("\n"));
      writeFileSync(join(dir, ".gen", "contract.qnt"), generated.text);
      const work = join(dir, "work");
      mkdirSync(work);
      const quint = await compileBehavior(join(dir, FLOW), "flow", new Set(["contract", ...modules]), work, (path) => path, { origins: generated.origins, subjectOf: () => global });
      if (quint.kind !== "ok") throw new Error(quint.diagnostics.map(format).join("\n"));
      const composition = projectComposition(await Bun.file(quint.module.typecheckOut).json(), quint.module, vdm.project);
      const text = JSON.stringify(composition);
      ok(composition.nodes.some((n) => n.kind === "wire" && n.id === "feeModel"), `模型变量 feeModel 应是组合图里的一条线：${text}`);
      ok(composition.edges.some((e) => e.kind === "take" && e.wire === "feeModel" && e.step === "doPlace"), `doPlace 读 feeModel 应是 take 它的线：${text}`);
      ok(!composition.edges.some((e) => e.kind === "read"), `模型变量不是契约盒子的反馈线，没有 step 经它读契约盒子：${text}`);
      ok(!composition.nodes.some((n) => n.kind === "wire" && n.id === "ledger"), `契约状态变量 ledger 是反馈线，不是一条普通线：${text}`);
      ok(composition.edges.some((e) => e.kind === "call" && e.step === "doRecord" && e.contract === "shop_ledger"), `doRecord 调用 shop_ledger：${text}`);
    });
  });
