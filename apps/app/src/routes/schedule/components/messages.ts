/** The Schedule screen's words (CR-206), loaded with the screen. `sdw` fills `{name}` placeholders as `t` does. */
import words from "./messages.json";
import { wordsOf } from "../../../messages/fill.ts";

export type ScheduleWord = keyof typeof words;

export const sdw = wordsOf(words);
