// @ts-check
/**
 * Overture Maps' Places as the source of the company directory (CR-195):
 * where a release's files are, and the queries DuckDB runs over them. Places
 * that closed, have no website or no kind are left out, and so are websites
 * many places share (chains, directories, social pages) and pages on a site
 * builder's own address, which have no email of their own. Phone numbers,
 * email addresses and street addresses are never read.
 */
import {
  DIRECTORY_CONFIDENCE_MIN,
  DIRECTORY_PLACES_PER_WEBSITE_MAX,
  IMPORT_FIELD_MAX_CHARACTERS,
} from "@ce/core/constants";

const BUCKET = "https://overturemaps-us-west-2.s3.amazonaws.com";

export const ATTRIBUTION = "Overture Maps Foundation, overturemaps.org";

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

/** @param {string} xml */
const between = (xml, /** @type {string} */ tag) =>
  [...xml.matchAll(new RegExp(`<${tag}>([^<]*)</${tag}>`, "g"))].map((match) => match[1] ?? "");

/** @param {typeof globalThis.fetch} fetch @param {string} query */
async function listing(fetch, query) {
  const response = await fetch(`${BUCKET}/?list-type=2&${query}`);
  if (!response.ok) throw new Error(`Overture answered ${String(response.status)}`);
  return await response.text();
}

/** The newest release's name. @param {typeof globalThis.fetch} fetch */
export async function newestRelease(fetch) {
  const xml = await listing(fetch, "prefix=release/&delimiter=/");
  const names = between(xml, "Prefix")
    .filter((prefix) => prefix !== "release/")
    .map((prefix) => prefix.split("/")[1] ?? "");
  const newest = names.sort().at(-1);
  if (newest === undefined) throw new Error("Overture lists no release");
  return newest;
}

/** The addresses of a release's files of places. @param {typeof globalThis.fetch} fetch @param {string} release */
export async function placeFiles(fetch, release) {
  const xml = await listing(fetch, `prefix=release/${release}/theme=places/type=place/`);
  const keys = between(xml, "Key").filter((key) => key.endsWith(".parquet"));
  if (keys.length === 0) throw new Error(`Overture has no places in release ${release}`);
  return keys.map((key) => `${BUCKET}/${key}`);
}

/** @param {string} value */
const text = (value) => `'${value.replaceAll("'", "''")}'`;
/** @param {string} column */
const clean = (column) => `trim(regexp_replace(${column}, '\\s+', ' ', 'g'))`;

/**
 * One file of places to the few columns the directory needs.
 * @param {string} from @param {string} to @param {readonly string[]} countries
 */
export function trimQuery(from, to, countries) {
  const only = countries.length === 0 ? "" : `AND country IN (${countries.map(text).join(", ")})`;
  return `COPY (
  SELECT * FROM (
    SELECT ${clean("names.primary")} AS name,
      regexp_extract(lower(websites[1]), '^(?:https?://)?(?:www\\.)?([^/:?#\\s]+)', 1) AS domain,
      upper(addresses[1].country) AS country,
      regexp_replace(${clean("coalesce(addresses[1].region, '')")}, '^[A-Z]{2}-', '') AS region,
      ${clean("coalesce(addresses[1].locality, '')")} AS town,
      taxonomy.primary AS kind,
      array_to_string(taxonomy.hierarchy, '/') AS path,
      confidence
    FROM read_parquet(${text(from)})
    WHERE websites[1] IS NOT NULL AND names.primary IS NOT NULL
      AND taxonomy.primary IS NOT NULL
      AND coalesce(operating_status, 'open') = 'open'
      AND confidence >= ${String(DIRECTORY_CONFIDENCE_MIN)}
  )
  WHERE regexp_full_match(domain, '([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z][a-z0-9-]*[a-z0-9]')
    AND NOT regexp_matches(domain, ${text(`(^|\\.)(${PAGE_HOSTS.join("|").replaceAll(".", "\\.")})$`)})
    AND regexp_full_match(country, '[A-Z]{2}')
    AND length(name) BETWEEN 1 AND ${String(IMPORT_FIELD_MAX_CHARACTERS)}
    ${only}
) TO ${text(to)} (FORMAT parquet, COMPRESSION zstd);`;
}

/**
 * Every company once per country, as tab separated lines in the order the
 * data files keep them: country, kind, region, town, name.
 * @param {string} from A glob of the trimmed files.
 */
export function companiesQuery(from) {
  return `WITH places AS (SELECT * FROM read_parquet(${text(from)})),
own AS (SELECT domain FROM places GROUP BY domain HAVING count(*) <= ${String(DIRECTORY_PLACES_PER_WEBSITE_MAX)}),
best AS (
  SELECT country, domain, count(*) AS places,
    arg_max({'name': name, 'region': region, 'town': town, 'kind': kind, 'path': path}, (confidence, name)) AS company
  FROM places SEMI JOIN own USING (domain)
  GROUP BY country, domain
)
SELECT concat_ws(chr(9), country, company.kind, company.path, company.name, domain, company.region, company.town, places)
FROM best ORDER BY country, company.kind, company.region, company.town, company.name, domain;`;
}
