import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { applyPatch } from "../../scripts/src/patch/apply";
import type { DiffPlan } from "../../scripts/src/patch/command";
import { diffFilePath, readDiffFile } from "../../scripts/src/patch/file";
import { modelUnits } from "../../scripts/src/patch/units";
import { buildSite } from "../../scripts/src/site";
import {
  type PatchViewMode,
  type SvgSceneInput,
  sceneDrawing,
  sceneSvgExporterJs,
  serializeSceneSvg,
} from "../../scripts/src/viewer/static-scene";
import type { SceneEdge, SpatialScene } from "../../scripts/src/viewer/types";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";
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
    for (const b of scene.nodes.slice(i + 1)) ok(!overlaps(a, b), `${label}：卡片 ${a.id} 与 ${b.id} 重叠`);
  }
  const boxes = new Map<string, Box>([...scene.frames, ...scene.nodes].map((b) => [b.id, b]));
  for (const e of scene.edges) {
    const source = boxes.get(e.source), target = boxes.get(e.target);
    ok(source !== undefined && target !== undefined, `${label}：边 ${e.source}->${e.target} 的端点卡片存在`);
    ok(e.points.length >= 2 && touches(source!, e.points[0]!) && touches(target!, e.points.at(-1)!), `${label}：边 ${e.source}->${e.target} 起止于对应卡片 ${JSON.stringify(e.points)}`);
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
    ok(beforeTrackIds.join(",") === "track:1,track:2", `行为路径单元使用稳定序号 ID：${beforeTrackIds.join(",")}`);
    ok(renamedTrackIds.join(",") === "track:1,track:2", `修改人类标题不改变路径单元 ID：${renamedTrackIds.join(",")}`);
    const contractUnits = modelUnits("contract", {
      module: "money",
      values: [{ name: "LIMIT", value: "10" }],
      operations: [{ name: "double" }],
    });
    const contractUnitIds = contractUnits.map((u) => u.id);
    ok(
      contractUnitIds.includes("value:LIMIT") && !contractUnitIds.some((id) => id.startsWith("val:")),
      `VDM 常量单元 ID 统一为 value:<name>：${contractUnitIds.join(",")}`,
    );

    const repo = scratchDir("ssot-diff-");
    try {
      const design = join(repo, "design");
      git(repo, ["init", "-q"]);
      put(design, files(false));
      git(repo, ["add", "-A"]);
      git(repo, ["commit", "-qm", "base"]);
      const baseSha = Bun.spawnSync(["git", "-C", repo, "rev-parse", "HEAD"]).stdout.toString().trim();
      put(design, files(true));
      git(repo, ["add", "-A"]);
      git(repo, ["commit", "-qm", "change"]);
      const headSha = Bun.spawnSync(["git", "-C", repo, "rev-parse", "HEAD"]).stdout.toString().trim();

      const planRes = await runSsot(["diff", design, "--base", baseSha, "--plan", "--json"]);
      ok(planRes.code === 0, `diff --plan --json 以 0 退出：${planRes.out}`);
      const plan = JSON.parse(planRes.stdout) as DiffPlan;
      ok(plan.base === baseSha && plan.head === headSha, `plan 输出 base/head：${plan.base} -> ${plan.head}`);
      ok(Object.keys(plan.diagrams).sort().join(",") === "apiView,batchView,examples:money,shopLayer,theory:money", `plan 列出全部变动图：${Object.keys(plan.diagrams).join(",")}`);
      ok(plan.diagrams["apiView"]?.changed.includes("node:shop.api.pricing"), `apiView changed 含 pricing：${JSON.stringify(plan.diagrams["apiView"])}`);
      ok(plan.diagrams["apiView"]?.removed.includes("node:shop.api.notifier") && plan.diagrams["apiView"]?.added.includes("node:shop.api.audit"), "apiView removed/added 精确区分删除与新增");
      ok(plan.diagrams["theory:money"]?.added.includes("op:half") && plan.diagrams["theory:money"]?.added.includes("value:EXTRA_LIMIT") && plan.diagrams["theory:money"]?.changed.includes("op:triple"), `theory:money 含 op:half、value:EXTRA_LIMIT 与 op:triple：${JSON.stringify(plan.diagrams["theory:money"])}`);

      const planHuman = await runSsot(["diff", design, "--base", baseSha, "--plan"]);
      ok(planHuman.code === 0 && planHuman.out.includes("apiView"), `diff --plan 文本模式以 0 退出：${planHuman.out}`);

      const empty = await runSsot(["diff", design, "--base", baseSha, "--stdin"], { stdin: "{}" });
      ok(empty.code === 1, `空输入以 1 退出：${empty.out}`);
      for (const line of [
        "图 apiView：单元 node:shop.api.pricing 已改动，未列入 changed",
        "图 apiView：单元 node:shop.api.notifier 已删除，未列入 removed",
        "图 apiView：单元 edge:shop.api.router->shop.api.audit 是新增的，未列入 added",
        "图 batchView：单元 node:shop.batch.job 已删除，未列入 removed",
        "图 theory:money：单元 op:triple 已改动，未列入 changed",
        "图 theory:money：单元 op:half 是新增的，未列入 added",
      ]) ok(empty.out.includes(line), `空输入列出「${line}」：${empty.out}`);
      ok(!empty.out.includes("node:shop.api.router "), `未改动的 router 不被列出：${empty.out}`);
      ok(!existsSync(diffFilePath(design, "zh")), "不一致时不写 diff.json");

      const legacyKeys = await runSsot(["diff", design, "--base", baseSha, "--stdin"], {
        stdin: JSON.stringify({ apiView: { remove: ["node:shop.api.notifier"], add: ["node:shop.api.audit"] } }),
      });
      ok(legacyKeys.code === 2, `旧 remove/add 键被拒绝：${legacyKeys.out}`);

      const overlap = await runSsot(["diff", design, "--base", baseSha, "--stdin"], {
        stdin: JSON.stringify({
          ...plan.diagrams,
          apiView: {
            removed: [...plan.diagrams["apiView"]!.removed, "node:shop.api.pricing"],
            added: [...plan.diagrams["apiView"]!.added, "node:shop.api.pricing"],
            changed: [],
          },
        }),
      });
      ok(overlap.code === 2 && overlap.out.includes("changed"), `三态重叠被互斥校验拒绝：${overlap.out}`);

      const wrong = await runSsot(["diff", design, "--base", baseSha, "--stdin"], {
        stdin: JSON.stringify({
          ...plan.diagrams,
          apiView: {
            removed: [...plan.diagrams["apiView"]!.removed, "node:shop.api.router"],
            added: [...plan.diagrams["apiView"]!.added, "node:shop.api.ghost"],
            changed: plan.diagrams["apiView"]!.changed,
          },
        }),
      });
      ok(wrong.code === 1, `多列单元以 1 退出：${wrong.out}`);
      ok(wrong.out.includes("added 的单元 node:shop.api.ghost 在修改后不存在"), `指出修改后不存在的单元：${wrong.out}`);
      ok(wrong.out.includes("node:shop.api.router"), `指出未改动却列入 removed 的单元：${wrong.out}`);

      writeFileSync(join(design, "theory", "money.vdmsl"), THEORY(true).replace("n div 2", "n div 4"));
      const planWhileDirty = await runSsot(["diff", design, "--base", baseSha, "--plan", "--json"]);
      ok(planWhileDirty.code === 0, `工作区未提交时 --plan 仍直接对比 base 与 HEAD：${planWhileDirty.out}`);
      const dirty = await runSsot(["diff", design, "--base", baseSha, "--stdin"], { stdin: JSON.stringify(plan.diagrams) });
      ok(dirty.code === 2 && dirty.out.includes("未提交") && dirty.out.includes("theory/money.vdmsl"), `有未提交改动时拒绝写入：${dirty.out}`);
      git(repo, ["checkout", "--", "."]);

      const badBase = await runSsot(["diff", design, "--base", "no-such-rev", "--stdin"], { stdin: JSON.stringify(plan.diagrams) });
      ok(badBase.code === 2 && badBase.out.includes("不是这个仓库里的提交"), `--base 无效时以 2 退出：${badBase.out}`);

      const written = await runSsot(["diff", design, "--base", baseSha, "--stdin"], { stdin: JSON.stringify(plan.diagrams) });
      ok(written.code === 0, `一致时写入差异快照：${written.out}`);
      const path = diffFilePath(design, "zh");
      ok(existsSync(path) && !existsSync(join(design, "explain", "patch.json")), "产物写入 design/diff/diff.json 而非 explain/patch.json");
      const raw = JSON.parse(readFileSync(path, "utf8")) as {
        version: number;
        base: string;
        head: string;
        diagrams: Record<string, { removed: string[]; added: string[]; changed: string[]; before: Record<string, { projection: { description: string } }> }>;
      };
      ok(raw.version === 4 && raw.base === baseSha && raw.head === headSha, `差异快照记录版本与 base/head：${raw.version} ${raw.base}`);
      ok(Object.keys(raw.diagrams).sort().join(",") === "apiView,batchView,examples:money,shopLayer,theory:money", `差异快照只含列出的图：${Object.keys(raw.diagrams)}`);
      ok(raw.diagrams["apiView"]!.before["node:shop.api.pricing"]!.projection.description === "计算价格", "changed 单元在 before 保存改动前的完整内容");

      const again = await runSsot(["diff", design, "--base", baseSha, "--stdin"], { stdin: JSON.stringify(plan.diagrams) });
      ok(again.code === 0, `diff.json 本身不算未提交改动：${again.out}`);

      const site = await buildSite(join(design, "structure"), "zh");
      if (site.kind !== "ok") throw new Error(`buildSite 失败：${JSON.stringify(site.diagnostics)}`);
      const applied = await applyPatch(site.diagrams, site.workbench, readDiffFile(design, "zh"), "zh");
      const state = applied.patch;
      ok(state !== null && state.kind === "ok", `差异快照可用：${JSON.stringify(state)}`);
      if (state === null || state.kind !== "ok") return;

      const api = applied.diagrams.find((d) => d.id === "apiView")?.scene;
      ok(api != null, "apiView 有合并场景");
      if (api == null) return;
      const before = api.nodes.find((n) => n.id === "shop.api.pricing~before");
      const after = api.nodes.find((n) => n.id === "shop.api.pricing");
      ok(before?.patch === "removed" && after?.patch === "added", `changed 单元 pricing 映射为修改前与修改后两张卡：${JSON.stringify(api.nodes.map((n) => [n.id, n.patch]))}`);
      ok(before !== undefined && after !== undefined && before.y === after.y && before.x + before.width < after.x, "两张卡同一行并排，修改前在左");
      ok(api.nodes.find((n) => n.id === "shop.api.notifier")?.patch === "removed", "删除的 notifier 标修改前");
      ok(api.nodes.find((n) => n.id === "shop.api.audit")?.patch === "added", "新增的 audit 标修改后");
      ok(api.nodes.find((n) => n.id === "shop.api.router")?.patch === null, "未改动的 router 不标注");
      ok(edgeOf(api, "shop.api.router", "shop.api.notifier")?.patch === "removed", "删除的边标修改前");
      ok(edgeOf(api, "shop.api.router", "shop.api.audit")?.patch === "added", "新增的边标修改后");
      ok(edgeOf(api, "shop.api.router", "shop.api.pricing~before")?.patch === "before" && edgeOf(api, "shop.api.router", "shop.api.pricing")?.patch === "after", "连到被替换卡片的未改动边在两侧各有一份");
      ok(api.groups.find((g) => g.name === "Entry")?.patch === null, "两侧都有的分组不标注");
      checkGeometry(ok, api, "apiView");

      const layer = applied.diagrams.find((d) => d.id === "shopLayer")?.scene;
      ok(layer?.nodes.find((n) => n.id === "shop.batch")?.patch === "removed", "shopLayer 删除的 batch 标修改前");
      if (layer != null) checkGeometry(ok, layer, "shopLayer");

      const ghost = applied.diagrams.find((d) => d.id === "batchView");
      ok(ghost !== undefined && state.diagrams["batchView"]?.missing === "after", "整张删除的 batchView 仍在页面上，标明修改后没有");
      ok(state.diagrams["apiView"]?.missing === null, "两侧都有的 apiView 不标缺失");
      ok(ghost?.scene != null && ghost.scene.nodes.length > 0 && ghost.scene.nodes.every((n) => n.patch === "removed"), "batchView 的单元都标修改前");
      if (ghost?.scene != null) {
        const ghostFrame = ghost.scene.frames.find((f) => f.id === "shop.batch");
        ok(ghostFrame?.tintIndex === 0 && ghostFrame.patch === "removed", "带标签的边界框在删除补丁中保留 tintIndex 与 removed 标记");
        const exportedGhost = sceneDrawing(
          { id: ghost.id, kind: "view", c4Level: ghost.c4Level ?? null, title: ghost.title, description: ghost.description, scene: ghost.scene },
          "zh",
        );
        ok(
          exportedGhost.frames.some((f) => f.patch === "removed" && f.patchTag === "修改前") && exportedGhost.cards.every((c) => c.patch === "removed" && c.patchTag === "修改前"),
          `导出图把 batchView 的边界框与卡片都标为修改前：${JSON.stringify([...exportedGhost.frames, ...exportedGhost.cards].map((f) => [f.title, f.patch, f.patchTag]))}`,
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
          "batchView 通过真实浏览器 exportSceneSvg 导出修改前框体与配色，且与 serializeSceneSvg 完全一致",
        );
        ok(!browserExport(svgInput, "after").includes("Job"), "after 模式下浏览器 exportSceneSvg 过滤已删除单元");
      }

      const models = state.diagrams["theory:money"]?.models;
      ok(models != null, "theory:money 有三种模式的页面模型");
      if (models != null) {
        const text = (m: unknown): string => JSON.stringify(m);
        ok(!text(models.before).includes('"name":"half"') && text(models.after).includes('"name":"half"'), "修改前没有 half，修改后有");
        ok(text(models.both).includes('"patch":"removed"') && text(models.both).includes('"patch":"added"'), "对照模型给单元标修改前与修改后");
      }

      writeFileSync(join(design, "structure", "model.c4"), MODEL(true).replace("分发请求", "分发全部请求"));
      const moved = await buildSite(join(design, "structure"), "zh");
      if (moved.kind !== "ok") throw new Error(`buildSite 失败：${JSON.stringify(moved.diagnostics)}`);
      const stale = await applyPatch(moved.diagrams, moved.workbench, readDiffFile(design, "zh"), "zh");
      ok(stale.patch?.kind === "stale" && stale.diagrams === moved.diagrams, `设计再改后差异快照过期，只显示当前设计：${JSON.stringify(stale.patch)}`);
      git(repo, ["checkout", "--", "."]);

      writeFileSync(path, "{\"version\": 2}");
      const broken = await applyPatch(site.diagrams, site.workbench, readDiffFile(design, "zh"), "zh");
      ok(broken.patch?.kind === "invalid", `差异快照损坏时标无效：${JSON.stringify(broken.patch)}`);

      const misuse = await runSsot(["diff", design, "--clear", "--base", baseSha]);
      ok(misuse.code === 2 && misuse.out.includes("usage error:"), `--clear 与 --base 同给是用法错误：${misuse.out}`);
      const cleared = await runSsot(["diff", design, "--clear"]);
      ok(cleared.code === 0 && !existsSync(path), `--clear 删除差异快照：${cleared.out}`);

      rmSync(join(design, "theory", "money.vdmsl"));
      put(design, {
        "theory/money@strict.vdmsl": THEORY(false, 10),
        "theory/money@loose.vdmsl": THEORY(false, 50),
      });
      git(repo, ["add", "-A"]);
      git(repo, ["commit", "-qm", "prec-base"]);
      const precBase = Bun.spawnSync(["git", "-C", repo, "rev-parse", "HEAD"]).stdout.toString().trim();
      put(design, {
        "theory/money@strict.vdmsl": THEORY(true, 15),
        "theory/money@loose.vdmsl": THEORY(false, 50),
      });
      git(repo, ["add", "-A"]);
      git(repo, ["commit", "-qm", "prec-change"]);

      const precPlanRes = await runSsot(["diff", design, "--base", precBase, "--precisification", "strict", "--plan", "--json"]);
      ok(precPlanRes.code === 0, `diff --precisification --plan --json 以 0 退出：${precPlanRes.out}`);
      const precPlan = JSON.parse(precPlanRes.stdout) as DiffPlan;
      ok(precPlan.diagrams["theory:money"]?.added.includes("op:half"), `strict 方案 plan 含 op:half：${JSON.stringify(precPlan.diagrams)}`);

      const precWritten = await runSsot(["diff", design, "--base", precBase, "--precisification", "strict", "--stdin"], {
        stdin: JSON.stringify(precPlan.diagrams),
      });
      const precPath = diffFilePath(design, "zh", "strict");
      ok(precWritten.code === 0 && existsSync(precPath), `diff --precisification strict 落盘 diff@strict.json：${precWritten.out}`);
      ok(readDiffFile(design, "zh", "strict").kind === "ok", "readDiffFile 读取 diff@strict.json 成功");

      const precCleared = await runSsot(["diff", design, "--clear", "--precisification", "strict"]);
      ok(precCleared.code === 0 && !existsSync(precPath), `diff --clear --precisification strict 删除 diff@strict.json：${precCleared.out}`);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
}

export const patchCases: readonly VerifyCase[] = [
  {
    id: "explain-patch",
    passed: (checks) => `${checks} 项 ssot diff --plan、三态互斥校验、diff/ 落盘、--precisification、稳定路径单元、合并场景几何、页面三模式模型、过期与损坏断言通过`,
    run: verifyDiffCommand,
  },
];
