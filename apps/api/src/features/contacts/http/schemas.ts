/** Request and answer schemas of `/v1/contacts` (F-039). */
import { IMPORT_FIELD_MAX_CHARACTERS, PROVIDER_KEY_MAX_CHARACTERS } from "@ce/core/constants";
import { z } from "@hono/zod-openapi";
import { CONTACT_PROVIDERS } from "../providers/section.ts";

const ULID = "[0-9A-HJKMNP-TV-Z]{26}";

export const providerParamsSchema = z.object({ provider: z.enum(CONTACT_PROVIDERS) });
export const providerStateSchema = z
  .object({
    provider: z.enum(CONTACT_PROVIDERS),
    kind: z.enum(["finder", "verifier"]),
    name: z.string(),
    enabled: z.boolean().openapi({ description: "Turned on in the `contact_finding` settings." }),
    key: z
      .string()
      .nullable()
      .openapi({ description: "The workspace's key, masked; null when none." }),
    ready: z.boolean().openapi({ description: "Enabled and a key is saved: it runs." }),
  })
  .openapi("ContactProvider");
export const providerListSchema = z
  .object({ items: z.array(providerStateSchema) })
  .openapi("ContactProviders");
export const providerKeySchema = z
  .strictObject({ key: z.string().trim().min(1).max(PROVIDER_KEY_MAX_CHARACTERS) })
  .openapi("ContactProviderKey");

export const emailsQuerySchema = z.object({
  companyId: z
    .string()
    .regex(new RegExp(`^co_${ULID}$`))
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
    source: z.enum(["page", "pattern", "finder", "import", "referral"]).openapi({
      description:
        "Where it came from: a saved page of the company, the domain's learned pattern, an outside finder, an import, or a reply that named them as the person to write to.",
    }),
    sourceDetail: z.string().nullable().openapi({
      description: "The page's address, the pattern, or the finder's name; null for an import.",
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
