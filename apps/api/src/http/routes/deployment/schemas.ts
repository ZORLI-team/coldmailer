/** Request and answer schemas of `/v1/deployment` (T-087). */
import { z } from "@hono/zod-openapi";
import { BILLING_MODES } from "../../../platform/billing/index.ts";
import { DEPLOYMENT_CHECKS } from "../../../platform/deployment/index.ts";
import { buildBaseChangesSchema } from "../../../platform/setup/index.ts";

const masked = z.string().nullable().openapi({
  description: "The secret's masked form (its last 4 characters); null when none is saved.",
});

const vaultHealthSchema = z.union([
  z.object({ status: z.literal("ok"), dataKeys: z.enum(["verified", "none"]) }),
  z.object({ status: z.literal("error"), code: z.string(), message: z.string() }),
]);

export const deploymentSchema = z
  .strictObject({
    vault: vaultHealthSchema.openapi({ description: "Whether MASTER_KEY can open the vault." }),
    buildbase: z
      .strictObject({
        serverUrl: z.string(),
        orgId: z.string(),
        clientId: z.string(),
        clientSecret: masked,
        apiToken: masked,
      })
      .nullable()
      .openapi({ description: "BuildBase's saved details, the two secrets only masked." }),
    appOrigins: z
      .strictObject({
        source: z.enum(["variable", "settings", "derived"]),
        origins: z.array(z.string()),
        site: z.string().nullable(),
      })
      .nullable()
      .openapi({ description: "Which app origins may call the API; null when none can." }),
    webhookSecret: z
      .strictObject({ masked: z.string(), updatedAt: z.number().int() })
      .nullable()
      .openapi({
        description: "BuildBase's webhook signing secret, masked; null when none is saved.",
      }),
    billing: z
      .strictObject({ mode: z.enum(BILLING_MODES), version: z.number().int() })
      .openapi({ description: "The instance settings section `billing`, with its version." }),
    modelGateway: z
      .strictObject({ accountId: z.string().nullable(), gatewayId: z.string().nullable() })
      .openapi({ description: "The AI Gateway named on Settings: models; null ids when none." }),
    agentClient: z.strictObject({ clientId: z.string().nullable(), clientSecret: masked }).openapi({
      description:
        "The BuildBase auth client AI agents sign in with (CR-111), its secret only masked; null id when none is saved.",
    }),
    tracking: z
      .strictObject({
        configured: z.boolean(),
        zoneName: z.string().nullable(),
        cnameTarget: z.string().nullable(),
        masked,
      })
      .openapi({ description: "Cloudflare for SaaS for tracking domains, the token only masked." }),
  })
  .openapi("Deployment");

export const checkParamsSchema = z.object({
  check: z.enum(DEPLOYMENT_CHECKS).openapi({
    param: { name: "check", in: "path" },
    description: "Which section to test.",
  }),
});

const detailScalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);

export const checkResultSchema = z
  .strictObject({
    check: z.enum(DEPLOYMENT_CHECKS),
    status: z.enum(["pass", "fail", "off"]).openapi({
      description: "`pass`; `off`: the section is not set up yet; `fail`: see `problem`.",
    }),
    checkedAt: z.number().int(),
    details: z
      .record(z.string(), z.union([z.string(), z.number()]))
      .openapi({ description: "What a passing check found, such as the number of workspaces." }),
    problem: z
      .strictObject({
        code: z.string(),
        kind: z.enum(["retryable", "permanent", "poison"]),
        message: z.string(),
        details: z.record(z.string(), z.union([detailScalar, z.array(detailScalar).readonly()])),
      })
      .nullable()
      .openapi({ description: "Why it failed or is off, as an error body says it." }),
  })
  .openapi("DeploymentCheckResult");

export const buildBaseChangesBodySchema = z
  .strictObject(buildBaseChangesSchema.shape)
  .openapi("DeploymentBuildBase", {
    description:
      "BuildBase's details. Leave out the client secret or org API token to keep the saved one; neither is ever answered.",
  });

export const agentClientBodySchema = z
  .strictObject({
    clientId: z.string().trim().min(1),
    clientSecret: z.string().trim().min(1).optional(),
  })
  .openapi("DeploymentAgentClient", {
    description:
      "The agent client's id and secret. Leave out the secret to keep the saved one; it is never answered.",
  });
