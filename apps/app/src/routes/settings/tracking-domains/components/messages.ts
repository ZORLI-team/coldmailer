/**
 * The words of settings/tracking-domains (PERF-13). They load with the screen's own chunk
 * instead of messages/en.json, which every screen's first load carries.
 * `tdw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type TrackingDomainsWord = keyof typeof words;

export const tdw = wordsOf(words);
