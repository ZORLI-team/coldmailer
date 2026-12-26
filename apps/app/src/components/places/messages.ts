/** The words for where people and companies stand (CR-204). `plw` fills `{name}` placeholders as `t` does. */
import words from "./messages.json";
import { wordsOf } from "../../messages/fill.ts";

export type PlacesWord = keyof typeof words;

export const plw = wordsOf(words);

/** Whether a code from the API has words here; a newer API may know more than this app. */
export const isPlacesWord = (key: string): key is PlacesWord => Object.hasOwn(words, key);
