import { existsSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import type { EarlyFinish, ExecutionStatus, MainRunRecord, SSoTGateReport } from "../types";
import { saveBatchArtifact } from "./store";

const MAX_ATTEMPTS = 2;
const REQUIRED_PATHS = ["structure", "requirements.md", "contract", "explain"];

export function missingRequiredParts(gate: SSoTGateReport): readonly string[] {
  const { counts, explainSummary } = gate;
  const parts: string[] = [];
  if (counts.structureFiles === 0) {
    parts.push("structure");
  }
  if (counts.requirementsCount === 0) {
    parts.push("requirements");
  }
  if (counts.contractFiles === 0) {
    parts.push("contract");
  }
  if (explainSummary.fresh === 0) {
    parts.push("explain");
  }
  return parts;
}

export function uncommittedRequiredParts(designDir: string): readonly string[] {
  const { stdout } = Bun.spawnSync(["git", "-C", designDir, "status", "--porcelain"]);
  const untracked = new Set(
    stdout
      .toString()
      .split("\n")
      .filter((line) => line.startsWith("?? "))
      .map((line) => line.slice(3).replace(/\/$/, "")),
  );
  return REQUIRED_PATHS.filter((path) => untracked.has(path)).map((path) => `uncommitted ${path}`);
}

export function detectEarlyFinish(opts: {
  readonly status: ExecutionStatus;
  readonly gate: SSoTGateReport | null;
  readonly uncommitted: readonly string[];
  readonly run: Pick<EarlyFinish, "startedAt" | "finishedAt" | "machine" | "wallMs">;
  readonly earlier: readonly EarlyFinish[];
}): readonly EarlyFinish[] {
  if (opts.status !== "completed" || opts.gate === null) {
    return opts.earlier;
  }
  const missing = [...missingRequiredParts(opts.gate), ...opts.uncommitted];
  if (missing.length === 0) {
    return opts.earlier;
  }
  return [
    ...opts.earlier,
    {
      ...opts.run,
      attempt: opts.earlier.length + 1,
      d1Score: opts.gate.d1Score,
      missing,
      cause: null,
    },
  ];
}

function readRecord(batchDir: string, runId: string): MainRunRecord | null {
  const path = join(batchDir, "main-runs", `${runId}.json`);
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as MainRunRecord) : null;
}

export function admitRerun(opts: {
  readonly batchDir: string;
  readonly runId: string;
  readonly keepDirs: readonly string[];
}): readonly EarlyFinish[] {
  const earlier = readRecord(opts.batchDir, opts.runId)?.earlyFinishes ?? [];
  if (earlier.length === 0) {
    return earlier;
  }
  if (earlier.length >= MAX_ATTEMPTS) {
    throw new Error(`${opts.runId} finished early twice; an early finish is rerun at most once.`);
  }
  if (earlier.some((finish) => finish.cause === null)) {
    throw new Error(`${opts.runId} finished early; record its cause with 'record-cause' before rerunning.`);
  }
  for (const dir of opts.keepDirs) {
    if (existsSync(dir)) {
      renameSync(dir, `${dir}__attempt-${earlier.length}`);
    }
  }
  return earlier;
}

export function recordEarlyFinishCause(batchDir: string, runId: string, cause: string): void {
  const record = readRecord(batchDir, runId);
  const finishes = record?.earlyFinishes ?? [];
  if (!record || finishes.length === 0) {
    throw new Error(`${runId} has no early finish to explain.`);
  }
  saveBatchArtifact(batchDir, `main-runs/${runId}.json`, {
    ...record,
    earlyFinishes: finishes.map((finish, index) =>
      index === finishes.length - 1 ? { ...finish, cause } : finish,
    ),
  });
}
