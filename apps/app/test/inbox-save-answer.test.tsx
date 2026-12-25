// T-043: saving an approved answer from the inbox composer (AC-F033-3) in
// jsdom: once a reply was sent, its text and the prospect's question are
// saved to the offer reply drafts use, naming the draft they came from.
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { API, installNetwork, json } from "./fixtures/fake-api.ts";
import {
  approval,
  draft,
  DRAFT,
  inboxRoutes,
  installSockets,
  PRIYA,
  THREAD_DRAFT,
} from "./fixtures/inbox.ts";
import { ADD_ANSWER, LIST, OFFER_ID, summary } from "./fixtures/offers.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });

beforeEach(() => {
  resetSdk();
  installSockets();
});

const SENT_BODY = "Yes, InvoiceBot works with QuickBooks Online and stops each reminder once paid.";

function sentDraft() {
  return draft({
    status: "sent",
    body: SENT_BODY,
    approval: approval({ state: "sent", sentAt: Date.UTC(2026, 10, 5, 10, 0) }),
  });
}

describe("saving an approved answer from the inbox", () => {
  it("AC-F033-3 a sent reply is saved as an approved answer of the offer, with its draft", async () => {
    const network = installNetwork(
      inboxRoutes({
        [THREAD_DRAFT]: () => json(200, { draft: sentDraft() }),
        [LIST]: () =>
          json(200, {
            items: [
              summary({
                id: "ofr_01JD0000000000000000000002",
                name: "InvoiceBot for studios",
                usedForDrafts: false,
              }),
              summary(),
            ],
            next: null,
            nextCursor: null,
          }),
        [ADD_ANSWER]: () =>
          json(201, {
            number: 2,
            question: "q",
            answer: "a",
            draftId: DRAFT,
            savedBy: "u1",
            savedAt: 1,
          }),
      }),
    );
    renderAppAt(`/inbox?thread=${PRIYA}`);
    await userEvent.click(
      await screen.findByRole("button", { name: "Save as an approved answer" }),
    );
    const dialog = within(
      await screen.findByRole("dialog", { name: "Save as an approved answer" }),
    );
    expect(dialog.getByLabelText<HTMLTextAreaElement>("Question").value).toBe(
      "Does InvoiceBot work with QuickBooks Online?",
    );
    const answer = dialog.getByLabelText<HTMLTextAreaElement>("Answer");
    expect(answer.value).toBe(SENT_BODY);
    await userEvent.clear(answer);
    await userEvent.type(answer, "Yes, it works with QuickBooks Online.");
    expect(
      await axe
        .run(document.body, { rules: { "color-contrast": { enabled: false } } })
        .then((result) => result.violations.map((v) => v.id)),
    ).toEqual([]);
    await userEvent.click(dialog.getByRole("button", { name: "Save to InvoiceBot" }));
    await waitFor(() => {
      expect(network.sent(ADD_ANSWER)[0]?.body).toEqual({
        question: "Does InvoiceBot work with QuickBooks Online?",
        answer: "Yes, it works with QuickBooks Online.",
        draftId: DRAFT,
      });
    });
    expect(network.sent(ADD_ANSWER)[0]?.url).toBe(`${API}/v1/offers/${OFFER_ID}/answers`);
    expect(await screen.findByText("Saved to InvoiceBot's approved answers.")).toBeTruthy();
  });

  it("offers nothing to save to without an offer, or before the reply was sent", async () => {
    const network = installNetwork(
      inboxRoutes({
        [THREAD_DRAFT]: () => json(200, { draft: sentDraft() }),
        [LIST]: () => json(200, { items: [], next: null, nextCursor: null }),
      }),
    );
    renderAppAt(`/inbox?thread=${PRIYA}`);
    await screen.findByText(SENT_BODY);
    await waitFor(() => {
      expect(network.sent(LIST)).toHaveLength(1);
    });
    expect(screen.queryByRole("button", { name: "Save as an approved answer" })).toBeNull();
    network.routes[LIST] = () => json(200, { items: [summary()], next: null, nextCursor: null });
    network.routes[THREAD_DRAFT] = () => json(200, { draft: draft() });
    renderAppAt(`/inbox?thread=${PRIYA}`);
    await screen.findByRole("form", { name: "Reply" });
    expect(screen.queryByRole("button", { name: "Save as an approved answer" })).toBeNull();
  });
});
