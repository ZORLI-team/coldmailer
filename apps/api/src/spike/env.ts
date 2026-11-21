import { z } from "zod";

/**
 * The variables the spike reads. Names only: a person sets the values in the
 * Cloudflare dashboard (T-072 lists them in docs/staging.md); tests pass fake
 * ones from @ce/testing.
 */
export const spikeEnvSchema = z.object({
  /** BuildBase API, for example https://api.console.buildbase.app. */
  BUILDBASE_SERVER_URL: z.url(),
  /** The 24-hex organization id from the BuildBase console. */
  BUILDBASE_ORG_ID: z.string().regex(/^[0-9a-f]{24}$/),
  /** The auth client that the hosted sign-in page belongs to. */
  BUILDBASE_CLIENT_ID: z.string().min(1),
  /** Secret: that auth client's secret, needed to swap a sign-in code. */
  BUILDBASE_CLIENT_SECRET: z.string().min(1),
  /** Secret: the org API token (`<orgId>:<secret>`) for the server content client. */
  BUILDBASE_API_TOKEN: z.string().min(1),
  /** Secret: signs and verifies the access tokens MCP agents carry. */
  AGENT_TOKEN_SECRET: z.string().min(1),
});

export type SpikeEnv = z.infer<typeof spikeEnvSchema>;

/** The parsed variables, or the names of those missing or malformed. */
export function readSpikeEnv(
  env: unknown,
): { ok: true; env: SpikeEnv } | { ok: false; missing: string[] } {
  const parsed = spikeEnvSchema.safeParse(env ?? {});
  if (parsed.success) return { ok: true, env: parsed.data };
  const missing = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))];
  return { ok: false, missing };
}
