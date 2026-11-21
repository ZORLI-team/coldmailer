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
import { startStack, type Stack } from "./stack.ts";

const WEBHOOK_SECRET = "whsec-models-e2e";

let stack: Stack;
let browser: Browser;
let admin: BrowserContext;

/** Setup with the code from the logs, BuildBase's details, sign-in, and the webhook secret. */
async function finishSetup(page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/setup`);
  await page.getByLabel("Setup code", { exact: true }).fill(await stack.setupCode());
  await page.getByRole("button", { name: "Continue" }).click();
  const form = page.getByRole("form", { name: "Connect BuildBase" });
  const { buildbase } = stack;
  await form.getByRole("textbox", { name: "BuildBase API address" }).fill(buildbase.baseUrl);
  await form.getByRole("textbox", { name: "Organisation id" }).fill(buildbase.config.orgId);
  await form.getByRole("textbox", { name: "Auth client id" }).fill(buildbase.config.clientId);
  await form.getByLabel("Auth client secret", { exact: true }).fill(buildbase.config.clientSecret);
  await form.getByLabel("Organisation API token", { exact: true }).fill(buildbase.config.apiToken);
  await form.getByRole("button", { name: "Test and save" }).click();
  await page.getByText("BuildBase is connected.").waitFor();
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Setup is complete.").waitFor();
  const webhook = page.getByRole("form", { name: "Add BuildBase's webhook secret" });
  await webhook.getByLabel("Webhook signing secret", { exact: true }).fill(WEBHOOK_SECRET);
  await webhook.getByRole("button", { name: "Save secret" }).click();
  await page.getByText("Webhook secret saved.").waitFor();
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
    const drafting = page.getByRole("row").filter({ hasText: "Reply drafting" });
    expect(await drafting.getByRole("combobox").textContent()).toContain("Workers AI, large");
    await drafting.getByRole("combobox").click();
    await page.getByRole("option", { name: /instance default/i }).click();
    await page.getByText("Reply drafting model saved.").waitFor();
    await drafting.getByRole("combobox").click();
    await page.getByRole("option", { name: "Workers AI, large" }).click();
    await page.getByText("Reply drafting model saved.").first().waitFor();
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
