// 回放（frame、behavior.call、结局计数）的 check 级突变，形状同 tests/mutations.ts。
// replay.initial 与 behavior.init 互为冗余：初态不等于 initial 的 Quint 写法必然先被 behavior.init 拦下，而回放只在没有 error 时运行，
// 所以 replay.initial 没有 check 级突变；它由直接回放夹具（手写轨迹调用 replay()）覆盖。
import type { Edit, Mutation } from "../mutations";

const LEDGER = "contract/shop.ledger.vdmsl";
const API = "contract/shop.api.vdmsl";
const FLOW = "behavior/flow.qnt";

/** tests/base 已用生成的 initial 初始化；保留这处编辑只为断言基线确实如此。 */
const initial: Edit = { file: FLOW, find: "ledger' = L::initial,", replace: "ledger' = L::initial," };

/** 给账本加一个只读操作 isRecorded（ext rd entries；post 对任意后状态都可满足，QuickCheck 不报 FAILED）。 */
const isRecordedVdm: readonly Edit[] = [
  { file: LEDGER, find: "    close : OrderId ==> Closed\n", replace: "    close : OrderId ==> Closed;\n    isRecorded : OrderId ==> bool\n" },
  {
    file: LEDGER,
    find: "  post closed = closed~ union {o} and r = <Closed>;\n",
    replace: "  post closed = closed~ union {o} and r = <Closed>;\n\n  isRecorded(o : OrderId) r : bool\n  ext rd entries\n  post r = (o in set dom entries);\n",
  },
];

const step = "any { doPlace(o, amt), doRecord(o, amt), doClose(o) }";

const tagCall = (types: string, op: string, pre: string, arg: string): readonly Edit[] => [
  {
    file: "contract/shop.api.vdmsl", find: null,
    replace: `module shop_api
exports
  types struct Tag
  operations ${op} : Tag ==> ()
definitions
types
  ${types}
operations
  ${op}(t : Tag)
  pre ${pre}
  post true;
end shop_api
`,
  },
  {
    file: FLOW, find: null,
    replace: `module flow {
  import contract.* from "../.gen/contract"
  import shop_api as A from "../.gen/contract"
  var lastCall: Call
  action init = lastCall' = NoCall
  action doCall = lastCall' = shop_api(A::${op}({ t: ${arg} }))
  action step = doCall
  pure val participant_customer = Set("doCall")
  val safety = true
  val witnessCalled = lastCall != NoCall
}
`,
  },
];

export const aliasDesign: readonly Edit[] = [
  { file: LEDGER, find: "  types struct OrderId; struct Closed\n", replace: "  types struct OrderId; struct Closed; struct R; Tag; struct Outcome\n" },
  { file: LEDGER, find: "  Closed = <Closed>;\n", replace: "  Closed = <Closed>;\n  R :: a : nat;\n  Tag = token;\n  Outcome = <Ok> | <Err>;\n" },
  { file: API, find: "  from shop_ledger types OrderId renamed OrderId\n", replace: "  from shop_ledger types OrderId renamed OrderId; R; Tag; Outcome\n" },
  { file: API, find: "  types struct Reply\n", replace: "  types struct Reply; struct Indirect; AliasId; struct AliasOut\n" },
  { file: API, find: "    place : OrderId * nat ==> Reply\n", replace: "    place : OrderId * nat ==> Reply;\n    echo : AliasId ==> AliasOut;\n    touch : Indirect ==> ()\n" },
  { file: API, find: "  Reply = <Accepted> | <Rejected>;\n", replace: "  Reply = <Accepted> | <Rejected>;\n  Indirect = shop_ledger`R;\n  AliasId = shop_ledger`Tag;\n  AliasOut = shop_ledger`Outcome;\n" },
  {
    file: API,
    find: "  pre amount > 0\n  post true;\n",
    replace: "  pre amount > 0\n  post true;\n\n  echo(t : AliasId) r : AliasOut\n  pre t <> mk_token(\"bad\")\n  post r = <Ok>;\n\n  touch(i : Indirect)\n  pre i.a > 0\n  post true;\n",
  },
  { file: FLOW, find: "Set(\"doPlace\")", replace: "Set(\"doPlace\", \"doEcho\", \"doTouch\")" },
  {
    file: FLOW,
    find: "  action step = {",
    replace:
      "  action doEcho(t: str): bool = all {\n    lastCall' = shop_api(A::echo({ t: t, result: L::Outcome_Ok })),\n    ledger' = ledger,\n    placed' = placed,\n  }\n\n  action doTouch(n: int): bool = all {\n    lastCall' = shop_api(A::touch({ i: { a: n } })),\n    ledger' = ledger,\n    placed' = placed,\n  }\n\n  action step = {",
  },
  { file: FLOW, find: step, replace: "any { doPlace(o, amt), doRecord(o, amt), doClose(o), doEcho(o), doTouch(amt) }" },
];

function opaqueItemId(id: string, signature: string, definition: string): Mutation {
  return {
    id,
    expect: "-",
    description: "mkId 没有可执行的显式体：record 的 ItemId 按 nat 生成并回放",
    regen: true,
    expectPass: true,
    args: ["--samples", "5", "--steps", "3"],
    outputIncludes: ["回放 shop_ledger`record×"],
    edits: [
      { file: LEDGER, find: null, replace: `module shop_ledger
exports
  types struct OrderId; ItemId
  functions mkId : ${signature}
  operations record : ItemId ==> ()
definitions
types
  OrderId = token;
  ItemId = nat;
functions
  ${definition};
operations
  record(id : ItemId)
  pre id = 1
  post true;
end shop_ledger
` },
      { file: FLOW, find: null, replace: `module flow {
  import contract.* from "../.gen/contract"
  import shop_ledger as L from "../.gen/contract"
  var lastCall: Call
  var done: bool
  action init = all { lastCall' = NoCall, done' = false }
  action go = all { done' = true, lastCall' = shop_ledger(L::record({ id: 1 })) }
  action step = go
  pure val participant_accounting = Set("go")
  val safety = true
  val witnessDone = done
}
` },
    ],
  };
}

export const mutations: readonly Mutation[] = [
  opaqueItemId("replay-opaque-not-yet-specified", "nat -> ItemId", "mkId : nat -> ItemId\n  mkId(x) == is not yet specified"),
  opaqueItemId("replay-opaque-implicit", "nat +> ItemId", "mkId(x : nat) r : ItemId\n  post r = x"),
  {
    id: "replay-quote-tag-overlap",
    expect: "replay.pre",
    description: "Tag_B_A 还原为 <B_A>，不能通过 onlyA 的前置条件",
    edits: tagCall("Tag = <A> | <B_A>;", "onlyA", "t = <A>", "A::Tag_B_A"),
    regen: true,
    args: ["--samples", "5", "--steps", "3"],
  },
  {
    id: "replay-ref-tag-overlap",
    expect: "replay.pre",
    description: "同形记录按成员标签还原为 Foo_Bar 而非 Bar，不能通过 onlyBar 的前置条件",
    edits: tagCall("Bar :: n : nat;\n  Foo_Bar :: n : nat;\n  Tag = Bar | Foo_Bar;", "onlyBar", "is_Bar(t)", "A::Tag_Foo_Bar({ n: 1 })"),
    regen: true,
    args: ["--samples", "5", "--steps", "3"],
  },
  {
    id: "replay-frame-readonly",
    expect: "replay.frame",
    description: "只读操作 isRecorded（ext rd entries）的那一步把 o 记进了 entries；结果取改后的值，post 成立，只有 frame 能拦",
    edits: [
      initial,
      ...isRecordedVdm,
      {
        file: FLOW,
        find: "  action step = {",
        replace:
          "  action doPeek(o: str): bool = all {\n    not(o.in(ledger.entries.keys())),\n    lastCall' = shop_ledger(L::isRecorded({ o: o, result: true })),\n    ledger' = { ...ledger, entries: ledger.entries.put(o, 7) },\n    placed' = placed,\n  }\n\n  action step = {",
      },
      { file: FLOW, find: step, replace: "any { doPlace(o, amt), doRecord(o, amt), doClose(o), doPeek(o) }" },
      { file: FLOW, find: "Set(\"doRecord\", \"doClose\")", replace: "Set(\"doRecord\", \"doClose\", \"doPeek\")" },
    ],
    regen: true,
    outputIncludes: ["isRecorded 不得改变的分量 entries 在调用前后不相等"],
    outputExcludes: ["/replay.post]", "/replay.inv]"],
  },
  {
    id: "replay-frame-rd",
    expect: "replay.frame",
    description: "record 的 ext rd closed 在 Quint 里被改（不变式与 post 仍成立）",
    edits: [initial, { file: FLOW, find: "ledger' = { ...ledger, entries: ledger.entries.put(o, amt) },", replace: "ledger' = { entries: ledger.entries.put(o, amt), closed: ledger.closed.union(Set(o)) }," }],
    regen: true,
    outputIncludes: ["record 不得改变的分量 closed 在调用前后不相等"],
    outputExcludes: ["/replay.post]", "/replay.inv]"],
  },
  {
    id: "replay-behavior-call",
    expect: "behavior.call",
    description: "自造 action 绕开 Call 改了账本状态（lastCall 为 NoCall）",
    edits: [
      initial,
      {
        file: FLOW,
        find: "  action step = {",
        replace:
          "  action doTamper(o: str): bool = all {\n    o.in(placed),\n    not(o.in(ledger.entries.keys())),\n    lastCall' = NoCall,\n    ledger' = { ...ledger, entries: ledger.entries.put(o, 9) },\n    placed' = placed,\n  }\n\n  action step = {",
      },
      { file: FLOW, find: step, replace: "any { doPlace(o, amt), doRecord(o, amt), doClose(o), doTamper(o) }" },
      { file: FLOW, find: "Set(\"doRecord\", \"doClose\")", replace: "Set(\"doRecord\", \"doClose\", \"doTamper\")" },
    ],
    regen: true,
    outputIncludes: ["在不是 shop_ledger 调用的一步里变了：lastCall 为 NoCall"],
  },
  {
    id: "replay-alias-pass",
    expect: "-",
    description: "shop_api 经别名引用 shop_ledger 的 struct、不带 struct 导出的 token 与并类型：Call 载荷、前置条件、后置条件与结局计数都按被别名的类型回放",
    edits: aliasDesign,
    regen: true,
    expectPass: true,
    outputIncludes: ["shop_api`echo×", "shop_api`touch×", "结局 shop_api`echo：", "Outcome_Ok×"],
    outputExcludes: ["/compile.quint]", "/replay.eval]"],
  },
  {
    id: "replay-alias-post",
    expect: "replay.post",
    description: "echo 的结果是并类型别名的另一个变体 Outcome_Err，违反 post r = <Ok>",
    edits: [...aliasDesign, { file: FLOW, find: "result: L::Outcome_Ok", replace: "result: L::Outcome_Err" }],
    regen: true,
    outputIncludes: ["post_echo 为 false"],
    outputExcludes: ["/compile.quint]", "/replay.eval]", "/replay.pre]"],
  },
  {
    id: "replay-alias-pre",
    expect: "replay.pre",
    description: "echo 的参数是 token 别名的值 \"bad\"，违反 pre t <> mk_token(\"bad\")",
    edits: [...aliasDesign, { file: FLOW, find: "A::echo({ t: t,", replace: "A::echo({ t: \"bad\"," }],
    regen: true,
    outputIncludes: ["pre_echo 为 false"],
    outputExcludes: ["/compile.quint]", "/replay.eval]"],
  },
  {
    id: "replay-alias-indirect-pre",
    expect: "replay.pre",
    description: "touch 的参数是 struct 别名 Indirect 的记录 { a: 0 }，违反 pre i.a > 0",
    edits: [...aliasDesign, { file: FLOW, find: "i: { a: n }", replace: "i: { a: 0 }" }],
    regen: true,
    outputIncludes: ["pre_touch 为 false"],
    outputExcludes: ["/compile.quint]", "/replay.eval]"],
  },
  {
    id: "replay-outcome",
    expect: "-",
    description: "place 的结果并类型 Reply 有两个变体，行为只产生 Accepted：Rejected 计 0 并列为未覆盖（info，不令 check 失败）",
    edits: [initial],
    regen: true,
    expectPass: true,
    outputIncludes: ["info [quint/replay.outcome]", "shop_api`place 的结局：Reply_Accepted×", "Reply_Rejected×0；未覆盖 Reply_Rejected"],
  },
];
