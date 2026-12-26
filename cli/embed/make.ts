import { readdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { type ComponentType, createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ICON_SETS, ICON_SIZE } from "../src/render/icon-sets";
import { GENERATED, writeAssets } from "./assets";

const TYPES = {
  quint: 'import type { QuintRuntime } from "../src/install";\nexport declare const quintRuntime: QuintRuntime;\n',
  likec4: 'export { LikeC4 } from "likec4";\n',
} as const;

async function bundle(name: keyof typeof TYPES): Promise<void> {
  const built = await Bun.build({
    entrypoints: [join(import.meta.dirname, `${name}.ts`)],
    target: "node",
    format: "esm",
    plugins: [{
      name: "without-apalache",
      setup(build) {
        build.onResolve({ filter: /^(@grpc\/|protobufjs)/ }, ({ path }) => ({ path, namespace: "absent" }));
        build.onLoad({ filter: /.*/, namespace: "absent" }, () => ({ contents: "module.exports = {};", loader: "js" }));
      },
    }],
  });
  if (!built.success) throw new AggregateError(built.logs, `failed to bundle ${name}`);
  writeFileSync(join(GENERATED, `${name}.mjs`), await built.outputs[0]!.text());
  writeFileSync(join(GENERATED, `${name}.d.mts`), TYPES[name]);
}

async function icons(): Promise<number> {
  const root = dirname(createRequire(import.meta.url).resolve("@likec4/icons/package.json"));
  const table: Record<string, string> = {};
  for (const set of ICON_SETS) {
    for (const file of readdirSync(join(root, set)).sort()) {
      if (!file.endsWith(".js") || file === "index.js") continue;
      const module: { readonly default: ComponentType<{ width: number; height: number }> } = await import(join(root, set, file));
      table[`${set}:${file.slice(0, -".js".length)}`] = renderToStaticMarkup(createElement(module.default, { width: ICON_SIZE, height: ICON_SIZE }));
    }
  }
  writeFileSync(join(GENERATED, "icons.json"), JSON.stringify(table));
  return Object.keys(table).length;
}

writeAssets();
await bundle("quint");
await bundle("likec4");
console.log(`generated ${GENERATED}: Quint, LikeC4, ${await icons()} icons, native and VDM program tags`);
