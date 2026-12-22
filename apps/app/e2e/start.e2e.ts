/**
 * The guided setup in Chromium (CR-151): a new workspace starts from its
 * website, checks the drafts, saves them to the real API Worker, and is led
 * from step to step. The address form, the drafts and the setup bar pass axe
 * with no sideways scroll and 44 px targets at 375, 834 and 1280 px in both
 * themes. The drafts are answered in the browser; nothing is sent.
 */
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { HOME_THEMES, HOME_WIDTHS, openHome, smallTargets, themedPage } from "./home-flow.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";
import { answerDrafts, draftFromWebsite, openStart } from "./start-flow.ts";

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

describe("the guided setup", () => {
  for (const width of HOME_WIDTHS)
    for (const theme of HOME_THEMES)
      it(`CL-UI-05 CL-UI-06 CR-151 the address, the drafts and the setup bar pass axe with no sideways scroll and 44 px targets at ${String(width)}px (${theme})`, async () => {
        const page = await themedPage(founder, width, theme);
        const check = async () => {
          expect(await axeViolations(page)).toEqual([]);
          expect(await scrollsSideways(page)).toBe(false);
          expect(await smallTargets(page)).toEqual([]);
        };
        await answerDrafts(stack, page);
        await openStart(stack, page);
        await check();
        await draftFromWebsite(page);
        await check();
        await openHome(stack, page);
        await page
          .getByRole("region", { name: "Next step · 1 of 8" })
          .getByRole("link", { name: "Connect a mailbox" })
          .click();
        await page.getByRole("region", { name: "Setup steps" }).waitFor();
        await check();
        await page.close();
      });

  it("CR-151 a new workspace goes from its website to the mailbox step, with three steps done", async () => {
    const page = await themedPage(founder, 1280, "light");
    await answerDrafts(stack, page);
    await openHome(stack, page);
    await page.getByRole("link", { name: "Start with my website" }).click();
    await draftFromWebsite(page);
    await page.getByRole("button", { name: "Save and go on to: Connect a mailbox" }).click();
    await page.waitForURL(/\/mailboxes\/connect$/);
    const bar = page.getByRole("region", { name: "Setup steps" });
    await bar.getByText("Step 1 of 8: Connect a mailbox. Do it here.").waitFor();
    await bar.getByRole("link", { name: "Skip for now: Add a sending domain" }).click();
    await bar.getByText(/^Step 2 of 8/).waitFor();
    await bar.getByRole("link", { name: "Finish later" }).click();
    await page.getByRole("region", { name: "Setup" }).getByText("3 of 8 done").waitFor();
    expect(await page.getByRole("region", { name: "Start with your website" }).count()).toBe(0);
    await page.goto(`${stack.appOrigin}/personas`);
    await page.getByRole("link", { name: "Studio owner" }).first().waitFor();
    await page.close();
  });
});
