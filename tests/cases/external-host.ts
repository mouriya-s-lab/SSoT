import assert from "node:assert/strict";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "../../cli/src/site";
import { sceneDrawing, serializeSceneSvg } from "../../cli/src/viewer/static-scene";
import type { SpatialScene } from "../../cli/src/viewer/types";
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
  operator = actor 'Operator' { description 'Person driving the session' }
  omomp = system 'omomp' {
    description 'Plugin collection extending host capabilities'
    extensions = container 'Plugin Extensions' {
      technology 'Extension bundle'
      description 'Wires plugins into each session'
      guards = component 'Operation Guard' { description 'Blocks non-compliant tool calls' }
    }
    evalLib = container 'Eval Orchestration Library' {
      technology 'Python library'
      description 'Composes subagent calls inside the eval kernel'
    }
    records = store 'Fork Records' {
      technology 'Local file'
      description 'Starting point for each conversation fork'
    }
    omomp.extensions -> omomp.records 'Writes fork records'
  }
  omp = system 'omp Host' {
    #external
    description 'Agent host loading plugins into its own process'
    main = container 'omp Main Process' {
      technology 'Bun process'
      description 'Runs sessions and drives plugins in-process'
      session = component 'Session' { description 'Advances conversation turns' }
      toolGate = component 'Tool Execution' { description 'Executes tool calls' }
    }
    configDir = store 'Config Directory' {
      technology 'Local file directory'
      description 'Host configuration and extension definitions'
    }
  }
  llm = system 'Model Provider' {
    #external
    description 'Responds to model requests'
  }

  operator -> omp 'Drives session'
  omp -> omomp 'Invokes plugins'
  omomp -> omp 'Plugs into host parts'
  omomp -> llm 'Requests model judgment'

  operator -> omp.main 'Drives session'
  omp.main -> omomp.extensions 'Dispatches session events'
  omomp.evalLib -> omp.main 'Calls tools'
  omomp.extensions -> omp.configDir 'Reads plugin settings'
  omomp.extensions -> llm 'Requests model judgment'

  operator -> omp.main.session 'Submits input'
  omomp.evalLib -> omp.main.toolGate 'Calls plugin tools via host'
  omp.main.session -> omomp.extensions 'Dispatches session events'
  omp.main.session -> omp.main.toolGate 'Forwards tool calls'
  omp.main.toolGate -> omomp.extensions.guards 'Hands off pending tool calls'
}
views {
  view index {
    title 'omomp System Context'
    description 'Which host omomp plugs into and which external systems it calls'
    include *
  }
  view omompView of omomp {
    title 'omomp Containers'
    description 'Which host parts omomp runtime units plug into'
    include *, omp.main, omp.configDir
  }
  view extensionsView of omomp.extensions {
    title 'Plugin Extensions Components'
    description 'Which host main-process component each plugin connects to'
    include *, omp.main.toolGate
  }
  view ompView of omp {
    title 'omp Host Containers'
    description 'Host runtime units and stores extended by plugins'
    include *, omomp.extensions, omomp.evalLib
  }
  view mainView of omp.main {
    title 'omp Main Process Components'
    description 'Main-process components extended by plugins'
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
      assert.equal(HOST_C4.split(find).length, 2, `fixture should contain exactly one occurrence of ${find}`);
      return HOST_C4.replace(find, () => replace);
    };
    const checked = async (dir: string): Promise<{ readonly code: number; readonly out: string }> => {
      await runSsot(["gen", dir]);
      return runSsot(["check", dir]);
    };
    const drawn = async (dir: string, locale: "zh" | "en"): Promise<(id: string) => Drawn> => {
      const site = await buildSite(join(dir, "structure"), locale);
      assert.equal(site.kind, "ok", `buildSite(${locale}) should succeed`);
      return (id) => {
        const d = site.diagrams.find((x) => x.id === id);
        assert.ok(d?.scene != null, `${id} should have a scene`);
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
      ok(pass.code === 0 && !pass.out.includes("/struct."), `#external host expanded to containers, stores, and components should pass check:\n${pass.out}`);

      const zh = await drawn(host, "zh");
      const nodesOf = (id: string): readonly string[] => Object.keys(zh(id).nodes);
      ok(["omomp.extensions", "omomp.evalLib"].every((n) => nodesOf("mainView").includes(n)), `mainView should show plugin-side elements directly: ${nodesOf("mainView").join(", ")}`);
      ok(["omp.main", "omp.configDir"].every((n) => nodesOf("omompView").includes(n)), `omompView should show host container and store directly: ${nodesOf("omompView").join(", ")}`);
      for (const id of ["omompView", "extensionsView", "ompView", "mainView"]) {
        const d = zh(id);
        const lifted = d.edges.filter(([a, b]) => [a, b].some((n) => n === "omp" || n === "omomp"));
        ok(lifted.length === 0, `edges in ${id} must not lift onto top-level omp or omomp boxes: ${JSON.stringify(lifted)}`);
        for (const [n, node] of Object.entries(d.nodes)) {
          ok(node.external === HOST_PARTS.includes(n), `external flag of ${n} in ${id} should be ${HOST_PARTS.includes(n)}`);
          ok(d.exportedExternal[n] === node.external, `exported ${n} in ${id} should ${node.external ? "" : "not "}use external styling`);
        }
      }
      const omomp = zh("omompView");
      ok(
        JSON.stringify([omomp.nodes["omp"], omomp.nodes["omp.main"], omomp.nodes["omp.configDir"]].map((n) => n?.kindLabel)) === JSON.stringify(["外部系统", "外部容器", "外部数据存储"]),
        `host and its parts should carry zh external kind labels: ${JSON.stringify(omomp.nodes)}`,
      );
      ok(omomp.nodes["omomp.extensions"]?.kindLabel === "容器" && omomp.nodes["omomp.records"]?.kindLabel === "数据存储", `own design elements should keep native zh kind labels: ${JSON.stringify(omomp.nodes)}`);
      ok(omomp.legend["外部容器"]?.join() === "omp.main" && omomp.legend["外部数据存储"]?.join() === "omp.configDir" && omomp.legend["数据存储"]?.join() === "omomp.records", `legend should separate external parts from own design parts: ${JSON.stringify(omomp.legend)}`);
      ok(omomp.exportedLegend.includes("边界 · 外部系统及其部件") && omomp.exportedLegend.includes("边界 · 本视图展开的元素"), "legend should distinguish external boundaries from own design boundaries");
      const cylinder = (svg: string, id: string): string | undefined => new RegExp(`<g[^>]*data-node="${id.replaceAll(".", "\\.")}"[^>]*><path[^>]*fill="([^"]+)"`).exec(svg)?.[1];
      const [outer, own] = [cylinder(omomp.svg, "omp.configDir"), cylinder(omomp.svg, "omomp.records")];
      ok(outer !== undefined && own !== undefined && outer !== own, `external store and own store should use distinct fills in SVG: ${outer} / ${own}`);
      ok(zh("mainView").nodes["omp.main.toolGate"]?.kindLabel === "外部组件", "host component should be labeled as external component in zh");
      const en = (await drawn(host, "en"))("omompView");
      ok(en.nodes["omp.main"]?.kindLabel === "External container" && en.nodes["omp.configDir"]?.kindLabel === "External data store", `English kind labels: ${JSON.stringify(en.nodes)}`);

      for (const [name, find, replace, part] of [
        ["own-lifted", "include *, omp.main, omp.configDir\n", "include *\n", "omp.main"],
        ["host-lifted", "description 'Main-process components extended by plugins'\n    include *, omomp.extensions, omomp.evalLib", "description 'Main-process components extended by plugins'\n    include *", "omomp.extensions"],
      ] as const) {
        const lifted = await checked(design(name, edited(find, replace)));
        ok(lifted.code === 1 && lifted.out.split("\n").some((l) => l.includes("collapses") && l.includes(part)), `include * collapsing cross-boundary parts should report struct.views naming ${part}:\n${lifted.out}`);
      }

      for (const [name, find, replace, part, container] of [
        ["host-component", "include *, omp.main, omp.configDir\n", "include *, omp.main.toolGate, omp.main.session, omp.configDir\n", "omp.main.toolGate", "omp.main"],
        ["own-component", "include *, omomp.extensions, omomp.evalLib\n  }\n  view mainView", "include *, omomp.extensions.guards, omomp.extensions, omomp.evalLib\n  }\n  view mainView", "omomp.extensions.guards", "omomp.extensions"],
      ] as const) {
        const leaked = await checked(design(name, edited(find, replace)));
        ok(leaked.code === 1 && leaked.out.includes(`shows component ${part} across the host boundary; include its container ${container} `), `container view exposing cross-boundary component should report struct.views naming container ${container}:\n${leaked.out}`);
      }

      const part = "description 'Runs sessions and drives plugins in-process'";
      const coded = await checked(design("code-ref", edited(part, `${part}\n      metadata { codeRef 'src/main.ts' }`)));
      ok(coded.code === 1 && coded.out.includes("error [likec4/struct.code-ref] element omp.main "), `host parts must not declare codeRef:\n${coded.out}`);
      const leaf = "description 'Host configuration and extension definitions'";
      const contracted = await checked(design("contract", edited(leaf, `#contract\n      ${leaf}`).replace(`technology 'Local file directory'\n      #contract\n      ${leaf}`, `#contract\n      technology 'Local file directory'\n      ${leaf}`)));
      ok(contracted.code === 1 && contracted.out.includes("error [likec4/struct.external] element omp.configDir "), `host parts must not be tagged #contract:\n${contracted.out}`);
      const nested = await checked(design("nested", edited("main = container 'omp Main Process' {", "main = container 'omp Main Process' {\n      #external")));
      ok(nested.code === 1 && nested.out.includes("error [likec4/struct.external] element omp.main "), `#external may only be placed on a top-level system:\n${nested.out}`);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
