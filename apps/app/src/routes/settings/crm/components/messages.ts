/**
 * The words of settings/crm (PERF-13). They load with the screen's own chunk
 * instead of messages/en.json, which every screen's first load carries.
 * `crw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../../../messages/fill.ts";

export type CrmWord = keyof typeof words;

export function crw(key: CrmWord, values: Readonly<Record<string, string | number>> = {}): string {
  return fillMessage(words[key], values);
}
