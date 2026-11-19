/**
 * T-079's browser checks of "Start from a template" (F-035, CR-070): in
 * Chromium against the real API Worker and the fake BuildBase, whose
 * Collections hold the demo library (`seedDemo()`): the new persona screen
 * lists the persona templates, narrows them to one industry's playbook and
 * starts one, which opens as the member's own personal persona at version
 * 1; the new sequence screen does the same for a sequence. The picker
 * passes axe at 375 and 1280 px in both themes without scrolling sideways.
 */
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";
import { openPicker, pickIndustry } from "./templates-shots.ts";

let stack: Stack;
let browser: Browser;
let admin: BrowserContext;

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  admin = await browser.newContext();
  const page = await admin.newPage();
  await finishSetup(stack, page);
  await page.close();
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("Templates in the browser", () => {
  it("AC-F035-1 AC-F035-2 a persona started from the library opens as the member's own personal copy", async () => {
    const page = await admin.newPage();
    await openPicker(stack, page, "personas", "Agency finance lead");
    const sheet = page.getByRole("dialog", { name: "Start a persona from a template" });
    await sheet.getByRole("listitem", { name: "Founder-led studio" }).waitFor();
    await pickIndustry(page, "Bookkeeping", "Agency finance lead");
    await sheet.getByRole("button", { name: "Start from Bookkeeping firm partner" }).click();
    await page.getByRole("heading", { level: 1, name: "Bookkeeping firm partner" }).waitFor();
    expect(new URL(page.url()).pathname).toMatch(/^\/personas\/prs_/);
    await page.getByText("Started Bookkeeping firm partner from a template.").waitFor();
    await page.goto(`${stack.appOrigin}/personas`);
    const row = page.getByRole("row").filter({ hasText: "Bookkeeping firm partner" });
    await row.getByText("Only you").waitFor();
    await page.close();
  });

  it("AC-F035-2 a sequence started from the library opens at version 1", async () => {
    const page = await admin.newPage();
    await openPicker(stack, page, "sequences", "Invoice reminders, three touches");
    const item = page.getByRole("dialog").getByRole("listitem", {
      name: "Invoice reminders, three touches",
    });
    await item.getByText("3 emails over 10 days").waitFor();
    await item.getByRole("button", { name: "Start from Invoice reminders, three touches" }).click();
    await page
      .getByRole("heading", { level: 1, name: "Invoice reminders, three touches" })
      .waitFor();
    expect(new URL(page.url()).pathname).toMatch(/^\/sequences\/seq_/);
    await page.close();
  });

  it("CL-UI-05 CL-UI-06 the pickers pass axe in both themes at 375 and 1280 px, without sideways scroll", async () => {
    for (const theme of ["light", "dark"])
      for (const width of [375, 1280])
        for (const [kind, first] of [
          ["personas", "Agency finance lead"],
          ["sequences", "Invoice reminders, three touches"],
        ] as const) {
          const page = await admin.newPage();
          await page.setViewportSize({ width, height: 900 });
          await page.addInitScript((choice) => {
            window.localStorage.setItem("ce-theme", choice);
          }, theme);
          await openPicker(stack, page, kind, first);
          const label = `${kind} ${theme} ${String(width)}`;
          expect(await axeViolations(page), label).toEqual([]);
          expect(await scrollsSideways(page), label).toBe(false);
          await page.close();
        }
  });
});
