/**
 * The Inbox screenshots (F-028, F-030, D-024), with the demo seeded (threads,
 * triage labels, drafts and the messages' text in R2): the list; Priya's
 * interested reply open with its draft waiting for approval; Daniel's
 * question, whose draft needs input; a search; and the composer right after
 * approval with Undo in the toast. The approval is answered by the browser
 * (page.route) from the real draft, so nothing is approved or sent.
 */
import { UNDO_WINDOW_SECONDS } from "@ce/core/constants";
import type { Page } from "playwright";
import { seedDemoDatabase } from "./demo-seed.ts";
import type { Stack } from "./stack.ts";

type Shoot = (state: string, open: (page: Page) => Promise<void>) => Promise<void>;

const MS_PER_SECOND = 1000;

function row(page: Page, text: string) {
  return page.getByRole("region", { name: "Conversations" }).getByRole("link").filter({
    hasText: text,
  });
}

async function openThread(stack: Stack, page: Page, who: string): Promise<void> {
  await page.goto(`${stack.appOrigin}/inbox`);
  await row(page, who).click();
  await page.getByRole("region", { name: /^Conversation: / }).waitFor();
  await page.getByRole("form", { name: "Reply" }).waitFor();
}

/** Answers the approval and the draft reads that follow it, as the API would. */
async function approveInBrowser(page: Page): Promise<void> {
  const answer = await page.waitForResponse((response) =>
    /\/v1\/drafts\?threadId=/.test(response.url()),
  );
  const { draft } = (await answer.json()) as { draft: Record<string, unknown> & { body: string } };
  const approvedAt = Date.now();
  const held = {
    ...draft,
    status: "approved",
    approval: {
      id: "evt_01JD0000000000000000000000",
      state: "pending",
      version: draft["version"],
      draftedVersion: draft["version"],
      edited: false,
      diff: [{ op: "same", text: draft.body }],
      approvedBy: "screenshots",
      approvedAt,
      sendAt: approvedAt + UNDO_WINDOW_SECONDS * MS_PER_SECOND,
      undoneBy: null,
      undoneAt: null,
      sentAt: null,
      messageId: null,
      outcomeCode: null,
    },
  };
  const body = JSON.stringify({ draft: held });
  await page.route(/\/v1\/drafts\/[^/]+\/approve$/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body }),
  );
  await page.route(/\/v1\/drafts\?threadId=/, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body }),
  );
}

export async function shootInbox(stack: Stack, shoot: Shoot): Promise<void> {
  seedDemoDatabase(stack);
  await shoot("list", async (page) => {
    await page.goto(`${stack.appOrigin}/inbox`);
    await row(page, "Priya Raman").waitFor();
  });
  await shoot("", async (page) => {
    await openThread(stack, page, "Priya Raman");
    await page.getByText(/This is timely/).waitFor();
  });
  await shoot("needs-input", async (page) => {
    await openThread(stack, page, "Daniel Okafor");
    await page.getByText("Needs your input.").waitFor();
  });
  await shoot("search", async (page) => {
    await page.goto(`${stack.appOrigin}/inbox?q=QuickBooks&filter=all`);
    await row(page, "Priya Raman").waitFor();
  });
  await shoot("approved", async (page) => {
    const routed = approveInBrowser(page);
    await openThread(stack, page, "Priya Raman");
    await routed;
    await page.getByRole("button", { name: "Approve and send" }).click();
    await page.locator("[data-sonner-toast]").getByRole("button", { name: "Undo" }).waitFor();
    await page.getByRole("region", { name: "Reply" }).getByText("Approved.").waitFor();
  });
}
