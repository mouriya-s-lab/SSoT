import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import {
  UsageError,
  compareConsistency,
  computeSpread,
  loadDatasetManifest,
  normalizeOutput,
  parseCli,
  parseCommands,
  parsePsTable,
  parseTargetSpec,
  parseTimeReport,
  selectProcessTree,
  summarizeTreeSnapshot,
} from "../src/parse";
import { detectPrecisifications } from "../src/runner";
import type { CommandMeasurement } from "../src/types";

const PROGRAM_ROOT = resolve(import.meta.dir, "..");
const REPO_ROOT = resolve(PROGRAM_ROOT, "..", "..");

describe("program benchmark parsers", () => {
  test("parses macOS and Linux /usr/bin/time reports", () => {
    const macReport = `
        1.25 real         0.42 user         0.18 sys
          104857600  maximum resident set size
    `;
    const mac = parseTimeReport(macReport, "darwin");
    expect(Math.round(mac.cpuMs)).toBe(600);
    expect(mac.mainPeakBytes).toBe(104857600);

    const linuxReport = "1.50 0.25 204800\n";
    const linux = parseTimeReport(linuxReport, "linux");
    expect(Math.round(linux.cpuMs)).toBe(1750);
    expect(linux.mainPeakBytes).toBe(204800 * 1024);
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
      mainPeakMB: 50,
      treePeakMB: 120,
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

    const relTarget = parseTargetSpec("tsn=release:ssot-8a681aa47c59", 5, 1, REPO_ROOT, false);
    expect(relTarget.source).toEqual({ kind: "release", tag: "ssot-8a681aa47c59" });
    expect(relTarget.rounds).toBe(5);
    expect(relTarget.warmup).toBe(1);

    expect(computeSpread([30, 10, 20, 40, 50])).toEqual({ best: 10, median: 30, p90: 50 });
  });

  test("validates CLI option conflicts and SSOT_PROGRAM mode", () => {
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

    const progAction = parseCli(["--dataset", "base", "--commands", "help"], {
      programRoot: PROGRAM_ROOT,
      repoRoot: REPO_ROOT,
      cwd: REPO_ROOT,
      env: { SSOT_PROGRAM: "/bin/sh" },
    });
    expect(progAction.kind).toBe("run");
    if (progAction.kind === "run") {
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
  test("runs help, gen, render on base dataset with bun target", () => {
    const entry = join(PROGRAM_ROOT, "ssot-bench.ts");
    const res = spawnSync(
      process.execPath,
      [
        entry,
        "--target",
        `bun=bun:${REPO_ROOT}`,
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
      readonly groups: readonly {
        readonly dataset: string;
        readonly command: string;
        readonly results: readonly {
          readonly kind: string;
          readonly treePeakMB?: number;
          readonly maxLeakedProcesses?: number;
        }[];
      }[];
    };
    expect(report.schemaVersion).toBe(1);
    expect(report.groups).toHaveLength(3);
    for (const group of report.groups) {
      expect(group.dataset).toBe("base");
      expect(group.results[0]?.kind).toBe("measured");
      expect(group.results[0]?.maxLeakedProcesses).toBe(0);
      expect((group.results[0]?.treePeakMB ?? 0) > 0).toBe(true);
    }
  }, 30_000);
});
