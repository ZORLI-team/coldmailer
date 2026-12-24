/** The words of Settings: Task types (CR-185), loaded with its screens. */
import words from "./messages.json";
import { fillMessage } from "../../../../messages/fill.ts";

export type TaskTypesWord = keyof typeof words;

export function ttw(
  key: TaskTypesWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
