/**
 * The words of attribute values (CR-127), shown on the company page, beside
 * an inbox thread and in Settings: Attributes. They load with those screens'
 * chunks instead of messages/en.json. `atw` fills `{name}` placeholders as
 * `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../messages/fill.ts";

export type AttributeWord = keyof typeof words;

export const atw = wordsOf(words);
