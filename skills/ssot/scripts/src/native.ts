import { FFIType, type Pointer, dlopen, ptr, suffix, toArrayBuffer } from "bun:ffi";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { C4DeploymentPlacement, C4Element, Structure } from "./compile/likec4";
import { DATA, NotInstalled, SETUP_GUIDE } from "./install";
import type { Face, Rect } from "./render/route";
import type { SceneDrawing } from "./viewer/static-scene";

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

type Pair = readonly [number, number];
type Four = readonly [number, number, number, number];

export interface LayEdge {
  readonly id: string;
  readonly sources: readonly string[];
  readonly targets: readonly string[];
}

export interface LayGraph {
  readonly id: string;
  readonly width?: number;
  readonly height?: number;
  readonly layoutOptions: Readonly<Record<string, string>>;
  readonly children?: readonly LayGraph[];
  readonly edges?: readonly LayEdge[];
}

export interface LayHeader {
  readonly layout: string;
  readonly shift: Pair;
  readonly size: Pair | null;
}

export interface LayBox extends LayHeader {
  readonly kind: "node" | "frame";
  readonly id: string;
}

export interface LayRequest {
  readonly graphs: readonly LayGraph[];
  readonly boxes: readonly LayBox[];
  readonly headers: readonly LayHeader[];
  readonly edges: readonly Pair[];
  readonly sizes: readonly (Pair | null)[];
}

export type LayAnswer =
  | { readonly kind: "seated"; readonly rects: Readonly<Record<string, Four>>; readonly routes: readonly (readonly Pair[])[]; readonly labels: readonly (Four | null)[] }
  | { readonly kind: "cramped"; readonly edge: number }
  | { readonly kind: "crowded"; readonly node: string; readonly face: Face; readonly ends: number; readonly length: number }
  | { readonly kind: "failed"; readonly reason: string };

export interface DrawnPicture {
  readonly width: number;
  readonly height: number;
  readonly pills: readonly (Rect & { readonly edge: number })[];
}

type DrawAnswer =
  | ({ readonly kind: "drawn" } & DrawnPicture)
  | { readonly kind: "failed"; readonly reason: string };

type Address = Pointer | bigint;
type Exchange = (input: Pointer, length: number, written: Pointer) => Address | null;

interface NativeLibrary {
  readonly ssot_read_c4: Exchange;
  readonly ssot_lay_start: (request: Pointer, length: number) => Address | null;
  readonly ssot_lay_ready: (work: Address) => boolean;
  readonly ssot_lay_next: (work: Address, written: Pointer) => Address | null;
  readonly ssot_lay_end: (work: Address) => void;
  readonly ssot_open_fonts: () => void;
  readonly ssot_draw_start: (request: Pointer, length: number) => Address | null;
  readonly ssot_draw_ready: (work: Address) => boolean;
  readonly ssot_draw_finish: (work: Address, written: Pointer) => Address | null;
  readonly ssot_free: (data: Pointer | bigint, length: number) => void;
}

export function nativeTag(): string {
  const hasher = new Bun.CryptoHasher("sha256");
  const sources = readdirSync(join(CRATE, "src")).filter((name) => name.endsWith(".rs")).sort().map((name) => join("src", name));
  for (const file of ["Cargo.toml", "Cargo.lock", ...sources]) hasher.update(`${file}\0`).update(readFileSync(join(CRATE, file)));
  return `native-${hasher.digest("hex").slice(0, 16)}`;
}

export function placeNative(library: Uint8Array, arch: string): string {
  const dir = join(DATA, "native", nativeTag());
  const placed = join(dir, libraryName(arch));
  const partial = `${placed}.${process.pid}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(partial, library);
  renameSync(partial, placed);
  return placed;
}

export async function installNative(): Promise<string> {
  const url = `${RELEASES}/${nativeTag()}/${libraryName(process.arch)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`下载渲染库 ${url} 失败：HTTP ${response.status}`);
  return placeNative(new Uint8Array(await response.arrayBuffer()), process.arch);
}

const NATIVE_CALLS = {
  ssot_read_c4: { args: [FFIType.ptr, FFIType.u64, FFIType.ptr], returns: FFIType.ptr },
  ssot_lay_start: { args: [FFIType.ptr, FFIType.u64], returns: FFIType.ptr },
  ssot_lay_ready: { args: [FFIType.ptr], returns: FFIType.bool },
  ssot_lay_next: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.ptr },
  ssot_lay_end: { args: [FFIType.ptr], returns: FFIType.void },
  ssot_open_fonts: { args: [], returns: FFIType.void },
  ssot_draw_start: { args: [FFIType.ptr, FFIType.u64], returns: FFIType.ptr },
  ssot_draw_ready: { args: [FFIType.ptr], returns: FFIType.bool },
  ssot_draw_finish: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.ptr },
  ssot_free: { args: [FFIType.ptr, FFIType.u64], returns: FFIType.void },
} as const;

function openLibrary(): NativeLibrary {
  const library = join(DATA, "native", nativeTag(), libraryName(process.arch));
  if (!existsSync(library)) throw new NotInstalled(`渲染库 ${library} 尚未安装：先运行 ssot setup，见 ${SETUP_GUIDE}`);
  try {
    return dlopen(library, NATIVE_CALLS).symbols;
  } catch (error) {
    const needs = process.platform === "linux" ? "它需要系统库 libfontconfig 与 libfreetype，" : "";
    throw new NotInstalled(`渲染库 ${library} 打不开：${error instanceof Error ? error.message : String(error)}。${needs}见 ${SETUP_GUIDE}`);
  }
}

let opened: NativeLibrary | null = null;

function handedBack(library: NativeLibrary, name: keyof NativeLibrary, call: (written: Pointer) => Address | null): unknown {
  const written = new BigUint64Array(1);
  const answer = call(ptr(written));
  if (answer === null) throw new Error(`渲染库的 ${name} 没有返回结果`);
  const length = Number(written[0]);
  try {
    return JSON.parse(new TextDecoder().decode(toArrayBuffer(answer, 0, length)));
  } finally {
    library.ssot_free(answer, length);
  }
}

export function openFonts(): void {
  (opened ??= openLibrary()).ssot_open_fonts();
}

export async function drawPng(drawing: SceneDrawing, target: string): Promise<DrawnPicture> {
  const library = (opened ??= openLibrary());
  const request = Buffer.from(JSON.stringify({ target, drawing }));
  const work = library.ssot_draw_start(ptr(request), request.length);
  if (work === null) throw new Error("渲染库没有开始画图");
  while (!library.ssot_draw_ready(work)) await Bun.sleep(1);
  const answer = handedBack(library, "ssot_draw_finish", (written) => library.ssot_draw_finish(work, written)) as DrawAnswer;
  if (answer.kind === "failed") throw new Error(answer.reason);
  return { width: answer.width, height: answer.height, pills: answer.pills };
}

interface Waiting {
  readonly request: LayRequest;
  readonly resolve: (answer: LayAnswer) => void;
  readonly reject: (error: unknown) => void;
}

let waiting: Waiting[] = [];

async function layWaiting(): Promise<void> {
  const batch = waiting;
  waiting = [];
  try {
    const library = (opened ??= openLibrary());
    const request = Buffer.from(JSON.stringify(batch.map((w) => w.request)));
    const work = library.ssot_lay_start(ptr(request), request.length);
    if (work === null) throw new Error("渲染库没有开始排版");
    try {
      for (let left = batch.length; left > 0; left--) {
        while (!library.ssot_lay_ready(work)) await Bun.sleep(1);
        const { view, answer } = handedBack(library, "ssot_lay_next", (written) => library.ssot_lay_next(work, written)) as { readonly view: number; readonly answer: LayAnswer };
        batch[view]!.resolve(answer);
      }
    } finally {
      library.ssot_lay_end(work);
    }
  } catch (error) {
    for (const w of batch) w.reject(error);
  }
}

export function layGraphs(request: LayRequest): Promise<LayAnswer> {
  return new Promise((resolve, reject) => {
    if (waiting.length === 0) setImmediate(layWaiting);
    waiting.push({ request, resolve, reject });
  });
}

export function readC4(files: readonly string[]): C4Reading {
  const library = (opened ??= openLibrary()), input = Buffer.from(`${files.join("\0")}\0`);
  const reading = handedBack(library, "ssot_read_c4", (written) => library.ssot_read_c4(ptr(input), input.length, written)) as WrittenReading;
  if (reading.kind === "beyond") return reading;
  const { elements, deployments, ...rest } = reading.structure;
  return { kind: "read", structure: { ...rest, elements: new Map(elements.map((e) => [e.fqn, e])), deployments: new Map(deployments.map((d) => [d.id, d])) } };
}
