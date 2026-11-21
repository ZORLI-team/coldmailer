/**
 * The deployment screen's words (T-087). They load with the screen's own
 * chunk instead of messages/en.json, which every screen's initial JavaScript
 * carries and which is near the app's budget (CR-104, CR-107). `dt` fills
 * `{name}` placeholders as `t` does.
 */
import words from "./messages.json";

export type DeploymentKey = keyof typeof words;

export function dt(
  key: DeploymentKey,
  values: Readonly<Record<string, string | number>> = {},
): string {
  return words[key].replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}
