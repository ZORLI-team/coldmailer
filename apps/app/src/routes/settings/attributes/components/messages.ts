/**
 * The words of Settings: Attributes (CR-127). They load with the screen's
 * own chunk instead of messages/en.json, which every screen's first load
 * carries. `aaw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type AttributesWord = keyof typeof words;

export const aaw = wordsOf(words);
