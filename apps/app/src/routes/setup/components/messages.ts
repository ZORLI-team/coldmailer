/**
 * The words of setup (PERF-13). They load with the screen's own chunk
 * instead of messages/en.json, which every screen's first load carries.
 * `suw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../messages/fill.ts";

export type SetupWord = keyof typeof words;

export const suw = wordsOf(words);
