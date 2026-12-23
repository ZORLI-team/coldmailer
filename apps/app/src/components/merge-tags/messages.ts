/**
 * The words of the merge tag controls (CR-164). They load with the screens
 * that use them. `mgw` fills `{name}` placeholders as `t` does.
 */
import { fillMessage } from "../../messages/fill.ts";
import words from "./messages.json";

export type MergeTagWord = keyof typeof words;

export function mgw(
  key: MergeTagWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
