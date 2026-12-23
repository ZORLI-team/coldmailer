/**
 * Sharing a connected mailbox in Chromium (CR-157; F-013): against the real
 * API Worker, the App Worker and the fake BuildBase, with the demo seeded.
 * The founder makes a shared mailbox private and shares it again;
 * the one the demo campaign sends from stays shared, with a link to that
 * campaign. The dialog passes axe with no sideways scroll at 375, 834 and
 * 1280 px in both themes. Nothing outside localhost is reached.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { openMailboxes } from "./mailboxes-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

// In no campaign: it waits to be reconnected.
const FREE = "alex@example.com";
const IN_CAMPAIGN = "founder@example.com";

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

const row = (page: Page, address: string) => page.getByRole("row").filter({ hasText: address });

describe("sharing a mailbox in the browser", () => {
  it("AC-F013-2 CR-157 the owner makes a mailbox private and shares it again", async () => {
    const page = await founder.newPage();
    await openMailboxes(stack, page);
    await page.getByRole("button", { name: `Make private: ${FREE}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Make private" }).click();
    await page.getByText(`${FREE} is private.`).waitFor();
    await row(page, FREE).getByText("SMTP and IMAP, private").waitFor();
    await page.reload();
    await row(page, FREE).getByText("SMTP and IMAP, private").waitFor();

    await page.getByRole("button", { name: `Share ${FREE}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Share mailbox" }).click();
    await page.getByText(`${FREE} is shared with this workspace.`).waitFor();
    await row(page, FREE).getByText("SMTP and IMAP, shared").waitFor();
    await page.close();
  });

  it("AC-F013-2 CR-157 a campaign's mailbox stays shared, and the refusal leads to the campaign", async () => {
    const page = await founder.newPage();
    await openMailboxes(stack, page);
    await page.getByRole("button", { name: `Make private: ${IN_CAMPAIGN}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Make private" }).click();
    await page.getByText(/A campaign sends from this mailbox/).waitFor();
    await row(page, IN_CAMPAIGN).getByText("SMTP and IMAP, shared").waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await page.getByRole("link", { name: "Agency finance leads" }).click();
    await page.getByRole("heading", { level: 1, name: "Agency finance leads" }).waitFor();
    await page.getByRole("checkbox", { name: IN_CAMPAIGN }).waitFor();
    await page.close();
  });

  for (const theme of ["light", "dark"] as const)
    for (const width of [375, 834, 1280])
      it(`CL-UI-05 CL-UI-06 CR-157 the dialog passes axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        const page = await founder.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await openMailboxes(stack, page);
        expect(await scrollsSideways(page)).toBe(false);
        // Nor does the table hide its buttons past its edge.
        const table = page.getByRole("table", { name: /^Mailboxes/ });
        expect(
          await table.evaluate((each) => {
            const box = each.parentElement;
            return box !== null && box.scrollWidth <= box.clientWidth;
          }),
        ).toBe(true);
        await page.getByRole("button", { name: `Make private: ${FREE}` }).click();
        await page.getByRole("dialog").waitFor();
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await page.close();
      });
});
