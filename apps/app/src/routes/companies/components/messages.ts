/**
 * The words of companies (PERF-13). They load with the screen's own chunk
 * instead of messages/en.json, which every screen's first load carries.
 * `cow` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../messages/fill.ts";

export type CompaniesWord = keyof typeof words;

export const cow = wordsOf(words);
