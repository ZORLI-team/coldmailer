/** Request and answer schemas of `/v1/api-keys` (F-048). */
import { idPattern } from "@ce/core/ids";
import { z } from "@hono/zod-openapi";

export const keyIdParamsSchema = z.object({
  id: z
    .string()
    .regex(idPattern("key"))
    .openapi({ param: { name: "id", in: "path" }, example: "key_01JD0000000000000000000001" }),
});

export const newKeySchema = z
  .strictObject({
    name: z.string().trim().min(1).max(100).openapi({ example: "CRM sync" }),
    role: z.string().min(1).max(100).openapi({
      description: "A role of the workspace (`roles` of the list); the key may do what it may.",
      example: "member",
    }),
  })
  .openapi("NewApiKey");

export const apiKeySchema = z
  .object({
    id: z.string(),
    name: z.string(),
    role: z.string(),
    permissions: z.array(z.string()).openapi({ description: "What the key may do." }),
    prefix: z.string().openapi({ description: "The first characters of the key's secret part." }),
    createdAt: z.number().int(),
    createdBy: z.string(),
    lastUsedAt: z.number().int().nullable(),
    revokedAt: z.number().int().nullable(),
  })
  .openapi("ApiKey");

export const apiKeyListSchema = z
  .object({
    items: z.array(apiKeySchema),
    max: z.number().int(),
    roles: z.array(z.string()).openapi({ description: "The roles a new key may take." }),
  })
  .openapi("ApiKeyList");

export const newKeyAnswerSchema = z
  .object({
    key: apiKeySchema,
    token: z.string().openapi({
      description:
        "The key, sent as `Authorization: Bearer <key>`. Shown only now: only its hash is kept.",
    }),
  })
  .openapi("NewApiKeyAnswer");

export const apiKeyAnswerSchema = z.object({ key: apiKeySchema }).openapi("ApiKeyAnswer");
