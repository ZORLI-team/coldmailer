/**
 * The words of settings/reply-voice. They load with the screen's own chunk
 * instead of messages/en.json. `rvw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type ReplyVoiceWord = keyof typeof words;

export const rvw = wordsOf(words);
