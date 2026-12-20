import { cpSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";
import { type Verdict, guarded } from "../verdict";

const BASE = join(import.meta.dir, "..", "base");
const CHECK_FAST = ["--samples", "10", "--steps", "12"] as const;

const SINGLE_STEP_FLOW = `module flow {
  import contract.* from "../.gen/contract"
  import shop_api as A from "../.gen/contract"

  var lastCall: Call
  var placed: Set[str]

  action init = all {
    lastCall' = NoCall,
    placed' = Set(),
  }

  action tick: bool = all {
    lastCall' = shop_api(A::place({ o: "o1", amount: 1, result: A::Reply_Accepted })),
    placed' = placed.union(Set("o1")),
  }

  pure val participant_customer = Set("tick")

  action step = tick

  val safety = placed.subseteq(Set("o1"))

  val witnessPlaced = "o1".in(placed)
}
`;

function replaceExact(source: string, find: string, replace: string): string {
  if (!source.includes(find)) {
    throw new Error(`目标片段不存在：${find}`);
  }
  return source.replace(find, replace);
}

function withDeadCleanup(baseFlow: string): string {
  const deadAction = `  action doDeadCleanup(o: str): bool = all {
    placed.size() > 10,
    o.in(ledger.closed),
    lastCall' = NoCall,
    ledger' = ledger,
    placed' = placed,
  }`;
  let flow = replaceExact(
    baseFlow,
    `    ledger' = { ...ledger, closed: ledger.closed.union(Set(o)) },
    placed' = placed,
  }`,
    `    ledger' = { ...ledger, closed: ledger.closed.union(Set(o)) },
    placed' = placed,
  }

${deadAction}`,
  );
  flow = replaceExact(
    flow,
    `pure val participant_accounting = Set("doRecord", "doClose")`,
    `pure val participant_accounting = Set("doRecord", "doClose", "doDeadCleanup")`,
  );
  flow = replaceExact(
    flow,
    `any { doPlace(o, amt), doRecord(o, amt), doClose(o) }`,
    `any { doPlace(o, amt), doRecord(o, amt), doClose(o), doDeadCleanup(o) }`,
  );
  return flow;
}

function withReachableCleanup(baseFlow: string): string {
  let flow = replaceExact(
    baseFlow,
    `  var placed: Set[str]`,
    `  var placed: Set[str]
  var cleaned: Set[str]`,
  );
  flow = replaceExact(
    flow,
    `    placed' = Set(),
  }`,
    `    placed' = Set(),
    cleaned' = Set(),
  }`,
  );
  flow = replaceExact(
    flow,
    `    placed' = placed.union(Set(o)),
  }`,
    `    placed' = placed.union(Set(o)),
    cleaned' = cleaned,
  }`,
  );
  flow = replaceExact(
    flow,
    `    ledger' = { ...ledger, entries: ledger.entries.put(o, amt) },
    placed' = placed,
  }`,
    `    ledger' = { ...ledger, entries: ledger.entries.put(o, amt) },
    placed' = placed,
    cleaned' = cleaned,
  }`,
  );
  flow = replaceExact(
    flow,
    `    ledger' = { ...ledger, closed: ledger.closed.union(Set(o)) },
    placed' = placed,
  }`,
    `    ledger' = { ...ledger, closed: ledger.closed.union(Set(o)) },
    placed' = placed,
    cleaned' = cleaned,
  }

  action doDeadCleanup(o: str): bool = all {
    o.in(ledger.closed),
    not(o.in(cleaned)),
    lastCall' = NoCall,
    ledger' = ledger,
    placed' = placed,
    cleaned' = cleaned.union(Set(o)),
  }`,
  );
  flow = replaceExact(
    flow,
    `pure val participant_accounting = Set("doRecord", "doClose")`,
    `pure val participant_accounting = Set("doRecord", "doClose", "doDeadCleanup")`,
  );
  flow = replaceExact(
    flow,
    `any { doPlace(o, amt), doRecord(o, amt), doClose(o) }`,
    `any { doPlace(o, amt), doRecord(o, amt), doClose(o), doDeadCleanup(o) }`,
  );
  flow = replaceExact(
    flow,
    `val witnessBothClosed = ledger.closed.size() == 2`,
    `val witnessBothClosed = ledger.closed.size() == 2
  val witnessCleaned = cleaned.size() > 0`,
  );
  return flow;
}

export function verifyDeadActionE2E(): Promise<Verdict> {
  return guarded(async (ok) => {
    const root = scratchDir("ssot-dead-action-");
    try {
      const baseFlow = readFileSync(join(BASE, "behavior", "flow.qnt"), "utf8");
      const deadFlow = withDeadCleanup(baseFlow);

      const deadDir = join(root, "dead-case");
      cpSync(BASE, deadDir, { recursive: true });
      writeFileSync(join(deadDir, "behavior", "flow.qnt"), deadFlow);

      const deadCheck = await runSsot(["check", deadDir, ...CHECK_FAST]);
      ok(deadCheck.code === 1, `死动作检查应以 1 退出，实际 ${deadCheck.code}：\n${deadCheck.out}`);
      ok(deadCheck.out.includes("error [quint/behavior.dead-action] behavior flow"), `缺少 behavior.dead-action 错误：\n${deadCheck.out}`);
      ok(deadCheck.out.includes("doDeadCleanup"), `缺少死动作名 doDeadCleanup：\n${deadCheck.out}`);

      const deadStatus = await runSsot(["status", deadDir]);
      ok(deadStatus.code === 0, `死动作 status 应以 0 退出，实际 ${deadStatus.code}：\n${deadStatus.out}`);
      const statusJsonLine = deadStatus.stdout.trim().split("\n").find((line) => line.startsWith("{"));
      ok(statusJsonLine !== undefined, `status 未输出前沿 JSON：\n${deadStatus.out}`);
      const frontier = JSON.parse(statusJsonLine!) as { readonly skill: string; readonly scope: string; readonly reason: string };
      ok(frontier.skill === "ssot-write-behavior", `status 应路由至 ssot-write-behavior，实际 ${frontier.skill}`);
      ok(frontier.scope === "flow", `status scope 应为 flow，实际 ${frontier.scope}`);
      ok(frontier.reason.includes("behavior.dead-action"), `status reason 应包含 behavior.dead-action，实际 ${frontier.reason}`);

      const reachableDir = join(root, "reachable-case");
      cpSync(BASE, reachableDir, { recursive: true });
      writeFileSync(join(reachableDir, "behavior", "flow.qnt"), withReachableCleanup(baseFlow));

      const reachableCheck = await runSsot(["check", reachableDir, ...CHECK_FAST]);
      ok(reachableCheck.code === 0, `可达闭环修复后应以 0 退出，实际 ${reachableCheck.code}：\n${reachableCheck.out}`);
      ok(!reachableCheck.out.includes("behavior.dead-action"), `可达闭环修复后不应再报 behavior.dead-action：\n${reachableCheck.out}`);

      const singleDir = join(root, "single-step-case");
      cpSync(BASE, singleDir, { recursive: true });
      writeFileSync(join(singleDir, "behavior", "flow.qnt"), SINGLE_STEP_FLOW);

      const singleCheck = await runSsot(["check", singleDir, ...CHECK_FAST]);
      ok(singleCheck.code === 0, `单动作直接别名 action step = tick 应以 0 退出，实际 ${singleCheck.code}：\n${singleCheck.out}`);
      ok(!singleCheck.out.includes("behavior.dead-action"), `单动作直接别名 action step = tick 不应误报 behavior.dead-action：\n${singleCheck.out}`);

      const scopedCheck = await runSsot(["check", deadDir, "--scope", "shopLayer", ...CHECK_FAST]);
      ok(scopedCheck.code === 0, `--scope shopLayer 局部检查应以 0 退出，实际 ${scopedCheck.code}：\n${scopedCheck.out}`);
      ok(!scopedCheck.out.includes("behavior.dead-action"), `--scope 局部视图不应报 behavior.dead-action：\n${scopedCheck.out}`);

      const incompleteDir = join(root, "incomplete-case");
      cpSync(deadDir, incompleteDir, { recursive: true });
      writeFileSync(
        join(incompleteDir, "behavior", "flow.qnt"),
        replaceExact(deadFlow, `val witnessBothClosed = ledger.closed.size() == 2`, `val witnessNever = placed.size() > 10`),
      );

      const incompleteCheck = await runSsot(["check", incompleteDir, ...CHECK_FAST]);
      ok(incompleteCheck.code === 1, `未到达覆盖目标应以 1 退出，实际 ${incompleteCheck.code}：\n${incompleteCheck.out}`);
      ok(incompleteCheck.out.includes("error [quint/replay.incomplete]"), `缺少上游 replay.incomplete 错误：\n${incompleteCheck.out}`);
      ok(!incompleteCheck.out.includes("behavior.dead-action"), `上游 replay.incomplete 时不应叠报 behavior.dead-action：\n${incompleteCheck.out}`);

      const violationDir = join(root, "violation-case");
      cpSync(deadDir, violationDir, { recursive: true });
      writeFileSync(
        join(violationDir, "behavior", "flow.qnt"),
        replaceExact(deadFlow, `val safety = ledger.closed.subseteq(ledger.entries.keys())`, `val safety = placed.size() == 0`),
      );

      const violationCheck = await runSsot(["check", violationDir, ...CHECK_FAST]);
      ok(violationCheck.code === 1, `违反 safety 应以 1 退出，实际 ${violationCheck.code}：\n${violationCheck.out}`);
      ok(violationCheck.out.includes("error [quint/behavior.run]"), `缺少上游 behavior.run 错误：\n${violationCheck.out}`);
      ok(!violationCheck.out.includes("behavior.dead-action"), `上游 behavior.run 时不应叠报 behavior.dead-action：\n${violationCheck.out}`);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
