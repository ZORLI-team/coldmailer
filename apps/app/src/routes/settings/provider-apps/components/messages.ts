/**
 * The words of settings/provider-apps (PERF-13). They load with the screen's own chunk
 * instead of messages/en.json, which every screen's first load carries.
 * `paw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type ProviderAppsWord = keyof typeof words;

export const paw = wordsOf(words);
