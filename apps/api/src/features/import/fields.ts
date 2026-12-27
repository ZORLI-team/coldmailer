/**
 * The fields an import fills and which CSV column feeds each (AC-F036-1).
 * A column is guessed from its header (case, spaces, dashes and
 * underscores ignored); the person can change any guess before importing.
 * Company fields: name, domain (a domain or the company's website),
 * employees, industry and location. Person fields: email, full name, first
 * and last name, title and IANA time zone.
 */
import { AppError } from "@ce/core/errors";
import { IMPORT_ERRORS } from "./errors.ts";

export const IMPORT_FIELDS = [
  "company_name",
  "domain",
  "employees",
  "industry",
  "location",
  "email",
  "name",
  "first_name",
  "last_name",
  "title",
  "time_zone",
] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

/** Which column (0 for the first) feeds each field; a field no column feeds is left out. */
export type ColumnMapping = Partial<Record<ImportField, number>>;

const ALIASES: Readonly<Record<ImportField, readonly string[]>> = {
  company_name: [
    "company",
    "companyname",
    "organization",
    "organisation",
    "account",
    "accountname",
    "business",
  ],
  domain: [
    "domain",
    "companydomain",
    "website",
    "companywebsite",
    "url",
    "site",
    "web",
    "homepage",
  ],
  employees: [
    "employees",
    "employeecount",
    "numberofemployees",
    "staff",
    "headcount",
    "size",
    "companysize",
    "teamsize",
  ],
  industry: ["industry", "sector", "vertical"],
  location: ["location", "country", "city", "region", "hq", "headquarters"],
  email: ["email", "emailaddress", "workemail", "contactemail", "mail", "businessemail"],
  name: ["fullname", "contactname", "personname", "person", "contact"],
  first_name: ["firstname", "first", "givenname"],
  last_name: ["lastname", "last", "surname", "familyname"],
  title: ["title", "jobtitle", "role", "position"],
  time_zone: ["timezone", "tz", "zone"],
};

const keyOf = (header: string) => header.toLowerCase().replace(/[^a-z0-9]/g, "");

/** What a header says and nothing more: the company's name or the person's, by the columns beside it. */
const BARE_NAME = "name";
const PERSON_FIELDS = ["email", "first_name", "last_name", "title", "time_zone"] as const;

/**
 * The field a bare "Name" column feeds (CR-246), or null to leave it for the
 * person to choose. Beside a full name, or with nothing else about a person,
 * it is the company's; beside a first and a last name with no company, it
 * could be either.
 */
function bareNameField(mapping: ColumnMapping): "company_name" | "name" | null {
  const company = mapping.company_name !== undefined;
  if (mapping.name !== undefined) return company ? null : "company_name";
  if (company) return "name";
  if (PERSON_FIELDS.every((field) => mapping[field] === undefined)) return "company_name";
  const parts = mapping.first_name !== undefined && mapping.last_name !== undefined;
  return parts ? null : "name";
}

/** The mapping guessed from the headers: each field takes the first column whose header is one of its names. */
export function guessMapping(headers: readonly string[]): ColumnMapping {
  const mapping: ColumnMapping = {};
  const taken = new Set<number>();
  for (const field of IMPORT_FIELDS) {
    const column = headers.findIndex(
      (header, at) => !taken.has(at) && ALIASES[field].includes(keyOf(header)),
    );
    if (column === -1) continue;
    mapping[field] = column;
    taken.add(column);
  }
  const bare = headers.findIndex((header) => keyOf(header) === BARE_NAME);
  const field = bare === -1 ? null : bareNameField(mapping);
  if (field !== null) mapping[field] = bare;
  return mapping;
}

/**
 * Refuses a mapping that names a column the file lacks or uses one column
 * twice, and, unless `requireDomain` is false (a preview, where every row
 * is then reported without a domain), one that gives no way to a domain.
 */
export function checkMapping(
  mapping: ColumnMapping,
  columns: number,
  requireDomain = true,
): ColumnMapping {
  const used = Object.values(mapping);
  if (used.some((column) => column >= columns) || new Set(used).size !== used.length)
    throw new AppError(IMPORT_ERRORS.badMapping);
  if (requireDomain && mapping.domain === undefined && mapping.email === undefined)
    throw new AppError(IMPORT_ERRORS.noDomainColumn);
  return mapping;
}

/** The mapping as field to header, as the import record keeps it. */
export function mappingByHeader(
  mapping: ColumnMapping,
  headers: readonly string[],
): Record<string, string> {
  return Object.fromEntries(
    IMPORT_FIELDS.flatMap((field) => {
      const column = mapping[field];
      return column === undefined ? [] : [[field, headers[column] ?? ""]];
    }),
  );
}
