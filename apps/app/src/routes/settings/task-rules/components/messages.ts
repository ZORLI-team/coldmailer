/** The words of Settings: Rules (CR-185), loaded with its screens. */
import { fillMessage } from "../../../../messages/fill.ts";
import words from "./messages.json";

export type TaskRulesWord = keyof typeof words;

export function trw(
  key: TaskRulesWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
