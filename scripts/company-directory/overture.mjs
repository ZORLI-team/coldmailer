// @ts-check
/**
 * Overture Maps' Places as the source of the company directory (CR-195):
 * where a release's files are, and the queries DuckDB runs over them. Places
 * that closed, have no website or no kind are left out, and so are websites
 * many places share (chains, directories, social pages) and pages on a site
 * builder's own address, which have no email of their own. Phone numbers,
 * email addresses and street addresses are never read.
 */
import { DIRECTORY_CONFIDENCE_MIN } from "@ce/core/constants";
import { clean, domainOf, text, USABLE } from "./sql.mjs";

const BUCKET = "https://overturemaps-us-west-2.s3.amazonaws.com";

export const ATTRIBUTION = "Overture Maps Foundation, overturemaps.org";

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

/**
 * One file of places to the few columns the directory needs.
 * @param {string} from @param {string} to @param {readonly string[]} countries
 */
export function trimQuery(from, to, countries) {
  const only = countries.length === 0 ? "" : `AND country IN (${countries.map(text).join(", ")})`;
  return `COPY (
  SELECT * FROM (
    SELECT ${clean("names.primary")} AS name,
      ${domainOf("websites[1]")} AS domain,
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
  WHERE ${USABLE}
    ${only}
) TO ${text(to)} (FORMAT parquet, COMPRESSION zstd);`;
}
