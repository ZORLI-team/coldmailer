/**
 * The words of settings/company (CR-164). They load with the settings
 * screen's own chunk. `cdw` fills `{name}` placeholders as `t` does.
 */
import { wordsOf } from "../../../../messages/fill.ts";
import words from "./messages.json";

export const cdw = wordsOf(words);
