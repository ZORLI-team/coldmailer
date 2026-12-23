/** How companies, people and imports are answered (F-036). */
import type { z } from "@hono/zod-openapi";
import type { MeetingRow } from "../../bookings/record.ts";
import { siteSignalView, type SiteSignalRow } from "../../site-signals/index.ts";
import type { CompanyRow, ContactRow } from "../companies.ts";
import type { ImportRow } from "../store.ts";
import type { companySchema, companySummarySchema, importSchema } from "./schemas.ts";
import type { contactSchema } from "./contact-schema.ts";

type CompanyFields = Omit<z.infer<typeof companySchema>, "people" | "siteSignals" | "meeting">;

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
  row: CompanyRow & { people: number; signals?: readonly SiteSignalRow[] },
): z.infer<typeof companySummarySchema> {
  return {
    ...companyFields(row),
    people: row.people,
    signals: (row.signals ?? []).filter((each) => each.present).map((each) => each.code),
  };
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
    foundOn: row.foundOn,
    sharedAddress: row.email === null ? row.sharedAddress : null,
  };
}

export function companyView(
  company: CompanyRow,
  people: readonly ContactRow[],
  signals: readonly SiteSignalRow[],
  meeting: MeetingRow | null,
): z.infer<typeof companySchema> {
  return {
    ...companyFields(company),
    people: people.map(contactView),
    siteSignals: signals.map(siteSignalView),
    meeting:
      meeting === null
        ? null
        : {
            startsAt: meeting.startsAt,
            bookedAt: meeting.bookedAt,
            contactId: meeting.contactId,
            provider: meeting.provider,
          },
  };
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
