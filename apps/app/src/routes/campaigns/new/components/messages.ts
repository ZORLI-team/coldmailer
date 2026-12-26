/**
 * The new campaign wizard's words (T-093, CR-114). They load with the
 * wizard's own chunk instead of messages/en.json, which every screen's
 * initial JavaScript carries and which is near the app's budget. `ct` fills
 * `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../../messages/fill.ts";

export type CampaignWizardWord = keyof typeof words;

export const ct = wordsOf(words);
