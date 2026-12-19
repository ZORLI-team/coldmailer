/**
 * The words of settings/reply-voice. They load with the screen's own chunk
 * instead of messages/en.json. `rvw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../../../messages/fill.ts";

export type ReplyVoiceWord = keyof typeof words;

export function rvw(
  key: ReplyVoiceWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
