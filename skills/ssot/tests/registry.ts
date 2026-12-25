import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { type Edit, type Mutation, mutations as core } from "./mutations";
import { type StatusCase, statusCases } from "./status";
import { vdmjApiChecks } from "./vdmj-api";
import { cases as contractBody } from "./cases/contract-body";
import { mutations as replay, verifyCoverSafetyRender } from "./cases/replay";
import { mutations as initial } from "./cases/initial";
import { mutations as attribution } from "./cases/attribution";
import { ISOLATED_GIT_ENV, scratchRoot } from "./git-scratch";
import { mutations as base, verifications as baseVerifications } from "./cases/base";
import { mutations as deadline } from "./cases/deadline";
import { mutations as hints } from "./cases/hints";
import { mutations as structure, verifyStructureExport, verifyStructureProjections } from "./cases/structure";
import { mutations as codeRef, verifyCodeRefE2E } from "./cases/code-ref";
import { mutations as witnessError } from "./cases/witness-error";
import {
  mutations as theory,
  statusCases as theoryStatusCases,
  verifyTheoryExplain,
  verifyTheoryRender,
  verifyTheoryRuntime,
} from "./cases/theory";
import { verifyLayersTierBands, verifyRenderLayers, verifyRenderProjections } from "./cases/render";
import { verifySeveralViews } from "./cases/views-several";
import { verifyExplainLayer } from "./cases/explain";
import { verifyGherkinLayer } from "./cases/gherkin";
import { verifyEvalCommand } from "./cases/eval";
import { verifyHotspotsCommand } from "./cases/hotspots";
import { verifyServeViewer } from "./cases/serve";
import { verifyCliUsage } from "./cases/cli";
import { verifyProbeModuleName } from "./cases/probe";
import { verifyServeSignals, verifyCheckInterrupt, verifyZombieGroupInterrupt } from "./cases/signals";
import { verifyStageCleanup } from "./cases/stage";
import { verifyReadingCheck, verifyReadingCommands, verifyReadingDeadline, verifyReadingDurations, verifyReadingEquals, verifyReadingMerge, verifyReadingPaths, verifyReadingRequirements, verifyReadingServe, verifyReadingStatus } from "./cases/readings";
import { verifyReadingAssets, verifyReadingExplainPrune, verifyReadingExplainWrite, verifyReadingGenPrune, verifyReadingLinks, verifyReadingNameClash } from "./cases/reading-files";
import { mutations as readingLinks, verifyDesignLinks, verifyStructureLinks } from "./cases/reading-links";
import { mutations as requirements, statusCases as requirementStatusCases, verifyRequirementRecognizer, verifyRequirementRefsRender } from "./cases/requirements";
import { mutations as model, verifyImplicitInitStatus, verifyImplicitInitViews, verifyModelComposition, verifyModelDiamond, verifyModelEligibility, verifyModelGeneration, verifyQuintNames } from "./cases/model";
import { mutations as loose, verifyLooseBounds, verifyLooseDeadline, verifyLoosePairing } from "./cases/loose";
import { mutations as specLimits, verifyExplorationAnswers, verifySpecLimitsE2E } from "./cases/spec-limits";
import { mutations as illegalStates, verifyStateSpace } from "./cases/state-space";
import { verifyDeadActionE2E } from "./cases/dead-action";
import { verifyNonlocalReadE2E } from "./cases/nonlocal-read";
import { verifyPrecisificationFamily } from "./cases/precisification-family";
import { verifyExternalHostE2E } from "./cases/external-host";
import type { Verdict } from "./verdict";
import { verifications as theoryExamples, verifyTheoryExamples } from "./cases/theory-examples";
import { verifications as figures } from "./cases/figures";
import { verifyChangesCommand, verifyChangesReadings } from "./cases/changes";
import { verifyChangesBoundarySamples, verifyChangesInvariantPremises, verifyChangesSamplingMarker, verifyChangesStateInitCall, verifyChangesStateInvariant, verifyChangesTokenExpansion, verifyChangesUnifiedRule, verifyChangesUnsampled } from "./cases/changes-rule";
import { mutations as purefn, verifications as purefnVerifications, verifyGenNames, verifyPureFunctionDifferential, verifyPureFunctionFallback, verifyPureFunctionForms } from "./cases/purefn";
import { surfaceCases } from "./cases/changes-surface";
import { patchCases } from "./cases/patch";
import { nativeReaderCases } from "./cases/native-reader";
import { verifyManuals } from "./cases/manuals";
import { verifyLocaleUtf8 } from "./cases/locale";
import { verifyEnglishPage } from "./cases/english";
import { verifyTraceStory } from "./cases/trace-story";
import { runSsot } from "./cli-exec";
import { assertNever } from "../scripts/src/diag";

const HERE = import.meta.dir;

export interface Baseline {
  readonly design: "base" | "example";
  readonly committed: readonly Edit[];
  readonly removed: readonly string[];
}

export interface FixtureMutation extends Mutation {
  readonly baseline?: Baseline;
}

export interface Outcome {
  readonly id: string;
  readonly expect: string;
  readonly ok: boolean;
  readonly line: string;
}

export interface TestTask {
  readonly id: string;
  readonly run: () => Promise<Outcome>;
}

const all: readonly FixtureMutation[] = [...core, ...contractBody, ...replay, ...initial, ...attribution, ...deadline, ...hints, ...structure, ...codeRef, ...witnessError, ...base, ...theory, ...requirements, ...model, ...loose, ...specLimits, ...illegalStates, ...purefn, ...readingLinks];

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

let fixtureSeq = 0;
const baselineTemplates = new Map<string, string>();

function baselineTemplateDir(baseline: Baseline): { readonly dir: string } | { readonly failure: string } {
  const key = JSON.stringify([baseline.design, baseline.committed]);
  const existing = baselineTemplates.get(key);
  if (existing !== undefined) return { dir: existing };
  const runtimeDir = process.env.SSOT_RUNTIME_DIR?.trim();
  if (runtimeDir) {
    const hash = new Bun.CryptoHasher("sha256").update(key).digest("hex").slice(0, 16);
    const sharedDir = join(runtimeDir, `tpl-${hash}`);
    if (existsSync(sharedDir)) {
      baselineTemplates.set(key, sharedDir);
      return { dir: sharedDir };
    }
    const tmpDir = join(runtimeDir, `.tpl-${hash}-${process.pid}-${fixtureSeq++}`);
    mkdirSync(tmpDir, { recursive: true });
    cpSync(baseline.design === "example" ? join(HERE, "../references/example/design") : join(HERE, "base"), tmpDir, { recursive: true });
    const failure = applyEdits(tmpDir, baseline.committed);
    if (failure !== null) {
      rmSync(tmpDir, { recursive: true, force: true });
      return { failure };
    }
    for (const args of [["init", "-q"], ["add", "-f", "."], ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "baseline"]]) {
      const r = Bun.spawnSync(["git", "-C", tmpDir, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgSign=false", "-c", "gc.auto=0", "-c", "gc.autoDetach=false", "-c", "maintenance.auto=false", ...args], { env: ISOLATED_GIT_ENV });
      if (r.exitCode !== 0) {
        rmSync(tmpDir, { recursive: true, force: true });
        return { failure: `git ${args.join(" ")}：${r.stderr.toString()}` };
      }
    }
    try {
      renameSync(tmpDir, sharedDir);
    } catch {
      rmSync(tmpDir, { recursive: true, force: true });
    }
    baselineTemplates.set(key, sharedDir);
    return { dir: sharedDir };
  }
  const dir = join(scratchRoot(), `tpl-${baselineTemplates.size}`);
  mkdirSync(dir, { recursive: true });
  cpSync(baseline.design === "example" ? join(HERE, "../references/example/design") : join(HERE, "base"), dir, { recursive: true });
  const failure = applyEdits(dir, baseline.committed);
  if (failure !== null) return { failure };
  for (const args of [["init", "-q"], ["add", "-f", "."], ["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "baseline"]]) {
    const r = Bun.spawnSync(["git", "-C", dir, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgSign=false", "-c", "gc.auto=0", "-c", "gc.autoDetach=false", "-c", "maintenance.auto=false", ...args], { env: ISOLATED_GIT_ENV });
    if (r.exitCode !== 0) return { failure: `git ${args.join(" ")}：${r.stderr.toString()}` };
  }
  baselineTemplates.set(key, dir);
  return { dir };
}

const designSnapshots = new Map<string, ReadonlyMap<string, Buffer>>();

function snapshotDesign(root: string): ReadonlyMap<string, Buffer> {
  const cached = designSnapshots.get(root);
  if (cached !== undefined) return cached;
  const files = new Map<string, Buffer>();
  const walk = (dir: string, prefix: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) walk(abs, rel);
      else if (entry.isFile()) files.set(rel, readFileSync(abs));
    }
  };
  walk(root, "");
  designSnapshots.set(root, files);
  return files;
}

function applyEditsInMemory(files: Map<string, Buffer | string>, edits: readonly Edit[]): string | null {
  for (const e of edits) {
    if (e.find === null) {
      files.set(e.file, e.replace);
      continue;
    }
    const existing = files.get(e.file);
    const text = existing === undefined ? "" : typeof existing === "string" ? existing : existing.toString("utf8");
    if (!text.includes(e.find)) return `改动无法施加：${e.file} 中找不到 ${JSON.stringify(e.find)}`;
    files.set(e.file, text.replace(e.find, e.replace));
  }
  return null;
}

type Prepared =
  | { readonly kind: "ready"; readonly dir: string }
  | { readonly kind: "unapplied"; readonly dir: string; readonly reason: string }
  | { readonly kind: "regenFailed"; readonly dir: string; readonly code: number; readonly out: string };

const GEN_CONCLUSION = /^(generated .+|not generated: \d+ error\(s\))$/;

async function copyWith(id: string, edits: readonly Edit[], regen: boolean, baseline?: Baseline, needsGit = false): Promise<Prepared> {
  const dir = join(scratchRoot(), `fx-${id}-${fixtureSeq++}`);
  mkdirSync(dir, { recursive: true });
  if (baseline && needsGit) {
    const tpl = baselineTemplateDir(baseline);
    if ("failure" in tpl) return { kind: "unapplied", dir, reason: tpl.failure };
    cpSync(tpl.dir, dir, { recursive: true });
    for (const file of baseline.removed) rmSync(join(dir, file));
    const failure = applyEdits(dir, edits);
    if (failure !== null) return { kind: "unapplied", dir, reason: failure };
  } else {
    const srcRoot = baseline?.design === "example" ? join(HERE, "../references/example/design") : join(HERE, "base");
    const files = new Map<string, Buffer | string>(snapshotDesign(srcRoot));
    if (baseline) {
      const baseFail = applyEditsInMemory(files, baseline.committed);
      if (baseFail !== null) return { kind: "unapplied", dir, reason: baseFail };
      for (const file of baseline.removed) files.delete(file);
    }
    const failure = applyEditsInMemory(files, edits);
    if (failure !== null) return { kind: "unapplied", dir, reason: failure };
    const madeDirs = new Set<string>([dir]);
    for (const [rel, content] of files) {
      const path = join(dir, rel);
      const parent = dirname(path);
      if (!madeDirs.has(parent)) {
        mkdirSync(parent, { recursive: true });
        madeDirs.add(parent);
      }
      writeFileSync(path, content);
    }
  }
  if (regen) {
    const g = await runSsot(["gen", dir]);
    if (!GEN_CONCLUSION.test(g.out.trimEnd().split("\n").at(-1) ?? "")) return { kind: "regenFailed", dir, code: g.code, out: g.out };
  }
  return { kind: "ready", dir };
}

function discardDir(dir: string): void {
  void rm(dir, { recursive: true, force: true }).catch(() => {});
}

async function unprepared(copy: Exclude<Prepared, { readonly kind: "ready" }>, id: string, expect: string, title: string, resultsDir: string): Promise<Outcome> {
  switch (copy.kind) {
    case "unapplied":
      return { id, expect, ok: false, line: copy.reason };
    case "regenFailed":
      await writeFile(join(resultsDir, `${id}.txt`), `# ${id}：${title}\n# 期望 ${expect}\n$ ssot gen <copy>（退出 ${copy.code}，没有以结论行结束）\n${copy.out}`);
      return { id, expect, ok: false, line: `regen 的 ssot gen 以 ${copy.code} 退出且没有以结论行结束` };
    default:
      return assertNever(copy);
  }
}

async function mutation(m: FixtureMutation, resultsDir: string): Promise<Outcome> {
  const copy = await copyWith(m.id, m.edits, m.regen, m.baseline, (m.args ?? []).includes("--guard-base"));
  try {
    if (copy.kind !== "ready") return await unprepared(copy, m.id, m.expect, m.description, resultsDir);
    const r = await runSsot(["check", copy.dir, ...(m.args ?? [])]);
    await writeFile(join(resultsDir, `${m.id}.txt`), `# ${m.id}：${m.description}\n# 期望规则 ${m.expect}\n$ ssot check <copy> ${(m.args ?? []).join(" ")}\n${r.out}`);
    const hit = m.expect === "-" ? undefined : hitLine(r.out, m.expect);
    const errorHit = hit?.startsWith("error") === true;
    const missing = (m.outputIncludes ?? []).filter((text) => !r.out.includes(text));
    const unexpected = (m.outputExcludes ?? []).filter((text) => r.out.includes(text));
    const verdict = m.expectPass ? r.code === 0 && !errorHit : r.code !== 0 && hit !== undefined;
    const ok = verdict && missing.length === 0 && unexpected.length === 0;
    const detail = missing.length > 0 || unexpected.length > 0 ? `输出断言失败：缺少 ${JSON.stringify(missing)}；不应出现 ${JSON.stringify(unexpected)}` : null;
    return { id: m.id, expect: m.expect, ok, line: detail ?? hit ?? r.out.trim().split("\n").at(-1) ?? "" };
  } finally {
    discardDir(copy.dir);
  }
}

async function status(c: StatusCase, resultsDir: string): Promise<Outcome> {
  const expect = c.expect === "none" ? "frontier: none" : `${c.expect.skill} ${c.expect.target}`;
  const copy = await copyWith(c.id, c.edits, c.regen);
  try {
    if (copy.kind !== "ready") return await unprepared(copy, c.id, expect, c.description, resultsDir);
    const r = await runSsot(["status", copy.dir]);
    writeFileSync(join(resultsDir, `${c.id}.txt`), `# ${c.id}：${c.description}\n# 期望 ${expect}\n$ ssot status <copy>\n${r.out}`);
    const lines = r.out.trim().split("\n");
    const json = lines.find((l) => l.startsWith("{"));
    const found = json ? (JSON.parse(json) as { skill: string; target: string }) : null;
    const ok =
      r.code === 0 &&
      (c.expect === "none" ? found === null && lines.some((l) => l.startsWith("frontier: none")) : found !== null && found.skill === c.expect.skill && found.target === c.expect.target);
    return { id: c.id, expect, ok, line: json ?? lines.at(-1) ?? "" };
  } finally {
    discardDir(copy.dir);
  }
}

const settled = (id: string, verdict: Verdict, line: (checks: number) => string): Outcome =>
  verdict.ok ? { id, expect: "-", ok: true, line: line(verdict.checks) } : { id, expect: "-", ok: false, line: verdict.line };

export function buildTasks(resultsDir: string): readonly TestTask[] {
  return [
    ...all.map((m) => ({ id: m.id, run: () => mutation(m, resultsDir) })),
    ...statusCases.map((c) => ({ id: c.id, run: () => status(c, resultsDir) })),
    ...theoryStatusCases.map((c) => ({ id: c.id, run: () => status(c, resultsDir) })),
    ...requirementStatusCases.map((c) => ({ id: c.id, run: () => status(c, resultsDir) })),
    ...baseVerifications.map((v) => ({ id: v.id, run: async (): Promise<Outcome> => ({ id: v.id, expect: "-", ...(await v.run()) }) })),
    ...purefnVerifications.map((v) => ({ id: v.id, run: async (): Promise<Outcome> => settled(v.id, await v.run(), v.passed) })),
    {
      id: "req-render-refs",
      run: async (): Promise<Outcome> => {
        try {
          const checks = await verifyRequirementRefsRender();
          return { id: "req-render-refs", expect: "-", ok: true, line: `${checks} 项共用编号识别后 workbench 元素与检视器的需求编号断言通过（PREREQ、XREQ、xreq 不是编号）` };
        } catch (error) {
          return { id: "req-render-refs", expect: "-", ok: false, line: error instanceof Error ? error.message.split("\n")[0]! : String(error) };
        }
      },
    },
    {
      id: "req-recognizer",
      run: async (): Promise<Outcome> => {
        try {
          const checks = verifyRequirementRecognizer();
          return { id: "req-recognizer", expect: "-", ok: true, line: `${checks} 项共用的需求编号识别与前缀剥离断言通过` };
        } catch (error) {
          return { id: "req-recognizer", expect: "-", ok: false, line: error instanceof Error ? error.message.split("\n")[0]! : String(error) };
        }
      },
    },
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
      id: "thex-board",
      run: async (): Promise<Outcome> => settled("thex-board", await verifyTheoryExamples(), (checks) => `${checks} 项理论函数举例的 render 次序、显式结果、隐式多结果、pre 拒绝例、post 排除例、不可枚举原因与 serve 下钻断言通过`),
    },
    ...theoryExamples.map((v) => ({ id: v.id, run: async (): Promise<Outcome> => settled(v.id, await v.run(), v.passed) })),
    ...figures.map((v) => ({ id: v.id, run: async (): Promise<Outcome> => settled(v.id, await v.run(), v.passed) })),
    {
      id: "purefn-differential",
      run: async (): Promise<Outcome> =>
        settled("purefn-differential", await verifyPureFunctionDifferential(), (checks) => `${checks} 次显式函数调用在 VDMJ 与生成的 Quint pure def 上求值相同，VDMJ 求值出错的输入只跳过不比较`),
    },
    {
      id: "purefn-forms",
      run: async (): Promise<Outcome> =>
        settled("purefn-forms", await verifyPureFunctionForms(), (checks) => `${checks} 次显式函数调用在 VDMJ 与生成的 Quint pure def 上求值相同，生成物通过 ssot check`),
    },
    {
      id: "purefn-fallback",
      run: async (): Promise<Outcome> =>
        settled("purefn-fallback", await verifyPureFunctionFallback(), () => "Quint 不接受的 pure def 及其依赖者带着 Quint 报错文本被丢弃为 gen.function，.gen 通过 quint typecheck 与 ssot check，重复 gen 字节相同"),
    },
    {
      id: "purefn-gen-names",
      run: async (): Promise<Outcome> =>
        settled("purefn-gen-names", await verifyGenNames(), () => "生成物里的名字冲突各报一次 gen.names，不随行为文件个数重复，也不再以 compile.quint 重复"),
    },
    {
      id: "structure-projections",
      run: async (): Promise<Outcome> => {
        const checks = verifyStructureProjections();
        return { id: "structure-projections", expect: "-", ok: true, line: `${checks} 项结构投影与渲染次序断言通过` };
      },
    },
    {
      id: "struct-export",
      run: async (): Promise<Outcome> =>
        settled("struct-export", await verifyStructureExport(), (checks) => `${checks} 项连线超限时 render 不导出图片、#owned 两种读法一致断言通过`),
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
      id: "locale-utf8",
      run: async (): Promise<Outcome> => {
        const checks = await verifyLocaleUtf8();
        return { id: "locale-utf8", expect: "-", ok: true, line: `${checks} 项例子 JSON 与 examples 页面在 LC_ALL=C 与 en_US.UTF-8 下逐字节相同、保留 ∉/∈ 与中文且无 ? 替换断言通过` };
      },
    },
    {
      id: "english-page",
      run: async (): Promise<Outcome> => {
        const checks = await verifyEnglishPage();
        return { id: "english-page", expect: "-", ok: true, line: `${checks} 项 --lang en 英文讲解落位与隔离、英文页面叠加、页面中文只来自设计原文与变体英文讲解断言通过` };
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
      id: "views-several",
      run: async (): Promise<Outcome> =>
        settled("views-several", await verifySeveralViews(), (checks) => `${checks} 项同一元素多张视图的进入、父视图与面包屑、检查器与手机卡片入口、图外元素打开所在视图并注明来源、宿主内自有部件的画法、render 关系数断言通过`),
    },
    {
      id: "layers-tiers",
      run: async (): Promise<Outcome> => {
        const checks = await verifyLayersTierBands();
        return { id: "layers-tiers", expect: "-", ok: true, line: `${checks} 项契约分层图各层自上而下排列、互不重叠、没有 import 边的模块也落在自己那一层断言通过` };
      },
    },
    {
      id: "render-layers",
      run: async (): Promise<Outcome> =>
        settled("render-layers", await verifyRenderLayers(), (checks) => `${checks} 项接线或契约编译失败时 buildSite 只跳过出错层且不产评审专用图、render 仅编译 LikeC4 并以 0 导出 C4 图断言通过`),
    },
    {
      id: "trace-story",
      run: async (): Promise<Outcome> =>
        settled("trace-story", await verifyTraceStory(), (checks) => `${checks} 项轨迹图只把一方放入、另一方取出的线画成消息且保留其发送步、一方自有他方只读的状态不算消息、崩溃带按崩溃动作列出清空与保留的线、无关背景步仍折叠、调用参数保留集合与记录的 {}、状态列按所属契约词表译出（静态页、workbench 与 Gherkin）断言通过`),
    },
    {
      id: "cover-safety-render",
      run: async (): Promise<Outcome> =>
        settled("cover-safety-render", await verifyCoverSafetyRender(), (checks) => `${checks} 项定向模拟违反 safety 时 buildSite 画出 trace:flow:violation、接线页与接线总览标为违例且不算到达覆盖目标，全程满足 safety 时照常画覆盖故事板断言通过`),
    },
    {
      id: "eval-classification",
      run: async (): Promise<Outcome> => {
        const checks = await verifyEvalCommand();
        return { id: "eval-classification", expect: "-", ok: true, line: `${checks} 项 eval 表达式错误与契约拒绝区分断言通过` };
      },
    },
    {
      id: "loose-pairing",
      run: async (): Promise<Outcome> => settled("loose-pairing", await verifyLoosePairing(), (checks) => `${checks} 项状态 × 参数配对惰性产出：16807 个状态 × 2401 行参数在 256m 堆里 Vdm loose 与 Vdm examples 照常完成并报出结果`),
    },
    {
      id: "loose-bounds",
      run: async (): Promise<Outcome> => settled("loose-bounds", await verifyLooseBounds(), (checks) => `${checks} 项 spec.loose 每个定义至多一条、枚举超过上限时只报上限内找到的结果且两次 check 输出一致`),
    },
    {
      id: "loose-deadline",
      run: async (): Promise<Outcome> => settled("loose-deadline", await verifyLooseDeadline(), (checks) => `${checks} 项 check --deadline 截止语义未定枚举：报 resource.deadline、以 3 退出、不崩溃`),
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
        return { id: "serve-signals", expect: "-", ok: true, line: `${checks} 项 serve 首次构建与重建中收到 SIGINT/SIGTERM 以 0 退出并回收 quint 进程组与暂存目录断言通过` };
      },
    },
    {
      id: "check-interrupt",
      run: async (): Promise<Outcome> => {
        const checks = await verifyCheckInterrupt();
        return { id: "check-interrupt", expect: "-", ok: true, line: `${checks} 项被 SIGINT/SIGTERM 中断时以 130/143 退出的回收断言通过：check 回收 quint 进程组与临时目录，gen/check/status/eval 回收 VDMJ Java 进程组，render 画到一半时回收暂存目录并留下已列出的 PNG` };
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
      id: "reading-check",
      run: async (): Promise<Outcome> => settled("reading-check", await verifyReadingCheck(), (checks) => `${checks} 项解释的逐解释检查、诊断合并标注、--reading、reading.name、status 解释名与 --base 变体归属断言通过`),
    },
    {
      id: "reading-requirements",
      run: async (): Promise<Outcome> => settled("reading-requirements", await verifyReadingRequirements(), (checks) => `${checks} 项需求编号注释按每个解释检查、requirements.md 共享与路径还原、status 解释名断言通过`),
    },
    {
      id: "reading-commands",
      run: async (): Promise<Outcome> => settled("reading-commands", await verifyReadingCommands(), (checks) => `${checks} 项解释的 gen 变体与清理、eval/gherkin/explain/render --reading 与讲解写回断言通过`),
    },
    {
      id: "reading-merge",
      run: async (): Promise<Outcome> => settled("reading-merge", await verifyReadingMerge(), (checks) => `${checks} 项两个变体里同一位置的相同诊断合并为（全部解释）并列出各自源文件、只在一个变体里的仍分开、汇总计数不重复断言通过`),
    },
    {
      id: "reading-durations",
      run: async (): Promise<Outcome> => settled("reading-durations", await verifyReadingDurations(), (checks) => `${checks} 项只差耗时的 info 行跨解释合并（全部解释）、合并行取各解释最慢的耗时断言通过`),
    },
    {
      id: "reading-status",
      run: async (): Promise<Outcome> => settled("reading-status", await verifyReadingStatus(), (checks) => `${checks} 项 status 把各解释里相同的前沿、没有前沿合并为一条并标注解释，frontier 的 reading 是「全部」或解释名列表断言通过`),
    },
    {
      id: "reading-deadline",
      run: async (): Promise<Outcome> => settled("reading-deadline", await verifyReadingDeadline(), (checks) => `${checks} 项 解释之一超过 --deadline 时 check 以 3 退出并分行报 INCOMPLETE 断言通过`),
    },
    {
      id: "reading-equals",
      run: async (): Promise<Outcome> => settled("reading-equals", await verifyReadingEquals(), (checks) => `${checks} 项 --reading=R 与 --reading R 对 check、status、render、serve、eval、gherkin、explain、changes 等价断言通过`),
    },
    {
      id: "reading-paths",
      run: async (): Promise<Outcome> => settled("reading-paths", await verifyReadingPaths(), (checks) => `${checks} 项消息、explain check 位置（文本与 --json）里的物化路径与相对路径还原为设计里的变体源文件断言通过`),
    },
    {
      id: "reading-links",
      run: async (): Promise<Outcome> => {
        const v = await verifyReadingLinks();
        return { id: "reading-links", expect: "-", ok: v.ok, line: v.line };
      },
    },
    {
      id: "reading-assets",
      run: async (): Promise<Outcome> => {
        const v = await verifyReadingAssets();
        return { id: "reading-assets", expect: "-", ok: v.ok, line: v.line };
      },
    },
    {
      id: "reading-name-clash",
      run: async (): Promise<Outcome> => {
        const v = await verifyReadingNameClash();
        return { id: "reading-name-clash", expect: "-", ok: v.ok, line: v.line };
      },
    },
    {
      id: "design-links",
      run: async (): Promise<Outcome> => settled("design-links", await verifyDesignLinks(), (checks) => `${checks} 项悬空锁文件链接与目录链接不进入契约、理论、行为、讲解的文件清单：gen、check、status、explain check、render、eval、changes 与没有链接的设计一致`),
    },
    {
      id: "structure-links",
      run: async (): Promise<Outcome> => settled("structure-links", await verifyStructureLinks(), (checks) => `${checks} 项 structure/ 里指向目录的链接（回环、设计外目录）不被 LikeC4 读取，指向文件的链接照常读取：gen、check、status、render 与没有链接的设计一致`),
    },
    {
      id: "reading-gen-prune",
      run: async (): Promise<Outcome> => {
        const v = await verifyReadingGenPrune();
        return { id: "reading-gen-prune", expect: "-", ok: v.ok, line: v.line };
      },
    },
    {
      id: "reading-explain-prune",
      run: async (): Promise<Outcome> => {
        const v = await verifyReadingExplainPrune();
        return { id: "reading-explain-prune", expect: "-", ok: v.ok, line: v.line };
      },
    },
    {
      id: "reading-explain-write",
      run: async (): Promise<Outcome> => {
        const v = await verifyReadingExplainWrite();
        return { id: "reading-explain-write", expect: "-", ok: v.ok, line: v.line };
      },
    },
    {
      id: "reading-serve",
      run: async (): Promise<Outcome> => settled("reading-serve", await verifyReadingServe(), (checks) => `${checks} 项 serve --reading 的页面名、源目录监视与重新物化断言通过`),
    },
    {
      id: "model-gen",
      run: async (): Promise<Outcome> => settled("model-gen", await verifyModelGeneration(), (checks) => `${checks} 项导出函数生成 Model_ 类型、签名可达的理论类型降级与不生成条件断言通过`),
    },
    {
      id: "model-composition",
      run: async (): Promise<Outcome> =>
        settled("model-composition", await verifyModelComposition(), (checks) => `${checks} 项模型变量与契约状态变量、Call 变量并存时组合图里模型变量是普通线、不是契约盒子的反馈线断言通过`),
    },
    {
      id: "model-eligibility",
      run: async (): Promise<Outcome> =>
        settled("model-eligibility", await verifyModelEligibility(), (checks) => `${checks} 项模型表类型的生成条件断言通过：小写类型名、内建名、保留字字段、optional 并类型、映射键与同名冲突`),
    },
    {
      id: "model-diamond",
      run: async (): Promise<Outcome> =>
        settled("model-diamond", await verifyModelDiamond(), (checks) => `${checks} 项菱形类型图的生成在时限内完成且模型表类型正确的断言通过`),
    },
    {
      id: "model-quint-names",
      run: async (): Promise<Outcome> =>
        settled("model-quint-names", await verifyQuintNames(), (checks) => `${checks} 项保留字、内建类型名表与安装的 Quint 逐项一致断言通过`),
    },
    {
      id: "implicit-init-status",
      run: async (): Promise<Outcome> =>
        settled("implicit-init-status", await verifyImplicitInitStatus(), (checks) => `${checks} 项 values 与状态 init 应用隐式函数时 status 前沿是带 post_ 改法的 spec.implicit 断言通过`),
    },
    {
      id: "implicit-init-views",
      run: async (): Promise<Outcome> =>
        settled("implicit-init-views", await verifyImplicitInitViews(), (checks) => `${checks} 项 values 与状态 init 应用隐式函数时 render、explain check、gherkin、eval、serve 首次构建报带 post_ 改法的 spec.implicit、不出现 VDMJ 4051 及连带诊断断言通过`),
    },
    {
      id: "changes-classify",
      run: async (): Promise<Outcome> => {
        const checks = await verifyChangesCommand();
        return { id: "changes-classify", expect: "-", ok: true, line: `${checks} 项 ssot changes 定义层改动分类（新增/删除/重划/精化/放宽/等价、QuickCheck 反例、受影响者、--json、编译失败与用法错误）断言通过` };
      },
    },
    {
      id: "changes-unified-rule",
      run: async (): Promise<Outcome> =>
        settled("changes-unified-rule", await verifyChangesUnifiedRule(), (checks) => `${checks} 项§5 统一规则（显式函数视为 post RESULT = 体的隐式函数，四种组合同一条蕴含式）断言通过`),
    },
    {
      id: "changes-invariant-premises",
      run: async (): Promise<Outcome> =>
        settled("changes-invariant-premises", await verifyChangesInvariantPremises(), (checks) => `${checks} 项§5 蕴含式只在新旧类型 inv 都成立的值上判定断言通过`),
    },
    {
      id: "changes-unsampled",
      run: async (): Promise<Outcome> =>
        settled("changes-unsampled", await verifyChangesUnsampled(), (checks) => `${checks} 项§5 抽样取不到任何绑定的条目判重划并写明无法抽样断言通过`),
    },
    {
      id: "changes-boundary-samples",
      run: async (): Promise<Outcome> =>
        settled("changes-boundary-samples", await verifyChangesBoundarySamples(), (checks) => `${checks} 项§5 多字段记录与大阈值的抽样取到法则字面量 ±1 断言通过`),
    },
    {
      id: "changes-token-expansion",
      run: async (): Promise<Outcome> =>
        settled("changes-token-expansion", await verifyChangesTokenExpansion(), (checks) => `${checks} 项§5 类型从 token 展开出结构时，签名文本未变的函数与类型不判重划断言通过`),
    },
    {
      id: "changes-state-init-call",
      run: async (): Promise<Outcome> =>
        settled("changes-state-init-call", await verifyChangesStateInitCall(), (checks) => `${checks} 项§5 状态初值经被调函数改变时判重划断言通过`),
    },
    {
      id: "changes-sampling-marker",
      run: async (): Promise<Outcome> =>
        settled("changes-sampling-marker", await verifyChangesSamplingMarker(), (checks) => `${checks} 项§5 （抽样）只标在没找到反例的那一项断言通过`),
    },
    {
      id: "changes-state-invariant",
      run: async (): Promise<Outcome> =>
        settled("changes-state-invariant", await verifyChangesStateInvariant(), (checks) => `${checks} 项§5 状态 inv 的改动按抽样值上的蕴含式定类断言通过`),
    },
    {
      id: "changes-readings",
      run: async (): Promise<Outcome> => {
        const checks = await verifyChangesReadings();
        return { id: "changes-readings", expect: "-", ok: true, line: `${checks} 项 ssot changes 解释层（消解/放宽解释名、逐解释定义层条目、--reading、--json 解释名、未知解释用法错误）断言通过` };
      },
    },
    {
      id: "code-ref-e2e",
      run: async (): Promise<Outcome> =>
        settled("code-ref-e2e", await verifyCodeRefE2E(), (checks) => `${checks} 项 metadata codeRef 的校验、vocab 豁免、structure.json、SVG 纯净性与中英文检查器端到端断言通过`),
    },
    {
      id: "state-space",
      run: async (): Promise<Outcome> =>
        settled("state-space", await verifyStateSpace(), (checks) => `${checks} 项状态组合分析：互斥、嵌套、标签与载荷、可选字段联动、同键拆表、写入隔离、未写关系、读不懂的 inv 与合法积类型零误报断言通过`),
    },
    {
      id: "exploration-answers",
      run: async (): Promise<Outcome> =>
        settled("exploration-answers", await verifyExplorationAnswers(), (checks) => `${checks} 项取值推演回答：全部试完、无一满足前提、到时间只试一部分、到时间未试完一个与反例的计数，以及候选满足前提、只读字段前后不变、结果可复现断言通过`),
    },
    {
      id: "spec-limits-e2e",
      run: async (): Promise<Outcome> =>
        settled("spec-limits-e2e", await verifySpecLimitsE2E(), (checks) => `${checks} 项 spec.arity、模型错误阻止推演、超预算义务只试一部分的 gen/check/status/缓存与页面呈现端到端断言通过`),
    },
    {
      id: "dead-action-e2e",
      run: async (): Promise<Outcome> =>
        settled("dead-action-e2e", await verifyDeadActionE2E(), (checks) => `${checks} 项 behavior.dead-action 死动作拦截、status 路由、可达修复、单动作别名与局部/上游不叠报端到端断言通过`),
    },
    {
      id: "nonlocal-read-e2e",
      run: async (): Promise<Outcome> =>
        settled("nonlocal-read-e2e", await verifyNonlocalReadE2E(), (checks) => `${checks} 项 behavior.nonlocal-read 越界读取警告、已调用契约跨步读取与恒等传递不误报、precisification 标注端到端断言通过`),
    },
    {
      id: "precisification-family",
      run: async (): Promise<Outcome> =>
        settled("precisification-family", await verifyPrecisificationFamily(), (checks) => `${checks} 项 precisification 重复变体、缺共用文件与笛卡尔积警告及合法多候选零警告端到端断言通过`),
    },
    {
      id: "external-host-e2e",
      run: async (): Promise<Outcome> =>
        settled("external-host-e2e", await verifyExternalHostE2E(), (checks) => `${checks} 项外部宿主展开、跨宿主视图落到部件、外部记法与图例、只有服务调用关系时仍拒绝展开端到端断言通过`),
    },
    {
      id: "manuals",
      run: async (): Promise<Outcome> =>
        settled("manuals", await verifyManuals(), (checks) => `${checks} 项 SSoT 手册结构、术语、排版与源码规则对齐断言通过`),
    },
    {
      id: "vdmj-api",
      run: async (): Promise<Outcome> => {
        const checks = await vdmjApiChecks();
        writeFileSync(join(resultsDir, "vdmj-api.txt"), checks.map((c) => `${c.ok ? "ok  " : "FAIL"} ${c.id} ${c.line}`).join("\n"));
        const bad = checks.filter((c) => !c.ok);
        return { id: "vdmj-api", expect: "-", ok: checks.length > 0 && bad.length === 0, line: bad.length > 0 ? bad.map((c) => `${c.id}: ${c.line}`).join("；") : `${checks.length} 项 VDMJ 内部接口可用` };
      },
    },
    ...surfaceCases.map((c) => ({ id: c.id, run: async (): Promise<Outcome> => settled(c.id, await c.run(), c.passed) })),
    ...patchCases.map((c) => ({ id: c.id, run: async (): Promise<Outcome> => settled(c.id, await c.run(), c.passed) })),
    ...nativeReaderCases.map((c) => ({ id: c.id, run: async (): Promise<Outcome> => settled(c.id, await c.run(), c.passed) })),
  ];
}
