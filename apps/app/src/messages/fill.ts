/**
 * Fills a message's `{name}` placeholders (CL-UI-07). Every words file of
 * the app goes through here, so the brand's values are supplied in one
 * place (CR-120): `{product}` is the product's name and `{prefix}` the
 * default start of the Cloudflare Worker names, from @ce/brand. No message
 * spells the product's name itself.
 */
import { BRAND, DEFAULT_RESOURCE_PREFIX } from "@ce/brand";

export type MessageValues = Readonly<Record<string, string | number>>;

const BRAND_VALUES: MessageValues = { product: BRAND.name, prefix: DEFAULT_RESOURCE_PREFIX };

export function fillMessage(template: string, values: MessageValues = {}): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, name: string) => {
    const value = values[name] ?? BRAND_VALUES[name];
    return value === undefined ? placeholder : String(value);
  });
}
