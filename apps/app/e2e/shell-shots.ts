/**
 * The shell's screenshots (T-090, CR-114, D-024), with the demo seeded: the
 * inbox, campaigns and settings in the shell at 375, 834 and 1280 px (phone,
 * tablet rail, desktop navigation), the phone's menu sheet and the tablet
 * rail's label on hover, light and dark, to docs/screenshots/shell/.
 * `pnpm screenshots` saves them with every screen; `node e2e/shell-shots.ts`
 * (from apps/app) saves only these, on a stack of its own.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

export const SHELL_WIDTHS = [375, 834, 1280] as const;
export type ShootAt = (
  state: string,
  widths: readonly number[],
  open: (page: Page) => Promise<void>,
) => Promise<void>;

async function openAt(stack: Stack, page: Page, path: string, heading: string): Promise<void> {
  await page.goto(`${stack.appOrigin}${path}`);
  await page.getByRole("heading", { level: 1, name: heading }).waitFor();
  await page.getByRole("button", { name: /Switch workspace/ }).waitFor();
}

/** docs/screenshots/navigation/: the phone's menu sheet, or the workspace switcher on wider screens. */
export async function openNavigationMenu(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/inbox`);
  await page.getByRole("heading", { level: 1, name: "Inbox" }).waitFor();
  const menu = page.getByRole("button", { name: "Menu" });
  if (await menu.isVisible()) {
    await menu.click();
    await page.getByRole("dialog", { name: "Menu" }).waitFor();
  } else {
    await page.getByRole("button", { name: /Switch workspace/ }).click();
    await page.getByRole("dialog", { name: "Switch Workspace" }).waitFor();
  }
}

/** Saves docs/screenshots/shell/. */
export async function shootShell(stack: Stack, shootAt: ShootAt): Promise<void> {
  seedDemoDatabase(stack);
  for (const [state, path, heading] of [
    ["inbox", "/inbox", "Inbox"],
    ["campaigns", "/campaigns", "Campaigns"],
    ["settings", "/settings", "Settings"],
  ] as const)
    await shootAt(state, SHELL_WIDTHS, (page) => openAt(stack, page, path, heading));
  await shootAt("menu", [375], async (page) => {
    await openAt(stack, page, "/inbox", "Inbox");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("dialog", { name: "Menu" }).waitFor();
  });
  await shootAt("rail-label", [834], async (page) => {
    await openAt(stack, page, "/campaigns", "Campaigns");
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Review" })
      .hover();
  });
}

const OUT = fileURLToPath(new URL("../../../docs/screenshots/shell", import.meta.url));
const THEMES = ["light", "dark"] as const;
const HEIGHT = 900;

/** Run on its own: a fresh stack, setup, the demo, then only the shell's screenshots. */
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
    await shootShell(stack, async (state, widths, open) => {
      for (const theme of THEMES)
        for (const width of widths) {
          const page = await context.newPage();
          await page.setViewportSize({ width, height: HEIGHT });
          await page.addInitScript((choice) => {
            window.localStorage.setItem("ce-theme", choice);
          }, theme);
          await open(page);
          await page.waitForFunction(() =>
            document.getAnimations().every((animation) => animation.playState !== "running"),
          );
          const name = `${state}-${String(width)}-${theme}.png`;
          await page.screenshot({ path: join(OUT, name), fullPage: true });
          saved.push(`docs/screenshots/shell/${name}`);
          await page.close();
        }
    });
    process.stdout.write(`${saved.join("\n")}\nsaved ${String(saved.length)} screenshots\n`);
  } finally {
    await browser.close();
    await stack.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
