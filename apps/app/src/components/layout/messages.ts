/**
 * The shell's own words (T-090). They load with the shell's lazy chunk
 * instead of messages/en.json, which every screen's initial JavaScript
 * carries and which is near the app's budget (as the deployment screen's,
 * CR-107, CR-114). `st` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";

export type ShellKey = keyof typeof words;

export function st(key: ShellKey, values: Readonly<Record<string, string | number>> = {}): string {
  return words[key].replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}
