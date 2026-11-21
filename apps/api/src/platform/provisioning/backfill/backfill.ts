/**
 * The provisioning backfill (T-078, CR-027): workspaces created in BuildBase
 * before the webhook signing secret was saved never get a `workspace.created`
 * we can verify, so no webhook will ever provision them.
 * `provisionMissingWorkspaces` provisions each listed workspace that is not
 * in the workspace directory exactly as a verified `workspace.created` does:
 * the same action (`applyAction`), so the same directory entry, workspace
 * record, audit entry and one `workspace.provisioned`, committed in one
 * batch with a mark in `processed_events` keyed `backfill:<BuildBase id>`.
 *
 * Exactly once: the directory's unique instance section refuses a second
 * provisioning of the same workspace, so a webhook (or another backfill)
 * provisioning it at the same moment makes this one a `duplicate`, counted
 * as skipped. Workspaces already in the directory, active or archived, are
 * skipped and left unchanged; so are ids that are not BuildBase ids.
 */
import type { Id } from "@ce/core/ids";
import type { Logger } from "@ce/core/logger";
import type { EventRuntime } from "../../../events/runtime.ts";
import { buildBaseWorkspaceIdSchema } from "../../buildbase/workspaces.ts";
import { applyAction, type ChangeContext } from "../changes.ts";
import { directoryEntry } from "../records.ts";

/** The key a backfilled provisioning is marked with in `processed_events`. */
export const BACKFILL_KEY_PREFIX = "backfill:";

export interface BackfillOptions {
  runtime: EventRuntime;
  logger: Logger;
  correlationId: Id<"cor">;
  /** The BuildBase ids of the organisation's workspaces (the facade's service-session read). */
  workspaces: () => Promise<readonly string[]>;
}

export interface BackfillResult {
  /** Workspaces this run provisioned, each with one `workspace.provisioned`. */
  provisioned: number;
  /** Listed workspaces left unchanged: already provisioned, archived, or provisioned meanwhile. */
  skipped: number;
}

async function provisionOne(options: BackfillOptions, buildBaseWorkspaceId: string) {
  const { runtime } = options;
  if (!buildBaseWorkspaceIdSchema.safeParse(buildBaseWorkspaceId).success) return false;
  if ((await directoryEntry(runtime.db, buildBaseWorkspaceId)) !== null) return false;
  const context: ChangeContext = {
    runtime,
    logger: options.logger,
    correlationId: options.correlationId,
    deliveryKey: `${BACKFILL_KEY_PREFIX}${buildBaseWorkspaceId}`,
  };
  const outcome = await applyAction(context, { kind: "provision", buildBaseWorkspaceId });
  return outcome === "provisioned";
}

export async function provisionMissingWorkspaces(
  options: BackfillOptions,
): Promise<BackfillResult> {
  const listed = [...new Set(await options.workspaces())];
  const result: BackfillResult = { provisioned: 0, skipped: 0 };
  // One at a time: a backfill is rare, and each provisioning is its own batch.
  for (const buildBaseWorkspaceId of listed) {
    if (await provisionOne(options, buildBaseWorkspaceId)) result.provisioned += 1;
    else result.skipped += 1;
  }
  options.logger.info("provisioning backfill finished", { ...result });
  return result;
}
