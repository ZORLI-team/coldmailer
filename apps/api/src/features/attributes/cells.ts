/**
 * Attribute values as a spreadsheet writes them (CR-261): the text of one
 * cell becomes the value its attribute's type stores, or null when it does
 * not fit. Numbers may have thousands parted by commas and end in k or m
 * ("1.2M"), yes and no may be y, n, true, false, 1 or 0, a choice is matched
 * in any case, and a link may leave out `https://`.
 */
import type { AttributeValue } from "@ce/db";
import { checkValue, type ValueRule } from "./validate.ts";

const NUMBER = /^([+-]?)(\d{1,3}(?:,\d{3})+|\d+)?(\.\d+)?\s?([kKmM])?$/;
const TIMES: Readonly<Record<string, number>> = { k: 1000, m: 1_000_000 };
const YES = new Set(["yes", "y", "true", "1"]);
const NO = new Set(["no", "n", "false", "0"]);
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
/** Enough digits to undo what multiplying a decimal adds: 1.1M is 1100000. */
const DIGITS = 15;

function numberOf(text: string): number | null {
  const match = NUMBER.exec(text);
  if (match === null) return null;
  const [, sign = "", whole = "", part = "", unit = ""] = match;
  if (whole === "" && part === "") return null;
  const typed = Number(`${sign}${whole.replaceAll(",", "") || "0"}${part}`);
  return Number((typed * (TIMES[unit.toLowerCase()] ?? 1)).toPrecision(DIGITS));
}

function typed({ valueType, choices }: ValueRule, text: string): unknown {
  switch (valueType) {
    case "number":
      return numberOf(text);
    case "yes_no": {
      const word = text.toLowerCase();
      return YES.has(word) ? true : NO.has(word) ? false : null;
    }
    case "choice":
      return choices?.find((choice) => choice.toLowerCase() === text.toLowerCase());
    case "link":
      return SCHEME.test(text) ? text : `https://${text}`;
    case "text":
      return text;
  }
}

/** The value a cell's text stands for, or null when it does not fit the type. */
export function valueOfCell(rule: ValueRule, text: string): AttributeValue | null {
  const checked = checkValue(rule, typed(rule, text.trim()));
  return checked.ok ? checked.value : null;
}
