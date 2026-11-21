/**
 * The parts of Graph answers the adapter reads, parsed with zod before use
 * (CL-CODE-04). Unknown fields are ignored; Graph adds fields freely.
 */
import { z } from "zod";

export const profileSchema = z.object({
  id: z.string().min(1),
  mail: z.string().nullable().optional(),
  userPrincipalName: z.string().min(1),
  displayName: z.string().nullable().optional(),
});

/** A message as `$select=id,conversationId,internetMessageId,receivedDateTime` answers it. */
export const messageRefSchema = z.object({
  id: z.string().min(1),
  conversationId: z.string().min(1).nullable().optional(),
  internetMessageId: z.string().nullable().optional(),
  receivedDateTime: z.iso.datetime({ offset: true }).nullable().optional(),
  /** Set on a delta item for a message that left the folder. */
  "@removed": z.object({}).loose().optional(),
});
export type MessageRef = z.infer<typeof messageRefSchema>;

export const messageListSchema = z.object({ value: z.array(messageRefSchema) });

export const deltaPageSchema = z
  .object({
    value: z.array(messageRefSchema),
    "@odata.nextLink": z.string().min(1).optional(),
    "@odata.deltaLink": z.string().min(1).optional(),
  })
  .refine((page) => (page["@odata.nextLink"] ?? page["@odata.deltaLink"]) !== undefined, {
    message: "A delta page ends with a next link or a delta link.",
  });
export type DeltaPage = z.infer<typeof deltaPageSchema>;

export const subscriptionSchema = z.object({
  id: z.string().min(1),
  expirationDateTime: z.iso.datetime({ offset: true }),
});

export const emptySchema = z.unknown();

/** Any answer, read as "done": a 404 is the only way to say it was not. */
export const doneSchema = z.unknown().transform(() => true as const);
