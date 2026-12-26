import { join } from "node:path";
import { ARTIDECK_GUIDE, binDir, loadQuintRuntime } from "./install";
import { installNative, readC4 } from "./native";
import { which } from "./proc";
import { installGlobalSkills } from "./skills-install";
import { installVdm, vdmVersion } from "./vdm-installed";

export async function setup(): Promise<number> {
  const skills = await installGlobalSkills();
  const linked = skills.linkedDirs.length > 0 ? ` (linked ${skills.linkedDirs.length} agent dir(s))` : "";
  console.log(`global skills (${skills.count}) -> ${skills.canonical}${linked}`);
  console.log(`native renderer -> ${await installNative()}`);
  await readC4([]);
  const vdm = await installVdm();
  console.log(`VDM checker (VDMJ ${vdmVersion(vdm)}) -> ${vdm}`);
  console.log(`Quint evaluator -> ${await (await loadQuintRuntime()).getRustEvaluatorPath()}`);
  const adeck = which("adeck");
  if (adeck === null) console.error(`adeck (Artideck) not found on PATH. ${ARTIDECK_GUIDE}`);
  else console.log(`adeck (${adeck})`);
  const bin = binDir();
  const installed = join(bin, "ssot");
  const resolved = which("ssot");
  if (resolved !== installed) {
    console.error(`ssot: PATH resolves to ${resolved ?? "(not found)"}, expected ${installed}.`);
    console.error(`Put ${bin} ahead of other ssot binaries on PATH, e.g. add to your shell profile: export PATH="${bin}:$PATH"`);
    return 1;
  }
  console.log(`ssot is on PATH: ${installed}`);
  return 0;
}
