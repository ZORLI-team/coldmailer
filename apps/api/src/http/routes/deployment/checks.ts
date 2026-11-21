/**
 * `POST /v1/deployment/checks/{check}`: runs one deployment check (T-087)
 * and answers pass, off (not set up yet) or fail with the reason. A check
 * changes nothing and never answers a secret. The platform's checks are in
 * `platform/deployment`; the app addresses, the AI Gateway, tracking domains,
 * billing and the MCP endpoint (T-088) are checked here, where their
 * features are at hand.
 */
import { AppError } from "@ce/core/errors";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { allowsOrigin } from "../../../config/index.ts";
import { modelGatewaySection } from "../../../features/models/index.ts";
import {
  checkSaasConnection,
  TRACKING_DOMAIN_ERRORS,
  trackingOf,
} from "../../../features/tracking-domains/index.ts";
import { billingSection } from "../../../platform/billing/index.ts";
import {
  checkApiToken,
  checkBuildBase,
  checkVault,
  checkWebhookSecret,
  DEPLOYMENT_ERRORS,
  runCheck,
  type CheckDetails,
  type DeploymentCheck,
} from "../../../platform/deployment/index.ts";
import {
  AGENT_CLIENT_ERRORS,
  checkAgentEndpoint,
  placeOf,
  savedAgentClient,
} from "../../../mcp/index.ts";
import { setupOf } from "../../../platform/setup/index.ts";
import { defineRoute } from "../../registry.ts";
import type { AppEnv } from "../../types.ts";
import { errorResponse } from "../platform/error-schema.ts";
import { signInReturnUrl } from "../setup/buildbase.ts";
import { adminOf, DEPLOYMENT_READ, instanceSettingsOf } from "./overview.ts";
import { checkParamsSchema, checkResultSchema } from "./schemas.ts";

let clock: () => number = Date.now;

/** Replaces the checks' clock; answers the previous one. Tests only. */
export function setDeploymentClock(next: () => number): () => number {
  const previous = clock;
  clock = next;
  return previous;
}

/** The app address calling is one the API answers browsers on. */
function checkAppOrigin(c: Context<AppEnv>): CheckDetails {
  const origin = c.req.header("Origin");
  if (origin === undefined) throw new AppError(DEPLOYMENT_ERRORS.originUnknown);
  const config = c.get("runtimeConfig");
  const policy = config.ok ? config.config.appOriginPolicy : config.appOriginPolicy;
  if (policy === undefined || !allowsOrigin(policy, origin))
    throw new AppError(DEPLOYMENT_ERRORS.originNotAllowed, { details: { origin } });
  return { origin, source: policy.source };
}

async function checkGateway(c: Context<AppEnv>): Promise<CheckDetails> {
  const { accountId, gatewayId } = await instanceSettingsOf(c).value(modelGatewaySection);
  if (accountId === null || gatewayId === null) throw new AppError(DEPLOYMENT_ERRORS.gatewayNotSet);
  return { accountId, gatewayId };
}

/** The MCP endpoint answers and a BuildBase agent client is saved (CR-111); not set up without one. */
async function checkAgent(c: Context<AppEnv>): Promise<CheckDetails> {
  const endpoint = await checkAgentEndpoint(c);
  const { clientId } = await savedAgentClient(placeOf(c));
  return { ...endpoint, agentClientId: clientId };
}

const probes: Record<DeploymentCheck, (c: Context<AppEnv>) => Promise<CheckDetails>> = {
  vault: (c) => checkVault(c.env),
  buildbase: (c) =>
    checkBuildBase(
      setupOf(c.env, c.get("logger")),
      signInReturnUrl(c.req.header("origin"), c.req.url),
    ),
  api_token: (c) => checkApiToken(c.env, c.get("logger")),
  app_origins: (c) => Promise.resolve().then(() => checkAppOrigin(c)),
  webhook_secret: (c) => checkWebhookSecret(c.env, () => clock()),
  model_gateway: checkGateway,
  tracking: (c) => checkSaasConnection(trackingOf(c)),
  billing: async (c) => ({ mode: (await instanceSettingsOf(c).value(billingSection)).mode }),
  mcp: checkAgent,
};

export const runDeploymentCheckRoute = defineRoute({
  permission: DEPLOYMENT_READ,
  route: createRoute({
    method: "post",
    path: "/checks/{check}",
    operationId: "runDeploymentCheck",
    tags: ["deployment"],
    summary: "Test one setup section",
    description:
      "Runs a live check of one section and answers whether it passed, is not set up yet, or " +
      "failed and why. `vault`: MASTER_KEY opens the vault. `buildbase`: BuildBase accepts the " +
      "saved details (first-run setup's credential test). `api_token`: the org API token reads " +
      "the organisation's workspaces (the provisioning backfill's read). `app_origins`: the " +
      "calling app address is allowed. `webhook_secret`: the signing secret is saved and a " +
      "delivery signed with it passes the webhook's signature check. `model_gateway`: an AI " +
      "Gateway is named. `tracking`: the saved Cloudflare token reads its zone. `billing`: the " +
      "billing mode reads. `mcp`: the MCP endpoint answers its server card and its " +
      "protected-resource metadata, which names it and BuildBase (T-088), and a BuildBase agent " +
      "client is saved (`agentClientId`; not set up without one, CR-111). Nothing is changed.",
    request: { params: checkParamsSchema },
    responses: {
      200: {
        description: "The check ran; `status` says how it went.",
        content: { "application/json": { schema: checkResultSchema } },
      },
      401: errorResponse("Not signed in."),
      403: errorResponse("Not an instance admin."),
    },
  }),
  handler: async (c) => {
    await adminOf(c);
    const { check } = c.req.valid("param");
    const result = await runCheck(check, () => probes[check](c), {
      logger: c.get("logger"),
      now: () => clock(),
      offCodes: [TRACKING_DOMAIN_ERRORS.notConfigured.code, AGENT_CLIENT_ERRORS.notConfigured.code],
    });
    c.header("Cache-Control", "no-store");
    return c.json(result, 200);
  },
});
