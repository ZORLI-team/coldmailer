/**
 * The model layer's settings sections (F-010 registry):
 *
 * - `models` (workspace): the providers members may use below the workspace
 *   level (null: every installed provider), whether members' choices count
 *   at all (AC-F026-4), and the monthly AI spend cap in US dollars (null: no
 *   cap; AC-F026-3). The instance's value is every workspace's default.
 * - `model_gateway` (instance): the Cloudflare account and AI Gateway that
 *   carry every HTTP model call and log the Workers AI binding's calls.
 */
import { PROVIDER_ID_PATTERN } from "@ce/core/models";
import { z } from "zod";
import { defineSettingsSection } from "../../platform/settings/index.ts";

const ACCOUNT_ID = /^[0-9a-f]{32}$/;
const GATEWAY_ID = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export const modelsSection = defineSettingsSection({
  key: "models",
  scope: "workspace",
  description:
    "Which model providers members may use for their own choices, whether those choices count, and the monthly AI spend cap in US dollars.",
  schema: z.strictObject({
    allowedProviders: z
      .array(z.string().regex(PROVIDER_ID_PATTERN))
      .transform((list) => [...new Set(list)])
      .nullable(),
    membersMayChoose: z.boolean(),
    monthlySpendCapUsd: z.number().nonnegative().nullable(),
  }),
  defaults: { allowedProviders: null, membersMayChoose: true, monthlySpendCapUsd: null },
});

export const modelGatewaySection = defineSettingsSection({
  key: "model_gateway",
  scope: "instance",
  description:
    "The Cloudflare account id and AI Gateway id that carry every model call to an outside provider and log Workers AI.",
  schema: z
    .strictObject({
      accountId: z.string().regex(ACCOUNT_ID).nullable(),
      gatewayId: z.string().regex(GATEWAY_ID).nullable(),
    })
    .refine((value) => (value.accountId === null) === (value.gatewayId === null), {
      message: "set both the account id and the gateway id, or neither",
      path: ["gatewayId"],
    }),
  defaults: { accountId: null, gatewayId: null },
});
