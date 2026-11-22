/**
 * CR-117: a stale BuildBase client secret (rotated in the console after
 * setup) must not loop the browser through BuildBase's sign-in. In Chromium
 * against the real API Worker, the App Worker and the fake BuildBase: after
 * setup, the fake's client secret changes; signing in then lands on the
 * sign-in page with the refusal explained and the recovery link, and no
 * further sign-in starts until the person presses Try again.
 */
import { chromium, type Browser } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

/** Long enough for a looping page to have gone round BuildBase again. */
const SETTLE_MS = 3000;

let stack: Stack;
let browser: Browser;

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  const founder = await browser.newContext();
  const page = await founder.newPage();
  await finishSetup(stack, page);
  await founder.close();
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("a rotated client secret", () => {
  it("CR-117 shows why sign-in failed and never goes back to BuildBase by itself", async () => {
    const { config } = stack.buildbase;
    const saved = config.clientSecret;
    config.clientSecret = "rotated-in-the-console-e2e";
    try {
      const context = await browser.newContext();
      const page = await context.newPage();
      await page.goto(`${stack.appOrigin}/sign-in`);
      await page.getByRole("button", { name: "Continue to sign in" }).click();
      const alert = page.getByRole("alert");
      await alert.getByText("This instance's sign-in client is refused.").waitFor();
      expect(
        await alert.getByRole("link", { name: "Open setup recovery" }).getAttribute("href"),
      ).toBe("/setup?recover=1");
      const started = stack.buildbase.requestsTo("/api/v1/auth/request").length;
      const exchanges = stack.buildbase.requestsTo("/api/v1/auth/token").length;
      await page.waitForTimeout(SETTLE_MS);
      expect(stack.buildbase.requestsTo("/api/v1/auth/request")).toHaveLength(started);
      expect(stack.buildbase.requestsTo("/api/v1/auth/token")).toHaveLength(exchanges);
      expect(new URL(page.url()).pathname).toBe("/sign-in");
      // Only the button starts another sign-in.
      await page.getByRole("button", { name: "Try again" }).click();
      await alert.getByText("This instance's sign-in client is refused.").waitFor();
      expect(stack.buildbase.requestsTo("/api/v1/auth/request")).toHaveLength(started + 1);
      await context.close();
    } finally {
      config.clientSecret = saved;
    }
  });
});
