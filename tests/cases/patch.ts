import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { applyPatch } from "../../cli/src/patch/apply";
import type { DiffPlan } from "../../cli/src/patch/command";
import { diffFilePath, readDiffFile } from "../../cli/src/patch/file";
import { modelUnits } from "../../cli/src/patch/units";
import { buildSite } from "../../cli/src/site";
import {
  type PatchViewMode,
  type SvgSceneInput,
  sceneDrawing,
  sceneSvgExporterJs,
  serializeSceneSvg,
} from "../../cli/src/viewer/static-scene";
import type { SceneEdge, SpatialScene } from "../../cli/src/viewer/types";
import { runSsot } from "../cli-exec";
import { fixtureGitNow, scratchDir } from "../git-scratch";
import { type Check, guarded, type Verdict, type VerifyCase } from "../verdict";
import { git, put } from "./changes-rule";

const MODEL = (after: boolean): string => `specification {
  element actor { notation 'Person' style { shape person } }
  element system { notation 'Software System' }
  element container { notation 'Container' }
  element store { notation 'Container: Data Store' style { shape storage } }
  element component { notation 'Component' }
  tag contract
  tag business
  tag external
}

model {
  user = actor 'User'

  shop = system 'Shop' {
    description '下单'

    api = container 'API' {
      description '受理订单'
      router = component 'Router' {
        description '分发请求'
        metadata {
          group 'Entry'
        }
      }
      pricing = component 'Pricing' {
        description '${after ? "计算价格与折扣" : "计算价格"}'
        metadata {
          group 'Entry'
        }
      }
      ${after ? "audit = component 'Audit' {\n        description '记录审计'\n      }" : "notifier = component 'Notifier' {\n        description '发送通知'\n      }"}
      router -> pricing '算价'
      ${after ? "router -> audit '审计'" : "router -> notifier '通知'"}
    }
    orders = store 'Orders' {
      description '订单事实'
    }${after ? "" : `
    batch = container 'Batch' {
      #business
      description '夜间批处理'
      job = component 'Job' {
        description '对账'
      }
      sweep = component 'Sweep' {
        description '清理'
      }
      job -> sweep '交给'
    }`}
    api.router -> orders '写订单'
  }

  user -> shop.api.router '下单'
}

views {
  view index {
    include *
  }
  view shopLayer of shop {
    include *
  }
  view apiView of shop.api {
    include *
  }${after ? "" : `
  view batchView of shop.batch {
    include *
  }`}
}
`;

const THEORY = (after: boolean, limit = after ? 20 : 10): string => `module money
exports
  values
    LIMIT : nat${after ? ";\n    EXTRA_LIMIT : nat" : ""};
  functions
    double : nat -> nat;
    triple : nat -> nat${after ? ";\n    half : nat -> nat" : ""}
definitions
values
  LIMIT : nat = ${limit};${after ? "\n  EXTRA_LIMIT : nat = 50;" : ""}
functions
  double : nat -> nat
  double(n) == n + n;

  triple : nat -> nat
  triple(n) == ${after ? "n * 3 + 1" : "n + n + n"};${after ? "\n\n  half : nat -> nat\n  half(n) == n div 2;" : ""}
end money
`;

const files = (after: boolean) => ({ "structure/model.c4": MODEL(after), "theory/money.vdmsl": THEORY(after) });

interface Box {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const overlaps = (a: Box, b: Box): boolean => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

const touches = (box: Box, p: { readonly x: number; readonly y: number }): boolean =>
  p.x >= box.x - 2 && p.x <= box.x + box.width + 2 && p.y >= box.y - 2 && p.y <= box.y + box.height + 2;

function checkGeometry(ok: Check, scene: SpatialScene, label: string): void {
  for (const [i, a] of scene.nodes.entries()) {
    for (const b of scene.nodes.slice(i + 1)) ok(!overlaps(a, b), `${label}: cards ${a.id} and ${b.id} overlap`);
  }
  const boxes = new Map<string, Box>([...scene.frames, ...scene.nodes].map((b) => [b.id, b]));
  for (const e of scene.edges) {
    const source = boxes.get(e.source), target = boxes.get(e.target);
    ok(source !== undefined && target !== undefined, `${label}: endpoints exist for edge ${e.source}->${e.target}`);
    ok(e.points.length >= 2 && touches(source!, e.points[0]!) && touches(target!, e.points.at(-1)!), `${label}: edge ${e.source}->${e.target} starts/ends at cards ${JSON.stringify(e.points)}`);
  }
}

const edgeOf = (scene: SpatialScene, source: string, target: string): SceneEdge | undefined => scene.edges.find((e) => e.source === source && e.target === target);

async function verifyDiffCommand(): Promise<Verdict> {
  return guarded(async (ok) => {
    const wiringBefore = modelUnits("wiring", {
      module: "flow",
      tracks: [
        { title: "旧路径标题", steps: [{ id: "stepA" }] },
        { title: "异常处理", steps: [{ id: "stepB" }] },
      ],
    });
    const wiringRenamed = modelUnits("wiring", {
      module: "flow",
      tracks: [
        { title: "改名后的路径标题", steps: [{ id: "stepA" }] },
        { title: "故障恢复", steps: [{ id: "stepB" }] },
      ],
    });
    const beforeTrackIds = wiringBefore.filter((u) => u.id.startsWith("track:")).map((u) => u.id);
    const renamedTrackIds = wiringRenamed.filter((u) => u.id.startsWith("track:")).map((u) => u.id);
    ok(beforeTrackIds.join(",") === "track:1,track:2", `wiring tracks use stable ordinal IDs: ${beforeTrackIds.join(",")}`);
    ok(renamedTrackIds.join(",") === "track:1,track:2", `renaming human titles keeps track IDs stable: ${renamedTrackIds.join(",")}`);
    const contractUnits = modelUnits("contract", {
      module: "money",
      values: [{ name: "LIMIT", value: "10" }],
      operations: [{ name: "double" }],
    });
    const contractUnitIds = contractUnits.map((u) => u.id);
    ok(
      contractUnitIds.includes("value:LIMIT") && !contractUnitIds.some((id) => id.startsWith("val:")),
      `VDM value unit IDs use value:<name>: ${contractUnitIds.join(",")}`,
    );

    const repo = scratchDir("ssot-diff-");
    try {
      const design = join(repo, "design");
      git(repo, ["init", "-q"]);
      put(design, files(false));
      git(repo, ["add", "-A"]);
      git(repo, ["commit", "-qm", "base"]);
      const baseSha = fixtureGitNow(repo, ["rev-parse", "HEAD"]).stdout.trim();
      put(design, files(true));
      git(repo, ["add", "-A"]);
      git(repo, ["commit", "-qm", "change"]);
      const headSha = fixtureGitNow(repo, ["rev-parse", "HEAD"]).stdout.trim();

      const planRes = await runSsot(["diff", design, "--lang", "zh", "--base", baseSha, "--plan", "--json"]);
      ok(planRes.code === 0, `diff --plan --json exits 0: ${planRes.out}`);
      const plan = JSON.parse(planRes.stdout) as DiffPlan;
      ok(plan.base === baseSha && plan.head === headSha, `plan outputs base/head: ${plan.base} -> ${plan.head}`);
      ok(Object.keys(plan.diagrams).sort().join(",") === "apiView,batchView,examples:money,shopLayer,theory:money", `plan lists all changed diagrams: ${Object.keys(plan.diagrams).join(",")}`);
      ok(plan.diagrams["apiView"]?.changed.includes("node:shop.api.pricing"), `apiView changed includes pricing: ${JSON.stringify(plan.diagrams["apiView"])}`);
      ok(plan.diagrams["apiView"]?.removed.includes("node:shop.api.notifier") && plan.diagrams["apiView"]?.added.includes("node:shop.api.audit"), "apiView removed/added distinguishes removed vs added");
      ok(plan.diagrams["theory:money"]?.added.includes("op:half") && plan.diagrams["theory:money"]?.added.includes("value:EXTRA_LIMIT") && plan.diagrams["theory:money"]?.changed.includes("op:triple"), `theory:money includes op:half, value:EXTRA_LIMIT, and op:triple: ${JSON.stringify(plan.diagrams["theory:money"])}`);

      const planHuman = await runSsot(["diff", design, "--lang", "zh", "--base", baseSha, "--plan"]);
      ok(planHuman.code === 0 && planHuman.out.includes("apiView"), `diff --plan text mode exits 0: ${planHuman.out}`);

      const empty = await runSsot(["diff", design, "--lang", "zh", "--base", baseSha, "--stdin"], { stdin: "{}" });
      ok(empty.code === 1, `empty manifest exits 1: ${empty.out}`);
      for (const line of [
        "diagram apiView: unit node:shop.api.pricing was changed but is missing from changed",
        "diagram apiView: unit node:shop.api.notifier was removed but is missing from removed",
        "diagram apiView: unit edge:shop.api.router->shop.api.audit was added but is missing from added",
        "diagram batchView: unit node:shop.batch.job was removed but is missing from removed",
        "diagram theory:money: unit op:triple was changed but is missing from changed",
        "diagram theory:money: unit op:half was added but is missing from added",
      ]) ok(empty.out.includes(line), `empty manifest lists '${line}': ${empty.out}`);
      ok(!empty.out.includes("node:shop.api.router "), `unchanged router is not listed: ${empty.out}`);
      ok(!existsSync(diffFilePath(design, "zh")), "mismatched manifest does not write diff.json");

      const legacyKeys = await runSsot(["diff", design, "--lang", "zh", "--base", baseSha, "--stdin"], {
        stdin: JSON.stringify({ apiView: { remove: ["node:shop.api.notifier"], add: ["node:shop.api.audit"] } }),
      });
      ok(legacyKeys.code === 2, `legacy remove/add keys are rejected: ${legacyKeys.out}`);

      const overlap = await runSsot(["diff", design, "--lang", "zh", "--base", baseSha, "--stdin"], {
        stdin: JSON.stringify({
          ...plan.diagrams,
          apiView: {
            removed: [...plan.diagrams["apiView"]!.removed, "node:shop.api.pricing"],
            added: [...plan.diagrams["apiView"]!.added, "node:shop.api.pricing"],
            changed: [],
          },
        }),
      });
      ok(overlap.code === 2 && overlap.out.includes("changed"), `overlapping tri-state lists are rejected: ${overlap.out}`);

      const wrong = await runSsot(["diff", design, "--lang", "zh", "--base", baseSha, "--stdin"], {
        stdin: JSON.stringify({
          ...plan.diagrams,
          apiView: {
            removed: [...plan.diagrams["apiView"]!.removed, "node:shop.api.router"],
            added: [...plan.diagrams["apiView"]!.added, "node:shop.api.ghost"],
            changed: plan.diagrams["apiView"]!.changed,
          },
        }),
      });
      ok(wrong.code === 1, `extra units exit 1: ${wrong.out}`);
      ok(wrong.out.includes("added unit node:shop.api.ghost does not exist after"), `reports nonexistent after unit: ${wrong.out}`);
      ok(wrong.out.includes("node:shop.api.router"), `reports unchanged unit listed in removed: ${wrong.out}`);

      writeFileSync(join(design, "theory", "money.vdmsl"), THEORY(true).replace("n div 2", "n div 4"));
      const planWhileDirty = await runSsot(["diff", design, "--lang", "zh", "--base", baseSha, "--plan", "--json"]);
      ok(planWhileDirty.code === 0, `--plan still compares base vs HEAD on dirty worktree: ${planWhileDirty.out}`);
      const dirty = await runSsot(["diff", design, "--lang", "zh", "--base", baseSha, "--stdin"], { stdin: JSON.stringify(plan.diagrams) });
      ok(dirty.code === 2 && dirty.out.includes("uncommitted") && dirty.out.includes("theory/money.vdmsl"), `refuses write on dirty worktree: ${dirty.out}`);
      git(repo, ["checkout", "--", "."]);

      const badBase = await runSsot(["diff", design, "--lang", "zh", "--base", "no-such-rev", "--stdin"], { stdin: JSON.stringify(plan.diagrams) });
      ok(badBase.code === 2 && badBase.out.includes("not a commit in this repository"), `invalid --base exits 2: ${badBase.out}`);

      const written = await runSsot(["diff", design, "--lang", "zh", "--base", baseSha, "--stdin"], { stdin: JSON.stringify(plan.diagrams) });
      ok(written.code === 0, `matching manifest writes diff snapshot: ${written.out}`);
      const path = diffFilePath(design, "zh");
      ok(existsSync(path) && !existsSync(join(design, "explain", "patch.json")), "output writes to design/diff/diff.json rather than explain/patch.json");
      const raw = JSON.parse(readFileSync(path, "utf8")) as {
        version: number;
        base: string;
        head: string;
        diagrams: Record<string, { removed: string[]; added: string[]; changed: string[]; before: Record<string, { projection: { description: string } }> }>;
      };
      ok(raw.version === 4 && raw.base === baseSha && raw.head === headSha, `diff snapshot records version and base/head: ${raw.version} ${raw.base}`);
      ok(Object.keys(raw.diagrams).sort().join(",") === "apiView,batchView,examples:money,shopLayer,theory:money", `diff snapshot contains only listed diagrams: ${Object.keys(raw.diagrams)}`);
      ok(raw.diagrams["apiView"]!.before["node:shop.api.pricing"]!.projection.description === "计算价格", "changed unit stores prior content in before");

      const again = await runSsot(["diff", design, "--lang", "zh", "--base", baseSha, "--stdin"], { stdin: JSON.stringify(plan.diagrams) });
      ok(again.code === 0, `diff.json itself does not count as uncommitted: ${again.out}`);

      const enLocaleEnv = { SSOT_LANG: "", LC_ALL: "en_US.UTF-8", LC_MESSAGES: "", LANG: "", LANGUAGE: "" };
      const enPlanRes = await runSsot(["diff", design, "--base", baseSha, "--plan", "--json"], { env: enLocaleEnv });
      ok(enPlanRes.code === 0, `default-locale en diff --plan exits 0: ${enPlanRes.out}`);
      const enPlan = JSON.parse(enPlanRes.stdout) as DiffPlan;
      const enWritten = await runSsot(["diff", design, "--base", baseSha, "--stdin"], { stdin: JSON.stringify(enPlan.diagrams), env: enLocaleEnv });
      ok(enWritten.code === 0 && existsSync(diffFilePath(design, "en")), `LC_ALL=en_US.UTF-8 writes diff snapshot under diff/en/: ${enWritten.out}`);
      const enCleared = await runSsot(["diff", design, "--clear"], { env: enLocaleEnv });
      ok(enCleared.code === 0 && !existsSync(diffFilePath(design, "en")), `LC_ALL=en_US.UTF-8 --clear removes diff/en/diff.json: ${enCleared.out}`);

      const site = await buildSite(join(design, "structure"), "zh");
      if (site.kind !== "ok") throw new Error(`buildSite failed: ${JSON.stringify(site.diagnostics)}`);
      const applied = await applyPatch(site.diagrams, site.workbench, readDiffFile(design, "zh"), "zh");
      const state = applied.patch;
      ok(state !== null && state.kind === "ok", `diff snapshot is valid: ${JSON.stringify(state)}`);
      if (state === null || state.kind !== "ok") return;

      const api = applied.diagrams.find((d) => d.id === "apiView")?.scene;
      ok(api != null, "apiView has merged scene");
      if (api == null) return;
      const before = api.nodes.find((n) => n.id === "shop.api.pricing~before");
      const after = api.nodes.find((n) => n.id === "shop.api.pricing");
      ok(before?.patch === "removed" && after?.patch === "added", `changed unit pricing splits into before and after cards: ${JSON.stringify(api.nodes.map((n) => [n.id, n.patch]))}`);
      ok(before !== undefined && after !== undefined && before.y === after.y && before.x + before.width < after.x, "before and after cards sit side-by-side with before on left");
      ok(api.nodes.find((n) => n.id === "shop.api.notifier")?.patch === "removed", "removed notifier is marked removed");
      ok(api.nodes.find((n) => n.id === "shop.api.audit")?.patch === "added", "added audit is marked added");
      ok(api.nodes.find((n) => n.id === "shop.api.router")?.patch === null, "unchanged router has null patch");
      ok(edgeOf(api, "shop.api.router", "shop.api.notifier")?.patch === "removed", "removed edge is marked removed");
      ok(edgeOf(api, "shop.api.router", "shop.api.audit")?.patch === "added", "added edge is marked added");
      ok(edgeOf(api, "shop.api.router", "shop.api.pricing~before")?.patch === "before" && edgeOf(api, "shop.api.router", "shop.api.pricing")?.patch === "after", "unchanged edge to changed card duplicates for before and after");
      ok(api.groups.find((g) => g.name === "Entry")?.patch === null, "group present on both sides has null patch");
      checkGeometry(ok, api, "apiView");

      const layer = applied.diagrams.find((d) => d.id === "shopLayer")?.scene;
      ok(layer?.nodes.find((n) => n.id === "shop.batch")?.patch === "removed", "removed batch in shopLayer is marked removed");
      if (layer != null) checkGeometry(ok, layer, "shopLayer");

      const ghost = applied.diagrams.find((d) => d.id === "batchView");
      ok(ghost !== undefined && state.diagrams["batchView"]?.missing === "after", "removed batchView stays on page marked missing after");
      ok(state.diagrams["apiView"]?.missing === null, "apiView present on both sides has null missing");
      ok(ghost?.scene != null && ghost.scene.nodes.length > 0 && ghost.scene.nodes.every((n) => n.patch === "removed"), "all batchView nodes are marked removed");
      if (ghost?.scene != null) {
        const ghostFrame = ghost.scene.frames.find((f) => f.id === "shop.batch");
        ok(ghostFrame?.tintIndex === 0 && ghostFrame.patch === "removed", "tagged boundary frame keeps tintIndex and removed mark");
        const exportedGhost = sceneDrawing(
          { id: ghost.id, kind: "view", c4Level: ghost.c4Level ?? null, title: ghost.title, description: ghost.description, scene: ghost.scene },
          "zh",
        );
        ok(
          exportedGhost.frames.some((f) => f.patch === "removed" && f.patchTag === "修改前") && exportedGhost.cards.every((c) => c.patch === "removed" && c.patchTag === "修改前"),
          `exported batchView marks frames and cards as 修改前: ${JSON.stringify([...exportedGhost.frames, ...exportedGhost.cards].map((f) => [f.title, f.patch, f.patchTag]))}`,
        );
        const browserExport = new Function(`${sceneSvgExporterJs("zh")}\nreturn exportSceneSvg;`)() as (
          d: SvgSceneInput,
          mode: PatchViewMode | null,
        ) => string;
        const svgInput: SvgSceneInput = { id: ghost.id, kind: "view", title: ghost.title, description: ghost.description, scene: ghost.scene };
        const bothSvg = browserExport(svgInput, "both");
        ok(
          ghost.scene.nodes.some((n) => n.title === "Job") &&
            bothSvg.includes("Job") &&
            bothSvg.includes('fill="#fdf4ff" stroke="#a21caf"') &&
            !bothSvg.includes('fill="#f4f0fb"') &&
            bothSvg === serializeSceneSvg(svgInput, "zh", "both"),
          "batchView browser exportSceneSvg matches serializeSceneSvg with before-side frame palette",
        );
        ok(!browserExport(svgInput, "after").includes("Job"), "after mode exportSceneSvg filters out removed units");
      }

      const models = state.diagrams["theory:money"]?.models;
      ok(models != null, "theory:money has before/after/both page models");
      if (models != null) {
        const text = (m: unknown): string => JSON.stringify(m);
        ok(!text(models.before).includes('"name":"half"') && text(models.after).includes('"name":"half"'), "before lacks half and after includes half");
        ok(text(models.both).includes('"patch":"removed"') && text(models.both).includes('"patch":"added"'), "both model marks removed and added units");
      }

      writeFileSync(join(design, "structure", "model.c4"), MODEL(true).replace("分发请求", "分发全部请求"));
      const moved = await buildSite(join(design, "structure"), "zh");
      if (moved.kind !== "ok") throw new Error(`buildSite failed: ${JSON.stringify(moved.diagnostics)}`);
      const stale = await applyPatch(moved.diagrams, moved.workbench, readDiffFile(design, "zh"), "zh");
      ok(stale.patch?.kind === "stale" && stale.diagrams === moved.diagrams, `further design edit marks diff snapshot stale and shows current design: ${JSON.stringify(stale.patch)}`);
      git(repo, ["checkout", "--", "."]);

      writeFileSync(path, "{\"version\": 2}");
      const broken = await applyPatch(site.diagrams, site.workbench, readDiffFile(design, "zh"), "zh");
      ok(broken.patch?.kind === "invalid", `corrupted diff snapshot is marked invalid: ${JSON.stringify(broken.patch)}`);

      const misuse = await runSsot(["diff", design, "--lang", "zh", "--clear", "--base", baseSha]);
      ok(misuse.code === 2 && misuse.out.includes("usage error:"), `--clear with --base is a usage error: ${misuse.out}`);
      const cleared = await runSsot(["diff", design, "--lang", "zh", "--clear"]);
      ok(cleared.code === 0 && !existsSync(path), `--clear removes diff snapshot: ${cleared.out}`);

      rmSync(join(design, "theory", "money.vdmsl"));
      put(design, {
        "theory/money@strict.vdmsl": THEORY(false, 10),
        "theory/money@loose.vdmsl": THEORY(false, 50),
      });
      git(repo, ["add", "-A"]);
      git(repo, ["commit", "-qm", "prec-base"]);
      const precBase = fixtureGitNow(repo, ["rev-parse", "HEAD"]).stdout.trim();
      put(design, {
        "theory/money@strict.vdmsl": THEORY(true, 15),
        "theory/money@loose.vdmsl": THEORY(false, 50),
      });
      git(repo, ["add", "-A"]);
      git(repo, ["commit", "-qm", "prec-change"]);

      const precPlanRes = await runSsot(["diff", design, "--lang", "zh", "--base", precBase, "--precisification", "strict", "--plan", "--json"]);
      ok(precPlanRes.code === 0, `diff --precisification --plan --json exits 0: ${precPlanRes.out}`);
      const precPlan = JSON.parse(precPlanRes.stdout) as DiffPlan;
      ok(precPlan.diagrams["theory:money"]?.added.includes("op:half"), `strict precisification plan includes op:half: ${JSON.stringify(precPlan.diagrams)}`);

      const precWritten = await runSsot(["diff", design, "--lang", "zh", "--base", precBase, "--precisification", "strict", "--stdin"], {
        stdin: JSON.stringify(precPlan.diagrams),
      });
      const precPath = diffFilePath(design, "zh", "strict");
      ok(precWritten.code === 0 && existsSync(precPath), `diff --precisification strict writes diff@strict.json: ${precWritten.out}`);
      ok(readDiffFile(design, "zh", "strict").kind === "ok", "readDiffFile reads diff@strict.json");

      const precCleared = await runSsot(["diff", design, "--lang", "zh", "--clear", "--precisification", "strict"]);
      ok(precCleared.code === 0 && !existsSync(precPath), `diff --clear --precisification strict removes diff@strict.json: ${precCleared.out}`);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
}

export const patchCases: readonly VerifyCase[] = [
  {
    id: "explain-patch",
    passed: (checks) => `${checks} ssot diff --plan, tri-state validation, diff/ persistence, locale default, --precisification, stable tracks, merged geometry, and stale/invalid assertions passed`,
    run: verifyDiffCommand,
  },
];
