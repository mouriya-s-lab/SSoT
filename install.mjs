#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

if (process.argv.length > 2) {
  console.error(`usage error: ssot-install does not accept argument ${process.argv[2]}`);
  console.error("Usage: npx github:mouriya-s-lab/SSoT");
  process.exit(2);
}

const script = join(dirname(fileURLToPath(import.meta.url)), "install.sh");
const run = spawnSync("sh", [script], { stdio: "inherit" });
if (run.error !== undefined) {
  console.error(run.error.message);
  process.exit(1);
}
process.exit(run.status ?? 1);
