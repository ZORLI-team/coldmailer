/** Request and answer schemas of the mailbox tools' routes (CR-163). */
import { SIGNATURE_MAX_CHARACTERS } from "@ce/core/constants";
import { isSignatureTemplate } from "@ce/core/templates";
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";
import { mailboxHealthSchema } from "../../mailbox-health/http/schemas.ts";

const mailboxId = z.string().regex(idPattern("mbx"));
const NO_CONTROL = /^[^\p{Cc}]*$/u;

const savedSignature = z.object({
  mailboxId: z.string().nullable().openapi({
    description:
      "The mailbox it is for; null is your own, used for a mailbox that has no signature.",
  }),
  text: z.string().openapi({ description: "Empty when none is saved." }),
});

export const signatureSchema = savedSignature.openapi("Signature");

export const signatureListSchema = z
  .object({
    items: z.array(
      savedSignature.extend({
        address: z.string().nullable(),
        editable: z.boolean().openapi({
          description: "You connected the mailbox, or are an Owner or Admin; your own always is.",
        }),
      }),
    ),
  })
  .openapi("SignatureList");

export const saveSignatureSchema = z
  .strictObject({
    mailboxId: mailboxId.nullable().openapi({
      description: "The mailbox to save it for; null saves your own.",
    }),
    text: z
      .string()
      .max(SIGNATURE_MAX_CHARACTERS)
      .refine((text) => NO_CONTROL.test(text.replace(/[\r\n\t]/g, "")), {
        error: "plain text only",
      })
      .refine((text) => isSignatureTemplate(text), {
        error: "a signature's tags are written {{sender_name}} or {{our_company}}",
      })
      .openapi({
        description:
          "Plain text, line breaks kept, added below every email and reply; it may use the {{our_...}} and {{sender_...}} tags, and a line whose tags end in ? and are empty is left out. Blank removes it.",
        example: "Sam Rivera\nBrightside",
      }),
  })
  .openapi("SaveSignature");

/** Which email a test sends: a short check, or one of a sequence's. */
export const testContentShape = {
  sequenceId: z.string().regex(idPattern("seq")).optional().openapi({
    description:
      "Sends one of this sequence's emails; left out, a short message that checks the mailbox.",
  }),
  position: z
    .number()
    .int()
    .positive()
    .optional()
    .openapi({ description: "Which of the sequence's emails; the first when left out." }),
  contactId: z.string().regex(idPattern("ct")).optional().openapi({
    description:
      "Fills the email for this contact, with the first email written for them; left out, sample values. The email still goes only to you.",
  }),
};

type TestContentBody = {
  sequenceId?: string | undefined;
  position?: number | undefined;
  contactId?: string | undefined;
};

export const testContentRules = <Schema extends z.ZodType<TestContentBody>>(schema: Schema) =>
  schema
    .refine((body) => body.sequenceId !== undefined || body.position === undefined, {
      error: "name the sequence the position is in",
      path: ["position"],
    })
    .refine((body) => body.sequenceId !== undefined || body.contactId === undefined, {
      error: "name the sequence to fill for the contact",
      path: ["contactId"],
    });

export const testEmailSchema = testContentRules(z.strictObject(testContentShape)).openapi(
  "SendTestEmail",
);

export const testEmailSentSchema = z
  .object({
    to: z.string().openapi({ description: "Your own sign-in address." }),
    from: z.string(),
    subject: z.string(),
    text: z.string().openapi({ description: "The email as it was sent, with the signature." }),
  })
  .openapi("TestEmailSent");

export const syncedSchema = z.object({ mailbox: mailboxHealthSchema }).openapi("SyncedMailbox");
