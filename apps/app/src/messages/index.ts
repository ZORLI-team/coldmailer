/**
 * The app's words (CL-UI-07): every string a person reads lives in en.json,
 * keyed by where it is used. `t("nav.inbox")`; `{name}` placeholders are
 * filled from `values`.
 */
import en from "./en.json";

export type MessageKey = keyof typeof en;

export function t(key: MessageKey, values: Readonly<Record<string, string | number>> = {}): string {
  return en[key].replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name];
    return value === undefined ? placeholder : String(value);
  });
}
