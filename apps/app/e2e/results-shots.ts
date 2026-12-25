/**
 * The results screenshots (F-043, D-024), with the demo seeded: three weeks
 * of the demo campaign measured by replies (totals, the reply rate by
 * persona, by angle, by step, by mailbox, and drafts sent without edits by
 * writer), and the threads behind the persona's positive replies, which
 * open in the inbox. Nothing is changed.
 */
import type { Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

/** Opens the results and waits for the tables. */
export async function openResults(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/results`);
  await page.getByRole("heading", { level: 1, name: "Results" }).waitFor();
  await page
    .getByRole("table", { name: "Drafts and the share sent without edits, by who wrote them" })
    .waitFor();
}

/** From the results, opens the threads behind the demo persona's replies. */
export async function openPersonaReplies(stack: Stack, page: Page): Promise<void> {
  await openResults(stack, page);
  await page
    .getByRole("list", { name: "Reply rate and positive rate by persona" })
    .getByRole("link", { name: /replied\. Show the threads$/ })
    .click();
  await page.getByRole("heading", { level: 1, name: "Replies" }).waitFor();
  await page.getByRole("region", { name: "Threads" }).getByRole("link").first().waitFor();
}

/** Saves docs/screenshots/results/. */
export async function shootResults(stack: Stack, shoot: Shoot): Promise<void> {
  seedDemoDatabase(stack);
  await shoot("", async (page) => {
    await openResults(stack, page);
  });
  await shoot("threads", async (page) => {
    await openPersonaReplies(stack, page);
  });
}
