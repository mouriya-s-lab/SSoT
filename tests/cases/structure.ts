import assert from "node:assert/strict";
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { type C4DeploymentPlacement, type C4Element, type C4View, type Structure, c4Files, compileLikeC4 } from "../../cli/src/compile/likec4";
import { readC4 } from "../../cli/src/native";
import { classifyIcon } from "../../cli/src/render/icon";
import { renderOrder } from "../../cli/src/site";
import { structureRules } from "../../cli/src/rules/structure";
import { runSsot, startSsotServe } from "../cli-exec";
import { fixtureGitNow, scratchDir } from "../git-scratch";
import type { Edit, Mutation } from "../mutations";
import { type Verdict, guarded } from "../verdict";

const C4 = "structure/model.c4";
const API = "contract/shop.api.vdmsl";
const LEDGER = "contract/shop.ledger.vdmsl";
const top = "  user = actor 'User'";
const view = "  view shopLayer of shop {";
const deployed = "  deployment view deployed {\n    include coreNet.**";
const WAIVER = ".view-size-waiver";
const layer = "  view shopLayer of shop {\n    include *\n  }";
const lines = (count: number, line: (n: number) => string): string => Array.from({ length: count }, (_, n) => line(n + 1)).join("\n");

const fanOut = (count: number): readonly Edit[] => [
  { file: C4, find: "    api -> ledger '记下订单金额'", replace: `    api -> ledger '记下订单金额'\n${lines(count, (n) => `    n${n} = container 'N${n}'\n    reports -> n${n} '汇总'`)}` },
];
const manyActors = (count: number): readonly Edit[] => [
  { file: C4, find: top, replace: `${top}\n${lines(count, (n) => `  a${n} = actor 'A${n}'`)}` },
  { file: C4, find: "  user -> shop.api '下单'", replace: `  user -> shop.api '下单'\n${lines(count, (n) => `  a${n} -> shop '下单'`)}` },
];
const manyHosts = (count: number): readonly Edit[] => [
  { file: C4, find: "deployment {", replace: `deployment {\n${lines(count, (n) => `  host h${n} {\n    instanceOf shop.api\n    instanceOf shop.ledger\n  }`)}` },
  { file: C4, find: deployed, replace: `${deployed}\n${lines(count, (n) => `    include h${n}.**`)}` },
];

const waive = (views: string): Edit => ({ file: WAIVER, find: null, replace: views });

const twoLayers = (orders: string, reports: string): Edit => ({
  file: C4, find: layer, replace: `  view shopAudit of shop {\n    ${reports}\n  }\n  view shopOrders of shop {\n    ${orders}\n  }`,
});
const ORDERS = "include *\n    exclude shop.reports";
const REPORTS = "include *\n    exclude shop.api, shop.ledger";
export const splitShop: Edit = twoLayers(ORDERS, REPORTS);
export const repeatedChild: Edit = twoLayers(ORDERS, "include *\n    exclude shop.api -> shop.ledger");
const mailed: Edit = { file: C4, find: "  user -> shop.api '下单'", replace: "  mail = system 'Mail' { #external }\n  user -> shop.api '下单'\n  shop.reports -> mail '寄出报表'" };

const PLUGIN = "contract/tern.plugin.vdmsl";
const hosted = (plugin: string, main = "", relations = "  shop.reports -> tern.plugin '送出报表'\n  tern.main -> tern.plugin '载入'"): Edit => ({
  file: C4, find: "  user -> shop.api '下单'",
  replace: `  tern = system 'Tern' {\n    #external\n    main = container 'Main' {\n      ${main}\n    }\n    plugin = container 'Plugin' {\n      ${plugin}\n    }\n  }\n  user -> shop.api '下单'\n${relations}`,
});
const ownedTag: Edit = { file: C4, find: "  tag external\n", replace: "  tag external\n  tag owned\n" };
const hostView: Edit = { file: C4, find: "  deployment view deployed {", replace: "  view ternLayer of tern {\n    include *, shop.reports\n  }\n  deployment view deployed {" };
const hostedViews = (shop: string): readonly Edit[] => [{ file: C4, find: layer, replace: `  view shopLayer of shop {\n    ${shop}\n  }` }, hostView];
const hostedSplit = (orders: string): readonly Edit[] => [
  ownedTag, hosted("#owned"), hostView,
  { file: C4, find: "    api -> ledger '记下订单金额'", replace: "    api -> ledger '记下订单金额'\n    api -> reports '通知汇总'" },
  twoLayers(orders, "include *, tern.plugin\n    exclude shop.api, shop.ledger"),
];
const pluginModule: Edit = { file: PLUGIN, find: null, replace: "-- 插件。\nmodule tern_plugin\nexports\n  types struct Mark\ndefinitions\ntypes\n  Mark = <Done>;\nend tern_plugin\n" };


export const mutations: readonly Mutation[] = [
  {
    id: "struct-nesting-valid", expect: "struct.nesting", description: "top-level actor/system with strict system->container->component nesting passes", regen: true, expectPass: true,
    edits: [
      { file: C4, find: top, replace: `${top}\n  other = system 'Other' {\n    process = container 'Process' {\n      worker = component 'Worker'\n    }\n  }` },
      { file: C4, find: view, replace: "  view otherLayer of other { include * }\n  view processLayer of other.process { include * }\n" + view },
    ], outputExcludes: ["/struct.nesting]"],
  },
  ...([
    ["system-nested", "system"], ["actor-nested", "actor"], ["component-under-system", "component"],
  ] as const).map(([id, kind]): Mutation => ({
    id: `struct-nesting-${id}`, expect: "struct.nesting", description: `${kind} cannot be nested directly under system`, regen: true,
    edits: [{ file: C4, find: "    description '下单与记账'", replace: `    description '下单与记账'\n    wrong = ${kind} 'Wrong'` }],
  })),
  ...(["container", "store", "component"] as const).map((kind): Mutation => ({
    id: `struct-nesting-top-${kind}`, expect: "struct.nesting", description: `${kind} cannot appear at top level`, regen: true,
    edits: [{ file: C4, find: top, replace: `${top}\n  wrong = ${kind} 'Wrong'` }],
  })),
  {
    id: "struct-nesting-component-component", expect: "struct.nesting", description: "component cannot nest another component", regen: true,
    edits: [{ file: C4, find: top, replace: `${top}\n  other = system 'Other' { process = container 'Process' { worker = component 'Worker' { detail = component 'Detail' } } }` }],
  },
  {
    id: "struct-nesting-store-valid", expect: "struct.nesting", description: "leaf store directly under system passes", regen: true, expectPass: true,
    edits: [{ file: C4, find: "    description '下单与记账'", replace: "    description '下单与记账'\n    archive = store 'Archive'" }], outputExcludes: ["/struct.nesting]"],
  },
  {
    id: "struct-nesting-store-under-container", expect: "struct.nesting", description: "store cannot be nested inside container", regen: true,
    edits: [{ file: C4, find: "        group 'Applications'\n      }\n    }\n    reports = container", replace: "        group 'Applications'\n      }\n      cache = store 'Cache'\n    }\n    reports = container" }, { file: C4, find: view, replace: "  view apiLayer of shop.api { include * }\n" + view }],
    outputIncludes: ["store", "system"],
  },
  {
    id: "struct-nesting-store-children", expect: "struct.nesting", description: "store cannot expand into components", regen: true,
    edits: [
      { file: C4, find: "    description '下单与记账'", replace: "    description '下单与记账'\n    archive = store 'Archive' { table = component 'Table' }" },
      { file: C4, find: view, replace: "  view archiveLayer of shop.archive { include * }\n" + view },
    ],
    outputIncludes: ["store", "leaf", "component", "container"],
  },
  {
    id: "struct-external-leaf-system", expect: "struct.external", description: "#external on leaf top-level system passes", regen: true, expectPass: true,
    edits: [{ file: C4, find: top, replace: `${top}\n  gateway = system 'Gateway' { #external }` }], outputExcludes: ["/struct.external]"],
  },
  ...([
    ["unsupported", "md:home", "      technology 'Job process'", "      technology 'Job process'\n      style { icon md:home }", "shop.reports"],
    ["missing", "tech:no-such-icon", "      technology 'Job process'", "      technology 'Job process'\n      style { icon tech:no-such-icon }", "no-such-icon"],
    ["deployment-node-unsupported", "md:home", "    description '运行 API 与账本数据库的核心内网'", "    description '运行 API 与账本数据库的核心内网'\n    style { icon md:home }", "coreNet"],
  ] as const).map(([id, icon, find, replace, text]): Mutation => ({
    id: `struct-icon-${id}`, expect: "compile.c4", description: `undrawable icon ${icon} reports compile.c4 during check before render`, regen: true,
    edits: [{ file: C4, find, replace }], outputIncludes: [icon, text],
  })),
  {
    id: "struct-icon-supported", expect: "compile.c4", description: "built-in <set>:<name> icon and http(s) image URL both pass", regen: true, expectPass: true,
    edits: [
      { file: C4, find: "      technology 'Job process'", replace: "      technology 'Job process'\n      style { icon tech:go }" },
      { file: C4, find: "    description '运行 API 与账本数据库的核心内网'", replace: "    description '运行 API 与账本数据库的核心内网'\n    style { icon https://example.com/core.png }" },
    ], outputExcludes: ["/compile.c4]"],
  },
  {
    id: "struct-external-container", expect: "struct.external", description: "#external cannot be placed on a container", regen: true,
    edits: [{ file: C4, find: "      #business #contract", replace: "      #business #contract #external" }],
    outputIncludes: ["#external", "system"],
  },
  {
    id: "struct-external-expanded", expect: "struct.external", description: "external system cannot be expanded", regen: true,
    edits: [
      { file: C4, find: top, replace: `${top}\n  gateway = system 'Gateway' {\n    #external\n    charge = container 'Charge'\n  }` },
      { file: C4, find: view, replace: "  view gatewayLayer of gateway { include * }\n" + view },
    ],
    outputIncludes: ["gateway", "children"],
  },
  {
    id: "struct-external-expanded-service-call", expect: "struct.external", description: "external system still cannot be expanded when only called at top level", regen: true,
    edits: [
      { file: C4, find: top, replace: `${top}\n  gateway = system 'Gateway' {\n    #external\n    charge = container 'Charge'\n  }` },
      { file: C4, find: "  user -> shop.api '下单'", replace: "  user -> shop.api '下单'\n  user -> gateway.charge '付款'\n  shop -> gateway '请求扣款'\n  gateway -> shop.api '回告扣款结果'" },
      { file: C4, find: view, replace: "  view gatewayLayer of gateway { include * }\n" + view },
    ],
    outputIncludes: ["gateway", "children"],
  },
  {
    id: "struct-nesting-actor-children", expect: "struct.nesting", description: "actor cannot have children", regen: true,
    edits: [{ file: C4, find: top, replace: "  user = actor 'User' { nested = system 'Nested' }" }], outputIncludes: ["actor", "leaf"],
  },
  {
    id: "struct-group-valid", expect: "struct.group", description: "siblings sharing one group name under the same parent pass", edits: [], regen: false, expectPass: true,
    outputExcludes: ["/struct.group]"],
  },
  {
    id: "struct-group-cross-parent", expect: "struct.group", description: "same-named group members must share the same parent", regen: true,
    edits: [
      { file: C4, find: "        group 'Applications'\n      }\n    }\n    ledger = container", replace: "        group 'Applications'\n      }\n      writer = component 'Writer' {\n        metadata {\n          group 'Applications'\n        }\n      }\n    }\n    ledger = container" },
      { file: C4, find: view, replace: "  view reportsLayer of reports { include * }\n" + view },
    ],
    outputIncludes: ["Applications", "siblings"],
  },
  {
    id: "struct-views-autolayout", expect: "struct.views", description: "element view must not specify autoLayout", regen: true,
    edits: [{ file: C4, find: "  view index {\n    include *", replace: "  view index {\n    autoLayout TopBottom\n    include *" }],
    outputIncludes: ["autoLayout"],
  },
  {
    id: "struct-views-group", expect: "struct.views", description: "element view must not specify group (grouping is model metadata)", regen: true,
    edits: [{ file: C4, find: "  view shopLayer of shop {\n    include *", replace: "  view shopLayer of shop {\n    include *\n    group 'Back office' {\n      include reports\n    }" }],
    outputIncludes: ["group"],
  },
  {
    id: "struct-views-rank", expect: "struct.views", description: "element view must not specify rank", regen: true,
    edits: [{ file: C4, find: "  view shopLayer of shop {\n    include *", replace: "  view shopLayer of shop {\n    include *\n    rank same { api, reports }" }],
    outputIncludes: ["rank"],
  },
  {
    id: "struct-views-style", expect: "struct.views", description: "element view must not specify style", regen: true,
    edits: [{ file: C4, find: "  view index {\n    include *", replace: "  view index {\n    include *\n    style shop { color red }" }],
    outputIncludes: ["style"],
  },
  {
    id: "struct-views-global-style", expect: "struct.views", description: "global style is forbidden in logical views", regen: true,
    edits: [
      { file: C4, find: "views {\n", replace: "global {\n  styleGroup theme {\n    style * { color primary }\n  }\n}\n\nviews {\n" },
      { file: C4, find: "  view index {\n    include *", replace: "  view index {\n    global style theme\n    include *" },
    ],
    outputIncludes: ["global style"],
  },
  {
    id: "struct-views-block-style", expect: "struct.views", description: "views block must not contain style rules", regen: true,
    edits: [{ file: C4, find: "views {\n", replace: "views {\n  style * { color red }\n" }],
    outputIncludes: ["views", "style"],
  },
  {
    id: "struct-views-deployment-style", expect: "struct.views", description: "deployment view must not specify style", regen: true,
    edits: [{ file: C4, find: deployed, replace: `${deployed}\n    style coreNet.api { color red }` }],
    outputIncludes: ["deployment", "style"],
  },
  {
    id: "struct-views-deployment-autolayout", expect: "struct.views", description: "deployment view must not specify autoLayout", regen: true,
    edits: [{ file: C4, find: deployed, replace: `${deployed}\n    autoLayout TopBottom` }],
    outputIncludes: ["deployment", "autoLayout"],
  },
  {
    id: "contract-module-nonleaf", expect: "contract.module", description: "non-leaf system must not carry #contract", regen: true,
    edits: [{ file: C4, find: "    description '下单与记账'", replace: "    #contract\n    description '下单与记账'" }], outputIncludes: ["#contract", "leaf"],
  },
  { id: "contract-module-leaves", expect: "contract.module", description: "only leaf elements carrying #contract passes", edits: [], regen: false, expectPass: true, outputExcludes: ["/contract.module]"] },
  {
    id: "struct-kinds-spec-relation", expect: "struct.kinds", description: "unused relationship kind declaration is rejected", regen: true,
    edits: [{ file: C4, find: "  tag contract", replace: "  relationship invokes\n  tag contract" }], outputIncludes: ["invokes"],
  },
  { id: "struct-kinds-untyped", expect: "struct.kinds", description: "no relationship kinds declared and untyped arrows pass", edits: [], regen: false, expectPass: true, outputExcludes: ["/struct.kinds]"] },
  {
    id: "struct-views-index-missing", expect: "struct.views", description: "missing explicit index view is rejected even if LikeC4 synthesizes one", regen: true,
    edits: [{ file: C4, find: "  view index {\n    include *\n  }", replace: "" }], outputIncludes: ["index"],
  },
  {
    id: "struct-views-index-missing-element", expect: "struct.views", description: "index view must not omit top-level elements", regen: true,
    edits: [{ file: C4, find: "  view index {\n    include *", replace: "  view index {\n    include user" }],
    outputIncludes: ["error [likec4/struct.views] view index", "shop"],
  },
  {
    id: "struct-views-index-duplicate", expect: "compile.c4", description: "duplicate index view is rejected by LikeC4 compiler instead of silently merging", regen: false,
    edits: [{ file: C4, find: "  view index {", replace: "  view index { include * }\n  view index {" }],
  },
  { id: "struct-views-index-unique", expect: "struct.views", description: "unique index view passes", edits: [], regen: false, expectPass: true, outputExcludes: ["/struct.views]"] },
  {
    id: "struct-layering-repeated-tag", expect: "struct.layering", description: "#business tag cannot be repeated on descendants", regen: true,
    edits: [{ file: C4, find: "    description '下单与记账'", replace: "    #business\n    description '下单与记账'" }], outputIncludes: ["#business", "redundant"],
  },
  {
    id: "struct-layering-runtime-call", expect: "struct.layering", description: "architecture may call business at runtime; arrows do not constrain vocabulary imports", regen: true, expectPass: true,
    edits: [{ file: C4, find: "    api -> ledger '记下订单金额'", replace: "    api -> ledger '记下订单金额'\n    ledger -> api '通知入账'" }], outputExcludes: ["/struct.layering]", "/contract.layering]"],
  },
  {
    id: "contract-import-cycle", expect: "vdm.import-cycle", description: "mutual VDM import accepted by VDMJ is rejected before Quint generation", regen: false,
    edits: [{ file: LEDGER, find: "exports\n", replace: "imports\n  from shop_api types Reply\nexports\n" }],
    outputIncludes: ["error [vdm/vdm.import-cycle] element shop.api", "error [vdm/vdm.import-cycle] element shop.ledger", "contract.qnt"],
  },
  { id: "contract-import-dag", expect: "vdm.import-cycle", description: "acyclic VDM imports pass without requiring C4 relation authorization", edits: [{ file: C4, find: "    api -> ledger '记下订单金额'", replace: "" }], regen: true, expectPass: true, outputExcludes: ["/vdm.import-cycle]"] },
  {
    id: "contract-layering-architecture-business", expect: "contract.layering", description: "architecture contract must not import business contract", regen: true,
    edits: [{ file: C4, find: "#business #contract", replace: "#contract" }, { file: C4, find: "    ledger = container 'Ledger' {\n      #contract", replace: "    ledger = container 'Ledger' {\n      #business #contract" }],
    outputIncludes: ["error [vdm/contract.layering] element shop.api"],
  },
  {
    id: "contract-layering-inherited-business", expect: "contract.layering", description: "inherited #business tag constrains external architecture importer", regen: true,
    edits: [
      { file: C4, find: "#business #contract", replace: "#contract" },
      { file: C4, find: "    description '下单与记账'", replace: "    #business\n    description '下单与记账'" },
      { file: C4, find: top, replace: `${top}\n  audit = system 'Audit' { #contract }` },
      { file: "contract/audit.vdmsl", find: null, replace: "module audit\nimports from shop_api types Reply\nexports all\ndefinitions\ntypes\n  Event = token;\nend audit\n" },
    ], outputIncludes: ["error [vdm/contract.layering] element audit"],
  },
  ...([
    ["business-architecture", []],
    ["architecture-architecture", [{ file: C4, find: "#business #contract", replace: "#contract" }]],
    ["business-business", [{ file: C4, find: "    ledger = container 'Ledger' {\n      #contract", replace: "    ledger = container 'Ledger' {\n      #business #contract" }]],
    ["actor-business", [
      { file: C4, find: top, replace: "  user = actor 'User' { #contract }" },
      { file: "contract/user.vdmsl", find: null, replace: "module user\nimports from shop_api types Reply\nexports all\ndefinitions\ntypes\n  Identity = token;\nend user\n" },
    ]],
  ] as const).map(([id, edits]): Mutation => ({ id: `contract-layering-${id}`, expect: "contract.layering", description: `${id} imports are valid`, edits, regen: true, expectPass: true, outputExcludes: ["/contract.layering]"] })),
  ...([
    ["element", fanOut(28), fanOut(29), ["view shopLayer", "draws 31 relations", "limit of 30", "2 groups", "{shop.api, shop.ledger}", "{shop.reports, shop.n1,"]],
    ["index", manyActors(29), manyActors(30), ["view index", "draws 31 relations", "top-level parts"]],
    ["deployment", manyHosts(29), manyHosts(30), ["view deployed", "draws 31 relations", "several deployment views"]],
  ] as const).flatMap(([id, within, beyond, texts]): Mutation[] => [
    { id: `struct-view-size-${id}-30`, expect: "struct.view-size", description: `${id} view with exactly 30 relations passes`, regen: true, edits: within, expectPass: true, outputExcludes: ["/struct.view-size]"] },
    { id: `struct-view-size-${id}-31`, expect: "struct.view-size", description: `${id} view with 31 relations fails`, regen: true, edits: beyond, outputIncludes: texts },
  ]),
  {
    id: "struct-view-size-excluded", expect: "struct.view-size", description: "excluded relations are not drawn and do not count toward limit", regen: true, expectPass: true,
    edits: [...fanOut(29), { file: C4, find: layer, replace: "  view shopLayer of shop {\n    include *\n    exclude shop.reports -> shop.n1\n  }" }],
    outputExcludes: ["/struct.view-size]"],
  },
  {
    id: "struct-view-size-waived", expect: "struct.view-size", description: "element and deployment views listed in .view-size-waiver may exceed the limit", regen: true, expectPass: true,
    edits: [...fanOut(29), ...manyHosts(30), waive("\n  shopLayer  \r\n\ndeployed\n")], outputExcludes: ["/struct.view-size]"],
  },
  {
    id: "struct-view-size-waiver-unlisted", expect: "struct.view-size", description: "the waiver exempts only the views it lists", regen: true,
    edits: [...fanOut(29), ...manyHosts(30), waive("shopLayer\n")], outputIncludes: ["view 'deployed' draws 31 relations"], outputExcludes: ["view 'shopLayer'"],
  },
  {
    id: "struct-views-several", expect: "struct.views", description: "splitting one element across two views that jointly cover all direct children and relations passes", regen: true, expectPass: true,
    edits: [splitShop, mailed], outputExcludes: ["/struct.views]"],
  },
  {
    id: "struct-views-several-missing-child", expect: "struct.views", description: "multiple views jointly missing a direct child fail", regen: true,
    edits: [twoLayers(ORDERS, ORDERS)], outputIncludes: ["error [likec4/struct.views] element shop", "together miss direct child shop.reports"], outputExcludes: ["missing direct child"],
  },
  {
    id: "struct-views-several-missing-sibling-relation", expect: "struct.views", description: "neither split view draws sibling relation", regen: true,
    edits: [splitShop, { file: C4, find: "    api -> ledger '记下订单金额'", replace: "    api -> ledger '记下订单金额'\n    api -> reports '通知汇总'" }],
    outputIncludes: ["together do not draw relation shop.api -> shop.reports"], outputExcludes: ["relation shop.api -> shop.ledger", "relation user -> shop.api"],
  },
  {
    id: "struct-views-several-missing-outside-relation", expect: "struct.views", description: "neither split view draws child-to-external relation", regen: true,
    edits: [twoLayers(`${ORDERS}, user`, REPORTS)], outputIncludes: ["together do not draw relation user -> shop.api"],
  },
  {
    id: "struct-views-several-unrelated", expect: "struct.views", description: "external element only relates to children hidden in this view", regen: true,
    edits: [twoLayers(ORDERS.replace("include *", "include *, mail"), REPORTS), mailed], outputIncludes: ["view shopOrders", "unrelated external element mail"],
  },
  {
    id: "struct-views-several-host-part", expect: "struct.views", description: "child shared across two views shows host part only in the view drawing that relation", regen: true, expectPass: true,
    edits: hostedSplit("include *\n    exclude shop.reports -> tern.plugin"), outputExcludes: ["/struct."],
  },
  {
    id: "struct-views-several-collapsed", expect: "struct.views", description: "when both views draw relation to host part, the view omitting the part reports collapse", regen: true,
    edits: hostedSplit("include *"), outputIncludes: ["view shopOrders", "collapses tern.plugin"], outputExcludes: ["view 'shopAudit' collapses"],
  },
  {
    id: "struct-views-own-box-relation", expect: "struct.views", description: "scoped view must not draw relation to its own enclosing element box", regen: true,
    edits: [
      { file: C4, find: "  user -> shop.api '下单'", replace: "  mail = system 'Mail' { #external }\n  user -> shop.api '下单'\n  mail -> shop '寄达'" },
      { file: C4, find: layer, replace: "  view shopLayer of shop {\n    include *, mail\n  }" },
    ],
    outputIncludes: ["view shopLayer", "draws relations with no end in a child of shop: mail -> shop;", "unrelated external element mail"],
  },
  {
    id: "struct-views-outside-relation", expect: "struct.views", description: "scoped view must not draw relation between two external elements", regen: true,
    edits: [mailed, { file: C4, find: "  shop.reports -> mail '寄出报表'", replace: "  shop.reports -> mail '寄出报表'\n  mail -> user '送达'" }, { file: C4, find: layer, replace: "  view shopLayer of shop {\n    include *, user, mail\n  }" }],
    outputIncludes: ["view shopLayer", "draws relations with no end in a child of shop: mail -> user;"],
  },
  {
    id: "struct-views-outside-relation-excluded", expect: "struct.views", description: "excluding external-to-external relations passes", regen: true, expectPass: true,
    edits: [mailed, { file: C4, find: "  shop.reports -> mail '寄出报表'", replace: "  shop.reports -> mail '寄出报表'\n  mail -> user '送达'" }, { file: C4, find: layer, replace: "  view shopLayer of shop {\n    include *, user, mail\n    exclude * -> *\n    include -> shop.* ->\n  }" }],
    outputExcludes: ["/struct.views]"],
  },
  {
    id: "struct-owned-contract", expect: "struct.external", description: "#owned part inside external system may carry #contract and relate directly to own elements", regen: true, expectPass: true,
    edits: [ownedTag, hosted("#owned #contract"), ...hostedViews("include *, tern.plugin"), pluginModule], outputExcludes: ["/struct."],
  },
  {
    id: "struct-owned-deployed", expect: "struct.external", description: "#owned part may be placed in deployment view with instanceOf", regen: true, expectPass: true,
    edits: [ownedTag, hosted("#owned"), ...hostedViews("include *, tern.plugin"), { file: C4, find: "    instanceOf shop.ledger\n", replace: "    instanceOf shop.ledger\n    instanceOf tern.plugin\n" }],
    outputExcludes: ["/struct."],
  },
  {
    id: "struct-owned-collapsed", expect: "struct.views", description: "cross-system relation targeting #owned part must not collapse to external top-level box", regen: true,
    edits: [ownedTag, hosted("#owned"), ...hostedViews("include *")], outputIncludes: ["view shopLayer", "collapses tern.plugin"],
  },
  {
    id: "struct-owned-unmarked-contract", expect: "struct.external", description: "unmarked sibling part inside external system still cannot carry #contract", regen: true,
    edits: [ownedTag, hosted("#owned", "#contract"), ...hostedViews("include *, tern.plugin")], outputIncludes: ["element tern.main", "must not carry #contract"],
  },
  {
    id: "struct-owned-unrelated-part", expect: "struct.external", description: "unowned sibling part unrelated to this design must not be declared", regen: true,
    edits: [ownedTag, hosted("#owned", "", "  shop.reports -> tern.plugin '送出报表'"), ...hostedViews("include *, tern.plugin")], outputIncludes: ["element tern ", "must not have children that this design does not own"],
  },
  {
    id: "struct-owned-own-system", expect: "struct.external", description: "elements inside own system must not carry #owned", regen: true,
    edits: [ownedTag, { file: C4, find: "    reports = container 'Reports' {", replace: "    reports = container 'Reports' {\n      #owned" }], outputIncludes: ["element shop.reports", "#owned is only allowed on"],
  },
  {
    id: "struct-owned-repeated", expect: "struct.external", description: "#owned is inherited by descendants and must not be repeated", regen: true,
    edits: [ownedTag, hosted("#owned\n      part = component 'Part' { #owned }"), ...hostedViews("include *, tern.plugin"), { file: C4, find: view, replace: `  view pluginLayer of tern.plugin { include * }\n${view}` }],
    outputIncludes: ["element tern.plugin.part", "redundant #owned"],
  },
];

export function verifyStructureProjections(): number {
  const index: C4View = { id: "index", type: "element", viewOf: null, title: null, description: "", nodes: [], edges: [], deployment: null, writtenRules: [], declared: true, at: null };
  const structure: Structure = { elements: new Map(), deployments: new Map(), relations: [], views: [index, index], viewBlockRules: [], codeRefEntries: [], spec: { elementKinds: [], relationKinds: [], tags: [] } };
  const viewDiagnostics = (s: Structure): number => structureRules(s, new Set()).filter((d) => d.rule === "struct.views").length;
  assert.equal(viewDiagnostics(structure), 1, "duplicate projected index");
  assert.equal(structureRules({ ...structure, views: [index] }, new Set()).length, 0, "unique projected index");
  assert.equal(viewDiagnostics({ ...structure, views: [{ ...index, writtenRules: [{ kind: "autoLayout", at: null }] }] }), 1, "written layout rule");
  assert.equal(viewDiagnostics({ ...structure, views: [index], viewBlockRules: [{ kind: "globalStyle", at: null }] }), 1, "block style rule");
  const scoped = (id: string, viewOf: string): C4View => ({ ...index, id, viewOf });
  const deployment: C4View = { ...index, id: "deploy", type: "deployment", deployment: { placements: [], edges: [] } };
  assert.deepEqual(renderOrder([deployment, scoped("z", "b"), scoped("deep", "a.b"), scoped("a", "a"), index]).map((v) => v.id), ["index", "a", "z", "deep", "deploy"]);
  const gadget: C4Element = { fqn: "gadget", title: "gadget", description: "", kind: "system", technology: null, icon: null, parent: null, children: [], tags: [], metadata: {}, at: null };
  const host = (icon: string | null): C4DeploymentPlacement => ({ kind: "node", id: "host", title: "host", nodeKind: "host", icon, parent: null, tags: [], description: "", technology: null });
  const iconMessages = (icon: string | null): string[] =>
    structureRules({ ...structure, views: [index], elements: new Map([[gadget.fqn, { ...gadget, icon }]]), deployments: new Map([[host(icon).id, host(icon)]]) }, new Set())
      .filter((d) => d.rule === "compile.c4" && d.severity === "error").map((d) => d.message);
  assert.deepEqual(["tech:go", "aws:lambda", "none", null, "https://example.com/go.png"].flatMap(iconMessages), [], "drawable icons");
  const unsupported = iconMessages("md:home");
  assert.ok(unsupported.length === 2 && unsupported.every((m) => m.includes("md:home")), `unsupported set: ${unsupported.join(" | ")}`);
  const missing = iconMessages("tech:no-such-icon");
  assert.ok(missing.length === 2 && missing.every((m) => m.includes("tech:no-such-icon") && m.includes("no-such-icon")), `missing name: ${missing.join(" | ")}`);
  assert.deepEqual(["tech:go", "md:home", "tech:no-such-icon", "https://example.com/go.png"].map((text) => classifyIcon(text).kind), ["icon", "unsupported", "missing", "icon"]);
  return 9;
}

async function until(ready: () => boolean, what: () => string): Promise<void> {
  const end = Date.now() + 120_000;
  while (Date.now() < end) {
    if (ready()) return;
    await sleep(20);
  }
  assert.fail(`timed out waiting for ${what()}`);
}

export function verifyViewSizeWaiverServe(): Promise<Verdict> {
  return guarded(async (ok) => {
    const project = scratchDir("ssot-view-size-serve-"), design = join(project, "design");
    fixtureGitNow(project, ["init", "-q"]);
    cpSync(join(import.meta.dirname, "..", "base"), design, { recursive: true });
    const model = join(design, C4), waiver = join(design, WAIVER);
    writeFileSync(model, fanOut(29).reduce((text, e) => text.replace(e.find!, () => e.replace), readFileSync(model, "utf8")));
    const server = startSsotServe([design, "--lang", "en"]);
    const rebuilt = async (marker: "redrawn:" | "build failed;", times: number, after: string): Promise<void> => {
      await until(() => server.exitCode() !== null || server.output().split(marker).length > times, () => `${marker} after ${after}:\n${server.output()}`);
      ok(server.exitCode() === null, `ssot serve exited after ${after}:\n${server.output()}`);
    };
    try {
      await rebuilt("build failed;", 1, "start without a waiver");
      writeFileSync(waiver, "shopLayer\n");
      await rebuilt("redrawn:", 1, "adding the waiver");
      writeFileSync(waiver, "index\n");
      await rebuilt("build failed;", 2, "editing the waiver");
      writeFileSync(waiver, "shopLayer\n");
      await rebuilt("redrawn:", 2, "restoring the waiver");
      rmSync(waiver);
      await rebuilt("build failed;", 3, "removing the waiver");
    } finally {
      await server.stop();
      rmSync(project, { recursive: true, force: true });
    }
  });
}

export function verifyStructureExport(): Promise<Verdict> {
  return guarded(async (ok) => {
    const root = scratchDir("ssot-structure-export-");
    const design = (name: string, edits: readonly Edit[]): string => {
      const dir = join(root, name);
      cpSync(join(import.meta.dirname, "..", "base"), dir, { recursive: true });
      const model = join(dir, C4);
      writeFileSync(model, edits.filter((e) => e.file === C4).reduce((text, e) => {
        assert.ok(e.find !== null && text.includes(e.find), `fixture missing ${e.find}`);
        return text.replace(e.find, () => e.replace);
      }, readFileSync(model, "utf8")));
      return dir;
    };
    try {
      for (const [name, count, waiver, code] of [["size-30", 28, null, 0], ["size-31", 29, null, 1], ["size-31-waived", 29, "shopLayer\n", 0], ["size-31-other-waived", 29, "index\n", 1]] as const) {
        const out = join(root, `png-${name}`);
        const dir = design(name, fanOut(count));
        if (waiver !== null) writeFileSync(join(dir, WAIVER), waiver);
        const r = await runSsot(["render", dir, "--out", out]);
        const pictures = existsSync(out) ? readdirSync(out).filter((f) => f.endsWith(".png")) : [];
        ok(r.code === code && r.out.includes("struct.view-size") === (code === 1), `render ${name} should exit ${code}:\n${r.out}`);
        ok(code === 0 ? pictures.length === 3 : pictures.length === 0, `render ${name} exported: ${pictures.join(", ") || "none"}`);
      }
      const dir = join(design("owned", [ownedTag, hosted("#owned"), ...hostedViews("include *, tern.plugin")]), "structure");
      const [compiled, reading] = [await compileLikeC4(dir), await readC4(c4Files(dir))];
      const tags = (s: Structure): string => JSON.stringify([...s.elements.values()].map((e) => [e.fqn, e.tags]).sort());
      ok(compiled.kind === "ok" && reading.kind === "read" && tags(compiled.structure) === tags(reading.structure) && tags(reading.structure).includes("owned"), "compileLikeC4 and native readC4 must agree on #owned");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
