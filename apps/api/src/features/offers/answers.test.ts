// T-043: approved answers (AC-F033-3) in the Workers pool against local D1:
// saved from the inbox composer with the reply draft they come from,
// attached to the offer, read with it, and removed.
import { OFFER_ANSWERS_MAX } from "@ce/core/constants";
import { newId } from "@ce/core/ids";
import { approvedAnswers } from "@ce/db";
import { describe, expect, it } from "vitest";
import { waitingDraftIn } from "../approval/fixtures/team.ts";
import { CONTENT, db, member, provisionedWorkspace, send, useOffers } from "./fixtures/offers.ts";

useOffers();

const QUESTION = "Does InvoiceBot work with QuickBooks Online?";
const ANSWER =
  "Yes. It reads your invoices in QuickBooks Online and stops each reminder once paid.";

async function offerIn() {
  const { workspaceId } = await provisionedWorkspace();
  const as = member(workspaceId);
  const response = await send("POST", "/v1/offers", as, CONTENT);
  const { id } = await response.json<{ id: string }>();
  return { workspaceId, as, offerId: id };
}

describe("approved answers", () => {
  it("AC-F033-3 an answer saved from the inbox attaches to the offer with the draft it came from", async () => {
    const { workspaceId, as, offerId } = await offerIn();
    const { draftId } = await waitingDraftIn(workspaceId, newId("mbx"));
    const saved = await send("POST", `/v1/offers/${offerId}/answers`, as, {
      question: QUESTION,
      answer: ANSWER,
      draftId,
    });
    expect(saved.status).toBe(201);
    expect(await saved.json()).toMatchObject({
      number: 1,
      question: QUESTION,
      draftId,
      savedBy: as.userId,
    });
    const second = await send("POST", `/v1/offers/${offerId}/answers`, as, {
      question: "Can it send reminders in German?",
      answer: "Reminders go out in the language you write them in.",
    });
    expect(await second.json()).toMatchObject({ number: 2, draftId: null });
    const offer = await send("GET", `/v1/offers/${offerId}`, as);
    expect(await offer.json()).toMatchObject({
      version: 1,
      answers: [
        { number: 1, question: QUESTION, answer: ANSWER },
        { number: 2, question: "Can it send reminders in German?" },
      ],
    });
  });

  it("AC-F033-3 refuses a draft of another workspace and an offer that is not there", async () => {
    const { as, offerId } = await offerIn();
    const elsewhere = await provisionedWorkspace();
    const { draftId } = await waitingDraftIn(elsewhere.workspaceId, newId("mbx"));
    const foreign = await send("POST", `/v1/offers/${offerId}/answers`, as, {
      question: QUESTION,
      answer: ANSWER,
      draftId,
    });
    expect(foreign.status).toBe(404);
    expect(await foreign.json()).toMatchObject({ error: { code: "offer.draft_not_found" } });
    const missing = await send("POST", `/v1/offers/${newId("ofr")}/answers`, as, {
      question: QUESTION,
      answer: ANSWER,
    });
    expect(missing.status).toBe(404);
  });

  it("AC-F033-3 a removed answer is kept but no longer read with the offer; its number is not reused", async () => {
    const { as, offerId } = await offerIn();
    const body = { question: QUESTION, answer: ANSWER };
    await send("POST", `/v1/offers/${offerId}/answers`, as, body);
    const removed = await send("DELETE", `/v1/offers/${offerId}/answers/1`, as);
    expect(removed.status).toBe(200);
    expect((await send("DELETE", `/v1/offers/${offerId}/answers/1`, as)).status).toBe(404);
    const offer = await (
      await send("GET", `/v1/offers/${offerId}`, as)
    ).json<{
      answers: unknown[];
    }>();
    expect(offer.answers).toEqual([]);
    const next = await send("POST", `/v1/offers/${offerId}/answers`, as, body);
    expect(await next.json()).toMatchObject({ number: 2 });
  });

  it("refuses an answer past OFFER_ANSWERS_MAX", async () => {
    const { workspaceId, as, offerId } = await offerIn();
    const database = db();
    const workspace = database.forWorkspace(workspaceId);
    const rows = Array.from({ length: OFFER_ANSWERS_MAX }, (_, at) => ({
      offerId,
      number: at + 1,
      question: `Question ${String(at + 1)}?`,
      answer: "An answer.",
      draftId: null,
      savedBy: as.userId,
      removedAt: null,
      removedBy: null,
    }));
    const chunk = 5;
    const inserts = [];
    for (let at = 0; at < rows.length; at += chunk)
      inserts.push(workspace.insert(approvedAnswers, rows.slice(at, at + chunk)));
    await database.batch(inserts);
    const body = { question: QUESTION, answer: ANSWER };
    const full = await send("POST", `/v1/offers/${offerId}/answers`, as, body);
    expect(full.status).toBe(409);
    expect(await full.json()).toMatchObject({ error: { code: "offer.answers_full" } });
  });
});
