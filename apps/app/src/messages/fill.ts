/**
 * Fills a message's `{name}` placeholders (CL-UI-07). Every words file of
 * the app goes through here, so the brand's values are supplied in one
 * place (CR-120): `{product}` is the product's name and `{prefix}` the
 * default start of the Cloudflare Worker names, from @ce/brand. No message
 * spells the product's name itself.
 *
 * `{name|one|other}` picks a word by the plural rule of the number `name`
 * holds, so "Import {count} {count|company|companies}" reads "Import 1
 * company" and "Import 3 companies".
 */
import { BRAND, DEFAULT_RESOURCE_PREFIX } from "@ce/brand";

export type MessageValues = Readonly<Record<string, string | number>>;

const BRAND_VALUES: MessageValues = { product: BRAND.name, prefix: DEFAULT_RESOURCE_PREFIX };

const PLURALS = new Intl.PluralRules("en");

export function fillMessage(template: string, values: MessageValues = {}): string {
  const plural = template.replace(
    /\{(\w+)\|([^|{}]*)\|([^|{}]*)\}/g,
    (placeholder, name: string, one: string, other: string) => {
      const value = values[name];
      if (typeof value !== "number") return placeholder;
      return PLURALS.select(value) === "one" ? one : other;
    },
  );
  return plural.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name] ?? BRAND_VALUES[name];
    return value === undefined ? placeholder : String(value);
  });
}

/**
 * The function that reads one words file (CR-228): it takes that file's
 * keys only and fills their placeholders. Every `messages.ts` is made of it.
 */
export function wordsOf<Words extends Readonly<Record<string, string>>>(words: Words) {
  return (key: keyof Words & string, values: MessageValues = {}): string =>
    fillMessage(words[key] ?? "", values);
}
