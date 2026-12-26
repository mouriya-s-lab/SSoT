import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { format } from "../../cli/src/diag";
import { buildSite } from "../../cli/src/site";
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
  cpSync(join(import.meta.dirname, "..", "base"), dir, { recursive: true });
  for (const e of edits) writeFileSync(join(dir, e.file), e.replace);
  return buildSite(join(dir, "structure"), "zh");
}

export const verifyCoverSafetyRender = (): Promise<Verdict> =>
  guarded(async (ok) => {
    const stage = mkdtempSync("/tmp/ssot-cover-safety-");
    try {
      const broken = await siteOf(stage, "violated", pastLimitDesign(35));
      ok(broken.kind === "ok", `site still builds when targeted witness violates safety: ${broken.diagnostics.map(format).join("\n")}`);
      if (broken.kind !== "ok") return;
      const ids = broken.diagrams.map((d) => d.id);
      ok(ids.includes("trace:flow:violation"), `targeted safety violation renders as trace:flow:violation: ${ids.join(", ")}`);
      ok(!ids.includes("trace:flow:witnessPastLimit"), `unsafe targeted trace does not count as reaching witness: ${ids.join(", ")}`);
      ok(broken.diagnostics.some((d) => d.severity === "error" && d.rule === "behavior.run" && d.message.includes("witnessPastLimit")), `site diagnostics include targeted behavior.run:\n${broken.diagnostics.map(format).join("\n")}`);
      const wiring = broken.workbench.wirings["flow"];
      ok(wiring !== undefined && wiring.hasViolation === true && wiring.traces["violation"]?.diagramId === "trace:flow:violation", "wiring marks flow as violated and links violation trace");
      ok(wiring?.safety.some((s) => s.id === "boundDepth" && s.status === "failed" && s.violationDiagramId === "trace:flow:violation") === true, "wiring lists failed safety conjunct boundDepth");
      ok(ids.includes("wirings") && wiring?.simulated === true, "wirings overview includes simulated violated flow");

      const safe = await siteOf(stage, "safe", pastLimitDesign(50));
      ok(safe.kind === "ok", `site builds when safety holds throughout: ${safe.diagnostics.map(format).join("\n")}`);
      if (safe.kind !== "ok") return;
      const safeIds = safe.diagrams.map((d) => d.id);
      ok(safeIds.includes("trace:flow:witnessPastLimit") && !safeIds.includes("trace:flow:violation"), `safe targeted trace renders as witness replay: ${safeIds.join(", ")}`);
      const safeWiring = safe.workbench.wirings["flow"];
      ok(safeWiring !== undefined && safeWiring.hasViolation === false && safeWiring.safety.every((s) => s.status === "passed"), "wiring marks all safety rules passed when safety holds");
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  });

const initial: Edit = { file: FLOW, find: "ledger' = L::initial,", replace: "ledger' = L::initial," };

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
    description: "mkId has no executable body: record's ItemId lowers as nat and replays",
    regen: true,
    expectPass: true,
    args: ["--samples", "5", "--steps", "3"],
    outputIncludes: ["shop_ledger`record"],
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
    description: "witness depth == 40 needs 45 steps while safety breaks at depth 36: targeted simulation reports behavior.run instead of witness reached",
    edits: pastLimitDesign(35),
    regen: true,
    outputIncludes: ["witnessPastLimit", "safety violated", "trace:flow:violation"],
    outputExcludes: ["/behavior.witness]"],
  },
  {
    id: "cover-safety-rare-branch",
    expect: "behavior.run",
    description: "low-probability unsafe branch within 30 steps missed by random simulation is caught as behavior.run by targeted simulation",
    edits: rareBranchDesign,
    regen: true,
    outputIncludes: ["witnessRare", "safety violated", "trace:flow:violation"],
    outputExcludes: ["/behavior.witness]"],
  },
  {
    id: "cover-safety-held",
    expect: "-",
    description: "same 45-step witness reaches and replays when safety holds throughout",
    edits: pastLimitDesign(50),
    regen: true,
    expectPass: true,
    outputIncludes: ["witnessPastLimit", "shop_ledger`inc"],
    outputExcludes: ["/behavior.run]"],
  },
  opaqueItemId("replay-opaque-not-yet-specified", "nat -> ItemId", "mkId : nat -> ItemId\n  mkId(x) == is not yet specified"),
  opaqueItemId("replay-opaque-implicit", "nat +> ItemId", "mkId(x : nat) r : ItemId\n  post r = x"),
  {
    id: "replay-quote-tag-overlap",
    expect: "replay.pre",
    description: "Tag_B_A decodes to <B_A> and fails onlyA precondition",
    edits: tagCall("Tag = <A> | <B_A>;", "onlyA", "t = <A>", "A::Tag_B_A"),
    regen: true,
    args: ["--samples", "5", "--steps", "3"],
  },
  {
    id: "replay-ref-tag-overlap",
    expect: "replay.pre",
    description: "isomorphic records decode by member tag to Foo_Bar rather than Bar and fail onlyBar precondition",
    edits: tagCall("Bar :: n : nat;\n  Foo_Bar :: n : nat;\n  Tag = Bar | Foo_Bar;", "onlyBar", "is_Bar(t)", "A::Tag_Foo_Bar({ n: 1 })"),
    regen: true,
    args: ["--samples", "5", "--steps", "3"],
  },
  {
    id: "replay-frame-readonly",
    expect: "replay.frame",
    description: "read-only isRecorded (ext rd entries) mutates entries with valid postcondition: caught only by replay.frame",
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
    outputIncludes: ["shop_ledger`isRecorded", "frame condition violated", "entries"],
    outputExcludes: ["/replay.post]", "/replay.inv]"],
  },
  {
    id: "replay-frame-rd",
    expect: "replay.frame",
    description: "record mutates ext rd closed in Quint while inv and post still hold: caught by replay.frame",
    edits: [initial, { file: FLOW, find: "ledger' = { ...ledger, entries: ledger.entries.put(o, amt) },", replace: "ledger' = { entries: ledger.entries.put(o, amt), closed: ledger.closed.union(Set(o)) }," }],
    regen: true,
    outputIncludes: ["shop_ledger`record", "frame condition violated", "closed"],
    outputExcludes: ["/replay.post]", "/replay.inv]"],
  },
  {
    id: "replay-behavior-call",
    expect: "behavior.call",
    description: "custom action mutates ledger state with lastCall = NoCall: caught by behavior.call",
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
    outputIncludes: ["ledger", "lastCall", "NoCall", "shop_ledger"],
  },
  {
    id: "replay-alias-pass",
    expect: "-",
    description: "shop_api references shop_ledger struct, opaque token, and union via aliases: Call payload, pre, post, and outcomes replay",
    edits: aliasDesign,
    regen: true,
    expectPass: true,
    outputIncludes: ["shop_api`echo", "shop_api`touch", "Outcome_Ok"],
    outputExcludes: ["/compile.quint]", "/replay.eval]"],
  },
  {
    id: "replay-alias-post",
    expect: "replay.post",
    description: "echo returning union alias variant Outcome_Err violates post r = <Ok>",
    edits: [...aliasDesign, { file: FLOW, find: "result: L::Outcome_Ok", replace: "result: L::Outcome_Err" }],
    regen: true,
    outputIncludes: ["post_echo"],
    outputExcludes: ["/compile.quint]", "/replay.eval]", "/replay.pre]"],
  },
  {
    id: "replay-alias-pre",
    expect: "replay.pre",
    description: "echo called with token alias value \"bad\" violates pre t <> mk_token(\"bad\")",
    edits: [...aliasDesign, { file: FLOW, find: "A::echo({ t: t,", replace: "A::echo({ t: \"bad\"," }],
    regen: true,
    outputIncludes: ["pre_echo"],
    outputExcludes: ["/compile.quint]", "/replay.eval]"],
  },
  {
    id: "replay-alias-indirect-pre",
    expect: "replay.pre",
    description: "touch called with struct alias Indirect { a: 0 } violates pre i.a > 0",
    edits: [...aliasDesign, { file: FLOW, find: "i: { a: n }", replace: "i: { a: 0 }" }],
    regen: true,
    outputIncludes: ["pre_touch"],
    outputExcludes: ["/compile.quint]", "/replay.eval]"],
  },
  {
    id: "replay-outcome",
    expect: "-",
    description: "place union result Reply has two variants and behavior produces only Accepted: Rejected reported as uncovered info",
    edits: [initial],
    regen: true,
    expectPass: true,
    outputIncludes: ["info [quint/replay.outcome]", "shop_api`place", "Reply_Accepted", "uncovered: Reply_Rejected"],
  },
];
