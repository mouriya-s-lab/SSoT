import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { assertNever } from "./diag";

type TempDirOutcome<T> = { readonly kind: "discard"; readonly value: T } | { readonly kind: "retain"; readonly value: T };

export interface LazyStage {
  readonly path: string;
  readonly ensure: () => void;
}

export async function withTempDir<T>(prefix: string, body: (dir: string) => Promise<TempDirOutcome<T>>): Promise<T> {
  const dir = mkdtempSync(prefix);
  const remove = () => rmSync(dir, { recursive: true, force: true });
  process.once("exit", remove);
  try {
    const outcome = await body(dir);
    switch (outcome.kind) {
      case "discard":
        remove();
        return outcome.value;
      case "retain":
        return outcome.value;
      default:
        return assertNever(outcome);
    }
  } catch (error) {
    remove();
    throw error;
  } finally {
    process.off("exit", remove);
  }
}

export async function withLazyTempDir<T>(prefix: string, body: (stage: LazyStage) => Promise<TempDirOutcome<T>>): Promise<T> {
  const dir = `${prefix}${randomBytes(5).toString("hex")}`;
  let created = false;
  const ensure = (): void => {
    if (created) return;
    created = true;
    mkdirSync(dir, { recursive: true });
  };
  const remove = (): void => {
    if (created || existsSync(dir)) rmSync(dir, { recursive: true, force: true });
  };
  process.once("exit", remove);
  try {
    const outcome = await body({ path: dir, ensure });
    switch (outcome.kind) {
      case "discard":
        remove();
        return outcome.value;
      case "retain":
        return outcome.value;
      default:
        return assertNever(outcome);
    }
  } catch (error) {
    remove();
    throw error;
  } finally {
    process.off("exit", remove);
  }
}
