import { type Mutation } from "../mutations";

const FLOW = "behavior/flow.qnt";
const payloadError = {
  file: FLOW,
  find: "A::place({ o: o, amount: amt, result: A::Reply_Accepted })",
  replace: "A::place({ o: o, amount: false, result: A::Reply_Accepted })",
};

const unrelatedModule = {
  file: "behavior/other.qnt",
  find: null,
  replace: `module other {
  var count: int
  assume badAssume = true
  action init = count' = 0
  action inc = count' = count + 1
  action step = inc
  val safety = count >= 0
  val witnessInc = count == 1
}
`,
};

const typedHelper = {
  file: "behavior/typedhelper.qnt",
  find: null,
  replace: `module typedhelper {
  import shop_ledger as L from "../.gen/contract"
  assume badAssume = true
  pure def amountOf(l: L::Ledger, o: str): int = l.entries.get(o)
}
`,
};

const DISPATCH = "    any { doPlace(o, amt), doRecord(o, amt), doClose(o) }";
const stepBody = (body: string, actions = ""): Mutation["edits"] => [
  { file: FLOW, find: DISPATCH, replace: `    ${body}` },
  ...(actions === "" ? [] : [{ file: FLOW, find: "  // 下单客户", replace: `${actions}\n  // 下单客户` }]),
];

export const mutations: readonly Mutation[] = [
  {
    id: "scope-behavior-outside",
    description: "unconnected behavior module is outside index view",
    edits: [unrelatedModule],
    regen: false,
    args: ["--view", "index"],
    expect: "behavior.assume",
    expectPass: true,
    outputExcludes: ["behavior.assume", "behavior.call", "behavior.participant", "behavior.spec", "behavior.witness"],
  },
  {
    id: "scope-behavior-full",
    description: "full check reports all behavior errors for unconnected module",
    edits: [unrelatedModule],
    regen: false,
    expect: "behavior.assume",
    outputIncludes: ["behavior.assume] behavior other", "behavior.call] behavior other", "behavior.participant] behavior other"],
  },
  {
    id: "scope-behavior-inside",
    description: "flow connected to shop.api and shop.ledger still reports assume under shopLayer",
    edits: [{ file: FLOW, find: "  var lastCall: Call", replace: "  assume badAssume = true\n  var lastCall: Call" }],
    regen: false,
    args: ["--view", "shopLayer"],
    expect: "behavior.assume",
    outputIncludes: ["behavior.assume] behavior flow"],
  },
  {
    id: "scope-behavior-typed-inside",
    description: "helper referencing shop_ledger only in def type annotation belongs to shopLayer and reports assume",
    edits: [typedHelper],
    regen: false,
    args: ["--view", "shopLayer"],
    expect: "behavior.assume",
    outputIncludes: ["behavior.assume] behavior typedhelper"],
  },
  {
    id: "attribution-call-payload-outside",
    expect: "compile.quint",
    description: "Call payload type error attributes to shop.api and is hidden in top-level index",
    edits: [payloadError],
    regen: true,
    args: ["--view", "index"],
    expectPass: true,
    outputExcludes: ["error [quint/compile.quint]"],
  },
  {
    id: "attribution-call-payload-inside",
    expect: "compile.quint",
    description: "same Call payload type error shows owning element in shopLayer",
    edits: [payloadError],
    regen: true,
    args: ["--view", "shopLayer"],
    outputIncludes: ["error [quint/compile.quint] element shop.api"],
    outputExcludes: ["error [quint/compile.quint] global"],
  },
  {
    id: "attribution-syntax-global",
    expect: "compile.quint",
    description: "true syntax error stays global even inside a Call expression",
    edits: [{
      file: FLOW,
      find: "A::place({ o: o, amount: amt, result: A::Reply_Accepted })",
      replace: "A::place({ o: o, amount: , result: A::Reply_Accepted })",
    }],
    regen: true,
    args: ["--view", "index"],
    outputIncludes: ["error [quint/compile.quint] global"],
  },
  {
    id: "attribution-unrelated-type-global",
    expect: "compile.quint",
    description: "type error unrelated to Call is not attributed to contract even when file imports contract",
    edits: [{ file: FLOW, find: "pure val ORDERS = Set(\"o1\", \"o2\")", replace: "pure val ORDERS: int = Set(\"o1\", \"o2\")" }],
    regen: true,
    args: ["--view", "index"],
    outputIncludes: ["error [quint/compile.quint] global"],
  },
  {
    id: "step-dispatch-guarded-branch",
    expect: "behavior.participant",
    description: "top-level any branch written as all { guard, namedAction(...) } passes",
    edits: stepBody("any { doPlace(o, amt), all { o.in(placed), doRecord(o, amt) }, doClose(o) }"),
    regen: false,
    expectPass: true,
  },
  {
    id: "step-dispatch-all",
    expect: "behavior.participant",
    description: "step written as all { a, b } is rejected by check before render",
    edits: stepBody("all { markPlaced(o), keepBooks }", "  action markPlaced(o: str): bool = placed' = placed.union(Set(o))\n  action keepBooks = all { lastCall' = NoCall, ledger' = ledger }\n"),
    regen: false,
    outputIncludes: ["behavior.participant] behavior flow", "flow.step"],
    outputExcludes: ["participant_customer", "participant_accounting"],
  },
  {
    id: "step-dispatch-if",
    expect: "behavior.participant",
    description: "step written as if (...) a else b is rejected by check",
    edits: stepBody("if (o.in(placed)) doRecord(o, amt) else doPlace(o, amt)"),
    regen: false,
    outputIncludes: ["behavior.participant] behavior flow", "flow.step"],
    outputExcludes: ["participant_customer", "participant_accounting"],
  },
  {
    id: "step-dispatch-inline",
    expect: "behavior.participant",
    description: "step written as inline all { assign... } is rejected by check",
    edits: stepBody("all { lastCall' = NoCall, ledger' = ledger, placed' = placed }"),
    regen: false,
    outputIncludes: ["behavior.participant] behavior flow", "flow.step"],
    outputExcludes: ["participant_customer", "participant_accounting"],
  },
  {
    id: "step-dispatch-wrapper",
    expect: "behavior.participant",
    description: "step calling wrapper action with nested any dispatch is rejected by check",
    edits: stepBody("wrapper(o, amt)", "  action wrapper(o: str, amt: int): bool = any { doPlace(o, amt), doRecord(o, amt), doClose(o) }\n"),
    regen: false,
    outputIncludes: ["behavior.participant] behavior flow", "flow.step", "wrapper"],
    outputExcludes: ["participant_customer", "participant_accounting"],
  },
  {
    id: "step-dispatch-inline-branch",
    expect: "behavior.participant",
    description: "top-level any branch with inline assignment instead of named action is rejected by check",
    edits: stepBody("any { doPlace(o, amt), all { lastCall' = NoCall, ledger' = ledger, placed' = placed } }"),
    regen: false,
    outputIncludes: ["behavior.participant] behavior flow", "flow.step"],
    outputExcludes: ["participant_customer", "participant_accounting"],
  },
];
