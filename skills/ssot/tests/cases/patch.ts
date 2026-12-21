import assert from "node:assert/strict";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { applyPatch } from "../../scripts/src/patch/apply";
import { readPatchFile } from "../../scripts/src/patch/file";
import { buildSite } from "../../scripts/src/site";
import {
  type PatchViewMode,
  type SvgSceneInput,
  renderStaticScenePage,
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

const THEORY = (after: boolean): string => `module money
exports
  functions
    double : nat -> nat;
    triple : nat -> nat${after ? ";\n    half : nat -> nat" : ""}
definitions
functions
  double : nat -> nat
  double(n) == n + n;

  triple : nat -> nat
  triple(n) == ${after ? "n * 3 + 1" : "n + n + n"};${after ? "\n\n  half : nat -> nat\n  half(n) == n div 2;" : ""}
end money
`;

const files = (after: boolean) => ({ "structure/model.c4": MODEL(after), "theory/money.vdmsl": THEORY(after) });

const PAGE = { remove: ["header", "op:triple", "raw", "gherkin"], add: ["header", "op:triple", "raw", "gherkin", "op:half"] };

const SPEC = {
  shopLayer: { remove: ["node:shop.batch"], add: [] },
  apiView: {
    remove: ["node:shop.api.pricing", "node:shop.api.notifier", "edge:shop.api.router->shop.api.notifier"],
    add: ["node:shop.api.pricing", "node:shop.api.audit", "edge:shop.api.router->shop.api.audit"],
  },
  batchView: { remove: ["node:shop.batch", "node:shop.batch.job", "node:shop.batch.sweep", "edge:shop.batch.job->shop.batch.sweep"], add: [] },
  "theory:money": PAGE,
  "examples:money": PAGE,
};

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

async function verifyPatchCommand(): Promise<Verdict> {
  return guarded(async (ok) => {
    const repo = scratchDir("ssot-patch-");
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

      const empty = await runSsot(["explain", "patch", design, "--base", baseSha, "--stdin"], { stdin: "{}" });
      ok(empty.code === 1, `空输入以 1 退出：${empty.out}`);
      for (const line of [
        "图 apiView：单元 node:shop.api.pricing 已改动，需同时列入 remove 与 add",
        "图 apiView：单元 node:shop.api.notifier 已删除，未列入 remove",
        "图 apiView：单元 edge:shop.api.router->shop.api.audit 是新增的，未列入 add",
        "图 batchView：单元 node:shop.batch.job 已删除，未列入 remove",
        "图 theory:money：单元 op:triple 已改动，需同时列入 remove 与 add",
        "图 theory:money：单元 op:half 是新增的，未列入 add",
      ]) ok(empty.out.includes(line), `空输入列出「${line}」：${empty.out}`);
      ok(!empty.out.includes("node:shop.api.router "), `未改动的 router 不被列出：${empty.out}`);
      ok(!existsSync(join(design, "explain", "patch.json")), "不一致时不写补丁");

      const wrong = await runSsot(["explain", "patch", design, "--base", baseSha, "--stdin"], {
        stdin: JSON.stringify({ ...SPEC, apiView: { remove: [...SPEC.apiView.remove, "node:shop.api.router"], add: [...SPEC.apiView.add, "node:shop.api.ghost"] } }),
      });
      ok(wrong.code === 1, `多列单元以 1 退出：${wrong.out}`);
      ok(wrong.out.includes("add 的单元 node:shop.api.ghost 在修改后不存在"), `指出修改后不存在的单元：${wrong.out}`);
      ok(wrong.out.includes("node:shop.api.router"), `指出未改动却列入 remove 的单元：${wrong.out}`);

      writeFileSync(join(design, "theory", "money.vdmsl"), THEORY(true).replace("n div 2", "n div 4"));
      const dirty = await runSsot(["explain", "patch", design, "--base", baseSha, "--stdin"], { stdin: JSON.stringify(SPEC) });
      ok(dirty.code === 2 && dirty.out.includes("未提交") && dirty.out.includes("theory/money.vdmsl"), `有未提交改动时拒绝写入：${dirty.out}`);
      git(repo, ["checkout", "--", "."]);

      const badBase = await runSsot(["explain", "patch", design, "--base", "no-such-rev", "--stdin"], { stdin: JSON.stringify(SPEC) });
      ok(badBase.code === 2 && badBase.out.includes("不是这个仓库里的提交"), `--base 无效时以 2 退出：${badBase.out}`);

      const written = await runSsot(["explain", "patch", design, "--base", baseSha, "--stdin"], { stdin: JSON.stringify(SPEC) });
      ok(written.code === 0, `一致时写入补丁：${written.out}`);
      const path = join(design, "explain", "patch.json");
      const raw = JSON.parse(readFileSync(path, "utf8")) as { base: string; diagrams: Record<string, { removed: Record<string, { projection: { description: string } }> }> };
      ok(raw.base === baseSha, `补丁记下修改前的提交 ${raw.base}`);
      ok(Object.keys(raw.diagrams).sort().join(",") === "apiView,batchView,examples:money,shopLayer,theory:money", `补丁只含列出的图：${Object.keys(raw.diagrams)}`);
      ok(raw.diagrams["apiView"]!.removed["node:shop.api.pricing"]!.projection.description === "计算价格", "修改前单元保存改动前的完整内容");

      const again = await runSsot(["explain", "patch", design, "--base", baseSha, "--stdin"], { stdin: JSON.stringify(SPEC) });
      ok(again.code === 0, `补丁文件本身不算未提交改动：${again.out}`);

      const site = await buildSite(join(design, "structure"), "zh");
      if (site.kind !== "ok") throw new Error(`buildSite 失败：${JSON.stringify(site.diagnostics)}`);
      const applied = await applyPatch(site.diagrams, site.workbench, readPatchFile(design, "zh"), "zh");
      const state = applied.patch;
      ok(state !== null && state.kind === "ok", `补丁可用：${JSON.stringify(state)}`);
      if (state === null || state.kind !== "ok") return;

      const api = applied.diagrams.find((d) => d.id === "apiView")?.scene;
      ok(api != null, "apiView 有合并场景");
      if (api == null) return;
      const before = api.nodes.find((n) => n.id === "shop.api.pricing~before");
      const after = api.nodes.find((n) => n.id === "shop.api.pricing");
      ok(before?.patch === "removed" && after?.patch === "added", `被替换的 pricing 有修改前与修改后两张卡：${JSON.stringify(api.nodes.map((n) => [n.id, n.patch]))}`);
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
        const staticGhost = renderStaticScenePage(
          { id: ghost.id, kind: "view", c4Level: ghost.c4Level ?? null, title: ghost.title, description: ghost.description, scene: ghost.scene },
          "zh",
        );
        const stageHtml = staticGhost.html.split('<div id="stage"')[1] ?? "";
        ok(stageHtml.includes('data-frame-id="shop.batch"') && stageHtml.includes('data-patch="removed"') && !stageHtml.includes("data-tint="), "带标签框体处于 removed/added 补丁时不挂载覆盖补丁配色的 data-tint");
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
      const stale = await applyPatch(moved.diagrams, moved.workbench, readPatchFile(design, "zh"), "zh");
      ok(stale.patch?.kind === "stale" && stale.diagrams === moved.diagrams, `设计再改后补丁过期，只显示当前设计：${JSON.stringify(stale.patch)}`);
      git(repo, ["checkout", "--", "."]);

      writeFileSync(path, "{\"version\": 1}");
      const broken = await applyPatch(site.diagrams, site.workbench, readPatchFile(design, "zh"), "zh");
      ok(broken.patch?.kind === "invalid", `补丁文件损坏时标无效：${JSON.stringify(broken.patch)}`);

      const misuse = await runSsot(["explain", "patch", design, "--clear", "--base", baseSha]);
      ok(misuse.code === 2 && misuse.out.includes("用法错误"), `--clear 与 --base 同给是用法错误：${misuse.out}`);
      const cleared = await runSsot(["explain", "patch", design, "--clear"]);
      ok(cleared.code === 0 && !existsSync(path), `--clear 删除补丁：${cleared.out}`);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
}

export const patchCases: readonly VerifyCase[] = [
  {
    id: "explain-patch",
    passed: (checks) => `${checks} 项 explain patch 单元校验、未提交拒绝、修改前内容、合并场景几何、整图删除、页面三模式模型、过期与损坏断言通过`,
    run: verifyPatchCommand,
  },
];
