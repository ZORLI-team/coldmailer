/**
 * The words of settings/contact-finding (PERF-13). They load with the screen's own chunk
 * instead of messages/en.json, which every screen's first load carries.
 * `cfw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type ContactFindingWord = keyof typeof words;

export const cfw = wordsOf(words);
