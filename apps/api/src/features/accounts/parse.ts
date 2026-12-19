/**
 * Reading commitments out of text we wrote, without a model (CR-124):
 * prices (a currency and an amount, with the period or unit after it),
 * discounts (a percentage off), terms (payment days, trial days, contract
 * length), and sentences that promise something or name a next step,
 * with or without a figure (CR-128: a cost waived, a price held for a
 * time, a start committed to with a time). A price locked for a number of
 * months or years is a term, `price_lock_months` (CR-130), so a draft that
 * locks it for another length is caught. The same readers find the
 * prices, discounts and terms a draft states, so the checker compares like
 * with like. Plain functions over strings.
 */
import {
  COMMITMENT_KEY_CHARACTERS,
  COMMITMENT_TEXT_MAX_CHARACTERS,
  COMMITMENTS_PER_MESSAGE_MAX,
} from "@ce/core/constants";
import type { CommitmentKind, CommitmentTerm, CommitmentValue } from "@ce/db";

export type PriceValue = Extract<CommitmentValue, { type: "price" }>;
export type TermValue = Extract<CommitmentValue, { type: "term" }>;

export interface ParsedCommitment {
  readonly kind: CommitmentKind;
  readonly text: string;
  readonly value: CommitmentValue | null;
  /** What makes it the same commitment again: its kind and value, or its words. */
  readonly key: string;
}

const SYMBOLS: Readonly<Record<string, string>> = {
  $: "USD",
  "€": "EUR",
  "£": "GBP",
  "₹": "INR",
  "¥": "JPY",
};
const CODES: Readonly<Record<string, string>> = {
  usd: "USD",
  dollar: "USD",
  dollars: "USD",
  eur: "EUR",
  euro: "EUR",
  euros: "EUR",
  gbp: "GBP",
  pound: "GBP",
  pounds: "GBP",
  inr: "INR",
  aud: "AUD",
  cad: "CAD",
  chf: "CHF",
};
const PERIODS: Readonly<Record<string, string>> = {
  month: "month",
  mo: "month",
  monthly: "month",
  year: "year",
  yr: "year",
  annum: "year",
  annually: "year",
  yearly: "year",
  week: "week",
  weekly: "week",
  user: "user",
  seat: "user",
  license: "user",
  licence: "user",
  invoice: "invoice",
};

const AMOUNT = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s?(k\b)?`;
const CODE = String.raw`(usd|eur|gbp|inr|aud|cad|chf|dollars?|euros?|pounds?)\b`;
// Not a price: "$2M in revenue", "$3 billion".
const NOT_A_PRICE = String.raw`(?!\d|[.,]\d|\s?(?:m|mm|bn|b|million|billion)\b)`;
const PRICE = new RegExp(
  [
    String.raw`([$€£₹¥])\s?${AMOUNT}${NOT_A_PRICE}`,
    String.raw`\b${CODE}\s?${AMOUNT}${NOT_A_PRICE}`,
    String.raw`\b${AMOUNT}${NOT_A_PRICE}\s?${CODE}`,
    // "49 €", as much of Europe writes it (CR-139); never the end of "49,90 €".
    String.raw`(?<![\d.,])${AMOUNT}${NOT_A_PRICE}\s?([$€£₹¥])`,
  ].join("|"),
  "gi",
);
const UNIT = String.raw`(?:\s?(?:\/|per\b|a\b|an\b|each\b)\s?(month|mo|year|yr|annum|week|user|seat|license|licence|invoice)\b|\s(monthly|annually|yearly|weekly)\b)`;
const UNIT_AT_START = new RegExp(`^${UNIT}`, "i");

const DISCOUNT =
  /(\d{1,2}(?:\.\d+)?)\s?(?:%|percent)\s?(?:off|discount)\b|\bdiscount of (\d{1,2}(?:\.\d+)?)\s?(?:%|percent)/gi;
const TERMS: readonly { readonly term: CommitmentTerm; readonly pattern: RegExp }[] = [
  { term: "payment_days", pattern: /\bnet[\s-]?(\d{1,3})\b/gi },
  { term: "trial_days", pattern: /\b(\d{1,3})[\s-]?days?\s(?:free\s)?trial\b/gi },
  {
    term: "contract_months",
    pattern:
      /\b(\d{1,2})[\s-]?(months?|years?)(?:'s)?\s(?:contract|term|commitment|agreement)\b|\b(annual|yearly)\s(?:contract|commitment|agreement)\b/gi,
  },
];
// A price held for a length of time (CR-130): "the price is locked for 12
// months", "we'll lock your rate for a year", "a 24-month price lock".
const LOCK_LENGTH = String.raw`(?:the\s(?:next|first)\s)?(\d{1,2}|a|one|two|three)[\s-](months?|years?)`;
const PRICE_WORD = String.raw`(?:price|prices|pricing|rate|rates|fee|fees)`;
const PRICE_LOCKS: readonly RegExp[] = [
  new RegExp(
    String.raw`\b${PRICE_WORD}\s(?:is|are|will be|stays|stay|remains?)\s(?:locked|fixed|frozen|guaranteed|held)(?:\sin)?\sfor\s${LOCK_LENGTH}\b`,
    "gi",
  ),
  new RegExp(
    String.raw`\b(?:lock|locked|locking|fix|freeze|hold)\s(?:in\s)?(?:the|your|this|that|our|these|those)\s${PRICE_WORD}\s(?:in\s)?for\s${LOCK_LENGTH}\b`,
    "gi",
  ),
  new RegExp(String.raw`\b${LOCK_LENGTH}\s(?:price|rate)\s(?:lock|guarantee|freeze)\b`, "gi"),
];
const COUNT_WORDS: Readonly<Record<string, number>> = { a: 1, one: 1, two: 2, three: 3 };
const MONTHS_PER_YEAR = 12;

const PROMISE =
  /\b(?:we|i)\s?(?:['’]ll|will|can)\s(?:guarantee|include|waive|honou?r|throw in|match|lock|extend|give you|provide)\b|\b(?:we|i)\s(?:promise|guarantee)\b/i;
const NEXT_STEP =
  /\bnext steps?\b|\b(?:we|i)\s?(?:['’]ll|will)\s(?:send|follow up|share|call|set up|get back)\b|\blet['’]s\s(?:schedule|book|set up|meet|talk)\b/i;
// Promises and terms with no figure (CR-128), each narrow on purpose: a
// cost waived ("at no extra cost", "free of charge"), a price held for a
// time ("the price is locked for 12 months"), and a start we commit to with
// a time ("we can start the week after you sign"). Questions are not read.
const NO_COST = /\b(?:at|for) no (?:extra |additional )?(?:cost|charge)\b|\bfree of charge\b/i;
const PRICE_HELD =
  /\b(?:price|prices|pricing|rate|rates|fee|fees)\s(?:is|are|will be|stays|stay|remains?)\s(?:locked|fixed|frozen|guaranteed|held)(?:\sin)?\s(?:for|until|through|till)\b/i;
const START_SOON =
  /\b(?:we|i)\s?(?:['’]ll|will|can)\s(?:start|begin|kick off|go live|get you live|have you live|onboard you|set you up)\b(?!\s(?:by|with)\b).*\b(?:today|tomorrow|this week|next week|next month|the week after|within|as soon as|right away|once you|after you|when you|on (?:monday|tuesday|wednesday|thursday|friday)|by (?:monday|tuesday|wednesday|thursday|friday|the end of))\b/i;
const UNPRICED_PROMISES: readonly RegExp[] = [NO_COST, PRICE_HELD, START_SOON];

function promises(sentence: string): boolean {
  if (PROMISE.test(sentence)) return true;
  if (sentence.endsWith("?")) return false;
  return UNPRICED_PROMISES.some((pattern) => pattern.test(sentence));
}

function amountOf(digits: string, thousands: string | undefined): number {
  const amount = Number(digits.replace(/,/g, ""));
  return thousands === undefined ? amount : amount * 1000;
}

/** "per user per month" is `user/month`; one unit is itself; none is null. */
function periodAfter(rest: string): string | null {
  const units: string[] = [];
  let remaining = rest;
  for (let at = 0; at < 2; at += 1) {
    const match = UNIT_AT_START.exec(remaining);
    const word = (match?.[1] ?? match?.[2])?.toLowerCase();
    if (match === null || word === undefined) break;
    units.push(PERIODS[word] ?? word);
    remaining = remaining.slice(match[0].length);
  }
  if (units.length === 0) return null;
  return [...new Set(units)].sort((a, b) => (a === "user" ? -1 : b === "user" ? 1 : 0)).join("/");
}

/** The prices in the text, each with its currency, amount and period (or null). */
export function pricesIn(text: string): PriceValue[] {
  const found: PriceValue[] = [];
  for (const match of text.matchAll(PRICE)) {
    const [, symbol, symbolDigits, symbolK, code, codeDigits, codeK, digits, k, trailing] = match;
    const [afterDigits, afterK, afterSymbol] = match.slice(10);
    const leading = symbol ?? afterSymbol;
    const currency =
      leading !== undefined ? SYMBOLS[leading] : CODES[(code ?? trailing ?? "").toLowerCase()];
    const amountDigits = symbolDigits ?? codeDigits ?? digits ?? afterDigits;
    if (currency === undefined || amountDigits === undefined) continue;
    found.push({
      type: "price",
      currency,
      amount: amountOf(amountDigits, symbolK ?? codeK ?? k ?? afterK),
      period: periodAfter(text.slice(match.index + match[0].length)),
    });
  }
  return found;
}

/**
 * The currency code a value names ("EUR", "usd", "€", "euros"), as prices
 * carry it; any other three letters are taken as a code; else null.
 */
export function currencyOf(value: string): string | null {
  const text = value.trim();
  const known = SYMBOLS[text] ?? CODES[text.toLowerCase()];
  if (known !== undefined) return known;
  return /^[a-z]{3}$/i.test(text) ? text.toUpperCase() : null;
}

/** The percentages the text offers off. */
export function discountsIn(text: string): number[] {
  return [...text.matchAll(DISCOUNT)].map((match) => Number(match[1] ?? match[2]));
}

/** How many months a price is locked for, each time the text locks one (CR-130). */
function priceLocksIn(text: string): TermValue[] {
  return PRICE_LOCKS.flatMap((pattern) =>
    [...text.matchAll(pattern)].map((match) => {
      const [, count = "", unit = ""] = match;
      const number = COUNT_WORDS[count.toLowerCase()] ?? Number(count);
      const months = /^year/i.test(unit) ? MONTHS_PER_YEAR : 1;
      return { type: "term" as const, term: "price_lock_months" as const, amount: number * months };
    }),
  );
}

/** Payment days, trial days, contract months and price locks the text names. */
export function termsIn(text: string): TermValue[] {
  const terms = TERMS.flatMap(({ term, pattern }) =>
    [...text.matchAll(pattern)].map((match) => {
      const [, count, unit, annual] = match;
      const months = annual !== undefined ? 12 : /^year/i.test(unit ?? "") ? 12 : 1;
      return { type: "term" as const, term, amount: Number(count ?? 1) * months };
    }),
  );
  const locks = new Map(priceLocksIn(text).map((lock) => [lock.amount, lock]));
  return [...terms, ...locks.values()];
}

/** The email addresses in the text, lower case, each once. */
export function addressesIn(text: string): string[] {
  const found = text.match(/[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi) ?? [];
  return [...new Set(found.map((address) => address.toLowerCase()))];
}

function sentencesOf(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.replace(/\s+/g, " ").trim())
    .filter((sentence) => sentence !== "");
}

function clipped(sentence: string): string {
  return sentence.length <= COMMITMENT_TEXT_MAX_CHARACTERS
    ? sentence
    : `${sentence.slice(0, COMMITMENT_TEXT_MAX_CHARACTERS - 3).trimEnd()}...`;
}

/** A value's identity: `price:USD:49:user/month`, `discount:20`, `term:trial_days:14`. */
export function valueKey(value: CommitmentValue): string {
  switch (value.type) {
    case "price":
      return `price:${value.currency}:${String(value.amount)}:${value.period ?? "-"}`;
    case "discount":
      return `discount:${String(value.percent)}`;
    case "term":
      return `term:${value.term}:${String(value.amount)}`;
  }
}

function structured(sentence: string): ParsedCommitment[] {
  const values: { kind: CommitmentKind; value: CommitmentValue }[] = [
    ...pricesIn(sentence).map((value) => ({ kind: "price" as const, value })),
    ...discountsIn(sentence).map((percent) => ({
      kind: "discount" as const,
      value: { type: "discount" as const, percent },
    })),
    ...termsIn(sentence).map((value) => ({ kind: "term" as const, value })),
  ];
  return values.map(({ kind, value }) => ({
    kind,
    text: clipped(sentence),
    value,
    key: valueKey(value),
  }));
}

/** The key that merges near-identical commitments: the kind and the start of the folded text. */
export function commitmentKey(kind: CommitmentKind, folded: string): string {
  return `${kind}:${folded.slice(0, COMMITMENT_KEY_CHARACTERS)}`;
}

function phrased(sentence: string): ParsedCommitment | null {
  const kind = promises(sentence) ? "promise" : NEXT_STEP.test(sentence) ? "next_step" : null;
  if (kind === null) return null;
  const text = clipped(sentence);
  return { kind, text, value: null, key: commitmentKey(kind, text.toLowerCase()) };
}

/** The commitments in text we wrote, each once, at most COMMITMENTS_PER_MESSAGE_MAX. */
export function commitmentsIn(text: string): ParsedCommitment[] {
  const found = new Map<string, ParsedCommitment>();
  for (const sentence of sentencesOf(text)) {
    // A question commits to nothing, even one naming a price (CR-139).
    if (sentence.endsWith("?")) continue;
    const values = structured(sentence);
    // A figure and a promise in one sentence are both kept (CR-139).
    const promise = phrased(sentence);
    // (A price lock is itself the promise: it is kept once, as its term.)
    const locked = values.some(
      ({ value }) => value?.type === "term" && value.term === "price_lock_months",
    );
    const each =
      values.length > 0 && (promise?.kind !== "promise" || locked) ? values : [...values, promise];
    for (const commitment of each)
      if (commitment !== null && !found.has(commitment.key)) found.set(commitment.key, commitment);
  }
  return [...found.values()].slice(0, COMMITMENTS_PER_MESSAGE_MAX);
}
