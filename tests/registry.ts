import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { type Edit, type Mutation, mutations as core } from "./mutations";
import { type StatusCase, statusCases } from "./status";
import { cases as contractBody } from "./cases/contract-body";
import { mutations as replay, verifyCoverSafetyRender } from "./cases/replay";
import { mutations as initial } from "./cases/initial";
import { mutations as attribution } from "./cases/attribution";
import { fixtureGitNow, scratchRoot } from "./git-scratch";
import { mutations as base, verifications as baseVerifications } from "./cases/base";
import { mutations as deadline } from "./cases/deadline";
import { mutations as concepts } from "./cases/concepts";
import { mutations as participantAnchor } from "./cases/participant-anchor";
import { mutations as hints, verifyProjections as verifyHintProjections } from "./cases/hints";
import { mutations as structure, verifyStructureExport, verifyStructureProjections, verifyViewSizeWaiverServe } from "./cases/structure";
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
import { verifyExplainNames } from "./cases/explain-names";
import { verifyGherkinLayer } from "./cases/gherkin";
import { verifyEvalCommand } from "./cases/eval";
import { verifyHotspotsCommand } from "./cases/hotspots";
import { verifyServeStartup, verifyServeViewer } from "./cases/serve";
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
import { verifySimulationTraces } from "./cases/simulation-traces";
import { verifyExternalHostE2E } from "./cases/external-host";
import type { Verdict } from "./verdict";
import { verifications as theoryExamples, verifyTheoryExamples } from "./cases/theory-examples";
import { verifications as figures } from "./cases/figures";
import { verifyChangesCommand, verifyChangesReadings } from "./cases/changes";
import { verifyChangesBoundarySamples, verifyChangesConceptRelations, verifyChangesInvariantPremises, verifyChangesSamplingMarker, verifyChangesStateInitCall, verifyChangesStateInvariant, verifyChangesTokenExpansion, verifyChangesUnifiedRule, verifyChangesUnsampled } from "./cases/changes-rule";
import { mutations as purefn, verifications as purefnVerifications, verifyGenNames, verifyPureFunctionDifferential, verifyPureFunctionFallback, verifyPureFunctionForms } from "./cases/purefn";
import { surfaceCases } from "./cases/changes-surface";
import { patchCases } from "./cases/patch";
import { nativeReaderCases } from "./cases/native-reader";
import { verifyRelease } from "./cases/release";
import { verifyManuals } from "./cases/manuals";
import { verifyInstaller } from "./cases/installer";
import { verifyLocaleUtf8 } from "./cases/locale";
import { verifyEnglishPage } from "./cases/english";
import { verifyTraceStory } from "./cases/trace-story";
import { runSsot } from "./cli-exec";
import { assertNever } from "../cli/src/diag";

const HERE = import.meta.dirname;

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

const all: readonly FixtureMutation[] = [...core, ...contractBody, ...replay, ...initial, ...attribution, ...deadline, ...hints, ...concepts, ...participantAnchor, ...structure, ...codeRef, ...witnessError, ...base, ...theory, ...requirements, ...model, ...loose, ...specLimits, ...illegalStates, ...purefn, ...readingLinks];

function hitLine(out: string, rule: string): string | undefined {
  return out.split("\n").find((l) => /^(error|warning|info) \[/.test(l) && l.includes(`/${rule}]`));
}

function applyEdits(dir: string, edits: readonly Edit[]): string | null {
  for (const e of edits) {
    const path = join(dir, e.file);
    const text = e.find === null ? "" : readFileSync(path, "utf8");
    if (e.find !== null && !text.includes(e.find)) return `failed to apply edit: ${JSON.stringify(e.find)} not found in ${e.file}`;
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
    const hash = createHash("sha256").update(key).digest("hex").slice(0, 16);
    const sharedDir = join(runtimeDir, `tpl-${hash}`);
    if (existsSync(sharedDir)) {
      baselineTemplates.set(key, sharedDir);
      return { dir: sharedDir };
    }
    const tmpDir = join(runtimeDir, `.tpl-${hash}-${process.pid}-${fixtureSeq++}`);
    mkdirSync(tmpDir, { recursive: true });
    cpSync(baseline.design === "example" ? join(HERE, "../skills/ssot/references/example/design") : join(HERE, "base"), tmpDir, { recursive: true });
    const failure = applyEdits(tmpDir, baseline.committed);
    if (failure !== null) {
      rmSync(tmpDir, { recursive: true, force: true });
      return { failure };
    }
    for (const args of [["init", "-q"], ["add", "-f", "."], ["commit", "-qm", "baseline"]]) {
      const r = fixtureGitNow(tmpDir, args);
      if (r.code !== 0) {
        rmSync(tmpDir, { recursive: true, force: true });
        return { failure: `git ${args.join(" ")}: ${r.stderr}` };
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
  cpSync(baseline.design === "example" ? join(HERE, "../skills/ssot/references/example/design") : join(HERE, "base"), dir, { recursive: true });
  const failure = applyEdits(dir, baseline.committed);
  if (failure !== null) return { failure };
  for (const args of [["init", "-q"], ["add", "-f", "."], ["commit", "-qm", "baseline"]]) {
    const r = fixtureGitNow(dir, args);
    if (r.code !== 0) return { failure: `git ${args.join(" ")}: ${r.stderr}` };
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
    if (!text.includes(e.find)) return `failed to apply edit: ${JSON.stringify(e.find)} not found in ${e.file}`;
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
    const srcRoot = baseline?.design === "example" ? join(HERE, "../skills/ssot/references/example/design") : join(HERE, "base");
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
      await writeFile(join(resultsDir, `${id}.txt`), `# ${id}: ${title}\n# expect ${expect}\n$ ssot gen <copy> (exit ${copy.code}, missing conclusion line)\n${copy.out}`);
      return { id, expect, ok: false, line: `regen ssot gen exited ${copy.code} without a conclusion line` };
    default:
      return assertNever(copy);
  }
}

async function mutation(m: FixtureMutation, resultsDir: string): Promise<Outcome> {
  const copy = await copyWith(m.id, m.edits, m.regen, m.baseline, (m.args ?? []).includes("--guard-base"));
  try {
    if (copy.kind !== "ready") return await unprepared(copy, m.id, m.expect, m.description, resultsDir);
    const r = await runSsot(["check", copy.dir, ...(m.args ?? [])]);
    await writeFile(join(resultsDir, `${m.id}.txt`), `# ${m.id}: ${m.description}\n# expect rule ${m.expect}\n$ ssot check <copy> ${(m.args ?? []).join(" ")}\n${r.out}`);
    const hit = m.expect === "-" ? undefined : hitLine(r.out, m.expect);
    const errorHit = hit?.startsWith("error") === true;
    const missing = (m.outputIncludes ?? []).filter((text) => !r.out.includes(text));
    const unexpected = (m.outputExcludes ?? []).filter((text) => r.out.includes(text));
    const verdict = m.expectPass ? r.code === 0 && !errorHit : r.code !== 0 && hit !== undefined;
    const ok = verdict && missing.length === 0 && unexpected.length === 0;
    const detail = missing.length > 0 || unexpected.length > 0 ? `output assertion failed: missing ${JSON.stringify(missing)}; unexpected ${JSON.stringify(unexpected)}` : null;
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
    writeFileSync(join(resultsDir, `${c.id}.txt`), `# ${c.id}: ${c.description}\n# expect ${expect}\n$ ssot status <copy>\n${r.out}`);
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
          return { id: "req-render-refs", expect: "-", ok: true, line: `${checks} workbench element and inspector requirement ID assertions passed (excluding PREREQ/XREQ/xreq)` };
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
          return { id: "req-recognizer", expect: "-", ok: true, line: `${checks} shared requirement ID recognition and prefix stripping assertions passed` };
        } catch (error) {
          return { id: "req-recognizer", expect: "-", ok: false, line: error instanceof Error ? error.message.split("\n")[0]! : String(error) };
        }
      },
    },
    {
      id: "theory-runtime",
      run: async (): Promise<Outcome> => {
        const checks = await verifyTheoryRuntime();
        return { id: "theory-runtime", expect: "-", ok: true, line: `${checks} theory-layer Vdm.java projection, recursive skip, struct-read coercion, FuncInstantiation, on-demand lowering, and eval assertions passed` };
      },
    },
    {
      id: "theory-explain",
      run: async (): Promise<Outcome> => {
        const checks = await verifyTheoryExplain();
        return { id: "theory-explain", expect: "-", ok: true, line: `${checks} theory-layer explain check/write/prune, typeParams hash invalidation, and orphan cleanup assertions passed` };
      },
    },
    {
      id: "theory-render",
      run: async (): Promise<Outcome> => {
        const checks = await verifyTheoryRender();
        return { id: "theory-render", expect: "-", ok: true, line: `${checks} theory-layer render/site/workbench-model/viewer and non-theory A/B assertions passed` };
      },
    },
    {
      id: "thex-board",
      run: async (): Promise<Outcome> => settled("thex-board", await verifyTheoryExamples(), (checks) => `${checks} theory function examples render order, explicit/implicit outcomes, pre refusals, post wrongs, unenumerable reasons, and serve drill-down assertions passed`),
    },
    ...theoryExamples.map((v) => ({ id: v.id, run: async (): Promise<Outcome> => settled(v.id, await v.run(), v.passed) })),
    ...figures.map((v) => ({ id: v.id, run: async (): Promise<Outcome> => settled(v.id, await v.run(), v.passed) })),
    {
      id: "purefn-differential",
      run: async (): Promise<Outcome> =>
        settled("purefn-differential", await verifyPureFunctionDifferential(), (checks) => `${checks} explicit function calls evaluated identically in VDMJ and generated Quint pure def`),
    },
    {
      id: "purefn-forms",
      run: async (): Promise<Outcome> =>
        settled("purefn-forms", await verifyPureFunctionForms(), (checks) => `${checks} explicit function calls evaluated identically in VDMJ and generated Quint pure def and passed ssot check`),
    },
    {
      id: "purefn-fallback",
      run: async (): Promise<Outcome> =>
        settled("purefn-fallback", await verifyPureFunctionFallback(), () => "unlowered pure defs and dependents dropped as gen.function with Quint error text; .gen passes quint typecheck and ssot check deterministically"),
    },
    {
      id: "purefn-gen-names",
      run: async (): Promise<Outcome> =>
        settled("purefn-gen-names", await verifyGenNames(), () => "generated name collisions each report gen.names once without multiplying across behavior files or duplicating as compile.quint"),
    },
    {
      id: "hints-projections",
      run: async (): Promise<Outcome> => {
        const checks = verifyHintProjections();
        return { id: "hints-projections", expect: "-", ok: true, line: `${checks} hint and contract.body projection assertions passed` };
      },
    },
    {
      id: "structure-projections",
      run: async (): Promise<Outcome> => {
        const checks = verifyStructureProjections();
        return { id: "structure-projections", expect: "-", ok: true, line: `${checks} structure projection and render-order assertions passed` };
      },
    },
    {
      id: "struct-export",
      run: async (): Promise<Outcome> =>
        settled("struct-export", await verifyStructureExport(), (checks) => `${checks} relation-limit export refusal and #owned equivalence assertions passed`),
    },
    {
      id: "struct-view-size-serve",
      run: async (): Promise<Outcome> =>
        settled("struct-view-size-serve", await verifyViewSizeWaiverServe(), (checks) => `${checks} serve rebuild assertions on view-size waiver add, edit, and removal passed`),
    },
    {
      id: "explain",
      run: async (): Promise<Outcome> => {
        const checks = await verifyExplainLayer();
        return { id: "explain", expect: "-", ok: true, line: `${checks} explain overlay check, write, prune, jargon firewall, and glossary overlay assertions passed` };
      },
    },
    {
      id: "explain-names",
      run: async (): Promise<Outcome> => {
        const checks = await verifyExplainNames();
        return { id: "explain-names", expect: "-", ok: true, line: `${checks} same-concept business-name conflict, exemption, language and precisification isolation, and known-name listing assertions passed` };
      },
    },
    {
      id: "gherkin",
      run: async (): Promise<Outcome> => {
        const checks = await verifyGherkinLayer();
        return { id: "gherkin", expect: "-", ok: true, line: `${checks} Gherkin derivation/authoring, hash invalidation, plain parser, CLI export, and interactive view assertions passed` };
      },
    },
    {
      id: "locale-utf8",
      run: async (): Promise<Outcome> => {
        const checks = await verifyLocaleUtf8();
        return { id: "locale-utf8", expect: "-", ok: true, line: `${checks} examples JSON and page byte-identity under LC_ALL=C vs en_US.UTF-8 with UTF-8 preservation assertions passed` };
      },
    },
    {
      id: "english-page",
      run: async (): Promise<Outcome> => {
        const checks = await verifyEnglishPage();
        return { id: "english-page", expect: "-", ok: true, line: `${checks} --lang en overlay isolation, default locale detection, English page rendering, and variant overlay assertions passed` };
      },
    },
    {
      id: "render-projections",
      run: async (): Promise<Outcome> => {
        const checks = await verifyRenderProjections();
        return { id: "render-projections", expect: "-", ok: true, line: `${checks} C4, contract layers, and composition diagram projection assertions passed` };
      },
    },
    {
      id: "views-several",
      run: async (): Promise<Outcome> =>
        settled("views-several", await verifySeveralViews(), (checks) => `${checks} multi-view element entry, parent/breadcrumb navigation, inspector/mobile cards, external-host parts, and render edge-count assertions passed`),
    },
    {
      id: "layers-tiers",
      run: async (): Promise<Outcome> => {
        const checks = await verifyLayersTierBands();
        return { id: "layers-tiers", expect: "-", ok: true, line: `${checks} contract layers tier ordering, non-overlap, and isolated-module placement assertions passed` };
      },
    },
    {
      id: "render-layers",
      run: async (): Promise<Outcome> =>
        settled("render-layers", await verifyRenderLayers(), (checks) => `${checks} partial-failure buildSite layer skipping and LikeC4-only render export assertions passed`),
    },
    {
      id: "trace-story",
      run: async (): Promise<Outcome> =>
        settled("trace-story", await verifyTraceStory(), (checks) => `${checks} trace message-routing, crash-band, folding, parameter formatting, and glossary translation assertions passed`),
    },
    {
      id: "cover-safety-render",
      run: async (): Promise<Outcome> =>
        settled("cover-safety-render", await verifyCoverSafetyRender(), (checks) => `${checks} directed safety-violation trace rendering and witness coverage status assertions passed`),
    },
    {
      id: "eval-classification",
      run: async (): Promise<Outcome> => {
        const checks = await verifyEvalCommand();
        return { id: "eval-classification", expect: "-", ok: true, line: `${checks} eval expression error vs contract refusal classification assertions passed` };
      },
    },
    {
      id: "loose-pairing",
      run: async (): Promise<Outcome> => settled("loose-pairing", await verifyLoosePairing(), (checks) => `${checks} lazy state x arg pairing assertions passed within 256m heap`),
    },
    {
      id: "loose-bounds",
      run: async (): Promise<Outcome> => settled("loose-bounds", await verifyLooseBounds(), (checks) => `${checks} spec.loose per-definition cap, bounded enumeration, and determinism assertions passed`),
    },
    {
      id: "loose-deadline",
      run: async (): Promise<Outcome> => settled("loose-deadline", await verifyLooseDeadline(), (checks) => `${checks} check --deadline loose-enumeration timeout (resource.deadline, exit 3) assertions passed`),
    },
    {
      id: "hotspots-analysis",
      run: async (): Promise<Outcome> => {
        const checks = await verifyHotspotsCommand();
        return { id: "hotspots-analysis", expect: "-", ok: true, line: `${checks} hotspot files, co-change pairs, commit, and issue lookup assertions passed` };
      },
    },
    {
      id: "serve-viewer",
      run: async (): Promise<Outcome> => {
        const checks = await verifyServeViewer();
        return { id: "serve-viewer", expect: "-", ok: true, line: `${checks} ssot serve interactive drill-down, back/breadcrumbs, reload, hot-reload, and build-failure assertions passed` };
      },
    },
    {
      id: "serve-startup",
      run: async (): Promise<Outcome> => {
        const checks = await verifyServeStartup();
        return { id: "serve-startup", expect: "-", ok: true, line: `${checks} ssot serve first-build progress, failure, recovery, and page retention assertions passed` };
      },
    },
    {
      id: "cli-usage",
      run: async (): Promise<Outcome> => {
        const checks = await verifyCliUsage();
        return { id: "cli-usage", expect: "-", ok: true, line: `${checks} CLI argument validation and exit code 2 assertions passed` };
      },
    },
    {
      id: "probe-module-name",
      run: async (): Promise<Outcome> => {
        const checks = await verifyProbeModuleName();
        return { id: "probe-module-name", expect: "-", ok: true, line: `${checks} property evaluation error module-name assertions passed` };
      },
    },
    {
      id: "serve-signals",
      run: async (): Promise<Outcome> => {
        const checks = await verifyServeSignals();
        return { id: "serve-signals", expect: "-", ok: true, line: `${checks} ssot serve SIGINT/SIGTERM clean exit 0, quint process-group cleanup, and staging cleanup assertions passed` };
      },
    },
    {
      id: "check-interrupt",
      run: async (): Promise<Outcome> => {
        const checks = await verifyCheckInterrupt();
        return { id: "check-interrupt", expect: "-", ok: true, line: `${checks} SIGINT/SIGTERM 130/143 exit and process-group/staging cleanup assertions passed across check, gen, status, eval, and render` };
      },
    },
    {
      id: "interrupt-zombie-group",
      run: async (): Promise<Outcome> => {
        const checks = await verifyZombieGroupInterrupt();
        return { id: "interrupt-zombie-group", expect: "-", ok: true, line: `${checks} zombie quint process-group SIGINT exit 130 and cleanup assertions passed` };
      },
    },
    {
      id: "stage-cleanup",
      run: async (): Promise<Outcome> => {
        const checks = await verifyStageCleanup();
        return { id: "stage-cleanup", expect: "-", ok: true, line: `${checks} check/status/base temp directory cleanup and failure trace retention assertions passed` };
      },
    },
    {
      id: "reading-check",
      run: async (): Promise<Outcome> => settled("reading-check", await verifyReadingCheck(), (checks) => `${checks} per-precisification check, diagnostic merging, --precisification, status, and --guard-base attribution assertions passed`),
    },
    {
      id: "reading-requirements",
      run: async (): Promise<Outcome> => settled("reading-requirements", await verifyReadingRequirements(), (checks) => `${checks} per-precisification requirement annotation, shared requirements.md path restoration, and status assertions passed`),
    },
    {
      id: "reading-commands",
      run: async (): Promise<Outcome> => settled("reading-commands", await verifyReadingCommands(), (checks) => `${checks} precisification gen/prune and eval/gherkin/explain/render --precisification write-back assertions passed`),
    },
    {
      id: "reading-merge",
      run: async (): Promise<Outcome> => settled("reading-merge", await verifyReadingMerge(), (checks) => `${checks} cross-precisification diagnostic merging, source listing, and deduplicated totals assertions passed`),
    },
    {
      id: "reading-durations",
      run: async (): Promise<Outcome> => settled("reading-durations", await verifyReadingDurations(), (checks) => `${checks} cross-precisification info line duration-stripping merge and max-duration assertions passed`),
    },
    {
      id: "reading-status",
      run: async (): Promise<Outcome> => settled("reading-status", await verifyReadingStatus(), (checks) => `${checks} cross-precisification status frontier merging and precisification annotation assertions passed`),
    },
    {
      id: "reading-deadline",
      run: async (): Promise<Outcome> => settled("reading-deadline", await verifyReadingDeadline(), (checks) => `${checks} single-precisification --deadline exit 3 and INCOMPLETE reporting assertions passed`),
    },
    {
      id: "reading-equals",
      run: async (): Promise<Outcome> => settled("reading-equals", await verifyReadingEquals(), (checks) => `${checks} --precisification=R vs --precisification R equivalence assertions passed across all commands`),
    },
    {
      id: "reading-paths",
      run: async (): Promise<Outcome> => settled("reading-paths", await verifyReadingPaths(), (checks) => `${checks} materialized path restoration to variant source files across diagnostics and explain check assertions passed`),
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
      run: async (): Promise<Outcome> => settled("design-links", await verifyDesignLinks(), (checks) => `${checks} dangling and directory symlink exclusion assertions passed across gen, check, status, explain, render, eval, and changes`),
    },
    {
      id: "structure-links",
      run: async (): Promise<Outcome> => settled("structure-links", await verifyStructureLinks(), (checks) => `${checks} structure/ directory-symlink exclusion and file-symlink inclusion assertions passed`),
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
      run: async (): Promise<Outcome> => settled("reading-serve", await verifyReadingServe(), (checks) => `${checks} serve --precisification page slug, source watching, and rematerialization assertions passed`),
    },
    {
      id: "model-gen",
      run: async (): Promise<Outcome> => settled("model-gen", await verifyModelGeneration(), (checks) => `${checks} exported function FnGraph_ generation, reachable theory lowering, and exclusion assertions passed`),
    },
    {
      id: "model-composition",
      run: async (): Promise<Outcome> =>
        settled("model-composition", await verifyModelComposition(), (checks) => `${checks} function-graph variable vs contract state variable and Call variable composition assertions passed`),
    },
    {
      id: "model-eligibility",
      run: async (): Promise<Outcome> =>
        settled("model-eligibility", await verifyModelEligibility(), (checks) => `${checks} FnGraph_ eligibility assertions passed (lowercase types, builtins, reserved fields, optional unions, map keys, collisions)`),
    },
    {
      id: "model-diamond",
      run: async (): Promise<Outcome> =>
        settled("model-diamond", await verifyModelDiamond(), (checks) => `${checks} diamond type-graph lowering latency and FnGraph_ correctness assertions passed`),
    },
    {
      id: "model-quint-names",
      run: async (): Promise<Outcome> =>
        settled("model-quint-names", await verifyQuintNames(), (checks) => `${checks} Quint reserved-word and built-in type-name parity assertions passed`),
    },
    {
      id: "implicit-init-status",
      run: async (): Promise<Outcome> =>
        settled("implicit-init-status", await verifyImplicitInitStatus(), (checks) => `${checks} spec.implicit frontier with post_ rewrite guidance assertions passed for values and state init`),
    },
    {
      id: "implicit-init-views",
      run: async (): Promise<Outcome> =>
        settled("implicit-init-views", await verifyImplicitInitViews(), (checks) => `${checks} spec.implicit reporting without VDMJ 4051 cascade assertions passed across render, explain, gherkin, eval, and serve`),
    },
    {
      id: "changes-classify",
      run: async (): Promise<Outcome> => {
        const checks = await verifyChangesCommand();
        return { id: "changes-classify", expect: "-", ok: true, line: `${checks} ssot changes refinement classification, QuickCheck counterexamples, downstream impact, --json, and error assertions passed` };
      },
    },
    {
      id: "changes-unified-rule",
      run: async (): Promise<Outcome> =>
        settled("changes-unified-rule", await verifyChangesUnifiedRule(), (checks) => `${checks} unified explicit/implicit refinement implication rule assertions passed`),
    },
    {
      id: "changes-invariant-premises",
      run: async (): Promise<Outcome> =>
        settled("changes-invariant-premises", await verifyChangesInvariantPremises(), (checks) => `${checks} invariant-premise filtering assertions passed`),
    },
    {
      id: "changes-unsampled",
      run: async (): Promise<Outcome> =>
        settled("changes-unsampled", await verifyChangesUnsampled(), (checks) => `${checks} unsampled binding breaking-classification assertions passed`),
    },
    {
      id: "changes-boundary-samples",
      run: async (): Promise<Outcome> =>
        settled("changes-boundary-samples", await verifyChangesBoundarySamples(), (checks) => `${checks} multi-field record and threshold +-1 boundary sampling assertions passed`),
    },
    {
      id: "changes-concept-relations",
      run: async (): Promise<Outcome> =>
        settled("changes-concept-relations", await verifyChangesConceptRelations(), (checks) => `${checks} concept relation annotation change assertions passed`),
    },
    {
      id: "changes-token-expansion",
      run: async (): Promise<Outcome> =>
        settled("changes-token-expansion", await verifyChangesTokenExpansion(), (checks) => `${checks} token-to-structure expansion non-breaking classification assertions passed`),
    },
    {
      id: "changes-state-init-call",
      run: async (): Promise<Outcome> =>
        settled("changes-state-init-call", await verifyChangesStateInitCall(), (checks) => `${checks} callee-induced state-init change breaking classification assertions passed`),
    },
    {
      id: "changes-sampling-marker",
      run: async (): Promise<Outcome> =>
        settled("changes-sampling-marker", await verifyChangesSamplingMarker(), (checks) => `${checks} sampled-equivalent marker placement assertions passed`),
    },
    {
      id: "changes-state-invariant",
      run: async (): Promise<Outcome> =>
        settled("changes-state-invariant", await verifyChangesStateInvariant(), (checks) => `${checks} state invariant refinement classification assertions passed`),
    },
    {
      id: "changes-readings",
      run: async (): Promise<Outcome> => {
        const checks = await verifyChangesReadings();
        return { id: "changes-readings", expect: "-", ok: true, line: `${checks} ssot changes precisification resolution, per-precisification diff, --precisification, --json, and usage error assertions passed` };
      },
    },
    {
      id: "code-ref-e2e",
      run: async (): Promise<Outcome> =>
        settled("code-ref-e2e", await verifyCodeRefE2E(), (checks) => `${checks} metadata codeRef validation, vocab exemption, structure.json, SVG purity, and bilingual inspector E2E assertions passed`),
    },
    {
      id: "state-space",
      run: async (): Promise<Outcome> =>
        settled("state-space", await verifyStateSpace(), (checks) => `${checks} state-space product analysis and zero false-positive assertions passed`),
    },
    {
      id: "exploration-answers",
      run: async (): Promise<Outcome> =>
        settled("exploration-answers", await verifyExplorationAnswers(), (checks) => `${checks} bounded exploration outcomes, counts, read-only frame checks, and reproducibility assertions passed`),
    },
    {
      id: "spec-limits-e2e",
      run: async (): Promise<Outcome> =>
        settled("spec-limits-e2e", await verifySpecLimitsE2E(), (checks) => `${checks} spec.arity, model-error gating, partial obligation exploration, cache, and workbench E2E assertions passed`),
    },
    {
      id: "dead-action-e2e",
      run: async (): Promise<Outcome> =>
        settled("dead-action-e2e", await verifyDeadActionE2E(), (checks) => `${checks} behavior.dead-action detection, status routing, reachability fix, alias, and non-cascading E2E assertions passed`),
    },
    {
      id: "nonlocal-read-e2e",
      run: async (): Promise<Outcome> =>
        settled("nonlocal-read-e2e", await verifyNonlocalReadE2E(), (checks) => `${checks} behavior.nonlocal-read warning, false-positive guard, and precisification annotation E2E assertions passed`),
    },
    {
      id: "precisification-family",
      run: async (): Promise<Outcome> =>
        settled("precisification-family", await verifyPrecisificationFamily(), (checks) => `${checks} precisification duplicate variant, missing shared file, Cartesian-product warning, and valid multi-choice E2E assertions passed`),
    },
    {
      id: "simulation-traces",
      run: async (): Promise<Outcome> =>
        settled("simulation-traces", await verifySimulationTraces(), (checks) => `${checks} bounded evaluator output, trace deduplication, sharded determinism, and violation readability E2E assertions passed`),
    },
    {
      id: "external-host-e2e",
      run: async (): Promise<Outcome> =>
        settled("external-host-e2e", await verifyExternalHostE2E(), (checks) => `${checks} external host expansion, cross-host part views, external notation/legend, and call-only rejection E2E assertions passed`),
    },
    {
      id: "manuals",
      run: async (): Promise<Outcome> =>
        settled("manuals", await verifyManuals(), (checks) => `${checks} SSoT skill manual structure, terminology, width budget, and source-rule alignment assertions passed`),
    },
    {
      id: "installer",
      run: async (): Promise<Outcome> =>
        settled("installer", await verifyInstaller(), (checks) => `${checks} zero-arg installer (package.json contract, locale auto-detection, npx, piped install.sh, standalone ssot setup, legacy cleanup, agent links, arg rejection, PATH shadowing) assertions passed`),
    },
    {
      id: "release",
      run: async (): Promise<Outcome> =>
        settled("release", await verifyRelease(), (checks) => `${checks} automated semver release, changelog section restoration, and release-notes assertions passed`),
    },
    ...surfaceCases.map((c) => ({ id: c.id, run: async (): Promise<Outcome> => settled(c.id, await c.run(), c.passed) })),
    ...patchCases.map((c) => ({ id: c.id, run: async (): Promise<Outcome> => settled(c.id, await c.run(), c.passed) })),
    ...nativeReaderCases.map((c) => ({ id: c.id, run: async (): Promise<Outcome> => settled(c.id, await c.run(), c.passed) })),
  ];
}
