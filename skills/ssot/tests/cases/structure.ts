import assert from "node:assert/strict";
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type C4DeploymentPlacement, type C4Element, type C4View, type Structure, c4Files, compileLikeC4 } from "../../scripts/src/compile/likec4";
import { readC4 } from "../../scripts/src/native";
import { classifyIcon } from "../../scripts/src/render/icon";
import { renderOrder } from "../../scripts/src/site";
import { structureRules } from "../../scripts/src/rules/structure";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";
import type { Edit, Mutation } from "../mutations";
import { type Verdict, guarded } from "../verdict";

const C4 = "structure/model.c4";
const API = "contract/shop.api.vdmsl";
const LEDGER = "contract/shop.ledger.vdmsl";
const top = "  user = actor 'User'";
const view = "  view shopLayer of shop {";
const deployed = "  deployment view deployed {\n    include coreNet.**";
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
    id: "struct-nesting-valid", expect: "struct.nesting", description: "actor/system 顶层，system→container→component 严格嵌套通过", regen: true, expectPass: true,
    edits: [
      { file: C4, find: top, replace: `${top}\n  other = system 'Other' {\n    process = container 'Process' {\n      worker = component 'Worker'\n    }\n  }` },
      { file: C4, find: view, replace: "  view otherLayer of other { include * }\n  view processLayer of other.process { include * }\n" + view },
    ], outputExcludes: ["/struct.nesting]"],
  },
  ...([
    ["system-nested", "system"], ["actor-nested", "actor"], ["component-under-system", "component"],
  ] as const).map(([id, kind]): Mutation => ({
    id: `struct-nesting-${id}`, expect: "struct.nesting", description: `${kind} 不能直接嵌套在 system 内`, regen: true,
    edits: [{ file: C4, find: "    description '下单与记账'", replace: `    description '下单与记账'\n    wrong = ${kind} 'Wrong'` }],
  })),
  ...(["container", "store", "component"] as const).map((kind): Mutation => ({
    id: `struct-nesting-top-${kind}`, expect: "struct.nesting", description: `${kind} 不能在顶层`, regen: true,
    edits: [{ file: C4, find: top, replace: `${top}\n  wrong = ${kind} 'Wrong'` }],
  })),
  {
    id: "struct-nesting-component-component", expect: "struct.nesting", description: "component 不能继续嵌套 component", regen: true,
    edits: [{ file: C4, find: top, replace: `${top}\n  other = system 'Other' { process = container 'Process' { worker = component 'Worker' { detail = component 'Detail' } } }` }],
  },
  {
    id: "struct-nesting-store-valid", expect: "struct.nesting", description: "没有子元素的 store 直接在 system 下通过", regen: true, expectPass: true,
    edits: [{ file: C4, find: "    description '下单与记账'", replace: "    description '下单与记账'\n    archive = store 'Archive'" }], outputExcludes: ["/struct.nesting]"],
  },
  {
    id: "struct-nesting-store-under-container", expect: "struct.nesting", description: "store 不能嵌在 container 里", regen: true,
    edits: [{ file: C4, find: "        group 'Applications'\n      }\n    }\n    reports = container", replace: "        group 'Applications'\n      }\n      cache = store 'Cache'\n    }\n    reports = container" }, { file: C4, find: view, replace: "  view apiLayer of shop.api { include * }\n" + view }],
    outputIncludes: ["store", "system"],
  },
  {
    id: "struct-nesting-store-children", expect: "struct.nesting", description: "store 不能展开出组件", regen: true,
    edits: [
      { file: C4, find: "    description '下单与记账'", replace: "    description '下单与记账'\n    archive = store 'Archive' { table = component 'Table' }" },
      { file: C4, find: view, replace: "  view archiveLayer of shop.archive { include * }\n" + view },
    ],
    outputIncludes: ["store", "leaf", "component", "container"],
  },
  {
    id: "struct-external-leaf-system", expect: "struct.external", description: "#external 标在没有子元素的顶层 system 上通过", regen: true, expectPass: true,
    edits: [{ file: C4, find: top, replace: `${top}\n  gateway = system 'Gateway' { #external }` }], outputExcludes: ["/struct.external]"],
  },
  ...([
    ["unsupported", "md:home", "      technology 'Job process'", "      technology 'Job process'\n      style { icon md:home }", "shop.reports"],
    ["missing", "tech:no-such-icon", "      technology 'Job process'", "      technology 'Job process'\n      style { icon tech:no-such-icon }", "no-such-icon"],
    ["deployment-node-unsupported", "md:home", "    description '运行 API 与账本数据库的核心内网'", "    description '运行 API 与账本数据库的核心内网'\n    style { icon md:home }", "coreNet"],
  ] as const).map(([id, icon, find, replace, text]): Mutation => ({
    id: `struct-icon-${id}`, expect: "compile.c4", description: `icon ${icon} 画不出来：check 在渲染之前报 compile.c4`, regen: true,
    edits: [{ file: C4, find, replace }], outputIncludes: [icon, text],
  })),
  {
    id: "struct-icon-supported", expect: "compile.c4", description: "图标库里存在的 <集>:<名> 与 http(s) 图片地址都通过", regen: true, expectPass: true,
    edits: [
      { file: C4, find: "      technology 'Job process'", replace: "      technology 'Job process'\n      style { icon tech:go }" },
      { file: C4, find: "    description '运行 API 与账本数据库的核心内网'", replace: "    description '运行 API 与账本数据库的核心内网'\n    style { icon https://example.com/core.png }" },
    ], outputExcludes: ["/compile.c4]"],
  },
  {
    id: "struct-external-container", expect: "struct.external", description: "#external 不能标在 container 上：本系统的托管存储不是外部系统", regen: true,
    edits: [{ file: C4, find: "      #business #contract", replace: "      #business #contract #external" }],
    outputIncludes: ["#external", "system"],
  },
  {
    id: "struct-external-expanded", expect: "struct.external", description: "外部系统不能展开", regen: true,
    edits: [
      { file: C4, find: top, replace: `${top}\n  gateway = system 'Gateway' {\n    #external\n    charge = container 'Charge'\n  }` },
      { file: C4, find: view, replace: "  view gatewayLayer of gateway { include * }\n" + view },
    ],
    outputIncludes: ["gateway", "children"],
  },
  {
    id: "struct-external-expanded-service-call", expect: "struct.external", description: "本设计只调用外部系统顶层框时，外部系统仍不能展开", regen: true,
    edits: [
      { file: C4, find: top, replace: `${top}\n  gateway = system 'Gateway' {\n    #external\n    charge = container 'Charge'\n  }` },
      { file: C4, find: "  user -> shop.api '下单'", replace: "  user -> shop.api '下单'\n  user -> gateway.charge '付款'\n  shop -> gateway '请求扣款'\n  gateway -> shop.api '回告扣款结果'" },
      { file: C4, find: view, replace: "  view gatewayLayer of gateway { include * }\n" + view },
    ],
    outputIncludes: ["gateway", "children"],
  },
  {
    id: "struct-nesting-actor-children", expect: "struct.nesting", description: "actor 不能有子元素", regen: true,
    edits: [{ file: C4, find: top, replace: "  user = actor 'User' { nested = system 'Nested' }" }], outputIncludes: ["actor", "leaf"],
  },
  {
    id: "struct-group-valid", expect: "struct.group", description: "同一父元素下的兄弟共用一个组名通过", edits: [], regen: false, expectPass: true,
    outputExcludes: ["/struct.group]"],
  },
  {
    id: "struct-group-cross-parent", expect: "struct.group", description: "同名分组的成员必须同父，不能跨层", regen: true,
    edits: [
      { file: C4, find: "        group 'Applications'\n      }\n    }\n    ledger = container", replace: "        group 'Applications'\n      }\n      writer = component 'Writer' {\n        metadata {\n          group 'Applications'\n        }\n      }\n    }\n    ledger = container" },
      { file: C4, find: view, replace: "  view reportsLayer of reports { include * }\n" + view },
    ],
    outputIncludes: ["Applications", "siblings"],
  },
  {
    id: "struct-views-autolayout", expect: "struct.views", description: "元素视图不写 autoLayout", regen: true,
    edits: [{ file: C4, find: "  view index {\n    include *", replace: "  view index {\n    autoLayout TopBottom\n    include *" }],
    outputIncludes: ["autoLayout"],
  },
  {
    id: "struct-views-group", expect: "struct.views", description: "元素视图不写 group：分组是模型事实", regen: true,
    edits: [{ file: C4, find: "  view shopLayer of shop {\n    include *", replace: "  view shopLayer of shop {\n    include *\n    group 'Back office' {\n      include reports\n    }" }],
    outputIncludes: ["group"],
  },
  {
    id: "struct-views-rank", expect: "struct.views", description: "元素视图不写 rank", regen: true,
    edits: [{ file: C4, find: "  view shopLayer of shop {\n    include *", replace: "  view shopLayer of shop {\n    include *\n    rank same { api, reports }" }],
    outputIncludes: ["rank"],
  },
  {
    id: "struct-views-style", expect: "struct.views", description: "元素视图的形状与颜色由 ssot render 绘制", regen: true,
    edits: [{ file: C4, find: "  view index {\n    include *", replace: "  view index {\n    include *\n    style shop { color red }" }],
    outputIncludes: ["style"],
  },
  {
    id: "struct-views-global-style", expect: "struct.views", description: "global style 不再用于逻辑视图", regen: true,
    edits: [
      { file: C4, find: "views {\n", replace: "global {\n  styleGroup theme {\n    style * { color primary }\n  }\n}\n\nviews {\n" },
      { file: C4, find: "  view index {\n    include *", replace: "  view index {\n    global style theme\n    include *" },
    ],
    outputIncludes: ["global style"],
  },
  {
    id: "struct-views-block-style", expect: "struct.views", description: "views 块里不写样式规则", regen: true,
    edits: [{ file: C4, find: "views {\n", replace: "views {\n  style * { color red }\n" }],
    outputIncludes: ["views", "style"],
  },
  {
    id: "struct-views-deployment-style", expect: "struct.views", description: "部署视图的样式由 ssot render 从模型绘制", regen: true,
    edits: [{ file: C4, find: deployed, replace: `${deployed}\n    style coreNet.api { color red }` }],
    outputIncludes: ["deployment", "style"],
  },
  {
    id: "struct-views-deployment-autolayout", expect: "struct.views", description: "部署视图不写 autoLayout", regen: true,
    edits: [{ file: C4, find: deployed, replace: `${deployed}\n    autoLayout TopBottom` }],
    outputIncludes: ["deployment", "autoLayout"],
  },
  {
    id: "contract-module-nonleaf", expect: "contract.module", description: "非叶 system 不得标记 #contract", regen: true,
    edits: [{ file: C4, find: "    description '下单与记账'", replace: "    #contract\n    description '下单与记账'" }], outputIncludes: ["#contract", "leaf"],
  },
  { id: "contract-module-leaves", expect: "contract.module", description: "只有叶子承载契约通过", edits: [], regen: false, expectPass: true, outputExcludes: ["/contract.module]"] },
  {
    id: "struct-kinds-spec-relation", expect: "struct.kinds", description: "未使用的关系种类声明也被拒绝", regen: true,
    edits: [{ file: C4, find: "  tag contract", replace: "  relationship invokes\n  tag contract" }], outputIncludes: ["invokes"],
  },
  { id: "struct-kinds-untyped", expect: "struct.kinds", description: "不声明关系种类、无种类箭头通过", edits: [], regen: false, expectPass: true, outputExcludes: ["/struct.kinds]"] },
  {
    id: "struct-views-index-missing", expect: "struct.views", description: "明确缺少 index，即使 LikeC4 自动创建视图也不算", regen: true,
    edits: [{ file: C4, find: "  view index {\n    include *\n  }", replace: "" }], outputIncludes: ["index"],
  },
  {
    id: "struct-views-index-missing-element", expect: "struct.views", description: "index 不得遗漏顶层元素", regen: true,
    edits: [{ file: C4, find: "  view index {\n    include *", replace: "  view index {\n    include user" }],
    outputIncludes: ["error [likec4/struct.views] view index", "shop"],
  },
  {
    id: "struct-views-index-duplicate", expect: "compile.c4", description: "重复 index 由 LikeC4 编译器拒绝，不能被模型 Map 合并后隐藏", regen: false,
    edits: [{ file: C4, find: "  view index {", replace: "  view index { include * }\n  view index {" }],
  },
  { id: "struct-views-index-unique", expect: "struct.views", description: "唯一 index 通过", edits: [], regen: false, expectPass: true, outputExcludes: ["/struct.views]"] },
  {
    id: "struct-layering-repeated-tag", expect: "struct.layering", description: "业务标签不能重复标在后代", regen: true,
    edits: [{ file: C4, find: "    description '下单与记账'", replace: "    #business\n    description '下单与记账'" }], outputIncludes: ["#business", "redundant"],
  },
  {
    id: "struct-layering-runtime-call", expect: "struct.layering", description: "架构可以发起对业务的运行期调用，箭头不再约束词汇引用", regen: true, expectPass: true,
    edits: [{ file: C4, find: "    api -> ledger '记下订单金额'", replace: "    api -> ledger '记下订单金额'\n    ledger -> api '通知入账'" }], outputExcludes: ["/struct.layering]", "/contract.layering]"],
  },
  {
    id: "contract-import-cycle", expect: "vdm.import-cycle", description: "VDMJ 接受的双向 import 在生成 Quint 前由 VDM 规则拒绝", regen: false,
    edits: [{ file: LEDGER, find: "exports\n", replace: "imports\n  from shop_api types Reply\nexports\n" }],
    outputIncludes: ["error [vdm/vdm.import-cycle] element shop.api", "error [vdm/vdm.import-cycle] element shop.ledger", "contract.qnt"],
  },
  { id: "contract-import-dag", expect: "vdm.import-cycle", description: "无环 VDM imports 通过，不要求 C4 关系授权", edits: [{ file: C4, find: "    api -> ledger '记下订单金额'", replace: "" }], regen: true, expectPass: true, outputExcludes: ["/vdm.import-cycle]"] },
  {
    id: "contract-layering-architecture-business", expect: "contract.layering", description: "架构契约不得 import 业务契约", regen: true,
    edits: [{ file: C4, find: "#business #contract", replace: "#contract" }, { file: C4, find: "    ledger = container 'Ledger' {\n      #contract", replace: "    ledger = container 'Ledger' {\n      #business #contract" }],
    outputIncludes: ["error [vdm/contract.layering] element shop.api"],
  },
  {
    id: "contract-layering-inherited-business", expect: "contract.layering", description: "祖先业务标签同样约束外部架构 importer", regen: true,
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
  ] as const).map(([id, edits]): Mutation => ({ id: `contract-layering-${id}`, expect: "contract.layering", description: `${id} imports 合法`, edits, regen: true, expectPass: true, outputExcludes: ["/contract.layering]"] })),
  ...([
    ["element", fanOut(28), fanOut(29), ["view shopLayer", "draws 31 relations", "limit of 30", "2 groups", "{shop.api, shop.ledger}", "{shop.reports, shop.n1,"]],
    ["index", manyActors(29), manyActors(30), ["view index", "draws 31 relations", "top-level parts"]],
    ["deployment", manyHosts(29), manyHosts(30), ["view deployed", "draws 31 relations", "several deployment views"]],
  ] as const).flatMap(([id, within, beyond, texts]): Mutation[] => [
    { id: `struct-view-size-${id}-30`, expect: "struct.view-size", description: `${id} 视图恰好画 30 条连线通过`, regen: true, edits: within, expectPass: true, outputExcludes: ["/struct.view-size]"] },
    { id: `struct-view-size-${id}-31`, expect: "struct.view-size", description: `${id} 视图画 31 条连线报错`, regen: true, edits: beyond, outputIncludes: texts },
  ]),
  {
    id: "struct-view-size-excluded", expect: "struct.view-size", description: "被 exclude 去掉的连线没有画出来，不计入上限", regen: true, expectPass: true,
    edits: [...fanOut(29), { file: C4, find: layer, replace: "  view shopLayer of shop {\n    include *\n    exclude shop.reports -> shop.n1\n  }" }],
    outputExcludes: ["/struct.view-size]"],
  },
  {
    id: "struct-views-several", expect: "struct.views", description: "同一元素画成两张视图，合起来画出全部直接子元素与关系时通过", regen: true, expectPass: true,
    edits: [splitShop, mailed], outputExcludes: ["/struct.views]"],
  },
  {
    id: "struct-views-several-missing-child", expect: "struct.views", description: "几张视图合起来仍漏掉直接子元素", regen: true,
    edits: [twoLayers(ORDERS, ORDERS)], outputIncludes: ["error [likec4/struct.views] element shop", "together miss direct child shop.reports"], outputExcludes: ["missing direct child"],
  },
  {
    id: "struct-views-several-missing-sibling-relation", expect: "struct.views", description: "两张视图都没有画出兄弟之间的关系", regen: true,
    edits: [splitShop, { file: C4, find: "    api -> ledger '记下订单金额'", replace: "    api -> ledger '记下订单金额'\n    api -> reports '通知汇总'" }],
    outputIncludes: ["together do not draw relation shop.api -> shop.reports"], outputExcludes: ["relation shop.api -> shop.ledger", "relation user -> shop.api"],
  },
  {
    id: "struct-views-several-missing-outside-relation", expect: "struct.views", description: "两张视图都没有画出子元素与外部元素的关系", regen: true,
    edits: [twoLayers(`${ORDERS}, user`, REPORTS)], outputIncludes: ["together do not draw relation user -> shop.api"],
  },
  {
    id: "struct-views-several-unrelated", expect: "struct.views", description: "外部元素只与这张视图没有显示的子元素有关系", regen: true,
    edits: [twoLayers(ORDERS.replace("include *", "include *, mail"), REPORTS), mailed], outputIncludes: ["view shopOrders", "unrelated external element mail"],
  },
  {
    id: "struct-views-several-host-part", expect: "struct.views", description: "同一子元素画在两张视图里，宿主部件只在画出那条关系的一张里显示", regen: true, expectPass: true,
    edits: hostedSplit("include *\n    exclude shop.reports -> tern.plugin"), outputExcludes: ["/struct."],
  },
  {
    id: "struct-views-several-collapsed", expect: "struct.views", description: "两张视图都画出连到宿主部件的关系时，没有列出部件的一张仍报上提", regen: true,
    edits: hostedSplit("include *"), outputIncludes: ["view shopOrders", "collapses tern.plugin"], outputExcludes: ["view 'shopAudit' collapses"],
  },
  {
    id: "struct-views-own-box-relation", expect: "struct.views", description: "范围视图不画连到所展开元素自身方框的关系", regen: true,
    edits: [
      { file: C4, find: "  user -> shop.api '下单'", replace: "  mail = system 'Mail' { #external }\n  user -> shop.api '下单'\n  mail -> shop '寄达'" },
      { file: C4, find: layer, replace: "  view shopLayer of shop {\n    include *, mail\n  }" },
    ],
    outputIncludes: ["view shopLayer", "draws relations with no end in a child of shop: mail -> shop;", "unrelated external element mail"],
  },
  {
    id: "struct-views-outside-relation", expect: "struct.views", description: "范围视图不画两个外部元素之间的关系", regen: true,
    edits: [mailed, { file: C4, find: "  shop.reports -> mail '寄出报表'", replace: "  shop.reports -> mail '寄出报表'\n  mail -> user '送达'" }, { file: C4, find: layer, replace: "  view shopLayer of shop {\n    include *, user, mail\n  }" }],
    outputIncludes: ["view shopLayer", "draws relations with no end in a child of shop: mail -> user;"],
  },
  {
    id: "struct-views-outside-relation-excluded", expect: "struct.views", description: "只保留子元素关系的写法去掉外部元素之间的关系后通过", regen: true, expectPass: true,
    edits: [mailed, { file: C4, find: "  shop.reports -> mail '寄出报表'", replace: "  shop.reports -> mail '寄出报表'\n  mail -> user '送达'" }, { file: C4, find: layer, replace: "  view shopLayer of shop {\n    include *, user, mail\n    exclude * -> *\n    include -> shop.* ->\n  }" }],
    outputExcludes: ["/struct.views]"],
  },
  {
    id: "struct-owned-contract", expect: "struct.external", description: "外部系统里由本设计拥有的部件可带 #contract，本系统元素可直接与它有关系", regen: true, expectPass: true,
    edits: [ownedTag, hosted("#owned #contract"), ...hostedViews("include *, tern.plugin"), pluginModule], outputExcludes: ["/struct."],
  },
  {
    id: "struct-owned-deployed", expect: "struct.external", description: "#owned 部件可用 instanceOf 放进部署视图", regen: true, expectPass: true,
    edits: [ownedTag, hosted("#owned"), ...hostedViews("include *, tern.plugin"), { file: C4, find: "    instanceOf shop.ledger\n", replace: "    instanceOf shop.ledger\n    instanceOf tern.plugin\n" }],
    outputExcludes: ["/struct."],
  },
  {
    id: "struct-owned-collapsed", expect: "struct.views", description: "跨系统关系落在 #owned 部件时，不得上提成外部系统的顶层框", regen: true,
    edits: [ownedTag, hosted("#owned"), ...hostedViews("include *")], outputIncludes: ["view shopLayer", "collapses tern.plugin"],
  },
  {
    id: "struct-owned-unmarked-contract", expect: "struct.external", description: "同一外部系统里没有标 #owned 的部件仍不能带 #contract", regen: true,
    edits: [ownedTag, hosted("#owned", "#contract"), ...hostedViews("include *, tern.plugin")], outputIncludes: ["element tern.main", "must not carry #contract"],
  },
  {
    id: "struct-owned-unrelated-part", expect: "struct.external", description: "#owned 旁边与本设计元素没有关系的部件不得画出", regen: true,
    edits: [ownedTag, hosted("#owned", "", "  shop.reports -> tern.plugin '送出报表'"), ...hostedViews("include *, tern.plugin")], outputIncludes: ["element tern ", "must not have children that this design does not own"],
  },
  {
    id: "struct-owned-own-system", expect: "struct.external", description: "本系统内的元素不标 #owned", regen: true,
    edits: [ownedTag, { file: C4, find: "    reports = container 'Reports' {", replace: "    reports = container 'Reports' {\n      #owned" }], outputIncludes: ["element shop.reports", "#owned is only allowed on"],
  },
  {
    id: "struct-owned-repeated", expect: "struct.external", description: "#owned 由后代继承，不重复标", regen: true,
    edits: [ownedTag, hosted("#owned\n      part = component 'Part' { #owned }"), ...hostedViews("include *, tern.plugin"), { file: C4, find: view, replace: `  view pluginLayer of tern.plugin { include * }\n${view}` }],
    outputIncludes: ["element tern.plugin.part", "redundant #owned"],
  },
];

export function verifyStructureProjections(): number {
  const index: C4View = { id: "index", type: "element", viewOf: null, title: null, description: "", nodes: [], edges: [], deployment: null, writtenRules: [], declared: true, at: null };
  const structure: Structure = { elements: new Map(), deployments: new Map(), relations: [], views: [index, index], viewBlockRules: [], codeRefEntries: [], spec: { elementKinds: [], relationKinds: [], tags: [] } };
  const viewDiagnostics = (s: Structure): number => structureRules(s).filter((d) => d.rule === "struct.views").length;
  assert.equal(viewDiagnostics(structure), 1, "duplicate projected index");
  assert.equal(structureRules({ ...structure, views: [index] }).length, 0, "unique projected index");
  assert.equal(viewDiagnostics({ ...structure, views: [{ ...index, writtenRules: [{ kind: "autoLayout", at: null }] }] }), 1, "written layout rule");
  assert.equal(viewDiagnostics({ ...structure, views: [index], viewBlockRules: [{ kind: "globalStyle", at: null }] }), 1, "block style rule");
  const scoped = (id: string, viewOf: string): C4View => ({ ...index, id, viewOf });
  const deployment: C4View = { ...index, id: "deploy", type: "deployment", deployment: { placements: [], edges: [] } };
  assert.deepEqual(renderOrder([deployment, scoped("z", "b"), scoped("deep", "a.b"), scoped("a", "a"), index]).map((v) => v.id), ["index", "a", "z", "deep", "deploy"]);
  const gadget: C4Element = { fqn: "gadget", title: "gadget", description: "", kind: "system", technology: null, icon: null, parent: null, children: [], tags: [], metadata: {}, at: null };
  const host = (icon: string | null): C4DeploymentPlacement => ({ kind: "node", id: "host", title: "host", nodeKind: "host", icon, parent: null, tags: [], description: "", technology: null });
  const iconMessages = (icon: string | null): string[] =>
    structureRules({ ...structure, views: [index], elements: new Map([[gadget.fqn, { ...gadget, icon }]]), deployments: new Map([[host(icon).id, host(icon)]]) })
      .filter((d) => d.rule === "compile.c4" && d.severity === "error").map((d) => d.message);
  assert.deepEqual(["tech:go", "aws:lambda", "none", null, "https://example.com/go.png"].flatMap(iconMessages), [], "drawable icons");
  const unsupported = iconMessages("md:home");
  assert.ok(unsupported.length === 2 && unsupported.every((m) => m.includes("md:home")), `unsupported set: ${unsupported.join(" | ")}`);
  const missing = iconMessages("tech:no-such-icon");
  assert.ok(missing.length === 2 && missing.every((m) => m.includes("tech:no-such-icon") && m.includes("no-such-icon")), `missing name: ${missing.join(" | ")}`);
  assert.deepEqual(["tech:go", "md:home", "tech:no-such-icon", "https://example.com/go.png"].map((text) => classifyIcon(text).kind), ["icon", "unsupported", "missing", "icon"]);
  return 9;
}

export function verifyStructureExport(): Promise<Verdict> {
  return guarded(async (ok) => {
    const root = scratchDir("ssot-structure-export-");
    const design = (name: string, edits: readonly Edit[]): string => {
      const dir = join(root, name);
      cpSync(join(import.meta.dirname, "..", "base"), dir, { recursive: true });
      const model = join(dir, C4);
      writeFileSync(model, edits.filter((e) => e.file === C4).reduce((text, e) => {
        assert.ok(e.find !== null && text.includes(e.find), `夹具里找不到 ${e.find}`);
        return text.replace(e.find, () => e.replace);
      }, readFileSync(model, "utf8")));
      return dir;
    };
    try {
      for (const [count, code] of [[28, 0], [29, 1]] as const) {
        const out = join(root, `png-${count}`);
        const r = await runSsot(["render", design(`size-${count}`, fanOut(count)), "--out", out]);
        const pictures = existsSync(out) ? readdirSync(out).filter((f) => f.endsWith(".png")) : [];
        ok(r.code === code && r.out.includes("struct.view-size") === (code === 1), `画 ${count + 2} 条连线时 render 应以 ${code} 退出：\n${r.out}`);
        ok(code === 0 ? pictures.length === 3 : pictures.length === 0, `画 ${count + 2} 条连线时导出 ${pictures.join(", ") || "无"}`);
      }
      const dir = join(design("owned", [ownedTag, hosted("#owned"), ...hostedViews("include *, tern.plugin")]), "structure");
      const [compiled, reading] = [await compileLikeC4(dir), await readC4(c4Files(dir))];
      const tags = (s: Structure): string => JSON.stringify([...s.elements.values()].map((e) => [e.fqn, e.tags]).sort());
      ok(compiled.kind === "ok" && reading.kind === "read" && tags(compiled.structure) === tags(reading.structure) && tags(reading.structure).includes("owned"), "两种读法读出的 #owned 应一致");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
