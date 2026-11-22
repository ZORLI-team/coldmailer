/**
 * What the model layer runs with: the event runtime (database, clock), the
 * vault holding provider keys, a logger, the settings (the `models` and
 * `model_gateway` sections), the model network and the Worker's Workers AI
 * binding, and the clock that times calls. `modelsContextFor(env)` builds
 * it from a Worker's bindings, for a request, a queue handler or a Workflow.
 */
import type { WorkersAiBinding } from "@ce/adapters/models";
import { newId } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { WorkerBindings } from "../../config/env.ts";
import { createEventRuntime, loggerFor, type EventRuntime } from "../../events/runtime.ts";
import { createSettings, kvSettingsCache, type Settings } from "../../platform/settings/index.ts";
import { createVault, type Vault } from "../../platform/vault/index.ts";
import { modelNetwork, type ModelNetwork } from "./network.ts";

export interface ModelsContext {
  readonly runtime: EventRuntime;
  readonly vault: Vault;
  readonly logger: Logger;
  readonly settings: Settings;
  readonly network: ModelNetwork;
  readonly binding: WorkersAiBinding | null;
  /** Milliseconds for latency; the real clock even when the runtime's is fake. */
  readonly elapsed: () => number;
}

/** Who asked for a change, and the request's correlation id. */
export interface ModelsChange {
  readonly actor: string;
  readonly correlationId: string;
}

export type ModelsBindings = WorkerBindings & { MASTER_KEY?: string };

export interface ModelsContextOptions {
  readonly correlationId?: string;
  readonly now?: () => number;
  readonly logger?: Logger;
}

export function modelsContextFor(
  env: ModelsBindings,
  options: ModelsContextOptions = {},
): ModelsContext {
  const runtime = createEventRuntime(env, options.now === undefined ? {} : { now: options.now });
  const logger =
    options.logger ??
    loggerFor(runtime, options.correlationId ?? newId("cor"), { feature: "models" });
  const network = modelNetwork();
  return Object.freeze({
    runtime,
    vault: createVault({ db: runtime.db, env: { MASTER_KEY: env.MASTER_KEY }, now: runtime.now }),
    logger,
    settings: createSettings({ runtime, cache: kvSettingsCache(env.CACHE, runtime.now), logger }),
    network,
    binding: network.binding(env),
    elapsed: () => Date.now(),
  });
}
