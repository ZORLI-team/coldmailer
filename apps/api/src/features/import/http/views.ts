/** How companies, people and imports are answered (F-036). */
import { IMPORT_ROWS_MAX } from "@ce/core/constants";
import { placeOf, type CompanyStage } from "@ce/core/places";
import type { z } from "@hono/zod-openapi";
import type { PersonNotSaved } from "@ce/db";
import type { MeetingRow } from "../../bookings/record.ts";
import {
  ownSignalSeen,
  siteSignalView,
  type OwnSignalRow,
  type SiteSignalRow,
} from "../../site-signals/index.ts";
import { isSiteSignalCode } from "@ce/core/site-signals";
import type { CompanyRow, ContactRow } from "../companies.ts";
import type { ImportRow } from "../store.ts";
import type { companySchema, companySummarySchema, importSchema } from "./schemas.ts";
import type { contactSchema } from "./contact-schema.ts";

type CompanyFields = Omit<
  z.infer<typeof companySchema>,
  "people" | "peopleNotSaved" | "siteSignals" | "ownSignals" | "meeting"
>;

type PlacedCompany = CompanyRow & { readonly place: string };

function companyFields(row: PlacedCompany): CompanyFields {
  return {
    id: row.id,
    name: row.name,
    domain: row.domain,
    employees: row.employees,
    industry: row.industry,
    location: row.location,
    status: row.status,
    place: placeOf<CompanyStage>(row.place),
    source: row.source,
    importId: row.importId,
    addedBy: row.addedBy,
    addedAt: row.createdAt,
    ...(row.archivedAt === null ? {} : { archivedAt: row.archivedAt }),
  };
}

const catalogOf = (rows: readonly SiteSignalRow[]) =>
  rows.filter((row) => isSiteSignalCode(row.code));

export function companySummary(
  row: PlacedCompany & { people: number; signals?: readonly SiteSignalRow[] },
  own: readonly OwnSignalRow[],
): z.infer<typeof companySummarySchema> {
  return {
    ...companyFields(row),
    people: row.people,
    signals: catalogOf(row.signals ?? [])
      .filter((each) => each.present)
      .map((each) => each.code),
    ownSignals: own
      .filter((each) => ownSignalSeen(each, row.signals ?? []).status === "found")
      .map(({ id, name }) => ({ id, name })),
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
  company: PlacedCompany,
  people: readonly ContactRow[],
  signals: readonly SiteSignalRow[],
  meeting: MeetingRow | null,
  own: readonly OwnSignalRow[],
  peopleNotSaved: readonly PersonNotSaved[],
): z.infer<typeof companySchema> {
  return {
    ...companyFields(company),
    people: people.map(contactView),
    peopleNotSaved: [...peopleNotSaved],
    siteSignals: catalogOf(signals).map(siteSignalView),
    ownSignals: own.map((each) => ownSignalSeen(each, signals)),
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
    skippedCount: row.skippedCount ?? row.skipped.length,
    status: row.status,
    rowsDone: row.partsDone === row.parts ? row.rows : row.partsDone * IMPORT_ROWS_MAX,
    failureCode: row.failureCode,
    importedBy: row.importedBy,
    importedAt: row.createdAt,
  };
}
