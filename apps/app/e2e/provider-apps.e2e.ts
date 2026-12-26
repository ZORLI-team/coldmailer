/**
 * F-017's Playwright add-app flow: in Chromium against the real API Worker
 * and the fake BuildBase (e2e/stack.ts), the instance's first admin finishes
 * setup, opens Settings, Provider apps, adds a Google app in Testing and
 * an Internal one, sees the redirect URI, the masked secret, the Testing
 * warning and health, disables one, and the page passes axe at 375 and
 * 1280 px in both themes without scrolling sideways. Fake values only.
 */
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { finishSetup as walkSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

const WEBHOOK_SECRET = "whsec-provider-apps-e2e";
const GOOGLE_SECRET = "GOCSPX-fake-e2e-secret-91c0";
const SECOND_SECRET = "GOCSPX-e2e-fake-secret-4f2a";

let stack: Stack;
let browser: Browser;
let admin: BrowserContext;

/** Setup with the code from the logs, BuildBase's details, sign-in, and the webhook secret. */
async function finishSetup(page: Page): Promise<void> {
  await walkSetup(stack, page, WEBHOOK_SECRET);
}

/** Matches exactly `text`, so "Google" does not also match "External: any Google account". */
function exactly(text: string): RegExp {
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);
}

/** Picks a radio by its label: the whole label is the target (@ce/ui RadioGroupItem). */
async function choose(scope: Locator, label: string): Promise<void> {
  await scope.locator("label.ce-check", { hasText: exactly(label) }).click();
}

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  admin = await browser.newContext();
  const page = await admin.newPage();
  await finishSetup(page);
  await page.close();
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("provider apps in the browser", () => {
  it("AC-F017-1 AC-F017-2 AC-F017-4 an admin adds two Google apps and sees their health", async () => {
    const page = await admin.newPage();
    await page.goto(`${stack.appOrigin}/settings`);
    await page.getByRole("link", { name: "Open provider apps" }).click();
    await page.getByRole("heading", { level: 1, name: "Provider apps" }).waitFor();
    await page.getByRole("heading", { name: "No provider apps yet" }).waitFor();

    await page.getByRole("button", { name: "Add a provider app" }).click();
    const sheet = page.getByRole("dialog", { name: "Add a provider app" });
    expect(await sheet.getByLabel("Redirect URI", { exact: true }).inputValue()).toBe(
      `${stack.apiOrigin}/v1/mailboxes/oauth/callback`,
    );
    await sheet.getByLabel("Name", { exact: true }).fill("Client X Google");
    await sheet
      .getByLabel("Client id", { exact: true })
      .fill("client-x.apps.googleusercontent.com");
    await sheet.getByLabel("Client secret", { exact: true }).fill(GOOGLE_SECRET);
    await choose(sheet, "External: any Google account");
    await choose(sheet, "Testing: Google ends sign-ins after 7 days");
    await sheet.getByRole("button", { name: "Add app" }).click();
    await page.getByText("Client X Google is in Testing mode.").waitFor();

    await page.getByRole("button", { name: "Add a provider app" }).click();
    await sheet.getByLabel("Name", { exact: true }).fill("Brightside Google");
    await sheet
      .getByLabel("Client id", { exact: true })
      .fill("brightside.apps.googleusercontent.com");
    await sheet.getByLabel("Client secret", { exact: true }).fill(SECOND_SECRET);
    await sheet.getByRole("button", { name: "Add app" }).click();
    await sheet.waitFor({ state: "detached" });

    const rows = page.getByRole("table").getByRole("row");
    await expect.poll(() => rows.count()).toBe(3);
    const google = rows.filter({ hasText: "Client X Google" });
    expect(await google.textContent()).toContain("secret ending 91c0");
    expect(await google.getByText("Testing", { exact: true }).count()).toBe(1);
    const brightside = rows.filter({ hasText: "Brightside Google" });
    expect(await brightside.textContent()).toContain("No refresh failures");
    expect(await brightside.getByText("Active").count()).toBe(1);
    expect(await page.content()).not.toContain(GOOGLE_SECRET);

    await page.getByRole("button", { name: "Actions for Brightside Google" }).click();
    await page.getByRole("menuitem", { name: "Disable" }).click();
    // CR-226: it asks first.
    await page.getByRole("dialog").getByRole("button", { name: "Disable" }).click();
    await brightside.getByText("Disabled").waitFor();
    await page.close();
  });

  it("CL-UI-05 CL-UI-06 the screen passes axe in both themes at 375 and 1280 px, without sideways scroll", async () => {
    for (const theme of ["light", "dark"])
      for (const width of [375, 1280]) {
        const page = await admin.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await page.goto(`${stack.appOrigin}/settings/provider-apps`);
        await page.getByRole("table").waitFor();
        expect(await axeViolations(page), `${theme} ${String(width)}`).toEqual([]);
        expect(await scrollsSideways(page), `${theme} ${String(width)}`).toBe(false);
        await page.close();
      }
  });
});
