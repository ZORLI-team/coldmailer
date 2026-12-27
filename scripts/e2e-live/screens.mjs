// @ts-check
/**
 * The browser half of `pnpm e2e:live` (staging.mjs): every main screen in
 * headless Chromium, signed in with the API's session cookie, with no error
 * notice, no page error and no failed API call; optionally a screenshot each.
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

// Playwright is the app's dev dependency; resolve it from there.
const appRequire = createRequire(new URL("../../apps/app/package.json", import.meta.url));
/** @type {any} */
const playwright = await import(pathToFileURL(appRequire.resolve("playwright")).href);
/** @type {typeof import("playwright").chromium} */
const chromium = playwright.chromium ?? playwright.default.chromium;

export const SESSION_COOKIE = "__Host-ce_session";
const SCREENS = [
  "/inbox",
  "/review",
  "/results",
  "/campaigns",
  "/campaigns/do-not-contact",
  "/sequences",
  "/personas",
  "/offers",
  "/companies",
  "/mailboxes",
  "/settings",
  "/settings/deployment",
  "/settings/developers",
  "/settings/tracking-domains",
  "/settings/contact-finding",
  "/settings/auto-approval",
];
const ERROR_TEXT =
  /That did not work|Something went wrong|You do not have permission|not ready yet/i;

/**
 * @param {{ api: string; app: string; session: string; shots: string;
 *   record: (name: string, ok: boolean, note?: string) => void }} options
 */
export async function screens({ api: API, app: APP, session, shots: SHOTS, record }) {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true });
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addCookies([
      {
        name: SESSION_COOKIE,
        value: session,
        url: API,
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
      },
    ]);
    // The app picks the person's first BuildBase workspace itself, the one checked before.
    for (const path of SCREENS) {
      const page = await context.newPage();
      /** @type {string[]} */
      const pageErrors = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
      /** @type {string[]} */
      const failed = [];
      page.on("response", (response) => {
        if (
          response.url().startsWith(API) &&
          response.status() >= 400 &&
          response.request().method() !== "OPTIONS"
        )
          failed.push(`${response.status()} ${new URL(response.url()).pathname}`);
      });
      await page.goto(`${APP}${path}`, { waitUntil: "networkidle" }).catch(() => undefined);
      await page.waitForTimeout(1500);
      const text = await page
        .locator("body")
        .innerText()
        .catch(() => "");
      const landed = new URL(page.url()).pathname;
      const problem = ERROR_TEXT.exec(text)?.[0];
      const ok =
        !problem &&
        pageErrors.length === 0 &&
        failed.length === 0 &&
        !landed.startsWith("/sign-in");
      const note = [
        landed !== path ? `landed on ${landed}` : "",
        problem ? `shows "${problem}"` : "",
        pageErrors[0] ? `page error: ${pageErrors[0].slice(0, 80)}` : "",
        failed.length ? `API ${failed.slice(0, 3).join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("; ");
      record(`screen ${path}`, ok, note);
      if (SHOTS)
        await page.screenshot({
          path: join(SHOTS, `${path.slice(1).replaceAll("/", "-") || "home"}.png`),
          fullPage: false,
        });
      await page.close();
    }
  } finally {
    await browser.close();
  }
}
