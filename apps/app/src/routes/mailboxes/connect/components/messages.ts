/**
 * The connect a mailbox wizard's words (T-093, CR-114). They load with the
 * wizard's own chunk instead of messages/en.json, which every screen's
 * initial JavaScript carries and which is near the app's budget; the words
 * the screen had before stay in en.json. `mt` fills `{name}` placeholders
 * as `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../../../messages/fill.ts";

export type ConnectWord = keyof typeof words;

export function mt(
  key: ConnectWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
