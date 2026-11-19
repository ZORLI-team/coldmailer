/**
 * The results screens in Chromium (T-054; F-043): against the real API
 * Worker, the App Worker and the fake BuildBase, with the demo seeded (three
 * weeks of the demo campaign counted by results), the signed-in founder
 * opens Results from the navigation, sees the rates measured by replies and
 * never opens (AC-F043-1), narrows them to the campaign and a longer
 * period, opens the threads behind the persona's replies and one of them in
 * the inbox (AC-F043-3). Nothing outside localhost is reached. Both screens
 * pass axe with no sideways scroll at 375 and 1280 px in both themes.
 */
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { openPersonaReplies, openResults } from "./results-shots.ts";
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
  seedDemoDatabase(stack);
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("results", () => {
  it("AC-F043-1 Results in the navigation opens the rates of the demo campaign, measured by replies", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/inbox`);
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Results" })
      .click();
    await page.getByRole("heading", { level: 1, name: "Results" }).waitFor();
    await page.getByText("Measured by replies. Opens are never counted.").waitFor();
    const chart = page.getByRole("list", { name: "Reply rate and positive rate by persona" });
    await chart.getByText("Agency finance lead").waitFor();
    for (const angle of ["Hiring a billing role", "Many monthly retainers"])
      await page
        .getByRole("table", { name: "Sends, replies and positive replies by angle" })
        .getByRole("row", { name: new RegExp(angle) })
        .waitFor();
    await page
      .getByRole("table", { name: "Sends and replies by step" })
      .getByText("1, first email")
      .waitFor();
    expect(await page.getByText(/open rate|opened/i).count()).toBe(0);

    await page.getByRole("combobox", { name: "Period" }).click();
    await page.getByRole("option", { name: "Last 90 days" }).click();
    await page.getByRole("combobox", { name: "Campaign" }).click();
    await page.getByRole("option", { name: "Agency finance leads" }).click();
    await page.waitForURL(/days=90/);
    await page.waitForURL(/campaign=cmp_/);
    await page.getByRole("table", { name: "Sends and replies by step" }).waitFor();
    await page.close();
  });

  it("AC-F043-3 a persona's replies open their threads, and a thread opens in the inbox", async () => {
    const page = await founder.newPage();
    await openPersonaReplies(stack, page);
    const threads = page.getByRole("region", { name: "Threads" });
    const priya = threads.getByRole("link", { name: /Priya/ });
    await priya.waitFor();
    await priya.click();
    await page.waitForURL(/\/inbox\?thread=thr_/);
    await page.getByRole("heading", { name: "Chasing 40+ retainer invoices each month" }).waitFor();
    await page.close();
  });

  for (const width of [375, 1280])
    for (const theme of ["light", "dark"])
      it(`CL-UI-05 CL-UI-06 the results screens pass axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        const page = await founder.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await openResults(stack, page);
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await openPersonaReplies(stack, page);
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await page.close();
      });
});
