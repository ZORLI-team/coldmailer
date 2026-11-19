/**
 * Where a recipient is, as far as the send knows (AC-F046-2): the country
 * of the prospect's IANA time zone (European zones, where every tracking
 * rule of the plan applies), and the country-code top-level domain of their
 * address and of their company's domain. The open image is left out when
 * any of these is in TRACKING_BLOCKED_COUNTRIES: an unknown country is not
 * a reason to track, but any sign of a blocked one is a reason not to.
 */
import { TRACKING_BLOCKED_COUNTRIES } from "@ce/core/constants";

/** European IANA zones and their ISO 3166 country codes (the EU, the EEA, the UK, Switzerland). */
const ZONE_COUNTRIES: Readonly<Record<string, string>> = Object.freeze({
  "Europe/Amsterdam": "NL",
  "Europe/Andorra": "AD",
  "Europe/Athens": "GR",
  "Europe/Belfast": "GB",
  "Europe/Berlin": "DE",
  "Europe/Bratislava": "SK",
  "Europe/Brussels": "BE",
  "Europe/Bucharest": "RO",
  "Europe/Budapest": "HU",
  "Europe/Busingen": "DE",
  "Europe/Copenhagen": "DK",
  "Europe/Dublin": "IE",
  "Europe/Gibraltar": "GI",
  "Europe/Guernsey": "GG",
  "Europe/Helsinki": "FI",
  "Europe/Isle_of_Man": "IM",
  "Europe/Jersey": "JE",
  "Europe/Lisbon": "PT",
  "Europe/Ljubljana": "SI",
  "Europe/London": "GB",
  "Europe/Luxembourg": "LU",
  "Europe/Madrid": "ES",
  "Europe/Malta": "MT",
  "Europe/Mariehamn": "AX",
  "Europe/Monaco": "MC",
  "Europe/Nicosia": "CY",
  "Europe/Oslo": "NO",
  "Europe/Paris": "FR",
  "Europe/Prague": "CZ",
  "Europe/Riga": "LV",
  "Europe/Rome": "IT",
  "Europe/San_Marino": "SM",
  "Europe/Sofia": "BG",
  "Europe/Stockholm": "SE",
  "Europe/Tallinn": "EE",
  "Europe/Vaduz": "LI",
  "Europe/Vatican": "VA",
  "Europe/Vienna": "AT",
  "Europe/Vilnius": "LT",
  "Europe/Warsaw": "PL",
  "Europe/Zagreb": "HR",
  "Europe/Zurich": "CH",
  "Atlantic/Azores": "PT",
  "Atlantic/Canary": "ES",
  "Atlantic/Faroe": "FO",
  "Atlantic/Madeira": "PT",
  "Atlantic/Reykjavik": "IS",
  "Asia/Nicosia": "CY",
  "Africa/Ceuta": "ES",
  // French overseas departments and regions are France.
  "America/Cayenne": "FR",
  "America/Guadeloupe": "FR",
  "America/Martinique": "FR",
  "Indian/Mayotte": "FR",
  "Indian/Reunion": "FR",
});

/** Top-level domains whose country code differs from the ISO one. */
const TLD_COUNTRIES: Readonly<Record<string, string>> = Object.freeze({ uk: "GB" });

function countryOfDomain(domain: string | null): string | null {
  if (domain === null) return null;
  const tld = domain.slice(domain.lastIndexOf(".") + 1).toLowerCase();
  if (!/^[a-z]{2}$/.test(tld)) return null;
  return TLD_COUNTRIES[tld] ?? tld.toUpperCase();
}

export interface Recipient {
  readonly address: string;
  /** The prospect's IANA time zone, when known. */
  readonly timeZone: string | null;
  /** Their company's domain, when known. */
  readonly companyDomain: string | null;
}

/** Every country the recipient may be in, by the signs above. */
export function countriesOf(recipient: Recipient): ReadonlySet<string> {
  const countries = new Set<string>();
  const zone = recipient.timeZone === null ? undefined : ZONE_COUNTRIES[recipient.timeZone];
  if (zone !== undefined) countries.add(zone);
  const at = recipient.address.lastIndexOf("@");
  for (const domain of [
    at === -1 ? null : recipient.address.slice(at + 1),
    recipient.companyDomain,
  ]) {
    const country = countryOfDomain(domain);
    if (country !== null) countries.add(country);
  }
  return countries;
}

/** Whether opens may never be tracked for this recipient (TRACKING_BLOCKED_COUNTRIES). */
export function opensBlockedFor(recipient: Recipient): boolean {
  return [...countriesOf(recipient)].some((country) =>
    TRACKING_BLOCKED_COUNTRIES.includes(country),
  );
}
