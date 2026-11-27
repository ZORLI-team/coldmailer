// CR-127: what makes an attribute valid. A key is lower snake_case that
// says what it holds, within ATTRIBUTE_KEY_MAX_CHARACTERS; only a choice
// attribute offers choices, at least one, each different; a value fits its
// type (text, a number, yes or no, one of the choices).
import {
  ATTRIBUTE_CHOICES_MAX,
  ATTRIBUTE_KEY_MAX_CHARACTERS,
  ATTRIBUTE_VALUE_MAX_CHARACTERS,
} from "@ce/core/constants";
import { describe, expect, it } from "vitest";
import { checkValue, choicesProblem, isAttributeKey, valueText } from "./validate.ts";

describe("attribute definitions", () => {
  it("CR-127 a key is lower snake_case within ATTRIBUTE_KEY_MAX_CHARACTERS", () => {
    for (const key of ["preferred_meeting_length_minutes", "price_quote_currency", "tier2", "a"])
      expect(isAttributeKey(key), key).toBe(true);
    for (const key of [
      "",
      "Price",
      "price-currency",
      "price currency",
      "_price",
      "price_",
      "price__currency",
      "2fa_enabled",
      "prix_€",
      "a".repeat(ATTRIBUTE_KEY_MAX_CHARACTERS + 1),
    ])
      expect(isAttributeKey(key), key).toBe(false);
    expect(isAttributeKey("a".repeat(ATTRIBUTE_KEY_MAX_CHARACTERS))).toBe(true);
  });

  it("CR-127 only a choice attribute offers choices: at least one, each different", () => {
    expect(choicesProblem("text", null)).toBeNull();
    expect(choicesProblem("number", [])).toBeNull();
    expect(choicesProblem("yes_no", ["yes"])).toMatch(/only a choice/);
    expect(choicesProblem("choice", ["EUR", "USD", "GBP"])).toBeNull();
    expect(choicesProblem("choice", [])).toMatch(/at least one/);
    expect(choicesProblem("choice", ["EUR", "eur"])).toMatch(/differ/);
    expect(choicesProblem("choice", [" "])).toMatch(/characters/);
    const many = Array.from({ length: ATTRIBUTE_CHOICES_MAX + 1 }, (_, at) => `c${String(at)}`);
    expect(choicesProblem("choice", many)).toMatch(/at most/);
  });
});

describe("attribute values", () => {
  it("CR-127 a value fits its type: text, a number, yes or no, or one of the choices", () => {
    const text = { valueType: "text", choices: null } as const;
    expect(checkValue(text, "  Use the 30 minute link  ")).toEqual({
      ok: true,
      value: "Use the 30 minute link",
    });
    expect(checkValue(text, "").ok).toBe(false);
    expect(checkValue(text, 30).ok).toBe(false);
    expect(checkValue(text, "x".repeat(ATTRIBUTE_VALUE_MAX_CHARACTERS + 1)).ok).toBe(false);

    const number = { valueType: "number", choices: null } as const;
    expect(checkValue(number, 45)).toEqual({ ok: true, value: 45 });
    expect(checkValue(number, "45").ok).toBe(false);
    expect(checkValue(number, Number.NaN).ok).toBe(false);

    const yesNo = { valueType: "yes_no", choices: null } as const;
    expect(checkValue(yesNo, false)).toEqual({ ok: true, value: false });
    expect(checkValue(yesNo, "yes").ok).toBe(false);

    const choice = { valueType: "choice", choices: ["EUR", "USD"] } as const;
    expect(checkValue(choice, "EUR")).toEqual({ ok: true, value: "EUR" });
    expect(checkValue(choice, "eur")).toEqual({ ok: false, problem: "one of: EUR, USD" });
  });

  it("CR-127 yes and no read as words", () => {
    expect([valueText(true), valueText(false), valueText(45), valueText("EUR")]).toEqual([
      "yes",
      "no",
      "45",
      "EUR",
    ]);
  });
});
