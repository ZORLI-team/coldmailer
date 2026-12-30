/**
 * No sideways overflow on any screen (UI-24): every app screen, with the
 * demo seeded, at 375, 834 and 1280 px in Chromium, against the real API
 * Worker, the App Worker and the fake BuildBase. A screen fails when the
 * page scrolls sideways or when a table's content is wider than its wrapper
 * (the wrapper would scroll, cutting columns off at that width).
 */
import { chromium, type Browser, type BrowserContext, type Page } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { scrollsSideways } from "./browser.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { RESPONSIVE_WIDTHS } from "./responsive-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

const HEIGHT = 900;
const SCREENS = [
  "/home",
  "/inbox",
  "/review",
  "/campaigns",
  "/campaigns/new",
  "/campaigns/do-not-contact",
  "/companies",
  "/companies/import",
  "/people",
  "/offers",
  "/offers/new",
  "/personas",
  "/personas/new",
  "/sequences",
  "/sequences/new",
  "/mailboxes",
  "/mailboxes/connect",
  "/mailboxes/domains",
  "/schedule",
  "/results",
  "/results/threads",
  "/tasks",
  "/tasks?view=board",
  "/tasks?tab=agents",
  "/settings",
  "/settings/booking",
  "/settings/connect-agent",
  "/settings/contact-finding",
  "/settings/auto-approval",
  "/settings/deployment",
  "/settings/developers",
  "/settings/events",
  "/settings/goals",
  "/settings/goals/new",
  "/settings/goals/mention",
  "/settings/provider-apps",
  "/settings/task-rules",
  "/settings/task-rules/new",
  "/settings/task-types",
  "/settings/task-types/new",
  "/settings/tracking-domains",
  "/404",
];
/** List screens whose first item opens a screen of its own. */
const DETAILS = ["campaigns", "companies", "offers", "personas", "sequences"];

const TABS: Readonly<Record<string, readonly string[]>> = {
  campaigns: ["emails", "contacts", "settings"],
  personas: ["fits", "signals", "versions"],
};

let stack: Stack;
let browser: Browser;

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  const setup = await browser.newContext();
  await finishSetup(stack, await setup.newPage());
  await setup.close();
  seedDemoDatabase(stack);
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

/**
 * The founder in a browser of their own. Opening every screen makes about 450
 * requests, faster than a person would, and one sign-in may make
 * API_RATE_LIMIT_REQUESTS a minute, so each width signs in for itself.
 */
async function signedIn(): Promise<BrowserContext> {
  // Hours from UTC and from the prospects, so every time that names whose it is shows (CR-238).
  const context = await browser.newContext({ timezoneId: "Asia/Kolkata" });
  const page = await context.newPage();
  await page.goto(`${stack.appOrigin}/settings`);
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await page.waitForURL(`${stack.appOrigin}/settings`);
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  await page.close();
  return context;
}

/** Waits for the screen's title and for its loading placeholders to go. */
async function settle(page: Page): Promise<void> {
  await page.getByRole("heading", { level: 1 }).first().waitFor();
  await page.waitForFunction(() => document.querySelector('[data-slot="skeleton"]') === null);
  await page.evaluate(() => document.fonts.ready);
}

/** Table wrappers whose content is wider than the wrapper, by their table's name. */
function overflowingTables(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-slot="table-container"]')]
      .filter((wrap) => wrap.offsetParent !== null && wrap.scrollWidth > wrap.clientWidth + 1)
      .map((wrap) => {
        const caption = wrap.querySelector("caption")?.textContent ?? "";
        return `${caption.trim() || "table"}: ${String(wrap.scrollWidth)} > ${String(wrap.clientWidth)}`;
      }),
  );
}

async function problemsAt(page: Page, path: string): Promise<string[]> {
  const found = (await overflowingTables(page)).map((table) => `${path} ${table}`);
  if (await scrollsSideways(page)) found.push(`${path} page scrolls sideways`);
  return found;
}

/** The address of the first item a list screen links to, e.g. /offers/off_1. */
async function firstDetail(page: Page, section: string): Promise<string> {
  await page.goto(`${stack.appOrigin}/${section}`);
  await settle(page);
  const href = await page.evaluate((name) => {
    const pattern = new RegExp(`^/${name}/(?!new$|import$|do-not-contact$)[^/?#]+$`);
    const links = [...document.querySelectorAll<HTMLAnchorElement>("main a[href]")];
    return links.map((link) => link.getAttribute("href") ?? "").find((at) => pattern.test(at));
  }, section);
  if (href === undefined) throw new Error(`no ${section} item to open`);
  return href;
}

describe("no sideways overflow", () => {
  for (const width of RESPONSIVE_WIDTHS)
    it(`UI-24 CL-UI-05 no screen scrolls sideways, in the page or a table, at ${String(width)}px`, async () => {
      const founder = await signedIn();
      const page = await founder.newPage();
      await page.setViewportSize({ width, height: HEIGHT });
      const problems: string[] = [];
      const details: string[] = [];
      for (const section of DETAILS) details.push(await firstDetail(page, section));
      // The parts behind a campaign's and a persona's tabs (CR-153).
      const tabs = details.flatMap((at) =>
        (TABS[at.split("/")[1] ?? ""] ?? []).map((tab) => `${at}?tab=${tab}`),
      );
      for (const path of [...SCREENS, ...details, ...tabs]) {
        await page.goto(`${stack.appOrigin}${path}`);
        await settle(page);
        problems.push(...(await problemsAt(page, path)));
      }
      await founder.close();
      expect(problems).toEqual([]);
    }, 600_000);
});
