/** The words of Settings: Goals (CR-255), loaded with its screens. */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type GoalsWord = keyof typeof words;

export const gow = wordsOf(words);
