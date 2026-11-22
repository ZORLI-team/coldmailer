/**
 * The words of settings/provider-apps (PERF-13). They load with the screen's own chunk
 * instead of messages/en.json, which every screen's first load carries.
 * `paw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../../../messages/fill.ts";

export type ProviderAppsWord = keyof typeof words;

export function paw(
  key: ProviderAppsWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
