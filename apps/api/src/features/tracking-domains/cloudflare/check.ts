/**
 * The deployment screen's tracking check (T-087): whether the instance's
 * saved Cloudflare for SaaS token still reads its zone. It changes nothing:
 * `tracking_domain.not_configured` when nothing is saved, else what
 * Cloudflare answered (the token is never returned or logged).
 */
import type { TrackingContext } from "../context.ts";
import { saasClient } from "./setup.ts";

export async function checkSaasConnection(
  context: TrackingContext,
): Promise<{ zoneName: string; cnameTarget: string }> {
  const { zone, client } = await saasClient(context);
  const read = await client.zone();
  return { zoneName: read.name, cnameTarget: zone.cnameTarget };
}
