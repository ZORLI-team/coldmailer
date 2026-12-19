/** Request and answer schemas of `/v1/companies`, `/v1/imports` and `/v1/discovery` (F-036). */
import {
  DISCOVERY_RESULTS_MAX,
  IMPORT_COLUMNS_MAX,
  IMPORT_CSV_MAX_CHARACTERS,
  IMPORT_FIELD_MAX_CHARACTERS,
} from "@ce/core/constants";
import { z } from "@hono/zod-openapi";
import { siteSignalSchema } from "../../site-signals/index.ts";
import { DISCOVERY_PROVIDERS } from "../discovery/section.ts";
import { IMPORT_FIELDS } from "../fields.ts";
import { SKIP_REASONS } from "../rows.ts";
import { PROVIDER_KEY_MAX_CHARACTERS, DISCOVERY_QUERY_MAX_CHARACTERS } from "@ce/core/constants";

const ULID = "[0-9A-HJKMNP-TV-Z]{26}";
const COMPANY_ID = new RegExp(`^co_${ULID}$`);
const IMPORT_ID = new RegExp(`^cor_${ULID}$`);

export const companyParamsSchema = z.object({ id: z.string().regex(COMPANY_ID) });
export const importParamsSchema = z.object({ id: z.string().regex(IMPORT_ID) });
export const providerParamsSchema = z.object({ provider: z.enum(DISCOVERY_PROVIDERS) });
export const pageQuerySchema = z.object({
  before: z
    .string()
    .regex(COMPANY_ID)
    .optional()
    .openapi({ description: "The `next` of the previous page." }),
});

const mappingSchema = z
  .partialRecord(
    z.enum(IMPORT_FIELDS),
    z
      .number()
      .int()
      .min(0)
      .max(IMPORT_COLUMNS_MAX - 1),
  )
  .openapi("ImportMapping", {
    description:
      "Which column (0 for the first) feeds each field. Without it, columns are guessed from their headers.",
  });

const csvInput = z.strictObject({
  source: z.literal("csv"),
  csv: z.string().min(1).max(IMPORT_CSV_MAX_CHARACTERS).openapi({
    description:
      "The file's text: a header row, then one company (and at most one person) per row.",
  }),
  fileName: z.string().trim().max(IMPORT_FIELD_MAX_CHARACTERS).nullable().default(null),
  mapping: mappingSchema.optional(),
});
const listInput = z.strictObject({
  source: z.enum(["domains", "discovery"]).openapi({
    description: "`discovery` when the domains are suggestions a discovery provider made.",
  }),
  domains: z.string().min(1).max(IMPORT_CSV_MAX_CHARACTERS).openapi({
    description: "Domains or website addresses, one per line (or separated by commas or spaces).",
  }),
});
export const importInputSchema = z
  .discriminatedUnion("source", [csvInput, listInput])
  .openapi("ImportInput");

export const skipSchema = z
  .object({
    row: z
      .number()
      .int()
      .positive()
      .openapi({ description: "1 is the first row after the header." }),
    part: z.enum(["company", "contact"]).openapi({
      description: "`company`: the whole row was left out; `contact`: only its person was.",
    }),
    reason: z.enum(SKIP_REASONS),
  })
  .openapi("ImportSkip");

export const previewSchema = z
  .object({
    columns: z.array(
      z.object({ index: z.number().int(), header: z.string(), samples: z.array(z.string()) }),
    ),
    mapping: mappingSchema,
    rows: z.number().int(),
    companies: z.number().int().openapi({ description: "New companies the import would add." }),
    contacts: z.number().int().openapi({ description: "New people the import would add." }),
    skipped: z.array(skipSchema),
  })
  .openapi("ImportPreview");

export const importSchema = z
  .object({
    id: z.string(),
    source: z.enum(["csv", "domains", "discovery"]),
    fileName: z.string().nullable(),
    mapping: z.record(z.string(), z.string()).nullable(),
    rows: z.number().int(),
    companiesAdded: z.number().int(),
    contactsAdded: z.number().int(),
    skipped: z.array(skipSchema),
    importedBy: z.string(),
    importedAt: z.number().int(),
  })
  .openapi("Import");
export const importListSchema = z.object({ items: z.array(importSchema) }).openapi("ImportList");

const companyFields = {
  id: z.string(),
  name: z.string().nullable(),
  domain: z.string(),
  employees: z.number().int().nullable(),
  industry: z.string().nullable(),
  location: z.string().nullable(),
  status: z.string(),
  source: z.enum(["csv", "domains", "discovery", "mail"]).openapi({
    description: "`mail` when it was made from an address's domain as the first thread opened.",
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
  })
  .openapi("CompanySummary");
export const companyPageSchema = z
  .object({ items: z.array(companySummarySchema), next: z.string().nullable() })
  .openapi("CompanyPage");
export const contactSchema = z
  .object({
    id: z.string(),
    email: z.string().nullable(),
    name: z.string().nullable(),
    firstName: z.string().nullable(),
    title: z.string().nullable(),
    timeZone: z.string().nullable(),
    status: z.string(),
  })
  .openapi("Contact");
export const companySchema = z
  .object({
    ...companyFields,
    people: z.array(contactSchema),
    siteSignals: z.array(siteSignalSchema).openapi({
      description:
        "Every catalog signal its latest research observed (CR-141), present or absent; empty before any.",
    }),
  })
  .openapi("Company");

export const providerStateSchema = z
  .object({
    provider: z.enum(DISCOVERY_PROVIDERS),
    name: z.string(),
    enabled: z.boolean().openapi({ description: "Turned on in the `discovery` settings." }),
    key: z
      .string()
      .nullable()
      .openapi({ description: "The workspace's key, masked; null when none." }),
    ready: z.boolean().openapi({ description: "Enabled and a key is saved: searches may run." }),
  })
  .openapi("DiscoveryProvider");
export const providerListSchema = z
  .object({ items: z.array(providerStateSchema) })
  .openapi("DiscoveryProviders");
export const providerKeySchema = z
  .strictObject({ key: z.string().trim().min(1).max(PROVIDER_KEY_MAX_CHARACTERS) })
  .openapi("DiscoveryKey");
export const searchInputSchema = z
  .strictObject({
    query: z.string().trim().min(1).max(DISCOVERY_QUERY_MAX_CHARACTERS),
    limit: z.number().int().min(1).max(DISCOVERY_RESULTS_MAX).default(DISCOVERY_RESULTS_MAX),
  })
  .openapi("DiscoverySearch");
export const searchAnswerSchema = z
  .object({
    items: z.array(
      z.object({
        name: z.string().nullable(),
        domain: z.string(),
        url: z.string(),
        inWorkspace: z
          .boolean()
          .openapi({ description: "The workspace has this company already." }),
      }),
    ),
  })
  .openapi("DiscoveryResults");
