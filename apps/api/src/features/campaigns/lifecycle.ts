/**
 * Launching, pausing and resuming a campaign (AC-F042-1, AC-F042-4). A
 * draft launches only when its launch checks all pass; a running campaign
 * pauses, and every enrolment waits where it is (its Workflow checks the
 * campaign before each step, so no position is lost); resuming lets them go
 * on. Each change commits with its event; the `campaign.launched` and
 * `campaign.resumed` handlers wake the enrolments.
 */
import { AppError } from "@ce/core/errors";
import { and, campaigns, eq, type RowChanges } from "@ce/db";
import { commitAndDispatch } from "../../events/publish.ts";
import { launchChecks, type LaunchCheck } from "./checks.ts";
import type { CampaignContext } from "./definitions.ts";
import { CAMPAIGN_ERRORS } from "./errors.ts";
import { lifecycleEvent, type LifecycleEvent } from "./events.ts";
import { findCampaign, type CampaignRow } from "./store.ts";

type Action = "launch" | "pause" | "resume";

const TRANSITIONS: Readonly<
  Record<Action, { from: CampaignRow["status"]; to: CampaignRow["status"]; event: LifecycleEvent }>
> = Object.freeze({
  launch: { from: "draft", to: "active", event: "campaign.launched" },
  pause: { from: "active", to: "paused", event: "campaign.paused" },
  resume: { from: "paused", to: "active", event: "campaign.resumed" },
});

export interface LifecycleResult {
  readonly campaign: CampaignRow;
  readonly checks: readonly LaunchCheck[];
}

export async function changeCampaignState(
  context: CampaignContext,
  campaignId: string,
  action: Action,
): Promise<LifecycleResult> {
  const { runtime, logger, member } = context;
  const { workspaceId } = member;
  const current = await findCampaign(runtime.db, workspaceId, campaignId);
  if (current === null) throw new AppError(CAMPAIGN_ERRORS.notFound);
  const transition = TRANSITIONS[action];
  if (current.status !== transition.from)
    throw new AppError(CAMPAIGN_ERRORS.wrongState, {
      details: { status: current.status, action },
    });
  // Resuming checks again too: a mailbox or domain may have failed while it was paused.
  const checks =
    action === "pause" ? [] : await launchChecks(runtime, logger, workspaceId, current);
  const failed = checks.filter((each) => !each.ok);
  if (failed.length > 0)
    throw new AppError(CAMPAIGN_ERRORS.launchChecksFailed, {
      details: { problems: failed.map((each) => each.problem) },
    });

  const now = runtime.now();
  const changes: RowChanges<typeof campaigns> = {
    status: transition.to,
    updatedBy: member.userId,
    ...(action === "launch" ? { launchedAt: now, launchedBy: member.userId } : {}),
    ...(action === "pause" ? { pausedAt: now } : { pausedAt: null }),
  };
  const next = { ...current, ...changes, updatedAt: now } as CampaignRow;
  const workspace = runtime.db.forWorkspace(workspaceId);
  const uow = workspace
    .unitOfWork()
    .add(
      workspace.update(
        campaigns,
        changes,
        and(eq(campaigns.id, current.id), eq(campaigns.status, transition.from)),
      ),
    );
  await commitAndDispatch(
    runtime,
    uow,
    [
      lifecycleEvent(runtime, transition.event, workspaceId, next, {
        actor: member.userId,
        correlationId: context.correlationId,
      }),
    ],
    logger,
  );
  logger.info("campaign state changed", { campaignId: current.id, status: transition.to });
  return { campaign: next, checks };
}
