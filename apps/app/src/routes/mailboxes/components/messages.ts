/**
 * The words of mailboxes (PERF-13). They load with the screen's own chunk
 * instead of messages/en.json, which every screen's first load carries.
 * `mxw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../messages/fill.ts";

export type MailboxScreensWord = keyof typeof words;

export const mxw = wordsOf(words);
