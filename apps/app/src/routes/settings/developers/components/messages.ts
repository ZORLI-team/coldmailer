/**
 * The words of settings/developers (PERF-13). They load with the screen's own chunk
 * instead of messages/en.json, which every screen's first load carries.
 * `dvw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type DevelopersWord = keyof typeof words;

export const dvw = wordsOf(words);
