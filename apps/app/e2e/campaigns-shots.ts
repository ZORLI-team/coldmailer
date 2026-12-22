/**
 * The campaign screenshots (F-042, D-024), with the demo seeded: the
 * campaigns list; "Agency finance leads" with its target, launch checks
 * (the demo's sending domain lacks DMARC, so a check names it), its
 * researched sequence, sending rules and enrolments; a new campaign's form;
 * the do-not-contact list; then (T-080) the archive confirmation and the
 * campaign once archived, after which the demo is seeded again so the
 * screens that follow see it running.
 */
import type { Locator, Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

export const CAMPAIGN_TABS = ["Progress", "Emails", "Contacts", "Settings"] as const;
type CampaignTab = (typeof CAMPAIGN_TABS)[number];

/** What stands in each of the campaign's tabs (CR-153). */
const IN_TAB = {
  Progress: (page: Page) => page.getByRole("region", { name: "How it is doing" }),
  Emails: (page: Page) => page.getByRole("region", { name: "Steps" }),
  Contacts: (page: Page) =>
    page
      .getByRole("region", { name: "Enrolled contacts" })
      .getByRole("heading", { level: 2, name: "Enrolled contacts" }),
  Settings: (page: Page) => page.getByRole("form", { name: "Sending rules" }),
} as const satisfies Record<CampaignTab, (page: Page) => Locator>;

/** Opens one of the campaign's tabs and waits for what stands in it. */
export async function openCampaignTab(page: Page, tab: CampaignTab): Promise<void> {
  await page
    .getByRole("navigation", { name: "Campaign", exact: true })
    .getByRole("link", { name: tab })
    .click();
  await IN_TAB[tab](page).waitFor();
}

/** Opens the demo campaign's screen, on its progress. */
export async function openDemoCampaign(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/campaigns`);
  await page.getByRole("link", { name: "Agency finance leads" }).click();
  await page.getByRole("heading", { level: 1, name: "Agency finance leads" }).waitFor();
  await page.getByRole("navigation", { name: "Campaign", exact: true }).waitFor();
}

/** Saves docs/screenshots/campaigns/. */
export async function shootCampaigns(stack: Stack, shoot: Shoot): Promise<void> {
  seedDemoDatabase(stack);
  await shoot("", async (page) => {
    await page.goto(`${stack.appOrigin}/campaigns`);
    await page.getByRole("link", { name: "Agency finance leads" }).waitFor();
  });
  await shoot("campaign", async (page) => {
    await openDemoCampaign(stack, page);
    await openCampaignTab(page, "Progress");
  });
  for (const [state, tab] of [
    ["campaign-emails", "Emails"],
    ["campaign-contacts", "Contacts"],
    ["campaign-settings", "Settings"],
  ] as const)
    await shoot(state, async (page) => {
      await openDemoCampaign(stack, page);
      await openCampaignTab(page, tab);
    });
  await shoot("new", async (page) => {
    // The new campaign wizard (T-093); every step is in docs/screenshots/campaign-wizard/.
    await page.goto(`${stack.appOrigin}/campaigns/new`);
    await page.getByRole("heading", { level: 1, name: "What are you selling?" }).waitFor();
    await page.getByRole("radio").first().waitFor();
  });
  await shoot("do-not-contact", async (page) => {
    await page.goto(`${stack.appOrigin}/campaigns/do-not-contact`);
    await page.getByRole("table", { name: "Do-not-contact domains" }).waitFor();
  });
  await shoot("archive", async (page) => {
    await openDemoCampaign(stack, page);
    await page.getByRole("button", { name: "Archive campaign" }).click();
    await page.getByRole("dialog", { name: "Archive Agency finance leads?" }).waitFor();
  });
  await shoot("archived", async (page) => {
    await openDemoCampaign(stack, page);
    const archive = page.getByRole("button", { name: "Archive campaign" });
    if ((await archive.count()) > 0) {
      await archive.click();
      await page.getByRole("dialog").getByRole("button", { name: "Archive campaign" }).click();
    }
    await page.getByText(/^Archived on /).waitFor();
  });
  seedDemoDatabase(stack);
}
