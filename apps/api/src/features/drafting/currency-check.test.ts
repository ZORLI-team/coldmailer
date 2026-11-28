// CR-128: prices in another currency. A draft's price in a currency the
// account has no price in is neither the same price nor a contradiction: it
// is a different currency, to be checked (`price_currency_differs`), never
// converted. The company's `price_quote_currency` attribute, when it names a
// currency, is the one expected: a price in any other currency is to be
// checked. Prices in the same currency are compared as before.
import { describe, expect, it } from "vitest";
import { checkDraft } from "./check/checker.ts";
import { expectedCurrency } from "./check/commitments.ts";
import type { AccountLayer, AttributesLayer, DraftingContext } from "./context/layers.ts";
import { cleanAnswer, contextFixture } from "./fixtures/context.ts";

const ACCOUNT: AccountLayer = {
  commitments: [
    {
      label: "A1",
      id: "cmt-1",
      kind: "price",
      text: "The Team plan is $49 per user per month.",
      value: { type: "price", currency: "USD", amount: 49, period: "user/month" },
      to: "Raj Patel (Head of Ops)",
      at: "2026-11-03T10:00:00.000Z",
    },
  ],
  notes: [],
  relationships: [],
};

function quotedIn(value: string): AttributesLayer {
  return {
    company: [
      {
        key: "price_quote_currency",
        title: "Quote currency",
        description: "Quote prices in this currency.",
        value,
      },
    ],
    contact: [],
    sender: [],
  };
}

function context(
  account: AccountLayer | null,
  attributes: AttributesLayer | null,
): DraftingContext {
  const base = contextFixture();
  return {
    ...base,
    offer: base.offer === null ? null : { ...base.offer, pricingPublished: true },
    account,
    attributes,
  };
}

function priceChecks(
  body: string,
  account: AccountLayer | null,
  attributes: AttributesLayer | null,
) {
  return checkDraft(cleanAnswer({ body }), context(account, attributes))
    .filter(
      (failure) =>
        failure.check === "commitment_conflict" || failure.check === "price_currency_differs",
    )
    .map((failure) => [failure.check, failure.detail]);
}

describe("figures from attributes", () => {
  it("CR-128 a reply may name a figure an attribute gives; one no layer gives is still unsupported", () => {
    const length: AttributesLayer = {
      company: [],
      contact: [
        {
          key: "preferred_meeting_length_minutes",
          title: "Meeting length",
          description: "Propose meetings of this many minutes.",
          value: "25",
        },
      ],
      sender: [],
    };
    const figures = (body: string, attributes: AttributesLayer | null) =>
      checkDraft(cleanAnswer({ body }), context(null, attributes))
        .filter((failure) => failure.check === "unsupported_figure")
        .map((failure) => failure.detail);
    expect(figures("Would a 25-minute call work?", length)).toEqual([]);
    expect(figures("Would a 25-minute call work?", null)).toEqual(["25"]);
    expect(figures("Would a 35-minute call work?", length)).toEqual(["35"]);
  });
});

describe("prices in another currency", () => {
  it("CR-128 a price in a currency the account has no price in is to be checked, not a contradiction", () => {
    expect(priceChecks("It is €45 per user per month.", ACCOUNT, null)).toEqual([
      [
        "price_currency_differs",
        "EUR 45 per user/month; already said in another currency: USD 49 per user/month; check the currency, never convert",
      ],
    ]);
    // Not the same price either: a figure that happens to match is still checked.
    expect(priceChecks("It is €49 per user per month.", ACCOUNT, null)).toEqual([
      [
        "price_currency_differs",
        "EUR 49 per user/month; already said in another currency: USD 49 per user/month; check the currency, never convert",
      ],
    ]);
  });

  it("CR-128 prices in the account's currency are compared as before", () => {
    expect(priceChecks("It is $49 per user per month.", ACCOUNT, null)).toEqual([]);
    expect(priceChecks("It is $59 per user per month.", ACCOUNT, null)).toEqual([
      ["commitment_conflict", "USD 59 per user/month; already said: USD 49 per user/month"],
    ]);
    expect(priceChecks("It is €45 per user per month.", null, null)).toEqual([]);
  });

  it("CR-128 the company's price_quote_currency is the expected currency; another is to be checked", () => {
    const eur = quotedIn("EUR");
    expect(priceChecks("It is €45 per user per month.", null, eur)).toEqual([]);
    expect(priceChecks("It is $45 per user per month.", null, eur)).toEqual([
      [
        "price_currency_differs",
        "USD 45 per user/month; this company is quoted in EUR; check the currency, never convert",
      ],
    ]);
    // What the account holds in another currency does not make a draft in the expected one fail.
    expect(priceChecks("It is €45 per user per month.", ACCOUNT, eur)).toEqual([]);
    // Even the price already said is to be checked when it is not in the expected currency.
    expect(
      priceChecks("It is $49 per user per month.", ACCOUNT, eur).map(([check]) => check),
    ).toEqual(["price_currency_differs"]);
    // Prices in the expected currency are still compared with the account's.
    expect(
      priceChecks("It is $59 per user per month.", ACCOUNT, quotedIn("USD")).map(
        ([check]) => check,
      ),
    ).toEqual(["commitment_conflict"]);
  });

  it("CR-128 reads the expected currency from a code, a symbol or a name, and ignores anything else", () => {
    expect(expectedCurrency(quotedIn("eur"))).toBe("EUR");
    expect(expectedCurrency(quotedIn("€"))).toBe("EUR");
    expect(expectedCurrency(quotedIn("pounds"))).toBe("GBP");
    expect(expectedCurrency(quotedIn("SEK"))).toBe("SEK");
    expect(expectedCurrency(quotedIn("the local one"))).toBeNull();
    expect(expectedCurrency(null)).toBeNull();
    expect(priceChecks("It is $45 per user per month.", null, quotedIn("the local one"))).toEqual(
      [],
    );
  });
});
