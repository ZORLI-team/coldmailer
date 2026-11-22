/** The CRM routes' bodies and answers (AC-F048-4). */
import { z } from "@hono/zod-openapi";
import { CRM_PROVIDERS } from "../section.ts";

/** Longest key accepted (HubSpot private app tokens are far shorter). */
const KEY_CHARACTERS = 500;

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
  .strictObject({ key: z.string().trim().min(1).max(KEY_CHARACTERS) })
  .openapi("CrmKey");
export const crmDncResultSchema = z
  .object({
    added: z.number().int().nonnegative(),
    alreadyListed: z.number().int().nonnegative(),
    invalid: z.number().int().nonnegative(),
  })
  .openapi("CrmDoNotContactImportResult");
