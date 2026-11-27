/**
 * The words of the account section (CR-124), shown on the company page and
 * beside an inbox thread. They load with those screens' chunks instead of
 * messages/en.json. `aw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../messages/fill.ts";

export type AccountWord = keyof typeof words;

export function aw(key: AccountWord, values: Readonly<Record<string, string | number>> = {}) {
  return fillMessage(words[key], values);
}
