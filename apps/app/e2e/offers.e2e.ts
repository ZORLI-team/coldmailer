/**
 * The offer screens in Chromium (T-043; F-033): against the real API
 * Worker, the App Worker and the fake BuildBase, with the demo seeded
 * (InvoiceBot at version 2 with one approved answer), the signed-in founder
 * follows Personas to their offers, saves an edit as version 3 and reads
 * version 1, adds an approved answer, and describes a new offer from the
 * agent's draft of a product page. The agent's request is answered in the
 * browser (the page is never fetched and no model is asked), so nothing
 * outside localhost is reached. Both screens pass axe with no sideways
 * scroll at 375 and 1280 px in both themes.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { answerOfferDraft, openDemoOffer } from "./offers-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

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

async function openOffers(page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/inbox`);
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Personas" })
    .click();
  await page.getByRole("heading", { level: 1, name: "Personas" }).waitFor();
  await page.getByRole("link", { name: "Your offers" }).click();
  await page.getByRole("heading", { level: 1, name: "Offers" }).waitFor();
}

describe("the offer screens", () => {
  it("AC-F033-1 the personas lead to the offers; an edit is saved as version 3 and version 1 stays readable", async () => {
    const page = await founder.newPage();
    await openOffers(page);
    await page
      .getByRole("row")
      .filter({ hasText: "InvoiceBot" })
      .getByText("Used for reply drafts")
      .waitFor();
    await openDemoOffer(stack, page);
    const form = page.getByRole("form", { name: "Offer" });
    await form.getByRole("button", { name: "Add a proof point" }).click();
    await form.getByLabel("Proof point 2", { exact: true }).fill("Set up in [MINUTES] minutes");
    await form.getByRole("button", { name: "Save as version 3" }).click();
    await page.getByText("Saved as version 3. Reply drafts use it from now on.").waitFor();
    await page.getByRole("combobox", { name: "Version to show" }).click();
    await page.getByRole("option", { name: "Version 1" }).click();
    await page.getByText("You are looking at version 1.").waitFor();
    expect(await page.getByRole("form", { name: "Offer" }).count()).toBe(0);
    await page.close();
  });

  it("AC-F033-3 adds an approved answer to the offer", async () => {
    const page = await founder.newPage();
    await openDemoOffer(stack, page);
    const answers = page.getByRole("region", { name: "Approved answers" });
    await answers.getByText("Does InvoiceBot work with QuickBooks Online?").waitFor();
    const add = answers.getByRole("form", { name: "Add an approved answer" });
    await add.getByLabel("Question", { exact: true }).fill("Does it work with Xero?");
    await add.getByLabel("Answer", { exact: true }).fill("[YOUR ANSWER ABOUT XERO]");
    await add.getByRole("button", { name: "Add answer" }).click();
    await page.getByText("Answer saved. Reply drafts may use it from now on.").waitFor();
    await answers.getByText("Does it work with Xero?").waitFor();
    await page.close();
  });

  it("AC-F033-2 describes a new offer from the agent's draft of the product page, then saves it", async () => {
    const page = await founder.newPage();
    const asked = await answerOfferDraft(stack, page);
    await page.goto(`${stack.appOrigin}/offers/new`);
    const agent = page.getByRole("form", { name: "Draft from your product page" });
    await agent
      .getByLabel("Page to read", { exact: true })
      .fill("https://studio.invoicebot.example");
    await agent.getByRole("button", { name: "Draft from this page" }).click();
    await agent.getByText("Drafted from InvoiceBot for studios.").waitFor();
    expect(asked).toEqual([{ productUrl: "https://studio.invoicebot.example" }]);
    const form = page.getByRole("form", { name: "Offer" });
    expect(await form.getByLabel("Name", { exact: true }).inputValue()).toBe(
      "InvoiceBot for studios",
    );
    await form.getByRole("button", { name: "Save offer" }).click();
    await page.getByRole("heading", { level: 1, name: "InvoiceBot for studios" }).waitFor();
    await page.getByText("Saved InvoiceBot for studios.").waitFor();
    await page.close();
  });

  for (const theme of ["light", "dark"] as const)
    for (const width of [375, 1280])
      it(`CL-UI-05 CL-UI-06 the offer screens pass axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        const page = await founder.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await page.goto(`${stack.appOrigin}/offers`);
        await page.getByRole("link", { name: "InvoiceBot", exact: true }).waitFor();
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await openDemoOffer(stack, page);
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await page.goto(`${stack.appOrigin}/offers/new`);
        await page.getByRole("form", { name: "Offer" }).waitFor();
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await page.close();
      });
});
