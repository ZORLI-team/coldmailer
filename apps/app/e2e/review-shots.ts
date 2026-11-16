/**
 * The review screenshots (F-041, D-024), with the demo seeded: the queue
 * (the people the demo sequence has not enrolled, best fit first) beside
 * the first prospect's first email, footnoted to its evidence; a prospect
 * opened on its own (at 375 px it replaces the list); its draft being
 * edited; and the approve dialog with the demo's sequence and mailbox.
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
