/**
 * The review screenshots (F-041, D-024), with the demo seeded: the queue
 * (the people the demo sequence has not enrolled, best fit first) beside
 * the first prospect's first email, footnoted to its evidence; a prospect
 * opened on its own (at 375 px it replaces the list); its draft being
 * edited; one an agent rewrote (CR-163, answered in the browser from the
 * real one); and the approve dialog with the demo's campaign (T-053).
 * Nothing is approved, so nothing is saved.
 */
import type { Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

/** Opens the review queue and waits for its first prospect's first email. */
export async function openReview(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/review`);
  await page.getByRole("heading", { level: 1, name: "Review" }).waitFor();
  await page
    .getByRole("region", { name: "Waiting for review" })
    .getByRole("link")
    .first()
    .waitFor();
}

/** Opens one prospect from the queue by the company and person its row names. */
export async function openProspect(page: Page, who: string): Promise<void> {
  await page
    .getByRole("region", { name: "Waiting for review" })
    .getByRole("link")
    .filter({ hasText: who })
    .click();
  await page
    .getByRole("region", { name: "Prospect" })
    .getByText(/^Subject: /)
    .waitFor();
}

/** Saves docs/screenshots/review/. */
export async function shootReview(stack: Stack, shoot: Shoot): Promise<void> {
  seedDemoDatabase(stack);
  await shoot("", async (page) => {
    await openReview(stack, page);
    if (await page.getByRole("region", { name: "Prospect" }).isVisible())
      await page
        .getByRole("region", { name: "Prospect" })
        .getByText(/^Subject: /)
        .waitFor();
  });
  await shoot("prospect", async (page) => {
    await openReview(stack, page);
    await openProspect(page, "Arjun Mehta");
  });
  await shoot("edit", async (page) => {
    await openReview(stack, page);
    await openProspect(page, "Arjun Mehta");
    await page.getByRole("button", { name: "Edit draft" }).click();
    await page.getByRole("textbox", { name: "Opener" }).waitFor();
  });
  await shoot("rewritten", async (page) => {
    await page.route(/\/v1\/review\/ct_[^/]+$/, async (route) => {
      const response = await route.fetch();
      const item = (await response.json()) as Record<string, unknown>;
      const edit = { by: "founder", byAgent: true, at: Date.now() };
      await route.fulfill({ response, json: { ...item, edit } });
    });
    await openReview(stack, page);
    await openProspect(page, "Arjun Mehta");
    await page.getByText(/^An agent rewrote this email on /).waitFor();
  });
  await shoot("time-zone", async (page) => {
    await openReview(stack, page);
    await openProspect(page, "Arjun Mehta");
    await page.getByRole("button", { name: "Approve and enrol" }).click();
    const dialog = page.getByRole("dialog", { name: /^Approve and enrol/ });
    await dialog.getByRole("combobox", { name: "Prospect's time zone" }).click();
    const list = page.getByRole("dialog", { name: "Search by city, country or offset" });
    await list.getByRole("combobox").fill("india");
    await list.getByRole("option", { name: "Kolkata, India" }).waitFor();
  });
  await shoot("approve", async (page) => {
    await openReview(stack, page);
    await openProspect(page, "Arjun Mehta");
    await page
      .getByRole("region", { name: "Prospect" })
      .getByRole("button", { name: "Approve and enrol" })
      .click();
    const dialog = page.getByRole("dialog", { name: "Approve and enrol Arjun Mehta" });
    await dialog.getByRole("radio", { name: "Agency finance leads" }).waitFor();
  });
}
