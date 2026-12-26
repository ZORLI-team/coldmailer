/** The Tasks screen's words (CR-185), loaded with the screen. `tkw` fills `{name}` placeholders as `t` does. */
import words from "./messages.json";
import { wordsOf } from "../../../messages/fill.ts";

export type TasksWord = keyof typeof words;

export const tkw = wordsOf(words);
