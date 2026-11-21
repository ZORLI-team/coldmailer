/**
 * Home's screenshots (T-092, CR-114, D-024), light and dark, to
 * docs/screenshots/home/: a fresh workspace at 375, 834 and 1280 px, with
 * Set up with your agent open, and its Help sheet below 1200 px; then, with
 * the demo seeded, Home part way through. On a phone, also every step
 * unfolded. `pnpm screenshots` saves them with every screen (the fresh ones
 * before the demo is seeded); `node e2e/home-shots.ts` (from apps/app) saves
 * only these, on a stack of its own.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import { HOME_THEMES, HOME_WIDTHS, openHome } from "./home-flow.ts";
import { finishSetup } from "./setup-flow.ts";
import type { ShootAt } from "./shell-shots.ts";
import { startStack, type Stack } from "./stack.ts";

const BELOW_DESKTOP = [375, 834] as const;

async function openHelp(stack: Stack, page: Page): Promise<void> {
  await openHome(stack, page);
  await page.getByRole("button", { name: "Help", exact: true }).click();
  await page
    .getByRole("dialog", { name: "Help" })
    .getByRole("textbox", { name: "MCP address" })
    .waitFor();
}

/** A fresh workspace's Home: nothing set up yet. Run before the demo is seeded. */
export async function shootHomeStart(stack: Stack, shootAt: ShootAt): Promise<void> {
  await shootAt("start", HOME_WIDTHS, (page) => openHome(stack, page));
  await shootAt("with-agent", HOME_WIDTHS, async (page) => {
    await openHome(stack, page);
    await page.getByRole("button", { name: "Set up with your agent" }).click();
    await page
      .getByRole("dialog", { name: "Set up with your agent" })
      .getByRole("button", { name: "Copy prompt" })
      .waitFor();
  });
  await shootAt("help", BELOW_DESKTOP, (page) => openHelp(stack, page));
  await shootAt("start-steps", [375], async (page) => {
    await openHome(stack, page);
    await page.getByRole("button", { name: /more steps$/ }).click();
    await page.getByRole("button", { name: "Show fewer steps" }).waitFor();
  });
}

/** Home with the demo seeded: steps done from the server, and Pause all sending. */
export async function shootHomeDemo(stack: Stack, shootAt: ShootAt): Promise<void> {
  seedDemoDatabase(stack);
  await shootAt("demo", HOME_WIDTHS, (page) => openHome(stack, page));
}

const OUT = fileURLToPath(new URL("../../../docs/screenshots/home", import.meta.url));

/** Run on its own: a fresh stack, setup, then only Home's screenshots. */
async function main(): Promise<void> {
  const stack = await startStack();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const setup = await context.newPage();
    await finishSetup(stack, setup);
    await setup.close();
    mkdirSync(OUT, { recursive: true });
    const saved: string[] = [];
    const shootAt: ShootAt = async (state, widths, open) => {
      for (const theme of HOME_THEMES)
        for (const width of widths) {
          const page = await context.newPage();
          await page.setViewportSize({ width, height: 900 });
          await page.addInitScript((choice) => {
            window.localStorage.setItem("ce-theme", choice);
          }, theme);
          await open(page);
          await page.waitForFunction(() =>
            document.getAnimations().every((animation) => animation.playState !== "running"),
          );
          const name = `${state}-${String(width)}-${theme}.png`;
          await page.screenshot({ path: join(OUT, name), fullPage: true });
          saved.push(`docs/screenshots/home/${name}`);
          await page.close();
        }
    };
    await shootHomeStart(stack, shootAt);
    await shootHomeDemo(stack, shootAt);
    process.stdout.write(`${saved.join("\n")}\nsaved ${String(saved.length)} screenshots\n`);
  } finally {
    await browser.close();
    await stack.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
