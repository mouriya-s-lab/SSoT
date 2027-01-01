import { appendFile, mkdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname } from "node:path";
import type { EffortLevel, WireCallRecord } from "./types";

export interface ProxyTelemetrySummary {
  readonly llmCalls: number;
  readonly httpErrors: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReadTokens: number;
  readonly cacheCreationTokens: number;
  readonly reasoningTokens: number;
  readonly costUsd: number | null;
  readonly avgTtftMs: number | null;
  readonly observedModels: readonly string[];
  readonly observedEfforts: readonly string[];
}

export interface GatewayMeterProxyOptions {
  readonly upstreamUrl: string;
  readonly tokenFile: string;
  readonly wireLogPath: string;
  readonly enforceAnthropicEffort?: EffortLevel;
}

export interface GatewayMeterProxy {
  readonly url: string;
  readonly port: number;
  stop(): Promise<void>;
  summary(): ProxyTelemetrySummary;
}

interface ParsedOutboundMeta {
  readonly model: string | null;
  readonly thinkingType: string | null;
  readonly effort: string | null;
}

interface UsageAccumulator {
  model: string | null;
  rawInputTokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
  reasoningTokens: number;
  cacheReadIncludedInInput: boolean;
  costUsd: number | null;
}

function expandHomePath(inputPath: string): string {
  if (inputPath === "~") {
    return homedir();
  }
  if (inputPath.startsWith("~/")) {
    return `${homedir()}/${inputPath.slice(2)}`;
  }
  return inputPath;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function readString(obj: Record<string, unknown> | null, key: string): string | null {
  if (!obj) {
    return null;
  }
  const value = obj[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readFiniteNumber(obj: Record<string, unknown> | null, key: string): number | null {
  if (!obj) {
    return null;
  }
  const value = obj[key];
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function parseOutboundBody(bodyBytes: Uint8Array): ParsedOutboundMeta {
  if (bodyBytes.byteLength === 0) {
    return { model: null, thinkingType: null, effort: null };
  }
  try {
    const raw = new TextDecoder("utf-8").decode(bodyBytes);
    const parsed = asRecord(JSON.parse(raw));
    if (!parsed) {
      return { model: null, thinkingType: null, effort: null };
    }
    const model = readString(parsed, "model");
    const thinkingObj = asRecord(parsed["thinking"]);
    const reasoningObj = asRecord(parsed["reasoning"]);
    const outputConfigObj = asRecord(parsed["output_config"]);
    const thinkingType =
      readString(thinkingObj, "type") ??
      (reasoningObj && reasoningObj["enabled"] === true ? "reasoning" : null);
    const effort =
      readString(outputConfigObj, "effort") ??
      readString(parsed, "reasoning_effort") ??
      readString(reasoningObj, "effort") ??
      readString(thinkingObj, "effort");
    return { model, thinkingType, effort };
  } catch {
    return { model: null, thinkingType: null, effort: null };
  }
}

function mergeUsageObject(acc: UsageAccumulator, usage: Record<string, unknown> | null): void {
  if (!usage) {
    return;
  }
  const input =
    readFiniteNumber(usage, "input_tokens") ??
    readFiniteNumber(usage, "prompt_tokens") ??
    readFiniteNumber(usage, "promptTokenCount");
  if (input !== null && input > acc.rawInputTokens) {
    acc.rawInputTokens = input;
  }

  const output =
    readFiniteNumber(usage, "output_tokens") ??
    readFiniteNumber(usage, "completion_tokens") ??
    readFiniteNumber(usage, "candidatesTokenCount");
  if (output !== null && output > acc.outputTokens) {
    acc.outputTokens = output;
  }

  const promptDetails = asRecord(usage["prompt_tokens_details"]);
  const inputDetails = asRecord(usage["input_tokens_details"]);
  const explicitCacheRead =
    readFiniteNumber(usage, "cache_read_input_tokens") ??
    readFiniteNumber(usage, "cache_read_tokens");
  const inclusiveCacheRead =
    readFiniteNumber(promptDetails, "cached_tokens") ??
    readFiniteNumber(inputDetails, "cached_tokens") ??
    readFiniteNumber(usage, "cachedContentTokenCount");
  if (explicitCacheRead === null && inclusiveCacheRead !== null) {
    acc.cacheReadIncludedInInput = true;
  }
  const cacheRead = explicitCacheRead ?? inclusiveCacheRead;
  if (cacheRead !== null && cacheRead > acc.cacheReadTokens) {
    acc.cacheReadTokens = cacheRead;
  }

  acc.inputTokens = acc.cacheReadIncludedInInput
    ? Math.max(0, acc.rawInputTokens - acc.cacheReadTokens)
    : acc.rawInputTokens;

  const cacheCreation =
    readFiniteNumber(usage, "cache_creation_input_tokens") ??
    readFiniteNumber(usage, "cache_creation_tokens");
  if (cacheCreation !== null && cacheCreation > acc.cacheCreationTokens) {
    acc.cacheCreationTokens = cacheCreation;
  }

  const completionDetails = asRecord(usage["completion_tokens_details"]);
  const outputDetails = asRecord(usage["output_tokens_details"]);
  const reasoning =
    readFiniteNumber(usage, "reasoning_tokens") ??
    readFiniteNumber(usage, "thinking_tokens") ??
    readFiniteNumber(completionDetails, "reasoning_tokens") ??
    readFiniteNumber(outputDetails, "reasoning_tokens") ??
    readFiniteNumber(usage, "thoughtsTokenCount");
  if (reasoning !== null && reasoning > acc.reasoningTokens) {
    acc.reasoningTokens = reasoning;
  }

  const inlineCost = readFiniteNumber(usage, "cost_usd");
  if (inlineCost !== null) {
    acc.costUsd = inlineCost;
  }
}

function inspectJsonPayload(acc: UsageAccumulator, payload: unknown): void {
  const obj = asRecord(payload);
  if (!obj) {
    return;
  }
  const topModel = readString(obj, "model");
  if (topModel && !acc.model) {
    acc.model = topModel;
  }
  const messageObj = asRecord(obj["message"]);
  if (messageObj) {
    const msgModel = readString(messageObj, "model");
    if (msgModel && !acc.model) {
      acc.model = msgModel;
    }
    mergeUsageObject(acc, asRecord(messageObj["usage"]));
  }
  const responseObj = asRecord(obj["response"]);
  if (responseObj) {
    const respModel = readString(responseObj, "model");
    if (respModel && !acc.model) {
      acc.model = respModel;
    }
    mergeUsageObject(acc, asRecord(responseObj["usage"]));
  }
  mergeUsageObject(acc, asRecord(obj["usage"]));
  mergeUsageObject(acc, asRecord(obj["usageMetadata"]));
}

function maybeInjectAnthropicEffort(
  pathname: string,
  bodyBytes: Uint8Array<ArrayBuffer>,
  enforceEffort: EffortLevel | undefined,
): Uint8Array<ArrayBuffer> {
  if (
    !enforceEffort ||
    bodyBytes.byteLength === 0 ||
    !pathname.endsWith("/messages")
  ) {
    return bodyBytes;
  }
  try {
    const raw = new TextDecoder("utf-8").decode(bodyBytes);
    const parsed = asRecord(JSON.parse(raw));
    if (!parsed) {
      return bodyBytes;
    }
    const toolChoice = asRecord(parsed["tool_choice"]);
    if (toolChoice && toolChoice["type"] === "tool") {
      return bodyBytes;
    }
    let mutated = false;
    const thinking = asRecord(parsed["thinking"]);
    if (!thinking) {
      parsed["thinking"] = { type: "adaptive" };
      mutated = true;
    }
    const outputConfig = asRecord(parsed["output_config"]) ?? {};
    if (outputConfig["effort"] !== enforceEffort) {
      parsed["output_config"] = {
        ...outputConfig,
        effort: enforceEffort,
      };
      mutated = true;
    }
    if (!mutated) {
      return bodyBytes;
    }
    const encoded = new TextEncoder().encode(JSON.stringify(parsed));
    const out = new Uint8Array(encoded.byteLength);
    out.set(encoded);
    return out;
  } catch {
    return bodyBytes;
  }
}

function computeFallbackCostUsd(
  model: string | null,
  usage: {
    readonly inputTokens: number;
    readonly outputTokens: number;
    readonly cacheReadTokens: number;
    readonly cacheCreationTokens: number;
  },
): number | null {
  if (!model) {
    return null;
  }
  const lower = model.toLowerCase();
  const rates = lower.includes("claude-opus-5-6")
    ? { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 }
    : lower.includes("claude-sonnet-5-6")
      ? { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 }
      : lower.includes("deepseek-v4.1-flash") || lower.includes("deepseek-v4-1-flash")
        ? { input: 0.3, output: 1.2, cacheRead: 0.03, cacheWrite: 0.3 }
        : null;
  if (!rates) {
    return null;
  }
  const totalTokens =
    usage.inputTokens +
    usage.outputTokens +
    usage.cacheReadTokens +
    usage.cacheCreationTokens;
  if (totalTokens === 0) {
    return null;
  }
  const cost =
    (usage.inputTokens * rates.input +
      usage.outputTokens * rates.output +
      usage.cacheReadTokens * rates.cacheRead +
      usage.cacheCreationTokens * rates.cacheWrite) /
    1_000_000;
  return Math.round(cost * 1_000_000) / 1_000_000;
}

function buildUpstreamTargetUrl(upstreamBaseUrl: string, incomingUrl: URL): string {
  const base = new URL(upstreamBaseUrl);
  const basePath = base.pathname.endsWith("/")
    ? base.pathname.slice(0, -1)
    : base.pathname;
  return `${base.origin}${basePath}${incomingUrl.pathname}${incomingUrl.search}`;
}

function parseCostHeader(headers: Headers): number | null {
  const raw = headers.get("x-litellm-response-cost");
  if (!raw) {
    return null;
  }
  const parsed = Number(raw.trim());
  return Number.isFinite(parsed) ? parsed : null;
}

function createResponseParser(initialModel: string | null, headerCost: number | null) {
  const acc: UsageAccumulator = {
    model: initialModel,
    rawInputTokens: 0,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    reasoningTokens: 0,
    cacheReadIncludedInInput: false,
    costUsd: headerCost,
  };
  let sawSse = false;
  let sseLineBuffer = "";
  let jsonBuffer = "";
  const maxJsonBufferChars = 2_000_000;

  const processSseLine = (line: string): void => {
    const trimmed = line.trim();
    if (!trimmed.startsWith("data:")) {
      return;
    }
    sawSse = true;
    const dataStr = trimmed.slice(5).trim();
    if (dataStr.length === 0 || dataStr === "[DONE]") {
      return;
    }
    try {
      inspectJsonPayload(acc, JSON.parse(dataStr));
    } catch {
      return;
    }
  };

  return {
    push(textChunk: string): void {
      if (textChunk.length === 0) {
        return;
      }
      if (!sawSse && jsonBuffer.length < maxJsonBufferChars) {
        jsonBuffer += textChunk.slice(0, maxJsonBufferChars - jsonBuffer.length);
      }
      sseLineBuffer += textChunk;
      const lines = sseLineBuffer.split("\n");
      sseLineBuffer = lines.pop() ?? "";
      for (const line of lines) {
        processSseLine(line);
      }
    },
    finish(): UsageAccumulator {
      if (sseLineBuffer.length > 0) {
        processSseLine(sseLineBuffer);
        sseLineBuffer = "";
      }
      if (!sawSse && jsonBuffer.trim().startsWith("{")) {
        try {
          inspectJsonPayload(acc, JSON.parse(jsonBuffer));
        } catch {
          return acc;
        }
      }
      return acc;
    },
  };
}

export function summarizeWireCalls(records: readonly WireCallRecord[]): ProxyTelemetrySummary {
  let llmCalls = 0;
  let httpErrors = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let cacheReadTokens = 0;
  let cacheCreationTokens = 0;
  let reasoningTokens = 0;
  let costSum = 0;
  let hasCost = false;
  let ttftSum = 0;
  let ttftCount = 0;
  const modelsSet = new Set<string>();
  const effortsSet = new Set<string>();

  for (const rec of records) {
    const hasTokens =
      rec.inputTokens > 0 ||
      rec.outputTokens > 0 ||
      rec.cacheReadTokens > 0 ||
      rec.cacheCreationTokens > 0 ||
      rec.reasoningTokens > 0;
    if (rec.method === "POST" || rec.model !== null || hasTokens) {
      llmCalls += 1;
    }
    if (rec.status >= 400) {
      httpErrors += 1;
    }
    inputTokens += rec.inputTokens;
    outputTokens += rec.outputTokens;
    cacheReadTokens += rec.cacheReadTokens;
    cacheCreationTokens += rec.cacheCreationTokens;
    reasoningTokens += rec.reasoningTokens;
    if (rec.costUsd !== null) {
      costSum += rec.costUsd;
      hasCost = true;
    }
    if (rec.ttftMs !== null) {
      ttftSum += rec.ttftMs;
      ttftCount += 1;
    }
    if (rec.model !== null) {
      modelsSet.add(rec.model);
    }
    if (rec.effort !== null) {
      effortsSet.add(rec.effort);
    }
  }

  return {
    llmCalls,
    httpErrors,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    cacheCreationTokens,
    reasoningTokens,
    costUsd: hasCost ? Math.round(costSum * 1_000_000) / 1_000_000 : null,
    avgTtftMs: ttftCount > 0 ? Math.round((ttftSum / ttftCount) * 10) / 10 : null,
    observedModels: Array.from(modelsSet),
    observedEfforts: Array.from(effortsSet),
  };
}

export async function startGatewayMeterProxy(
  opts: GatewayMeterProxyOptions,
): Promise<GatewayMeterProxy> {
  const expandedTokenPath = expandHomePath(opts.tokenFile);
  const bearerToken = (await readFile(expandedTokenPath, "utf8")).trim();
  if (bearerToken.length === 0) {
    throw new Error(`Gateway token file is empty: ${opts.tokenFile}`);
  }

  await mkdir(dirname(opts.wireLogPath), { recursive: true });

  const records: WireCallRecord[] = [];
  let seqCounter = 0;
  let writeChain: Promise<void> = Promise.resolve();
  let stopped = false;

  const recordCall = (record: WireCallRecord): void => {
    records.push(record);
    const line = `${JSON.stringify(record)}\n`;
    writeChain = writeChain
      .then(() => appendFile(opts.wireLogPath, line, "utf8"))
      .catch(() => undefined);
  };

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    idleTimeout: 255,
    async fetch(req: Request): Promise<Response> {
      const seq = ++seqCounter;
      const timestamp = new Date().toISOString();
      const startedAt = performance.now();
      const incomingUrl = new URL(req.url);
      const targetUrl = buildUpstreamTargetUrl(opts.upstreamUrl, incomingUrl);

      const hasBody = req.method !== "GET" && req.method !== "HEAD";
      const rawBodyBytes = hasBody
        ? new Uint8Array(await req.arrayBuffer())
        : new Uint8Array(0);
      const bodyBytes = hasBody
        ? maybeInjectAnthropicEffort(
            incomingUrl.pathname,
            rawBodyBytes,
            opts.enforceAnthropicEffort,
          )
        : rawBodyBytes;
      const outboundMeta = hasBody
        ? parseOutboundBody(bodyBytes)
        : { model: null, thinkingType: null, effort: null };

      const forwardHeaders = new Headers();
      req.headers.forEach((value, key) => {
        const lower = key.toLowerCase();
        if (
          lower === "host" ||
          lower === "x-api-key" ||
          lower === "authorization" ||
          lower === "accept-encoding" ||
          lower === "connection" ||
          lower === "content-length"
        ) {
          return;
        }
        forwardHeaders.set(key, value);
      });
      forwardHeaders.set("authorization", `Bearer ${bearerToken}`);

      let upstreamRes: Response;
      try {
        upstreamRes = await fetch(targetUrl, {
          method: req.method,
          headers: forwardHeaders,
          body: hasBody ? bodyBytes : undefined,
        });
      } catch (err: unknown) {
        const durationMs = Math.round(performance.now() - startedAt);
        recordCall({
          seq,
          timestamp,
          method: req.method,
          path: incomingUrl.pathname,
          model: outboundMeta.model,
          thinkingType: outboundMeta.thinkingType,
          effort: outboundMeta.effort,
          status: 502,
          ttftMs: null,
          durationMs,
          requestBytes: bodyBytes.byteLength,
          responseBytes: 0,
          inputTokens: 0,
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheCreationTokens: 0,
          reasoningTokens: 0,
          costUsd: null,
        });
        const message = err instanceof Error ? err.message : String(err);
        return new Response(JSON.stringify({ error: { message } }), {
          status: 502,
          headers: { "content-type": "application/json" },
        });
      }

      const headerCost = parseCostHeader(upstreamRes.headers);
      const responseHeaders = new Headers();
      upstreamRes.headers.forEach((value, key) => {
        const lower = key.toLowerCase();
        if (
          lower === "content-encoding" ||
          lower === "transfer-encoding" ||
          lower === "content-length" ||
          lower === "connection"
        ) {
          return;
        }
        responseHeaders.set(key, value);
      });

      if (!upstreamRes.body) {
        const durationMs = Math.round(performance.now() - startedAt);
        recordCall({
          seq,
          timestamp,
          method: req.method,
          path: incomingUrl.pathname,
          model: outboundMeta.model,
          thinkingType: outboundMeta.thinkingType,
          effort: outboundMeta.effort,
          status: upstreamRes.status,
          ttftMs: null,
          durationMs,
          requestBytes: bodyBytes.byteLength,
          responseBytes: 0,
          inputTokens: 0,
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheCreationTokens: 0,
          reasoningTokens: 0,
          costUsd: headerCost,
        });
        return new Response(null, {
          status: upstreamRes.status,
          statusText: upstreamRes.statusText,
          headers: responseHeaders,
        });
      }

      const reader = upstreamRes.body.getReader();
      const decoder = new TextDecoder("utf-8");
      const parser = createResponseParser(outboundMeta.model, headerCost);
      let ttftMs: number | null = null;
      let responseBytes = 0;
      let finalized = false;

      const finalize = (): void => {
        if (finalized) {
          return;
        }
        finalized = true;
        const tailText = decoder.decode();
        if (tailText.length > 0) {
          parser.push(tailText);
        }
        const usage = parser.finish();
        const durationMs = Math.round(performance.now() - startedAt);
        const resolvedModel = outboundMeta.model ?? usage.model;
        const resolvedCost =
          usage.costUsd ??
          computeFallbackCostUsd(resolvedModel, {
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
            cacheReadTokens: usage.cacheReadTokens,
            cacheCreationTokens: usage.cacheCreationTokens,
          });
        recordCall({
          seq,
          timestamp,
          method: req.method,
          path: incomingUrl.pathname,
          model: resolvedModel,
          thinkingType: outboundMeta.thinkingType,
          effort: outboundMeta.effort,
          status: upstreamRes.status,
          ttftMs,
          durationMs,
          requestBytes: bodyBytes.byteLength,
          responseBytes,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          cacheReadTokens: usage.cacheReadTokens,
          cacheCreationTokens: usage.cacheCreationTokens,
          reasoningTokens: usage.reasoningTokens,
          costUsd: resolvedCost,
        });
      };

      const tappedStream = new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            const { done, value } = await reader.read();
            if (done) {
              finalize();
              controller.close();
              return;
            }
            if (value && value.byteLength > 0) {
              if (ttftMs === null) {
                ttftMs = Math.round(performance.now() - startedAt);
              }
              responseBytes += value.byteLength;
              parser.push(decoder.decode(value, { stream: true }));
              controller.enqueue(value);
            }
          } catch (err) {
            finalize();
            controller.error(err);
          }
        },
        async cancel(reason) {
          finalize();
          try {
            await reader.cancel(reason);
          } catch {
            return;
          }
        },
      });

      return new Response(tappedStream, {
        status: upstreamRes.status,
        statusText: upstreamRes.statusText,
        headers: responseHeaders,
      });
    },
  });

  const port = server.port;
  if (typeof port !== "number") {
    server.stop(true);
    throw new Error("Failed to bind local gateway meter proxy port");
  }

  return {
    url: `http://127.0.0.1:${port}`,
    port,
    async stop(): Promise<void> {
      if (stopped) {
        return;
      }
      stopped = true;
      server.stop(true);
      await writeChain;
    },
    summary: () => summarizeWireCalls(records),
  };
}
