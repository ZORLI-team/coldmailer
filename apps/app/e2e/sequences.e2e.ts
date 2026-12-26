/**
 * The sequence and mailbox screens in Chromium (T-040; F-032, F-018, F-021,
 * F-022): against the real API Worker, the App Worker and the fake
 * BuildBase, with the demo seeded (its sequence at version 2 with seven
 * enrolments, its mailboxes and sending domain), the signed-in founder sees
 * every mailbox's health and the one to reconnect, follows Campaigns to the
 * sequences, saves an edit as version 3 while running enrolments keep
 * version 2, and enrols a contact by hand once the compliance footer is saved (its first step waits for the send
 * window, and the demo's domain fails DMARC, so nothing is sent). Both
 * screens pass axe with no sideways scroll at 375 and 1280 px in both
 * themes. No mail host or model is reached.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { finishSetup } from "./setup-flow.ts";
import { pickTimeZone } from "./time-zone.ts";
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

function mailboxRow(page: Page, address: string) {
  return page
    .getByRole("table", { name: "Mailboxes, their sends today and their health" })
    .getByRole("row")
    .filter({ hasText: address });
}

async function openSequence(page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/sequences`);
  await page.getByRole("link", { name: "Agency finance leads", exact: true }).click();
  await page.getByRole("heading", { level: 1, name: "Agency finance leads" }).waitFor();
  await page.getByRole("table", { name: "Contacts enrolled in this sequence" }).waitFor();
}

describe("the Mailboxes screen", () => {
  it("AC-F021-2 AC-F018-1 shows each mailbox's sending and the one to reconnect", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/mailboxes`);
    await page.getByRole("heading", { level: 1, name: "Mailboxes and domains" }).waitFor();
    await mailboxRow(page, "founder@example.com").getByText("0 of 5").waitFor();
    // Its domain's DNS is missing, so the domain status outranks warming up (CR-139).
    expect(
      await mailboxRow(page, "founder@example.com")
        .getByText("Paused until its domain passes")
        .count(),
    ).toBe(1);
    await mailboxRow(page, "alex@example.com").getByText("Reconnect needed").waitFor();
    await page.getByText("alex@example.com was signed out.").waitFor();
    await page
      .getByRole("table", { name: "Sending domains and their DNS checks" })
      .getByRole("row")
      .filter({ hasText: "example.com" })
      .getByText("Missing")
      .waitFor();
    await page.getByRole("link", { name: "Reconnect" }).click();
    // CR-226: straight to its own provider's steps.
    await page.waitForURL((url) => url.pathname === "/mailboxes/connect");
    await page.close();
  });
});

describe("the sequence screens", () => {
  it("AC-F032-4 Campaigns leads to the sequences; an edit is saved as version 3", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/inbox`);
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Campaigns" })
      .click();
    // Campaigns has its own screen (T-053); its sequences are one link away.
    await page.getByRole("heading", { level: 1, name: "Campaigns" }).waitFor();
    await page.getByRole("main").getByRole("link", { name: "Sequences", exact: true }).click();
    await page.getByRole("heading", { level: 1, name: "Sequences" }).waitFor();
    await openSequence(page);
    const enrolments = page.getByRole("table", { name: "Contacts enrolled in this sequence" });
    await enrolments
      .getByRole("row")
      .filter({ hasText: "Priya Raman" })
      .getByText("They replied")
      .waitFor();
    await enrolments
      .getByRole("row")
      .filter({ hasText: "Lena Fischer" })
      .getByText(/^Out of office until /)
      .waitFor();
    const last = page.getByRole("listitem", { name: "Step 4" });
    await last.getByLabel("Email", { exact: true }).fill("Hi {{first_name}}, last one from me.");
    await page.getByRole("button", { name: "Save as version 3" }).click();
    await page.getByText("Saved as version 3. Running enrolments keep version 2.").waitFor();
    await page.getByText(/^Version 3, 4 steps\./).waitFor();
    expect(
      await enrolments
        .getByRole("row")
        .filter({ hasText: "Tom Becker" })
        .getByText("Version 2")
        .count(),
    ).toBe(1);
    await page.close();
  });

  it("AC-F032-1 enrols a contact by hand in the current version", async () => {
    const page = await founder.newPage();
    await openSequence(page);
    const form = page.getByRole("form", { name: "Enrol a contact" });
    await form.getByLabel("Email address", { exact: true }).fill("arjun@lumenworks.example");
    await form.getByLabel("Name (optional)", { exact: true }).fill("Arjun Mehta");
    await pickTimeZone(
      form.getByRole("combobox", { name: "Time zone" }),
      "india",
      "Kolkata, India",
    );
    await form.getByLabel("first name", { exact: true }).fill("Arjun");
    await form.getByLabel("company", { exact: true }).fill("Lumen Works");
    await form
      .getByLabel("opener (written by AI for this contact)", { exact: true })
      .fill("Saw Lumen Works is hiring an accounts assistant.");
    await form
      .getByLabel("accounting tool (written by AI for this contact)", { exact: true })
      .fill("Xero");
    await form
      .getByLabel("hours saved (written by AI for this contact)", { exact: true })
      .fill("six hours");
    await form
      .getByLabel("proof point (written by AI for this contact)", { exact: true })
      .fill("[Your proof point]");
    // Outside a campaign, enrolling needs the workspace's footer (CR-123, FLOW-2).
    await form.getByRole("button", { name: "Enrol contact" }).click();
    await form.getByText("Add a footer before enrolling by hand.").waitFor();
    await page.getByRole("button", { name: "Add footer" }).click();
    const footer = page.getByRole("form", { name: "Compliance footer" });
    await footer.getByLabel("Postal address").fill("Founder Ltd, 1 Main Street, Leeds LS1 1AA");
    await footer.getByRole("button", { name: "Save footer" }).click();
    await page.getByText("Founder Ltd, 1 Main Street, Leeds LS1 1AA").waitFor();
    await form.getByRole("button", { name: "Enrol contact" }).click();
    await page.getByText("Enrolled arjun@lumenworks.example.").waitFor();
    await page
      .getByRole("table", { name: "Contacts enrolled in this sequence" })
      .getByRole("row")
      .filter({ hasText: "Arjun Mehta" })
      .waitFor();
    await page.close();
  });

  for (const theme of ["light", "dark"] as const)
    for (const width of [375, 1280])
      it(`CL-UI-05 CL-UI-06 both screens pass axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        const page = await founder.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await page.goto(`${stack.appOrigin}/mailboxes`);
        await mailboxRow(page, "founder@example.com").waitFor();
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await openSequence(page);
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await page.close();
      });
});
