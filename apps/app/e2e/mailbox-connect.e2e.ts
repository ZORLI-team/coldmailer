/**
 * F-018's browser checks: in Chromium against the real API Worker and the
 * fake BuildBase (e2e/stack.ts), the instance's first admin opens Connect a
 * mailbox. The Gmail adapter is installed (T-025), so Google asks only for
 * a provider app; the SMTP and IMAP adapter is installed (T-026), so its
 * form opens (nothing is submitted: no real mail server is ever asked);
 * the Microsoft 365 adapter is installed (T-056), so Microsoft also asks
 * only for a provider app. With the demo's mailbox seeded as
 * `pnpm seed:demo` does, the owner removes it. The page passes axe at 375
 * and 1280 px in both themes without scrolling sideways. Fake values only.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { startStack, type Stack } from "./stack.ts";

const WEBHOOK_SECRET = "whsec-mailbox-connect-e2e";
const DEMO_ADDRESS = "founder@example.com";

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

async function openConnect(): Promise<Page> {
  const page = await admin.newPage();
  await page.goto(`${stack.appOrigin}/mailboxes/connect`);
  await page.getByRole("heading", { level: 1, name: "Connect a mailbox to send from" }).waitFor();
  return page;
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

describe("connecting a mailbox in the browser", () => {
  it("AC-F018-1 AC-F018-3 Google and Microsoft wait for a provider app, SMTP and IMAP opens its form", async () => {
    const page = await openConnect();
    // The Gmail adapter (T-025) is installed: Google needs only a provider app.
    await page.getByText("No Google app is set up yet", { exact: false }).waitFor();
    expect(
      await page
        .getByText("This server cannot connect Google mailboxes yet", { exact: false })
        .count(),
    ).toBe(0);
    // The Microsoft 365 adapter (T-056) is installed: Microsoft needs only a provider app too.
    await page.getByText("No Microsoft app is set up yet", { exact: false }).waitFor();
    expect(
      await page
        .getByText("This server cannot connect Microsoft mailboxes yet", { exact: false })
        .count(),
    ).toBe(0);
    expect(await page.getByRole("button", { name: "Connect with Google" }).isDisabled()).toBe(true);
    expect(await page.getByRole("button", { name: "Connect with Microsoft" }).isDisabled()).toBe(
      true,
    );
    // The SMTP and IMAP adapter (T-026) is installed: its form opens; nothing is submitted.
    expect(
      await page
        .getByText("This server cannot connect SMTP and IMAP mailboxes yet", { exact: false })
        .count(),
    ).toBe(0);
    const smtp = page.getByRole("button", { name: "Connect with SMTP and IMAP" });
    expect(await smtp.isDisabled()).toBe(false);
    await smtp.click();
    const form = page.getByRole("form", { name: "Connect with SMTP and IMAP" });
    await form.waitFor();
    expect(await form.getByRole("button", { name: "Cancel" }).isEnabled()).toBe(true);
    await page.getByText("No mailbox is connected yet.", { exact: false }).waitFor();
    await page.close();
  });

  it("AC-F018-4 the owner removes the demo's mailbox after confirming", async () => {
    seedDemoDatabase(stack);
    const page = await openConnect();
    const list = page.getByRole("region", { name: "Connected mailboxes" });
    await list.getByText(DEMO_ADDRESS).waitFor();
    expect(await list.textContent()).toContain("SMTP and IMAP, shared");
    await page.getByRole("button", { name: `Remove ${DEMO_ADDRESS}` }).click();
    const dialog = page.getByRole("dialog", { name: `Remove ${DEMO_ADDRESS}?` });
    await dialog.getByRole("button", { name: "Remove" }).click();
    await page.getByText(`${DEMO_ADDRESS} is removed.`).waitFor();
    // The demo's other mailboxes (T-040) stay; the removed one is gone.
    await list.getByText(DEMO_ADDRESS, { exact: true }).waitFor({ state: "detached" });
    await list.getByText("hello@example.com", { exact: false }).waitFor();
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
        await page.goto(`${stack.appOrigin}/mailboxes/connect`);
        await page
          .getByRole("region", { name: "Connected mailboxes" })
          .getByText(DEMO_ADDRESS)
          .waitFor();
        expect(await axeViolations(page), `${theme} ${String(width)}`).toEqual([]);
        expect(await scrollsSideways(page), `${theme} ${String(width)}`).toBe(false);
        await page.close();
      }
  });
});
