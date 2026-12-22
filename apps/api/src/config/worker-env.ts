/**
 * The one place the Worker's environment is read outside a request: event
 * handlers, cron jobs and Workflows get their bindings, variables and secrets
 * from `workerEnv()`, and secrets are read with `workerSecretsOf`.
 */
import { z } from "zod";
import type { WorkerSecrets } from "./env.ts";

/**
 * The running Worker's environment. Loaded on first use, because the module
 * exists only in the Workers runtime and the OpenAPI file is written in Node.
 */
export async function workerEnv(): Promise<Cloudflare.Env> {
  const { env } = await import("cloudflare:workers");
  return env;
}

const secretsSchema = z.object({
  SETUP_TOKEN: z.string().optional().catch(undefined),
  MASTER_KEY: z.string().optional().catch(undefined),
});

/** The secrets in an environment; anything not a string counts as unset. */
export function workerSecretsOf(env: object): WorkerSecrets {
  return secretsSchema.parse(env);
}
