/** The words of emails waiting to be sent (CR-202), loaded with the screens that show them. */
import words from "./messages.json";
import { fillMessage } from "../../messages/fill.ts";

export type WaitingWord = keyof typeof words;

export function wtw(key: WaitingWord, values: Readonly<Record<string, string | number>> = {}) {
  return fillMessage(words[key], values);
}
