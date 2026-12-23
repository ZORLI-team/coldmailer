/**
 * The words of settings/company (CR-164). They load with the settings
 * screen's own chunk. `cdw` fills `{name}` placeholders as `t` does.
 */
import { fillMessage } from "../../../../messages/fill.ts";
import words from "./messages.json";

export function cdw(
  key: keyof typeof words,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return fillMessage(words[key], values);
}
