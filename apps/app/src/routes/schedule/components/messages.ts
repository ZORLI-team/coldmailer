/** The Schedule screen's words (CR-206), loaded with the screen. `sdw` fills `{name}` placeholders as `t` does. */
import words from "./messages.json";
import { fillMessage } from "../../../messages/fill.ts";

export type ScheduleWord = keyof typeof words;

export function sdw(
  key: ScheduleWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
