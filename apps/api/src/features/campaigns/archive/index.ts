/**
 * Archiving a campaign (T-080, CR-078). A draft, running or paused
 * campaign can be archived with `campaigns.launch`: in one batch its state
 * becomes `archived`, every company claim it holds is released (so another
 * campaign may then enrol at those companies, AC-F042-2) and
 * `campaign.archived` is emitted. Its handler (`enrollmentsStopper`) stops
 * the running and held enrolments and wakes their Workflows; until then
 * the engine holds them, as it holds every campaign that is not running.
 * Its results stay: nothing it sent or counted is removed. An archived
 * campaign cannot be launched, resumed, changed or enrolled into.
 */
import { AppError } from "@ce/core/errors";
import { and, campaigns, companyClaims, eq, type RowChanges } from "@ce/db";
import { commitAndDispatch } from "../../../events/publish.ts";
import type { CampaignContext } from "../definitions.ts";
import { CAMPAIGN_ERRORS } from "../errors.ts";
import { lifecycleEvent } from "../events.ts";
import { findCampaign, type CampaignRow } from "../store.ts";

export async function archiveCampaign(
  context: CampaignContext,
  campaignId: string,
): Promise<CampaignRow> {
  const { runtime, logger, member } = context;
  const { workspaceId } = member;
  const current = await findCampaign(runtime.db, workspaceId, campaignId);
  if (current === null) throw new AppError(CAMPAIGN_ERRORS.notFound);
  if (current.status === "archived")
    throw new AppError(CAMPAIGN_ERRORS.wrongState, {
      details: { status: current.status, action: "archive" },
    });

  const now = runtime.now();
  const changes: RowChanges<typeof campaigns> = {
    status: "archived",
    archivedAt: now,
    archivedBy: member.userId,
    updatedBy: member.userId,
  };
  const next = { ...current, ...changes, updatedAt: now } as CampaignRow;
  const workspace = runtime.db.forWorkspace(workspaceId);
  const uow = workspace
    .unitOfWork()
    .add(
      workspace.update(
        campaigns,
        changes,
        and(eq(campaigns.id, current.id), eq(campaigns.status, current.status)),
      ),
    )
    .add(workspace.delete(companyClaims, eq(companyClaims.campaignId, current.id)));
  await commitAndDispatch(
    runtime,
    uow,
    [
      lifecycleEvent(runtime, "campaign.archived", workspaceId, next, {
        actor: member.userId,
        correlationId: context.correlationId,
      }),
    ],
    logger,
  );
  logger.info("campaign archived", { campaignId: current.id });
  return next;
}
