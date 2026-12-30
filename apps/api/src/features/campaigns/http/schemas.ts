/** Request and answer schemas of `/v1/campaigns` (F-042). */
import { campaigns, dncDomains } from "@ce/db";
import { isReadableTemplate } from "@ce/core/templates";
import { z } from "@hono/zod-openapi";
import {
  CAMPAIGN_MAILBOXES_MAX,
  CAMPAIGN_SUBJECTS_MAX,
  CAMPAIGN_TEXT_MAX_CHARACTERS,
  CAMPAIGNS_PAGE_SIZE,
  IMPORT_CSV_MAX_CHARACTERS,
  TEMPLATE_MAX_CHARACTERS,
} from "@ce/core/constants";
import { type IdPrefix, idPattern } from "@ce/core/ids";
import { LAUNCH_PROBLEMS } from "../checks.ts";
import { listAnswer, listQuery, itemFields } from "../../../http/lists/index.ts";
import { CAMPAIGNS, DNC_DOMAINS } from "../store.ts";

const id = (prefix: IdPrefix) => z.string().regex(idPattern(prefix));
const text = z.string().trim().min(1).max(CAMPAIGN_TEXT_MAX_CHARACTERS);

export const campaignParamsSchema = z.object({ id: id("cmp") });
export const dncParamsSchema = z.object({
  domain: z.string().min(1).max(CAMPAIGN_TEXT_MAX_CHARACTERS),
});

const idList = (prefix: IdPrefix) =>
  z
    .string()
    .optional()
    .transform((value) => (value === undefined || value === "" ? [] : value.split(",")))
    .pipe(z.array(id(prefix)).max(CAMPAIGNS_PAGE_SIZE));

export const directoryQuerySchema = z.object({
  contactIds: idList("ct").openapi({ description: "Contact ids, comma-separated." }),
  companyIds: idList("co").openapi({ description: "Company ids, comma-separated." }),
});

const footerSchema = z
  .strictObject({
    postalAddress: text.openapi({ example: "Brightside Ltd, 1 Example Street, London" }),
    optOutLine: text.openapi({
      example: "If this isn't relevant, reply 'stop' and I won't write again.",
    }),
  })
  .openapi("CampaignFooter");

const subjectsSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(Math.min(CAMPAIGN_TEXT_MAX_CHARACTERS, TEMPLATE_MAX_CHARACTERS))
      .refine((value) => !/[\r\n]/.test(value), "a subject is one line")
      // A typo such as `{{first_name}` would stop every first email at send time (CR-139).
      .refine(
        isReadableTemplate,
        "slots are written {{name}}, {{name?}}, {{ai:name}} or {{ai:name?}}",
      ),
  )
  .max(CAMPAIGN_SUBJECTS_MAX)
  .openapi({
    description:
      "First-email subject lines tested against each other (slots allowed); none uses the sequence's own.",
  });

const endsOnSchema = z.iso.date().nullable().openapi({
  example: "2027-03-18",
  description:
    "The last day its emails may leave, first ones and follow-ups, in the recipient's time zone; null when it goes on until someone stops it.",
});

const fields = {
  name: text,
  personaId: id("prs"),
  personaVersion: z.number().int().positive().optional().openapi({
    description: "The persona version; its current one when left out.",
  }),
  offerId: id("ofr").nullable().optional().openapi({
    description: "The offer it sells; the persona version's when left out.",
  }),
  sequenceId: id("seq").openapi({ description: "A sequence no other campaign runs." }),
  mailboxIds: z.array(id("mbx")).max(CAMPAIGN_MAILBOXES_MAX).openapi({
    description: "The mailbox pool: your own mailboxes or shared ones.",
  }),
  subjects: subjectsSchema,
  footer: footerSchema.nullable().openapi({
    description: "The campaign's own footer; null uses the workspace's (`compliance_footer`).",
  }),
};

export const campaignInputSchema = z
  .strictObject({
    ...fields,
    mailboxIds: fields.mailboxIds.default([]),
    subjects: subjectsSchema.default([]),
    footer: footerSchema.nullable().default(null),
    endsOn: endsOnSchema.default(null),
  })
  .openapi("CampaignInput");

export const campaignChangesSchema = z
  .strictObject({
    name: fields.name.optional(),
    personaId: fields.personaId.optional(),
    personaVersion: fields.personaVersion,
    offerId: fields.offerId,
    sequenceId: fields.sequenceId.optional(),
    mailboxIds: fields.mailboxIds.optional(),
    subjects: subjectsSchema.optional(),
    footer: footerSchema.nullable().optional(),
    endsOn: endsOnSchema.optional(),
  })
  .openapi("CampaignChanges");

const named = z.object({ id: z.string(), name: z.string().nullable() });

const summaryFields = {
  id: z.string(),
  name: z.string(),
  status: z.enum(campaigns.status.enumValues),
  offer: named.nullable(),
  persona: named.extend({ version: z.number().int().positive() }),
  sequence: named.extend({ version: z.number().int().positive().nullable() }),
  launchedAt: z.number().int().nullable(),
  pausedAt: z.number().int().nullable(),
  archivedAt: z.number().int().nullable(),
  endsOn: endsOnSchema,
  ended: z.boolean().openapi({
    description: "True once its last day has passed: nobody joins it and nothing more leaves.",
  }),
  createdAt: z.number().int(),
  updatedAt: z.number().int(),
};

export const campaignSummarySchema = z.object(summaryFields).openapi("CampaignSummary");
export const campaignPageSchema = listAnswer("CampaignPage", campaignSummarySchema, z.string(), {
  countable: true,
});

export const CAMPAIGN_FIELDS = itemFields(campaignSummarySchema, {
  table: campaigns,
  columns: {
    offer: ["offerId"],
    persona: ["personaId", "personaVersion"],
    sequence: ["sequenceId"],
    ended: ["endsOn"],
  },
});
export const campaignsQuerySchema = z.object(listQuery(CAMPAIGNS, CAMPAIGN_FIELDS));

const checkSchema = z
  .object({
    key: z.enum(["main_domain", "pool", "mailbox", "footer", "sequence", "tags", "end_date"]),
    mailboxId: z.string().nullable(),
    ok: z.boolean(),
    problem: z.enum(LAUNCH_PROBLEMS).nullable(),
    slots: z.array(z.string()).openapi({
      description:
        "`sequence_slots`: the slots no first email fills. `tags_empty`: the company tags without a value, or, with a `mailboxId`, that mailbox's.",
    }),
  })
  .openapi("CampaignLaunchCheck");

export const campaignSchema = z
  .object({
    ...summaryFields,
    mailboxIds: z.array(z.string()),
    subjects: z.array(z.string()),
    footer: footerSchema.nullable(),
    checks: z.array(checkSchema),
    ready: z.boolean().openapi({ description: "True when every launch check passes." }),
  })
  .openapi("Campaign");

export const dncImportSchema = z
  .strictObject({
    csv: z.string().min(1).max(IMPORT_CSV_MAX_CHARACTERS).openapi({
      description:
        "CSV text with a domain, website or email column, or one domain a line. Web and email addresses are read as their domain.",
    }),
    source: z.enum(["csv", "crm"]).default("csv").openapi({
      description: "`crm` when the list was exported from a CRM.",
    }),
  })
  .openapi("DoNotContactImport");

export const dncImportResultSchema = z
  .object({
    added: z.number().int().nonnegative(),
    alreadyListed: z.number().int().nonnegative(),
    invalid: z.number().int().nonnegative(),
    personal: z.number().int().nonnegative().openapi({
      description:
        "Email addresses at personal mail providers, such as gmail.com, left out: listing the domain would block everyone there. Add such a person by their address.",
    }),
  })
  .openapi("DoNotContactImportResult");

export const suppressPersonSchema = z
  .strictObject({
    email: z.email().max(CAMPAIGN_TEXT_MAX_CHARACTERS).openapi({
      description: "The person who asked not to be emailed. Kept as a hash only.",
    }),
  })
  .openapi("DoNotContactPerson");

export const personSuppressedSchema = z.object({ suppressed: z.literal(true) });

const dncDomainSchema = z.object({
  domain: z.string(),
  source: z.enum(["csv", "crm", "manual"]),
  addedAt: z.number().int(),
});

export const DNC_FIELDS = itemFields(dncDomainSchema, {
  always: ["domain"],
  table: dncDomains,
  columns: { addedAt: ["createdAt"] },
});
export const dncQuerySchema = z.object(listQuery(DNC_DOMAINS, DNC_FIELDS));
export const dncPageSchema = listAnswer("DoNotContactPage", dncDomainSchema, z.string(), {
  countable: true,
});

export const removedSchema = z.object({ removed: z.boolean() });

export const directorySchema = z
  .object({
    contacts: z.array(
      z.object({
        id: z.string(),
        companyId: z.string(),
        name: z.string().nullable(),
        title: z.string().nullable(),
        timeZone: z.string().nullable(),
      }),
    ),
    companies: z.array(
      z.object({
        id: z.string(),
        name: z.string().nullable(),
        domain: z.string(),
        employees: z.number().int().nullable(),
        location: z.string().nullable(),
        campaign: z.object({ id: z.string(), name: z.string(), status: z.string() }).nullable(),
      }),
    ),
  })
  .openapi("ProspectDirectory");

export const contactCountsSchema = z
  .object({
    items: z.array(
      z.object({
        status: z.enum(["active", "paused", "stopped", "completed"]),
        stepsSent: z.number().int().nonnegative(),
        count: z.number().int().positive(),
      }),
    ),
    replied: z.number().int().nonnegative().openapi({
      description: "How many of the stopped ones answered or booked a meeting.",
    }),
    stuck: z.array(z.string()).openapi({
      description: "The keys of its emails stuck while they were sent, for `/v1/sends/stuck`.",
    }),
  })
  .openapi("CampaignContactCounts");
