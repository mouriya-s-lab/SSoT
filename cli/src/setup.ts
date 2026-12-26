import { join } from "node:path";
import { ARTIDECK_GUIDE, BIN, loadQuintRuntime } from "./install";
import { installNative, readC4 } from "./native";
import { which } from "./proc";
import { installVdm, vdmVersion } from "./vdm-installed";

export async function setup(): Promise<number> {
  console.log(`渲染程序 -> ${await installNative()}`);
  await readC4([]);
  const vdm = await installVdm();
  console.log(`VDM 检查程序（VDMJ ${vdmVersion(vdm)}）-> ${vdm}`);
  console.log(`Quint 求值器 -> ${await (await loadQuintRuntime()).getRustEvaluatorPath()}`);
  const adeck = which("adeck");
  if (adeck === null) console.error(`PATH 上没有 adeck（Artideck）。${ARTIDECK_GUIDE}`);
  else console.log(`adeck（${adeck}）`);
  const installed = join(BIN, "ssot");
  const resolved = which("ssot");
  if (resolved !== installed) {
    console.error(`ssot：PATH 上解析到 ${resolved ?? "（找不到）"}，应为 ${installed}。`);
    console.error(`把 ${BIN} 放到 PATH 里其他同名命令之前，例如在 shell 启动文件里加入：export PATH="${BIN}:$PATH"`);
    return 1;
  }
  console.log(`ssot 已在 PATH 上：${installed}`);
  return 0;
}
