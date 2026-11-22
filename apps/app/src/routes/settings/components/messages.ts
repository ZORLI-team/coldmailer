/**
 * The settings screens' shared words (T-095). They load with the settings
 * screens' own chunks instead of messages/en.json, which every screen's
 * initial JavaScript carries and which is near the app's budget (CR-114).
 * `sw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";
import { fillMessage } from "../../../messages/fill.ts";

export type SettingsKey = keyof typeof words;

export function sw(
  key: SettingsKey,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
