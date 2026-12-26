/**
 * The words of settings/data-rights. They load with the screen's own chunk
 * instead of messages/en.json. `drw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type RightsWord = keyof typeof words;

export const drw = wordsOf(words);
