import { cpSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { format } from "../../scripts/src/diag";
import { buildSite } from "../../scripts/src/site";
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
      cpSync(join(import.meta.dir, "..", "base"), dir, { recursive: true });
      writeFileSync(join(dir, "contract", "shop.ledger.vdmsl"), LEDGER);
      writeFileSync(join(dir, "contract", "shop.api.vdmsl"), BOOK);
      writeFileSync(join(dir, "behavior", "flow.qnt"), FLOW);
      const site = await buildSite(join(dir, "structure"), "zh");
      if (site.kind !== "ok") throw new Error(site.diagnostics.map(format).join("\n"));
      const errors = site.diagnostics.filter((d) => d.severity === "error");
      ok(errors.length === 0, `设计不应有 error：\n${errors.map(format).join("\n")}`);
      const content = site.diagrams.find((d) => d.id === "trace:flow:witnessSettled")?.content;
      if (content?.kind !== "html") throw new Error(`缺少 trace:flow:witnessSettled HTML：${site.diagrams.map((d) => d.id).join(", ")}`);
      const html = content.html.html;
      const row = (step: number): string => html.split(`data-node="step:${step}"`)[1]?.split('class="swim-row')[0] ?? "";

      ok(html.includes("已折叠 1 步无关步骤（原第 1 步：tick）"), `与焦点、状态列和可见因果链都无关的 tick 仍折叠：\n${html.match(/已折叠[^<]*/g)?.join("\n")}`);
      ok(row(2).includes("hubSend") && row(2).includes("toHost m1"), `可见步 hostConsume 消费的 toHost m1 的发送步 hubSend 不折叠：\n${row(2)}`);
      ok(row(3).includes("收到来自「hub」的消息：toHost m1"), `hostConsume 显示收到 hub 的 toHost m1：\n${row(3)}`);
      ok(row(5).includes("hub 崩溃重启（第 0 次运行 → 第 1 次运行）（清空 toHub；保留 book、ledger、noise、phase、reports、toHost）"), `崩溃带按 crash 动作实际清空与保留的线写说明：\n${row(5)}`);
      ok(!html.includes("在途消息保留"), "崩溃带不再写死在途消息保留");
      const actionBar = (step: number): string => row(step).split('class="cell-state"')[0] ?? "";
      ok(actionBar(6).includes("hostReport") && !actionBar(6).includes("→"), `写入 host 自有、hub 只读的 reports 的 hostReport 作为因果步不折叠，但不画成发给 hub 的消息：\n${row(6)}`);
      ok(!html.includes("消息：reports"), `hub 只读 host 自有的 reports，不算收到消息：\n${row(7)}`);
      ok(!html.includes("仍在网络中尚未送达"), "只读共享状态不算在途消息");

      const callText = row(4).match(/<span class="action-text">([^<]*)<\/span>/)?.[1] ?? "";
      ok(/^mark\(o1, \{t1, t2\}, \{(n: 1, k: 2|k: 2, n: 1)\}, 标记已驳回\)$/.test(callText), `集合与记录参数保留外层 {}：${callText}`);

      const cells = (step: number): readonly string[] => [...row(step).matchAll(/<span class="state-k">([^<]*)<\/span><span[^>]*>([^<]*)<\/span>/g)].map((m) => `${m[1]}${m[2]}`);
      ok(cells(7).includes("outcomes：o1 → 账本已拒绝"), `ledger.outcomes 列按 shop_ledger 的词表译出：${cells(7).join(" | ")}`);
      ok(cells(7).includes("marks：o1 → 标记已驳回"), `book.marks 列按 shop_api 的词表译出：${cells(7).join(" | ")}`);

      const trace = site.workbench.wirings["flow"]?.traces["witnessSettled"];
      if (trace === undefined) throw new Error("workbench 缺少 flow 的 witnessSettled 轨迹");
      const steps = trace.rows.filter((r) => r.kind === "step");
      const byAction = (action: string) => steps.find((r) => r.actionId === action);
      ok(trace.rows.some((r) => r.kind === "folded" && r.foldedItems.map((x) => x.actionId).join() === "tick"), "workbench 里 tick 仍折叠");
      ok(byAction("hubSend") !== undefined && byAction("hostReport") !== undefined, `workbench 里 hubSend 与 hostReport 不折叠：${steps.map((r) => r.actionId).join(", ")}`);
      ok(byAction("hostConsume")?.recvMessages.some((m) => m.fromLaneId === "hub" && m.labelPlain === "toHost m1") === true, `workbench 里 hostConsume 收到 toHost m1：${JSON.stringify(byAction("hostConsume")?.recvMessages)}`);
      ok(byAction("hostReport")?.sentMessages.length === 0 && byAction("hubReconcile")?.recvMessages.length === 0, `workbench 里只读共享状态 reports 不算消息：${JSON.stringify([byAction("hostReport")?.sentMessages, byAction("hubReconcile")?.recvMessages])}`);
      const crashRow = trace.rows.find((r) => r.kind === "restart");
      ok(crashRow?.crashNote === "清空 toHub；保留 book、ledger、noise、phase、reports、toHost", `workbench 崩溃行的说明来自 crash 动作：${crashRow?.crashNote}`);
      const scenario = JSON.stringify(trace.gherkinScenario?.steps ?? []);
      ok(scenario.includes("hub 崩溃重启（第 0 次运行 → 第 1 次运行），清空 toHub；保留 book、ledger、noise、phase、reports、toHost") && !scenario.includes("在途消息保留"), `派生 Gherkin 的崩溃步来自 crash 动作：${scenario}`);
      const args = byAction("hubAccept")?.call?.argsPlain ?? [];
      ok(args.length === 4 && args[1] === "{t1, t2}" && /^\{(n: 1, k: 2|k: 2, n: 1)\}$/.test(args[2] ?? "") && args[3] === "标记已驳回", `workbench argsPlain 保留集合与记录的 {}：${JSON.stringify(args)}`);
      const final = byAction("hubReconcile")?.cells.map((c) => `${c.columnId}：${c.valuePlain}`) ?? [];
      ok(final.includes("ledger.outcomes：o1 → 账本已拒绝") && final.includes("book.marks：o1 → 标记已驳回"), `workbench 状态列按各自契约词表译出：${final.join(" | ")}`);

      const example = await buildSite(join(import.meta.dir, "..", "..", "references", "example", "design", "structure"), "zh");
      if (example.kind !== "ok") throw new Error(example.diagnostics.map(format).join("\n"));
      const cancellation = example.workbench.wirings["cancellation"];
      if (cancellation === undefined) throw new Error("workbench 缺少 cancellation 接线");
      const runs = Object.values(cancellation.traces).flatMap((t) => t.rows.flatMap((r) => (r.run === null ? [] : [r.run])));
      ok(runs.includes("0") && runs.every((r) => /^\d+$/.test(r)), `轨迹行的运行编号只存数字，由呈现处渲染为第 N 次运行：${[...new Set(runs)].join(", ")}`);
      const gherkin = JSON.stringify(cancellation.gherkin);
      ok(/Order Service（第 0 次运行）/.test(gherkin) && !/##\d/.test(gherkin), `派生 Gherkin 的参与者写成「Order Service（第 0 次运行）」，不出现 ##：${gherkin.match(/.{20}##\d.{10}/)?.[0] ?? ""}`);
    } finally {
      rmSync(stage, { recursive: true, force: true });
    }
  });
