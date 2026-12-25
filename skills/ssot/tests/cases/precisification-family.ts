import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { type Blocks, factorFamily } from "../../scripts/src/family";
import { runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";
import { type Verdict, guarded } from "../verdict";

const BASE = join(import.meta.dirname, "..", "base");
const CHECK_FAST = ["--samples", "5", "--steps", "8"] as const;
const API = "contract/shop.api";
const FAMILY = /^(?:warning|error) \[precisification\/precisification\.(duplicate-variant|partial-coverage|cartesian-product)\]/;

const bitsOf = (count: number, width: number): Blocks[] => Array.from({ length: width }, (_, bit) => Array.from({ length: count }, (_, i) => (i >> bit) & 1));

function factoringChecks(ok: (cond: boolean, message: string) => void): void {
  const shape = (blocks: readonly Blocks[]): string => {
    const f = factorFamily(blocks);
    switch (f.kind) {
      case "none": return "none";
      case "undecided": return `undecided ${f.members}`;
      case "product": return `product ${f.members} ${f.choices.map((c) => c.join("+")).sort().join(" x ")}`;
      case "incomplete": return `incomplete ${f.members}/${f.combinations} ${f.choices.map((c) => c.join("+")).sort().join(" x ")}`;
    }
  };
  const expect = (name: string, blocks: readonly Blocks[], want: string): void => {
    const started = performance.now();
    const got = shape(blocks);
    const elapsed = performance.now() - started;
    ok(got === want, `${name}：应为 ${want}，实际 ${got}`);
    ok(elapsed < 3_000, `${name}：用了 ${Math.round(elapsed)}ms`);
  };
  const without = (blocks: readonly Blocks[], dropped: number): Blocks[] => blocks.map((b) => b.filter((_, i) => i !== dropped));
  const grid: Blocks[] = [Array.from({ length: 9 }, (_, i) => i % 3), Array.from({ length: 9 }, (_, i) => Math.floor(i / 3))];
  expect("2x2x2", bitsOf(8, 3), "product 8 0 x 1 x 2");
  expect("2x2x2 缺 1", without(bitsOf(8, 3), 7), "incomplete 7/8 0 x 1 x 2");
  expect("3x3", grid, "product 9 0 x 1");
  expect("3x3 缺 1", without(grid, 8), "incomplete 8/9 0 x 1");
  expect("2x2 缺 1 只是 3 个候选", without(bitsOf(4, 2), 3), "none");
  expect("单一问题 9 个候选", [Array.from({ length: 9 }, (_, i) => i)], "none");
  expect("一个问题改两个文件", [Array.from({ length: 9 }, (_, i) => i), Array.from({ length: 9 }, (_, i) => (i === 4 ? 1 : 0))], "none");
  expect("63 组各自只区分一个候选", Array.from({ length: 63 }, (_, group) => Array.from({ length: 64 }, (_, i) => (i === group ? 1 : 0))), "none");
  expect("2 的 6 次方", bitsOf(64, 6), "product 64 0 x 1 x 2 x 3 x 4 x 5");
  const first = shape(Array.from({ length: 40 }, (_, group) => Array.from({ length: 60 }, (_, i) => ((i * (group + 3) + ((i * i) % (group + 5))) % 4 < 2 ? 0 : 1))));
  ok(first === shape(Array.from({ length: 40 }, (_, group) => Array.from({ length: 60 }, (_, i) => ((i * (group + 3) + ((i * i) % (group + 5))) % 4 < 2 ? 0 : 1)))), `同一输入两次结果应相同：${first}`);
}

const rounding = (body: string, note = "rounding"): string => `-- ${note}
module pricing
exports
  functions
    roundFee : nat -> nat
definitions
functions
  roundFee : nat -> nat
  roundFee(n) == ${body};
end pricing
`;

const discount = (rate: number): string => rounding(`n - n div ${rate}`).replaceAll("pricing", "discount").replaceAll("roundFee", "rebate");

const theoryModule = (name: string, step: number): string => rounding(`n + ${step}`).replaceAll("pricing", name);

const theoryVariants = (table: Readonly<Record<string, Readonly<Record<string, number>>>>): Record<string, string> =>
  Object.fromEntries(Object.entries(table).flatMap(([name, steps]) => Object.entries(steps).map(([prec, step]) => [`theory/${name}@${prec}.vdmsl`, theoryModule(name, step)])));

interface Found {
  readonly rule: string;
  readonly header: string;
  readonly message: string;
}

function familyWarnings(out: string): Found[] {
  const lines = out.split("\n");
  return lines.flatMap((header, i) => {
    const rule = FAMILY.exec(header)?.[1];
    return rule === undefined ? [] : [{ rule, header, message: lines[i + 1]!.trim() }];
  });
}

export function verifyPrecisificationFamily(): Promise<Verdict> {
  return guarded(async (ok) => {
    const root = realpathSync(scratchDir("ssot-precisification-family-"));
    const api = readFileSync(join(BASE, `${API}.vdmsl`), "utf8");
    assert.ok(api.includes("pre amount > 0"));
    const strict = api.replace("pre amount > 0", "pre amount > 0 and amount < 1000");
    const flow = readFileSync(join(BASE, "behavior/flow.qnt"), "utf8");
    const design = (name: string, files: Readonly<Record<string, string>>, removed: readonly string[] = []): string => {
      const dir = join(root, name);
      cpSync(BASE, dir, { recursive: true });
      for (const path of removed) rmSync(join(dir, path));
      for (const [path, content] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), content);
      }
      return dir;
    };
    const run = async (dir: string): Promise<{ readonly gen: Found[]; readonly check: Found[]; readonly out: string }> => {
      const gen = await runSsot(["gen", dir]);
      ok(gen.code === 0, `ssot gen 应以 0 退出：\n${gen.out}`);
      const check = await runSsot(["check", dir, ...CHECK_FAST]);
      ok(check.code === 0, `建模缺陷只是 warning，ssot check 应以 0 退出，实际 ${check.code}：\n${check.out}`);
      return { gen: familyWarnings(gen.out), check: familyWarnings(check.out), out: check.out };
    };
    const messages = (found: readonly Found[], rule: string): string[] => found.filter((f) => f.rule === rule).map((f) => f.message);
    try {
      factoringChecks(ok);
      const product = design("product", {
        "theory/pricing@ceil_loose.vdmsl": rounding("n + 1"),
        "theory/pricing@ceil_strict.vdmsl": rounding("n + 1", "same rounding, other remark"),
        "theory/pricing@floor_loose.vdmsl": rounding("n"),
        "theory/pricing@floor_strict.vdmsl": rounding("n"),
        [`${API}@ceil_strict.vdmsl`]: strict,
        [`${API}@floor_strict.vdmsl`]: strict,
        "behavior/flow@ceil_loose.qnt": flow,
      });
      const productRun = await run(product);
      ok(JSON.stringify(productRun.gen) === JSON.stringify(productRun.check), `gen 与 check 应报同样的解释族警告：\n${JSON.stringify([productRun.gen, productRun.check], null, 2)}`);
      const duplicates = messages(productRun.check, "duplicate-variant");
      ok(duplicates.length === 4, `应报 4 组重复变体：\n${duplicates.join("\n")}`);
      ok(duplicates.some((m) => m.includes("behavior/flow@ceil_loose.qnt = shared file of behavior/flow")), `与共用文件相同的变体须指明路径：\n${duplicates.join("\n")}`);
      ok(duplicates.some((m) => m.includes("theory/pricing@ceil_loose.vdmsl, theory/pricing@ceil_strict.vdmsl")), `只有注释不同的变体仍是重复：\n${duplicates.join("\n")}`);
      ok(duplicates.some((m) => m.includes("contract/shop.api@ceil_strict.vdmsl, contract/shop.api@floor_strict.vdmsl")), `同组变体互相重复须指明路径：\n${duplicates.join("\n")}`);
      const products = messages(productRun.check, "cartesian-product");
      ok(
        products.length === 1 && products[0]!.includes("contract/shop.api {ceil_loose, floor_loose | ceil_strict, floor_strict}") && products[0]!.includes("theory/pricing {ceil_loose, ceil_strict | floor_loose, floor_strict}"),
        `笛卡尔积须指明文件组与各自的划分：\n${products.join("\n")}`,
      );
      ok(messages(productRun.check, "partial-coverage").length === 0, `有共用文件或覆盖全部名称的组不报缺失：\n${productRun.out}`);
      const visible = await runSsot(["status", product]);
      const visibleJson = JSON.parse((await runSsot(["status", product, "--json"])).stdout.trim()) as { readonly kind: string; readonly warnings: readonly string[] };
      ok(visible.stdout.startsWith("frontier: none") && visible.stdout.includes("\nwarning precisification.cartesian-product: "), `status 应显示候选方案族的 warning：\n${visible.out}`);
      ok(visibleJson.kind === "none" && visibleJson.warnings.some((w) => w.startsWith("precisification.cartesian-product: ")), `status --json 应带 warnings：${JSON.stringify(visibleJson)}`);
      const single = await runSsot(["check", product, "--prec", "ceil_loose", ...CHECK_FAST]);
      ok(messages(familyWarnings(single.out), "duplicate-variant").some((m) => m.includes("behavior/flow@ceil_loose.qnt = shared file of behavior/flow;")), `--prec 单查时路径不被改写：\n${single.out}`);

      const disjoint = await run(design("disjoint", {
        "theory/pricing@ceil.vdmsl": rounding("n + 1"),
        "theory/pricing@floor.vdmsl": rounding("n"),
        "theory/discount@member.vdmsl": discount(10),
        "theory/discount@none.vdmsl": discount(100),
      }));
      const partial = messages(disjoint.check, "partial-coverage");
      ok(partial.length === 2 && disjoint.check.length === 2, `应只报 2 组缺失：\n${JSON.stringify(disjoint.check, null, 2)}`);
      ok(partial.some((m) => m.startsWith("theory/pricing ") && m.includes("precisification member, none;")), `须列出 pricing 缺失的名称：\n${partial.join("\n")}`);
      ok(partial.some((m) => m.startsWith("theory/discount ") && m.includes("precisification ceil, floor;")), `须列出 discount 缺失的名称：\n${partial.join("\n")}`);

      const triple = await run(design("triple", {
        "theory/pricing@a1x.vdmsl": rounding("n + 1"),
        "theory/pricing@a1y.vdmsl": rounding("n + 1"),
        "theory/pricing@a2x.vdmsl": rounding("n + 2"),
        "theory/pricing@a2y.vdmsl": rounding("n + 2"),
        "theory/pricing@a3x.vdmsl": rounding("n + 3"),
        "theory/pricing@a3y.vdmsl": rounding("n + 3"),
        "theory/discount@a1x.vdmsl": discount(10),
        "theory/discount@a2x.vdmsl": discount(10),
        "theory/discount@a3x.vdmsl": discount(10),
        "theory/discount.vdmsl": discount(100),
        [`${API}@a1y.vdmsl`]: strict,
        [`${API}@a2y.vdmsl`]: strict,
        [`${API}@a3y.vdmsl`]: strict,
      }));
      const tripleProducts = messages(triple.check, "cartesian-product");
      ok(
        tripleProducts.length === 1 && tripleProducts[0]!.includes("contract/shop.api + theory/discount {a1x, a2x, a3x | a1y, a2y, a3y}") && tripleProducts[0]!.includes("theory/pricing {a1x, a1y | a2x, a2y | a3x, a3y}"),
        `划分相同的文件组合并为同一维度，3 x 2 也是笛卡尔积：\n${tripleProducts.join("\n")}`,
      );

      const roundingSteps = { ceil_none: 1, ceil_basic: 1, ceil_gold: 1, floor_none: 2, floor_basic: 2, floor_gold: 2 };
      const memberSteps = { ceil_none: 1, ceil_basic: 2, ceil_gold: 2, floor_none: 1, floor_basic: 2, floor_gold: 2 };
      const goldSteps = { ceil_none: 1, ceil_basic: 1, ceil_gold: 2, floor_none: 1, floor_basic: 1, floor_gold: 2 };
      const tierSteps = { ceil_none: 1, ceil_basic: 2, ceil_gold: 3, floor_none: 1, floor_basic: 2, floor_gold: 3 };
      const tierBlocks = "{ceil_basic, floor_basic | ceil_gold, floor_gold | ceil_none, floor_none}";
      const roundingBlocks = "{ceil_basic, ceil_gold, ceil_none | floor_basic, floor_gold, floor_none}";
      const soleProduct = async (name: string, table: Parameters<typeof theoryVariants>[0]): Promise<string> => {
        const found = messages((await run(design(name, theoryVariants(table)))).check, "cartesian-product");
        ok(found.length === 1, `${name} 应只报 1 条笛卡尔积：\n${found.join("\n")}`);
        return found[0] ?? "";
      };

      const coarseFirst = await soleProduct("coarse-first", { eligibility: memberSteps, rebate: tierSteps, rounding: roundingSteps });
      ok(
        coarseFirst.startsWith(`theory/eligibility + theory/rebate ${tierBlocks} x theory/rounding ${roundingBlocks} vary independently`) && !coarseFirst.includes("more than one of these choices"),
        `同一选择下粗细不同的文件组须合在一起，3 x 2 等于全部 6 个：\n${coarseFirst}`,
      );
      const coarseLast = await soleProduct("coarse-last", { arebate: tierSteps, mrounding: roundingSteps, zeligibility: memberSteps });
      ok(coarseLast.startsWith(`theory/arebate + theory/zeligibility ${tierBlocks} x theory/mrounding ${roundingBlocks} vary independently`), `扫描顺序不改变各选择的文件组与划分：\n${coarseLast}`);
      const coarseOnly = await soleProduct("coarse-only", { eligibility: memberSteps, priority: goldSteps, rounding: roundingSteps });
      ok(coarseOnly.startsWith(`theory/eligibility + theory/priority ${tierBlocks} x theory/rounding ${roundingBlocks} vary independently`), `两个粗划分合起来才分得出 3 种取值：\n${coarseOnly}`);
      const spanning = await soleProduct("spanning", {
        invoice: { ceil_none: 1, ceil_basic: 2, ceil_gold: 3, floor_none: 4, floor_basic: 5, floor_gold: 6 },
        rebate: tierSteps,
        rounding: roundingSteps,
      });
      ok(
        spanning.startsWith(`theory/rebate ${tierBlocks} x theory/rounding ${roundingBlocks} vary independently`) && spanning.includes("more than one of these choices changes theory/invoice;"),
        `随多个选择变化的文件组须单独列出：\n${spanning}`,
      );

      const five = { eligibility: { a: 1, b: 2, c: 1, d: 2, e: 2 }, rounding: { a: 1, b: 1, c: 2, d: 2, e: 2 } };
      for (const [name, rebate] of [["five", { a: 1, b: 1, c: 1, d: 1, e: 2 }], ["five-absent", { e: 1 }]] as const) {
        const found = await run(design(name, theoryVariants({ ...five, rebate })));
        ok(messages(found.check, "cartesian-product").length === 0 && messages(found.gen, "cartesian-product").length === 0, `${name}：5 个 precisification 不是笛卡尔积：\n${JSON.stringify(found.check, null, 2)}`);
      }

      const taxed = ["000", "011", "101", "110", "111"].flatMap((bits) => ["x", "y"].map((round) => ({ name: `t${bits}${round}`, bits, round: round === "x" ? 1 : 2 })));
      const stepsOf = (pick: (t: (typeof taxed)[number]) => number): Record<string, number> => Object.fromEntries(taxed.map((t) => [t.name, pick(t)]));
      const bit = (i: number): Record<string, number> => stepsOf((t) => Number(t.bits[i]) + 1);
      for (const name of ["around", "zround"]) {
        const dir = design(`ten-${name}`, theoryVariants({ [name]: stepsOf((t) => t.round), tax: bit(0), tip: bit(1), vat: bit(2) }));
        const stopped = [await runSsot(["check", dir, ...CHECK_FAST]), await runSsot(["gen", dir])];
        for (const run of stopped) {
          ok(run.code === 1 && run.out.includes("error [precisification/precisification.cartesian-product]") && run.out.includes("none of the 10 precisifications was expanded"), `10 个候选的乘积应在展开前报 error 并退出 1，实际 ${run.code}：\n${run.out}`);
          ok(!run.out.includes("po.inconclusive") && !run.out.includes("generated /"), `不应展开任何 precisification：\n${run.out}`);
        }
        const state = await runSsot(["status", dir]);
        const next = JSON.parse(state.stdout.trim()) as { readonly kind: string; readonly skill: string; readonly reason: string; readonly precisifications: unknown };
        ok(state.code === 0 && next.kind === "frontier" && next.skill === "ssot-write-theory" && next.reason.startsWith("precisification.cartesian-product: ") && next.precisifications === "all", `status 应直接指向乘积：\n${state.out}`);
        const one = await runSsot(["check", dir, "--prec", "t000x", ...CHECK_FAST]);
        ok(one.out.includes("warning [precisification/precisification.cartesian-product]") && !one.out.includes("error [precisification/") && !one.out.includes("was expanded"), `--prec 单查时降为 warning 并照常检查：\n${one.out}`);
        const ten = messages(familyWarnings(stopped[0]!.out), "cartesian-product")[0] ?? "";
        const [first, second] = ten.slice(0, ten.indexOf(" vary independently")).split(" x ");
        const [rounds, taxes] = name === "around" ? [first, second] : [second, first];
        ok(
          rounds?.startsWith(`theory/${name} {`) === true && rounds.split(" | ").length === 2 && taxes?.startsWith("theory/tax + theory/tip + theory/vat {") === true && taxes.split(" | ").length === 5,
          `三个文件组合起来才分得出 5 种取值，5 x 2 等于全部 10 个，且与文件名无关：\n${ten}`,
        );
      }

      const seven = Array.from({ length: 7 }, (_, i) => i);
      const partOf = (bit: number): Record<string, number> => Object.fromEntries(seven.map((i) => [`p${i}`, ((i >> bit) & 1) + 1]));
      const missing = await runSsot(["check", design("missing-one", theoryVariants({ tax: partOf(0), tip: partOf(1), vat: partOf(2) })), ...CHECK_FAST]);
      const missingClaim = messages(familyWarnings(missing.out), "cartesian-product")[0] ?? "";
      ok(missing.code === 1 && missing.out.includes("none of the 7 precisifications was expanded") && missingClaim.includes("vary almost independently: 7 of their 8 combinations exist"), `2 x 2 x 2 缺 1 个组合仍是相乘：\n${missing.out}`);

      const absent = await soleProduct("absent", {
        gift: { floor_gold: 1 },
        rebate: tierSteps,
        rounding: roundingSteps,
        surcharge: { ceil_gold: 1, floor_gold: 1 },
      });
      ok(
        absent.startsWith(`theory/rebate + theory/surcharge ${tierBlocks} x theory/rounding ${roundingBlocks} vary independently`) && absent.includes("more than one of these choices changes theory/gift;"),
        `只在部分 precisification 下存在的文件组也要列出：\n${absent}`,
      );

      const legal = await run(design("legal", {
        "theory/pricing@ceil.vdmsl": rounding("n + 1"),
        "theory/pricing@floor.vdmsl": rounding("n"),
        "theory/pricing@half.vdmsl": rounding("n + n mod 2"),
        [`${API}@ceil.vdmsl`]: strict,
        [`${API}@floor.vdmsl`]: strict.replace("< 1000", "< 500"),
      }));
      ok(legal.check.length === 0 && legal.gen.length === 0, `单一模糊点跨层沿用同名且各有实质差异时零警告：\n${JSON.stringify(legal.check, null, 2)}`);

      const overlapping = await run(design("overlapping", {
        "theory/pricing@a.vdmsl": rounding("n + 1"),
        "theory/pricing.vdmsl": rounding("n"),
        [`${API}@b.vdmsl`]: strict,
        "behavior/flow@c.qnt": flow.replace("1.to(3)", "1.to(2)"),
      }));
      ok(overlapping.check.length === 0, `互斥候选各改一个文件不是笛卡尔积：\n${JSON.stringify(overlapping.check, null, 2)}`);

      const invalid = await runSsot(["check", design("invalid", { [`${API}@1x.vdmsl`]: strict }), ...CHECK_FAST]);
      ok(invalid.code === 1 && invalid.out.includes("error [precisification/precisification.name]") && familyWarnings(invalid.out).length === 0, `命名非法仍以 precisification.name error 退出 1：\n${invalid.out}`);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
}
