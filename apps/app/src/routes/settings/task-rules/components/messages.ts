/** The words of Settings: Rules (CR-185), loaded with its screens. */
import { wordsOf } from "../../../../messages/fill.ts";
import words from "./messages.json";

export type TaskRulesWord = keyof typeof words;

export const trw = wordsOf(words);
