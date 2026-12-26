/** The words of Settings: Task types (CR-185), loaded with its screens. */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type TaskTypesWord = keyof typeof words;

export const ttw = wordsOf(words);
