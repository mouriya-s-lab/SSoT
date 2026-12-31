import type { Edit, Mutation } from "../mutations";

const FLOW = "behavior/flow.qnt";
const MODEL = "structure/model.c4";

type Participant = "customer" | "accounting" | "closing";

const above = (participant: Participant, ...comments: readonly string[]): Edit => ({
  file: FLOW,
  find: `  pure val participant_${participant} =`,
  replace: `${comments.map((c) => `  // ${c}\n`).join("")}  pure val participant_${participant} =`,
});
const CLOSING: Edit = {
  file: FLOW,
  find: `  pure val participant_accounting = Set("doRecord", "doClose")`,
  replace: `  pure val participant_accounting = Set("doRecord")\n  // 关账\n  pure val participant_closing = Set("doClose")`,
};
const EVERY_KIND: readonly Edit[] = [
  { file: MODEL, find: "  tag external\n", replace: "  tag external\n  tag owned\n" },
  {
    file: MODEL,
    find: "  user -> shop.api '下单'\n",
    replace: `  pay = system 'Pay' {
    #external
    description '外部收款系统'
    plugin = container 'Plugin' {
      #owned
      description '本方部署在收款系统内的插件'
      technology 'Script'
    }
  }

  user -> shop.api '下单'
  pay.plugin -> shop.ledger '回写收款结果'
`,
  },
  { file: MODEL, find: "  view shopLayer of shop {\n    include *\n", replace: "  view payLayer of pay {\n    include *, shop.ledger\n  }\n  view shopLayer of shop {\n    include *, pay.plugin\n" },
];
const reportsJob = (relation: string): readonly Edit[] => [
  {
    file: MODEL,
    find: "      }\n    }\n    ledger = container",
    replace: "      }\n      job = component 'Summary job' {\n        description '定时汇总'\n      }\n    }\n    ledger = container",
  },
  { file: MODEL, find: "    api -> ledger '记下订单金额'\n", replace: `    api -> ledger '记下订单金额'\n    ${relation} '读取记账事实'\n` },
  { file: MODEL, find: "  deployment view deployed {", replace: "  view reportsLayer of shop.reports {\n    include *\n  }\n  deployment view deployed {" },
];
const UNRELATED = "C4 draws no relation";

export const mutations: readonly Mutation[] = [
  {
    id: "anchor-stated", expect: "hint.struct-unread", description: "participants anchored to related elements or to the environment settle the hint", regen: false, expectPass: true,
    edits: [CLOSING, above("customer", "@element: user"), above("accounting", "@element: shop.api"), above("closing", "@environment")],
    outputExcludes: ["participant-anchor", "behavior.anchor"],
  },
  {
    id: "anchor-kinds-outer", expect: "hint.struct-unread", description: "a system, an external system and a container can each be an anchor", regen: true, expectPass: true,
    edits: [...EVERY_KIND, CLOSING, above("customer", "@element: shop"), above("accounting", "@element: pay"), above("closing", "@element: shop.api")],
    outputExcludes: ["participant-anchor", "behavior.anchor"],
  },
  {
    id: "anchor-kinds-inner", expect: "hint.struct-unread", description: "an owned part of an external system, a store and a component can each be an anchor", regen: true, expectPass: true,
    edits: [
      ...EVERY_KIND, ...reportsJob("reports.job -> ledger"), CLOSING,
      { file: MODEL, find: "    api -> ledger '记下订单金额'\n", replace: "    outbox = store 'Outbox' {\n      description '待记账消息'\n      technology 'Database'\n    }\n    outbox -> api '重投下单请求'\n    api -> ledger '记下订单金额'\n" },
      above("customer", "@element: shop.outbox"), above("accounting", "@element: pay.plugin"), above("closing", "@element: shop.reports.job"),
    ],
    outputExcludes: ["participant-anchor", "behavior.anchor"],
  },
  {
    id: "anchor-shared", expect: "hint.struct-unread", description: "several participants can share one element", regen: false, expectPass: true,
    edits: [above("customer", "@element: shop.api"), above("accounting", "@element: shop.api")],
    outputExcludes: ["participant-anchor", "behavior.anchor"],
  },
  {
    id: "anchor-unstated", expect: "hint.participant-anchor", description: "participants without an anchor are listed once per module and do not fail the check", regen: false, expectPass: true,
    edits: [],
    outputIncludes: ["info [quint/hint.participant-anchor] behavior flow @", "no C4 element stated for participant_customer, participant_accounting"],
    outputExcludes: ["behavior.anchor"],
  },
  {
    id: "anchor-missing-element", expect: "behavior.anchor", description: "renaming the anchored element in C4 breaks the anchor", regen: true,
    edits: [
      above("customer", "@element: user"), above("accounting", "@environment"),
      { file: MODEL, find: "  user = actor 'User'", replace: "  buyer = actor 'User'" },
      { file: MODEL, find: "  user -> shop.api", replace: "  buyer -> shop.api" },
    ],
    outputIncludes: ["error [quint/behavior.anchor] behavior flow @", "participant_customer is anchored to 'user', but C4 declares no such element"],
    outputExcludes: ["hint.participant-anchor"],
  },
  {
    id: "anchor-invalid", expect: "behavior.anchor", description: "unreadable, repeated and contradictory anchors are rejected", regen: false,
    edits: [CLOSING, above("customer", "@element user"), above("accounting", "@element: shop.api", "@element: shop.reports"), above("closing", "@element: shop.api", "@environment")],
    outputIncludes: [
      "participant_customer cannot read '@element user'",
      "participant_accounting states 2 anchors (@element: shop.api; @element: shop.reports)",
      "participant_closing states 2 anchors (@element: shop.api; @environment)",
    ],
    outputExcludes: ["hint.participant-anchor"],
  },
  {
    id: "anchor-misplaced", expect: "behavior.anchor", description: "an anchor away from a participant declaration is rejected instead of ignored", regen: false,
    edits: [
      { file: FLOW, find: "  val safety =", replace: "  // @element: shop.api\n  val safety =" },
      { file: FLOW, find: `Set("doPlace")`, replace: `Set("doPlace") // @element: user` },
      { file: FLOW, find: "  // 账务\n", replace: "  // @environment\n\n  // 账务\n" },
    ],
    outputIncludes: ["'@element: shop.api' is not in the comment directly above", "'@element: user' is not in the comment directly above", "'@environment' is not in the comment directly above"],
  },
  {
    id: "anchor-unrelated", expect: "hint.participant-anchor", description: "a call that C4 draws no relation for is a hint", regen: false, expectPass: true,
    edits: [above("customer", "@element: user"), above("accounting", "@element: shop.reports")],
    outputIncludes: ["participant_accounting is anchored to 'shop.reports' and uses contract 'shop.ledger', but C4 draws no relation", "do not switch to '// @environment' to silence this"],
    outputExcludes: ["no C4 element stated", "participant_customer is anchored"],
  },
  {
    id: "anchor-unrelated-read", expect: "hint.participant-anchor", description: "reading a contract state that C4 draws no relation for is a hint too", regen: false, expectPass: true,
    edits: [
      { file: FLOW, find: "    not(o.in(placed)),\n", replace: "    not(o.in(placed)),\n    not(o.in(ledger.closed)),\n" },
      above("customer", "@element: user"), above("accounting", "@element: shop.api"),
    ],
    outputIncludes: ["participant_customer is anchored to 'user' and uses contract 'shop.ledger', but C4 draws no relation"],
    outputExcludes: ["participant_accounting is anchored"],
  },
  {
    id: "anchor-related-below", expect: "hint.struct-unread", description: "a relation drawn from a part of the anchored element counts", regen: true, expectPass: true,
    edits: [...reportsJob("reports.job -> ledger"), above("customer", "@element: user"), above("accounting", "@element: shop.reports")],
    outputExcludes: [UNRELATED, "behavior.anchor"],
  },
  {
    id: "anchor-related-above", expect: "hint.struct-unread", description: "a relation drawn from an ancestor of the anchored element counts", regen: true, expectPass: true,
    edits: [...reportsJob("reports -> ledger"), above("customer", "@element: user"), above("accounting", "@element: shop.reports.job")],
    outputExcludes: [UNRELATED, "behavior.anchor"],
  },
];
