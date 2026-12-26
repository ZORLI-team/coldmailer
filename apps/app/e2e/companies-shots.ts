/**
 * The company screenshots (F-036, D-024), with the demo seeded: the list of
 * the demo's seven agencies; Copperleaf Digital with its people, and Keep
 * on its suggested commitment (CR-133); the import
 * screen; a CSV of more agencies with
 * its guessed column mapping and the rows it would skip, with reasons; a
 * pasted domain list, checked; and an import's result. The result is
 * answered in the browser, so the shots save nothing (each runs at four
 * sizes). Rejected by fit (CR-139), with two rejections answered in the
 * browser. Every address is on a reserved `.example` domain.
 */
import type { Page } from "playwright";
import { findAgencies, loadCompanyList } from "./company-list.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

/** More agencies, as a person exports them: one already in the demo, one without a usable domain. */
export const MORE_AGENCIES = [
  "Company,Website,Employees,First name,Last name,Email,Title,Time zone",
  "Paperplane Agency,https://www.paperplane.example,28,Nia,Adams,nia@paperplane.example,Head of Finance,Europe/London",
  "Orbital PR,orbitalpr.example,45,Marco,Rossi,marco@orbitalpr.example,Finance Manager,Europe/Rome",
  "Copperleaf Digital,copperleafdigital.example,40,Priya,Raman,priya@copperleafdigital.example,Head of Finance,Europe/London",
  "Studio Sable,studio sable,12,Jo,Park,jo@gmail.com,Founder,",
  "Brightline Media,brightline.example,60,Sam,Lee,sam@brightline.example,Operations Director,Mars/Olympus",
].join("\n");

export const DOMAIN_LIST =
  "paperplane.example\nhttps://www.orbitalpr.example/about\ncopperleafdigital.example\nlocalhost";

export async function openImport(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/companies/import`);
  await page.getByRole("heading", { level: 1, name: "Import companies" }).waitFor();
}

/**
 * Opens the demo's Copperleaf Digital from the list, and waits for its
 * people, the commitment suggested from sent mail and the timeline (CR-131).
 */
export async function openCopperleaf(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/companies`);
  await page.getByRole("link", { name: "Copperleaf Digital", exact: true }).click();
  await page.getByRole("heading", { level: 1, name: "Copperleaf Digital" }).waitFor();
  await page.getByRole("row").filter({ hasText: "Priya Raman" }).waitFor();
  await page.getByRole("heading", { name: "Suggested from your sent mail" }).waitFor();
  await page.getByText(/^Note edited \(version 2\)/).waitFor();
  await page.locator(".ce-skeleton").first().waitFor({ state: "detached" });
}

/** Chooses the CSV of more agencies, and waits for its mapping and summary. */
export async function chooseAgencies(page: Page): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles({
    name: "more-agencies.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(MORE_AGENCIES),
  });
  await page.getByRole("group", { name: "Match the columns" }).waitFor();
  await page.getByRole("region", { name: "What the import adds and skips" }).waitFor();
}

/** Answers the import in the browser, as the API would have, so nothing is saved. */
async function answerImport(stack: Stack, page: Page): Promise<void> {
  await page.route(`${stack.apiOrigin}/v1/imports`, (route) => {
    if (route.request().method() !== "POST") return route.continue();
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      headers: {
        "Access-Control-Allow-Origin": stack.appOrigin,
        "Access-Control-Allow-Credentials": "true",
      },
      body: JSON.stringify({
        id: "cor_01JD0000000000000000000009",
        source: "csv",
        fileName: "more-agencies.csv",
        mapping: null,
        rows: 5,
        companiesAdded: 3,
        contactsAdded: 2,
        skipped: [
          { row: 3, part: "contact", reason: "already_in_workspace" },
          { row: 4, part: "company", reason: "invalid_domain" },
          { row: 5, part: "contact", reason: "invalid_time_zone" },
        ],
        skippedCount: 3,
        status: "done",
        rowsDone: 5,
        failureCode: null,
        importedBy: "screenshots",
        importedAt: Date.UTC(2026, 10, 16, 9),
      }),
    });
  });
}

/** Answers the rejected list in the browser: two of the demo's agencies, set aside by fit. */
async function answerRejected(stack: Stack, page: Page): Promise<void> {
  const row = (companyId: string, name: string, domain: string, fit: object) => ({
    companyId,
    personaId: "prs_01JD0000000000000000000001",
    personaVersion: 2,
    runId: "cor_01JD0000000000000000000011",
    status: "rejected",
    movedBackBy: null,
    movedBackAt: null,
    scoredAt: Date.UTC(2026, 10, 16, 9),
    companyName: name,
    companyDomain: domain,
    personaName: "Agency finance lead",
    ...fit,
  });
  await page.route(`${stack.apiOrigin}/v1/fit/rejected`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "Access-Control-Allow-Origin": stack.appOrigin,
        "Access-Control-Allow-Credentials": "true",
      },
      body: JSON.stringify({
        items: [
          row("co_01JD0000000000000000000021", "Orbital PR", "orbitalpr.example", {
            source: "model",
            score: 41,
            threshold: 60,
            rule: null,
            reason: "Mostly one-off launch projects, few retainers.",
          }),
          row("co_01JD0000000000000000000022", "Brightline Media", "brightline.example", {
            source: "rules",
            score: null,
            threshold: 60,
            rule: "size",
            reason: "About 600 people, more than the persona's 200.",
          }),
        ],
        next: null,
        nextCursor: null,
      }),
    }),
  );
}

/** Rejected by fit, with its rows on the page. */
export async function openRejected(stack: Stack, page: Page): Promise<void> {
  await answerRejected(stack, page);
  await page.goto(`${stack.appOrigin}/companies/rejected`);
  await page.getByRole("row").filter({ hasText: "Orbital PR" }).waitFor();
}

/** Saves docs/screenshots/companies/. */
export async function shootCompanies(stack: Stack, shoot: Shoot): Promise<void> {
  seedDemoDatabase(stack);
  await shoot("list", async (page) => {
    await page.goto(`${stack.appOrigin}/companies`);
    await page.getByRole("row").filter({ hasText: "Copperleaf Digital" }).waitFor();
  });
  await shoot("company", (page) => openCopperleaf(stack, page));
  await shoot("rejected", (page) => openRejected(stack, page));
  // CR-133: Keep on the suggested commitment, with the figure fields its kind takes.
  await shoot("company-keep", async (page) => {
    await openCopperleaf(stack, page);
    await page
      .getByRole("button", { name: /^Keep: / })
      .first()
      .click();
    await page.getByRole("dialog").getByRole("textbox", { name: "Percent off" }).waitFor();
    // A full-page capture of a scrolled page draws the fixed dialog and the
    // sticky bar part-way down (as CR-130 found in settings), so the shot
    // is taken from the top.
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await page.waitForFunction(() => window.scrollY === 0);
  });
  // CR-163: correcting a person's details.
  await shoot("person", async (page) => {
    await openCopperleaf(stack, page);
    await page.getByRole("button", { name: "Edit Priya Raman" }).click();
    await page.getByRole("dialog", { name: "Edit this person" }).waitFor();
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await page.waitForFunction(() => window.scrollY === 0);
  });
  await shoot("import", (page) => openImport(stack, page));
  await shoot("import-preview", async (page) => {
    await openImport(stack, page);
    await chooseAgencies(page);
  });
  await shoot("import-domains", async (page) => {
    await openImport(stack, page);
    await page.getByRole("radio", { name: "List of domains" }).check({ force: true });
    await page.getByLabel("Domains or websites", { exact: true }).fill(DOMAIN_LIST);
    await page.getByRole("button", { name: "Check the list" }).click();
    await page.getByRole("region", { name: "What the import adds and skips" }).waitFor();
  });
  await shoot("import-done", async (page) => {
    await answerImport(stack, page);
    await openImport(stack, page);
    await chooseAgencies(page);
    await page.getByRole("button", { name: /^Import \d+ companies$/ }).click();
    await page.getByText("Import finished.").waitFor();
  });
  // CR-195: the built-in company list, before one is loaded and searched.
  await shoot("find-none", async (page) => {
    await page.goto(`${stack.appOrigin}/companies/find`);
    await page.getByText("No company list is loaded yet.").waitFor();
  });
  loadCompanyList(stack);
  await shoot("find", async (page) => {
    await findAgencies(stack, page);
    await page.getByRole("checkbox", { name: "Choose Orbital PR" }).click();
    await page.getByRole("checkbox", { name: "Choose Tidewater Marketing" }).click();
    await page.getByRole("button", { name: "Add 2 companies" }).waitFor();
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await page.waitForFunction(() => window.scrollY === 0);
  });
}
