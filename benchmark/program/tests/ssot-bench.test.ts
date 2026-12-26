import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  UsageError,
  buildCpuPerf,
  compareConsistency,
  computeMemoryStats,
  computeSpread,
  loadDatasetManifest,
  normalizeOutput,
  parseCli,
  parseCommands,
  parseMacSampleHotspots,
  parsePsTable,
  parseTargetSpec,
  parseTimeReport,
  selectProcessTree,
  summarizeTreeSnapshot,
} from "../src/parse";
import { detectPrecisifications } from "../src/runner";
import type { CommandMeasurement, CpuPerf, MemoryStats } from "../src/types";

const PROGRAM_ROOT = resolve(import.meta.dir, "..");
const REPO_ROOT = resolve(PROGRAM_ROOT, "..", "..");

function dummyMemory(avgMB: number, peakMB: number): MemoryStats {
  return {
    avgMB,
    peakMB,
    endMB: avgMB,
    releasedMB: 0,
    releaseRatioPct: 0,
    releaseDurationMs: 0,
    releaseRateMBs: null,
    maxDropRateMBs: null,
    sampleCount: 1,
  };
}

function dummyCpuPerf(): CpuPerf {
  return {
    userMs: 8,
    sysMs: 3,
    totalMs: 11,
    cpuUtilPct: 91.7,
    sysPct: 27.3,
    instructionsRetired: 10_000_000,
    cyclesElapsed: 5_000_000,
    ipc: 2,
    pageReclaims: 100,
    pageFaults: 0,
    voluntaryCtxSwitches: 5,
    involuntaryCtxSwitches: 2,
  };
}

describe("program benchmark parsers", () => {
  test("parses macOS and Linux /usr/bin/time reports with CPU perf counters", () => {
    const macReport = `
        1.25 real         0.42 user         0.18 sys
          104857600  maximum resident set size
               1234  page reclaims
                  2  page faults
                 45  voluntary context switches
                 12  involuntary context switches
         1000000000  instructions retired
          400000000  cycles elapsed
          110100480  peak memory footprint
    `;
    const mac = parseTimeReport(macReport, "darwin");
    expect(Math.round(mac.userMs)).toBe(420);
    expect(Math.round(mac.sysMs)).toBe(180);
    expect(Math.round(mac.cpuMs)).toBe(600);
    expect(mac.mainPeakBytes).toBe(104857600);
    expect(mac.peakFootprintBytes).toBe(110100480);
    expect(mac.pageReclaims).toBe(1234);
    expect(mac.pageFaults).toBe(2);
    expect(mac.voluntaryCtxSwitches).toBe(45);
    expect(mac.involuntaryCtxSwitches).toBe(12);
    expect(mac.instructionsRetired).toBe(1_000_000_000);
    expect(mac.cyclesElapsed).toBe(400_000_000);

    const perf = buildCpuPerf(mac, 500);
    expect(perf.cpuUtilPct).toBe(120);
    expect(perf.sysPct).toBe(30);
    expect(perf.ipc).toBe(2.5);

    const linuxExtended = "1.50 0.25 204800 3 987 64 11\n";
    const linux = parseTimeReport(linuxExtended, "linux");
    expect(Math.round(linux.cpuMs)).toBe(1750);
    expect(linux.mainPeakBytes).toBe(204800 * 1024);
    expect(linux.pageFaults).toBe(3);
    expect(linux.pageReclaims).toBe(987);
    expect(linux.voluntaryCtxSwitches).toBe(64);
    expect(linux.involuntaryCtxSwitches).toBe(11);

    const linuxBasic = "1.50 0.25 204800\n";
    expect(Math.round(parseTimeReport(linuxBasic, "linux").cpuMs)).toBe(1750);
  });

  test("computes time-weighted average memory and release speeds", () => {
    const points = [
      { tMs: 0, rssKB: 100 * 1024 },
      { tMs: 500, rssKB: 500 * 1024 },
      { tMs: 1000, rssKB: 500 * 1024 },
      { tMs: 1500, rssKB: 200 * 1024 },
      { tMs: 2000, rssKB: 200 * 1024 },
    ];
    const stats = computeMemoryStats(points, 500 * 1024 * 1024);
    expect(stats.peakMB).toBe(500);
    expect(stats.endMB).toBe(200);
    expect(stats.avgMB).toBe(337.5);
    expect(stats.releasedMB).toBe(300);
    expect(stats.releaseRatioPct).toBe(60);
    expect(stats.releaseDurationMs).toBe(1000);
    expect(stats.releaseRateMBs).toBe(300);
    expect(stats.maxDropRateMBs).toBe(600);
    expect(stats.sampleCount).toBe(5);
  });

  test("parses macOS sample top-of-stack active CPU hotspots and filters idle waits", () => {
    const sampleReport = `
Call graph:
    100 Thread_1
Sort by top of stack, same collapsed (when >= 5):
        __psynch_cvwait  (in libsystem_kernel.dylib)        5000
        kevent  (in libsystem_kernel.dylib)        3000
        mach_absolute_time  (in libsystem_kernel.dylib)        150
        gc_mark_loop  (in ssot)        50

Binary Images:
    `;
    const hotspots = parseMacSampleHotspots(sampleReport);
    expect(hotspots).toEqual([
      { symbol: "mach_absolute_time", library: "libsystem_kernel.dylib", samples: 150, pct: 75 },
      { symbol: "gc_mark_loop", library: "ssot", samples: 50, pct: 25 },
    ]);
  });

  test("parses ps table and captures detached child process groups in process tree", () => {
    const psOut = [
      "  100     1   100   1024 /usr/bin/time",
      "  101   100   100  81920 /usr/local/bin/ssot",
      "  102   101   102 524288 /home/u/.local/share/ssot/quint_evaluator",
      "  103   101   103  65536 /home/u/.local/share/ssot/ssot-vdm",
      "  200     1   200 999999 /usr/bin/unrelated",
    ].join("\n");
    const rows = parsePsTable(psOut);
    const tree = selectProcessTree(rows, 100, 100, 100);
    expect(tree.map((p) => p.pid).sort((a, b) => a - b)).toEqual([101, 102, 103]);
    const snap = summarizeTreeSnapshot(tree);
    expect(snap.totalBytes).toBe((81920 + 524288 + 65536) * 1024);
    expect(snap.topProcesses[0]?.comm).toBe("quint_evaluator");
  });

  test("normalizes variable durations and paths in command output", () => {
    const a = normalizeOutput(
      "info behavior lake_commit: simulated 100 trace(s) (842ms)\npath /private/tmp/bench-a/design/x.qnt",
      "/tmp/bench-a/design",
    );
    const b = normalizeOutput(
      "info behavior lake_commit: simulated 100 trace(s) (1294ms)\npath /tmp/bench-b/design/x.qnt",
      "/tmp/bench-b/design",
    );
    expect(a).toBe(b);
  });

  test("detects consistency and mismatches across targets", () => {
    const base: Extract<CommandMeasurement, { readonly kind: "measured" }> = {
      kind: "measured",
      target: "bun",
      resolved: "bun:local",
      rounds: 3,
      wallMs: { best: 10, median: 12, p90: 15 },
      cpuMs: 11,
      mainAvgMB: 45,
      mainPeakMB: 50,
      treeAvgMB: 100,
      treePeakMB: 120,
      peakFootprintMB: 52,
      mainMemory: dummyMemory(45, 50),
      treeMemory: dummyMemory(100, 120),
      cpuPerf: dummyCpuPerf(),
      cpuHotspots: [],
      peakProcesses: [],
      maxLeakedProcesses: 0,
      artifact: { kind: "text", exitCode: 0, normalizedSha256: "aaa", bytes: 100 },
    };
    expect(compareConsistency([base]).kind).toBe("single-target");
    expect(compareConsistency([base, { ...base, target: "tsn" }]).kind).toBe("consistent");
    const mismatch = compareConsistency([
      base,
      {
        ...base,
        target: "tsn",
        artifact: { kind: "text", exitCode: 0, normalizedSha256: "bbb", bytes: 100 },
      },
    ]);
    expect(mismatch.kind).toBe("mismatch");
  });

  test("parses commands, targets, and spreads", () => {
    expect(parseCommands("all")).toEqual(["help", "gen", "check", "render", "status", "gherkin"]);
    expect(() => parseCommands("unknown")).toThrow(UsageError);

    const bunTarget = parseTargetSpec("bun=bun:.:3", 5, 1, REPO_ROOT, false);
    expect(bunTarget.source.kind).toBe("bun-local");
    expect(bunTarget.rounds).toBe(3);
    expect(bunTarget.warmup).toBe(0);

    const aotTarget = parseTargetSpec("bun-aot=bun-aot:.:2", 5, 1, REPO_ROOT, false);
    expect(aotTarget.source).toEqual({
      kind: "bun-aot",
      entry: join(REPO_ROOT, "cli", "ssot.ts"),
      trim: false,
    });
    expect(aotTarget.rounds).toBe(2);
    expect(aotTarget.warmup).toBe(0);

    const aotTrimTarget = parseTargetSpec("bun-aot-trim=bun-aot-trim:.", 5, 1, REPO_ROOT, false);
    expect(aotTrimTarget.source).toEqual({
      kind: "bun-aot",
      entry: join(REPO_ROOT, "cli", "ssot.ts"),
      trim: true,
    });
    expect(aotTrimTarget.rounds).toBe(5);
    expect(aotTrimTarget.warmup).toBe(1);

    const relTarget = parseTargetSpec("tsn=release:ssot-8a681aa47c59", 5, 1, REPO_ROOT, false);
    expect(relTarget.source).toEqual({ kind: "release", tag: "ssot-8a681aa47c59" });
    expect(relTarget.rounds).toBe(5);
    expect(relTarget.warmup).toBe(1);

    expect(computeSpread([30, 10, 20, 40, 50])).toEqual({ best: 10, median: 30, p90: 50 });
  });

  test("validates CLI option conflicts, profile flag, and SSOT_PROGRAM mode", () => {
    expect(() =>
      parseCli(["--dataset", "base", "--design", REPO_ROOT], {
        programRoot: PROGRAM_ROOT,
        repoRoot: REPO_ROOT,
        cwd: REPO_ROOT,
        env: {},
      }),
    ).toThrow(UsageError);

    expect(() =>
      parseCli(["--target", "a=release:latest", "--target", "a=release:latest"], {
        programRoot: PROGRAM_ROOT,
        repoRoot: REPO_ROOT,
        cwd: REPO_ROOT,
        env: {},
      }),
    ).toThrow(UsageError);

    expect(() =>
      parseCli(["--target", "a=release:latest"], {
        programRoot: PROGRAM_ROOT,
        repoRoot: REPO_ROOT,
        cwd: REPO_ROOT,
        env: { SSOT_PROGRAM: "/bin/sh" },
      }),
    ).toThrow(UsageError);

    const defaultAction = parseCli(["--dataset", "base", "--commands", "help"], {
      programRoot: PROGRAM_ROOT,
      repoRoot: REPO_ROOT,
      cwd: REPO_ROOT,
      env: {},
    });
    expect(defaultAction.kind).toBe("run");
    if (defaultAction.kind === "run") {
      expect(defaultAction.config.targets.map((t) => t.name)).toEqual(["bun", "bun-aot", "tsn"]);
      expect(defaultAction.config.targets[1]?.source.kind).toBe("bun-aot");
    }

    const progAction = parseCli(["--dataset", "base", "--commands", "help", "--profile"], {
      programRoot: PROGRAM_ROOT,
      repoRoot: REPO_ROOT,
      cwd: REPO_ROOT,
      env: { SSOT_PROGRAM: "/bin/sh" },
    });
    expect(progAction.kind).toBe("run");
    if (progAction.kind === "run") {
      expect(progAction.config.profile).toBe(true);
      expect(progAction.config.targets).toHaveLength(1);
      expect(progAction.config.targets[0]?.source).toEqual({ kind: "program", path: "/bin/sh" });
    }
  });
});

describe("built-in benchmark datasets", () => {
  test("manifest contains duckdb-10g-trace and base with expected structure", () => {
    const manifest = loadDatasetManifest(PROGRAM_ROOT);
    expect(manifest.defaultDataset).toBe("duckdb-10g-trace");
    const duckdb = manifest.datasets.find((d) => d.id === "duckdb-10g-trace");
    expect(duckdb).toBeDefined();
    const duckdbDir = resolve(PROGRAM_ROOT, duckdb!.path);
    expect(existsSync(join(duckdbDir, "behavior", "lake_commit.qnt"))).toBe(true);
    expect(detectPrecisifications(duckdbDir)).toEqual(["answerRetained", "refuseBeforeGap"]);

    const base = manifest.datasets.find((d) => d.id === "base");
    expect(base).toBeDefined();
    expect(existsSync(resolve(PROGRAM_ROOT, base!.path, "structure"))).toBe(true);
  });
});

describe("end-to-end program benchmark CLI", () => {
  test("runs help, gen, render on base dataset comparing bun and bun-aot", () => {
    const entry = join(PROGRAM_ROOT, "ssot-bench.ts");
    const res = spawnSync(
      process.execPath,
      [
        entry,
        "--target",
        `bun=bun:${REPO_ROOT}`,
        "--target",
        `bun-aot=bun-aot:${REPO_ROOT}`,
        "--dataset",
        "base",
        "--commands",
        "help,gen,render",
        "--rounds",
        "1",
        "--warmup",
        "0",
        "--use-local-tools",
        "--json",
      ],
      { encoding: "utf8" },
    );
    expect(res.status).toBe(0);
    const report = JSON.parse(res.stdout) as {
      readonly schemaVersion: number;
      readonly targets: readonly {
        readonly name: string;
        readonly buildMs?: number;
        readonly binaryMB?: number;
      }[];
      readonly groups: readonly {
        readonly dataset: string;
        readonly command: string;
        readonly consistency: { readonly kind: string };
        readonly results: readonly {
          readonly kind: string;
          readonly target: string;
          readonly mainAvgMB?: number;
          readonly treeAvgMB?: number;
          readonly treePeakMB?: number;
          readonly maxLeakedProcesses?: number;
          readonly mainMemory?: MemoryStats;
          readonly treeMemory?: MemoryStats;
          readonly cpuPerf?: CpuPerf;
        }[];
      }[];
    };
    expect(report.schemaVersion).toBe(1);
    const aotMeta = report.targets.find((t) => t.name === "bun-aot");
    expect((aotMeta?.buildMs ?? 0) > 0).toBe(true);
    expect((aotMeta?.binaryMB ?? 0) > 0).toBe(true);
    expect(report.groups).toHaveLength(3);
    for (const group of report.groups) {
      expect(group.dataset).toBe("base");
      expect(group.consistency.kind).toBe("consistent");
      expect(group.results).toHaveLength(2);
      for (const row of group.results) {
        expect(row.kind).toBe("measured");
        expect(row.maxLeakedProcesses).toBe(0);
        expect((row.treePeakMB ?? 0) > 0).toBe(true);
        expect((row.treeAvgMB ?? 0) > 0).toBe(true);
        expect((row.mainAvgMB ?? 0) > 0).toBe(true);
        expect(row.cpuPerf?.totalMs ?? -1).toBeGreaterThanOrEqual(0);
        if (process.platform === "darwin") {
          expect(row.cpuPerf?.instructionsRetired ?? 0).toBeGreaterThan(0);
          expect(row.cpuPerf?.ipc ?? 0).toBeGreaterThan(0);
        }
      }
    }
  }, 60_000);
});
