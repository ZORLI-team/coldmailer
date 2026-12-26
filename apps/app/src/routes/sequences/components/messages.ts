/**
 * The words of sequences (PERF-13). They load with the screen's own chunk
 * instead of messages/en.json, which every screen's first load carries.
 * `sqw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../messages/fill.ts";

export type SequencesWord = keyof typeof words;

export const sqw = wordsOf(words);
