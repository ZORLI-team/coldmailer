/**
 * F-023's browser checks: in Chromium against the real API Worker after
 * first-run setup, a cold email's unsubscribe link opens a confirm page
 * that changes nothing until its button is pressed (a link scanner's
 * opening changes nothing either), the button unsubscribes, and a link that
 * is not ours says it does not work. The pages pass axe at 375 and 1280 px
 * in both themes without scrolling sideways. Links are signed with the
 * stack's fake MASTER_KEY; no mail is sent.
 */
import { chromium, type Browser, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { startStack, type Stack } from "./stack.ts";
import { suppressionReasons, unsubscribeLink } from "./unsubscribe-link.ts";

const WEBHOOK_SECRET = "whsec-unsubscribe-e2e";
const WORKSPACE = "ws_01JE2E0VNSVBSCR1BE00000000";
const MESSAGE = "msg_01JE2E0VNSVBSCR1BE00000000";

let stack: Stack;
let browser: Browser;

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

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  const context = await browser.newContext();
  await finishSetup(await context.newPage());
  await context.close();
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("the unsubscribe page in the browser", () => {
  it("AC-F023-2 opening the link only asks; the confirm button unsubscribes", async () => {
    const link = await unsubscribeLink(stack, WORKSPACE, "priya.raman@northwind.example", MESSAGE);
    const page = await browser.newPage();
    // A link scanner opens it first, then the recipient: neither changes anything.
    expect((await page.request.get(link)).status()).toBe(200);
    await page.goto(link);
    await page.getByRole("heading", { level: 1, name: "Stop these emails?" }).waitFor();
    expect(suppressionReasons(stack)).toEqual([]);

    await page.getByRole("button", { name: "Unsubscribe" }).click();
    await page.getByRole("heading", { level: 1, name: "You are unsubscribed" }).waitFor();
    expect(suppressionReasons(stack)).toEqual(["unsubscribed"]);
    expect(await page.getByRole("button").count()).toBe(0);
    await page.close();
  });

  it("AC-F023-2 a mail client's one-click POST unsubscribes; a link that is not ours does nothing", async () => {
    const page = await browser.newPage();
    const link = await unsubscribeLink(stack, WORKSPACE, "dana.whitfield@contoso.example");
    const posted = await page.request.post(link, {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      data: "List-Unsubscribe=One-Click",
    });
    expect(posted.status()).toBe(200);
    expect(suppressionReasons(stack)).toEqual(["unsubscribed", "unsubscribed"]);

    const broken = `${link.slice(0, -12)}${"A".repeat(12)}`;
    const response = await page.goto(broken);
    expect(response?.status()).toBe(404);
    await page
      .getByRole("heading", { level: 1, name: "This unsubscribe link does not work" })
      .waitFor();
    expect(await page.getByRole("button").count()).toBe(0);
    expect(suppressionReasons(stack)).toHaveLength(2);
    await page.close();
  });

  it("CL-UI-05 CL-UI-06 the pages pass axe in both themes at 375 and 1280 px, without sideways scroll", async () => {
    const link = await unsubscribeLink(stack, WORKSPACE, "marco.diaz@fabrikam.example");
    for (const colorScheme of ["light", "dark"] as const)
      for (const width of [375, 1280]) {
        // The pages forbid every script; axe is injected past that policy for the check only.
        const page = await browser.newPage({
          colorScheme,
          viewport: { width, height: 900 },
          bypassCSP: true,
        });
        for (const target of [link, `${stack.apiOrigin}/u/not-a-token`]) {
          await page.goto(target);
          await page.getByRole("heading", { level: 1 }).waitFor();
          const label = `${colorScheme} ${String(width)} ${target}`;
          expect(await axeViolations(page), label).toEqual([]);
          expect(await scrollsSideways(page), label).toBe(false);
        }
        await page.close();
      }
  });
});
