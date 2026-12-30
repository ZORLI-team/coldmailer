/**
 * Reading a draft's text for the code checks: its words, the figures it
 * names, the prices and the links in it. Plain functions over strings; the
 * draft is an agent's output and is only read, never run.
 */

/** Figures such as 40, 1,200, 3.5 or 25%: leading zeros and thousands separators dropped. */
const FIGURE = /\d+(?:[.,:]\d+)*%?/g;

export function figuresOf(text: string): string[] {
  return [...text.matchAll(FIGURE)].map((match) => normaliseFigure(match[0]));
}

function normaliseFigure(figure: string): string {
  return figure
    .replace(/,(?=\d{3}\b)/g, "")
    .replace(/[.,:]$/, "")
    .split(/([.:])/)
    .map((part) => (/^\d+$/.test(part) ? String(Number(part)) : part))
    .join("");
}

export function wordCount(text: string): number {
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

const PRICE = new RegExp(
  [
    String.raw`[$€£¥₹]\s?\d`,
    String.raw`\d\s?[$€£¥₹]`,
    String.raw`\d[\d,.]*\s?(?:usd|eur|gbp|inr|dollars?|euros?|pounds?)\b`,
    String.raw`\d[\d,.]*\s?(?:\/|per |a )\s?(?:mo|month|year|yr|user|seat|invoice)\b`,
  ].join("|"),
  "i",
);

/** Whether the text names a price. */
export function namesPrice(text: string): boolean {
  return PRICE.test(text);
}

const PRICE_WITH_AMOUNT = new RegExp(
  String.raw`[$€£¥₹]\s?\d[\d,.]*|\d[\d,.]*\s?(?:[$€£¥₹]|usd|eur|gbp|inr|dollars?|euros?|pounds?)`,
  "gi",
);

/** Whether the text names a price other than these amounts, such as a commission the offer gives (CR-254). */
export function namesOtherPrice(text: string, allowed: ReadonlySet<string>): boolean {
  return namesPrice(
    text.replace(PRICE_WITH_AMOUNT, (match) =>
      figuresOf(match).every((figure) => allowed.has(figure)) ? "" : match,
    ),
  );
}

/** The figures that are amounts of a price in the text. */
export function priceFiguresOf(text: string): string[] {
  return [...text.matchAll(PRICE_WITH_AMOUNT)].flatMap((match) => figuresOf(match[0]));
}

// A bare domain with no path ("acme.io") counts too when it ends in a common top-level
// domain (CR-139); file names such as "report.pdf" do not.
const LINK =
  /\bhttps?:\/\/[^\s<>()"']+|\bwww\.[^\s<>()"']+|(?<![@\w.-])[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}\/[^\s<>()"']*|(?<![@\w.-])[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|ai|app|dev|biz|info|us|uk|de|fr|eu|in|ca|au|nl|es|it|xyz|me|so|ly|sh|tech|cloud)\b(?![@\w-])/gi;

/** The links in the text, trailing punctuation dropped. */
export function linksOf(text: string): string[] {
  return [...text.matchAll(LINK)].map((match) => match[0].replace(/[.,;:!?]+$/, ""));
}

function hostOf(link: string): string | null {
  try {
    const url = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`);
    return url.host.toLowerCase().replace(/^www\./, "");
  } catch {
    // Not a URL at all: it matches no allowed host.
    return null;
  }
}

function withoutScheme(link: string): string {
  return link
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/+$/, "")
    .toLowerCase();
}

/** Whether `link` is the booking link (or below it), on the product site's host, or one made for the reply. */
export function linkAllowed(
  link: string,
  allowed: { bookingLink: string | null; productUrl: string | null; made?: readonly string[] },
): boolean {
  if (allowed.made?.includes(link) === true) return true;
  if (
    allowed.bookingLink !== null &&
    withoutScheme(link).startsWith(withoutScheme(allowed.bookingLink))
  )
    return true;
  const host = hostOf(link);
  return allowed.productUrl !== null && host !== null && host === hostOf(allowed.productUrl);
}

/** Whitespace collapsed, lower case: for finding one text inside another. */
export function flat(text: string): string {
  return text.replace(/\s+/g, " ").trim().toLowerCase();
}
