/**
 * The company screens in Chromium (T-047; F-036): against the real API
 * Worker, the App Worker and the fake BuildBase, with the demo seeded (its
 * seven agencies and ten people), the signed-in founder follows Companies
 * to the list, imports a CSV of more agencies (the guessed mapping, the
 * skipped rows with reasons, then the import), and imports a pasted domain
 * list. Nothing outside localhost is reached. Every screen passes axe with
 * no sideways scroll at 375 and 1280 px in both themes.
 */
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { chooseAgencies, DOMAIN_LIST, openCopperleaf, openImport } from "./companies-shots.ts";
import { findAgencies, loadCompanyList } from "./company-list.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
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
  loadCompanyList(stack);
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("the company screens", () => {
  it("AC-F036-1 Companies lists the demo's agencies with the people known at each", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/inbox`);
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Companies" })
      .click();
    await page.getByRole("heading", { level: 1, name: "Companies" }).waitFor();
    const row = page.getByRole("row").filter({ hasText: "Copperleaf Digital" });
    await row.getByText("copperleafdigital.example, about 40 people").waitFor();
    await row.getByText("Fits", { exact: true }).waitFor();
    expect(await row.getByRole("cell").nth(3).textContent()).toBe("3");
    expect(await page.getByRole("row").count()).toBe(8);
    await openCopperleaf(stack, page);
    await page
      .getByRole("row")
      .filter({ hasText: "James Holt" })
      .getByText("Managing Director")
      .waitFor();
    await page.close();
  });

  it("AC-F036-1 a CSV is mapped, its skipped rows explained, then imported", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/companies`);
    await page.getByRole("link", { name: "Import companies" }).first().click();
    await page.getByRole("heading", { level: 1, name: "Import companies" }).waitFor();
    await chooseAgencies(page);
    const mapping = page.getByRole("group", { name: "Match the columns" });
    expect(
      await mapping.getByRole("combobox", { name: "Domain or website" }).textContent(),
    ).toContain("Website");
    const summary = page.getByRole("region", { name: "What the import adds and skips" });
    await summary.getByText("3 new companies").waitFor();
    await summary.getByText("Already in this workspace").waitFor();
    await summary.getByText("The domain is not a public web address").waitFor();
    await summary.getByText("The time zone is not one we know, such as Europe/London").waitFor();
    await page.getByRole("button", { name: "Import 3 companies" }).click();
    await page
      .getByText("3 companies and 2 people were added and are ready for research.")
      .waitFor();
    await page.getByRole("link", { name: "View companies" }).click();
    await page.getByRole("row").filter({ hasText: "Paperplane Agency" }).waitFor();
    await page.getByRole("row").filter({ hasText: "Brightline Media" }).waitFor();
    await page.close();
  });

  it("AC-F036-1 a pasted domain list adds the companies not yet in the workspace", async () => {
    const page = await founder.newPage();
    await openImport(stack, page);
    await page.getByRole("radio", { name: "List of domains" }).check({ force: true });
    await page
      .getByLabel("Domains or websites", { exact: true })
      .fill(`${DOMAIN_LIST}\nkilnandco.example\nfreshagency.example`);
    await page.getByRole("button", { name: "Check the list" }).click();
    await page.getByRole("button", { name: "Import 1 company" }).click();
    await page.getByText("1 company and 0 people were added and are ready for research.").waitFor();
    await page.goto(`${stack.appOrigin}/companies`);
    await page
      .getByRole("row")
      .filter({ hasText: "freshagency.example" })
      .getByText("Domain list")
      .waitFor();
    await page.close();
  });

  it("CR-195 Find companies adds one from the built-in list, and marks what is here already", async () => {
    const page = await founder.newPage();
    await findAgencies(stack, page);
    const here = page.getByRole("row").filter({ hasText: "Copperleaf Digital" });
    await here.getByText("Already in your companies").waitFor();
    expect(await here.getByRole("checkbox").isDisabled()).toBe(true);
    await page.getByRole("checkbox", { name: "Choose Tidewater Marketing" }).click();
    await page.getByRole("button", { name: "Add 1 company" }).click();
    await page.getByText("1 company added.").waitFor();
    await page.getByRole("link", { name: "View companies" }).click();
    await page
      .getByRole("row")
      .filter({ hasText: "Tidewater Marketing" })
      .getByText("Find companies")
      .waitFor();
    await page.close();
  });

  for (const theme of ["light", "dark"] as const)
    for (const width of [375, 1280])
      it(`CL-UI-05 CL-UI-06 the company screens pass axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        const page = await founder.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await page.goto(`${stack.appOrigin}/companies`);
        await page.getByRole("row").filter({ hasText: "Copperleaf Digital" }).waitFor();
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await openCopperleaf(stack, page);
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await openImport(stack, page);
        await chooseAgencies(page);
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await findAgencies(stack, page);
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await page.close();
      });
});
