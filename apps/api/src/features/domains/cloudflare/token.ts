/**
 * A workspace's Cloudflare API token (AC-F022-4), kept in the workspace's
 * vault as `domains.cloudflare_token` and never answered back (only its
 * masked form). It is tested against Cloudflare before it is saved.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { Change, DomainsContext } from "../context.ts";
import { DOMAIN_ERRORS } from "../errors.ts";
import { cloudflareDns, type CloudflareDns } from "./client.ts";

export const CLOUDFLARE_TOKEN = "domains.cloudflare_token";

export interface CloudflareConnection {
  connected: boolean;
  /** The token's masked form, such as `••••4f2a`, or null. */
  masked: string | null;
}

function vaultOf(context: DomainsContext, change: Pick<Change, "workspaceId">) {
  return context.vault.forWorkspace(change.workspaceId);
}

const isNotFound = (error: unknown) =>
  error instanceof AppError && error.code === CORE_ERRORS.notFound.code;

export async function cloudflareConnection(
  context: DomainsContext,
  change: Pick<Change, "workspaceId">,
): Promise<CloudflareConnection> {
  try {
    const { masked } = await vaultOf(context, change).describe(CLOUDFLARE_TOKEN);
    return { connected: true, masked };
  } catch (error) {
    if (isNotFound(error)) return { connected: false, masked: null };
    throw error;
  }
}

export async function saveCloudflareToken(
  context: DomainsContext,
  token: string,
  change: Change,
): Promise<CloudflareConnection> {
  await cloudflareDns({ fetch: context.fetch, token }).verify();
  const vault = vaultOf(context, change);
  const who = { actor: change.actor, correlationId: change.correlationId };
  const saved = (await cloudflareConnection(context, change)).connected
    ? await vault.replace(CLOUDFLARE_TOKEN, token, who)
    : await vault.put(CLOUDFLARE_TOKEN, token, who);
  return { connected: true, masked: saved.masked };
}

export async function forgetCloudflareToken(
  context: DomainsContext,
  change: Change,
): Promise<CloudflareConnection> {
  try {
    await vaultOf(context, change).delete(CLOUDFLARE_TOKEN, {
      actor: change.actor,
      correlationId: change.correlationId,
    });
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
  return { connected: false, masked: null };
}

/** The Cloudflare client with the workspace's token, or 409 when none is saved. */
export async function workspaceCloudflare(
  context: DomainsContext,
  change: Pick<Change, "workspaceId">,
): Promise<CloudflareDns> {
  try {
    const secret = await vaultOf(context, change).get(CLOUDFLARE_TOKEN);
    return cloudflareDns({ fetch: context.fetch, token: secret.reveal() });
  } catch (error) {
    if (isNotFound(error))
      throw new AppError(DOMAIN_ERRORS.cloudflareNotConnected, { cause: error });
    throw error;
  }
}
