/** Reading a number a person typed, the same way everywhere (CR-225). */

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
