/**
 * Pausing a mailbox by hand, and a DMARC record without reports, in Chromium
 * (CR-168; F-021, F-022): against the real API Worker, the App Worker and
 * the fake BuildBase, with the demo seeded and a fake DNS resolver. Both
 * screens pass axe with no sideways scroll at 375, 834 and 1280 px in both
 * themes. Nothing outside localhost is reached.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { passingDomain, startFakeDns, useFakeResolver, type FakeDns } from "./fake-dns.ts";
import { mailboxRow, openMailboxes } from "./mailboxes-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

const FOUNDER = "founder@example.com";
const OUTREACH = "getbrightside.example";

let stack: Stack;
let dns: FakeDns;
let browser: Browser;
let founder: BrowserContext;

beforeAll(async () => {
  stack = await startStack();
  dns = await startFakeDns();
  browser = await chromium.launch();
  founder = await browser.newContext();
  const page = await founder.newPage();
  await finishSetup(stack, page);
  await page.close();
  seedDemoDatabase(stack);
  useFakeResolver(stack, dns);
  passingDomain(dns, OUTREACH);
});

afterAll(async () => {
  await browser.close();
  await stack.close();
  await dns.close();
});

const row = (page: Page, address: string) => page.getByRole("row").filter({ hasText: address });

/** The open page passes axe and never scrolls sideways, at each width in both themes. */
async function fits(page: Page, name: string): Promise<void> {
  for (const theme of ["light", "dark"] as const) {
    await page.evaluate((choice) => {
      window.localStorage.setItem("ce-theme", choice);
    }, theme);
    await page.reload();
    for (const width of [375, 834, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.getByText(name).first().waitFor();
      expect(await axeViolations(page), `${theme} ${String(width)}`).toEqual([]);
      expect(await scrollsSideways(page), `${theme} ${String(width)}`).toBe(false);
    }
  }
}

describe("CR-168 in the browser", () => {
  it("CR-168 the owner pauses a mailbox, which stays paused until it is resumed", async () => {
    const page = await founder.newPage();
    await openMailboxes(stack, page);
    await page.getByRole("button", { name: `Pause sending from ${FOUNDER}` }).click();
    await page.getByText(`Sending from ${FOUNDER} is paused`, { exact: false }).waitFor();
    const resume = page.getByRole("button", { name: `Resume sending from ${FOUNDER}` });
    await resume.waitFor();
    await mailboxRow(page, FOUNDER).getByText("Paused", { exact: true }).waitFor();
    await fits(page, FOUNDER);
    await resume.click();
    await page.getByText(`Sending resumed from ${FOUNDER}.`).waitFor();
    await page.getByRole("button", { name: `Pause sending from ${FOUNDER}` }).waitFor();
    await page.close();
  });

  it("CR-168 a domain without DMARC reports can send and shows what to improve", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/mailboxes/domains`);
    const form = page.getByRole("form", { name: "Add a sending domain" });
    await form.getByLabel("Domain", { exact: true }).fill(OUTREACH);
    await form.getByRole("button", { name: "Add and check" }).click();
    await row(page, OUTREACH).getByText("Ready to send").waitFor();
    await row(page, OUTREACH).getByText("Passing, no reports").waitFor();
    await page.getByRole("region", { name: "Worth improving" }).waitFor();
    await fits(page, "Worth improving");
    await page.close();
  });
});
