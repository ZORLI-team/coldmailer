// CR-133: keeping a suggested commitment corrects its figure in fields that
// match its kind. A price takes an amount, a currency and a unit, a discount
// a percent, a term which term it is and its length, and a promise nothing.
// They are prefilled from the suggestion, checked with words that say what
// to fix, and sent as the confirm route's `value`.
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { figureDraftOf, readFigure } from "../src/components/account/figure.ts";
import {
  ACCOUNT,
  ACCOUNT_COMPANY,
  account,
  accountRoutes,
  commitment,
  KEEP_SUGGESTION,
  usualDiscount,
} from "./fixtures/account.ts";
import { companyRoutes } from "./fixtures/companies.ts";
import { installNetwork, json } from "./fixtures/fake-api.ts";
import { renderAppAt } from "./fixtures/render-app.tsx";
import { resetSdk } from "./fixtures/sdk.ts";

vi.mock("@buildbase/sdk/react", async () => (await import("./fixtures/sdk.ts")).sdkModule);

for (const name of ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"] as const)
  if (!(name in Element.prototype))
    Object.defineProperty(Element.prototype, name, { value: () => false });
if (!("scrollIntoView" in Element.prototype))
  Object.defineProperty(Element.prototype, "scrollIntoView", { value: () => undefined });

beforeEach(() => {
  resetSdk();
});

const TEAM_PRICE = usualDiscount({
  kind: "price",
  text: "The Team plan is $49 per user per month",
  value: { type: "price", currency: "USD", amount: 49, period: "user/month" },
});
const PRICE_LOCK = usualDiscount({
  kind: "term",
  text: "we'll hold this price for 12 months",
  value: { type: "term", term: "price_lock_months", amount: 12 },
});
const ONBOARDING = usualDiscount({
  kind: "promise",
  text: "our team handles the migration for you",
});

function keeping(suggestion: Record<string, unknown>) {
  return installNetwork(
    companyRoutes(
      accountRoutes({
        [ACCOUNT]: () => json(200, account({ suggestions: [suggestion] })),
        [KEEP_SUGGESTION]: () =>
          json(200, {
            commitment: commitment(),
            suggestion: { ...suggestion, status: "kept" },
          }),
      }),
    ),
  );
}

async function openKeep(text: string) {
  renderAppAt(`/companies/${ACCOUNT_COMPANY}`);
  await userEvent.click(await screen.findByRole("button", { name: `Keep: ${text}` }));
  return within(await screen.findByRole("dialog"));
}

describe("the figure when keeping a suggestion", () => {
  it("CR-133 a price's amount, currency and unit are prefilled, corrected and sent as its value", async () => {
    const network = keeping(TEAM_PRICE);
    const dialog = await openKeep("The Team plan is $49 per user per month");
    const amount = dialog.getByRole<HTMLInputElement>("textbox", { name: "Amount" });
    expect(amount.value).toBe("49");
    expect(dialog.getByRole<HTMLInputElement>("textbox", { name: "Currency" }).value).toBe("USD");
    const unit = dialog.getByRole<HTMLInputElement>("textbox", { name: "Per" });
    expect(unit.value).toBe("user/month");
    await userEvent.clear(amount);
    await userEvent.type(amount, "45");
    await userEvent.clear(unit);
    await userEvent.type(unit, "month");
    await userEvent.click(dialog.getByRole("button", { name: "Keep" }));
    expect(network.sent(KEEP_SUGGESTION)[0]?.body).toEqual({
      value: { type: "price", currency: "USD", amount: 45, period: "month" },
    });
  });

  it("CR-133 a term's length is prefilled with which term it is, and sent as its value", async () => {
    const network = keeping(PRICE_LOCK);
    const dialog = await openKeep("we'll hold this price for 12 months");
    expect(dialog.getByRole("combobox", { name: "Which term" }).textContent).toBe(
      "Price locked for",
    );
    const months = dialog.getByRole<HTMLInputElement>("textbox", { name: "Months" });
    expect(months.value).toBe("12");
    await userEvent.clear(months);
    await userEvent.type(months, "6");
    await userEvent.click(dialog.getByRole("button", { name: "Keep" }));
    expect(network.sent(KEEP_SUGGESTION)[0]?.body).toEqual({
      value: { type: "term", term: "price_lock_months", amount: 6 },
    });
  });

  it("CR-133 a promise has no figure fields and is kept with no value", async () => {
    const network = keeping(ONBOARDING);
    const dialog = await openKeep("our team handles the migration for you");
    expect(dialog.queryByRole("textbox", { name: "Amount" })).toBeNull();
    expect(dialog.queryByRole("textbox", { name: "Percent off" })).toBeNull();
    expect(dialog.queryByRole("combobox", { name: "Which term" })).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: "Keep" }));
    expect(network.sent(KEEP_SUGGESTION)[0]?.body).toEqual({ value: null });
  });

  it("CR-133 a wrong figure is not sent: each field says what to fix and the first takes focus", async () => {
    const network = keeping(TEAM_PRICE);
    const dialog = await openKeep("The Team plan is $49 per user per month");
    const amount = dialog.getByRole<HTMLInputElement>("textbox", { name: "Amount" });
    const currency = dialog.getByRole<HTMLInputElement>("textbox", { name: "Currency" });
    await userEvent.clear(amount);
    await userEvent.type(amount, "forty");
    await userEvent.clear(currency);
    await userEvent.type(currency, "US");
    await userEvent.click(dialog.getByRole("button", { name: "Keep" }));
    expect(
      await dialog.findByText("Enter the amount as a number above 0, such as 49."),
    ).toBeTruthy();
    expect(
      dialog.getByText("Enter a three-letter currency code, such as USD or EUR."),
    ).toBeTruthy();
    expect(amount.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(amount);
    expect(network.sent(KEEP_SUGGESTION)).toHaveLength(0);
    await userEvent.clear(amount);
    await userEvent.type(amount, "1,200");
    await userEvent.clear(currency);
    await userEvent.type(currency, "eur");
    await userEvent.click(dialog.getByRole("button", { name: "Keep" }));
    expect(network.sent(KEEP_SUGGESTION)[0]?.body).toEqual({
      value: { type: "price", currency: "EUR", amount: 1200, period: "user/month" },
    });
  });

  it("CR-133 changing the kind shows that kind's fields, and a discount takes a percent", async () => {
    const network = keeping(usualDiscount());
    const dialog = await openKeep("the usual discount applies to your first order");
    const percent = dialog.getByRole<HTMLInputElement>("textbox", { name: "Percent off" });
    expect(percent.value).toBe("");
    await userEvent.type(percent, "120");
    await userEvent.click(dialog.getByRole("button", { name: "Keep" }));
    expect(
      await dialog.findByText("Enter a percent above 0 and up to 100, such as 10."),
    ).toBeTruthy();
    await userEvent.clear(percent);
    await userEvent.type(percent, "10");
    await userEvent.click(dialog.getByRole("combobox", { name: "Kind" }));
    await userEvent.click(await screen.findByRole("option", { name: "Term" }));
    expect(dialog.queryByRole("textbox", { name: "Percent off" })).toBeNull();
    await userEvent.click(dialog.getByRole("combobox", { name: "Which term" }));
    await userEvent.click(await screen.findByRole("option", { name: "Free trial" }));
    await userEvent.type(dialog.getByRole("textbox", { name: "Days" }), "14");
    await userEvent.click(dialog.getByRole("button", { name: "Keep" }));
    expect(network.sent(KEEP_SUGGESTION)[0]?.body).toEqual({
      kind: "term",
      value: { type: "term", term: "trial_days", amount: 14 },
    });
  });
});

describe("reading the figure fields", () => {
  it("CR-133 empty fields keep no figure; a term's length must be a whole number", () => {
    const empty = figureDraftOf(null);
    expect(readFigure("price", empty)).toEqual({ ok: true, value: null });
    expect(readFigure("discount", empty)).toEqual({ ok: true, value: null });
    expect(readFigure("term", empty)).toEqual({ ok: true, value: null });
    expect(readFigure("next_step", { ...empty, amount: "5" })).toEqual({ ok: true, value: null });
    expect(readFigure("term", { ...empty, length: "1.5" })).toEqual({
      ok: false,
      errors: { length: "account.figure.lengthError" },
    });
    // A unit alone is not a price: the amount and currency are asked for.
    expect(readFigure("price", { ...empty, unit: "month" })).toEqual({
      ok: false,
      errors: { amount: "account.figure.amountError", currency: "account.figure.currencyError" },
    });
  });
});
