import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { compileBehavior, quintTypecheckText } from "../../cli/src/compile/quint";
import { compileVdm } from "../../cli/src/compile/vdm";
import { format, global } from "../../cli/src/diag";
import { generateContract } from "../../cli/src/gen/contract";
import { QUINT_BUILTIN_TYPE_NAMES, QUINT_RESERVED_WORDS } from "../../cli/src/gen/quint-names";
import { QUINT_DIST } from "../packages";
import { projectComposition } from "../../cli/src/render/composition";
import { withTempDir } from "../../cli/src/tempdir";
import { admitted } from "../admission";
import { fixtureGitNow, scratchRoot } from "../git-scratch";
import { runSsot, startSsotServe } from "../cli-exec";
import type { Edit } from "../mutations";
import type { FixtureMutation } from "../run";
import { guarded, type Verdict } from "../verdict";

const BASE = join(import.meta.dirname, "..", "base");
const FLOW = "behavior/flow.qnt";
const CALC = "theory/calc.vdmsl";
const API = "contract/shop.api.vdmsl";
const LEDGER = "contract/shop.ledger.vdmsl";
const FAST = ["--samples", "5", "--steps", "12"] as const;

const create = (file: string, replace: string): Edit => ({ file, find: null, replace });

const MODEL_CALC = `-- Pure theory for function graph fixtures.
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

const flow = (t: Tables): string => `// Ordering, recording, and closing sequence; order amount is determined by calc's pick function graph.
module flow {
  import contract.* from "../.gen/contract"
  import shop_ledger as L from "../.gen/contract"
  import shop_api as A from "../.gen/contract"
  import calc as C from "../.gen/contract"

  pure val ORDERS = Set("o1", "o2")

  var lastCall: Call
  var ledger: L::Ledger
  var placed: Set[str]
${MODELS.map((m) => `  var ${m}Model: C::FnGraph_${m}`).join("\n")}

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

  // Customer
  pure val participant_customer = Set("doPlace")
  // Accounting
  pure val participant_accounting = Set("doRecord", "doClose")

  action step = {
    nondet o = ORDERS.oneOf()
    nondet amt = 1.to(3).oneOf()
    any { doPlace(o, amt), doRecord(o, amt), doClose(o) }
  }

  val safety = ledger.closed.subseteq(ledger.entries.keys())

  // Coverage target: both orders are closed.
  val witnessBothClosed = ledger.closed.size() == 2
}
`;

const modelDesign = (t: Partial<Tables>): readonly Edit[] => [create(CALC, MODEL_CALC), create(FLOW, flow({ ...PASSING, ...t }))];

const NO_CALL_LEDGER = `-- Ledger with types only and no operations.
module shop_ledger
exports
  types struct OrderId
definitions
types
  OrderId = token;
end shop_ledger
`;

const NO_CALL_API = `-- Reply with types only and no operations.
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

const noCallFlow = (table: string): string => `// Contracts have no operations, so behavior has no Call var—only a counter and calc's function graph.
module flow {
  import contract.* from "../.gen/contract"
  import calc as C from "../.gen/contract"

  var n: int
  var pickModel: C::FnGraph_pick

  action init = all {
    n' = 0,
    nondet pickTable = ${table}.oneOf()
    pickModel' = pickTable,
  }

  action tick = all {
    n' = n + 1,
    pickModel' = pickModel,
  }
  action step = tick
  pure val participant_env = Set("tick")

  val safety = n >= 0

  val witnessTwo = n == 2
}
`;

const noCallDesign = (table: string): readonly Edit[] => [create(API, NO_CALL_API), create(LEDGER, NO_CALL_LEDGER), create(CALC, MODEL_CALC), create(FLOW, noCallFlow(table))];

const IMPLICIT_CALC = `-- Pure theory where an implicit function is directly applied.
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

const IMPLICIT_OK_CALC = `-- Pure theory referencing an implicit function only via pre_/post_ and directly applying an unspecified function.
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

const IMPLICIT_API = `-- Order request and reply; lower bound on amount is given via implicit function pick.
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

const PICK_CALC = `-- Pure theory defining implicit function pick.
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

const apiWithOperation = (operation: string): string => `-- Order request and reply; contract operation body is supplied by each test case.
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

const SAME_MODULE_CALC = `-- Pure theory where an implicit function is directly applied within the same module.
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

const VALUE_INIT_CALC = `-- Theory whose value definition applies implicit function pick during initialization.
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
  assert.ok(text.includes(find) && text.includes("module shop_ledger\nexports"), `ledger fixture missing ${find}`);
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
  "[gen/gen.stale]",
  "[quint/compile.quint]",
];
const KEYWORD_FIELDS = ["const", "var", "assume", "val", "type", "action", "run", "temporal", "nondet", "str", "any", "iff", "implies", "leadsTo", "match", "import", "export"] as const;

const LOWERCASE_TYPE = `-- Lowercase type name: rejected by Quint, so functions referencing it skip FnGraph lowering and the type is not lowered.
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
  return `-- Types colliding with Quint built-in names: rejected by Quint, so functions referencing them skip FnGraph lowering and the types are not lowered.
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

const KEYWORD_RECORD = `-- Record with Quint reserved-word field names: rejected by Quint, so functions referencing it skip FnGraph lowering and the type is not lowered.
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

const OPTIONAL_UNION = `-- Named type wrapping an anonymous union in optional: FnGraph type is generated as usual.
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

const MAP_KEYS = `-- Single map-typed parameter: FnGraph map key must be parenthesized.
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

const COLLISION_FUNCTION = `module collfn
exports
  functions
    g : nat +> nat;
    FnGraph_g : nat -> nat
definitions
functions
  g(n : nat) r : nat
  post r >= n;

  FnGraph_g : nat -> nat
  FnGraph_g(n) == n + 1;
end collfn
`;

const COLLISION_TYPE = `module colltype
exports
  types
    struct FnGraph_h
  functions
    h : nat +> nat;
    k : FnGraph_h +> nat
definitions
types
  FnGraph_h :: x : nat;
functions
  h(n : nat) r : nat
  post r >= n;

  k(p : FnGraph_h) r : nat
  post r = p.x;
end colltype
`;

const DIAMOND_DEPTH = 32;

const diamond = (): string => `-- Diamond type graph: two fields per level pointing to the next lower type, depth ${DIAMOND_DEPTH}.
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
  return `// Ordering, recording, and closing sequence with additional function graph variables fixed at init.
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

  // Customer
  pure val participant_customer = Set("doPlace")
  // Accounting
  pure val participant_accounting = Set("doRecord", "doClose")

  action step = {
    nondet o = ORDERS.oneOf()
    nondet amt = 1.to(3).oneOf()
    any { doPlace(o, amt), doRecord(o, amt), doClose(o) }
  }

  val safety = ledger.closed.subseteq(ledger.entries.keys())

  // Coverage target: both orders are closed.
  val witnessBothClosed = ledger.closed.size() == 2
}
`;
};

const OPTIONAL_IMPORTS = ['import optm as O from "../.gen/contract"', 'import Vdm as Vdm from "../.gen/contract"'] as const;
const optionalFlow = (table: string): string => modelFlow(OPTIONAL_IMPORTS, [{ name: "pickModel", type: "O::FnGraph_pickMb", table }]);
const MAP_IMPORTS = ['import mapk as M from "../.gen/contract"'] as const;
const mapFlow = (f: string, g: string): string =>
  modelFlow(MAP_IMPORTS, [
    { name: "fModel", type: "M::FnGraph_f", table: f },
    { name: "gModel", type: "M::FnGraph_g", table: g },
  ]);

const OPTIONAL_TABLE = "Set(Map(Vdm::Nil -> 0, Vdm::Some(O::Mb_A) -> 1, Vdm::Some(O::Mb_B) -> 2))";
const MAP_F_TABLE = "Set(Map(Map(0 -> 5) -> 1, Map(0 -> 5, 1 -> 6) -> 2))";
const MAP_G_TABLE = "Set(Map(Map(Map(0 -> 1) -> 7) -> 1, Map(Map(0 -> 1) -> 7, Map(1 -> 2) -> 8) -> 2))";

const SILENT: readonly string[] = ["gen.names", "gen.unmappable", "compile.quint"];

const at = (text: string, file: string, needle: string): string => {
  const line = text.split("\n").findIndex((l) => l.includes(needle));
  if (line < 0) throw new Error(`fixture missing ${needle}`);
  return `${file}:${line + 1}:`;
};

const COLLISION_TYPE_IMPORTS = ['import colltype as C from "../.gen/contract"'] as const;
const collisionTypeFlow = (): string =>
  modelFlow(COLLISION_TYPE_IMPORTS, [
    { name: "kModel", type: "C::FnGraph_k", table: "Set(Map({ x: 0 } -> 0, { x: 1 } -> 1))" },
    { name: "owned", type: "C::FnGraph_h", table: "Set({ x: 0 })" },
  ]);

const EVAL_CALC = `-- Explicit function with nat and nat1 parameters; function graph triggers evaluation errors on out-of-type inputs.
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
  create(FLOW, modelFlow(['import calc as C from "../.gen/contract"'], [{ name: "pairModel", type: "C::FnGraph_pair", table }])),
];

const ONCE_TABLE = "Set(Map(0 -> 2, 1 -> 3, 5 -> 9))";
const CALC_IMPORT = 'import calc as C from "../.gen/contract"';
const onceDesign: readonly Edit[] = [
  create(CALC, MODEL_CALC),
  create(FLOW, modelFlow([CALC_IMPORT], [
    { name: "pickModel", type: "C::FnGraph_pick", table: ONCE_TABLE },
    { name: "pickAgain", type: "C::FnGraph_pick", table: ONCE_TABLE },
  ])),
];

const FEE_EDITS: readonly Edit[] = [
  { file: LEDGER, find: "types struct OrderId; struct Closed\n", replace: "types struct OrderId; struct Closed\n  functions\n    fee : nat -> nat\n" },
  { file: LEDGER, find: "operations\n  record(", replace: "functions\n  fee : nat -> nat\n  fee(n) == n div 10;\noperations\n  record(" },
];
const COEXIST_TABLE = "Set(Map(0 -> 0, 1 -> 5, 10 -> 1))";
const coexistFlow = (table: string): string => modelFlow([], [{ name: "feeModel", type: "L::FnGraph_fee", table }], "feeModel.keys().size() >= 0");
const coexistDesign = (table: string): readonly Edit[] => [...FEE_EDITS, create(FLOW, coexistFlow(table))];

export const mutations: readonly FixtureMutation[] = [
  {
    id: "model-pass",
    expect: "-",
    description: "behavior selects and reads valid calc function graphs (implicit, explicit, unspecified, tuple key, record key) at init and passes",
    edits: modelDesign({}),
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: ["replay.fn-graph", "replay.eval", "replay.incomplete", "unused export calc`pick", "unused export calc`double", "unused export calc`guess", "unused export calc`pair", "unused export calc`shift", "unused export calc`Pt"],
  },
  {
    id: "model-pre",
    expect: "replay.fn-graph",
    description: "implicit function pick graph includes out-of-pre input 5",
    edits: modelDesign({ pick: "Set(Map(0 -> 2, 1 -> 2, 2 -> 3, 5 -> 9))" }),
    regen: true,
    args: FAST,
    outputIncludes: ["pickModel", "pre_pick", "(5)", "9", "t_0.itf.json"],
  },
  {
    id: "model-post",
    expect: "replay.fn-graph",
    description: "implicit function pick graph maps 1 -> 0 violating post_pick",
    edits: modelDesign({ pick: "Set(Map(0 -> 2, 1 -> 0, 2 -> 3))" }),
    regen: true,
    args: FAST,
    outputIncludes: ["pickModel", "post_pick", "(1)", "0"],
  },
  {
    id: "model-explicit",
    expect: "replay.fn-graph",
    description: "explicit function double graph maps 1 -> 3 != double(1)",
    edits: modelDesign({ double: "Set(Map(0 -> 0, 1 -> 3, 2 -> 4))" }),
    regen: true,
    args: FAST,
    outputIncludes: ["doubleModel", "double", "(1)", "3"],
  },
  {
    id: "model-tuple",
    expect: "replay.fn-graph",
    description: "multi-param explicit function pair graph maps tuple (2, 2) -> 5",
    edits: modelDesign({ pair: "Set(Map((0, 1) -> 1, (2, 2) -> 5))" }),
    regen: true,
    args: FAST,
    outputIncludes: ["pairModel", "pair", "(2, 2)", "5"],
  },
  {
    id: "model-record",
    expect: "replay.fn-graph",
    description: "record-param explicit function shift graph fails to swap fields",
    edits: modelDesign({ shift: "Set(Map({ x: 1, y: 2 } -> { x: 1, y: 2 }))" }),
    regen: true,
    args: FAST,
    outputIncludes: ["shiftModel", "shift", "mk_calc`Pt(1, 2)"],
  },
  {
    id: "model-unspecified-pre",
    expect: "replay.fn-graph",
    description: "unspecified function guess graph allows any output but maps out-of-pre input 4",
    edits: modelDesign({ guess: "Set(Map(0 -> 7, 4 -> 7))" }),
    regen: true,
    args: FAST,
    outputIncludes: ["guessModel", "pre_guess", "(4)", "7"],
    outputExcludes: ["guess(args)"],
  },
  {
    id: "model-no-call",
    expect: "replay.fn-graph",
    description: "function graphs are checked even when contracts have no operations and behavior has no Call var",
    edits: noCallDesign("Set(Map(0 -> 2, 1 -> 0, 5 -> 9))"),
    regen: true,
    args: FAST,
    outputIncludes: ["pickModel", "pre_pick", "(5)", "9", "post_pick", "(1)", "0"],
    outputExcludes: ["behavior.call", "replay.initial"],
  },
  {
    id: "model-eval-dedup",
    expect: "replay.eval",
    description: "duplicate eval error reasons in one function graph deduplicate with entry count while distinct reasons stay separate",
    edits: evalDesign("Set(Map((0, 1) -> 1, (-1, 1) -> 0, (-2, 3) -> 1, (1, 0) -> 1, (2, 0) -> 2, (3, 0) -> 3))"),
    regen: true,
    args: FAST,
    outputIncludes: ["pairModel", "VDMJ 4065: Value ", "is not a nat", "VDMJ 4064: Value 0 is not a nat1"],
    outputExcludes: ["(1 entry)"],
  },
  {
    id: "model-table-once",
    expect: "replay.fn-graph",
    description: "identical function graph held by two variables across traces is checked once",
    edits: onceDesign,
    regen: true,
    args: FAST,
    outputIncludes: ["pickModel", "pre_pick", "(5)", "9"],
    outputExcludes: ["pickAgain"],
  },
  {
    id: "model-coexist",
    expect: "replay.fn-graph",
    description: "contract state var ledger, same-module function graph feeModel, and lastCall coexist and replay cleanly",
    edits: coexistDesign(COEXIST_TABLE),
    regen: true,
    args: FAST,
    outputIncludes: [
      "feeModel",
      "fee",
      "(1)",
      "5",
      "shop_api`place",
      "shop_ledger`record",
      "shop_ledger`close",
      "Reply_Accepted",
      "witnessBothClosed",
    ],
    outputExcludes: ["replay.incomplete", "behavior.call", "replay.initial", "replay.frame"],
  },
  {
    id: "model-drift",
    expect: "replay.fn-graph",
    description: "function graph var guessModel mutated mid-trace in doRecord is rejected",
    edits: modelDesign({ recordStep: "guessModel' = guessModel.put(0, 9)," }),
    regen: true,
    args: FAST,
    outputIncludes: ["guessModel", "calc::FnGraph_guess", "mutated mid-trace", "doRecord"],
  },
  {
    id: "implicit-apply",
    expect: "spec.implicit",
    description: "implicit function pick directly applied in type inv, explicit body, pre, post, law_, and contract pre",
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
      "calc`pick",
      "post_pick",
    ],
  },
  {
    id: "implicit-pre-post-ok",
    expect: "-",
    description: "applying only pre_pick/post_pick and unspecified guess does not trigger spec.implicit",
    edits: [create(CALC, IMPLICIT_OK_CALC)],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: ["spec.implicit"],
  },
  {
    id: "implicit-cases-both",
    expect: "spec.implicit",
    description: "explicit operation cases normal and others branches both applying implicit pick report both",
    edits: [create(CALC, PICK_CALC), create(API, CASES_BOTH_API)],
    regen: true,
    outputIncludes: [at(CASES_BOTH_API, API, "0 -> if pick(0)"), at(CASES_BOTH_API, API, "others -> if pick(amount)")],
  },
  {
    id: "implicit-cases-others",
    expect: "spec.implicit",
    description: "statement cases applying implicit pick only in others branch still reports",
    edits: [create(CALC, PICK_CALC), create(API, CASES_OTHERS_API)],
    regen: true,
    outputIncludes: [at(CASES_OTHERS_API, API, "others -> if pick(amount)")],
  },
  {
    id: "implicit-errs-clause",
    expect: "spec.implicit",
    description: "implicit operation errs clause condition and result both applying implicit pick report both",
    edits: [create(CALC, PICK_CALC), create(API, ERRS_API)],
    regen: true,
    outputIncludes: [at(ERRS_API, API, "errs TooSmall"), at(ERRS_API, API, "Busy :")],
  },
  {
    id: "implicit-hint-cross-module",
    expect: "spec.implicit",
    description: "cross-module renamed import of implicit function tells user to export and import post_pick",
    edits: [create(CALC, PICK_CALC), create(API, RENAMED_API)],
    regen: true,
    outputIncludes: [at(RENAMED_API, API, "pre amount > pick2(0)"), "shop_api", "calc`pick", "exports functions post_pick", "from calc functions post_pick"],
  },
  {
    id: "implicit-hint-same-module",
    expect: "spec.implicit",
    description: "same-module application of implicit function suggests post_pick without export/import advice",
    edits: [create(CALC, SAME_MODULE_CALC)],
    regen: true,
    outputIncludes: ["calc`pick", "post_pick"],
    outputExcludes: ["exports functions post_pick"],
  },
  {
    id: "implicit-hint-advice",
    expect: "-",
    description: "following advice (exporting/importing post_pick) passes without spec.implicit",
    edits: [create(CALC, ADVICE_CALC), create(API, ADVICE_API)],
    regen: true,
    expectPass: true,
    outputExcludes: ["spec.implicit"],
  },
  {
    id: "implicit-values-init",
    expect: "spec.implicit",
    description: "values init applying implicit pick reports only spec.implicit without VDMJ 4051 cascade",
    edits: VALUE_INIT_EDITS,
    regen: true,
    outputIncludes: [at(VALUE_INIT_CALC, CALC, "V : nat = pick(2)"), "post_pick"],
    outputExcludes: INIT_CASCADE,
  },
  {
    id: "implicit-state-init",
    expect: "spec.implicit",
    description: "state init applying implicit pick reports only spec.implicit without VDMJ 4051 cascade",
    edits: STATE_INIT_EDITS,
    regen: true,
    outputIncludes: [at(STATE_INIT_LEDGER, LEDGER, "init s == s = mk_Ledger(if pick(1)")],
    outputExcludes: INIT_CASCADE,
  },
  {
    id: "implicit-state-inv",
    expect: "spec.implicit",
    description: "state inv applying implicit pick reports only spec.implicit without VDMJ 4051 cascade",
    edits: STATE_INV_EDITS,
    regen: true,
    outputIncludes: [at(STATE_INV_LEDGER, LEDGER, "inv mk_Ledger(es, cs)")],
    outputExcludes: INIT_CASCADE,
  },
  {
    id: "model-elig-lowercase",
    expect: "-",
    description: "function with lowercase type name skips FnGraph lowering cleanly without gen.names or compile.quint",
    edits: [create("theory/lowtype.vdmsl", LOWERCASE_TYPE)],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: SILENT,
  },
  {
    id: "model-elig-builtin",
    expect: "-",
    description: "function using Quint builtin type names skips FnGraph lowering cleanly",
    edits: [create("theory/builtin.vdmsl", builtinType())],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: SILENT,
  },
  {
    id: "model-elig-keyword",
    expect: "-",
    description: "function using record with Quint reserved-word fields skips FnGraph lowering cleanly",
    edits: [create("theory/kwfield.vdmsl", KEYWORD_RECORD)],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: SILENT,
  },
  {
    id: "model-collision-function",
    expect: "-",
    description: "module defining user function FnGraph_g skips FnGraph type for g cleanly",
    edits: [create("theory/collfn.vdmsl", COLLISION_FUNCTION)],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: SILENT,
  },
  {
    id: "model-collision-type",
    expect: "-",
    description: "module defining user type FnGraph_h skips FnGraph type for h while still generating FnGraph_k",
    edits: [create("theory/colltype.vdmsl", COLLISION_TYPE), create(FLOW, collisionTypeFlow())],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: SILENT,
  },
  {
    id: "model-optional-union",
    expect: "-",
    description: "named optional union Mb = [<A>|<B>] lowers valid Quint and FnGraph_pickMb passes",
    edits: [create("theory/optm.vdmsl", OPTIONAL_UNION), create(FLOW, optionalFlow(OPTIONAL_TABLE))],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: [...SILENT, "replay.fn-graph", "replay.eval", "replay.incomplete"],
  },
  {
    id: "model-optional-union-wrong",
    expect: "replay.fn-graph",
    description: "optional union key Some(A) mapped to 0 violates post_pickMb",
    edits: [create("theory/optm.vdmsl", OPTIONAL_UNION), create(FLOW, optionalFlow("Set(Map(Vdm::Nil -> 0, Vdm::Some(O::Mb_A) -> 0, Vdm::Some(O::Mb_B) -> 2))"))],
    regen: true,
    args: FAST,
    outputIncludes: ["pickModel", "post_pickMb", "(<A>)", "0"],
    outputExcludes: SILENT,
  },
  {
    id: "model-map-key",
    expect: "-",
    description: "map-parameter function graphs parenthesize map keys and pass typecheck and replay",
    edits: [create("theory/mapk.vdmsl", MAP_KEYS), create(FLOW, mapFlow(MAP_F_TABLE, MAP_G_TABLE))],
    regen: true,
    args: FAST,
    expectPass: true,
    outputExcludes: [...SILENT, "replay.fn-graph", "replay.eval", "replay.incomplete"],
  },
  {
    id: "model-map-key-wrong",
    expect: "replay.fn-graph",
    description: "map key {0 |-> 5} mapped to 2 violates post_f requiring card dom m = 1",
    edits: [create("theory/mapk.vdmsl", MAP_KEYS), create(FLOW, mapFlow("Set(Map(Map(0 -> 5) -> 2, Map(0 -> 5, 1 -> 6) -> 2))", MAP_G_TABLE))],
    regen: true,
    args: FAST,
    outputIncludes: ["fModel", "post_f", "({0 |-> 5})", "2"],
    outputExcludes: SILENT,
  },
];

const GEN_CALC = `module calc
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

const GEN_SEED = `-- Pure theory containing only functions that do not generate FnGraph types.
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
  readonly target: string;
  readonly module: string;
}

const INIT_FRONTIERS: readonly InitFrontier[] = [
  { name: "values", edits: VALUE_INIT_EDITS, skill: "ssot-write-theory", target: "calc", module: "calc" },
  { name: "state-init", edits: STATE_INIT_EDITS, skill: "ssot-write-contract", target: "shop.ledger", module: "shop_ledger" },
];

interface Ran {
  readonly code: number;
  readonly out: string;
  readonly killed: boolean;
}

async function ssot(args: readonly string[], limitMs: number): Promise<Ran> {
  try {
    const r = await runSsot(args, { timeout: limitMs });
    return { code: r.code, out: r.out, killed: false };
  } catch (err) {
    return { code: -1, out: String(err), killed: true };
  }
}

function inDesign<T>(prefix: string, files: Readonly<Record<string, string>>, use: (dir: string) => Promise<T>): Promise<T> {
  return withTempDir(join(scratchRoot(), `ssot-fixture-${prefix}-`), async (dir) => {
    cpSync(BASE, dir, { recursive: true });
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), text);
    }
    return { kind: "discard", value: await use(dir) };
  });
}

const moduleLines = (text: string, name: string): readonly string[] => {
  const body = new RegExp(`module ${name} \\{\\n([\\s\\S]*?)\\n\\}`).exec(text)?.[1];
  return body === undefined ? [] : body.split("\n").map((l) => l.trim());
};

const GEN_LIMIT_MS = 90_000;

interface InitFrontierStatus {
  readonly kind: string;
  readonly skill: string;
  readonly target: string;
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
        if (r.code !== 0 || found === null) throw new Error(`${frontier.name}: status produced no frontier (exit ${r.code}): ${r.out}`);
        ok(found.kind === "frontier" && found.skill === frontier.skill && found.target === frontier.target, `${frontier.name}: expected ${frontier.skill} ${frontier.target}, got ${JSON.stringify(found)}`);
        ok(found.reason.startsWith("spec.implicit:") && found.reason.includes("post_pick"), `${frontier.name}: expected spec.implicit with post_pick rewrite: ${found.reason}`);
        ok(!found.reason.includes("Cannot initialize contract state"), `${frontier.name}: unexpected VDMJ init failure: ${found.reason}`);
      });
    }
  });

interface InitView {
  readonly name: string;
  readonly args: (dir: string, frontier: InitFrontier) => readonly string[];
}

const INIT_VIEWS: readonly InitView[] = [
  { name: "explain check", args: (dir) => ["explain", "check", dir] },
  { name: "gherkin", args: (dir) => ["gherkin", dir] },
  { name: "eval", args: (dir, frontier) => ["eval", dir, frontier.module, "1"] },
];

const INIT_VIEW_LEAKS: readonly string[] = ["Cannot initialize contract state", "gen.unmappable", "error [vdm/compile.vdm]", "compile.vdm: VDMJ 0:"];

const SERVE_LIMIT_MS = 120_000;

function serveFirstBuild(design: string): Promise<Pick<Ran, "code" | "out">> {
  return withTempDir(join(scratchRoot(), "ssot-fixture-implicit-serve-"), async (project) => {
    cpSync(design, join(project, "design"), { recursive: true });
    const git = fixtureGitNow(project, ["init", "-q"]);
    if (git.code !== 0) throw new Error(`git init: ${git.stderr}`);
    const server = startSsotServe([join(project, "design")]);
    const end = Date.now() + SERVE_LIMIT_MS;
    while (!server.output().includes("layers skipped due to errors:") && server.exitCode() === null && Date.now() < end) await sleep(20);
    const code = await server.stop("SIGINT");
    return { kind: "discard", value: { code, out: server.output() } };
  });
}

export const verifyImplicitInitViews = (): Promise<Verdict> =>
  guarded(async (ok) => {
    await Promise.all(INIT_FRONTIERS.map(async (frontier) => {
      const files = Object.fromEntries(frontier.edits.map((edit) => [edit.file, edit.replace]));
      await inDesign(`implicit-views-${frontier.name}`, files, async (dir) => {
        const [serve, ...views] = await Promise.all([serveFirstBuild(dir), ...INIT_VIEWS.map((view) => ssot(view.args(dir, frontier), GEN_LIMIT_MS))]);
        const seen: readonly (readonly [string, string])[] = [["serve", serve.out], ...INIT_VIEWS.map((view, i): readonly [string, string] => [view.name, views[i]!.out])];
        ok(serve.code === 0, `${frontier.name} serve: exited 0 on SIGINT after skipping contract layer (got ${serve.code}):\n${serve.out}`);
        ok(views.every((r) => !r.killed), `${frontier.name}: command timed out`);
        for (const [view, out] of seen) {
          ok(out.includes("spec.implicit") && out.includes("post_pick"), `${frontier.name} ${view}: expected spec.implicit with post_pick rewrite:\n${out}`);
          for (const leak of INIT_VIEW_LEAKS) ok(!out.includes(leak), `${frontier.name} ${view}: unexpected ${JSON.stringify(leak)}:\n${out}`);
        }
      });
    }));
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
        "type FnGraph_pick = int -> int",
        "type FnGraph_pair = (int, int) -> int",
        "type Pt = { x: int, y: int }",
        "type FnGraph_shift = Pt -> Pt",
        "type FnGraph_guess = int -> int",
      ])
        ok(calc.includes(line), `missing ${line}:\n${calc.join("\n")}`);
      for (const name of ["FnGraph_ratio", "FnGraph_zero", "FnGraph_poly", "FnGraph_hidden", "FnGraph_law_secret"])
        ok(!calc.some((l) => l.startsWith(`type ${name} `)), `unexpected ${name}:\n${calc.join("\n")}`);
      ok(!moduleLines(text, "seed").some((l) => l.includes("type FnGraph_")), `zero-arg function should not emit FnGraph_:\n${text}`);
    });
  });

interface GenShape {
  readonly id: string;
  readonly module: string;
  readonly files: Readonly<Record<string, string>>;
  readonly present: readonly string[];
  readonly absent: readonly string[];
}

const OK_MODEL = "type FnGraph_ok = int -> int";

const GEN_SHAPES: readonly GenShape[] = [
  {
    id: "lowercase",
    module: "lowtype",
    files: { "theory/lowtype.vdmsl": LOWERCASE_TYPE },
    present: [OK_MODEL],
    absent: ["type pt ", "type FnGraph_f "],
  },
  {
    id: "builtin",
    module: "builtin",
    files: { "theory/builtin.vdmsl": builtinType() },
    present: [OK_MODEL],
    absent: [...QUINT_BUILTIN_TYPE_NAMES].flatMap((n) => [`type ${n} `, `type FnGraph_use_${n} `]),
  },
  {
    id: "keyword",
    module: "kwfield",
    files: { "theory/kwfield.vdmsl": KEYWORD_RECORD },
    present: [OK_MODEL],
    absent: ["type Item ", "type FnGraph_f "],
  },
  {
    id: "collision-function",
    module: "collfn",
    files: { "theory/collfn.vdmsl": COLLISION_FUNCTION },
    present: ["type FnGraph_FnGraph_g = int -> int"],
    absent: ["type FnGraph_g "],
  },
  {
    id: "collision-type",
    module: "colltype",
    files: { "theory/colltype.vdmsl": COLLISION_TYPE },
    present: ["type FnGraph_h = { x: int }", "type FnGraph_k = FnGraph_h -> int"],
    absent: ["type FnGraph_h = int"],
  },
  {
    id: "optional-union",
    module: "optm",
    files: { "theory/optm.vdmsl": OPTIONAL_UNION },
    present: ["type Mb = Vdm::Opt[Mb_Some]", "type Mb_Some = | Mb_A | Mb_B", "type FnGraph_pickMb = Mb -> int"],
    absent: [],
  },
  {
    id: "map-key",
    module: "mapk",
    files: { "theory/mapk.vdmsl": MAP_KEYS },
    present: ["type FnGraph_f = (int -> int) -> int", "type Tbl = (int -> int) -> int", "type FnGraph_g = Tbl -> int"],
    absent: [],
  },
];

const DIAMOND_SHAPES: readonly GenShape[] = [
  {
    id: "diamond",
    module: "dia",
    files: { "theory/dia.vdmsl": diamond() },
    present: [
      "type FnGraph_f = T0 -> int",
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
        ok(!gen.killed, `${shape.id}: gen did not finish within ${GEN_LIMIT_MS / 1000}s`);
        ok(gen.code === 0 && !/^error \[/m.test(gen.out), `${shape.id}: gen should not fail:\n${gen.out}`);
        const lines = moduleLines(readFileSync(join(dir, ".gen", "contract.qnt"), "utf8"), shape.module);
        ok(lines.length > 0, `${shape.id}: generated contract missing module ${shape.module}`);
        for (const line of shape.present) ok(lines.includes(line), `${shape.id}: missing ${line}:\n${lines.join("\n")}`);
        for (const prefix of shape.absent) ok(!lines.some((l) => l.startsWith(prefix)), `${shape.id}: unexpected ${prefix}:\n${lines.join("\n")}`);
      });
  });

export const verifyModelEligibility = (): Promise<Verdict> => checkShapes(GEN_SHAPES);

export const verifyModelDiamond = (): Promise<Verdict> => checkShapes(DIAMOND_SHAPES);

const bracketBody = (text: string, opener: string): string => {
  const start = text.indexOf(opener);
  if (start < 0) throw new Error(`missing ${opener} in installed Quint`);
  return text.slice(start + opener.length, text.indexOf("];", start));
};

async function quintAccepts(file: string, source: string): Promise<boolean> {
  return (await quintTypecheckText(file, source)).length === 0;
}

async function inBatches<T, R>(items: readonly T[], size: number, f: (item: T) => Promise<R>): Promise<readonly R[]> {
  const out: R[] = [];
  for (let i = 0; i < items.length; i += size) out.push(...(await Promise.all(items.slice(i, i + size).map(f))));
  return out;
}

export const verifyQuintNames = (): Promise<Verdict> =>
  guarded((ok) => withTempDir(join(scratchRoot(), "ssot-fixture-quint-names-"), async (dir) => {
    const lexer = readFileSync(join(QUINT_DIST, "generated", "QuintLexer.js"), "utf8");
    const words = [...new Set([...bracketBody(lexer, "QuintLexer._LITERAL_NAMES = [").matchAll(/"'([A-Za-z]+)'"/g)].map((m) => m[1]!).concat(["true", "false"]))];
    ok(words.includes("type") && words.includes("match"), `cannot read Quint lexer literals: ${words.join(" ")}`);
    const fields = await inBatches([...[...words, "_"].entries()], 8, async ([i, w]) => [w, await quintAccepts(join(dir, `field_${i}.qnt`), `module m {\n  type T = { ${w}: int }\n}\n`)] as const);
    for (const [w, accepted] of fields) ok(accepted === !QUINT_RESERVED_WORDS.has(w), `field ${w}: Quint ${accepted ? "accepted" : "rejected"}, QUINT_RESERVED_WORDS ${QUINT_RESERVED_WORDS.has(w) ? "contains" : "omits"} it`);
    const modules = await inBatches([...words.entries()], 8, async ([i, w]) => [w, await quintAccepts(join(dir, `module_${i}.qnt`), `module ${w} {\n  type T = int\n}\n`)] as const);
    for (const [w, accepted] of modules) ok(accepted === !QUINT_RESERVED_WORDS.has(w), `module ${w}: Quint ${accepted ? "accepted" : "rejected"}, QUINT_RESERVED_WORDS ${QUINT_RESERVED_WORDS.has(w) ? "contains" : "omits"} it`);
    const builtins = [...bracketBody(readFileSync(join(QUINT_DIST, "names", "base.js"), "utf8"), "exports.builtinNames = [").matchAll(/'([^']+)'/g)].map((m) => m[1]!).filter((n) => /^[A-Z]/.test(n));
    ok(builtins.length > 0, "cannot read Quint builtinNames");
    ok([...QUINT_BUILTIN_TYPE_NAMES].toSorted().join(" ") === builtins.toSorted().join(" "), `QUINT_BUILTIN_TYPE_NAMES disagrees with uppercase Quint builtins: ${builtins.join(" ")}`);
    const types = await inBatches([...[...builtins, "Foo", "Foo_bar", "foo"].entries()], 8, async ([i, n]) => [n, await quintAccepts(join(dir, `type_${i}.qnt`), `module m {\n  type ${n} = int\n}\n`)] as const);
    for (const [n, accepted] of types) ok(accepted === (n === "Foo" || n === "Foo_bar"), `type ${n}: Quint ${accepted ? "accepted" : "rejected"}`);
    return { kind: "discard", value: undefined };
  }));

const filesOf = (edits: readonly Edit[]): Readonly<Record<string, string>> => {
  const files = new Map<string, string>();
  for (const e of edits) files.set(e.file, e.find === null ? e.replace : (files.get(e.file) ?? readFileSync(join(BASE, e.file), "utf8")).replace(e.find, e.replace));
  return Object.fromEntries(files);
};

export const verifyModelComposition = (): Promise<Verdict> =>
  guarded(async (ok) => {
    await inDesign("model-composition", filesOf(coexistDesign(COEXIST_TABLE)), async (dir) => {
      const files = ["shop.api.vdmsl", "shop.ledger.vdmsl"].map((name) => join(dir, "contract", name));
      const vdm = await compileVdm(files, () => global);
      if (vdm.kind !== "ok") throw new Error(vdm.diagnostics.map(format).join("\n"));
      const modules = vdm.project.modules.map((m) => m.name);
      const generated = generateContract(vdm.project, new Set(modules), () => global, (await admitted(files)).initials);
      ok(generated.diagnostics.length === 0, generated.diagnostics.map(format).join("\n"));
      writeFileSync(join(dir, ".gen", "contract.qnt"), generated.text);
      const work = join(dir, "work");
      mkdirSync(work);
      const quint = await compileBehavior(join(dir, FLOW), "flow", new Set(["contract", ...modules]), work, (path) => path, { origins: generated.origins, subjectOf: () => global });
      if (quint.kind !== "ok") throw new Error(quint.diagnostics.map(format).join("\n"));
      const composition = projectComposition(JSON.parse(readFileSync(quint.module.typecheckOut, "utf8")), quint.module, vdm.project);
      const text = JSON.stringify(composition);
      ok(composition.nodes.some((n) => n.kind === "wire" && n.id === "feeModel"), `function graph var feeModel should be a wire in composition: ${text}`);
      ok(composition.edges.some((e) => e.kind === "take" && e.wire === "feeModel" && e.step === "doPlace"), `doPlace reading feeModel should be a take edge: ${text}`);
      ok(!composition.edges.some((e) => e.kind === "read"), `function graph var is not a feedback wire so no step reads a contract through it: ${text}`);
      ok(!composition.nodes.some((n) => n.kind === "wire" && n.id === "ledger"), `contract state var ledger is a feedback wire, not a plain wire: ${text}`);
      ok(composition.edges.some((e) => e.kind === "call" && e.step === "doRecord" && e.contract === "shop_ledger"), `doRecord calls shop_ledger: ${text}`);
    });
  });
