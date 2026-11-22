/**
 * Review's words added in CR-118. They load with the review screen's own
 * chunk instead of messages/en.json, which every screen's initial
 * JavaScript carries and which is near the app's budget.
 */
import words from "./messages.json";

export type ReviewWord = keyof typeof words;

export function rw(key: ReviewWord): string {
  return words[key];
}
