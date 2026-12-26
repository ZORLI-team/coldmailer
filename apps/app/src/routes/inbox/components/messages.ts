/**
 * The inbox's words added for its phone and tablet shapes (T-094, CR-114).
 * They load with the inbox's own chunk instead of messages/en.json, which
 * every screen's initial JavaScript carries and which is near the app's
 * budget. `iw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../messages/fill.ts";

export type InboxWord = keyof typeof words;

export const iw = wordsOf(words);
