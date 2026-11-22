/**
 * The wizard pattern's words (T-093, CR-114). They load with the wizards
 * that use the pattern, never with the app's first paint, as the shell's
 * and the guide pieces' (the app's initial JavaScript is near its budget).
 * `zt` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";

export type WizardWord = keyof typeof words;

export function zt(
  key: WizardWord,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return words[key].replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}
