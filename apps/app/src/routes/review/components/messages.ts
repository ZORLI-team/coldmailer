/**
 * Review's words (CR-118, CR-121's "Research the rest", PERF-13). They
 * load with the review and persona screens' own chunks instead of
 * messages/en.json, which every screen's first load carries. `rw` fills
 * `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../../messages/fill.ts";

export type ReviewWord = keyof typeof words;

export function rw(
  key: ReviewWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
