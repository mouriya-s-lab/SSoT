import type { Baseline, FixtureMutation } from "../run";

const index = { args: ["--scope", "index", "--base", "HEAD"], expect: "-", expectPass: true, regen: false };
const base: Baseline = { design: "base", committed: [], removed: [] };
const example: Baseline = { design: "example", committed: [], removed: [] };
const helper = { file: "behavior/extra.qnt", find: null, replace: 'module extra {\n  import shop_ledger as L from "../.gen/contract"\n  pure def amountOf(l: L::Ledger, o: str): int = l.entries.get(o)\n}\n' };
const extra: Baseline = { design: "base", committed: [helper], removed: ["behavior/extra.qnt"] };
const model = (find: string, replace: string) => ({ file: "structure/model.c4", find, replace });
const checkout = (find: string, replace: string) => ({ file: "structure/checkout.c4", find, replace });

export const mutations: readonly FixtureMutation[] = [
  {
    ...index, baseline: base, id: "base-element", description: "越界元素的技术与图标分别归属容器层",
    edits: [model("technology 'Database'", "technology 'Modified DB'"), model("technology 'Job process'", "technology 'Job process'\n      style { icon tech:postgresql }")],
    outputIncludes: ["元素 shop.ledger 改动 → 交给 ssot-write-level（scope shopLayer）", "元素 shop.reports 改动 → 交给 ssot-write-level（scope shopLayer）"],
    outputExcludes: ["部署实例"],
  },
  {
    ...index, baseline: example, id: "base-view", description: "逻辑视图标题和部署视图描述分别提示其归属",
    edits: [checkout("title 'checkout 容器图'", "title '运行单元'"), checkout("description 'checkout 的容器运行在哪些网络节点上，信任边界在哪里'", "description '网络节点与信任边界'")],
    outputIncludes: ["视图 checkoutView → 交给 ssot-write-level（scope checkoutView）", "视图 deployed → 交给 ssot-write-deploy（scope deployed）"],
  },
  {
    ...index, baseline: example, id: "base-deployment", description: "部署节点描述、标签删除与实例修改均归属部署视图",
    edits: [checkout("运行订单服务与账本数据库的核心内网", "核心网络"), checkout("    #untrusted\n", ""), checkout("instanceOf checkout.ledger", "instanceOf checkout.ledger { description '账本副本' }")],
    outputIncludes: ["部署节点 coreNet 改动 → 交给 ssot-write-deploy（scope deployed）", "部署节点 partnerNet 改动 → 交给 ssot-write-deploy（scope deployed）", "部署实例 coreNet.ledger 改动 → 交给 ssot-write-deploy（scope deployed）"],
  },
  {
    ...index, baseline: base, id: "base-deployment-move", description: "未显示的节点与实例用部署根路径兜底，删除的实例用旧视图定位",
    edits: [model("    instanceOf shop.ledger\n", ""), model("deployment {", "deployment {\n  host archive { instanceOf shop.ledger }")],
    outputIncludes: ["部署节点 archive 新增 → 交给 ssot-write-deploy（scope archive）", "部署实例 archive.ledger 新增 → 交给 ssot-write-deploy（scope archive）", "部署实例 coreNet.ledger 删除 → 交给 ssot-write-deploy（scope deployed）"],
  },
  {
    ...index, baseline: base, id: "base-deployment-owner", description: "未画出的子节点归属最近祖先；多个视图画出祖先时取源码中第一个",
    edits: [model("    instanceOf shop.api", "    host subnet\n    instanceOf shop.api"), model("  deployment view deployed {\n    include coreNet.**", "  deployment view zFirst { include coreNet }\n  deployment view deployed {\n    include coreNet")],
    outputIncludes: ["部署节点 coreNet.subnet 新增 → 交给 ssot-write-deploy（scope zFirst）"],
  },
  {
    ...index, baseline: example, id: "base-in-scope", description: "当前视图的标题、节点技术均不越界，不重复报告继承该技术的部署实例",
    edits: [checkout("    #external", "    #external\n    technology 'Payment service'"), checkout("title 'checkout 系统上下文'", "title '支付上下文'")],
    outputIncludes: ["base HEAD 之后没有落在作用域 index 之外的改动"],
  },
  {
    ...index, args: ["--scope", "shopLayer", "--base", "HEAD"], baseline: extra, id: "base-behavior-deleted-inside", description: "删除的行为文件按 <rev> 时引用的契约模块归属，属于当前切片时不越界",
    edits: [],
    outputIncludes: ["base HEAD 之后没有落在作用域 shopLayer 之外的改动"],
  },
  {
    ...index, args: ["--scope", "shopLayer", "--base", "HEAD"], baseline: base, id: "base-behavior-typed-inside", description: "新增的辅助行为文件只在类型标注里引用 shop_ledger，编译后按它归属，属于当前切片时不越界",
    edits: [helper],
    outputIncludes: ["base HEAD 之后没有落在作用域 shopLayer 之外的改动"],
  },
  {
    ...index, baseline: extra, id: "base-behavior-deleted-outside", description: "删除的行为文件引用的契约模块不在当前切片时仍列出",
    edits: [],
    outputIncludes: ["base 作用域 index 之外的改动：behavior/extra.qnt：行为模块 extra → 交给 ssot-write-behavior（scope extra）"],
  },
];
