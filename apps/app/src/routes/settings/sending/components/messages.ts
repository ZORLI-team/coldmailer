/**
 * The words of settings/sending. They load with the screen's own chunk
 * instead of messages/en.json. `snw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type SendingWord = keyof typeof words;

export const snw = wordsOf(words);
