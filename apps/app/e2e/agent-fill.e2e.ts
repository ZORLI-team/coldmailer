/**
 * "Fill in with your agent" in Chromium (CR-154): on a new offer, the button
 * opens the steps, which pass axe with no sideways scroll and 44 px targets
 * at 375, 834 and 1280 px in both themes; the keyboard opens and closes them
 * and comes back to the button. Nothing outside localhost is reached.
 */
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { HOME_THEMES, HOME_WIDTHS, smallTargets, themedPage } from "./home-flow.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

let stack: Stack;
let browser: Browser;
let founder: BrowserContext;

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  founder = await browser.newContext();
  const page = await founder.newPage();
  await finishSetup(stack, page);
  await page.close();
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("Fill in with your agent", () => {
  for (const width of HOME_WIDTHS)
    for (const theme of HOME_THEMES)
      it(`CL-UI-05 CL-UI-06 CR-154 the steps pass axe with no sideways scroll and 44 px targets, by keyboard, at ${String(width)}px (${theme})`, async () => {
        const page = await themedPage(founder, width, theme);
        await page.goto(`${stack.appOrigin}/offers/new`);
        const button = page.getByRole("button", { name: "Fill in with your agent" });
        await button.focus();
        await page.keyboard.press("Enter");
        const sheet = page.getByRole("dialog", { name: "Fill in with your agent" });
        await sheet.getByRole("link", { name: "Show me how to connect" }).waitFor();
        await sheet.getByRole("button", { name: "Copy prompt" }).waitFor();
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        expect(await smallTargets(page)).toEqual([]);
        await page.keyboard.press("Escape");
        await sheet.waitFor({ state: "detached" });
        expect(await button.evaluate((element) => element === document.activeElement)).toBe(true);
        await page.close();
      });
});
