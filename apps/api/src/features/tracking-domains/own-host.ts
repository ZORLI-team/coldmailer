/** Which hosts are this instance's own (F-045): the API answers there, and no tracking domain does. */
import { isLocalHost } from "@ce/core/deployment";
import type { WorkerEnv } from "../../config/index.ts";
import { withinZone } from "./model.ts";
import type { SaasZone } from "./settings.ts";

/** This machine, workers.dev, and the API_BASE_URL host are always the API's. */
export function ownHost(host: string, env: Pick<WorkerEnv, "API_BASE_URL">): boolean {
  if (isLocalHost(host) || host.endsWith(".workers.dev")) return true;
  try {
    return env.API_BASE_URL !== undefined && new URL(env.API_BASE_URL).hostname === host;
  } catch {
    // An unreadable API_BASE_URL names no host; /config.json reports it.
    return false;
  }
}

/** Whether the API answers at `host` once `zone` is connected. */
export function servedWith(
  host: string,
  zone: Pick<SaasZone, "zoneName" | "cnameTarget">,
  env: Pick<WorkerEnv, "API_BASE_URL">,
): boolean {
  return ownHost(host, env) || withinZone(host, zone.zoneName) || host === zone.cnameTarget;
}
