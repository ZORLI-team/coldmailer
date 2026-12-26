/**
 * The words of settings/events (PERF-13). They load with the screen's own
 * chunk instead of messages/en.json. `evw` fills `{name}` placeholders as
 * `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type EventsWord = keyof typeof words;

export const evw = wordsOf(words);
