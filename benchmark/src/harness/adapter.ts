import type { HarnessKind, HarnessRunRequest, HarnessRunResult } from "../types";
import { agyHarnessAdapter } from "./agy";
import { autolithHarnessAdapter } from "./autolith";
import { claudeCodeHarnessAdapter } from "./claude-code";
import { dimHarnessAdapter } from "./dim";
import { trackRun } from "./lifecycle";
import { ompHarnessAdapter } from "./omp";

export interface HarnessAdapter {
  readonly kind: HarnessKind;
  run(req: HarnessRunRequest): Promise<HarnessRunResult>;
}

function assertNever(value: never): never {
  throw new Error(`Unsupported harness kind: ${String(value)}`);
}

export function getHarnessAdapter(kind: HarnessKind): HarnessAdapter {
  switch (kind) {
    case "dim":
      return dimHarnessAdapter;
    case "agy":
      return agyHarnessAdapter;
    case "claude-code":
      return claudeCodeHarnessAdapter;
    case "omp":
      return ompHarnessAdapter;
    case "autolith":
      return autolithHarnessAdapter;
    default:
      return assertNever(kind);
  }
}

export function runWithHarness(req: HarnessRunRequest): Promise<HarnessRunResult> {
  return trackRun(getHarnessAdapter(req.candidate.harness.kind).run(req));
}
