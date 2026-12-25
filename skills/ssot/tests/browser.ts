import { dirname, join } from "node:path";
import type { Browser, BrowserServer, chromium } from "playwright-core";
import { DATA, NotInstalled, SETUP_GUIDE } from "../scripts/src/install";

function playwrightEntry(): string {
  try {
    return Bun.resolveSync("playwright-core", DATA);
  } catch {
    throw new NotInstalled(`测试要用的 playwright-core 尚未安装到 ${DATA}：先运行 ssot setup，见 ${SETUP_GUIDE}`);
  }
}

async function withChromium<T>(open: (tool: typeof chromium) => Promise<T>): Promise<T> {
  const entry = playwrightEntry();
  const { chromium: tool }: { readonly chromium: typeof chromium } = await import(entry);
  try {
    return await open(tool);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("Executable doesn't exist")) throw error;
  }
  const install = Bun.spawnSync([process.execPath, join(dirname(entry), "cli.js"), "install", "chromium-headless-shell"], { stdout: "inherit", stderr: "inherit" });
  if (install.exitCode !== 0) throw new Error(`测试浏览器 chromium-headless-shell 安装失败（${install.exitCode}）`);
  return open(tool);
}

export const launchBrowserServer = (): Promise<BrowserServer> =>
  withChromium((tool) => tool.launchServer({ handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false }));

let opened: Promise<Browser> | null = null;

export function testBrowser(): Promise<Browser> {
  opened ??= withChromium((tool) => {
    const server = process.env.SSOT_BROWSER_WS;
    return server ? tool.connect(server) : tool.launch();
  });
  return opened;
}

export async function closeTestBrowser(): Promise<void> {
  if (opened === null) return;
  const [browser] = await Promise.allSettled([opened]);
  opened = null;
  if (browser.status === "fulfilled") await browser.value.close();
}
