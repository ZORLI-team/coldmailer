/**
 * The BuildBase auth client agents sign in with (CR-111). BuildBase's
 * console makes agent sign-in its own client, of type "OAuth 2.0 provider"
 * (client kind Agent), with its own client id and secret, the application
 * token URL `<api>/v1/mcp/token` and the optional revoke URL
 * `<api>/v1/mcp/revoke`. BuildBase signs its calls to both with that
 * client's secret, so the API verifies them with it and nothing else.
 *
 * Owner's decision (2026-11-21): MCP uses only the agent client. The web
 * sign-in client's id and secret are for the web app's sign-in alone; with
 * no agent client saved, the token and revoke URLs refuse with
 * `mcp.agent_client_not_configured`, and a request that names the web
 * sign-in client is refused.
 *
 * The client id is the instance settings section `mcp_agent_client`; the
 * secret is in the instance vault as `buildbase.agent_client_secret`, never
 * answered (only masked).
 */
import { AppError, CORE_ERRORS, defineErrorCode } from "@ce/core/errors";
import type { Logger } from "@ce/core/logger";
import type { Context } from "hono";
import type { WorkerBindings } from "../config/index.ts";
import { z } from "zod";
import { workerSecretsOf } from "../config/index.ts";
import { createEventRuntime } from "../events/runtime.ts";
import { facadeFor } from "../http/routes/auth/current.ts";
import type { AppEnv } from "../http/types.ts";
import {
  createSettings,
  defineSettingsSection,
  kvSettingsCache,
} from "../platform/settings/index.ts";
import {
  buildBaseCredentialsSchema,
  savedSecret,
  SETUP_ERRORS,
  storeSecret,
} from "../platform/setup/index.ts";
import { createVault, type SecretMetadata } from "../platform/vault/index.ts";

export const AGENT_CLIENT_SECRET = "buildbase.agent_client_secret";
export const AGENT_CLIENT_SECTION = "mcp_agent_client";

export const agentClientSection = defineSettingsSection({
  key: AGENT_CLIENT_SECTION,
  scope: "instance",
  description:
    "The client id of the BuildBase auth client (type OAuth 2.0 provider) AI agents sign in with; its secret is in the instance vault.",
  schema: z.strictObject({ clientId: buildBaseCredentialsSchema.shape.clientId.nullable() }),
  defaults: { clientId: null },
});

/** What the deployment screen shows: the id, and the secret only masked. */
export interface AgentClientView {
  clientId: string | null;
  clientSecret: string | null;
}

/** A change: the id, and a secret that replaces the saved one when given. */
export interface AgentClientChange {
  clientId: string;
  clientSecret?: string | undefined;
}

export const AGENT_CLIENT_ERRORS = Object.freeze({
  notConfigured: defineErrorCode("mcp.agent_client_not_configured", {
    kind: "permanent",
    status: 503,
    description:
      "No BuildBase agent client is saved. Create one in the BuildBase console (type OAuth 2.0 provider) and save its client ID and secret on Settings: deployment (AI agents).",
  }),
  webClientRefused: defineErrorCode("mcp.web_client_refused", {
    kind: "permanent",
    status: 401,
    description:
      "The request names the web app's sign-in client; agents sign in only through the BuildBase agent client.",
  }),
});

/** Where the agent client is kept: the Worker's bindings and the request's or job's logger. */
export interface AgentClientPlace {
  env: WorkerBindings;
  logger: Logger;
}

/** The place of a request. */
export const placeOf = (c: Context<AppEnv>): AgentClientPlace => ({
  env: c.env,
  logger: c.get("logger"),
});

function contextOf({ env, logger }: AgentClientPlace) {
  const runtime = createEventRuntime(env);
  const cache = kvSettingsCache(env.CACHE, runtime.now);
  const settings = createSettings({ runtime, cache, logger }).forInstance();
  // A change is based on the stored version, never a cached one; it still clears the cache.
  const fresh = createSettings({
    runtime,
    cache: {
      read: () => Promise.resolve(undefined),
      write: () => Promise.resolve(),
      clear: (account, section) => cache.clear(account, section),
    },
    logger,
  }).forInstance();
  const vault = createVault({
    db: runtime.db,
    env: { MASTER_KEY: workerSecretsOf(env).MASTER_KEY },
    now: runtime.now,
  });
  return { settings, fresh, vault, logger };
}

const isNotFound = (error: unknown) =>
  error instanceof AppError && error.code === CORE_ERRORS.notFound.code;

async function maskedSecret(vault: ReturnType<typeof contextOf>["vault"]) {
  try {
    const described: SecretMetadata = await vault.forInstance().describe(AGENT_CLIENT_SECRET);
    return described.masked;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

/** The saved agent client, its secret only masked. */
export async function agentClientOf(place: AgentClientPlace): Promise<AgentClientView> {
  const { settings, vault } = contextOf(place);
  const [{ clientId }, clientSecret] = await Promise.all([
    settings.value(agentClientSection),
    maskedSecret(vault),
  ]);
  return { clientId, clientSecret };
}

async function writeClientId(
  place: AgentClientPlace,
  clientId: string | null,
  actor: string,
): Promise<void> {
  const { fresh, logger } = contextOf(place);
  const record = await fresh.read(AGENT_CLIENT_SECTION);
  await fresh.update(
    AGENT_CLIENT_SECTION,
    { value: { clientId }, version: record.version },
    { actor, correlationId: logger.correlationId },
  );
}

/** Saves the agent client; a secret left out keeps the saved one (`setup.secret_missing` without one). */
export async function saveAgentClient(
  place: AgentClientPlace,
  change: AgentClientChange,
  actor: string,
): Promise<void> {
  const { vault, logger } = contextOf(place);
  const secret = change.clientSecret;
  if (secret === undefined) {
    if ((await maskedSecret(vault)) === null)
      throw new AppError(SETUP_ERRORS.secretMissing, { details: { fields: ["clientSecret"] } });
  } else {
    await storeSecret(vault, AGENT_CLIENT_SECRET, secret, {
      actor,
      correlationId: logger.correlationId,
    });
  }
  await writeClientId(place, change.clientId, actor);
  logger.info("agent client saved", { secretReplaced: secret !== undefined });
}

/** Forgets the agent client: agents cannot sign in until one is saved again. */
export async function removeAgentClient(place: AgentClientPlace, actor: string): Promise<void> {
  const { vault, logger } = contextOf(place);
  try {
    await vault
      .forInstance()
      .delete(AGENT_CLIENT_SECRET, { actor, correlationId: logger.correlationId });
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
  await writeClientId(place, null, actor);
  logger.info("agent client removed", {});
}

const claimsSchema = z.looseObject({
  clientId: z.string().optional(),
  client_id: z.string().optional(),
});

/** The client a request names: the `clientId` query parameter, else its claims (unverified: only compared). */
export function namedClient(c: Context<AppEnv>): string | null {
  const fromQuery = c.req.query("clientId") ?? c.req.query("client_id");
  if (fromQuery !== undefined && fromQuery !== "") return fromQuery;
  const header = c.req.header("Authorization") ?? "";
  const [, payload] = header.replace(/^Bearer\s+/i, "").split(".");
  if (payload === undefined) return null;
  try {
    const claims = claimsSchema.safeParse(
      JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/"))),
    );
    if (!claims.success) return null;
    return claims.data.clientId ?? claims.data.client_id ?? null;
  } catch {
    // Not a JWT: the signature check refuses it.
    return null;
  }
}

/** The saved agent client's id and secret; `mcp.agent_client_not_configured` without one. Never logged. */
export async function savedAgentClient(
  place: AgentClientPlace,
): Promise<{ clientId: string; clientSecret: string }> {
  const { settings, vault } = contextOf(place);
  const [{ clientId }, clientSecret] = await Promise.all([
    settings.value(agentClientSection),
    savedSecret(vault, AGENT_CLIENT_SECRET),
  ]);
  if (clientId === null || clientSecret === null)
    throw new AppError(AGENT_CLIENT_ERRORS.notConfigured);
  return { clientId, clientSecret };
}

/**
 * The secret BuildBase's calls to the token and revoke URLs are verified
 * with: the agent client's only. A request naming the web sign-in client
 * (and not the agent client) is refused before any signature is checked.
 */
export async function agentRequestSecret(c: Context<AppEnv>): Promise<string> {
  const { clientId, clientSecret } = await savedAgentClient(placeOf(c));
  const named = namedClient(c);
  if (named !== null && named !== clientId) {
    const web = await facadeFor(c).server();
    if (named === web.clientId) throw new AppError(AGENT_CLIENT_ERRORS.webClientRefused);
  }
  return clientSecret;
}
