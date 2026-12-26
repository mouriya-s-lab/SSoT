import { createReadStream } from "node:fs";
import { type FileHandle, open } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { createInflate } from "node:zlib";

export interface PngSize {
  readonly width: number;
  readonly height: number;
}

interface PngLayout extends PngSize {
  readonly channels: 3 | 4;
  readonly data: readonly { readonly from: number; readonly length: number }[];
}

const CHANNELS: Readonly<Record<number, 3 | 4>> = { 2: 3, 6: 4 };

async function chunksOf(file: FileHandle): Promise<PngLayout> {
  const read = async (at: number, length: number): Promise<Buffer> => (await file.read(Buffer.alloc(length), 0, length, at)).buffer;
  const head = await read(8, 25);
  const channels = CHANNELS[head[17]!];
  if (head.toString("latin1", 4, 8) !== "IHDR" || head[16] !== 8 || channels === undefined || head[20] !== 0) throw new Error("only 8-bit non-interlaced RGB or RGBA PNG is supported");
  const data: { from: number; length: number }[] = [];
  for (let at = 33; ; ) {
    const chunk = await read(at, 8);
    const length = chunk.readUInt32BE(0), kind = chunk.toString("latin1", 4, 8);
    if (kind === "IEND") return { width: head.readUInt32BE(8), height: head.readUInt32BE(12), channels, data };
    if (kind === "IDAT") data.push({ from: at + 8, length });
    at += length + 12;
  }
}

function unfilter(kind: number, row: Uint8Array, above: Uint8Array, step: number): void {
  switch (kind) {
    case 0:
      return;
    case 1:
      for (let k = step; k < row.length; k++) row[k] = row[k]! + row[k - step]!;
      return;
    case 2:
      for (let k = 0; k < row.length; k++) row[k] = row[k]! + above[k]!;
      return;
    case 3:
      for (let k = 0; k < row.length; k++) row[k] = row[k]! + (((k < step ? 0 : row[k - step]!) + above[k]!) >> 1);
      return;
    case 4:
      for (let k = 0; k < row.length; k++) {
        const left = k < step ? 0 : row[k - step]!, up = above[k]!, corner = k < step ? 0 : above[k - step]!;
        const toLeft = Math.abs(up - corner), toUp = Math.abs(left - corner), toCorner = Math.abs(left + up - 2 * corner);
        row[k] = row[k]! + (toLeft <= toUp && toLeft <= toCorner ? left : toUp <= toCorner ? up : corner);
      }
      return;
    default:
      throw new Error(`unknown PNG row filter type ${kind}`);
  }
}

export async function readPng(path: string, visit: (y: number, row: Uint8Array, channels: 3 | 4) => void): Promise<PngSize> {
  const file = await open(path);
  const layout = await chunksOf(file).finally(() => file.close());
  const { width, height, channels } = layout;
  const inflate = createInflate({ chunkSize: 1 << 20 });
  const packed = async function* (): AsyncGenerator<Buffer> {
    for (const { from, length } of layout.data) if (length > 0) yield* createReadStream(path, { start: from, end: from + length - 1 });
  };
  const line = new Uint8Array(width * channels + 1);
  const row = line.subarray(1), above = new Uint8Array(row.length);
  let held = 0, y = 0;
  const fed = pipeline(packed(), inflate);
  for await (const part of inflate as AsyncIterable<Buffer>) {
    for (let at = 0; at < part.length; ) {
      const taken = Math.min(line.length - held, part.length - at);
      line.set(part.subarray(at, at + taken), held);
      held += taken;
      at += taken;
      if (held < line.length) continue;
      unfilter(line[0]!, row, above, channels);
      visit(y, row, channels);
      above.set(row);
      held = 0;
      y++;
    }
  }
  await fed;
  if (y !== height) throw new Error(`${path} declared ${height} rows, got ${y}`);
  return { width, height };
}
