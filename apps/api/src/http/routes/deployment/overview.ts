/**
 * `GET /v1/deployment`: every setup section an instance admin may change
 * after setup (T-087): BuildBase's details with its two secrets only masked,
 * the app addresses, the webhook signing secret (masked), the vault, the
 * billing mode, the AI Gateway, Cloudflare for SaaS for tracking domains and
 * the agent client (CR-111). No secret is ever answered.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { modelGatewaySection } from "../../../features/models/index.ts";
import { saasConnection, trackingOf } from "../../../features/tracking-domains/index.ts";
import { BILLING_SECTION_KEY, billingSection } from "../../../platform/billing/index.ts";
import { agentClientOf, placeOf } from "../../../mcp/index.ts";
import { createSettings, kvSettingsCache } from "../../../platform/settings/index.ts";
import {
  BUILDBASE_API_TOKEN,
  BUILDBASE_CLIENT_SECRET,
  setupOf,
  type Setup,
} from "../../../platform/setup/index.ts";
import { defineRoute } from "../../registry.ts";
import type { AppEnv } from "../../types.ts";
import { callerOf } from "../events/caller.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { statusOf } from "../setup/access.ts";
import { deploymentSchema } from "./schemas.ts";

export const DEPLOYMENT_READ = "instance_settings.read";
export const DEPLOYMENT_UPDATE = "instance_settings.update";

/** BuildBase's webhook signing secret in the instance vault (F-012). */
const WEBHOOK_SECRET = "buildbase.webhook_secret";

/** The signed-in instance admin; the guard already checked they are one. */
export async function adminOf(c: Context<AppEnv>): Promise<string> {
  const { userId } = await callerOf(c);
  if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
  return userId;
}

export function instanceSettingsOf(c: Context<AppEnv>) {
  const runtime = createEventRuntime(c.env);
  return createSettings({
    runtime,
    cache: kvSettingsCache(c.env.CACHE, runtime.now),
    logger: c.get("logger"),
  }).forInstance();
}

/** Everything the screen shows, from setup's own status and the instance settings. */
export async function deploymentOf(c: Context<AppEnv>, setup: Setup, userId: string) {
  const stored = await setup.store.readFresh();
  const settings = instanceSettingsOf(c);
  const [status, secrets, billing, gateway, tracking, agentClient] = await Promise.all([
    statusOf(c, { setup, actor: { via: "admin", userId }, stored }),
    setup.savedSecrets(),
    settings.read(BILLING_SECTION_KEY),
    settings.value(modelGatewaySection),
    saasConnection(trackingOf(c)),
    agentClientOf(placeOf(c)),
  ]);
  const masked = (name: string) => secrets.get(name)?.masked ?? null;
  const webhook = secrets.get(WEBHOOK_SECRET);
  return {
    vault: status.vault,
    buildbase:
      status.buildbase === null
        ? null
        : {
            ...status.buildbase,
            clientSecret: masked(BUILDBASE_CLIENT_SECRET),
            apiToken: masked(BUILDBASE_API_TOKEN),
          },
    appOrigins: status.appOrigins,
    webhookSecret:
      webhook === undefined ? null : { masked: webhook.masked, updatedAt: webhook.updatedAt },
    billing: {
      mode: billingSection.schema.parse(billing.value).mode,
      version: billing.version,
    },
    modelGateway: { accountId: gateway.accountId, gatewayId: gateway.gatewayId },
    agentClient,
    tracking: {
      configured: tracking.configured,
      zoneName: tracking.zoneName,
      cnameTarget: tracking.cnameTarget,
      masked: tracking.masked,
    },
  };
}

export const readDeploymentRoute = defineRoute({
  permission: DEPLOYMENT_READ,
  route: createRoute({
    method: "get",
    path: "/",
    operationId: "getDeployment",
    tags: ["deployment"],
    summary: "Read every setup section of this instance",
    description:
      "For instance admins after setup: BuildBase's details (secrets only masked), the app " +
      "addresses, the webhook signing secret (masked), the vault, the billing mode, the AI " +
      "Gateway and Cloudflare for SaaS for tracking domains.",
    responses: {
      200: {
        description: "Every section as saved now.",
        content: { "application/json": { schema: deploymentSchema } },
      },
      401: errorResponse("Not signed in."),
      403: errorResponse("Not an instance admin."),
    },
  }),
  handler: async (c) => {
    const userId = await adminOf(c);
    c.header("Cache-Control", "no-store");
    return c.json(await deploymentOf(c, setupOf(c.env, c.get("logger")), userId), 200);
  },
});
