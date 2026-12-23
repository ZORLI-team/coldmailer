// T-051: the angle checks (AC-F040-2, AC-F040-3) against planted
// fabrications: quotes that are not in the stored evidence, labels that
// are not in the context, claims without a source, invented figures, and
// first emails that break the workspace's lint. Code only; no model.
import { describe, expect, it } from "vitest";
import { checkAngle, failedChecks } from "./check/checker.ts";
import { angleContext, cleanAngle } from "./fixtures/context.ts";
import { angleAnswerSchema, type AngleAnswer } from "./schema.ts";

type Claim = AngleAnswer["claims"][number];

function withClaim(claim: Claim, at = 0): AngleAnswer {
  const answer = cleanAngle();
  return { ...answer, claims: answer.claims.map((each, index) => (index === at ? claim : each)) };
}

function withSlot(name: string, text: string): AngleAnswer {
  const answer = cleanAngle();
  return {
    ...answer,
    slots: answer.slots.map((slot) => (slot.name === name ? { name, text } : slot)),
  };
}

const checksOf = (answer: AngleAnswer, context = angleContext()) =>
  failedChecks(checkAngle(answer, context).failures);

describe("the angle checks", () => {
  it("AC-F040-1 a clean answer passes, renders the first email and numbers its claims with their stored ids", () => {
    const reading = checkAngle(cleanAngle(), angleContext());
    expect(reading.failures).toEqual([]);
    expect(reading.email).toEqual({
      subject: "Reminders for 120+ retainers",
      text: [
        "Hi Daniel,",
        "",
        "Northwind runs monthly retainers for 120+ brands and is hiring a billing coordinator.",
        "",
        "If chasing invoices is part of that role, InvoiceBot sends payment reminders from Xero and stops them when an invoice is paid.",
        "",
        "Worth a short look next week?",
      ].join("\n"),
    });
    expect(reading.claims.map((claim) => claim.sources.map((source) => source.id))).toEqual([
      ["co_01JQ0000000000000000000000/research/1/evidence/2"],
      ["co_01JQ0000000000000000000000/research/1/evidence/1"],
      ["ofr_01JQ0000000000000000000000/v1/fact/2"],
      ["ofr_01JQ0000000000000000000000/v1/fact/1"],
    ]);
  });

  it("AC-F040-1 the answer is validated JSON: use case, pain, slot texts and claims with their sources", () => {
    expect(angleAnswerSchema.safeParse(cleanAngle()).success).toBe(true);
    expect(angleAnswerSchema.safeParse({ ...cleanAngle(), pain: undefined }).success).toBe(false);
    expect(angleAnswerSchema.safeParse({ ...cleanAngle(), use_case: "" }).success).toBe(false);
    const badSlot = { ...cleanAngle(), slots: [{ name: "Opener!", text: "Hi" }] };
    expect(angleAnswerSchema.safeParse(badSlot).success).toBe(false);
    const badLabel = withClaim({
      text: "x",
      about: "prospect",
      sources: [{ label: "evidence 1", quote: "x" }],
    });
    expect(angleAnswerSchema.safeParse(badLabel).success).toBe(false);
  });

  it("AC-F040-2 a quote that is not word for word in the stored evidence fails, even when close", () => {
    const invented = withClaim({
      text: "monthly retainers for 120+ brands",
      about: "prospect",
      sources: [{ label: "E2", quote: "We chase every unpaid invoice for you" }],
    });
    expect(checksOf(invented)).toEqual(["quote_not_found"]);
    const paraphrased = withClaim({
      text: "monthly retainers for 120+ brands",
      about: "prospect",
      sources: [{ label: "E2", quote: "monthly retainers for over 120 brands" }],
    });
    expect(checksOf(paraphrased)).toEqual(["quote_not_found"]);
    // Whitespace and quotation marks around the quote are folded, as research stored it.
    const folded = withClaim({
      text: "monthly retainers for 120+ brands",
      about: "prospect",
      sources: [{ label: "E2", quote: "“monthly   retainers\nfor 120+ brands”" }],
    });
    expect(checksOf(folded)).toEqual([]);
  });

  it("AC-F040-2 a quote from the wrong evidence, or an offer fact quoted for words it does not hold, fails", () => {
    const wrongItem = withClaim({
      text: "monthly retainers for 120+ brands",
      about: "prospect",
      sources: [{ label: "E3", quote: "monthly retainers for 120+ brands" }],
    });
    expect(checksOf(wrongItem)).toEqual(["quote_not_found"]);
    const product = withClaim(
      {
        text: "sends payment reminders from Xero",
        about: "product",
        sources: [{ label: "F2", quote: "Sends reminders from Xero and Sage" }],
      },
      2,
    );
    expect(checksOf(product)).toEqual(["quote_not_found"]);
  });

  it("AC-F040-2 a label that is not in the context fails; a claim needs a source of its own kind", () => {
    const unknown = withClaim({
      text: "monthly retainers for 120+ brands",
      about: "prospect",
      sources: [
        { label: "E9", quote: "monthly retainers for 120+ brands" },
        { label: "M1", quote: "monthly retainers" },
      ],
    });
    expect(checksOf(unknown)).toEqual(["claim_uncited", "unknown_source"]);
    const uncited = withClaim(
      { text: "is hiring a billing coordinator", about: "prospect", sources: [] },
      1,
    );
    expect(checksOf(uncited)).toEqual(["claim_uncited"]);
    const offerForProspect = withClaim(
      {
        text: "is hiring a billing coordinator",
        about: "prospect",
        sources: [{ label: "F1", quote: "InvoiceBot sends payment reminders" }],
      },
      1,
    );
    expect(checksOf(offerForProspect)).toEqual(["claim_uncited"]);
    expect(checksOf(cleanAngle(), angleContext({ offer: null }))).toEqual([
      "claim_uncited",
      "unknown_source",
    ]);
  });

  it("AC-F040-2 an invented figure fails, even with no claim listed for it", () => {
    const answer = withSlot(
      "opener",
      "Northwind runs monthly retainers for 120+ brands, is hiring a billing coordinator and sends 400 invoices a month.",
    );
    expect(checksOf(answer)).toEqual(["unsupported_figure"]);
    const proof = withSlot("ask", "Agencies get paid 9 days sooner. Worth a short look next week?");
    expect(checksOf(proof)).toEqual([]);
  });

  it("AC-F040-2 a claim whose words are not in the email fails", () => {
    const elsewhere = withClaim({
      text: "runs launch films for global brands",
      about: "prospect",
      sources: [{ label: "E2", quote: "monthly retainers for 120+ brands" }],
    });
    expect(checksOf(elsewhere)).toEqual(["claim_not_in_email"]);
  });

  it("AC-F040-3 the first email must pass the workspace's first-email lint", () => {
    const long = withSlot("ask", `${Array.from({ length: 120 }, () => "word").join(" ")}?`);
    expect(checksOf(long)).toEqual(["too_many_words"]);
    const linked = withSlot("ask", "Worth a short look? https://invoicebot.example/demo");
    expect(checksOf(linked)).toEqual(["too_many_links"]);
    // The workspace's own limits apply.
    const strict = angleContext({ lint: { maxWords: 30, maxLinks: 0 } });
    expect(checksOf(cleanAngle(), strict)).toEqual(["too_many_words"]);
    const detail = checkAngle(cleanAngle(), strict).failures[0]?.detail;
    expect(detail).toMatch(/of at most 30$/);
  });

  it("CR-173 the opener, bridge and ask end as sentences, and the ask asks a question", () => {
    const flatOpener = withSlot(
      "opener",
      "Northwind runs monthly retainers for 120+ brands and is hiring a billing coordinator",
    );
    expect(checksOf(flatOpener)).toEqual(["sentence_incomplete"]);
    expect(checkAngle(flatOpener, angleContext()).failures[0]?.detail).toMatch(/^The opener/);
    expect(checksOf(withSlot("ask", "Worth a short look next week"))).toEqual([
      "sentence_incomplete",
    ]);
    expect(checksOf(withSlot("ask", "Happy to show you."))).toEqual(["sentence_incomplete"]);
    expect(checksOf(withSlot("ask", "Worth a short look? No rush."))).toEqual([]);
    // A subject is no sentence.
    expect(checksOf(withSlot("subject", "Billing at Northwind"))).toEqual([]);
  });

  it("CR-173 the use case or pain listed as a claim is left out; any other claim not in the email still fails", () => {
    const answer = cleanAngle();
    const noted = (text: string) => ({
      ...answer,
      claims: [...answer.claims, { text, about: "product" as const, sources: [] }],
    });
    for (const note of [answer.use_case, answer.pain]) {
      const reading = checkAngle(noted(note), angleContext());
      expect(reading.failures).toEqual([]);
      expect(reading.claims).toHaveLength(answer.claims.length);
    }
    expect(checksOf(noted("InvoiceBot replaces your finance team."))).toEqual([
      "claim_uncited",
      "claim_not_in_email",
    ]);
  });

  it("AC-F040-1 every required slot has text and no other slot does; data slots need values", () => {
    const answer = cleanAngle();
    const missing = { ...answer, slots: answer.slots.filter((slot) => slot.name !== "bridge") };
    const reading = checkAngle(missing, angleContext());
    expect(failedChecks(reading.failures)).toContain("slot_missing");
    expect(reading.email).toBeNull();
    const extra = { ...answer, slots: [...answer.slots, { name: "ps", text: "Hello." }] };
    expect(checksOf(extra)).toEqual(["slot_unknown"]);
    const noName = angleContext({ data: { first_name: null, company: "Northwind Studio" } });
    expect(failedChecks(checkAngle(answer, noName).failures)).toEqual(["data_missing"]);
  });
});
