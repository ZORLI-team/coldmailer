/** The website start's words (CR-151), loaded with its own chunk. */
import words from "./messages.json";
import { fillMessage } from "../../../messages/fill.ts";

export type StartKey = keyof typeof words;

export function sw(key: StartKey, values: Readonly<Record<string, string | number>> = {}): string {
  return fillMessage(words[key], values);
}
