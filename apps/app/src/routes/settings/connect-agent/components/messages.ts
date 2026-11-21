/**
 * Connect an agent's words (T-095; T-088's card's words before it). They
 * load with the screen's own chunk instead of messages/en.json, which every
 * screen's initial JavaScript carries and which is near the app's budget
 * (CR-110, CR-114). `aw` fills `{name}` placeholders as `t` does.
 */
import words from "./messages.json";

export type AgentKey = keyof typeof words;

export function aw(key: AgentKey, values: Readonly<Record<string, string | number>> = {}): string {
  return words[key].replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}
