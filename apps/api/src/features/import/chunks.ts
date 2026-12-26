/** Splitting long lists for D1, which binds at most D1_BOUND_PARAMETERS_MAX values to one statement. */
import { D1_BOUND_PARAMETERS_MAX } from "@ce/core/constants";

/** Room left for the workspace filter and other values a statement binds. */
const OTHER_VALUES = 2;

/** `items` in parts of `size`: for a list that is bound as one JSON value. */
export function partsOf<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let at = 0; at < items.length; at += size) out.push(items.slice(at, at + size));
  return out;
}

/** `items` in slices small enough to bind `valuesEach` values for each. */
export function slices<T>(items: readonly T[], valuesEach = 1): T[][] {
  return partsOf(
    items,
    Math.max(1, Math.floor((D1_BOUND_PARAMETERS_MAX - OTHER_VALUES) / valuesEach)),
  );
}
