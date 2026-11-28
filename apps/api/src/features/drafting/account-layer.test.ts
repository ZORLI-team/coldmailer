// CR-124: the account layer of drafting context. A draft that states a
// price, discount or term other than what the company was already told
// fails `commitment_conflict` (only against the same kind, currency and
// period); figures the account gives may be used; the layer is rendered
// last and never trimmed, while the colleague threads lose the text we last
// sent them at the thread trim.
import { describe, expect, it } from "vitest";
import { checkDraft } from "./check/checker.ts";
import type { AccountLayer, DraftingContext } from "./context/layers.ts";
import { fitContext } from "./context/trim.ts";
import { cleanAnswer, contextFixture } from "./fixtures/context.ts";
import { renderContext } from "./prompts/context-v3.ts";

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
    {
      label: "A2",
      id: "cmt-2",
      kind: "discount",
      text: "15% off a yearly plan.",
      value: { type: "discount", percent: 15 },
      to: "Raj Patel (Head of Ops)",
      at: "2026-11-03T10:00:00.000Z",
    },
    {
      label: "A3",
      id: "cmt-3",
      kind: "term",
      text: "Net 30.",
      value: { type: "term", term: "payment_days", amount: 30 },
      to: null,
      at: "2026-11-04T10:00:00.000Z",
    },
  ],
  notes: ["Ana signs off on tools."],
  relationships: ["Raj Patel introduced Ana Lee"],
};

function withAccount(): DraftingContext {
  const base = contextFixture();
  return {
    ...base,
    offer: base.offer === null ? null : { ...base.offer, pricingPublished: true },
    account: ACCOUNT,
  };
}

function conflicts(body: string) {
  return checkDraft(cleanAnswer({ body }), withAccount())
    .filter((failure) => failure.check === "commitment_conflict")
    .map((failure) => failure.detail);
}

describe("the account layer", () => {
  it("CR-124 a different price, discount or term than the company was told fails commitment_conflict", () => {
    expect(conflicts("Hi Priya, it is $59 per user per month.")).toEqual([
      "USD 59 per user/month; already said: USD 49 per user/month",
    ]);
    expect(conflicts("Hi Priya, it is $59.")).toHaveLength(1);
    expect(conflicts("We can do 20% off.")).toEqual(["20% off; already said: 15%"]);
    expect(conflicts("Payment is net 45.")).toEqual(["payment_days 45; already said: 30"]);
  });

  it("CR-124 the same values, and prices in another currency or period, do not conflict", () => {
    expect(conflicts("As I mentioned to Raj, $49 per user per month, 15% off, net 30.")).toEqual(
      [],
    );
    expect(conflicts("Or €45 per user per month, or $490 a year.")).toEqual([]);
    expect(
      checkDraft(cleanAnswer({ body: "Hi Priya, $59 per user per month." }), contextFixture())
        .map((failure) => failure.check)
        .includes("commitment_conflict"),
    ).toBe(false);
  });

  it("CR-124 figures the account gives may be named", () => {
    const failures = checkDraft(
      cleanAnswer({
        body: "Hi Priya,\n\nAs I mentioned to Raj, it is $49 per user per month.\n\nWould a short call help? Pick a time: https://cal.example/sam",
      }),
      withAccount(),
    );
    expect(failures.map((failure) => failure.check)).not.toContain("unsupported_figure");
  });

  it("CR-124 renders the account after scheduling, and says when nothing is recorded", () => {
    const text = renderContext(withAccount());
    expect([...text.matchAll(/^## (\d+) /gm)].map((match) => Number(match[1]))).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
    ]);
    expect(text).toContain('A2 [discount] 2026-11-03T10:00:00.000Z, to <untrusted label="to">');
    expect(text).toContain("Never quote a different price");
    expect(renderContext(contextFixture())).toContain(
      "## 11 Account\nNothing recorded for this company yet.",
    );
  });

  it("CR-124 the thread trim drops what we last sent colleagues; the account is never trimmed", () => {
    const base = withAccount();
    const context: DraftingContext = {
      ...base,
      thread: {
        ...base.thread,
        colleagues: [
          {
            subject: "Supplier payments",
            at: "2026-11-03T10:00:00.000Z",
            summary: "Asked about price.",
            with: "Raj Patel",
            lastSent: "The Team plan is $49 per user per month. ".repeat(10),
          },
        ],
      },
      memory: null,
    };
    const fitted = fitContext(context, renderContext(context).length - 1);
    expect(fitted.trims).toContain("thread");
    expect(fitted.thread.colleagues[0]).toMatchObject({ with: "Raj Patel", lastSent: null });
    expect(fitted.account).toEqual(ACCOUNT);
  });
});
