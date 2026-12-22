/**
 * CR-158 in Chromium against the real API Worker and the fake BuildBase,
 * with the demo seeded: Cal.com is connected on the screen, a booking signed
 * as Cal.com signs it marks the meeting on the company's page, and a
 * cancellation takes it back. The screen passes axe at 375 and 1280 px in
 * both themes without scrolling sideways. Cal.com is never reached. (The
 * demo's results are written directly, for enrolments of their own, so the
 * count of meetings is checked in the API's results/meetings.test.ts.)
 */
import { chromium, type Browser, type BrowserContext } from "playwright";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  calcomDelivers,
  connectCalcom,
  openBooking,
  priyaBooks,
  type Calcom,
} from "./booking-shots.ts";
import { axeViolations, scrollsSideways } from "./browser.ts";
import { openCopperleaf } from "./companies-shots.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

let stack: Stack;
let browser: Browser;
let admin: BrowserContext;
let calcom: Calcom;

beforeAll(async () => {
  stack = await startStack();
  browser = await chromium.launch();
  admin = await browser.newContext();
  const page = await admin.newPage();
  await finishSetup(stack, page);
  await page.close();
  seedDemoDatabase(stack);
});

afterAll(async () => {
  await browser.close();
  await stack.close();
});

describe("booked meetings in the browser", () => {
  it("CR-158 a booking signed as Cal.com signs it shows on the connection, the company and its timeline", async () => {
    const page = await admin.newPage();
    calcom = await connectCalcom(stack, page);
    expect(calcom.url).toContain(`${stack.apiOrigin}/v1/webhooks/bookings/`);
    await page.getByRole("button", { name: "I have added it" }).click();
    await page.getByText("Nothing received yet").waitFor();
    expect(await priyaBooks({ ...calcom, secret: "another secret" })).toBe(401);
    expect(await priyaBooks(calcom)).toBe(200);
    await openBooking(stack, page);
    await page.getByText(/^Last heard from/).waitFor();
    await openCopperleaf(stack, page);
    await page.getByText(/^Meeting booked for/).waitFor();
    await page.getByText(/^Priya Raman booked a meeting for/).waitFor();
    await page.close();
  });

  it("CR-158 a cancellation takes the meeting back", async () => {
    const page = await admin.newPage();
    expect(await calcomDelivers(calcom, "BOOKING_CANCELLED", { uid: "demo-booking" })).toBe(200);
    await openCopperleaf(stack, page);
    await page.getByText("The meeting Priya Raman booked was cancelled").waitFor();
    expect(await page.getByText(/^Meeting booked for/).count()).toBe(0);
    await page.close();
  });

  it("CL-UI-05 CL-UI-06 the screen passes axe in both themes at 375 and 1280 px, without sideways scroll", async () => {
    for (const theme of ["light", "dark"])
      for (const width of [375, 1280]) {
        const page = await admin.newPage();
        await page.setViewportSize({ width, height: 900 });
        await page.addInitScript((choice) => {
          window.localStorage.setItem("ce-theme", choice);
        }, theme);
        await connectCalcom(stack, page, `${theme} ${String(width)}`);
        const label = `${theme} ${String(width)}`;
        expect(await axeViolations(page), label).toEqual([]);
        expect(await scrollsSideways(page), label).toBe(false);
        await page.close();
      }
  });
});
