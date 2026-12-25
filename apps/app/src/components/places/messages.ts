/** The words for where people and companies stand (CR-204). `plw` fills `{name}` placeholders as `t` does. */
import words from "./messages.json";
import { fillMessage } from "../../messages/fill.ts";

export type PlacesWord = keyof typeof words;

export function plw(
  key: PlacesWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}

/** Whether a code from the API has words here; a newer API may know more than this app. */
export const isPlacesWord = (key: string): key is PlacesWord => Object.hasOwn(words, key);
