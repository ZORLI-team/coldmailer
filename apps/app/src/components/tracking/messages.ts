/**
 * The words of open and click tracking (CR-145): a campaign's and a step's
 * controls, and a sent message's opens and clicks. They load with the screens
 * that use them instead of messages/en.json. `tw` fills `{name}` placeholders
 * as `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../messages/fill.ts";

export type TrackingWord = keyof typeof words;

export function tw(key: TrackingWord, values: Readonly<Record<string, string | number>> = {}) {
  return fillMessage(words[key], values);
}
