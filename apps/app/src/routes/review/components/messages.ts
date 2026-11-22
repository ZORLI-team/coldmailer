/**
 * Review's words added in CR-118 (and CR-121's "Research the rest"). They
 * load with the review and persona screens' own chunks instead of
 * messages/en.json, which every screen's initial JavaScript carries and
 * which is near the app's budget. `rw` fills `{name}` placeholders as `t`
 * does.
 */
import words from "./messages.json";

export type ReviewWord = keyof typeof words;

export function rw(
  key: ReviewWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return words[key].replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}
