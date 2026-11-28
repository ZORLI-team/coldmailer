// CR-124: commitments read from our own text without a model: prices with
// their currency and period, discounts, terms, promises and next steps,
// each once; and what is not a price. CR-128: promises and terms without a
// figure, and what is not one.
import { COMMITMENTS_PER_MESSAGE_MAX } from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { addressesIn, commitmentsIn, discountsIn, pricesIn, termsIn } from "./parse.ts";

describe("reading commitments", () => {
  it("CR-124 reads prices with their currency, amount and period", () => {
    expect(
      pricesIn(
        "It's $49 per user per month, or €1,200/year. Teams pay 3.5k GBP annually; USD 99 a month.",
      ),
    ).toEqual([
      { type: "price", currency: "USD", amount: 49, period: "user/month" },
      { type: "price", currency: "EUR", amount: 1200, period: "year" },
      { type: "price", currency: "GBP", amount: 3500, period: "year" },
      { type: "price", currency: "USD", amount: 99, period: "month" },
    ]);
    expect(pricesIn("A one-off setup fee of £300.")).toEqual([
      { type: "price", currency: "GBP", amount: 300, period: null },
    ]);
  });

  it("CR-124 does not read revenue, counts or versions as prices", () => {
    expect(pricesIn("You raised $2M and serve 40 clients on v3.2 since 2019.")).toEqual([]);
  });

  it("CR-124 reads discounts and terms", () => {
    expect(discountsIn("We can do 15% off, or a discount of 20 percent.")).toEqual([15, 20]);
    expect(termsIn("Net 30, a 14-day free trial and a 2-year contract.")).toEqual([
      { type: "term", term: "payment_days", amount: 30 },
      { type: "term", term: "trial_days", amount: 14 },
      { type: "term", term: "contract_months", amount: 24 },
    ]);
    expect(termsIn("An annual commitment.")).toEqual([
      { type: "term", term: "contract_months", amount: 12 },
    ]);
  });

  it("CR-124 keeps each commitment once with its sentence, and finds promises and next steps", () => {
    const found = commitmentsIn(
      [
        "Hi Raj,",
        "The Team plan is $49 per user per month. We'll include onboarding for free.",
        "As said, $49 per user per month.",
        "I’ll send the order form on Friday.",
        "Thanks!",
      ].join("\n"),
    );
    expect(found.map((each) => [each.kind, each.text, each.key])).toEqual([
      ["price", "The Team plan is $49 per user per month.", "price:USD:49:user/month"],
      [
        "promise",
        "We'll include onboarding for free.",
        "promise:we'll include onboarding for free.",
      ],
      [
        "next_step",
        "I’ll send the order form on Friday.",
        "next_step:i’ll send the order form on friday.",
      ],
    ]);
  });

  it("CR-128 reads promises and terms that have no figure, and the price held for a time", () => {
    const found = commitmentsIn(
      [
        "We'll include onboarding at no extra cost.",
        "Setup is free of charge for teams that sign this quarter.",
        "The price is locked for 12 months.",
        "Your pricing stays fixed until the renewal.",
        "We can start the week after you sign.",
        "I can have you live within two weeks.",
      ].join("\n"),
    );
    expect(found.map((each) => [each.kind, each.text, each.value])).toEqual([
      ["promise", "We'll include onboarding at no extra cost.", null],
      ["promise", "Setup is free of charge for teams that sign this quarter.", null],
      ["promise", "The price is locked for 12 months.", null],
      ["promise", "Your pricing stays fixed until the renewal.", null],
      ["promise", "We can start the week after you sign.", null],
      ["promise", "I can have you live within two weeks.", null],
    ]);
  });

  it("CR-128 ignores questions, other people's habits, starts without a time and prices that are not held", () => {
    expect(
      commitmentsIn(
        [
          "Can we start the week after you sign?",
          "Is onboarding included at no extra cost?",
          "Our customers usually start the week after they sign.",
          "We can start by looking at how you send invoices today.",
          "Prices are locked in our billing system.",
          "Onboarding usually costs extra.",
          "We cannot include onboarding this time.",
          "Thanks for the quick reply.",
        ].join("\n"),
      ),
    ).toEqual([]);
  });

  it("CR-124 reads at most COMMITMENTS_PER_MESSAGE_MAX commitments from one message", () => {
    const text = Array.from(
      { length: COMMITMENTS_PER_MESSAGE_MAX + 3 },
      (_, at) => `Option ${String(at + 1)} is $${String(at + 10)} a month.`,
    ).join(" ");
    expect(commitmentsIn(text)).toHaveLength(COMMITMENTS_PER_MESSAGE_MAX);
  });

  it("CR-124 finds the addresses a reply names", () => {
    expect(addressesIn("Please contact Ana.Lee@Acme.example or ana.lee@acme.example.")).toEqual([
      "ana.lee@acme.example",
    ]);
  });
});
