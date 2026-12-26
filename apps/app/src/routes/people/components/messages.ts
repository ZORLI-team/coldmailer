/** The People screen's words (CR-204), loaded with the screen. `pew` fills `{name}` placeholders as `t` does. */
import words from "./messages.json";
import { wordsOf } from "../../../messages/fill.ts";

export type PeopleWord = keyof typeof words;

export const pew = wordsOf(words);
