/** How companies, people and imports are answered (F-036). */
import type { z } from "@hono/zod-openapi";
import type { CompanyRow, ContactRow } from "../companies.ts";
import type { ImportRow } from "../store.ts";
import type {
  companySchema,
  companySummarySchema,
  contactSchema,
  importSchema,
} from "./schemas.ts";

type CompanyFields = Omit<z.infer<typeof companySchema>, "people">;

function companyFields(row: CompanyRow): CompanyFields {
  return {
    id: row.id,
    name: row.name,
    domain: row.domain,
    employees: row.employees,
    industry: row.industry,
    location: row.location,
    status: row.status,
    source: row.source,
    importId: row.importId,
    addedBy: row.addedBy,
    addedAt: row.createdAt,
    ...(row.archivedAt === null ? {} : { archivedAt: row.archivedAt }),
  };
}

export function companySummary(
  row: CompanyRow & { people: number },
): z.infer<typeof companySummarySchema> {
  return { ...companyFields(row), people: row.people };
}

export function contactView(row: ContactRow): z.infer<typeof contactSchema> {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    firstName: row.firstName,
    title: row.title,
    timeZone: row.timeZone,
    status: row.status,
  };
}

export function companyView(
  company: CompanyRow,
  people: readonly ContactRow[],
): z.infer<typeof companySchema> {
  return { ...companyFields(company), people: people.map(contactView) };
}

export function importView(row: ImportRow): z.infer<typeof importSchema> {
  return {
    id: row.id,
    source: row.source,
    fileName: row.fileName,
    mapping: row.mapping,
    rows: row.rows,
    companiesAdded: row.companiesAdded,
    contactsAdded: row.contactsAdded,
    skipped: row.skipped.map((entry) => ({
      ...entry,
      reason: entry.reason as z.infer<typeof importSchema>["skipped"][number]["reason"],
    })),
    importedBy: row.importedBy,
    importedAt: row.createdAt,
  };
}
