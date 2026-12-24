/** The Tasks screen's words (CR-185), loaded with the screen. `tkw` fills `{name}` placeholders as `t` does. */
import words from "./messages.json";
import { fillMessage } from "../../../messages/fill.ts";

export type TasksWord = keyof typeof words;

export function tkw(
  key: TasksWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
