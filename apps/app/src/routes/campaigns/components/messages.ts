/**
 * The campaigns list's words added for its phone, tablet and desktop shapes
 * (T-094, CR-114). They load with the campaign screens' own chunks instead
 * of messages/en.json, which every screen's initial JavaScript carries and
 * which is near the app's budget. `lw` fills `{name}` placeholders as `t`
 * does.
 */
import words from "./messages.json";

export type CampaignListWord = keyof typeof words;

export function lw(
  key: CampaignListWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return words[key].replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}
