import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { vdmProgram } from "../../cli/src/vdm-installed";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";
import { run } from "../process";
import type { Mutation } from "../mutations";
import { counted, type Verdict } from "../verdict";

const BASE = join(import.meta.dirname, "..", "base");

async function ssot(args: readonly string[], options?: { readonly forceSubprocess?: boolean; readonly noCache?: boolean }): Promise<{ readonly code: number; readonly out: string }> {
  const r = await runSsot(args, {
    timeout: 300_000,
    forceSubprocess: options?.forceSubprocess,
    env: options?.noCache ? { SSOT_NO_CACHE: "1", SSOT_CACHE_DIR: "" } : undefined,
  });
  return { code: r.code, out: r.out };
}

function tail(text: string): string {
  return text.trim().split("\n").slice(-6).join("\n");
}

interface OperationProbe {
  readonly name: string;
  readonly found: boolean;
  readonly limits: readonly string[];
}

interface HelperOutput {
  readonly modules: readonly { readonly operations: readonly { readonly name: string; readonly loose: object | null; readonly limits: readonly string[] }[] }[];
}

function operationsOf(stdout: string): readonly OperationProbe[] {
  const parsed = JSON.parse(stdout) as HelperOutput;
  if (!("modules" in parsed)) throw new Error(`Vdm.java output is missing modules: ${stdout.slice(0, 300)}`);
  return parsed.modules.flatMap((m) => m.operations.map((o) => ({ name: o.name, found: o.loose !== null, limits: o.limits })));
}

const THEORY = "theory/loose_alg.vdmsl";

const BIG_STATE = `module big_state
exports
  operations
    pick : set of nat * set of nat * set of nat * set of nat ==> nat
definitions
state S of
  a : set of nat
  b : set of nat
  c : set of nat
  d : set of nat
  e : set of nat
init s == s = mk_S({}, {}, {}, {}, {})
end
operations
  pick(p : set of nat, q : set of nat, r : set of nat, s : set of nat) x : nat
  ext rd a rd b rd c rd d rd e
  post x <= 1;
end big_state
`;

const KERNEL = `module kernel
exports
  types
    ThmId; Checker; struct Passes; struct Fails; struct Thm; Failed; Passed
  operations
    check : Checker ==> ThmId | Failed;
    refute : Checker ==> ThmId | Passed
definitions
types
  ThmId = token;
  Checker = token;
  Passes :: checker : Checker;
  Fails :: checker : Checker;
  Atom = Passes | Fails;
  Thm :: spec : set1 of Atom;
  Failed = <Failed>;
  Passed = <Passed>;
state Kernel of
  thms : map ThmId to Thm
init s == s = mk_Kernel({|->})
end
operations
  check(c : Checker) r : ThmId | Failed
  ext wr thms
  post (r = <Failed> and thms = thms~) or
       (r not in set dom thms~ and thms = thms~ munion {r |-> mk_Thm({mk_Passes(c)})});

  refute(c : Checker) r : ThmId | Passed
  ext wr thms
  post (r = <Passed> and thms = thms~) or
       (r not in set dom thms~ and thms = thms~ munion {r |-> mk_Thm({mk_Fails(c)})});
end kernel
`;

const LOOSE_ALG = `module loose_alg
exports
  functions
    later : nat +> nat;
    halve : nat +> nat;
    double : nat -> nat;
    pending : nat -> nat;
    deferred : nat +> nat
definitions
functions
  later(n : nat) r : nat
  post r >= n and r <= n + 1;

  halve(n : nat) r : nat
  pre n mod 2 = 0
  post r + r = n;

  double : nat -> nat
  double(n) == n + n;

  pending : nat -> nat
  pending(n) == is not yet specified;

  deferred(n : nat) r : nat == is not yet specified
  post r >= n
end loose_alg
`;

const LOOSE_INV = `module loose_inv
exports all
definitions
types
  Even = nat inv e == e mod 2 = 0;
  Pos = nat inv p == p > 0;
  Span :: a : nat
          b : nat
  inv mk_Span(a, b) == a < b;
functions
  even_res(n : nat) r : Even
  post r > n and r <= n + 2;

  pos_only(p : Pos) r : nat
  post (p = 0 and r <= 1) or (p > 0 and r = 2);

  rec_det(n : nat) r : Span
  post r.a = n and r.b <= n + 1;

  real_loose(n : nat) r : nat
  post r >= n and r <= n + 1;
end loose_inv
`;

const GAUGE = `module gauge
exports
  types struct Level
  operations
    raise : () ==> ();
    fill : () ==> ()
definitions
types
  Level = nat inv l == l < 2;
  Bag = set of nat inv s == card s <= 1;
state Gauge of
  level : Level
  bag : Bag
init g == g = mk_Gauge(0, {})
end
operations
  raise()
  ext wr level
  post level > level~ and level < 3;

  fill()
  ext wr bag
  post 0 in set bag and bag~ subset bag and card bag <= 2;
end gauge
`;

const CAPPED = `module capped
exports
  types
    struct Pair
  operations
    early : Pair ==> nat;
    late : Pair ==> nat;
    edge : set of nat ==> nat
definitions
types
  Pair :: p : set of nat
          q : set of nat
state Big of
  a : set of nat
  b : set of nat
  c : set of nat
  d : set of nat
init s == s = mk_Big({}, {}, {}, {})
end
operations
  early(arg : Pair) x : nat
  ext rd a rd b rd c rd d
  post x <= 1;

  late(arg : Pair) x : nat
  ext rd a rd b rd c rd d
  pre card arg.p = 2 and card arg.q = 2 and card a = 2 and card b = 2 and card c = 2 and card d = 2
  post x <= 1;

  edge(p : set of nat) x : nat
  ext rd a rd b rd c rd d
  pre card p = 2 and card a = 2 and card b = 2 and card c = 2 and card d = 2
  post x <= 1;
end capped
`;

const PLACE_LOOSE = "info [vdm/spec.loose] element shop.api";

export const mutations: readonly Mutation[] = [
  {
    id: "po-unknown",
    expect: "po.inconclusive",
    description: "QuickCheck inconclusive PO reports po.inconclusive (info) rather than po.failed",
    edits: [],
    regen: false,
    expectPass: true,
    outputIncludes: ["info [vdm/po.inconclusive] element shop.ledger", "PO #"],
    outputExcludes: ["[vdm/po.failed]"],
  },
  {
    id: "po-unchecked",
    expect: "po.inconclusive",
    description: "PO with internal type error reports po.inconclusive as tool limitation with source location",
    edits: [
      { file: "structure/model.c4", find: "  user = actor 'User'", replace: "  user = actor 'User'\n  keep = system 'Keep' {\n    #contract\n  }" },
      { file: "theory/ids.vdmsl", find: null, replace: "module ids\nexports\n  types Ref\ndefinitions\ntypes\n  Ref = token;\nend ids\n" },
      {
        file: "contract/keep.vdmsl",
        find: null,
        replace: `module keep
imports
  from ids types Ref
exports
  types struct Gone
  operations
    take : ids\`Ref ==> ids\`Ref | Gone
definitions
types
  Gone = <Gone>;
state Store of
  held : set of ids\`Ref
init s == s = mk_Store({})
end
operations
  take(x : ids\`Ref) r : ids\`Ref | Gone
  ext wr held
  post (x in set held~ and r = x and held = held~ \\ {x}) or
       (x not in set held~ and r = <Gone> and held = held~);
end keep
`,
      },
    ],
    regen: true,
    expectPass: true,
    outputIncludes: [
      "info [vdm/po.inconclusive] element keep @",
      "keep.vdmsl:16:3",
      "keep`take (OP_SATISFIABILITY): not run",
      "tool limitation and not a design error",
      "2336",
      "POG: Unable to resolve type name 'Ref'",
      "QuickCheck: ",
      "notRun=1",
    ],
    outputExcludes: ["[vdm/po.failed]"],
  },
  {
    id: "loose-contract-op",
    expect: "spec.loose",
    description: "implicit operation allowing two outcomes for same input/state reports spec.loose (info)",
    edits: [],
    regen: false,
    expectPass: true,
    outputIncludes: [PLACE_LOOSE, "shop_api`place", "place(o1, 1)", "<Accepted>", "<Rejected>"],
  },
  {
    id: "loose-contract-determined",
    expect: "-",
    description: "determined implicit operation does not report spec.loose",
    edits: [{ file: "contract/shop.api.vdmsl", find: "post true;", replace: "post r = <Accepted>;" }],
    regen: false,
    expectPass: true,
    outputExcludes: ["spec.loose"],
  },
  {
    id: "loose-theory-function",
    expect: "spec.loose",
    description: "theory implicit function allowing two outcomes reports spec.loose while determined, explicit, and unspecified functions do not",
    edits: [{ file: THEORY, find: null, replace: LOOSE_ALG }],
    regen: true,
    expectPass: true,
    outputIncludes: ["info [vdm/spec.loose] theory loose_alg", "loose_alg`later", "later(0)"],
    outputExcludes: [
      "loose (underspecified): loose_alg`halve",
      "loose (underspecified): loose_alg`double",
      "loose (underspecified): loose_alg`pending",
      "loose (underspecified): loose_alg`deferred",
    ],
  },
  {
    id: "loose-invariants",
    expect: "spec.loose",
    description: "invariants restrict inputs, pre-state, and outputs so only truly underspecified definitions report spec.loose",
    edits: [
      { file: "structure/model.c4", find: "  user = actor 'User'", replace: "  user = actor 'User'\n  gauge = system 'Gauge' {\n    #contract\n  }" },
      { file: "contract/gauge.vdmsl", find: null, replace: GAUGE },
      { file: "theory/loose_inv.vdmsl", find: null, replace: LOOSE_INV },
    ],
    regen: true,
    expectPass: true,
    outputIncludes: ["loose_inv`real_loose", "real_loose(0)"],
    outputExcludes: [
      "loose (underspecified): loose_inv`even_res",
      "loose (underspecified): loose_inv`pos_only",
      "loose (underspecified): loose_inv`rec_det",
      "loose (underspecified): gauge`raise",
      "loose (underspecified): gauge`fill",
    ],
  },
  {
    id: "loose-scope-inside",
    expect: "spec.loose",
    description: "contract module inside --view closure reports spec.loose",
    edits: [],
    regen: false,
    args: ["--view", "shopLayer"],
    expectPass: true,
    outputIncludes: [PLACE_LOOSE, "shop_api`place", "place(o1, 1)"],
  },
  {
    id: "loose-scope-outside",
    expect: "-",
    description: "contract module outside --view closure omits spec.loose",
    edits: [],
    regen: false,
    args: ["--view", "index"],
    expectPass: true,
    outputExcludes: ["spec.loose"],
  },
  {
    id: "loose-post-equation",
    expect: "spec.loose",
    description: "post equation constructing a new write value outside edit pool still detects both outcomes and reports spec.loose",
    edits: [
      { file: "structure/model.c4", find: "  user = actor 'User'", replace: "  user = actor 'User'\n  kernel = system 'Kernel' {\n    #contract\n  }" },
      { file: "contract/kernel.vdmsl", find: null, replace: KERNEL },
    ],
    regen: true,
    expectPass: true,
    outputIncludes: [
      "kernel`check",
      "check(c1)",
      "<Failed>",
      "Passes(checker = c1)",
      "kernel`refute",
      "refute(c1)",
      "<Passed>",
      "Fails(checker = c1)",
    ],
    outputExcludes: ["spec.loose-incomplete"],
  },
  {
    id: "loose-incomplete",
    expect: "spec.loose-incomplete",
    description: "capped looseness search without two outcomes reports spec.loose-incomplete naming the cap",
    edits: [
      { file: "structure/model.c4", find: "  user = actor 'User'", replace: "  user = actor 'User'\n  capped = system 'Capped' {\n    #contract\n  }" },
      { file: "contract/capped.vdmsl", find: null, replace: CAPPED },
    ],
    regen: true,
    expectPass: true,
    outputIncludes: [
      "info [vdm/spec.loose-incomplete] element capped",
      "capped`late",
      "inputs",
    ],
    outputExcludes: ["inconclusive looseness check for capped`early", "inconclusive looseness check for capped`edge"],
  },
];

export function verifyLoosePairing(): Promise<Verdict> {
  return counted(async () => {
    const dir = scratchDir("ssot-loose-pairing-");
    try {
      const file = join(dir, "big_state.vdmsl");
      writeFileSync(file, BIG_STATE);
      const commands = ["loose", "examples"] as const;
      const stdin = `${commands.map((command) => JSON.stringify(["", command, file])).join("\n")}\n`;
      const { code, stdout, stderr } = await run([vdmProgram(), "-Xmx256m", "-Dvdmj.evalcache=true", "server"], { input: stdin, timeoutMs: 300_000 });
      assert.equal(code, 0, `Vdm server exited ${code} in 256m heap: 16807 states x 2401 args must stream lazily\n${tail(stderr)}`);
      const lines = stdout.trim().split("\n").filter((l) => l.length > 0);
      assert.equal(lines.length, commands.length, `Vdm server line count ${lines.length}:\n${stdout.slice(0, 300)}`);
      let checks = 0;
      for (let i = 0; i < commands.length; i++) {
        const command = commands[i]!;
        assert.deepEqual(operationsOf(lines[i]!), [{ name: "pick", found: true, limits: ["inputs"] }], `Vdm ${command} output: ${lines[i]!.slice(0, 300)}`);
        checks += 2;
      }
      return checks;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

export function verifyLooseBounds(): Promise<Verdict> {
  return counted(async () => {
    const dir = scratchDir("ssot-loose-bounds-");
    try {
      cpSync(BASE, dir, { recursive: true });
      mkdirSync(join(dir, "theory"));
      writeFileSync(join(dir, "theory", "loose_alg.vdmsl"), LOOSE_ALG);
      writeFileSync(join(dir, "contract", "capped.vdmsl"), CAPPED);
      const model = join(dir, "structure", "model.c4");
      writeFileSync(model, readFileSync(model, "utf8").replace("  user = actor 'User'", "  user = actor 'User'\n  capped = system 'Capped' {\n    #contract\n  }"));
      const gen = await ssot(["gen", dir]);
      assert.equal(gen.code, 0, tail(gen.out));
      const reports: string[][] = [];
      for (let run = 0; run < 2; run++) {
        const r = await ssot(["check", dir]);
        assert.equal(r.code, 0, `run ${run + 1} check exited ${r.code}:\n${tail(r.out)}`);
        const outLines = r.out.split("\n");
        const lines = outLines.filter((l, i) => i > 0 && outLines[i - 1]!.includes("[vdm/spec.loose]"));
        const count = (needle: string): number => lines.filter((l) => l.includes(needle)).length;
        assert.equal(count("loose_alg`later"), 1, `at most one diagnostic per def: later\n${lines.join("\n")}`);
        assert.equal(count("capped`early"), 1, `at most one diagnostic per def: early\n${lines.join("\n")}`);
        assert.equal(count("capped`edge"), 1, `edge within limit must still report\n${lines.join("\n")}`);
        assert.equal(count("capped`late"), 0, `late beyond limit must not report\n${lines.join("\n")}`);
        reports.push(lines);
      }
      assert.deepEqual(reports[1], reports[0], "two check runs should produce identical spec.loose lines");
      return 12;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

export function verifyLooseDeadline(): Promise<Verdict> {
  return counted(async () => {
    const dir = scratchDir("ssot-loose-deadline-");
    try {
      cpSync(BASE, dir, { recursive: true });
      writeFileSync(join(dir, "contract", "capped.vdmsl"), CAPPED);
      const model = join(dir, "structure", "model.c4");
      writeFileSync(model, readFileSync(model, "utf8").replace("  user = actor 'User'", "  user = actor 'User'\n  capped = system 'Capped' {\n    #contract\n  }"));
      const gen = await ssot(["gen", dir]);
      assert.equal(gen.code, 0, tail(gen.out));
      const r = await ssot(["check", dir, "--samples", "10", "--steps", "12", "--deadline", "0.05"]);
      assert.equal(r.code, 3, `check exceeding --deadline should exit 3, got ${r.code}:\n${tail(r.out)}`);
      assert.ok(r.out.includes("warning [runtime/resource.deadline] global @ -") && r.out.includes("0.05s") && /deadline/i.test(r.out), `expected runtime/resource.deadline:\n${tail(r.out)}`);
      assert.ok(/^INCOMPLETE\b/m.test(r.out), `expected INCOMPLETE:\n${tail(r.out)}`);
      assert.ok(!r.out.includes("VDM program"), `helper termination should not crash:\n${tail(r.out)}`);
      assert.ok(!/^error /m.test(r.out), `expected no error diagnostic:\n${tail(r.out)}`);
      return 5;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
