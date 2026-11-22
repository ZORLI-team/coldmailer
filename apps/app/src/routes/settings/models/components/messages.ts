/**
 * The words of settings/models (PERF-13). They load with the screen's own chunk
 * instead of messages/en.json, which every screen's first load carries.
 * `mow` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../../../messages/fill.ts";

export type ModelsWord = keyof typeof words;

export function mow(
  key: ModelsWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
