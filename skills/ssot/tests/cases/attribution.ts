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
const FORMS = "step 只支持两种写法：顶层 any { ... } 分发";
const stepBody = (body: string, actions = ""): Mutation["edits"] => [
  { file: FLOW, find: DISPATCH, replace: `    ${body}` },
  ...(actions === "" ? [] : [{ file: FLOW, find: "  // 下单客户", replace: `${actions}\n  // 下单客户` }]),
];

export const mutations: readonly Mutation[] = [
  {
    id: "scope-behavior-outside",
    description: "未接进契约的行为模块不属于 index",
    edits: [unrelatedModule],
    regen: false,
    args: ["--scope", "index"],
    expect: "behavior.assume",
    expectPass: true,
    outputIncludes: ["作用域外", "条未列出"],
    outputExcludes: ["behavior.assume", "behavior.call", "behavior.participant"],
  },
  {
    id: "scope-behavior-full",
    description: "全量检查报告未接进契约的模块的所有行为错误",
    edits: [unrelatedModule],
    regen: false,
    expect: "behavior.assume",
    outputIncludes: ["behavior.assume] behavior other", "behavior.call] behavior other", "behavior.participant] behavior other"],
  },
  {
    id: "scope-behavior-inside",
    description: "接进 shop.api 和 shop.ledger 的 flow 在 shopLayer 下仍报告 assume",
    edits: [{ file: FLOW, find: "  var lastCall: Call", replace: "  assume badAssume = true\n  var lastCall: Call" }],
    regen: false,
    args: ["--scope", "shopLayer"],
    expect: "behavior.assume",
    outputIncludes: ["behavior.assume] behavior flow"],
  },
  {
    id: "scope-behavior-typed-inside",
    description: "只在 def 的类型标注里引用 shop_ledger 的辅助模块属于 shopLayer，仍报告 assume",
    edits: [typedHelper],
    regen: false,
    args: ["--scope", "shopLayer"],
    expect: "behavior.assume",
    outputIncludes: ["behavior.assume] behavior typedhelper"],
  },
  {
    id: "attribution-call-payload-outside",
    expect: "compile.quint",
    description: "Call 载荷类型错误归 shop.api，顶层 index 不显示",
    edits: [payloadError],
    regen: true,
    args: ["--scope", "index"],
    expectPass: true,
    outputExcludes: ["error [quint/compile.quint]"],
  },
  {
    id: "attribution-call-payload-inside",
    expect: "compile.quint",
    description: "同一 Call 载荷类型错误在 shopLayer 显示所属元素",
    edits: [payloadError],
    regen: true,
    args: ["--scope", "shopLayer"],
    outputIncludes: ["error [quint/compile.quint] element shop.api"],
    outputExcludes: ["error [quint/compile.quint] global"],
  },
  {
    id: "attribution-syntax-global",
    expect: "compile.quint",
    description: "真实语法错误即使位于 Call 表达式内也保持 global",
    edits: [{
      file: FLOW,
      find: "A::place({ o: o, amount: amt, result: A::Reply_Accepted })",
      replace: "A::place({ o: o, amount: , result: A::Reply_Accepted })",
    }],
    regen: true,
    args: ["--scope", "index"],
    outputIncludes: ["error [quint/compile.quint] global"],
  },
  {
    id: "attribution-unrelated-type-global",
    expect: "compile.quint",
    description: "与 Call 无关的类型错误不因同一行为文件引用了契约而被归属",
    edits: [{ file: FLOW, find: "pure val ORDERS = Set(\"o1\", \"o2\")", replace: "pure val ORDERS: int = Set(\"o1\", \"o2\")" }],
    regen: true,
    args: ["--scope", "index"],
    outputIncludes: ["error [quint/compile.quint] global"],
  },
  {
    id: "step-dispatch-guarded-branch",
    expect: "behavior.participant",
    description: "顶层 any 的分支写成 all { 守卫, 具名动作(...) } 时通过",
    edits: stepBody("any { doPlace(o, amt), all { o.in(placed), doRecord(o, amt) }, doClose(o) }"),
    regen: false,
    expectPass: true,
  },
  {
    id: "step-dispatch-all",
    expect: "behavior.participant",
    description: "step 写成 all { a, b } 时 check 拒绝，不再放过到 render 才崩溃",
    edits: stepBody("all { markPlaced(o), keepBooks }", "  action markPlaced(o: str): bool = placed' = placed.union(Set(o))\n  action keepBooks = all { lastCall' = NoCall, ledger' = ledger }\n"),
    regen: false,
    outputIncludes: ["behavior.participant] behavior flow", "flow.step 既不是顶层 any { ... } 分发", FORMS],
    outputExcludes: ["没有参与者", "不是 flow.step 里的动作"],
  },
  {
    id: "step-dispatch-if",
    expect: "behavior.participant",
    description: "step 写成 if (...) a else b 时 check 拒绝",
    edits: stepBody("if (o.in(placed)) doRecord(o, amt) else doPlace(o, amt)"),
    regen: false,
    outputIncludes: ["behavior.participant] behavior flow", "flow.step 既不是顶层 any { ... } 分发", FORMS],
    outputExcludes: ["没有参与者", "不是 flow.step 里的动作"],
  },
  {
    id: "step-dispatch-inline",
    expect: "behavior.participant",
    description: "step 写成内联 all { 赋值... } 时 check 拒绝",
    edits: stepBody("all { lastCall' = NoCall, ledger' = ledger, placed' = placed }"),
    regen: false,
    outputIncludes: ["behavior.participant] behavior flow", "flow.step 既不是顶层 any { ... } 分发", FORMS],
    outputExcludes: ["没有参与者", "不是 flow.step 里的动作"],
  },
  {
    id: "step-dispatch-wrapper",
    expect: "behavior.participant",
    description: "step 直接调用的动作里又是 any 分发时 check 拒绝：模拟轨迹记下的是里层分支名",
    edits: stepBody("wrapper(o, amt)", "  action wrapper(o: str, amt: int): bool = any { doPlace(o, amt), doRecord(o, amt), doClose(o) }\n"),
    regen: false,
    outputIncludes: ["behavior.participant] behavior flow", "flow.step 分发到的动作 wrapper 里又有 any", FORMS],
    outputExcludes: ["没有参与者", "不是 flow.step 里的动作"],
  },
  {
    id: "step-dispatch-inline-branch",
    expect: "behavior.participant",
    description: "顶层 any 的分支是内联赋值而不是具名动作时 check 拒绝",
    edits: stepBody("any { doPlace(o, amt), all { lastCall' = NoCall, ledger' = ledger, placed' = placed } }"),
    regen: false,
    outputIncludes: ["behavior.participant] behavior flow", "flow.step 的 any 第 2 个分支", FORMS],
    outputExcludes: ["没有参与者", "不是 flow.step 里的动作"],
  },
];
