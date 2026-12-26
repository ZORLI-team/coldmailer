/** The data rights routes' bodies and answers (F-052). */
import { z } from "@hono/zod-openapi";
import { EMAIL_ADDRESS_MAX_CHARACTERS } from "@ce/core/constants";
import { type IdPrefix, idPattern } from "@ce/core/ids";

const id = (prefix: IdPrefix) => z.string().regex(idPattern(prefix));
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
    file: z.enum(["ready", "not_yours", "gone"]).nullable().openapi({
      description:
        "Whether you can download the zip: `ready`; `not_yours`, since only who asked for it may, as it holds their own private mailboxes; or `gone`, deleted after EXPORT_RETENTION_DAYS or because a person was deleted. Null while it is not written, or when it failed.",
    }),
  })
  .openapi("DataExport");

export const exportListSchema = z.object({ items: z.array(exportSchema) }).openapi("DataExports");

export const deletePersonSchema = z
  .strictObject({
    email: z.email().max(EMAIL_ADDRESS_MAX_CHARACTERS).optional().openapi({
      description: "One of the person's addresses; every address of their contact goes too.",
    }),
    contactId: id("ct").optional(),
    researchPages: z.boolean().default(false).openapi({
      description: "Also delete the stored pages of the person's companies' sites.",
    }),
  })
  .refine((body) => body.email !== undefined || body.contactId !== undefined, {
    error: "Name the person: an email or a contactId.",
  })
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
    pages: count,
  })
  .openapi("DeletedPerson");
