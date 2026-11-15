/**
 * F-017's Playwright add-app flow: in Chromium against the real API Worker
 * and the fake BuildBase (e2e/stack.ts), the instance's first admin finishes
 * setup, opens Settings, Provider apps, adds a Google app in Testing and a
 * Microsoft app, sees the redirect URI, the masked secret, the Testing
 * warning and health, disables one, and the page passes axe at 375 and
 * 1280 px in both themes without scrolling sideways. Fake values only.
 */
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { startStack, type Stack } from "./stack.ts";

const WEBHOOK_SECRET = "whsec-provider-apps-e2e";
const GOOGLE_SECRET = "GOCSPX-fake-e2e-secret-91c0";
const MICROSOFT_SECRET = "fake~e2e-microsoft-secret-4f2a";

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

/**
 * The roles of docs/permissions.md for the settings keys, as a person grants
 * them in the BuildBase console; the demo seed defines none.
 */
const SETTINGS_PERMISSIONS = {
  admin: ["settings.read", "settings.update"],
  editor: ["settings.read"],
  viewer: ["settings.read"],
};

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
  for (const workspace of stack.buildbase.state.workspaces.values())
    workspace.permissions = SETTINGS_PERMISSIONS;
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
  it("AC-F017-1 AC-F017-2 AC-F017-4 an admin adds a Google and a Microsoft app and sees their health", async () => {
    const page = await admin.newPage();
    await page.goto(`${stack.appOrigin}/settings`);
    await page.getByRole("link", { name: "Open provider apps" }).click();
    await page.getByRole("heading", { level: 1, name: "Provider apps" }).waitFor();
    await page.getByRole("heading", { name: "No provider apps yet" }).waitFor();

    await page.getByRole("button", { name: "Add a provider app" }).click();
    const sheet = page.getByRole("dialog", { name: "Add a provider app" });
    expect(await sheet.getByLabel("Redirect URI").inputValue()).toBe(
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
    await choose(sheet, "Microsoft");
    await sheet.getByLabel("Name", { exact: true }).fill("Footnote Microsoft");
    await sheet
      .getByLabel("Client id", { exact: true })
      .fill("0b6c3f5e-8f2a-4c1d-9e7b-2a1f3c4d5e6f");
    await sheet.getByLabel("Client secret", { exact: true }).fill(MICROSOFT_SECRET);
    await sheet.getByRole("button", { name: "Add app" }).click();
    await sheet.waitFor({ state: "detached" });

    const rows = page.getByRole("table").getByRole("row");
    await expect.poll(() => rows.count()).toBe(3);
    const google = rows.filter({ hasText: "Client X Google" });
    expect(await google.textContent()).toContain("secret ending 91c0");
    expect(await google.getByText("Testing", { exact: true }).count()).toBe(1);
    const microsoft = rows.filter({ hasText: "Footnote Microsoft" });
    expect(await microsoft.textContent()).toContain("No refresh failures");
    expect(await microsoft.getByText("Active").count()).toBe(1);
    expect(await page.content()).not.toContain(GOOGLE_SECRET);

    await page.getByRole("button", { name: "Actions for Footnote Microsoft" }).click();
    await page.getByRole("menuitem", { name: "Disable" }).click();
    await microsoft.getByText("Disabled").waitFor();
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
