/**
 * Opening Home in Chromium (T-092), shared by e2e/home.e2e.ts and
 * e2e/home-shots.ts: a page at a width and theme, Home once its steps have
 * answered, and the controls a person taps that are under 44 px tall.
 */
import type { BrowserContext, Page } from "playwright";
import type { Stack } from "./stack.ts";

export const HOME_WIDTHS = [375, 834, 1280] as const;
export const HOME_THEMES = ["light", "dark"] as const;
export const MIN_TARGET_PX = 44;
export const HOME_TITLE =
  /Get ready to send your first campaign|Finish setting up your workspace|Your workspace is ready to send|Sending is held/;

export async function themedPage(
  context: BrowserContext,
  width: number,
  theme: string,
): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript((choice) => {
    window.localStorage.setItem("ce-theme", choice);
  }, theme);
  return page;
}

/** Home, once its steps and the agent card have answered. */
export async function openHome(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/`);
  await page.getByRole("heading", { level: 1, name: HOME_TITLE }).waitFor();
  await page.getByRole("region", { name: "Setup" }).waitFor();
  await page
    .getByRole("button", { name: /^(More|Menu)$|Switch workspace/ })
    .first()
    .waitFor();
  if ((page.viewportSize()?.width ?? 0) >= 1200)
    await page.getByRole("textbox", { name: "MCP address" }).waitFor();
}

/** Visible controls on Home under 44 px tall. */
export function smallTargets(page: Page): Promise<string[]> {
  return page.evaluate((min) => {
    const controls = document.querySelectorAll<HTMLElement>(
      ".ce-home button, .ce-home a, .ce-home input, .ce-drawer__body button, .ce-drawer__body a",
    );
    return [...controls]
      .filter((control) => control.offsetParent !== null)
      .filter((control) => control.getBoundingClientRect().height < min)
      .map((control) => `${control.tagName} ${control.textContent}`.trim());
  }, MIN_TARGET_PX);
}
