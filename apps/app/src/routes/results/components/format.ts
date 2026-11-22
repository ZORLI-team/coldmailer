/** Numbers on the results screens: counts with separators, shares as percentages. */
const COUNT = new Intl.NumberFormat("en-GB");
const SHARE = new Intl.NumberFormat("en-GB", { style: "percent", maximumFractionDigits: 1 });

export function countOf(value: number): string {
  return COUNT.format(value);
}

/** `part` as a share of `whole`; nothing to share is 0%. */
export function shareOf(part: number, whole: number): string {
  return SHARE.format(whole === 0 ? 0 : part / whole);
}

/** The ratio itself, for drawing (0 to 1). */
export function ratioOf(part: number, whole: number): number {
  return whole === 0 ? 0 : part / whole;
}
