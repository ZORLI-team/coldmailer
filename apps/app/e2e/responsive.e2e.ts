/**
 * The inbox and the campaigns list in the redesign's three shapes in
 * Chromium (T-094, CR-114; boards Inbox, TabletInbox, MobileInbox,
 * MobileThread, Campaigns and MobileCampaigns): against the real API Worker,
 * the App Worker and the fake BuildBase, with the demo seeded. On a phone
 * the inbox's list shows its first conversation in the first screen, the
 * thread is its own screen with a way back and an approve bar at the bottom
 * (the tab bar hides there, CR-118); on a tablet the list and thread sit side by side with the context in
 * a sheet; on a desktop all three panes show. The campaigns list is stacked
 * rows on a phone, the key columns on a tablet and every column on a
 * desktop. Each screen passes axe with no sideways scroll at 375, 834 and
 * 1280 px in both themes, with 44 px targets below 1200 px. Nothing is
 * approved or sent: no approve request leaves the browser.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { openDemoCampaign } from "./campaigns-shots.ts";
import { openReview } from "./review-shots.ts";
import { RESPONSIVE_WIDTHS } from "./responsive-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";
import { TARGETS, touchBelowDesktop } from "./targets.ts";

const THEMES = ["light", "dark"] as const;
const HEIGHT = 900;
const DESKTOP = 1200;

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

async function sized(width: number, theme: (typeof THEMES)[number] = "light"): Promise<Page> {
  const page = await founder.newPage();
  await page.setViewportSize({ width, height: HEIGHT });
  await touchBelowDesktop(page, width);
  await page.addInitScript((choice) => {
    window.localStorage.setItem("ce-theme", choice);
  }, theme);
  // Nothing in these checks approves a reply: fail loudly if anything tries.
  await page.route(/\/v1\/drafts\/[^/]+\/approve$/, (route) => route.abort());
  return page;
}

const conversations = (page: Page) => page.getByRole("region", { name: "Conversations" });
const row = (page: Page, text: string) =>
  conversations(page).getByRole("link").filter({ hasText: text });

async function openInbox(page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/inbox`);
  await row(page, "Priya Raman").waitFor();
}

async function openPriya(page: Page): Promise<void> {
  await openInbox(page);
  await row(page, "Priya Raman").click();
  await page.getByRole("form", { name: "Reply" }).waitFor();
  await page.getByText(/This is timely/).waitFor();
}

/** Visible controls in `scopes` under the target size (44 px on touch, 24 px with a mouse). */
function smallTargets(page: Page, scopes: readonly string[]): Promise<string[]> {
  return page.evaluate(
    ({ touch, fine, scopes: within }) => {
      const min = matchMedia("(pointer: coarse)").matches ? touch : fine;
      const selector = within
        .flatMap((scope) => [
          `${scope} button`,
          `${scope} a`,
          `${scope} summary`,
          `${scope} input:not([type="radio"], [type="checkbox"])`,
        ])
        .join(", ");
      return [...document.querySelectorAll<HTMLElement>(selector)]
        .filter((control) => control.offsetParent !== null)
        .filter((control) => control.getBoundingClientRect().height < min)
        .map((control) => `${control.tagName} ${control.textContent}`.trim());
    },
    { ...TARGETS, scopes },
  );
}

async function box(page: Page, selector: string) {
  const found = await page.locator(selector).first().boundingBox();
  if (found === null) throw new Error(`${selector} is not on screen`);
  return found;
}

describe("the inbox in three shapes", () => {
  it("AC-F028-1 AC-F030-2 T-094 CR-118 on a phone the list shows mail first, the thread is its own screen with a way back, and its approve bar has the bottom of the screen", async () => {
    const page = await sized(375);
    await openInbox(page);
    // One title row and one row of pills before the first conversation.
    expect((await box(page, ".ce-inbox__list .ce-row")).y).toBeLessThan(HEIGHT / 3);
    const pills = conversations(page).getByRole("group", { name: "Show" });
    expect(await pills.evaluate((group) => getComputedStyle(group).flexWrap)).toBe("nowrap");
    expect(await conversations(page).getByRole("radiogroup").count()).toBe(0);

    await conversations(page).getByRole("button", { name: "Filters" }).click();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await sheet.locator("label", { hasText: "My inbox" }).click();
    await page.waitForURL(/view=mine/);
    await sheet.getByRole("button", { name: "Show conversations" }).click();
    await conversations(page).getByRole("button", { name: "Filters, 1 on" }).waitFor();
    await page.goto(`${stack.appOrigin}/inbox`);

    await row(page, "Priya Raman").click();
    await page.getByRole("form", { name: "Reply" }).waitFor();
    expect(await conversations(page).isVisible()).toBe(false);
    const bar = page.getByRole("group", { name: "Reply actions" });
    await bar.getByRole("button", { name: "Approve and send" }).waitFor();
    const barBox = await bar.boundingBox();
    if (barBox === null) throw new Error("the approve bar is not on screen");
    // The thread screen hides the tab bar (CR-118): the approve bar has the bottom.
    expect(await page.locator(".ce-app-tabs").count()).toBe(0);
    expect(barBox.y + barBox.height).toBeLessThanOrEqual(HEIGHT + 1);
    expect(barBox.y + barBox.height).toBeGreaterThan(HEIGHT - barBox.height);
    await page.getByRole("link", { name: "Back to conversations" }).click();
    await row(page, "Priya Raman").waitFor();
    await page.locator(".ce-app-tabs").waitFor();
    expect(new URL(page.url()).searchParams.get("thread")).toBeNull();
    await page.close();
  });

  it("AC-F028-1 T-094 on a tablet the list and thread sit side by side, the context in a sheet; on a desktop three panes", async () => {
    const tablet = await sized(834);
    await openPriya(tablet);
    const list = await box(tablet, ".ce-inbox__list");
    const thread = await box(tablet, ".ce-inbox__thread");
    expect(thread.x).toBeGreaterThanOrEqual(list.x + list.width - 1);
    expect(await tablet.locator(".ce-inbox__context").isVisible()).toBe(false);
    await tablet.getByRole("button", { name: "Company details" }).click();
    await tablet
      .getByRole("dialog", { name: "Company" })
      .getByRole("heading", { name: "Copperleaf Digital" })
      .waitFor();
    await tablet.close();

    const desktop = await sized(1280);
    await openPriya(desktop);
    const panes = await Promise.all(
      [".ce-inbox__list", ".ce-inbox__thread", ".ce-inbox__context"].map((pane) =>
        box(desktop, pane),
      ),
    );
    expect(panes.map((pane) => pane.y)).toEqual([panes[0]?.y, panes[0]?.y, panes[0]?.y]);
    expect(await desktop.getByRole("button", { name: "Company details" }).isVisible()).toBe(false);
    await desktop.close();
  });

  for (const theme of THEMES)
    for (const width of RESPONSIVE_WIDTHS)
      it(`CL-UI-05 CL-UI-06 T-094 the list, filters, thread and its actions pass axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        const page = await sized(width, theme);
        const check = async (name: string) => {
          expect(await axeViolations(page), name).toEqual([]);
          expect(await scrollsSideways(page), name).toBe(false);
          if (width < DESKTOP)
            expect(
              await smallTargets(page, [".ce-inbox", ".ce-drawer__body", ".ce-menu"]),
              name,
            ).toEqual([]);
        };
        await openInbox(page);
        await check("list");
        if (width < DESKTOP) {
          await conversations(page).getByRole("button", { name: "Filters" }).click();
          await page.getByRole("dialog", { name: "Filters" }).getByRole("radio").first().waitFor();
          await check("filters");
          await page.keyboard.press("Escape");
        }
        await row(page, "Priya Raman").click();
        await page.getByRole("form", { name: "Reply" }).waitFor();
        await page.getByText(/This is timely/).waitFor();
        await check("thread");
        if (width < DESKTOP) {
          await page.getByRole("button", { name: "More actions" }).click();
          await page.getByRole("menuitem", { name: "Make it shorter" }).waitFor();
          await check("more actions");
          await page.keyboard.press("Escape");
        }
        await page.close();
      });
});

describe("review in three shapes", () => {
  it("AC-F041-1 CR-118 on a tablet the queue and the open prospect sit side by side, as in the inbox; on a phone the prospect replaces the queue", async () => {
    const tablet = await sized(834);
    await openReview(stack, tablet);
    await tablet
      .getByRole("region", { name: "Prospect" })
      .getByText(/^Subject: /)
      .waitFor();
    const queue = await box(tablet, ".ce-review__list");
    const prospect = await box(tablet, ".ce-review__detail");
    expect(prospect.x).toBeGreaterThanOrEqual(queue.x + queue.width - 1);
    expect(prospect.y).toBe(queue.y);
    await tablet.close();

    const phone = await sized(375);
    await openReview(stack, phone);
    expect(await phone.getByRole("region", { name: "Prospect" }).isVisible()).toBe(false);
    await phone
      .getByRole("region", { name: "Waiting for review" })
      .getByRole("link")
      .first()
      .click();
    await phone
      .getByRole("region", { name: "Prospect" })
      .getByText(/^Subject: /)
      .waitFor();
    expect(await phone.getByRole("region", { name: "Waiting for review" }).isVisible()).toBe(false);
    // Footnote marks sit inside the email's sentences (WCAG 2.5.8's inline exception).
    const small = await smallTargets(phone, [".ce-review"]);
    expect(small.filter((target) => !/^A \d+$/.test(target))).toEqual([]);
    await phone.close();
  });
});

describe("the campaigns list in three shapes", () => {
  it("AC-F042-1 T-094 stacked rows on a phone, the key columns on a tablet, every column on a desktop", async () => {
    const phone = await sized(375);
    await phone.goto(`${stack.appOrigin}/campaigns`);
    const cards = phone.getByRole("list", { name: "Campaigns" });
    await cards.getByRole("link", { name: "Agency finance leads" }).waitFor();
    expect(await phone.getByRole("table").count()).toBe(0);
    await cards.getByText("Running").waitFor();
    await phone.getByText("1 campaign is sending").waitFor();
    await phone.close();

    const columns = async (width: number) => {
      const page = await sized(width);
      await page.goto(`${stack.appOrigin}/campaigns`);
      const table = page.getByRole("table", { name: "Campaigns, newest first" });
      await table.getByRole("link", { name: "Agency finance leads" }).waitFor();
      const heads = await table.getByRole("columnheader").allTextContents();
      await page.close();
      return heads;
    };
    expect(await columns(834)).toEqual([
      "Campaign",
      "Status",
      "Sent, 30 days",
      "Replies, 30 days",
      "Launched",
      "Action",
    ]);
    expect(await columns(1280)).toEqual([
      "Campaign",
      "Status",
      "Offer and persona",
      "Sequence",
      "Sent, 30 days",
      "Replies, 30 days",
      "Launched",
      "Action",
    ]);
  });

  for (const theme of THEMES)
    for (const width of RESPONSIVE_WIDTHS)
      it(`CL-UI-05 CL-UI-06 T-094 the campaigns list, a campaign and review pass axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        const page = await sized(width, theme);
        await page.goto(`${stack.appOrigin}/campaigns`);
        await page.getByRole("link", { name: "Agency finance leads" }).waitFor();
        expect(await axeViolations(page), "list").toEqual([]);
        expect(await scrollsSideways(page), "list").toBe(false);
        if (width < DESKTOP) expect(await smallTargets(page, [".ce-campaigns"])).toEqual([]);
        await openDemoCampaign(stack, page);
        expect(await axeViolations(page), "campaign").toEqual([]);
        expect(await scrollsSideways(page), "campaign").toBe(false);
        await openReview(stack, page);
        expect(await axeViolations(page), "review").toEqual([]);
        expect(await scrollsSideways(page), "review").toBe(false);
        await page.close();
      });
});
