import type { Mutation } from "../mutations";

const flow = (initial: string, extra = ""): string => `module flow {
  import contract.* from "../.gen/contract"
  import shop_ledger as L from "../.gen/contract"
  var lastCall: Call
  var ledger: L::Ledger
  var stepped: bool
  ${extra}
  action init = all { lastCall' = NoCall, ledger' = ${initial}, stepped' = false }
  action tick = all { lastCall' = NoCall, ledger' = ledger, stepped' = true }
  action step = tick
  pure val participant_env = Set("tick")
  val safety = true
  val witnessStepped = stepped
}
`;

const api = "contract/shop.api.vdmsl";

export const mutations: readonly Mutation[] = [
  {
    id: "gen-unmappable-named-param",
    expect: "gen.unmappable",
    description: "exported record with unmappable field causes referencing operation to report signature error without generating Call variant",
    edits: [
      { file: api, find: "types struct Reply", replace: "types struct Reply; struct Bad" },
      { file: api, find: "  Reply =", replace: "  Bad :: x : real;\n  Reply =" },
      { file: api, find: "    place :", replace: "    consume : Bad ==> ();\n    place :" },
      { file: api, find: "  place(o", replace: "  consume(b : Bad) post b.x = b.x;\n  place(o" },
    ],
    regen: true,
    outputIncludes: ["Bad", "consume", "real"],
    outputExcludes: ["Type alias 'Bad' not found"],
  },
  {
    id: "gen-named-synth-clash",
    expect: "gen.names",
    description: "anonymous return type of reserve must not reuse declared Reserve_Result",
    edits: [
      { file: api, find: "types struct Reply", replace: "types struct Reply; struct Reserve_Result" },
      { file: api, find: "  Reply =", replace: "  Reserve_Result = int;\n  Reply =" },
      { file: api, find: "    place :", replace: "    reserve : () ==> <Ok> | <Err>;\n    place :" },
      { file: api, find: "  place(o", replace: "  reserve() r : <Ok> | <Err> post true;\n  place(o" },
    ],
    regen: true,
    outputIncludes: ["shop_api`Reserve_Result", "shop_api`reserve.result"],
  },
  {
    id: "gen-synth-synth-clash",
    expect: "gen.names",
    description: "anonymous parameter types of two operations must not collide via underscore concatenation",
    edits: [
      { file: api, find: "    place :", replace: "    a_b : <X> | <Y> ==> ();\n    a : <P> | <Q> ==> ();\n    place :" },
      { file: api, find: "  place(o", replace: "  a_b(c : <X> | <Y>) post true;\n  a(b_c : <P> | <Q>) post true;\n  place(o" },
    ],
    regen: true,
    outputIncludes: ["A_b_c", "shop_api`a_b.c", "shop_api`a.b_c"],
  },
  {
    id: "initial-reference",
    expect: "-",
    description: "generated initial assigned directly via import alias passes",
    edits: [{ file: "behavior/flow.qnt", find: null, replace: flow("L::initial") }],
    regen: true,
    expectPass: true,
  },
  {
    id: "initial-literal",
    expect: "behavior.init",
    description: "hand-written identical initial literal violates direct initial reference rule",
    edits: [{ file: "behavior/flow.qnt", find: null, replace: flow("{ entries: Map(), closed: Set() }") }],
    regen: true,
  },
  {
    id: "initial-local-alias",
    expect: "behavior.init",
    description: "indirect local alias to initial is rejected",
    edits: [{ file: "behavior/flow.qnt", find: null, replace: flow("copied", "pure val copied = L::initial") }],
    regen: true,
  },
  {
    id: "initial-transform",
    expect: "behavior.init",
    description: "transforming initial expression does not satisfy direct initial use",
    edits: [{ file: "behavior/flow.qnt", find: null, replace: flow("{ ...L::initial, closed: Set() }") }],
    regen: true,
  },
  {
    id: "initial-opaque-structure",
    expect: "-",
    description: "non-empty opaque value lowers underlying structure for initial",
    edits: [
      { file: "behavior/flow.qnt", find: null, replace: flow("L::initial") },
      { file: "contract/shop.ledger.vdmsl", find: "types struct OrderId", replace: "types OrderId" },
      { file: "contract/shop.ledger.vdmsl", find: "  operations\n", replace: "  values Seed : OrderId\n  operations\n" },
      { file: "contract/shop.ledger.vdmsl", find: "state Ledger of", replace: "values\n  Seed : OrderId = mk_token(\"seed\");\nstate Ledger of" },
      { file: "contract/shop.ledger.vdmsl", find: "mk_Ledger({|->}, {})", replace: "mk_Ledger({Seed |-> 1}, {})" },
    ],
    regen: true,
    expectPass: true,
  },
  {
    id: "initial-string-backslash",
    expect: "gen.unmappable",
    description: "initial string containing backslash rejected because Quint string literals lack escapes",
    edits: [
      { file: "behavior/flow.qnt", find: null, replace: flow("L::initial") },
      { file: "contract/shop.ledger.vdmsl", find: "types struct OrderId", replace: "types OrderId" },
      { file: "contract/shop.ledger.vdmsl", find: "  operations\n", replace: "  values Seed : OrderId\n  operations\n" },
      { file: "contract/shop.ledger.vdmsl", find: "state Ledger of", replace: "values\n  Seed : OrderId = mk_token(\"a\\\\b\");\nstate Ledger of" },
      { file: "contract/shop.ledger.vdmsl", find: "mk_Ledger({|->}, {})", replace: "mk_Ledger({Seed |-> 1}, {})" },
    ],
    regen: true,
  },
  {
    id: "initial-string-newline",
    expect: "gen.unmappable",
    description: "initial string containing newline rejected because Quint string literals lack escapes",
    edits: [
      { file: "behavior/flow.qnt", find: null, replace: flow("L::initial") },
      { file: "contract/shop.ledger.vdmsl", find: "types struct OrderId", replace: "types OrderId" },
      { file: "contract/shop.ledger.vdmsl", find: "  operations\n", replace: "  values Seed : OrderId\n  operations\n" },
      { file: "contract/shop.ledger.vdmsl", find: "state Ledger of", replace: "values\n  Seed : OrderId = mk_token(\"a\\nb\");\nstate Ledger of" },
      { file: "contract/shop.ledger.vdmsl", find: "mk_Ledger({|->}, {})", replace: "mk_Ledger({Seed |-> 1}, {})" },
    ],
    regen: true,
  },
  {
    id: "initial-string-return",
    expect: "gen.unmappable",
    description: "initial string containing carriage return rejected because Quint string literals lack escapes",
    edits: [
      { file: "behavior/flow.qnt", find: null, replace: flow("L::initial") },
      { file: "contract/shop.ledger.vdmsl", find: "types struct OrderId", replace: "types OrderId" },
      { file: "contract/shop.ledger.vdmsl", find: "  operations\n", replace: "  values Seed : OrderId\n  operations\n" },
      { file: "contract/shop.ledger.vdmsl", find: "state Ledger of", replace: "values\n  Seed : OrderId = mk_token(\"a\\rb\");\nstate Ledger of" },
      { file: "contract/shop.ledger.vdmsl", find: "mk_Ledger({|->}, {})", replace: "mk_Ledger({Seed |-> 1}, {})" },
    ],
    regen: true,
  },
  {
    id: "gen-state-self-reference",
    expect: "gen.unmappable",
    description: "recursive state field referencing state itself rejected at gen time",
    edits: [
      { file: "contract/shop.ledger.vdmsl", find: "state Ledger of\n", replace: "state Ledger of\n  probe : [Ledger]\n" },
      { file: "contract/shop.ledger.vdmsl", find: "inv mk_Ledger(es, cs)", replace: "inv mk_Ledger(-, es, cs)" },
      { file: "contract/shop.ledger.vdmsl", find: "mk_Ledger({|->}, {})", replace: "mk_Ledger(nil, {|->}, {})" },
    ],
    regen: true,
    outputIncludes: ["Ledger", "shop_ledger`Ledger", "recursive"],
    outputExcludes: ["QNT099"],
  },
  {
    id: "gen-state-type-clash",
    expect: "gen.names",
    description: "exported type colliding with state name reports gen.names instead of dropping state",
    edits: [
      { file: "contract/shop.ledger.vdmsl", find: "types struct OrderId; struct Closed", replace: "types struct Ledger; struct OrderId; struct Closed" },
      { file: "contract/shop.ledger.vdmsl", find: "init s == s = mk_Ledger({|->}, {})\nend\n", replace: "init s == s = mk_Ledger({|->}, {})\nend\ntypes\n  Ledger = nat;\n" },
    ],
    regen: true,
    outputIncludes: ["Ledger", "shop_ledger`Ledger"],
  },
  {
    id: "gen-state-type-clash-real",
    expect: "gen.names",
    description: "private real type colliding with state name reports gen.names instead of gen.unmappable",
    edits: [
      { file: "contract/shop.ledger.vdmsl", find: "types struct OrderId; struct Closed", replace: "types struct OrderId; struct Closed; struct Wrap" },
      { file: "contract/shop.ledger.vdmsl", find: "init s == s = mk_Ledger({|->}, {})\nend\n", replace: "init s == s = mk_Ledger({|->}, {})\nend\ntypes\n  Ledger = real;\n  Wrap = set of Ledger;\n" },
    ],
    regen: true,
    outputIncludes: ["Ledger", "shop_ledger`Ledger"],
    outputExcludes: ["gen.unmappable"],
  },
  {
    id: "gen-state-type-clash-nat",
    expect: "gen.names",
    description: "private nat type colliding with state name reports gen.names",
    edits: [
      { file: "contract/shop.ledger.vdmsl", find: "types struct OrderId; struct Closed", replace: "types struct OrderId; struct Closed; struct Wrap" },
      { file: "contract/shop.ledger.vdmsl", find: "init s == s = mk_Ledger({|->}, {})\nend\n", replace: "init s == s = mk_Ledger({|->}, {})\nend\ntypes\n  Ledger = nat;\n  Wrap = set of Ledger;\n" },
    ],
    regen: true,
    outputIncludes: ["Ledger", "shop_ledger`Ledger"],
    outputExcludes: ["gen.unmappable"],
  },
  {
    id: "gen-state-type-clash-bool",
    expect: "gen.names",
    description: "private bool type colliding with state name reports gen.names",
    edits: [
      { file: "contract/shop.ledger.vdmsl", find: "types struct OrderId; struct Closed", replace: "types struct OrderId; struct Closed; struct Wrap" },
      { file: "contract/shop.ledger.vdmsl", find: "init s == s = mk_Ledger({|->}, {})\nend\n", replace: "init s == s = mk_Ledger({|->}, {})\nend\ntypes\n  Ledger = bool;\n  Wrap = set of Ledger;\n" },
    ],
    regen: true,
    outputIncludes: ["Ledger", "shop_ledger`Ledger"],
    outputExcludes: ["gen.unmappable"],
  },
  {
    id: "initial-opaque-constructor",
    expect: "gen.unmappable",
    description: "non-empty constructor-encoded opaque initial cannot invert constructor arguments",
    edits: [
      { file: "behavior/flow.qnt", find: null, replace: flow("L::initial") },
      { file: "contract/shop.ledger.vdmsl", find: "types struct OrderId", replace: "types OrderId" },
      { file: "contract/shop.ledger.vdmsl", find: "  operations\n", replace: "  functions makeOrder : seq of char -> OrderId\n  values Seed : OrderId\n  operations\n" },
      { file: "contract/shop.ledger.vdmsl", find: "state Ledger of", replace: "functions\n  makeOrder : seq of char -> OrderId\n  makeOrder(s) == mk_token(s);\nvalues\n  Seed : OrderId = makeOrder(\"seed\");\nstate Ledger of" },
      { file: "contract/shop.ledger.vdmsl", find: "mk_Ledger({|->}, {})", replace: "mk_Ledger({Seed |-> 1}, {})" },
    ],
    regen: true,
    outputIncludes: ["opaque"],
  },
];
