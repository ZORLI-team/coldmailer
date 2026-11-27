/**
 * The account check (CR-124): a draft may not state a price, discount or
 * term that contradicts what was already said to someone at the company.
 * The draft's prices, discounts and terms are read as commitments are
 * (`accounts/parse.ts`); one contradicts the account when the account
 * records the same kind (a price in the same currency and a matching
 * period or none, a discount, the same term) and none with its value.
 */
import { discountsIn, pricesIn, termsIn, type PriceValue } from "../../accounts/parse.ts";
import type { AccountLayer } from "../context/layers.ts";
import type { DraftCheck } from "../events.ts";

export interface CommitmentFailure {
  readonly check: DraftCheck;
  /** The value that contradicts, for the regeneration prompt. Never logged. */
  readonly detail: string;
}

const CHECK = "commitment_conflict" as const;

function priceText(price: PriceValue): string {
  return `${price.currency} ${String(price.amount)}${price.period === null ? "" : ` per ${price.period}`}`;
}

/** Whether two prices can be compared: one currency, and one period (or either says none). */
function comparable(a: PriceValue, b: PriceValue): boolean {
  return (
    a.currency === b.currency && (a.period === null || b.period === null || a.period === b.period)
  );
}

export function commitmentFailures(
  body: string,
  account: AccountLayer | null,
): CommitmentFailure[] {
  const values = account?.commitments.flatMap((each) => (each.value === null ? [] : [each.value]));
  if (values === undefined || values.length === 0) return [];
  const failures: CommitmentFailure[] = [];
  const prices = values.filter((value) => value.type === "price");
  for (const price of pricesIn(body)) {
    const recorded = prices.filter((each) => comparable(each, price));
    if (recorded.length > 0 && !recorded.some((each) => each.amount === price.amount))
      failures.push({
        check: CHECK,
        detail: `${priceText(price)}; already said: ${recorded.map(priceText).join(", ")}`,
      });
  }
  const discounts = values.flatMap((value) => (value.type === "discount" ? [value.percent] : []));
  for (const percent of discountsIn(body))
    if (discounts.length > 0 && !discounts.includes(percent))
      failures.push({
        check: CHECK,
        detail: `${String(percent)}% off; already said: ${discounts.map((each) => `${String(each)}%`).join(", ")}`,
      });
  const terms = values.filter((value) => value.type === "term");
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
