#!/usr/bin/env bun
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type Edit, type Mutation, mutations as core } from "./mutations";
import { type StatusCase, statusCases } from "./status";
import { vdmjApiChecks } from "./vdmj-api";
import { cases as contractBody } from "./cases/contract-body";
import { mutations as replay } from "./cases/replay";
import { mutations as initial } from "./cases/initial";
import { mutations as attribution } from "./cases/attribution";
import { mutations as base } from "./cases/base";
import { mutations as deadline } from "./cases/deadline";
import { mutations as hints } from "./cases/hints";
import { mutations as structure, verifyStructureProjections } from "./cases/structure";
import { mutations as witnessError } from "./cases/witness-error";
import {
  mutations as theory,
  statusCases as theoryStatusCases,
  verifyTheoryExplain,
  verifyTheoryRender,
  verifyTheoryRuntime,
} from "./cases/theory";
import { verifyRenderProjections } from "./cases/render";
import { verifyExplainLayer } from "./cases/explain";
import { verifyGherkinLayer } from "./cases/gherkin";
import { verifyEvalCommand } from "./cases/eval";
import { verifyHotspotsCommand } from "./cases/hotspots";
import { verifyServeViewer } from "./cases/serve";
import { verifyServeProxy } from "./cases/serve-proxy";
import { verifyCliUsage } from "./cases/cli";
import { verifyProbeModuleName } from "./cases/probe";
import { verifyServeSignals, verifyCheckInterrupt, verifyZombieGroupInterrupt } from "./cases/signals";
import { verifyStageCleanup } from "./cases/stage";

process.on("SIGINT", () => process.exit(130));
process.on("SIGTERM", () => process.exit(143));
const HERE = import.meta.dir;
const SSOT = join(HERE, "..", "scripts", "ssot.ts");
const RESULTS = mkdtempSync("/tmp/ssot-fixtures-");

export interface Baseline {
  readonly design: "base" | "example";
  readonly committed: readonly Edit[];
  readonly removed: readonly string[];
}

export interface FixtureMutation extends Mutation {
  readonly baseline?: Baseline;
}

const all: readonly FixtureMutation[] = [...core, ...contractBody, ...replay, ...initial, ...attribution, ...deadline, ...hints, ...structure, ...witnessError, ...base, ...theory];

async function run(args: readonly string[]): Promise<{ code: number; out: string }> {
  const p = Bun.spawn(["bun", SSOT, ...args], { stdout: "pipe", stderr: "pipe" });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  return { code, out: out + err };
}

function hitLine(out: string, rule: string): string | undefined {
  return out.split("\n").find((l) => /^(error|warning|info) \[/.test(l) && l.includes(`/${rule}]`));
}

function applyEdits(dir: string, edits: readonly Edit[]): string | null {
  for (const e of edits) {
    const path = join(dir, e.file);
    const text = e.find === null ? "" : readFileSync(path, "utf8");
    if (e.find !== null && !text.includes(e.find)) return `改动无法施加：${e.file} 中找不到 ${JSON.stringify(e.find)}`;
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, e.find === null ? e.replace : text.replace(e.find, e.replace));
  }
  return null;
}

async function copyWith(id: string, edits: readonly Edit[], regen: boolean, baseline?: Baseline): Promise<{ readonly dir: string } | { readonly failure: string }> {
  const dir = mkdtempSync(`/tmp/ssot-fixture-${id}-`);
  cpSync(baseline?.design === "example" ? join(HERE, "../references/example/design") : join(HERE, "base"), dir, { recursive: true });
  if (baseline) {
    const failure = applyEdits(dir, baseline.committed);
    if (failure !== null) return { failure };
    for (const args of [["init", "-q"], ["add", "-f", "."], ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "baseline"]]) {
      const r = Bun.spawnSync(["git", "-C", dir, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgSign=false", ...args]);
      if (r.exitCode !== 0) return { failure: `git ${args.join(" ")}：${r.stderr.toString()}` };
    }
    for (const file of baseline.removed) rmSync(join(dir, file));
  }
  const failure = applyEdits(dir, edits);
  if (failure !== null) return { failure };
  if (regen) await run(["gen", dir]);
  return { dir };
}

interface Outcome {
  readonly id: string;
  readonly expect: string;
  readonly ok: boolean;
  readonly line: string;
}

async function mutation(m: FixtureMutation): Promise<Outcome> {
  const copy = await copyWith(m.id, m.edits, m.regen, m.baseline);
  if ("failure" in copy) return { id: m.id, expect: m.expect, ok: false, line: copy.failure };
  const r = await run(["check", copy.dir, ...(m.args ?? [])]);
  writeFileSync(join(RESULTS, `${m.id}.txt`), `# ${m.id}：${m.description}\n# 期望规则 ${m.expect}\n$ ssot check <copy> ${(m.args ?? []).join(" ")}\n${r.out}`);
  const hit = m.expect === "-" ? undefined : hitLine(r.out, m.expect);
  const errorHit = hit?.startsWith("error") === true;
  const missing = (m.outputIncludes ?? []).filter((text) => !r.out.includes(text));
  const unexpected = (m.outputExcludes ?? []).filter((text) => r.out.includes(text));
  const verdict = m.expectPass ? r.code === 0 && !errorHit : r.code !== 0 && hit !== undefined;
  const ok = verdict && missing.length === 0 && unexpected.length === 0;
  const detail = missing.length > 0 || unexpected.length > 0 ? `输出断言失败：缺少 ${JSON.stringify(missing)}；不应出现 ${JSON.stringify(unexpected)}` : null;
  return { id: m.id, expect: m.expect, ok, line: detail ?? hit ?? r.out.trim().split("\n").at(-1) ?? "" };
}

async function status(c: StatusCase): Promise<Outcome> {
  const expect = c.expect === "none" ? "没有前沿" : `${c.expect.skill} ${c.expect.scope}`;
  const copy = await copyWith(c.id, c.edits, c.regen);
  if ("failure" in copy) return { id: c.id, expect, ok: false, line: copy.failure };
  const r = await run(["status", copy.dir]);
  writeFileSync(join(RESULTS, `${c.id}.txt`), `# ${c.id}：${c.description}\n# 期望 ${expect}\n$ ssot status <copy>\n${r.out}`);
  const lines = r.out.trim().split("\n");
  const json = lines.find((l) => l.startsWith("{"));
  const found = json ? (JSON.parse(json) as { skill: string; scope: string }) : null;
  const ok =
    r.code === 0 &&
    (c.expect === "none" ? found === null && lines.some((l) => l.startsWith("没有前沿")) : found !== null && found.skill === c.expect.skill && found.scope === c.expect.scope);
  return { id: c.id, expect, ok, line: json ?? lines.at(-1) ?? "" };
}

const argv = Bun.argv.slice(2);
const jobsAt = argv.indexOf("--jobs");
const jobs = jobsAt >= 0 ? Math.max(1, Number(argv[jobsAt + 1])) : 4;
const only = new Set(argv.filter((a, i) => a !== "--jobs" && !(jobsAt >= 0 && i === jobsAt + 1)));
const tasks: { readonly id: string; readonly run: () => Promise<Outcome> }[] = [
  ...all.map((m) => ({ id: m.id, run: () => mutation(m) })),
  ...statusCases.map((c) => ({ id: c.id, run: () => status(c) })),
  ...theoryStatusCases.map((c) => ({ id: c.id, run: () => status(c) })),
  {
    id: "theory-runtime",
    run: async (): Promise<Outcome> => {
      const checks = await verifyTheoryRuntime();
      return { id: "theory-runtime", expect: "-", ok: true, line: `${checks} 项理论层 Vdm.java 投影/递归例子跳过、coerceStructRead、FuncInstantiation、按需生成与 eval 断言通过` };
    },
  },
  {
    id: "theory-explain",
    run: async (): Promise<Outcome> => {
      const checks = await verifyTheoryExplain();
      return { id: "theory-explain", expect: "-", ok: true, line: `${checks} 项理论层 explain check/write/prune、typeParams 哈希失效与孤立清理断言通过` };
    },
  },
  {
    id: "theory-render",
    run: async (): Promise<Outcome> => {
      const checks = await verifyTheoryRender();
      return { id: "theory-render", expect: "-", ok: true, line: `${checks} 项理论层 render/site/workbench-model/viewer 与非理论 A/B 对照断言通过` };
    },
  },
  {
    id: "structure-projections",
    run: async (): Promise<Outcome> => {
      const checks = verifyStructureProjections();
      return { id: "structure-projections", expect: "-", ok: true, line: `${checks} 项结构投影与渲染次序断言通过` };
    },
  },
  {
    id: "explain",
    run: async (): Promise<Outcome> => {
      const checks = await verifyExplainLayer();
      return { id: "explain", expect: "-", ok: true, line: `${checks} 项独立讲解层版本检查、写入、清理与叠加断言通过` };
    },
  },
  {
    id: "gherkin",
    run: async (): Promise<Outcome> => {
      const checks = await verifyGherkinLayer();
      return { id: "gherkin", expect: "-", ok: true, line: `${checks} 项 Gherkin 派生/定制、哈希失效、plain 解析、CLI 导出与交互视图断言通过` };
    },
  },
  {
    id: "render-projections",
    run: async (): Promise<Outcome> => {
      const checks = await verifyRenderProjections();
      return { id: "render-projections", expect: "-", ok: true, line: `${checks} 项 C4、契约分层与 String Diagram 投影断言通过` };
    },
  },
  {
    id: "eval-classification",
    run: async (): Promise<Outcome> => {
      const checks = await verifyEvalCommand();
      return { id: "eval-classification", expect: "-", ok: true, line: `${checks} 项 eval 表达式错误与契约拒绝区分断言通过` };
    },
  },
  {
    id: "hotspots-analysis",
    run: async (): Promise<Outcome> => {
      const checks = await verifyHotspotsCommand();
      return { id: "hotspots-analysis", expect: "-", ok: true, line: `${checks} 项热点文件、协同改动、commit 与 issue 反推断言通过` };
    },
  },
  {
    id: "serve-viewer",
    run: async (): Promise<Outcome> => {
      const checks = await verifyServeViewer();
      return { id: "serve-viewer", expect: "-", ok: true, line: `${checks} 项 ssot serve 交互式下钻（C4/契约/举例/分层/接线/故事板）、返回与面包屑、重载恢复、热更新与构建失败断言通过` };
    },
  },
  {
    id: "serve-proxy",
    run: async (): Promise<Outcome> => {
      const checks = await verifyServeProxy();
      return { id: "serve-proxy", expect: "-", ok: true, line: `${checks} 项 ssot serve VPN 网卡检测、Host/Origin 改写、POST、SSE 流式转发、WebSocket、端口复用与关闭释放断言通过` };
    },
  },
  {
    id: "cli-usage",
    run: async (): Promise<Outcome> => {
      const checks = await verifyCliUsage();
      return { id: "cli-usage", expect: "-", ok: true, line: `${checks} 项参数校验与退出码 2 断言通过` };
    },
  },
  {
    id: "probe-module-name",
    run: async (): Promise<Outcome> => {
      const checks = await verifyProbeModuleName();
      return { id: "probe-module-name", expect: "-", ok: true, line: `${checks} 项性质求值报错写出模块名断言通过` };
    },
  },
  {
    id: "serve-signals",
    run: async (): Promise<Outcome> => {
      const checks = await verifyServeSignals();
      return { id: "serve-signals", expect: "-", ok: true, line: `${checks} 项 serve 首次构建与重建中收到 SIGINT/SIGTERM 以 0 退出并回收 quint 进程组断言通过` };
    },
  },
  {
    id: "check-interrupt",
    run: async (): Promise<Outcome> => {
      const checks = await verifyCheckInterrupt();
      return { id: "check-interrupt", expect: "-", ok: true, line: `${checks} 项 check 被 SIGINT/SIGTERM 中断时以 130/143 退出并回收 quint 进程组与临时目录断言通过` };
    },
  },
  {
    id: "interrupt-zombie-group",
    run: async (): Promise<Outcome> => {
      const checks = await verifyZombieGroupInterrupt();
      return { id: "interrupt-zombie-group", expect: "-", ok: true, line: `${checks} 项 quint 进程组只剩僵尸进程时 check 收到 SIGINT 仍以 130 退出并回收其余进程组与临时目录断言通过` };
    },
  },
  {
    id: "stage-cleanup",
    run: async (): Promise<Outcome> => {
      const checks = await verifyStageCleanup();
      return { id: "stage-cleanup", expect: "-", ok: true, line: `${checks} 项 check/status/base 临时目录清理与失败轨迹保留断言通过` };
    },
  },
  {
    id: "vdmj-api",
    run: async (): Promise<Outcome> => {
      const checks = await vdmjApiChecks();
      writeFileSync(join(RESULTS, "vdmj-api.txt"), checks.map((c) => `${c.ok ? "ok  " : "FAIL"} ${c.id} ${c.line}`).join("\n"));
      const bad = checks.filter((c) => !c.ok);
      return { id: "vdmj-api", expect: "-", ok: checks.length > 0 && bad.length === 0, line: bad.length > 0 ? bad.map((c) => `${c.id}: ${c.line}`).join("；") : `${checks.length} 项 VDMJ 内部接口可用` };
    },
  },
];
const selected = tasks.filter((t) => only.size === 0 || only.has(t.id));
const dup = selected.map((t) => t.id).filter((id, i, a) => a.indexOf(id) !== i);
if (dup.length > 0) {
  console.log(`夹具 id 重复：${[...new Set(dup)].join(", ")}`);
  process.exit(2);
}

const results: Outcome[] = [];
let next = 0;
await Promise.all(
  Array.from({ length: Math.min(jobs, selected.length) }, async () => {
    while (next < selected.length) {
      const t = selected[next++]!;
      results.push(await t.run());
    }
  }),
);
const order = new Map(selected.map((t, i) => [t.id, i]));
results.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
let failed = 0;
for (const r of results) {
  if (!r.ok) failed++;
  console.log(`${r.ok ? "ok  " : "FAIL"} ${r.id.padEnd(32)} ${r.expect.padEnd(28)} ${r.line.trim()}`);
}
console.log(`\n${selected.length - failed}/${selected.length} 个夹具符合期望；完整输出在 ${RESULTS}`);
process.exit(failed === 0 ? 0 : 1);
