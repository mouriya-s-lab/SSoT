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
];
