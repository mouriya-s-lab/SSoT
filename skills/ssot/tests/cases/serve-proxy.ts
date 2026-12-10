import assert from "node:assert/strict";
import type { NetworkInterfaceInfo } from "node:os";
import { detectVpnIpv4, isCgnatVpnIpv4, startVpnProxy } from "../../scripts/src/serve";

function iface(address: string, internal = false): NetworkInterfaceInfo {
  return {
    address,
    netmask: "255.192.0.0",
    family: "IPv4",
    mac: "00:00:00:00:00:00",
    internal,
    cidr: `${address}/10`,
  };
}

function withVpnEnv<T>(value: string | undefined, fn: () => T): T {
  const previous = process.env.SSOT_VPN_HOST;
  if (value === undefined) delete process.env.SSOT_VPN_HOST;
  else process.env.SSOT_VPN_HOST = value;
  try {
    return fn();
  } finally {
    if (previous === undefined) delete process.env.SSOT_VPN_HOST;
    else process.env.SSOT_VPN_HOST = previous;
  }
}

export async function verifyServeProxy(): Promise<number> {
  let checks = 0;

  for (const valid of ["100.64.0.0", "100.64.0.1", "100.85.126.69", "100.127.255.254", "100.127.255.255"]) {
    assert.equal(isCgnatVpnIpv4(valid), true, `expected CGNAT IPv4: ${valid}`);
    checks++;
  }
  for (const invalid of ["100.63.255.255", "100.128.0.1", "127.0.0.1", "192.168.1.1", "10.0.0.1", "100.64.0.256", "100.64.0", ""]) {
    assert.equal(isCgnatVpnIpv4(invalid), false, `expected non-CGNAT IPv4: ${invalid}`);
    checks++;
  }

  withVpnEnv(undefined, () => {
    const utunPicked = detectVpnIpv4({
      lo0: [iface("127.0.0.1", true)],
      en0: [iface("192.168.1.10")],
      eth0: [iface("100.64.0.5")],
      utun3: [iface("100.85.126.69")],
    });
    assert.equal(utunPicked, "100.85.126.69");
    checks++;

    const wtPicked = detectVpnIpv4({
      utun4: [iface("100.100.1.2")],
      wt0: [iface("100.85.126.69")],
    });
    assert.equal(wtPicked, "100.85.126.69");
    checks++;

    const noneFound = detectVpnIpv4({
      lo0: [iface("127.0.0.1", true)],
      en0: [iface("192.168.1.10")],
    });
    assert.equal(noneFound, null);
    checks++;
  });

  withVpnEnv("100.99.88.77", () => {
    assert.equal(detectVpnIpv4({ en0: [iface("192.168.1.10")] }), "100.99.88.77");
    checks++;
  });

  withVpnEnv("off", () => {
    assert.equal(detectVpnIpv4({ utun3: [iface("100.85.126.69")] }), null);
    checks++;
  });

  withVpnEnv("none", () => {
    assert.equal(detectVpnIpv4({ wt0: [iface("100.85.126.69")] }), null);
    checks++;
  });

  const encoder = new TextEncoder();
  const secondChunkGate = Promise.withResolvers<void>();
  let upstreamPort = 0;

  const upstream = Bun.serve<{ readonly host: string; readonly origin: string }>({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req, server) {
      const expectedHost = `localhost:${upstreamPort}`;
      const expectedOrigin = `http://${expectedHost}`;
      const host = req.headers.get("host");
      const origin = req.headers.get("origin");
      const referer = req.headers.get("referer");
      if (host !== expectedHost) return new Response(`forbidden host: ${host}`, { status: 403 });
      if (origin !== null && origin !== expectedOrigin) return new Response(`forbidden origin: ${origin}`, { status: 403 });
      if (referer !== null && !referer.startsWith(`${expectedOrigin}/`)) return new Response(`forbidden referer: ${referer}`, { status: 403 });

      const url = new URL(req.url);
      if (url.pathname === "/ws" && req.headers.get("upgrade")?.toLowerCase() === "websocket") {
        if (server.upgrade(req, { data: { host, origin: origin ?? "" } })) return undefined;
        return new Response("upgrade failed", { status: 400 });
      }
      if (req.method === "GET" && url.pathname === "/html/test") {
        return Response.json({ host, origin, referer, query: url.search });
      }
      if (req.method === "POST" && url.pathname === "/api/test") {
        const body = await req.text();
        return Response.json({ body, contentType: req.headers.get("content-type"), host, origin });
      }
      if (req.method === "GET" && url.pathname === "/events") {
        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            controller.enqueue(encoder.encode("data: first\n\n"));
            await secondChunkGate.promise;
            controller.enqueue(encoder.encode("data: second\n\n"));
            controller.close();
          },
        });
        return new Response(stream, {
          status: 200,
          headers: {
            "content-type": "text/event-stream",
            "cache-control": "no-cache",
          },
        });
      }
      return new Response("not found", { status: 404 });
    },
    websocket: {
      message(ws, message) {
        ws.send(`${ws.data.host}|${ws.data.origin}|${String(message)}`);
      },
    },
  });

  upstreamPort = upstream.port ?? 0;
  assert.ok(upstreamPort > 0, "upstream ephemeral port must be allocated");
  const localUrl = `http://127.0.0.1:${upstreamPort}/html/test`;
  let closePrimary: (() => void) | null = null;
  let closeRebound: (() => void) | null = null;

  try {
    const directRejected = await fetch(localUrl, {
      headers: {
        host: `localhost:${upstreamPort}`,
        origin: "http://100.85.126.69:27319",
      },
    });
    assert.equal(directRejected.status, 403, "mock upstream must reject non-localhost origin directly");
    checks++;

    const proxy = startVpnProxy(localUrl, "127.0.0.1", 0);
    assert.equal(proxy.kind, "started");
    closePrimary = proxy.close;
    const proxyParsed = new URL(proxy.url);
    const proxyPort = Number(proxyParsed.port);
    assert.ok(proxyPort > 0 && proxyPort !== upstreamPort);
    assert.equal(proxy.url, `http://127.0.0.1:${proxyPort}/html/test`);
    checks++;

    const getRes = await fetch(`http://127.0.0.1:${proxyPort}/html/test?view=index`, {
      headers: {
        origin: "http://100.85.126.69:27319",
        referer: "http://100.85.126.69:27319/html/test",
      },
    });
    assert.equal(getRes.status, 200);
    const getPayload = (await getRes.json()) as {
      readonly host: string;
      readonly origin: string;
      readonly referer: string;
      readonly query: string;
    };
    assert.equal(getPayload.host, `localhost:${upstreamPort}`);
    assert.equal(getPayload.origin, `http://localhost:${upstreamPort}`);
    assert.equal(getPayload.referer, `http://localhost:${upstreamPort}/`);
    assert.equal(getPayload.query, "?view=index");
    checks++;

    const postBody = JSON.stringify({ thread: "t-1", text: "looks good" });
    const postRes = await fetch(`http://127.0.0.1:${proxyPort}/api/test`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://100.85.126.69:27319",
      },
      body: postBody,
    });
    assert.equal(postRes.status, 200);
    const postPayload = (await postRes.json()) as {
      readonly body: string;
      readonly contentType: string;
      readonly host: string;
      readonly origin: string;
    };
    assert.equal(postPayload.body, postBody);
    assert.equal(postPayload.contentType, "application/json");
    assert.equal(postPayload.host, `localhost:${upstreamPort}`);
    assert.equal(postPayload.origin, `http://localhost:${upstreamPort}`);
    checks++;

    const sseRes = await fetch(`http://127.0.0.1:${proxyPort}/events`, {
      headers: { origin: "http://100.85.126.69:27319" },
    });
    assert.equal(sseRes.status, 200);
    assert.equal(sseRes.headers.get("content-type"), "text/event-stream");
    assert.ok(sseRes.body !== null);
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();
    const first = await reader.read();
    assert.equal(first.done, false);
    assert.equal(decoder.decode(first.value), "data: first\n\n");
    secondChunkGate.resolve();
    const second = await reader.read();
    assert.equal(second.done, false);
    assert.equal(decoder.decode(second.value), "data: second\n\n");
    const done = await reader.read();
    assert.equal(done.done, true);
    checks++;

    const wsReply = await new Promise<string>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${proxyPort}/ws`);
      const timer = setTimeout(() => {
        ws.close();
        reject(new Error("WebSocket proxy timed out"));
      }, 5000);
      ws.onopen = () => ws.send("ping");
      ws.onmessage = (event) => {
        clearTimeout(timer);
        ws.close();
        resolve(String(event.data));
      };
      ws.onerror = () => {
        clearTimeout(timer);
        reject(new Error("WebSocket proxy error"));
      };
    });
    assert.equal(wsReply, `localhost:${upstreamPort}|http://localhost:${upstreamPort}|ping`);
    checks++;

    const duplicate = startVpnProxy(localUrl, "127.0.0.1", proxyPort);
    assert.equal(duplicate.kind, "reused");
    assert.equal(duplicate.url, `http://127.0.0.1:${proxyPort}/html/test`);
    checks++;

    proxy.close();
    closePrimary = null;

    const rebound = startVpnProxy(localUrl, "127.0.0.1", proxyPort);
    assert.equal(rebound.kind, "started", "closing proxy must release the bound port cleanly");
    closeRebound = rebound.close;
    rebound.close();
    closeRebound = null;
    checks++;
  } finally {
    secondChunkGate.resolve();
    closePrimary?.();
    closeRebound?.();
    void upstream.stop(true);
  }

  return checks;
}
