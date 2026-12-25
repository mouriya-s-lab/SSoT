import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { DATA, NotInstalled, RELEASES, SETUP_GUIDE } from "./install";

export const HOST_SOURCES = ["Vdm.java", "Explore.java", "Candidates.java"].map((name) => join(import.meta.dir, "..", "java", name));
const BUILD = join(import.meta.dir, "build-vdm.ts");
const PLATFORMS: readonly string[] = ["darwin-arm64", "linux-x64", "linux-arm64"];
const PLATFORM = `${process.platform}-${process.arch}`;
const PROGRAM = `ssot-vdm-${PLATFORM}`;

export function vdmTag(): string {
  const hasher = new Bun.CryptoHasher("sha256");
  for (const file of [...HOST_SOURCES, BUILD]) hasher.update(`${basename(file)}\0`).update(readFileSync(file));
  return `vdm-${hasher.digest("hex").slice(0, 16)}`;
}

export function placeVdm(program: Uint8Array): string {
  const dir = join(DATA, "vdm", vdmTag());
  const placed = join(dir, PROGRAM);
  const partial = `${placed}.${process.pid}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(partial, program);
  chmodSync(partial, 0o755);
  renameSync(partial, placed);
  return placed;
}

export async function installVdm(): Promise<string> {
  if (!PLATFORMS.includes(PLATFORM)) throw new Error(`VDM 检查程序不支持 ${PLATFORM}，支持的平台见 ${SETUP_GUIDE}`);
  const url = `${RELEASES}/${vdmTag()}/${PROGRAM}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`下载 VDM 检查程序 ${url} 失败：HTTP ${response.status}`);
  return placeVdm(new Uint8Array(await response.arrayBuffer()));
}

let located: string | null = null;

export function vdmProgram(): string {
  if (located !== null) return located;
  const program = join(DATA, "vdm", vdmTag(), PROGRAM);
  if (!existsSync(program)) throw new NotInstalled(`VDM 检查程序 ${program} 尚未安装：先运行 ssot setup，见 ${SETUP_GUIDE}`);
  located = program;
  return program;
}

export function vdmVersion(program: string): string {
  const run = Bun.spawnSync([program, "version"], { stdout: "pipe", stderr: "pipe" });
  if (run.exitCode !== 0) throw new NotInstalled(`VDM 检查程序 ${program} 打不开：${run.stderr.toString().trim()}。见 ${SETUP_GUIDE}`);
  return run.stdout.toString().trim();
}

let identity: string | null = null;

export function vdmIdentity(): string {
  return (identity ??= `${vdmTag()}-${vdmVersion(vdmProgram())}`);
}
