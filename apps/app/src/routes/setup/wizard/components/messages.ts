/**
 * The setup wizard's words (T-091, CR-114). They load with the setup page's
 * own chunk instead of messages/en.json, which every screen's initial
 * JavaScript carries and which is near the app's budget (as the shell's and
 * the deployment screen's, CR-107). `wt` fills `{name}` placeholders as `t`
 * does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type WizardKey = keyof typeof words;

export const wt = wordsOf(words);
