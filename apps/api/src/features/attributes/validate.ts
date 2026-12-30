/**
 * What makes an attribute and its value valid (CR-127). A key is lower
 * snake_case that says what it holds (`preferred_meeting_length_minutes`),
 * at most ATTRIBUTE_KEY_MAX_CHARACTERS; a `choice` attribute offers at
 * least one choice and at most ATTRIBUTE_CHOICES_MAX, each different, and
 * other types offer none. A value fits its type: text (trimmed, not empty,
 * at most ATTRIBUTE_VALUE_MAX_CHARACTERS), a finite number, yes or no as
 * true or false, one of the choices exactly, or an https address (CR-255).
 */
import {
  ATTRIBUTE_CHOICES_MAX,
  ATTRIBUTE_KEY_MAX_CHARACTERS,
  ATTRIBUTE_VALUE_MAX_CHARACTERS,
} from "@ce/core/constants";
import type { AttributeValue, AttributeValueType } from "@ce/db";

/** Lower snake_case: a letter, then letters and digits in words joined by one underscore. */
export const ATTRIBUTE_KEY_PATTERN = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;

export function isAttributeKey(key: string): boolean {
  return key.length <= ATTRIBUTE_KEY_MAX_CHARACTERS && ATTRIBUTE_KEY_PATTERN.test(key);
}

/** Why the choices do not suit the type, or null when they do. */
export function choicesProblem(
  valueType: AttributeValueType,
  choices: readonly string[] | null | undefined,
): string | null {
  const list = choices ?? [];
  if (valueType !== "choice")
    return list.length === 0 ? null : "only a choice attribute offers choices";
  if (list.length === 0) return "a choice attribute needs at least one choice";
  if (list.length > ATTRIBUTE_CHOICES_MAX)
    return `at most ${String(ATTRIBUTE_CHOICES_MAX)} choices`;
  if (list.some((each) => each.trim() === "" || each.length > ATTRIBUTE_VALUE_MAX_CHARACTERS))
    return `each choice has 1 to ${String(ATTRIBUTE_VALUE_MAX_CHARACTERS)} characters`;
  if (new Set(list.map((each) => each.trim().toLowerCase())).size !== list.length)
    return "each choice must differ";
  return null;
}

export interface ValueRule {
  readonly valueType: AttributeValueType;
  readonly choices: readonly string[] | null;
}

export type CheckedValue =
  | { readonly ok: true; readonly value: AttributeValue }
  | { readonly ok: false; readonly problem: string };

export function isHttps(text: string): boolean {
  const url = URL.canParse(text) ? new URL(text) : null;
  return url?.protocol === "https:" && url.hostname.includes(".");
}

/** The value to store, or what the type needs instead. */
export function checkValue(rule: ValueRule, value: unknown): CheckedValue {
  switch (rule.valueType) {
    case "text": {
      const text = typeof value === "string" ? value.trim() : "";
      if (text === "" || text.length > ATTRIBUTE_VALUE_MAX_CHARACTERS)
        return {
          ok: false,
          problem: `text of 1 to ${String(ATTRIBUTE_VALUE_MAX_CHARACTERS)} characters`,
        };
      return { ok: true, value: text };
    }
    case "number":
      return typeof value === "number" && Number.isFinite(value)
        ? { ok: true, value }
        : { ok: false, problem: "a number" };
    case "link": {
      const text = typeof value === "string" ? value.trim() : "";
      return isHttps(text) && text.length <= ATTRIBUTE_VALUE_MAX_CHARACTERS
        ? { ok: true, value: text }
        : { ok: false, problem: "an https address, such as https://example.com/page" };
    }
    case "yes_no":
      return typeof value === "boolean"
        ? { ok: true, value }
        : { ok: false, problem: "true for yes or false for no" };
    case "choice":
      return typeof value === "string" && (rule.choices ?? []).includes(value)
        ? { ok: true, value }
        : { ok: false, problem: `one of: ${(rule.choices ?? []).join(", ")}` };
  }
}

/** How a value reads to people and to agents: yes and no in words. */
export function valueText(value: AttributeValue): string {
  if (typeof value === "boolean") return value ? "yes" : "no";
  return String(value);
}
