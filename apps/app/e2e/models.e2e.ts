/**
 * F-026's browser checks: in Chromium against the real API Worker and the
 * fake BuildBase, the first admin opens Settings: models with the demo
 * seeded: each task's model and this month's calls and spend against the
 * cap; drafting is moved to another model and back to the instance default;
 * the cap is changed. The page passes axe at 375 and 1280 px in both themes
 * without scrolling sideways. No model is called: the screen only reads and
 * changes settings.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { finishSetup as walkSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

const WEBHOOK_SECRET = "whsec-models-e2e";

let stack: Stack;
let browser: Browser;
let admin: BrowserContext;

/** Setup with the code from the logs, BuildBase's details, sign-in, and the webhook secret. */
async function finishSetup(page: Page): Promise<void> {
  await walkSetup(stack, page, WEBHOOK_SECRET);
}

async function openModels(page?: Page): Promise<Page> {
  const opened = page ?? (await admin.newPage());
  await opened.goto(`${stack.appOrigin}/settings/models`);
  await opened.getByRole("heading", { level: 1, name: "AI models" }).waitFor();
  await opened.getByRole("row").filter({ hasText: "Triage" }).getByText("412 calls").waitFor();
  return opened;
}

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  admin = await browser.newContext();
  const page = await admin.newPage();
  await finishSetup(page);
  await page.close();
  seedDemoDatabase(stack);
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("Settings: models in the browser", () => {
  it("AC-F026-1 AC-F026-3 shows each task's model and spend, and changes drafting's model", async () => {
    const page = await openModels();
    await page.getByText("Spend this month: 61% of the $5.00 workspace cap.").waitFor();
    // The instance's own table (CR-145) lists the same tasks.
    const drafting = page
      .getByRole("table", { name: "The model each task uses in this workspace" })
      .getByRole("row")
      .filter({ hasText: "Reply drafting" });
    expect(await drafting.getByRole("combobox").textContent()).toContain("Workers AI, large");
    // Each choice waits on its own save (not a toast an earlier save left on screen).
    const saved = (method: "PUT" | "DELETE") =>
      page.waitForResponse(
        (response) =>
          response.request().method() === method &&
          new URL(response.url()).pathname === "/v1/models/profiles",
      );
    await drafting.getByRole("combobox").click();
    const removed = saved("DELETE");
    await page.getByRole("option", { name: /instance default/i }).click();
    expect((await removed).status()).toBe(200);
    await page.getByText("Reply drafting model saved.").waitFor();
    await drafting.getByRole("combobox").click();
    const chosen = saved("PUT");
    await page.getByRole("option", { name: "Workers AI, large" }).click();
    expect((await chosen).status()).toBe(200);
    await openModels(page);
    expect(await drafting.getByRole("combobox").textContent()).toContain("Workers AI, large");
    await page.close();
  });

  it("AC-F026-4 limits members to Workers AI and raises the cap", async () => {
    const page = await openModels();
    const form = page.getByRole("form", { name: "Members and spend" });
    await form.locator("label.ce-check", { hasText: "Anthropic" }).click();
    await form.getByLabel("Monthly spend cap in US dollars", { exact: true }).fill("10");
    await form.getByRole("button", { name: "Save rules" }).click();
    await page.getByText("Rules saved.").waitFor();
    await page.getByText("Spend this month: 31% of the $10.00 workspace cap.").waitFor();
    await page.close();
  });

  it("CL-UI-05 CL-UI-06 the screen passes axe in both themes at 375 and 1280 px, without sideways scroll", async () => {
    seedDemoDatabase(stack);
    for (const theme of ["light", "dark"])
      for (const width of [375, 1280]) {
        const page = await admin.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await openModels(page);
        expect(await axeViolations(page), `${theme} ${String(width)}`).toEqual([]);
        expect(await scrollsSideways(page), `${theme} ${String(width)}`).toBe(false);
        await page.close();
      }
  });
});
