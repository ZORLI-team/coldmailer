/**
 * The words of settings/booking (CR-158). They load with the screen's own
 * chunk instead of messages/en.json, which every screen's first load
 * carries. `bkw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../../../messages/fill.ts";

export type BookingWord = keyof typeof words;

export function bkw(
  key: BookingWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
