import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { SIMULATION_SHARDS, rustEvaluatorExe } from "../../cli/src/compile/quint";
import { type RunSsotResult, runSsot } from "../cli-exec";
import { scratchDir } from "../git-scratch";
import { run } from "../process";
import { type Check, type Verdict, guarded } from "../verdict";

const BASE = join(import.meta.dirname, "..", "base");
const FLOW = "behavior/flow.qnt";
const SAMPLES = 100;
const MORE_SAMPLES = 400;
const GROWTH = 1.2;
const VARIABLES = ["lastCall", "ledger", "placed"] as const;

interface FlowState {
  readonly [name: string]: unknown;
  readonly ledger: { readonly closed: { readonly "#set": readonly unknown[] } };
}

interface FlowTrace {
  readonly states: readonly FlowState[];
}

interface SampledTrace {
  readonly seed: string;
  readonly violates: boolean;
  readonly trace: FlowTrace;
}

interface EvaluatorCall {
  readonly input: string;
  readonly outputFile: string;
  readonly model: string;
  readonly seed: string;
  readonly samples: number;
  readonly steps: number;
  readonly stoppingObservations: readonly number[];
}

interface ParsedModel {
  readonly table: Readonly<Record<string, { readonly id: number }>>;
  readonly main: string;
  readonly init: unknown;
  readonly step: unknown;
  readonly invariants: unknown;
  readonly observations: unknown;
}

interface RecordedCheck extends RunSsotResult {
  readonly calls: readonly EvaluatorCall[];
  readonly retained: string | null;
}

const pricing = (body: string): string => `-- rounding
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

function contentOf({ table, main, init, step, invariants, observations }: ParsedModel): string {
  const definitions = new Map<number, string>();
  const withoutIds = (part: unknown): string => JSON.stringify(part, (key, value: unknown) => {
    if (key !== "id") return value;
    const definition = table[String(value)];
    if (definition !== undefined && !definitions.has(definition.id)) {
      definitions.set(definition.id, "");
      definitions.set(definition.id, withoutIds(definition));
    }
    return undefined;
  });
  const entry = withoutIds({ main, init, step, invariants, observations });
  return JSON.stringify([entry, [...definitions.values()].sort()]);
}

function readCall(dir: string): EvaluatorCall {
  const input = readFileSync(join(dir, "in"), "utf8");
  const fields = JSON.parse(input) as { readonly parsed: ParsedModel; readonly nruns: number; readonly nsteps: number; readonly stopping_observations: readonly number[] };
  const seeds = [...input.matchAll(/"seed":(\d+)/g)];
  assert.equal(seeds.length, 1, `evaluator input should contain exactly 1 seed, got ${seeds.length}: ${dir}`);
  return {
    input,
    outputFile: join(dir, "out"),
    model: contentOf(fields.parsed),
    seed: seeds[0]![1]!,
    samples: fields.nruns,
    steps: fields.nsteps,
    stoppingObservations: fields.stopping_observations,
  };
}

function readTraces(output: string): readonly SampledTrace[] {
  const { bestTraces } = JSON.parse(output) as { readonly bestTraces: readonly { readonly result: boolean; readonly states: FlowTrace }[] };
  const seeds = [...output.matchAll(/"seed":(\d+)/g)];
  assert.equal(seeds.length, bestTraces.length, `evaluator returned ${bestTraces.length} traces, but ${seeds.length} seeds`);
  return bestTraces.map((t, i) => ({ seed: seeds[i]![1]!, violates: !t.result, trace: t.states }));
}

async function sameSamples(ok: Check, name: string, evaluator: string, checked: RecordedCheck): Promise<void> {
  const undirected = checked.calls.filter((c) => c.stoppingObservations.length === 0).map((call) => ({ call, traces: readTraces(readFileSync(call.outputFile, "utf8")) }));
  const next = new Map(undirected.map((from) => [from, undirected.find((to) => to.call.seed !== from.call.seed && from.traces.some((t) => t.seed === to.call.seed))]));
  const followers = new Set(next.values());
  const chains = undirected.filter((batch) => !followers.has(batch)).map((first) => {
    const batches = [first];
    for (let batch = next.get(first); batch !== undefined; batch = next.get(batch)) batches.push(batch);
    return { first: first.call, batches, samples: batches.reduce((sum, b) => sum + b.call.samples, 1 - batches.length) };
  });
  const sizes = chains.map((c) => c.batches.map((b) => b.call.samples).join("+")).join(", ");
  ok(chains.length === SIMULATION_SHARDS, `${name}: undirected simulation should split into ${SIMULATION_SHARDS} batch chains, got ${chains.length}: ${sizes}`);
  const sampled = chains.reduce((sum, c) => sum + c.samples, 0);
  const reported = /^info behavior flow: simulated (\d+) trace\(s\)/m.exec(checked.stdout)?.[1];
  ok(sampled === SAMPLES && reported === String(SAMPLES), `${name}: batches should total ${SAMPLES} samples, got ${sampled}, check reported ${reported}:\n${checked.out}`);
  for (const chain of chains) {
    const input = chain.first.input.replace(/"nruns":\d+/, `"nruns":${chain.samples}`).replace(/"ntraces":\d+/, `"ntraces":${chain.samples}`);
    const whole = await run([evaluator, "simulate-from-stdin"], { input });
    assert.equal(whole.code, 0, `${name}: evaluator should exit 0 when sampling ${chain.samples} at once:\n${whole.stderr}`);
    const [batched, atOnce] = [chain.batches.flatMap((b) => b.traces), readTraces(whole.stdout)].map((traces) => new Set(traces.map((t) => `${t.seed} ${JSON.stringify(t.trace.states)}`)));
    ok(
      batched!.size === chain.samples && batched!.symmetricDifference(atOnce!).size === 0,
      `${name}: batched traces from seed ${chain.first.seed} should match single-run ${chain.samples} traces (batched ${batched!.size}, at once ${atOnce!.size}, diff ${batched!.symmetricDifference(atOnce!).size})`,
    );
  }
  ok(chains.some((c) => c.batches.length > 1), `${name}: ${SAMPLES} samples should run in multiple batches, got per-chain batch sizes: ${sizes}`);
}

export function verifySimulationTraces(): Promise<Verdict> {
  return guarded(async (ok) => {
    const root = realpathSync(scratchDir("ssot-simulation-traces-"));
    const kept: string[] = [];
    const evaluator = await rustEvaluatorExe();
    const flow = readFileSync(join(BASE, FLOW), "utf8");
    const design = (name: string, files: Readonly<Record<string, string>>): string => {
      const dir = join(root, name);
      cpSync(BASE, dir, { recursive: true });
      for (const [path, content] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), content);
      }
      return dir;
    };
    const check = async (dir: string, samples: number, args: readonly string[] = []): Promise<RecordedCheck> => {
      const log = join(root, `calls-${readdirSync(root).length}`);
      const recorder = `${log}.sh`;
      mkdirSync(log);
      writeFileSync(recorder, `#!/bin/sh
d=$(mktemp -d '${log}/call.XXXXXX') || exit 1
cat > "$d/in"
'${evaluator}' "$@" < "$d/in" > "$d/out"
code=$?
cat "$d/out"
exit $code
`, { mode: 0o755 });
      const result = await runSsot(["check", dir, "--samples", String(samples), "--steps", "8", ...args], {
        env: { SSOT_NO_CACHE: "1", SSOT_CACHE_DIR: "", SSOT_RUST_EVALUATOR: recorder },
        timeout: 300_000,
      });
      const retained = /; traces retained at (\/tmp\/ssot-check-\w+)$/m.exec(result.stdout)?.[1] ?? null;
      if (retained !== null) kept.push(retained);
      return { ...result, retained, calls: readdirSync(log).map((name) => readCall(join(log, name))) };
    };
    try {
      const large = design("large", {
        [FLOW]: flow
          .replace("  var placed: Set[str]\n", "  var placed: Set[str]\n  var table: int -> int\n")
          .replace(/^( +)placed' = (.*),$/gm, (line, indent: string, value: string) => `${line}\n${indent}table' = ${value === "Set()" ? "1.to(900).mapBy(i => i * 7)" : "table"},`)
          .replace("  // 下单客户\n", `  action doWait: bool = all {
    lastCall' = NoCall,
    ledger' = ledger,
    placed' = placed,
    table' = table,
  }

  // Clock
  pure val participant_clock = Set("doWait")
  // Customer
`)
          .replace("doClose(o) }", "doClose(o), doWait }"),
      });
      const load = async (samples: number): Promise<{ readonly largest: number; readonly perSample: number }> => {
        const checked = await check(large, samples);
        ok(checked.code === 0 && checked.stdout.includes(`info behavior flow: simulated ${samples} trace(s)`), `large-state design sampling ${samples} traces should pass and report the same count, exited ${checked.code}:\n${checked.out}`);
        const undirected = checked.calls.filter((c) => c.stoppingObservations.length === 0);
        const bytes = undirected.map((c) => statSync(c.outputFile).size);
        return { largest: Math.max(...bytes), perSample: bytes.reduce((a, b) => a + b, 0) / undirected.reduce((sum, c) => sum + c.samples, 0) };
      };
      const few = await load(SAMPLES);
      const many = await load(MORE_SAMPLES);
      const bound = few.largest * GROWTH;
      ok((many.perSample * MORE_SAMPLES) / SIMULATION_SHARDS > bound, `fixture trace should be large enough that keeping 1/${SIMULATION_SHARDS} of samples in one process exceeds bound: ${Math.round(many.perSample)} bytes/trace, bound ${Math.round(bound)} bytes`);
      ok(many.largest <= bound, `raising samples from ${SAMPLES} to ${MORE_SAMPLES} should not grow max single-evaluator output: ${few.largest} bytes became ${many.largest} bytes`);

      const family = design("family", { "theory/pricing@ceil.vdmsl": pricing("n + 1"), "theory/pricing@floor.vdmsl": pricing("n") });
      const generated = await runSsot(["gen", family]);
      ok(generated.code === 0, `ssot gen should exit 0:\n${generated.out}`);
      const both = await check(family, SAMPLES);
      const one = await check(family, SAMPLES, ["--prec", "ceil"]);
      ok(both.code === 0 && one.code === 0, `both precisifications should pass, exited ${both.code} and ${one.code}:\n${both.out}\n${one.out}`);
      const models = new Set(both.calls.filter((c) => c.stoppingObservations.length === 0).map((c) => c.model));
      ok(models.size === 1, `both precisifications should share identical behavior model content, got ${models.size}`);
      const repeated = [...Map.groupBy(both.calls, (c) => JSON.stringify([c.model, c.seed, c.samples, c.steps, c.stoppingObservations])).values()]
        .filter((calls) => calls.length > 1)
        .map((calls) => `seed ${calls[0]!.seed}, ${calls[0]!.samples} samples, stoppingObservations ${JSON.stringify(calls[0]!.stoppingObservations)} ran ${calls.length} times`);
      ok(repeated.length === 0, `identical behavior models should only be simulated once:\n${repeated.join("\n")}`);
      const [merged, single] = [both, one].map((c) => c.stdout.split("\n").filter((l) => /^info behavior flow: (?:replayed|outcomes) /.test(l)));
      ok(
        single!.length > 1 && JSON.stringify(merged) === JSON.stringify(single!.map((l) => `${l} [all precisifications]`)),
        `replay and outcome counts across both precisifications should match single-precisification check:\n${merged!.join("\n")}\n${single!.join("\n")}`,
      );

      await sameSamples(ok, "passing model", evaluator, one);

      const broken = await check(design("broken", { [FLOW]: flow.replace("val safety = ledger.closed.subseteq(ledger.entries.keys())", "val safety = ledger.closed.size() < 2") }), SAMPLES);
      const stage = broken.retained;
      ok(broken.code === 1 && stage !== null, `safety violation should exit 1 and retain trace directory, exited ${broken.code}:\n${broken.out}`);
      const cited = [...new Set([...broken.stdout.matchAll(/trace: (\S+\.itf\.json)/g)].map((m) => m[1]!))];
      const simulated = cited.filter((path) => path.includes("/flow.itf/"));
      ok(simulated.length === 1, `undirected simulation should cite 1 violating trace, got ${simulated.length}:\n${broken.out}`);
      const violating = broken.calls.flatMap((call) => readTraces(readFileSync(call.outputFile, "utf8")).filter((t) => t.violates).map((t) => ({ directed: call.stoppingObservations.length > 0, trace: t.trace })));
      const shortest = Math.min(...violating.filter((v) => !v.directed).map((v) => v.trace.states.length));
      for (const path of cited) {
        ok(existsSync(path), `cited violating trace should exist after command exits: ${path}`);
        const trace = JSON.parse(readFileSync(path, "utf8")) as FlowTrace;
        const incomplete = trace.states.flatMap((s, i) => VARIABLES.filter((v) => !(v in s)).map((v) => `state ${i} missing ${v}`));
        ok(trace.states.length > 1 && incomplete.length === 0, `every state in violating trace should contain all variables: ${path}: ${incomplete.join(", ")}`);
        const closed = trace.states.map((s) => s.ledger.closed["#set"].length);
        ok(closed.at(-1) === 2 && closed.slice(0, -1).every((n) => n < 2), `violating trace should only violate safety in the final state; closed order counts per state: ${closed.join(", ")}`);
        const directed = !simulated.includes(path);
        ok(
          violating.some((v) => v.directed === directed && JSON.stringify(v.trace) === JSON.stringify(trace)) && (directed || trace.states.length === shortest),
          `cited trace should be an evaluator-returned violating trace; undirected simulation picks shortest ${shortest} states, got ${trace.states.length}: ${path}`,
        );
      }
      const files = readdirSync(stage!, { recursive: true, encoding: "utf8" }).filter((path) => path.endsWith(".json")).map((path) => join(stage!, path));
      ok(files.length === cited.length && files.every((path) => cited.includes(path)), `retained directory should contain only cited traces:\n${files.join("\n")}\ncited:\n${cited.join("\n")}`);

      await sameSamples(ok, "safety-violating model", evaluator, broken);
    } finally {
      for (const dir of [root, ...kept]) rmSync(dir, { recursive: true, force: true });
    }
  });
}
