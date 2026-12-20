import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { vdmClassesDir } from "../../scripts/src/compile/vdm";
import { vdmClasspath } from "../../scripts/src/install";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";
import type { Mutation } from "../mutations";
import { counted, type Verdict } from "../verdict";

const BASE = join(import.meta.dir, "..", "base");

interface Ran {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

async function spawn(cmd: readonly string[]): Promise<Ran> {
  const proc = Bun.spawn([...cmd], { stdout: "pipe", stderr: "pipe", stdin: "ignore", timeout: 300_000, killSignal: "SIGKILL" });
  const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
  return { code, stdout, stderr };
}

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
  if (!("modules" in parsed)) throw new Error(`Vdm.java 的输出里没有 modules：${stdout.slice(0, 300)}`);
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
const PLACE_MESSAGE = "未定：shop_api`place 在输入 place(o1, 1) 上允许两个不同的结果：返回 <Accepted>；返回 <Rejected>。规格不规定选哪个";

export const mutations: readonly Mutation[] = [
  {
    id: "po-unknown",
    expect: "po.unknown",
    description: "QuickCheck 既没证明也没找到反例的证明义务报 po.unknown（info），不再报 contract.po",
    edits: [],
    regen: false,
    expectPass: true,
    outputIncludes: ["info [vdm/po.unknown] element shop.ledger", "未知：工具既没有证明，也没有找到反例；PO #"],
    outputExcludes: ["[vdm/contract.po]"],
  },
  {
    id: "po-unchecked",
    expect: "po.unknown",
    description: "证明义务自身有类型错误而未被 QuickCheck 检查时，po.unknown 说明未检查并带出该义务的错误位置与原文，不说成没证出也没找到反例",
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
      "info [vdm/po.unknown] element keep @",
      "keep.vdmsl:16:3",
      "未检查：QuickCheck 没有检查这条证明义务，结论未知；PO #",
      "keep`take (OP_SATISFIABILITY): UNCHECKED; not checkable; PO has errors；错误 2336，证明义务表达式第 2 行第 13 列：POG: Unable to resolve type name 'Ref'（该行：  exists r:(Ref /* opaque */ | Gone), newstate:Store & post_take(x, r, oldstate, newstate))）",
      "QuickCheck: ",
      "UNCHECKED=1",
    ],
    outputExcludes: ["也没有找到反例；PO #3 keep`take"],
  },
  {
    id: "loose-contract-op",
    expect: "spec.loose",
    description: "隐式操作在同一输入与调用前状态上允许两个不同结果时报 spec.loose（info）",
    edits: [],
    regen: false,
    expectPass: true,
    outputIncludes: [PLACE_LOOSE, PLACE_MESSAGE],
  },
  {
    id: "loose-contract-determined",
    expect: "-",
    description: "结果被 post 唯一确定的隐式操作不报 spec.loose",
    edits: [{ file: "contract/shop.api.vdmsl", find: "post true;", replace: "post r = <Accepted>;" }],
    regen: false,
    expectPass: true,
    outputExcludes: ["spec.loose"],
  },
  {
    id: "loose-theory-function",
    expect: "spec.loose",
    description: "理论模块的隐式函数在同一输入上允许两个结果时报 spec.loose；结果唯一的隐式函数、显式函数与 is not yet specified 的函数不报",
    edits: [{ file: THEORY, find: null, replace: LOOSE_ALG }],
    regen: true,
    expectPass: true,
    outputIncludes: ["info [vdm/spec.loose] theory loose_alg", "未定：loose_alg`later 在输入 later(0) 上允许两个不同的结果：返回 0；返回 1。规格不规定选哪个"],
    outputExcludes: ["loose_alg`halve 在输入", "loose_alg`double 在输入", "loose_alg`pending 在输入", "loose_alg`deferred 在输入"],
  },
  {
    id: "loose-invariants",
    expect: "spec.loose",
    description: "类型、记录、字段与状态字段上的 inv 限制输入、调用前状态与结果：只在违反 inv 的值上才允许两个结果的函数与操作不报 spec.loose，真正未定的函数照报",
    edits: [
      { file: "structure/model.c4", find: "  user = actor 'User'", replace: "  user = actor 'User'\n  gauge = system 'Gauge' {\n    #contract\n  }" },
      { file: "contract/gauge.vdmsl", find: null, replace: GAUGE },
      { file: "theory/loose_inv.vdmsl", find: null, replace: LOOSE_INV },
    ],
    regen: true,
    expectPass: true,
    outputIncludes: ["未定：loose_inv`real_loose 在输入 real_loose(0) 上允许两个不同的结果：返回 0；返回 1。规格不规定选哪个"],
    outputExcludes: ["loose_inv`even_res 在输入", "loose_inv`pos_only 在输入", "loose_inv`rec_det 在输入", "gauge`raise 在输入", "gauge`fill 在输入"],
  },
  {
    id: "loose-scope-inside",
    expect: "spec.loose",
    description: "--scope 闭包内的契约模块照报 spec.loose",
    edits: [],
    regen: false,
    args: ["--scope", "shopLayer"],
    expectPass: true,
    outputIncludes: [PLACE_LOOSE, PLACE_MESSAGE],
  },
  {
    id: "loose-scope-outside",
    expect: "-",
    description: "--scope 闭包外的契约模块不报 spec.loose",
    edits: [],
    regen: false,
    args: ["--scope", "index"],
    expectPass: true,
    outputExcludes: ["spec.loose"],
  },
  {
    id: "loose-post-equation",
    expect: "spec.loose",
    description: "post 用等式给出写入字段的新值、而这个值不在逐项改动的取值池里时，照样找到两个结果并报 spec.loose；同形的两个端口都报",
    edits: [
      { file: "structure/model.c4", find: "  user = actor 'User'", replace: "  user = actor 'User'\n  kernel = system 'Kernel' {\n    #contract\n  }" },
      { file: "contract/kernel.vdmsl", find: null, replace: KERNEL },
    ],
    regen: true,
    expectPass: true,
    outputIncludes: [
      "未定：kernel`check 在输入 check(c1)（调用前 thms = ∅） 上允许两个不同的结果：返回 <Failed>，thms = ∅；返回 t1，thms = {t1↦Thm(spec = {Passes(checker = c1)})}。规格不规定选哪个",
      "未定：kernel`refute 在输入 refute(c1)（调用前 thms = ∅） 上允许两个不同的结果：返回 <Passed>，thms = ∅；返回 t1，thms = {t1↦Thm(spec = {Fails(checker = c1)})}。规格不规定选哪个",
    ],
    outputExcludes: ["spec.loose-incomplete"],
  },
  {
    id: "loose-incomplete",
    expect: "spec.loose-incomplete",
    description: "未定搜索被上限截断且上限之内没有两个结果时报 spec.loose-incomplete（info），写明哪个上限；搜索完整或已找到两个结果的操作不报它",
    edits: [
      { file: "structure/model.c4", find: "  user = actor 'User'", replace: "  user = actor 'User'\n  capped = system 'Capped' {\n    #contract\n  }" },
      { file: "contract/capped.vdmsl", find: null, replace: CAPPED },
    ],
    regen: true,
    expectPass: true,
    outputIncludes: [
      "info [vdm/spec.loose-incomplete] element capped",
      "未知：capped`late 的未定搜索没有跑完（输入与调用前状态的枚举达到上限），上限之内没有找到同一输入上允许两个不同结果的例子；规格在这里是否允许多个结果未知",
    ],
    outputExcludes: ["capped`early 的未定搜索", "capped`edge 的未定搜索"],
  },
];

export function verifyLoosePairing(): Promise<Verdict> {
  return counted(async () => {
    const dir = scratchDir("ssot-loose-pairing-");
    try {
      const file = join(dir, "big_state.vdmsl");
      writeFileSync(file, BIG_STATE);
      const cp = `${await vdmClassesDir()}${delimiter}${vdmClasspath()}`;
      const commands = ["loose", "examples"] as const;
      const stdin = `${commands.map((command) => JSON.stringify(["", command, file])).join("\n")}\n`;
      const proc = Bun.spawn(["java", "-Xmx256m", "-XX:+UseSerialGC", "-XX:TieredStopAtLevel=1", "-XX:ActiveProcessorCount=1", "-cp", cp, "Vdm", "server"], {
        stdin: new TextEncoder().encode(stdin),
        stdout: "pipe",
        stderr: "pipe",
        timeout: 300_000,
        killSignal: "SIGKILL",
      });
      const [stdout, stderr, code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
      assert.equal(code, 0, `Vdm server 在 256m 堆里以 ${code} 退出：5 个状态字段（16807 个状态）× 4 个参数（2401 行）约 4 千万个配对必须惰性产出，不能先全部放进内存\n${tail(stderr)}`);
      const lines = stdout.trim().split("\n").filter((l) => l.length > 0);
      assert.equal(lines.length, commands.length, `Vdm server 输出行数 ${lines.length}：\n${stdout.slice(0, 300)}`);
      let checks = 0;
      for (let i = 0; i < commands.length; i++) {
        const command = commands[i]!;
        assert.deepEqual(operationsOf(lines[i]!), [{ name: "pick", found: true, limits: ["inputs"] }], `Vdm ${command} 的输出：${lines[i]!.slice(0, 300)}`);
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
        assert.equal(r.code, 0, `第 ${run + 1} 次 check 以 ${r.code} 退出：\n${tail(r.out)}`);
        const lines = r.out.split("\n").filter((l) => l.startsWith("    未定："));
        const count = (needle: string): number => lines.filter((l) => l.includes(needle)).length;
        assert.equal(count("loose_alg`later 在输入"), 1, `每个定义至多一条：later 对每个输入都有两个结果，只报一条\n${lines.join("\n")}`);
        assert.equal(count("capped`early 在输入"), 1, `每个定义至多一条：early 对每个输入都有两个结果，只报一条\n${lines.join("\n")}`);
        assert.equal(count("capped`edge 在输入"), 1, `枚举没有超过上限时，只有最后一个配对才未定的操作照样报出\n${lines.join("\n")}`);
        assert.equal(count("capped`late 在输入"), 0, `枚举超过上限（117649 个配对 > 20000）后，只有上限之外的配对才未定的操作不报\n${lines.join("\n")}`);
        reports.push(lines);
      }
      assert.deepEqual(reports[1], reports[0], "枚举超过上限时两次 check 的 spec.loose 完全相同");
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
      assert.equal(r.code, 3, `超过 --deadline 时 check 以 3 退出，实际 ${r.code}：\n${tail(r.out)}`);
      assert.ok(r.out.includes("warning [quint/resource.deadline] global @ -\n    语义未定枚举超过截止 0.05s 被终止；验证未完成"), `语义未定枚举超时报 resource.deadline：\n${tail(r.out)}`);
      assert.ok(r.out.includes("\nINCOMPLETE 全量："), `结论是 INCOMPLETE：\n${tail(r.out)}`);
      assert.ok(!r.out.includes("Vdm.java"), `不因 helper 被终止而崩溃：\n${tail(r.out)}`);
      assert.ok(!/^error /m.test(r.out), `没有 error 级诊断：\n${tail(r.out)}`);
      return 5;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
