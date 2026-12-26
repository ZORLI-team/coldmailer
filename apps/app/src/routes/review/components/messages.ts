/**
 * Review's words (CR-118, CR-121's "Research the rest", PERF-13). They
 * load with the review and persona screens' own chunks instead of
 * messages/en.json, which every screen's first load carries. `rw` fills
 * `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../messages/fill.ts";

export type ReviewWord = keyof typeof words;

export const rw = wordsOf(words);
