import { FFIType, type Pointer, dlopen, ptr, suffix, toArrayBuffer } from "bun:ffi";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { C4DeploymentPlacement, C4Element, Structure } from "./compile/likec4";
import { DATA, NotInstalled, SETUP_GUIDE } from "./install";

export const CRATE = join(import.meta.dir, "..", "..", "native");
const RELEASES = "https://github.com/mouriya-s-lab/SSoT/releases/download";
const libraryName = (arch: string): string => `ssot-native-${process.platform}-${arch}.${suffix}`;

export type C4Reading =
  | { readonly kind: "read"; readonly structure: Structure }
  | { readonly kind: "beyond"; readonly reason: string };

interface WrittenStructure extends Omit<Structure, "elements" | "deployments"> {
  readonly elements: readonly C4Element[];
  readonly deployments: readonly C4DeploymentPlacement[];
}

type WrittenReading =
  | { readonly kind: "read"; readonly structure: WrittenStructure }
  | { readonly kind: "beyond"; readonly reason: string };

interface NativeLibrary {
  readonly ssot_read_c4: (paths: Pointer, length: number, written: Pointer) => Pointer | bigint | null;
  readonly ssot_free: (data: Pointer | bigint, length: number) => void;
}

function sourceTag(): string {
  const hasher = new Bun.CryptoHasher("sha256");
  const sources = readdirSync(join(CRATE, "src")).filter((name) => name.endsWith(".rs")).sort().map((name) => join("src", name));
  for (const file of ["Cargo.toml", "Cargo.lock", ...sources]) hasher.update(`${file}\0`).update(readFileSync(join(CRATE, file)));
  return `native-${hasher.digest("hex").slice(0, 16)}`;
}

export function placeNative(library: Uint8Array, arch: string): string {
  const dir = join(DATA, "native", sourceTag());
  const placed = join(dir, libraryName(arch));
  const partial = `${placed}.${process.pid}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(partial, library);
  renameSync(partial, placed);
  return placed;
}

export async function installNative(): Promise<string> {
  const url = `${RELEASES}/${sourceTag()}/${libraryName(process.arch)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`下载渲染库 ${url} 失败：HTTP ${response.status}`);
  return placeNative(new Uint8Array(await response.arrayBuffer()), process.arch);
}

function openLibrary(): NativeLibrary {
  const library = join(DATA, "native", sourceTag(), libraryName(process.arch));
  if (!existsSync(library)) throw new NotInstalled(`渲染库 ${library} 尚未安装：先运行 ssot setup，见 ${SETUP_GUIDE}`);
  return dlopen(library, {
    ssot_read_c4: { args: [FFIType.ptr, FFIType.u64, FFIType.ptr], returns: FFIType.ptr },
    ssot_free: { args: [FFIType.ptr, FFIType.u64], returns: FFIType.void },
  }).symbols;
}

let opened: NativeLibrary | null = null;

export function readC4(files: readonly string[]): C4Reading {
  opened ??= openLibrary();
  const paths = Buffer.from(`${files.join("\0")}\0`);
  const written = new BigUint64Array(1);
  const answer = opened.ssot_read_c4(ptr(paths), paths.length, ptr(written));
  if (answer === null) throw new Error("读取 .c4 的 Rust 部分没有返回结果");
  const length = Number(written[0]);
  let reading: WrittenReading;
  try {
    reading = JSON.parse(new TextDecoder().decode(toArrayBuffer(answer, 0, length))) as WrittenReading;
  } finally {
    opened.ssot_free(answer, length);
  }
  if (reading.kind === "beyond") return reading;
  const { elements, deployments, ...rest } = reading.structure;
  return { kind: "read", structure: { ...rest, elements: new Map(elements.map((e) => [e.fqn, e])), deployments: new Map(deployments.map((d) => [d.id, d])) } };
}
