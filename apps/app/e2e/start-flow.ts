/**
 * The guided setup's own answers in Chromium (CR-151), shared by
 * e2e/start.e2e.ts and e2e/start-shots.ts: the two drafts a model would write
 * are answered in the browser with fake values, so nothing outside localhost
 * is reached; everything saved goes to the real API Worker.
 */
import type { Page } from "playwright";
import { answerOfferDraft } from "./offers-shots.ts";
import type { Stack } from "./stack.ts";

const list = (...values: string[]) => ({ values, why: null });

const PERSONA = {
  name: "Studio owner",
  offerId: null,
  titles: list("Studio owner", "Managing director"),
  seniority: list("founder"),
  companies: {
    industries: ["Design studios", "Agencies"],
    employeesMin: 5,
    employeesMax: 50,
    locations: [],
    why: null,
  },
  signals: list(),
  keywords: list(),
  negatives: list(),
  pains: list(),
  disqualifiers: list("Freelancers working alone"),
  research: { pages: [], maxPages: 5, fitThreshold: 60, why: null },
};

export async function answerDrafts(stack: Stack, page: Page): Promise<void> {
  await answerOfferDraft(stack, page);
  await page.route(`${stack.apiOrigin}/v1/personas/draft`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "Access-Control-Allow-Origin": stack.appOrigin,
        "Access-Control-Allow-Credentials": "true",
      },
      body: JSON.stringify({ persona: PERSONA }),
    });
  });
}

export async function openStart(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/start`);
  await page.getByRole("textbox", { name: "Website address" }).waitFor();
}

/** Reads the website and waits until all three drafts are on the screen. */
export async function draftFromWebsite(page: Page): Promise<void> {
  await page.getByRole("textbox", { name: "Website address" }).fill("studio.invoicebot.example");
  await page.getByRole("button", { name: "Read my website" }).click();
  await page.getByRole("heading", { level: 2, name: "Check the drafts" }).waitFor();
  await page.getByRole("textbox", { name: "Job titles, one a line" }).waitFor();
  await page.getByRole("region", { name: "Your first sequence" }).waitFor();
  await page.getByRole("button", { name: /^Save and go on to/ }).waitFor();
}
