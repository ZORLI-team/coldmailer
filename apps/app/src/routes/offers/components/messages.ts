/**
 * The words of offers (PERF-13). They load with the screen's own chunk
 * instead of messages/en.json, which every screen's first load carries.
 * `ofw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../messages/fill.ts";

export type OffersWord = keyof typeof words;

export const ofw = wordsOf(words);
