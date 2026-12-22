/**
 * What the notification handlers use, built from the Worker's bindings: the
 * database (for the workspace's BuildBase id and the facts a message names),
 * the BuildBase notifier of the facade, the delivery marks in KV, and
 * the instance admins from setup. Tests build the same from their own environment and fakes.
 */
import type { Logger } from "@ce/core/logger";
import type { Database } from "@ce/db";
import type { WorkerBindings } from "../../config/index.ts";
import { workerEnv } from "../../config/index.ts";
import { createEventRuntime } from "../../events/runtime.ts";
import { notifierOf, type BuildBaseNotifier } from "../../platform/buildbase/index.ts";
import { setupOf } from "../../platform/setup/index.ts";
import { kvMarks, type DeliveryMarks } from "./marks.ts";

export interface NotifyDeps {
  readonly db: Database;
  readonly notifier: BuildBaseNotifier;
  readonly marks: DeliveryMarks;
  /** The instance admins' BuildBase user ids (setup's list). */
  instanceAdmins(): Promise<readonly string[]>;
}

/** Builds the dependencies for one handled event. */
export type NotifyDepsSource = (logger: Logger) => Promise<NotifyDeps>;

export type NotifyBindings = WorkerBindings & { MASTER_KEY?: string };

export interface NotifyDepsOptions {
  /** BuildBase calls; the correlated fetch by default. */
  readonly buildBaseFetch?: typeof fetch;
  readonly now?: () => number;
}

export function notifyDepsFor(
  env: NotifyBindings,
  logger: Logger,
  options: NotifyDepsOptions = {},
): NotifyDeps {
  const now = options.now ?? Date.now;
  const runtime = createEventRuntime(env, { now });
  return Object.freeze({
    db: runtime.db,
    notifier: notifierOf(env, logger, options.buildBaseFetch),
    marks: kvMarks(env.CACHE),
    async instanceAdmins() {
      const { state } = await setupOf(env, logger).store.read();
      return state.instanceAdmins;
    },
  } satisfies NotifyDeps);
}

/** The dependencies on the running Worker. */
export const workerDeps: NotifyDepsSource = async (logger) => {
  const env = await workerEnv();
  return notifyDepsFor(env, logger);
};
