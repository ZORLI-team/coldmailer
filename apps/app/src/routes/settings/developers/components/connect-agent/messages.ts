/**
 * The "Connect an agent" card's words (T-088). They load with the card's
 * own chunk instead of messages/en.json, which every screen's initial
 * JavaScript carries and which is near the app's budget (CR-104, CR-110).
 * `at` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";

export type AgentKey = keyof typeof words;

export function at(key: AgentKey, values: Readonly<Record<string, string | number>> = {}): string {
  return words[key].replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}
