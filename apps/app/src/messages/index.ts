/**
 * The app's words (CL-UI-07): every string a person reads lives in en.json,
 * keyed by where it is used. `t("nav.inbox")`; `{name}` placeholders are
 * filled from `values`.
 */
import en from "./en.json";
import { wordsOf } from "./fill.ts";

export type MessageKey = keyof typeof en;

export const t = wordsOf(en);
