import { once } from "node:events";
import { rmSync } from "node:fs";
import { type Socket, connect, createServer } from "node:net";
import type { Readable } from "node:stream";

export interface LinePeer {
  readonly line: (text: string) => void;
  readonly closed: (error: Error | null) => void;
}

export interface AskingPeer extends LinePeer {
  readonly waiting: () => boolean;
}

export interface LineSocket {
  readonly send: (text: string) => void;
  readonly end: () => void;
}

export function onLines(stream: Readable, take: (line: string) => void): void {
  const decoder = new TextDecoder();
  const parts: string[] = [];
  stream.on("data", (chunk: Uint8Array) => {
    const text = decoder.decode(chunk, { stream: true });
    let start = 0;
    for (let end = text.indexOf("\n"); end >= 0; end = text.indexOf("\n", start)) {
      parts.push(text.slice(start, end));
      const line = parts.join("");
      parts.length = 0;
      start = end + 1;
      if (line.length > 0) take(line);
    }
    if (start < text.length) parts.push(text.slice(start));
  });
}

function attach(socket: Socket, peer: LinePeer): void {
  let open = true;
  const close = (error: Error | null): void => {
    if (!open) return;
    open = false;
    peer.closed(error);
  };
  onLines(socket, peer.line);
  socket.on("error", close);
  socket.on("close", () => close(null));
}

const lineSocket = (socket: Socket): LineSocket => ({
  send: (text) => void socket.write(`${text}\n`),
  end: () => void socket.end(),
});

export async function serveLines(path: string, accept: (socket: LineSocket) => LinePeer): Promise<{ readonly close: () => void }> {
  const live = new Set<Socket>();
  const server = createServer((socket) => {
    live.add(socket);
    socket.on("close", () => live.delete(socket));
    attach(socket, accept(lineSocket(socket)));
  });
  server.listen(path);
  await once(server, "listening");
  return {
    close() {
      server.close();
      for (const socket of live) socket.destroy();
      rmSync(path, { force: true });
    },
  };
}

export async function connectLines(path: string, peer: AskingPeer): Promise<LineSocket> {
  const socket = connect(path);
  await once(socket, "connect");
  const holdWhileWaiting = (): void => void (peer.waiting() ? socket.ref() : socket.unref());
  attach(socket, {
    line(text) {
      peer.line(text);
      holdWhileWaiting();
    },
    closed: peer.closed,
  });
  holdWhileWaiting();
  const { send, end } = lineSocket(socket);
  return {
    send(text) {
      send(text);
      holdWhileWaiting();
    },
    end,
  };
}
