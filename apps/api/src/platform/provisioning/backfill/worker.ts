/**
 * The provisioning backfill on the running Worker: the organisation's
 * workspaces read from BuildBase with the service session (the facade's
 * `listOrgWorkspaces`), provisioned on local D1 with the request's
 * correlation id. Run by `POST /v1/provisioning/backfill` and once each time
 * an instance admin saves the webhook signing secret.
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { WorkerBindings } from "../../../config/index.ts";
import { createEventRuntime } from "../../../events/runtime.ts";
import type { Fetch } from "../../../observability/index.ts";
import { listOrgWorkspaces } from "../../buildbase/workspace-list.ts";
import { provisionMissingWorkspaces, type BackfillResult } from "./backfill.ts";
import { replaceableClock } from "../../replaceable.ts";

const clock = replaceableClock();

/** Replaces the backfill's clock; answers the previous one. Tests only. */
export const setBackfillClock = clock.replace;

export interface BackfillCall {
  logger: Logger;
  correlationId: Id<"cor">;
  /** BuildBase's fetch; the correlated global fetch by default. */
  fetch?: Fetch;
}

export function backfillOnWorker(env: WorkerBindings, call: BackfillCall): Promise<BackfillResult> {
  return provisionMissingWorkspaces({
    runtime: createEventRuntime(env, { now: clock.now }),
    logger: call.logger,
    correlationId: call.correlationId,
    workspaces: () => listOrgWorkspaces(env, call.logger, call.fetch),
  });
}
