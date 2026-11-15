import { createServerClient } from "@buildbase/sdk/server";
import type { SpikeEnv } from "./env.ts";

/**
 * The SDK's server client (`@buildbase/sdk/server`, org API token) reading one
 * Collection. Caching is off because a Worker isolate is short-lived; a
 * KV-backed cache is the SDK's documented choice for Workers (SERVER-CONTENT.md).
 */
export function contentClient(env: SpikeEnv) {
  return createServerClient({
    serverUrl: env.BUILDBASE_SERVER_URL,
    apiToken: env.BUILDBASE_API_TOKEN,
    cache: false,
  });
}

export async function readCollection(
  env: SpikeEnv,
  slug: string,
): Promise<Record<string, unknown>[]> {
  const records = await contentClient(env).collections.data(slug);
  return records.map((record) => record.data);
}
