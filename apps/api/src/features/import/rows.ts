/**
 * Turns an import's rows into candidate companies and people, before
 * anything is compared with the workspace (AC-F036-1). Each row is one
 * company, found by its domain (normalised; its own page on a site many
 * share, such as a YouTube channel, CR-258; or, without a domain column,
 * the domain of a work address, never a webmail one), with at most one
 * person. Within one file a domain is one company, so later rows at the
 * same domain only add their people. Rows that cannot be used are reported
 * with the reason; a row whose company is fine but whose person is not
 * keeps the company and reports the person.
 */
import { IMPORT_FIELD_MAX_CHARACTERS, IMPORT_FILE_ROWS_MAX } from "@ce/core/constants";
import { AppError } from "@ce/core/errors";
import { normalizeDomain, normalizeSite } from "@ce/adapters/addresses";
import type { ImportSkip } from "@ce/db";
import { companyDomainOf } from "../sequences/index.ts";
import { isTimeZone } from "../sequences/window.ts";
import { savedValuesOf, type AttributeColumn, type SavedValues } from "./attribute-columns.ts";
import type { CsvTable } from "./csv.ts";
import { IMPORT_ERRORS } from "./errors.ts";
import type { ColumnMapping, ImportField } from "./fields.ts";
import type { SkipReason } from "./skip-reasons.ts";

export interface CompanyCandidate {
  readonly row: number;
  readonly domain: string;
  readonly name: string | null;
  readonly employees: number | null;
  readonly industry: string | null;
  readonly location: string | null;
  /** Its values for the workspace's attributes (CR-261). */
  readonly values?: SavedValues | undefined;
}

export interface ContactCandidate {
  readonly row: number;
  readonly domain: string;
  readonly email: string | null;
  readonly name: string | null;
  readonly firstName: string | null;
  readonly title: string | null;
  readonly timeZone: string | null;
  readonly values?: SavedValues | undefined;
}

export interface Candidates {
  /** One per domain, in file order. */
  readonly companies: readonly CompanyCandidate[];
  readonly contacts: readonly ContactCandidate[];
  readonly skipped: readonly ImportSkip[];
}

const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[^@\s]+$/;
/** A whole number, its thousands parted or not, and what follows it when that makes it another number. */
const FIRST_NUMBER = /(\d{1,3}(?:[,.\s]\d{3})+(?!\d)|\d+)([.,]\d+)?\s?([kKmM](?![a-zA-Z]))?/;
const TIMES: Readonly<Record<string, number>> = { k: 1000, m: 1_000_000 };

export function skip(row: number, part: ImportSkip["part"], reason: SkipReason): ImportSkip {
  return { row, part, reason };
}

/** The address lower case, or null when it is not one. */
export function normalizeEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  if (!EMAIL.test(email)) return null;
  return normalizeDomain(email.slice(email.lastIndexOf("@") + 1)) === null ? null : email;
}

/** "About 40", "1,200", "1.5k" or "11-50" as the first whole number, or null. */
export function employeesOf(value: string): number | null {
  const match = FIRST_NUMBER.exec(value);
  if (match === null) return null;
  const [, whole = "", part = "", unit = ""] = match;
  const typed = Number(`${whole.replace(/[,.\s]/g, "")}${part.replace(",", ".")}`);
  const number = Math.round(typed * (TIMES[unit.toLowerCase()] ?? 1));
  return Number.isSafeInteger(number) ? number : null;
}

function refuseLong(count: number): void {
  if (count > IMPORT_FILE_ROWS_MAX)
    throw new AppError(IMPORT_ERRORS.tooManyRows, {
      details: { rows: count, max: IMPORT_FILE_ROWS_MAX },
    });
}

class Collector {
  readonly companies = new Map<string, CompanyCandidate>();
  readonly contacts: ContactCandidate[] = [];
  readonly emails = new Set<string>();
  /** People given without an address, by company and name (CR-223). */
  readonly names = new Set<string>();
  readonly skipped: ImportSkip[] = [];

  addCompany(candidate: CompanyCandidate, hasPerson: boolean): void {
    if (!this.companies.has(candidate.domain)) this.companies.set(candidate.domain, candidate);
    else if (!hasPerson) this.skipped.push(skip(candidate.row, "company", "duplicate_in_file"));
  }

  addContact(candidate: ContactCandidate): void {
    if (candidate.email !== null && this.emails.has(candidate.email)) {
      this.skipped.push(skip(candidate.row, "contact", "duplicate_in_file"));
      return;
    }
    const named =
      candidate.email === null && candidate.name !== null
        ? `${candidate.domain}:${candidate.name.trim().toLowerCase()}`
        : null;
    if (named !== null && this.names.has(named)) {
      this.skipped.push(skip(candidate.row, "contact", "duplicate_in_file"));
      return;
    }
    if (named !== null) this.names.add(named);
    if (candidate.email !== null) this.emails.add(candidate.email);
    this.contacts.push(candidate);
  }

  result(): Candidates {
    return {
      companies: [...this.companies.values()],
      contacts: this.contacts,
      skipped: this.skipped,
    };
  }
}

type Values = Partial<Record<ImportField, string>>;

function valuesOf(row: readonly string[], mapping: ColumnMapping): Values {
  const values: Values = {};
  for (const [field, column] of Object.entries(mapping) as [ImportField, number][]) {
    const value = row[column]?.trim() ?? "";
    if (value !== "") values[field] = value;
  }
  return values;
}

function personName(values: Values): string | null {
  if (values.name !== undefined) return values.name;
  const parts = [values.first_name, values.last_name].filter((part) => part !== undefined);
  return parts.length === 0 ? null : parts.join(" ");
}

/** The row's domain, or why it has none. */
function domainOf(
  values: Values,
  email: string | null,
): { domain: string } | { reason: SkipReason } {
  if (values.domain !== undefined) {
    const domain = normalizeSite(values.domain);
    return domain === null ? { reason: "invalid_domain" } : { domain };
  }
  if (email === null) return { reason: "missing_domain" };
  const fromEmail = companyDomainOf(email);
  if (fromEmail === null) return { reason: "personal_email_domain" };
  // Normalised like a domain column, so `Acme.com.` and `acme.com` are one company (CR-139).
  const domain = normalizeDomain(fromEmail);
  return domain === null ? { reason: "invalid_domain" } : { domain };
}

/** What a row says for the attributes of one kind of record; what does not fit is reported. */
type SavedCells = (target: "company" | "contact") => SavedValues | undefined;
const NO_CELLS: SavedCells = () => undefined;

function readRow(
  collector: Collector,
  row: number,
  values: Values,
  saved: SavedCells = NO_CELLS,
): void {
  if (Object.values(values).some((value) => value.length > IMPORT_FIELD_MAX_CHARACTERS)) {
    collector.skipped.push(skip(row, "company", "value_too_long"));
    return;
  }
  const email = values.email === undefined ? null : normalizeEmail(values.email);
  const found = domainOf(values, email);
  if ("reason" in found) {
    collector.skipped.push(skip(row, "company", found.reason));
    return;
  }
  const { domain } = found;
  const name = personName(values);
  const hasPerson = values.email !== undefined || name !== null;
  collector.addCompany(
    {
      row,
      domain,
      name: values.company_name ?? null,
      employees: values.employees === undefined ? null : employeesOf(values.employees),
      industry: values.industry ?? null,
      location: values.location ?? null,
      values: saved("company"),
    },
    hasPerson,
  );
  if (!hasPerson) return;
  if (values.email !== undefined && email === null)
    collector.skipped.push(skip(row, "contact", "invalid_email"));
  else if (values.time_zone !== undefined && !isTimeZone(values.time_zone))
    collector.skipped.push(skip(row, "contact", "invalid_time_zone"));
  else
    collector.addContact({
      row,
      domain,
      email,
      name,
      firstName: values.first_name ?? null,
      title: values.title ?? null,
      timeZone: values.time_zone ?? null,
      values: saved("contact"),
    });
}

/** The candidates of a CSV under a checked mapping. */
export function candidatesOfCsv(
  table: CsvTable,
  mapping: ColumnMapping,
  attributes: readonly AttributeColumn[] = [],
): Candidates {
  refuseLong(table.rows.length);
  const collector = new Collector();
  table.rows.forEach((values, at) => {
    const row = at + 1;
    readRow(collector, row, valuesOf(values, mapping), (target) => {
      const saved = savedValuesOf(values, attributes, target);
      for (const attribute of saved.misfits)
        collector.skipped.push({ ...skip(row, "attribute", "value_does_not_fit"), attribute });
      return Object.keys(saved.values).length === 0 ? undefined : saved.values;
    });
  });
  return collector.result();
}

/** A company Find companies or an agent found, with what is known of it (CR-195). */
export interface FoundCompany {
  readonly domain: string;
  readonly name?: string | null | undefined;
  readonly industry?: string | null | undefined;
  readonly location?: string | null | undefined;
}

/** The candidates among found companies: no people, and each value as it was found. */
export function candidatesOfFound(found: readonly FoundCompany[]): Candidates {
  refuseLong(found.length);
  const collector = new Collector();
  found.forEach(({ domain, name, industry, location }, at) => {
    readRow(collector, at + 1, {
      domain,
      ...(name ? { company_name: name } : {}),
      ...(industry ? { industry } : {}),
      ...(location ? { location } : {}),
    });
  });
  return collector.result();
}

/** The entries of a pasted list: one per line, or split by commas, semicolons or spaces. */
export function listEntries(text: string): string[] {
  return text
    .split(/[\s,;]+/)
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
}

/** The candidates of a pasted domain list (domains or website addresses). */
export function candidatesOfDomains(text: string): Candidates {
  const entries = listEntries(text);
  refuseLong(entries.length);
  const collector = new Collector();
  entries.forEach((entry, at) => {
    readRow(collector, at + 1, { domain: entry });
  });
  return collector.result();
}
