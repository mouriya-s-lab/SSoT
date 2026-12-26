import { join } from "node:path";
import type { Browser, BrowserServer, chromium } from "playwright-core";
import { runShown } from "../cli/src/proc";
import { PACKAGES } from "./packages";

async function withChromium<T>(open: (tool: typeof chromium) => Promise<T>): Promise<T> {
  const { chromium: tool }: { readonly chromium: typeof chromium } = await import(join(PACKAGES, "playwright-core", "index.mjs"));
  try {
    return await open(tool);
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("Executable doesn't exist")) throw error;
  }
  const code = runShown([process.execPath, join(PACKAGES, "playwright-core", "cli.js"), "install", "chromium-headless-shell"]);
  if (code !== 0) throw new Error(`failed to install test browser chromium-headless-shell (exit ${code})`);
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
