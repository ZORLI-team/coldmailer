/**
 * The words of companies/rejected. They load with the screen's own chunk
 * instead of messages/en.json. `rjw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../../../messages/fill.ts";

export type RejectedWord = keyof typeof words;

export function rjw(
  key: RejectedWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
