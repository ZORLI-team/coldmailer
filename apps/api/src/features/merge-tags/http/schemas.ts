/** Request and answer schemas of the mailboxes' sender details (CR-164). */
import { MERGE_TAG_VALUE_MAX_CHARACTERS } from "@ce/core/constants";
import { customTagsSchema, mergeTagValueSchema } from "@ce/core/templates";
import { z } from "@hono/zod-openapi";

/** One line of plain text, for an answer the documentation shows. */
const line = (openapi: { description: string; example?: string }) =>
  z.string().max(MERGE_TAG_VALUE_MAX_CHARACTERS).openapi(openapi).pipe(mergeTagValueSchema);

const fields = {
  name: line({
    description: "{{sender_name}}; blank uses the mailbox's own display name.",
    example: "Sam Rivera",
  }),
  title: line({ description: "{{sender_title}}", example: "Founder" }),
  phone: line({
    description: "{{sender_phone}}",
    example: "+44 20 7946 0000",
  }),
  bookingLink: z
    .union([z.literal(""), mergeTagValueSchema.pipe(z.url({ protocol: /^https?$/ }))])
    .openapi({ description: "{{sender_booking_link}}: an http or https address, or blank." }),
  tags: customTagsSchema("mailbox").openapi({
    description: "Tags of your own: `pronouns` is used as {{sender_pronouns}}.",
  }),
};

export const saveSenderDetailsSchema = z.strictObject(fields).openapi("SaveSenderDetails");

const answered = {
  name: z.string(),
  title: z.string(),
  phone: z.string(),
  bookingLink: z.string(),
  tags: z.array(z.object({ name: z.string(), value: z.string() })),
};

export const senderDetailsSchema = z
  .object({ mailboxId: z.string(), ...answered })
  .openapi("SenderDetails");

export const senderDetailsListSchema = z
  .object({
    items: z.array(
      z.object({
        mailboxId: z.string(),
        ...answered,
        address: z.string().openapi({ description: "{{sender_email}}" }),
        displayName: z.string().nullable().openapi({
          description: "What {{sender_name}} says while `name` is blank.",
        }),
        editable: z.boolean().openapi({
          description: "You connected the mailbox, or are an Owner or Admin.",
        }),
      }),
    ),
  })
  .openapi("SenderDetailsList");
