import { cpSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";
import { type Verdict, guarded } from "../verdict";

const BASE = join(import.meta.dir, "..", "base");
const EXAMPLE = join(import.meta.dir, "..", "..", "references", "example", "design");
const CHECK_FAST = ["--samples", "10", "--steps", "12"] as const;
const RULE = "[quint/behavior.nonlocal-read]";

function replaceExact(source: string, find: string, replace: string): string {
  if (!source.includes(find)) throw new Error(`目标片段不存在：${find}`);
  return source.replace(find, replace);
}

function withinPorts(baseFlow: string): string {
  let flow = replaceExact(
    baseFlow,
    `  action doPlace(`,
    `  pure def ledgerAfter(s: L::Ledger, call: Call): L::Ledger = match call {
    | shop_ledger(op) => match op {
        | record(a) => { ...s, entries: s.entries.put(a.o, a.amount) }
        | close(a) => { ...s, closed: s.closed.union(Set(a.o)) }
      }
    | _ => s
  }

  action commit(call: Call): bool = all {
    lastCall' = call,
    ledger' = ledgerAfter(ledger, call),
  }

  action doAudit(o: str): bool = all {
    o.in(ledger.closed),
    commit(NoCall),
    placed' = placed,
  }

  action doPlace(`,
  );
  flow = replaceExact(
    flow,
    `    lastCall' = shop_api(A::place({ o: o, amount: amt, result: A::Reply_Accepted })),
    ledger' = ledger,`,
    `    commit(shop_api(A::place({ o: o, amount: amt, result: A::Reply_Accepted }))),`,
  );
  flow = replaceExact(flow, `Set("doRecord", "doClose")`, `Set("doRecord", "doClose", "doAudit")`);
  return replaceExact(flow, `doClose(o) }`, `doClose(o), doAudit(o) }`);
}

function acrossPorts(baseFlow: string): string {
  let flow = replaceExact(
    withinPorts(baseFlow),
    `    not(o.in(placed)),`,
    `    not(o.in(placed)),
    not(o.in(ledger.closed)),`,
  );
  flow = replaceExact(
    flow,
    `  // 下单客户`,
    `  def closedOrders: Set[str] = ledger.closed

  action doRelay(o: str): bool = all {
    o.in(closedOrders),
    commit(NoCall),
    placed' = placed.union(Set(o)),
  }

  pure val participant_relay = Set("doRelay")

  // 下单客户`,
  );
  return replaceExact(flow, `doAudit(o) }`, `doAudit(o), doRelay(o) }`);
}

const hits = (out: string): string[] => {
  const lines = out.split("\n");
  return lines.flatMap((line, i) => line.includes(RULE) ? [`${line}\n${lines[i + 1] ?? ""}`] : []);
};

function declaredAt(source: string, action: string): string {
  const line = source.split("\n").findIndex((text) => text.startsWith(`  action ${action}(`)) + 1;
  return `:${line}:`;
}

export function verifyNonlocalReadE2E(): Promise<Verdict> {
  return guarded(async (ok) => {
    const root = scratchDir("ssot-nonlocal-read-");
    try {
      const baseFlow = readFileSync(join(BASE, "behavior", "flow.qnt"), "utf8");
      const within = withinPorts(baseFlow);
      const across = acrossPorts(baseFlow);

      const withinDir = join(root, "within");
      cpSync(BASE, withinDir, { recursive: true });
      writeFileSync(join(withinDir, "behavior", "flow.qnt"), within);
      const withinCheck = await runSsot(["check", withinDir, ...CHECK_FAST]);
      ok(withinCheck.code === 0, `只读已调用契约的模块应以 0 退出，实际 ${withinCheck.code}：\n${withinCheck.out}`);
      ok(hits(withinCheck.out).length === 0, `同参与者跨步读取、集中更新的恒等传递与顶层性质不应触发警告：\n${withinCheck.out}`);

      const acrossDir = join(root, "across");
      cpSync(BASE, acrossDir, { recursive: true });
      writeFileSync(join(acrossDir, "behavior", "flow.qnt"), across);
      const acrossCheck = await runSsot(["check", acrossDir, ...CHECK_FAST]);
      const found = hits(acrossCheck.out);
      ok(acrossCheck.code === 0, `越界读取只是 warning，应以 0 退出，实际 ${acrossCheck.code}：\n${acrossCheck.out}`);
      ok(found.length === 2, `应恰好报 2 处越界读取，实际 ${found.length}：\n${acrossCheck.out}`);
      for (const [action, participant] of [["doPlace", "participant_customer"], ["doRelay", "participant_relay"]] as const) {
        const hit = found.find((text) => text.includes(`'${action}'`));
        ok(hit !== undefined, `缺少 ${action} 的越界读取：\n${acrossCheck.out}`);
        ok(hit!.startsWith("warning ") && hit!.includes(participant) && hit!.includes("'shop_ledger'"), `诊断须是 warning 并写明参与者与契约：\n${hit}`);
        ok(hit!.includes(`flow.qnt${declaredAt(across, action)}`), `位置须指向 ${action} 声明处：\n${hit}`);
      }

      const variantDir = join(root, "variants");
      cpSync(BASE, variantDir, { recursive: true });
      renameSync(join(variantDir, "behavior", "flow.qnt"), join(variantDir, "behavior", "flow@direct.qnt"));
      writeFileSync(join(variantDir, "behavior", "flow@direct.qnt"), across);
      writeFileSync(join(variantDir, "behavior", "flow@relayed.qnt"), within);
      const generated = await runSsot(["gen", variantDir]);
      ok(generated.code === 0, `变体设计应生成成功：\n${generated.out}`);
      const variantCheck = await runSsot(["check", variantDir, ...CHECK_FAST]);
      const variantHits = hits(variantCheck.out);
      ok(variantCheck.code === 0, `多 precisification 的越界读取应以 0 退出，实际 ${variantCheck.code}：\n${variantCheck.out}`);
      ok(variantHits.length === 2 && variantHits.every((text) => text.includes("[precisifications: direct]")), `越界读取须标注只在 direct 出现：\n${variantCheck.out}`);

      const exampleDir = join(root, "example");
      cpSync(EXAMPLE, exampleDir, { recursive: true });
      const exampleCheck = await runSsot(["check", exampleDir, ...CHECK_FAST]);
      const exampleHits = hits(exampleCheck.out);
      ok(exampleHits.length === 1, `示例应只有 network 的越界读取，实际：\n${exampleHits.join("\n")}`);
      ok(exampleHits[0]!.includes("'answerReserve'") && exampleHits[0]!.includes("participant_network") && exampleHits[0]!.includes("'checkout_ledger'"), `示例的越界读取须指向 network 的 answerReserve：\n${exampleHits[0]}`);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
