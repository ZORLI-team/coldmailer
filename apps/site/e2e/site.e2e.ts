/**
 * Browser checks of the built site in Chromium, served from dist/ the way
 * Workers static assets serve it: every page passes axe with no sideways
 * scroll in light and dark at 375 and 1280 px, and nothing is requested from
 * another host (AC-F054-3).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chromium, type Browser, type Page } from "playwright";
import { axeViolations, scrollsSideways, showAllImages } from "./browser.ts";
import { SITE_PAGES } from "./pages.ts";
import { serveSite, type SiteServer } from "./static-server.ts";

const THEMES = ["light", "dark"] as const;
const WIDTHS = [375, 1280];
const HEIGHT = 900;

let site: SiteServer;
let browser: Browser;

beforeAll(async () => {
  site = await serveSite();
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
  await site.close();
});

/** Opens `path` and records every request that leaves the site's origin. */
async function open(
  path: string,
  theme: (typeof THEMES)[number],
  width: number,
): Promise<{ page: Page; outside: string[]; status: number | undefined }> {
  const page = await browser.newPage({ viewport: { width, height: HEIGHT }, colorScheme: theme });
  const outside: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (!url.startsWith(site.origin) && !url.startsWith("data:")) outside.push(url);
  });
  const response = await page.goto(`${site.origin}${path}`, { waitUntil: "networkidle" });
  await showAllImages(page);
  return { page, outside, status: response?.status() };
}

describe("the site in a browser", () => {
  for (const theme of THEMES) {
    for (const width of WIDTHS) {
      it(`AC-F054-3 CL-UI-05 CL-UI-06 every page passes axe, fits ${width}px and loads nothing from outside (${theme})`, async () => {
        for (const { name, path } of SITE_PAGES) {
          const { page, outside, status } = await open(path, theme, width);
          expect(status, name).toBe(name === "not-found" ? 404 : 200);
          expect(await page.getAttribute("html", "data-theme"), name).toBe(theme);
          expect(outside, name).toEqual([]);
          expect(await scrollsSideways(page), name).toBe(false);
          expect(await axeViolations(page), name).toEqual([]);
          await page.close();
        }
      });
    }
  }

  it("AC-F054-1 sets the landing page in @ce/ui's fonts and tokens", async () => {
    const { page } = await open("/", "light", 1280);
    const heading = await page.evaluate(() => {
      const h1 = document.querySelector("h1");
      return h1 ? getComputedStyle(h1).fontFamily : "";
    });
    expect(heading).toContain("Hanken Grotesk");
    expect(await page.evaluate(() => document.fonts.check('16px "Hanken Grotesk"'))).toBe(true);
    const ground = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue("--surface-page").trim(),
    );
    expect(ground).not.toBe("");
    await page.close();
  });

  it("CL-UI-05 the phone menu opens from the keyboard and lists the docs", async () => {
    const { page } = await open("/", "light", 375);
    await page.locator("summary[aria-label='Open menu']").focus();
    await page.keyboard.press("Enter");
    const menu = page.getByRole("navigation", { name: "Menu" });
    await expect(menu.getByRole("link", { name: "Docs" }).isVisible()).resolves.toBe(true);
    await page.close();
  });

  it("keeps the theme a visitor picks in the docs when they go back to the landing page", async () => {
    const { page } = await open("/docs/", "light", 1280);
    await page.evaluate(() => {
      localStorage.setItem("starlight-theme", "dark");
    });
    await page.goto(`${site.origin}/`);
    expect(await page.getAttribute("html", "data-theme")).toBe("dark");
    await page.close();
  });
});
