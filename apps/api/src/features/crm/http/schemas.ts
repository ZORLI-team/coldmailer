/** The CRM routes' bodies and answers (AC-F048-4). */
import { z } from "@hono/zod-openapi";
import { CRM_PROVIDERS } from "../section.ts";
import { PROVIDER_KEY_MAX_CHARACTERS } from "@ce/core/constants";

export const crmParamsSchema = z.object({ provider: z.enum(CRM_PROVIDERS) });

export const crmStateSchema = z
  .object({
    provider: z.enum(CRM_PROVIDERS),
    name: z.string(),
    enabled: z.boolean().openapi({ description: "Turned on in the `crm` settings." }),
    key: z
      .string()
      .nullable()
      .openapi({ description: "The workspace's key, masked; null when none." }),
    ready: z.boolean().openapi({
      description: "Enabled and a key is saved: interested replies are synced to it.",
    }),
  })
  .openapi("CrmProvider");
export const crmListSchema = z.object({ items: z.array(crmStateSchema) }).openapi("CrmProviders");
export const crmKeySchema = z
  .strictObject({ key: z.string().trim().min(1).max(PROVIDER_KEY_MAX_CHARACTERS) })
  .openapi("CrmKey");
export const crmDncResultSchema = z
  .object({
    added: z.number().int().nonnegative(),
    alreadyListed: z.number().int().nonnegative(),
    invalid: z.number().int().nonnegative(),
    /** The CRM held more than IMPORT_ROWS_MAX domains; only the first were imported. */
    truncated: z.boolean(),
  })
  .openapi("CrmDoNotContactImportResult");
