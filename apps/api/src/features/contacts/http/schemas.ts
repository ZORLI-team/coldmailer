/** Request and answer schemas of `/v1/contacts` (F-039). */
import { IMPORT_FIELD_MAX_CHARACTERS } from "@ce/core/constants";
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";
import { contactSchema } from "../../import/http/contact-schema.ts";
import { isTimeZone } from "../../sequences/window.ts";

export const emailsQuerySchema = z.object({
  companyId: z
    .string()
    .regex(idPattern("co"))
    .openapi({ description: "The company whose people's addresses to list." }),
});

const checksSchema = z
  .object({
    syntax: z.boolean(),
    mx: z.enum(["found", "none", "failed", "skipped"]),
    pattern: z.enum(["match", "weak", "mismatch", "none"]),
    freeMail: z.boolean(),
    verifier: z
      .object({
        provider: z.string(),
        verdict: z.enum(["valid", "risky", "invalid", "unavailable"]),
        detail: z.string().nullable(),
      })
      .nullable(),
  })
  .openapi("ContactEmailChecks");

export const contactEmailSchema = z
  .object({
    address: z.string(),
    contactId: z.string(),
    name: z.string().max(IMPORT_FIELD_MAX_CHARACTERS).nullable(),
    title: z.string().max(IMPORT_FIELD_MAX_CHARACTERS).nullable(),
    source: z.enum(["page", "pattern", "finder", "import", "agent", "referral"]).openapi({
      description:
        "Where it came from: a saved page of the company, the domain's learned pattern, an outside finder (only addresses found before finders were removed), an import or a person, an agent (`agent`, until a person confirms it), or a reply that named them as the person to write to.",
    }),
    sourceDetail: z.string().nullable().openapi({
      description:
        "The page's address, the pattern, or the finder's name; null for an import and an agent's.",
    }),
    status: z.enum(["valid", "risky", "invalid", "unchecked"]),
    reason: z.string().openapi({ description: "The check that decided the status." }),
    checks: checksSchema,
    foundAt: z.number().int(),
    checkedAt: z.number().int(),
    recheckDue: z.boolean().openapi({
      description: "Checked longer ago than REVERIFY_EMAIL_AFTER_DAYS: checked again before use.",
    }),
    enrollable: z.boolean().openapi({
      description:
        "May be enrolled under the workspace's `contact_finding` settings, as last checked.",
    }),
  })
  .openapi("ContactEmail");
export const contactEmailListSchema = z
  .object({ items: z.array(contactEmailSchema) })
  .openapi("ContactEmails");

export const contactIdParamsSchema = z.object({
  id: z.string().regex(idPattern("ct")),
});

const NO_CONTROL = /^[^\p{Cc}]*$/u;
const line = z
  .string()
  .trim()
  .min(1)
  .max(IMPORT_FIELD_MAX_CHARACTERS)
  .regex(NO_CONTROL, "one line of text");

export const editContactSchema = z
  .strictObject({
    name: line.optional().openapi({ example: "Daniel Reyes" }),
    firstName: line.nullable().optional().openapi({
      description:
        "How emails greet them. Left out while `name` changes, or null: the first word of the name.",
    }),
    title: line.nullable().optional().openapi({ description: "Job title; null removes it." }),
    email: z.string().trim().min(1).max(IMPORT_FIELD_MAX_CHARACTERS).optional().openapi({
      description:
        "An address you were given for them, never a guess: it is trusted as an imported one is.",
    }),
    timeZone: z
      .string()
      .refine(isTimeZone, "an IANA time zone, such as Europe/London")
      .optional()
      .openapi({ description: "Their time zone, which their emails' sending hours follow." }),
  })
  .refine((body) => Object.keys(body).length > 0, {
    error: "name at least one thing to change",
  })
  .openapi("EditContact");

export const editedContactSchema = z
  .object({
    contact: contactSchema,
    email: contactEmailSchema.nullable().openapi({
      description: "The address with its last check, or null when none was checked.",
    }),
  })
  .openapi("EditedContact");
