/**
 * Setup on the running Worker: the service built from its bindings, the
 * gate's question ("is this instance set up?") and the runtime config source
 * that serves the BuildBase ids setup saved (CR-017).
 */
import { DEFAULT_BUILDBASE_SERVER_URL } from "@ce/core/deployment";
import { newId } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  readRuntimeConfig,
  type RuntimeConfigContext,
  type RuntimeConfigSource,
  type WorkerBindings,
  type WorkerVariables,
} from "../../config/index.ts";
import { createEventRuntime, loggerFor } from "../../events/runtime.ts";
import { correlatedFetch, type Fetch } from "../../observability/index.ts";
import { kvSettingsCache } from "../settings/index.ts";
import type { BuildBaseCredentialTest } from "./credentials.ts";
import { isolateSetupCache } from "./isolate-cache.ts";
import { createSetup, type Setup } from "./service.ts";
import { isSetUp } from "./state.ts";

export interface SetupOverrides {
  fetch?: Fetch;
  credentialTest?: BuildBaseCredentialTest;
}

/** Setup for one request or job on this Worker; `env` also holds MASTER_KEY and SETUP_TOKEN (optional). */
export function setupOf(
  env: WorkerBindings,
  logger: Logger,
  overrides: SetupOverrides = {},
): Setup {
  const runtime = createEventRuntime(env);
  return createSetup({
    runtime,
    cache: isolateSetupCache(kvSettingsCache(env.CACHE, runtime.now), env.CACHE, runtime.now),
    logger,
    env,
    fetch: overrides.fetch ?? correlatedFetch(logger.correlationId),
    ...(overrides.credentialTest === undefined ? {} : { credentialTest: overrides.credentialTest }),
  });
}

/** True once BuildBase details are saved (AC-F009-1). Read through the settings cache. */
export async function isInstanceSetUp(env: WorkerBindings): Promise<boolean> {
  const runtime = createEventRuntime(env);
  const setup = setupOf(env, loggerFor(runtime, newId("cor")));
  return isSetUp((await setup.store.read()).state);
}

/** The runtime config source's view of the environment: variables, and bindings when present. */
type ConfigEnv = WorkerVariables & Partial<Pick<WorkerBindings, "DB" | "CACHE">>;

function bindingsOf(env: ConfigEnv): WorkerBindings | null {
  return typeof env.DB === "object" && typeof env.CACHE === "object"
    ? (env as WorkerBindings)
    : null;
}

/**
 * `/config.json` and CORS read the runtime config (D-024): the API base URL
 * from the request (or the API_BASE_URL override), the app origins setup
 * saved (or the APP_ORIGINS override, or the derived default), and
 * BuildBase's public details from setup once it saved them (CR-017, CR-032);
 * before setup, the variables' ids (if any) are served. A runtime config read
 * with no D1 binding (only the HTTP layer's own tests) reads the variables
 * and the request alone.
 */
export const setupConfigSource: RuntimeConfigSource = async (
  env: ConfigEnv,
  context: RuntimeConfigContext = {},
) => {
  const bindings = bindingsOf(env);
  if (bindings === null) return readRuntimeConfig(env, DEFAULT_BUILDBASE_SERVER_URL, context);
  const runtime = createEventRuntime(bindings);
  const setup = setupOf(bindings, loggerFor(runtime, newId("cor")));
  const [{ state }, savedAppOrigins] = await Promise.all([
    setup.store.read(),
    setup.savedAppOrigins(),
  ]);
  const withOrigins = { ...context, savedAppOrigins };
  if (state.buildbase === null)
    return readRuntimeConfig(env, DEFAULT_BUILDBASE_SERVER_URL, withOrigins);
  return readRuntimeConfig(
    {
      ...env,
      BUILDBASE_ORG_ID: state.buildbase.orgId,
      BUILDBASE_CLIENT_ID: state.buildbase.clientId,
    },
    state.buildbase.serverUrl,
    withOrigins,
  );
};
