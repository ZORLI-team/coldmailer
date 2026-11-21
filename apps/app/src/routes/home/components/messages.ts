/**
 * Home's words (T-092). They load with Home's own chunk instead of
 * messages/en.json, which every screen's initial JavaScript carries and which
 * is near the app's budget (CR-114). `ht` fills `{name}` placeholders as `t`
 * does.
 */
import words from "./messages.json";

export type HomeKey = keyof typeof words;

export function ht(key: HomeKey, values: Readonly<Record<string, string | number>> = {}): string {
  return words[key].replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}
