// 回放（frame、behavior.call、结局计数）的 check 级突变，形状同 tests/mutations.ts。
// replay.initial 与 behavior.init 互为冗余：初态不等于 initial 的 Quint 写法必然先被 behavior.init 拦下，而回放只在没有 error 时运行，
// 所以 replay.initial 没有 check 级突变；它由直接回放夹具（手写轨迹调用 replay()）覆盖。
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { format } from "../../scripts/src/diag";
import { type SiteDiagram, buildSite } from "../../scripts/src/site";
import type { Edit, Mutation } from "../mutations";
import { type Verdict, guarded } from "../verdict";

const LEDGER = "contract/shop.ledger.vdmsl";
const API = "contract/shop.api.vdmsl";
const FLOW = "behavior/flow.qnt";

const counterLedger: Edit = {
  file: LEDGER, find: null,
  replace: `module shop_ledger
exports
  types struct OrderId
  operations
    inc : nat ==> ()
definitions
types
  OrderId = token;
state Ledger of
  count : nat
init s == s = mk_Ledger(0)
end
operations
  inc(delta : nat)
  ext wr count
  post count = count~ + delta;
end shop_ledger
`,
};

const counterFlow = (tick: string, properties: string): Edit => ({
  file: FLOW, find: null,
  replace: `module flow {
  import contract.* from "../.gen/contract"
  import shop_ledger as L from "../.gen/contract"
  var ledger: L::Ledger
  var depth: int
  var rare: int
  var lastCall: Call
  action init = all { ledger' = L::initial, depth' = 0, rare' = 0, lastCall' = NoCall }
${tick}
  action step = tick
  pure val participant_accounting = Set("tick")
${properties}
}
`,
});

const incCall = "ledger' = { count: ledger.count + 1 }, lastCall' = shop_ledger(L::inc({ delta: 1 }))";

const pastLimitDesign = (bound: number): readonly Edit[] => [
  counterLedger,
  counterFlow(
    `  action tick = all { depth' = depth + 1, rare' = rare, ${incCall} }`,
    `  val boundDepth = depth <= ${bound}\n  val safety = boundDepth\n  val witnessPastLimit = depth == 40\n  pure val maxSteps_witnessPastLimit = 45`,
  ),
];

const rareBranchDesign: readonly Edit[] = [
  counterLedger,
  counterFlow(
    `  action tick = {\n    nondet x = 0.to(19999).oneOf()\n    all { depth' = depth + 1, rare' = if (x == 0) rare + 1 else rare, ${incCall} }\n  }`,
    "  val noRare = rare == 0\n  val safety = noRare\n  val witnessRare = rare >= 1",
  ),
];

async function siteOf(stage: string, name: string, edits: readonly Edit[]) {
  const dir = join(stage, name);
  cpSync(join(import.meta.dir, "..", "base"), dir, { recursive: true });
  for (const e of edits) writeFileSync(join(dir, e.file), e.replace);
  return buildSite(join(dir, "structure"), "zh");
}

function htmlOf(diagrams: readonly SiteDiagram[], id: string): string {
  const content = diagrams.find((d) => d.id === id)?.content;
  return content?.kind === "html" ? content.html.html : "";
}

export const verifyCoverSafetyRender = (): Promise<Verdict> =>
  guarded(async (ok) => {
    const stage = mkdtempSync("/tmp/ssot-cover-safety-");
    try {
      const broken = await siteOf(stage, "violated", pastLimitDesign(35));
      ok(broken.kind === "ok", `定向模拟违反 safety 时站点照常构建：${broken.diagnostics.map(format).join("\n")}`);
      if (broken.kind !== "ok") return;
      const ids = broken.diagrams.map((d) => d.id);
      ok(ids.includes("trace:flow:violation"), `定向模拟的违例画成 trace:flow:violation：${ids.join(", ")}`);
      ok(!ids.includes("trace:flow:witnessPastLimit"), `违反 safety 的定向轨迹不算到达覆盖目标：${ids.join(", ")}`);
      ok(broken.diagnostics.some((d) => d.severity === "error" && d.rule === "behavior.run" && d.message.includes("witnessPastLimit")), `站点诊断含定向模拟的 behavior.run：\n${broken.diagnostics.map(format).join("\n")}`);
      const wiring = htmlOf(broken.diagrams, "wiring:flow");
      ok(wiring.includes("存在违例 · 查看故事板 →") && wiring.includes("发现违例 →") && !wiring.includes("全部通过模拟检查"), "接线页把被打破的 boundDepth 标为违例，不再显示全部通过模拟检查");
      ok(wiring.includes("boundDepth"), "接线页列出被打破的 safety 合取项 boundDepth");
      const overview = htmlOf(broken.diagrams, "wirings");
      ok(overview.includes("发现违例") && !overview.includes("底线全部通过"), "接线总览把 flow 标为发现违例");

      const safe = await siteOf(stage, "safe", pastLimitDesign(50));
      ok(safe.kind === "ok", `全程满足 safety 时站点照常构建：${safe.diagnostics.map(format).join("\n")}`);
      if (safe.kind !== "ok") return;
      const safeIds = safe.diagrams.map((d) => d.id);
      ok(safeIds.includes("trace:flow:witnessPastLimit") && !safeIds.includes("trace:flow:violation"), `全程满足 safety 的定向轨迹画成覆盖故事板：${safeIds.join(", ")}`);
      ok(htmlOf(safe.diagrams, "wiring:flow").includes("全部通过模拟检查"), "全程满足 safety 时接线页仍显示全部通过模拟检查");
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  });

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
  {
    id: "cover-safety-past-limit",
    expect: "behavior.run",
    description: "覆盖目标 depth == 40 需要 45 步，途中 depth 36 已违反 safety：定向模拟报 behavior.run，不算到达",
    edits: pastLimitDesign(35),
    regen: true,
    outputIncludes: ["flow 的 safety 在覆盖目标 witnessPastLimit 的定向模拟（45 步上限）中被违反，不算到达该目标", "trace:flow:violation"],
    outputExcludes: ["witnessPastLimit（定向模拟", "flow 的 safety 被违反；轨迹"],
  },
  {
    id: "cover-safety-rare-branch",
    expect: "behavior.run",
    description: "30 步内的低概率分支违反 safety：随机模拟没采到，定向模拟到达时报 behavior.run，不算到达",
    edits: rareBranchDesign,
    regen: true,
    outputIncludes: ["flow 的 safety 在覆盖目标 witnessRare 的定向模拟（30 步上限）中被违反，不算到达该目标"],
    outputExcludes: ["witnessRare（定向模拟", "flow 的 safety 被违反；轨迹"],
  },
  {
    id: "cover-safety-held",
    expect: "-",
    description: "同一 45 步覆盖目标在全程满足 safety 时照常到达并回放",
    edits: pastLimitDesign(50),
    regen: true,
    expectPass: true,
    outputIncludes: ["witnessPastLimit（定向模拟，41 个状态", "回放 shop_ledger`inc×"],
    outputExcludes: ["/behavior.run]"],
  },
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
