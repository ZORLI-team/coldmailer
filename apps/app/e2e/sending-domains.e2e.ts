/**
 * F-022's browser checks: in Chromium against the real API Worker, the fake
 * BuildBase and a fake DNS-over-HTTPS resolver (e2e/fake-dns.ts, set as the
 * instance's resolver), the first admin opens Sending domains with the
 * demo seeded: its domain fails DMARC and the record to add is shown; a new
 * domain is added and checked at once; once DMARC is published, Check now
 * clears the pause; the main domain is named and shown as blocked for cold
 * campaigns. The page passes axe at 375 and 1280 px in both themes without
 * scrolling sideways. Fake values only; no real resolver is asked.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { passingDomain, startFakeDns, useFakeResolver, type FakeDns } from "./fake-dns.ts";
import { startStack, type Stack } from "./stack.ts";

const WEBHOOK_SECRET = "whsec-sending-domains-e2e";
const DEMO_DOMAIN = "example.com";

let stack: Stack;
let dns: FakeDns;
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

async function openDomains(page?: Page): Promise<Page> {
  const opened = page ?? (await admin.newPage());
  await opened.goto(`${stack.appOrigin}/mailboxes/domains`);
  await opened.getByRole("heading", { level: 1, name: "Sending domains" }).waitFor();
  await opened.getByRole("row").filter({ hasText: DEMO_DOMAIN }).waitFor();
  return opened;
}

beforeAll(async () => {
  stack = await startStack();
  dns = await startFakeDns();
  browser = await chromium.launch();
  admin = await browser.newContext();
  const page = await admin.newPage();
  await finishSetup(page);
  await page.close();
  seedDemoDatabase(stack);
  useFakeResolver(stack, dns);
});

afterAll(async () => {
  await browser.close();
  await stack.close();
  await dns.close();
});

describe("sending domains in the browser", () => {
  it("AC-F022-1 AC-F022-2 shows the missing record, adds a domain checked at once, and Check now clears the pause", async () => {
    const page = await openDomains();
    const demo = page.getByRole("row").filter({ hasText: DEMO_DOMAIN });
    expect(await demo.getByText("Sends paused").count()).toBe(1);
    const fixes = page.getByRole("region", { name: "What to fix" });
    await fixes.getByText(`DMARC for ${DEMO_DOMAIN}`).waitFor();
    expect(await fixes.getByRole("textbox").first().inputValue()).toBe(`_dmarc.${DEMO_DOMAIN}`);
    expect(await fixes.getByRole("textbox").nth(1).inputValue()).toBe("v=DMARC1; p=none");

    passingDomain(dns, "getbrightside.example");
    const form = page.getByRole("form", { name: "Add a sending domain" });
    await form.getByLabel("Domain", { exact: true }).fill("getbrightside.example");
    await form.getByRole("button", { name: "Add and check" }).click();
    await page.getByText("getbrightside.example is added and checked.").waitFor();
    const added = page.getByRole("row").filter({ hasText: "getbrightside.example" });
    await added.getByText("Ready to send").waitFor();

    dns.set(DEMO_DOMAIN, "MX", ["10 smtp.mail.example."]);
    dns.set(DEMO_DOMAIN, "TXT", ["v=spf1 include:smtp.mail.example ~all"]);
    dns.set(`default._domainkey.${DEMO_DOMAIN}`, "TXT", ["v=DKIM1; p=MIGfMA0fake"]);
    dns.set(`_dmarc.${DEMO_DOMAIN}`, "TXT", ["v=DMARC1; p=none"]);
    await page.getByRole("button", { name: `Actions for ${DEMO_DOMAIN}` }).click();
    await page.getByRole("menuitem", { name: "Check now" }).click();
    await demo.getByText("Ready to send").waitFor();
    expect(await page.getByRole("region", { name: "What to fix" }).count()).toBe(0);
    await page.close();
  });

  it("AC-F022-3 names the main domain, shown as blocked for cold campaigns", async () => {
    const page = await openDomains();
    const main = page.getByRole("form", { name: "Main domain" });
    await main.getByLabel("Main domain", { exact: true }).fill("brightside.example");
    await main.getByRole("button", { name: "Save main domain" }).click();
    await page
      .getByText(
        "Your main domain, brightside.example, is blocked for cold campaigns so your everyday email stays safe.",
      )
      .waitFor();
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
        await openDomains(page);
        await page.getByRole("region", { name: "What to fix" }).waitFor();
        expect(await axeViolations(page), `${theme} ${String(width)}`).toEqual([]);
        expect(await scrollsSideways(page), `${theme} ${String(width)}`).toBe(false);
        await page.close();
      }
  });
});
