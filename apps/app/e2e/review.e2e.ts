/**
 * The review screens in Chromium (T-052; F-041): against the real API
 * Worker, the App Worker and the fake BuildBase, with the demo seeded (the
 * people its sequence enrolled already approved), the signed-in founder
 * follows Review to the queue, reads a prospect's footnoted first email,
 * rejects one with a reason, writes a sequence whose first email uses the
 * angle's parts and approves and enrols another with an edit; on the
 * persona screen they mark a calibration company and see the suggested
 * change. Nothing outside localhost is reached and no Workflow sends
 * anything. Every screen passes axe with no sideways scroll at 375 and
 * 1280 px in both themes.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { openDemoPersona } from "./personas-shots.ts";
import { openProspect, openReview } from "./review-shots.ts";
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

const queue = (page: Page) => page.getByRole("region", { name: "Waiting for review" });
const prospect = (page: Page) => page.getByRole("region", { name: "Prospect" });

/** Writes a sequence whose first email is the angle's own parts. */
async function writeResearchedSequence(page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/sequences/new`);
  const form = page.getByRole("form", { name: "Sequence" });
  await form.getByLabel("Name", { exact: true }).fill("Researched first email");
  const first = page.getByRole("listitem", { name: "Step 1" });
  await first.getByLabel("Subject", { exact: true }).fill("{{ai:subject}}");
  await first
    .getByLabel("Email", { exact: true })
    .fill("Hi {{first_name}},\n\n{{ai:opener}}\n\n{{ai:bridge}}\n\n{{ai:ask}}");
  await page.getByRole("button", { name: "Save sequence" }).click();
  await page.getByText("Saved Researched first email.").waitFor();
}

describe("the review queue", () => {
  it("AC-F041-1 Review lists the prospects waiting, and shows a first email footnoted to its evidence", async () => {
    const page = await founder.newPage();
    await page.goto(`${stack.appOrigin}/inbox`);
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Review" })
      .click();
    await page.getByRole("heading", { level: 1, name: "Review" }).waitFor();
    const rows = queue(page).getByRole("link");
    await rows.first().waitFor();
    const names = await rows.allTextContents();
    expect(names.some((name) => name.includes("Arjun Mehta"))).toBe(true);
    // The people the demo sequence enrolled were approved already.
    expect(names.some((name) => name.includes("Daniel Okafor"))).toBe(false);
    await openProspect(page, "Arjun Mehta");
    await prospect(page).getByRole("heading", { level: 2, name: "Lumen Works" }).waitFor();
    await prospect(page).getByRole("link", { name: "Evidence 1" }).waitFor();
    await prospect(page)
      .getByText("Every claim about Lumen Works matches a saved source")
      .waitFor();
    await page.close();
  });

  for (const theme of ["light", "dark"] as const)
    for (const width of [375, 1280])
      it(`CL-UI-05 CL-UI-06 the review screens pass axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        const page = await founder.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await openReview(stack, page);
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await openProspect(page, "James Holt");
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await prospect(page).getByRole("button", { name: "Edit draft" }).click();
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await openDemoPersona(stack, page);
        await page
          .getByRole("region", { name: "Check 7 sample companies" })
          .getByText("Raise the fit threshold to 67")
          .waitFor();
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await page.close();
      });

  it("AC-F041-1 a prospect rejected with a reason leaves the queue", async () => {
    const page = await founder.newPage();
    await openReview(stack, page);
    await openProspect(page, "Ana Silva");
    await prospect(page).getByRole("combobox", { name: "Reason for rejecting" }).click();
    await page.getByRole("option", { name: "Reject: wrong person" }).click();
    await page.getByText("Rejected Copperleaf Digital").waitFor();
    await page.reload();
    await queue(page).getByRole("link").first().waitFor();
    expect(await queue(page).getByRole("link").filter({ hasText: "Ana Silva" }).count()).toBe(0);
    await page.close();
  });

  it("AC-F041-1 AC-F041-3 an edited first email is approved and the prospect enrolled", async () => {
    const page = await founder.newPage();
    await writeResearchedSequence(page);
    await openReview(stack, page);
    await openProspect(page, "Arjun Mehta");
    await prospect(page).getByRole("button", { name: "Edit draft" }).click();
    await prospect(page)
      .getByRole("textbox", { name: "Ask" })
      .fill("Worth a short call this week?");
    await prospect(page).getByRole("button", { name: "Approve and enrol" }).click();
    const dialog = page.getByRole("dialog", { name: "Approve and enrol Arjun Mehta" });
    await dialog.locator("label.ce-check", { hasText: "Researched first email" }).click();
    await dialog.getByRole("textbox", { name: "Prospect's time zone" }).fill("Asia/Kolkata");
    await dialog.getByRole("button", { name: "Approve and enrol" }).click();
    await page.getByText("Enrolled Arjun Mehta").waitFor();
    await prospect(page).getByText("Approved with your edits and enrolled").waitFor();
    await page.close();
  });
});

describe("calibration", () => {
  it("AC-F041-2 the persona screen shows the sample, takes a mark and suggests a change", async () => {
    const page = await founder.newPage();
    await openDemoPersona(stack, page);
    const panel = page.getByRole("region", { name: "Check 7 sample companies" });
    await panel.getByText("5 of 7 rated").waitFor();
    await panel.getByText("Raise the fit threshold to 67").waitFor();
    await panel
      .getByRole("group", { name: "Your call on Harbor & Pine Creative" })
      .getByRole("button", { name: "Fit", exact: true })
      .click();
    await panel.getByText("6 of 7 rated").waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await page.close();
  });
});
