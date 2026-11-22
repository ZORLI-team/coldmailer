/**
 * The setup wizard's words (T-091, CR-114). They load with the setup page's
 * own chunk instead of messages/en.json, which every screen's initial
 * JavaScript carries and which is near the app's budget (as the shell's and
 * the deployment screen's, CR-107). `wt` fills `{name}` placeholders as `t`
 * does.
 */
import words from "./messages.json";

export type WizardKey = keyof typeof words;

export function wt(key: WizardKey, values: Readonly<Record<string, string | number>> = {}): string {
  return words[key].replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}
