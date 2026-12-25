// @ts-check
/**
 * What the company list's sources share (CR-195, CR-196): how a website
 * becomes a domain, and which companies can be used at all.
 */
import { IMPORT_FIELD_MAX_CHARACTERS } from "@ce/core/constants";

/** Hosts where the address in front of them is a page, not a company's own domain. */
const PAGE_HOSTS = [
  "facebook.com",
  "instagram.com",
  "linktr.ee",
  "linkedin.com",
  "twitter.com",
  "x.com",
  "tiktok.com",
  "youtube.com",
  "wikipedia.org",
  "google.com",
  "goo.gl",
  "bit.ly",
  "wa.me",
  "business.site",
  "square.site",
  "wixsite.com",
  "weebly.com",
  "wordpress.com",
  "blogspot.com",
  "webnode.com",
  "jimdosite.com",
  "godaddysites.com",
  "myshopify.com",
];

/** @param {string} value */
export const text = (value) => `'${value.replaceAll("'", "''")}'`;
/** @param {string} column */
export const clean = (column) => `trim(regexp_replace(${column}, '\\s+', ' ', 'g'))`;
/** @param {string} website */
export const domainOf = (website) =>
  `regexp_extract(lower(${website}), '^(?:https?://)?(?:www\\.)?([^/:?#\\s]+)', 1)`;

/** Rows with a domain of their own, a country and a name that can be imported. */
export const USABLE = `regexp_full_match(domain, '([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z][a-z0-9-]*[a-z0-9]')
    AND NOT regexp_matches(domain, ${text(`(^|\\.)(${PAGE_HOSTS.join("|").replaceAll(".", "\\.")})$`)})
    AND regexp_full_match(country, '[A-Z]{2}')
    AND length(name) BETWEEN 1 AND ${String(IMPORT_FIELD_MAX_CHARACTERS)}`;
