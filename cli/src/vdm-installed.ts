import assets from "../generated/assets.json" with { type: "json" };
import { existsSync } from "node:fs";
import { NotInstalled, SETUP_GUIDE } from "./install";
import { runSync } from "./proc";
import { downloadProgram, programPath } from "./programs";

export const installVdm = (): Promise<string> => downloadProgram("vdm", assets.vdmTag);

let located: string | null = null;

export function vdmProgram(): string {
  if (located !== null) return located;
  const program = programPath("vdm", assets.vdmTag);
  if (!existsSync(program)) throw new NotInstalled(`VDM checker ${program} is not installed: run 'ssot setup' first; see ${SETUP_GUIDE}`);
  located = program;
  return program;
}

export function vdmVersion(program: string): string {
  const run = runSync([program, "version"]);
  if (run.code !== 0) throw new NotInstalled(`VDM checker ${program} cannot be opened: ${run.stderr.toString().trim()}. See ${SETUP_GUIDE}`);
  return run.stdout.toString().trim();
}

let identity: string | null = null;

export function vdmIdentity(): string {
  return (identity ??= `${assets.vdmTag}-${vdmVersion(vdmProgram())}`);
}
