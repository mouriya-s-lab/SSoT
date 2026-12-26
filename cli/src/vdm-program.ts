import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { placeProgram, programPath } from "./programs";

export const HOST_SOURCES = ["Vdm.java", "Explore.java", "Candidates.java"].map((name) => join(import.meta.dirname, "..", "java", name));
const BUILD = join(import.meta.dirname, "build-vdm.ts");

export function vdmTag(): string {
  const hasher = createHash("sha256");
  for (const file of [...HOST_SOURCES, BUILD]) hasher.update(`${basename(file)}\0`).update(readFileSync(file));
  return `vdm-${hasher.digest("hex").slice(0, 16)}`;
}

export const placeVdm = (program: Uint8Array): string => placeProgram(programPath("vdm", vdmTag()), program);
