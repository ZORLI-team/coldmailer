/**
 * The words of companies/rejected. They load with the screen's own chunk
 * instead of messages/en.json. `rjw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type RejectedWord = keyof typeof words;

export const rjw = wordsOf(words);
