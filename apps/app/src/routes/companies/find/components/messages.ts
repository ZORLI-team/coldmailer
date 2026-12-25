/** The words of Find companies (CR-195), loaded with the screen's own chunk (PERF-13). */
import words from "./messages.json";
import { fillMessage } from "../../../../messages/fill.ts";

export function fcw(
  key: keyof typeof words,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
