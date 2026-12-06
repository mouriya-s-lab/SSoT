import assert from "node:assert/strict";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { canvasPatch } from "../../scripts/src/artboard";

const BASE = join(import.meta.dir, "..", "base");
const SSOT = join(import.meta.dir, "..", "..", "scripts", "ssot.ts");

async function until(ready: () => boolean, ms: number, what: string): Promise<void> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (ready()) return;
    await Bun.sleep(200);
  }
  assert.fail(`${ms} ms 内没有等到：${what}`);
}

async function collect(stream: ReadableStream<Uint8Array>, into: string[]): Promise<void> {
  const decoder = new TextDecoder();
  for await (const chunk of stream) into.push(decoder.decode(chunk, { stream: true }));
}

interface Board { readonly file: string; readonly page: string; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly interactive?: boolean }
interface CanvasFile { readonly pages: readonly { readonly id: string }[]; readonly boards: Readonly<Record<string, Board>>; readonly edges: Readonly<Record<string, { readonly from: string; readonly to: string }>>; readonly notes: Readonly<Record<string, { readonly description: string }>> }

export async function verifyServeArtboard(): Promise<number> {
  const root = mkdtempSync("/tmp/ssot-serve-test-");
  const project = join(root, "project"), design = join(project, "design");
  mkdirSync(project);
  Bun.spawnSync(["git", "init", "-q", project]);
  cpSync(BASE, design, { recursive: true });
  const output: string[] = [];
  const server = Bun.spawn(["bun", SSOT, "serve", design], { stdin: "ignore", stdout: "pipe", stderr: "pipe" });
  void collect(server.stdout, output);
  void collect(server.stderr, output);
  const text = (): string => output.join("");
  const redraws = (): number => {
    if (server.exitCode !== null) assert.fail(`ssot serve 以 ${server.exitCode} 退出：\n${text()}`);
    return text().split("已重画：").length - 1;
  };
  const artboard = join(project, ".artideck", "artifacts", "artboard", "ssot-design");
  const canvas = (): CanvasFile => JSON.parse(readFileSync(join(artboard, "canvas.json"), "utf8")) as CanvasFile;
  try {
    await until(() => redraws() >= 1, 180_000, `ssot serve 第一次重画：\n${text()}`);
    assert.match(text(), /ssot serve：https?:\/\/\S+/, text());

    const first = canvas();
    assert.deepEqual(first.pages.map((p) => p.id), ["c4", "deployment", "contract", "wiring"], JSON.stringify(first.pages));
    const index = first.boards.index, layer = first.boards["shop-layer"];
    assert.ok(index && layer, `应当有 index 与 shopLayer 两块 board：${Object.keys(first.boards).join(", ")}`);
    assert.equal(index.page, "c4");
    assert.deepEqual(first.edges["drill-shop-layer"], { from: "index", to: "shop-layer" }, "下钻视图连在上一级视图之后");
    assert.ok(layer.x >= index.x + index.w, "下一级视图排在上一级的右边一列");
    const indexHtml = readFileSync(join(artboard, index.file), "utf8");
    assert.ok(indexHtml.includes('data-node="shop"') && indexHtml.includes('"shop":"node-shop"'), "board 里有原图与按节点 id 命名的命中层");
    assert.ok(indexHtml.trimEnd().endsWith("</html>"));

    const contractBoards = Object.entries(first.boards).filter(([, b]) => b.page === "contract");
    const contractIds = contractBoards.map(([id]) => id);
    assert.ok(contractIds.some((id) => id.startsWith("contract-")), `契约页应包含中文规则总览板：${contractIds.join(", ")}`);
    assert.ok(!contractIds.some((id) => /^(box|promises|types|access)-/.test(id)), `契约页不应再塞入底层技术板：${contractIds.join(", ")}`);
    const firstContract = contractBoards.find(([id]) => id.startsWith("contract-"))![1];
    assert.equal(firstContract.interactive, true, "HTML 契约规则板应开启 interactive 以支持展开原公式");
    const contractHtml = readFileSync(join(artboard, firstContract.file), "utf8");
    assert.ok(contractHtml.includes('<details class="formula">') && contractHtml.includes('data-node='), "HTML 契约板应包含可展开原公式与节点锚点");

    const wiringIds = Object.entries(first.boards).filter(([, b]) => b.page === "wiring").map(([id]) => id);
    assert.ok(wiringIds.some((id) => id.startsWith("wiring-")), `接线页应包含中文流程与底线板：${wiringIds.join(", ")}`);
    assert.ok(!wiringIds.some((id) => /^(composition|properties)-/.test(id)), `接线页不应再塞入电路图与原码卡：${wiringIds.join(", ")}`);

    const untouched = contractBoards.map(([, b]) => join(artboard, b.file));
    assert.ok(untouched.length > 0, "有契约页的 board 可以用来确认没改的图不被重写");
    const before = untouched.map((file) => statSync(file).mtimeMs);
    const model = join(design, "structure", "model.c4");
    writeFileSync(model, readFileSync(model, "utf8").replace("description '下单与记账'", "description '下单、退款与记账'"));
    await until(() => redraws() >= 2, 180_000, `改动之后的重画：\n${text()}`);
    assert.ok(readFileSync(join(artboard, index.file), "utf8").includes("下单、退款与记账"), "改过的描述进了 index 的 board");
    assert.deepEqual(untouched.map((file) => statSync(file).mtimeMs), before, "内容没变的 board 不重写，上面的评论不会被标成失效");

    writeFileSync(model, `${readFileSync(model, "utf8")}\nthis is not likec4\n`);
    await until(() => text().includes("构建失败"), 180_000, `坏掉的设计文件：\n${text()}`);
    await until(() => canvas().notes["ssot-title-c4"]?.description.startsWith("最近一次构建失败") === true, 30_000, "画板标题写明构建失败");
    assert.ok(existsSync(join(artboard, index.file)), "构建失败时保留上一版的 board");

    const moved: CanvasFile = { ...first, boards: { ...first.boards, index: { ...index, x: index.x + 999 } } };
    const desired = { ...first, version: 1, title: "t", activePage: "c4" } as unknown as Parameters<typeof canvasPatch>[1];
    const kept = canvasPatch({ ...moved, title: "t" }, desired);
    assert.equal(kept, null, `只有位置不同时不改画板，保留使用者拖过的位置：${JSON.stringify(kept)}`);
    const { "shop-layer": _removed, ...fewer } = moved.boards;
    const shrunk = canvasPatch({ ...moved, title: "t", boards: fewer }, desired) as { readonly boards?: Readonly<Record<string, { readonly x?: number }>> } | null;
    assert.equal(shrunk?.boards?.index?.x, index.x, "某页增减 board 时整页按树重排");
    return 14;
  } finally {
    server.kill();
    await server.exited;
    rmSync(root, { recursive: true, force: true });
  }
}
