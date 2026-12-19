/**
 * The words of settings/transfers. They load with the screen's own chunk
 * instead of messages/en.json. `trw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../../../messages/fill.ts";

export type TransfersWord = keyof typeof words;

export function trw(
  key: TransfersWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
