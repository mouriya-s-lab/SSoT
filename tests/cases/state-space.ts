import assert from "node:assert/strict";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { compileVdm } from "../../cli/src/compile/vdm";
import { format, global } from "../../cli/src/diag";
import { stateSpaceRules } from "../../cli/src/rules/state-space";
import { type SpaceFinding, stateSpaces } from "../../cli/src/state-space";
import { scratchDir } from "../git-scratch";
import type { Mutation } from "../mutations";
import { type Verdict, counted } from "../verdict";

const CHAIN = Array.from({ length: 18 }, (_, i) => `s${i}`);

const SHAPES = `module shapes
exports all
definitions
types
  Id = token;
  Phase = <Open> | <Closed> | <Void>;
  Disjoint :: a : map Id to nat b : set of Id
  inv mk_Disjoint(a, b) == dom a inter b = {};
  DisjointForall :: a : map Id to nat b : set of Id
  inv mk_DisjointForall(a, b) == forall k in set b & k not in set dom a;
  DisjointExists :: a : map Id to nat b : set of Id
  inv mk_DisjointExists(a, b) == not exists k in set dom a & k in set b;
  DisjointField :: a : map Id to nat b : set of Id
  inv r == dom r.a inter r.b = {};
  Three :: a : map Id to nat b : map Id to nat c : set of Id
  inv mk_Three(a, b, c) == dom a inter dom b = {} and (dom a union dom b) inter c = {};
  Flags :: base : map Id to nat a : set of Id b : set of Id
  inv mk_Flags(base, a, b) == a subset dom base and b subset dom base;
  FlagsApart :: base : map Id to nat a : set of Id b : set of Id c : set of Id
  inv mk_FlagsApart(base, a, b, c) == a subset dom base and b subset dom base and c subset dom base and a inter b = {};
  Nested :: base : map Id to nat a : set of Id b : set of Id
  inv mk_Nested(base, a, b) == b subset a and a subset dom base;
  Tagged :: phase : map Id to Phase closedAt : map Id to nat
  inv mk_Tagged(p, c) == dom c = {k | k in set dom p & p(k) = <Closed>};
  Unary :: base : map Id to set of nat a : map Id to Phase
  inv mk_Unary(b, a) == (forall k in set dom b & b(k) <> {}) and dom a subset dom b and (forall k in set dom a & a(k) <> <Void>);
  Foreign :: orders : set of Id items : map nat to Id
  inv mk_Foreign(o, i) == rng i subset o;
  Pair :: holder : [Id] window : [Id]
  inv mk_Pair(h, w) == (h = nil) <=> (w = nil);
  Status :: phase : Phase closedAt : [nat] reason : [nat]
  inv s == (s.phase = <Closed> <=> s.closedAt <> nil) and (s.reason <> nil => s.phase = <Void>);
  Split :: left : set of Id right : set of Id
  inv mk_Split(l, r) == l inter r = {};
  ThreeSets :: open : set of Id closed : set of Id gone : set of Id
  inv mk_ThreeSets(o, c, g) == o inter c = {} and (o union c) inter g = {};
  HalfRead :: a : map Id to nat b : map Id to nat c : map Id to nat
  inv mk_HalfRead(a, b, c) == dom a inter dom b = {} and opaque(a, c);
  Helped :: p : map Id to Phase c : map Id to nat
  inv mk_Helped(p, c) == consistent[Id](p, c);
  Unread :: a : map Id to nat b : map Id to nat
  inv mk_Unread(a, b) == opaque(a, b);
  Tangled :: ${CHAIN.map((s) => `${s} : map Id to nat`).join(" ")}
  inv mk_Tangled(${CHAIN.join(", ")}) == ${CHAIN.slice(1).map((s, i) => `dom ${s} inter dom ${CHAIN[i]!} = {}`).join(" and ")};
functions
  consistent[@K] : (map @K to Phase) * (map @K to nat) -> bool
  consistent(phase, closed) ==
    let done = {k | k in set dom phase & phase(k) = <Closed>} in dom closed = done;
  opaque : (map Id to nat) * (map Id to nat) -> bool
  opaque(a, b) == is not yet specified
end shapes
`;

const LAYERED = `module layered
exports all
definitions
types
  Id = token
state Box of
  name : map Id to nat
  size : map Id to nat
  mark : set of Id
inv mk_Box(n, s, -) == dom n = dom s
init b == b = mk_Box({|->}, {|->}, {})
end
operations
  add(i : Id)
  ext wr name, size
  post name = name~ ++ {i |-> 0} and size = size~ ++ {i |-> 0};
end layered
`;

const ISOLATED = LAYERED.replaceAll("layered", "isolated").replace(
  "end isolated",
  "  resize(i : Id)\n  ext wr size\n  pre i in set dom size\n  post size = size~ ++ {i |-> 1};\nend isolated",
);

function shown(f: SpaceFinding): string {
  switch (f.kind) {
    case "illegal": return `illegal ${f.legal}/${f.illegal} ${f.fields.join(",")}`;
    case "entangled": return `entangled ${f.combinations}`;
    case "copresent": return `copresent ${f.fields.join(",")}`;
    case "unrelated": return `unrelated ${f.groups.map((g) => g.join("+")).join("|")}`;
    case "unjudged": return `unjudged ${f.fields.join(",")}`;
  }
}

const EXPECTED: Readonly<Record<string, { readonly found: readonly string[]; readonly reported: readonly string[] }>> = {
  "shapes`Disjoint": { found: ["illegal 2/1 a,b"], reported: ["warning spec.illegal-states"] },
  "shapes`DisjointForall": { found: ["illegal 2/1 a,b"], reported: ["warning spec.illegal-states"] },
  "shapes`DisjointExists": { found: ["illegal 2/1 a,b"], reported: ["warning spec.illegal-states"] },
  "shapes`DisjointField": { found: ["illegal 2/1 a,b"], reported: ["warning spec.illegal-states"] },
  "shapes`Three": { found: ["illegal 3/4 a,b,c"], reported: ["error spec.illegal-states"] },
  "shapes`FlagsApart": { found: ["illegal 3/1 a,b"], reported: ["warning spec.illegal-states"] },
  "shapes`Nested": { found: ["illegal 3/1 a,b"], reported: ["warning spec.illegal-states"] },
  "shapes`Tagged": { found: ["illegal 2/2 phase,closedAt"], reported: ["warning spec.illegal-states"] },
  "shapes`Pair": { found: ["illegal 2/2 holder,window"], reported: ["warning spec.illegal-states"] },
  "shapes`Status": { found: ["illegal 4/8 phase,closedAt,reason"], reported: ["error spec.illegal-states"] },
  "shapes`Split": { found: ["illegal 2/1 left,right"], reported: ["warning spec.illegal-states"] },
  "shapes`ThreeSets": { found: ["illegal 3/4 open,closed,gone"], reported: ["error spec.illegal-states"] },
  "shapes`HalfRead": { found: ["illegal 2/1 a,b", "unjudged a,c"], reported: ["warning spec.illegal-states", "info hint.unjudged-inv"] },
  "shapes`Helped": { found: ["illegal 2/2 p,c"], reported: ["warning spec.illegal-states"] },
  "shapes`Unread": { found: ["unjudged a,b"], reported: ["info hint.unjudged-inv"] },
  "shapes`Tangled": { found: [`entangled ${2 ** CHAIN.length}`], reported: ["error spec.illegal-states"] },
  "layered`Box": { found: ["copresent name,size", "unrelated name+size|mark"], reported: ["warning spec.split-record", "info hint.unstated-relation"] },
  "isolated`Box": { found: ["copresent name,size", "unrelated name+size|mark"], reported: ["warning spec.split-record", "info hint.unstated-relation"] },
};

export function verifyStateSpace(): Promise<Verdict> {
  return counted(async () => {
    const dir = scratchDir("ssot-state-space-");
    try {
      const files = Object.entries({ shapes: SHAPES, layered: LAYERED, isolated: ISOLATED }).map(([name, text]) => {
        const file = join(dir, `${name}.vdmsl`);
        writeFileSync(file, text);
        return file;
      });
      const compiled = await compileVdm(files, () => global);
      assert.equal(compiled.kind, "ok", compiled.diagnostics.map(format).join("\n"));
      if (compiled.kind !== "ok") throw new Error("state space fixture did not compile");
      const { project } = compiled;
      const started = performance.now();
      const found = new Map<string, readonly string[]>(project.modules.flatMap((m) => stateSpaces(project, m).map((s) => [`${m.name}\`${s.owner.name}`, s.findings.map(shown)] as const)));
      const elapsed = performance.now() - started;
      assert.deepEqual([...found.keys()].sort(), Object.keys(EXPECTED).sort(), "Flags, Unary, and Foreign are valid product types and should have zero findings");
      const diagnostics = stateSpaceRules(project, () => global);
      for (const [owner, { found: findings, reported }] of Object.entries(EXPECTED)) {
        assert.deepEqual(found.get(owner), findings, owner);
        const mine = diagnostics.filter((d) => new RegExp(`(^|in )${owner}:`).test(d.message));
        assert.deepEqual(mine.map((d) => `${d.severity} ${d.rule}`), reported, `${owner}: ${mine.map(format).join("\n")}`);
      }
      assert.ok(elapsed < 2_000, `state-space analysis took ${Math.round(elapsed)}ms`);
      const three = diagnostics.find((d) => d.message.includes("shapes`Three"))!.message;
      assert.ok(three.includes("only 3 of their 7 combinations") && three.includes("a and c without b"), three);
      const isolated = diagnostics.find((d) => d.message.includes("isolated`Box: name, size"))!.message;
      assert.ok(isolated.includes("resize writes only some of these fields, so after merging their post must also state what stays unchanged"), isolated);
      return Object.keys(EXPECTED).length * 2 + 4;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}

const lanes = (inv: string): string => `module lanes
exports
  types struct Lanes
  functions free : Lanes +> bool
definitions
types
  Lane = token;
  Lanes :: waiting : map Lane to nat running : map Lane to nat done : map Lane to nat
  inv mk_Lanes(w, r, d) == ${inv}
functions
  free(l : Lanes) b : bool
  pre l.waiting <> {|->}
  post b = (l.running = {|->});
end lanes
`;

export const mutations: readonly Mutation[] = [
  {
    id: "illegal-states-error",
    expect: "spec.illegal-states",
    description: "three mutually exclusive maps have more illegal than legal combinations: reports error and blocks module exploration",
    regen: false,
    edits: [{ file: "theory/lanes.vdmsl", find: null, replace: lanes("dom w inter dom r = {} and dom w inter dom d = {} and dom r inter dom d = {}") }],
    outputIncludes: ["error [vdm/spec.illegal-states] theory lanes", "inv allows only 3 of their 7 combinations", "write one union type with a variant per legal combination", "warning [vdm/po.blocked] theory lanes"],
  },
  {
    id: "illegal-states-warning",
    expect: "spec.illegal-states",
    description: "two mutually exclusive maps report warning only without blocking exploration",
    regen: true,
    expectPass: true,
    edits: [{ file: "theory/lanes.vdmsl", find: null, replace: lanes("dom w inter dom r = {}") }],
    outputIncludes: ["warning [vdm/spec.illegal-states] theory lanes", "inv allows only 2 of their 3 combinations"],
    outputExcludes: ["po.blocked"],
  },
];
