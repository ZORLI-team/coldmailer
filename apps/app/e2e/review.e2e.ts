/**
 * The review screens in Chromium (T-052; F-041): against the real API
 * Worker, the App Worker and the fake BuildBase, with the demo seeded (the
 * people its sequence enrolled already approved), the signed-in founder
 * follows Review to the queue, reads a prospect's footnoted first email,
 * rejects one with a reason, and approves and enrols another with an edit
 * into the demo campaign (T-053: its sequence uses the angle's parts); on the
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
import { openGroup, openProspect, openReview } from "./review-shots.ts";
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

const queue = (page: Page) => page.getByRole("region", { name: "Waiting for review" });
const prospect = (page: Page) => page.getByRole("region", { name: "Prospect" });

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
        await openGroup(stack, page);
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await openDemoPersona(stack, page);
        await page
          .getByRole("region", { name: "Check 7 sample companies" })
          .getByText("Skip companies that mention Web design")
          .waitFor();
        expect(await axeViolations(page)).toEqual([]);
        expect(await scrollsSideways(page)).toBe(false);
        await page.close();
      });

  it("AC-F041-1 CR-123 UI-11 a prospect rejected with a reason leaves the queue; Undo brings it back first", async () => {
    const page = await founder.newPage();
    await openReview(stack, page);
    await openProspect(page, "Ana Silva");
    const reject = async () => {
      await prospect(page).getByRole("button", { name: "Reject" }).click();
      await page.getByRole("menuitem", { name: "Wrong person" }).click();
      await page.getByText("Rejected Copperleaf Digital").waitFor();
    };
    await reject();
    await page.getByRole("button", { name: "Undo" }).click();
    await page.getByText("Copperleaf Digital is back in the queue").waitFor();
    // The next email had opened (CR-237); the one brought back is in the list again.
    await openProspect(page, "Ana Silva");
    await reject();
    await page.reload();
    await queue(page).getByRole("link").first().waitFor();
    expect(await queue(page).getByRole("link").filter({ hasText: "Ana Silva" }).count()).toBe(0);
    await page.close();
  });

  it("AC-F041-1 AC-F041-3 an edited first email is approved and the prospect enrolled in its campaign", async () => {
    const page = await founder.newPage();
    await openReview(stack, page);
    await openProspect(page, "Arjun Mehta");
    await prospect(page).getByRole("button", { name: "Edit draft" }).click();
    await prospect(page)
      .getByRole("textbox", { name: "Ask" })
      .fill("Worth a short call this week?");
    await prospect(page).getByRole("button", { name: "Approve and enrol" }).click();
    const dialog = page.getByRole("dialog", { name: "Approve and enrol Arjun Mehta" });
    // The demo campaign targets the persona; its sequence's first email is the angle's (T-053).
    await dialog.locator("label.ce-check", { hasText: "Agency finance leads" }).click();
    await pickTimeZone(
      dialog.getByRole("combobox", { name: "Prospect's time zone" }),
      "india",
      "Kolkata, India",
    );
    await dialog.getByRole("button", { name: "Approve and open next" }).click();
    await page.getByText("Enrolled Arjun Mehta").waitFor();
    // The next email took its place (CR-237); Back returns to the decided one.
    await prospect(page).getByRole("heading", { level: 2, name: "Copperleaf Digital" }).waitFor();
    await page.goBack();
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
    await panel.getByText("Skip companies that mention Web design").waitFor();
    await panel
      .getByRole("group", { name: "Your call on Harbor & Pine Creative" })
      .getByRole("button", { name: "Fit", exact: true })
      .click();
    await panel.getByText("6 of 7 rated").waitFor();
    expect(await axeViolations(page)).toEqual([]);
    await page.close();
  });
});
