/**
 * The figure of a commitment being kept (CR-133): the fields its kind takes
 * (a price's amount, currency and unit; a discount's percent; a term's
 * length), prefilled from what the AI read, checked here with words that say
 * what to fix, and sent as the confirm route's `value`. A promise or a next
 * step has no figure. Fields left empty keep no figure.
 */
import type { AccountWord } from "./messages.ts";
import type { Suggestion } from "./queries.ts";

export type CommitmentValue = NonNullable<Suggestion["value"]>;
export type CommitmentTerm = Extract<CommitmentValue, { type: "term" }>["term"];
export type FigureKind = Suggestion["kind"];

export const TERMS = [
  "payment_days",
  "trial_days",
  "contract_months",
  "price_lock_months",
] as const satisfies readonly CommitmentTerm[];

/** The fields as typed. */
export interface FigureDraft {
  readonly amount: string;
  readonly currency: string;
  readonly unit: string;
  readonly percent: string;
  readonly term: CommitmentTerm;
  readonly length: string;
}

export type FigureField = "amount" | "currency" | "percent" | "length";
export type FigureErrors = Partial<Record<FigureField, AccountWord>>;

const WHOLE_PERCENT = 100;
const CURRENCY = /^[A-Z]{3}$/;

/** The fields prefilled from a figure, empty where it says nothing. */
export function figureDraftOf(value: CommitmentValue | null): FigureDraft {
  const draft: FigureDraft = {
    amount: "",
    currency: "",
    unit: "",
    percent: "",
    term: "payment_days",
    length: "",
  };
  if (value === null) return draft;
  if (value.type === "price")
    return {
      ...draft,
      amount: String(value.amount),
      currency: value.currency,
      unit: value.period ?? "",
    };
  if (value.type === "discount") return { ...draft, percent: String(value.percent) };
  return { ...draft, term: value.term, length: String(value.amount) };
}

/**
 * A number as typed, in either convention; null when it is not one. Spaces
 * and apostrophes group thousands. With both a comma and a point, the last
 * one is the decimal mark ("1.234,50", "1,234.50"). A lone separator
 * followed by exactly three digits groups thousands ("1,000", "1.000");
 * otherwise one comma is a decimal mark ("49,90"), and repeated ones group.
 */
export function numberOf(text: string): number | null {
  const plain = text.replace(/[\s'\u2019]/g, "");
  if (plain === "") return null;
  const number = Number(withPoint(plain, decimalMark(plain)));
  return Number.isFinite(number) ? number : null;
}

function decimalMark(plain: string): "," | "." | null {
  const comma = plain.lastIndexOf(",");
  const point = plain.lastIndexOf(".");
  if (comma >= 0 && point >= 0) return comma > point ? "," : ".";
  if (comma < 0 && point < 0) return null;
  const mark = comma >= 0 ? "," : ".";
  const parts = plain.split(mark);
  return parts.length > 2 || /^\d{3}$/.test(parts[1] ?? "") ? null : mark;
}

/** The digits with the grouping marks left out and the decimal mark a point. */
function withPoint(plain: string, decimal: "," | "." | null): string {
  if (decimal === null) return plain.replace(/[.,]/g, "");
  const grouping = decimal === "," ? /\./g : /,/g;
  return plain.replace(grouping, "").replace(",", ".");
}

export type FigureReading =
  | { readonly ok: true; readonly value: CommitmentValue | null }
  | { readonly ok: false; readonly errors: FigureErrors };

/** The figure the fields state for this kind, or what to fix. */
export function readFigure(kind: FigureKind, draft: FigureDraft): FigureReading {
  if (kind === "price") {
    const [amountText, currency, unit] = [
      draft.amount.trim(),
      draft.currency.trim().toUpperCase(),
      draft.unit.trim(),
    ];
    if (amountText === "" && currency === "" && unit === "") return { ok: true, value: null };
    const amount = numberOf(amountText);
    const errors: FigureErrors = {
      ...(amount === null || amount <= 0 ? { amount: "account.figure.amountError" } : {}),
      ...(CURRENCY.test(currency) ? {} : { currency: "account.figure.currencyError" }),
    };
    if (amount === null || Object.keys(errors).length > 0) return { ok: false, errors };
    return {
      ok: true,
      value: { type: "price", amount, currency, period: unit === "" ? null : unit },
    };
  }
  if (kind === "discount") {
    if (draft.percent.trim() === "") return { ok: true, value: null };
    const percent = numberOf(draft.percent);
    if (percent === null || percent <= 0 || percent > WHOLE_PERCENT)
      return { ok: false, errors: { percent: "account.figure.percentError" } };
    return { ok: true, value: { type: "discount", percent } };
  }
  if (kind === "term") {
    if (draft.length.trim() === "") return { ok: true, value: null };
    const amount = numberOf(draft.length);
    if (amount === null || amount <= 0 || !Number.isInteger(amount))
      return { ok: false, errors: { length: "account.figure.lengthError" } };
    return { ok: true, value: { type: "term", term: draft.term, amount } };
  }
  return { ok: true, value: null };
}

/** Whether the term counts days or months: how its length is labelled. */
export function termCounts(term: CommitmentTerm): "days" | "months" {
  return term.endsWith("_days") ? "days" : "months";
}
