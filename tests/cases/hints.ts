import assert from "node:assert/strict";
import type { C4Element, C4Relation, Structure } from "../../cli/src/compile/likec4";
import type { VdmDefinition, VdmModule, VdmProject, VdmType } from "../../cli/src/compile/vdm";
import type { RuleId, Subject } from "../../cli/src/diag";
import { sampleRules } from "../../cli/src/explore/samples";
import { type PredicateSamples, predicateKey } from "../../cli/src/explore/vdm";
import { bodyRules } from "../../cli/src/rules/body";
import { hintRules } from "../../cli/src/rules/hints";
import type { Edit, Mutation } from "../mutations";

const LEDGER = "contract/shop.ledger.vdmsl";
const API = "contract/shop.api.vdmsl";
const FLOW = { file: "behavior/flow.qnt", find: null, replace: "module flow { pure val marker = true }\n" } as const;

const USES_CALC = `-- 行为经 import 别名使用的纯理论：inc、zero、LIMIT、pick 被用到，unused 没有。
module calc
exports
  functions
    inc : nat -> nat;
    zero : () -> nat;
    unused : nat -> nat;
    pick : nat +> nat
  values
    LIMIT : nat
definitions
values
  LIMIT : nat = 3;
functions
  inc : nat -> nat
  inc(n) == n + 1;

  zero : () -> nat
  zero() == LIMIT - 3;

  unused : nat -> nat
  unused(n) == n * 2;

  pick(n : nat) r : nat
  pre n < 3
  post r >= n;
end calc
`;

const USES_FLOW = `// 下单、记账、关账的次序；行为经别名使用 calc 的函数、值和模型表，以及账本的导出函数。
module flow {
  import contract.* from "../.gen/contract"
  import shop_ledger as L from "../.gen/contract"
  import shop_api as A from "../.gen/contract"
  import calc as C from "../.gen/contract"

  pure val ORDERS = Set("o1", "o2")

  var lastCall: Call
  var ledger: L::Ledger
  var placed: Set[str]
  var pickModel: C::FnGraph_pick

  action init = all {
    lastCall' = NoCall,
    ledger' = L::initial,
    placed' = Set(),
    pickModel' = Map(0 -> 2, 1 -> 3, 2 -> 4),
  }

  action doPlace(o: str, amt: int): bool = all {
    not(o.in(placed)),
    lastCall' = shop_api(A::place({ o: o, amount: amt + C::inc(0) + C::zero + C::LIMIT, result: A::Reply_Accepted })),
    ledger' = ledger,
    placed' = placed.union(Set(o)),
    pickModel' = pickModel,
  }

  action doRecord(o: str, amt: int): bool = all {
    o.in(placed),
    amt >= L::fee(amt),
    not(o.in(ledger.entries.keys())),
    lastCall' = shop_ledger(L::record({ o: o, amount: amt })),
    ledger' = { ...ledger, entries: ledger.entries.put(o, amt) },
    placed' = placed,
    pickModel' = pickModel,
  }

  action doClose(o: str): bool = all {
    o.in(ledger.entries.keys()),
    not(o.in(ledger.closed)),
    lastCall' = shop_ledger(L::close({ o: o, result: L::Closed_Closed })),
    ledger' = { ...ledger, closed: ledger.closed.union(Set(o)) },
    placed' = placed,
    pickModel' = pickModel,
  }

  pure val participant_customer = Set("doPlace")
  pure val participant_accounting = Set("doRecord", "doClose")

  action step = {
    nondet o = ORDERS.oneOf()
    nondet amt = 1.to(3).oneOf()
    any { doPlace(o, amt), doRecord(o, amt), doClose(o) }
  }

  val safety = ledger.closed.subseteq(ledger.entries.keys())

  val witnessBothClosed = ledger.closed.size() == 2
}
`;

const USES_EDITS: readonly Edit[] = [
  { file: "theory/calc.vdmsl", find: null, replace: USES_CALC },
  { file: LEDGER, find: "types struct OrderId; struct Closed\n", replace: "types struct OrderId; struct Closed\n  functions\n    fee : nat -> nat\n" },
  { file: LEDGER, find: "operations\n  record(", replace: "functions\n  fee : nat -> nat\n  fee(n) == n div 10;\noperations\n  record(" },
  { file: FLOW.file, find: null, replace: USES_FLOW },
];

const TYPES_SHAPES = `module shapes
exports
  types
    struct Pt;
    struct Qt;
    struct Rt
  functions
    shiftPt : Pt -> Pt;
    shiftQt : Qt -> Qt;
    flipRt : Rt -> Rt
definitions
types
  Pt :: x : nat y : nat;
  Qt :: x : nat y : nat;
  Rt :: x : nat y : nat;
functions
  shiftPt : Pt -> Pt
  shiftPt(p) == mk_Pt(p.y, p.x);

  shiftQt : Qt -> Qt
  shiftQt(p) == mk_Qt(p.y, p.x);

  flipRt : Rt -> Rt
  flipRt(p) == mk_Rt(p.y, p.x);
end shapes
`;

const TYPES_FLOW = `module flow {
  import contract.* from "../.gen/contract"
  import shop_ledger as L from "../.gen/contract"
  import shop_api as A from "../.gen/contract"
  import shapes as S from "../.gen/contract"

  pure val ORDERS = Set("o1", "o2")

  var lastCall: Call
  var ledger: L::Ledger
  var placed: Set[str]
  var shiftModel: S::FnGraph_shiftPt

  action init = all {
    lastCall' = NoCall,
    ledger' = L::initial,
    placed' = Set(),
    shiftModel' = Map({ x: 1, y: 2 } -> { x: 2, y: 1 }),
  }

  action doPlace(o: str, amt: int): bool = all {
    not(o.in(placed)),
    S::flipRt({ x: 1, y: 2 }) == { x: 2, y: 1 },
    lastCall' = shop_api(A::place({ o: o, amount: amt, result: A::Reply_Accepted })),
    ledger' = ledger,
    placed' = placed.union(Set(o)),
    shiftModel' = shiftModel,
  }

  action doRecord(o: str, amt: int): bool = all {
    o.in(placed),
    not(o.in(ledger.entries.keys())),
    lastCall' = shop_ledger(L::record({ o: o, amount: amt })),
    ledger' = { ...ledger, entries: ledger.entries.put(o, amt) },
    placed' = placed,
    shiftModel' = shiftModel,
  }

  action doClose(o: str): bool = all {
    o.in(ledger.entries.keys()),
    not(o.in(ledger.closed)),
    lastCall' = shop_ledger(L::close({ o: o, result: L::Closed_Closed })),
    ledger' = { ...ledger, closed: ledger.closed.union(Set(o)) },
    placed' = placed,
    shiftModel' = shiftModel,
  }

  pure val participant_customer = Set("doPlace")
  pure val participant_accounting = Set("doRecord", "doClose")

  action step = {
    nondet o = ORDERS.oneOf()
    nondet amt = 1.to(3).oneOf()
    any { doPlace(o, amt), doRecord(o, amt), doClose(o) }
  }

  val safety = ledger.closed.subseteq(ledger.entries.keys())

  val witnessBothClosed = ledger.closed.size() == 2
}
`;

const TYPES_EDITS: readonly Edit[] = [
  { file: "theory/shapes.vdmsl", find: null, replace: TYPES_SHAPES },
  { file: FLOW.file, find: null, replace: TYPES_FLOW },
];

export const mutations: readonly Mutation[] = [
  {
    id: "hints-export", expect: "hint.export", description: "unused export emits hint only", regen: true, expectPass: true,
    edits: [{ file: LEDGER, find: "types struct OrderId", replace: "types struct OrderId; struct Spare" }, { file: LEDGER, find: "OrderId = token;", replace: "OrderId = token;\n  Spare = nat;" }],
    outputIncludes: ["unused export shop_ledger`Spare", "shop_ledger`Spare is exported 'struct'"],
  },
  {
    id: "hints-single-business", expect: "hint.single-business", description: "architecture definition referenced by only one business module emits hint", regen: true, expectPass: true,
    edits: [{ file: LEDGER, find: "operations\n    record", replace: "values limit : nat\n  operations\n    record" }, { file: LEDGER, find: "definitions\ntypes", replace: "definitions\nvalues\n  limit : nat = 100;\ntypes" }, { file: "contract/shop.api.vdmsl", find: "from shop_ledger types OrderId renamed OrderId", replace: "from shop_ledger types OrderId renamed OrderId values limit : nat renamed limit" }, { file: "contract/shop.api.vdmsl", find: "pre amount > 0", replace: "pre amount > 0 and amount <= limit" }],
    outputIncludes: ["/hint.single-business]"],
  },
  {
    id: "hints-struct-unread", expect: "hint.struct-unread", description: "struct export with no field reader emits hint", regen: true, expectPass: true,
    edits: [], outputIncludes: ["shop_ledger`OrderId is exported 'struct'"],
  },
  {
    id: "hints-quint-annotation", expect: "hint.struct-unread", description: "behavior referencing export only in type annotation does not count as struct read", regen: true, expectPass: true,
    edits: [
      { file: LEDGER, find: "types struct OrderId", replace: "types struct Ticket; struct OrderId" },
      { file: LEDGER, find: "OrderId = token;", replace: "Ticket = token;\n  OrderId = token;" },
      { file: FLOW.file, find: "pure val ORDERS", replace: "pure val tickets: Set[L::Ticket] = Set()\n  pure val ORDERS" },
    ],
    outputIncludes: ["shop_ledger`Ticket is exported 'struct'"],
    outputExcludes: ["unused export shop_ledger`Ticket", "unused export shop_ledger`record"],
  },
  {
    id: "hints-quint-structure", expect: "hint.struct-unread", description: "behavior reading exported variants and fields counts as struct read", regen: true, expectPass: true,
    edits: [
      { file: LEDGER, find: "types struct OrderId", replace: "types struct Choice; struct R; struct OrderId" },
      { file: LEDGER, find: "OrderId = token;", replace: "Choice = <Left> | <Right>;\n  R :: a : nat b : nat;\n  OrderId = token;" },
      { file: FLOW.file, find: "pure val ORDERS", replace: "pure val left = L::Choice_Left\n  pure def first(r: L::R): int = r.a\n  pure val ORDERS" },
    ],
    outputIncludes: ["shop_ledger`OrderId is exported 'struct'"],
    outputExcludes: ["shop_ledger`Choice is exported 'struct'", "shop_ledger`R is exported 'struct'", "unused export shop_ledger`Choice"],
  },
  {
    id: "hints-quint-match", expect: "hint.struct-unread", description: "behavior matching exported union variants counts as struct read", regen: true, expectPass: true,
    edits: [
      { file: LEDGER, find: "types struct OrderId", replace: "types struct Mood; struct OrderId" },
      { file: LEDGER, find: "OrderId = token;", replace: "Mood = <Calm> | <Busy>;\n  OrderId = token;" },
      { file: FLOW.file, find: "pure val ORDERS", replace: "pure def calm(m: L::Mood): bool = match m { | Mood_Calm => true | Mood_Busy => false }\n  pure val ORDERS" },
    ],
    outputIncludes: ["shop_ledger`OrderId is exported 'struct'"],
    outputExcludes: ["shop_ledger`Mood is exported 'struct'"],
  },
  {
    id: "hints-quint-unrelated-shape", expect: "hint.export", description: "local behavior types/literals sharing field names or tags do not consume exports", regen: true, expectPass: true,
    edits: [
      { file: LEDGER, find: "types struct OrderId", replace: "types struct AuditPair; struct R; struct Choice; struct Toggle; struct Glued; struct OrderId" },
      { file: LEDGER, find: "OrderId = token;", replace: "AuditPair :: auditLeft : nat auditRight : nat;\n  R :: a : nat;\n  Choice = <Left> | <Right>;\n  Toggle = <On> | <Off>;\n  Glued :: a : nat b : nat;\n  OrderId = token;" },
      { file: API, find: "types struct Reply", replace: "types struct R; struct Reply" },
      { file: API, find: "  Reply = <Accepted> | <Rejected>;", replace: "  R :: a : bool;\n  Reply = <Accepted> | <Rejected>;" },
      { file: FLOW.file, find: "pure val ORDERS", replace: "type OnlyLocal = { auditLeft: bool, auditRight: bool }\n  pure def probe(r: OnlyLocal): bool = r.auditLeft\n  pure val seen = { a: \"local\" }.a\n  type Foreign = | Choice_Left(int) | Choice_Right(int)\n  pure def see(x: Foreign): int = match x { | Choice_Left(n) => n | Choice_Right(n) => n }\n  type LocalToggle = | Toggle_On({}) | Toggle_Off({})\n  pure def flip(t: LocalToggle): int = match t { | Toggle_On(e) => 1 | Toggle_Off(e) => 0 }\n  pure val glued = Rec(\"a:int,b\", 1).field(\"a:int,b\")\n  pure val ORDERS" },
    ],
    outputIncludes: [
      "unused export shop_ledger`AuditPair", "shop_ledger`AuditPair is exported 'struct'",
      "unused export shop_ledger`R", "shop_ledger`R is exported 'struct'",
      "shop_api`R is exported 'struct'",
      "unused export shop_ledger`Choice", "shop_ledger`Choice is exported 'struct'",
      "unused export shop_ledger`Toggle", "shop_ledger`Toggle is exported 'struct'",
      "unused export shop_ledger`Glued", "shop_ledger`Glued is exported 'struct'",
    ],
  },
  {
    id: "hints-quint-inferred-record", expect: "hint.struct-unread", description: "inferred record field reads in forall/fold/let/update count as struct reads", regen: true, expectPass: true,
    edits: [
      { file: LEDGER, find: "types struct OrderId", replace: "types struct Fa; struct Fb; struct Fc; struct Fd; struct Fe; struct Wrap; struct OrderId" },
      { file: LEDGER, find: "OrderId = token;", replace: "Fa :: fa : nat;\n  Fb :: fb : nat;\n  Fc :: fc : nat;\n  Fd :: fd : nat;\n  Fe :: fe : nat;\n  Wrap :: inner : Fe;\n  OrderId = token;" },
      { file: FLOW.file, find: "pure val ORDERS", replace: "pure def viaForall(s: Set[L::Fa]): bool = s.forall(x => x.fa > 0)\n  pure def viaFold(s: Set[int], init: L::Fb): L::Fb = s.fold(init, (acc, n) => { fb: acc.fb + n })\n  pure def mkFc(x: int): L::Fc = { fc: x }\n  pure def viaLet(x: int): int = { val z = mkFc(x) z.fc }\n  pure def viaUpdate(r: L::Fd): int = { ...r, fd: 1 }.fd\n  pure def viaNested(w: L::Wrap): int = { ...w.inner, fe: 1 }.fe\n  pure val ORDERS" },
    ],
    outputIncludes: ["shop_ledger`OrderId is exported 'struct'"],
    outputExcludes: ["shop_ledger`Fa is exported 'struct'", "shop_ledger`Fb is exported 'struct'", "shop_ledger`Fc is exported 'struct'", "shop_ledger`Fd is exported 'struct'", "shop_ledger`Fe is exported 'struct'", "unused export shop_ledger`Fe"],
  },
  {
    id: "hints-quint-alias", expect: "hint.struct-unread", description: "field reads through exported alias count for both alias and underlying record", regen: true, expectPass: true,
    edits: [
      { file: LEDGER, find: "types struct OrderId", replace: "types struct R; struct Indirect; struct OrderId" },
      { file: LEDGER, find: "OrderId = token;", replace: "R :: a : nat;\n  Indirect = R;\n  OrderId = token;" },
      { file: FLOW.file, find: "pure val ORDERS", replace: "pure def see(x: L::Indirect): int = x.a\n  pure val ORDERS" },
    ],
    outputIncludes: ["shop_ledger`OrderId is exported 'struct'"],
    outputExcludes: ["shop_ledger`Indirect is exported 'struct'", "unused export shop_ledger`Indirect", "shop_ledger`R is exported 'struct'", "unused export shop_ledger`R"],
  },
  {
    id: "hints-quint-unit-payload", expect: "hint.struct-unread", description: "matching unit-payload unions or reading optional-field records counts as struct reads", regen: true, expectPass: true,
    edits: [
      { file: LEDGER, find: "types struct OrderId", replace: "types struct Pick; Picks; struct Opt; struct Holder; struct Deep; struct OrderId" },
      { file: LEDGER, find: "OrderId = token;", replace: "Pick = <Left> | <Right>;\n  Picks = set of Pick;\n  Opt :: f : [nat];\n  Deep :: g : [nat];\n  Holder :: inner : Deep;\n  OrderId = token;" },
      { file: FLOW.file, find: "pure val ORDERS", replace: "pure def anyLeft(s: L::Picks): bool = s.exists(c => match c { | Pick_Left => true | Pick_Right => false })\n  pure def someF(s: Set[L::Opt]): bool = s.forall(x => Set(x.f).size() > 0)\n  pure def nestedG(s: Set[L::Holder]): bool = s.forall(h => Set(h.inner.g).size() > 0)\n  pure val ORDERS" },
    ],
    outputIncludes: ["shop_ledger`OrderId is exported 'struct'"],
    outputExcludes: [
      "unused export shop_ledger`Pick", "shop_ledger`Pick is exported 'struct'",
      "shop_ledger`Opt is exported 'struct'", "unused export shop_ledger`Deep", "shop_ledger`Deep is exported 'struct'", "shop_ledger`Holder is exported 'struct'",
    ],
  },
  {
    id: "hints-quint-shape-normalize", expect: "hint.struct-unread", description: "structural comparison ignores field order and expands aliases while open-row reads do not consume exports", regen: true, expectPass: true,
    edits: [
      { file: LEDGER, find: "types struct OrderId", replace: "types struct Sorted; Inner; struct Named; struct Partial; struct Sets; struct Lists; struct Maps; struct OrderId" },
      { file: LEDGER, find: "OrderId = token;", replace: "Sorted :: aa : nat bb : bool;\n  Inner = nat;\n  Named :: numbered : Inner;\n  Partial :: partialField : nat;\n  Sets :: members : set of nat;\n  Lists :: membersList : seq of nat;\n  Maps :: membersMap : map nat to nat;\n  OrderId = token;" },
      { file: FLOW.file, find: "pure val ORDERS", replace: "pure val sortedRead = { bb: true, aa: 0 }.aa\n  pure val namedRead = { numbered: 1 }.numbered\n  pure def openRead(r: { partialField: int | rest }): int = r.partialField\n  pure val setRead = { members: Set(1) }.members\n  pure val listRead = { membersList: [1] }.membersList\n  pure val mapRead = { membersMap: Map(1 -> 1) }.membersMap\n  pure val ORDERS" },
    ],
    outputIncludes: ["unused export shop_ledger`Partial", "shop_ledger`Partial is exported 'struct'", "shop_ledger`OrderId is exported 'struct'"],
    outputExcludes: [
      "unused export shop_ledger`Sorted", "shop_ledger`Sorted is exported 'struct'",
      "unused export shop_ledger`Named", "shop_ledger`Named is exported 'struct'",
      "unused export shop_ledger`Sets", "shop_ledger`Sets is exported 'struct'",
      "unused export shop_ledger`Lists", "shop_ledger`Lists is exported 'struct'",
      "unused export shop_ledger`Maps", "shop_ledger`Maps is exported 'struct'",
    ],
  },
  {
    id: "hints-string", expect: "hint.string", description: "exported type containing string emits hint.string", regen: true, expectPass: true,
    edits: [{ file: LEDGER, find: "OrderId = token;", replace: "OrderId = seq of char;" }], outputIncludes: ["/hint.string]"],
  },
  {
    id: "hints-string-seq1", expect: "hint.string", description: "seq1 of char and enclosing record emit hint.string", regen: true, expectPass: true,
    edits: [
      { file: LEDGER, find: "types struct OrderId", replace: "types struct OrderId; struct Label; struct Labelled" },
      { file: LEDGER, find: "OrderId = token;", replace: "OrderId = token;\n  Label = seq1 of char;\n  Labelled :: labels : map nat to Label;" },
    ],
    outputIncludes: ["info [vdm/hint.string]", "shop_ledger`Label", "shop_ledger`Labelled", "seq1 of char"],
    outputExcludes: ["seq of char", "warning [vdm/hint.string]"],
  },
  {
    id: "hints-string-seq-only", expect: "hint.string", description: "seq of char only reports seq of char", regen: true, expectPass: true,
    edits: [{ file: LEDGER, find: "OrderId = token;", replace: "OrderId = seq of char;" }],
    outputIncludes: ["info [vdm/hint.string]", "shop_ledger`OrderId", "seq of char"],
    outputExcludes: ["seq1 of char", "warning [vdm/hint.string]"],
  },
  {
    id: "hints-string-both", expect: "hint.string", description: "type containing both seq and seq1 of char reports both", regen: true, expectPass: true,
    edits: [
      { file: LEDGER, find: "types struct OrderId", replace: "types struct LabelBox; struct OrderId" },
      { file: LEDGER, find: "OrderId = token;", replace: "LabelBox :: label : seq of char caption : seq1 of char;\n  OrderId = token;" },
    ],
    outputIncludes: ["info [vdm/hint.string]", "shop_ledger`LabelBox", "seq of char", "seq1 of char"],
    outputExcludes: ["warning [vdm/hint.string]"],
  },
  {
    id: "hints-sampled", expect: "hint.sampled", description: "constant-true pre emits hint.sampled", regen: true, expectPass: true,
    edits: [{ file: "contract/shop.api.vdmsl", find: "pre amount > 0", replace: "pre amount >= 0" }], outputIncludes: ["pre_place", "constant true"],
  },
  {
    id: "hints-sampled-post", expect: "hint.sampled", description: "constant-true post emits hint.sampled", regen: true, expectPass: true,
    edits: [{ file: "contract/shop.ledger.vdmsl", find: "  post entries = entries~ munion {o |-> amount};", replace: "  post true;" }], outputIncludes: ["post_record", "constant true"],
  },
  {
    id: "hints-sampled-state-inv", expect: "hint.sampled", description: "constant-true state inv emits hint.sampled", regen: true, expectPass: true,
    edits: [{ file: "contract/shop.ledger.vdmsl", find: "inv mk_Ledger(es, cs) == cs subset dom es", replace: "inv mk_Ledger(-, -) == true" }], outputIncludes: ["inv_Ledger", "constant true"],
  },
  {
    id: "hints-state-unused", expect: "hint.state-unused", description: "unread and unwritten state field emits hint.state-unused", regen: true, expectPass: true,
    edits: [{ file: LEDGER, find: "  closed  : set of OrderId\n", replace: "  closed  : set of OrderId\n  note    : nat\n" }, { file: LEDGER, find: "inv mk_Ledger(es, cs)", replace: "inv mk_Ledger(es, cs, -)" }, { file: LEDGER, find: "mk_Ledger({|->}, {})", replace: "mk_Ledger({|->}, {}, 0)" }], outputIncludes: ["/hint.state-unused]"],
  },
  {
    id: "hints-no-ext", expect: "hint.no-ext", description: "implicit operation without ext emits hint.no-ext", regen: true, expectPass: true,
    edits: [], outputIncludes: ["/hint.no-ext]"],
  },
  {
    id: "hints-quint-pure-uses", expect: "hint.export", description: "behavior using lowered pure def/val and FnGraph_ via alias consumes exports", regen: true, expectPass: true,
    edits: USES_EDITS,
    outputIncludes: ["unused export calc`unused"],
    outputExcludes: ["unused export calc`inc", "unused export calc`zero", "unused export calc`LIMIT", "unused export calc`pick", "unused export shop_ledger`fee"],
  },
  {
    id: "hints-quint-model-types", expect: "hint.export", description: "exported types in used FnGraph_/pure def signatures count as referenced", regen: true, expectPass: true,
    edits: TYPES_EDITS,
    outputIncludes: ["unused export shapes`shiftQt", "unused export shapes`Qt"],
    outputExcludes: ["unused export shapes`shiftPt", "unused export shapes`flipRt", "unused export shapes`Pt", "unused export shapes`Rt"],
  },
  {
    id: "hints-contract-body", expect: "contract.body", description: "imperative local var and assignment in explicit operation rejected", regen: true,
    edits: [FLOW, { file: "contract/shop.api.vdmsl", find: "end shop_api", replace: "  mutate : () ==> ()\n  mutate() == (dcl local : nat := 0; local := 1; return);\nend shop_api" }], outputIncludes: ["/contract.body]"],
  },
];

const location = { file: "contract/shop.ledger.vdmsl", module: "shop_ledger", line: 12, col: 3 };
const nat: VdmType = { kind: "nat" };
const text: VdmType = { kind: "seq", element: { kind: "char" } };

function typeDef(type: VdmType = nat, name = "Thing"): Extract<VdmDefinition, { category: "type" }> {
  return { category: "type", name, location, type, inv: null, invSource: null };
}

type ImplicitOperation = Extract<VdmDefinition, { category: "operation"; kind: "implicit" }>;

function operation(overrides: Partial<ImplicitOperation> = {}): ImplicitOperation {
  return { category: "operation", kind: "implicit", name: "work", location, params: [], result: { name: null, type: { kind: "void" } }, pre: null, post: "count = count~ + 1", imperative: [], ext: { rd: [], wr: ["count"] }, reads: ["count"], writes: ["count"], ...overrides };
}

function state(invReads: readonly string[] = []): Extract<VdmDefinition, { category: "state" }> {
  return { category: "state", name: "State", location, fields: [{ name: "count", type: nat }], inv: invReads.length > 0 ? { pattern: "mk_State(count)", expression: "(count > 0)" } : null, init: { pattern: "s", expression: "(s = mk_State(0))" }, invSource: null, invReads };
}

function module(definitions: readonly VdmDefinition[], overrides: Partial<VdmModule> = {}): VdmModule {
  return { name: "shop_ledger", file: location.file, location, imports: [], exports: [{ kind: "type", name: "Thing", struct: true }], definitions, references: [], fieldReads: [], ...overrides };
}

function architecture(relations: readonly C4Relation[] = []): Structure {
  const elements: readonly Omit<C4Element, "title" | "description" | "technology" | "icon">[] = [
    { fqn: "shop", kind: "system", parent: null, children: ["shop.ledger", "shop.api", "shop.other"], tags: [], metadata: {}, at: null },
    { fqn: "shop.ledger", kind: "container", parent: "shop", children: [], tags: ["contract"], metadata: {}, at: null },
    { fqn: "shop.api", kind: "container", parent: "shop", children: ["shop.api.child"], tags: ["business", "contract"], metadata: {}, at: null },
    { fqn: "shop.api.child", kind: "component", parent: "shop.api", children: [], tags: ["contract"], metadata: {}, at: null },
    { fqn: "shop.other", kind: "container", parent: "shop", children: [], tags: ["contract"], metadata: {}, at: null },
    { fqn: "user", kind: "actor", parent: null, children: [], tags: [], metadata: {}, at: null },
    { fqn: "outside", kind: "system", parent: null, children: [], tags: [], metadata: {}, at: null },
  ];
  return { deployments: new Map(), elements: new Map(elements.map((e) => [e.fqn, { ...e, title: e.fqn, description: "", technology: null, icon: null }])), relations, views: [], viewBlockRules: [], codeRefEntries: [], spec: { elementKinds: ["actor", "system", "container", "component"], relationKinds: [], tags: ["contract", "business"] } };
}

export function verifyProjections(): number {
  let checks = 0;
  const s = architecture();
  const producer = module([typeDef()]);
  const importer = module([], { name: "shop_api", exports: [], imports: [{ module: "shop_ledger", items: [{ kind: "type", name: "Thing", renamed: "Local" }] }] });
  const allImporter = { ...importer, imports: [{ module: "shop_ledger", items: [{ kind: "all", name: null, renamed: null } as const] }] };
  const reader = { ...importer, fieldReads: ["shop_ledger`Thing.value"] };
  const subjectOf = (): Subject => ({ kind: "element", fqn: "shop.ledger" });
  function check(id: string, rule: RuleId, count: number, modules: readonly VdmModule[], structure = s, samples: PredicateSamples = new Map()): void {
    const project: VdmProject = { modules };
    const found = [...hintRules(structure, project, []), ...bodyRules(project, subjectOf), ...sampleRules(project, samples, subjectOf)].filter((d) => d.rule === rule);
    assert.equal(found.length, count, id);
    for (const d of found) {
      assert.equal(d.severity, rule === "contract.body" ? "error" : "info", `${id}: severity`);
      assert.deepEqual(d.subject, { kind: "element", fqn: "shop.ledger" }, `${id}: ownership`);
      assert.deepEqual(d.at, { file: location.file, line: location.line, col: location.col }, `${id}: location`);
    }
    console.log(`ok ${id}: ${rule}=${count}`);
    checks++;
  }
  check("export-unused", "hint.export", 1, [producer]);
  check("export-renamed-import", "hint.export", 0, [producer, importer]);
  check("export-import-all", "hint.export", 0, [producer, allImporter]);
  check("export-all", "hint.export", 1, [{ ...producer, exports: [{ kind: "all" }] }]);
  for (const [source, count] of [["user", 0], ["outside", 0], ["shop.other", 1]] as const) {
    const relation: C4Relation = { id: source, source, target: "shop.ledger", kind: null, title: null, description: "", tags: [], metadata: {}, at: null };
    check(`export-incoming-${source}`, "hint.export", count, [producer], architecture([relation]));
    check(`export-outgoing-${source}`, "hint.export", 1, [producer], architecture([{ ...relation, source: "shop.ledger", target: source }]));
  }
  const business = { ...importer, references: ["shop_ledger`Thing", "shop_ledger`Thing"] };
  check("single-business", "hint.single-business", 1, [producer, business]);
  check("single-business-inherited", "hint.single-business", 1, [producer, { ...business, name: "shop_api_child" }]);
  check("single-business-zero", "hint.single-business", 0, [producer, importer]);
  check("single-business-architect-consumer", "hint.single-business", 0, [producer, { ...business, name: "shop_other" }]);
  check("single-business-plus-architect", "hint.single-business", 0, [producer, business, { ...business, name: "shop_other" }]);
  check("single-business-two-business", "hint.single-business", 0, [producer, business, { ...business, name: "shop_api_child" }]);
  check("single-business-owner-is-business", "hint.single-business", 0, [{ ...producer, name: "shop_api" }, { ...importer, references: ["shop_api`Thing"], name: "shop_api_child" }]);
  check("struct-unread", "hint.struct-unread", 1, [producer, importer]);
  check("struct-read", "hint.struct-unread", 0, [producer, reader]);
  check("struct-read-all", "hint.struct-unread", 0, [producer, { ...allImporter, fieldReads: reader.fieldReads }]);
  check("struct-wrong-type", "hint.struct-unread", 1, [producer, { ...reader, fieldReads: ["shop_ledger`ThingExtra.value"] }]);
  check("struct-wrong-owner", "hint.struct-unread", 1, [producer, { ...reader, fieldReads: ["shop_other`Thing.value"] }]);
  check("struct-reader-not-importer", "hint.struct-unread", 1, [producer, { ...reader, imports: [] }]);
  check("struct-opaque", "hint.struct-unread", 0, [{ ...producer, exports: [{ kind: "type", name: "Thing", struct: false }] }]);
  check("string-direct", "hint.string", 1, [module([typeDef(text)])]);
  check("string-absent", "hint.string", 0, [producer]);
  check("string-private", "hint.string", 0, [module([typeDef(text)], { exports: [] })]);
  check("string-seq1", "hint.string", 1, [module([typeDef({ kind: "seq1", element: { kind: "char" } })])]);
  const nested: readonly VdmType[] = [
    { kind: "record", module: "shop_ledger", name: "Thing", fields: [{ name: "label", type: text }] },
    { kind: "optional", type: text }, { kind: "map", from: nat, to: text }, { kind: "inmap", from: text, to: nat },
    { kind: "product", types: [nat, text] }, { kind: "union", types: [nat, text] },
    { kind: "seq", element: text }, { kind: "seq1", element: text }, { kind: "set", element: text }, { kind: "set1", element: text },
    { kind: "function", partial: false, params: [text], result: nat }, { kind: "operation", params: [], result: text },
  ];
  for (const [i, type] of nested.entries()) check(`string-nested-${i}-${type.kind}`, "hint.string", 1, [module([typeDef(type)])]);
  check("string-named-ref", "hint.string", 1, [module([typeDef({ kind: "ref", module: "shop_ledger", name: "Private" }), typeDef(text, "Private")])]);
  check("string-recursive-absent", "hint.string", 0, [module([typeDef({ kind: "ref", module: "shop_ledger", name: "Thing" })])]);
  check("string-recursive-present", "hint.string", 1, [module([typeDef({ kind: "union", types: [{ kind: "ref", module: "shop_ledger", name: "Thing" }, text] })])]);
  check("string-unresolved", "hint.string", 0, [module([typeDef({ kind: "ref", module: "missing", name: "Thing" })])]);
  for (const [id, sample, count] of [
    ["true", { trueCount: 3, falseCount: 0 }, 1], ["false", { trueCount: 0, falseCount: 4 }, 1],
    ["mixed", { trueCount: 1, falseCount: 1 }, 0], ["empty", { trueCount: 0, falseCount: 0 }, 0], ["null", null, 0],
  ] as const) {
    const sampled = (kind: string, predicate: string, definitions: readonly VdmDefinition[]): void =>
      check(`sampled-${kind}-${id}`, "hint.sampled", count, [module(definitions)], s, sample === null ? new Map() : new Map([[predicateKey("shop_ledger", predicate), sample]]));
    sampled("pre", "pre_work", [operation()]);
    sampled("inv", "inv_Thing", [typeDef()]);
    sampled("function", "pre_work", [{ ...operation(), category: "function" }]);
    sampled("post", "post_work", [operation()]);
    sampled("state-inv", "inv_State", [state(), operation()]);
  }
  check("state-unwritten", "hint.state-unused", 1, [module([state(), operation({ writes: [] })])]);
  check("state-unread", "hint.state-unused", 1, [module([state(), operation({ reads: [] })])]);
  check("state-used", "hint.state-unused", 0, [module([state(), operation()])]);
  check("state-read-in-inv", "hint.state-unused", 0, [module([state(["count"]), operation({ reads: [] })])]);
  check("state-unused-both-once", "hint.state-unused", 1, [module([state()])]);
  check("state-inv-does-not-write", "hint.state-unused", 1, [module([state(["count"]), operation({ reads: [], writes: [] })])]);
  check("state-ext-is-not-write-evidence", "hint.state-unused", 1, [module([state(), operation({ writes: [] })])]);
  check("no-ext-implicit", "hint.no-ext", 1, [module([operation({ ext: null })])]);
  check("no-ext-explicit", "hint.no-ext", 0, [module([{ ...operation({ ext: null }), kind: "explicit", body: "specified", bodyText: "skip" }])]);
  check("no-ext-present-empty", "hint.no-ext", 0, [module([operation({ ext: { rd: [], wr: [] } })])]);
  check("no-ext-function", "hint.no-ext", 0, [module([{ ...operation({ ext: null }), category: "function" }])]);
  check("body-imperative-once", "contract.body", 1, [module([{ ...operation({ imperative: [location, location] }), kind: "explicit", body: "specified", bodyText: "skip" }])]);
  check("body-declarative", "contract.body", 0, [module([operation()])]);
  check("body-function", "contract.body", 1, [module([{ ...operation({ imperative: [location] }), category: "function", kind: "explicit", body: "specified", bodyText: "skip" }])]);
  console.log(`${checks}/${checks} hints projection cases passed`);
  return checks;
}

if (import.meta.main) verifyProjections();
