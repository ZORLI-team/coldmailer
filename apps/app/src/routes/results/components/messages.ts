/**
 * Results' words (CR-118, PERF-13). They load with the results screen's
 * own chunk instead of messages/en.json, which every screen's first load
 * carries. `rsw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../../messages/fill.ts";

export type ResultsWord = keyof typeof words;

export function rsw(
  key: ResultsWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
