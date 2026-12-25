import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "../../scripts/src/site";
import { sceneDrawing, serializeSceneSvg } from "../../scripts/src/viewer/static-scene";
import type { SpatialScene } from "../../scripts/src/viewer/types";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";
import { type Verdict, guarded } from "../verdict";

const HOST_C4 = `specification {
  element actor
  element system
  element container
  element store
  element component
  tag external
  tag contract
}
model {
  operator = actor '操作员' { description '驱动会话的人' }
  omomp = system 'omomp' {
    description '扩展宿主能力的插件集合'
    extensions = container '插件扩展包' {
      technology '扩展包'
      description '把各插件接入每个会话'
      guards = component '操作守卫' { description '拦截不合规的工具调用' }
    }
    evalLib = container 'eval 编排库' {
      technology 'Python 库'
      description '在 eval 内核里组合子代理调用'
    }
    records = store '分叉记录' {
      technology '本机文件'
      description '每次对话分叉的出发点'
    }
    omomp.extensions -> omomp.records '写入分叉记录'
  }
  omp = system 'omp 宿主' {
    #external
    description '把插件载入自身进程的代理宿主'
    main = container 'omp 主进程' {
      technology 'Bun 进程'
      description '运行会话并在进程内驱动插件'
      session = component '会话' { description '推进会话回合' }
      toolGate = component '工具执行' { description '执行工具调用' }
    }
    configDir = store '配置目录' {
      technology '本机文件目录'
      description '宿主配置与扩展定义'
    }
  }
  llm = system '模型提供方' {
    #external
    description '回应模型请求'
  }

  operator -> omp '驱动会话'
  omp -> omomp '调用插件'
  omomp -> omp '接入宿主部件'
  omomp -> llm '请求模型判断'

  operator -> omp.main '驱动会话'
  omp.main -> omomp.extensions '派发会话事件'
  omomp.evalLib -> omp.main '调用工具'
  omomp.extensions -> omp.configDir '读取插件设置'
  omomp.extensions -> llm '请求模型判断'

  operator -> omp.main.session '提交输入'
  omomp.evalLib -> omp.main.toolGate '经宿主调用插件工具'
  omp.main.session -> omomp.extensions '派发会话事件'
  omp.main.session -> omp.main.toolGate '转交工具调用'
  omp.main.toolGate -> omomp.extensions.guards '交出待执行的调用'
}
views {
  view index {
    title 'omomp 系统上下文'
    description 'omomp 插入哪个宿主，又调用哪些外部系统'
    include *
  }
  view omompView of omomp {
    title 'omomp 容器图'
    description 'omomp 的运行单元接入宿主的哪些部件'
    include *, omp.main, omp.configDir
  }
  view extensionsView of omomp.extensions {
    title '插件扩展包组件图'
    description '各插件接入宿主主进程的哪个组件'
    include *, omp.main.toolGate
  }
  view ompView of omp {
    title 'omp 宿主容器图'
    description '宿主被插件接入的运行单元与存储'
    include *, omomp.extensions, omomp.evalLib
  }
  view mainView of omp.main {
    title 'omp 主进程组件图'
    description '主进程里被插件接入的组件'
    include *, omomp.extensions, omomp.evalLib
  }
}
`;

const HOST_PARTS = ["omp", "omp.main", "omp.main.session", "omp.main.toolGate", "omp.configDir", "llm"];

interface Drawn {
  readonly nodes: Readonly<Record<string, { readonly external: boolean; readonly kindLabel: string }>>;
  readonly edges: readonly (readonly [string, string])[];
  readonly legend: Readonly<Record<string, readonly string[]>>;
  readonly exportedExternal: Readonly<Record<string, boolean>>;
  readonly exportedLegend: readonly string[];
  readonly svg: string;
}

export function verifyExternalHostE2E(): Promise<Verdict> {
  return guarded(async (ok) => {
    const root = scratchDir("ssot-external-host-");
    const design = (name: string, source: string): string => {
      const dir = join(root, name);
      mkdirSync(join(dir, "structure"), { recursive: true });
      writeFileSync(join(dir, "structure", "model.c4"), source);
      return dir;
    };
    const edited = (find: string, replace: string): string => {
      assert.equal(HOST_C4.split(find).length, 2, `夹具里应恰有一处 ${find}`);
      return HOST_C4.replace(find, () => replace);
    };
    const checked = async (dir: string): Promise<{ readonly code: number; readonly out: string }> => {
      await runSsot(["gen", dir]);
      return runSsot(["check", dir]);
    };
    const drawn = async (dir: string, locale: "zh" | "en"): Promise<(id: string) => Drawn> => {
      const site = await buildSite(join(dir, "structure"), locale);
      assert.equal(site.kind, "ok", `buildSite(${locale}) 应成功`);
      return (id) => {
        const d = site.diagrams.find((x) => x.id === id);
        assert.ok(d?.scene != null, `${id} 应有图`);
        const scene: SpatialScene = d.scene;
        const page = { title: d.title, description: d.description, scene };
        const drawing = sceneDrawing({ id: d.id, kind: "view", c4Level: d.c4Level ?? null, ...page }, locale);
        return {
          nodes: Object.fromEntries([...scene.nodes, ...scene.frames].map((n) => [n.id, { external: n.external, kindLabel: n.kindLabel }])),
          edges: scene.edges.map((e) => [e.source, e.target] as const),
          legend: Object.fromEntries(scene.legend.filter((l) => l.category === "kind").map((l) => [l.label, l.nodeIds])),
          exportedExternal: Object.fromEntries([
            ...scene.nodes.map((n, k) => [n.id, drawing.cards[k]!.external] as const),
            ...scene.frames.map((f, k) => [f.id, drawing.frames[k]!.look === "external"] as const),
          ]),
          exportedLegend: drawing.legend.map((item) => item.label),
          svg: serializeSceneSvg(page, locale),
        };
      };
    };
    try {
      const host = design("host", HOST_C4);
      const pass = await checked(host);
      ok(pass.code === 0 && !pass.out.includes("/struct."), `带 #external 的宿主展开到容器、存储与组件应通过 check：\n${pass.out}`);

      const zh = await drawn(host, "zh");
      const nodesOf = (id: string): readonly string[] => Object.keys(zh(id).nodes);
      ok(["omomp.extensions", "omomp.evalLib"].every((n) => nodesOf("mainView").includes(n)), `mainView 应显示插件一侧的元素本身：${nodesOf("mainView").join(", ")}`);
      ok(["omp.main", "omp.configDir"].every((n) => nodesOf("omompView").includes(n)), `omompView 应显示宿主的容器与存储本身：${nodesOf("omompView").join(", ")}`);
      for (const id of ["omompView", "extensionsView", "ompView", "mainView"]) {
        const d = zh(id);
        const lifted = d.edges.filter(([a, b]) => [a, b].some((n) => n === "omp" || n === "omomp"));
        ok(lifted.length === 0, `${id} 的箭头不应落在 omp 或 omomp 顶层框上：${JSON.stringify(lifted)}`);
        for (const [n, node] of Object.entries(d.nodes)) {
          ok(node.external === HOST_PARTS.includes(n), `${id} 中 ${n} 的外部身份应为 ${HOST_PARTS.includes(n)}`);
          ok(d.exportedExternal[n] === node.external, `${id} 导出图里 ${n} 应${node.external ? "" : "不"}带外部记法`);
        }
      }
      const omomp = zh("omompView");
      ok(
        JSON.stringify([omomp.nodes["omp"], omomp.nodes["omp.main"], omomp.nodes["omp.configDir"]].map((n) => n?.kindLabel)) === JSON.stringify(["外部系统", "外部容器", "外部数据存储"]),
        `宿主及其部件应标明外部种类：${JSON.stringify(omomp.nodes)}`,
      );
      ok(omomp.nodes["omomp.extensions"]?.kindLabel === "容器" && omomp.nodes["omomp.records"]?.kindLabel === "数据存储", `本设计元素应保持原记法：${JSON.stringify(omomp.nodes)}`);
      ok(omomp.legend["外部容器"]?.join() === "omp.main" && omomp.legend["外部数据存储"]?.join() === "omp.configDir" && omomp.legend["数据存储"]?.join() === "omomp.records", `图例应分列外部部件与本设计部件：${JSON.stringify(omomp.legend)}`);
      ok(omomp.exportedLegend.includes("边界 · 外部系统及其部件") && omomp.exportedLegend.includes("边界 · 本视图展开的元素"), "图例应区分外部边界与本设计边界");
      const cylinder = (svg: string, id: string): string | undefined => new RegExp(`<g[^>]*data-node="${id.replaceAll(".", "\\.")}"[^>]*><path[^>]*fill="([^"]+)"`).exec(svg)?.[1];
      const [outer, own] = [cylinder(omomp.svg, "omp.configDir"), cylinder(omomp.svg, "omomp.records")];
      ok(outer !== undefined && own !== undefined && outer !== own, `SVG 中外部存储与本设计存储的填充应不同：${outer} / ${own}`);
      ok(zh("mainView").nodes["omp.main.toolGate"]?.kindLabel === "外部组件", "宿主组件应标为外部组件");
      const en = (await drawn(host, "en"))("omompView");
      ok(en.nodes["omp.main"]?.kindLabel === "External container" && en.nodes["omp.configDir"]?.kindLabel === "External data store", `英文记法：${JSON.stringify(en.nodes)}`);

      for (const [name, find, replace, part] of [
        ["own-lifted", "include *, omp.main, omp.configDir\n", "include *\n", "omp.main"],
        ["host-lifted", "description '主进程里被插件接入的组件'\n    include *, omomp.extensions, omomp.evalLib", "description '主进程里被插件接入的组件'\n    include *", "omomp.extensions"],
      ] as const) {
        const lifted = await checked(design(name, edited(find, replace)));
        ok(lifted.code === 1 && lifted.out.split("\n").some((l) => l.includes("collapses") && l.includes(part)), `只写 include * 使对方部件上提时应报 struct.views 并指明 ${part}：\n${lifted.out}`);
      }

      for (const [name, find, replace, part, container] of [
        ["host-component", "include *, omp.main, omp.configDir\n", "include *, omp.main.toolGate, omp.main.session, omp.configDir\n", "omp.main.toolGate", "omp.main"],
        ["own-component", "include *, omomp.extensions, omomp.evalLib\n  }\n  view mainView", "include *, omomp.extensions.guards, omomp.extensions, omomp.evalLib\n  }\n  view mainView", "omomp.extensions.guards", "omomp.extensions"],
      ] as const) {
        const leaked = await checked(design(name, edited(find, replace)));
        ok(leaked.code === 1 && leaked.out.includes(`shows component ${part} across the host boundary; include its container ${container} `), `容器图列出对方组件时应报 struct.views 并指明容器 ${container}：\n${leaked.out}`);
      }

      const part = "description '运行会话并在进程内驱动插件'";
      const coded = await checked(design("code-ref", edited(part, `${part}\n      metadata { codeRef 'src/main.ts' }`)));
      ok(coded.code === 1 && coded.out.includes("error [likec4/struct.code-ref] element omp.main "), `宿主部件不能标 codeRef：\n${coded.out}`);
      const leaf = "description '宿主配置与扩展定义'";
      const contracted = await checked(design("contract", edited(leaf, `#contract\n      ${leaf}`).replace(`technology '本机文件目录'\n      #contract\n      ${leaf}`, `#contract\n      technology '本机文件目录'\n      ${leaf}`)));
      ok(contracted.code === 1 && contracted.out.includes("error [likec4/struct.external] element omp.configDir "), `宿主部件不能标 #contract：\n${contracted.out}`);
      const nested = await checked(design("nested", edited("main = container 'omp 主进程' {", "main = container 'omp 主进程' {\n      #external")));
      ok(nested.code === 1 && nested.out.includes("error [likec4/struct.external] element omp.main "), `#external 只能标在顶层 system 上：\n${nested.out}`);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
