/** The People screen's words (CR-204), loaded with the screen. `pew` fills `{name}` placeholders as `t` does. */
import words from "./messages.json";
import { fillMessage } from "../../../messages/fill.ts";

export type PeopleWord = keyof typeof words;

export function pew(
  key: PeopleWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
