/**
 * The shell's own words (T-090). They load with the shell's lazy chunk
 * instead of messages/en.json, which every screen's initial JavaScript
 * carries and which is near the app's budget (as the deployment screen's,
 * CR-107, CR-114). `st` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../messages/fill.ts";

export type ShellKey = keyof typeof words;

export const st = wordsOf(words);
