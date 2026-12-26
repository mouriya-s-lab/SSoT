import { join } from "node:path";
import { ARTIDECK_GUIDE, binDir, loadQuintRuntime } from "./install";
import { installNative, readC4 } from "./native";
import { which } from "./proc";
import { installGlobalSkills } from "./skills-install";
import { installVdm, vdmVersion } from "./vdm-installed";

export async function setup(): Promise<number> {
  const skills = await installGlobalSkills();
  const linked = skills.linkedDirs.length > 0 ? `（已链接 ${skills.linkedDirs.length} 个 Agent 目录）` : "";
  console.log(`全局 skill（${skills.count} 份）-> ${skills.canonical}${linked}`);
  console.log(`渲染程序 -> ${await installNative()}`);
  await readC4([]);
  const vdm = await installVdm();
  console.log(`VDM 检查程序（VDMJ ${vdmVersion(vdm)}）-> ${vdm}`);
  console.log(`Quint 求值器 -> ${await (await loadQuintRuntime()).getRustEvaluatorPath()}`);
  const adeck = which("adeck");
  if (adeck === null) console.error(`PATH 上没有 adeck（Artideck）。${ARTIDECK_GUIDE}`);
  else console.log(`adeck（${adeck}）`);
  const bin = binDir();
  const installed = join(bin, "ssot");
  const resolved = which("ssot");
  if (resolved !== installed) {
    console.error(`ssot：PATH 上解析到 ${resolved ?? "（找不到）"}，应为 ${installed}。`);
    console.error(`把 ${bin} 放到 PATH 里其他同名命令之前，例如在 shell 启动文件里加入：export PATH="${bin}:$PATH"`);
    return 1;
  }
  console.log(`ssot 已在 PATH 上：${installed}`);
  return 0;
}
