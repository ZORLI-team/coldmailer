/**
 * The offer screenshots (F-033, D-024), with the demo seeded: the list;
 * InvoiceBot at version 2 with its approved answer; its version 1, read
 * only; a new offer, empty and then filled from the agent's draft of the
 * product page (the agent's request is answered in the browser, so no page
 * is fetched and no model is asked); and the inbox composer saving a sent
 * reply as an approved answer (the thread's draft is shown as sent in the
 * browser, since the demo sends nothing). Nothing else is saved.
 */
import type { Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (
  screen: "offers" | "inbox",
  state: string,
  open: (page: Page) => Promise<void>,
) => Promise<void>;

const DRAFTED = {
  offer: {
    name: "InvoiceBot for studios",
    oneLiner: "InvoiceBot chases late invoices for design studios and stops when clients pay.",
    productUrl: "https://studio.invoicebot.example/",
    valueProps: [
      "Sends payment reminders on the schedule you set",
      "Stops each reminder the moment a client pays",
      "Works with QuickBooks Online and Xero",
    ],
    proofPoints: [],
    pricing: { text: "Plans start at [YOUR PRICE] a month.", published: false },
  },
  page: { url: "https://studio.invoicebot.example/", title: "InvoiceBot for studios" },
};

/** Answers the agent's request in the browser; answers the bodies it was asked with. */
export async function answerOfferDraft(stack: Stack, page: Page): Promise<unknown[]> {
  const asked: unknown[] = [];
  await page.route(`${stack.apiOrigin}/v1/offers/draft`, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    asked.push(route.request().postDataJSON());
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      headers: {
        "Access-Control-Allow-Origin": stack.appOrigin,
        "Access-Control-Allow-Credentials": "true",
      },
      body: JSON.stringify(DRAFTED),
    });
  });
  return asked;
}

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
  await shoot("new-drafted", async (page) => {
    await answerOfferDraft(stack, page);
    await page.goto(`${stack.appOrigin}/offers/new`);
    const agent = page.getByRole("form", { name: "Draft from your product page" });
    await agent.getByLabel("Page to read", { exact: true }).fill(DRAFTED.page.url);
    await agent.getByRole("button", { name: "Draft from this page" }).click();
    await agent.getByText("Drafted from InvoiceBot for studios.").waitFor();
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
