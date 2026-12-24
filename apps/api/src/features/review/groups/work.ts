/** What the queue does with a group's emails (CR-185), apart from its handler, which loads it on first use. */
import { isAppError } from "@ce/core/errors";
import type { Id } from "@ce/core/ids";
import type { ScopedRepository } from "@ce/db";
import { contactSettingsOf, contactsResolver } from "../../contacts/index.ts";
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
      if (isAppError(error) && error.kind === "permanent")
        await leaveGroups(runtime.db.forWorkspace(workspaceId), item, error.code);
      throw error;
    }
  };
}
