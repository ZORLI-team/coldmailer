/**
 * The instance's Cloudflare for SaaS connection (AC-F045-1): the instance
 * admin names the zone and gives an API token that may edit its custom
 * hostnames. Both are tested against Cloudflare first: the zone is read (its
 * name decides which hosts are this instance's own), and the CNAME target is
 * the zone's fallback origin unless the admin names one. The token is kept
 * in the instance vault as `tracking_domains.cloudflare_token`, never
 * answered back (only masked); the rest goes to the `tracking_domains`
 * section.
 */
import { AppError, CORE_ERRORS } from "@ce/core/errors";
import type { WorkerEnv } from "../../../config/index.ts";
import type { Actor, TrackingContext } from "../context.ts";
import { TRACKING_DOMAIN_ERRORS } from "../errors.ts";
import { normalizeHostname } from "../model.ts";
import { servedWith } from "../own-host.ts";
import { TRACKING_SECTION, trackingSettings, zoneOf, type SaasZone } from "../settings.ts";
import { cloudflareSaas, type CloudflareSaas } from "./client.ts";

export const SAAS_TOKEN = "tracking_domains.cloudflare_token";

export interface SaasConnection {
  /** The zone is named, its CNAME target known and the token saved. */
  configured: boolean;
  zoneId: string | null;
  zoneName: string | null;
  cnameTarget: string | null;
  /** The token's masked form, such as `••••4f2a`, or null. */
  masked: string | null;
}

const isNotFound = (error: unknown) =>
  error instanceof AppError && error.code === CORE_ERRORS.notFound.code;

async function maskedToken(context: TrackingContext): Promise<string | null> {
  try {
    return (await context.vault.forInstance().describe(SAAS_TOKEN)).masked;
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

export async function saasConnection(context: TrackingContext): Promise<SaasConnection> {
  const [setup, masked] = await Promise.all([
    trackingSettings(context.runtime, context.logger).setup(),
    maskedToken(context),
  ]);
  return {
    configured: zoneOf(setup) !== null && masked !== null,
    zoneId: setup.zoneId,
    zoneName: setup.zoneName,
    cnameTarget: setup.cnameTarget,
    masked,
  };
}

async function writeSetup(
  context: TrackingContext,
  value: { zoneId: string | null; zoneName: string | null; cnameTarget: string | null },
  actor: Actor,
): Promise<void> {
  const settings = trackingSettings(context.runtime, context.logger, context.settingsCache);
  const [record, setup] = await Promise.all([settings.record(), settings.setup()]);
  await settings.update(
    TRACKING_SECTION,
    { value: { ...value, apiUrl: setup.apiUrl }, version: record.version },
    { actor: actor.actor, correlationId: actor.correlationId },
  );
}

export async function connectSaas(
  context: TrackingContext,
  input: { zoneId: string; token: string; cnameTarget?: string | null | undefined },
  actor: Actor,
  /** Where the admin reaches the API now: it must still answer there afterwards (CR-223). */
  at: { readonly host: string; readonly env: Pick<WorkerEnv, "API_BASE_URL"> },
): Promise<SaasConnection> {
  let named: string | null = null;
  if (input.cnameTarget != null && input.cnameTarget.trim() !== "") {
    named = normalizeHostname(input.cnameTarget);
    if (named === null)
      throw new AppError(TRACKING_DOMAIN_ERRORS.invalid, { details: { field: "cnameTarget" } });
  }
  const { apiUrl } = await trackingSettings(context.runtime, context.logger).setup();
  const client = cloudflareSaas({
    fetch: context.fetch,
    token: input.token,
    zoneId: input.zoneId,
    apiUrl,
  });
  const zone = await client.zone();
  const cnameTarget = named ?? (await client.fallbackOrigin());
  if (cnameTarget === null) throw new AppError(TRACKING_DOMAIN_ERRORS.noCnameTarget);
  if (!servedWith(at.host, { zoneName: zone.name, cnameTarget }, at.env))
    throw new AppError(TRACKING_DOMAIN_ERRORS.wouldLockOut, {
      details: { host: at.host, zone: zone.name },
    });
  const vault = context.vault.forInstance();
  const who = { actor: actor.actor, correlationId: actor.correlationId };
  if ((await maskedToken(context)) === null) await vault.put(SAAS_TOKEN, input.token, who);
  else await vault.replace(SAAS_TOKEN, input.token, who);
  await writeSetup(context, { zoneId: zone.id, zoneName: zone.name, cnameTarget }, actor);
  return saasConnection(context);
}

/** Forgets the token and the zone: no tracking domain can be added or checked until set up again. */
export async function disconnectSaas(
  context: TrackingContext,
  actor: Actor,
): Promise<SaasConnection> {
  try {
    await context.vault.forInstance().delete(SAAS_TOKEN, {
      actor: actor.actor,
      correlationId: actor.correlationId,
    });
  } catch (error) {
    if (!isNotFound(error)) throw error;
  }
  await writeSetup(context, { zoneId: null, zoneName: null, cnameTarget: null }, actor);
  return saasConnection(context);
}

/** The zone and a client with the instance's token, or 409 when tracking domains are not set up. */
export async function saasClient(
  context: TrackingContext,
): Promise<{ zone: SaasZone; client: CloudflareSaas }> {
  const zone = zoneOf(await trackingSettings(context.runtime, context.logger).setup());
  if (zone === null) throw new AppError(TRACKING_DOMAIN_ERRORS.notConfigured);
  let token: string;
  try {
    token = (await context.vault.forInstance().get(SAAS_TOKEN)).reveal();
  } catch (error) {
    if (isNotFound(error))
      throw new AppError(TRACKING_DOMAIN_ERRORS.notConfigured, { cause: error });
    throw error;
  }
  const client = cloudflareSaas({
    fetch: context.fetch,
    token,
    zoneId: zone.zoneId,
    apiUrl: zone.apiUrl,
  });
  return { zone, client };
}
