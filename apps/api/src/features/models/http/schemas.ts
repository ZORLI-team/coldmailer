/** Request and answer schemas of `/v1/models` (F-026). */
import { z } from "@hono/zod-openapi";
import {
  MODEL_CAPABILITIES,
  MODEL_KEY_SOURCES,
  MODEL_LEVELS,
  MODEL_TASKS,
  PROVIDER_ID_PATTERN,
} from "@ce/core/models";
import { PROVIDER_KEY_MAX_CHARACTERS, MODEL_SCOPE_ID_MAX_CHARACTERS } from "@ce/core/constants";

const pricingSchema = z
  .object({ inputUsdPerMillion: z.number(), outputUsdPerMillion: z.number() })
  .openapi("ModelPricing", { description: "Estimated US dollars per million tokens." });

const capability = z.enum(MODEL_CAPABILITIES);
const task = z.enum(MODEL_TASKS);

const choiceFields = {
  provider: z.string().regex(PROVIDER_ID_PATTERN).openapi({ example: "workers-ai" }),
  model: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .openapi({ example: "@cf/meta/llama-3.1-8b-instruct-fast" }),
  capabilities: z.array(capability).min(1),
  keySource: z.enum(MODEL_KEY_SOURCES).openapi({
    description:
      "`platform`: Workers AI on this Cloudflare account; `workspace` or `instance`: the key saved for the provider there.",
  }),
  temperature: z.number().min(0).max(2).nullable().optional(),
  maxTokens: z.number().int().positive().nullable().optional(),
  pricing: pricingSchema.nullable().optional(),
};

export const workspaceProfileSchema = z
  .strictObject({
    level: z.enum(["campaign", "mailbox", "member", "workspace"]),
    scopeId: z.string().min(1).max(MODEL_SCOPE_ID_MAX_CHARACTERS).nullable().openapi({
      description: "The campaign, mailbox or member id; null at the workspace level.",
    }),
    task: task.nullable().openapi({ description: "The task it is for; null for every task." }),
    ...choiceFields,
  })
  .openapi("NewModelProfile");

export const instanceProfileSchema = z
  .strictObject({ task: task.nullable(), ...choiceFields })
  .openapi("NewInstanceModelProfile");

export const profilePlaceQuerySchema = z.object({
  level: z.enum(["campaign", "mailbox", "member", "workspace"]),
  scopeId: z.string().min(1).max(MODEL_SCOPE_ID_MAX_CHARACTERS).optional(),
  task: task.optional(),
});

export const instancePlaceQuerySchema = z.object({ task: task.optional() });

export const profileSchema = z
  .object({
    level: z.enum(MODEL_LEVELS),
    scopeId: z.string().nullable(),
    task: task.nullable(),
    provider: z.string(),
    model: z.string(),
    capabilities: z.array(capability),
    keySource: z.enum(MODEL_KEY_SOURCES),
    temperature: z.number().nullable(),
    maxTokens: z.number().int().nullable(),
    pricing: pricingSchema.nullable(),
  })
  .openapi("ModelProfile");

export const profileAnswerSchema = z.object({ profile: profileSchema });
export const removedAnswerSchema = z.object({ removed: z.boolean() });

export const providerParamsSchema = z.object({
  provider: z
    .string()
    .regex(PROVIDER_ID_PATTERN)
    .openapi({ param: { name: "provider", in: "path" }, example: "anthropic" }),
});

export const providerKeySchema = z
  .strictObject({ key: z.string().trim().min(1).max(PROVIDER_KEY_MAX_CHARACTERS) })
  .openapi("ModelProviderKey");

export const keyAnswerSchema = z
  .object({ provider: z.string(), masked: z.string().nullable() })
  .openapi("ModelProviderKeyState");

const providerSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    capabilities: z.array(capability),
    key: z.enum(["none", "optional", "required"]),
    models: z.array(
      z.object({
        id: z.string(),
        label: z.string(),
        capabilities: z.array(capability),
        pricing: pricingSchema.nullable(),
      }),
    ),
    keys: z.object({ workspace: z.string().nullable(), instance: z.string().nullable() }),
  })
  .openapi("ModelProvider");

const taskSchema = z
  .object({
    task,
    needs: z.array(capability),
    uses: profileSchema
      .extend({ source: z.enum(["workspace", "instance", "default"]) })
      .nullable()
      .openapi({
        description: "The model the workspace uses for the task; null when none can do it.",
      }),
    calls: z.number().int(),
    costMicros: z.number().int(),
  })
  .openapi("ModelTaskUse");

export const overviewSchema = z
  .object({
    providers: z.array(providerSchema),
    transport: z.object({ gateway: z.boolean(), binding: z.boolean() }),
    profiles: z.array(profileSchema),
    tasks: z.array(taskSchema),
    usage: z.object({
      period: z.string().openapi({ example: "2026-11" }),
      spentMicros: z.number().int(),
      capMicros: z.number().int().nullable(),
      ratio: z.number().nullable(),
      alert: z.boolean(),
      reached: z.boolean(),
    }),
  })
  .openapi("ModelsOverview");
