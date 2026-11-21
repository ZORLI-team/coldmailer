/**
 * The guide pieces' words (T-092). They load with the screens that use the
 * pieces, never with the app's first paint, as the shell's (CR-114).
 * `gt` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";

export type GuideKey = keyof typeof words;

export function gt(key: GuideKey, values: Readonly<Record<string, string | number>> = {}): string {
  return words[key].replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}
