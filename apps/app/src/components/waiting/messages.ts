/** The words of emails waiting to be sent (CR-202), loaded with the screens that show them. */
import words from "./messages.json";
import { wordsOf } from "../../messages/fill.ts";

export type WaitingWord = keyof typeof words;

export const wtw = wordsOf(words);
