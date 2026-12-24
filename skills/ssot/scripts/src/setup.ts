import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ARTIDECK_GUIDE, BIN, DATA, JARS, SETUP_GUIDE, compareVersions, quintCommand } from "./install";
import { installNative } from "./native";

const MAVEN = "https://repo1.maven.org/maven2/dk/au/ece/vdmj";
const JAVA_MAJOR = 21;
const ENTRY = join(import.meta.dir, "..", "ssot.ts");
const MANIFEST = join(import.meta.dir, "..", "package.json");

type Step = { readonly kind: "ok"; readonly note: string } | { readonly kind: "missing"; readonly note: string };

function javaStep(): Step {
  const found = Bun.which("java");
  if (!found) return { kind: "missing", note: `PATH 上没有 java：需要 Java ${JAVA_MAJOR} 或更高版本的 JDK，安装方法见 ${SETUP_GUIDE}` };
  const run = Bun.spawnSync([found, "-version"]);
  const version = /version "(\d+)(?:\.(\d+))?/.exec(`${run.stderr.toString()}${run.stdout.toString()}`);
  const major = version ? Number(version[1] === "1" ? version[2] : version[1]) : 0;
  if (run.exitCode !== 0 || major < JAVA_MAJOR)
    return { kind: "missing", note: `PATH 上的 java（${found}）${version ? `是 Java ${major}` : "报不出版本"}：需要 Java ${JAVA_MAJOR} 或更高版本的 JDK，安装方法见 ${SETUP_GUIDE}` };
  const javac = Bun.which("javac");
  if (!javac) return { kind: "missing", note: `PATH 上有 java ${major}，但没有 javac：需要 JDK 而不只是 JRE，安装方法见 ${SETUP_GUIDE}` };
  return { kind: "ok", note: `java ${major}（${found}），javac（${javac}）` };
}

async function fetchOk(url: string): Promise<Response> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`读取 ${url} 失败：HTTP ${response.status}`);
  return response;
}

async function installJars(): Promise<void> {
  for (const artifact of JARS) {
    const metadata = await (await fetchOk(`${MAVEN}/${artifact}/maven-metadata.xml`)).text();
    const latest = [...metadata.matchAll(/<version>([0-9.]+)<\/version>/g)].map((m) => m[1]!).sort(compareVersions).at(-1);
    if (!latest) throw new Error(`Maven Central 上没有 ${artifact} 的正式版本`);
    const jar = await fetchOk(`${MAVEN}/${artifact}/${latest}/${artifact}-${latest}.jar`);
    writeFileSync(join(DATA, `${artifact}.jar`), new Uint8Array(await jar.arrayBuffer()));
    console.log(`${artifact} ${latest} -> ${join(DATA, `${artifact}.jar`)}`);
  }
}

async function installPackages(): Promise<void> {
  const manifest = (await Bun.file(MANIFEST).json()) as { readonly dependencies: Readonly<Record<string, string>> };
  const names = Object.keys(manifest.dependencies);
  if (!existsSync(join(DATA, "package.json"))) writeFileSync(join(DATA, "package.json"), `${JSON.stringify({ private: true }, null, 2)}\n`);
  const run = Bun.spawnSync([process.execPath, "add", ...names.map((n) => `${n}@latest`)], { cwd: DATA, stdout: "inherit", stderr: "inherit" });
  if (run.exitCode !== 0) throw new Error(`bun add 以 ${run.exitCode} 退出`);
}

function installExportBrowser(): void {
  const cli = join(DATA, "node_modules", "playwright-core", "cli.js");
  const run = Bun.spawnSync([process.execPath, cli, "install", "chromium-headless-shell"], { stdout: "inherit", stderr: "inherit" });
  if (run.exitCode !== 0) throw new Error(`LikeC4 导出浏览器安装失败（${run.exitCode}）`);
}

function installRustEvaluator(): void {
  const dir = mkdtempSync("/tmp/ssot-setup-");
  try {
    const spec = join(dir, "fetch.qnt");
    writeFileSync(spec, "module fetch {\n  var x: int\n  action init = x' = 0\n  action step = x' = x\n}\n");
    const run = Bun.spawnSync([...quintCommand(), "run", spec, "--main", "fetch", "--backend", "rust", "--max-samples", "1", "--max-steps", "1", "--out", join(dir, "out.json")], { stdout: "inherit", stderr: "inherit" });
    if (run.exitCode !== 0) throw new Error(`quint 的 rust 求值器未能取得：quint run 以 ${run.exitCode} 退出`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function artideckStep(): Step {
  const found = Bun.which("adeck");
  return found === null ? { kind: "missing", note: `PATH 上没有 adeck（Artideck）。${ARTIDECK_GUIDE}` } : { kind: "ok", note: `adeck（${found}）` };
}

function installLauncher(): void {
  mkdirSync(BIN, { recursive: true });
  const launcher = join(BIN, "ssot");
  rmSync(launcher, { force: true });
  const quote = (s: string): string => `'${s.replaceAll("'", `'\\''`)}'`;
  writeFileSync(
    launcher,
    [
      "#!/bin/sh",
      "# 由 ssot setup 生成。",
      `command -v bun >/dev/null 2>&1 || { echo "ssot：PATH 上没有 bun，安装方法见 ${SETUP_GUIDE}" >&2; exit 127; }`,
      `exec bun ${quote(ENTRY)} "$@"`,
      "",
    ].join("\n"),
  );
  chmodSync(launcher, 0o755);
}

export async function setup(): Promise<number> {
  const java = javaStep();
  if (java.kind === "missing") {
    console.error(java.note);
    return 1;
  }
  console.log(java.note);
  mkdirSync(DATA, { recursive: true });
  console.log(`渲染库 -> ${await installNative()}`);
  await installJars();
  await installPackages();
  installExportBrowser();
  installRustEvaluator();
  const artideck = artideckStep();
  if (artideck.kind === "missing") console.error(artideck.note);
  else console.log(artideck.note);
  installLauncher();
  const launcher = join(BIN, "ssot");
  const resolved = Bun.which("ssot");
  if (resolved !== launcher) {
    console.error(`ssot：PATH 上解析到 ${resolved ?? "（找不到）"}，应为 ${launcher}。`);
    console.error(`把 ${BIN} 放到 PATH 里其他同名命令之前，例如在 shell 启动文件里加入：export PATH="${BIN}:$PATH"`);
    return 1;
  }
  console.log(`ssot 已在 PATH 上：${launcher}`);
  return 0;
}
