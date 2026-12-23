/**
 * The words of the time zone picker (CR-174). They load with the screens that
 * use it instead of messages/en.json. `tzw` fills `{name}` placeholders as `t`
 * does.
 */
import words from "./messages.json";
import { fillMessage } from "../../messages/fill.ts";

export type TimeZoneWord = keyof typeof words;

export function tzw(key: TimeZoneWord, values: Readonly<Record<string, string | number>> = {}) {
  return fillMessage(words[key], values);
}
