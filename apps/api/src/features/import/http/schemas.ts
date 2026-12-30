/** Request and answer schemas of `/v1/companies` and `/v1/imports` (F-036). */
import { companies } from "@ce/db";
import {
  IMPORT_COLUMNS_MAX,
  IMPORT_CSV_MAX_CHARACTERS,
  IMPORT_FIELD_MAX_CHARACTERS,
  IMPORT_ROWS_MAX,
  IMPORT_SKIPS_KEPT,
} from "@ce/core/constants";
import { COMPANY_STAGES } from "@ce/core/places";
import { idPattern } from "@ce/core/ids";
import { NOT_SAVED_REASONS, SCHEDULING_PROVIDERS } from "@ce/core/kinds";
import { z } from "@hono/zod-openapi";
import { ownSignalSeenSchema, siteSignalSchema } from "../../site-signals/index.ts";
import { IMPORT_FIELDS } from "../fields.ts";
import { SKIP_REASONS } from "../skip-reasons.ts";
import { contactSchema } from "./contact-schema.ts";
import { listAnswer, itemFields } from "../../../http/lists/index.ts";

const COMPANY_ID = idPattern("co");
const IMPORT_ID = idPattern("cor");

export const companyParamsSchema = z.object({ id: z.string().regex(COMPANY_ID) });
export const importParamsSchema = z.object({ id: z.string().regex(IMPORT_ID) });
const column = z
  .number()
  .int()
  .min(0)
  .max(IMPORT_COLUMNS_MAX - 1);
const mappingSchema = z.partialRecord(z.enum(IMPORT_FIELDS), column).openapi("ImportMapping", {
  description:
    "Which column (0 for the first) feeds each field. Without it, columns are guessed from their headers.",
});

const attributesSchema = z
  .record(z.string().regex(idPattern("atr")), column)
  .openapi("ImportAttributes", {
    description:
      "Which column feeds each attribute of a company or a contact (CR-261), by the attribute's id. Without it, columns no field takes are matched to attributes whose key or title is their header; `{}` imports none. Values are saved for the companies and people the import adds.",
  });

const csvInput = z.strictObject({
  source: z.literal("csv"),
  csv: z.string().min(1).max(IMPORT_CSV_MAX_CHARACTERS).openapi({
    description:
      "The file's text: a header row, then one company (and at most one person) per row.",
  }),
  fileName: z.string().trim().max(IMPORT_FIELD_MAX_CHARACTERS).nullable().default(null),
  mapping: mappingSchema.optional(),
  attributes: attributesSchema.optional(),
});
const listInput = z.strictObject({
  source: z.literal("domains"),
  domains: z.string().min(1).max(IMPORT_CSV_MAX_CHARACTERS).openapi({
    description: "Domains or website addresses, one per line (or separated by commas or spaces).",
  }),
});
const FOUND_VALUE = z.string().trim().max(IMPORT_FIELD_MAX_CHARACTERS).nullable().optional();
const foundInput = z.strictObject({
  source: z.literal("discovery"),
  companies: z
    .array(
      z.object({
        domain: z.string().trim().min(1).max(IMPORT_FIELD_MAX_CHARACTERS),
        name: FOUND_VALUE,
        industry: FOUND_VALUE,
        location: FOUND_VALUE,
      }),
    )
    .min(1)
    .max(IMPORT_ROWS_MAX)
    .openapi({
      description:
        "Companies found with a search (CR-195), such as those `searchCompanyDirectory` answers.",
    }),
});
export const importInputSchema = z
  .discriminatedUnion("source", [csvInput, listInput, foundInput])
  .openapi("ImportInput");

export const skipSchema = z
  .object({
    row: z
      .number()
      .int()
      .positive()
      .openapi({ description: "1 is the first row after the header." }),
    part: z.enum(["company", "contact", "attribute"]).openapi({
      description:
        "`company`: the whole row was left out; `contact`: only its person was; `attribute`: only one value was, as it does not fit its attribute's type.",
    }),
    reason: z.enum(SKIP_REASONS),
    attribute: z.string().optional().openapi({
      description: "The title of the attribute whose value was left out.",
    }),
  })
  .openapi("ImportSkip");

const SKIPS = `The first ${String(IMPORT_SKIPS_KEPT)} rows left out, each with its reason.`;
const skippedCount = z.number().int().openapi({ description: "How many rows were left out." });

export const previewSchema = z
  .object({
    columns: z.array(
      z.object({ index: z.number().int(), header: z.string(), samples: z.array(z.string()) }),
    ),
    mapping: mappingSchema,
    attributes: attributesSchema,
    rows: z.number().int(),
    companies: z.number().int().openapi({ description: "New companies the import would add." }),
    contacts: z.number().int().openapi({ description: "New people the import would add." }),
    skipped: z.array(skipSchema).openapi({ description: SKIPS }),
    skippedCount,
  })
  .openapi("ImportPreview");

export const importSchema = z
  .object({
    id: z.string(),
    source: z.enum(["csv", "domains", "discovery"]).openapi({
      description: "`discovery` when the companies were found with a search (CR-195).",
    }),
    fileName: z.string().nullable(),
    mapping: z.record(z.string(), z.string()).nullable(),
    rows: z.number().int(),
    companiesAdded: z.number().int(),
    contactsAdded: z.number().int(),
    skipped: z.array(skipSchema).openapi({ description: SKIPS }),
    skippedCount,
    status: z.enum(["running", "done", "failed"]).openapi({
      description:
        "A file of many rows is imported in the background: `running` until its last part is in. What a `failed` one added stays; import the file again for the rest.",
    }),
    rowsDone: z.number().int().openapi({ description: "How many of `rows` it has been through." }),
    failureCode: z.string().nullable(),
    importedBy: z.string(),
    importedAt: z.number().int(),
  })
  .openapi("Import");
export const undoneImportSchema = z
  .object({
    archived: z.number().int().openapi({ description: "Companies this call archived." }),
    left: z.number().int().openapi({ description: "Still to archive: ask again until this is 0." }),
    inUse: z.number().int().openapi({
      description: "Companies a campaign holds or a sequence is emailing; they stay.",
    }),
  })
  .openapi("UndoneImport");
export const importListSchema = z.object({ items: z.array(importSchema) }).openapi("ImportList");

const companyFields = {
  id: z.string(),
  name: z.string().nullable(),
  domain: z.string(),
  employees: z.number().int().nullable(),
  industry: z.string().nullable(),
  location: z.string().nullable(),
  status: z.string(),
  place: z
    .object({ stage: z.enum(COMPANY_STAGES), reason: z.string().nullable() })
    .openapi("CompanyPlace", {
      description: "Where it stands (CR-204), and why as a code when the stage does not say it.",
    }),
  source: z.enum(["csv", "domains", "discovery", "mail"]).openapi({
    description:
      "`mail` when it was made from an address's domain as the first thread opened; `discovery` when it was found with a search (CR-195).",
  }),
  importId: z.string().nullable(),
  addedBy: z.string(),
  addedAt: z.number().int(),
  archivedAt: z
    .number()
    .int()
    .optional()
    .openapi({ description: "When it was archived; absent while it is not." }),
};
export const companySummarySchema = z
  .object({
    ...companyFields,
    people: z.number().int(),
    signals: z.array(z.string()).openapi({
      description:
        "The codes of the site signals its latest research saw (CR-141), such as `google_ads`; empty before any.",
    }),
    ownSignals: z.array(z.object({ id: z.string(), name: z.string() })).openapi({
      description: "The workspace's own signals found on its pages (CR-180).",
    }),
  })
  .openapi("CompanySummary");
export const companyPageSchema = listAnswer("CompanyPage", companySummarySchema, z.string(), {
  countable: true,
});

export const COMPANY_FIELDS = itemFields(companySummarySchema, {
  table: companies,
  columns: { place: [], people: [], signals: [], ownSignals: [], addedAt: ["createdAt"] },
});
export const companySchema = z
  .object({
    ...companyFields,
    people: z.array(contactSchema),
    peopleNotSaved: z
      .array(
        z.object({
          name: z.string(),
          title: z.string().nullable(),
          page: z.string().nullable(),
          reason: z.enum(NOT_SAVED_REASONS),
        }),
      )
      .openapi({
        description:
          "People the latest research for each persona named and did not save, with why: `no_name`, `other_role` (not a job title the persona looks for), `company_full` or `address_in_use` (another person has it).",
      }),
    siteSignals: z.array(siteSignalSchema).openapi({
      description:
        "Every catalog signal its latest research observed (CR-141), present or absent; empty before any.",
    }),
    ownSignals: z.array(ownSignalSeenSchema).openapi({
      description:
        "Every signal the workspace defined (CR-180): found, not found, or not checked here yet.",
    }),
    meeting: z
      .object({
        startsAt: z.number().int().nullable().openapi({ description: "When it starts (Unix ms)." }),
        bookedAt: z.number().int(),
        contactId: z.string().nullable().openapi({ description: "Who booked, when known here." }),
        provider: z.enum(SCHEDULING_PROVIDERS),
      })
      .nullable()
      .openapi({
        description: "The latest meeting someone there booked (CR-158); null without one.",
      }),
  })
  .openapi("Company");
