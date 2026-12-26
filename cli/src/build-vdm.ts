import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, delimiter, join } from "node:path";
import { HOST_SOURCES, placeVdm, vdmTag } from "./vdm-program";

const FORK = "https://github.com/mouriya-s-lab/vdmj";
const API_CHECK = join(import.meta.dir, "..", "java", "check", "VdmjApi.java");

async function latestFork(): Promise<string> {
  const response = await fetch(`${FORK}/releases/latest`, { redirect: "manual" });
  const target = response.headers.get("location");
  if (target === null || !target.includes("/releases/tag/")) throw new Error(`no available release on ${FORK}: HTTP ${response.status}`);
  return basename(target);
}

function run(command: readonly string[]): void {
  const { exitCode } = Bun.spawnSync([...command], { stdout: "inherit", stderr: "inherit" });
  if (exitCode !== 0) throw new Error(`${command[0]} exited with ${exitCode}`);
}

const version = Bun.argv[2] ?? await latestFork();
const tag = vdmTag();
const work = mkdtempSync("/tmp/ssot-vdm-");
try {
  const fork = join(work, "vdmj");
  const classes = join(work, "classes");
  const check = join(work, "check");
  const extra = join(work, "extra");
  const config = join(extra, "META-INF", "native-image", "ssot");
  const out = join(work, "ssot-vdm");
  const sources = (module: string): string => join(fork, module, "src", "main", "java");
  const modules = ["vdmj", "quickcheck"];

  run(["git", "-c", "advice.detachedHead=false", "clone", "--quiet", "--depth", "1", "--branch", version, `${FORK}.git`, fork]);
  const files = modules.flatMap((module) => [...new Bun.Glob("**/*.java").scanSync({ cwd: sources(module), absolute: true })]);
  run(["javac", "-nowarn", "-implicit:class", "-encoding", "UTF-8", "-sourcepath", sources("lsp"), "-d", classes, ...files, ...HOST_SOURCES]);
  const roots = [classes, ...modules.map((module) => join(fork, module, "src", "main", "resources"))];

  run(["javac", "-cp", roots.join(delimiter), "-d", check, API_CHECK]);
  run(["java", "-cp", [check, ...roots].join(delimiter), "VdmjApi"]);

  mkdirSync(config, { recursive: true });
  writeFileSync(join(extra, "vdmj.version"), `${version}\n`);
  run(["python3", join(fork, "fork-features", "release", "reachability.py"), join(config, "reachability-metadata.json"), extra, ...roots]);
  const portable = process.platform === "darwin" ? "-H:NativeLinkerOption=-mmacosx-version-min=11.0" : "-march=compatibility";
  run(["native-image", "--no-fallback", "-O3", "--gc=serial", "--parallelism=4", "-J-Xmx4g", "-R:MaxHeapSize=2g", "-H:+UnlockExperimentalVMOptions", portable, "-cp", [extra, ...roots].join(delimiter), "-o", out, "Vdm"]);
  if (vdmTag() !== tag) throw new Error("source changed during build; binary does not match source — rebuild");
  console.log(`VDMJ ${version} -> ${placeVdm(readFileSync(out))}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
