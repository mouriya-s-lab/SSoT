import { type ChildProcessByStdio, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";
import type { C4DeploymentPlacement, C4Element, Structure } from "./compile/likec4";
import { DATA, NotInstalled, SETUP_GUIDE } from "./install";
import { onLines } from "./lines";
import type { Face, Rect } from "./render/route";
import type { SceneDrawing } from "./viewer/static-scene";

export const CRATE = join(import.meta.dir, "..", "..", "native");
const RELEASES = "https://github.com/mouriya-s-lab/SSoT/releases/download";
const programName = (arch: string): string => `ssot-native-${process.platform}-${arch}`;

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

export function nativeTag(): string {
  const hasher = createHash("sha256");
  const sources = readdirSync(join(CRATE, "src")).filter((name) => name.endsWith(".rs")).sort().map((name) => join("src", name));
  for (const file of ["Cargo.toml", "Cargo.lock", ...sources]) hasher.update(`${file}\0`).update(readFileSync(join(CRATE, file)));
  return `native-${hasher.digest("hex").slice(0, 16)}`;
}

export function placeNative(program: Uint8Array, arch: string): string {
  const dir = join(DATA, "native", nativeTag());
  const placed = join(dir, programName(arch));
  const partial = `${placed}.${process.pid}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(partial, program, { mode: 0o755 });
  renameSync(partial, placed);
  return placed;
}

export async function installNative(): Promise<string> {
  const url = `${RELEASES}/${nativeTag()}/${programName(process.arch)}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`下载渲染程序 ${url} 失败：HTTP ${response.status}`);
  return placeNative(new Uint8Array(await response.arrayBuffer()), process.arch);
}

interface Asked {
  readonly answered: (answer: string) => void;
  readonly failed: (error: Error) => void;
}

class NativeProgram {
  private readonly child: ChildProcessByStdio<Writable, Readable, null>;
  private readonly asked = new Map<string, Asked>();
  private nextId = 1;

  constructor() {
    const program = join(DATA, "native", nativeTag(), programName(process.arch));
    if (!existsSync(program)) throw new NotInstalled(`渲染程序 ${program} 尚未安装：先运行 ssot setup，见 ${SETUP_GUIDE}`);
    this.child = spawn(program, [], { stdio: ["pipe", "pipe", "inherit"] });
    this.child.stdin.on("error", () => undefined);
    onLines(this.child.stdout, (line) => this.take(line));
    this.child.once("error", (error) => this.stopped(error));
    this.child.once("close", (code) => {
      const needs = process.platform === "linux" ? "它需要系统库 libfontconfig 与 libfreetype，" : "";
      this.stopped(code === 127 ? new NotInstalled(`渲染程序 ${program} 打不开。${needs}见 ${SETUP_GUIDE}`) : new Error(`渲染程序以 ${code} 退出`));
    });
  }

  ask(op: "read" | "lay" | "draw", request: unknown, asked: Asked): () => void {
    const id = String(this.nextId++);
    this.asked.set(id, asked);
    this.child.stdin.write(`${op} ${id} ${JSON.stringify(request)}\n`);
    return () => this.asked.delete(id);
  }

  once(op: "read" | "draw", request: unknown): Promise<string> {
    return new Promise((resolve, reject) => {
      const forget = this.ask(op, request, {
        answered(answer) {
          forget();
          resolve(answer);
        },
        failed: reject,
      });
    });
  }

  openFonts(): void {
    this.child.stdin.write("fonts\n");
  }

  private take(line: string): void {
    const space = line.indexOf(" ");
    const id = space < 0 ? line : line.slice(0, space);
    const asked = this.asked.get(id);
    if (asked === undefined) return;
    if (space >= 0) {
      asked.answered(line.slice(space + 1));
      return;
    }
    this.asked.delete(id);
    asked.failed(new Error("渲染程序处理请求时出错"));
  }

  private stopped(error: Error): void {
    running = null;
    const waiting = [...this.asked.values()];
    this.asked.clear();
    for (const { failed } of waiting) failed(error);
  }
}

let running: NativeProgram | null = null;
const program = (): NativeProgram => (running ??= new NativeProgram());

export function openFonts(): void {
  program().openFonts();
}

export async function drawPng(drawing: SceneDrawing, target: string): Promise<DrawnPicture> {
  const answer = JSON.parse(await program().once("draw", { target, drawing })) as DrawAnswer;
  if (answer.kind === "failed") throw new Error(answer.reason);
  return { width: answer.width, height: answer.height, pills: answer.pills };
}

interface Waiting {
  readonly request: LayRequest;
  readonly resolve: (answer: LayAnswer) => void;
  readonly reject: (error: unknown) => void;
}

let waiting: Waiting[] = [];

function layWaiting(): void {
  const batch = waiting;
  waiting = [];
  const failed = (error: unknown): void => {
    for (const w of batch) w.reject(error);
  };
  let left = batch.length;
  try {
    const forget = program().ask("lay", batch.map((w) => w.request), {
      answered(text) {
        const { view, answer } = JSON.parse(text) as { readonly view: number; readonly answer: LayAnswer };
        if (--left === 0) forget();
        batch[view]!.resolve(answer);
      },
      failed,
    });
  } catch (error) {
    failed(error);
  }
}

export function layGraphs(request: LayRequest): Promise<LayAnswer> {
  return new Promise((resolve, reject) => {
    if (waiting.length === 0) setImmediate(layWaiting);
    waiting.push({ request, resolve, reject });
  });
}

export async function readC4(files: readonly string[]): Promise<C4Reading> {
  const reading = JSON.parse(await program().once("read", files)) as WrittenReading;
  if (reading.kind === "beyond") return reading;
  const { elements, deployments, ...rest } = reading.structure;
  return { kind: "read", structure: { ...rest, elements: new Map(elements.map((e) => [e.fqn, e])), deployments: new Map(deployments.map((d) => [d.id, d])) } };
}
