import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSite } from "../../cli/src/site";
import { projectViewer } from "../../cli/src/viewer";
import { jsSingle } from "../../cli/src/viewer/js-literal";
import { sceneDrawing, serializeSceneSvg } from "../../cli/src/viewer/static-scene";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";
import type { Mutation } from "../mutations";
import { type Verdict, counted } from "../verdict";

const BASE = join(import.meta.dirname, "..", "base");
const C4 = "structure/model.c4";

const MECHANISM_C4 = `specification {
  element actor
  element system
  element container
  element store
  element component
  tag contract
}
model {
  operator = actor 'Operator' { description 'Operator who triggers sessions and reviews results' }
  harness = system 'Agent Harness' {
    description 'Runtime hosting the main loop and static type gate'
    worker = container 'Lisp Worker' {
      technology 'SBCL process'
      description 'Executes tool scripts and performs compile-time static gate checks'
      gate = component 'Static Type Gate' {
        #contract
        description 'Completes static type checking before tools enter the main kernel'
        metadata {
          codeRef ['src/core/check.lisp', ' src/core/types.lisp ', 'src/core/check.lisp']
        }
      }
    }
  }
  operator -> harness 'Submits execution request'
  operator -> harness.worker 'Submits script'
  operator -> harness.worker.gate 'Checks script types'
}
views {
  view index {
    title 'Harness Context'
    description 'Actors and systems within the mechanism boundary'
    include *
  }
  view harnessView of harness {
    title 'Harness Containers'
    description 'Process boundaries inside the runtime'
    include *
  }
  view workerView of harness.worker {
    title 'Lisp Worker Components'
    description 'Static type gate inside the worker process'
    include *
  }
}
`;

const MECHANISM_CONTRACT = `module harness_worker_gate
exports all
definitions
types
  ScriptId = token;
operations
  check(s: ScriptId) r: bool
  pre s = s
  post r or not r;
end harness_worker_gate
`;

export const mutations: readonly Mutation[] = [
  {
    id: "struct-code-ref-valid-single",
    expect: "-",
    description: "single-path codeRef matching a VDM operation name on a container passes without struct.vocab-leak",
    regen: true,
    expectPass: true,
    edits: [
      {
        file: C4,
        find: "        group 'Applications'\n      }\n    }\n    reports = container",
        replace: "        group 'Applications'\n        codeRef 'src/shop/place.ts'\n      }\n    }\n    reports = container",
      },
    ],
    outputExcludes: ["/struct.code-ref]", "/struct.vocab-leak]"],
  },
  {
    id: "struct-code-ref-valid-list",
    expect: "-",
    description: "multi-path codeRef list containing VDM type and operation names on a container passes",
    regen: true,
    expectPass: true,
    edits: [
      {
        file: C4,
        find: "        group 'Applications'\n      }\n    }\n    reports = container",
        replace: "        group 'Applications'\n        codeRef ['src/shop/place.ts', 'src/shop/OrderId.ts']\n      }\n    }\n    reports = container",
      },
    ],
    outputExcludes: ["/struct.code-ref]", "/struct.vocab-leak]"],
  },
  {
    id: "struct-code-ref-actor",
    expect: "struct.code-ref",
    description: "actor must not declare metadata codeRef",
    regen: true,
    edits: [
      {
        file: C4,
        find: "  user = actor 'User'",
        replace: "  user = actor 'User' {\n    metadata {\n      codeRef 'src/ui/user.ts'\n    }\n  }",
      },
    ],
    outputIncludes: ["error [likec4/struct.code-ref] element user"],
  },
  {
    id: "struct-code-ref-external",
    expect: "struct.code-ref",
    description: "#external top-level system must not declare metadata codeRef",
    regen: true,
    edits: [
      {
        file: C4,
        find: "  user = actor 'User'",
        replace: "  user = actor 'User'\n  gateway = system 'Gateway' {\n    #external\n    metadata {\n      codeRef 'src/ext/gateway.ts'\n    }\n  }",
      },
    ],
    outputIncludes: ["error [likec4/struct.code-ref] element gateway"],
  },
  {
    id: "struct-code-ref-empty",
    expect: "struct.code-ref",
    description: "empty or whitespace-only metadata codeRef reports struct.code-ref error",
    regen: true,
    edits: [
      {
        file: C4,
        find: "        group 'Applications'\n      }\n    }\n    reports = container",
        replace: "        group 'Applications'\n        codeRef '   '\n      }\n    }\n    reports = container",
      },
    ],
    outputIncludes: ["error [likec4/struct.code-ref] element shop.api"],
  },
  {
    id: "struct-code-ref-empty-list-item",
    expect: "struct.code-ref",
    description: "metadata codeRef list containing blank item reports struct.code-ref error",
    regen: true,
    edits: [
      {
        file: C4,
        find: "        group 'Applications'\n      }\n    }\n    reports = container",
        replace: "        group 'Applications'\n        codeRef ['src/shop/api.ts', ' ']\n      }\n    }\n    reports = container",
      },
    ],
    outputIncludes: ["error [likec4/struct.code-ref] element shop.api"],
  },
  {
    id: "struct-code-ref-other-meta-blocked",
    expect: "struct.vocab-leak",
    description: "ordinary metadata other than group/codeRef mentioning a VDM operation name still reports struct.vocab-leak",
    regen: true,
    edits: [
      {
        file: C4,
        find: "        group 'Applications'\n      }\n    }\n    reports = container",
        replace: "        group 'Applications'\n        owner 'place'\n      }\n    }\n    reports = container",
      },
    ],
    outputIncludes: ["error [likec4/struct.vocab-leak] element shop.api"],
  },
];

export function verifyCodeRefE2E(): Promise<Verdict> {
  return counted(async () => {
    let checks = 0;
    const root = scratchDir("ssot-code-ref-");
    try {
      const baseDir = join(root, "base-design");
      cpSync(BASE, baseDir, { recursive: true });
      const baseGen = await runSsot(["gen", baseDir]);
      assert.equal(baseGen.code, 0, baseGen.out);
      const baseStructure = JSON.parse(readFileSync(join(baseDir, ".gen", "structure.json"), "utf8")) as {
        readonly elements: readonly Record<string, unknown>[];
      };
      assert.ok(baseStructure.elements.every((el) => !("codeRefs" in el)), "design without codeRef must not emit codeRefs field");
      checks += 2;

      const mechDir = join(root, "mech-design");
      mkdirSync(join(mechDir, "structure"), { recursive: true });
      mkdirSync(join(mechDir, "contract"), { recursive: true });
      writeFileSync(join(mechDir, "structure", "harness.c4"), MECHANISM_C4);
      writeFileSync(join(mechDir, "contract", "harness.worker.gate.vdmsl"), MECHANISM_CONTRACT);

      const genOk = await runSsot(["gen", mechDir]);
      assert.equal(genOk.code, 0, genOk.out);
      const mechStructure = JSON.parse(readFileSync(join(mechDir, ".gen", "structure.json"), "utf8")) as {
        readonly elements: readonly { readonly fqn: string; readonly codeRefs?: readonly string[] }[];
      };
      const gateEntry = mechStructure.elements.find((el) => el.fqn === "harness.worker.gate");
      const workerEntry = mechStructure.elements.find((el) => el.fqn === "harness.worker");
      assert.deepEqual(gateEntry?.codeRefs, ["src/core/check.lisp", "src/core/types.lisp"]);
      assert.equal(workerEntry && "codeRefs" in workerEntry, false);
      checks += 3;

      const checkOk = await runSsot(["check", mechDir]);
      assert.equal(checkOk.code, 0, checkOk.out);
      assert.ok(!checkOk.out.includes("struct.vocab-leak"), checkOk.out);
      assert.ok(!checkOk.out.includes("struct.code-ref"), checkOk.out);
      checks += 3;

      const builtZh = await buildSite(join(mechDir, "structure"), "zh");
      assert.equal(builtZh.kind, "ok", "buildSite(zh) should succeed");
      const wbGate = builtZh.workbench.elements["harness.worker.gate"];
      const wbWorker = builtZh.workbench.elements["harness.worker"];
      assert.deepEqual(wbGate?.codeRefs, ["src/core/check.lisp", "src/core/types.lisp"]);
      assert.deepEqual(wbWorker?.codeRefs, []);
      const workerDiagram = builtZh.diagrams.find((d) => d.id === "workerView");
      assert.ok(workerDiagram?.scene != null, "workerView should carry SpatialScene");
      const drawnWorker = sceneDrawing({
        id: workerDiagram.id,
        kind: "view",
        c4Level: workerDiagram.c4Level ?? null,
        title: workerDiagram.title,
        description: workerDiagram.description,
        scene: workerDiagram.scene,
      }, "zh");
      assert.ok(!JSON.stringify(drawnWorker).includes("src/core/check.lisp") && !serializeSceneSvg({ title: workerDiagram.title, description: workerDiagram.description, scene: workerDiagram.scene }, "zh").includes("src/core/check.lisp"), "C4 logical diagram boxes must not inline codeRef paths");
      const viewerZh = projectViewer("harness", builtZh.diagrams, { kind: "ok", diagnostics: 0 }, builtZh.workbench, null, (t) => t, "zh");
      assert.ok(viewerZh.html.includes(jsSingle("代码锚点")), "zh viewer inspector should include 代码锚点 label");
      assert.ok(viewerZh.html.includes("src/core/check.lisp"), "zh viewer data should include codeRefs");
      checks += 7;

      const builtEn = await buildSite(join(mechDir, "structure"), "en");
      assert.equal(builtEn.kind, "ok", "buildSite(en) should succeed");
      const viewerEn = projectViewer("harness", builtEn.diagrams, { kind: "ok", diagnostics: 0 }, builtEn.workbench, null, (t) => t, "en");
      assert.ok(viewerEn.html.includes("Code anchors"), "en viewer inspector should include Code anchors label");
      assert.ok(!viewerEn.html.includes(jsSingle("代码锚点")), "en viewer must not include zh 代码锚点 label");
      checks += 3;

      const badDir = join(root, "bad-design");
      cpSync(mechDir, badDir, { recursive: true });
      writeFileSync(
        join(badDir, "structure", "harness.c4"),
        MECHANISM_C4.replace(
          "codeRef ['src/core/check.lisp', ' src/core/types.lisp ', 'src/core/check.lisp']",
          "codeRef ''",
        ),
      );
      const badCheck = await runSsot(["check", badDir]);
      assert.equal(badCheck.code, 1, badCheck.out);
      assert.ok(badCheck.out.includes("error [likec4/struct.code-ref] element harness.worker.gate"), badCheck.out);
      const badStatus = await runSsot(["status", badDir]);
      assert.equal(badStatus.code, 0, badStatus.out);
      const badFrontier = JSON.parse(badStatus.stdout.trim()) as { readonly kind: string; readonly skill: string; readonly target: string; readonly reason: string };
      assert.equal(badFrontier.kind, "frontier");
      assert.equal(badFrontier.skill, "ssot-write-level");
      assert.equal(badFrontier.target, "workerView");
      assert.ok(badFrontier.reason.startsWith("struct.code-ref:"), badFrontier.reason);
      checks += 7;

      return checks;
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
