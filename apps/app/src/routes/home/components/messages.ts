/**
 * Home's words (T-092). They load with Home's own chunk instead of
 * messages/en.json, which every screen's initial JavaScript carries and which
 * is near the app's budget (CR-114). `ht` fills `{name}` placeholders as `t`
 * does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../messages/fill.ts";

export type HomeKey = keyof typeof words;

export const ht = wordsOf(words);
