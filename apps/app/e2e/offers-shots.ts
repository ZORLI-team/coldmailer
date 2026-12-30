/**
 * The offer screenshots (F-033, D-024), with the demo seeded: the list;
 * InvoiceBot at version 2 with its approved answer; its version 1, read
 * only; a new offer, empty, and one that asks for a mention; and the inbox composer saving a sent reply as an
 * approved answer (the thread's draft is shown as sent in the browser, since
 * the demo sends nothing). Nothing else is saved.
 */
import type { Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (
  screen: "offers" | "inbox",
  state: string,
  open: (page: Page) => Promise<void>,
) => Promise<void>;

export async function openDemoOffer(stack: Stack, page: Page): Promise<void> {
  await page.goto(`${stack.appOrigin}/offers`);
  await page.getByRole("link", { name: "InvoiceBot", exact: true }).click();
  await page.getByRole("heading", { level: 1, name: "InvoiceBot" }).waitFor();
  await page
    .getByRole("region", { name: "Approved answers" })
    .getByText(/QuickBooks/)
    .first()
    .waitFor();
}

/** Shows the thread's newest draft as sent, as it is once its reply went out. */
async function showDraftSent(page: Page): Promise<void> {
  await page.route(/\/v1\/drafts\?threadId=/, async (route) => {
    const response = await route.fetch();
    const answer = (await response.json()) as { draft: Record<string, unknown> | null };
    if (answer.draft === null) return route.fulfill({ response });
    const sentAt = Date.now();
    const draft = {
      ...answer.draft,
      status: "sent",
      approval: {
        id: "evt_01SCREENSH0TS0000000000000",
        state: "sent",
        version: answer.draft["version"],
        draftedVersion: answer.draft["version"],
        edited: false,
        diff: [{ op: "same", text: answer.draft["body"] }],
        approvedBy: "founder",
        approvedAt: sentAt,
        sendAt: sentAt,
        undoneBy: null,
        undoneAt: null,
        sentAt,
        messageId: null,
        outcomeCode: null,
      },
    };
    return route.fulfill({ response, json: { draft } });
  });
}

/** Saves docs/screenshots/offers/ and the composer's save-answer state in docs/screenshots/inbox/. */
export async function shootOffers(stack: Stack, shootIn: Shoot): Promise<void> {
  const shoot = (state: string, open: (page: Page) => Promise<void>) =>
    shootIn("offers", state, open);
  seedDemoDatabase(stack);
  await shoot("list", async (page) => {
    await page.goto(`${stack.appOrigin}/offers`);
    await page.getByRole("link", { name: "InvoiceBot", exact: true }).waitFor();
  });
  await shoot("", (page) => openDemoOffer(stack, page));
  await shoot("version-1", async (page) => {
    await openDemoOffer(stack, page);
    await page.getByRole("combobox", { name: "Version to show" }).click();
    await page.getByRole("option", { name: "Version 1" }).click();
    await page.getByText("You are looking at version 1.").waitFor();
  });
  await shoot("new", async (page) => {
    await page.goto(`${stack.appOrigin}/offers/new`);
    await page.getByRole("form", { name: "Offer" }).waitFor();
  });
  // An offer that asks for a mention instead of a sale (CR-254).
  await shoot("goal", async (page) => {
    await page.goto(`${stack.appOrigin}/offers/new`);
    const form = page.getByRole("form", { name: "Offer" });
    await form.getByLabel("Name", { exact: true }).fill("InvoiceBot, for list authors");
    await form.getByLabel("One-liner").fill("InvoiceBot sends payment reminders for agencies.");
    await form.getByRole("combobox", { name: "What you want from people" }).click();
    await page.getByRole("option", { name: "Get a mention or a link" }).click();
    await form
      .getByLabel("What you ask them to do")
      .fill("Add us to your list of invoicing tools.");
    await form
      .getByLabel("What they get 1", { exact: true })
      .fill("A free account to test it with");
    await form.getByLabel("Not offered 1", { exact: true }).fill("We do not pay for links");
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
  });
  // The inbox composer saving Priya's sent reply as an approved answer (AC-F033-3).
  await shootIn("inbox", "save-answer", async (page) => {
    await showDraftSent(page);
    await page.goto(`${stack.appOrigin}/inbox`);
    await page
      .getByRole("region", { name: "Conversations" })
      .getByRole("link")
      .filter({ hasText: "Priya" })
      .click();
    await page.getByRole("button", { name: "Save as an approved answer" }).click();
    await page.getByRole("dialog", { name: "Save as an approved answer" }).waitFor();
  });
}
