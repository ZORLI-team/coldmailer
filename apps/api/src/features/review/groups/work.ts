/** What the queue does with a group's emails (CR-185), apart from its handler, which loads it on first use. */
import { isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { ScopedRepository } from "@ce/db";
import { CAMPAIGN_ERRORS } from "../../campaigns/errors.ts";
import { contactSettingsOf, contactsResolver } from "../../contacts/index.ts";
import { SEQUENCE_ERRORS } from "../../sequences/errors.ts";
import type { EnrolContext } from "../../sequences/index.ts";
import { approveAngle } from "../approve.ts";
import { emailsOf, type GroupEmail } from "./state.ts";
import { groupById, leaveGroups, type GroupRow } from "./store.ts";
import { unsent } from "./undo.ts";

export { groupById } from "./store.ts";
export { takeBack } from "./undo.ts";

/** The group's emails that wait to be approved with it. */
export async function toApprove(workspace: ScopedRepository, groupId: string) {
  const group = await groupById(workspace, groupId);
  if (group === null) return null;
  const emails = (await emailsOf(workspace, group)).filter(({ state }) => state === "waiting");
  return { group, emails };
}

/** The group's approvals, read or not, whose emails have not been sent. */
export async function toUndo(workspace: ScopedRepository, groupId: string) {
  const group = await groupById(workspace, groupId);
  if (group === null) return null;
  return await unsent(workspace, approvalsIn(await emailsOf(workspace, group)));
}

export const approvalsIn = (emails: readonly GroupEmail[]) =>
  emails.flatMap(({ state, review }) =>
    review !== null && (state === "approved" || state === "approved_together") ? [review] : [],
  );

/** Refusals every other email of the group would get too (CR-222). */
const ABOUT_CAMPAIGN: ReadonlySet<string> = new Set([
  CAMPAIGN_ERRORS.notFound.code,
  CAMPAIGN_ERRORS.archived.code,
  CAMPAIGN_ERRORS.ended.code,
  CAMPAIGN_ERRORS.wrongState.code,
  CAMPAIGN_ERRORS.noCampaign.code,
  CAMPAIGN_ERRORS.noMailbox.code,
  CAMPAIGN_ERRORS.mailboxNotAllowed.code,
  SEQUENCE_ERRORS.notFound.code,
  SEQUENCE_ERRORS.footerRequired.code,
]);
export const isAboutCampaign = (code: string): boolean => ABOUT_CAMPAIGN.has(code);

/** Approves a group's emails as the person who approved the group. */
export async function approvingFor(
  enrolling: EnrolContext & { readonly workspaceId: Id<"ws"> },
): Promise<(group: GroupRow, email: GroupEmail) => Promise<void>> {
  const { runtime, logger, workspaceId, userId } = enrolling;
  const gate = {
    runtime,
    logger,
    settings: contactSettingsOf(runtime, logger, workspaceId),
    resolver: await contactsResolver(runtime, logger),
  };
  return async (group, { item }) => {
    const { contactId, runId, writtenAt } = item;
    const { id: groupId, campaignId } = group;
    try {
      await approveAngle(
        { enrolling, gate },
        { workspaceId, userId },
        { contactId, runId, campaignId, writtenAt, groupId },
      );
    } catch (error) {
      if (isAppError(error) && error.kind === "permanent" && !isAboutCampaign(error.code))
        await leaveGroups(runtime.db.forWorkspace(workspaceId), item, error.code);
      throw error;
    }
  };
}
