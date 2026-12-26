/** The unsaved-changes guard's words, loaded with the screens that use it. */
import words from "./messages.json";
import { wordsOf } from "../../messages/fill.ts";

export type UnsavedWord = keyof typeof words;

export const uw = wordsOf(words);
