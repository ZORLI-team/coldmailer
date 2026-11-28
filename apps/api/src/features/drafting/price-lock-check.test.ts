// CR-130: a price locked for a length of time is a term
// (`price_lock_months`), so a draft that locks the price for a different
// length than the company was told fails `commitment_conflict`, and one that
// states the same length, in months or years, never does.
import { describe, expect, it } from "vitest";
import { commitmentsIn } from "../accounts/parse.ts";
import { checkDraft } from "./check/checker.ts";
import type { AccountLayer, DraftingContext } from "./context/layers.ts";
import { cleanAnswer, contextFixture } from "./fixtures/context.ts";

const TOLD = "The price is locked for 12 months.";

function told(text: string): AccountLayer {
  const [commitment] = commitmentsIn(text);
  if (commitment === undefined) throw new Error("nothing read");
  return {
    commitments: [
      {
        label: "A1",
        id: "cmt-1",
        kind: commitment.kind,
        text: commitment.text,
        value: commitment.value,
        to: "Raj Patel (Head of Ops)",
        at: "2026-11-03T10:00:00.000Z",
      },
    ],
    notes: [],
    relationships: [],
  };
}

function conflicts(body: string, account: AccountLayer = told(TOLD)) {
  const context: DraftingContext = { ...contextFixture(), account };
  return checkDraft(cleanAnswer({ body }), context)
    .filter((failure) => failure.check === "commitment_conflict")
    .map((failure) => failure.detail);
}

describe("the price lock is a term", () => {
  it("CR-130 a lock with its length is stored as a term with a comparable value", () => {
    expect(commitmentsIn(TOLD)).toMatchObject([
      { kind: "term", value: { type: "term", term: "price_lock_months", amount: 12 } },
    ]);
  });

  it("CR-130 a draft that locks the price for a different length fails commitment_conflict", () => {
    expect(conflicts("Hi Raj,\n\nWe can lock your price for 6 months.")).toEqual([
      "price_lock_months 6; already said: 12",
    ]);
    expect(conflicts("Your rate stays fixed for two years.")).toEqual([
      "price_lock_months 24; already said: 12",
    ]);
  });

  it("CR-130 a draft that states the same length, or no lock, is never flagged", () => {
    expect(conflicts("As promised, the price is locked for 12 months.")).toEqual([]);
    expect(conflicts("Your rate stays fixed for a year.")).toEqual([]);
    expect(conflicts("It comes with a 12-month price lock.")).toEqual([]);
    expect(conflicts("Happy to walk you through the setup.")).toEqual([]);
    expect(conflicts("Your pricing stays fixed until the renewal.")).toEqual([]);
    // No lock told: nothing to contradict.
    expect(conflicts("We can lock your price for 6 months.", told("Net 30."))).toEqual([]);
  });
});
