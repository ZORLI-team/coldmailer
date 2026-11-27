/**
 * The words of attribute values (CR-127), shown on the company page, beside
 * an inbox thread and in Settings: Attributes. They load with those screens'
 * chunks instead of messages/en.json. `atw` fills `{name}` placeholders as
 * `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../messages/fill.ts";

export type AttributeWord = keyof typeof words;

export function atw(key: AttributeWord, values: Readonly<Record<string, string | number>> = {}) {
  return fillMessage(words[key], values);
}
