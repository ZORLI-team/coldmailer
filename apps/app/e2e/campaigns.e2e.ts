/**
 * The campaign screens in Chromium (T-053; F-042): against the real API
 * Worker, the App Worker and the fake BuildBase, with the demo seeded (its
 * campaign "Agency finance leads" sells InvoiceBot to the demo persona with
 * a sequence written for researched angles), the signed-in founder goes
 * from the persona to its campaign, approves a prospect in Review and sees
 * them enrolled in the campaign; another campaign for the persona is
 * warned off the company the first one holds (AC-F042-2); a paused
 * campaign does not resume while a launch check fails (AC-F042-1,
 * AC-F042-4); archiving it, once confirmed, stops it and frees the
 * company it held for the other campaign (T-080); domains are added to the
 * do-not-contact list (AC-F042-3).
 * Nothing outside localhost is reached. Every campaign screen passes axe
 * with no sideways scroll at 375 and 1280 px in both themes.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { CAMPAIGN_TABS, openCampaignTab, openDemoCampaign } from "./campaigns-shots.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { openDemoPersona } from "./personas-shots.ts";
import { openProspect, openReview } from "./review-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import { pickTimeZone } from "./time-zone.ts";
import { startStack, type Stack } from "./stack.ts";
import { makeDraft } from "./wizards-shots.ts";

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

const nav = (page: Page) => page.getByRole("navigation", { name: "Main" });
const prospect = (page: Page) => page.getByRole("region", { name: "Prospect" });
const enrolled = (page: Page) => page.getByRole("region", { name: "Enrolled contacts" });

/** Approves the prospect in Review into the campaign picked (the persona's first by default). */
async function approve(page: Page, who: string, campaign = "Agency finance leads") {
  await openReview(stack, page);
  await openProspect(page, who);
  await prospect(page).getByRole("button", { name: "Approve and enrol" }).click();
  const dialog = page.getByRole("dialog", { name: `Approve and enrol ${who}` });
  await dialog.locator("label.ce-check", { hasText: campaign }).click();
  await pickTimeZone(
    dialog.getByRole("combobox", { name: "Prospect's time zone" }),
    "Europe/London",
    "London",
  );
  return dialog;
}

describe("campaigns", () => {
  it("AC-F042-1 AC-F041-1 from a persona to its campaign: a prospect approved in Review is enrolled there", async () => {
    const page = await founder.newPage();
    await openDemoPersona(stack, page);
    await nav(page).getByRole("link", { name: "Campaigns" }).click();
    await page.getByRole("heading", { level: 1, name: "Campaigns" }).waitFor();
    const row = page.getByRole("row", { name: /Agency finance leads/ });
    await row.getByText("InvoiceBot to Agency finance lead, version 3").waitFor();
    await row.getByText("Running").waitFor();
    await openDemoCampaign(stack, page);
    await openCampaignTab(page, "Contacts");
    await enrolled(page).getByText("No one is enrolled yet").waitFor();

    const dialog = await approve(page, "James Holt");
    await dialog.getByRole("button", { name: "Approve and close" }).click();
    await page.getByText("Enrolled James Holt").waitFor();
    // Closed (CR-237): nothing is open until an email is picked. Back returns to the decided one.
    await page.getByText("Nothing open").waitFor();
    await page.goBack();
    await prospect(page)
      .getByText(/enrolled/i)
      .first()
      .waitFor();

    await nav(page).getByRole("link", { name: "Campaigns" }).click();
    await page.getByRole("link", { name: "Agency finance leads" }).click();
    await openCampaignTab(page, "Contacts");
    const table = enrolled(page).getByRole("table", { name: "Enrolled contacts, newest first" });
    await table.getByText("James Holt").waitFor();
    await table.getByText("james@copperleafdigital.example").waitFor();
    await page.close();
  });

  it("CR-175 a person added to the running campaign at a researched company is listed for a first email", async () => {
    const page = await founder.newPage();
    await openDemoCampaign(stack, page);
    await openCampaignTab(page, "Contacts");
    const add = page.getByRole("region", { name: "Add contacts" });
    await add.getByRole("button", { name: "Add a person" }).click();
    const dialog = page.getByRole("dialog", { name: "Add a person" });
    await dialog.getByRole("textbox", { name: "Name", exact: true }).fill("Mara Lindqvist");
    await dialog.getByRole("textbox", { name: "Email" }).fill("mara@northwindstudio.example");
    await dialog.getByRole("textbox", { name: "Job title" }).fill("Finance Director");
    expect(await axeViolations(page)).toEqual([]);
    await dialog.getByRole("button", { name: "Add person" }).click();
    await page.getByText("Mara Lindqvist is added").waitFor();
    await add.getByText("Finance Director, Northwind Studio").waitFor();
    await add.getByRole("button", { name: /^Write \d+ first emails?$/ }).waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await page.close();
  });

  it("AC-F042-2 another campaign for the persona is warned off the company the first holds", async () => {
    const page = await founder.newPage();
    // The new campaign wizard (T-093) saves the draft at its sequence step.
    await makeDraft(stack, page, "Agency founders");
    await page.getByRole("button", { name: "Save and finish later" }).click();
    await page.getByRole("heading", { level: 1, name: "Agency founders" }).waitFor();
    await page.getByText("Pick at least one mailbox to send from.").waitFor();
    expect(await axeViolations(page)).toEqual([]);

    const dialog = await approve(page, "Ana Silva", "Agency founders");
    await dialog.getByText("Another campaign holds this company.").waitFor();
    await dialog
      .getByText("Agency finance leads already writes to people at Copperleaf Digital")
      .waitFor();
    await page.close();
  });

  it("AC-F042-4 AC-F042-1 a paused campaign waits, and does not resume while a launch check fails", async () => {
    const page = await founder.newPage();
    await openDemoCampaign(stack, page);
    // The demo's sending domain lacks DMARC: the check says so.
    await page.getByText("It is running, but something needs fixing.").waitFor();
    await page.getByRole("button", { name: "Pause campaign" }).click();
    await page.getByText("Agency finance leads paused. Everyone waits where they are.").waitFor();
    await page.getByText("Fix these before it can launch or resume.").waitFor();
    await page.getByRole("button", { name: "Resume campaign" }).click();
    await page
      .getByText("Its launch checks do not pass yet. Fix what they name, then try again.")
      .waitFor();
    await page.close();
  });

  it("T-080 AC-F042-2 archiving asks first, stops the campaign and frees its company for another one", async () => {
    const page = await founder.newPage();
    await openDemoCampaign(stack, page);
    await page.getByRole("button", { name: "Archive campaign" }).click();
    const dialog = page.getByRole("dialog", { name: "Archive Agency finance leads?" });
    await dialog.getByText(/Everyone still enrolled stops/).waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await dialog.getByRole("button", { name: "Archive campaign" }).click();
    await page
      .getByText("Agency finance leads archived. Everyone still enrolled stops; its results stay.")
      .waitFor();
    await page.getByText(/^Archived on /).waitFor();
    expect(await page.getByRole("button", { name: /campaign$/ }).count()).toBe(0);
    // Its results stay: James Holt's enrolment is still listed (the demo's domain had stopped it).
    await openCampaignTab(page, "Contacts");
    const table = enrolled(page).getByRole("table", { name: "Enrolled contacts, newest first" });
    await table.getByText("James Holt").waitFor();

    // The other campaign is no longer warned off Copperleaf, and the archived one is not offered.
    await page.goto(`${stack.appOrigin}/campaigns`);
    await page.getByRole("button", { name: "Show archived" }).click();
    await page
      .getByRole("row", { name: /Agency finance leads/ })
      .getByText("Archived")
      .waitFor();
    const approval = await approve(page, "Ana Silva", "Agency founders");
    await approval.getByRole("combobox", { name: "Prospect's time zone" }).waitFor();
    expect(await approval.getByText("Agency finance leads", { exact: true }).count()).toBe(0);
    expect(await approval.getByText("Another campaign holds this company.").count()).toBe(0);
    await approval.getByRole("button", { name: "Cancel" }).click();
    await page.close();
  });

  it("AC-F042-3 domains are added to the do-not-contact list", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/campaigns`);
    await page.locator("#main").getByRole("link", { name: "Do-not-contact list" }).click();
    const table = page.getByRole("table", { name: "Do-not-contact domains" });
    await table.getByText("vantagehq.example").waitFor();
    await page
      .getByLabel("Domains or a CSV", { exact: true })
      .fill("Company,Website\nAcme,https://www.acme.example\nVantage,vantagehq.example");
    await page.getByRole("button", { name: "Add to the list" }).click();
    await page.getByText("1 added, 1 already listed, 0 not a domain").waitFor();
    await table.getByText("acme.example", { exact: true }).waitFor();
    await page.close();
  });

  for (const theme of ["light", "dark"] as const)
    for (const width of [375, 1280])
      it(`CL-UI-05 CL-UI-06 the campaign screens pass axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        const page = await founder.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        for (const path of ["/campaigns", "/campaigns/new", "/campaigns/do-not-contact"]) {
          await page.goto(`${stack.appOrigin}${path}`);
          await page.getByRole("heading", { level: 1 }).waitFor();
          await page
            .getByRole("button", { name: /^(More|Menu)$|Switch workspace/ })
            .first()
            .waitFor();
          expect(await axeViolations(page), path).toEqual([]);
          expect(await scrollsSideways(page), path).toBe(false);
        }
        // Archived above, so it stands with the archived ones (CR-237).
        await page.goto(`${stack.appOrigin}/campaigns`);
        await page.getByRole("button", { name: "Show archived" }).click();
        await page.getByRole("link", { name: "Agency finance leads" }).click();
        for (const tab of CAMPAIGN_TABS) {
          await openCampaignTab(page, tab);
          expect(await axeViolations(page), tab).toEqual([]);
          expect(await scrollsSideways(page), tab).toBe(false);
        }
        await page.close();
      });
});
