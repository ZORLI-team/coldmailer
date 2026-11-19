/**
 * The campaign events (F-042), made as the catalog defines them: subject
 * `campaign:<id>`, the request's actor and correlation id.
 */
import { createEvent, getEvent, type EventInput } from "@ce/core/events";
import type { Id } from "@ce/core/ids";
import type { EventRuntime } from "../../events/runtime.ts";
import type { CampaignRow } from "./store.ts";

export interface CampaignCause {
  readonly actor: string | null;
  readonly correlationId: string;
  readonly causationId?: string | null;
}

function campaignEvent(
  runtime: Pick<EventRuntime, "newId" | "now">,
  type: string,
  workspaceId: Id<"ws">,
  campaignId: string,
  cause: CampaignCause,
  payload: Record<string, unknown>,
): EventInput {
  return createEvent(
    getEvent(type, 1),
    {
      workspaceId,
      subject: `campaign:${campaignId}`,
      actor: cause.actor,
      correlationId: cause.correlationId,
      causationId: cause.causationId ?? null,
      payload,
    },
    { newId: runtime.newId, now: runtime.now },
  );
}

export type LifecycleEvent =
  "campaign.launched" | "campaign.paused" | "campaign.resumed" | "campaign.archived";

export function campaignCreated(
  runtime: Pick<EventRuntime, "newId" | "now">,
  workspaceId: Id<"ws">,
  row: CampaignRow,
  cause: CampaignCause,
): EventInput {
  return campaignEvent(runtime, "campaign.created", workspaceId, row.id, cause, {
    campaignId: row.id,
    sequenceId: row.sequenceId,
    personaId: row.personaId,
    personaVersion: row.personaVersion,
    offerId: row.offerId,
  });
}

export function lifecycleEvent(
  runtime: Pick<EventRuntime, "newId" | "now">,
  type: LifecycleEvent,
  workspaceId: Id<"ws">,
  row: CampaignRow,
  cause: CampaignCause,
): EventInput {
  return campaignEvent(runtime, type, workspaceId, row.id, cause, {
    campaignId: row.id,
    sequenceId: row.sequenceId,
  });
}

export function companyClaimed(
  runtime: Pick<EventRuntime, "newId" | "now">,
  workspaceId: Id<"ws">,
  claim: { campaignId: string; companyId: string | null; enrollmentId: string },
  cause: CampaignCause,
): EventInput {
  return campaignEvent(runtime, "company.claimed", workspaceId, claim.campaignId, cause, claim);
}
