/**
 * The account checks (CR-124, CR-128): a draft may not state a price,
 * discount or term that contradicts what was already said to someone at
 * the company. The draft's prices, discounts and terms are read as
 * commitments are (`accounts/parse.ts`); one contradicts the account when
 * the account records the same kind (a price in the same currency and a
 * matching period or none, a discount, the same term) and none with its
 * value (`commitment_conflict`).
 *
 * Currencies are never converted (CR-128). A price in a currency the
 * account has no price in is neither the same price nor a contradiction:
 * when the account records prices only in other currencies, it is a
 * different currency, to be checked (`price_currency_differs`). When the
 * company's `price_quote_currency` attribute (CR-127) names a currency,
 * that is the expected one: a price in any other currency is to be checked
 * whatever the account holds.
 */
import {
  currencyOf,
  discountsIn,
  pricesIn,
  termsIn,
  type PriceValue,
} from "../../accounts/parse.ts";
import type { AccountLayer, AttributesLayer } from "../context/layers.ts";
import type { DraftCheck } from "../events.ts";

export interface CommitmentFailure {
  readonly check: DraftCheck;
  /** The value that contradicts, for the regeneration prompt. Never logged. */
  readonly detail: string;
}

const CHECK = "commitment_conflict" as const;
const CURRENCY_CHECK = "price_currency_differs" as const;
/** The company attribute that names the currency its prices are quoted in (CR-127). */
export const QUOTE_CURRENCY_KEY = "price_quote_currency";

function priceText(price: PriceValue): string {
  return `${price.currency} ${String(price.amount)}${price.period === null ? "" : ` per ${price.period}`}`;
}

/** Whether two prices can be compared: one currency, and one period (or either says none). */
function comparable(a: PriceValue, b: PriceValue): boolean {
  return (
    a.currency === b.currency && (a.period === null || b.period === null || a.period === b.period)
  );
}

/** The currency the company's prices are quoted in, when its attribute names one. */
export function expectedCurrency(attributes: AttributesLayer | null): string | null {
  const value = attributes?.company.find((item) => item.key === QUOTE_CURRENCY_KEY)?.value;
  return value === undefined ? null : currencyOf(value);
}

function priceFailures(
  body: string,
  prices: readonly PriceValue[],
  expected: string | null,
): CommitmentFailure[] {
  const failures: CommitmentFailure[] = [];
  for (const price of pricesIn(body)) {
    if (expected !== null && price.currency !== expected) {
      failures.push({
        check: CURRENCY_CHECK,
        detail: `${priceText(price)}; this company is quoted in ${expected}; check the currency, never convert`,
      });
      continue;
    }
    const sameCurrency = prices.filter((each) => each.currency === price.currency);
    if (expected === null && prices.length > 0 && sameCurrency.length === 0) {
      failures.push({
        check: CURRENCY_CHECK,
        detail: `${priceText(price)}; already said in another currency: ${prices.map(priceText).join(", ")}; check the currency, never convert`,
      });
      continue;
    }
    const recorded = sameCurrency.filter((each) => comparable(each, price));
    if (recorded.length > 0 && !recorded.some((each) => each.amount === price.amount))
      failures.push({
        check: CHECK,
        detail: `${priceText(price)}; already said: ${recorded.map(priceText).join(", ")}`,
      });
  }
  return failures;
}

export function commitmentFailures(
  body: string,
  account: AccountLayer | null,
  attributes: AttributesLayer | null = null,
): CommitmentFailure[] {
  const values = account?.commitments.flatMap((each) => (each.value === null ? [] : [each.value]));
  const expected = expectedCurrency(attributes);
  if ((values === undefined || values.length === 0) && expected === null) return [];
  const all = values ?? [];
  const failures = priceFailures(
    body,
    all.filter((value) => value.type === "price"),
    expected,
  );
  const discounts = all.flatMap((value) => (value.type === "discount" ? [value.percent] : []));
  for (const percent of discountsIn(body))
    if (discounts.length > 0 && !discounts.includes(percent))
      failures.push({
        check: CHECK,
        detail: `${String(percent)}% off; already said: ${discounts.map((each) => `${String(each)}%`).join(", ")}`,
      });
  const terms = all.filter((value) => value.type === "term");
  for (const term of termsIn(body)) {
    const recorded = terms.filter((each) => each.term === term.term);
    if (recorded.length > 0 && !recorded.some((each) => each.amount === term.amount))
      failures.push({
        check: CHECK,
        detail: `${term.term} ${String(term.amount)}; already said: ${recorded.map((each) => String(each.amount)).join(", ")}`,
      });
  }
  return failures;
}
