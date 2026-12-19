// T-035: the draft checker with planted fabrications (AC-F029-2; F-029's
// testing: "checker tests with planted fabrications"). Each test plants one
// problem into an otherwise clean draft and expects exactly its check.
import { DRAFT_SHORT_REPLY_MAX_WORDS } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { checkDraft, failedChecks } from "./check/checker.ts";
import { figuresOf, linksOf, namesPrice } from "./check/text.ts";
import { cleanAnswer, contextFixture, SIGNATURE } from "./fixtures/context.ts";
import type { DraftAnswer } from "./schema.ts";

const context = contextFixture();

function checks(answer: DraftAnswer, against = context) {
  return failedChecks(checkDraft(answer, against));
}

describe("the draft checker", () => {
  it("AC-F029-2 passes a draft whose claims all cite the context", () => {
    expect(checkDraft(cleanAnswer(), context)).toEqual([]);
    const prospect = cleanAnswer({
      body: "Hi Priya,\n\nSince you are hiring an accounts receivable assistant, InvoiceBot could take reminders off that list. Pick a time: https://cal.example/sam",
      claims: [
        {
          text: "you are hiring an accounts receivable assistant",
          about: "prospect",
          sources: ["E1"],
        },
        { text: "chasing invoices takes two days", about: "prospect", sources: ["M2"] },
        { text: "InvoiceBot sends reminders", about: "product", sources: ["F1"] },
      ],
    });
    expect(checks(prospect)).toEqual([]);
  });

  it("AC-F029-2 a claim about the prospect without stored evidence fails", () => {
    const uncited = cleanAnswer({
      claims: [{ text: "You just raised a Series B", about: "prospect", sources: [] }],
    });
    expect(checks(uncited)).toEqual(["prospect_claim_uncited"]);
    // Our own email proves nothing about them; a product fact neither.
    const ours = cleanAnswer({
      claims: [{ text: "you want a look next week", about: "prospect", sources: ["M1", "F2"] }],
    });
    expect(checks(ours)).toEqual(["prospect_claim_uncited"]);
  });

  it("AC-F029-2 a citation of evidence that is not stored fails", () => {
    const invented = cleanAnswer({
      claims: [{ text: "Copperleaf doubled its team", about: "prospect", sources: ["E1", "E7"] }],
    });
    expect(checkDraft(invented, context)).toEqual([{ check: "unknown_source", detail: "E7" }]);
  });

  it("AC-F029-2 a product claim that matches no offer fact or approved answer fails", () => {
    const unmatched = cleanAnswer({
      claims: [
        { text: "InvoiceBot integrates with Salesforce", about: "product", sources: ["E1"] },
      ],
    });
    expect(checks(unmatched)).toEqual(["product_claim_unmatched"]);
    const answered = cleanAnswer({
      claims: [{ text: "there is a free trial", about: "product", sources: ["F4"] }],
    });
    expect(checks(answered)).toEqual([]);
  });

  it("AC-F029-2 a figure the context does not give fails, even when the claim cites a source", () => {
    const planted = cleanAnswer({
      body: "Hi Priya,\n\nInvoiceBot cut late payments by 37% for agencies with 40 retainer clients. Pick a time: https://cal.example/sam",
      claims: [{ text: "cut late payments by 37%", about: "product", sources: ["F1"] }],
    });
    expect(checkDraft(planted, context)).toEqual([{ check: "unsupported_figure", detail: "37%" }]);
  });

  it("AC-F029-2 no price unless the offer's pricing is published", () => {
    const priced = cleanAnswer({
      body: "Hi Priya,\n\nIt costs $49 per month. Pick a time: https://cal.example/sam",
    });
    expect(checks(priced)).toEqual(["unsupported_figure", "price_not_published"]);
    const published = contextFixture({
      offer: {
        ...(context.offer ?? { name: "", productUrl: null, facts: [] }),
        pricingPublished: true,
        facts: [
          { label: "F1", id: "fact-9", kind: "pricing", text: "$49 per month for up to 10 users." },
        ],
      },
    });
    expect(checks({ ...priced, claims: [] }, published)).toEqual([]);
  });

  it("CR-139 a price the prospect named is not supported by their naming it", () => {
    const offered = contextFixture({
      offer: {
        ...(context.offer ?? { name: "", productUrl: null, facts: [] }),
        pricingPublished: true,
      },
      thread: {
        ...context.thread,
        messages: [
          ...context.thread.messages,
          {
            label: "M3",
            id: "msg-3",
            from: "them",
            at: "2026-11-06T09:00:00.000Z",
            text: "A colleague said you charge $19 per month?",
            summary: "Asks about $19.",
            summarised: false,
          },
        ],
      },
    });
    const priced = cleanAnswer({
      body: "Hi Priya,\n\nYes, it is $19 per month. Pick a time: https://cal.example/sam",
    });
    expect(checkDraft(priced, offered)).toEqual([{ check: "unsupported_figure", detail: "19" }]);
  });

  it("AC-F029-2 only the booking link and the product site may be linked", () => {
    const linked = cleanAnswer({
      body: "Hi Priya,\n\nSee https://invoicebot.example/quickbooks or book at https://cal.example/sam/intro. Our deck: https://deck.example/invoicebot and bit.ly/xyz",
    });
    expect(checkDraft(linked, context)).toEqual([
      { check: "link_not_allowed", detail: "https://deck.example/invoicebot" },
      { check: "link_not_allowed", detail: "bit.ly/xyz" },
    ]);
  });

  it("AC-F029-2 every question is answered or listed as one the context cannot answer", () => {
    expect(checks(cleanAnswer({ questions: [] }))).toEqual(["question_unanswered"]);
    expect(
      checks(cleanAnswer({ questions: [{ id: "Q1", answered: false, source_layer: null }] })),
    ).toEqual(["question_unanswered"]);
    expect(checks(cleanAnswer({ questions: [], unanswerable: ["Q1: QuickBooks Online"] }))).toEqual(
      [],
    );
    expect(checks(cleanAnswer({ questions: [], unanswerable: ["Q12"] }))).toEqual([
      "question_unanswered",
    ]);
  });

  it("AC-F029-2 length, language, signature and one next step are checked", () => {
    const short = contextFixture({
      rules: { ...context.rules, mode: "short", maxWords: DRAFT_SHORT_REPLY_MAX_WORDS },
    });
    const long = cleanAnswer({ body: "Thanks again. ".repeat(DRAFT_SHORT_REPLY_MAX_WORDS) });
    expect(checks(long, short)).toEqual(["too_long"]);
    expect(checks(cleanAnswer({ language: "de" }))).toEqual(["wrong_language"]);
    expect(checks(cleanAnswer({ language: "en-GB" }))).toEqual([]);
    expect(checks(cleanAnswer({ language: null }))).toEqual(["wrong_language"]);
    const signed = cleanAnswer({ body: `${cleanAnswer().body}\n\nBest,\n${SIGNATURE}` });
    expect(checks(signed)).toEqual(["signature_in_body"]);
    expect(checks(cleanAnswer({ body: `${cleanAnswer().body}\n\nBest,\nSam Rivera` }))).toEqual([
      "signature_in_body",
    ]);
    expect(checks(cleanAnswer({ next_step: "" }))).toEqual(["no_next_step"]);
    expect(checks(cleanAnswer({ next_step: "" }), short)).toEqual([]);
  });

  it("reads figures, prices and links the way the checks need", () => {
    expect(figuresOf("40 clients, 1,200 invoices, 3.50, 25%, 09:05 and 2026-11-05")).toEqual([
      "40",
      "1200",
      "3.50",
      "25%",
      "9:5",
      "2026",
      "11",
      "5",
    ]);
    expect(namesPrice("from €30 a month")).toBe(true);
    expect(namesPrice("20 per seat")).toBe(true);
    expect(namesPrice("two days of my month")).toBe(false);
    expect(linksOf("mail priya@copperleaf.example, see www.invoicebot.example/setup.")).toEqual([
      "www.invoicebot.example/setup",
    ]);
  });
});
