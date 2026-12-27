/**
 * The words of settings/auto-approval (CR-241, PERF-13). They load with the
 * screen's own chunk instead of messages/en.json, which every screen's first
 * load carries. `auw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type AutoApprovalWord = keyof typeof words;

export const auw = wordsOf(words);
