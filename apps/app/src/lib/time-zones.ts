/**
 * Every time zone a person can pick (CR-174), named by its city and country
 * with its offset and the time there now. The names, countries and offsets
 * come from the browser's own `Intl` data, so there is no list to keep up to
 * date; a browser that does not know a zone's country shows the city alone.
 */
import type { ComboboxOption } from "@ce/ui/patterns";
import { LOCALE } from "./format.ts";

/** Zones browsers still list under an old name, and the name people look for. */
const RENAMED: Readonly<Record<string, string>> = {
  "Africa/Asmera": "Africa/Asmara",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Godthab": "America/Nuuk",
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Europe/Kiev": "Europe/Kyiv",
};

/** Listed first, from west to east, before anything is typed. */
const COMMON = [
  "America/Los_Angeles",
  "America/Denver",
  "America/Chicago",
  "America/New_York",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
];

const UTC = "UTC";
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
/** Codes `Intl` answers for that are not a country: the outlying areas and the test regions. */
const NOT_COUNTRIES = new Set(["EU", "EZ", "UN", "QO", "XA", "XB", "ZZ"]);

/** What `Intl.Locale` answers in the browsers that have it; TypeScript's types do not list it yet. */
interface RegionZones {
  getTimeZones?: () => string[] | undefined;
  timeZones?: string[] | undefined;
}

const currentName = (zone: string) => RENAMED[zone] ?? zone;

function zonesOf(region: string): readonly string[] {
  const locale = new Intl.Locale(`und-${region}`) as RegionZones;
  return locale.getTimeZones?.() ?? locale.timeZones ?? [];
}

let countries: ReadonlyMap<string, string> | null = null;

/** Each zone's country, read from `Intl` once. */
function countryByZone(): ReadonlyMap<string, string> {
  if (countries !== null) return countries;
  const found = new Map<string, string>();
  const names = new Intl.DisplayNames(LOCALE, { type: "region", fallback: "none" });
  for (const first of LETTERS)
    for (const second of LETTERS) {
      const region = first + second;
      const name = NOT_COUNTRIES.has(region) ? undefined : names.of(region);
      if (name === undefined) continue;
      for (const zone of zonesOf(region))
        if (!found.has(currentName(zone))) found.set(currentName(zone), name);
    }
  countries = found;
  return found;
}

/** The time zone the reader's device is set to, by the name people look for. */
export const ownTimeZone = (): string =>
  currentName(new Intl.DateTimeFormat().resolvedOptions().timeZone);

/** "Kolkata, India" for `Asia/Kolkata`. */
export function timeZoneName(zone: string): string {
  const city = (zone.split("/").at(-1) ?? zone).replaceAll("_", " ");
  const country = countryByZone().get(currentName(zone));
  return country === undefined || country === city ? city : `${city}, ${country}`;
}

function partOf(zone: string, at: Date, name: "shortOffset" | "long"): string {
  const parts = new Intl.DateTimeFormat(LOCALE, { timeZone: zone, timeZoneName: name });
  return parts.formatToParts(at).find((part) => part.type === "timeZoneName")?.value ?? "";
}

/** "GMT+5:30" for `Asia/Kolkata`, on that date. */
export const offsetOf = (zone: string, at: Date): string => partOf(zone, at, "shortOffset");

/** The day and time on a clock there, written as `formatMoment` does; null for a zone this browser does not know. */
export function clockIn(zone: string, at: number): { day: string; time: string } | null {
  try {
    const part = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(LOCALE, { timeZone: zone, ...options }).format(at);
    return {
      day: part({ day: "numeric", month: "short" }),
      time: part({ hour: "numeric", minute: "2-digit" }),
    };
  } catch {
    return null;
  }
}

/** "09:42" there, or null for a zone this browser does not know. */
export function timeIn(zone: string, at: Date): string | null {
  try {
    return new Intl.DateTimeFormat(LOCALE, {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
    }).format(at);
  } catch {
    return null;
  }
}

/** "IST" for "India Standard Time": what people type. */
const initialsOf = (name: string) =>
  name
    .split(/[\s-]+/)
    .map((word) => word.charAt(0))
    .join("");

export interface TimeZoneWords {
  common: string;
  all: string;
}

/** The zones to pick from; `chosen` is among them even when the browser does not list it. */
export function timeZoneOptions(chosen: string, at: Date, words: TimeZoneWords): ComboboxOption[] {
  const every = new Set([...Intl.supportedValuesOf("timeZone").map(currentName), UTC]);
  if (chosen !== "") every.add(chosen);
  const common = COMMON.filter((zone) => every.has(zone));
  const optionOf = (zone: string, group: string): ComboboxOption => {
    const time = timeIn(zone, at);
    const label = timeZoneName(zone);
    if (time === null) return { value: zone, label, group };
    const offset = partOf(zone, at, "shortOffset");
    const long = partOf(zone, at, "long");
    return {
      value: zone,
      label,
      detail: zone === UTC ? time : `${time} · ${offset}`,
      keywords: [offset, long, initialsOf(long)],
      group,
    };
  };
  const rest = [...every]
    .filter((zone) => !common.includes(zone))
    .map((zone) => optionOf(zone, words.all))
    .sort((left, right) => left.label.localeCompare(right.label, LOCALE));
  return [...common.map((zone) => optionOf(zone, words.common)), ...rest];
}
