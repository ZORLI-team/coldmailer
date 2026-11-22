/**
 * The workspace's Slack incoming webhook (AC-F031-3; D-024: entered in
 * settings, kept in the vault): read whether one is saved (masked), save a
 * new one, or remove it. The URL is a secret, so saving and removing need
 * `settings.update` and a recent sign-in; it is never answered back.
 */
import { SLACK_WEBHOOK_SECRET } from "@ce/adapters/integrations/slack";
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import { createRoute } from "@hono/zod-openapi";
import type { Context } from "hono";
import { createEventRuntime } from "../../../events/runtime.ts";
import { defineRoute } from "../../../http/registry.ts";
import { callerOf } from "../../../http/routes/events/caller.ts";
import { errorResponse } from "../../../http/routes/platform/error-schema.ts";
import type { AppEnv } from "../../../http/types.ts";
import { setupSecretsOf } from "../../../platform/setup/index.ts";
import { createVault, type AccountVault } from "../../../platform/vault/index.ts";
import { slackStateSchema, slackWebhookSchema, type SlackState } from "./schemas.ts";

export const SETTINGS_READ = "settings.read";
export const SETTINGS_UPDATE = "settings.update";

const PATH = "/slack";
const TAGS = ["notifications"];

async function workspaceVault(c: Context<AppEnv>) {
  const { workspaceId, userId } = await callerOf(c);
  if (userId === null) throw new AppError(CORE_ERRORS.signedOut);
  const { MASTER_KEY } = setupSecretsOf(c.env);
  const runtime = createEventRuntime(c.env);
  const vault = createVault({ db: runtime.db, env: { MASTER_KEY }, now: runtime.now });
  return {
    vault: vault.forWorkspace(workspaceId),
    change: { actor: userId, correlationId: c.get("correlationId") },
  };
}

const isNotFound = (error: unknown) =>
  error instanceof AppError && error.code === CORE_ERRORS.notFound.code;

async function stateOf(vault: AccountVault): Promise<SlackState> {
  try {
    return { enabled: true, masked: (await vault.describe(SLACK_WEBHOOK_SECRET)).masked };
  } catch (error) {
    if (isNotFound(error)) return { enabled: false, masked: null };
    throw error;
  }
}

const answer = (description: string) => ({
  description,
  content: { "application/json": { schema: slackStateSchema } },
});
const refused = errorResponse(
  `Missing \`${SETTINGS_UPDATE}\`, or the sign-in is not recent enough.`,
);

export const getSlackRoute = defineRoute({
  permission: SETTINGS_READ,
  route: createRoute({
    method: "get",
    path: PATH,
    operationId: "getSlackNotifications",
    tags: TAGS,
    summary: "Whether this workspace posts notifications to Slack",
    responses: {
      200: answer("Whether a webhook is saved, and its masked form."),
      401: errorResponse("Not signed in."),
      403: errorResponse(`Missing \`${SETTINGS_READ}\`.`),
    },
  }),
  handler: async (c) => {
    const { vault } = await workspaceVault(c);
    return c.json(await stateOf(vault), 200);
  },
});

export const saveSlackRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "put",
    path: PATH,
    operationId: "saveSlackWebhook",
    tags: TAGS,
    summary: "Save this workspace's Slack incoming webhook",
    request: {
      body: { required: true, content: { "application/json": { schema: slackWebhookSchema } } },
    },
    responses: {
      200: answer("The webhook is saved; only its masked form is answered."),
      400: errorResponse("The body is not a Slack incoming webhook URL."),
      401: errorResponse("Not signed in."),
      403: refused,
      503: errorResponse("MASTER_KEY cannot open the vault."),
    },
  }),
  handler: async (c) => {
    const { vault, change } = await workspaceVault(c);
    const { url } = c.req.valid("json");
    try {
      await vault.replace(SLACK_WEBHOOK_SECRET, url, change);
    } catch (error) {
      if (!isNotFound(error)) throw error;
      await vault.put(SLACK_WEBHOOK_SECRET, url, change);
    }
    return c.json(await stateOf(vault), 200);
  },
});

export const removeSlackRoute = defineRoute({
  permission: SETTINGS_UPDATE,
  recentSignIn: true,
  route: createRoute({
    method: "delete",
    path: PATH,
    operationId: "removeSlackWebhook",
    tags: TAGS,
    summary: "Stop posting this workspace's notifications to Slack",
    responses: {
      200: answer("No webhook is kept; nothing is posted to Slack."),
      401: errorResponse("Not signed in."),
      403: refused,
    },
  }),
  handler: async (c) => {
    const { vault, change } = await workspaceVault(c);
    try {
      await vault.delete(SLACK_WEBHOOK_SECRET, change);
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }
    return c.json({ enabled: false, masked: null }, 200);
  },
});
