/** Request and answer schemas of `/v1/companies/{id}/account` (CR-124). */
import { ACCOUNT_NOTE_MAX_CHARACTERS, COMMITMENT_TEXT_MAX_CHARACTERS } from "@ce/core/constants";
import { z } from "@hono/zod-openapi";
import { accountAttributesSchema } from "../../attributes/index.ts";

const ULID = "[0-9A-HJKMNP-TV-Z]{26}";
const id = (prefix: string) => z.string().regex(new RegExp(`^${prefix}_${ULID}$`));

const COMMITMENT_KINDS = ["price", "discount", "term", "promise", "next_step"] as const;
const RELATIONSHIP_KINDS = ["introduced_by", "reports_to"] as const;
const SOURCES = ["extracted", "manual"] as const;

export const accountParamsSchema = z.object({ id: id("co") });
export const commitmentParamsSchema = z.object({ id: id("co"), commitmentId: id("cmt") });
export const noteParamsSchema = z.object({ id: id("co"), noteId: id("acn") });
export const relationshipParamsSchema = z.object({ id: id("co"), relationshipId: id("rel") });
export const suggestionParamsSchema = z.object({ id: id("co"), suggestionId: id("cms") });
export const introductionParamsSchema = z.object({
  id: id("co"),
  introducedBy: id("ct").openapi({ description: "The contact who named them." }),
  name: z.string().trim().min(1).openapi({
    description: "The name they gave, as `introductions` lists it; case and spaces do not matter.",
  }),
});

export const valueSchema = z
  .discriminatedUnion("type", [
    z.object({
      type: z.literal("price"),
      currency: z.string(),
      amount: z.number(),
      period: z.string().nullable(),
    }),
    z.object({ type: z.literal("discount"), percent: z.number() }),
    z.object({
      type: z.literal("term"),
      term: z.enum(["payment_days", "trial_days", "contract_months", "price_lock_months"]),
      amount: z.number(),
    }),
  ])
  .openapi("CommitmentValue", {
    description:
      "What the commitment states, read from its text: a price (currency, amount, period such as `month` or `user/month`), a discount (percent) or a term (payment days, trial days, contract months, or how many months a price is locked for, CR-130).",
  });

const commitmentText = z.string().trim().min(1).max(COMMITMENT_TEXT_MAX_CHARACTERS);

export const commitmentInputSchema = z
  .strictObject({
    kind: z.enum(COMMITMENT_KINDS),
    text: commitmentText.openapi({
      description: "What was said, as it was said: `Team plan at $49 per user per month`.",
    }),
    contactId: id("ct").nullable().optional().openapi({
      description: "The person at the company it was said to.",
    }),
    saidAt: z.number().int().positive().optional().openapi({
      description: "When it was said (Unix ms); now when left out.",
    }),
  })
  .openapi("AccountCommitmentInput");

export const commitmentChangeSchema = commitmentInputSchema
  .partial()
  .openapi("AccountCommitmentChange");

export const commitmentSchema = z
  .object({
    id: z.string(),
    kind: z.enum(COMMITMENT_KINDS),
    text: z.string(),
    value: valueSchema.nullable(),
    contactId: z.string().nullable(),
    toAddress: z.string().nullable(),
    saidAt: z.number().int(),
    threadId: z.string().nullable(),
    messageId: z.string().nullable(),
    source: z.enum(SOURCES).openapi({
      description:
        "`extracted` when read from a message we sent; `manual` when a person or agent recorded it.",
    }),
    changedBy: z.string(),
    changedAt: z.number().int(),
  })
  .openapi("AccountCommitment");

export const suggestionSchema = z
  .object({
    id: z.string(),
    kind: z.enum(COMMITMENT_KINDS),
    text: z.string().openapi({ description: "The sentence from the message we sent, as written." }),
    value: valueSchema.nullable(),
    contactId: z.string().nullable(),
    toAddress: z.string().nullable(),
    saidAt: z.number().int(),
    threadId: z.string().nullable(),
    messageId: z.string(),
    origin: z.enum(["model", "reread", "agent"]).openapi({
      description:
        "`model` when the workspace's model read it in a message we sent; `reread` when re-reading old sent mail found it; `agent` when an agent named it while reading a reply.",
    }),
    status: z.enum(["suggested", "kept", "dismissed"]),
    decidedBy: z.string().nullable(),
    decidedAt: z.number().int().nullable(),
    commitmentId: z
      .string()
      .nullable()
      .openapi({ description: "The commitment it became, once kept." }),
  })
  .openapi("AccountCommitmentSuggestion", {
    description:
      "A commitment the fixed rules did not read in a message we sent (CR-131). Reply drafts and the checker ignore it until a person or agent keeps it.",
  });

export const keepSuggestionSchema = z
  .strictObject({
    kind: z.enum(COMMITMENT_KINDS).optional(),
    text: commitmentText.optional().openapi({ description: "The words to keep, when corrected." }),
    value: valueSchema.nullable().optional().openapi({
      description:
        "The figure it states, when corrected; null for none. Left out, it is read from the text, else the suggestion's own.",
    }),
  })
  .openapi("AccountSuggestionKeep");

export const keptSuggestionSchema = z
  .object({ commitment: commitmentSchema, suggestion: suggestionSchema })
  .openapi("AccountSuggestionKept");

export const suggestionListSchema = z
  .object({ items: z.array(suggestionSchema).openapi({ description: "Newest first." }) })
  .openapi("AccountSuggestionList");

const noteText = z.string().trim().min(1).max(ACCOUNT_NOTE_MAX_CHARACTERS);
export const noteInputSchema = z.strictObject({ text: noteText }).openapi("AccountNoteInput");
export const noteChangeSchema = z
  .strictObject({
    text: noteText,
    version: z.number().int().positive().optional().openapi({
      description: "The version you edited; a newer saved version answers 409.",
    }),
  })
  .openapi("AccountNoteChange");

const noteVersionSchema = z
  .object({
    version: z.number().int(),
    text: z.string(),
    changedBy: z.string(),
    changedAt: z.number().int(),
  })
  .openapi("AccountNoteVersion");

export const noteSchema = z
  .object({
    id: z.string(),
    text: z.string(),
    version: z.number().int(),
    changedBy: z.string(),
    changedAt: z.number().int(),
    versions: z
      .array(noteVersionSchema)
      .openapi({ description: "Earlier versions, newest first." }),
  })
  .openapi("AccountNote");

export const relationshipInputSchema = z
  .strictObject({
    kind: z.enum(RELATIONSHIP_KINDS),
    contactId: id("ct").openapi({ description: "The person introduced, or who reports." }),
    relatedContactId: id("ct").openapi({
      description: "Who introduced them, or whom they report to.",
    }),
  })
  .openapi("AccountRelationshipInput");

export const relationshipSchema = z
  .object({
    id: z.string(),
    kind: z.enum(RELATIONSHIP_KINDS),
    contactId: z.string(),
    relatedContactId: z.string(),
    threadId: z.string().nullable(),
    source: z.enum(SOURCES),
    changedBy: z.string(),
    changedAt: z.number().int(),
  })
  .openapi("AccountRelationship");

export const introductionSchema = z
  .object({
    name: z.string().openapi({ description: "The name as it was written: `James`." }),
    introducedBy: z.string().openapi({ description: "The contact who named them." }),
    threadId: z.string().nullable(),
    introducedAt: z.number().int(),
  })
  .openapi("AccountIntroduction", {
    description:
      "Someone at the company named a colleague without an address, and no contact there matches the name yet (CR-130). It becomes an `introduced_by` relationship once one does.",
  });

const personSchema = z
  .object({
    id: z.string(),
    name: z.string().nullable(),
    title: z.string().nullable(),
    email: z.string().nullable(),
  })
  .openapi("AccountPerson");

const threadSchema = z
  .object({
    threadId: z.string(),
    subject: z.string(),
    contactId: z.string().nullable(),
    participants: z.array(z.string()),
    lastActivityAt: z.number().int(),
  })
  .openapi("AccountThread");

export const accountSchema = z
  .object({
    companyId: z.string(),
    domain: z.string(),
    people: z
      .array(z.object({ domain: z.string().nullable(), people: z.array(personSchema) }))
      .openapi({ description: "The people at the company, grouped by their address's domain." }),
    relationships: z.array(relationshipSchema),
    introductions: z.array(introductionSchema).openapi({
      description:
        "Introductions by name only that no contact matches yet, oldest first (CR-130). Names that match a member of the workspace are never kept.",
    }),
    commitments: z.array(commitmentSchema).openapi({ description: "Newest first." }),
    suggestions: z.array(suggestionSchema).openapi({
      description:
        "Commitments suggested from messages we sent that wait for a person, newest first (CR-131); not used until kept.",
    }),
    notes: z.array(noteSchema).openapi({ description: "Newest first." }),
    threads: z.array(threadSchema).openapi({
      description: "The conversations with the company you may read, newest first.",
    }),
    attributes: accountAttributesSchema.openapi({
      description: "The attributes set on the company and its people (CR-127).",
    }),
  })
  .openapi("Account");
