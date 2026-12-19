/** The data rights routes' bodies and answers (F-052). */
import { z } from "@hono/zod-openapi";
import { EMAIL_ADDRESS_MAX_CHARACTERS, MEMBER_ID_MAX_CHARACTERS } from "@ce/core/constants";

const ULID = "[0-9A-HJKMNP-TV-Z]{26}";
const id = (prefix: string) => z.string().regex(new RegExp(`^${prefix}_${ULID}$`));
const count = z.number().int().nonnegative();

export const exportParamsSchema = z.object({ id: id("evt") });

export const exportSchema = z
  .object({
    id: z.string().openapi({ description: "The export's id (its `export.requested` event)." }),
    status: z.enum(["pending", "ready", "failed"]),
    requestedBy: z.string(),
    requestedAt: z.number().int(),
    completedAt: z.number().int().nullable(),
    tables: count.nullable(),
    rows: count.nullable(),
    bytes: count.nullable().openapi({ description: "The zip's size, once ready." }),
    failureCode: z.string().nullable(),
  })
  .openapi("DataExport");

export const exportListSchema = z.object({ items: z.array(exportSchema) }).openapi("DataExports");

export const deletePersonSchema = z
  .strictObject({
    email: z.email().max(EMAIL_ADDRESS_MAX_CHARACTERS).optional().openapi({
      description: "One of the person's addresses; every address of their contact goes too.",
    }),
    contactId: id("ct").optional(),
    userId: z.string().trim().min(1).max(MEMBER_ID_MAX_CHARACTERS).optional().openapi({
      description: "A member (BuildBase user id) whose persona agent conversations are deleted.",
    }),
    researchPages: z.boolean().default(false).openapi({
      description: "Also delete the stored pages of the person's companies' sites.",
    }),
  })
  .refine(
    (body) => body.email !== undefined || body.contactId !== undefined || body.userId !== undefined,
    { error: "Name the person: an email, a contactId or a userId." },
  )
  .openapi("DeletePerson");

export const deletedPersonSchema = z
  .object({
    contacts: count,
    addresses: count,
    suppressed: count.openapi({ description: "Addresses newly suppressed with reason `deleted`." }),
    threads: count,
    messages: count,
    drafts: count,
    enrollments: count,
    trackingEvents: count,
    webhookDeliveries: count,
    personaConversations: count,
    pages: count,
  })
  .openapi("DeletedPerson");
