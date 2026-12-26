import { cpSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { format } from "../../cli/src/diag";
import { buildSite } from "../../cli/src/site";
import { type Verdict, guarded } from "../verdict";
import { scratchDir } from "../git-scratch";

const LEDGER = `-- 账本
module shop_ledger
exports
  types struct OrderId; struct Status
  operations
    settle : OrderId * Status ==> ()
definitions
types
  OrderId = token;
  -- 账本结局：Accepted=账本已受理，Rejected=账本已拒绝
  Status = <Accepted> | <Rejected>;
state Ledger of
  outcomes : map OrderId to Status
init s == s = mk_Ledger({|->})
end
operations
  settle(o : OrderId, s : Status)
  ext wr outcomes
  pre o not in set dom outcomes
  post outcomes = outcomes~ munion {o |-> s};
end shop_ledger
`;

const BOOK = `-- 标记簿
module shop_api
exports
  types struct OrderId; struct Mark; struct Rule
  operations
    mark : OrderId * set of OrderId * Rule * Mark ==> ()
definitions
types
  OrderId = token;
  -- 标记结果：Accepted=标记已受理，Rejected=标记已驳回
  Mark = <Accepted> | <Rejected>;
  Rule :: n : nat
          k : nat;
state Book of
  marks : map OrderId to Mark
init s == s = mk_Book({|->})
end
operations
  mark(o : OrderId, tags : set of OrderId, rule : Rule, m : Mark)
  ext wr marks
  pre o not in set dom marks
  post marks = marks~ munion {o |-> m};
end shop_api
`;

const FLOW = `module flow {
  import contract.* from "../.gen/contract"
  import shop_ledger as L from "../.gen/contract"
  import shop_api as A from "../.gen/contract"

  var lastCall: Call
  var ledger: L::Ledger
  var book: A::Book
  var phase: int
  var noise: int
  var toHost: Set[str]
  var toHub: Set[str]
  var reports: str -> str
  var epoch: int

  action init = all {
    lastCall' = NoCall, ledger' = L::initial, book' = A::initial, phase' = 0, noise' = 0,
    toHost' = Set(), toHub' = Set(), reports' = Map(), epoch' = 0,
  }

  action tick = all {
    phase == 0, phase' = 1, noise' = noise + 1, lastCall' = NoCall,
    ledger' = ledger, book' = book, toHost' = toHost, toHub' = toHub, reports' = reports, epoch' = epoch,
  }

  action hubSend = all {
    phase == 1, phase' = 2, toHost' = toHost.union(Set("m1")), lastCall' = NoCall,
    ledger' = ledger, book' = book, noise' = noise, toHub' = toHub, reports' = reports, epoch' = epoch,
  }

  action hostConsume = all {
    phase == 2, "m1".in(toHost), phase' = 3, toHost' = toHost.exclude(Set("m1")), toHub' = toHub.union(Set("o1")), lastCall' = NoCall,
    ledger' = ledger, book' = book, noise' = noise, reports' = reports, epoch' = epoch,
  }

  action hubAccept = all {
    phase == 3, "o1".in(toHub), phase' = 4, toHub' = toHub.exclude(Set("o1")),
    book' = { ...book, marks: book.marks.put("o1", A::Mark_Rejected) },
    lastCall' = shop_api(A::mark({ o: "o1", tags: Set("t1", "t2"), rule: { n: 1, k: 2 }, m: A::Mark_Rejected })),
    ledger' = ledger, noise' = noise, toHost' = toHost, reports' = reports, epoch' = epoch,
  }

  action crash = all {
    phase == 4, epoch == 0, epoch' = epoch + 1, toHub' = Set(), lastCall' = NoCall,
    phase' = phase, ledger' = ledger, book' = book, noise' = noise, toHost' = toHost, reports' = reports,
  }

  action hostReport = all {
    phase == 4, epoch == 1, phase' = 5, reports' = reports.put("r1", "o1"), lastCall' = NoCall,
    ledger' = ledger, book' = book, noise' = noise, toHost' = toHost, toHub' = toHub, epoch' = epoch,
  }

  action hubReconcile = all {
    phase == 5, "r1".in(reports.keys()), phase' = 6,
    ledger' = { ...ledger, outcomes: ledger.outcomes.put(reports.get("r1"), L::Status_Rejected) },
    lastCall' = shop_ledger(L::settle({ o: reports.get("r1"), s: L::Status_Rejected })),
    book' = book, noise' = noise, toHost' = toHost, toHub' = toHub, reports' = reports, epoch' = epoch,
  }

  action idle = all {
    phase == 6, phase' = phase, lastCall' = NoCall,
    ledger' = ledger, book' = book, noise' = noise, toHost' = toHost, toHub' = toHub, reports' = reports, epoch' = epoch,
  }

  pure val participant_hub = Set("hubSend", "hubAccept", "hubReconcile")
  val epoch_hub = epoch
  pure val participant_host = Set("hostConsume", "hostReport")
  pure val participant_bg = Set("tick", "idle")
  pure val participant_env = Set("crash")

  action step = any { tick, hubSend, hostConsume, hubAccept, crash, hostReport, hubReconcile, idle }

  val safety = true
  val witnessSettled = "o1".in(ledger.outcomes.keys()) and "o1".in(book.marks.keys())
}
`;

export const verifyTraceStory = (): Promise<Verdict> =>
  guarded(async (ok) => {
    const stage = scratchDir("ssot-trace-story-");
    try {
      const dir = join(stage, "design");
      cpSync(join(import.meta.dirname, "..", "base"), dir, { recursive: true });
      writeFileSync(join(dir, "contract", "shop.ledger.vdmsl"), LEDGER);
      writeFileSync(join(dir, "contract", "shop.api.vdmsl"), BOOK);
      writeFileSync(join(dir, "behavior", "flow.qnt"), FLOW);
      const site = await buildSite(join(dir, "structure"), "zh");
      if (site.kind !== "ok") throw new Error(site.diagnostics.map(format).join("\n"));
      const errors = site.diagnostics.filter((d) => d.severity === "error");
      ok(errors.length === 0, `设计不应有 error：\n${errors.map(format).join("\n")}`);
      ok(site.diagrams.some((d) => d.id === "trace:flow:witnessSettled" && !("content" in d)), `缺少 trace:flow:witnessSettled 图：${site.diagrams.map((d) => d.id).join(", ")}`);

      const trace = site.workbench.wirings["flow"]?.traces["witnessSettled"];
      if (trace === undefined) throw new Error("workbench 缺少 flow 的 witnessSettled 轨迹");
      const steps = trace.rows.filter((r) => r.kind === "step");
      const byAction = (action: string) => steps.find((r) => r.actionId === action);
      ok(trace.rows.some((r) => r.kind === "folded" && r.foldedItems.map((x) => `${x.step}:${x.actionId}`).join() === "1:tick"), "与焦点、状态列和可见因果链都无关的 tick 折叠");
      ok(byAction("hubSend")?.sentMessages.some((m) => m.toLaneId === "host" && m.labelPlain === "toHost m1") === true, "可见步 hostConsume 消费的 toHost m1 的发送步 hubSend 不折叠");
      ok(byAction("hubSend") !== undefined && byAction("hostReport") !== undefined, `workbench 里 hubSend 与 hostReport 不折叠：${steps.map((r) => r.actionId).join(", ")}`);
      ok(byAction("hostConsume")?.recvMessages.some((m) => m.fromLaneId === "hub" && m.labelPlain === "toHost m1") === true, `workbench 里 hostConsume 收到 toHost m1：${JSON.stringify(byAction("hostConsume")?.recvMessages)}`);
      ok(byAction("hostReport")?.sentMessages.length === 0 && byAction("hubReconcile")?.recvMessages.length === 0, `workbench 里只读共享状态 reports 不算消息：${JSON.stringify([byAction("hostReport")?.sentMessages, byAction("hubReconcile")?.recvMessages])}`);
      ok(trace.inFlightAtEnd.length === 0, "只读共享状态不算在途消息");
      const crashRow = trace.rows.find((r) => r.kind === "restart");
      ok(crashRow?.crashNote === "清空 toHub；保留 book、ledger、noise、phase、reports、toHost", `workbench 崩溃行的说明来自 crash 动作：${crashRow?.crashNote}`);
      ok(
        crashRow?.restarts.some((r) => r.laneId === "hub" && r.fromRun === "0" && r.toRun === "1") === true &&
          !crashRow.crashNote.includes("在途消息保留"),
        "崩溃带记录运行 #0 → #1 且不写死在途消息保留",
      );
      const scenario = JSON.stringify(trace.gherkinScenario?.steps ?? []);
      ok(scenario.includes("hub 崩溃重启（第 0 次运行 → 第 1 次运行），清空 toHub；保留 book、ledger、noise、phase、reports、toHost") && !scenario.includes("在途消息保留"), `派生 Gherkin 的崩溃步来自 crash 动作：${scenario}`);
      const acceptCall = byAction("hubAccept")?.call;
      const args = acceptCall?.argsPlain ?? [];
      ok(acceptCall?.operationId === "mark" && args.length === 4 && args[0] === "o1" && args[1] === "{t1, t2}" && /^\{(n: 1, k: 2|k: 2, n: 1)\}$/.test(args[2] ?? "") && args[3] === "标记已驳回", `workbench argsPlain 保留集合与记录的 {}：${JSON.stringify(args)}`);
      const final = byAction("hubReconcile")?.cells.map((c) => `${c.columnId}：${c.valuePlain}`) ?? [];
      ok(final.includes("ledger.outcomes：o1 → 账本已拒绝") && final.includes("book.marks：o1 → 标记已驳回"), `workbench 状态列按各自契约词表译出：${final.join(" | ")}`);

      const example = await buildSite(join(import.meta.dirname, "..", "..", "skills-zh", "ssot", "references", "example", "design", "structure"), "zh");
      if (example.kind !== "ok") throw new Error(example.diagnostics.map(format).join("\n"));
      const cancellation = example.workbench.wirings["cancellation"];
      if (cancellation === undefined) throw new Error("workbench is missing cancellation wiring");
      ok(cancellation.crashSteps.map((s) => s.id).join() === "crash", `epoch-advancing actions belong to crashSteps: ${cancellation.crashSteps.map((s) => s.id).join(", ")}`);
      const runs = Object.values(cancellation.traces).flatMap((t) => t.rows.flatMap((r) => (r.run === null ? [] : [r.run])));
      ok(runs.includes("0") && runs.every((r) => /^\d+$/.test(r)), `trace row run numbers store digits only: ${[...new Set(runs)].join(", ")}`);
      const crashNotes = Object.values(cancellation.traces).flatMap((t) => t.rows.flatMap((r) => (r.crashNote === "" ? [] : [r.crashNote])));
      ok(
        crashNotes.length > 0 && crashNotes.every((n) => n.includes("库存锁定台账") && n.includes("订单账本记录") && !/\b(inv|ledger)\b/.test(n)),
        `crash note uses explained contract state titles instead of raw vars: ${crashNotes.join(" | ")}`,
      );
      const gherkin = JSON.stringify(cancellation.gherkin);
      ok(/订单服务（第 0 次运行）/.test(gherkin) && !/##\d/.test(gherkin), `derived Gherkin participant uses explained title without ##: ${gherkin.match(/.{20}##\d.{10}/)?.[0] ?? ""}`);
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  });
