// @ts-check
/**
 * People Data Labs' free company list as a second source (CR-198): it knows
 * a company's industry and size, which places do not. The operator downloads
 * the file, because its form asks them to accept a policy. Only the name,
 * website, industry, size and place are read, never a LinkedIn address.
 */
import { COMPANY_SIZES } from "@ce/core/company-directory";
import { clean, domainOf, text, USABLE } from "./sql.mjs";

export const ATTRIBUTION = "People Data Labs, peopledatalabs.com (CC BY 4.0)";

/** The columns the list needs, by the names in the file's header. */
const COLUMNS = ["name", "website", "industry", "size", "country", "region", "locality"];

/** Countries People Data Labs names in another way than `Intl` does. */
const OTHER_NAMES = {
  "cape verde": "CV",
  "democratic republic of the congo": "CD",
  "heard island and mcdonald islands": "HM",
  "hong kong": "HK",
  macau: "MO",
  myanmar: "MM",
  palestine: "PS",
  "republic of the congo": "CG",
  "saint vincent and the grenadines": "VC",
  "south georgia and the south sandwich islands": "GS",
  "the gambia": "GM",
  turkey: "TR",
  "united states minor outlying islands": "UM",
};

/** @param {string} name */
const plain = (name) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replaceAll("&", "and")
    .replace(/\bst\. /g, "saint ");

/** @returns {Map<string, string>} */
function countryCodes() {
  const names = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
  const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
  /** @type {Map<string, string>} */
  const codes = new Map();
  for (const code of letters.flatMap((a) => letters.map((b) => a + b))) {
    // An old code (`BU` for Myanmar) has the name of the one in use now.
    if (Intl.getCanonicalLocales(`und-${code}`)[0] !== `und-${code}`) continue;
    const name = names.of(code);
    if (name !== undefined) codes.set(plain(name), code);
  }
  for (const [name, code] of Object.entries(OTHER_NAMES)) codes.set(name, code);
  return codes;
}
const CODES = countryCodes();

/** The two-letter code of a country as People Data Labs names it. @param {string} name */
export const countryCode = (name) => CODES.get(plain(name));

/** The first line a file must have, for a plain word when it is another file. @param {string} header */
export function checkHeader(header) {
  const names = header
    .replace(/^\uFEFF/, "")
    .split(/[,|\t]/)
    .map((name) => name.trim().replaceAll('"', "").toLowerCase());
  const missing = COLUMNS.filter((name) => !names.includes(name));
  if (missing.length > 0)
    throw new Error(
      `the People Data Labs file has no column ${missing.join(", ")}: is it their free company list, as CSV and unzipped?`,
    );
}

const title = (/** @type {string} */ column) =>
  `array_to_string(list_transform(string_split(${column}, ' '), lambda word: upper(word[1]) || word[2:]), ' ')`;

/**
 * The file to one row for each website, the largest company when several
 * name the same one. Its names are in small letters, so each word gets a capital.
 * @param {string} from @param {string} to @param {readonly string[]} names The countries the file names.
 */
export function readQuery(from, to, names) {
  const codes = names.flatMap((name) => {
    const code = countryCode(name);
    return code === undefined ? [] : [`(${text(name)}, ${text(code)})`];
  });
  const sizes = COMPANY_SIZES.map(text).join(", ");
  return `COPY (
  WITH codes(named, code) AS (VALUES ${codes.join(", ")}),
  companies AS (
    SELECT ${title(clean("name"))} AS name, ${domainOf("website")} AS domain, code AS country,
      lower(${clean("coalesce(region, '')")}) AS region,
      ${title(clean("coalesce(locality, '')"))} AS town,
      trim(regexp_replace(lower(coalesce(industry, '')), '[^a-z0-9]+', '_', 'g'), '_') AS kind,
      CASE WHEN size IN (${sizes}) THEN size ELSE '' END AS size
    FROM ${csv(from)} JOIN codes ON lower(trim(country)) = named
    WHERE name IS NOT NULL AND website IS NOT NULL
  )
  SELECT * FROM companies WHERE ${USABLE}
  QUALIFY row_number() OVER (
    PARTITION BY domain ORDER BY list_position([${sizes}], size) DESC NULLS LAST, name) = 1
) TO ${text(to)} (FORMAT parquet, COMPRESSION zstd);`;
}

/** @param {string} from */
const csv = (from) => `read_csv(${text(from)}, header = true, all_varchar = true)`;

/** The countries a file names, one a line. @param {string} from */
export const countriesQuery = (from) =>
  `SELECT DISTINCT lower(trim(country)) FROM ${csv(from)} WHERE country IS NOT NULL;`;
