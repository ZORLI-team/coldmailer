/**
 * Home in Chromium (T-092, CR-114): against the real API Worker, the App
 * Worker and the fake BuildBase. A fresh workspace has nothing done, and the
 * setup bar leads from connecting an agent to the mailbox screen; with the demo seeded, every step comes
 * from the server and Pause all sending stays in the navigation (CR-123,
 * UI-18). Home and its Help sheet pass axe with no sideways scroll
 * and 44 px targets at 375, 834 and 1280 px in both themes. Nothing outside
 * localhost is reached and nothing is sent.
 */
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { HOME_THEMES, HOME_WIDTHS, openHome, smallTargets, themedPage } from "./home-flow.ts";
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

describe("Home", () => {
  it("T-092 a fresh workspace has 0 of 10 done, and the steps lead on from connecting an agent to the mailbox screen", async () => {
    const page = await themedPage(founder, 1280, "light");
    await openHome(stack, page);
    const setup = page.getByRole("region", { name: "Setup" });
    await setup.getByText("0 of 10 done").waitFor();
    expect(await setup.getByRole("listitem").count()).toBe(10);
    expect(await page.getByRole("button", { name: "Pause all sending" }).count()).toBe(1);
    const next = page.getByRole("region", { name: "Next step · 1 of 10" });
    await next.getByRole("link", { name: "Connect your agent" }).click();
    await page.waitForURL(/\/settings\/connect-agent$/);
    const bar = page.getByRole("region", { name: "Setup steps" });
    await bar.getByText(/^Step 1 of 10/).waitFor();
    await bar.getByRole("link", { name: "Skip for now: Connect a mailbox" }).click();
    await page.waitForURL(/\/mailboxes\/connect$/);
    await bar.getByText("Step 2 of 10: Connect a mailbox. Do it here.").waitFor();
    await page.close();
  });

  for (const width of HOME_WIDTHS)
    for (const theme of HOME_THEMES)
      it(`CL-UI-05 CL-UI-06 CR-151 the setup bar passes axe with no sideways scroll and 44 px targets at ${String(width)}px (${theme})`, async () => {
        const page = await themedPage(founder, width, theme);
        await openHome(stack, page);
        await page.getByRole("link", { name: "Connect your agent" }).first().click();
        await page.getByRole("region", { name: "Setup steps" }).waitFor();
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        expect(await smallTargets(page)).toEqual([]);
        await page.close();
      });

  it("T-092 the navigation's Home and /home both open Home at /", async () => {
    const page = await themedPage(founder, 1280, "light");
    await page.goto(`${stack.appOrigin}/home`);
    await page.getByRole("heading", { level: 1, name: /Get ready to send/ }).waitFor();
    expect(new URL(page.url()).pathname).toBe("/");
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Inbox" })
      .click();
    await page.getByRole("heading", { level: 1, name: "Inbox" }).waitFor();
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Home" })
      .click();
    await page.getByRole("heading", { level: 1, name: /Get ready to send/ }).waitFor();
    await page.close();
  });

  it("T-092 CR-123 UI-18 with the demo seeded, each step is worked out from the server, and Pause all sending is only in the navigation", async () => {
    seedDemoDatabase(stack);
    const page = await themedPage(founder, 1280, "light");
    await openHome(stack, page);
    const setup = page.getByRole("region", { name: "Setup" });
    const progress = (await setup.getByText(/^\d+ of 10 done$/).textContent()) ?? "";
    const done = Number(progress.split(" ")[0]);
    expect(done).toBeGreaterThan(0);
    expect(await setup.locator('li[data-status="done"]').count()).toBe(done);
    expect(await setup.getByText("Done", { exact: true }).count()).toBe(done);
    expect(
      await page.locator(".ce-home").getByRole("button", { name: "Pause all sending" }).count(),
    ).toBe(0);
    await page.getByRole("navigation", { name: "Main" }).waitFor();
    expect(await page.getByRole("button", { name: "Pause all sending" }).count()).toBe(1);
    await page.close();
  });

  for (const width of HOME_WIDTHS)
    for (const theme of HOME_THEMES)
      it(`CL-UI-05 CL-UI-06 T-092 Home and its help pass axe with no sideways scroll and 44 px targets at ${String(width)}px (${theme})`, async () => {
        const page = await themedPage(founder, width, theme);
        await openHome(stack, page);
        expect(await axeViolations(page), "home").toEqual([]);
        expect(await scrollsSideways(page), "home").toBe(false);
        expect(await smallTargets(page), "home").toEqual([]);
        if (width < 1200) {
          await page.getByRole("button", { name: "Help", exact: true }).click();
          const help = page.getByRole("dialog", { name: "Help" });
          await help.getByRole("textbox", { name: "MCP address" }).waitFor();
          expect(await axeViolations(page), "help").toEqual([]);
          expect(await smallTargets(page), "help").toEqual([]);
          await page.keyboard.press("Escape");
          await help.waitFor({ state: "detached" });
        }
        await page.close();
      });
});
