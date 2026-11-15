/**
 * Setup on the running Worker: the service built from its bindings, the
 * gate's question ("is this instance set up?") and the runtime config source
 * that serves the BuildBase ids setup saved (CR-017).
 */
import { newId } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import {
  readRuntimeConfig,
  type RuntimeConfigSource,
  type WorkerBindings,
  type WorkerVariables,
} from "../../config/index.ts";
import { createEventRuntime, loggerFor } from "../../events/runtime.ts";
import { correlatedFetch, type Fetch } from "../../observability/index.ts";
import { kvSettingsCache } from "../settings/index.ts";
import type { BuildBaseCredentialTest } from "./credentials.ts";
import { createSetup, type Setup } from "./service.ts";
import { isSetUp } from "./state.ts";

export interface SetupOverrides {
  fetch?: Fetch;
  credentialTest?: BuildBaseCredentialTest;
}

/** Setup for one request or job on this Worker; `env` also holds SETUP_TOKEN and MASTER_KEY. */
export function setupOf(
  env: WorkerBindings,
  logger: Logger,
  overrides: SetupOverrides = {},
): Setup {
  const runtime = createEventRuntime(env);
  return createSetup({
    runtime,
    cache: kvSettingsCache(env.CACHE, runtime.now),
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
 * `/config.json` and CORS read the API base URL and app origins from Worker
 * variables, and BuildBase's public details from setup once it saved them
 * (CR-017, CR-032); before setup, the variables' ids (if any) are served. A runtime
 * config read with no D1 binding (only the HTTP layer's own tests) reads the
 * variables alone.
 */
export const setupConfigSource: RuntimeConfigSource = async (env: ConfigEnv) => {
  const bindings = bindingsOf(env);
  if (bindings === null) return readRuntimeConfig(env);
  const runtime = createEventRuntime(bindings);
  const { state } = await setupOf(bindings, loggerFor(runtime, newId("cor"))).store.read();
  if (state.buildbase === null) return readRuntimeConfig(env);
  return readRuntimeConfig(
    {
      ...env,
      BUILDBASE_ORG_ID: state.buildbase.orgId,
      BUILDBASE_CLIENT_ID: state.buildbase.clientId,
    },
    state.buildbase.serverUrl,
  );
};
