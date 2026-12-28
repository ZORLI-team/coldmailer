/**
 * The parts of Gmail API answers the adapter reads, parsed with zod before
 * use (CL-CODE-04). Unknown fields are ignored; Gmail adds fields freely.
 */
import { z } from "zod";

/** Gmail's history ids and dates are decimal strings of large numbers. */
const decimal = z
  .union([z.string().regex(/^\d+$/), z.number().int().nonnegative()])
  .transform(String);

export const profileSchema = z.object({
  emailAddress: z.string().min(1),
  historyId: decimal,
});

export const sentSchema = z.object({
  id: z.string().min(1),
  threadId: z.string().min(1),
});

const messageRef = z.object({
  id: z.string().min(1),
  threadId: z.string().min(1).optional(),
  labelIds: z.array(z.string()).optional(),
});

export const historySchema = z.object({
  history: z
    .array(
      z.object({
        id: decimal,
        messagesAdded: z.array(z.object({ message: messageRef })).optional(),
      }),
    )
    .optional(),
  historyId: decimal,
  nextPageToken: z.string().min(1).optional(),
});
export type HistoryPage = z.infer<typeof historySchema>;

export const rawMessageSchema = z.object({
  id: z.string().min(1),
  threadId: z.string().min(1),
  labelIds: z.array(z.string()).optional(),
  internalDate: decimal,
  raw: z.string().min(1),
});
export type RawMessage = z.infer<typeof rawMessageSchema>;

/** A message without its text: only where Gmail filed it. */
export const labelledSchema = z.object({ labelIds: z.array(z.string()).optional() });

export const threadSchema = z.object({
  id: z.string().min(1),
  messages: z.array(z.object({ id: z.string().min(1) })).optional(),
});

export const messageListSchema = z.object({
  messages: z.array(z.object({ id: z.string().min(1), threadId: z.string().min(1) })).optional(),
});

export const watchSchema = z.object({
  historyId: decimal,
  expiration: decimal,
});

export const emptySchema = z.unknown();
