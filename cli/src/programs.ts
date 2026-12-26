import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { dataDir, SETUP_GUIDE } from "./install";

const RELEASES = "https://github.com/mouriya-s-lab/SSoT/releases/download";
const PLATFORMS: readonly string[] = ["darwin-arm64", "linux-x64", "linux-arm64"];
export const PLATFORM = `${process.platform}-${process.arch}`;

export type ProgramKind = "native" | "vdm";

const fileName = (kind: ProgramKind, platform: string): string => `ssot-${kind}-${platform}`;

export function programPath(kind: ProgramKind, tag: string, platform = PLATFORM): string {
  return join(dataDir(), kind, tag, fileName(kind, platform));
}

export function placeProgram(path: string, program: Uint8Array): string {
  const partial = `${path}.${process.pid}`;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(partial, program, { mode: 0o755 });
  renameSync(partial, path);
  return path;
}

async function readProgramBytes(url: string): Promise<Uint8Array> {
  if (url.startsWith("file://")) return new Uint8Array(readFileSync(fileURLToPath(url)));
  const response = await fetch(url);
  if (!response.ok) throw new Error(`failed to download ${url}: HTTP ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

export async function downloadProgram(kind: ProgramKind, tag: string): Promise<string> {
  if (!PLATFORMS.includes(PLATFORM)) throw new Error(`ssot does not support ${PLATFORM}; see supported platforms at ${SETUP_GUIDE}`);
  const releases = (process.env.SSOT_RELEASES_URL?.trim() || RELEASES).replace(/\/+$/, "");
  const url = `${releases}/${tag}/${fileName(kind, PLATFORM)}`;
  return placeProgram(programPath(kind, tag), await readProgramBytes(url));
}
