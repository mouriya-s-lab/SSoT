import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  HELP_TEXT,
  UsageError,
  assertNever,
  loadDatasetManifest,
  parseCli,
} from "./src/parse";
import { renderMarkdownReport, runBenchmark } from "./src/runner";

const PROGRAM_ROOT = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(PROGRAM_ROOT, "..", "..");

async function main(argv: readonly string[]): Promise<number> {
  const action = parseCli(argv, {
    programRoot: PROGRAM_ROOT,
    repoRoot: REPO_ROOT,
    cwd: process.cwd(),
    env: process.env,
  });

  switch (action.kind) {
    case "help":
      console.log(HELP_TEXT);
      return 0;
    case "list-datasets": {
      const manifest = loadDatasetManifest(PROGRAM_ROOT);
      console.log(`默认数据集：${manifest.defaultDataset}\n`);
      for (const ds of manifest.datasets) {
        const origin = ds.origin?.issue ? `（来源：${ds.origin.issue}）` : "";
        console.log(`- ${ds.id}${origin}\n  路径：${ds.path}\n  说明：${ds.description}`);
      }
      return 0;
    }
    case "run": {
      const { report, exitCode } = await runBenchmark(action.config, {
        programRoot: PROGRAM_ROOT,
        repoRoot: REPO_ROOT,
      });
      if (action.config.json) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(renderMarkdownReport(report));
      }
      for (const group of report.groups) {
        for (const row of group.results) {
          if (row.kind === "failed") {
            console.error(`[${group.dataset}] ${group.command} / ${row.target} 失败：${row.reason}`);
          } else if (row.maxLeakedProcesses > 0) {
            console.error(
              `[${group.dataset}] ${group.command} / ${row.target} 检测到 ${row.maxLeakedProcesses} 个残留子进程`,
            );
          }
        }
        if (group.consistency.kind === "mismatch") {
          console.error(
            `[${group.dataset}] ${group.command} 一致性检查未通过：${group.consistency.diffs.join("；")}`,
          );
        }
      }
      return exitCode;
    }
    default:
      return assertNever(action);
  }
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  const isUsage =
    error instanceof UsageError ||
    (error instanceof TypeError && "code" in error && String(error.code).startsWith("ERR_PARSE_ARGS"));
  console.error(
    isUsage
      ? `${error instanceof Error ? error.message : String(error)}\n\n${HELP_TEXT}`
      : `基准执行中断：${error instanceof Error ? error.message : String(error)}`,
  );
  process.exitCode = isUsage ? 2 : 1;
}
