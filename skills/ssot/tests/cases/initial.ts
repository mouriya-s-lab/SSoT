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
    description: "导出记录的字段无法映射时，引用它的操作也应报签名错误而不生成 Call 变体",
    edits: [
      { file: api, find: "types struct Reply", replace: "types struct Reply; struct Bad" },
      { file: api, find: "  Reply =", replace: "  Bad :: x : real;\n  Reply =" },
      { file: api, find: "    place :", replace: "    consume : Bad ==> ();\n    place :" },
      { file: api, find: "  place(o", replace: "  consume(b : Bad) post b.x = b.x;\n  place(o" },
    ],
    regen: true,
    outputIncludes: ["类型 Bad：real 不能映射到 Quint", "操作 consume 的签名：real 不能映射到 Quint"],
    outputExcludes: ["Type alias 'Bad' not found"],
  },
  {
    id: "gen-named-synth-clash",
    expect: "gen.names",
    description: "reserve 的匿名返回类型不能复用已声明的 Reserve_Result",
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
    description: "两个操作的匿名参数类型不能因下划线拼接产生同一个 Quint 类型",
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
    description: "生成的初态经 import 别名直接赋值，行为通过",
    edits: [{ file: "behavior/flow.qnt", find: null, replace: flow("L::initial") }],
    regen: true,
    expectPass: true,
  },
  {
    id: "initial-literal",
    expect: "behavior.init",
    description: "手写相同的初态值仍不符合直接引用 initial 的要求",
    edits: [{ file: "behavior/flow.qnt", find: null, replace: flow("{ entries: Map(), closed: Set() }") }],
    regen: true,
  },
  {
    id: "initial-local-alias",
    expect: "behavior.init",
    description: "init 仅间接引用 initial 仍被拒绝",
    edits: [{ file: "behavior/flow.qnt", find: null, replace: flow("copied", "pure val copied = L::initial") }],
    regen: true,
  },
  {
    id: "initial-transform",
    expect: "behavior.init",
    description: "表达式中提到 initial 不等于直接使用生成值",
    edits: [{ file: "behavior/flow.qnt", find: null, replace: flow("{ ...L::initial, closed: Set() }") }],
    regen: true,
  },
  {
    id: "initial-opaque-structure",
    expect: "-",
    description: "非空不透明值采用结构编码生成初态",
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
    description: "初态字符串含反斜杠，Quint 字符串字面量不支持转义",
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
    description: "初态字符串含换行，Quint 字符串字面量不支持转义",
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
    description: "初态字符串含回车，Quint 字符串字面量不支持转义",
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
    description: "状态字段引用状态自身的类型是递归类型，生成阶段拒绝而不写出 Quint 不接受的契约",
    edits: [
      { file: "contract/shop.ledger.vdmsl", find: "state Ledger of\n", replace: "state Ledger of\n  probe : [Ledger]\n" },
      { file: "contract/shop.ledger.vdmsl", find: "inv mk_Ledger(es, cs)", replace: "inv mk_Ledger(-, es, cs)" },
      { file: "contract/shop.ledger.vdmsl", find: "mk_Ledger({|->}, {})", replace: "mk_Ledger(nil, {|->}, {})" },
    ],
    regen: true,
    outputIncludes: ["状态 Ledger：类型 shop_ledger`Ledger 是递归类型，Quint 不能表示"],
    outputExcludes: ["QNT099"],
  },
  {
    id: "gen-state-type-clash",
    expect: "gen.names",
    description: "同一模块里导出的命名类型与状态同名，生成阶段报撞名而不是丢掉状态",
    edits: [
      { file: "contract/shop.ledger.vdmsl", find: "types struct OrderId; struct Closed", replace: "types struct Ledger; struct OrderId; struct Closed" },
      { file: "contract/shop.ledger.vdmsl", find: "init s == s = mk_Ledger({|->}, {})\nend\n", replace: "init s == s = mk_Ledger({|->}, {})\nend\ntypes\n  Ledger = nat;\n" },
    ],
    regen: true,
    outputIncludes: ["生成的 Quint 类型名 Ledger 冲突：类型 shop_ledger`Ledger 与 状态 shop_ledger`Ledger"],
  },
  {
    id: "gen-state-type-clash-real",
    expect: "gen.names",
    description: "私有类型与状态同名且右侧为 real 时也报撞名，而不是把 set of Ledger 误报成 real 不可映射",
    edits: [
      { file: "contract/shop.ledger.vdmsl", find: "types struct OrderId; struct Closed", replace: "types struct OrderId; struct Closed; struct Wrap" },
      { file: "contract/shop.ledger.vdmsl", find: "init s == s = mk_Ledger({|->}, {})\nend\n", replace: "init s == s = mk_Ledger({|->}, {})\nend\ntypes\n  Ledger = real;\n  Wrap = set of Ledger;\n" },
    ],
    regen: true,
    outputIncludes: ["生成的 Quint 类型名 Ledger 冲突：类型 shop_ledger`Ledger 与 状态 shop_ledger`Ledger"],
    outputExcludes: ["gen.unmappable"],
  },
  {
    id: "gen-state-type-clash-nat",
    expect: "gen.names",
    description: "私有类型与状态同名且右侧为 nat 时报撞名",
    edits: [
      { file: "contract/shop.ledger.vdmsl", find: "types struct OrderId; struct Closed", replace: "types struct OrderId; struct Closed; struct Wrap" },
      { file: "contract/shop.ledger.vdmsl", find: "init s == s = mk_Ledger({|->}, {})\nend\n", replace: "init s == s = mk_Ledger({|->}, {})\nend\ntypes\n  Ledger = nat;\n  Wrap = set of Ledger;\n" },
    ],
    regen: true,
    outputIncludes: ["生成的 Quint 类型名 Ledger 冲突：类型 shop_ledger`Ledger 与 状态 shop_ledger`Ledger"],
    outputExcludes: ["gen.unmappable"],
  },
  {
    id: "gen-state-type-clash-bool",
    expect: "gen.names",
    description: "私有类型与状态同名且右侧为 bool 时报撞名",
    edits: [
      { file: "contract/shop.ledger.vdmsl", find: "types struct OrderId; struct Closed", replace: "types struct OrderId; struct Closed; struct Wrap" },
      { file: "contract/shop.ledger.vdmsl", find: "init s == s = mk_Ledger({|->}, {})\nend\n", replace: "init s == s = mk_Ledger({|->}, {})\nend\ntypes\n  Ledger = bool;\n  Wrap = set of Ledger;\n" },
    ],
    regen: true,
    outputIncludes: ["生成的 Quint 类型名 Ledger 冲突：类型 shop_ledger`Ledger 与 状态 shop_ledger`Ledger"],
    outputExcludes: ["gen.unmappable"],
  },
  {
    id: "initial-opaque-constructor",
    expect: "gen.unmappable",
    description: "构造入口编码的非空初态不能反推构造入参",
    edits: [
      { file: "behavior/flow.qnt", find: null, replace: flow("L::initial") },
      { file: "contract/shop.ledger.vdmsl", find: "types struct OrderId", replace: "types OrderId" },
      { file: "contract/shop.ledger.vdmsl", find: "  operations\n", replace: "  functions makeOrder : seq of char -> OrderId\n  values Seed : OrderId\n  operations\n" },
      { file: "contract/shop.ledger.vdmsl", find: "state Ledger of", replace: "functions\n  makeOrder : seq of char -> OrderId\n  makeOrder(s) == mk_token(s);\nvalues\n  Seed : OrderId = makeOrder(\"seed\");\nstate Ledger of" },
      { file: "contract/shop.ledger.vdmsl", find: "mk_Ledger({|->}, {})", replace: "mk_Ledger({Seed |-> 1}, {})" },
    ],
    regen: true,
    outputIncludes: ["初态含经构造入口编码的不透明值，无法反推入参"],
  },
];
