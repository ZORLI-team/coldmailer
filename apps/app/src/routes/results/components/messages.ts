/**
 * Results' words added in CR-118. They load with the results screen's own
 * chunk instead of messages/en.json, which every screen's initial
 * JavaScript carries and which is near the app's budget.
 */
import words from "./messages.json";

export type ResultsWord = keyof typeof words;

export function rsw(key: ResultsWord): string {
  return words[key];
}
