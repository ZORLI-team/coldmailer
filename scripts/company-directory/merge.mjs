// @ts-check
/**
 * Every company, as tab separated lines in the order the data files keep
 * them: country, kind, region, town, name (CR-195, CR-196).
 *
 * A website is the same company in both sources. Places say more exactly what
 * a business does and how its name is written, so they win; People Data Labs
 * adds the size, its industry as a second kind, and companies places do not
 * have. A company with two kinds has a line under each and is counted once.
 */
import { DIRECTORY_PLACES_PER_WEBSITE_MAX, DIRECTORY_REGION_MATCHES_MIN } from "@ce/core/constants";
import { text } from "./sql.mjs";

/** People Data Labs writes "new york" where places write "NY": the code most companies in both have. */
const BOTH = (/** @type {string} */ sized, /** @type {string} */ only) => `,
sized AS (SELECT * FROM read_parquet(${text(sized)})),
pairs AS (
  SELECT country, sized.region AS named, placed.region AS code, count(*) AS companies
  FROM sized JOIN placed USING (country, domain)
  WHERE sized.region <> '' AND placed.region <> ''
  GROUP BY ALL
),
codes AS (
  SELECT country, named, arg_max(code, (companies, code)) AS code FROM pairs
  GROUP BY country, named
  HAVING max(companies) >= ${String(DIRECTORY_REGION_MATCHES_MIN)} AND max(companies) * 2 > sum(companies)
),
known AS (
  SELECT placed.* EXCLUDE (size), coalesce(sized.size, '') AS size, coalesce(sized.kind, '') AS industry
  FROM placed LEFT JOIN sized USING (domain)
),
more AS (
  SELECT sized.country, sized.domain, sized.name, coalesce(codes.code, '') AS region, sized.town,
    sized.kind, sized.kind AS path, 1 AS places, sized.size
  FROM sized ANTI JOIN placed USING (country, domain)
  LEFT JOIN codes ON codes.country = sized.country AND codes.named = sized.region
  WHERE sized.kind <> '' ${only === "" ? "" : `AND sized.country IN (${only})`}
),
listed AS (
  SELECT country, domain, name, region, town, kind, path, places, size, 1 AS counted FROM known
  UNION ALL
  SELECT country, domain, name, region, town, industry, industry, places, size, 0 FROM known
  WHERE industry <> '' AND industry <> kind
  UNION ALL
  SELECT country, domain, name, region, town, kind, path, places, size, 1 FROM more
)`;

/**
 * @param {string} places A glob of the trimmed files of places.
 * @param {{ sized?: string | null, countries?: readonly string[] }} [more] People Data Labs' companies.
 */
export function companiesQuery(places, { sized = null, countries = [] } = {}) {
  return `WITH places AS (SELECT * FROM read_parquet(${text(places)})),
own AS (SELECT domain FROM places GROUP BY domain HAVING count(*) <= ${String(DIRECTORY_PLACES_PER_WEBSITE_MAX)}),
best AS (
  SELECT country, domain, count(*) AS places,
    arg_max({'name': name, 'region': region, 'town': town, 'kind': kind, 'path': path}, (confidence, name)) AS company
  FROM places SEMI JOIN own USING (domain)
  GROUP BY country, domain
),
placed AS (
  SELECT country, domain, company.name, company.region, company.town, company.kind, company.path,
    places, '' AS size, 1 AS counted
  FROM best
)${sized === null ? "" : BOTH(sized, countries.map(text).join(", "))}
SELECT concat_ws(chr(9), country, kind, path, name, domain, region, town, places, size, counted)
FROM ${sized === null ? "placed" : "listed"} ORDER BY country, kind, region, town, name, domain;`;
}
