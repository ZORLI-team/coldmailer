/**
 * The campaigns list's words added for its phone, tablet and desktop shapes
 * (T-094, CR-114). They load with the campaign screens' own chunks instead
 * of messages/en.json, which every screen's initial JavaScript carries and
 * which is near the app's budget. `lw` fills `{name}` placeholders as `t`
 * does.
 */
import words from "./messages.json";
import { wordsOf } from "../../../messages/fill.ts";

export type CampaignListWord = keyof typeof words;

export const lw = wordsOf(words);
