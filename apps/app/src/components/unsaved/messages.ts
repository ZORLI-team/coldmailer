/** The unsaved-changes guard's words, loaded with the screens that use it. */
import words from "./messages.json";
import { fillMessage } from "../../messages/fill.ts";

export type UnsavedWord = keyof typeof words;

export function uw(key: UnsavedWord): string {
  return fillMessage(words[key], {});
}
