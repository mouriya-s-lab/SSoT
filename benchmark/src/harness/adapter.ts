import type { HarnessKind, HarnessRunRequest, HarnessRunResult } from "../types";
import { agyHarnessAdapter } from "./agy";
import { dimHarnessAdapter } from "./dim";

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
    default:
      return assertNever(kind);
  }
}

export function runWithHarness(req: HarnessRunRequest): Promise<HarnessRunResult> {
  return getHarnessAdapter(req.candidate.harness.kind).run(req);
}
