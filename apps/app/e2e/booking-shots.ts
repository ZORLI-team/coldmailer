/**
 * Booked meetings in the browser (CR-158, D-024), with the demo seeded:
 * Settings: booked meetings with nothing connected (`booking`), with
 * Cal.com's address and secret to paste (`booking-calcom`) and with a
 * connection that has received a booking (`booking-connected`), to
 * docs/screenshots/settings/. Also the steps the browser checks share:
 * connecting Cal.com, and a booking delivered as Cal.com signs it.
 * `pnpm screenshots` saves them with every screen; `node e2e/booking-shots.ts`
 * (from apps/app) saves these, the company with its meeting, the settings page
 * and the results, on a stack of its own. Fake values only; Cal.com is never reached.
 */
import { createHmac } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "playwright";
import { MS_PER_DAY } from "@ce/core/time";
import { openCopperleaf } from "./companies-shots.ts";
import { seedDemoDatabase } from "./demo-seed.ts";
import { openResults } from "./results-shots.ts";
import { finishSetup } from "./setup-flow.ts";
import { startStack, type Stack } from "./stack.ts";

export const PRIYA = "priya@copperleafdigital.example";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

export interface Calcom {
  readonly url: string;
  readonly secret: string;
}

export async function openBooking(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/settings/booking`);
  await page.getByRole("heading", { level: 1, name: "Booked meetings" }).waitFor();
  await page.getByRole("button", { name: "Connect Calendly" }).waitFor();
  await page.locator(".ce-skeleton").first().waitFor({ state: "detached" });
}

/** Asks for Cal.com's address and secret, and reads both off the screen. */
export async function connectCalcom(stack: Stack, page: Page, label = "Dana"): Promise<Calcom> {
  await openBooking(stack, page);
  await page.getByLabel("Whose Cal.com is it?").fill(label);
  await page.getByRole("button", { name: "Get the address and secret" }).click();
  await page.getByText("Now add it in Cal.com").waitFor();
  const value = (name: string) =>
    page.getByRole("group", { name, exact: true }).locator("code").getAttribute("title");
  return { url: (await value("Subscriber URL")) ?? "", secret: (await value("Secret")) ?? "" };
}

/** Posts a delivery as Cal.com does, signed with the connection's secret; answers its status. */
export async function calcomDelivers(
  { url, secret }: Calcom,
  triggerEvent: string,
  payload: Record<string, unknown>,
): Promise<number> {
  const body = JSON.stringify({ triggerEvent, createdAt: new Date().toISOString(), payload });
  const signature = createHmac("sha256", secret).update(body).digest("hex");
  const headers = { "Content-Type": "application/json", "X-Cal-Signature-256": signature };
  return (await fetch(url, { method: "POST", headers, body })).status;
}

/** Priya of Copperleaf Digital books a call for two days from now. */
export function priyaBooks(calcom: Calcom, uid = "demo-booking"): Promise<number> {
  return calcomDelivers(calcom, "BOOKING_CREATED", {
    uid,
    title: "Intro call",
    startTime: new Date(Date.now() + 2 * MS_PER_DAY).toISOString(),
    attendees: [{ email: PRIYA, name: "Priya Raman" }],
  });
}

/** Saves the settings screen's shots; the last one leaves a connection in the workspace. */
export async function shootBooking(
  stack: Stack,
  newPage: () => Promise<Page>,
  shoot: Shoot,
): Promise<void> {
  await shoot("booking", (page) => openBooking(stack, page));
  await shoot("booking-calcom", async (page) => {
    // Answered in the browser, so the shots save nothing (each runs at every size).
    const id = "bkc_01JD0000000000000000000001";
    const url = `${stack.apiOrigin}/v1/webhooks/bookings/ws_01JD0000000000000000000001/${id}`;
    await page.route(`${stack.apiOrigin}/v1/booking-connections`, (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      const connection = {
        id,
        provider: "calcom",
        label: "Dana",
        url,
        lastReceivedAt: null,
        createdAt: Date.now(),
        createdBy: "demo",
      };
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        headers: {
          "Access-Control-Allow-Origin": stack.appOrigin,
          "Access-Control-Allow-Credentials": "true",
        },
        body: JSON.stringify({ connection, secret: "fake-secret-for-screenshots-0000000000" }),
      });
    });
    await connectCalcom(stack, page);
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
  });
  const setup = await newPage();
  const calcom = await connectCalcom(stack, setup);
  await setup.close();
  const status = await priyaBooks(calcom);
  if (status !== 200) throw new Error(`the booking was answered ${String(status)}`);
  await shoot("booking-connected", async (page) => {
    await openBooking(stack, page);
    await page.getByText(/^Last heard from/).waitFor();
  });
}

const OUT = fileURLToPath(new URL("../../../docs/screenshots", import.meta.url));

/** Run on its own: a fresh stack, setup, the demo, then these screenshots. */
async function main(): Promise<void> {
  const stack = await startStack();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    const setup = await context.newPage();
    await finishSetup(stack, setup);
    await setup.close();
    seedDemoDatabase(stack);
    const shootIn =
      (screen: string): Shoot =>
      async (state, open) => {
        mkdirSync(join(OUT, screen), { recursive: true });
        for (const theme of ["light", "dark"])
          for (const width of [375, 834, 1280]) {
            const page = await context.newPage();
            await page.setViewportSize({ width, height: 900 });
            await page.addInitScript((choice) => {
              window.localStorage.setItem("ce-theme", choice);
            }, theme);
            await open(page);
            await page.waitForFunction(() =>
              document.getAnimations().every((animation) => animation.playState !== "running"),
            );
            const name = `${state === "" ? "" : `${state}-`}${String(width)}-${theme}.png`;
            await page.screenshot({ path: join(OUT, screen, name), fullPage: true });
            await page.close();
          }
      };
    await shootBooking(stack, () => context.newPage(), shootIn("settings"));
    await shootIn("companies")("company-meeting", async (page) => {
      await openCopperleaf(stack, page);
      await page.getByText(/^Meeting booked for/).waitFor();
    });
    await shootIn("settings")("", async (page) => {
      await page.goto(`${stack.appOrigin}/settings`);
      await page.getByRole("heading", { level: 1, name: "Settings" }).waitFor();
      await page.locator(".ce-skeleton").first().waitFor({ state: "detached" });
    });
    await shootIn("results")("", (page) => openResults(stack, page));
  } finally {
    await browser.close();
    await stack.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
