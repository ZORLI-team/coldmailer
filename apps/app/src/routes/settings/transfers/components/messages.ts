/**
 * The words of settings/transfers. They load with the screen's own chunk
 * instead of messages/en.json. `trw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type TransfersWord = keyof typeof words;

export const trw = wordsOf(words);
