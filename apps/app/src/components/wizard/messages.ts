/**
 * The wizard pattern's words (T-093, CR-114). They load with the wizards
 * that use the pattern, never with the app's first paint, as the shell's
 * and the guide pieces' (the app's initial JavaScript is near its budget).
 * `zt` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../messages/fill.ts";

export type WizardWord = keyof typeof words;

export const zt = wordsOf(words);
