/**
 * Places a hard region rule can be sure of (F-038): countries by name, by
 * ISO 3166 code and by a few common short forms, and the regions people
 * write in personas ("Europe", "DACH", "APAC"). A place this table does not
 * know (a city, a county) is unknown, never a mismatch, so the rule only
 * rejects a company when every place it can read lies outside the persona's.
 * Two-letter codes that are also US state codes (CA, DE, IN and others) are
 * left out: "San Francisco, CA" must not read as Canada.
 */

/** Country code, then the names and codes that mean it (lower case). */
const COUNTRIES: Readonly<Record<string, readonly string[]>> = Object.freeze({
  US: ["us", "usa", "u.s.", "u.s.a.", "united states", "united states of america", "america"],
  GB: [
    "uk",
    "gb",
    "gbr",
    "u.k.",
    "united kingdom",
    "great britain",
    "britain",
    "england",
    "scotland",
    "wales",
    "northern ireland",
  ],
  IE: ["ie", "irl", "ireland"],
  CA: ["can", "canada"],
  MX: ["mx", "mex", "mexico"],
  BR: ["br", "bra", "brazil"],
  AR: ["arg", "argentina"],
  CL: ["cl", "chl", "chile"],
  CO: ["col", "colombia"],
  PE: ["pe", "per", "peru"],
  DE: ["deu", "germany", "deutschland"],
  AT: ["at", "aut", "austria"],
  CH: ["ch", "che", "switzerland"],
  FR: ["fr", "fra", "france"],
  ES: ["es", "esp", "spain"],
  PT: ["pt", "prt", "portugal"],
  IT: ["it", "ita", "italy"],
  NL: ["nl", "nld", "netherlands", "the netherlands", "holland"],
  BE: ["be", "bel", "belgium"],
  LU: ["lu", "lux", "luxembourg"],
  DK: ["dk", "dnk", "denmark"],
  SE: ["se", "swe", "sweden"],
  NO: ["no", "nor", "norway"],
  FI: ["fi", "fin", "finland"],
  IS: ["isl", "iceland"],
  PL: ["pl", "pol", "poland"],
  CZ: ["cz", "cze", "czechia", "czech republic"],
  HU: ["hu", "hun", "hungary"],
  RO: ["ro", "rou", "romania"],
  GR: ["gr", "grc", "greece"],
  EE: ["ee", "est", "estonia"],
  UA: ["ua", "ukr", "ukraine"],
  TR: ["tr", "tur", "turkey", "türkiye"],
  IL: ["isr", "israel"],
  AE: ["ae", "are", "uae", "united arab emirates"],
  SA: ["sau", "saudi arabia"],
  QA: ["qa", "qat", "qatar"],
  EG: ["eg", "egy", "egypt"],
  MA: ["mar", "morocco"],
  NG: ["ng", "nga", "nigeria"],
  KE: ["ke", "ken", "kenya"],
  GH: ["gh", "gha", "ghana"],
  ZA: ["za", "zaf", "south africa"],
  IN: ["ind", "india"],
  PK: ["pk", "pak", "pakistan"],
  BD: ["bd", "bgd", "bangladesh"],
  LK: ["lk", "lka", "sri lanka"],
  SG: ["sg", "sgp", "singapore"],
  MY: ["my", "mys", "malaysia"],
  ID: ["idn", "indonesia"],
  PH: ["ph", "phl", "philippines"],
  TH: ["th", "tha", "thailand"],
  VN: ["vn", "vnm", "vietnam", "viet nam"],
  HK: ["hk", "hkg", "hong kong"],
  TW: ["tw", "twn", "taiwan"],
  CN: ["cn", "chn", "china"],
  JP: ["jp", "jpn", "japan"],
  KR: ["kr", "kor", "south korea", "korea"],
  AU: ["au", "aus", "australia"],
  NZ: ["nz", "nzl", "new zealand"],
});

const EU = ["AT", "BE", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HU", "IE", "IT", "LU"];
const EU_MORE = ["NL", "PL", "PT", "RO", "SE"];
const EUROPE = [...EU, ...EU_MORE, "GB", "CH", "NO", "IS", "UA", "TR"];
const MIDDLE_EAST = ["AE", "SA", "QA", "IL", "EG", "TR"];
const AFRICA = ["EG", "MA", "NG", "KE", "GH", "ZA"];
const ASIA = ["IN", "PK", "BD", "LK", "SG", "MY", "ID", "PH", "TH", "VN", "HK", "TW", "CN", "JP"];
const OCEANIA = ["AU", "NZ"];
const LATIN_AMERICA = ["MX", "BR", "AR", "CL", "CO", "PE"];

/** Regions by the names people write, as country codes. */
const REGIONS: Readonly<Record<string, readonly string[]>> = Object.freeze({
  europe: EUROPE,
  eu: [...EU, ...EU_MORE],
  "european union": [...EU, ...EU_MORE],
  dach: ["DE", "AT", "CH"],
  nordics: ["DK", "SE", "NO", "FI", "IS"],
  scandinavia: ["DK", "SE", "NO"],
  benelux: ["BE", "NL", "LU"],
  "north america": ["US", "CA", "MX"],
  "latin america": LATIN_AMERICA,
  latam: LATIN_AMERICA,
  "south america": ["BR", "AR", "CL", "CO", "PE"],
  "middle east": MIDDLE_EAST,
  africa: AFRICA,
  asia: [...ASIA, "KR"],
  apac: [...ASIA, "KR", ...OCEANIA],
  "asia pacific": [...ASIA, "KR", ...OCEANIA],
  oceania: OCEANIA,
  anz: OCEANIA,
  emea: [...EUROPE, ...MIDDLE_EAST, ...AFRICA],
});

/** US states by name and by the codes no country shares. */
const US_STATES = Object.freeze([
  "alabama",
  "alaska",
  "arizona",
  "arkansas",
  "california",
  "colorado",
  "connecticut",
  "delaware",
  "florida",
  "hawaii",
  "idaho",
  "illinois",
  "indiana",
  "iowa",
  "kansas",
  "kentucky",
  "louisiana",
  "maine",
  "maryland",
  "massachusetts",
  "michigan",
  "minnesota",
  "mississippi",
  "missouri",
  "montana",
  "nebraska",
  "nevada",
  "new hampshire",
  "new jersey",
  "new mexico",
  "new york",
  "north carolina",
  "north dakota",
  "ohio",
  "oklahoma",
  "oregon",
  "pennsylvania",
  "rhode island",
  "south carolina",
  "south dakota",
  "tennessee",
  "texas",
  "utah",
  "vermont",
  "virginia",
  "west virginia",
  "wisconsin",
  "wyoming",
  "tx",
  "ny",
  "nj",
  "fl",
  "oh",
  "mi",
  "wi",
  "ct",
  "nv",
  "ut",
  "dc",
  "washington dc",
]);

const LOOKUP: ReadonlyMap<string, readonly string[]> = new Map([
  ...Object.entries(COUNTRIES).flatMap(([code, names]) =>
    names.map((name) => [name, [code]] as const),
  ),
  ...Object.entries(REGIONS),
  ...US_STATES.map((name) => [name, ["US"]] as const),
]);

/** The parts of a place: "Leeds, UK / Austin (TX)" gives leeds, uk, austin, tx. */
function partsOf(place: string): string[] {
  return place
    .toLowerCase()
    .split(/[,;/|()&+]|\band\b|\s-\s/)
    .map((part) => part.trim().replace(/\s+/g, " "))
    .filter((part) => part !== "");
}

/** The country codes a place names, or none when the table knows none of its parts. */
export function countriesOf(place: string): ReadonlySet<string> {
  const codes = new Set<string>();
  for (const part of partsOf(place)) for (const code of LOOKUP.get(part) ?? []) codes.add(code);
  return codes;
}

/**
 * The countries a list of places names, or null when any place is unknown:
 * a persona whose regions the table cannot read in full gets no region rule.
 */
export function countriesOfAll(places: readonly string[]): ReadonlySet<string> | null {
  const codes = new Set<string>();
  for (const place of places) {
    const found = countriesOf(place);
    if (found.size === 0) return null;
    for (const code of found) codes.add(code);
  }
  return codes;
}
