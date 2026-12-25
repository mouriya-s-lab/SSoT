import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ARTIDECK_GUIDE, BIN, DATA, SETUP_GUIDE, quintCommand } from "./install";
import { installNative, openFonts } from "./native";
import { installVdm, vdmVersion } from "./vdm-program";

const ENTRY = join(import.meta.dir, "..", "ssot.ts");
const MANIFEST = join(import.meta.dir, "..", "package.json");

type Step = { readonly kind: "ok"; readonly note: string } | { readonly kind: "missing"; readonly note: string };

async function installPackages(): Promise<void> {
  const manifest = (await Bun.file(MANIFEST).json()) as { readonly dependencies: Readonly<Record<string, string>> };
  const names = Object.keys(manifest.dependencies);
  if (!existsSync(join(DATA, "package.json"))) writeFileSync(join(DATA, "package.json"), `${JSON.stringify({ private: true }, null, 2)}\n`);
  const run = Bun.spawnSync([process.execPath, "add", ...names.map((n) => `${n}@latest`)], { cwd: DATA, stdout: "inherit", stderr: "inherit" });
  if (run.exitCode !== 0) throw new Error(`bun add 以 ${run.exitCode} 退出`);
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
  mkdirSync(DATA, { recursive: true });
  console.log(`渲染库 -> ${await installNative()}`);
  openFonts();
  const vdm = await installVdm();
  console.log(`VDM 检查程序（VDMJ ${vdmVersion(vdm)}）-> ${vdm}`);
  await installPackages();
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
