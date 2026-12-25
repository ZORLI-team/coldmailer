/**
 * The redesigned shell in Chromium (T-090, CR-114): against the real API
 * Worker, the App Worker and the fake BuildBase, with the demo seeded. At
 * 1280 px the 224 px navigation, at 834 px (a touch screen) the 72 px icon rail, at 375 px
 * the top bar, five bottom tabs and the menu sheet with Pause all sending
 * first; page padding and titles follow the redesign's rules; every shape
 * passes axe with no sideways scroll in both themes; Pause all sending stops
 * the workspace's sending and resumes it. Nothing outside localhost is reached.
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { touchBelowDesktop } from "./targets.ts";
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
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

async function open(width: number, path: string, heading: string, theme = "light"): Promise<Page> {
  const page = await founder.newPage();
  await page.setViewportSize({ width, height: 900 });
  await touchBelowDesktop(page, width);
  await page.addInitScript((choice) => {
    window.localStorage.setItem("ce-theme", choice);
  }, theme);
  await page.goto(`${stack.appOrigin}${path}`);
  await page.getByRole("heading", { level: 1, name: heading }).waitFor();
  await page.getByRole("button", { name: /Switch workspace/ }).waitFor();
  return page;
}

/** Width of an element, and its computed style values by name. */
function measure(page: Page, selector: string, properties: string[]) {
  return page
    .locator(selector)
    .first()
    .evaluate((element, names) => {
      const style = getComputedStyle(element);
      return {
        width: Math.round(element.getBoundingClientRect().width),
        ...Object.fromEntries(names.map((name) => [name, style.getPropertyValue(name)])),
      };
    }, properties) as Promise<Record<string, string | number>>;
}

/** How far an element's top edge is from the window's. */
const topOf = async (page: Page, selector: string) =>
  Math.round((await page.locator(selector).first().boundingBox())?.y ?? Number.NaN);

describe("the shell's three shapes", () => {
  it("T-090 CR-135 a desktop has the 224 px navigation, 24 px page sides and 22/28 titles", async () => {
    const page = await open(1280, "/campaigns", "Campaigns");
    expect((await measure(page, ".ce-app__side", [])).width).toBe(224);
    expect(await measure(page, ".ce-app-page", ["padding-left"])).toMatchObject({
      "padding-left": "24px",
    });
    // CR-205: the title bar starts at the window's top edge, with nothing over it.
    expect(await topOf(page, ".ce-app-page-head")).toBe(0);
    expect(await measure(page, "h1", ["font-size", "line-height"])).toMatchObject({
      "font-size": "22px",
      "line-height": "28px",
    });
    await page.getByRole("link", { name: "Connect an agent" }).waitFor();
    await page.getByRole("button", { name: "Pause all sending" }).waitFor();
    expect(await page.getByRole("button", { name: "More" }).count()).toBe(0);
    await page.close();
  });

  it("T-090 CR-135 a tablet has the 72 px icon rail with a label on hover, and 20 px page sides", async () => {
    const page = await open(834, "/campaigns", "Campaigns");
    expect((await measure(page, ".ce-app__side", [])).width).toBe(72);
    expect(await measure(page, ".ce-app-page", ["padding-left"])).toMatchObject({
      "padding-left": "20px",
    });
    expect(await measure(page, "h1", ["font-size"])).toMatchObject({ "font-size": "22px" });
    const review = page.getByRole("navigation", { name: "Main" }).getByRole("link", {
      name: "Review",
    });
    const label = review.locator(".ce-nav-item__label");
    expect(await label.evaluate((element) => getComputedStyle(element).clipPath)).toContain(
      "inset",
    );
    await review.hover();
    expect(await label.evaluate((element) => getComputedStyle(element).clipPath)).toBe("none");
    await review.click();
    await page.getByRole("heading", { level: 1, name: "Review" }).waitFor();
    await page.close();
  });

  it("CR-155 a short tablet screen scrolls the rail to its last control, and a scrolled label stands beside its icon", async () => {
    const page = await open(1024, "/campaigns", "Campaigns");
    await page.setViewportSize({ width: 1024, height: 600 });
    const pause = page.getByRole("button", { name: "Pause all sending" });
    await pause.scrollIntoViewIfNeeded();
    const last = page.getByRole("link", { name: "Settings and billing" });
    await last.scrollIntoViewIfNeeded();
    await last.hover();
    const label = last.locator(".ce-nav-item__label");
    expect(await label.evaluate((element) => getComputedStyle(element).clipPath)).toBe("none");
    const [icon, words] = [await last.boundingBox(), await label.boundingBox()];
    if (icon === null || words === null) throw new Error("the rail's item has no box");
    expect(icon.y + icon.height).toBeLessThanOrEqual(600);
    expect(words.x).toBeGreaterThanOrEqual(icon.x + icon.width);
    expect(Math.abs(words.y + words.height / 2 - (icon.y + icon.height / 2))).toBeLessThan(4);
    expect(await scrollsSideways(page)).toBe(false);
    await page.close();
  });

  it("T-090 a phone has a top bar, five bottom tabs of 44 px or more, 16 px sides and titles above their headings (CR-123)", async () => {
    const page = await open(375, "/campaigns", "Campaigns");
    expect(await page.locator(".ce-app__side").count()).toBe(0);
    expect(await measure(page, ".ce-app-page", ["padding-left"])).toMatchObject({
      "padding-left": "16px",
    });
    expect(await measure(page, "h1", ["font-size", "line-height"])).toMatchObject({
      "font-size": "22px",
      "line-height": "28px",
    });
    const tabs = page.getByRole("navigation", { name: "Main" });
    // Home takes the first tab in T-092 (CR-114); Results is in the menu sheet.
    expect(await tabs.getByRole("link").locator(".ce-nav-item__label").allTextContents()).toEqual([
      "Home",
      "Inbox",
      "Review",
      "Campaigns",
    ]);
    // CR-150: a tab says how much waits there.
    await tabs.getByRole("link", { name: /^Inbox \d+ to answer$/ }).waitFor();
    await tabs.getByRole("link", { name: /^Review \d+ to review$/ }).waitFor();
    for (const box of await tabs
      .locator(".ce-app-tabs__tab")
      .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect()))) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.bottom).toBeLessThanOrEqual(900);
    }
    await tabs.getByRole("link", { name: "Review" }).click();
    await page.getByRole("heading", { level: 1, name: "Review" }).waitFor();
    await tabs.getByRole("button", { name: "More" }).click();
    const sheet = page.getByRole("dialog", { name: "Menu" });
    const first = sheet.locator(".ce-drawer__body").locator("a, button").first();
    expect(await first.textContent()).toBe("Pause all sending");
    await sheet.getByRole("link", { name: "Mailboxes" }).click();
    await page.getByRole("heading", { level: 1, name: "Mailboxes and domains" }).waitFor();
    await sheet.waitFor({ state: "detached" });
    await page.getByRole("button", { name: "More" }).click();
    await sheet.getByRole("link", { name: "Connect an agent" }).click();
    await page.getByRole("heading", { level: 1, name: "Connect an agent" }).waitFor();
    await page.close();
  });

  for (const theme of ["light", "dark"])
    for (const width of [375, 834, 1280])
      it(`CL-UI-05 CL-UI-06 T-090 the shell passes axe with no sideways scroll at ${String(width)}px (${theme})`, async () => {
        for (const [path, heading] of [
          ["/inbox", "Inbox"],
          ["/campaigns", "Campaigns"],
          ["/schedule", "Schedule"],
          ["/settings", "Settings"],
        ] as const) {
          const page = await open(width, path, heading, theme);
          expect(await axeViolations(page), path).toEqual([]);
          expect(await scrollsSideways(page), path).toBe(false);
          if (width < 834) {
            await page.getByRole("button", { name: "More" }).click();
            await page.getByRole("dialog", { name: "Menu" }).waitFor();
            expect(await axeViolations(page), `${path} menu`).toEqual([]);
          }
          await page.close();
        }
      });
});

describe("what stays in view", () => {
  it("CR-205 a page's title and actions stay at the top while it scrolls, and the line under the title goes", async () => {
    const page = await open(1280, "/settings", "Settings");
    await page.mouse.move(700, 600);
    await page.mouse.wheel(0, 900);
    await page.waitForFunction(() => window.scrollY > 300);
    expect(await topOf(page, ".ce-app-page-head")).toBe(0);
    expect(await topOf(page, ".ce-app-page-why")).toBeLessThan(0);
    expect(await topOf(page, ".ce-app-nav__top")).toBeGreaterThanOrEqual(0);
    await page.close();
  });

  it("CR-205 a list fills the window and scrolls under its column headings, not the page", async () => {
    const page = await open(1280, "/companies", "Companies");
    await page.getByRole("table").first().waitFor();
    const fits = await page.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight,
    );
    expect(fits).toBe(true);
    await page.close();
  });

  it("CR-205 on a low window the sections scroll, and Pause all sending and the account stay", async () => {
    const page = await open(1280, "/campaigns", "Campaigns");
    await page.setViewportSize({ width: 1280, height: 560 });
    const pause = page.getByRole("button", { name: "Pause all sending" });
    const before = (await pause.boundingBox())?.y;
    await page.getByRole("link", { name: "Settings and billing" }).scrollIntoViewIfNeeded();
    const box = await pause.boundingBox();
    expect(box?.y).toBe(before);
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(560);
    await page.close();
  });

  it("CR-206 a screen reader's table under a chart does not make the page longer", async () => {
    const page = await open(1280, "/results?days=90", "Results");
    await page.getByRole("figure").first().waitFor();
    const below = await page.evaluate(() => {
      const end = document.querySelector("main")?.lastElementChild?.getBoundingClientRect().bottom;
      return document.documentElement.scrollHeight - ((end ?? 0) + window.scrollY);
    });
    expect(below).toBeLessThan(100);
    await page.close();
  });
});

describe("Pause all sending", () => {
  it("T-090 CR-123 FLOW-3 pauses all of the workspace's sending after a confirmation, then resumes it", async () => {
    const page = await open(375, "/campaigns", "Campaigns");
    const menu = page.getByRole("dialog", { name: "Menu" });
    await page.getByRole("button", { name: "More" }).click();
    await menu.getByRole("button", { name: "Pause all sending" }).click();
    const confirm = page.getByRole("dialog", { name: "Pause all sending?" });
    await confirm.getByRole("button", { name: "Pause all" }).click();
    await page.getByText("All sending is paused. Nothing leaves until you resume.").waitFor();
    // The server holds the stop: a fresh load still offers to resume.
    await page.reload();
    await page.getByRole("button", { name: "More" }).click();
    await menu.getByRole("button", { name: "Resume sending" }).click();
    await page
      .getByRole("dialog", { name: "Resume sending?" })
      .getByRole("button", { name: "Resume" })
      .click();
    await page.getByText("Sending resumed.").waitFor();
    await menu.getByRole("button", { name: "Pause all sending" }).waitFor();
    await page.close();
  });
});
