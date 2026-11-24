/**
 * The guide pieces' words (T-092). They load with the screens that use the
 * pieces, never with the app's first paint, as the shell's (CR-114).
 * `gt` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../messages/fill.ts";

export type GuideKey = keyof typeof words;

export function gt(key: GuideKey, values: Readonly<Record<string, string | number>> = {}): string {
  return fillMessage(words[key], values);
}
